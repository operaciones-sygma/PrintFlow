// v10.84.204 — el ensayo de v10.84.204_enlace_y_codigo.sql CONTRA PRODUCCIÓN, dentro de un DO que siempre truena: nada se queda (ni los depósitos, ni las
// tablas, ni las funciones, ni los archivos de mentira que se registran en storage.objects). Por la API de administración (SUPABASE_ACCESS_TOKEN), como el de la 203.
// Cada persona se simula con request.jwt.claims y su rol (authenticated, anon o service_role, que es la función pública), con su cuenta de verdad buscada por su
// rol en public.users. En el ensayo is_business_hours() contesta «sí» (también se deshace) para que los avisos del cliente no se descarten por la hora.
//
//   node docs/migrations/v10.84.204_ensayar.mjs              el ensayo: tiene que decir «ENSAYO OK»
//   node docs/migrations/v10.84.204_ensayar.mjs --sabotajes  cada sabotaje de la migración tiene que hacer caer al menos un caso (si uno pasa, el ensayo no ve)
//
// Lo que mira (lo que debería pasar, por lo que significa para el cliente, para Pre-prensa y para el auditor): quién manda la prueba y quién no; que el enlace no
// se guarda y vale 7 días; uno vivo por orden (otro enlace u otra versión lo apagan); que sólo la función pública abre y decide; lo que pide cada decisión; que la
// decisión se guarda una vez, no se cambia ni se borra y no mueve la orden («📝», no «✅»); los avisos; la versión vieja, el PDF sin revisar, el enlace vencido y
// la orden que ya no espera; el freno a los 20 intentos sin guardar la IP; el código de la foto (10 minutos, 5 fotos, la misma foto una vez, cerrarlo); la
// evidencia «enlace» y «celular» de ESA orden; los permisos de cada función, los depósitos, las políticas y el tiempo real.
import fs from "node:fs";

const aqui = new URL(".", import.meta.url);
const crudo = fs.readFileSync(new URL("v10.84.204_enlace_y_codigo.sql", aqui), "utf8").replace(/\r\n/g, "\n");
// el cuerpo: lo que va entre «begin;» y «commit;», sin los topes «set local» (el DO de la API ya trae los suyos)
const cuerpoDe = sql => {
  const i = sql.indexOf("\nbegin;\n"), j = sql.lastIndexOf("\ncommit;\n");
  if (i < 0 || j < 0) throw new Error("no encuentro begin/commit en la migración");
  return sql.slice(i + 8, j).replace(/^set local (lock|statement)_timeout.*$/gm, "");
};
// en dos partes (Central, 13-dic): lo que toma candados (la restricción de la evidencia y las políticas de storage.objects) va al final de la migración, y en el
// ensayo también: primero todo lo demás y sus casos, y al final esa parte y los casos que la necesitan (los depósitos y la evidencia «enlace» y «celular»)
const MARCA_FINAL = "-- ── 7. AL FINAL";
const partesDe = sql => {
  const c = cuerpoDe(sql), k = c.indexOf(MARCA_FINAL);
  if (k < 0 || c.indexOf(MARCA_FINAL, k + 1) >= 0) throw new Error("no encuentro una sola vez la parte del final («-- ── 7. AL FINAL») en la migración");
  return [c.slice(0, k), c.slice(k)];
};

// huellas de archivos de mentira (nunca de uno de verdad) y la huella de un enlace en SQL
const X = c => c.repeat(64 / c.length);
const [H1, H2, H3, H4, H5, H8, H9, HF, HF2] = ["1", "2", "3", "4", "5", "8", "9", "f", "e"].map(X);
const [HC1, HC2, HC3, HC4, HC5, HC6, HC7, HC9] = ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c9"].map(X);
const [HX, HX2, HY, HZ] = ["ab", "ac", "ad", "ae"].map(X);
const H = t => `encode(sha256(convert_to(${t}, 'UTF8')), 'hex')`;
const COMO = {
  dueno: "execute 'reset role'; perform set_config('request.jwt.claims', '', true);",
  servicio: "execute 'set local role service_role'; perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);",
  anon: "perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true); execute 'set local role anon';",
  sesion: quien => `execute 'set local role authenticated'; perform set_config('request.jwt.claims', json_build_object('sub', ${quien}, 'role', 'authenticated')::text, true);`,
};
// un intento: lo que pasó (pasó, o el sqlstate) en r[clave]
const intento = (clave, sql) => `begin ${sql}; v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;\n  r := r || jsonb_build_object('${clave}', v_estado);`;
// un intento que contesta un jsonb (su estado, o el sqlstate)
const estado = (clave, sql) => `begin v_j := ${sql}; v_estado := coalesce(v_j->>'estado', '?'); exception when others then v_j := null; v_estado := sqlstate; end;\n  r := r || jsonb_build_object('${clave}', v_estado);`;
const subir = (deposito, ruta, bytes, tipo) => `insert into storage.objects (bucket_id, name, owner_id, metadata) values ('${deposito}', ${ruta}, null, '{"size": ${bytes}, "mimetype": "${tipo}"}')`;

const casosSQL = (parteA, parteB) => String.raw`
do $ensayo$
declare
  r jsonb := '{}'::jsonb;
  v_estado text;
  v_n int;
  v_j jsonb;
  v_txt text;
  i int;
  v_md5_antes text := md5(pg_get_functiondef('public.evidencia_agregar(text, text, text, text, text, bigint, text, bigint)'::regprocedure));
  v_pre uuid := (select user_id from public.users where role = 'preprensa' and active and user_id is not null order by username limit 1);
  v_sec uuid := (select user_id from public.users where role = 'secretaria' and active and user_id is not null order by username limit 1);
  v_ven uuid := (select user_id from public.users where role = 'vendedor' and active and user_id is not null order by username limit 1);
  v_ven_nombre text := (select username from public.users where role = 'vendedor' and active and user_id is not null order by username limit 1);
  v_pro uuid := (select user_id from public.users where role = 'produccion' and active and user_id is not null order by username limit 1);
  v_vis uuid := (select user_id from public.users where role = 'visor' and active and user_id is not null order by username limit 1);
  v_ger uuid := (select user_id from public.users where role = 'german' and active and user_id is not null order by username limit 1);
  v_adm uuid := (select user_id from public.users where role = 'admin' and active and user_id is not null order by username limit 1);
  v_ord text; v_ord_otra text; v_ord_ajena text; v_ord_aut text;
  v_p1 uuid; v_p1_v int; v_p2 uuid; v_p2_v int; v_p3 uuid; v_p3_v int; v_p4 uuid; v_px uuid;
  v_tok1 text; v_tok2 text; v_tok3 text; v_tok4 text; v_h1 text; v_h2 text; v_h3 text; v_h4 text;
  v_c1 text; v_c2 text; v_c2_id uuid;
  v_ocho text[] := array['textos', 'datos', 'medidas', 'colores', 'logos', 'acabados', 'frente_vuelta', 'cantidad'];
  v_siete text[] := array['textos', 'datos', 'medidas', 'colores', 'logos', 'acabados', 'frente_vuelta'];
  v_pa uuid; v_ea uuid; v_ca uuid; v_vencido uuid;
begin
  perform set_config('lock_timeout', '2s', true);   -- si otro tiene tomada una tabla, falla en 2 s sin dejar nada
  if v_pre is null or v_sec is null or v_ven is null or v_pro is null or v_vis is null or v_ger is null or v_adm is null then
    raise exception 'CUENTAS: falta una cuenta por rol (pre %, sec %, ven %, pro %, vis %, ger %, adm %)', v_pre, v_sec, v_ven, v_pro, v_vis, v_ger, v_adm;
  end if;

-- ═══ la migración, tal cual, menos su parte del final (lo que toma candados) ═══
${parteA}
-- ═══ los casos que no la necesitan ═══
  -- una orden en Diseño, una en otra etapa, una que el vendedor no ve y una (otra) con su autorización vigente
  select o.id into v_ord from public.orders o where o.stage in ('design', 'proof_client') and o.cancelled_at is null order by o.created_at desc limit 1;
  if v_ord is null then
    -- ninguna espera al cliente (el domingo 13-dic en la noche, ninguna): una de más adelante pasa a Diseño SÓLO dentro del ensayo, y se deshace con todo
    select o.id into v_ord from public.orders o
     where o.stage in ('ctp', 'proof_printing', 'placas_listas', 'ready') and o.cancelled_at is null and o.production_number is not null order by o.created_at desc limit 1;
    update public.orders set stage = 'design' where id = v_ord;
    r := r || jsonb_build_object('orden_movida_a_diseno', true);
  end if;
  select o.id into v_ord_otra from public.orders o where o.stage not in ('design', 'proof_client') and o.cancelled_at is null and o.stage not like '%cancel%' order by o.created_at desc limit 1;
  select o.id into v_ord_ajena from public.orders o
   where o.cancelled_at is null
     and lower(coalesce(o.created_by, '')) <> lower(v_ven_nombre) and lower(coalesce(o.agent, '')) <> lower(v_ven_nombre) and lower(coalesce(o.client_agent, '')) <> lower(v_ven_nombre)
     and o.created_by_uid is distinct from v_ven
   order by (o.stage = 'design') desc, o.created_at desc limit 1;
  select t.order_id into v_ord_aut
    from public.order_timeline t join public.orders o on o.id = t.order_id
   where public.es_renglon_de_autorizacion(t.action) and t.action not like '✅ Reimpresión%' and o.proof_approved is not null and o.cancelled_at is null and t.order_id <> v_ord
     and t.id = (select t2.id from public.order_timeline t2 where t2.order_id = t.order_id and public.es_renglon_de_autorizacion(t2.action) order by t2.created_at desc, t2.id desc limit 1)
   order by t.created_at desc limit 1;
  r := r || jsonb_build_object('orden', v_ord, 'otra_etapa', v_ord_otra, 'ajena', v_ord_ajena, 'con_autorizacion', v_ord_aut, 'md5_antes', v_md5_antes);
  if v_ord is null or v_ord_otra is null or v_ord_ajena is null or v_ord_aut is null then raise exception 'PRUEBA %', r; end if;

  -- los archivos como los deja Storage o la función pública (como dueño de la base: las políticas de los depósitos llegan al final)
  ${subir("pruebas-cliente", `v_ord || '/${H1}.jpg'`, 1000, "image/jpeg")};
  ${subir("pruebas-cliente", `v_ord || '/${H2}.jpg'`, 2000, "image/jpeg")};
  ${subir("pruebas-cliente", `v_ord_otra || '/${H1}.jpg'`, 1000, "image/jpeg")};
  ${subir("fotos-celular", `v_ord || '/${HC1}.jpg'`, 3000, "image/jpeg")};
  ${subir("fotos-celular", `v_ord || '/${HC2}.jpg'`, 3000, "image/jpeg")};
  ${subir("fotos-celular", `v_ord || '/${HC3}.jpg'`, 3000, "image/jpeg")};
  ${subir("fotos-celular", `v_ord || '/${HC4}.jpg'`, 3000, "image/jpeg")};
  ${subir("fotos-celular", `v_ord || '/${HC5}.jpg'`, 3000, "image/jpeg")};
  ${subir("fotos-celular", `v_ord || '/${HC6}.jpg'`, 3000, "image/jpeg")};
  ${subir("evidencias-autorizacion", `v_ord || '/${HF}.png'`, 5000, "image/png")};

  -- ── la versión: registrar, la misma otra vez, y lo que no debe pasar ──
  ${COMO.sesion("v_pre")}
  begin select id, version into v_p1, v_p1_v from public.prueba_cliente_agregar(v_ord, v_ord || '/${H1}.jpg', '${H1}', 'prueba-v1.jpg', 'image/jpeg', 1000); v_estado := 'pasó';
  exception when others then v_estado := sqlstate || ' ' || translate(left(sqlerrm, 140), '"\', '''/'); end;
  r := r || jsonb_build_object('p1', v_estado, 'p1_version', v_p1_v);
  begin select id into v_px from public.prueba_cliente_agregar(v_ord, v_ord || '/${H1}.jpg', '${H1}', 'otra-vez.jpg', 'image/jpeg', 1000); v_estado := case when v_px = v_p1 then 'la misma' else 'otra' end;
  exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('p1_otra_vez', v_estado);
  ${intento("p_ruta_mala", `perform public.prueba_cliente_agregar(v_ord, v_ord || '/otra.jpg', '${H2}', 'x.jpg', 'image/jpeg', 2000)`)}
  ${intento("p_sin_archivo", `perform public.prueba_cliente_agregar(v_ord, v_ord || '/${H9}.jpg', '${H9}', 'x.jpg', 'image/jpeg', 2000)`)}
  ${intento("p_otro_tamano", `perform public.prueba_cliente_agregar(v_ord, v_ord || '/${H2}.jpg', '${H2}', 'x.jpg', 'image/jpeg', 1999)`)}
  ${intento("p_otra_etapa", `perform public.prueba_cliente_agregar(v_ord_otra, v_ord_otra || '/${H1}.jpg', '${H1}', 'x.jpg', 'image/jpeg', 1000)`)}
  ${COMO.sesion("v_vis")}
  ${intento("p_visor", `perform public.prueba_cliente_agregar(v_ord, v_ord || '/${H1}.jpg', '${H1}', 'x.jpg', 'image/jpeg', 1000)`)}
  ${COMO.sesion("v_pro")}
  ${intento("p_produccion", `perform public.prueba_cliente_agregar(v_ord, v_ord || '/${H1}.jpg', '${H1}', 'x.jpg', 'image/jpeg', 1000)`)}
  ${COMO.sesion("v_ger")}
  ${intento("p_german", `perform public.prueba_cliente_agregar(v_ord, v_ord || '/${H1}.jpg', '${H1}', 'x.jpg', 'image/jpeg', 1000)`)}
  ${COMO.sesion("v_ven")}
  ${intento("p_vendedor_ajena", `perform public.prueba_cliente_agregar(v_ord_ajena, v_ord_ajena || '/${H1}.jpg', '${H1}', 'x.jpg', 'image/jpeg', 1000)`)}

  -- ── el enlace: se enseña una vez, no se guarda, vale 7 días, uno vivo ──
  ${COMO.sesion("v_pre")}
  begin v_j := public.enlace_crear(v_ord, v_p1); v_tok1 := v_j->>'token'; v_estado := 'pasó'; exception when others then v_estado := sqlstate || ' ' || translate(left(sqlerrm, 140), '"\', '''/'); end;
  r := r || jsonb_build_object('e1', v_estado, 'e1_token_forma', coalesce(v_tok1 ~ '^[A-Za-z0-9_-]{32}$', false));
  v_h1 := ${H("coalesce(v_tok1, '')")};
  ${COMO.sesion("v_sec")}
  begin v_j := public.enlace_crear(v_ord, v_p1); v_tok2 := v_j->>'token'; v_estado := 'pasó'; exception when others then v_estado := sqlstate || ' ' || translate(left(sqlerrm, 140), '"\', '''/'); end;
  r := r || jsonb_build_object('e2', v_estado);
  v_h2 := ${H("coalesce(v_tok2, '')")};
  ${COMO.sesion("v_vis")}
  ${intento("e_visor", "v_j := public.enlace_crear(v_ord, v_p1)")}
  ${COMO.sesion("v_pro")}
  ${intento("e_produccion", "v_j := public.enlace_crear(v_ord, v_p1)")}
  ${COMO.sesion("v_pre")}
  ${intento("e_prueba_ajena", "v_j := public.enlace_crear(v_ord, gen_random_uuid())")}
  ${COMO.dueno}
  select count(*) into v_n from public.enlaces_cliente where token_huella = v_h1;
  r := r || jsonb_build_object('e1_huella', v_n);
  select count(*) into v_n from public.enlaces_cliente e where position(coalesce(v_tok1, '#') in to_jsonb(e)::text) > 0 or position(coalesce(v_tok2, '#') in to_jsonb(e)::text) > 0;
  r := r || jsonb_build_object('e_token_guardado', v_n);
  select extract(epoch from (vence_en - creado_en))::int into v_n from public.enlaces_cliente where token_huella = v_h1;
  r := r || jsonb_build_object('e1_segundos', v_n);
  select count(*) into v_n from public.order_timeline where order_id = v_ord and action = '🔗 Enlace al cliente para autorizar la prueba, versión 1 (vale 7 días)' and by_user = 'preprensa';
  r := r || jsonb_build_object('e1_renglon', v_n);
  select count(*) into v_n from public.enlaces_cliente where order_id = v_ord and decidido_en is null and anulado_en is null;
  r := r || jsonb_build_object('e_vivos', v_n);
  select anulado_motivo || '/' || coalesce((anulado_por = v_sec)::text, 'sin quién') into v_txt from public.enlaces_cliente where token_huella = v_h1;
  r := r || jsonb_build_object('e1_apagado', v_txt);
  select creado_por_rol || '/' || (creado_por_nombre is not null)::text into v_txt from public.enlaces_cliente where token_huella = v_h2;
  r := r || jsonb_build_object('e2_quien', v_txt);

  -- ── abrir: sólo la función pública; cuenta; lo apagado no enseña la prueba; el freno a los 20 sin guardar la IP ──
  ${COMO.sesion("v_pre")}
  ${intento("abrir_sesion", "v_j := public.publico_enlace_abrir(v_h2, '10.0.0.1', true)")}
  ${COMO.anon}
  ${intento("abrir_anon", "v_j := public.publico_enlace_abrir(v_h2, '10.0.0.1', true)")}
  ${COMO.servicio}
  ${estado("abrir", "public.publico_enlace_abrir(v_h2, '10.0.0.1', true)")}
  r := r || jsonb_build_object('abrir_ruta', v_j->'prueba'->>'ruta' = v_ord || '/${H1}.jpg', 'abrir_huella', v_j->'prueba'->>'huella', 'abrir_rol', v_j->'remitente'->>'rol',
                               'abrir_folio', (v_j->'orden'->>'folio') is not null, 'abrir_orden', v_j->>'order_id' = v_ord);
  ${estado("abrir_sin_contar", "public.publico_enlace_abrir(v_h2, '10.0.0.1', false)")}
  ${estado("abrir_apagado", "public.publico_enlace_abrir(v_h1, '10.0.0.1', true)")}
  r := r || jsonb_build_object('abrir_apagado_motivo', v_j->>'motivo', 'abrir_apagado_ruta', v_j->'prueba'->>'ruta', 'abrir_apagado_producto', v_j->'orden'->>'producto');
  ${estado("abrir_no_huella", "public.publico_enlace_abrir('no-es-huella', '10.0.0.1', true)")}
  ${estado("abrir_no_existe", `public.publico_enlace_abrir('${HZ}', '10.0.0.1', true)`)}
  for i in 1..20 loop perform public.publico_enlace_abrir('${HZ}', '10.0.0.9', true); end loop;
  ${estado("abrir_frenado", "public.publico_enlace_abrir(v_h2, '10.0.0.9', true)")}
  ${estado("abrir_otra_ip", "public.publico_enlace_abrir(v_h2, '10.0.0.1', false)")}
  ${COMO.dueno}
  select aperturas into v_n from public.enlaces_cliente where token_huella = v_h2;
  r := r || jsonb_build_object('aperturas', v_n);
  select count(*) into v_n from public.intentos_publicos where ip_huella = public.publico_ip_huella('10.0.0.9');
  r := r || jsonb_build_object('intentos_de_la_ip', v_n);
  select count(*) into v_n from public.intentos_publicos x where position('10.0.0.9' in to_jsonb(x)::text) > 0;
  r := r || jsonb_build_object('ip_guardada', v_n);

  -- ── decidir: lo que pide cada decisión (nada se guarda a medias) ──
  create or replace function public.is_business_hours() returns boolean language sql stable as $bh$ select true $bh$;   -- sólo en el ensayo (se deshace)
  ${COMO.servicio}
  ${estado("d_siete_puntos", `public.publico_enlace_decidir(v_h2, 'autorizo', v_siete, false, null, 'José Pérez', 'Compras', '${HF}', 5000, '${H1}', '10.0.0.1', 'Mozilla/5.0 (ensayo)')`)}
  ${estado("d_sin_firma", `public.publico_enlace_decidir(v_h2, 'autorizo', v_ocho, false, null, 'José Pérez', 'Compras', null, null, '${H1}', '10.0.0.1', 'Mozilla/5.0 (ensayo)')`)}
  ${estado("d_firma_no_llego", `public.publico_enlace_decidir(v_h2, 'autorizo', v_ocho, false, null, 'José Pérez', 'Compras', '${HF2}', 4000, '${H1}', '10.0.0.1', 'Mozilla/5.0 (ensayo)')`)}
  ${estado("d_firma_otro_tamano", `public.publico_enlace_decidir(v_h2, 'autorizo', v_ocho, false, null, 'José Pérez', 'Compras', '${HF}', 4999, '${H1}', '10.0.0.1', 'Mozilla/5.0 (ensayo)')`)}
  ${estado("d_cambios_vacios", `public.publico_enlace_decidir(v_h2, 'con_cambios', v_siete, false, '   ', 'José Pérez', 'Compras', '${HF}', 5000, '${H1}', '10.0.0.1', 'Mozilla/5.0 (ensayo)')`)}
  ${estado("d_sin_nombre", `public.publico_enlace_decidir(v_h2, 'autorizo', v_ocho, false, null, 'Jo', 'Compras', '${HF}', 5000, '${H1}', '10.0.0.1', 'Mozilla/5.0 (ensayo)')`)}
  ${estado("d_sin_puesto", `public.publico_enlace_decidir(v_h2, 'autorizo', v_ocho, false, null, 'José Pérez', ' ', '${HF}', 5000, '${H1}', '10.0.0.1', 'Mozilla/5.0 (ensayo)')`)}
  ${estado("d_decision_rara", `public.publico_enlace_decidir(v_h2, 'tal_vez', v_ocho, false, null, 'José Pérez', 'Compras', '${HF}', 5000, '${H1}', '10.0.0.1', 'Mozilla/5.0 (ensayo)')`)}
  ${estado("d_punto_raro", `public.publico_enlace_decidir(v_h2, 'con_cambios', array['textos', 'otro'], false, 'Cambiar el logo', 'José Pérez', 'Compras', '${HF}', 5000, '${H1}', '10.0.0.1', 'x')`)}
  ${estado("d_otra_version", `public.publico_enlace_decidir(v_h2, 'autorizo', v_ocho, false, null, 'José Pérez', 'Compras', '${HF}', 5000, '${H2}', '10.0.0.1', 'Mozilla/5.0 (ensayo)')`)}
  ${estado("d_no_autorizo_con_firma", `public.publico_enlace_decidir(v_h2, 'no_autorizo', '{}', false, 'Cambiar el logo', 'José Pérez', 'Compras', '${HF}', 5000, '${H1}', '10.0.0.1', 'x')`)}
  ${COMO.dueno}
  select count(*) into v_n from public.decisiones_cliente where order_id = v_ord;
  r := r || jsonb_build_object('d_a_medias', v_n);

  -- ── decidir: autoriza, una vez; el renglón «📝» (no es autorización) y los avisos ──
  ${COMO.servicio}
  begin v_j := public.publico_enlace_decidir(v_h2, 'autorizo', v_ocho || array['textos'], false, 'esto no va', '  José   Pérez ', 'Compras', '${HF}', 5000, '${H1}', '10.0.0.1', 'Mozilla/5.0 (ensayo)');
    v_estado := coalesce(v_j->>'estado', '?'); exception when others then v_j := null; v_estado := sqlstate || ' ' || translate(left(sqlerrm, 160), '"\', '''/'); end;
  r := r || jsonb_build_object('d_ok', v_estado, 'd_ok_nombre', v_j->'decision'->>'nombre', 'd_ok_cambios', v_j->'decision'->>'cambios', 'd_ok_ruta', (v_j->'prueba'->>'ruta') is not null,
                               'd_ok_firma', v_j->'decision'->>'firma_ruta' = v_ord || '/${HF}.png');
  begin v_j := public.publico_enlace_decidir(v_h2, 'no_autorizo', '{}', false, 'Ya cambié de opinión', 'Otra Persona', 'Gerente', null, null, '${H1}', '10.0.0.1', 'x');
    v_estado := (v_j->>'estado') || '/' || coalesce(v_j->'decision'->>'decision', '?'); exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('d_otra_vez', v_estado);
  ${estado("abrir_decidido", "public.publico_enlace_abrir(v_h2, '10.0.0.1', true)")}
  r := r || jsonb_build_object('abrir_decidido_decision', v_j->'decision'->>'decision', 'abrir_decidido_ruta', (v_j->'prueba'->>'ruta') is not null);
  ${COMO.dueno}
  select count(*) into v_n from public.decisiones_cliente where order_id = v_ord;
  r := r || jsonb_build_object('d_renglones', v_n);
  select jsonb_build_object('revisado', to_jsonb(revisado), 'ip', ip, 'navegador', navegador, 'firma', firma_ruta = v_ord || '/${HF}.png', 'huella', prueba_huella = '${H1}',
                            'version', prueba_version, 'cambios', cambios, 'nombre', nombre)
    into v_j from public.decisiones_cliente where order_id = v_ord;
  r := r || jsonb_build_object('d_guardada', v_j);
  select (decidido_en is not null) into v_txt from public.enlaces_cliente where token_huella = v_h2;
  r := r || jsonb_build_object('d_enlace_decidido', v_txt);
  select count(*) into v_n from public.order_timeline where order_id = v_ord and action = '📝 El cliente respondió por el enlace: autorizó la prueba, versión 1 · José Pérez (Compras)' and by_user = 'cliente';
  r := r || jsonb_build_object('d_renglon', v_n);
  select count(*) into v_n from public.order_timeline where order_id = v_ord and action like '📝 El cliente respondió%' and public.es_renglon_de_autorizacion(action);
  r := r || jsonb_build_object('d_renglon_es_autorizacion', v_n);
  select coalesce(jsonb_agg(target_role order by target_role), '[]'::jsonb) into v_j from public.notifications where order_id = v_ord and type = 'cliente_decidio';
  r := r || jsonb_build_object('d_avisos', v_j);
  ${COMO.sesion("v_pre")}
  ${intento("anular_decidido", "perform public.enlace_anular((select e.id from public.enlaces_cliente e where e.token_huella = v_h2))")}

  -- ── lo guardado no se cambia ni se borra (ni el dueño de la base), y la sesión no escribe las tablas ──
  ${COMO.dueno}
  ${intento("decision_cambia", "update public.decisiones_cliente set nombre = 'Otro Nombre' where order_id = v_ord")}
  ${intento("decision_borra", "delete from public.decisiones_cliente where order_id = v_ord")}
  ${intento("prueba_cambia", "update public.pruebas_cliente set nombre = 'otro.jpg' where order_id = v_ord")}
  ${intento("enlace_deshace", "update public.enlaces_cliente set decidido_en = null where token_huella = v_h2")}
  ${intento("enlace_cambia_huella", `update public.enlaces_cliente set token_huella = '${HZ}' where token_huella = v_h1`)}
  ${intento("enlace_borra", "delete from public.enlaces_cliente where token_huella = v_h1")}
  ${COMO.sesion("v_pre")}
  ${intento("sesion_escribe_decision", `insert into public.decisiones_cliente (enlace_id, order_id, prueba_id, prueba_version, prueba_huella, prueba_tipo, decision, nombre, puesto) values (gen_random_uuid(), v_ord, gen_random_uuid(), 1, '${H1}', 'image/jpeg', 'no_autorizo', 'Alguien', 'Nadie')`)}
  ${intento("sesion_cambia_enlace", "update public.enlaces_cliente set aperturas = 99 where order_id = v_ord")}

  -- ── las versiones: la vieja no se manda; una nueva apaga el enlace vivo ──
  begin select id, version into v_p2, v_p2_v from public.prueba_cliente_agregar(v_ord, v_ord || '/${H2}.jpg', '${H2}', 'prueba-v2.jpg', 'image/jpeg', 2000); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('p2', v_estado, 'p2_version', v_p2_v);
  ${intento("e_version_vieja", "v_j := public.enlace_crear(v_ord, v_p1)")}
  begin v_j := public.enlace_crear(v_ord, v_p2); v_tok3 := v_j->>'token'; v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('e3', v_estado);
  v_h3 := ${H("coalesce(v_tok3, '')")};
  ${COMO.dueno}
  ${subir("pruebas-cliente", `v_ord || '/${H3}.png'`, 3000, "image/png")};
  ${COMO.sesion("v_pre")}
  begin select id, version into v_p3, v_p3_v from public.prueba_cliente_agregar(v_ord, v_ord || '/${H3}.png', '${H3}', 'prueba-v3.png', 'image/png', 3000); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('p3', v_estado, 'p3_version', v_p3_v);
  ${COMO.dueno}
  select anulado_motivo into v_txt from public.enlaces_cliente where token_huella = v_h3;
  r := r || jsonb_build_object('e3_apagado', v_txt);

  -- ── el PDF y «No autorizo» ──
  ${subir("pruebas-cliente", `v_ord || '/${H4}.pdf'`, 4000, "application/pdf")};
  ${COMO.sesion("v_pre")}
  select id into v_p4 from public.prueba_cliente_agregar(v_ord, v_ord || '/${H4}.pdf', '${H4}', 'prueba-v4.pdf', 'application/pdf', 4000);
  v_j := public.enlace_crear(v_ord, v_p4); v_tok4 := v_j->>'token';
  v_h4 := ${H("coalesce(v_tok4, '')")};
  ${COMO.servicio}
  ${estado("pdf_sin_revisar", `public.publico_enlace_decidir(v_h4, 'autorizo', v_ocho, false, null, 'José Pérez', 'Compras', '${HF}', 5000, '${H4}', '10.0.0.1', 'x')`)}
  ${estado("no_autorizo", `public.publico_enlace_decidir(v_h4, 'no_autorizo', v_ocho, false, 'Cambiar el teléfono a 477 000 0000', 'Ana Gómez', 'Mercadotecnia', null, null, '${H4}', '10.0.0.2', 'y')`)}
  ${COMO.dueno}
  select jsonb_build_object('firma', firma_ruta, 'revisado', to_jsonb(d.revisado), 'pdf', pdf_revisado, 'cambios', cambios) into v_j
    from public.decisiones_cliente d join public.enlaces_cliente e on e.id = d.enlace_id where e.token_huella = v_h4;
  r := r || jsonb_build_object('no_autorizo_guardado', v_j);
  select count(*) into v_n from public.order_timeline where order_id = v_ord
     and action = '📝 El cliente respondió por el enlace: no autorizó la prueba, versión 4 · Ana Gómez (Mercadotecnia) · Qué corregir: Cambiar el teléfono a 477 000 0000';
  r := r || jsonb_build_object('no_autorizo_renglon', v_n);
  select count(*) into v_n from public.notifications where order_id = v_ord and type = 'cliente_decidio';
  r := r || jsonb_build_object('avisos_total', v_n);

  -- ── la orden que ya no espera y el enlace vencido (escritos como dueño) ──
  insert into public.pruebas_cliente (order_id, version, ruta, huella, nombre, tipo, bytes, subida_por) values (v_ord_otra, 99, v_ord_otra || '/${HZ}.jpg', '${HZ}', 'p.jpg', 'image/jpeg', 1000, v_pre) returning id into v_pa;
  insert into public.enlaces_cliente (order_id, prueba_id, token_huella, creado_por, creado_por_rol, vence_en)
  values (v_ord_otra, v_pa, ${H("'ENSAYO-otra-etapa'")}, v_pre, 'preprensa', now() + interval '7 days');
  insert into public.enlaces_cliente (order_id, prueba_id, token_huella, creado_por, creado_por_rol, creado_en, vence_en)
  values (v_ord, v_p4, ${H("'ENSAYO-vencido'")}, v_pre, 'preprensa', now() - interval '8 days', now() - interval '1 day') returning id into v_vencido;
  ${COMO.servicio}
  ${estado("abrir_otra_etapa", `public.publico_enlace_abrir(${H("'ENSAYO-otra-etapa'")}, '10.0.0.3', true)`)}
  ${estado("decidir_otra_etapa", `public.publico_enlace_decidir(${H("'ENSAYO-otra-etapa'")}, 'autorizo', v_ocho, false, null, 'José Pérez', 'Compras', '${HF}', 5000, '${H1}', '10.0.0.3', 'x')`)}
  ${estado("abrir_vencido", `public.publico_enlace_abrir(${H("'ENSAYO-vencido'")}, '10.0.0.3', true)`)}
  ${estado("decidir_vencido", `public.publico_enlace_decidir(${H("'ENSAYO-vencido'")}, 'no_autorizo', '{}', false, 'No me gusta', 'José Pérez', 'Compras', null, null, '${H4}', '10.0.0.3', 'x')`)}
  ${COMO.sesion("v_pre")}
  ${intento("anular", "perform public.enlace_anular(v_vencido)")}
  ${COMO.dueno}
  select anulado_motivo into v_txt from public.enlaces_cliente where id = v_vencido;
  r := r || jsonb_build_object('anular_motivo', v_txt);
  select count(*) into v_n from public.order_timeline where order_id = v_ord and action = '🔗 Se apagó el enlace al cliente de la versión 4 de la prueba';
  r := r || jsonb_build_object('anular_renglon', v_n);

  -- ── el código de la foto ──
  ${COMO.sesion("v_pre")}
  begin v_j := public.codigo_foto_crear(v_ord); v_c1 := v_j->>'codigo'; v_estado := 'pasó'; exception when others then v_estado := sqlstate || ' ' || translate(left(sqlerrm, 140), '"\', '''/'); end;
  r := r || jsonb_build_object('c1', v_estado, 'c1_forma', coalesce(v_c1 ~ '^[A-Za-z0-9_-]{32}$', false),
                               'c1_segundos', extract(epoch from ((v_j->>'vence_en')::timestamptz - (v_j->>'ahora')::timestamptz))::int, 'c1_max', v_j->>'max_fotos');
  begin v_j := public.codigo_foto_crear(v_ord); v_c2 := v_j->>'codigo'; v_c2_id := (v_j->>'codigo_id')::uuid; v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('c2', v_estado);
  ${COMO.sesion("v_vis")}
  ${intento("c_visor", "v_j := public.codigo_foto_crear(v_ord)")}
  ${COMO.sesion("v_pro")}
  ${intento("c_produccion", "v_j := public.codigo_foto_crear(v_ord)")}
  ${COMO.sesion("v_ven")}
  ${intento("c_vendedor_ajena", "v_j := public.codigo_foto_crear(v_ord_ajena)")}
  ${COMO.dueno}
  select cerrado_motivo into v_txt from public.codigos_foto where codigo_huella = ${H("coalesce(v_c1, '')")};
  r := r || jsonb_build_object('c1_cerrado', v_txt);
  select count(*) into v_n from public.codigos_foto x where position(coalesce(v_c2, '#') in to_jsonb(x)::text) > 0;
  r := r || jsonb_build_object('c_codigo_guardado', v_n);
  ${COMO.sesion("v_pre")}
  ${intento("c_abrir_sesion", `v_j := public.publico_codigo_abrir(${H("coalesce(v_c2, '')")}, '10.0.0.4')`)}
  ${COMO.servicio}
  ${estado("c_abrir", `public.publico_codigo_abrir(${H("coalesce(v_c2, '')")}, '10.0.0.4')`)}
  r := r || jsonb_build_object('c_abrir_orden', v_j->>'order_id' = v_ord, 'c_abrir_fotos', v_j->>'fotos', 'c_abrir_max', v_j->>'max');
  ${estado("c1_abrir", `public.publico_codigo_abrir(${H("coalesce(v_c1, '')")}, '10.0.0.4')`)}
  ${estado("f_sin_archivo", `public.publico_foto_registrar(${H("coalesce(v_c2, '')")}, '${HC7}', 'image/jpeg', 3000, '10.0.0.4', 'Safari')`)}
  ${estado("f1", `public.publico_foto_registrar(${H("coalesce(v_c2, '')")}, '${HC1}', 'image/jpeg', 3000, '10.0.0.4', 'Safari')`)}
  r := r || jsonb_build_object('f1_fotos', v_j->>'fotos');
  ${estado("f1_otra_vez", `public.publico_foto_registrar(${H("coalesce(v_c2, '')")}, '${HC1}', 'image/jpeg', 3000, '10.0.0.4', 'Safari')`)}
  r := r || jsonb_build_object('f1_otra_vez_fotos', v_j->>'fotos', 'f1_otra_vez_repetida', v_j->>'repetida');
  perform public.publico_foto_registrar(${H("coalesce(v_c2, '')")}, '${HC2}', 'image/jpeg', 3000, '10.0.0.4', 'Safari');
  perform public.publico_foto_registrar(${H("coalesce(v_c2, '')")}, '${HC3}', 'image/jpeg', 3000, '10.0.0.4', 'Safari');
  perform public.publico_foto_registrar(${H("coalesce(v_c2, '')")}, '${HC4}', 'image/jpeg', 3000, '10.0.0.4', 'Safari');
  ${estado("f5", `public.publico_foto_registrar(${H("coalesce(v_c2, '')")}, '${HC5}', 'image/jpeg', 3000, '10.0.0.4', 'Safari')`)}
  r := r || jsonb_build_object('f5_fotos', v_j->>'fotos');
  ${estado("f6", `public.publico_foto_registrar(${H("coalesce(v_c2, '')")}, '${HC6}', 'image/jpeg', 3000, '10.0.0.4', 'Safari')`)}
  ${estado("c_lleno", `public.publico_codigo_abrir(${H("coalesce(v_c2, '')")}, '10.0.0.4')`)}
  ${COMO.sesion("v_pre")}
  select count(*) into v_n from public.fotos_celular where order_id = v_ord;
  r := r || jsonb_build_object('f_pre_ve', v_n);
  ${COMO.sesion("v_vis")}
  select count(*) into v_n from public.fotos_celular where order_id = v_ord;
  r := r || jsonb_build_object('f_visor_ve', v_n);
  ${COMO.sesion("v_sec")}
  ${intento("c_cierra_otro", "perform public.codigo_foto_cerrar(v_c2_id, 'registrada')")}
  ${COMO.sesion("v_pre")}
  ${intento("c_cierra", "perform public.codigo_foto_cerrar(v_c2_id, 'registrada')")}
  ${COMO.servicio}
  ${estado("f_cerrado", `public.publico_foto_registrar(${H("coalesce(v_c2, '')")}, '${HC6}', 'image/jpeg', 3000, '10.0.0.4', 'Safari')`)}
  ${COMO.dueno}
  insert into public.codigos_foto (order_id, codigo_huella, creado_por, creado_en, vence_en) values (v_ord, ${H("'ENSAYO-codigo-vencido'")}, v_adm, now() - interval '11 minutes', now() - interval '1 minute');
  ${COMO.servicio}
  ${estado("c_vencido_abrir", `public.publico_codigo_abrir(${H("'ENSAYO-codigo-vencido'")}, '10.0.0.4')`)}
  ${estado("c_vencido_foto", `public.publico_foto_registrar(${H("'ENSAYO-codigo-vencido'")}, '${HC6}', 'image/jpeg', 3000, '10.0.0.4', 'Safari')`)}

  -- ── quién lee las tablas ──
  ${COMO.anon}
  begin select count(*) into v_n from public.pruebas_cliente; v_estado := 'filas:' || v_n::text; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('anon_lee_pruebas', v_estado);
  begin select count(*) into v_n from public.decisiones_cliente; v_estado := 'filas:' || v_n::text; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('anon_lee_decisiones', v_estado);
  ${COMO.sesion("v_vis")}
  select count(*) into v_n from public.pruebas_cliente where order_id = v_ord;
  r := r || jsonb_build_object('visor_ve_versiones', v_n);
  select count(*) into v_n from public.decisiones_cliente where order_id = v_ord;
  r := r || jsonb_build_object('visor_ve_decisiones', v_n);
  select count(*) into v_n from public.codigos_foto where order_id = v_ord;
  r := r || jsonb_build_object('visor_ve_codigos', v_n);
  begin select count(*) into v_n from public.intentos_publicos; v_estado := 'filas:' || v_n::text; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('sesion_lee_intentos', v_estado);

  -- ═══ la parte del final de la migración (lo que toma candados: la restricción de la evidencia y las políticas de storage.objects) ═══
  ${COMO.dueno}
${parteB}
  -- ═══ los casos que la necesitan: los depósitos y la evidencia «enlace» y «celular» ═══
  -- ── los depósitos: quién sube, quién ve, y que nadie cambia ni borra ──
  ${COMO.sesion("v_pre")}
  ${intento("pre_sube_prueba", `insert into storage.objects (bucket_id, name, owner_id, metadata) values ('pruebas-cliente', v_ord || '/${H8}.jpg', v_pre::text, '{"size": 800, "mimetype": "image/jpeg"}')`)}
  ${intento("pre_sube_sin_huella", `insert into storage.objects (bucket_id, name, owner_id, metadata) values ('pruebas-cliente', v_ord || '/prueba.jpg', v_pre::text, '{}')`)}
  ${intento("pre_sube_a_fotos_celular", `insert into storage.objects (bucket_id, name, owner_id, metadata) values ('fotos-celular', v_ord || '/${HC7}.jpg', v_pre::text, '{}')`)}
  begin update storage.objects set metadata = '{"size": 1}' where bucket_id in ('pruebas-cliente', 'fotos-celular'); get diagnostics v_n = row_count; v_estado := 'filas:' || v_n::text; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('pre_cambia_depositos', v_estado);
  begin delete from storage.objects where bucket_id in ('pruebas-cliente', 'fotos-celular'); get diagnostics v_n = row_count; v_estado := 'filas:' || v_n::text; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('pre_borra_depositos', v_estado);
  select count(*) into v_n from storage.objects where bucket_id = 'fotos-celular' and name like v_ord || '/%';
  r := r || jsonb_build_object('pre_ve_fotos_celular', v_n);
  ${COMO.sesion("v_vis")}
  ${intento("visor_sube_prueba", `insert into storage.objects (bucket_id, name, owner_id, metadata) values ('pruebas-cliente', v_ord || '/${H9}.jpg', v_vis::text, '{}')`)}
  select count(*) into v_n from storage.objects where bucket_id = 'pruebas-cliente' and name like v_ord || '/%';
  r := r || jsonb_build_object('visor_ve_pruebas', v_n);
  select count(*) into v_n from storage.objects where bucket_id = 'fotos-celular' and name like v_ord || '/%';
  r := r || jsonb_build_object('visor_ve_fotos_celular', v_n);
  ${COMO.sesion("v_pro")}
  ${intento("produccion_sube_prueba", `insert into storage.objects (bucket_id, name, owner_id, metadata) values ('pruebas-cliente', v_ord || '/${H9}.jpg', v_pro::text, '{}')`)}
  ${COMO.sesion("v_ven")}
  ${intento("vendedor_sube_a_ajena", `insert into storage.objects (bucket_id, name, owner_id, metadata) values ('pruebas-cliente', v_ord_ajena || '/${H9}.jpg', v_ven::text, '{}')`)}
  ${COMO.anon}
  ${intento("anon_sube_prueba", `insert into storage.objects (bucket_id, name, owner_id, metadata) values ('pruebas-cliente', v_ord || '/${H9}.jpg', null, '{}')`)}
  begin select count(*) into v_n from storage.objects where bucket_id in ('pruebas-cliente', 'fotos-celular'); v_estado := 'filas:' || v_n::text; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('anon_ve_depositos', v_estado);

  -- ── la evidencia «enlace» y «celular», de ESA orden (lo del cliente, escrito como dueño en la orden con su autorización) ──
  ${COMO.dueno}
  ${subir("pruebas-cliente", `v_ord_aut || '/${H5}.jpg'`, 1500, "image/jpeg")};
  insert into public.pruebas_cliente (order_id, version, ruta, huella, nombre, tipo, bytes, subida_por) values (v_ord_aut, 1, v_ord_aut || '/${H5}.jpg', '${H5}', 'p.jpg', 'image/jpeg', 1500, v_pre) returning id into v_pa;
  insert into public.enlaces_cliente (order_id, prueba_id, token_huella, creado_por, creado_por_rol, vence_en, decidido_en)
  values (v_ord_aut, v_pa, ${H("'ENSAYO-con-autorizacion'")}, v_pre, 'preprensa', now() + interval '7 days', now()) returning id into v_ea;
  ${subir("evidencias-autorizacion", `v_ord_aut || '/${HF2}.png'`, 4000, "image/png")};
  insert into public.decisiones_cliente (enlace_id, order_id, prueba_id, prueba_version, prueba_huella, prueba_tipo, decision, revisado, nombre, puesto, firma_ruta, firma_huella, firma_bytes)
  values (v_ea, v_ord_aut, v_pa, 1, '${H5}', 'image/jpeg', 'autorizo', v_ocho, 'José Pérez', 'Compras', v_ord_aut || '/${HF2}.png', '${HF2}', 4000);
  insert into public.codigos_foto (order_id, codigo_huella, creado_por, vence_en) values (v_ord_aut, ${H("'ENSAYO-codigo-con-autorizacion'")}, v_pre, now() + interval '10 minutes') returning id into v_ca;
  insert into public.fotos_celular (codigo_id, order_id, ruta, huella, tipo, bytes) values (v_ca, v_ord_aut, v_ord_aut || '/${HC9}.jpg', '${HC9}', 'image/jpeg', 2500);
  ${subir("evidencias-autorizacion", `v_ord_aut || '/${HC9}.jpg'`, 2500, "image/jpeg")};
  ${subir("evidencias-autorizacion", `v_ord_aut || '/${HX}.png'`, 100, "image/png")};
  ${subir("evidencias-autorizacion", `v_ord_aut || '/${HX2}.jpg'`, 200, "image/jpeg")};
  ${subir("evidencias-autorizacion", `v_ord_aut || '/${HY}.jpg'`, 300, "image/jpeg")};
  ${COMO.sesion("v_pre")}
  begin perform public.evidencia_agregar(v_ord_aut, v_ord_aut || '/${HF2}.png', '${HF2}', 'Firma del cliente.png', 'image/png', 4000, 'enlace', null); v_estado := 'pasó';
  exception when others then v_estado := sqlstate || ' ' || translate(left(sqlerrm, 140), '"\', '''/'); end;
  r := r || jsonb_build_object('ev_enlace', v_estado);
  ${intento("ev_enlace_ajena", `perform public.evidencia_agregar(v_ord_aut, v_ord_aut || '/${HX}.png', '${HX}', 'x.png', 'image/png', 100, 'enlace', null)`)}
  begin perform public.evidencia_agregar(v_ord_aut, v_ord_aut || '/${HC9}.jpg', '${HC9}', 'foto-del-celular.jpg', 'image/jpeg', 2500, 'celular', null); v_estado := 'pasó';
  exception when others then v_estado := sqlstate || ' ' || translate(left(sqlerrm, 140), '"\', '''/'); end;
  r := r || jsonb_build_object('ev_celular', v_estado);
  ${intento("ev_celular_ajena", `perform public.evidencia_agregar(v_ord_aut, v_ord_aut || '/${HX2}.jpg', '${HX2}', 'x.jpg', 'image/jpeg', 200, 'celular', null)`)}
  ${intento("ev_origen_raro", `perform public.evidencia_agregar(v_ord_aut, v_ord_aut || '/${HY}.jpg', '${HY}', 'foto.jpg', 'image/jpeg', 300, 'otro', null)`)}
  ${intento("ev_foto_sigue", `perform public.evidencia_agregar(v_ord_aut, v_ord_aut || '/${HY}.jpg', '${HY}', 'foto.jpg', 'image/jpeg', 300, 'foto', null)`)}

  -- ── permisos, depósitos, políticas y tiempo real ──
  ${COMO.dueno}
  r := r || jsonb_build_object(
    'priv_anon_abre', has_function_privilege('anon', 'public.publico_enlace_abrir(text, text, boolean)', 'execute'),
    'priv_public_abre', has_function_privilege('public', 'public.publico_enlace_abrir(text, text, boolean)', 'execute'),
    'priv_sesion_abre', has_function_privilege('authenticated', 'public.publico_enlace_abrir(text, text, boolean)', 'execute'),
    'priv_sesion_decide', has_function_privilege('authenticated', 'public.publico_enlace_decidir(text, text, text[], boolean, text, text, text, text, bigint, text, text, text)', 'execute'),
    'priv_sesion_codigo', has_function_privilege('authenticated', 'public.publico_codigo_abrir(text, text)', 'execute'),
    'priv_sesion_foto', has_function_privilege('authenticated', 'public.publico_foto_registrar(text, text, text, bigint, text, text)', 'execute'),
    'priv_sesion_fallo', has_function_privilege('authenticated', 'public.publico_fallo(text, text)', 'execute'),
    'priv_sesion_frenado', has_function_privilege('authenticated', 'public.publico_frenado(text)', 'execute'),
    'priv_servicio_abre', has_function_privilege('service_role', 'public.publico_enlace_abrir(text, text, boolean)', 'execute'),
    'priv_servicio_decide', has_function_privilege('service_role', 'public.publico_enlace_decidir(text, text, text[], boolean, text, text, text, text, bigint, text, text, text)', 'execute'),
    'priv_servicio_foto', has_function_privilege('service_role', 'public.publico_foto_registrar(text, text, text, bigint, text, text)', 'execute'),
    'priv_sesion_crea', has_function_privilege('authenticated', 'public.enlace_crear(text, uuid)', 'execute'),
    'priv_sesion_prueba', has_function_privilege('authenticated', 'public.prueba_cliente_agregar(text, text, text, text, text, bigint)', 'execute'),
    'priv_sesion_codigo_crea', has_function_privilege('authenticated', 'public.codigo_foto_crear(text)', 'execute'),
    'priv_anon_crea', has_function_privilege('anon', 'public.enlace_crear(text, uuid)', 'execute'),
    'priv_anon_prueba', has_function_privilege('anon', 'public.prueba_cliente_agregar(text, text, text, text, text, bigint)', 'execute'),
    'priv_anon_codigo', has_function_privilege('anon', 'public.codigo_foto_crear(text)', 'execute'),
    'priv_anon_anula', has_function_privilege('anon', 'public.enlace_anular(uuid)', 'execute'),
    'priv_sesion_disparador', has_function_privilege('authenticated', 'public.cliente_solo_agrega()', 'execute'),
    'priv_sesion_cuida', has_function_privilege('authenticated', 'public.enlaces_cliente_cuida()', 'execute'),
    'priv_evidencia_sigue', has_function_privilege('authenticated', 'public.evidencia_agregar(text, text, text, text, text, bigint, text, bigint)', 'execute'),
    'priv_anon_evidencia', has_function_privilege('anon', 'public.evidencia_agregar(text, text, text, text, text, bigint, text, bigint)', 'execute'));
  select jsonb_object_agg(id, jsonb_build_object('publico', public, 'tope', file_size_limit, 'tipos', to_jsonb(allowed_mime_types))) into v_j
    from storage.buckets where id in ('pruebas-cliente', 'fotos-celular');
  r := r || jsonb_build_object('depositos', v_j);
  select count(*) into v_n from pg_policies
   where schemaname = 'storage' and tablename = 'objects' and cmd in ('UPDATE', 'DELETE', 'ALL')
     and ((coalesce(qual, '') || coalesce(with_check, '')) ~ '(pruebas-cliente|fotos-celular)' or (coalesce(qual, '') || coalesce(with_check, '')) !~ 'bucket_id');
  r := r || jsonb_build_object('politicas_cambiar_borrar', v_n);
  select count(*) into v_n from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname in ('pruebas_cliente_suben', 'pruebas_cliente_leen', 'fotos_celular_leen');
  r := r || jsonb_build_object('politicas', v_n);
  select count(*) into v_n from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'decisiones_cliente';
  r := r || jsonb_build_object('tiempo_real', v_n);

  raise exception 'PRUEBA %', r;
end
$ensayo$;`;

const ES = v => v === true || v === "true";
const ESPERA = [
  ["ens-01-pre-sube-la-version", r => r.pre_sube_prueba === "pasó", r => `${r.pre_sube_prueba}`],
  ["ens-02-sin-huella-o-a-fotos-celular-no", r => r.pre_sube_sin_huella !== "pasó" && r.pre_sube_a_fotos_celular !== "pasó", r => `sin huella ${r.pre_sube_sin_huella} · a fotos-celular ${r.pre_sube_a_fotos_celular}`],
  ["ens-03-nadie-cambia-ni-borra-en-los-depositos", r => !/^filas:[1-9]/.test(String(r.pre_cambia_depositos)) && !/^filas:[1-9]/.test(String(r.pre_borra_depositos)), r => `cambia ${r.pre_cambia_depositos} · borra ${r.pre_borra_depositos}`],
  ["ens-04-quien-sube-la-version", r => r.visor_sube_prueba !== "pasó" && r.produccion_sube_prueba !== "pasó" && r.vendedor_sube_a_ajena !== "pasó" && r.anon_sube_prueba !== "pasó",
    r => `visor ${r.visor_sube_prueba} · producción ${r.produccion_sube_prueba} · vendedor a ajena ${r.vendedor_sube_a_ajena} · anon ${r.anon_sube_prueba}`],
  ["ens-05-quien-ve-los-depositos", r => r.visor_ve_pruebas === 5 && r.visor_ve_fotos_celular === 0 && r.pre_ve_fotos_celular === 6 && !/^filas:[1-9]/.test(String(r.anon_ve_depositos)),
    r => `visor ve versiones ${r.visor_ve_pruebas}, fotos ${r.visor_ve_fotos_celular} · pre ve fotos ${r.pre_ve_fotos_celular} · anon ${r.anon_ve_depositos}`],
  ["ens-06-la-version-1", r => r.p1 === "pasó" && r.p1_version === 1 && r.p1_otra_vez === "la misma", r => `${r.p1} · versión ${r.p1_version} · el mismo archivo otra vez: ${r.p1_otra_vez}`],
  ["ens-07-la-version-que-no-debe-pasar", r => r.p_ruta_mala === "P0001" && r.p_sin_archivo === "P0001" && r.p_otro_tamano === "P0001" && r.p_otra_etapa === "P0001",
    r => `ruta mala ${r.p_ruta_mala} · sin archivo ${r.p_sin_archivo} · otro tamaño ${r.p_otro_tamano} · otra etapa ${r.p_otra_etapa}`],
  ["ens-08-quien-registra-la-version", r => r.p_visor === "42501" && r.p_produccion === "42501" && r.p_german === "42501" && r.p_vendedor_ajena === "42501",
    r => `visor ${r.p_visor} · producción ${r.p_produccion} · Germán ${r.p_german} · vendedor a ajena ${r.p_vendedor_ajena}`],
  ["ens-09-el-enlace-se-ensena-una-vez-y-no-se-guarda", r => r.e1 === "pasó" && r.e1_token_forma === true && r.e1_huella === 1 && r.e_token_guardado === 0,
    r => `${r.e1} · 32 letras ${r.e1_token_forma} · su huella ${r.e1_huella} · el enlace guardado ${r.e_token_guardado}`],
  ["ens-10-vale-7-dias-y-deja-su-renglon", r => r.e1_segundos === 7 * 86400 && r.e1_renglon === 1, r => `${r.e1_segundos} s · renglón 🔗 ${r.e1_renglon}`],
  ["ens-11-uno-vivo-el-nuevo-apaga-al-anterior", r => r.e2 === "pasó" && r.e_vivos === 1 && r.e1_apagado === "nuevo_enlace/true" && r.e2_quien === "secretaria/true",
    r => `${r.e2} · vivos ${r.e_vivos} · el anterior ${r.e1_apagado} · quién ${r.e2_quien}`],
  ["ens-12-quien-crea-el-enlace", r => r.e_visor === "42501" && r.e_produccion === "42501" && r.e_prueba_ajena === "P0001", r => `visor ${r.e_visor} · producción ${r.e_produccion} · versión ajena ${r.e_prueba_ajena}`],
  ["ens-13-solo-la-funcion-publica-abre", r => r.abrir_sesion === "42501" && r.abrir_anon === "42501", r => `la sesión ${r.abrir_sesion} · anon ${r.abrir_anon}`],
  ["ens-14-abrir-lo-vigente", r => r.abrir === "vigente" && r.abrir_ruta === true && r.abrir_huella === "1".repeat(64) && r.abrir_rol === "secretaria" && r.abrir_folio === true && r.abrir_orden === true,
    r => `${r.abrir} · ruta ${r.abrir_ruta} · huella ${String(r.abrir_huella).slice(0, 8)} · remitente ${r.abrir_rol} · folio ${r.abrir_folio} · orden ${r.abrir_orden}`],
  ["ens-15-abrir-cuenta-una-vez", r => r.abrir_sin_contar === "vigente" && r.abrir_otra_ip === "vigente" && r.aperturas === 1, r => `aperturas ${r.aperturas}`],
  ["ens-16-lo-apagado-no-ensena-la-prueba", r => r.abrir_apagado === "anulado" && r.abrir_apagado_motivo === "nuevo_enlace" && r.abrir_apagado_ruta == null && r.abrir_apagado_producto == null,
    r => `${r.abrir_apagado} (${r.abrir_apagado_motivo}) · ruta ${r.abrir_apagado_ruta} · producto ${r.abrir_apagado_producto}`],
  ["ens-17-el-enlace-que-no-existe", r => r.abrir_no_huella === "no_existe" && r.abrir_no_existe === "no_existe", r => `${r.abrir_no_huella} · ${r.abrir_no_existe}`],
  ["ens-18-frena-a-los-20-sin-guardar-la-ip", r => r.abrir_frenado === "demasiados" && r.intentos_de_la_ip === 20 && r.ip_guardada === 0,
    r => `a la 21: ${r.abrir_frenado} · intentos ${r.intentos_de_la_ip} · la IP escrita ${r.ip_guardada}`],
  ["ens-19-lo-que-pide-cada-decision", r => ["d_siete_puntos", "d_sin_firma", "d_firma_no_llego", "d_firma_otro_tamano", "d_cambios_vacios", "d_sin_nombre", "d_sin_puesto", "d_decision_rara", "d_punto_raro", "d_no_autorizo_con_firma"].every(k => r[k] === "22023"),
    r => ["d_siete_puntos", "d_sin_firma", "d_firma_no_llego", "d_firma_otro_tamano", "d_cambios_vacios", "d_sin_nombre", "d_sin_puesto", "d_decision_rara", "d_punto_raro", "d_no_autorizo_con_firma"].map(k => `${k.slice(2)} ${r[k]}`).join(" · ")],
  ["ens-20-otra-version-y-nada-a-medias", r => r.d_otra_version === "otra_version" && r.d_a_medias === 0, r => `otra versión: ${r.d_otra_version} · decisiones a medias ${r.d_a_medias}`],
  ["ens-21-autoriza", r => r.d_ok === "decidido" && r.d_ok_nombre === "José Pérez" && r.d_ok_cambios == null && r.d_ok_ruta === true && r.d_ok_firma === true,
    r => `${r.d_ok} · nombre «${r.d_ok_nombre}» · cambios ${r.d_ok_cambios} · la prueba ${r.d_ok_ruta} · firma ${r.d_ok_firma}`],
  ["ens-22-lo-guardado", r => !!r.d_guardada && JSON.stringify(r.d_guardada.revisado) === JSON.stringify(["acabados", "cantidad", "colores", "datos", "frente_vuelta", "logos", "medidas", "textos"])
    && r.d_guardada.ip === "10.0.0.1" && r.d_guardada.navegador === "Mozilla/5.0 (ensayo)" && r.d_guardada.firma === true && r.d_guardada.huella === true && r.d_guardada.version === 1 && r.d_guardada.cambios == null
    && r.d_enlace_decidido === "true", r => `${JSON.stringify(r.d_guardada)} · el enlace decidido ${r.d_enlace_decidido}`],
  ["ens-23-una-vez-y-no-cambia", r => r.d_otra_vez === "decidido/autorizo" && r.d_renglones === 1 && r.abrir_decidido === "decidido" && r.abrir_decidido_decision === "autorizo" && r.abrir_decidido_ruta === true,
    r => `otra vez: ${r.d_otra_vez} · renglones ${r.d_renglones} · abrir: ${r.abrir_decidido} (${r.abrir_decidido_decision}, prueba ${r.abrir_decidido_ruta})`],
  ["ens-24-el-renglon-no-es-autorizacion", r => r.d_renglon === 1 && r.d_renglon_es_autorizacion === 0, r => `renglón 📝 ${r.d_renglon} · cuenta como autorización ${r.d_renglon_es_autorizacion}`],
  ["ens-25-avisa-a-pre-prensa-y-a-quien-lo-mando", r => JSON.stringify(r.d_avisos) === JSON.stringify(["preprensa", "secretaria"]), r => `avisos ${JSON.stringify(r.d_avisos)}`],
  ["ens-26-el-decidido-no-se-apaga", r => r.anular_decidido === "P0001", r => `apagar el decidido: ${r.anular_decidido}`],
  ["ens-27-lo-guardado-no-se-cambia-ni-se-borra", r => ["decision_cambia", "decision_borra", "prueba_cambia", "enlace_deshace", "enlace_cambia_huella", "enlace_borra"].every(k => r[k] === "42501"),
    r => ["decision_cambia", "decision_borra", "prueba_cambia", "enlace_deshace", "enlace_cambia_huella", "enlace_borra"].map(k => `${k} ${r[k]}`).join(" · ")],
  ["ens-28-la-sesion-no-escribe-las-tablas", r => r.sesion_escribe_decision === "42501" && r.sesion_cambia_enlace === "42501", r => `escribe decisión ${r.sesion_escribe_decision} · cambia enlace ${r.sesion_cambia_enlace}`],
  ["ens-29-la-version-vieja-no-se-manda", r => r.p2 === "pasó" && r.p2_version === 2 && r.e_version_vieja === "P0001" && r.e3 === "pasó", r => `v2 ${r.p2} (${r.p2_version}) · la 1: ${r.e_version_vieja} · la 2: ${r.e3}`],
  ["ens-30-una-version-nueva-apaga-el-enlace", r => r.p3 === "pasó" && r.p3_version === 3 && r.e3_apagado === "nueva_version", r => `v3 ${r.p3} (${r.p3_version}) · el enlace de la 2: ${r.e3_apagado}`],
  ["ens-31-el-pdf-pide-revisarlo", r => r.pdf_sin_revisar === "22023", r => `autorizar el PDF sin revisarlo: ${r.pdf_sin_revisar}`],
  ["ens-32-no-autorizo", r => r.no_autorizo === "decidido" && !!r.no_autorizo_guardado && r.no_autorizo_guardado.firma == null && JSON.stringify(r.no_autorizo_guardado.revisado) === "[]"
    && r.no_autorizo_guardado.pdf === false && r.no_autorizo_guardado.cambios === "Cambiar el teléfono a 477 000 0000" && r.no_autorizo_renglon === 1 && r.avisos_total === 3,
    r => `${r.no_autorizo} · ${JSON.stringify(r.no_autorizo_guardado)} · renglón ${r.no_autorizo_renglon} · avisos ${r.avisos_total}`],
  ["ens-33-la-orden-que-ya-no-espera", r => r.abrir_otra_etapa === "ya_no_espera" && r.decidir_otra_etapa === "ya_no_espera", r => `abrir ${r.abrir_otra_etapa} · decidir ${r.decidir_otra_etapa}`],
  ["ens-34-el-enlace-vencido", r => r.abrir_vencido === "vencido" && r.decidir_vencido === "vencido", r => `abrir ${r.abrir_vencido} · decidir ${r.decidir_vencido}`],
  ["ens-35-apagar-a-mano", r => r.anular === "pasó" && r.anular_motivo === "a_mano" && r.anular_renglon === 1, r => `${r.anular} · ${r.anular_motivo} · renglón ${r.anular_renglon}`],
  ["ens-36-el-codigo", r => r.c1 === "pasó" && r.c1_forma === true && r.c1_segundos === 600 && r.c1_max === "5" && r.c2 === "pasó" && r.c1_cerrado === "otro_codigo" && r.c_codigo_guardado === 0,
    r => `${r.c1} · 32 letras ${r.c1_forma} · ${r.c1_segundos} s · máx ${r.c1_max} · otro: ${r.c2}, el primero ${r.c1_cerrado} · el código guardado ${r.c_codigo_guardado}`],
  ["ens-37-quien-crea-el-codigo", r => r.c_visor === "42501" && r.c_produccion === "42501" && r.c_vendedor_ajena === "42501", r => `visor ${r.c_visor} · producción ${r.c_produccion} · vendedor a ajena ${r.c_vendedor_ajena}`],
  ["ens-38-abrir-el-codigo", r => r.c_abrir_sesion === "42501" && r.c_abrir === "vigente" && r.c_abrir_orden === true && r.c_abrir_fotos === "0" && r.c_abrir_max === "5" && r.c1_abrir === "cerrado",
    r => `la sesión ${r.c_abrir_sesion} · ${r.c_abrir} (orden ${r.c_abrir_orden}, ${r.c_abrir_fotos} de ${r.c_abrir_max}) · el primero ${r.c1_abrir}`],
  ["ens-39-las-fotos", r => r.f_sin_archivo === "22023" && r.f1 === "ok" && r.f1_fotos === "1" && r.f1_otra_vez === "ok" && r.f1_otra_vez_fotos === "1" && r.f1_otra_vez_repetida === "true"
    && r.f5 === "ok" && r.f5_fotos === "5" && r.f6 === "lleno" && r.c_lleno === "lleno",
    r => `sin archivo ${r.f_sin_archivo} · la 1 ${r.f1} (${r.f1_fotos}) · otra vez ${r.f1_otra_vez} (${r.f1_otra_vez_fotos}, repetida ${r.f1_otra_vez_repetida}) · la 5 ${r.f5} (${r.f5_fotos}) · la 6 ${r.f6} · abrir ${r.c_lleno}`],
  ["ens-40-quien-ve-las-fotos", r => r.f_pre_ve === 5 && r.f_visor_ve === 0, r => `pre ${r.f_pre_ve} · visor ${r.f_visor_ve}`],
  ["ens-41-cerrar-el-codigo", r => r.c_cierra_otro === "42501" && r.c_cierra === "pasó" && r.f_cerrado === "cerrado", r => `otro ${r.c_cierra_otro} · quien lo abrió ${r.c_cierra} · foto después ${r.f_cerrado}`],
  ["ens-42-el-codigo-vencido", r => r.c_vencido_abrir === "vencido" && r.c_vencido_foto === "vencido", r => `abrir ${r.c_vencido_abrir} · foto ${r.c_vencido_foto}`],
  ["ens-43-evidencia-enlace-de-esa-orden", r => r.ev_enlace === "pasó" && r.ev_enlace_ajena === "P0001", r => `la firma ${r.ev_enlace} · otra imagen como «enlace» ${r.ev_enlace_ajena}`],
  ["ens-44-evidencia-celular-de-esa-orden", r => r.ev_celular === "pasó" && r.ev_celular_ajena === "P0001", r => `la foto ${r.ev_celular} · otra como «celular» ${r.ev_celular_ajena}`],
  ["ens-45-los-otros-origenes-igual", r => r.ev_origen_raro === "P0001" && r.ev_foto_sigue === "pasó", r => `origen raro ${r.ev_origen_raro} · «foto» ${r.ev_foto_sigue}`],
  ["ens-46-quien-lee-las-tablas", r => r.anon_lee_pruebas === "42501" && r.anon_lee_decisiones === "42501" && r.visor_ve_versiones === 4 && r.visor_ve_decisiones === 2 && r.visor_ve_codigos === 0 && r.sesion_lee_intentos === "42501",
    r => `anon: versiones ${r.anon_lee_pruebas}, decisiones ${r.anon_lee_decisiones} · visor: versiones ${r.visor_ve_versiones}, decisiones ${r.visor_ve_decisiones}, códigos ${r.visor_ve_codigos} · la sesión lee intentos ${r.sesion_lee_intentos}`],
  ["ens-47-permisos-de-las-funciones", r => r.priv_anon_abre === false && r.priv_public_abre === false && r.priv_sesion_abre === false && r.priv_sesion_decide === false && r.priv_sesion_codigo === false
    && r.priv_sesion_foto === false && r.priv_sesion_fallo === false && r.priv_sesion_frenado === false && r.priv_servicio_abre === true && r.priv_servicio_decide === true && r.priv_servicio_foto === true
    && r.priv_sesion_crea === true && r.priv_sesion_prueba === true && r.priv_sesion_codigo_crea === true && r.priv_anon_crea === false && r.priv_anon_prueba === false && r.priv_anon_codigo === false
    && r.priv_anon_anula === false && r.priv_sesion_disparador === false && r.priv_sesion_cuida === false && r.priv_evidencia_sigue === true && r.priv_anon_evidencia === false,
    r => Object.entries(r).filter(([k]) => k.startsWith("priv_")).map(([k, v]) => `${k.slice(5)} ${v}`).join(" · ")],
  ["ens-48-los-depositos-privados-y-sin-cambiar-ni-borrar", r => !!r.depositos && r.depositos["pruebas-cliente"]?.publico === false && r.depositos["pruebas-cliente"]?.tope === 10485760
    && JSON.stringify(r.depositos["pruebas-cliente"]?.tipos) === JSON.stringify(["image/jpeg", "image/png", "image/webp", "application/pdf"])
    && r.depositos["fotos-celular"]?.publico === false && JSON.stringify(r.depositos["fotos-celular"]?.tipos) === JSON.stringify(["image/jpeg", "image/png", "image/webp"])
    && r.politicas === 3 && r.politicas_cambiar_borrar === 0, r => `${JSON.stringify(r.depositos)} · políticas ${r.politicas} · para cambiar o borrar ${r.politicas_cambiar_borrar}`],
  ["ens-49-en-el-tiempo-real", r => r.tiempo_real === 1, r => `decisiones_cliente en supabase_realtime: ${r.tiempo_real}`],
];

// cada sabotaje cambia la migración en un punto; con él, al menos un caso tiene que caer (si no, el ensayo no lo ve)
const SABOTAJES = {
  "la decisión se puede cambiar": ["create trigger decisiones_cliente_solo_agrega before update or delete on public.decisiones_cliente for each row", "create trigger decisiones_cliente_solo_agrega before truncate on public.decisiones_cliente for each statement"],
  "la sesión abre el enlace": ["grant execute on function public.publico_enlace_abrir(text, text, boolean) to service_role;", "grant execute on function public.publico_enlace_abrir(text, text, boolean) to service_role, authenticated;"],
  "no revisa que llegó la firma": ["    if not found or v_obj.tam is distinct from p_firma_bytes then\n      raise exception 'La firma no llegó completa", "    if false then\n      raise exception 'La firma no llegó completa"],
  "la versión nueva no apaga el enlace": ["   where order_id = p_order_id and decidido_en is null and anulado_en is null;\n  return v_fila;", "   where false;\n  return v_fila;"],
  "sin freno": ["select count(*) >= 20 from public.intentos_publicos", "select count(*) >= 2000 from public.intentos_publicos"],
  "la evidencia «enlace» de cualquier imagen": ["  if p_origen = 'enlace' and not exists", "  if false and not exists"],
  "la versión en cualquier etapa": ["  if v_orden.cancelled_at is not null or v_orden.stage not in ('design', 'proof_client') then\n    raise exception '% no está esperando la autorización del cliente: ya está en otra etapa.', coalesce(v_orden.production_number, 'La orden') using errcode = 'P0001';\n  end if;\n  v_ext := case p_tipo", "  v_ext := case p_tipo"],
  "abrir no cuenta": ["update public.enlaces_cliente set aperturas = aperturas + 1,", "update public.enlaces_cliente set aperturas = aperturas,"],
  "las fotos sin tope": ["  if v_c.fotos >= v_c.max_fotos then\n    return jsonb_build_object('estado', 'lleno', 'fotos', v_c.fotos, 'max', v_c.max_fotos);\n  end if;\n  select (o.metadata", "  select (o.metadata"],
  "anon lee las tablas": ["  from public, anon, authenticated;\ngrant select on public.pruebas_cliente", "  from public, authenticated;\ngrant select on public.pruebas_cliente"],
  "el código vive más": ["now() + interval '10 minutes')\n  returning * into v_c;", "now() + interval '10 hours')\n  returning * into v_c;"],
  "el enlace vive más": ["now() + interval '7 days')\n  returning * into v_e;", "now() + interval '70 days')\n  returning * into v_e;"],
  "el vendedor manda ajenas": ["  if v_rol = 'vendedor' and p_order_id not in (select public.pf_visible_order_ids()) then\n    raise exception 'Sólo puedes mandar la prueba de tus órdenes.'", "  if false then\n    raise exception 'Sólo puedes mandar la prueba de tus órdenes.'"],
  "lo apagado enseña la prueba": ["  v_ve := v_estado in ('vigente', 'decidido');", "  v_ve := true;"],
  "el aviso sólo a Pre-prensa": ["  if v_destino is not null and v_destino <> 'preprensa' then", "  if false then"],
  "el enlace se puede deshacer": ["     or (old.decidido_en is not null and new.decidido_en is distinct from old.decidido_en)\n", "\n"],
};

async function correr(sql) {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!token) throw new Error("falta SUPABASE_ACCESS_TOKEN en el entorno (el token del CLI de Supabase)");
  const res = await fetch("https://api.supabase.com/v1/projects/uvhardaeooaxjrrgdjwa/database/query", {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ query: sql }), signal: AbortSignal.timeout(90000),
  });
  const txt = await res.text();
  const m = /PRUEBA (\{.*?\})(\\n|\n|")/s.exec(txt.replace(/\\"/g, '"'));
  if (!m) throw new Error(`el ensayo no llegó a su final (HTTP ${res.status}): ${txt.slice(0, 900)}`);
  return JSON.parse(m[1]);
}
const evaluar = r => ESPERA.map(([id, pasa, dice]) => ({ id, ok: !!r && (() => { try { return !!pasa(r); } catch { return false; } })(), dice: r ? (() => { try { return dice(r); } catch (e) { return "(" + e.message + ")"; } })() : "" }));

if (process.argv.includes("--sql")) {
  process.stdout.write(casosSQL(...partesDe(crudo)));   // para revisar el SQL que se manda, sin correrlo
} else if (process.argv.includes("--sabotajes")) {
  let ciegos = 0;
  for (const [nombre, [de, a]] of Object.entries(SABOTAJES)) {
    if (crudo.split(de).length !== 2) { console.log(`SABOTAJE «${nombre}»: el ancla no aparece una sola vez`); ciegos++; continue; }
    let r = null, err = null;
    try { r = await correr(casosSQL(...partesDe(crudo.replace(de, () => a)))); } catch (e) { err = e.message; }
    const caen = r ? evaluar(r).filter(x => !x.ok).map(x => x.id) : [];
    const ve = !r || caen.length > 0;
    if (!ve) ciegos++;
    console.log(`${ve ? "CAE " : "NO CAE"} sabotaje «${nombre}»: ${r ? caen.join(", ") || "ningún caso" : "la migración ni corrió: " + String(err).slice(0, 200)}`);
  }
  console.log(ciegos ? `SABOTAJES: ${ciegos} no los ve el ensayo` : "SABOTAJES OK: todos caen");
  process.exitCode = ciegos ? 1 : 0;
} else {
  let r = null, err = null;
  try { r = await correr(casosSQL(...partesDe(crudo))); } catch (e) { err = e.message; }
  const res = evaluar(r);
  for (const x of res) console.log((x.ok ? "PASA " : "FALLA") + " " + x.id + "  " + (r ? x.dice : "no se pudo ensayar: " + err));
  if (r) console.log("las órdenes del ensayo: " + JSON.stringify({ orden: r.orden, otra_etapa: r.otra_etapa, ajena: r.ajena, con_autorizacion: r.con_autorizacion }) + " · evidencia_agregar antes: " + r.md5_antes);
  const mal = res.filter(x => !x.ok).length;
  console.log(mal ? `ENSAYO CON ${mal} FALLAS` : "ENSAYO OK");
  process.exitCode = mal ? 1 : 0;
}
