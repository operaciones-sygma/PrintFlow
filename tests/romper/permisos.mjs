// Tanda «permisos»: quién puede escribir con las RPC de PrintFlow que no pasaban por pf_puede_escribir() (v10.84.39).
// El hallazgo (recorrido del 5-oct): register_print, log_wakeup_ack y save_app_config sólo pedían ser «personal interno», así
// que el rol `visor` —el de Dulce, de sólo lectura desde v10.77— podía registrar impresiones, firmar el «Buenos días» y
// cambiar los precios de los químicos. Y register_print/save_app_config guardaban como autor el nombre que mandaba la
// pantalla, no el de la sesión.
//
// Cada caso llama la RPC como una persona real (JWT simulado, rol authenticated) DENTRO de una transacción que termina en
// RAISE EXCEPTION: nada queda escrito. Lo que pasa en la base se lee antes de deshacer.
// Uso: node tests/romper/permisos.mjs  (lo corre scripts/probar.mjs; necesita SUPABASE_ACCESS_TOKEN, sin él FALLA)
//      node tests/romper/permisos.mjs --ensayar docs/migrations/<archivo>.sql
//        aplica esa migración DENTRO de la misma transacción que se deshace y corre los casos contra ella (el ensayo).
import fs from "node:fs";
const PROYECTO = "uvhardaeooaxjrrgdjwa";
const iEnsayo = process.argv.indexOf("--ensayar");
const ANTES = iEnsayo >= 0 ? fs.readFileSync(process.argv[iEnsayo + 1], "utf8") : "";
// v10.84.196 — cada quien por su usuario de PrintFlow (public.users.username), no por un id escrito. El 27-nov «admin» pasó a la cuenta
// marcelo@sygma.mx (una sola cuenta, `ligar`), y con el id de su cuenta vieja la tanda simulaba una cuenta sin renglón: 42501 en lo de
// Dirección (el candado de la 196 frenó por eso). Dulce y «secretaria» se ligan después, y con el id viejo «Dulce no registra» habría
// pasado sin probar nada. El id de hoy se busca dentro de la transacción, antes de cambiar de rol; si falta un usuario, la tanda entera falla.
const U = {
  visor: "claude-pruebas",   // la cuenta de pruebas, visor
  dulce: "dulce",            // visor de verdad
  german: "german",
  secretaria: "secretaria",
  gerardo: "gerardo",        // produccion
  admin: "admin",
};
const USUARIOS = Object.values(U);
const ORDEN = "OP-MPYPMZ9NB3C";   // H-3612, entregada: el registro de impresión se ensaya ahí y se deshace

const como = quien => `perform set_config('request.jwt.claims', json_build_object('sub', v_uid->>'${U[quien]}', 'role', 'authenticated')::text, true);`;
const intento = (clave, quien, llamada) => `
  ${como(quien)}
  begin ${llamada}; v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('${clave}', v_estado);`;

const SQL = `
do $prueba$
declare
  r jsonb := '{}'::jsonb;
  v_estado text;
  v_precios jsonb := (select value from public.app_config where key = 'chemical_prices');
  v_uid jsonb := (select jsonb_object_agg(username, user_id) from public.users where username in (${USUARIOS.map(u => `'${u}'`).join(", ")}));
begin
  if (select count(*) from jsonb_object_keys(coalesce(v_uid, '{}'::jsonb))) <> ${USUARIOS.length} then
    raise exception 'CUENTAS: faltan usuarios de la prueba en public.users (están: %)', coalesce(v_uid, '{}'::jsonb);
  end if;
${ANTES}
  execute 'set local role authenticated';
  ${intento("visor_registra_impresion", "visor", `perform public.register_print('${ORDEN}', 'claude-pruebas', null)`)}
  ${intento("dulce_registra_impresion", "dulce", `perform public.register_print('${ORDEN}', 'dulce', null)`)}
  ${intento("visor_firma_buenos_dias", "visor", `perform public.log_wakeup_ack('claude-pruebas', 0, '[]'::jsonb)`)}
  ${intento("visor_cambia_precios", "visor", `perform public.save_app_config('chemical_prices', v_precios, 'claude-pruebas')`)}
  ${intento("german_cambia_precios", "german", `perform public.save_app_config('chemical_prices', v_precios, 'german')`)}
  ${intento("secretaria_cambia_precios", "secretaria", `perform public.save_app_config('chemical_prices', v_precios, 'secretaria')`)}
  ${intento("admin_cambia_precios", "admin", `perform public.save_app_config('chemical_prices', v_precios, 'gerardo')`)}
  ${intento("secretaria_registra_impresion", "secretaria", `perform public.register_print('${ORDEN}', 'admin', null)`)}
  ${intento("gerardo_firma_buenos_dias", "gerardo", `perform public.log_wakeup_ack('admin', 0, '[]'::jsonb)`)}
  -- v10.84.194-195b (ISO 9001): las no conformidades y los indicadores del mes, con los permisos que Central y la revisión amarraron
  ${intento("visor_detecta_nc", "visor", `perform public.nc_detectar()`)}
  ${intento("visor_anota_nc", "visor", `insert into public.no_conformidades (origen, que_paso) values ('queja', 'PRUEBA: se deshace')`)}
  ${intento("visor_ve_el_mes", "visor", `perform public.indicadores_del_mes_en_curso()`)}
  ${intento("admin_ve_el_mes", "admin", `perform public.indicadores_del_mes_en_curso()`)}
  ${intento("visor_calcula_un_mes", "visor", `perform public.indicadores_calcular('2026-11-01')`)}
  -- v10.84.203 — la evidencia de cada autorización: quién la registra y la marca (la base vuelve a revisar; a quien sí puede, una orden que no existe le contesta P0002)
  ${intento("visor_agrega_evidencia", "visor", `perform public.evidencia_agregar('OP-NO-EXISTE', 'x', 'x', 'x', 'image/jpeg', 1, 'foto', null)`)}
  ${intento("gerardo_agrega_evidencia", "gerardo", `perform public.evidencia_agregar('OP-NO-EXISTE', 'x', 'x', 'x', 'image/jpeg', 1, 'foto', null)`)}
  ${intento("secretaria_agrega_evidencia", "secretaria", `perform public.evidencia_agregar('OP-NO-EXISTE', 'x', 'x', 'x', 'image/jpeg', 1, 'foto', null)`)}
  ${intento("secretaria_ve_las_que_faltan", "secretaria", `perform count(*) from public.evidencias_que_faltan()`)}
  ${intento("visor_marca_evidencia", "visor", `perform public.evidencia_no_es_de_esta_orden(gen_random_uuid(), 'no es de esta orden')`)}
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000ff', 'role', 'authenticated')::text, true);   -- una cuenta que no es de PrintFlow
  begin perform public.nc_detectar(); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('ajeno_detecta_nc', v_estado);
  execute 'reset role';
  r := r || jsonb_build_object('anon_ejecuta_nc_detectar', has_function_privilege('anon', 'public.nc_detectar()', 'execute'),
    'sesion_ejecuta_calcular', has_function_privilege('authenticated', 'public.indicadores_calcular(date)', 'execute'),
    'sesion_cambia_lo_medido', has_column_privilege('authenticated', 'public.indicadores_mes', 'valores', 'update'));
  r := r || jsonb_build_object('anon_agrega_evidencia', has_function_privilege('anon', 'public.evidencia_agregar(text, text, text, text, text, bigint, text, bigint)', 'execute'),   -- v10.84.203
    'anon_ve_las_que_faltan', has_function_privilege('anon', 'public.evidencias_que_faltan()', 'execute'),
    'sesion_escribe_evidencias', has_table_privilege('authenticated', 'public.evidencias_autorizacion', 'insert') or has_table_privilege('authenticated', 'public.evidencias_autorizacion', 'update') or has_table_privilege('authenticated', 'public.evidencias_autorizacion', 'delete'),
    'deposito_cambiar_borrar', (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and cmd in ('UPDATE', 'DELETE', 'ALL') and (coalesce(qual, '') like '%evidencias-autorizacion%' or coalesce(with_check, '') like '%evidencias-autorizacion%')),
    'deposito_privado', (select not public from storage.buckets where id = 'evidencias-autorizacion'));
  r := r || jsonb_build_object(
    'precios_quien', (select updated_by from public.app_config where key = 'chemical_prices'),
    'impresion_quien', (select last_printed_by from public.orders where id = '${ORDEN}'),
    'buenos_dias_quien', (select details->>'user' from cobranza.audit_log where action = 'wakeup_acknowledged' order by created_at desc, id desc limit 1),
    'buenos_dias_autor', (select by_username from cobranza.audit_log where action = 'wakeup_acknowledged' order by created_at desc, id desc limit 1));
  -- sin sesión
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role anon';
  begin perform public.register_print('${ORDEN}', 'admin', null); v_estado := 'pasó'; exception when others then v_estado := sqlstate; end;
  r := r || jsonb_build_object('anon_registra_impresion', v_estado);
  raise exception 'PRUEBA %', r;
end
$prueba$;`;

const CASOS = [
  ["perm-visor-no-registra-impresion", r => r.visor_registra_impresion === "42501", r => `el visor al registrar una impresión: ${r.visor_registra_impresion}`],
  ["perm-dulce-no-registra-impresion", r => r.dulce_registra_impresion === "42501", r => `Dulce (visor) al registrar una impresión: ${r.dulce_registra_impresion}`],
  ["perm-visor-no-firma-buenos-dias", r => r.visor_firma_buenos_dias === "42501", r => `el visor al firmar el «Buenos días»: ${r.visor_firma_buenos_dias}`],
  ["perm-visor-no-cambia-precios", r => r.visor_cambia_precios === "42501", r => `el visor al cambiar los precios de químicos: ${r.visor_cambia_precios}`],
  ["perm-german-no-cambia-precios", r => r.german_cambia_precios === "42501", r => `german al cambiar los precios (en pantalla sólo admin): ${r.german_cambia_precios}`],
  ["perm-secretaria-no-cambia-precios", r => r.secretaria_cambia_precios === "42501", r => `secretaria al cambiar los precios: ${r.secretaria_cambia_precios}`],
  ["perm-admin-cambia-precios", r => r.admin_cambia_precios === "pasó", r => `admin al cambiar los precios: ${r.admin_cambia_precios}`],
  ["perm-precios-autor-es-la-sesion", r => r.precios_quien === "admin", r => `admin guardó los precios mandando «gerardo»; quedó como autor: ${r.precios_quien}`],
  ["perm-secretaria-registra-impresion", r => r.secretaria_registra_impresion === "pasó", r => `secretaria al registrar una impresión: ${r.secretaria_registra_impresion}`],
  ["perm-impresion-autor-es-la-sesion", r => r.impresion_quien === "secretaria", r => `secretaria registró mandando «admin»; quedó como quien imprimió: ${r.impresion_quien}`],
  ["perm-gerardo-firma-buenos-dias", r => r.gerardo_firma_buenos_dias === "pasó", r => `gerardo al firmar el «Buenos días»: ${r.gerardo_firma_buenos_dias}`],
  ["perm-buenos-dias-autor-es-la-sesion", r => r.buenos_dias_quien === "gerardo" && /^gerardo/.test(r.buenos_dias_autor || ""), r => `gerardo firmó mandando «admin»; quedó user=${r.buenos_dias_quien}, autor=${r.buenos_dias_autor}`],
  ["perm-sin-sesion-no-registra", r => r.anon_registra_impresion === "42501", r => `sin sesión (anon) al registrar una impresión: ${r.anon_registra_impresion}`],
  // v10.84.194-195b — no conformidades e indicadores del mes (ISO 9001)
  ["perm-iso-visor-corre-la-deteccion", r => r.visor_detecta_nc === "pasó", r => `el visor (ve la lista) al correr nc_detectar: ${r.visor_detecta_nc}`],
  ["perm-iso-visor-no-anota", r => r.visor_anota_nc === "42501", r => `el visor al anotar una queja: ${r.visor_anota_nc}`],
  ["perm-iso-el-mes-solo-direccion", r => r.visor_ve_el_mes === "42501" && r.admin_ve_el_mes === "pasó", r => `el mes en curso: visor ${r.visor_ve_el_mes}, Dirección ${r.admin_ve_el_mes}`],
  ["perm-iso-una-sesion-no-calcula-un-mes", r => r.visor_calcula_un_mes === "42501" && r.sesion_ejecuta_calcular === false, r => `indicadores_calcular: el visor ${r.visor_calcula_un_mes}; authenticated la ejecuta: ${r.sesion_ejecuta_calcular}`],
  ["perm-iso-otra-cuenta-no-detecta", r => r.ajeno_detecta_nc === "42501", r => `una cuenta que no es de PrintFlow al correr nc_detectar: ${r.ajeno_detecta_nc}`],
  // (Central) la rama de «sin sesión» de nc_detectar es segura sólo porque anon no la ejecuta
  ["perm-iso-sin-sesion-no-ejecuta-la-deteccion", r => r.anon_ejecuta_nc_detectar === false, r => `anon ejecuta nc_detectar: ${r.anon_ejecuta_nc_detectar}`],
  ["perm-iso-nadie-cambia-lo-medido", r => r.sesion_cambia_lo_medido === false, r => `authenticated puede cambiar indicadores_mes.valores: ${r.sesion_cambia_lo_medido}`],
  // v10.84.203 — la evidencia de cada autorización (ISO 9001; Marcelo, 13-dic): sólo la registran Pre-prensa, Secretaría, el vendedor (lo suyo) y Dirección; nadie cambia ni borra
  ["perm-ev-el-visor-no-registra", r => r.visor_agrega_evidencia === "42501", r => `el visor registra evidencia: ${r.visor_agrega_evidencia}`],
  ["perm-ev-produccion-no-registra", r => r.gerardo_agrega_evidencia === "42501", r => `Producción registra evidencia: ${r.gerardo_agrega_evidencia}`],
  ["perm-ev-secretaria-pasa-el-permiso", r => r.secretaria_agrega_evidencia === "P0002", r => `Secretaría, con una orden que no existe (pasa el permiso y la base no la encuentra): ${r.secretaria_agrega_evidencia}`],
  ["perm-ev-secretaria-ve-las-que-faltan", r => r.secretaria_ve_las_que_faltan === "pasó", r => `Secretaría lee las que les falta la evidencia: ${r.secretaria_ve_las_que_faltan}`],
  ["perm-ev-el-visor-no-marca", r => r.visor_marca_evidencia === "42501", r => `el visor marca «No es de esta orden»: ${r.visor_marca_evidencia}`],
  ["perm-ev-sin-sesion-no-ejecuta", r => r.anon_agrega_evidencia === false && r.anon_ve_las_que_faltan === false, r => `anon: registra ${r.anon_agrega_evidencia}, lee la lista ${r.anon_ve_las_que_faltan}`],
  ["perm-ev-la-tabla-solo-por-las-funciones", r => r.sesion_escribe_evidencias === false, r => `authenticated escribe evidencias_autorizacion directo: ${r.sesion_escribe_evidencias}`],
  ["perm-ev-el-deposito-privado-y-sin-cambiar-ni-borrar", r => r.deposito_privado === true && r.deposito_cambiar_borrar === 0, r => `el depósito privado ${r.deposito_privado} · políticas para cambiar o borrar ${r.deposito_cambiar_borrar}`],
];

async function correr() {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!token) throw new Error("falta SUPABASE_ACCESS_TOKEN en el entorno (el token del CLI de Supabase)");
  const res = await fetch(`https://api.supabase.com/v1/projects/${PROYECTO}/database/query`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ query: SQL }),
    signal: AbortSignal.timeout(60000),
  });
  const txt = await res.text();
  const m = /PRUEBA (\{.*?\})(\\n|\n|")/s.exec(txt.replace(/\\"/g, '"'));
  if (!m) throw new Error(`la prueba no llegó a su final (HTTP ${res.status}): ${txt.slice(0, 300)}`);
  return JSON.parse(m[1]);
}

let r = null, error = null;
try { r = await correr(); } catch (e) { error = e.message; }
let mal = 0;
for (const [id, pasa, dice] of CASOS) {
  const ok = !!r && pasa(r);
  if (!ok) mal++;
  console.log((ok ? "PASA " : "FALLA") + " " + id + "  " + (r ? dice(r) : "no se pudo probar: " + error));
}
process.exitCode = mal ? 1 : 0;
