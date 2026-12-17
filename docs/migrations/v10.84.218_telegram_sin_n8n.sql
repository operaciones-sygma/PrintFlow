-- v10.84.218 (dic-2026) — Telegram sin n8n: PrintFlow le habla directo a Telegram por su propia función (telegram-avisos). Guía: docs/telegram.md.
--
-- Marcelo, 16-dic: «ya no he recibido notificaciones de sygma telegram desde el 1ro de octubre» y «si ya no usamos n8n… hagamoslo sin n8n». El disparador de
-- public.notifications le mandaba cada aviso a un flujo de n8n que dejó de existir el 2-oct: 4,270 avisos «queued» y ninguno «sent», a las 7 personas, y nadie
-- se enteró porque nada lo decía.
--
-- Cómo queda:
--   1. El disparador ya no manda: anota en public.telegram_log un renglón por persona (la fila) y toca la función. El aviso de la campana nunca depende de esto.
--   2. La función toma la fila (telegram_tomar), junta los de cada persona, los manda y anota cómo le fue a cada uno (telegram_anotar).
--   3. Cada hora, al minuto 35, telegram_revisar(): vuelve a tocar la función si algo se quedó, da por perdido lo que lleva más de una hora (ya no sirve en el
--      teléfono; en la campana sí está) y, si a alguien no le están llegando, lo dice en la campana de Dirección.
--
-- Lo que no puede pasar:
--   · Que salgan los miles atrasados: sus renglones no tienen `usuario` ni `creado_at`, y la fila sólo toma los que los tienen y son de hace menos de una hora.
--   · Que un aviso salga dos veces: se toma una vez (status «sending», skip locked), y lo que se tomó y no dijo cómo le fue no se repite.
--   · Que le llegue a quien no: la misma persona que lo ve en su campana (su rol; al vendedor, su usuario), activa, con su chat y sin apagarlo.
--   · Que suene de noche: los avisos fuera de horario ni se guardan; lo que se quedó en la fila sólo sale en horario (o en sus primeros 5 minutos).
--   · Que alguien la use para mandar otra cosa: la llamada no trae textos; la función los pide aquí con el secreto, y sólo service_role puede pedirlos.
--
-- Empieza sólo con Dirección (app_config.telegram_solo_a = 'admin'). Para abrirla a todos se quita esa llave, con el OK de Marcelo.
-- La llave del bot no está aquí: la escribe Marcelo en los secretos de Supabase (TELEGRAM_BOT_TOKEN). El secreto de la llamada se hace nuevo, sin enseñarlo.
--
-- Sin begin ni commit: el ensayo la corre con sus pruebas en una transacción que se deshace. Vuelta atrás: v10.84.218_telegram_sin_n8n_vuelta_atras.sql.

do $rev$ begin
  if (select md5(prosrc) from pg_proc where oid = 'public.trigger_telegram_notify()'::regprocedure) is distinct from 'b0c5362c01f937eba95068a5e41a4c3f' then
    raise exception 'public.trigger_telegram_notify ya no es la que se revisó el 16-dic-2026: no se aplica nada';
  end if;
end $rev$;

-- ── La bitácora, que ahora también es la fila ──
alter table public.telegram_log
  add column if not exists usuario   text,                         -- a quién (public.users.username). Los renglones de antes no lo tienen
  add column if not exists creado_at timestamptz,                  -- cuándo entró a la fila (sent_at es lo último que le pasó)
  add column if not exists tomado_at timestamptz,
  add column if not exists intentos  integer not null default 0;
comment on table public.telegram_log is
  'La fila y la bitácora de los avisos por Telegram, un renglón por aviso y persona: queued (en la fila), sending (tomado), sent, failed (no se vuelve a intentar), expired (más de una hora en la fila), skipped (sólo va en la campana). Los de antes de la v10.84.218 no tienen usuario. Guía: docs/telegram.md';
create index if not exists telegram_log_fila on public.telegram_log (id) where usuario is not null and status in ('queued', 'sending');
create index if not exists telegram_log_persona on public.telegram_log (usuario, id) where usuario is not null;
revoke all on public.telegram_log from anon, authenticated;

insert into public.app_config (key, value, updated_at, updated_by) values
  ('telegram_webhook_url', to_jsonb('https://uvhardaeooaxjrrgdjwa.supabase.co/functions/v1/telegram-avisos'::text), now(), 'v10.84.218'),
  ('telegram_webhook_secret', to_jsonb(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')), now(), 'v10.84.218'),
  ('telegram_solo_a', to_jsonb('admin'::text), now(), 'v10.84.218')
on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by;

-- ── Lo que usan las demás (sólo el dueño) ──
create or replace function public.telegram_ajuste(p_llave text)
 returns text language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  select value #>> '{}' from public.app_config where key = p_llave
$function$;

-- Quién recibe y por qué nombre se le avisa: el mismo de su campana (notifKey en App.jsx). La regla, en un solo lugar.
create or replace function public.telegram_personas(p_todas boolean default false)
 returns table (usuario text, nombre text, destino text, chat text)
 language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  select u.username, case when u.role = 'admin' then 'Marcelo' else u.display_name end, case when u.role = 'vendedor' then u.username else u.role end, u.telegram_chat_id
    from public.users u
   where u.active and coalesce(u.telegram_enabled, true) and coalesce(u.telegram_chat_id, '') <> ''
     and (p_todas or u.username = coalesce(public.telegram_ajuste('telegram_solo_a'), u.username))
$function$;

-- Le dice a la función que hay algo en la fila. Va por pg_net: sale cuando se confirma la transacción, y no espera respuesta. Una vez por transacción: si algo
-- guarda 300 avisos de golpe, una llamada los toma todos.
create or replace function public.telegram_tocar()
 returns bigint language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_url text := public.telegram_ajuste('telegram_webhook_url'); v_secreto text := public.telegram_ajuste('telegram_webhook_secret');
  v_llamada bigint := nullif(current_setting('printflow.telegram_llamada', true), '')::bigint;
begin
  if v_llamada is not null then return v_llamada; end if;
  if coalesce(v_url, '') = '' or coalesce(v_secreto, '') = '' then return null; end if;
  v_llamada := net.http_post(url := v_url, body := '{}'::jsonb, headers := jsonb_build_object('Content-Type', 'application/json', 'X-Webhook-Secret', v_secreto), timeout_milliseconds := 10000);
  perform set_config('printflow.telegram_llamada', v_llamada::text, true);   -- hasta que acabe esta transacción
  return v_llamada;
end
$function$;

-- ── El disparador: anota en la fila y toca la función ──
create or replace function public.trigger_telegram_notify()
 returns trigger language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare
  -- a Dirección, al teléfono, sólo esto; lo demás, en su campana (v10.58.41: órdenes nuevas, estancadas y ediciones; v10.84.218: el CTP y si Telegram falla)
  c_direccion constant text[] := array['new_order', 'stale_alert', 'order_edit', 'ctp_mantenimiento', 'telegram_caido'];
  v_personas text[]; v_folio text; v_llamada bigint; v_detalle text;
begin
  if not coalesce(public.telegram_ajuste('telegram_enabled_globally')::boolean, false) then return new; end if;

  if (new.target_role = 'admin' and new.type <> all (c_direccion))
     or coalesce((select value ? new.type from public.app_config where key = 'telegram_solo_campana'), false) then   -- los tipos que Marcelo decida dejar sólo en la campana
    insert into public.telegram_log (notification_id, status, payload)
    values (new.id, 'skipped', jsonb_build_object('reason', 'solo_campana', 'type', new.type, 'target_role', new.target_role));
    return new;
  end if;

  select array_agg(p.usuario) into v_personas from public.telegram_personas() p where p.destino = new.target_role;
  if v_personas is null then return new; end if;
  select production_number into v_folio from public.orders where id = new.order_id;
  begin
    v_llamada := public.telegram_tocar();
  exception when others then v_detalle := sqlerrm;   -- se queda en la fila: la revisión de cada hora la vuelve a tocar
  end;
  insert into public.telegram_log (notification_id, usuario, request_id, status, error_message, creado_at, payload)
  select new.id, x, v_llamada, 'queued', case when v_detalle is not null then 'la base no pudo llamar a la función que los manda' end, now(),
         jsonb_strip_nulls(jsonb_build_object('type', new.type, 'target_role', new.target_role, 'order_id', new.order_id, 'folio', v_folio, 'message', new.message, 'reason', new.reason,
                                              'by_user', new.by_user, 'detalle', v_detalle))
    from unnest(v_personas) x;
  return new;
exception when others then   -- pase lo que pase, el aviso de la campana se guarda
  begin
    insert into public.telegram_log (notification_id, status, error_message) values (new.id, 'trigger_error', sqlerrm);
  exception when others then null;
  end;
  return new;
end
$function$;

-- ── Lo que llama la función telegram-avisos (sólo service_role, y con el secreto) ──
-- p_tomar = false: sólo dice si el secreto es bueno y cuántos hay por mandar
create or replace function public.telegram_tomar(p_secreto text, p_tomar boolean default true)
 returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_avisos jsonb; v_ids bigint[];
begin
  if coalesce(p_secreto, '') = '' or p_secreto is distinct from public.telegram_ajuste('telegram_webhook_secret') then return jsonb_build_object('estado', 'no'); end if;
  if not coalesce(public.telegram_ajuste('telegram_enabled_globally')::boolean, false) then return jsonb_build_object('estado', 'apagado'); end if;
  select array_agg(x.id) into v_ids from (
    select l.id from public.telegram_log l join public.telegram_personas() p on p.usuario = l.usuario
     where l.status = 'queued' and l.usuario is not null
       and (l.creado_at > now() - interval '5 minutes' or (l.creado_at > now() - interval '1 hour' and public.is_business_hours()))
     order by l.id limit 200) x;
  if not p_tomar then return jsonb_build_object('estado', 'si', 'pendientes', coalesce(cardinality(v_ids), 0)); end if;
  with libres as (   -- dos llamadas a la vez no toman el mismo: lo que otra ya apartó se salta
    select id from public.telegram_log where id = any (v_ids) and status = 'queued' order by id for update skip locked),
  tomados as (
    update public.telegram_log set status = 'sending', tomado_at = now(), intentos = intentos + 1 where id in (select id from libres) returning *)
  select jsonb_agg(jsonb_build_object('id', t.id, 'chat', p.chat, 'mensaje', t.payload ->> 'message', 'motivo', t.payload ->> 'reason', 'folio', t.payload ->> 'folio', 'creado', t.creado_at) order by t.id)
    into v_avisos from tomados t join public.telegram_personas() p on p.usuario = t.usuario;
  return jsonb_build_object('estado', 'si', 'avisos', coalesce(v_avisos, '[]'::jsonb));
end
$function$;

-- p_resultados: [{"ids": [1, 2], "ok": true}, {"ids": [3], "ok": false, "otra_vez": true, "porque": "Telegram no contestó"}]
create or replace function public.telegram_anotar(p_secreto text, p_resultados jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_n int;
begin
  if coalesce(p_secreto, '') = '' or p_secreto is distinct from public.telegram_ajuste('telegram_webhook_secret') then return jsonb_build_object('estado', 'no'); end if;
  update public.telegram_log l
     set status = case when r.ok then 'sent' when r.otra_vez then 'queued' else 'failed' end, error_message = case when not r.ok then r.porque end, sent_at = now()
    from (select (jsonb_array_elements_text(x -> 'ids'))::bigint as id, coalesce((x ->> 'ok')::boolean, false) as ok, coalesce((x ->> 'otra_vez')::boolean, false) as otra_vez,
                 left(x ->> 'porque', 200) as porque from jsonb_array_elements(p_resultados) x) r
   where l.id = r.id and l.status = 'sending' and l.usuario is not null;
  get diagnostics v_n = row_count;
  return jsonb_build_object('estado', 'si', 'anotados', v_n);
end
$function$;

-- Los chats ligados, para que la función pregunte a nombre de quién está cada uno (antes de abrirla a todos). No manda nada.
create or replace function public.telegram_chats(p_secreto text)
 returns jsonb language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $function$
begin
  if coalesce(p_secreto, '') = '' or p_secreto is distinct from public.telegram_ajuste('telegram_webhook_secret') then return jsonb_build_object('estado', 'no'); end if;
  return jsonb_build_object('estado', 'si', 'chats', (select jsonb_agg(jsonb_build_object('nombre', nombre, 'chat', chat) order by nombre) from public.telegram_personas(true)));
end
$function$;

-- ── La revisión de cada hora, y la alarma ──
create or replace function public.telegram_revisar()
 returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare
  c_meses constant text[] := array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  v_hoy date := (now() at time zone 'America/Mexico_City')::date;
  v_a_medias int; v_vencidos int; v_tocada bigint; v_antes jsonb; v_alarmas jsonb := '{}'; v_avisados text[] := '{}'; v_desde timestamp; v_msg text; v_n int; r record;
begin
  if not pg_try_advisory_xact_lock(hashtext('public.telegram_revisar')) then return jsonb_build_object('hizo', 'nada', 'porque', 'hay otra corrida en curso'); end if;

  -- lo que la función tomó y no dijo cómo le fue: no se repite, porque pudo haber salido
  update public.telegram_log set status = 'failed', error_message = 'no se supo si salió: la función se cortó a la mitad', sent_at = now()
   where usuario is not null and status = 'sending' and tomado_at < now() - interval '10 minutes';
  get diagnostics v_a_medias = row_count;
  -- lo que lleva más de una hora en la fila ya no se manda; su porqué: lo que dijo la función, o lo que le pasó a la llamada
  update public.telegram_log l
     set status = 'expired', sent_at = now(), error_message = coalesce(l.error_message,
         (select case when h.status_code is null then 'la función que los manda no contestó' when h.status_code >= 300 then 'la función que los manda contestó ' || h.status_code end
            from net._http_response h where h.id = l.request_id), 'nadie los tomó de la fila')
   where l.usuario is not null and l.status = 'queued' and l.creado_at < now() - interval '1 hour';
  get diagnostics v_vencidos = row_count;
  if exists (select 1 from public.telegram_log where usuario is not null and status = 'queued') then
    begin v_tocada := public.telegram_tocar(); exception when others then v_tocada := null; end;
  end if;

  -- ¿a quién no le están llegando? Lo que falló desde su último bueno: tres o más, o uno de hace más de una hora. Fuera de horario el aviso no se guardaría.
  if coalesce(public.telegram_ajuste('telegram_enabled_globally')::boolean, false) and public.is_business_hours() then
    v_antes := coalesce((select value from public.app_config where key = 'telegram_alarmas'), '{}');
    for r in
      with bueno as (select usuario, max(id) as id from public.telegram_log where usuario is not null and status = 'sent' group by usuario),
      malo as (
        select p.usuario, p.nombre, min(l.id) as primero, min(l.creado_at) as desde, (array_agg(l.error_message order by l.id desc))[1] as porque
          from public.telegram_personas() p join public.telegram_log l on l.usuario = p.usuario left join bueno b on b.usuario = p.usuario
         where l.status in ('failed', 'expired') and l.id > coalesce(b.id, 0)
         group by p.usuario, p.nombre having count(*) >= 3 or min(l.creado_at) < now() - interval '1 hour'),
      general as (select count(*) >= 2 and not exists (select 1 from bueno where id > (select min(primero) from malo)) as es from malo)
      select 'todos' as clave, 1 as cada, 'Telegram no está mandando los avisos de PrintFlow a nadie' as que, min(desde) as desde, (array_agg(porque order by primero desc))[1] as porque, 'En la campana sí están.' as cierre
        from malo where (select es from general) having count(*) > 0
      union all
      select usuario, case when usuario = 'admin' then 1 else 7 end, case when usuario = 'admin' then 'No te están llegando por Telegram los avisos de PrintFlow' else 'A ' || nombre || ' no le están llegando por Telegram los avisos de PrintFlow' end,
             desde, porque, case when usuario = 'admin' then 'En la campana sí están.' else 'En su campana sí están.' end
        from malo where not (select es from general)
    loop
      if (v_antes ->> r.clave) is not null and v_hoy - (v_antes ->> r.clave)::date < r.cada then   -- ya se dijo: a todos o a Dirección, cada día; a una persona, cada semana
        v_alarmas := v_alarmas || jsonb_build_object(r.clave, v_antes ->> r.clave);
        continue;
      end if;
      v_desde := r.desde at time zone 'America/Mexico_City';
      v_msg := r.que || ' desde el ' || extract(day from v_desde)::int || ' de ' || c_meses[extract(month from v_desde)::int]
            || case when to_char(v_desde, 'HH12') = '01' then ' a la ' else ' a las ' end || to_char(v_desde, 'FMHH12:MI') || case when extract(hour from v_desde) < 12 then ' a.m.' else ' p.m.' end
            || ': ' || coalesce(r.porque, 'no se sabe por qué') || '. ' || r.cierre;
      insert into public.notifications (target_role, order_id, type, message, reason, by_user) values ('admin', null, 'telegram_caido', v_msg, null, 'sistema');
      get diagnostics v_n = row_count;
      if v_n = 1 then v_alarmas := v_alarmas || jsonb_build_object(r.clave, v_hoy); v_avisados := v_avisados || r.clave; end if;
    end loop;
    if v_alarmas is distinct from v_antes then   -- lo que ya se arregló se olvida: si vuelve a fallar, avisa de una vez
      insert into public.app_config (key, value, updated_at, updated_by) values ('telegram_alarmas', v_alarmas, now(), 'telegram_revisar')
      on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
    end if;
  end if;
  return jsonb_build_object('a_medias', v_a_medias, 'vencidos', v_vencidos, 'tocada', v_tocada is not null, 'alarmas', v_alarmas, 'avise_de', to_jsonb(v_avisados));
end
$function$;

-- Supabase le da EXECUTE a anon, authenticated y service_role en toda función nueva: se quita de las tres, y sólo lo que llama telegram-avisos vuelve a service_role
revoke all on function public.telegram_ajuste(text), public.telegram_personas(boolean), public.telegram_tocar(), public.telegram_revisar(),
  public.telegram_tomar(text, boolean), public.telegram_anotar(text, jsonb), public.telegram_chats(text) from public, anon, authenticated, service_role;
grant execute on function public.telegram_tomar(text, boolean), public.telegram_anotar(text, jsonb), public.telegram_chats(text) to service_role;

comment on function public.telegram_revisar() is
  'Cada hora al minuto 35 (cron printflow-telegram-revisar): toca la función si algo se quedó en la fila, vence lo de más de una hora y avisa en la campana de Dirección si a alguien no le llega Telegram. v10.84.218';

select cron.schedule('printflow-telegram-revisar', '35 * * * *', $$select public.telegram_revisar()$$);
