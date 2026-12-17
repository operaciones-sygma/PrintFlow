-- Vuelta atrás de v10.84.220_telegram_a_todos.sql, con el OK de Marcelo: Telegram otra vez sólo con Dirección, sin tipos apartados, y telegram_revisar() como en la
-- v10.84.218, letra por letra. Para apagarlo del todo basta telegram_enabled_globally = false.
insert into public.app_config (key, value, updated_at, updated_by) values ('telegram_solo_a', '"admin"'::jsonb, now(), 'vuelta atrás de v10.84.220')
on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
delete from public.app_config where key = 'telegram_solo_campana';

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
