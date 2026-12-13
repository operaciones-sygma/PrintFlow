-- v10.84.203 — vuelta atrás de v10.84.203_evidencia_de_autorizacion.sql. Primero la pantalla (promover el despliegue anterior o el git revert de la 203): la de la
-- 203 con la base de antes no puede subir evidencia («no existe la función evidencia_agregar») y lo dice; la de antes con la base de la 203 funciona igual.
-- 🔑 La evidencia NO se borra: la tabla, sus renglones y el depósito con sus archivos se quedan (son el registro de la ISO). Se quitan las funciones, las políticas
-- de subir y de ver, y el tiempo real; indicadores_calcular regresa letra por letra a la de la 199 (sin «autorizaciones»). Una sola transacción.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '20s';

drop policy if exists evidencias_suben on storage.objects;
drop policy if exists evidencias_leen on storage.objects;
drop function if exists public.evidencia_agregar(text, text, text, text, text, bigint, text, bigint);
drop function if exists public.evidencia_no_es_de_esta_orden(uuid, text);
drop function if exists public.evidencias_que_faltan();
drop function if exists public.evidencia_puede_subir(text);
drop function if exists public.evidencia_puede_ver(text);
do $pub$ begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'evidencias_autorizacion') then
    execute 'alter publication supabase_realtime drop table public.evidencias_autorizacion';
  end if;
end $pub$;

CREATE OR REPLACE FUNCTION public.indicadores_calcular(p_mes date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  d1 date := date_trunc('month', p_mes)::date;
  d2 date := (date_trunc('month', p_mes) + interval '1 month')::date;
  t1 timestamptz := (date_trunc('month', p_mes)::timestamp) at time zone 'America/Mexico_City';
  t2 timestamptz := ((date_trunc('month', p_mes) + interval '1 month')::timestamp) at time zone 'America/Mexico_City';
  hoy date := (now() at time zone 'America/Mexico_City')::date;
  r jsonb;
begin
  with ven as (   -- v10.84.198 — la entrega a tiempo del 9.1.3: las que VENCEN en el mes y cuándo llegaron por primera vez a Empaque, Salidas o (maquila) Recibida
    select o.id, o.order_type, o.due_date,
           (select min(t.created_at) from public.order_timeline t where t.order_id = o.id and t.to_stage in ('packaging', 'salidas', 'maq_received')) llego
    from public.orders o
    where o.due_date >= d1 and o.due_date < d2 and o.cancelled_at is null and coalesce(o.stage, '') not like '%cancel%' and coalesce(o.stage, '') <> 'web_rejected'
      and coalesce(o.source, '') <> 'stock'
  ), ent as (
    select v.*, (v.llego at time zone 'America/Mexico_City')::date llego_dia,
           (v.due_date < hoy or (v.due_date = hoy and v.llego is not null)) cuenta   -- la de hoy que todavía no llega aún puede llegar a tiempo
    from ven v
  ), nc as (
    select * from public.no_conformidades where ocurrio_en >= t1 and ocurrio_en < t2
  ), dis as (
    select t.action from public.order_timeline t where t.created_at >= t1 and t.created_at < t2 and t.action like '%🎨 Diseño → %' and t.to_stage in ('ctp', 'ready')
  ), qj as (   -- v10.84.198 — las quejas del mes: cuándo se atendieron (la primera vez con «qué se hizo», o marcada «no era»)
    select n.id, (n.ocurrio_en at time zone 'America/Mexico_City')::date dia,
           -- ya la traía al anotarse: el valor de ANTES del primer cambio de «qué se hizo» (aunque sea vacío), o el de hoy si nunca cambió
           case when coalesce(btrim(case when exists (select 1 from jsonb_array_elements(n.historial) e(h) where e.h -> 'cambios' ? 'que_se_hizo')
                                         then (select e.h -> 'cambios' -> 'que_se_hizo' ->> 0 from jsonb_array_elements(n.historial) with ordinality e(h, i)
                                               where e.h -> 'cambios' ? 'que_se_hizo' order by e.i limit 1)
                                         else n.que_se_hizo end), '') <> '' then n.creada_en
                else (select min((e.h ->> 'en')::timestamptz) from jsonb_array_elements(n.historial) e(h)
                      where coalesce(btrim(e.h -> 'cambios' -> 'que_se_hizo' ->> 1), '') <> '' or (e.h -> 'cambios' -> 'es_no_conformidad' ->> 1) = 'false') end atendida_en
    from nc n where n.origen = 'queja'
  ), qp as (   -- su plazo: el 10.º día hábil después del día de la queja
    select q.*, (q.atendida_en at time zone 'America/Mexico_City')::date atendida_dia,
           (select g::date from generate_series((q.dia + 1)::timestamp, (q.dia + 45)::timestamp, interval '1 day') g
            where extract(isodow from g) < 6 and not public.es_festivo_de_ley(g::date) order by g offset 9 limit 1) limite
    from qj q
  )
  select jsonb_build_object(
    'mes', to_char(d1, 'YYYY-MM'),
    'entrega_a_tiempo', (select jsonb_build_object('regla', '9.1.3',
                                                    'vencen', count(*) filter (where cuenta)::int,
                                                    'a_tiempo', count(*) filter (where cuenta and llego_dia <= due_date)::int,
                                                    'tarde', count(*) filter (where cuenta and llego_dia > due_date)::int,
                                                    'sin_llegar', count(*) filter (where cuenta and llego is null)::int,
                                                    'de_maquila', count(*) filter (where cuenta and order_type = 'maquila')::int,
                                                    'por_vencer', count(*) filter (where not cuenta)::int,
                                                    'pct', round(100.0 * count(*) filter (where cuenta and llego_dia <= due_date) / nullif(count(*) filter (where cuenta), 0), 1)) from ent),
    'quejas_atendidas', (select jsonb_build_object('recibidas', count(*)::int,
                                                    'a_tiempo', count(*) filter (where atendida_dia <= limite)::int,
                                                    'tarde', count(*) filter (where atendida_dia > limite)::int,
                                                    'sin_atender', count(*) filter (where atendida_en is null and limite < hoy)::int,
                                                    'en_plazo', count(*) filter (where atendida_en is null and limite >= hoy)::int,
                                                    'pct', round(100.0 * count(*) filter (where atendida_dia <= limite) / nullif(count(*) filter (where not (atendida_en is null and limite >= hoy)), 0), 1)) from qp),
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

-- (evidencia_desde, es_renglon_de_autorizacion y el disparador que cuida la tabla se quedan: no estorban y la tabla los necesita)
insert into supabase_migrations.schema_migrations (version, name) values (to_char(clock_timestamp() at time zone 'UTC', 'YYYYMMDDHH24MISS'), 'v10_84_203_evidencia_de_autorizacion_vuelta_atras') on conflict do nothing;
commit;
select (select count(*) from pg_proc where proname in ('evidencia_agregar', 'evidencia_no_es_de_esta_orden', 'evidencias_que_faltan')) funciones_que_quedan,
       (select count(*) from public.evidencias_autorizacion) evidencia_que_se_queda,
       (select count(*) from storage.objects where bucket_id = 'evidencias-autorizacion') archivos_que_se_quedan;
