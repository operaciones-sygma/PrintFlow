-- v10.84.203 — La evidencia de cada autorización del cliente (ISO 9001 8.2.3 y 8.6). Marcelo, 13-dic-2026, en Central: «Me gusta la idea»; «si se puede
-- hacer digital, también ayudaría, que sea flexible». En la etapa 1 (10-dic) el auditor pidió la evidencia de las aprobaciones de las pruebas de color.
-- (SIN APLICAR: espera el OK escrito de Marcelo para ESTA migración. Se aplica por la API de administración en una sola transacción; si algo falla, no queda nada.
--  El ensayo, contra producción y deshecho: node docs/migrations/v10.84.203_ensayar.mjs → «ENSAYO OK».)
--
-- Qué hace:
--   1. El depósito «evidencias-autorizacion»: privado, sólo imágenes y PDF, hasta 15 MB por archivo. Sólo se agrega: no hay política para cambiar ni para borrar
--      (nadie reemplaza ni borra un archivo; un archivo equivocado se marca «No es de esta orden»). Nunca order-files: ahí las imágenes se achican a 640 px a los
--      30 días de entregada y el archivo se va si se borra la orden.
--   2. La tabla public.evidencias_autorizacion: la orden (sin llave: la evidencia se queda aunque la orden se borre), el renglón «✅ …» de la bitácora que respalda,
--      el archivo, su huella (SHA-256), quién (la sesión) y cuándo (el reloj de la base). Sólo se agrega; lo único que cambia, una vez, es marcarla «No es de esta
--      orden» con su porqué. Un disparador lo cuida aunque alguien escriba en la tabla por fuera de las funciones.
--   3. evidencia_agregar: registra un archivo que ya está en el depósito, para la autorización vigente de la orden (la base la busca: el último renglón de
--      autorización de su bitácora, con proof_approved). La reimpresión no lleva evidencia (su autorización es la de la orden de antes).
--   4. evidencia_no_es_de_esta_orden: la marca con su porqué (Pre-prensa, Dirección o quien la subió).
--   5. evidencias_que_faltan: las autorizaciones desde el 14-dic-2026 (evidencia_desde) sin evidencia, de las órdenes que no se cancelaron. Lo de antes no se pide.
--   6. indicadores_calcular: «autorizaciones» del mes (la última de cada orden, sin las reimpresiones) y cuántas tienen su evidencia. Lo demás, igual.
--   7. La tabla, en el tiempo real (supabase_realtime): la lista y el detalle se enteran cuando otro sube algo.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '20s';

-- ── 1. el depósito ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evidencias-autorizacion', 'evidencias-autorizacion', false, 15728640, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

-- desde cuándo se pide la evidencia (lo registrado antes no se pide): el lunes 14-dic-2026 a las 00:00 de México
create or replace function public.evidencia_desde()
returns timestamptz
language sql
immutable
set search_path to 'pg_temp'
as $f$ select '2026-12-14 00:00:00-06'::timestamptz $f$;

-- el renglón de la bitácora que dice cómo autorizó el cliente (los mismos textos que lee autorizacionDelCliente en App.jsx; «✅ Validada …» no es autorización)
create or replace function public.es_renglon_de_autorizacion(p_accion text)
returns boolean
language sql
immutable
set search_path to 'pg_temp'
as $f$
  select coalesce(p_accion like '✅ Cliente aprobó la prueba%' or p_accion like '✅ Cliente autorizó sin ver prueba%' or p_accion like '✅ Cliente firmó la prueba%'
      or p_accion like '✅ Prueba aprobada%' or p_accion like '✅ Cliente autorizó sin prueba de color%' or p_accion like '✅ Reimpresión sin cambios de %', false)
$f$;

-- quién sube un archivo al depósito: Pre-prensa, Secretaría (Lupita), el vendedor (sólo a sus órdenes) y Dirección; la ruta es <orden>/<huella>.<jpg|png|webp|pdf>
create or replace function public.evidencia_puede_subir(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'cobranza', 'pg_temp'
as $f$
  select coalesce(cobranza.is_internal_employee(), false)
     and coalesce(public.pf_uid_role() in ('admin', 'preprensa', 'secretaria', 'vendedor'), false)
     and coalesce(p_ruta ~ '^[A-Za-z0-9_-]{1,40}/[0-9a-f]{64}\.(jpg|png|webp|pdf)$', false)
     and split_part(p_ruta, '/', 1) in (select public.pf_visible_order_ids())
$f$;

-- quién ve: los de PrintFlow (el vendedor, lo de sus órdenes; Dirección, también lo de una orden que ya no existe)
create or replace function public.evidencia_puede_ver(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'cobranza', 'pg_temp'
as $f$
  select coalesce(cobranza.is_internal_employee(), false)
     and coalesce(public.pf_uid_role() in ('admin', 'preprensa', 'german', 'produccion', 'secretaria', 'karla', 'vendedor', 'visor'), false)
     and (public.pf_uid_role() = 'admin' or split_part(coalesce(p_ruta, ''), '/', 1) in (select public.pf_visible_order_ids()))
$f$;

-- ── 2. la tabla ──
create table if not exists public.evidencias_autorizacion (
  id uuid primary key default gen_random_uuid(),
  order_id text not null,                        -- sin llave a orders: la evidencia es el registro de la ISO y se queda aunque se borre la orden
  production_number text,                        -- el folio de la orden cuando se subió
  autorizacion_tl_id bigint not null,            -- el renglón «✅ …» de order_timeline que respalda (sin llave, por lo mismo)
  autorizacion_texto text not null,              -- lo que decía ese renglón
  autorizacion_en timestamptz not null,          -- cuándo se escribió ese renglón (el reloj de la base)
  ruta text not null,                            -- <orden>/<huella>.<ext> en el depósito evidencias-autorizacion
  huella text not null,                          -- SHA-256 del archivo, en hexadecimal
  nombre text not null,                          -- como se llamaba el archivo que se escogió (o «captura» / «foto»)
  tipo text not null,
  bytes bigint not null,
  origen text not null,                          -- foto (la cámara), archivo, captura (Ctrl+V)
  subida_por uuid not null,                      -- la sesión (auth.uid())
  subida_por_usuario text,                       -- su usuario de PrintFlow
  subida_en timestamptz not null default now(),
  anulada_en timestamptz,                        -- «No es de esta orden»: cuándo, quién y por qué (sigue en el historial y no cuenta)
  anulada_por uuid,
  anulada_por_usuario text,
  anulada_motivo text,
  constraint evidencias_autorizacion_huella check (huella ~ '^[0-9a-f]{64}$'),
  constraint evidencias_autorizacion_tipo check (tipo in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  constraint evidencias_autorizacion_bytes check (bytes > 0 and bytes <= 15728640),
  constraint evidencias_autorizacion_origen check (origen in ('foto', 'archivo', 'captura')),
  constraint evidencias_autorizacion_ruta check (ruta = order_id || '/' || huella || '.' || case tipo when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' else 'pdf' end),
  constraint evidencias_autorizacion_nombre check (char_length(btrim(nombre)) between 1 and 200),
  constraint evidencias_autorizacion_anulada check ((anulada_en is null) = (anulada_por is null) and (anulada_en is null) = (anulada_motivo is null)
                                                    and (anulada_motivo is null or char_length(btrim(anulada_motivo)) between 5 and 500))
);
create unique index if not exists evidencias_autorizacion_una_vez on public.evidencias_autorizacion (autorizacion_tl_id, huella) where anulada_en is null;
create index if not exists evidencias_autorizacion_orden on public.evidencias_autorizacion (order_id);

-- sólo se agrega: nada se borra (ni con truncate), y lo único que cambia, una vez, es la marca «No es de esta orden»
create or replace function public.evidencias_autorizacion_solo_agrega()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $f$
begin
  if tg_op in ('DELETE', 'TRUNCATE') then
    raise exception 'La evidencia no se borra: si no es de esta orden, se marca «No es de esta orden».' using errcode = '42501';
  end if;
  if old.anulada_en is not null or new.anulada_en is null
     or (to_jsonb(new) - array['anulada_en', 'anulada_por', 'anulada_por_usuario', 'anulada_motivo']) is distinct from
        (to_jsonb(old) - array['anulada_en', 'anulada_por', 'anulada_por_usuario', 'anulada_motivo']) then
    raise exception 'La evidencia no se cambia: lo único que se hace, una vez, es marcarla «No es de esta orden».' using errcode = '42501';
  end if;
  return new;
end
$f$;
drop trigger if exists evidencias_autorizacion_solo_agrega on public.evidencias_autorizacion;
create trigger evidencias_autorizacion_solo_agrega before update or delete on public.evidencias_autorizacion
  for each row execute function public.evidencias_autorizacion_solo_agrega();
drop trigger if exists evidencias_autorizacion_sin_truncate on public.evidencias_autorizacion;
create trigger evidencias_autorizacion_sin_truncate before truncate on public.evidencias_autorizacion
  for each statement execute function public.evidencias_autorizacion_solo_agrega();

alter table public.evidencias_autorizacion enable row level security;
revoke all on public.evidencias_autorizacion from public, anon, authenticated;
grant select on public.evidencias_autorizacion to authenticated;
grant all on public.evidencias_autorizacion to service_role;
drop policy if exists evidencias_autorizacion_ver on public.evidencias_autorizacion;
create policy evidencias_autorizacion_ver on public.evidencias_autorizacion for select to authenticated
  using (coalesce(cobranza.is_internal_employee() and public.pf_uid_role() in ('admin', 'preprensa', 'german', 'produccion', 'secretaria', 'karla', 'vendedor', 'visor'), false)
         and (public.pf_uid_role() = 'admin' or order_id in (select public.pf_visible_order_ids())));
-- (sin políticas de insert, update ni delete: se escribe sólo por evidencia_agregar y evidencia_no_es_de_esta_orden)

-- ── 3. registrar un archivo que ya está en el depósito ──
create or replace function public.evidencia_agregar(p_order_id text, p_ruta text, p_huella text, p_nombre text, p_tipo text, p_bytes bigint, p_origen text,
                                                   p_autorizacion_tl_id bigint default null)
returns public.evidencias_autorizacion
language plpgsql
security definer
set search_path to 'public', 'cobranza', 'pg_temp'
as $f$
declare
  v_uid uuid := auth.uid();
  v_rol text := public.pf_uid_role();
  v_orden record;
  v_aut record;
  v_obj record;
  v_ext text;
  v_fila public.evidencias_autorizacion;
begin
  if v_uid is null or not coalesce(cobranza.is_internal_employee(), false) or v_rol is null or v_rol not in ('admin', 'preprensa', 'secretaria', 'vendedor') then
    raise exception 'Tu usuario no puede agregar evidencia.' using errcode = '42501';
  end if;
  select o.id, o.production_number, o.proof_approved, o.stage, o.cancelled_at into v_orden from public.orders o where o.id = p_order_id;
  if not found then
    raise exception 'No encuentro la orden %.', coalesce(p_order_id, '(sin orden)') using errcode = 'P0002';
  end if;
  if v_rol = 'vendedor' and p_order_id not in (select public.pf_visible_order_ids()) then
    raise exception 'Sólo puedes agregar evidencia a tus órdenes.' using errcode = '42501';
  end if;
  if v_orden.proof_approved is null then
    raise exception '% no tiene una autorización del cliente vigente: primero se registra cómo autorizó.', coalesce(v_orden.production_number, 'La orden') using errcode = 'P0001';
  end if;
  -- la autorización vigente: el último renglón de autorización de su bitácora
  select t.id, t.action, t.created_at into v_aut
    from public.order_timeline t
   where t.order_id = p_order_id and public.es_renglon_de_autorizacion(t.action)
   order by t.created_at desc, t.id desc
   limit 1;
  if not found then
    raise exception '% no tiene en su historial el renglón de su autorización.', coalesce(v_orden.production_number, 'La orden') using errcode = 'P0001';
  end if;
  if v_aut.action like '✅ Reimpresión sin cambios de %' then
    raise exception '% es reimpresión: su autorización es la de la orden de antes y no lleva evidencia.', coalesce(v_orden.production_number, 'La orden') using errcode = 'P0001';
  end if;
  if p_autorizacion_tl_id is not null and p_autorizacion_tl_id <> v_aut.id then
    raise exception 'La autorización de % cambió mientras subías la evidencia: vuelve a abrir la orden.', coalesce(v_orden.production_number, 'la orden') using errcode = 'P0001';
  end if;
  -- el archivo: de esta orden, con su huella en el nombre, y ya en el depósito con el tamaño que se dice
  v_ext := case p_tipo when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' when 'application/pdf' then 'pdf' end;
  if v_ext is null then
    raise exception 'La evidencia va en imagen (JPG, PNG o WEBP) o en PDF.' using errcode = 'P0001';
  end if;
  if coalesce(p_huella, '') !~ '^[0-9a-f]{64}$' or p_ruta is distinct from p_order_id || '/' || p_huella || '.' || v_ext then
    raise exception 'La ruta del archivo no es la de esta orden.' using errcode = 'P0001';
  end if;
  if coalesce(p_origen, '') not in ('foto', 'archivo', 'captura') then
    raise exception 'No sé de dónde vino el archivo (foto, archivo o captura).' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_nombre, ''))) = 0 then
    raise exception 'El archivo no trae nombre.' using errcode = 'P0001';
  end if;
  select (o.metadata ->> 'size')::bigint as tam into v_obj
    from storage.objects o
   where o.bucket_id = 'evidencias-autorizacion' and o.name = p_ruta;
  if not found then
    raise exception 'El archivo no llegó al depósito: vuelve a subirlo.' using errcode = 'P0001';
  end if;
  if v_obj.tam is distinct from p_bytes then
    raise exception 'El archivo del depósito no es del tamaño del que se subió: vuelve a subirlo.' using errcode = 'P0001';
  end if;
  -- el mismo archivo para la misma autorización, una vez (dos clics, o dos personas con la misma foto)
  insert into public.evidencias_autorizacion (order_id, production_number, autorizacion_tl_id, autorizacion_texto, autorizacion_en, ruta, huella, nombre, tipo, bytes, origen,
                                              subida_por, subida_por_usuario)
  values (p_order_id, v_orden.production_number, v_aut.id, v_aut.action, v_aut.created_at, p_ruta, p_huella, left(btrim(p_nombre), 200), p_tipo, p_bytes, p_origen,
          v_uid, public.pf_uid_username())
  on conflict (autorizacion_tl_id, huella) where anulada_en is null do nothing
  returning * into v_fila;
  if not found then
    select * into v_fila from public.evidencias_autorizacion e where e.autorizacion_tl_id = v_aut.id and e.huella = p_huella and e.anulada_en is null;
  end if;
  return v_fila;
end
$f$;

-- ── 4. «No es de esta orden» ──
create or replace function public.evidencia_no_es_de_esta_orden(p_id uuid, p_motivo text)
returns public.evidencias_autorizacion
language plpgsql
security definer
set search_path to 'public', 'cobranza', 'pg_temp'
as $f$
declare
  v_uid uuid := auth.uid();
  v_rol text := public.pf_uid_role();
  v_fila public.evidencias_autorizacion;
begin
  if v_uid is null or not coalesce(cobranza.is_internal_employee(), false) or v_rol is null or v_rol not in ('admin', 'preprensa', 'secretaria', 'vendedor') then
    raise exception 'Tu usuario no puede marcar evidencia.' using errcode = '42501';
  end if;
  select * into v_fila from public.evidencias_autorizacion e where e.id = p_id for update;
  if not found then
    raise exception 'No encuentro esa evidencia.' using errcode = 'P0002';
  end if;
  if v_rol = 'vendedor' and v_fila.order_id not in (select public.pf_visible_order_ids()) then
    raise exception 'Sólo puedes marcar la evidencia de tus órdenes.' using errcode = '42501';
  end if;
  if v_rol in ('secretaria', 'vendedor') and v_fila.subida_por is distinct from v_uid then
    raise exception 'La marcan Pre-prensa, Dirección o quien la subió.' using errcode = '42501';
  end if;
  if v_fila.anulada_en is not null then
    raise exception 'Ya estaba marcada «No es de esta orden».' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Escribe por qué no es de esta orden (5 letras o más).' using errcode = 'P0001';
  end if;
  update public.evidencias_autorizacion
     set anulada_en = now(), anulada_por = v_uid, anulada_por_usuario = public.pf_uid_username(), anulada_motivo = left(btrim(p_motivo), 500)
   where id = p_id
  returning * into v_fila;
  return v_fila;
end
$f$;

-- ── 5. las que les falta la evidencia ──
create or replace function public.evidencias_que_faltan()
returns table (order_id text, production_number text, cliente text, etapa text, autorizacion_tl_id bigint, autorizacion_texto text, autorizacion_en timestamptz)
language sql
stable
security definer
set search_path to 'public', 'cobranza', 'pg_temp'
as $f$
  with ult as (   -- la última autorización de cada orden, desde que se pide la evidencia
    select distinct on (t.order_id) t.order_id, t.id, t.action, t.created_at
      from public.order_timeline t
     where t.created_at >= public.evidencia_desde() and public.es_renglon_de_autorizacion(t.action)
     order by t.order_id, t.created_at desc, t.id desc
  )
  select o.id, o.production_number, coalesce(o.client_company, o.client), o.stage, u.id, u.action, u.created_at
    from ult u
    join public.orders o on o.id = u.order_id
   where coalesce(cobranza.is_internal_employee(), false)
     and coalesce(public.pf_uid_role() in ('admin', 'preprensa', 'german', 'produccion', 'secretaria', 'karla', 'vendedor', 'visor'), false)
     and (public.pf_uid_role() is distinct from 'vendedor' or o.id in (select public.pf_visible_order_ids()))
     and o.proof_approved is not null and o.cancelled_at is null and coalesce(o.stage, '') not like '%cancel%'
     and u.action not like '✅ Reimpresión sin cambios de %'
     and not exists (select 1 from public.evidencias_autorizacion e where e.autorizacion_tl_id = u.id and e.anulada_en is null)
   order by u.created_at
$f$;

-- ── 6. «Indicadores del mes»: las autorizaciones y su evidencia (lo demás, letra por letra como estaba: v10.84.198 y v10.84.199) ──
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
  ), aut as (   -- v10.84.203 — la última autorización del cliente de cada orden en el mes, y si tiene su evidencia (sin contar la marcada «No es de esta orden»)
    select distinct on (t.order_id) t.order_id, t.action, t.created_at >= public.evidencia_desde() pide,
           exists (select 1 from public.evidencias_autorizacion e where e.autorizacion_tl_id = t.id and e.anulada_en is null) con
    from public.order_timeline t
    where t.created_at >= t1 and t.created_at < t2 and public.es_renglon_de_autorizacion(t.action)
    order by t.order_id, t.created_at desc, t.id desc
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
    'diseno', (select jsonb_build_object('salidas', count(*)::int, 'con_autorizacion', count(*) filter (where action like '✅ %')::int) from dis),
    'autorizaciones', (select jsonb_build_object('n', count(*)::int, 'piden', count(*) filter (where pide)::int, 'con_evidencia', count(*) filter (where con)::int,
                                                  'con_evidencia_piden', count(*) filter (where pide and con)::int,
                                                  'desde', to_char(public.evidencia_desde() at time zone 'America/Mexico_City', 'YYYY-MM-DD'))
                       from aut where action not like '✅ Reimpresión sin cambios de %')
  ) into r;
  return r;
end
$function$;

-- ── permisos de las funciones (regla 5: nacen con EXECUTE para PUBLIC y anon; Supabase además se lo da a authenticated) ──
revoke all on function public.evidencia_desde() from public, anon;
revoke all on function public.es_renglon_de_autorizacion(text) from public, anon;
revoke all on function public.evidencia_puede_subir(text) from public, anon;
revoke all on function public.evidencia_puede_ver(text) from public, anon;
revoke all on function public.evidencias_autorizacion_solo_agrega() from public, anon, authenticated;
revoke all on function public.evidencia_agregar(text, text, text, text, text, bigint, text, bigint) from public, anon;
revoke all on function public.evidencia_no_es_de_esta_orden(uuid, text) from public, anon;
revoke all on function public.evidencias_que_faltan() from public, anon;
grant execute on function public.evidencia_desde() to authenticated, service_role;
grant execute on function public.es_renglon_de_autorizacion(text) to authenticated, service_role;
grant execute on function public.evidencia_puede_subir(text) to authenticated, service_role;
grant execute on function public.evidencia_puede_ver(text) to authenticated, service_role;
grant execute on function public.evidencia_agregar(text, text, text, text, text, bigint, text, bigint) to authenticated, service_role;
grant execute on function public.evidencia_no_es_de_esta_orden(uuid, text) to authenticated, service_role;
grant execute on function public.evidencias_que_faltan() to authenticated, service_role;
-- indicadores_calcular conserva sus permisos (create or replace no los cambia): sólo service_role y quien la llama por dentro (v10.84.195b)

-- ── 7. el tiempo real ──
do $pub$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'evidencias_autorizacion') then
    execute 'alter publication supabase_realtime add table public.evidencias_autorizacion';
  end if;
end $pub$;

-- ── 8. las políticas del depósito, al final (Central, 13-dic): CREATE POLICY toma un candado exclusivo sobre storage.objects hasta el commit, y mientras
--    tanto nadie lee ni sube archivos en ninguna app. Aquí dura lo menos posible ──
drop policy if exists evidencias_suben on storage.objects;
create policy evidencias_suben on storage.objects for insert to authenticated
  with check (bucket_id = 'evidencias-autorizacion' and public.evidencia_puede_subir(name));
drop policy if exists evidencias_leen on storage.objects;
create policy evidencias_leen on storage.objects for select to authenticated
  using (bucket_id = 'evidencias-autorizacion' and public.evidencia_puede_ver(name));
-- (sin política de update ni de delete para este depósito: nadie reemplaza ni borra; subir con upsert también pide update, así que tampoco)

insert into supabase_migrations.schema_migrations (version, name) values (to_char(clock_timestamp() at time zone 'UTC', 'YYYYMMDDHH24MISS'), 'v10_84_203_evidencia_de_autorizacion') on conflict do nothing;
commit;
select (select count(*) from storage.buckets where id = 'evidencias-autorizacion' and not public) deposito_privado,
       (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname in ('evidencias_suben', 'evidencias_leen')) politicas_del_deposito,
       (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and qual like '%evidencias-autorizacion%' and cmd in ('UPDATE', 'DELETE')) para_cambiar_o_borrar,
       has_function_privilege('anon', 'public.evidencia_agregar(text, text, text, text, text, bigint, text, bigint)', 'execute') anon_agrega,
       has_function_privilege('authenticated', 'public.evidencia_agregar(text, text, text, text, text, bigint, text, bigint)', 'execute') sesion_agrega,
       (select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'evidencias_autorizacion') en_tiempo_real,
       (select name from supabase_migrations.schema_migrations where name = 'v10_84_203_evidencia_de_autorizacion') registrada;
