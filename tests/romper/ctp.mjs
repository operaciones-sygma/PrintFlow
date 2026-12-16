// Tanda «ctp»: que el medidor de placas y m² del CTP (el tablero de Germán, CTPMaintenanceCounter) cuente lo que hace la máquina.
// La historia: en sep-2026 (v10.81.4-6) se creyó que el colector de Prinect escribía la MISMA placa hasta 8 veces en almacen.ctp_placas
// (un renglón por etapa del flujo) y v_ctp_placas dejó una fila por jid+tinta; esa cuenta se había validado contra las horas de encendido. El
// 15-dic Almacén midió que la tabla cruda cuadra con el contador de ciclos de la máquina y con el REC_LOG (70 de 74 días exactos) y que las
// «repetidas» eran copias de la misma tinta: placas de verdad. Marcelo, 15-dic, la «1a»: cada exposición es una placa (v10.84.216). Las fallas sí
// llegan dos veces a almacen.ctp_errores (tags FE y SE): v_ctp_errores y v_ctp_fallas cuentan cada evento una vez.
// Esta tanda vigila (Marcelo, 5-oct-2026: «que no hagamos una regresión»):
//   · el CÓDIGO: nada en src/ lee las tablas crudas; el contador lee v_ctp_placas y v_ctp_fallas, por páginas (v10.84.215); el mantenimiento
//     falla CERRADO (un error no puede mostrar el m² histórico como «sin mantenimiento»); el canal realtime.
//   · la BASE (sólo lectura, por la API de administración con SUPABASE_ACCESS_TOKEN): v_ctp_placas da un renglón por cada exposición hecha, sin
//     perder ni repetir ninguna, con sus 13 columnas; v_ctp_errores y v_ctp_fallas no repiten evento ni pierden ninguno; las tablas crudas sólo
//     las leen esas tres (v10.84.38: también lo que lee la pantalla CTP de SygmaAlmacen: placas por día, errores por código y los del resumen,
//     que cuadran); security_invoker; es_empleado() una vez por consulta; ctp_maintenance en la publicación realtime; reiniciar el contador,
//     sólo admin y german.
// Sin token, las revisiones de la base FALLAN (un candado que se salta solo no es candado).
//
// Uso: node tests/romper/ctp.mjs              (lo corre scripts/probar.mjs en cada subida)
//      node tests/romper/ctp.mjs --sabotajes  (rompe el arreglo a propósito y comprueba que cada revisión se pone en rojo)
//      node tests/romper/ctp.mjs --ensayar docs/migrations/<archivo>.sql [<otro>.sql …]   (v10.84.216) las revisiones de la base con esas
//        migraciones puestas antes, en la misma transacción, y deshechas al final: el ensayo. Sin begin ni commit en los archivos (lo confirmarían).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PROYECTO = "uvhardaeooaxjrrgdjwa";
const SABOTAJES = process.argv.includes("--sabotajes");
// v10.84.216 — el ensayo: las migraciones, en LF, antes de las revisiones y en el mismo pedido (una transacción implícita que se deshace)
const iEnsayo = process.argv.indexOf("--ensayar");
const ENSAYO = iEnsayo < 0 ? [] : process.argv.slice(iEnsayo + 1).filter(a => !a.startsWith("--"));
const ANTES = ENSAYO.map(f => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n")).join("\n");

function fuentes(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...fuentes(p));
    else if (/\.(jsx?|tsx?|mjs)$/.test(e.name)) out.push({ archivo: path.relative(RAIZ, p), texto: fs.readFileSync(p, "utf8") });
  }
  return out;
}

const tramo = (texto, desde, hasta) => {
  const i = texto.indexOf(desde);
  if (i < 0) return "";
  const j = texto.indexOf(hasta, i + desde.length);
  return texto.slice(i, j < 0 ? undefined : j);
};
// v10.84.215 — sin comentarios: el «.limit(20000)» que ya no se usa sigue nombrado en los que explican por qué (como en carga.mjs)
const sinComentarios = t => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
// la consulta a esa vista va dentro de todasLasFilas (por páginas, la regla 11)
const porPaginas = (texto, vista) => new RegExp('todasLasFilas\\(\\s*\\(\\)\\s*=>\\s*\\{?[^;]*?\\.from\\(\\s*"' + vista + '"\\s*\\)').test(texto);

// ── El código ────────────────────────────────────────────────────────────────────────────────────────────────────────────
function revisarCodigo(archivos) {
  const app = (archivos.find(a => a.archivo.replace(/\\/g, "/") === "src/App.jsx") || {}).texto || "";
  const contador = tramo(app, "function CTPMaintenanceCounter(", "function CTPResetConfirm(");
  const cargaMant = tramo(app, "async loadCtpMaintenance(", "async addCtpMaintenance(");
  const crudo = /\.from\(\s*["'`](ctp_placas|ctp_errores)["'`]\s*\)/;
  const conCrudo = archivos.filter(a => crudo.test(a.texto)).map(a => a.archivo);
  return [
    { id: "ctp-sin-crudo", ok: conCrudo.length === 0,
      detalle: conCrudo.length ? "lee almacen.ctp_placas/ctp_errores CRUDO en " + conCrudo.join(", ") + ": las placas van por v_ctp_placas (sólo las hechas) y las fallas por v_ctp_fallas (el par FE/SE una vez)" : "nada en src/ lee las tablas crudas del colector" },
    { id: "ctp-contador-lee-v_ctp_placas", ok: !!contador && /\.from\(\s*"v_ctp_placas"\s*\)/.test(contador),
      detalle: contador ? "el contador cuenta placas y m² desde almacen.v_ctp_placas (un renglón por exposición hecha)" : "no encontré CTPMaintenanceCounter en src/App.jsx" },
    { id: "ctp-contador-lee-v_ctp_fallas", ok: !!contador && /\.from\(\s*"v_ctp_fallas"\s*\)/.test(contador),
      detalle: "las placas fallidas salen de almacen.v_ctp_fallas (el par FE/SE contado una vez)" },
    { id: "ctp-mantenimiento-falla-cerrada", ok: !!cargaMant && /if\s*\(\s*error\s*\)\s*throw/.test(cargaMant),
      detalle: cargaMant ? "loadCtpMaintenance lanza si la consulta falla (no devuelve [] y apaga la alarma de «vencido»)" : "no encontré db.loadCtpMaintenance" },
    { id: "ctp-contador-realtime", ok: !!contador && /table\s*:\s*"ctp_maintenance"/.test(contador),
      detalle: "el contador escucha ctp_maintenance: un mantenimiento registrado en otra sesión lo reinicia aquí" },
    // v10.84.215 (Central, 16-dic) — PostgREST contesta 1,000 renglones como máximo aunque se le pida .limit(20000), en silencio (la regla 11):
    //   con la «1a» van ~1,400 placas por ciclo de mantenimiento. Lo que ve Germán con más de 1,000, en la tanda sesion (ses-817 a ses-821).
    (() => {
      const cuerpo = sinComentarios(contador), placas = porPaginas(cuerpo, "v_ctp_placas"), fallas = porPaginas(cuerpo, "v_ctp_fallas"), limite = /\.limit\(/.test(cuerpo);
      return { id: "ctp-contador-por-paginas", ok: !!contador && placas && fallas && !limite,
        detalle: !contador ? "no encontré CTPMaintenanceCounter en src/App.jsx" : placas && fallas && !limite
          ? "el contador pide v_ctp_placas y v_ctp_fallas por páginas (todasLasFilas): con más de 1,000 no se queda en 1,000"
          : [!placas && "v_ctp_placas NO va por todasLasFilas", !fallas && "v_ctp_fallas NO va por todasLasFilas", limite && "todavía trae un .limit() (PostgREST corta en 1,000 igual)"].filter(Boolean).join("; ") };
    })(),
  ];
}

// ── La base (sólo lectura) ───────────────────────────────────────────────────────────────────────────────────────────────
// La llave de «una placa» que usaba v_ctp_placas HASTA la v10.84.216 (jid + tinta; sin jid, trabajo + día de México + tinta): ya no es la de la
// vista; queda para el sabotaje (si alguien vuelve a poner ese DISTINCT ON, ctp-db-placas-cada-exposicion lo ve). La de «un evento del equipo»
// es la de v_ctp_errores y v_ctp_fallas (equipo + código + momento). Si alguien cambia la llave de una vista a propósito, se cambia aquí también.
const LLAVE_PLACA = "(coalesce(jid, coalesce(job_raw,'?')||'::'||((expuesta_at at time zone 'America/Mexico_City')::date)::text), coalesce(separacion,'?'))";
const LLAVE_EVENTO = "(hostname, codigo, ocurrio_at)";
const CODIGOS_FALLA = "codigo = any (array[7806,7412,7407,7609,7619,7950,5126,7610,7403,7628,7504,7611])";
const HOY_MX = "(now() at time zone 'America/Mexico_City')::date";
// Las ÚNICAS vistas que pueden leer las tablas crudas del colector (v10.84.38): v_ctp_placas (las exposiciones hechas) y las dos que cuentan
// cada evento una vez. Lo demás lee de ellas: la regla de qué es una placa o una falla vive en un solo lugar.
const PUERTAS = ["v_ctp_placas", "v_ctp_errores", "v_ctp_fallas"];
const VISTAS_CTP = [...PUERTAS, "v_ctp_placas_dia", "v_ctp_errores_top", "v_ctp_resumen"];
// las 13 columnas de v_ctp_placas, en su orden (las leen v_ctp_placas_dia, v_ctp_placas_mes, v_ctp_resumen y el medidor)
const COLUMNAS_PLACAS = "id bigint, hostname text, job_raw text, folio text, separacion text, expuesta_at timestamp with time zone, estado text, linea_hash text, recibido_at timestamp with time zone, tamano text, m2 numeric, cliente text, jid text";
const lista = xs => xs.map(x => `'${x}'`).join(",");

// Qué vistas leen las tablas crudas, fuera de las permitidas. Con la lista vacía es el sabotaje: tiene que salir alguien.
const sqlLectoresDelCrudo = permitidas => `
select count(*) = 0 as ok,
       coalesce('leen el crudo: ' || string_agg(distinct v.relname || ' → ' || t.relname, ', '),
                'las tablas crudas (ctp_placas, ctp_errores) sólo las leen ${PUERTAS.join(", ")}') as detalle
  from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class v on v.oid = r.ev_class
  join pg_class t on t.oid = d.refobjid join pg_namespace n on n.oid = t.relnamespace
 where n.nspname = 'almacen' and t.relname in ('ctp_placas','ctp_errores') and v.oid <> t.oid
   ${permitidas.length ? `and not (v.relnamespace = n.oid and v.relname in (${lista(permitidas)}))` : ""}`;

// Cada revisión es su propia consulta y devuelve un renglón (ok, detalle): si una vista no existe, falla sólo la suya.
const REVISIONES_BASE = [
  // v10.84.216 — la «1a» de Marcelo (15-dic): cada renglón hecho de ctp_placas es una placa. Ni falta ninguno ni sobra ninguno (ni uno que no esté
  //   hecho), y ninguno dos veces. Antes (ctp-db-placas-unicas) pedía una fila por jid+tinta: le faltaban 2,922 de 8,810 el 16-dic.
  { id: "ctp-db-placas-cada-exposicion", sql: `
with v as (select count(*) as filas, count(distinct id) as ids from almacen.v_ctp_placas),
     c as (select count(*) as filas from almacen.ctp_placas where estado = 'done'),
     falta as (select count(*) as n from almacen.ctp_placas p where p.estado = 'done' and not exists (select 1 from almacen.v_ctp_placas x where x.id = p.id)),
     sobra as (select count(*) as n from almacen.v_ctp_placas x where not exists (select 1 from almacen.ctp_placas p where p.id = x.id and p.estado = 'done'))
select v.filas = c.filas and v.ids = v.filas and falta.n = 0 and sobra.n = 0 as ok,
       format('v_ctp_placas: %s filas (%s ids distintos); exposiciones hechas en ctp_placas: %s; faltan %s, sobran %s', v.filas, v.ids, c.filas, falta.n, sobra.n) as detalle
  from v, c, falta, sobra` },
  { id: "ctp-db-placas-columnas", sql: `
select coalesce(string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ', ' order by a.attnum), '') = '${COLUMNAS_PLACAS}' as ok,
       'v_ctp_placas: ' || coalesce(string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ', ' order by a.attnum), '(no existe)') as detalle
  from pg_attribute a
 where a.attrelid = to_regclass('almacen.v_ctp_placas') and a.attnum > 0 and not a.attisdropped` },
  { id: "ctp-db-errores-unicos", sql: `
with ve as (select count(*) as filas, count(distinct ${LLAVE_EVENTO}) as eventos from almacen.v_ctp_errores),
     cr as (select count(*) as filas, count(distinct ${LLAVE_EVENTO}) as eventos from almacen.ctp_errores)
select ve.filas = ve.eventos and ve.eventos = cr.eventos as ok,
       format('v_ctp_errores: %s filas, %s eventos (el crudo: %s renglones de %s eventos)', ve.filas, ve.eventos, cr.filas, cr.eventos) as detalle
  from ve, cr` },
  { id: "ctp-db-fallas-unicas", sql: `
select count(*) = count(distinct ${LLAVE_EVENTO}) as ok,
       format('v_ctp_fallas: %s filas, %s fallas distintas', count(*), count(distinct ${LLAVE_EVENTO})) as detalle
  from almacen.v_ctp_fallas` },
  { id: "ctp-db-placas-dia-cuadra", sql: `
with vista as (select dia, placas from almacen.v_ctp_placas_dia where dia >= ${HOY_MX} - 30),
     reales as (select (expuesta_at at time zone 'America/Mexico_City')::date as dia, count(*) as placas
                  from almacen.v_ctp_placas where expuesta_at >= now() - interval '35 days' group by 1),
     j as (select coalesce(v.dia, r.dia) as dia, v.placas as en_vista, r.placas as reales
             from vista v full join reales r on r.dia = v.dia
            where coalesce(v.dia, r.dia) >= ${HOY_MX} - 30)
select count(*) filter (where en_vista is distinct from reales) = 0 as ok,
       format('placas por día, últimos 30 días de México: la vista dice %s y v_ctp_placas %s; %s días no cuadran',
              coalesce(sum(en_vista), 0), coalesce(sum(reales), 0), count(*) filter (where en_vista is distinct from reales)) as detalle
  from j` },
  { id: "ctp-db-errores-top-cuadra", sql: `
with v as (select coalesce(sum(veces), 0) as veces from almacen.v_ctp_errores_top),
     e as (select count(*) as eventos from (select distinct hostname, codigo, ocurrio_at from almacen.ctp_errores
                                             where ocurrio_at >= now() - interval '120 days') x)
select v.veces = e.eventos as ok,
       format('errores por código, 120 días: la vista suma %s veces; eventos distintos %s', v.veces, e.eventos) as detalle
  from v, e` },
  { id: "ctp-db-resumen-errores-cuadra", sql: `
with r as (select errores_hoy, errores_semana from almacen.v_ctp_resumen limit 1),
     e as (select count(*) filter (where (ocurrio_at at time zone 'America/Mexico_City')::date = ${HOY_MX}) as hoy,
                  count(*) filter (where ocurrio_at >= now() - interval '7 days') as semana
             from (select distinct hostname, codigo, ocurrio_at from almacen.ctp_errores where es_error) x)
select r.errores_hoy = e.hoy and r.errores_semana = e.semana as ok,
       format('errores del equipo en el resumen: hoy %s (eventos %s), 7 días %s (eventos %s)', r.errores_hoy, e.hoy, r.errores_semana, e.semana) as detalle
  from r, e` },
  { id: "ctp-db-crudo-solo-en-dedup", sql: sqlLectoresDelCrudo(PUERTAS) },
  { id: "ctp-db-security-invoker", sql: `
select count(*) = ${VISTAS_CTP.length} and bool_and(coalesce(c.reloptions::text, '') like '%security_invoker=true%') as ok,
       string_agg(c.relname || ' ' || coalesce(c.reloptions::text, '(sin opciones)'), ', ' order by c.relname) as detalle
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'almacen' and c.relkind = 'v' and c.relname in (${lista(VISTAS_CTP)})` },
  { id: "ctp-db-policies-una-vez", sql: `
select count(*) = 3 and bool_and(qual like '( SELECT almacen.es_empleado()%') as ok,
       string_agg(tablename || ': ' || qual, ' · ' order by tablename) as detalle
  from pg_policies
 where schemaname = 'almacen' and tablename in ('ctp_placas','ctp_errores','ctp_estado') and cmd in ('SELECT','ALL')` },
  { id: "ctp-db-realtime", sql: `
select exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ctp_maintenance') as ok,
       'public.ctp_maintenance en la publicación supabase_realtime' as detalle` },
  { id: "ctp-db-reinicio-solo-admin-german", sql: `
with pol as (select cmd, policyname, coalesce(qual, '') || ' ' || coalesce(with_check, '') as t
               from pg_policies where schemaname = 'public' and tablename = 'ctp_maintenance')
select count(*) filter (where cmd in ('INSERT','UPDATE')) = 2 and count(*) filter (where cmd in ('DELETE','ALL')) = 0
       and coalesce(bool_and(t ~ '''admin''' and t ~ '''german''' and t !~ 'pf_puede_escribir') filter (where cmd in ('INSERT','UPDATE')), false) as ok,
       coalesce(string_agg(cmd || ' ' || policyname, ', ' order by cmd), 'sin policies') as detalle
  from pol` },
];

// Para el sabotaje: cada revisión de la base sólo prueba algo si los datos de hoy la pueden poner en rojo. Cada consulta
// devuelve ok = true cuando SÍ puede (el crudo repite, la definición vieja no cuadra, sin permitidas sale un lector).
const SABOTAJES_BASE = [
  { id: "jid-tinta-repetidos-en-crudo", que: "el crudo trae copias de la misma tinta: si vuelve el DISTINCT ON de jid+tinta, placas-cada-exposicion lo ve",
    sql: `select count(*) > count(distinct ${LLAVE_PLACA}) as ok from almacen.ctp_placas where estado = 'done'` },
  { id: "columnas-de-otra-vista", que: "con las columnas de otra vista (v_ctp_placas_dia), placas-columnas no cuadra",
    sql: `select coalesce(string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ', ' order by a.attnum), '') <> '${COLUMNAS_PLACAS}' as ok
  from pg_attribute a where a.attrelid = to_regclass('almacen.v_ctp_placas_dia') and a.attnum > 0 and not a.attisdropped` },
  { id: "eventos-repetidos-en-crudo", que: "el crudo repite eventos (FE+SE) en 120 días: errores-unicos y errores-top-cuadra pueden fallar",
    sql: `select count(*) > count(distinct ${LLAVE_EVENTO}) as ok from almacen.ctp_errores where ocurrio_at >= now() - interval '120 days'` },
  { id: "fallas-repetidas-en-crudo", que: "el crudo repite fallas: fallas-unicas puede fallar",
    sql: `select count(*) > count(distinct ${LLAVE_EVENTO}) as ok from almacen.ctp_errores where es_error is true and ${CODIGOS_FALLA}` },
  { id: "placas-dia-con-la-definicion-vieja", que: "la definición de antes de la v10.84.38 (el día UTC) no cuadra: placas-dia-cuadra la detecta",
    sql: `
with vieja as (select expuesta_at::date as dia, count(*) as placas from almacen.ctp_placas
                where expuesta_at >= now() - interval '120 days' group by 1),
     reales as (select (expuesta_at at time zone 'America/Mexico_City')::date as dia, count(*) as placas
                  from almacen.v_ctp_placas where expuesta_at >= now() - interval '35 days' group by 1)
select count(*) filter (where v.placas is distinct from r.placas) > 0 as ok
  from vieja v full join reales r on r.dia = v.dia
 where coalesce(v.dia, r.dia) >= ${HOY_MX} - 30` },
  { id: "lectores-del-crudo-sin-permitidas", que: "sin la lista de permitidas, crudo-solo-en-dedup encuentra lectores",
    sql: `select not s.ok as ok from (${sqlLectoresDelCrudo([])}) s` },
];

async function sql(query) {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!token) throw new Error("falta SUPABASE_ACCESS_TOKEN en el entorno (el token del CLI de Supabase)");
  const res = await fetch(`https://api.supabase.com/v1/projects/${PROYECTO}/database/query`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(30000),
  });
  const cuerpo = await res.text();
  if (!res.ok) throw new Error(`la API contestó ${res.status}: ${cuerpo.slice(0, 200)}`);
  return JSON.parse(cuerpo);
}

const correr = async r => {
  try {
    const [f] = await sql(r.sql);
    return f ? { id: r.id, ok: f.ok === true, detalle: f.detalle ?? r.que ?? "" } : { id: r.id, ok: false, detalle: "la consulta no devolvió renglón" };
  } catch (e) { return { id: r.id, ok: false, detalle: "no se pudo revisar la base: " + e.message }; }
};
const revisarBase = () => ENSAYO.length ? revisarBaseEnsayando() : Promise.all(REVISIONES_BASE.map(correr));

// v10.84.216 — además de las revisiones, lo que verá Germán (desde el último mantenimiento anotado), que lo que lee de la vista siga leyendo, y la
//   huella de la definición (la vuelta atrás la regresa a la de antes: a51890ffe6937cf311e36ec9a8734e04 el 16-dic)
const EXTRAS_ENSAYO = [
  { id: "ensayo-medidor", sql: `
with ult as (select performed_at from public.ctp_maintenance where voided_at is null order by performed_at desc limit 1)
select true as ok, format('desde el mantenimiento del %s: %s placas (%s chicas, %s grandes, %s sin tamaño) y %s m²',
       (select to_char(performed_at at time zone 'America/Mexico_City', 'DD-MM-YYYY HH24:MI') from ult), count(*), count(*) filter (where tamano = 'chica'),
       count(*) filter (where tamano = 'grande'), count(*) filter (where tamano is null), round(coalesce(sum(m2), 0), 1)) as detalle
  from almacen.v_ctp_placas p where p.expuesta_at >= (select performed_at from ult)` },
  { id: "ensayo-lo-que-lee-de-ella", sql: `
select true as ok, format('v_ctp_placas_dia %s días, v_ctp_placas_mes %s meses, v_ctp_resumen: %s placas registradas, %s m²',
       (select count(*) from almacen.v_ctp_placas_dia), (select count(*) from almacen.v_ctp_placas_mes),
       (select placas_registradas from almacen.v_ctp_resumen limit 1), (select round(m2_total, 1) from almacen.v_ctp_resumen limit 1)) as detalle` },
  { id: "ensayo-huella", sql: `
select true as ok, 'md5 de la definición de v_ctp_placas: ' || md5(pg_get_viewdef('almacen.v_ctp_placas'::regclass, true)) as detalle` },
];
async function revisarBaseEnsayando() {
  if (/^\s*(begin\s*;|commit\b|rollback\b|start\s+transaction\b)/im.test(ANTES))
    return [{ id: "ctp-ensayo-no-confirma", ok: false, detalle: "la migración trae su propio begin/commit: se confirmaría en vez de deshacerse; no se corrió" }];
  const todas = [...REVISIONES_BASE, ...EXTRAS_ENSAYO];
  const bloques = todas.map((r, i) => `
  begin
    execute $q${i}$ select json_build_object('ok', ok, 'detalle', detalle) from (${r.sql}) x $q${i}$ into j;
  exception when others then j := json_build_object('ok', false, 'detalle', 'no se pudo revisar: ' || sqlerrm);
  end;
  r := r || jsonb_build_object('${r.id}', j);`).join("");
  let txt;
  try {
    const token = process.env.SUPABASE_ACCESS_TOKEN;
    if (!token) throw new Error("falta SUPABASE_ACCESS_TOKEN en el entorno (el token del CLI de Supabase)");
    const res = await fetch(`https://api.supabase.com/v1/projects/${PROYECTO}/database/query`, {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      // (Central, 16-dic) CREATE OR REPLACE VIEW toma la vista en exclusiva mientras dura la transacción: v_ctp_placas y lo que lee de ella se
      //   bloquean para todos. Con topes: si la vista no se puede tomar en 3 s, o algo tarda más de 5 s, se cancela y se deshace.
      body: JSON.stringify({ query: "set local lock_timeout = '3s';\nset local statement_timeout = '5s';\n" + ANTES + `\ndo $ensayo$ declare r jsonb := '{}'; j json; begin ${bloques}
  r := r || jsonb_build_object('ensayo-tiempo', json_build_object('ok', true, 'detalle', 'la transacción tuvo la vista tomada ' || round(extract(epoch from clock_timestamp() - now()) * 1000) || ' ms'));\n  raise exception 'ENSAYO %', r; end $ensayo$;` }),
      signal: AbortSignal.timeout(60000),
    });
    txt = await res.text();
  } catch (e) { return [{ id: "ctp-ensayo", ok: false, detalle: "no se pudo ensayar: " + e.message }]; }
  let msg = txt; try { msg = JSON.parse(txt).message || txt; } catch { /* no era JSON */ }
  const i = msg.indexOf("ENSAYO {");
  if (i < 0) return [{ id: "ctp-ensayo", ok: false, detalle: "la migración no llegó a las revisiones: " + msg.slice(0, 400) }];
  let cuerpo = msg.slice(i + 7); const k = cuerpo.indexOf("\n"); if (k >= 0) cuerpo = cuerpo.slice(0, k);
  const r = JSON.parse(cuerpo);
  return [...todas, { id: "ensayo-tiempo" }].map(x => ({ id: x.id, ok: r[x.id]?.ok === true, detalle: r[x.id]?.detalle ?? "sin resultado" }));
}

const imprimir = rs => { for (const r of rs) console.log((r.ok ? "PASA " : "FALLA") + " " + r.id + "  " + r.detalle); };

// ── Sabotajes: cada revisión tiene que poder ponerse en rojo ─────────────────────────────────────────────────────────────
async function sabotajes(archivos) {
  const con = (buscar, poner) => archivos.map(a => a.archivo.replace(/\\/g, "/") === "src/App.jsx" ? { ...a, texto: a.texto.split(buscar).join(poner) } : a);
  const casos = [
    { id: "ctp-sin-crudo", src: con('.from("v_ctp_placas")', '.from("ctp_placas")'), como: "el contador vuelve a leer ctp_placas crudo" },
    { id: "ctp-contador-lee-v_ctp_placas", src: con('.from("v_ctp_placas")', '.from("ctp_placas")'), como: "ídem, visto desde el contador" },
    { id: "ctp-contador-lee-v_ctp_fallas", src: con('.from("v_ctp_fallas")', '.from("ctp_errores")'), como: "las fallas vuelven a leerse crudas" },
    { id: "ctp-mantenimiento-falla-cerrada", src: con('if (error) throw new Error("loadCtpMaintenance: " + error.message);', ""), como: "loadCtpMaintenance ignora el error" },
    { id: "ctp-contador-realtime", src: con('table:"ctp_maintenance"', 'table:"ctp_mantenimiento"'), como: "el canal escucha otra tabla" },
    // v10.84.215
    { id: "ctp-contador-por-paginas", src: con('todasLasFilas(()=>{let q=supabase.schema("almacen").from("v_ctp_placas")', '(async()=>{let q=supabase.schema("almacen").from("v_ctp_placas")'),
      como: "las placas se vuelven a pedir de una vez" },
    { id: "ctp-contador-por-paginas", src: con('todasLasFilas(()=>supabase.schema("almacen").from("v_ctp_fallas")', '(()=>supabase.schema("almacen").from("v_ctp_fallas")'),
      como: "las fallas se vuelven a pedir de una vez" },
    { id: "ctp-contador-por-paginas", src: con('.from("v_ctp_placas").select("m2,tamano")', '.from("v_ctp_placas").select("m2,tamano").limit(20000)'),
      como: "vuelve el .limit(20000)" },
  ];
  let mal = 0;
  for (const c of casos) {
    const r = revisarCodigo(c.src).find(x => x.id === c.id);
    const roja = r && !r.ok;
    if (!roja) mal++;
    console.log((roja ? "ok   " : "MAL  ") + "sabotaje " + c.id + ": " + c.como + (roja ? " → se pone en rojo" : " → ¡SIGUE EN VERDE!"));
  }
  for (const r of await Promise.all(SABOTAJES_BASE.map(correr))) {
    if (!r.ok) mal++;
    const s = SABOTAJES_BASE.find(x => x.id === r.id);
    console.log((r.ok ? "ok   " : "MAL  ") + "sabotaje " + r.id + ": " + (r.ok ? s.que : "hoy NO puede ponerse en rojo (" + r.detalle + ")"));
  }
  console.log("nota: ctp-db-resumen-errores-cuadra sólo puede ponerse en rojo los días con errores del equipo; crudo-solo-en-dedup cubre el resumen siempre");
  console.log(mal ? `sabotajes: ${mal} revisión(es) que no se ponen en rojo` : "sabotajes: todas las revisiones se ponen en rojo cuando se rompe el arreglo");
  return mal === 0;
}

// process.exitCode y no process.exit(): en Windows, salir a la fuerza con el socket de fetch abierto truena en libuv
// («Assertion failed … async.c») y la salida queda en 127 aunque todo pase.
const archivos = fuentes(path.join(RAIZ, "src"));
if (SABOTAJES) {
  process.exitCode = (await sabotajes(archivos)) ? 0 : 1;
} else {
  if (ENSAYO.length) console.log("ENSAYO con " + ENSAYO.join(" + ") + " (todo se deshace al final)");
  const rs = [...revisarCodigo(archivos), ...await revisarBase()];
  imprimir(rs);
  process.exitCode = rs.every(r => r.ok) ? 0 : 1;
}
