-- v10.84.199 (3-dic-2026) — el detector de «No conformidades» con la regla del 9.1.3 para las entregas tarde.
-- Marcelo (3-dic, en la conversación «ISO 9001», 15:36:02): «sí, que lo corrija la sesión de PrintFlow, para maquila CON QUE LLEGUEN a Recibida de Maquila ya
-- cuentan como a tiempo tambien!»; 15:36:26: «son 2 produccion interna y maquila completa». Aquí, 15:40:54: «La primera» (la PRIMERA llegada, en el detector,
-- el indicador y las pantallas).
-- · Antes (194 y 195b): una entregada después de su día era «entrega tarde» si la ÚLTIMA vez que llegó a Salidas o a Recibida de maquila (antes de entregarse)
--   fue después de su día. Empaque no contaba: P-0735 (Empaque el 11-nov, su día el 12) y P-0760 (Empaque el 20-nov a las 18:34, su día el 20) salieron como
--   NC-0003 y NC-0007.
-- · Ahora, la regla del indicador del 9.1.3 (v10.84.198, `indicadores_calcular`): quedó LISTA la PRIMERA vez que llegó a Empaque o a Salidas (la producción
--   interna) o a «Recibida de maquila» (la maquila completa); es tarde sólo si ese día, en hora de México, pasó de su fecha. Lo que llegó después de
--   entregarse no la hace lista antes ((sin registro), como antes). Lo demás de la función, igual que en la 195b (quién la llama, devoluciones, regresos).
-- · Lo ya registrado no se toca: con esta regla NC-0003 y NC-0007 no lo serían; se marcan «no era», con su porqué, aparte (datos, con el OK de Marcelo de las
--   15:40:54). Ninguna NC nueva sale por el cambio: lo que ahora es tarde ya lo era con la regla de antes.
-- Se aplica con el OK escrito de Marcelo para ESTA, por la API de administración, con el VOY a Central. Vuelta atrás: v10.84.199_entrega_tarde_primera_llegada_vuelta_atras.sql.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '20s';
create or replace function public.nc_detectar() returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  desde constant timestamptz := '2026-11-01 00:00:00-06';
  n integer := 0; k integer;
begin
  -- v10.84.195b — quién la llama: los de PrintFlow que ven la lista (la app, al abrirla) o el sistema (pg_cron, sin sesión). Lo de otra app (Almacén), no
  if auth.uid() is not null and not coalesce(cobranza.is_internal_employee() and public.pf_uid_role() in ('admin', 'produccion', 'preprensa', 'german', 'secretaria', 'karla', 'vendedor', 'visor'), false) then
    raise exception 'nc_detectar: sólo los de PrintFlow' using errcode = '42501';
  end if;
  -- una detección a la vez (dos personas abriendo la lista al mismo tiempo): la segunda ve lo que guardó la primera
  perform pg_advisory_xact_lock(hashtext('public.nc_detectar'));
  -- devoluciones (la orden original; su re-trabajo trae returned_from_order_id)
  insert into public.no_conformidades (origen, clave, order_id, ocurrio_en, que_paso, cliente)
  select 'devolucion', 'devolucion:' || o.id, o.id, o.returned_at,
         left('Devolución de ' || coalesce(o.production_number, o.id) || coalesce(': ' || nullif(btrim(o.return_reason), ''), ' (sin razón escrita)'), 2000),
         left(coalesce(o.client_company, o.client), 200)
  from public.orders o where o.returned_at is not null and o.returned_at >= desde
    and not exists (select 1 from public.no_conformidades x where x.clave = 'devolucion:' || o.id)   -- lo ya registrado ni se propone (no gasta folio)
  on conflict (clave) do nothing;
  get diagnostics k = row_count; n := n + k;
  -- regresos de etapa con su razón (el renglón de la bitácora)
  insert into public.no_conformidades (origen, clave, order_id, ocurrio_en, que_paso, cliente)
  select 'regreso', 'regreso:' || t.id, t.order_id, t.created_at, left(coalesce(o.production_number, t.order_id) || ': ' || t.action, 2000), left(coalesce(o.client_company, o.client), 200)
  from public.order_timeline t left join public.orders o on o.id = t.order_id
  where t.action like '↩️ Regresada de %' and t.created_at >= desde
    and not exists (select 1 from public.no_conformidades x where x.clave = 'regreso:' || t.id)
  on conflict (clave) do nothing;
  get diagnostics k = row_count; n := n + k;
  -- entregas tarde. v10.84.199 — la regla del 9.1.3 (Marcelo, 3-dic, «La primera»): quedó LISTA la PRIMERA vez que llegó a Empaque o a Salidas (la maquila
  --   completa, a «Recibida de maquila») antes de entregarse; tarde sólo si ese día (hora de México) pasó de su fecha. Antes: la ÚLTIMA llegada a Salidas o a
  --   Recibida, sin Empaque. La misma regla en la app (`listaEn`, `entregadaATiempo`) y en `indicadores_calcular`
  insert into public.no_conformidades (origen, clave, order_id, ocurrio_en, que_paso, cliente)
  select 'entrega_tarde', 'tarde:' || e.id, e.id, e.delivered_at,
         left(coalesce(e.production_number, e.id) || ' se entregó tarde: su día era el ' || to_char(e.due_date, 'DD-MM-YYYY') || ', quedó lista el ' ||
              coalesce(to_char(e.lista at time zone 'America/Mexico_City', 'DD-MM-YYYY'), '(sin registro)') || ' y se entregó el ' || to_char(e.delivered_at at time zone 'America/Mexico_City', 'DD-MM-YYYY'), 2000),
         left(e.cliente, 200)
  from (
    select o.id, o.production_number, o.due_date, o.delivered_at, coalesce(o.client_company, o.client) cliente,
           (select min(t.created_at) from public.order_timeline t where t.order_id = o.id and t.to_stage in ('packaging', 'salidas', 'maq_received') and t.created_at <= o.delivered_at) lista
    from public.orders o
    where o.stage in ('delivered', 'maq_delivered') and o.due_date is not null and o.delivered_at >= desde and coalesce(o.source, '') <> 'stock'
  ) e
  where (e.delivered_at at time zone 'America/Mexico_City')::date > e.due_date
    and (e.lista is null or (e.lista at time zone 'America/Mexico_City')::date > e.due_date)
    and not exists (select 1 from public.no_conformidades x where x.clave = 'tarde:' || e.id)
  on conflict (clave) do nothing;
  get diagnostics k = row_count; n := n + k;
  return n;
end
$function$;
insert into supabase_migrations.schema_migrations (version, name) values (to_char(clock_timestamp() at time zone 'UTC', 'YYYYMMDDHH24MISS'), 'v10_84_199_entrega_tarde_primera_llegada') on conflict do nothing;
commit;
select has_function_privilege('anon', 'public.nc_detectar()', 'execute') anon_detecta,
       has_function_privilege('authenticated', 'public.nc_detectar()', 'execute') sesion_detecta_con_revision,
       (select prosrc like '%sólo los de PrintFlow%' and prosrc like '%min(t.created_at)%' and prosrc like '%''packaging'', ''salidas'', ''maq_received''%' from pg_proc where oid = 'public.nc_detectar()'::regprocedure) regla_nueva,
       (select string_agg(n.folio, ', ' order by n.folio) from public.no_conformidades n join public.orders o on o.id = n.order_id
         where n.origen = 'entrega_tarde'
           and ((select min(t.created_at) from public.order_timeline t where t.order_id = o.id and t.to_stage in ('packaging', 'salidas', 'maq_received') and t.created_at <= o.delivered_at)
                at time zone 'America/Mexico_City')::date <= o.due_date) ya_registradas_que_no_lo_serian,
       (select name from supabase_migrations.schema_migrations where name = 'v10_84_199_entrega_tarde_primera_llegada') registrada;
