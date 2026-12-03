-- v10.84.198 (2-dic-2026) — «Indicadores del mes» con las metas del 6.2 y la entrega a tiempo medida como el 9.1.3 (ISO 9001).
-- Marcelo, 2-dic: «se quedan las metas del 6.2: entregas 80 %, clientes 7 de 9, quejas atendidas en 10 días hábiles, capacitación 100 % y merma con línea base.
--   Las entregas a tiempo se miden como el 9.1.3: las órdenes que vencen en el mes, y cuenta como entregada la que llegó a Empaque o Salidas. Ajusta metas_calidad y
--   el indicador de entregas; lo demás que mides puede quedarse como dato, no como meta.» Y a sus tres preguntas del mismo 2-dic: aplicarla cuando pase su ensayo
--   («Sí, aplícala»), volver a guardar noviembre («Sí, volver a guardarlo»: no tenía revisión escrita) y la queja atendida al anotar qué se hizo.
--
-- · metas_calidad: las 5 del 6.2 (DIR-D-10, aprobadas por el Director General el 5-nov), en su orden. `fuente` (nueva) dice dónde se mide la que no mide
--   PrintFlow: la encuesta de satisfacción y el programa de capacitación. Los regresos por falla, las devoluciones y las quejas recibidas se quedan como dato del
--   mes, sin meta (siguen en `valores`).
-- · La entrega a tiempo, como el 9.1.3 (DIR-F-02): las órdenes no canceladas (sin la venta de inventario) que VENCEN en el mes; a tiempo, la que llegó por primera
--   vez a Empaque o Salidas, o la maquila a «Recibida de maquila», a más tardar el día de su fecha, en hora de México. Así salieron octubre (31 de 40, exacto con
--   los datos de hoy) y noviembre el 30-nov (44 de 57; con el mes cerrado, 44 de 59: P-0791 y P-0846 vencían el 30 y llegaron el 2-dic). El mes en curso cuenta lo
--   que ya venció y lo de hoy que ya llegó; lo demás «vence después» y todavía no cuenta.
-- · Quejas atendidas a tiempo (6.2: 100 % en 10 días hábiles): las quejas anotadas en «No conformidades» que ocurrieron en el mes. Atendida, la primera vez que tuvo
--   «qué se hizo» o se marcó que no era (su historial); el plazo, el 10.º día hábil después del día de la queja, sin sábados, domingos ni festivos de ley
--   (es_festivo_de_ley). La que sigue en plazo sin atender todavía no cuenta.
-- · Noviembre se vuelve a guardar con esto. Se guardó el 1-dic con la 195: entrega 84.1 % (53 de 63 entregadas en el mes) contra 85 %. Si ya tuviera revisión
--   escrita, la migración se detiene y no cambia nada.
-- Vuelta atrás: v10.84.198_metas_del_6_2_vuelta_atras.sql (la pantalla de la 198 lee las dos formas).

begin;
set local lock_timeout = '2s';
set local statement_timeout = '20s';

do $$
begin
  if exists (select 1 from public.indicadores_mes where mes = '2026-11-01' and (revision is not null or acciones is not null)) then
    raise exception 'Noviembre ya tiene revisión escrita: no se vuelve a guardar (v10.84.198 no aplicada)';
  end if;
end $$;

alter table public.metas_calidad add column if not exists fuente text;
comment on column public.metas_calidad.fuente is 'v10.84.198 — Dónde se mide la meta que no mide PrintFlow (la encuesta, el programa de capacitación). Sin fuente: la mide PrintFlow.';
delete from public.metas_calidad where clave not in ('entrega_a_tiempo', 'merma', 'satisfaccion', 'quejas_atendidas', 'capacitacion');
insert into public.metas_calidad (clave, nombre, meta, umbral, sentido, orden, desde, fuente) values
  ('entrega_a_tiempo', 'Entregas a tiempo', '80 % o más: de las órdenes que vencen en el mes, las que llegaron a Empaque o Salidas (la maquila, recibida) a más tardar su fecha', 80, 'al_menos', 1, '2026-11-05', null),
  ('merma', 'Merma', 'Se fija con la línea base de noviembre y diciembre de 2026', null, null, 2, '2026-11-05', null),
  ('satisfaccion', 'Clientes satisfechos', '7 o más de 9: la calificación promedio de la encuesta', 7, 'al_menos', 3, '2026-11-05', 'La encuesta de satisfacción (VEN-F-01), cada semestre'),
  ('quejas_atendidas', 'Quejas atendidas a tiempo', '100 % atendidas en 10 días hábiles', 100, 'al_menos', 4, '2026-11-05', null),
  ('capacitacion', 'Personal capacitado', '100 % de las capacitaciones programadas', 100, 'al_menos', 5, '2026-11-05', 'El programa de capacitación (ADM-F-02), cada trimestre')
on conflict (clave) do update set nombre = excluded.nombre, meta = excluded.meta, umbral = excluded.umbral, sentido = excluded.sentido, orden = excluded.orden,
  desde = excluded.desde, fuente = excluded.fuente;

-- lo medido de un mes (el de México): cada cifra con su base. La misma firma de la 195 (sus permisos se quedan: sólo service_role).
create or replace function public.indicadores_calcular(p_mes date) returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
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
revoke all on function public.indicadores_calcular(date) from public, anon, authenticated;
grant execute on function public.indicadores_calcular(date) to service_role;

-- noviembre, otra vez: con las metas del 6.2 y la entrega del 9.1.3 (no tenía revisión: el bloque de arriba lo revisó)
delete from public.indicadores_mes where mes = '2026-11-01';
select public.indicadores_guardar('rehecho 2-dic: metas del 6.2, entrega del 9.1.3');

insert into supabase_migrations.schema_migrations (version, name) values (to_char(clock_timestamp() at time zone 'UTC', 'YYYYMMDDHH24MISS'), 'v10_84_198_metas_del_6_2') on conflict do nothing;
commit;
select (select count(*) from public.metas_calidad) metas, (select string_agg(clave, ', ' order by orden) from public.metas_calidad) claves,
       (select valores -> 'entrega_a_tiempo' from public.indicadores_mes where mes = '2026-11-01') noviembre_entrega,
       (select guardado_por from public.indicadores_mes where mes = '2026-11-01') noviembre_por,
       (select name from supabase_migrations.schema_migrations where name = 'v10_84_198_metas_del_6_2') registrada;
