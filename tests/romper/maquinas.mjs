// Tratar de ROMPER las máquinas de la planta (v10.84.201, 4-dic-2026). La app NO lee public.machines: trae su lista fija en src/App.jsx (MACHINES), y la
// base la usa en sus llaves (orders.current_machine, order_machine_log.machine_id y almacen.activos.machine_id). Si la app ofrece una máquina que la base
// no tiene, mandarle una orden truena (la llave la rechaza); y una máquina que ya no se usa y sigue activa en la app sale en el tablero «Fuera de
// servicio» para siempre (la Horizon, desde el 27-jul). Marcelo, 4-dic (por Central): la Foil Vektor se da de alta («4 Si porfavor»; «desde noviembre,
// Memo la opera») y la Horizon queda inactiva con su nombre, BQ-460 (Gerardo, 1-dic, en la toma de conciencia de la ISO: «No, piezas, no se usa»).
// Sin navegador. La base, sólo leyendo (la API de administración con read_only): necesita SUPABASE_ACCESS_TOKEN, y sin él los casos FALLAN.
// Uso: node tests/romper/maquinas.mjs   ·   SOLO=<regex> corre sólo esos casos
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PROYECTO = "uvhardaeooaxjrrgdjwa";
const res = [];
const ok = (n, c, x = "") => { if (process.env.SOLO && !new RegExp(process.env.SOLO).test(n)) return; res.push((c ? "PASA  " : "FALLA ") + n + (x ? "  · " + x : "")); };

// la lista de la app, tal como está en App.jsx (un arreglo de objetos, sin código)
let APP = null, alLeerApp = "";
try {
  const t = fs.readFileSync(path.join(RAIZ, "src", "App.jsx"), "utf8");
  const m = t.match(/^const MACHINES=(\[.*?\]);\r?$/m);
  if (!m) throw new Error("no encontré «const MACHINES=[…];» en src/App.jsx");
  APP = Function('"use strict"; return (' + m[1] + ");")();
} catch (e) { alLeerApp = String(e?.message || e).split("\n")[0]; }

async function consulta(sql) {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!token) throw new Error("falta SUPABASE_ACCESS_TOKEN en el entorno (el token del CLI de Supabase)");
  const r = await fetch(`https://api.supabase.com/v1/projects/${PROYECTO}/database/query`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: sql, read_only: true }), signal: AbortSignal.timeout(60000) });
  const txt = await r.text();
  if (r.status >= 300) throw new Error(`HTTP ${r.status}: ${txt.slice(0, 200)}`);
  return JSON.parse(txt);
}
let BASE = null, alLeerBase = "";
try { BASE = await consulta("select id, name, full_name, type, status, sub_description from public.machines order by id"); }
catch (e) { alLeerBase = String(e?.message || e).split("\n")[0]; }

const enLaApp = id => (APP || []).find(m => m.id === id);
const enLaBase = id => (BASE || []).find(m => m.id === id);
const sinDatos = () => [alLeerApp && "la app: " + alLeerApp, alLeerBase && "la base: " + alLeerBase].filter(Boolean);
const estado = s => s || "active";   // en la base, status vacío es «active» (su valor por omisión)

// ── v10.84.201 — vuelta 1, escrita ANTES del cambio y corrida contra la v10.84.200 ──
{
  // la llave de orders.current_machine: lo que la app ofrece tiene que estar en la base, y con el mismo tipo (el tablero acomoda por tipo)
  const f = sinDatos();
  if (!f.length) for (const m of APP) {
    const b = enLaBase(m.id);
    if (!b) f.push(`${m.id} («${m.name}») no está en public.machines: mandarle una orden truena`);
    else if (b.type !== m.type) f.push(`${m.id}: la app dice ${m.type} y la base ${b.type}`);
  }
  ok("maq-01-cada-maquina-de-la-app-existe-en-la-base-con-su-tipo", f.length === 0, f.length ? f.join(" · ") : "");
}
{
  const f = sinDatos();
  if (!f.length) {
    const a = enLaApp("ac_foil"), b = enLaBase("ac_foil");
    if (!a) f.push("la app no tiene ac_foil");
    else { if (a.status !== "active") f.push(`en la app está ${a.status}`); if (a.type !== "acabados") f.push(`en la app es ${a.type}`); if (a.name !== "Foil Vektor") f.push(`en la app se llama «${a.name}»`); }
    if (!b) f.push("la base no tiene ac_foil");
    else { if (estado(b.status) !== "active") f.push(`en la base está ${b.status}`); if (b.type !== "acabados") f.push(`en la base es ${b.type}`); if (b.name !== "Foil Vektor") f.push(`en la base se llama «${b.name}»`); }
  }
  ok("maq-02-la-foil-vektor-esta-activa-en-acabados-en-la-app-y-en-la-base", f.length === 0, f.join(" · "));
}
{
  const f = sinDatos();
  if (!f.length) {
    const a = enLaApp("ac_horizon"), b = enLaBase("ac_horizon");
    if (!a) f.push("la app ya no tiene ac_horizon: el historial no sabría su nombre");
    else { if (a.status !== "inactive") f.push(`en la app está ${a.status}`); if (a.name !== "Horizon BQ-460") f.push(`en la app se llama «${a.name}»`); }
    if (!b) f.push("la base no tiene ac_horizon");
    else { if (estado(b.status) !== "inactive") f.push(`en la base está ${estado(b.status)}`); if (b.name !== "Horizon BQ-460") f.push(`en la base se llama «${b.name}»`); if (!/BQ-460/.test(b.full_name || "")) f.push(`su nombre completo dice «${b.full_name}»`); }
  }
  ok("maq-03-la-horizon-esta-inactiva-y-se-llama-bq-460-en-la-app-y-en-la-base", f.length === 0, f.join(" · "));
}
{
  // el estado de cada máquina, el mismo en los dos lados: una inactiva en la base y activa en la app recibe trabajo que ya no hace; una activa sólo en la
  //   base no se le puede mandar trabajo desde la app
  // Una diferencia de ANTES de la 201, sin decidir (7-dic): la DocuColor 252 está activa en la app e inactiva en la base. Tiene un solo renglón de bitácora,
  //   del 11-ago, sin paros ni órdenes. Tampoco la Epson, activa, tiene bitácora desde agosto: las digitales casi no se asignan a máquina, así que el uso no lo
  //   decide. Espera la decisión de Marcelo y se tolera SÓLO así; cualquier otra diferencia, o ésa al revés, cae. Cuando se decida, se quita de aquí.
  const POR_DECIDIR = { dig_xerox252: { app: "active", base: "inactive" } };
  const tolerada = (m, b) => { const d = POR_DECIDIR[m.id]; return !!d && d.app === m.status && d.base === estado(b.status); };
  const f = sinDatos();
  if (!f.length) {
    for (const m of APP) { const b = enLaBase(m.id); if (b && estado(b.status) !== m.status && !tolerada(m, b)) f.push(`${m.id} («${m.name}»): la app ${m.status}, la base ${estado(b.status)}`); }
    for (const b of BASE) if (estado(b.status) === "active" && !enLaApp(b.id)) f.push(`${b.id} («${b.name}») está activa en la base y la app no la tiene`);
  }
  ok("maq-04-cada-maquina-tiene-el-mismo-estado-en-la-app-y-en-la-base", f.length === 0, f.join(" · "));
}

// ── vuelta 2, por donde no se diseñó ──
let HISTORIA = null, VIVAS = null, alLeerHistoria = "";
try {
  HISTORIA = await consulta("select machine_id, count(*)::int n from (select machine_id from public.order_machine_log union all select machine_id from public.maintenance_log) x group by 1 order by 1");
  VIVAS = await consulta("select current_machine, count(*)::int n from public.orders where current_machine is not null and stage not in ('delivered', 'cancelled') group by 1 order by 1");
} catch (e) { alLeerHistoria = String(e?.message || e).split("\n")[0]; }
{
  // una máquina con historia (su bitácora o sus paros) sigue en la lista de la app aunque ya no se use: si se quitara, el detalle y los paros enseñarían
  //   el id y no su nombre. Por eso la Horizon se queda, inactiva.
  const f = sinDatos();
  if (alLeerHistoria) f.push("la historia: " + alLeerHistoria);
  if (!f.length) for (const h of HISTORIA) if (!enLaApp(h.machine_id)) f.push(`${h.machine_id} tiene ${h.n} renglones de historia y la app no lo tiene`);
  ok("maq-05-toda-maquina-con-historia-sigue-en-la-app", f.length === 0, f.join(" · "));
}
{
  // una máquina inactiva no tiene órdenes vivas encima: se esconde del tablero, y esas órdenes se quedarían sin verse
  // 9-dic (Central): dice qué máquinas tenían órdenes vivas cuando corrió, también al pasar. Depende de los datos de ese momento: el sabotaje con la Manual #2
  //   no tumbó nada porque sus órdenes del 7-dic (P-0799 y P-0876) ya habían avanzado, y sin esta lista no se veía por qué.
  const f = sinDatos();
  if (alLeerHistoria) f.push("las órdenes: " + alLeerHistoria);
  if (!f.length) for (const v of VIVAS) {
    const a = enLaApp(v.current_machine), b = enLaBase(v.current_machine);
    if ((a && a.status !== "active") || (b && estado(b.status) !== "active")) f.push(`${v.current_machine} («${a?.name || b?.name}») está inactiva y tiene ${v.n} órdenes vivas`);
  }
  const revisadas = VIVAS ? `revisó ${VIVAS.length} máquinas con órdenes vivas: ${VIVAS.map(v => `${v.current_machine} ${v.n}`).join(", ") || "ninguna"}` : "";
  ok("maq-06-ninguna-maquina-inactiva-tiene-ordenes-vivas", f.length === 0, [...f, revisadas].filter(Boolean).join(" · "));
}

for (const r of res) console.log(r);
const fallan = res.filter(r => r.startsWith("FALLA")).length;
console.log(`\nmaquinas: ${res.length - fallan} pasan, ${fallan} fallan`);
process.exitCode = fallan ? 1 : 0;
