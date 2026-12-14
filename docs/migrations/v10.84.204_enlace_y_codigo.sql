-- v10.84.204 — La autorización del cliente por enlace y las fotos con el celular: la parte 2 de la evidencia de cada autorización del cliente (ISO 9001 8.2.3
-- y 8.6). Marcelo, 13-dic-2026, por Central: «sí, van todas las recomendadas». Lo que se decidió y cómo funciona: docs/autorizacion-por-enlace.md.
-- (APLICADA el 13-dic-2026 a las 22:54:08, hora de México, por la API de administración en una sola transacción (1,051 ms), con el OK escrito de Marcelo de
--  las 22:49:51 («Sí aplica la v10.84.204, …») y el YA de Central de las 22:53: versión 20261214045408. Antes, sólo leyendo, evidencia_agregar era la de la
--  203 (md5 7074d8fe9a21540afabeb41168bf66b7); después es 03b024b7cfc1c24a279a5b56d15603ff. El ensayo (node docs/migrations/v10.84.204_ensayar.mjs, 49 de 49
--  y 16 sabotajes) se corrió ANTES de aplicarla: ahora ya no tiene contra qué ensayar. La vuelta atrás: v10.84.204_enlace_y_codigo_vuelta_atras.sql.)
--
-- Qué hace:
--   1. Dos depósitos privados: «pruebas-cliente» (la versión que ve el cliente; sólo se agrega) y «fotos-celular» (lo que sube el celular de Pre-prensa con el
--      código; de paso: la app lo baja y lo guarda como evidencia). La firma del cliente va al de la parte 1, «evidencias-autorizacion».
--   2. Las tablas, sin llave a orders (como la evidencia: son el registro de la ISO y se quedan aunque se borre la orden):
--      pruebas_cliente (cada versión, con su huella), enlaces_cliente (sólo la huella del enlace: el enlace no se guarda; vale 7 días; uno vivo por orden),
--      decisiones_cliente (lo que decidió el cliente; sólo se agrega), codigos_foto (10 minutos, una orden, hasta 5 fotos), fotos_celular (lo que llegó; se
--      queda: nada se borra sin el OK de Marcelo) e intentos_publicos (frena a quien prueba enlaces al azar, sin guardar su IP).
--   3. Para la app, con sesión: prueba_cliente_agregar, enlace_crear, enlace_anular, codigo_foto_crear y codigo_foto_cerrar. Mandan Pre-prensa, Secretaría,
--      Dirección y el vendedor (sólo a sus órdenes), sólo con la orden en Diseño o esperando al cliente.
--   4. Para la función pública evidencia-publica, sólo service_role (ni anon ni authenticated): publico_enlace_abrir, publico_enlace_decidir,
--      publico_codigo_abrir y publico_foto_registrar. La decisión del cliente NO mueve la orden (la decisión 1 de Marcelo): deja su renglón «📝 …» en la
--      bitácora (no «✅»: ése es el de la autorización que registra Pre-prensa) y avisa a Pre-prensa y a quien mandó el enlace. Fuera de horario la base
--      descarta los avisos (skip_silent_window_notifications): la decisión se ve igual en la orden.
--   5. La evidencia acepta dos orígenes más: «enlace» (la firma de una decisión del cliente de esa orden) y «celular» (una foto que llegó del celular para
--      esa orden). Lo demás de evidencia_agregar, igual que en la 203.
--   6. decisiones_cliente, en el tiempo real (supabase_realtime): la orden se entera en cuanto el cliente decide.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '20s';

-- ── 1. los depósitos ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pruebas-cliente', 'pruebas-cliente', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
       ('fotos-celular', 'fotos-celular', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- ── 2. las tablas ──
-- cada versión de la prueba que se le manda al cliente (lo que vio)
create table if not exists public.pruebas_cliente (
  id uuid primary key default gen_random_uuid(),
  order_id text not null,
  production_number text,
  version int not null,                          -- 1, 2, 3… por orden
  ruta text not null,                            -- <orden>/<huella>.<ext> en el depósito pruebas-cliente
  huella text not null,                          -- SHA-256 del archivo
  nombre text not null,
  tipo text not null,
  bytes bigint not null,
  subida_por uuid not null,
  subida_por_usuario text,
  subida_en timestamptz not null default now(),
  constraint pruebas_cliente_version check (version >= 1),
  constraint pruebas_cliente_huella check (huella ~ '^[0-9a-f]{64}$'),
  constraint pruebas_cliente_tipo check (tipo in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  constraint pruebas_cliente_bytes check (bytes > 0 and bytes <= 10485760),
  constraint pruebas_cliente_ruta check (ruta = order_id || '/' || huella || '.' || case tipo when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' else 'pdf' end),
  constraint pruebas_cliente_nombre check (char_length(btrim(nombre)) between 1 and 200)
);
create unique index if not exists pruebas_cliente_ruta_una on public.pruebas_cliente (ruta);
create unique index if not exists pruebas_cliente_version_una on public.pruebas_cliente (order_id, version);

-- el enlace que se le manda al cliente: la base guarda sólo su huella (quien tenga el enlace, decide por el cliente: por eso no se guarda ni se vuelve a enseñar)
create table if not exists public.enlaces_cliente (
  id uuid primary key default gen_random_uuid(),
  order_id text not null,
  production_number text,
  prueba_id uuid not null references public.pruebas_cliente (id),
  token_huella text not null,                    -- SHA-256 del enlace
  creado_por uuid not null,
  creado_por_usuario text,
  creado_por_rol text not null,                  -- a quién se avisa cuando decide, y qué dice «Te la manda…»
  creado_por_nombre text,
  creado_en timestamptz not null default now(),
  vence_en timestamptz not null,                 -- a los 7 días (la decisión 4)
  abierto_en timestamptz,                        -- la primera vez que se abrió
  ultima_apertura timestamptz,
  aperturas int not null default 0,
  decidido_en timestamptz,
  anulado_en timestamptz,                        -- apagado: por otro enlace, por una versión nueva o a mano
  anulado_por uuid,
  anulado_por_usuario text,
  anulado_motivo text,
  constraint enlaces_cliente_token check (token_huella ~ '^[0-9a-f]{64}$'),
  constraint enlaces_cliente_vence check (vence_en > creado_en),
  constraint enlaces_cliente_motivo check ((anulado_en is null) = (anulado_motivo is null) and (anulado_motivo is null or anulado_motivo in ('nuevo_enlace', 'nueva_version', 'a_mano'))),
  constraint enlaces_cliente_uno_u_otro check (decidido_en is null or anulado_en is null),
  constraint enlaces_cliente_aperturas check (aperturas >= 0)
);
create unique index if not exists enlaces_cliente_token_uno on public.enlaces_cliente (token_huella);
create unique index if not exists enlaces_cliente_uno_vivo on public.enlaces_cliente (order_id) where decidido_en is null and anulado_en is null;
create index if not exists enlaces_cliente_orden on public.enlaces_cliente (order_id);

-- lo que decidió el cliente: la evidencia (sólo se agrega)
create table if not exists public.decisiones_cliente (
  id uuid primary key default gen_random_uuid(),
  enlace_id uuid not null references public.enlaces_cliente (id),
  order_id text not null,
  production_number text,
  prueba_id uuid not null references public.pruebas_cliente (id),
  prueba_version int not null,
  prueba_huella text not null,                   -- la versión que vio
  prueba_tipo text not null,
  decision text not null,                        -- autorizo | con_cambios | no_autorizo
  revisado text[] not null default '{}',         -- lo que palomeó
  pdf_revisado boolean not null default false,   -- con un PDF: dijo que lo revisó completo
  cambios text,
  nombre text not null,
  puesto text not null,
  firma_ruta text,                               -- <orden>/<huella>.png en evidencias-autorizacion (la imagen del trazo: sin velocidad ni presión)
  firma_huella text,
  firma_bytes bigint,
  ip text,                                       -- la decisión 6: la IP y el navegador, como evidencia
  navegador text,
  decidida_en timestamptz not null default now(),
  constraint decisiones_cliente_decision check (decision in ('autorizo', 'con_cambios', 'no_autorizo')),
  constraint decisiones_cliente_revisado check (revisado <@ array['textos', 'datos', 'medidas', 'colores', 'logos', 'acabados', 'frente_vuelta', 'cantidad']::text[]),
  constraint decisiones_cliente_autorizo_revisa_todo check (decision <> 'autorizo' or revisado @> array['textos', 'datos', 'medidas', 'colores', 'logos', 'acabados', 'frente_vuelta', 'cantidad']::text[]),
  constraint decisiones_cliente_cambios check (case when decision = 'autorizo' then cambios is null else char_length(btrim(coalesce(cambios, ''))) between 3 and 2000 end),
  constraint decisiones_cliente_nombre check (char_length(btrim(nombre)) between 3 and 120),
  constraint decisiones_cliente_puesto check (char_length(btrim(puesto)) between 2 and 80),
  constraint decisiones_cliente_firma check (case when decision = 'no_autorizo' then firma_ruta is null and firma_huella is null and firma_bytes is null
                                                 else coalesce(firma_huella ~ '^[0-9a-f]{64}$' and firma_ruta = order_id || '/' || firma_huella || '.png' and firma_bytes between 1 and 307200, false) end),
  constraint decisiones_cliente_pdf check (prueba_tipo <> 'application/pdf' or decision = 'no_autorizo' or pdf_revisado),
  constraint decisiones_cliente_huella check (prueba_huella ~ '^[0-9a-f]{64}$'),
  constraint decisiones_cliente_ip check (ip is null or char_length(ip) <= 64),
  constraint decisiones_cliente_navegador check (navegador is null or char_length(navegador) <= 400)
);
create unique index if not exists decisiones_cliente_una_por_enlace on public.decisiones_cliente (enlace_id);
create index if not exists decisiones_cliente_orden on public.decisiones_cliente (order_id);

-- el código para que el celular de Pre-prensa mande fotos sin entrar a PrintFlow (la decisión 7)
create table if not exists public.codigos_foto (
  id uuid primary key default gen_random_uuid(),
  order_id text not null,
  production_number text,
  codigo_huella text not null,
  creado_por uuid not null,
  creado_por_usuario text,
  creado_en timestamptz not null default now(),
  vence_en timestamptz not null,
  max_fotos int not null default 5,
  fotos int not null default 0,
  cerrado_en timestamptz,
  cerrado_motivo text,                           -- ventana (se cerró), registrada, otro_codigo
  constraint codigos_foto_huella check (codigo_huella ~ '^[0-9a-f]{64}$'),
  constraint codigos_foto_fotos check (max_fotos between 1 and 5 and fotos between 0 and max_fotos),
  constraint codigos_foto_vence check (vence_en > creado_en),
  constraint codigos_foto_motivo check ((cerrado_en is null) = (cerrado_motivo is null) and (cerrado_motivo is null or cerrado_motivo in ('ventana', 'registrada', 'otro_codigo')))
);
create unique index if not exists codigos_foto_huella_una on public.codigos_foto (codigo_huella);
create unique index if not exists codigos_foto_uno_vivo on public.codigos_foto (order_id, creado_por) where cerrado_en is null;

-- lo que llegó del celular (se queda: la que nunca se registró se ofrece la siguiente vez que se abre la evidencia de la orden)
create table if not exists public.fotos_celular (
  id uuid primary key default gen_random_uuid(),
  codigo_id uuid not null references public.codigos_foto (id),
  order_id text not null,
  ruta text not null,                            -- <orden>/<huella>.<ext> en el depósito fotos-celular
  huella text not null,
  tipo text not null,
  bytes bigint not null,
  ip text,
  navegador text,
  subida_en timestamptz not null default now(),
  constraint fotos_celular_huella check (huella ~ '^[0-9a-f]{64}$'),
  constraint fotos_celular_tipo check (tipo in ('image/jpeg', 'image/png', 'image/webp')),
  constraint fotos_celular_bytes check (bytes > 0 and bytes <= 10485760),
  constraint fotos_celular_ruta check (ruta = order_id || '/' || huella || '.' || case tipo when 'image/jpeg' then 'jpg' when 'image/png' then 'png' else 'webp' end),
  constraint fotos_celular_ip check (ip is null or char_length(ip) <= 64),
  constraint fotos_celular_navegador check (navegador is null or char_length(navegador) <= 400)
);
create unique index if not exists fotos_celular_una_por_codigo on public.fotos_celular (codigo_id, huella);
create index if not exists fotos_celular_orden on public.fotos_celular (order_id);

-- los intentos fallidos de las páginas públicas: la huella de la IP con el día (frena sin guardar la IP), y se borran al día
create table if not exists public.intentos_publicos (
  id bigint generated always as identity primary key,
  ip_huella text not null,
  que text not null,
  cuando timestamptz not null default now(),
  constraint intentos_publicos_que check (que in ('enlace', 'codigo'))
);
create index if not exists intentos_publicos_ip on public.intentos_publicos (ip_huella, cuando);
create index if not exists intentos_publicos_cuando on public.intentos_publicos (cuando);

-- sólo se agrega: la versión que vio el cliente, su decisión y la foto que llegó no se cambian ni se borran (ni con truncate)
create or replace function public.cliente_solo_agrega()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $f$
begin
  raise exception '%', case tg_table_name
      when 'decisiones_cliente' then 'La decisión del cliente no se cambia ni se borra: es la evidencia de lo que decidió.'
      when 'pruebas_cliente' then 'La versión que vio el cliente no se cambia ni se borra.'
      else 'La foto que llegó del celular no se cambia ni se borra.' end
    using errcode = '42501';
end
$f$;
drop trigger if exists decisiones_cliente_solo_agrega on public.decisiones_cliente;
create trigger decisiones_cliente_solo_agrega before update or delete on public.decisiones_cliente for each row execute function public.cliente_solo_agrega();
drop trigger if exists decisiones_cliente_sin_truncate on public.decisiones_cliente;
create trigger decisiones_cliente_sin_truncate before truncate on public.decisiones_cliente for each statement execute function public.cliente_solo_agrega();
drop trigger if exists pruebas_cliente_solo_agrega on public.pruebas_cliente;
create trigger pruebas_cliente_solo_agrega before update or delete on public.pruebas_cliente for each row execute function public.cliente_solo_agrega();
drop trigger if exists pruebas_cliente_sin_truncate on public.pruebas_cliente;
create trigger pruebas_cliente_sin_truncate before truncate on public.pruebas_cliente for each statement execute function public.cliente_solo_agrega();
drop trigger if exists fotos_celular_solo_agrega on public.fotos_celular;
create trigger fotos_celular_solo_agrega before update or delete on public.fotos_celular for each row execute function public.cliente_solo_agrega();
drop trigger if exists fotos_celular_sin_truncate on public.fotos_celular;
create trigger fotos_celular_sin_truncate before truncate on public.fotos_celular for each statement execute function public.cliente_solo_agrega();

-- el enlace sólo cambia al abrirse, al decidirse o al apagarse, y lo hecho no se deshace (ni se borra)
create or replace function public.enlaces_cliente_cuida()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $f$
declare
  v_cambian text[] := array['abierto_en', 'ultima_apertura', 'aperturas', 'decidido_en', 'anulado_en', 'anulado_por', 'anulado_por_usuario', 'anulado_motivo'];
begin
  if tg_op in ('DELETE', 'TRUNCATE') then
    raise exception 'El enlace no se borra: se apaga.' using errcode = '42501';
  end if;
  if (to_jsonb(new) - v_cambian) is distinct from (to_jsonb(old) - v_cambian)
     or (old.decidido_en is not null and new.decidido_en is distinct from old.decidido_en)
     or (old.anulado_en is not null and (new.anulado_en, new.anulado_motivo) is distinct from (old.anulado_en, old.anulado_motivo))
     or (old.abierto_en is not null and new.abierto_en is distinct from old.abierto_en)
     or new.aperturas < old.aperturas then
    raise exception 'El enlace sólo cambia al abrirse, al decidirse o al apagarse, y lo hecho no se deshace.' using errcode = '42501';
  end if;
  return new;
end
$f$;
drop trigger if exists enlaces_cliente_cuida on public.enlaces_cliente;
create trigger enlaces_cliente_cuida before update or delete on public.enlaces_cliente for each row execute function public.enlaces_cliente_cuida();
drop trigger if exists enlaces_cliente_sin_truncate on public.enlaces_cliente;
create trigger enlaces_cliente_sin_truncate before truncate on public.enlaces_cliente for each statement execute function public.enlaces_cliente_cuida();

-- quién ve (la sesión): lo del cliente, los de PrintFlow que ven la evidencia (el vendedor, sus órdenes); las fotos de paso, los que agregan evidencia
alter table public.pruebas_cliente enable row level security;
alter table public.enlaces_cliente enable row level security;
alter table public.decisiones_cliente enable row level security;
alter table public.codigos_foto enable row level security;
alter table public.fotos_celular enable row level security;
alter table public.intentos_publicos enable row level security;
revoke all on public.pruebas_cliente, public.enlaces_cliente, public.decisiones_cliente, public.codigos_foto, public.fotos_celular, public.intentos_publicos
  from public, anon, authenticated;
grant select on public.pruebas_cliente, public.enlaces_cliente, public.decisiones_cliente, public.codigos_foto, public.fotos_celular to authenticated;
grant all on public.pruebas_cliente, public.enlaces_cliente, public.decisiones_cliente, public.codigos_foto, public.fotos_celular, public.intentos_publicos to service_role;
drop policy if exists pruebas_cliente_ver on public.pruebas_cliente;
create policy pruebas_cliente_ver on public.pruebas_cliente for select to authenticated
  using (coalesce(cobranza.is_internal_employee() and public.pf_uid_role() in ('admin', 'preprensa', 'german', 'produccion', 'secretaria', 'karla', 'vendedor', 'visor'), false)
         and (public.pf_uid_role() = 'admin' or order_id in (select public.pf_visible_order_ids())));
drop policy if exists enlaces_cliente_ver on public.enlaces_cliente;
create policy enlaces_cliente_ver on public.enlaces_cliente for select to authenticated
  using (coalesce(cobranza.is_internal_employee() and public.pf_uid_role() in ('admin', 'preprensa', 'german', 'produccion', 'secretaria', 'karla', 'vendedor', 'visor'), false)
         and (public.pf_uid_role() = 'admin' or order_id in (select public.pf_visible_order_ids())));
drop policy if exists decisiones_cliente_ver on public.decisiones_cliente;
create policy decisiones_cliente_ver on public.decisiones_cliente for select to authenticated
  using (coalesce(cobranza.is_internal_employee() and public.pf_uid_role() in ('admin', 'preprensa', 'german', 'produccion', 'secretaria', 'karla', 'vendedor', 'visor'), false)
         and (public.pf_uid_role() = 'admin' or order_id in (select public.pf_visible_order_ids())));
drop policy if exists codigos_foto_ver on public.codigos_foto;
create policy codigos_foto_ver on public.codigos_foto for select to authenticated
  using (coalesce(cobranza.is_internal_employee() and public.pf_uid_role() in ('admin', 'preprensa', 'secretaria', 'vendedor'), false)
         and order_id in (select public.pf_visible_order_ids()));
drop policy if exists fotos_celular_ver on public.fotos_celular;
create policy fotos_celular_ver on public.fotos_celular for select to authenticated
  using (coalesce(cobranza.is_internal_employee() and public.pf_uid_role() in ('admin', 'preprensa', 'secretaria', 'vendedor'), false)
         and order_id in (select public.pf_visible_order_ids()));
-- (sin políticas de insert, update ni delete: se escribe sólo por las funciones; intentos_publicos, ni leer)

-- ── 3. para la app (con sesión) ──
-- registrar una versión que ya está en el depósito pruebas-cliente. El mismo archivo otra vez es la misma versión; una versión nueva apaga el enlace vivo.
create or replace function public.prueba_cliente_agregar(p_order_id text, p_ruta text, p_huella text, p_nombre text, p_tipo text, p_bytes bigint)
returns public.pruebas_cliente
language plpgsql
security definer
set search_path to 'public', 'cobranza', 'pg_temp'
as $f$
declare
  v_uid uuid := auth.uid();
  v_rol text := public.pf_uid_role();
  v_orden record;
  v_ext text;
  v_obj record;
  v_version int;
  v_fila public.pruebas_cliente;
begin
  if v_uid is null or not coalesce(cobranza.is_internal_employee(), false) or v_rol is null or v_rol not in ('admin', 'preprensa', 'secretaria', 'vendedor') then
    raise exception 'Tu usuario no puede mandarle la prueba al cliente.' using errcode = '42501';
  end if;
  select o.id, o.production_number, o.stage, o.cancelled_at into v_orden from public.orders o where o.id = p_order_id;
  if not found then
    raise exception 'No encuentro la orden %.', coalesce(p_order_id, '(sin orden)') using errcode = 'P0002';
  end if;
  if v_rol = 'vendedor' and p_order_id not in (select public.pf_visible_order_ids()) then
    raise exception 'Sólo puedes mandar la prueba de tus órdenes.' using errcode = '42501';
  end if;
  if v_orden.cancelled_at is not null or v_orden.stage not in ('design', 'proof_client') then
    raise exception '% no está esperando la autorización del cliente: ya está en otra etapa.', coalesce(v_orden.production_number, 'La orden') using errcode = 'P0001';
  end if;
  v_ext := case p_tipo when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' when 'application/pdf' then 'pdf' end;
  if v_ext is null then
    raise exception 'La prueba va en imagen (JPG, PNG o WEBP) o en PDF.' using errcode = 'P0001';
  end if;
  if coalesce(p_huella, '') !~ '^[0-9a-f]{64}$' or p_ruta is distinct from p_order_id || '/' || p_huella || '.' || v_ext then
    raise exception 'La ruta del archivo no es la de esta orden.' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_nombre, ''))) = 0 then
    raise exception 'El archivo no trae nombre.' using errcode = 'P0001';
  end if;
  select (o.metadata ->> 'size')::bigint as tam into v_obj from storage.objects o where o.bucket_id = 'pruebas-cliente' and o.name = p_ruta;
  if not found then
    raise exception 'La prueba no llegó al depósito: vuelve a subirla.' using errcode = 'P0001';
  end if;
  if v_obj.tam is distinct from p_bytes then
    raise exception 'El archivo del depósito no es del tamaño del que se subió: vuelve a subirlo.' using errcode = 'P0001';
  end if;
  -- el mismo archivo otra vez (dos clics, o la misma versión que se vuelve a escoger): la misma versión, sin apagar el enlace
  select * into v_fila from public.pruebas_cliente where ruta = p_ruta;
  if found then
    return v_fila;
  end if;
  perform pg_advisory_xact_lock(hashtext('pruebas_cliente:' || p_order_id));
  select * into v_fila from public.pruebas_cliente where ruta = p_ruta;   -- otro la registró mientras ésta esperaba
  if found then
    return v_fila;
  end if;
  select coalesce(max(version), 0) + 1 into v_version from public.pruebas_cliente where order_id = p_order_id;
  insert into public.pruebas_cliente (order_id, production_number, version, ruta, huella, nombre, tipo, bytes, subida_por, subida_por_usuario)
  values (p_order_id, v_orden.production_number, v_version, p_ruta, p_huella, left(btrim(p_nombre), 200), p_tipo, p_bytes, v_uid, public.pf_uid_username())
  returning * into v_fila;
  -- la decisión 4: el enlace vale hasta que haya otra versión
  update public.enlaces_cliente set anulado_en = now(), anulado_motivo = 'nueva_version', anulado_por = v_uid, anulado_por_usuario = public.pf_uid_username()
   where order_id = p_order_id and decidido_en is null and anulado_en is null;
  return v_fila;
end
$f$;

-- crear el enlace de la última versión: lo devuelve UNA vez (la base guarda su huella) y apaga el que hubiera
create or replace function public.enlace_crear(p_order_id text, p_prueba_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'cobranza', 'pg_temp'
as $f$
declare
  v_uid uuid := auth.uid();
  v_rol text := public.pf_uid_role();
  v_orden record;
  v_p public.pruebas_cliente;
  v_ultima int;
  v_token text;
  v_e public.enlaces_cliente;
begin
  if v_uid is null or not coalesce(cobranza.is_internal_employee(), false) or v_rol is null or v_rol not in ('admin', 'preprensa', 'secretaria', 'vendedor') then
    raise exception 'Tu usuario no puede mandarle el enlace al cliente.' using errcode = '42501';
  end if;
  select o.id, o.production_number, o.stage, o.cancelled_at into v_orden from public.orders o where o.id = p_order_id;
  if not found then
    raise exception 'No encuentro la orden %.', coalesce(p_order_id, '(sin orden)') using errcode = 'P0002';
  end if;
  if v_rol = 'vendedor' and p_order_id not in (select public.pf_visible_order_ids()) then
    raise exception 'Sólo puedes mandar el enlace de tus órdenes.' using errcode = '42501';
  end if;
  if v_orden.cancelled_at is not null or v_orden.stage not in ('design', 'proof_client') then
    raise exception '% no está esperando la autorización del cliente: ya está en otra etapa.', coalesce(v_orden.production_number, 'La orden') using errcode = 'P0001';
  end if;
  select * into v_p from public.pruebas_cliente where id = p_prueba_id and order_id = p_order_id;
  if not found then
    raise exception 'Esa versión de la prueba no es de %.', coalesce(v_orden.production_number, 'esta orden') using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('pruebas_cliente:' || p_order_id));
  select max(version) into v_ultima from public.pruebas_cliente where order_id = p_order_id;
  if v_p.version <> v_ultima then
    raise exception 'Hay una versión más nueva de la prueba (la %): manda ésa.', v_ultima using errcode = 'P0001';
  end if;
  update public.enlaces_cliente set anulado_en = now(), anulado_motivo = 'nuevo_enlace', anulado_por = v_uid, anulado_por_usuario = public.pf_uid_username()
   where order_id = p_order_id and decidido_en is null and anulado_en is null;
  -- 24 bytes al azar: 32 letras de base64 para direcciones (sin relleno)
  v_token := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_');
  insert into public.enlaces_cliente (order_id, production_number, prueba_id, token_huella, creado_por, creado_por_usuario, creado_por_rol, creado_por_nombre, vence_en)
  values (p_order_id, v_orden.production_number, v_p.id, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_uid, public.pf_uid_username(), v_rol,
          (select coalesce(nullif(btrim(u.display_name), ''), u.username) from public.users u where u.user_id = v_uid and u.active limit 1), now() + interval '7 days')
  returning * into v_e;
  insert into public.order_timeline (order_id, action, by_user, color)
  values (p_order_id, '🔗 Enlace al cliente para autorizar la prueba, versión ' || v_p.version || ' (vale 7 días)', v_rol, '#4a6572');
  return jsonb_build_object('enlace_id', v_e.id, 'token', v_token, 'vence_en', v_e.vence_en, 'version', v_p.version, 'creado_en', v_e.creado_en);
end
$f$;

-- apagar el enlace a mano (se mandó a quien no era); el que ya decidió no se apaga
create or replace function public.enlace_anular(p_enlace_id uuid)
returns public.enlaces_cliente
language plpgsql
security definer
set search_path to 'public', 'cobranza', 'pg_temp'
as $f$
declare
  v_uid uuid := auth.uid();
  v_rol text := public.pf_uid_role();
  v_e public.enlaces_cliente;
  v_version int;
begin
  if v_uid is null or not coalesce(cobranza.is_internal_employee(), false) or v_rol is null or v_rol not in ('admin', 'preprensa', 'secretaria', 'vendedor') then
    raise exception 'Tu usuario no puede apagar el enlace del cliente.' using errcode = '42501';
  end if;
  select * into v_e from public.enlaces_cliente where id = p_enlace_id for update;
  if not found then
    raise exception 'No encuentro ese enlace.' using errcode = 'P0002';
  end if;
  if v_rol = 'vendedor' and v_e.order_id not in (select public.pf_visible_order_ids()) then
    raise exception 'Sólo puedes apagar el enlace de tus órdenes.' using errcode = '42501';
  end if;
  if v_e.decidido_en is not null then
    raise exception 'El cliente ya decidió con ese enlace: ya no se puede apagar.' using errcode = 'P0001';
  end if;
  if v_e.anulado_en is not null then
    return v_e;   -- ya estaba apagado
  end if;
  update public.enlaces_cliente set anulado_en = now(), anulado_motivo = 'a_mano', anulado_por = v_uid, anulado_por_usuario = public.pf_uid_username()
   where id = v_e.id returning * into v_e;
  select p.version into v_version from public.pruebas_cliente p where p.id = v_e.prueba_id;
  insert into public.order_timeline (order_id, action, by_user, color)
  values (v_e.order_id, '🔗 Se apagó el enlace al cliente de la versión ' || coalesce(v_version::text, '?') || ' de la prueba', v_rol, '#8e8e93');
  return v_e;
end
$f$;

-- el código para el celular: 10 minutos, una orden, hasta 5 fotos; uno vivo por persona y orden
create or replace function public.codigo_foto_crear(p_order_id text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'cobranza', 'pg_temp'
as $f$
declare
  v_uid uuid := auth.uid();
  v_rol text := public.pf_uid_role();
  v_orden record;
  v_codigo text;
  v_c public.codigos_foto;
begin
  if v_uid is null or not coalesce(cobranza.is_internal_employee(), false) or v_rol is null or v_rol not in ('admin', 'preprensa', 'secretaria', 'vendedor') then
    raise exception 'Tu usuario no puede mandar fotos de la evidencia.' using errcode = '42501';
  end if;
  select o.id, o.production_number, o.cancelled_at into v_orden from public.orders o where o.id = p_order_id;
  if not found then
    raise exception 'No encuentro la orden %.', coalesce(p_order_id, '(sin orden)') using errcode = 'P0002';
  end if;
  if v_rol = 'vendedor' and p_order_id not in (select public.pf_visible_order_ids()) then
    raise exception 'Sólo puedes mandar fotos de tus órdenes.' using errcode = '42501';
  end if;
  if v_orden.cancelled_at is not null then
    raise exception '% está cancelada.', coalesce(v_orden.production_number, 'La orden') using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('codigos_foto:' || p_order_id || ':' || v_uid::text));
  update public.codigos_foto set cerrado_en = now(), cerrado_motivo = 'otro_codigo'
   where order_id = p_order_id and creado_por = v_uid and cerrado_en is null;
  v_codigo := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_');
  insert into public.codigos_foto (order_id, production_number, codigo_huella, creado_por, creado_por_usuario, vence_en)
  values (p_order_id, v_orden.production_number, encode(sha256(convert_to(v_codigo, 'UTF8')), 'hex'), v_uid, public.pf_uid_username(), now() + interval '10 minutes')
  returning * into v_c;
  return jsonb_build_object('codigo_id', v_c.id, 'codigo', v_codigo, 'vence_en', v_c.vence_en, 'max_fotos', v_c.max_fotos, 'ahora', now());
end
$f$;

-- cerrar el código: al cerrar la ventana o al registrar (lo cierra quien lo creó, o Dirección)
create or replace function public.codigo_foto_cerrar(p_codigo_id uuid, p_motivo text)
returns public.codigos_foto
language plpgsql
security definer
set search_path to 'public', 'cobranza', 'pg_temp'
as $f$
declare
  v_uid uuid := auth.uid();
  v_rol text := public.pf_uid_role();
  v_c public.codigos_foto;
begin
  if v_uid is null or not coalesce(cobranza.is_internal_employee(), false) or v_rol is null then
    raise exception 'Tu usuario no puede cerrar el código.' using errcode = '42501';
  end if;
  if coalesce(p_motivo, '') not in ('ventana', 'registrada') then
    raise exception 'No sé por qué se cierra el código (ventana o registrada).' using errcode = 'P0001';
  end if;
  select * into v_c from public.codigos_foto where id = p_codigo_id for update;
  if not found then
    raise exception 'No encuentro ese código.' using errcode = 'P0002';
  end if;
  if v_c.creado_por <> v_uid and v_rol <> 'admin' then
    raise exception 'Ese código lo abrió otra persona.' using errcode = '42501';
  end if;
  if v_c.cerrado_en is not null then
    return v_c;   -- ya estaba cerrado
  end if;
  update public.codigos_foto set cerrado_en = now(), cerrado_motivo = p_motivo where id = v_c.id returning * into v_c;
  return v_c;
end
$f$;

-- ── 4. para la función pública evidencia-publica (sólo service_role) ──
-- la IP con el día, en huella: frena a quien prueba enlaces al azar sin guardar su IP
create or replace function public.publico_ip_huella(p_ip text)
returns text
language sql
stable
set search_path to 'pg_temp'
as $f$ select encode(sha256(convert_to(coalesce(p_ip, '') || '|' || to_char(now() at time zone 'UTC', 'YYYY-MM-DD'), 'UTF8')), 'hex') $f$;

create or replace function public.publico_frenado(p_ip text)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $f$
  select count(*) >= 20 from public.intentos_publicos where ip_huella = public.publico_ip_huella(p_ip) and cuando > now() - interval '10 minutes'
$f$;

create or replace function public.publico_fallo(p_ip text, p_que text)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $f$
begin
  delete from public.intentos_publicos where cuando < now() - interval '1 day';
  insert into public.intentos_publicos (ip_huella, que) values (public.publico_ip_huella(p_ip), p_que);
end
$f$;

-- abrir el enlace: qué ve el cliente (y cuenta la apertura). La función pública firma la liga de la prueba sólo si está vigente o ya decidida.
create or replace function public.publico_enlace_abrir(p_token_huella text, p_ip text default null, p_contar boolean default true)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $f$
declare
  v_e public.enlaces_cliente;
  v_o record;
  v_p public.pruebas_cliente;
  v_d public.decisiones_cliente;
  v_estado text;
  v_ve boolean;
begin
  if public.publico_frenado(p_ip) then
    return jsonb_build_object('estado', 'demasiados');
  end if;
  if coalesce(p_token_huella, '') !~ '^[0-9a-f]{64}$' then
    perform public.publico_fallo(p_ip, 'enlace');
    return jsonb_build_object('estado', 'no_existe');
  end if;
  select * into v_e from public.enlaces_cliente where token_huella = p_token_huella;
  if not found then
    perform public.publico_fallo(p_ip, 'enlace');
    return jsonb_build_object('estado', 'no_existe');
  end if;
  select * into v_p from public.pruebas_cliente where id = v_e.prueba_id;
  select o.production_number, o.product, o.product_type, o.quantity, o.width_cm, o.height_cm, o.standard_size, o.colors, o.ink_front, o.ink_back, o.stage, o.cancelled_at
    into v_o from public.orders o where o.id = v_e.order_id;
  select * into v_d from public.decisiones_cliente where enlace_id = v_e.id;
  v_estado := case
    when v_d.id is not null then 'decidido'
    when v_e.anulado_en is not null then 'anulado'
    when now() >= v_e.vence_en then 'vencido'
    when v_o.stage is null or v_o.cancelled_at is not null or v_o.stage not in ('design', 'proof_client') then 'ya_no_espera'
    else 'vigente' end;
  v_ve := v_estado in ('vigente', 'decidido');
  if v_estado = 'vigente' and coalesce(p_contar, true) then
    update public.enlaces_cliente set aperturas = aperturas + 1, abierto_en = coalesce(abierto_en, now()), ultima_apertura = now() where id = v_e.id;
  end if;
  return jsonb_build_object(
    'estado', v_estado,
    'motivo', v_e.anulado_motivo,
    'ahora', now(),
    'order_id', case when v_ve then v_e.order_id end,
    'vence_en', v_e.vence_en,
    'orden', jsonb_build_object('folio', coalesce(v_o.production_number, v_e.production_number), 'producto', case when v_ve then v_o.product end,
                                'tipo', case when v_ve then v_o.product_type end, 'cantidad', case when v_ve then v_o.quantity end,
                                'ancho_cm', case when v_ve then v_o.width_cm end, 'alto_cm', case when v_ve then v_o.height_cm end,
                                'tamano', case when v_ve then v_o.standard_size end, 'tintas', case when v_ve then v_o.colors end,
                                'tinta_frente', case when v_ve then v_o.ink_front end, 'tinta_vuelta', case when v_ve then v_o.ink_back end),
    'remitente', jsonb_build_object('nombre', v_e.creado_por_nombre, 'rol', v_e.creado_por_rol),
    'prueba', jsonb_build_object('version', v_p.version, 'enviada_en', v_e.creado_en,
                                 'ruta', case when v_ve then v_p.ruta end, 'tipo', case when v_ve then v_p.tipo end,
                                 'nombre', case when v_ve then v_p.nombre end, 'huella', case when v_ve then v_p.huella end),
    'decision', case when v_d.id is null then null else jsonb_build_object(
                  'decision', v_d.decision, 'revisado', to_jsonb(v_d.revisado), 'pdf_revisado', v_d.pdf_revisado, 'cambios', v_d.cambios,
                  'nombre', v_d.nombre, 'puesto', v_d.puesto, 'firma_ruta', v_d.firma_ruta, 'decidida_en', v_d.decidida_en, 'version', v_d.prueba_version) end
  );
end
$f$;

-- decidir: valida todo otra vez (la página también lo hace), guarda la decisión, deja el renglón «📝 …» y avisa. La firma ya está en el depósito: la subió la
-- función pública antes de llamar. Si el cliente vuelve a mandar (se perdió la respuesta), contesta la decisión que ya está.
create or replace function public.publico_enlace_decidir(p_token_huella text, p_decision text, p_revisado text[], p_pdf_revisado boolean, p_cambios text,
                                                        p_nombre text, p_puesto text, p_firma_huella text, p_firma_bytes bigint, p_prueba_huella text,
                                                        p_ip text default null, p_navegador text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $f$
declare
  v_e public.enlaces_cliente;
  v_o record;
  v_p public.pruebas_cliente;
  v_d public.decisiones_cliente;
  v_nombre text := regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  v_puesto text := regexp_replace(btrim(coalesce(p_puesto, '')), '\s+', ' ', 'g');
  v_cambios text := nullif(btrim(coalesce(p_cambios, '')), '');
  v_revisado text[];
  v_firma_ruta text;
  v_obj record;
  v_quien text;
  v_texto text;
  v_aviso text;
  v_destino text;
begin
  if public.publico_frenado(p_ip) then
    return jsonb_build_object('estado', 'demasiados');
  end if;
  if coalesce(p_token_huella, '') !~ '^[0-9a-f]{64}$' then
    perform public.publico_fallo(p_ip, 'enlace');
    return jsonb_build_object('estado', 'no_existe');
  end if;
  select * into v_e from public.enlaces_cliente where token_huella = p_token_huella for update;
  if not found then
    perform public.publico_fallo(p_ip, 'enlace');
    return jsonb_build_object('estado', 'no_existe');
  end if;
  if v_e.decidido_en is not null then
    return public.publico_enlace_abrir(p_token_huella, p_ip, false);
  end if;
  if v_e.anulado_en is not null then
    return jsonb_build_object('estado', 'anulado', 'motivo', v_e.anulado_motivo);
  end if;
  if now() >= v_e.vence_en then
    return jsonb_build_object('estado', 'vencido', 'vence_en', v_e.vence_en);
  end if;
  select o.production_number, o.stage, o.cancelled_at into v_o from public.orders o where o.id = v_e.order_id;
  if v_o.stage is null or v_o.cancelled_at is not null or v_o.stage not in ('design', 'proof_client') then
    return jsonb_build_object('estado', 'ya_no_espera');
  end if;
  select * into v_p from public.pruebas_cliente where id = v_e.prueba_id;
  if p_prueba_huella is distinct from v_p.huella then
    return jsonb_build_object('estado', 'otra_version');
  end if;
  -- lo que pide cada decisión (la decisión 3: firma para autorizar; nombre y puesto, siempre)
  if p_decision is null or p_decision not in ('autorizo', 'con_cambios', 'no_autorizo') then
    raise exception 'No sé qué decidiste.' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct x order by x), '{}') into v_revisado from unnest(coalesce(p_revisado, '{}'::text[])) x;
  if not v_revisado <@ array['textos', 'datos', 'medidas', 'colores', 'logos', 'acabados', 'frente_vuelta', 'cantidad']::text[] then
    raise exception 'Lo que palomeaste no está en la lista.' using errcode = '22023';
  end if;
  if p_decision = 'no_autorizo' then
    v_revisado := '{}';
  end if;
  if p_decision = 'autorizo' and cardinality(v_revisado) <> 8 then
    raise exception 'Para autorizar, palomea los 8 puntos.' using errcode = '22023';
  end if;
  if p_decision = 'autorizo' then
    v_cambios := null;
  elsif char_length(coalesce(v_cambios, '')) < 3 then
    raise exception 'Escribe qué hay que cambiar.' using errcode = '22023';
  elsif char_length(v_cambios) > 2000 then
    raise exception 'Lo que hay que cambiar es muy largo: hasta 2000 letras.' using errcode = '22023';
  end if;
  if char_length(v_nombre) not between 3 and 120 then
    raise exception 'Escribe tu nombre.' using errcode = '22023';
  end if;
  if char_length(v_puesto) not between 2 and 80 then
    raise exception 'Escribe tu puesto.' using errcode = '22023';
  end if;
  if v_p.tipo = 'application/pdf' and p_decision <> 'no_autorizo' and not coalesce(p_pdf_revisado, false) then
    raise exception 'Abre el PDF y marca que lo revisaste completo.' using errcode = '22023';
  end if;
  if p_decision = 'no_autorizo' then
    if p_firma_huella is not null then
      raise exception 'No autorizar no lleva firma.' using errcode = '22023';
    end if;
  else
    if coalesce(p_firma_huella, '') !~ '^[0-9a-f]{64}$' then
      raise exception 'Falta tu firma.' using errcode = '22023';
    end if;
    v_firma_ruta := v_e.order_id || '/' || p_firma_huella || '.png';
    select (o.metadata ->> 'size')::bigint as tam into v_obj from storage.objects o where o.bucket_id = 'evidencias-autorizacion' and o.name = v_firma_ruta;
    if not found or v_obj.tam is distinct from p_firma_bytes then
      raise exception 'La firma no llegó completa: vuelve a mandarla.' using errcode = '22023';
    end if;
  end if;
  insert into public.decisiones_cliente (enlace_id, order_id, production_number, prueba_id, prueba_version, prueba_huella, prueba_tipo, decision, revisado, pdf_revisado,
                                         cambios, nombre, puesto, firma_ruta, firma_huella, firma_bytes, ip, navegador)
  values (v_e.id, v_e.order_id, v_o.production_number, v_p.id, v_p.version, v_p.huella, v_p.tipo, p_decision, v_revisado,
          coalesce(p_pdf_revisado, false) and v_p.tipo = 'application/pdf', v_cambios, v_nombre, v_puesto,
          v_firma_ruta, case when p_decision <> 'no_autorizo' then p_firma_huella end, case when p_decision <> 'no_autorizo' then p_firma_bytes end,
          left(nullif(btrim(coalesce(p_ip, '')), ''), 64), left(nullif(btrim(coalesce(p_navegador, '')), ''), 400))
  returning * into v_d;
  update public.enlaces_cliente set decidido_en = v_d.decidida_en where id = v_e.id;
  -- el renglón de la bitácora (no «✅»: la autorización la registra Pre-prensa, con la ventana llena) y los avisos
  v_quien := v_nombre || ' (' || v_puesto || ')';
  v_texto := '📝 El cliente respondió por el enlace: '
             || case p_decision when 'autorizo' then 'autorizó la prueba' when 'con_cambios' then 'autorizó con cambios la prueba' else 'no autorizó la prueba' end
             || ', versión ' || v_p.version || ' · ' || v_quien
             || case when v_cambios is null then ''
                     else ' · ' || case when p_decision = 'no_autorizo' then 'Qué corregir: ' else 'Cambios: ' end
                          || left(v_cambios, 300) || case when char_length(v_cambios) > 300 then '…' else '' end end;
  insert into public.order_timeline (order_id, action, by_user, color)
  values (v_e.order_id, v_texto, 'cliente', case p_decision when 'autorizo' then '#30a85a' when 'con_cambios' then '#e58a12' else '#e03b30' end);
  v_aviso := coalesce(v_o.production_number, 'La orden') || ': '
             || case p_decision when 'autorizo' then 'el cliente autorizó la prueba por el enlace'
                                when 'con_cambios' then 'el cliente autorizó la prueba con cambios por el enlace'
                                else 'el cliente no autorizó la prueba por el enlace' end
             || ' (' || v_quien || ')';
  insert into public.notifications (target_role, order_id, type, message, reason, by_user)
  values ('preprensa', v_e.order_id, 'cliente_decidio', v_aviso, left(v_cambios, 500), 'cliente');
  v_destino := case when v_e.creado_por_rol = 'vendedor' then v_e.creado_por_usuario else v_e.creado_por_rol end;   -- como notifKey en la app
  if v_destino is not null and v_destino <> 'preprensa' then
    insert into public.notifications (target_role, order_id, type, message, reason, by_user)
    values (v_destino, v_e.order_id, 'cliente_decidio', v_aviso, left(v_cambios, 500), 'cliente');
  end if;
  return public.publico_enlace_abrir(p_token_huella, p_ip, false);
end
$f$;

-- abrir el código de la foto
create or replace function public.publico_codigo_abrir(p_codigo_huella text, p_ip text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $f$
declare
  v_c public.codigos_foto;
  v_o record;
  v_estado text;
begin
  if public.publico_frenado(p_ip) then
    return jsonb_build_object('estado', 'demasiados');
  end if;
  if coalesce(p_codigo_huella, '') !~ '^[0-9a-f]{64}$' then
    perform public.publico_fallo(p_ip, 'codigo');
    return jsonb_build_object('estado', 'no_existe');
  end if;
  select * into v_c from public.codigos_foto where codigo_huella = p_codigo_huella;
  if not found then
    perform public.publico_fallo(p_ip, 'codigo');
    return jsonb_build_object('estado', 'no_existe');
  end if;
  select o.production_number, o.product into v_o from public.orders o where o.id = v_c.order_id;
  v_estado := case when v_c.cerrado_en is not null then 'cerrado' when now() >= v_c.vence_en then 'vencido' when v_c.fotos >= v_c.max_fotos then 'lleno' else 'vigente' end;
  return jsonb_build_object('estado', v_estado, 'motivo', v_c.cerrado_motivo, 'ahora', now(), 'vence_en', v_c.vence_en, 'fotos', v_c.fotos, 'max', v_c.max_fotos,
                            'codigo_id', case when v_estado = 'vigente' then v_c.id end, 'order_id', case when v_estado = 'vigente' then v_c.order_id end,
                            'orden', jsonb_build_object('folio', coalesce(v_o.production_number, v_c.production_number), 'producto', v_o.product));
end
$f$;

-- registrar una foto que ya está en el depósito fotos-celular (la subió la función pública); la misma foto otra vez no cuenta dos veces
create or replace function public.publico_foto_registrar(p_codigo_huella text, p_huella text, p_tipo text, p_bytes bigint, p_ip text default null, p_navegador text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $f$
declare
  v_c public.codigos_foto;
  v_ext text;
  v_ruta text;
  v_obj record;
begin
  if public.publico_frenado(p_ip) then
    return jsonb_build_object('estado', 'demasiados');
  end if;
  if coalesce(p_codigo_huella, '') !~ '^[0-9a-f]{64}$' then
    perform public.publico_fallo(p_ip, 'codigo');
    return jsonb_build_object('estado', 'no_existe');
  end if;
  select * into v_c from public.codigos_foto where codigo_huella = p_codigo_huella for update;
  if not found then
    perform public.publico_fallo(p_ip, 'codigo');
    return jsonb_build_object('estado', 'no_existe');
  end if;
  if v_c.cerrado_en is not null then
    return jsonb_build_object('estado', 'cerrado', 'motivo', v_c.cerrado_motivo);
  end if;
  if now() >= v_c.vence_en then
    return jsonb_build_object('estado', 'vencido');
  end if;
  v_ext := case p_tipo when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' end;
  if v_ext is null or coalesce(p_huella, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'La foto va en JPG, PNG o WEBP.' using errcode = '22023';
  end if;
  v_ruta := v_c.order_id || '/' || p_huella || '.' || v_ext;
  if exists (select 1 from public.fotos_celular f where f.codigo_id = v_c.id and f.huella = p_huella) then
    return jsonb_build_object('estado', 'ok', 'fotos', v_c.fotos, 'max', v_c.max_fotos, 'repetida', true);
  end if;
  if v_c.fotos >= v_c.max_fotos then
    return jsonb_build_object('estado', 'lleno', 'fotos', v_c.fotos, 'max', v_c.max_fotos);
  end if;
  select (o.metadata ->> 'size')::bigint as tam into v_obj from storage.objects o where o.bucket_id = 'fotos-celular' and o.name = v_ruta;
  if not found or v_obj.tam is distinct from p_bytes then
    raise exception 'La foto no llegó completa: vuelve a mandarla.' using errcode = '22023';
  end if;
  insert into public.fotos_celular (codigo_id, order_id, ruta, huella, tipo, bytes, ip, navegador)
  values (v_c.id, v_c.order_id, v_ruta, p_huella, p_tipo, p_bytes, left(nullif(btrim(coalesce(p_ip, '')), ''), 64), left(nullif(btrim(coalesce(p_navegador, '')), ''), 400));
  update public.codigos_foto set fotos = fotos + 1 where id = v_c.id;
  return jsonb_build_object('estado', 'ok', 'fotos', v_c.fotos + 1, 'max', v_c.max_fotos);
end
$f$;

-- ── 5. la evidencia acepta «enlace» y «celular» (lo demás, igual que en la 203; la restricción de la tabla cambia al final, en la 7) ──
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
  if coalesce(p_origen, '') not in ('foto', 'archivo', 'captura', 'enlace', 'celular') then
    raise exception 'No sé de dónde vino el archivo (foto, archivo, captura, enlace o celular).' using errcode = 'P0001';
  end if;
  -- v10.84.204: «enlace» es la firma de una decisión del cliente de ESTA orden, y «celular», una foto que llegó del celular para ESTA orden
  if p_origen = 'enlace' and not exists (select 1 from public.decisiones_cliente d where d.order_id = p_order_id and d.firma_huella = p_huella) then
    raise exception 'Esa firma no es de una decisión del cliente de %.', coalesce(v_orden.production_number, 'esta orden') using errcode = 'P0001';
  end if;
  if p_origen = 'celular' and not exists (select 1 from public.fotos_celular f where f.order_id = p_order_id and f.huella = p_huella) then
    raise exception 'Esa foto no llegó del celular para %.', coalesce(v_orden.production_number, 'esta orden') using errcode = 'P0001';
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

-- ── permisos de las funciones (regla 5: nacen con EXECUTE para PUBLIC y anon; Supabase además se lo da a authenticated) ──
revoke all on function public.cliente_solo_agrega() from public, anon, authenticated;
revoke all on function public.enlaces_cliente_cuida() from public, anon, authenticated;
revoke all on function public.prueba_cliente_agregar(text, text, text, text, text, bigint) from public, anon;
revoke all on function public.enlace_crear(text, uuid) from public, anon;
revoke all on function public.enlace_anular(uuid) from public, anon;
revoke all on function public.codigo_foto_crear(text) from public, anon;
revoke all on function public.codigo_foto_cerrar(uuid, text) from public, anon;
grant execute on function public.prueba_cliente_agregar(text, text, text, text, text, bigint) to authenticated, service_role;
grant execute on function public.enlace_crear(text, uuid) to authenticated, service_role;
grant execute on function public.enlace_anular(uuid) to authenticated, service_role;
grant execute on function public.codigo_foto_crear(text) to authenticated, service_role;
grant execute on function public.codigo_foto_cerrar(uuid, text) to authenticated, service_role;
-- las de la función pública: SÓLO service_role (quien tiene la llave de servicio es la función evidencia-publica)
revoke all on function public.publico_ip_huella(text) from public, anon, authenticated;
revoke all on function public.publico_frenado(text) from public, anon, authenticated;
revoke all on function public.publico_fallo(text, text) from public, anon, authenticated;
revoke all on function public.publico_enlace_abrir(text, text, boolean) from public, anon, authenticated;
revoke all on function public.publico_enlace_decidir(text, text, text[], boolean, text, text, text, text, bigint, text, text, text) from public, anon, authenticated;
revoke all on function public.publico_codigo_abrir(text, text) from public, anon, authenticated;
revoke all on function public.publico_foto_registrar(text, text, text, bigint, text, text) from public, anon, authenticated;
grant execute on function public.publico_ip_huella(text) to service_role;
grant execute on function public.publico_frenado(text) to service_role;
grant execute on function public.publico_fallo(text, text) to service_role;
grant execute on function public.publico_enlace_abrir(text, text, boolean) to service_role;
grant execute on function public.publico_enlace_decidir(text, text, text[], boolean, text, text, text, text, bigint, text, text, text) to service_role;
grant execute on function public.publico_codigo_abrir(text, text) to service_role;
grant execute on function public.publico_foto_registrar(text, text, text, bigint, text, text) to service_role;
-- evidencia_agregar conserva sus permisos (create or replace no los cambia): authenticated y service_role, como en la 203

-- ── 6. el tiempo real ──
do $pub$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'decisiones_cliente') then
    execute 'alter publication supabase_realtime add table public.decisiones_cliente';
  end if;
end $pub$;

-- ── 7. AL FINAL, lo que toma candados (Central, 13-dic: así cada candado dura lo menos; también en el ensayo, que corre sus casos de depósitos y evidencia
--    después de esta parte): la restricción de los orígenes de la evidencia (ALTER TABLE: candado exclusivo sobre evidencias_autorizacion) y las políticas
--    de los depósitos (CREATE POLICY: candado exclusivo sobre storage.objects, y mientras tanto nadie lee ni sube archivos en ninguna app).
--    Las mismas reglas de la evidencia: suben las versiones los que la mandan (evidencia_puede_subir: Pre-prensa, Secretaría, el vendedor a sus órdenes y
--    Dirección) y las leen los que ven la evidencia (evidencia_puede_ver); las fotos de paso, sólo los que agregan evidencia. Al depósito fotos-celular sólo
--    sube la función pública (la llave de servicio no pasa por las políticas). ──
alter table public.evidencias_autorizacion drop constraint if exists evidencias_autorizacion_origen;
alter table public.evidencias_autorizacion add constraint evidencias_autorizacion_origen check (origen in ('foto', 'archivo', 'captura', 'enlace', 'celular'));
drop policy if exists pruebas_cliente_suben on storage.objects;
create policy pruebas_cliente_suben on storage.objects for insert to authenticated
  with check (bucket_id = 'pruebas-cliente' and public.evidencia_puede_subir(name));
drop policy if exists pruebas_cliente_leen on storage.objects;
create policy pruebas_cliente_leen on storage.objects for select to authenticated
  using (bucket_id = 'pruebas-cliente' and public.evidencia_puede_ver(name));
drop policy if exists fotos_celular_leen on storage.objects;
create policy fotos_celular_leen on storage.objects for select to authenticated
  using (bucket_id = 'fotos-celular' and public.evidencia_puede_subir(name));
-- (sin política de update ni de delete para estos depósitos: nadie reemplaza ni borra; subir con upsert también pide update, así que tampoco)

insert into supabase_migrations.schema_migrations (version, name) values (to_char(clock_timestamp() at time zone 'UTC', 'YYYYMMDDHH24MISS'), 'v10_84_204_enlace_y_codigo') on conflict do nothing;
commit;
select (select count(*) from storage.buckets where id in ('pruebas-cliente', 'fotos-celular') and not public) depositos_privados,
       (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname in ('pruebas_cliente_suben', 'pruebas_cliente_leen', 'fotos_celular_leen')) politicas_de_los_depositos,
       (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and (qual like '%pruebas-cliente%' or qual like '%fotos-celular%') and cmd in ('UPDATE', 'DELETE')) para_cambiar_o_borrar,
       has_function_privilege('anon', 'public.publico_enlace_abrir(text, text, boolean)', 'execute') anon_abre,
       has_function_privilege('authenticated', 'public.publico_enlace_abrir(text, text, boolean)', 'execute') sesion_abre,
       has_function_privilege('service_role', 'public.publico_enlace_abrir(text, text, boolean)', 'execute') servicio_abre,
       has_function_privilege('authenticated', 'public.enlace_crear(text, uuid)', 'execute') sesion_crea,
       (select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'decisiones_cliente') en_tiempo_real,
       (select name from supabase_migrations.schema_migrations where name = 'v10_84_204_enlace_y_codigo') registrada;
