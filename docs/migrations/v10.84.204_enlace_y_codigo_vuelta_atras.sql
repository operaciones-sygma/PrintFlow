-- v10.84.204 — VUELTA ATRÁS de v10.84.204_enlace_y_codigo.sql. Sólo si hace falta, y DESPUÉS de regresar la pantalla (la de la 203 no usa nada de esto).
-- Quita las políticas de los dos depósitos nuevos, las funciones nuevas y decisiones_cliente del tiempo real, y regresa evidencia_agregar a la de la 203
-- (letra por letra). Lo guardado SE QUEDA: las tablas, sus renglones y los depósitos son evidencia de la ISO. La restricción de los orígenes de la evidencia se
-- queda con los cinco: si ya hay evidencia «enlace» o «celular», regresarla a tres no se podría sin borrar evidencia (y evidencia_agregar de la 203 ya no
-- deja registrar esos dos).
-- Al final, evidencia_agregar_md5 tiene que dar 7074d8fe9a21540afabeb41168bf66b7: la de la 203, medida en producción por el ensayo del 13-dic a las 21:30.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '20s';

drop policy if exists pruebas_cliente_suben on storage.objects;
drop policy if exists pruebas_cliente_leen on storage.objects;
drop policy if exists fotos_celular_leen on storage.objects;

do $pub$ begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'decisiones_cliente') then
    execute 'alter publication supabase_realtime drop table public.decisiones_cliente';
  end if;
end $pub$;

drop function if exists public.publico_foto_registrar(text, text, text, bigint, text, text);
drop function if exists public.publico_codigo_abrir(text, text);
drop function if exists public.publico_enlace_decidir(text, text, text[], boolean, text, text, text, text, bigint, text, text, text);
drop function if exists public.publico_enlace_abrir(text, text, boolean);
drop function if exists public.publico_fallo(text, text);
drop function if exists public.publico_frenado(text);
drop function if exists public.publico_ip_huella(text);
drop function if exists public.codigo_foto_cerrar(uuid, text);
drop function if exists public.codigo_foto_crear(text);
drop function if exists public.enlace_anular(uuid);
drop function if exists public.enlace_crear(text, uuid);
drop function if exists public.prueba_cliente_agregar(text, text, text, text, text, bigint);

-- evidencia_agregar: la de la 203, letra por letra (copiada de v10.84.203_evidencia_de_autorizacion.sql)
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

insert into supabase_migrations.schema_migrations (version, name) values (to_char(clock_timestamp() at time zone 'UTC', 'YYYYMMDDHH24MISS'), 'v10_84_204_vuelta_atras') on conflict do nothing;
commit;
select (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('publico_enlace_abrir', 'publico_enlace_decidir', 'enlace_crear', 'codigo_foto_crear')) funciones_que_quedan,
       (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname in ('pruebas_cliente_suben', 'pruebas_cliente_leen', 'fotos_celular_leen')) politicas_que_quedan,
       md5(pg_get_functiondef('public.evidencia_agregar(text, text, text, text, text, bigint, text, bigint)'::regprocedure)) evidencia_agregar_md5;
