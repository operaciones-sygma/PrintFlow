// v10.84.203 — el ensayo de v10.84.203_evidencia_de_autorizacion.sql CONTRA PRODUCCIÓN, dentro de un DO que siempre truena: nada se queda (ni el depósito, ni la
// tabla, ni las funciones, ni el archivo de mentira que se registra en storage.objects). Por la API de administración (SUPABASE_ACCESS_TOKEN), como mirador/q.mjs.
// Cada persona se simula con request.jwt.claims y el rol authenticated (regla 22), con su cuenta de verdad buscada por su rol en public.users.
//
//   node docs/migrations/v10.84.203_ensayar.mjs              el ensayo: tiene que decir «ENSAYO OK»
//   node docs/migrations/v10.84.203_ensayar.mjs --sabotajes  cada sabotaje de la migración tiene que hacer caer al menos un caso (si uno pasa, el ensayo no ve)
//
// Lo que mira (lo que debería pasar, por lo que significa para la persona y para el auditor): quién sube y quién no; que nadie cambia ni borra lo subido (en el
// depósito y en la tabla, ni por fuera de las funciones); que la base registra la autorización vigente y no otra; que el mismo archivo se registra una vez; que
// la reimpresión y la orden sin autorización no llevan evidencia; «No es de esta orden» con su porqué y una sola vez; la lista de las que faltan; que
// indicadores_calcular da lo mismo que antes en todo lo demás; y los permisos de cada función.
import fs from "node:fs";

const aqui = new URL(".", import.meta.url);
const crudo = fs.readFileSync(new URL("v10.84.203_evidencia_de_autorizacion.sql", aqui), "utf8").replace(/\r\n/g, "\n");
// el cuerpo: lo que va entre «begin;» y «commit;», sin los topes «set local» (el DO de la API ya trae los suyos)
const cuerpoDe = sql => {
  const i = sql.indexOf("\nbegin;\n"), j = sql.lastIndexOf("\ncommit;\n");
  if (i < 0 || j < 0) throw new Error("no encuentro begin/commit en la migración");
  return sql.slice(i + 8, j).replace(/^set local (lock|statement)_timeout.*$/gm, "");
};

const HUELLA = "0123456789abcdef".repeat(4), HUELLA2 = "fedcba9876543210".repeat(4);
const casosSQL = cuerpo => String.raw`
do $ensayo$
declare
  r jsonb := '{}'::jsonb;
  v_estado text;
  v_n int;
  v_antes_nov jsonb := public.indicadores_calcular('2026-11-01');
  v_antes_dic jsonb := public.indicadores_calcular('2026-12-01');
  v_pre uuid := (select user_id from public.users where role = 'preprensa' and active and user_id is not null order by username limit 1);
  v_sec uuid := (select user_id from public.users where role = 'secretaria' and active and user_id is not null order by username limit 1);
  v_ven uuid := (select user_id from public.users where role = 'vendedor' and active and user_id is not null order by username limit 1);
  v_ven_nombre text := (select username from public.users where role = 'vendedor' and active and user_id is not null order by username limit 1);
  v_pro uuid := (select user_id from public.users where role = 'produccion' and active and user_id is not null order by username limit 1);
  v_vis uuid := (select user_id from public.users where role = 'visor' and active and user_id is not null order by username limit 1);
  v_adm uuid := (select user_id from public.users where role = 'admin' and active and user_id is not null order by username limit 1);
  v_ord text; v_tl bigint; v_ord_reimp text; v_ord_sin text; v_ord_ajena text;
  v_ev1 uuid; v_ev1b uuid; v_fila record;
begin
  perform set_config('lock_timeout', '2s', true);   -- si otro tiene tomada una tabla, falla en 2 s sin dejar nada
  if v_pre is null or v_sec is null or v_ven is null or v_pro is null or v_vis is null or v_adm is null then
    raise exception 'CUENTAS: falta una cuenta de prueba por rol (pre %, sec %, ven %, pro %, vis %, adm %)', v_pre, v_sec, v_ven, v_pro, v_vis, v_adm;
  end if;

-- ═══ la migración, tal cual ═══
${cuerpo}
-- ═══ los casos ═══
  -- una orden con su autorización vigente (no reimpresión), una reimpresión, una sin autorización y una que no es del vendedor
  select t.order_id, t.id into v_ord, v_tl
    from public.order_timeline t join public.orders o on o.id = t.order_id
   where public.es_renglon_de_autorizacion(t.action) and t.action not like '✅ Reimpresión%' and o.proof_approved is not null and o.cancelled_at is null
     and t.id = (select t2.id from public.order_timeline t2 where t2.order_id = t.order_id and public.es_renglon_de_autorizacion(t2.action) order by t2.created_at desc, t2.id desc limit 1)
   order by t.created_at desc limit 1;
  select t.order_id into v_ord_reimp
    from public.order_timeline t join public.orders o on o.id = t.order_id
   where t.action like '✅ Reimpresión sin cambios de %' and o.proof_approved is not null
     and t.id = (select t2.id from public.order_timeline t2 where t2.order_id = t.order_id and public.es_renglon_de_autorizacion(t2.action) order by t2.created_at desc, t2.id desc limit 1)
   order by t.created_at desc limit 1;
  select o.id into v_ord_sin from public.orders o where o.proof_approved is null and o.cancelled_at is null and coalesce(o.stage, '') not like '%cancel%' order by o.created_at desc limit 1;
  select o.id into v_ord_ajena from public.orders o
   where o.proof_approved is not null and o.cancelled_at is null and o.id <> v_ord
     and lower(coalesce(o.created_by, '')) <> lower(v_ven_nombre) and lower(coalesce(o.agent, '')) <> lower(v_ven_nombre) and lower(coalesce(o.client_agent, '')) <> lower(v_ven_nombre)
     and o.created_by_uid is distinct from v_ven
   order by o.created_at desc limit 1;
  r := r || jsonb_build_object('orden', v_ord, 'reimpresion', v_ord_reimp, 'sin_autorizacion', v_ord_sin, 'ajena', v_ord_ajena);
  if v_ord is null or v_ord_reimp is null or v_ord_sin is null or v_ord_ajena is null then raise exception 'PRUEBA %', r; end if;

  -- el archivo, ya en el depósito (como lo deja Storage al subir): se registra directo, como dueño de la base
  insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias-autorizacion', v_ord || '/${HUELLA}.jpg', v_pre::text, '{"size": 812345, "mimetype": "image/jpeg"}');
  insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias-autorizacion', v_ord_reimp || '/${HUELLA}.jpg', v_pre::text, '{"size": 812345, "mimetype": "image/jpeg"}');

  execute 'set local role authenticated';
  -- ── el depósito: quién sube, y que nadie cambia ni borra ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_pre, 'role', 'authenticated')::text, true);
  begin insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias-autorizacion', v_ord || '/${HUELLA2}.pdf', v_pre::text, '{"size": 1000, "mimetype": "application/pdf"}'); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('pre_sube', v_estado);
  begin insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias-autorizacion', v_ord || '/foto-sin-huella.jpg', v_pre::text, '{}'); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('pre_sube_sin_huella', v_estado);
  begin insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias-autorizacion', 'OP-NO-EXISTE/${HUELLA2}.jpg', v_pre::text, '{}'); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('pre_sube_a_orden_que_no_existe', v_estado);
  select count(*) into v_n from storage.objects where bucket_id = 'evidencias-autorizacion' and name like v_ord || '/%';
  r := r || jsonb_build_object('pre_ve', v_n);
  begin update storage.objects set metadata = '{"size": 1}' where bucket_id = 'evidencias-autorizacion'; get diagnostics v_n = row_count; v_estado := v_n::text; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('pre_cambia_en_el_deposito', v_estado);
  begin delete from storage.objects where bucket_id = 'evidencias-autorizacion'; get diagnostics v_n = row_count; v_estado := v_n::text; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('pre_borra_del_deposito', v_estado);
  perform set_config('request.jwt.claims', json_build_object('sub', v_vis, 'role', 'authenticated')::text, true);
  begin insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias-autorizacion', v_ord || '/${HUELLA2}.jpg', v_vis::text, '{}'); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('visor_sube', v_estado);
  select count(*) into v_n from storage.objects where bucket_id = 'evidencias-autorizacion' and name like v_ord || '/%';
  r := r || jsonb_build_object('visor_ve', v_n);
  perform set_config('request.jwt.claims', json_build_object('sub', v_pro, 'role', 'authenticated')::text, true);
  begin insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias-autorizacion', v_ord || '/${HUELLA2}.jpg', v_pro::text, '{}'); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('produccion_sube', v_estado);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ven, 'role', 'authenticated')::text, true);
  begin insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias-autorizacion', v_ord_ajena || '/${HUELLA2}.jpg', v_ven::text, '{}'); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('vendedor_sube_a_ajena', v_estado);
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role anon';
  begin insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias-autorizacion', v_ord || '/${HUELLA2}.jpg', null, '{}'); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('anon_sube', v_estado);
  begin select count(*) into v_n from storage.objects where bucket_id = 'evidencias-autorizacion'; exception when others then v_n := -1; end;
  r := r || jsonb_build_object('anon_ve', v_n);
  execute 'set local role authenticated';

  -- ── registrar: la autorización vigente, una vez, y lo que no debe pasar ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_pre, 'role', 'authenticated')::text, true);
  begin select * into v_fila from public.evidencia_agregar(v_ord, v_ord || '/${HUELLA}.jpg', '${HUELLA}', 'IMG_2041.jpg', 'image/jpeg', 812345, 'foto', null); v_ev1 := v_fila.id; v_estado := 'pasó'; exception when others then v_estado := sqlstate || ' ' || translate(sqlerrm, '"', '''/'); end;
  r := r || jsonb_build_object('pre_registra', v_estado);
  begin r := r || jsonb_build_object('registro_tl', v_fila.autorizacion_tl_id = v_tl, 'registro_quien', v_fila.subida_por = v_pre,
    'registro_reloj', abs(extract(epoch from (v_fila.subida_en - now()))) < 5, 'registro_folio', v_fila.production_number = (select production_number from public.orders where id = v_ord),
    'registro_texto', v_fila.autorizacion_texto = (select action from public.order_timeline where id = v_tl)); exception when others then r := r || jsonb_build_object('registro_error', translate(sqlerrm, '"', '''/')); end;
  begin select * into v_fila from public.evidencia_agregar(v_ord, v_ord || '/${HUELLA}.jpg', '${HUELLA}', 'IMG_2041.jpg', 'image/jpeg', 812345, 'foto', v_tl); v_ev1b := v_fila.id; v_estado := 'pasó'; exception when others then v_estado := sqlstate || ' ' || translate(sqlerrm, '"', '''/'); end;
  r := r || jsonb_build_object('pre_registra_otra_vez', v_estado, 'otra_vez_la_misma', v_ev1b = v_ev1, 'renglones', (select count(*) from public.evidencias_autorizacion where order_id = v_ord));
  begin perform public.evidencia_agregar(v_ord, v_ord || '/${HUELLA}.jpg', '${HUELLA}', 'IMG_2041.jpg', 'image/jpeg', 99, 'foto', null); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('pre_registra_otro_tamano', v_estado);
  begin perform public.evidencia_agregar(v_ord, v_ord || '/${HUELLA2}.jpg', '${HUELLA2}', 'x.jpg', 'image/jpeg', 812345, 'foto', null); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('pre_registra_lo_que_no_se_subio', v_estado);
  begin perform public.evidencia_agregar(v_ord, v_ord_ajena || '/${HUELLA}.jpg', '${HUELLA}', 'x.jpg', 'image/jpeg', 812345, 'foto', null); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('pre_registra_ruta_de_otra', v_estado);
  begin perform public.evidencia_agregar(v_ord, v_ord || '/${HUELLA}.jpg', '${HUELLA}', 'x.jpg', 'image/jpeg', 812345, 'foto', v_tl - 1); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('pre_registra_autorizacion_vieja', v_estado);
  begin perform public.evidencia_agregar(v_ord_reimp, v_ord_reimp || '/${HUELLA}.jpg', '${HUELLA}', 'x.jpg', 'image/jpeg', 812345, 'foto', null); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('pre_registra_reimpresion', v_estado);
  begin perform public.evidencia_agregar(v_ord_sin, v_ord_sin || '/${HUELLA}.jpg', '${HUELLA}', 'x.jpg', 'image/jpeg', 812345, 'foto', null); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('pre_registra_sin_autorizacion', v_estado);
  perform set_config('request.jwt.claims', json_build_object('sub', v_vis, 'role', 'authenticated')::text, true);
  begin perform public.evidencia_agregar(v_ord, v_ord || '/${HUELLA}.jpg', '${HUELLA}', 'x.jpg', 'image/jpeg', 812345, 'foto', null); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('visor_registra', v_estado);
  perform set_config('request.jwt.claims', json_build_object('sub', v_pro, 'role', 'authenticated')::text, true);
  begin perform public.evidencia_agregar(v_ord, v_ord || '/${HUELLA}.jpg', '${HUELLA}', 'x.jpg', 'image/jpeg', 812345, 'foto', null); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('produccion_registra', v_estado);
  select count(*) into v_n from public.evidencias_autorizacion where order_id = v_ord; r := r || jsonb_build_object('produccion_lee', v_n);
  perform set_config('request.jwt.claims', json_build_object('sub', v_ven, 'role', 'authenticated')::text, true);
  begin perform public.evidencia_agregar(v_ord_ajena, v_ord_ajena || '/${HUELLA}.jpg', '${HUELLA}', 'x.jpg', 'image/jpeg', 812345, 'foto', null); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('vendedor_registra_ajena', v_estado);

  -- ── nadie cambia ni borra la tabla: ni con permisos de sesión, ni por fuera ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  begin update public.evidencias_autorizacion set nombre = 'cambiado' where id = v_ev1; v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('admin_cambia_la_tabla', v_estado);
  begin delete from public.evidencias_autorizacion where id = v_ev1; v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('admin_borra_de_la_tabla', v_estado);
  begin insert into public.evidencias_autorizacion (order_id, autorizacion_tl_id, autorizacion_texto, autorizacion_en, ruta, huella, nombre, tipo, bytes, origen, subida_por)
        values (v_ord, v_tl, 'x', now(), v_ord || '/${HUELLA2}.jpg', '${HUELLA2}', 'x', 'image/jpeg', 1, 'foto', v_adm); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('admin_escribe_directo', v_estado);
  execute 'reset role';
  begin update public.evidencias_autorizacion set nombre = 'cambiado' where id = v_ev1; v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('por_fuera_cambia', v_estado);
  begin delete from public.evidencias_autorizacion where id = v_ev1; v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('por_fuera_borra', v_estado);
  execute 'set local role authenticated';

  -- ── «No es de esta orden» ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_sec, 'role', 'authenticated')::text, true);
  begin perform public.evidencia_no_es_de_esta_orden(v_ev1, 'La subió otra persona'); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('secretaria_marca_la_de_otro', v_estado);
  perform set_config('request.jwt.claims', json_build_object('sub', v_pre, 'role', 'authenticated')::text, true);
  begin perform public.evidencia_no_es_de_esta_orden(v_ev1, 'no'); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('pre_marca_sin_porque', v_estado);
  begin select * into v_fila from public.evidencia_no_es_de_esta_orden(v_ev1, '  Es la prueba de otra orden  '); v_estado := 'pasó'; exception when others then v_estado := sqlstate || ' ' || translate(sqlerrm, '"', '''/'); end;
  r := r || jsonb_build_object('pre_marca', v_estado);
  begin r := r || jsonb_build_object('marca_quien', v_fila.anulada_por = v_pre, 'marca_porque', v_fila.anulada_motivo, 'marca_conserva', v_fila.nombre = 'IMG_2041.jpg' and v_fila.huella = '${HUELLA}'); exception when others then r := r || jsonb_build_object('marca_error', translate(sqlerrm, '"', '''/')); end;
  begin perform public.evidencia_no_es_de_esta_orden(v_ev1, 'Otra vez la misma'); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('pre_marca_otra_vez', v_estado);
  -- marcada, ya no cuenta: el mismo archivo se puede volver a registrar (otro renglón), y la marcada sigue en el historial
  begin select * into v_fila from public.evidencia_agregar(v_ord, v_ord || '/${HUELLA}.jpg', '${HUELLA}', 'IMG_2041.jpg', 'image/jpeg', 812345, 'foto', null); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('pre_registra_despues_de_marcar', v_estado);
  begin r := r || jsonb_build_object('despues_de_marcar_es_otra', v_fila.id is distinct from v_ev1,
    'historial', (select count(*) from public.evidencias_autorizacion where order_id = v_ord)); exception when others then r := r || jsonb_build_object('historial_error', translate(sqlerrm, '"', '''/')); end;

  -- ── la lista de las que faltan (con la fecha de inicio hace 30 días, sólo en el ensayo) ──
  execute 'reset role';
  create or replace function public.evidencia_desde() returns timestamptz language sql immutable set search_path to 'pg_temp' as $f$ select now() - interval '30 days' $f$;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', v_pre, 'role', 'authenticated')::text, true);
  r := r || jsonb_build_object('faltan', (select count(*) from public.evidencias_que_faltan()),
    'faltan_la_registrada', (select count(*) from public.evidencias_que_faltan() f where f.order_id = v_ord),
    'faltan_reimpresiones', (select count(*) from public.evidencias_que_faltan() f where f.autorizacion_texto like '✅ Reimpresión%'),
    'faltan_canceladas', (select count(*) from public.evidencias_que_faltan() f join public.orders o on o.id = f.order_id where o.cancelled_at is not null or o.stage like '%cancel%'),
    'faltan_sin_autorizacion_vigente', (select count(*) from public.evidencias_que_faltan() f join public.orders o on o.id = f.order_id where o.proof_approved is null));
  perform set_config('request.jwt.claims', json_build_object('sub', v_ven, 'role', 'authenticated')::text, true);
  r := r || jsonb_build_object('faltan_del_vendedor_ajenas', (select count(*) from public.evidencias_que_faltan() f where f.order_id not in (select public.pf_visible_order_ids())));
  perform set_config('request.jwt.claims', '', true);
  execute 'reset role';
  -- la marcada «No es de esta orden» no cuenta: con sólo ésa, la orden vuelve a la lista
  update public.evidencias_autorizacion set anulada_en = now(), anulada_por = v_pre, anulada_motivo = 'ensayo: la segunda tampoco' where order_id = v_ord and anulada_en is null;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', v_pre, 'role', 'authenticated')::text, true);
  r := r || jsonb_build_object('faltan_con_la_marcada', (select count(*) from public.evidencias_que_faltan() f where f.order_id = v_ord));
  perform set_config('request.jwt.claims', '', true);
  execute 'reset role';

  create or replace function public.evidencia_desde() returns timestamptz language sql immutable set search_path to 'pg_temp' as $f$ select '2026-12-14 00:00:00-06'::timestamptz $f$;
  -- ── indicadores_calcular: lo demás, igual que antes; y las autorizaciones ──
  r := r || jsonb_build_object('ind_nov_igual', (public.indicadores_calcular('2026-11-01') - 'autorizaciones') = v_antes_nov,
    'ind_dic_igual', (public.indicadores_calcular('2026-12-01') - 'autorizaciones') = v_antes_dic,
    'ind_dic', public.indicadores_calcular('2026-12-01') -> 'autorizaciones');

  -- ── permisos y lo demás ──
  r := r || jsonb_build_object(
    'anon_agrega', has_function_privilege('anon', 'public.evidencia_agregar(text, text, text, text, text, bigint, text, bigint)', 'execute'),
    'anon_marca', has_function_privilege('anon', 'public.evidencia_no_es_de_esta_orden(uuid, text)', 'execute'),
    'anon_faltan', has_function_privilege('anon', 'public.evidencias_que_faltan()', 'execute'),
    'anon_puede_subir', has_function_privilege('anon', 'public.evidencia_puede_subir(text)', 'execute'),
    'public_agrega', has_function_privilege('public', 'public.evidencia_agregar(text, text, text, text, text, bigint, text, bigint)', 'execute'),
    'sesion_agrega', has_function_privilege('authenticated', 'public.evidencia_agregar(text, text, text, text, text, bigint, text, bigint)', 'execute'),
    'sesion_disparador', has_function_privilege('authenticated', 'public.evidencias_autorizacion_solo_agrega()', 'execute'),
    'sesion_calcula', has_function_privilege('authenticated', 'public.indicadores_calcular(date)', 'execute'),
    'sesion_escribe_tabla', has_table_privilege('authenticated', 'public.evidencias_autorizacion', 'insert') or has_table_privilege('authenticated', 'public.evidencias_autorizacion', 'update') or has_table_privilege('authenticated', 'public.evidencias_autorizacion', 'delete'),
    'anon_lee_tabla', has_table_privilege('anon', 'public.evidencias_autorizacion', 'select'),
    'deposito', (select jsonb_build_object('publico', public, 'tope', file_size_limit, 'tipos', allowed_mime_types) from storage.buckets where id = 'evidencias-autorizacion'),
    'politicas_cambiar_borrar', (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and cmd in ('UPDATE', 'DELETE', 'ALL')
                                  and (coalesce(qual, '') like '%evidencias-autorizacion%' or coalesce(with_check, '') like '%evidencias-autorizacion%' or coalesce(qual, '') not like '%bucket_id%')),
    'tiempo_real', (select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'evidencias_autorizacion'));
  raise exception 'PRUEBA %', r;
end
$ensayo$;`;

const ESPERA = [
  ["ens-01-preprensa-sube-al-deposito", r => r.pre_sube === "pasó", r => `Pre-prensa sube un PDF: ${r.pre_sube}`],
  ["ens-02-sin-huella-no-entra", r => r.pre_sube_sin_huella === "42501", r => `una ruta sin huella: ${r.pre_sube_sin_huella}`],
  ["ens-03-a-una-orden-que-no-existe-no", r => r.pre_sube_a_orden_que_no_existe === "42501", r => `a una orden que no existe: ${r.pre_sube_a_orden_que_no_existe}`],
  ["ens-04-preprensa-ve-lo-de-su-orden", r => r.pre_ve === 2, r => `Pre-prensa ve ${r.pre_ve} archivos de la orden (2: el registrado y el que subió)`],
  ["ens-05-nadie-cambia-en-el-deposito", r => r.pre_cambia_en_el_deposito === "0" || r.pre_cambia_en_el_deposito === "42501", r => `lo que Pre-prensa pudo cambiar en el depósito: ${r.pre_cambia_en_el_deposito}`],
  ["ens-06-nadie-borra-del-deposito", r => r.pre_borra_del_deposito === "0" || r.pre_borra_del_deposito === "42501", r => `lo que Pre-prensa pudo borrar del depósito: ${r.pre_borra_del_deposito}`],
  ["ens-07-el-visor-no-sube-y-si-ve", r => r.visor_sube === "42501" && r.visor_ve === 2, r => `el visor: sube ${r.visor_sube}, ve ${r.visor_ve}`],
  ["ens-08-produccion-no-sube", r => r.produccion_sube === "42501", r => `Producción sube: ${r.produccion_sube}`],
  ["ens-09-el-vendedor-no-sube-a-una-ajena", r => r.vendedor_sube_a_ajena === "42501", r => `el vendedor a una orden que no es suya: ${r.vendedor_sube_a_ajena}`],
  ["ens-10-sin-sesion-nada", r => r.anon_sube === "42501" && r.anon_ve <= 0, r => `sin sesión: sube ${r.anon_sube}, ve ${r.anon_ve}`],
  ["ens-11-registra-la-autorizacion-vigente", r => r.pre_registra === "pasó" && r.registro_tl === true && r.registro_quien === true && r.registro_reloj === true && r.registro_folio === true && r.registro_texto === true,
    r => `registrar: ${r.pre_registra} · la autorización vigente ${r.registro_tl} · quién ${r.registro_quien} · el reloj de la base ${r.registro_reloj} · el folio ${r.registro_folio} · el texto ${r.registro_texto}`],
  ["ens-12-el-mismo-archivo-una-vez", r => r.pre_registra_otra_vez === "pasó" && r.otra_vez_la_misma === true && r.renglones === 1, r => `otra vez: ${r.pre_registra_otra_vez}, la misma ${r.otra_vez_la_misma}, renglones ${r.renglones}`],
  ["ens-13-otro-tamano-no", r => r.pre_registra_otro_tamano === "P0001", r => `con otro tamaño: ${r.pre_registra_otro_tamano}`],
  ["ens-14-lo-que-no-se-subio-no", r => r.pre_registra_lo_que_no_se_subio === "P0001", r => `lo que no está en el depósito: ${r.pre_registra_lo_que_no_se_subio}`],
  ["ens-15-la-ruta-de-otra-orden-no", r => r.pre_registra_ruta_de_otra === "P0001", r => `con la ruta de otra orden: ${r.pre_registra_ruta_de_otra}`],
  ["ens-16-la-autorizacion-que-cambio-no", r => r.pre_registra_autorizacion_vieja === "P0001", r => `con otra autorización: ${r.pre_registra_autorizacion_vieja}`],
  ["ens-17-la-reimpresion-no-lleva", r => r.pre_registra_reimpresion === "P0001", r => `a una reimpresión: ${r.pre_registra_reimpresion}`],
  ["ens-18-sin-autorizacion-no", r => r.pre_registra_sin_autorizacion === "P0001", r => `a una orden sin autorización: ${r.pre_registra_sin_autorizacion}`],
  ["ens-19-el-visor-no-registra", r => r.visor_registra === "42501", r => `el visor registra: ${r.visor_registra}`],
  ["ens-20-produccion-no-registra-y-si-lee", r => r.produccion_registra === "42501" && r.produccion_lee === 1, r => `Producción: registra ${r.produccion_registra}, lee ${r.produccion_lee}`],
  ["ens-21-el-vendedor-no-registra-en-ajena", r => r.vendedor_registra_ajena === "42501", r => `el vendedor en una orden que no es suya: ${r.vendedor_registra_ajena}`],
  ["ens-22-nadie-cambia-ni-borra-la-tabla", r => r.admin_cambia_la_tabla === "42501" && r.admin_borra_de_la_tabla === "42501" && r.admin_escribe_directo === "42501",
    r => `Dirección con su sesión: cambia ${r.admin_cambia_la_tabla}, borra ${r.admin_borra_de_la_tabla}, escribe directo ${r.admin_escribe_directo}`],
  ["ens-23-ni-por-fuera", r => r.por_fuera_cambia === "42501" && r.por_fuera_borra === "42501", r => `por fuera (dueño de la base): cambia ${r.por_fuera_cambia}, borra ${r.por_fuera_borra}`],
  ["ens-24-secretaria-no-marca-la-de-otro", r => r.secretaria_marca_la_de_otro === "42501", r => `Secretaría marca la que subió otro: ${r.secretaria_marca_la_de_otro}`],
  ["ens-25-sin-porque-no-se-marca", r => r.pre_marca_sin_porque === "P0001", r => `«no» de porqué: ${r.pre_marca_sin_porque}`],
  ["ens-26-se-marca-con-su-porque-y-conserva-todo", r => r.pre_marca === "pasó" && r.marca_quien === true && r.marca_porque === "Es la prueba de otra orden" && r.marca_conserva === true,
    r => `marcar: ${r.pre_marca} · quién ${r.marca_quien} · porqué «${r.marca_porque}» · conserva ${r.marca_conserva}`],
  ["ens-27-se-marca-una-vez", r => r.pre_marca_otra_vez === "P0001", r => `marcar otra vez: ${r.pre_marca_otra_vez}`],
  ["ens-28-marcada-no-cuenta-y-se-queda", r => r.pre_registra_despues_de_marcar === "pasó" && r.despues_de_marcar_es_otra === true && r.historial === 2,
    r => `registrar de nuevo: ${r.pre_registra_despues_de_marcar} · otro renglón ${r.despues_de_marcar_es_otra} · en el historial ${r.historial}`],
  ["ens-29-la-lista-de-las-que-faltan", r => r.faltan >= 0 && r.faltan_la_registrada === 0 && r.faltan_reimpresiones === 0 && r.faltan_canceladas === 0 && r.faltan_sin_autorizacion_vigente === 0 && r.faltan_del_vendedor_ajenas === 0,
    r => `faltan ${r.faltan} · la registrada ${r.faltan_la_registrada} · reimpresiones ${r.faltan_reimpresiones} · canceladas ${r.faltan_canceladas} · sin autorización ${r.faltan_sin_autorizacion_vigente} · del vendedor, ajenas ${r.faltan_del_vendedor_ajenas}`],
  ["ens-30-con-la-marcada-vuelve-a-faltar", r => r.faltan_con_la_marcada === 1, r => `con su evidencia marcada «No es de esta orden», la orden en la lista: ${r.faltan_con_la_marcada}`],
  ["ens-31-indicadores-lo-demas-igual", r => r.ind_nov_igual === true && r.ind_dic_igual === true, r => `noviembre igual ${r.ind_nov_igual} · diciembre igual ${r.ind_dic_igual}`],
  ["ens-32-indicadores-cuentan-la-evidencia", r => !!r.ind_dic && Number.isInteger(r.ind_dic.n) && r.ind_dic.con_evidencia <= r.ind_dic.n && r.ind_dic.piden <= r.ind_dic.n && r.ind_dic.desde === "2026-12-14",
    r => `diciembre: ${JSON.stringify(r.ind_dic)}`],
  ["ens-33-permisos-de-las-funciones", r => r.anon_agrega === false && r.anon_marca === false && r.anon_faltan === false && r.anon_puede_subir === false && r.public_agrega === false && r.sesion_agrega === true && r.sesion_disparador === false && r.sesion_calcula === false,
    r => `anon: agrega ${r.anon_agrega}, marca ${r.anon_marca}, faltan ${r.anon_faltan}, puede_subir ${r.anon_puede_subir} · public agrega ${r.public_agrega} · la sesión: agrega ${r.sesion_agrega}, el disparador ${r.sesion_disparador}, calcula ${r.sesion_calcula}`],
  ["ens-34-la-tabla-solo-por-las-funciones", r => r.sesion_escribe_tabla === false && r.anon_lee_tabla === false, r => `la sesión escribe la tabla ${r.sesion_escribe_tabla} · anon la lee ${r.anon_lee_tabla}`],
  ["ens-35-el-deposito-privado-y-sin-cambiar-ni-borrar", r => r.deposito && r.deposito.publico === false && r.deposito.tope === 15728640 && JSON.stringify(r.deposito.tipos) === JSON.stringify(["image/jpeg", "image/png", "image/webp", "application/pdf"]) && r.politicas_cambiar_borrar === 0,
    r => `el depósito ${JSON.stringify(r.deposito)} · políticas para cambiar o borrar en él (o en todos) ${r.politicas_cambiar_borrar}`],
  ["ens-36-en-el-tiempo-real", r => r.tiempo_real === 1, r => `en supabase_realtime: ${r.tiempo_real}`],
];

// cada sabotaje cambia la migración en un punto; con él, al menos un caso tiene que caer (si no, el ensayo no lo ve)
const SABOTAJES = {
  "la reimpresión sí lleva evidencia": ["  if v_aut.action like '✅ Reimpresión sin cambios de %' then\n    raise exception", "  if false then\n    raise exception"],
  "el depósito deja cambiar": ["-- (sin política de update ni de delete para este depósito", "create policy evidencias_cambian on storage.objects for update to authenticated using (bucket_id = 'evidencias-autorizacion') with check (bucket_id = 'evidencias-autorizacion');\n-- (sin política de update ni de delete para este depósito"],
  "sin el disparador": ["create trigger evidencias_autorizacion_solo_agrega before update or delete", "create trigger evidencias_autorizacion_solo_agrega before insert"],
  "abierta a anon": ["grant execute on function public.evidencia_agregar(text, text, text, text, text, bigint, text, bigint) to authenticated, service_role;", "grant execute on function public.evidencia_agregar(text, text, text, text, text, bigint, text, bigint) to authenticated, service_role, anon;"],
  "Producción sube": ["in ('admin', 'preprensa', 'secretaria', 'vendedor'), false)\n     and coalesce(p_ruta", "in ('admin', 'preprensa', 'secretaria', 'vendedor', 'produccion'), false)\n     and coalesce(p_ruta"],
  "sin revisar el tamaño": ["  if v_obj.tam is distinct from p_bytes then", "  if false then"],
  "la marcada cuenta": ["     and not exists (select 1 from public.evidencias_autorizacion e where e.autorizacion_tl_id = u.id and e.anulada_en is null)", "     and not exists (select 1 from public.evidencias_autorizacion e where e.autorizacion_tl_id = u.id)"],
  "sin porqué": ["  if char_length(btrim(coalesce(p_motivo, ''))) < 5 then", "  if false then"],
  "indicadores cambian lo de antes": ["'quejas', (select jsonb_build_object('n', count(*)::int) from nc where origen = 'queja'),", "'quejas', (select jsonb_build_object('n', count(*)::int + 1) from nc where origen = 'queja'),"],
};

async function correr(sql) {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!token) throw new Error("falta SUPABASE_ACCESS_TOKEN en el entorno (el token del CLI de Supabase)");
  const res = await fetch("https://api.supabase.com/v1/projects/uvhardaeooaxjrrgdjwa/database/query", {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ query: sql }), signal: AbortSignal.timeout(90000),
  });
  const txt = await res.text();
  const m = /PRUEBA (\{.*?\})(\\n|\n|")/s.exec(txt.replace(/\\"/g, '"'));
  if (!m) throw new Error(`el ensayo no llegó a su final (HTTP ${res.status}): ${txt.slice(0, 600)}`);
  return JSON.parse(m[1]);
}
const evaluar = r => ESPERA.map(([id, pasa, dice]) => ({ id, ok: !!r && (() => { try { return !!pasa(r); } catch { return false; } })(), dice: r ? dice(r) : "" }));

if (process.argv.includes("--sabotajes")) {
  let ciegos = 0;
  for (const [nombre, [de, a]] of Object.entries(SABOTAJES)) {
    if (crudo.split(de).length !== 2) { console.log(`SABOTAJE «${nombre}»: el ancla no aparece una sola vez`); ciegos++; continue; }
    let r = null, err = null;
    try { r = await correr(casosSQL(cuerpoDe(crudo.replace(de, () => a)))); } catch (e) { err = e.message; }
    const caen = r ? evaluar(r).filter(x => !x.ok).map(x => x.id) : [];
    const ve = !r || caen.length > 0;
    if (!ve) ciegos++;
    console.log(`${ve ? "CAE " : "NO CAE"} sabotaje «${nombre}»: ${r ? caen.join(", ") || "ningún caso" : "la migración ni corrió: " + String(err).slice(0, 160)}`);
  }
  console.log(ciegos ? `SABOTAJES: ${ciegos} no los ve el ensayo` : "SABOTAJES OK: todos caen");
  process.exitCode = ciegos ? 1 : 0;
} else {
  let r = null, err = null;
  try { r = await correr(casosSQL(cuerpoDe(crudo))); } catch (e) { err = e.message; }
  const res = evaluar(r);
  for (const x of res) console.log((x.ok ? "PASA " : "FALLA") + " " + x.id + "  " + (r ? x.dice : "no se pudo ensayar: " + err));
  if (r) console.log("las órdenes del ensayo: " + JSON.stringify({ orden: r.orden, reimpresion: r.reimpresion, sin_autorizacion: r.sin_autorizacion, ajena: r.ajena }));
  const mal = res.filter(x => !x.ok).length;
  console.log(mal ? `ENSAYO CON ${mal} FALLAS` : "ENSAYO OK");
  process.exitCode = mal ? 1 : 0;
}
