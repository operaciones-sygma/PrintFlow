// Banco del «DESPERTADOR» (la ventana grande que cada quien ve al entrar en el día: `WakeupModal`, con `getWakeupItems`, que usa diagnoseOrder), EXTRAÍDO
// de App.jsx por extraer.mjs con lo que usa, y montado con las líneas de App que lo calculan y lo confirman (el efecto que lo arma, `ackWakeup`, y la
// línea que lo monta): lo que App hace con él también se prueba. La critique del 16-oct. La tanda fija el reloj del navegador.
// Detrás va una «app» con un buscador y botones, para ver que el teclado no se sale de la ventana.
// Se anota en #log: «accion <id> <acción>» (abrir la orden), «rpc log_wakeup_ack <n>» (el registro de la confirmación), «lectura ok|falló».
// Uso: node gen-despertador.mjs <App.jsx> <dirSalida>
// Variantes por URL: rol=secretaria|admin|produccion|karla (la de siempre: secretaria) · lectura=falla-primera (la primera lectura falla y la segunda,
// a los 1.5 s, sale bien) · caso=sana (nada pendiente) | confirmado (ya confirmó hoy; con «-sana», sin órdenes pendientes) · falla=registro (la base no
// registra la confirmación)
// v10.84.219 — los avisos de la base (public.notifications): avisos=telegram|ctp|ambos|repetidos|personas|otros|largo|viejo|nulo. `db` trae los métodos de App.jsx tal
// cual y `supabase.from` contesta sólo lo que pasa los filtros que piden, como PostgREST. lectura=avisos-falla|avisos-nunca (leerlos falla, o no contesta);
// falla=marcar (la base no los marca). Se anota «leer avisos», «marcar <ids>». Ganchos: window.__base() (los renglones), window.__llega(aviso) (el tiempo
// real mete uno), window.__leido(id) (lo leen en otro lado) y window.__registro (lo que se mandó a log_wakeup_ack).
import fs from "node:fs";
import path from "node:path";
import { LIGA_FUENTES, copiarFuentes } from "./fuentes.mjs";
import { extraer, importacionesDeLib, metodosDeDb } from "./extraer.mjs";
const [, , srcPath, outDir] = process.argv;
const fuente = fs.readFileSync(srcPath, "utf8");
const L = fuente.replace(/\r\n/g, "\n").split("\n");
const iconos = L.find(l => /^import \{ Broadcast as BroadcastIcon/.test(l));
if (!iconos) throw new Error("no encuentro la importación de los íconos");
const { codigo } = extraer(fuente, ["WakeupModal", "getWakeupItems", "localDayStr", "hoverLift", "avisosDelDespertador", "AVISOS_AL_DESPERTADOR"], { simulados: ["supabase", "db"] });   // (los dos últimos, desde la v10.84.219)
// las líneas de App que arman y confirman el Despertador: del efecto que lo calcula (el que hace setWakeupItems(null)) hasta antes de los avisos
const iNull = L.findIndex(x => x.includes("setWakeupItems(null);return}"));
if (iNull < 0) throw new Error("no encuentro el efecto que arma el Despertador en App");
let iIni = iNull; while (iIni > 0 && !/^\s*useEffect\(\(\)=>\{\s*$/.test(L[iIni])) iIni--;
// v10.84.219 — desde donde App guarda y lee los avisos del Despertador (antes no existe)
const iAvisos = L.findIndex(x => /^\s*const \[avisosDespertador,setAvisosDespertador\]/.test(x));
if (iAvisos > iIni) throw new Error("App declara los avisos del Despertador después del efecto que los usa");
if (iAvisos > 0) iIni = iAvisos;
const iFin = L.findIndex((x, i) => i > iNull && /^\s*const \[notifications,setNotifications\]/.test(x));
if (iIni <= 0 || iFin < 0) throw new Error("no encuentro el principio o el fin del Despertador en App");
const deApp = L.slice(iIni, iFin).join("\n");
if (!deApp.includes("const ackWakeup=")) throw new Error("las líneas de App no traen ackWakeup");
const montaje = (L.find(x => x.includes("<WakeupModal ") && !x.includes("<WakeupModal repaso")) || "").trim();
// v10.84.134 — «Tus pendientes de hoy»: el botón de la barra y la ventana en modo repaso (con las versiones de antes no existen: quedan vacíos)
const botonRepaso = (L.find(x => x.includes("setRepasoDespertador(true)")) || "").trim();
const montajeRepaso = (L.find(x => x.includes("<WakeupModal repaso")) || "").trim();
if (!montaje) throw new Error("no encuentro el montaje del Despertador en App");
const LOGIN = { secretaria: "lupita", admin: "marcelo", produccion: "gerardo", karla: "karla", preprensa: "noemi", vendedor: "genaro" };
const partes = [
  `import React, { useState, useEffect, useCallback, useMemo, useRef, useLayoutEffect } from "react";`,
  `import { createRoot } from "react-dom/client";`,
  iconos,
  ...importacionesDeLib(fuente),
  `const registro = [];
const anota = t => { registro.push(t); const el = document.getElementById("log"); if (el) el.textContent = registro.join("\\n"); };
window.alert = m => anota("alert: " + String(m).split("\\n")[0]);
window.confirm = m => { anota("confirm: " + String(m).split("\\n")[0]); return true; };
const Q = new URLSearchParams(location.search);
const ROL = Q.get("rol") || "secretaria", LECTURA = Q.get("lectura") || "", CASO = Q.get("caso") || "", FALLA = Q.get("falla") || "", AVISOS = Q.get("avisos") || "";
const LOGIN = ${JSON.stringify(LOGIN)};
const T = s => new Date(s).toISOString();
// los avisos, como los dejan la base (telegram_revisar y ctp_avisar_mantenimiento) y la app. Hoy es el miércoles 14-oct a las 12:00
const aviso = (id, type, message, created_at, x = {}) => ({ id, target_role: "admin", order_id: null, type, message, reason: null, by_user: "sistema", created_at: T(created_at), read: false, ...x });
const CAIDO = (dia, hora) => aviso("t" + dia, "telegram_caido", "No te están llegando por Telegram los avisos de PrintFlow desde el 12 de octubre a las 10:05 a.m.: falta la llave del bot en Supabase. En la campana sí están.", "2026-10-" + dia + "T" + hora + ":00-06:00");
const LLENO = aviso("c1", "ctp_mantenimiento", "El CTP llegó a 300 m² de placa desde el mantenimiento del 25 de agosto. Toca llamar a Scan Pro para la visita de la póliza.", "2026-10-13T11:25:00-06:00");
const DE = (id, quien, dia) => aviso(id, "telegram_caido", "A " + quien + " no le están llegando por Telegram los avisos de PrintFlow desde el 12 de octubre a las 10:05 a.m.: el bot está bloqueado o el chat se borró. En su campana sí están.", "2026-10-" + dia + "T10:35:00-06:00");
const OTROS = [   // los que no van al Despertador: de otro tipo, ya leído, o de la campana de otro
  aviso("o1", "new_order", "📤 Orden de ANDRES MATA lista para entrega", "2026-10-14T09:00:00-06:00", { order_id: "OP-P-0611" }),
  aviso("o2", "stale_alert", "⚠️ Orden estancada: QUIETA EN EMPAQUE", "2026-10-14T09:30:00-06:00", { order_id: "OP-P-0614" }),
  aviso("o3", "telegram_caido", "Telegram no está mandando los avisos de PrintFlow a nadie desde el 5 de octubre a las 9:10 a.m.: Telegram no contestó. En la campana sí están.", "2026-10-05T10:35:00-06:00", { read: true }),
  { ...LLENO, id: "o4", target_role: "german" },
];
const BASE = { telegram: [CAIDO("14", "10:35")], ctp: [LLENO], ambos: [LLENO, CAIDO("14", "10:35"), ...OTROS], repetidos: [CAIDO("12", "11:35"), CAIDO("14", "10:35"), CAIDO("13", "10:35")],
  personas: [DE("n1", "Noemí", "06"), DE("n2", "Noemí", "13"), DE("k1", "Karla", "14")], otros: OTROS,
  viejo: [aviso("v1", "telegram_caido", "Telegram no está mandando los avisos de PrintFlow a nadie desde el 3 de agosto a las 9:10 a.m.: Telegram no contestó. En la campana sí están.", "2026-08-03T10:35:00-06:00")], nulo: [aviso("z1", "telegram_caido", null, "2026-10-14T10:35:00-06:00")],
  largo: [LLENO, CAIDO("14", "10:35"), { ...DE("l1", "Noemí", "14"), message: "A María de los Ángeles Guadalupe Hernández-Villaseñor y Gutiérrez de Velasco no le están llegando por Telegram los avisos de PrintFlow desde el 12 de octubre a las 10:05 a.m.: " + "Telegram-no-aceptó-el-mensaje-".repeat(8) + ". En su campana sí están." }] }[AVISOS] || [];
window.__base = () => BASE.map(x => ({ ...x }));
const tardar = () => new Promise(r => setTimeout(r, 40));
const supabase = {
  rpc: async (fn, args) => { await tardar(); anota("rpc " + fn + " " + (args?.p_items_count ?? "")); window.__registro = args; return FALLA === "registro" ? { data: null, error: { message: "la base no contestó" } } : { data: null, error: null }; },
  from: tabla => {
    const filtros = []; let cols = "*", orden = null, tope = Infinity, cambio = null;
    const q = {
      select: c => { cols = c || "*"; return q; }, update: c => { cambio = c; return q; }, limit: n => { tope = n; return q; }, order: (k, o = {}) => { orden = [k, o.ascending === false ? -1 : 1]; return q; },
      gte: (k, v) => { filtros.push(x => new Date(x[k]) >= new Date(v)); return q; },
      eq: (k, v) => { filtros.push(x => String(x[k]) === String(v)); return q; }, in: (k, vs) => { filtros.push(x => vs.map(String).includes(String(x[k]))); return q; },
      then: (bien, mal) => correr().then(bien, mal),
    };
    const correr = async () => {
      await tardar();
      if (tabla !== "notifications") return { data: null, error: { message: "el banco no tiene " + tabla } };
      const filas = BASE.filter(x => filtros.every(f => f(x)));
      if (cambio) { const falla = FALLA === "marcar"; anota("marcar " + filas.map(x => x.id).sort().join(",") + (falla ? " FALLÓ" : "")); if (!falla) filas.forEach(x => Object.assign(x, cambio)); return { data: null, error: falla ? { message: "la base no contestó" } : null }; }
      anota("leer avisos");
      if (LECTURA === "avisos-falla") return { data: null, error: { message: "la base no contestó" } };
      if (LECTURA === "avisos-nunca") return new Promise(() => {});
      if (orden) filas.sort((a, b) => (a[orden[0]] < b[orden[0]] ? -1 : a[orden[0]] > b[orden[0]] ? 1 : 0) * orden[1]);
      const pide = cols === "*" ? null : cols.split(",").map(x => x.trim());
      return { data: filas.slice(0, tope).map(x => (pide ? Object.fromEntries(pide.map(c => [c, x[c]])) : { ...x })), error: null };
    };
    return q;
  },
};
// lo de \`db\` que usa el Despertador, el de App.jsx tal cual
const db = { ${metodosDeDb(fuente, ["loadAvisosDelDespertador", "markReadVarios"]).join(", ")} };
// la orden con su bitácora: daysInStage mide desde la entrada que la llevó a su etapa («to»). Hoy es el miércoles 14-oct-2026 (lo fija la tanda).
const o = (pn, stage, desde, x = {}) => ({ id: "OP-" + pn, production_number: pn, client: "CLIENTE " + pn, product_type: "Volantes", quantity: 1000, stage, priority: "normal",
  order_type: "interna", price: 1500, created_by: "secretaria", agent: "Manuel", due_date: "2026-10-30", created_at: T("2026-10-01T09:00:00-06:00"), notes_log: [], comments: [],
  timeline: [{ to: stage, date: T(desde), action: "→ " + stage }], ...x });
const HOY = "2026-10-14T09:00:00-06:00", HACE4 = "2026-10-08T09:00:00-06:00", HACE5 = "2026-10-07T09:00:00-06:00";
// datos por capturar: el Despertador NO los pide (los salta desde v10.58.63: SKIP_KEYS)
const DATOS = [
  o("P-0704", "design", HOY, { due_date: null, client: "SIN FECHA P-0704" }),
  o("P-0705", "design", HOY, { due_date: null, client: "SIN FECHA P-0705", agent: "Genaro" }),
  o("P-0707", "design", HOY, { price: 0, client: "SIN PRECIO" }),
];
// trabajo parado: lo que sí despierta (a quien le toca)
const PARADAS = [
  o("P-0611", "packaging", HOY, { needs_reprint: true, price: 2000, client: "REIMPRIMIR SA" }),                       // Gerardo
  o("P-0612", "salidas", HACE4, { price: 3000, client: "SIN FOLIO SA", invoice_folio: null }),                         // Karla
  o("P-0613", "placas_listas", HOY, { due_date: "2026-10-09", price: 4000, client: "VENCIDA SA" }),                    // vencida: Gerardo; Lupita la persigue (es de Manuel)
  o("P-0614", "packaging", HACE5, { price: 5000, client: "QUIETA EN EMPAQUE" }),                                       // Gerardo, 5 días sin avanzar
  o("P-0615", "draft", HOY, { price: 1000, client: "POR VALIDAR" }),                                                   // Gerardo y Noemí
  o("P-0616", "proof_client", HACE4, { price: 6000, client: "EL CLIENTE NO APRUEBA" }),                                // externa: Lupita da seguimiento
];
const SANAS = [
  o("P-0620", "in_production", HOY, { current_machine: "off_pm74", machine_queue_position: 0, client: "EN MAQUINA SA" }),
  o("P-0621", "design", HOY, { client: "EN DISEÑO SA" }),
];
const ORDENES = /sana$/.test(CASO) ? SANAS : [...DATOS, ...PARADAS, ...SANAS];`,
  `// ── extraído de App.jsx por extraer.mjs ──\n` + codigo,
  `function Banco() {
  const user = ROL, userLogin = LOGIN[ROL] || ROL;
  const [orders, setOrders] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [lectura, setLectura] = useState({ ok: null, fallo: null });
  const [wakeupItems, setWakeupItems] = useState(null);
  // lo que hace App al entrar: lee de la base (la primera vez puede fallar: App marca loaded y lectura.fallo, y la siguiente lectura buena trae las órdenes)
  useEffect(() => {
    if (/^confirmado/.test(CASO)) { try { localStorage.setItem("pf_wakeup_" + userLogin + "_" + localDayStr(), "1"); } catch (e) {} }
    const bien = () => { anota("lectura ok"); setOrders(ORDENES); setLectura({ ok: Date.now(), fallo: null }); setLoaded(true); };
    const t1 = setTimeout(() => { if (LECTURA === "falla-primera") { anota("lectura falló"); setLectura(l => ({ ...l, fallo: Date.now() })); setLoaded(true); } else bien(); }, 150);
    const t2 = LECTURA === "falla-primera" ? setTimeout(bien, 1500) : null;
    return () => { clearTimeout(t1); if (t2) clearTimeout(t2); };
  }, []);
  const handleAction = (id, accion) => anota("accion " + id + " " + accion);
  // la campana de App: lo que se confirma aquí también le queda leído a ella (se anota cuáles)
  const setNotifications = f => { const r = f(window.__base().map(x => ({ ...x, read: false }))); anota("campana " + r.filter(x => x.read).map(x => x.id).sort().join(",")); };
  // ── de App.jsx: el efecto que arma el Despertador y la confirmación ──
${deApp}
  // el tiempo real: llega un aviso nuevo y App vuelve a leer (antes de la v10.84.219 no hay qué leer)
  useEffect(() => { window.__llega = a => { BASE.push(aviso(a.id, a.type, a.message, a.created_at)); ${iAvisos > 0 ? "leerAvisosDespertador();" : ""} };
    window.__leido = id => { BASE.forEach(x => { if (x.id === id) x.read = true; }); ${iAvisos > 0 ? "leerAvisosDespertador();" : ""} }; });
  return <div style={{ background: C.canvas, minHeight: "100vh", fontFamily: "'Geist',sans-serif" }}>
    <div id="barra" style={{ height: 57, display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, padding: "0 16px", borderBottom: "0.5px solid #ddd", background: C.bg }}>
      <input id="atras-buscar" placeholder="Buscar orden..." style={{ padding: "6px 10px" }} />
      <button id="atras-campana" onClick={() => anota("atrás: campana")}>Notificaciones</button>
      <button id="atras-salir" onClick={() => anota("atrás: salir")}>Salir</button>
      ${botonRepaso}
    </div>
    <div id="lista" style={{ padding: 16 }}>{orders.map(x => <div key={x.id}>{x.production_number} · {x.client}</div>)}</div>
    ${montaje}
    ${montajeRepaso}
    <pre id="log" style={{ fontSize: 10, color: "#666", marginTop: 40 }}></pre>
  </div>;
}
createRoot(document.getElementById("root")).render(<Banco />);`,
];
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "banco.jsx"), partes.join("\n\n"), "utf8");
copiarFuentes(outDir);
fs.writeFileSync(path.join(outDir, "index.html"), `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>banco despertador</title>
<link rel="icon" href="data:,">
${LIGA_FUENTES}
<style>body{margin:0;font-family:'Geist',sans-serif}*{box-sizing:border-box}</style></head><body><div id="root"></div><script type="module" src="./banco.jsx"></script></body></html>`, "utf8");
fs.writeFileSync(path.join(outDir, "vite.config.mjs"), `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import path from "node:path";
export default defineConfig({ root: path.dirname(fileURLToPath(import.meta.url)), plugins: [react()], server: { port: Number(process.env.BANCO_PORT || 5179), strictPort: true } });
`, "utf8");
console.log("banco del Despertador listo en " + outDir);
