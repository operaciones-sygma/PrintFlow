// Tratar de ROMPER la regla de lo ATRASADO (v10.84.140). Marcelo, 16-oct: «las órdenes que llegan al día de entrega y no se marcan como entregadas
// porque el cliente no ha pedido facturas o remisión no deberían contar como entrega atrasada: da números falsos en reportes y aparece roja en el
// calendario» (las ponen «En espera» con esa razón). Aquí «entregada» se marca al foliar: la orden lista se queda en Salidas (o recibida de maquila)
// mientras el cliente no pide su factura. Sin navegador: la regla sale VIVA de App.jsx con extraer.mjs (vencidaAhora, esperaAlCliente, entregadaATiempo
// y getIncompleteData), con el reloj fijo en el viernes 16-oct-2026 a mediodía de México. Vuelta 1: escritas antes del arreglo (contra el código de
// antes, la regla no existe y sus casos fallan sin tronar la tanda).
// Uso: node tests/romper/atrasos.mjs   ·   SOLO=<regex> corre sólo los casos que coinciden
process.env.TZ = "America/Mexico_City";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { extraer } from "../banco/extraer.mjs";
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const res = [];
const ok = (n, c, x = "") => { if (process.env.SOLO && !new RegExp(process.env.SOLO).test(n)) return; res.push((c ? "PASA  " : "FALLA ") + n + (x ? "  · " + String(x).replace(/\s+/g, " ").slice(0, 260) : "")); };
// el reloj: viernes 16-oct-2026, 12:00 de México (lo que la regla llame «hoy»)
const AHORA = new Date("2026-10-16T12:00:00-06:00").getTime();
const D0 = Date;
globalThis.Date = class extends D0 { constructor(...a) { if (a.length) super(...a); else super(AHORA); } static now() { return AHORA; } };
const QUIERO = ["vencidaAhora", "esperaAlCliente", "entregadaATiempo", "getIncompleteData", "diagnoseOrder", "getWakeupItems"];
const { codigo } = extraer(fs.readFileSync(path.join(RAIZ, "src", "App.jsx"), "utf8"), QUIERO, { simulados: ["supabase"] });
const tmp = path.join(os.tmpdir(), "pf-atrasos-" + process.pid + ".mjs");
fs.writeFileSync(tmp, `import { esFestivo } from ${JSON.stringify(pathToFileURL(path.join(RAIZ, "src", "lib", "tiempoPorEtapa.js")).href)};\n` + [...new Set(codigo.match(/\b[A-Z][A-Za-z0-9]*Icon\b/g) || [])].map(i => `const ${i} = () => null;`).join("\n")
  + "\nconst supabase = {};\n" + codigo + "\nexport const F = {" + QUIERO.map(n => `${n}: typeof ${n} === "undefined" ? null : ${n}`).join(", ") + "};\n");
const { F } = await import(pathToFileURL(tmp).href);
fs.rmSync(tmp, { force: true });
const sinRegla = !F.vencidaAhora || !F.entregadaATiempo;
const caso = (n, fn) => { if (process.env.SOLO && !new RegExp(process.env.SOLO).test(n)) return; try { fn(); } catch (e) { ok(n + " (la prueba se cayó)", false, sinRegla ? "la regla no existe en este App.jsx (vuelta 1)" : e.message); } };

// ── las órdenes ──
const T = s => new D0(s).toISOString();
const ESPERA = { snooze_reason: "El cliente aún no ha pedido factura/remisión", snooze_kind: "awaiting_client_invoice", snoozed_by: "karla", snooze_until: null };
const orden = (x = {}) => ({ id: "OP-P-0901", production_number: "P-0901", client: "KFC", stage: "salidas", order_type: "interna", due_date: "2026-10-12", timeline: [], ...x });
const enEspera = (x = {}) => orden({ ...ESPERA, snooze_stage: x.stage || "salidas", ...x });
const lista = (fecha, etapa = "salidas") => ({ to: etapa, date: T(fecha), action: "→ " + etapa });
const pausa = (fecha, texto = "🧾 En espera: el cliente no ha pedido factura") => ({ date: T(fecha), action: texto });
const entregada = (cuando, timeline, x = {}) => orden({ stage: "delivered", delivered_at: T(cuando), due_date: "2026-10-12", timeline, ...x });
const venc = o => F.vencidaAhora(o), aTiempo = o => F.entregadaATiempo(o);

// ── lo de HOY (el calendario, «Con retraso hoy», «Vencidas», las fichas) ──
caso("atr-01-la-lista-que-espera-la-factura-no-esta-vencida", () => {
  const o = enEspera({ timeline: [lista("2026-10-11T10:00:00-06:00")] });
  ok("atr-01-la-lista-que-espera-la-factura-no-esta-vencida", venc(o) === false && F.esperaAlCliente(o) === true, `en Salidas, «En espera: el cliente no ha pedido factura», vencía el 12: vencida ${venc(o)}`);
});
caso("atr-02-en-salidas-sin-la-espera-si-esta-vencida", () => {
  const o = orden();
  ok("atr-02-en-salidas-sin-la-espera-si-esta-vencida", venc(o) === true, `en Salidas sin la espera (falta foliar y entregar), vencía el 12: vencida ${venc(o)}`);
});
caso("atr-03-la-maquila-recibida-que-espera-tampoco", () => {
  const o = enEspera({ stage: "maq_received", order_type: "maquila" });
  ok("atr-03-la-maquila-recibida-que-espera-tampoco", venc(o) === false, `recibida de maquila y en espera de la factura: vencida ${venc(o)}`);
});
caso("atr-04-si-no-esta-lista-la-espera-no-la-salva", () => {
  const o = enEspera({ stage: "in_production" });
  ok("atr-04-si-no-esta-lista-la-espera-no-la-salva", venc(o) === true, `en máquina con la pausa de la factura (no está lista): vencida ${venc(o)}`);
});
caso("atr-05-la-espera-de-otra-etapa-ya-no-cuenta", () => {
  const o = enEspera({ snooze_stage: "packaging" });
  ok("atr-05-la-espera-de-otra-etapa-ya-no-cuenta", venc(o) === true, `la pausa se puso en Empaque y ya está en Salidas (la pausa vence al cambiar de etapa): vencida ${venc(o)}`);
});
caso("atr-06-otra-espera-no-para-el-reloj", () => {
  const o = orden({ snooze_reason: "Esperando material", snooze_kind: "material", snooze_stage: "salidas", snooze_until: null });
  ok("atr-06-otra-espera-no-para-el-reloj", venc(o) === true, `en Salidas con otra pausa (material): vencida ${venc(o)}`);
});
caso("atr-07-entregada-cancelada-sin-fecha-o-fecha-rota", () => {
  const r = [venc(orden({ stage: "delivered" })), venc(orden({ stage: "cancelled" })), venc(orden({ cancelled_at: T("2026-10-13T10:00:00-06:00") })), venc(orden({ due_date: null })), venc(orden({ due_date: "0026-06-01" }))];
  ok("atr-07-entregada-cancelada-sin-fecha-o-fecha-rota", r.every(x => x === false), `entregada, cancelada, con fecha de cancelación, sin fecha, fecha imposible: ${JSON.stringify(r)} (todas deben ser false)`);
});
caso("atr-08-la-de-hoy-vence-a-medianoche", () => {
  const o = orden({ due_date: "2026-10-16" });
  ok("atr-08-la-de-hoy-vence-a-medianoche", venc(o) === false, `vence hoy (16) y son las 12:00: vencida ${venc(o)}`);
});
caso("atr-09-datos-pendientes-vencidas-sin-las-que-esperan", () => {
  const ordenes = [enEspera({ id: "a", production_number: "P-0901" }), orden({ id: "b", production_number: "P-0902", stage: "in_production" }), orden({ id: "c", production_number: "P-0903" })];
  const v = F.getIncompleteData(ordenes).vencidas.map(o => o.production_number);
  ok("atr-09-datos-pendientes-vencidas-sin-las-que-esperan", JSON.stringify(v) === '["P-0902","P-0903"]', `«Vencidas» de Datos Pendientes: ${JSON.stringify(v)} (sin P-0901, que espera la factura del cliente)`);
});

// ── los reportes («Entregas a tiempo» de Analytics) ──
caso("atr-10-entregada-el-dia-de-su-fecha-a-tiempo", () => {
  ok("atr-10-entregada-el-dia-de-su-fecha-a-tiempo", aTiempo(entregada("2026-10-12T18:00:00-06:00", [])) === true, "entregada el 12 a las 18:00, vencía el 12");
});
caso("atr-11-lista-a-tiempo-y-espero-la-factura-a-tiempo", () => {
  const o = entregada("2026-10-15T12:00:00-06:00", [lista("2026-10-11T10:00:00-06:00"), pausa("2026-10-12T09:00:00-06:00")]);
  ok("atr-11-lista-a-tiempo-y-espero-la-factura-a-tiempo", aTiempo(o) === true, `lista el 11, «el cliente no ha pedido factura» el 12, foliada y entregada el 15 (vencía el 12): a tiempo ${aTiempo(o)}`);
});
caso("atr-12-lista-tarde-cuenta-tarde-aunque-esperara", () => {
  const o = entregada("2026-10-15T12:00:00-06:00", [lista("2026-10-13T10:00:00-06:00"), pausa("2026-10-13T11:00:00-06:00")]);
  ok("atr-12-lista-tarde-cuenta-tarde-aunque-esperara", aTiempo(o) === false, `lista el 13 (un día tarde) y luego esperó la factura: a tiempo ${aTiempo(o)} (lo de la planta sí fue tarde)`);
});
// (atr-13, atr-14 y atr-15 afirmaban la regla de antes: la lista a tiempo SIN la pausa de la factura contaba tarde, y la pausa se leía de la bitácora.
//  Se fueron con la decisión de Marcelo del 17-oct, «sí, cuentan como a tiempo»: atr-20 y atr-21.)
caso("atr-16-lista-a-las-2330-del-dia-si-a-las-0030-del-siguiente-no", () => {
  const de = h => aTiempo(entregada("2026-10-15T12:00:00-06:00", [lista(h), pausa("2026-10-13T09:00:00-06:00")]));
  const r = [de("2026-10-12T23:30:00-06:00"), de("2026-10-13T00:30:00-06:00")];
  ok("atr-16-lista-a-las-2330-del-dia-si-a-las-0030-del-siguiente-no", r[0] === true && r[1] === false, `lista el 12 a las 23:30: ${r[0]} (a tiempo); el 13 a las 00:30: ${r[1]} (tarde)`);
});
// (atr-17 afirmaba que, si regresó a máquina, contaba la ÚLTIMA vez que quedó lista. Se fue con la decisión de Marcelo del 3-dic, «La primera»: atr-44.)
caso("atr-18-sin-bitacora-como-antes", () => {
  const o = entregada("2026-10-15T12:00:00-06:00", []);
  ok("atr-18-sin-bitacora-como-antes", aTiempo(o) === false, `sin su bitácora (el archivo sin cargar), entregada el 15: a tiempo ${aTiempo(o)} (como antes: por el día que se marcó)`);
});
caso("atr-19-la-maquila-recibida-a-tiempo-que-espero", () => {
  const o = entregada("2026-10-15T12:00:00-06:00", [lista("2026-10-12T09:00:00-06:00", "maq_received"), pausa("2026-10-12T10:00:00-06:00")], { stage: "maq_delivered", order_type: "maquila" });
  ok("atr-19-la-maquila-recibida-a-tiempo-que-espero", aTiempo(o) === true, `maquila recibida el 12, esperó la factura, entregada el 15: a tiempo ${aTiempo(o)}`);
});

// ── v10.84.149 (Marcelo, 17-oct, sobre las 45 entregas listas a tiempo y marcadas entregadas unos 4.6 días después SIN la pausa: «sí, cuentan como a
//   tiempo»). A tiempo es haber quedado LISTA a tiempo (llegó a Salidas o regresó de maquila a más tardar el día de su entrega), con o sin la pausa: aquí
//   «entregada» se marca al foliar. Y lo de hoy dice lo mismo que el reporte: la que quedó lista a tiempo y sigue en Salidas (o recibida de maquila) no es
//   «vencida», ni en la Torre. Vuelta 1: escritas antes del arreglo, contra v10.84.148 ──
caso("atr-20-lista-a-tiempo-sin-la-espera-cuenta-a-tiempo", () => {
  const o = entregada("2026-10-15T12:00:00-06:00", [lista("2026-10-11T10:00:00-06:00")]);
  ok("atr-20-lista-a-tiempo-sin-la-espera-cuenta-a-tiempo", aTiempo(o) === true, `lista el 11 sin la pausa, foliada y entregada el 15 (vencía el 12): a tiempo ${aTiempo(o)}`);
});
caso("atr-21-la-pausa-ya-no-cambia-la-cuenta", () => {
  const con = (cuando, tl) => aTiempo(entregada("2026-10-15T12:00:00-06:00", [lista(cuando), ...tl]));
  const a = "2026-10-11T10:00:00-06:00", tarde = "2026-10-13T10:00:00-06:00";
  const r = { sin: con(a, []), factura: con(a, [pausa("2026-10-12T09:00:00-06:00")]), material: con(a, [pausa("2026-10-12T09:00:00-06:00", "🔕 En espera: Esperando material o insumo para continuar · hasta que cambie de etapa")]),
    despues: con(a, [pausa("2026-10-15T13:00:00-06:00")]), tardeSin: con(tarde, []), tardeConFactura: con(tarde, [pausa("2026-10-13T11:00:00-06:00")]) };
  ok("atr-21-la-pausa-ya-no-cambia-la-cuenta", r.sin && r.factura && r.material && r.despues && !r.tardeSin && !r.tardeConFactura,
    `lista el 11: sin pausa ${r.sin}, con la de la factura ${r.factura}, con la de material ${r.material}, con la pausa puesta después de entregar ${r.despues} (todas a tiempo); lista el 13 (tarde): sin pausa ${r.tardeSin}, con la de la factura ${r.tardeConFactura} (las dos tarde)`);
});
caso("atr-22-lista-a-tiempo-en-salidas-no-esta-vencida", () => {
  const o = orden({ timeline: [lista("2026-10-11T10:00:00-06:00")] });
  ok("atr-22-lista-a-tiempo-en-salidas-no-esta-vencida", venc(o) === false, `en Salidas desde el 11 sin la pausa, vencía el 12 (hoy es 16): vencida ${venc(o)} (quedó lista a tiempo: lo que falta es foliar y entregar)`);
});
caso("atr-23-lista-tarde-en-salidas-si-esta-vencida", () => {
  const o = orden({ timeline: [lista("2026-10-13T10:00:00-06:00")] });
  ok("atr-23-lista-tarde-en-salidas-si-esta-vencida", venc(o) === true, `llegó a Salidas el 13, vencía el 12: vencida ${venc(o)} (la planta sí llegó tarde)`);
});
caso("atr-24-la-maquila-recibida-a-tiempo-sin-la-espera-no-esta-vencida", () => {
  const o = orden({ stage: "maq_received", order_type: "maquila", timeline: [lista("2026-10-12T09:00:00-06:00", "maq_received")] });
  ok("atr-24-la-maquila-recibida-a-tiempo-sin-la-espera-no-esta-vencida", venc(o) === false, `recibida de maquila el 12, vencía el 12, sin la pausa: vencida ${venc(o)}`);
});
caso("atr-25-lista-a-tiempo-pero-regreso-a-produccion-si-esta-vencida", () => {
  const o = orden({ stage: "in_production", timeline: [lista("2026-10-11T10:00:00-06:00"), { to: "in_production", date: T("2026-10-13T09:00:00-06:00"), action: "→ in_production" }] });
  ok("atr-25-lista-a-tiempo-pero-regreso-a-produccion-si-esta-vencida", venc(o) === true, `llegó a Salidas el 11 y el 13 regresó a máquina (ya no está lista), vencía el 12: vencida ${venc(o)}`);
});
caso("atr-26-lista-a-las-2330-del-dia-no-vencida-a-las-0030-si", () => {
  const de = h => venc(orden({ timeline: [lista(h)] }));
  const r = [de("2026-10-12T23:30:00-06:00"), de("2026-10-13T00:30:00-06:00")];
  ok("atr-26-lista-a-las-2330-del-dia-no-vencida-a-las-0030-si", r[0] === false && r[1] === true, `en Salidas desde el 12 a las 23:30: vencida ${r[0]} (no); desde el 13 a las 00:30: vencida ${r[1]} (sí)`);
});
caso("atr-27-datos-pendientes-vencidas-sin-la-lista-a-tiempo", () => {
  const ordenes = [orden({ id: "a", production_number: "P-0901", timeline: [lista("2026-10-11T10:00:00-06:00")] }), orden({ id: "b", production_number: "P-0902", stage: "in_production" }),
    orden({ id: "c", production_number: "P-0903", timeline: [lista("2026-10-13T10:00:00-06:00")] })];
  const v = F.getIncompleteData(ordenes).vencidas.map(o => o.production_number);
  ok("atr-27-datos-pendientes-vencidas-sin-la-lista-a-tiempo", JSON.stringify(v) === '["P-0902","P-0903"]', `«Vencidas» de Datos Pendientes: ${JSON.stringify(v)} (sin P-0901, lista a tiempo; con P-0903, lista tarde)`);
});
// (con un folio anticipado, para que la Torre no se quede en «Sin folio de factura»: así se ve qué dice de lo atrasado)
caso("atr-28-la-torre-no-dice-vencida-a-la-lista-a-tiempo", () => {
  const d = F.diagnoseOrder(orden({ invoice_folio: "F-300", timeline: [lista("2026-10-11T10:00:00-06:00")] }));
  ok("atr-28-la-torre-no-dice-vencida-a-la-lista-a-tiempo", !d || d.key !== "late", `en Salidas desde el 11 con su folio anticipado, vencía el 12: la Torre dice «${d ? d.text : "nada"}» (no «Vencida»)`);
});
caso("atr-29-la-torre-si-dice-vencida-a-la-lista-tarde", () => {
  const d = F.diagnoseOrder(orden({ invoice_folio: "F-301", timeline: [lista("2026-10-14T10:00:00-06:00")] }));
  ok("atr-29-la-torre-si-dice-vencida-a-la-lista-tarde", !!d && d.key === "late", `en Salidas desde el 14 con su folio anticipado, vencía el 12: la Torre dice «${d ? d.text : "nada"}» (debe: «Vencida»)`);
});

// ── vuelta 2 (v10.84.149): el Despertador. Lupita persigue lo VENCIDO de Manuel (no tiene usuario: «tú llevas lo de Manuel»); lo medía con la fecha sola, así
//   que la de Manuel lista a tiempo en Salidas, que sólo espera su folio (de Karla), le salía a ella cada mañana. El 17-oct, 20 de las 21 listas que esperan
//   al cliente eran de Manuel ──
const delDespertador = (rol, ordenes) => F.getWakeupItems(rol, rol, ordenes).map(x => x.o.production_number + ": " + x.why + " → " + x.action);
caso("atr-30-lupita-no-persigue-la-de-manuel-lista-a-tiempo", () => {
  const r = delDespertador("secretaria", [orden({ agent: "Manuel", timeline: [lista("2026-10-11T10:00:00-06:00")] })]);
  ok("atr-30-lupita-no-persigue-la-de-manuel-lista-a-tiempo", r.length === 0, `la de Manuel en Salidas desde el 11 (vencía el 12), sin folio: el Despertador de Lupita trae ${JSON.stringify(r)} (nada: no está vencida y el folio es de Karla)`);
});
caso("atr-31-lupita-si-persigue-la-de-manuel-vencida", () => {
  const r = delDespertador("secretaria", [orden({ agent: "Manuel", stage: "in_production", timeline: [{ to: "in_production", date: T("2026-10-15T09:00:00-06:00"), action: "→ in_production" }] })]);
  ok("atr-31-lupita-si-persigue-la-de-manuel-vencida", r.length === 1 && /Manuel/.test(r[0]), `la de Manuel en máquina, vencía el 12: el Despertador de Lupita trae ${JSON.stringify(r)} (debe traerla: «tú llevas lo de Manuel»)`);
});
caso("atr-32-karla-si-ve-el-folio-de-la-lista-a-tiempo", () => {
  const r = delDespertador("karla", [orden({ agent: "Manuel", timeline: [lista("2026-10-11T10:00:00-06:00")] })]);
  ok("atr-32-karla-si-ve-el-folio-de-la-lista-a-tiempo", r.length === 1 && /folio/i.test(r[0]) && !/Vencida/.test(r[0]), `la misma, para Karla: ${JSON.stringify(r)} (debe: «Sin folio de factura», sin «Vencida»)`);
});

// ── vuelta 3 (v10.84.149): la que va y viene. Contaba la ÚLTIMA vez que llegó a Salidas; desde v10.84.199 cuenta la PRIMERA (Marcelo, 3-dic). atr-33
//   («regresó a máquina y volvió tarde: vencida») se fue con esa decisión: atr-45 ──
const vaYViene = regreso => orden({ timeline: [lista("2026-10-10T10:00:00-06:00"), { to: "in_production", date: T("2026-10-10T15:00:00-06:00"), action: "→ in_production" }, lista(regreso)] });
caso("atr-34-regreso-a-maquina-y-volvio-a-tiempo-no-esta-vencida", () => {
  const o = vaYViene("2026-10-12T18:00:00-06:00");
  ok("atr-34-regreso-a-maquina-y-volvio-a-tiempo-no-esta-vencida", venc(o) === false, `en Salidas el 10, a máquina el 10 en la tarde, otra vez en Salidas el 12 a las 18:00 (vencía el 12): vencida ${venc(o)}`);
});

// ── v10.84.199 (Marcelo, 3-dic, 15:36: «para maquila CON QUE LLEGUEN a Recibida de Maquila ya cuentan como a tiempo» y «son 2 produccion interna y
//   maquila completa»; 15:40, «La primera»): una sola regla para el detector de «No conformidades», el indicador del 9.1.3 y las pantallas. Quedó LISTA la
//   PRIMERA vez que llegó a Empaque o a Salidas (la maquila completa, a «Recibida de maquila»), y es a tiempo si eso fue a más tardar el día de su entrega.
//   Antes contaba la ÚLTIMA llegada a Salidas o a Recibida, sin Empaque: P-0735 (Empaque el 11-nov, su día el 12) y P-0760 (Empaque el 20-nov a las
//   18:34, su día el 20) salieron como entregas tarde (NC-0003 y NC-0007). Vuelta 1: escritas antes del arreglo, contra v10.84.198 ──
const empaque = fecha => lista(fecha, "packaging");
const aMaquina = fecha => ({ to: "in_production", date: T(fecha), action: "→ in_production" });
caso("atr-40-en-empaque-desde-antes-de-su-dia-no-esta-vencida", () => {
  const o = orden({ stage: "packaging", timeline: [empaque("2026-10-11T12:25:00-06:00")] });
  ok("atr-40-en-empaque-desde-antes-de-su-dia-no-esta-vencida", venc(o) === false, `en Empaque desde el 11, vencía el 12 (hoy es 16): vencida ${venc(o)} (llegó a Empaque a tiempo: ya cuenta como lista)`);
});
caso("atr-41-empaque-a-tiempo-y-salidas-tarde-cuenta-a-tiempo-como-p0735", () => {
  const o = entregada("2026-10-13T16:47:00-06:00", [empaque("2026-10-11T12:25:00-06:00"), lista("2026-10-13T15:11:00-06:00")]);
  ok("atr-41-empaque-a-tiempo-y-salidas-tarde-cuenta-a-tiempo-como-p0735", aTiempo(o) === true, `como P-0735: Empaque el 11 a las 12:25, Salidas el 13 a las 15:11, entregada el 13 a las 16:47 (vencía el 12): a tiempo ${aTiempo(o)}`);
});
caso("atr-42-empaque-su-mismo-dia-en-la-tarde-cuenta-a-tiempo-como-p0760", () => {
  const o = entregada("2026-10-16T10:05:00-06:00", [empaque("2026-10-12T18:34:00-06:00")]);
  ok("atr-42-empaque-su-mismo-dia-en-la-tarde-cuenta-a-tiempo-como-p0760", aTiempo(o) === true, `como P-0760: Empaque el 12 a las 18:34 (su día), sin pasar por Salidas, entregada el 16: a tiempo ${aTiempo(o)}`);
});
caso("atr-43-empaque-tarde-sigue-tarde-y-vencida", () => {
  const ent = entregada("2026-10-15T12:00:00-06:00", [empaque("2026-10-13T10:00:00-06:00"), lista("2026-10-14T10:00:00-06:00")]);
  const hoy = orden({ stage: "packaging", timeline: [empaque("2026-10-13T10:00:00-06:00")] });
  ok("atr-43-empaque-tarde-sigue-tarde-y-vencida", aTiempo(ent) === false && venc(hoy) === true, `llegó a Empaque el 13 (vencía el 12): entregada a tiempo ${aTiempo(ent)} (debe: false); en Empaque hoy, vencida ${venc(hoy)} (debe: true)`);
});
caso("atr-44-si-regreso-a-maquina-cuenta-la-primera-vez-que-quedo-lista", () => {
  const o = entregada("2026-10-16T10:00:00-06:00", [lista("2026-10-10T10:00:00-06:00"), aMaquina("2026-10-11T09:00:00-06:00"), lista("2026-10-14T10:00:00-06:00"), pausa("2026-10-14T11:00:00-06:00")]);
  ok("atr-44-si-regreso-a-maquina-cuenta-la-primera-vez-que-quedo-lista", aTiempo(o) === true, `lista el 10, regresó a máquina el 11, lista otra vez el 14 (vencía el 12): a tiempo ${aTiempo(o)} (cuenta la primera)`);
});
caso("atr-45-regreso-a-maquina-y-volvio-tarde-a-salidas-no-esta-vencida", () => {
  const o = vaYViene("2026-10-14T10:00:00-06:00");
  ok("atr-45-regreso-a-maquina-y-volvio-tarde-a-salidas-no-esta-vencida", venc(o) === false, `en Salidas el 10, a máquina el 10 en la tarde, otra vez en Salidas el 14 (vencía el 12): vencida ${venc(o)} (quedó lista el 10: cuenta la primera)`);
});
caso("atr-46-empaque-a-las-2330-de-su-dia-si-a-las-0030-del-siguiente-no", () => {
  const de = h => aTiempo(entregada("2026-10-15T12:00:00-06:00", [empaque(h), lista("2026-10-13T12:00:00-06:00")]));
  const r = [de("2026-10-12T23:30:00-06:00"), de("2026-10-13T00:30:00-06:00")];
  ok("atr-46-empaque-a-las-2330-de-su-dia-si-a-las-0030-del-siguiente-no", r[0] === true && r[1] === false, `Empaque el 12 a las 23:30: ${r[0]} (a tiempo); el 13 a las 00:30: ${r[1]} (tarde)`);
});
caso("atr-47-lo-que-llego-despues-de-entregarse-no-cuenta", () => {
  const o = entregada("2026-10-15T12:00:00-06:00", [empaque("2026-10-16T09:00:00-06:00")]);
  ok("atr-47-lo-que-llego-despues-de-entregarse-no-cuenta", aTiempo(o) === false, `entregada el 15 (vencía el 12) y la bitácora dice Empaque el 16: a tiempo ${aTiempo(o)} (lo de después de entregarla no la hace lista antes)`);
});
caso("atr-48-datos-pendientes-sin-la-de-empaque-a-tiempo", () => {
  const ordenes = [orden({ id: "a", production_number: "P-0901", stage: "packaging", timeline: [empaque("2026-10-11T10:00:00-06:00")] }),
    orden({ id: "b", production_number: "P-0902", stage: "packaging", timeline: [empaque("2026-10-13T10:00:00-06:00")] })];
  const v = F.getIncompleteData(ordenes).vencidas.map(o => o.production_number);
  ok("atr-48-datos-pendientes-sin-la-de-empaque-a-tiempo", JSON.stringify(v) === '["P-0902"]', `«Vencidas» de Datos Pendientes: ${JSON.stringify(v)} (sin P-0901, en Empaque desde el 11; con P-0902, desde el 13)`);
});
caso("atr-49-la-torre-no-dice-vencida-a-la-de-empaque-a-tiempo", () => {
  const a = F.diagnoseOrder(orden({ stage: "packaging", invoice_folio: "F-302", timeline: [empaque("2026-10-11T10:00:00-06:00")] }));
  const b = F.diagnoseOrder(orden({ stage: "packaging", invoice_folio: "F-303", timeline: [empaque("2026-10-13T10:00:00-06:00")] }));
  ok("atr-49-la-torre-no-dice-vencida-a-la-de-empaque-a-tiempo", (!a || a.key !== "late") && !!b && b.key === "late", `en Empaque desde el 11: la Torre dice «${a ? a.text : "nada"}» (no «Vencida»); desde el 13: «${b ? b.text : "nada"}» (debe: «Vencida»)`);
});
caso("atr-50-lupita-no-persigue-la-de-manuel-en-empaque-a-tiempo", () => {
  const r = delDespertador("secretaria", [orden({ agent: "Manuel", stage: "packaging", timeline: [empaque("2026-10-11T10:00:00-06:00")] })]);
  ok("atr-50-lupita-no-persigue-la-de-manuel-en-empaque-a-tiempo", r.length === 0, `la de Manuel en Empaque desde el 11 (vencía el 12): el Despertador de Lupita trae ${JSON.stringify(r)} (nada: no está vencida)`);
});
caso("atr-51-en-empaque-sin-bitacora-como-antes", () => {
  const o = orden({ stage: "packaging" });
  ok("atr-51-en-empaque-sin-bitacora-como-antes", venc(o) === true, `en Empaque sin su bitácora (no se sabe cuándo llegó), vencía el 12: vencida ${venc(o)} (como antes)`);
});
caso("atr-52-la-maquila-cuenta-al-recibirse-aunque-salga-despues", () => {
  const o = entregada("2026-10-15T12:00:00-06:00", [lista("2026-10-12T09:00:00-06:00", "maq_received"), lista("2026-10-14T09:00:00-06:00", "salidas")], { stage: "maq_delivered", order_type: "maquila" });
  ok("atr-52-la-maquila-cuenta-al-recibirse-aunque-salga-despues", aTiempo(o) === true, `maquila recibida el 12 (su día), luego en Salidas el 14, entregada el 15: a tiempo ${aTiempo(o)} («con que lleguen a Recibida de Maquila ya cuentan»)`);
});

// ── vuelta 2 (v10.84.199), por donde no se diseñó: la bitácora desordenada, renglones rotos, la que regresó a máquina desde Empaque y el último segundo del día
//   (la base compara por FECHA de México: lo que llegó a las 23:59:59.5 de su día es a tiempo allá, y aquí tiene que serlo también) ──
caso("atr-53-la-bitacora-desordenada-no-cambia-la-cuenta", () => {
  const o = entregada("2026-10-15T12:00:00-06:00", [lista("2026-10-14T10:00:00-06:00"), empaque("2026-10-11T10:00:00-06:00")]);
  ok("atr-53-la-bitacora-desordenada-no-cambia-la-cuenta", aTiempo(o) === true, `Salidas el 14 escrita antes que Empaque el 11 (vencía el 12): a tiempo ${aTiempo(o)} (cuenta la más temprana, no la primera escrita)`);
});
caso("atr-54-renglones-sin-fecha-no-la-hacen-lista", () => {
  const o = entregada("2026-10-15T12:00:00-06:00", [{ to: "packaging", date: null, action: "→ packaging" }, { to: "packaging", date: "no-es-fecha", action: "→ packaging" }, lista("2026-10-14T10:00:00-06:00")]);
  ok("atr-54-renglones-sin-fecha-no-la-hacen-lista", aTiempo(o) === false, `Empaque sin fecha y con fecha rota, Salidas el 14 (vencía el 12): a tiempo ${aTiempo(o)} (debe: false)`);
});
caso("atr-55-de-empaque-regreso-a-maquina-si-esta-vencida-hoy", () => {
  const o = orden({ stage: "in_production", timeline: [empaque("2026-10-11T10:00:00-06:00"), aMaquina("2026-10-13T09:00:00-06:00")] });
  ok("atr-55-de-empaque-regreso-a-maquina-si-esta-vencida-hoy", venc(o) === true, `llegó a Empaque el 11 y el 13 regresó a máquina (hoy no está lista), vencía el 12: vencida ${venc(o)} (debe: true)`);
});
caso("atr-56-el-ultimo-segundo-de-su-dia-es-su-dia", () => {
  const llego = aTiempo(entregada("2026-10-15T12:00:00-06:00", [empaque("2026-10-12T23:59:59.500-06:00")]));
  const entrego = aTiempo(entregada("2026-10-12T23:59:59.500-06:00", []));
  const hoy = venc(orden({ stage: "packaging", timeline: [empaque("2026-10-12T23:59:59.500-06:00")] }));
  ok("atr-56-el-ultimo-segundo-de-su-dia-es-su-dia", llego === true && entrego === true && hoy === false,
    `Empaque el 12 a las 23:59:59.5 (su día): a tiempo ${llego}; entregada a esa hora sin bitácora: a tiempo ${entrego}; en Empaque desde esa hora: vencida ${hoy} (debe: true, true, false, como la base, que compara por fecha)`);
});

for (const r of res) console.log(r);
const fallan = res.filter(r => r.startsWith("FALLA")).length;
console.log(`\natrasos: ${res.length - fallan} pasan, ${fallan} fallan`);
process.exitCode = fallan ? 1 : 0;
