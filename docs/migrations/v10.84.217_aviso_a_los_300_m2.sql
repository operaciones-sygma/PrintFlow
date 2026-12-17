-- v10.84.217 (16-dic-2026) — PrintFlow avisa solo cuando el CTP llega a 300 m² de placa desde su último mantenimiento.
--
-- Marcelo, 16-dic, en Central: «sí, que PrintFlow nos avise al llegar a 300 m²» («nos»: él y Germán). La póliza de Scan Pro trae visitas que se usan
-- cada 300 a 350 m²; en noviembre nadie llamó porque el medidor contaba de menos (v10.84.215 y 216) y el aviso sólo se veía si alguien abría la
-- tarjeta «Mantenimiento CTP».
--
-- Qué pone:
--   1. public.ctp_avisos_mantenimiento: qué ciclo ya se avisó (o se decidió no avisar). La lee y la escribe sólo la función: sin permisos para anon ni authenticated.
--   2. public.ctp_m2_desde_mantenimiento(): la cuenta, la misma de la tarjeta (CTPMaintenanceCounter): la suma de m2 de almacen.v_ctp_placas desde el
--      último public.ctp_maintenance sin anular.
--   3. public.ctp_avisar_mantenimiento(): si ese ciclo llegó a 300 m² y no se ha avisado, deja un aviso en la campana de «admin» y otro en la de «german».
--   4. El trabajo programado `printflow-ctp-aviso`, cada hora al minuto 25 (las placas entran hacia el minuto 16): no depende de que alguien tenga la app
--      abierta, y una falla suya nunca toca la carga del colector (no es un disparador de almacen.ctp_placas).
--   5. El ciclo de hoy (desde el 25-ago, más de 480 m²) queda como «no avisar»: la visita ya se agenda para enero (Marcelo, 16-dic). El primer aviso
--      será del ciclo que empiece cuando Germán registre esa visita.
--
-- Ni se repite ni se pierde:
--   · Los avisos fuera de horario no se guardan (skip_silent_window_notifications): la función pregunta is_business_hours() antes, y si no es hora, no
--     da el ciclo por avisado; la siguiente corrida lo intenta. Y si el disparador descartara uno, se revisa que los dos quedaron: si no, RAISE y
--     nada se da por hecho.
--   · El aviso se guarda por mantenimiento (su id). Si se anula el de un ciclo ya avisado, el ciclo que vuelve es el anterior: ya se avisó, o incluye al
--     que se avisó, y no se repite. Si se anula uno que no se avisó, el anterior vuelve con su cuenta completa y avisa si ya pasó los 300 (no se pierde).
--   · Corregir la fecha de un mantenimiento (anularlo y registrarlo otra vez a no más de 15 días) es el mismo ciclo: no se repite.
--   · Un mantenimiento registrado tarde, con fecha anterior al último aviso, empieza su ciclo desde su fecha y avisa a sus 300 m² (no se pierde).
--   · Las placas que entran tarde cuentan desde la fecha del ciclo: si con ellas llega a 300, avisa en la siguiente corrida; si ya se avisó, no se repite.
--
-- Sin begin ni commit: el ensayo la corre con sus pruebas en una transacción que se deshace. Vuelta atrás: v10.84.217_aviso_a_los_300_m2_vuelta_atras.sql.

create table public.ctp_avisos_mantenimiento (
  id             uuid primary key default gen_random_uuid(),
  maintenance_id uuid        not null references public.ctp_maintenance(id),
  performed_at   timestamptz not null,              -- desde cuándo contaba el ciclo cuando se avisó (si después se corrige la fecha, se compara con ésta)
  umbral         numeric     not null,
  m2             numeric     not null,              -- lo que llevaba al avisar
  placas         integer,
  tipo           text        not null check (tipo in ('aviso', 'sin_aviso')),
  nota           text,
  avisado_at     timestamptz not null default now(),
  unique (maintenance_id, umbral)
);
comment on table public.ctp_avisos_mantenimiento is
  'Qué ciclo de mantenimiento del CTP ya se avisó a los 300 m² (o se decidió no avisar). La escribe sólo public.ctp_avisar_mantenimiento(). v10.84.217';
alter table public.ctp_avisos_mantenimiento enable row level security;
revoke all on public.ctp_avisos_mantenimiento from public, anon, authenticated;

-- La cuenta de la tarjeta: los m² de las exposiciones hechas desde el último mantenimiento sin anular (sin mantenimiento, nada: la tarjeta tampoco avisa)
create or replace function public.ctp_m2_desde_mantenimiento()
 returns table (maintenance_id uuid, desde timestamptz, m2 numeric, placas bigint)
 language sql
 stable
 security definer
 set search_path to 'public', 'almacen', 'pg_temp'
as $function$
  select m.id, m.performed_at, coalesce(sum(p.m2), 0), count(p.id)
    from (select id, performed_at from public.ctp_maintenance where voided_at is null order by performed_at desc, id desc limit 1) m
    left join almacen.v_ctp_placas p on p.expuesta_at >= m.performed_at
   group by m.id, m.performed_at
$function$;

create or replace function public.ctp_avisar_mantenimiento()
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'almacen', 'pg_temp'
as $function$
declare
  c_umbral constant numeric := 300;                  -- SOON de la tarjeta: a los 300 se llama a Scan Pro (la póliza, cada 300 a 350)
  c_corrige constant interval := interval '15 days'; -- anular un mantenimiento y registrarlo otra vez con una fecha cercana es corregirlo: el mismo ciclo
  c_meses constant text[] := array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  c record; a record; v_dia timestamp; v_msg text; v_n int;
begin
  -- una corrida a la vez (el trabajo, o alguien que la llame a mano)
  if not pg_try_advisory_xact_lock(hashtext('public.ctp_avisar_mantenimiento')) then
    return jsonb_build_object('hizo', 'nada', 'porque', 'hay otra corrida en curso');
  end if;
  select * into c from public.ctp_m2_desde_mantenimiento();
  if c.maintenance_id is null then return jsonb_build_object('hizo', 'nada', 'porque', 'no hay ningún mantenimiento anotado'); end if;
  if c.m2 < c_umbral then return jsonb_build_object('hizo', 'nada', 'porque', 'todavía no llega', 'm2', round(c.m2, 2), 'desde', c.desde); end if;

  -- ¿ya se avisó este ciclo? el mismo mantenimiento; o uno ya anulado que era éste con otra fecha (hasta 15 días), o que empezaba después (éste lo incluye)
  select x.* into a
    from public.ctp_avisos_mantenimiento x join public.ctp_maintenance n on n.id = x.maintenance_id
   where x.umbral = c_umbral
     and (x.maintenance_id = c.maintenance_id
          or (n.voided_at is not null and (c.desde <= x.performed_at or c.desde - x.performed_at <= c_corrige)))
   order by x.maintenance_id = c.maintenance_id desc, x.avisado_at desc limit 1;
  if found then
    return jsonb_build_object('hizo', 'nada', 'porque', case a.tipo when 'sin_aviso' then 'este ciclo se decidió no avisar' else 'este ciclo ya se avisó' end,
      'm2', round(c.m2, 2), 'desde', c.desde, 'avisado_at', a.avisado_at);
  end if;

  -- fuera de horario el aviso no se guardaría (skip_silent_window_notifications): no se da por hecho y lo intenta la siguiente corrida
  if not public.is_business_hours() then
    return jsonb_build_object('hizo', 'nada', 'porque', 'fuera de horario: se avisa en la siguiente corrida en horario', 'm2', round(c.m2, 2), 'desde', c.desde);
  end if;

  v_dia := c.desde at time zone 'America/Mexico_City';
  v_msg := 'El CTP llegó a ' || c_umbral::int || ' m² de placa desde el mantenimiento del ' || extract(day from v_dia)::int || ' de ' || c_meses[extract(month from v_dia)::int]
        || '. Toca llamar a Scan Pro para la visita de la póliza.';
  insert into public.notifications (target_role, order_id, type, message, reason, by_user)
  values ('admin', null, 'ctp_mantenimiento', v_msg, null, 'sistema'),
         ('german', null, 'ctp_mantenimiento', v_msg, null, 'sistema');
  get diagnostics v_n = row_count;
  if v_n <> 2 then raise exception 'El aviso del CTP no se guardó completo (% de 2): no se da por hecho, lo intenta la siguiente corrida', v_n; end if;
  insert into public.ctp_avisos_mantenimiento (maintenance_id, performed_at, umbral, m2, placas, tipo) values (c.maintenance_id, c.desde, c_umbral, c.m2, c.placas, 'aviso');
  return jsonb_build_object('hizo', 'aviso', 'm2', round(c.m2, 2), 'desde', c.desde, 'a', jsonb_build_array('admin', 'german'));
end
$function$;

-- La regla 5 y la de Supabase (toda función nueva nace con EXECUTE para anon Y para authenticated): sólo el dueño (el trabajo programado)
revoke all on function public.ctp_m2_desde_mantenimiento() from public, anon, authenticated;
revoke all on function public.ctp_avisar_mantenimiento() from public, anon, authenticated;
comment on function public.ctp_avisar_mantenimiento() is
  'Avisa a admin y a german, una vez por ciclo, cuando el CTP llega a 300 m² desde su último mantenimiento. La corre cron (printflow-ctp-aviso) cada hora al minuto 25. v10.84.217';

-- El ciclo de hoy no avisa (Marcelo, 16-dic): la visita de Scan Pro ya se agenda para enero. Sólo si ya pasó de 300: uno que todavía no llega sí avisa
insert into public.ctp_avisos_mantenimiento (maintenance_id, performed_at, umbral, m2, placas, tipo, nota)
select maintenance_id, desde, 300, m2, placas, 'sin_aviso', 'Marcelo, 16-dic-2026: la visita de la póliza ya se agenda para enero; avisa desde el ciclo que empiece con ella'
  from public.ctp_m2_desde_mantenimiento() where maintenance_id is not null and m2 >= 300;

select cron.schedule('printflow-ctp-aviso', '25 * * * *', $$select public.ctp_avisar_mantenimiento()$$);
