-- Vuelta atrás de v10.84.198_metas_del_6_2.sql: las metas y la cuenta de la 195 (85 %, entregadas en el mes) y noviembre guardado otra vez con ellas.
-- Se aplica con el OK de Marcelo, por la API de administración, en un bloque. La pantalla de la 198 lee las dos formas: no hace falta regresarla.
-- Si noviembre ya tiene revisión escrita, NO se vuelve a guardar (se avisa) y lo demás sí regresa.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '20s';

delete from public.metas_calidad;
insert into public.metas_calidad (clave, nombre, meta, umbral, sentido, orden, desde) values
  ('entrega_a_tiempo', 'Entrega a tiempo', '85% o más (entregada o lista a más tardar su día)', 85, 'al_menos', 1, '2026-11-27'),
  ('regresos_por_falla', 'Regresos de etapa por falla', '1 o menos al mes', 1, 'a_lo_mas', 2, '2026-11-27'),
  ('devoluciones', 'Devoluciones', '0 al mes', 0, 'a_lo_mas', 3, '2026-11-27'),
  ('quejas', 'Quejas del cliente', '2 o menos al mes (se ajusta a los 3 meses)', 2, 'a_lo_mas', 4, '2026-11-27'),
  ('merma', 'Merma', 'Que se registre en toda orden que la tenga; su % cuando haya 3 meses de datos', null, null, 5, '2026-11-27');
alter table public.metas_calidad drop column if exists fuente;

-- la cuenta de la 195, tal cual (docs/migrations/v10.84.195_indicadores_del_mes.sql)
create or replace function public.indicadores_calcular(p_mes date) returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  d1 date := date_trunc('month', p_mes)::date;
  t1 timestamptz := (date_trunc('month', p_mes)::timestamp) at time zone 'America/Mexico_City';
  t2 timestamptz := ((date_trunc('month', p_mes) + interval '1 month')::timestamp) at time zone 'America/Mexico_City';
  r jsonb;
begin
  with ent as (
    select o.id, o.due_date, o.delivered_at,
           ((o.due_date::timestamp + interval '23 hours 59 minutes 59 seconds') at time zone 'America/Mexico_City') fin,
           (select max(t.created_at) from public.order_timeline t where t.order_id = o.id and t.to_stage in ('salidas', 'maq_received') and t.created_at <= o.delivered_at) lista
    from public.orders o
    where o.stage in ('delivered', 'maq_delivered') and o.delivered_at >= t1 and o.delivered_at < t2 and coalesce(o.source, '') <> 'stock'
  ), nc as (
    select * from public.no_conformidades where ocurrio_en >= t1 and ocurrio_en < t2
  ), dis as (
    select t.action from public.order_timeline t where t.created_at >= t1 and t.created_at < t2 and t.action like '%🎨 Diseño → %' and t.to_stage in ('ctp', 'ready')
  )
  select jsonb_build_object(
    'mes', to_char(d1, 'YYYY-MM'),
    'entrega_a_tiempo', (select jsonb_build_object('a_tiempo', count(*) filter (where due_date is not null and (delivered_at <= fin or (lista is not null and lista <= fin)))::int,
                                                    'con_fecha', count(*) filter (where due_date is not null)::int,
                                                    'sin_fecha', count(*) filter (where due_date is null)::int,
                                                    'pct', round(100.0 * count(*) filter (where due_date is not null and (delivered_at <= fin or (lista is not null and lista <= fin))) / nullif(count(*) filter (where due_date is not null), 0), 1)) from ent),
    'regresos_por_falla', (select jsonb_build_object('n', count(*) filter (where es_no_conformidad)::int, 'por_revisar', count(*) filter (where es_no_conformidad is null)::int, 'no_eran', count(*) filter (where es_no_conformidad = false)::int) from nc where origen = 'regreso'),
    'devoluciones', (select jsonb_build_object('n', count(*) filter (where es_no_conformidad is distinct from false)::int) from nc where origen = 'devolucion'),
    'quejas', (select jsonb_build_object('n', count(*)::int) from nc where origen = 'queja'),
    'merma', (select jsonb_build_object('renglones', count(*)::int, 'ordenes', count(distinct order_id)::int, 'piezas', coalesce(sum(qty), 0)::int, 'pliegos', coalesce(sum(pliegos), 0)::int)
              from public.order_waste where created_at >= t1 and created_at < t2),
    'no_conformidades', (select jsonb_build_object('del_mes', count(*)::int, 'cerradas', count(*) filter (where es_no_conformidad and funciono)::int,
                                                    'no_eran', count(*) filter (where es_no_conformidad = false)::int,
                                                    'abiertas', count(*) filter (where es_no_conformidad is distinct from false and not coalesce(es_no_conformidad and funciono, false))::int) from nc),
    'diseno', (select jsonb_build_object('salidas', count(*)::int, 'con_autorizacion', count(*) filter (where action like '✅ %')::int) from dis)
  ) into r;
  return r;
end
$function$;
revoke all on function public.indicadores_calcular(date) from public, anon, authenticated;
grant execute on function public.indicadores_calcular(date) to service_role;

do $$
begin
  if exists (select 1 from public.indicadores_mes where mes = '2026-11-01' and (revision is not null or acciones is not null)) then
    raise notice 'Noviembre tiene revisión escrita: se queda como lo guardó la 198';
  else
    delete from public.indicadores_mes where mes = '2026-11-01';
    perform public.indicadores_guardar('vuelta atrás de la 198');
  end if;
end $$;

insert into supabase_migrations.schema_migrations (version, name) values (to_char(clock_timestamp() at time zone 'UTC', 'YYYYMMDDHH24MISS'), 'v10_84_198_metas_del_6_2_vuelta_atras') on conflict do nothing;
commit;
select (select string_agg(clave, ', ' order by orden) from public.metas_calidad) claves, (select valores -> 'entrega_a_tiempo' from public.indicadores_mes where mes = '2026-11-01') noviembre_entrega;
