// Tratar de ROMPER el TABLERO (el Kanban de Producción, el de Germán y las fichas) en su banco. Cada caso afirma lo que
// DEBERÍA ver o poder hacer la persona (Gerardo asigna órdenes a las máquinas, las pasa a Empaque y a Salidas; Marcelo igual;
// Germán con el CTP y la procesadora): una FALLA es un bug.
// Los datos salen del banco (tests/banco/gen-tablero.mjs), con órdenes y clientes como los de producción.
// Uso: node tablero.mjs <dir-capturas> [puerto=5194]   ·   SOLO=<regex> corre sólo los casos que coinciden (sabotajes)
import { chromium } from "playwright";
import { deFuera } from "../consola.mjs";   // (un recurso de fuera que no cargó no es error de la app)
import fs from "node:fs";
const OUT = process.argv[2] || "."; const PORT = Number(process.argv[3] || 5194);
fs.mkdirSync(OUT, { recursive: true });
const res = [];
const ok = (n, c, x = "") => res.push((c ? "PASA  " : "FALLA ") + n + (x ? "  · " + x : ""));
let browser;
try { browser = await chromium.launch({ headless: true }); } catch { browser = await chromium.launch({ headless: true, channel: "chrome" }); }
async function caso(nombre, query, fn, viewport = { width: 1366, height: 768 }, extra = {}) {   // extra: { hasTouch, isMobile } (la tableta)
  if (process.env.SOLO && !new RegExp(process.env.SOLO).test(nombre)) return;
  const page = await browser.newPage({ viewport, ...extra });
  const errs = [];
  page.on("pageerror", e => errs.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error" && !deFuera(m)) errs.push("console: " + m.text()); });
  page.on("dialog", async d => { errs.push("diálogo del navegador: " + d.message().slice(0, 60)); await d.dismiss().catch(() => {}); });
  try {
    page.setDefaultTimeout(6000); page.setDefaultNavigationTimeout(30000);
    await page.goto(`http://127.0.0.1:${PORT}/?${query}`);
    await page.waitForSelector("#log", { state: "attached", timeout: 30000 }); await page.waitForTimeout(600);   // (la primera carga, con dos tandas a la vez, puede pasar de 6 s: espera hasta 30, como la navegación)
    await fn(page);
  } catch (e) { ok(nombre + " (la prueba se cayó)", false, e.message.split("\n")[0]); }
  if (errs.length) ok(nombre + " · errores de consola", false, errs.join(" ; ").slice(0, 300));
  await page.screenshot({ path: OUT + "/" + nombre + ".png" }).catch(() => {});
  await page.close();
}
const espera = (p, ms = 300) => p.waitForTimeout(ms);
const log = async p => (await p.textContent("#log")) || "";
const texto = p => p.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
// la ficha arrastrable de una orden (en Listas, en una máquina o en Empaque)
const ficha = (p, pn) => p.locator("[draggable=true]", { hasText: pn }).first();
// el nombre de una máquina en su TARJETA (desde v10.84.62 también está en la franja «Así va la planta», arriba)
const enSuTarjeta = (p, nombre) => p.locator('div:not([aria-label="Así va la planta"] *)', { hasText: new RegExp("^" + nombre + "$") }).first();

// ── lo que corre en cada máquina, de un vistazo ──
// dónde está en pantalla un texto que se ve tal cual (fuera de los <select>: sus opciones también dicen «Printmaster 74»; y fuera
//   de la franja «Así va la planta» de v10.84.62, que va arriba y también dice «Printmaster 74» y «P-0591»)
const caja = (p, re) => p.evaluate(src => { const re = new RegExp(src);
  const el = [...document.querySelectorAll("body *")].find(e => !e.closest("select") && !e.closest('[aria-label="Así va la planta"]') && !e.children.length && re.test(e.textContent.trim()) && e.getClientRects().length);
  if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y }; }, re.source);
await caso("tab-01-lo-que-corre-en-cada-maquina", "vista=produccion", async p => {
  const [pm74, pm52, gto, a91, c93, a95] = await Promise.all([/^Printmaster 74$/, /^Printmaster 52$/, /^GTO 1 Color$/, /P-0591$/, /P-0593$/, /P-0595$/].map(re => caja(p, re)));
  const enColumna = (o, de, hasta) => !!o && !!de && !!hasta && o.x >= de.x - 4 && o.x < hasta.x && o.y > de.y;
  ok("tab-01-lo-que-corre-en-cada-maquina", enColumna(a91, pm74, pm52) && enColumna(c93, pm74, pm52) && enColumna(a95, pm52, gto),
    `PM74 ${pm74 ? "se ve" : "NO SE VE"}; su activa P-0591 ${enColumna(a91, pm74, pm52) ? "en su columna" : "FUERA de su columna"} y su cola P-0593 ${enColumna(c93, pm74, pm52) ? "también" : "FUERA"}; PM52 con P-0595 ${enColumna(a95, pm52, gto) ? "bien" : "MAL"}`);
});
// ── asignar una orden lista a una máquina: arrastrando y sin arrastrar (el selector) ──
await caso("tab-02-arrastrar-a-una-maquina", "vista=produccion", async p => {
  // (se toma la ficha de arriba: su centro cae en el selector «Enviar a máquina…» y un clic ahí lo abre en vez de arrastrar)
  const f = ficha(p, "P-0600"), caja = await f.boundingBox();
  await f.dragTo(enSuTarjeta(p, "GTO 1 Color"), { sourcePosition: { x: 20, y: 12 } }); await espera(p, 500);
  const l = await log(p);
  ok("tab-02-arrastrar-a-una-maquina", /drop:P-0600 → off_gto/.test(l), `arrastrar P-0600 a la GTO: ${/drop:P-0600/.test(l) ? l.match(/drop:P-0600[^\n]*/)[0] : "no llegó a nada"}${caja ? "" : " (no encontré la ficha)"}`);
});
await caso("tab-03-asignar-sin-arrastrar", "vista=produccion", async p => {
  const sel = ficha(p, "P-0601").locator("select").first();
  const opciones = await sel.locator("option").allTextContents();
  const gto = opciones.find(o => /GTO 1 Color/.test(o));
  if (gto) { await sel.selectOption({ label: gto }); await espera(p, 500); }
  const l = await log(p);
  ok("tab-03-asignar-sin-arrastrar", !!gto && /drop:P-0601 → off_gto/.test(l), `el selector de P-0601 ${gto ? "ofrece la GTO" : "NO ofrece la GTO (" + opciones.slice(0, 4).join(", ") + "…)"}; ${/drop:P-0601/.test(l) ? "la asigna" : "no la asigna"}`);
});
// ── abrir la orden desde su ficha ──
await caso("tab-04-abrir-la-orden", "vista=produccion", async p => {
  await ficha(p, "P-0585").click({ position: { x: 30, y: 12 } }); await espera(p, 400);
  const l = await log(p);
  ok("tab-04-abrir-la-orden", /accion:detail P-0585/.test(l), `clic en la ficha de P-0585 (Empaque): ${/accion:detail P-0585/.test(l) ? "abre el detalle" : "no abre nada"}`);
});
// ── una máquina en mantenimiento con trabajo montado: lo dice ──
await caso("tab-05-mantenimiento-con-trabajo-montado", "vista=produccion&caso=mantenimiento", async p => {
  const t = await texto(p);
  ok("tab-05-mantenimiento-con-trabajo-montado", /El trabajo sigue montado/.test(t), `PM52 en mantenimiento con P-0595 montada: ${/El trabajo sigue montado/.test(t) ? "lo dice" : "NO lo dice"}`);
});
// ── sin órdenes: las máquinas dicen que están libres, y nada truena ──
await caso("tab-06-sin-ordenes", "vista=produccion&caso=vacio", async p => {
  const t = await texto(p), n = await p.locator("[draggable=true]").count();
  ok("tab-06-sin-ordenes", n === 0 && /Disponible/.test(t), `sin órdenes: ${n} fichas; ${/Disponible/.test(t) ? "las máquinas dicen «Disponible»" : "las máquinas NO dicen que están libres"}`);
});
// ── buscar resalta dónde está la orden, sin esconder lo demás ──
await caso("tab-07-buscar-resalta", "vista=produccion&buscar=P-0594", async p => {
  const resaltada = await ficha(p, "P-0594").evaluate(el => { for (let x = el; x && x !== document.body; x = x.parentElement) { const o = getComputedStyle(x).outlineStyle; if (o && o !== "none") return true; } return false; });
  const otras = await p.locator("[draggable=true]").count();
  ok("tab-07-buscar-resalta", resaltada && otras > 5, `buscar P-0594: ${resaltada ? "resaltada" : "NO resaltada"}; ${otras} fichas siguen a la vista`);
});
// ── el tablero de Germán: lo del CTP y la procesadora ──
await caso("tab-08-tablero-de-german", "vista=german", async p => {
  const t = await texto(p);
  ok("tab-08-tablero-de-german", /P-0610/.test(t) && /P-0611/.test(t) && /P-0599/.test(t), `Germán ve P-0610 (CTP) ${/P-0610/.test(t) ? "sí" : "NO"}, P-0611 (procesadora) ${/P-0611/.test(t) ? "sí" : "NO"} y P-0599 por montar ${/P-0599/.test(t) ? "sí" : "NO"}`);
});
// ── a 1920 todo el renglón de máquinas cabe sin barra horizontal ──
await caso("tab-09-a-1920-sin-barra-horizontal", "vista=produccion", async p => {
  const d = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  ok("tab-09-a-1920-sin-barra-horizontal", d.sw <= d.cw + 1, `a 1920: ancho del contenido ${d.sw} contra ${d.cw} de la ventana`);
}, { width: 1920, height: 1080 });
await caso("tab-10-a-1366-sin-barra-horizontal", "vista=produccion", async p => {
  const d = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  ok("tab-10-a-1366-sin-barra-horizontal", d.sw <= d.cw + 1, `a 1366: ancho del contenido ${d.sw} contra ${d.cw} de la ventana`);
});

// ── v10.84.56: mover órdenes con red (P1 de la primera revisión independiente del tablero, 20/40) ──────────────────────
// el botón de una acción de UNA orden: el primero con ese nombre después de su ficha y antes de la ficha siguiente
const botonDe = async (p, pn, re) => {
  const i = await p.evaluate(([pn, src]) => { const re = new RegExp(src); let dentro = false;
    for (const el of document.querySelectorAll("[draggable=true], button")) {
      if (el.matches("[draggable=true]")) { if (dentro && !el.textContent.includes(pn)) break; if (el.textContent.includes(pn)) dentro = true; continue; }
      if (dentro && el.getClientRects().length && re.test((el.getAttribute("aria-label") || "") + " " + el.textContent)) return [...document.querySelectorAll("button")].indexOf(el);
    } return -1; }, [pn, re.source]);
  return i >= 0 ? p.locator("button").nth(i) : null;
};
// el texto del botón enfocado ("" si el foco no está en un botón: en el body, su innerText trae «Empaque» y «Deshacer» y
//   una prueba de foco pasaría sin deber; lo enseñó el sabotaje de v10.84.56)
const botonEnfocado = p => p.evaluate(() => document.activeElement?.tagName === "BUTTON" ? document.activeElement.innerText.trim() : "(" + (document.activeElement?.tagName || "nada") + ")");
const avances = (l, pn) => (l.match(new RegExp("accion:advance " + pn, "g")) || []).length;
const etapa = (p, pn) => p.evaluate(pn => { const o = window.__ordenes().find(x => x.production_number === pn); return o ? o.stage + "@" + (o.current_machine || "-") + ":" + o.machine_queue_position : "?"; }, pn);
await caso("tab-11-empaque-no-escribe-al-instante", "vista=produccion&deshacer_ms=1500", async p => {
  await (await botonDe(p, "P-0591", /Empaque/)).click(); await espera(p, 400);
  const l1 = await log(p), deshacer = await p.getByRole("button", { name: /Deshacer/ }).count();
  await espera(p, 1800);
  const l2 = await log(p);
  ok("tab-11-empaque-no-escribe-al-instante", avances(l1, "P-0591") === 0 && deshacer > 0 && avances(l2, "P-0591") === 1,
    `«Empaque» de P-0591: ${avances(l1, "P-0591") ? "ESCRIBIÓ AL INSTANTE" : "espera"}${deshacer ? " con «Deshacer»" : " SIN «Deshacer»"}; al terminar la espera ${avances(l2, "P-0591") === 1 ? "pasa a Empaque" : "avanzó " + avances(l2, "P-0591") + " veces"}`);
});
await caso("tab-12-deshacer-empaque", "vista=produccion&deshacer_ms=1500", async p => {
  await (await botonDe(p, "P-0591", /Empaque/)).click(); await espera(p, 700);   // (el escudo se traga los clics 600 ms)
  const d = p.getByRole("button", { name: /Deshacer/ }).first();
  if (await d.count()) await d.click();
  await espera(p, 2000);
  const l = await log(p), e = await etapa(p, "P-0591");
  const foco = await botonEnfocado(p);
  ok("tab-12-deshacer-empaque", avances(l, "P-0591") === 0 && e === "in_production@off_pm74:0" && /Empaque/.test(foco),
    `«Deshacer»: ${avances(l, "P-0591") ? "AVANZÓ IGUAL" : "no avanza"}; P-0591 queda en ${e}; el foco en «${foco.slice(0, 30)}»`);
});
await caso("tab-13-doble-clic-en-empaque", "vista=produccion&deshacer_ms=1500", async p => {
  // en la PM52 la siguiente (P-0609) mide lo mismo que la activa (P-0595): al subir, su «Empaque» queda bajo el cursor
  await (await botonDe(p, "P-0595", /Empaque/)).dblclick(); await espera(p, 2500);
  const l = await log(p), otras = (l.match(/accion:[a-z_]+ P-\d+/g) || []).filter(x => x !== "accion:advance P-0595");
  ok("tab-13-doble-clic-en-empaque", avances(l, "P-0595") === 1 && otras.length === 0, `doble clic en «Empaque» de P-0595: avanzó ${avances(l, "P-0595")} vez/veces${otras.length ? "; el 2º clic hizo " + otras.join(", ") : "; el 2º clic no llegó a nada"}`);
});
await caso("tab-14-pendiente-y-la-orden-cambia", "vista=produccion&deshacer_ms=1500", async p => {
  await (await botonDe(p, "P-0591", /Empaque/)).click(); await espera(p, 300);
  await p.evaluate(() => window.__cambiar("P-0591", { stage: "salidas", current_machine: null, machine_queue_position: null })); await espera(p, 2000);
  const l = await log(p), t = await texto(p);
  ok("tab-14-pendiente-y-la-orden-cambia", avances(l, "P-0591") === 0 && /P-0591/.test(t) && /no se pasó a Empaque/.test(t),
    `otra persona la mueve a Salidas durante la espera: ${avances(l, "P-0591") ? "LA REGRESÓ a Empaque" : "no avanza"}; ${/no se pasó a Empaque/.test(t) ? "lo dice" : "no dice nada"}`);
});
await caso("tab-15-a-listas-con-deshacer", "vista=produccion&deshacer_ms=1500", async p => {
  const b = await botonDe(p, "P-0593", /A Listas/);
  const visible = b ? (await b.innerText()).trim() : "";
  if (b) await b.click(); await espera(p, 400);
  const l1 = await log(p); await espera(p, 1800); const l2 = await log(p);
  ok("tab-15-a-listas-con-deshacer", /A Listas/.test(visible) && !/accion:return_to_ready P-0593/.test(l1) && /accion:return_to_ready P-0593/.test(l2),
    `P-0593 en la cola: ${b ? "«" + (visible || "(sólo ícono)") + "»" : "NO hay «A Listas»"}; ${/return_to_ready P-0593/.test(l1) ? "LA SACÓ AL INSTANTE" : "espera"}; ${/return_to_ready P-0593/.test(l2) ? "luego regresa a Listas" : "no regresa"}`);
});
await caso("tab-16-activar-pregunta-que-detiene", "vista=produccion", async p => {
  await (await botonDe(p, "P-0593", /Activar/)).click(); await espera(p, 700);
  const t = await p.evaluate(() => [...document.querySelectorAll('[role="dialog"]')].map(d => d.innerText.replace(/\s+/g, " ")).join(" | "));
  const l1 = await log(p);
  await p.keyboard.press("Escape"); await espera(p, 300);
  const queda = await p.locator('[role="dialog"]').count(), l2 = await log(p);
  let l3 = "";
  const b = await botonDe(p, "P-0593", /Activar/); if (b) { await b.click(); await espera(p, 700); const si = p.getByRole("button", { name: /Sí, arrancar/ }); if (await si.count()) { await si.click(); await espera(p, 400); } l3 = await log(p); }
  ok("tab-16-activar-pregunta-que-detiene", /P-0593/.test(t) && /Detiene.*P-0591/.test(t) && !/reorder_in_machine/.test(l1 + l2) && queda === 0 && /accion:reorder_in_machine P-0593 \{"newPosition":0\}/.test(l3),
    `«Activar» P-0593 con P-0591 corriendo: ${t ? "pregunta «" + t.slice(0, 110) + "»" : /reorder/.test(l1) ? "ARRANCÓ SIN PREGUNTAR" : "no hace nada"}; Esc ${queda ? "no la cierra" : "la cierra"}; al confirmar ${/reorder_in_machine P-0593/.test(l3) ? "arranca" : "no arranca"}`);
});
await caso("tab-17-activar-en-maquina-libre-no-pregunta", "vista=produccion", async p => {
  // la PM74 se queda sin activa (P-0591 se fue a Empaque): arrancar P-0593 no detiene nada
  await p.evaluate(() => window.__cambiar("P-0591", { stage: "packaging", current_machine: "vm_manual", machine_queue_position: 2 })); await espera(p, 400);
  await (await botonDe(p, "P-0593", /Activar/)).click(); await espera(p, 600);
  const dialogos = await p.locator('[role="dialog"]').count(), l = await log(p);
  ok("tab-17-activar-en-maquina-libre-no-pregunta", dialogos === 0 && /accion:reorder_in_machine P-0593/.test(l), `«Activar» con la máquina libre: ${dialogos ? "PREGUNTA (no detiene nada)" : "no pregunta"}; ${/reorder_in_machine P-0593/.test(l) ? "arranca" : "no arranca"}`);
});
await caso("tab-18-salir-con-algo-pendiente-lo-hace", "vista=produccion&deshacer_ms=5000", async p => {
  await (await botonDe(p, "P-0591", /Empaque/)).click(); await espera(p, 300);
  await p.evaluate(() => window.__vista("fichas")); await espera(p, 600);
  const l = await log(p);
  ok("tab-18-salir-con-algo-pendiente-lo-hace", avances(l, "P-0591") === 1, `salir del tablero con «Empaque» por deshacer: ${avances(l, "P-0591") === 1 ? "se hace al salir" : avances(l, "P-0591") ? "avanzó " + avances(l, "P-0591") + " veces" : "SE PIERDE"}`);
});
await caso("tab-19-dos-maquinas-a-la-vez", "vista=produccion&deshacer_ms=1500", async p => {
  await (await botonDe(p, "P-0591", /Empaque/)).click(); await espera(p, 800);
  await (await botonDe(p, "P-0595", /Empaque/)).click(); await espera(p, 2400);
  const l = await log(p);
  ok("tab-19-dos-maquinas-a-la-vez", avances(l, "P-0591") === 1 && avances(l, "P-0595") === 1, `«Empaque» en la PM74 y luego en la PM52: P-0591 ${avances(l, "P-0591")}, P-0595 ${avances(l, "P-0595")}`);
});

// vuelta 3 de v10.84.56, por donde no se diseñó
await caso("tab-20-arrastrarla-mientras-espera", "vista=produccion&deshacer_ms=1500", async p => {
  await (await botonDe(p, "P-0591", /Empaque/)).click(); await espera(p, 700);
  await ficha(p, "P-0591").dragTo(enSuTarjeta(p, "GTO 1 Color"), { sourcePosition: { x: 20, y: 12 } }); await espera(p, 1800);
  const l = await log(p), t = await texto(p);
  ok("tab-20-arrastrarla-mientras-espera", /drop:P-0591 → off_gto/.test(l) && avances(l, "P-0591") === 0 && /no se pasó a Empaque/.test(t),
    `«Empaque» y luego arrastrarla a la GTO: ${/drop:P-0591/.test(l) ? "se movió" : "NO se movió"}; ${avances(l, "P-0591") ? "Y ADEMÁS pasó a Empaque" : "no pasa a Empaque"}; ${/no se pasó a Empaque/.test(t) ? "lo dice" : "no lo dice"}`);
});
await caso("tab-21-la-cancelan-mientras-espera", "vista=produccion&deshacer_ms=1500", async p => {
  await (await botonDe(p, "P-0593", /A Listas/)).click(); await espera(p, 300);
  await p.evaluate(() => window.__cambiar("P-0593", { stage: "cancelled", current_machine: null, machine_queue_position: null })); await espera(p, 2000);
  const l = await log(p), t = await texto(p);
  ok("tab-21-la-cancelan-mientras-espera", !/return_to_ready P-0593/.test(l) && /no se regresó a Listas/.test(t), `la cancelan durante «A Listas»: ${/return_to_ready P-0593/.test(l) ? "LA REGRESÓ A LISTAS" : "no se toca"}; ${/no se regresó a Listas/.test(t) ? "lo dice" : "no lo dice"}`);
});
await caso("tab-22-con-el-teclado", "vista=produccion&deshacer_ms=3000", async p => {
  const b = await botonDe(p, "P-0591", /Empaque/); await b.focus(); await p.keyboard.press("Enter"); await espera(p, 300);
  const enDeshacer = /Deshacer/.test(await botonEnfocado(p));
  await p.keyboard.press("Enter"); await espera(p, 400);
  const foco = await botonEnfocado(p);
  await espera(p, 3000); const l = await log(p);
  ok("tab-22-con-el-teclado", enDeshacer && /Empaque/.test(foco) && avances(l, "P-0591") === 0, `Enter en «Empaque»: el foco ${enDeshacer ? "pasa a «Deshacer»" : "NO pasa a «Deshacer»"}; Enter otra vez deshace y el foco regresa a «${foco.slice(0, 20)}»; ${avances(l, "P-0591") ? "AVANZÓ" : "no avanza"}`);
});
await caso("tab-23-dos-pendientes-en-la-misma-maquina", "vista=produccion&deshacer_ms=1500", async p => {
  // primero «Empaque» (se hace primero: P-0593 sube a activa mientras espera su «A Listas»); el lugar en la fila cambia y eso
  //   no la vuelve vieja (sigue en la misma máquina y etapa)
  await (await botonDe(p, "P-0591", /Empaque/)).click(); await espera(p, 700);
  await (await botonDe(p, "P-0593", /A Listas/)).click(); await espera(p, 2600);
  const l = await log(p);
  ok("tab-23-dos-pendientes-en-la-misma-maquina", /return_to_ready P-0593/.test(l) && avances(l, "P-0591") === 1, `«A Listas» en P-0593 y «Empaque» en P-0591 (PM74): P-0593 ${/return_to_ready P-0593/.test(l) ? "regresa" : "NO regresa"}, P-0591 ${avances(l, "P-0591") === 1 ? "pasa a Empaque" : "avanzó " + avances(l, "P-0591")}`);
});
await caso("tab-24-activar-y-la-mueven-mientras-pregunta", "vista=produccion", async p => {
  await (await botonDe(p, "P-0593", /Activar/)).click(); await espera(p, 700);
  await p.evaluate(() => window.__cambiar("P-0593", { current_machine: "off_gto", machine_queue_position: 0 })); await espera(p, 300);
  const si = p.getByRole("button", { name: /Sí, arrancar/ }); if (await si.count()) { await si.click(); await espera(p, 400); }
  const l = await log(p), t = await texto(p);
  ok("tab-24-activar-y-la-mueven-mientras-pregunta", !/reorder_in_machine P-0593/.test(l) && /no se arrancó/.test(t), `la mueven a la GTO con la pregunta abierta: ${/reorder_in_machine/.test(l) ? "LA ARRANCÓ" : "no la arranca"}; ${/no se arrancó/.test(t) ? "lo dice" : "no lo dice"}`);
});
await caso("tab-25-cancelar-activar-regresa-el-foco", "vista=produccion", async p => {
  await (await botonDe(p, "P-0593", /Activar/)).click(); await espera(p, 700);
  await p.keyboard.press("Escape"); await espera(p, 300);
  const foco = await botonEnfocado(p);
  ok("tab-25-cancelar-activar-regresa-el-foco", /Activar/.test(foco), `Esc en la pregunta de «Activar»: el foco queda en «${foco.slice(0, 30)}»`);
});
await caso("tab-26-un-cambio-inocente-no-cancela", "vista=produccion&deshacer_ms=1500", async p => {
  await (await botonDe(p, "P-0591", /Empaque/)).click(); await espera(p, 300);
  await p.evaluate(() => window.__cambiar("P-0591", { notes: "la actualizó otra persona" })); await espera(p, 2000);
  const l = await log(p);
  ok("tab-26-un-cambio-inocente-no-cancela", avances(l, "P-0591") === 1, `otra persona cambia las notas durante la espera: ${avances(l, "P-0591") === 1 ? "igual pasa a Empaque" : "avanzó " + avances(l, "P-0591") + " veces"}`);
});
await caso("tab-27-la-cola-no-se-desborda", "vista=produccion&caso=lleno", async p => {
  // con la cola llena a 1366, «Activar» y «A Listas» caben dentro de su tarjeta
  const r = await p.evaluate(() => { const fuera = [];
    for (const it of document.querySelectorAll("[draggable=true]")) { const ri = it.getBoundingClientRect();
      for (const b of it.querySelectorAll("button")) { const rb = b.getBoundingClientRect(); if (rb.width && (rb.right > ri.right + 1 || rb.left < ri.left - 1)) fuera.push((b.innerText || "").trim() + "@" + (it.innerText.match(/P-\d+/) || [""])[0]); } }
    return fuera; });
  ok("tab-27-la-cola-no-se-desborda", r.length === 0, r.length ? "se salen de su tarjeta: " + r.slice(0, 5).join(", ") : "todo cabe");
});

// ── v10.84.57: se lee qué corre en cada máquina (P1 de la primera revisión: a 1366 decían «CALZA…», «P…», «AL…») ──────────
// el cliente de cada ficha visible: ¿se ve completo? (un nombre de hasta 40 letras no puede salir con «…», ni a lo ancho ni a lo
//   alto; uno más largo puede cortarse en la segunda línea)
const nombresCortados = p => p.evaluate(() => {
  const ords = window.__ordenes(), cortados = [];
  for (const card of document.querySelectorAll("[draggable=true]")) {
    if (!card.getClientRects().length) continue;
    const pn = (card.innerText.match(/P-\d{4}/) || [])[0], o = ords.find(x => x.production_number === pn);
    if (!o || !o.client || o.client.length > 40) continue;
    // (por su texto PROPIO: en Listas el nombre va suelto junto al ícono de la asa, en un div que tiene hijos)
    const el = [...card.querySelectorAll("*")].find(e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim() === o.client);
    if (!el) { cortados.push(pn + " (sin su nombre)"); continue; }
    for (let x = el; x && x !== card; x = x.parentElement) { const cs = getComputedStyle(x);
      if ((x.scrollWidth > x.clientWidth + 1 || x.scrollHeight > x.clientHeight + 1) && (cs.overflow !== "visible" || cs.textOverflow === "ellipsis")) { cortados.push(pn + " «" + o.client.slice(0, 18) + "…»"); break; } }
  }
  return cortados;
});
await caso("tab-28-se-lee-que-corre-a-1366", "vista=produccion", async p => {
  const c = await nombresCortados(p);
  ok("tab-28-se-lee-que-corre-a-1366", c.length === 0, c.length ? "a 1366 salen cortados: " + c.join(", ") : "a 1366 todos los nombres se leen completos");
});
await caso("tab-29-se-lee-que-corre-a-1920", "vista=produccion", async p => {
  const c = await nombresCortados(p);
  ok("tab-29-se-lee-que-corre-a-1920", c.length === 0, c.length ? "a 1920 salen cortados: " + c.join(", ") : "a 1920 todos los nombres se leen completos");
}, { width: 1920, height: 1080 });
await caso("tab-30-un-solo-reloj-en-la-activa", "vista=produccion", async p => {
  // v10.84.71 — el reloj se cuenta en sus DOS formas: «2h 5m» (Geist Mono) y, si empezó antes de hoy, «desde ayer 23:53» (v10.84.58,
  //   con su title «Empezó …»). El banco arranca las bitácoras «hace 2 h» y «hace 5 h»: de 00:00 a ~05:00 eso es AYER y la prueba
  //   contaba 0 relojes (falló de madrugada en la PC de casa, también con el código de antes). Igual en tab-33.
  // el marco «Activa» ya trae el reloj: la ficha de adentro no lo repite (le quitaba el ancho al nombre)
  const r = await p.evaluate(() => { const fuera = [];
    for (const card of document.querySelectorAll("[draggable=true]")) { const marco = card.parentElement;
      if (!card.getClientRects().length || ![...marco.children].some(h => /^activa/i.test((h.innerText || "").trim()))) continue;
      const relojes = [...marco.querySelectorAll("span")].filter(s => (/^\d+h \d+m$|^\d+m$/.test(s.textContent.trim()) && /Geist Mono/.test(getComputedStyle(s).fontFamily)) || /^Empezó /.test(s.getAttribute("title") || "")).length;
      fuera.push(((card.innerText.match(/P-\d{4}/) || [""])[0]) + ":" + relojes); }
    return fuera; });
  const malos = r.filter(x => !x.endsWith(":1"));
  ok("tab-30-un-solo-reloj-en-la-activa", r.length > 0 && malos.length === 0, `relojes por orden activa: ${r.join(", ")}`);
});

// vuelta 3 de v10.84.57, por donde no se diseñó
const fichaSeSale = (p, pn) => p.evaluate(pn => { const c = [...document.querySelectorAll("[draggable=true]")].find(x => x.innerText.includes(pn));
  if (!c) return "no está"; const r = c.getBoundingClientRect(), m = c.parentElement.getBoundingClientRect();
  return { anchoFicha: Math.round(r.width), anchoMarco: Math.round(m.width), seSale: c.scrollWidth > c.clientWidth + 1 || r.right > m.right + 1 }; }, pn);
await caso("tab-31-nombre-larguisimo-en-la-maquina", "vista=produccion", async p => {
  await p.evaluate(() => window.__cambiar("P-0591", { client: "GOBIERNO DEL ESTADO DE GUANAJUATO, SECRETARÍA DE EDUCACIÓN PÚBLICA DEL ESTADO" })); await espera(p, 400);
  const r = await fichaSeSale(p, "P-0591");
  const lineas = await p.evaluate(() => { const c = [...document.querySelectorAll("[draggable=true]")].find(x => x.innerText.includes("P-0591"));
    const el = [...c.querySelectorAll("*")].find(e => /^GOBIERNO DEL ESTADO/.test([...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("")));
    if (!el) return -1; const cs = getComputedStyle(el), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;   // («normal» no es un número)
    return Math.round(el.getBoundingClientRect().height / lh); });
  ok("tab-31-nombre-larguisimo-en-la-maquina", !r.seSale && lineas >= 1 && lineas <= 3, `un nombre de 79 letras en la PM74: ${r.seSale ? "SE SALE de la ficha" : "no se sale"}; ocupa ${lineas} línea(s) (tope 3)`);
});
await caso("tab-32-nombre-sin-espacios", "vista=produccion", async p => {
  await p.evaluate(() => window.__cambiar("P-0595", { client: "IMPRESIONESYEMPAQUESDELBAJIOSADECV2026" })); await espera(p, 400);
  const r = await fichaSeSale(p, "P-0595");
  ok("tab-32-nombre-sin-espacios", !r.seSale, `un nombre de 38 letras sin espacios: ${r.seSale ? "SE SALE de la ficha" : "se parte y no se sale"}`);
});
await caso("tab-33-empaque-conserva-su-reloj", "vista=produccion", async p => {
  // en Empaque no hay marco que diga el tiempo: la ficha lo trae
  const r = await p.evaluate(() => [...document.querySelectorAll("[draggable=true]")].filter(c => /P-0585|P-0586/.test(c.innerText)).map(c =>
    (c.innerText.match(/P-\d{4}/) || [""])[0] + ":" + [...c.querySelectorAll("span")].filter(s => (/^\d+h \d+m$|^\d+m$/.test(s.textContent.trim()) && /Geist Mono/.test(getComputedStyle(s).fontFamily)) || /^Empezó /.test(s.getAttribute("title") || "")).length));   // (sólo el reloj: no el span que lo envolvía)
  ok("tab-33-empaque-conserva-su-reloj", r.includes("P-0585:1"), `relojes en Empaque: ${r.join(", ")} (P-0585 tiene su bitácora abierta; P-0586 no)`);
});
const anchoDerecha = p => p.evaluate(() => { const propio = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();
  const h = [...document.querySelectorAll("span,div")].find(e => propio(e) === "Empaque" && e.closest("div[style*='sticky']"));
  const col = h ? h.closest("div[style*='sticky']") : null; return col ? Math.round(col.getBoundingClientRect().width) : -1; });
await caso("tab-34-la-columna-derecha-a-1366-y-1920", "vista=produccion", async p => {
  const a1366 = await anchoDerecha(p);
  await p.setViewportSize({ width: 1920, height: 1080 }); await espera(p, 500);
  const a1920 = await anchoDerecha(p);
  ok("tab-34-la-columna-derecha-a-1366-y-1920", a1366 >= 255 && a1366 <= 270 && a1920 >= 300, `la columna de Empaque mide ${a1366} px a 1366 y ${a1920} px a 1920`);
});
await caso("tab-35-tableta-sin-barra-horizontal", "vista=produccion", async p => {
  const d = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  ok("tab-35-tableta-sin-barra-horizontal", d.sw <= d.cw + 1, `a 768 (tableta): ancho del contenido ${d.sw} contra ${d.cw}`);
}, { width: 768, height: 1024 });

// ── v10.84.58: se ve lo atrasado y lo detenido (P1 de la primera revisión: «3 vencidas» sin decir cuáles, lo vencido sólo con
//   la fecha en rojo, 43 h en Empaque igual que 12 min, la cola sin URGENTE ni REIMPRIMIR) ─────────────────────────────────
// el texto visible de la ficha de una orden
const textoFicha = (p, pn) => p.evaluate(pn => { const c = [...document.querySelectorAll("[draggable=true]")].find(x => x.innerText.includes(pn)); return c ? c.innerText.replace(/\s+/g, " ") : ""; }, pn);
await caso("tab-36-vencidas-dice-cuales", "vista=produccion", async p => {
  const chip = p.getByRole("button", { name: /vencidas?/ }).first();
  const esBoton = await chip.count();
  if (esBoton) { await chip.click(); await espera(p, 400); }
  // (sólo la lista: en la página entera «P-0594 … Printmaster 74 … 2º» sale también de las opciones de su selector)
  const t = await p.evaluate(() => (document.querySelector('[aria-label="Órdenes vencidas"]')?.innerText || "").replace(/\s+/g, " "));
  ok("tab-36-vencidas-dice-cuales", esBoton > 0 && /P-0594[^|]*Printmaster 74[^|]*2º en la fila/.test(t) && /P-0601[^|]*Órdenes Listas/.test(t),
    `«2 vencidas»: ${esBoton ? "se aprieta" : "NO es botón"}; ${/P-0594[^|]*Printmaster 74/.test(t) ? "dice que P-0594 está en la PM74, 2º en la fila" : "no dice dónde está P-0594"}; ${/P-0601[^|]*Órdenes Listas/.test(t) ? "y P-0601 en Listas" : "ni P-0601"}`);
});
await caso("tab-37-ir-a-la-vencida", "vista=produccion", async p => {
  await p.evaluate(() => window.scrollTo(0, 0));
  const chip = p.getByRole("button", { name: /vencidas?/ }).first();
  if (await chip.count()) { await chip.click(); await espera(p, 400); }
  const ir = p.getByRole("button", { name: /P-0594/ }).first();
  if (await ir.count()) { await ir.click(); await espera(p, 900); }
  const r = await p.evaluate(() => { const c = [...document.querySelectorAll("[draggable=true]")].find(x => x.innerText.includes("P-0594")); if (!c) return null;
    const b = c.getBoundingClientRect(); let resaltada = false; for (let x = c; x && x !== document.body; x = x.parentElement) { const o = getComputedStyle(x).outlineStyle; if (o && o !== "none") { resaltada = true; break; } }
    return { aLaVista: b.top >= 0 && b.bottom <= innerHeight, resaltada }; });
  ok("tab-37-ir-a-la-vencida", !!r && r.aLaVista && r.resaltada, `tocar P-0594 en la lista: ${!r ? "no hay a dónde ir" : (r.aLaVista ? "su ficha queda a la vista" : "su ficha NO queda a la vista") + (r.resaltada ? " y resaltada" : " sin resaltar")}`);
});
await caso("tab-38-retraso-con-palabra-en-la-cola", "vista=produccion", async p => {
  const t = await textoFicha(p, "P-0594");
  ok("tab-38-retraso-con-palabra-en-la-cola", /RETRASO/.test(t), `P-0594 vencida, 2ª en la cola de la PM74: ${/RETRASO/.test(t) ? "dice RETRASO" : "sólo la fecha en rojo"}`);
});
await caso("tab-39-alertas-en-la-cola", "vista=produccion", async p => {
  await p.evaluate(() => window.__cambiar("P-0593", { priority: "urgente", needs_reprint: true, sin_empaque_sygma: true })); await espera(p, 400);
  const t = await textoFicha(p, "P-0593");
  ok("tab-39-alertas-en-la-cola", /Urgente/i.test(t) && /REIMPRIMIR|Reimprimir/.test(t) && /Sin logo SYGMA/.test(t), `P-0593 en la cola, urgente, por reimprimir y sin logo: «${t.slice(0, 120)}»`);
});
await caso("tab-40-urgente-con-palabra-en-listas", "vista=produccion", async p => {
  const t = await textoFicha(p, "P-0600");
  ok("tab-40-urgente-con-palabra-en-listas", /Urgente/i.test(t), `P-0600 urgente en Listas: ${/Urgente/i.test(t) ? "lo dice" : "sólo un punto rojo"}`);
});
await caso("tab-41-detenida-en-empaque-dice-desde-cuando", "vista=produccion", async p => {
  // P-0585 lleva desde antier en Empaque: «47h 12m» no se lee; «desde el …» sí, y en otro tono
  await p.evaluate(() => window.__cambiar("P-0585", { machine_log: [{ machine: "vm_manual", started: new Date(Date.now() - 47 * 3600000).toISOString() }] })); await espera(p, 600);
  const t = await textoFicha(p, "P-0585");
  ok("tab-41-detenida-en-empaque-dice-desde-cuando", /desde /.test(t) && !/\b\d{2,}h \d+m\b/.test(t), `P-0585 con 47 h en Empaque: «${(t.match(/desde [^·]*|\d+h \d+m/) || ["(sin reloj)"])[0].trim()}»`);
});
await caso("tab-42-la-busqueda-dice-donde", "vista=produccion&buscar=P-0594", async p => {
  // (sólo el aviso de la búsqueda, el renglón de «El tablero no está filtrado»)
  const t = await p.evaluate(() => { const el = [...document.querySelectorAll("span")].find(x => x.textContent.trim() === "El tablero no está filtrado"); return el ? el.parentElement.innerText.replace(/\s+/g, " ") : ""; });
  ok("tab-42-la-busqueda-dice-donde", /P-0594[^.]*Printmaster 74[^.]*2º en la fila/.test(t), `buscar P-0594: ${/Printmaster 74/.test(t) ? "dice dónde" : "sólo «1 orden resaltada»"}`);
});

// vuelta 3 de v10.84.58, por donde no se diseñó
await caso("tab-43-esc-cierra-la-lista-y-regresa-el-foco", "vista=produccion", async p => {
  await p.getByRole("button", { name: /vencidas?/ }).first().click(); await espera(p, 400);
  await p.keyboard.press("Tab"); await espera(p, 150);   // desde el chip, el Tab entra a la lista (la más vencida primero)
  const enLista = await botonEnfocado(p);
  await p.keyboard.press("Escape"); await espera(p, 400);
  const lista = await p.locator('[aria-label="Órdenes vencidas"]').count(), foco = await botonEnfocado(p);
  ok("tab-43-esc-cierra-la-lista-y-regresa-el-foco", /P-0601/.test(enLista) && lista === 0 && /vencidas?/.test(foco), `Tab desde el chip: ${/P-0601/.test(enLista) ? "entra a la lista" : "va a «" + enLista + "»"}; Esc ${lista ? "NO la cierra" : "la cierra"} y el foco queda en «${foco}»`);
});
await caso("tab-44-vencida-en-una-seccion-plegada", "vista=produccion", async p => {
  // Digital empieza plegada: ir a una vencida que está ahí la abre y la deja a la vista
  await p.evaluate(() => { const x = new Date(); x.setDate(x.getDate() - 3); window.__cambiar("P-0596", { due_date: x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0") }); }); await espera(p, 400);
  await p.getByRole("button", { name: /vencidas?/ }).first().click(); await espera(p, 400);
  const ir = p.getByRole("button", { name: /P-0596/ }).first(); if (await ir.count()) { await ir.click(); await espera(p, 1000); }
  const r = await p.evaluate(() => { const c = [...document.querySelectorAll("[draggable=true]")].find(x => x.innerText.includes("P-0596")); if (!c || !c.getClientRects().length) return null; const b = c.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; });
  ok("tab-44-vencida-en-una-seccion-plegada", r === true, `P-0596 vencida en la DocuColor (Digital plegada): ${r === null ? "su ficha sigue escondida" : r ? "se abre la sección y queda a la vista" : "se abre pero no queda a la vista"}`);
});
await caso("tab-45-la-que-corre-dice-corriendo", "vista=produccion", async p => {
  await p.evaluate(() => { const x = new Date(); x.setDate(x.getDate() - 1); window.__cambiar("P-0591", { due_date: x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0") }); }); await espera(p, 400);
  await p.getByRole("button", { name: /vencidas?/ }).first().click(); await espera(p, 400);
  const t = await p.evaluate(() => (document.querySelector('[aria-label="Órdenes vencidas"]')?.innerText || "").replace(/\s+/g, " "));
  ok("tab-45-la-que-corre-dice-corriendo", /P-0591[^P]*Printmaster 74, corriendo/.test(t), `P-0591 vencida y corriendo en la PM74: «${(t.match(/P-0591[^P]*/) || ["(no está)"])[0].trim()}»`);
});
await caso("tab-46-reloj-de-hoy-sigue-en-horas", "vista=produccion", async p => {
  // v10.84.83 — hace 5 minutos, pero HOY: a las 00:01 eso es ayer y la app dice (bien) «desde ayer 23:56» (el candado del 13-oct falló así)
  await p.evaluate(() => window.__cambiar("P-0585", { machine_log: [{ machine: "vm_manual", started: new Date(Math.max(Date.now() - 5 * 60000, new Date().setHours(0, 0, 0, 0))).toISOString() }] })); await espera(p, 600);
  const t = await textoFicha(p, "P-0585");
  ok("tab-46-reloj-de-hoy-sigue-en-horas", /\b\d+m\b/.test(t) && !/desde /.test(t), `P-0585 con 5 minutos en Empaque: «${(t.match(/desde [^·]*|\d+h \d+m|\b\d+m\b/) || ["(sin reloj)"])[0].trim()}»`);
});
await caso("tab-47-reloj-de-hace-mas-de-una-semana", "vista=produccion", async p => {
  await p.evaluate(() => window.__cambiar("P-0585", { machine_log: [{ machine: "vm_manual", started: new Date(Date.now() - 9 * 86400000).toISOString() }] })); await espera(p, 600);
  const t = await textoFicha(p, "P-0585");
  ok("tab-47-reloj-de-hace-mas-de-una-semana", /desde el \d{1,2}/.test(t), `P-0585 con 9 días en Empaque: «${(t.match(/desde [^·]*/) || ["(sin «desde»)"])[0].trim().slice(0, 40)}»`);
});
await caso("tab-48-busqueda-con-varias", "vista=produccion&buscar=LIC.", async p => {
  const t = await p.evaluate(() => { const el = [...document.querySelectorAll("span")].find(x => x.textContent.trim() === "El tablero no está filtrado"); return el ? el.parentElement.innerText.replace(/\s+/g, " ") : ""; });
  ok("tab-48-busqueda-con-varias", /órdenes resaltadas/.test(t) && / en (Órdenes Listas|Printmaster|Empaque|Salidas)/.test(t) && /y \d+ más/.test(t), `buscar «LIC.»: «${t.slice(0, 160)}»`);
});
await caso("tab-49-las-alertas-no-se-salen", "vista=produccion&caso=lleno", async p => {
  await p.evaluate(() => { for (const pn of ["P-0593", "P-0594", "P-0591"]) window.__cambiar(pn, { priority: "urgente", needs_reprint: true, sin_empaque_sygma: true, returned_at: "2026-10-02T12:00:00Z" }); }); await espera(p, 500);
  const r = await p.evaluate(() => { const fuera = [];
    for (const it of document.querySelectorAll("[draggable=true]")) { const ri = it.getBoundingClientRect(); if (!ri.width) continue;
      for (const b of it.querySelectorAll("span")) { const rb = b.getBoundingClientRect(); if (rb.width && (rb.right > ri.right + 1)) { fuera.push((b.innerText || "").trim().slice(0, 20) + "@" + (it.innerText.match(/P-\d+/) || [""])[0]); break; } } }
    return fuera; });
  ok("tab-49-las-alertas-no-se-salen", r.length === 0, r.length ? "se salen de su ficha: " + r.slice(0, 5).join(", ") : "todas caben");
});

// ── v10.84.59: los P2 de la primera revisión: Merma y Maquila (de qué orden, que no acepte basura, diálogos de verdad), el
//   contraste y lo menor ────────────────────────────────────────────────────────────────────────────────────────────────────
// (desde v10.84.63, «Enviar a maquila» y «Registrar merma» viven en el «⋯» de la ficha de Empaque: si no está a la vista, se abre)
const abrirDe = async (p, pn, re) => { let b = await botonDe(p, pn, re);
  if (!b) { const mas = await botonDe(p, pn, /^Más de /); if (mas) { await mas.click(); await espera(p, 300); b = await botonDe(p, pn, re); } }
  if (!b) return false; await b.click(); await espera(p, 700); return true; };
const dialogo = p => p.evaluate(() => { const d = document.querySelector('[role="dialog"]'); return d ? d.innerText.replace(/\s+/g, " ") : ""; });
const mermas = l => (l.match(/merma P-\d+[^\n]*/g) || []);
await caso("tab-50-merma-dice-de-que-orden", "vista=produccion", async p => {
  await abrirDe(p, "P-0585", /Registrar merma/);
  const d = await dialogo(p);
  ok("tab-50-merma-dice-de-que-orden", /P-0585/.test(d) && /SILVIA/.test(d), `«Registrar merma» de P-0585: ${d ? (/P-0585/.test(d) ? "dice de qué orden es" : "NO dice de qué orden es") : "no es un diálogo (sin role=\"dialog\")"}`);
});
await caso("tab-51-merma-vacia-no-se-guarda", "vista=produccion", async p => {
  await abrirDe(p, "P-0585", /Registrar merma/);
  const g = p.getByRole("button", { name: /Guardar/ }).first(); await g.click({ force: true }).catch(() => {}); await espera(p, 500);
  const l = await log(p);
  ok("tab-51-merma-vacia-no-se-guarda", mermas(l).length === 0, `«Guardar» sin capturar nada: ${mermas(l).length ? "GUARDÓ «" + mermas(l)[0] + "»" : "no guarda"}`);
});
await caso("tab-52-merma-negativa-o-con-decimales", "vista=produccion", async p => {
  await abrirDe(p, "P-0585", /Registrar merma/);
  const campos = p.locator('[role="dialog"] input[type="number"], [role="dialog"] input[inputmode="numeric"]');
  const n = await campos.count(); let r = [];
  if (n >= 2) {
    await campos.nth(0).fill("-50"); await p.getByRole("button", { name: /Guardar/ }).first().click({ force: true }).catch(() => {}); await espera(p, 400); r.push(mermas(await log(p)).length);
    await campos.nth(0).fill(""); await campos.nth(1).fill("2.5"); await p.getByRole("button", { name: /Guardar/ }).first().click({ force: true }).catch(() => {}); await espera(p, 400); r.push(mermas(await log(p)).length);
  }
  ok("tab-52-merma-negativa-o-con-decimales", n >= 2 && r[0] === 0 && r[1] === 0, n < 2 ? "no encontré los dos campos (o no es un diálogo)" : `«-50» pliegos: ${r[0] ? "SE GUARDÓ" : "no se guarda"}; «2.5» piezas: ${r[1] ? "SE GUARDÓ" : "no se guarda"}`);
});
await caso("tab-53-merma-buena-se-guarda-una-vez", "vista=produccion", async p => {
  await abrirDe(p, "P-0585", /Registrar merma/);
  const campos = p.locator('[role="dialog"] input[type="number"], [role="dialog"] input[inputmode="numeric"]');
  if (await campos.count() >= 2) await campos.nth(0).fill("30");
  const motivo = p.locator('[role="dialog"] input:not([type="number"]):not([inputmode="numeric"])').first(); if (await motivo.count()) await motivo.fill("Registro corrido");
  const g = p.getByRole("button", { name: /Guardar/ }).first(); if (await g.count()) await g.dblclick(); await espera(p, 900);
  const m = mermas(await log(p));
  ok("tab-53-merma-buena-se-guarda-una-vez", m.length === 1 && /piezas=0 pliegos=30/.test(m[0]), `30 pliegos y doble clic en «Guardar»: ${m.length ? m.length + " vez/veces: «" + m[0] + "»" : "no se guardó"}`);
});
await caso("tab-54-maquila-dice-de-que-orden-y-pide-proveedor", "vista=produccion", async p => {
  await abrirDe(p, "P-0585", /Enviar a maquila/);
  const d = await dialogo(p);
  const enviar = p.locator('[role="dialog"]').getByRole("button", { name: /^Enviar/ }).first();
  const apagado = (await enviar.count()) ? await enviar.isDisabled() : null;
  const prov = p.locator('[role="dialog"] input').first(); if (await prov.count()) await prov.fill("MAKILA");
  if (await enviar.count()) { await enviar.click(); await espera(p, 700); }
  const l = await log(p);
  ok("tab-54-maquila-dice-de-que-orden-y-pide-proveedor", /P-0585/.test(d) && apagado === true && /maquila P-0585 a MAKILA/.test(l),
    `«Enviar a maquila» de P-0585: ${d ? (/P-0585/.test(d) ? "dice de qué orden es" : "NO dice de qué orden es") : "no es un diálogo"}; sin proveedor «Enviar» ${apagado === true ? "está apagado" : apagado === false ? "se ve vivo (y no hace nada)" : "no está"}; con «MAKILA» ${/maquila P-0585/.test(l) ? "la manda" : "no la manda"}`);
});
await caso("tab-55-merma-y-maquila-toman-el-foco", "vista=produccion", async p => {
  const r = [];
  for (const re of [/Registrar merma/, /Enviar a maquila/]) {
    await abrirDe(p, "P-0585", re);
    const dentro0 = await p.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));
    let fuera = 0; for (let i = 0; i < 12; i++) { await p.keyboard.press("Tab"); if (!(await p.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')))) fuera++; }
    r.push((dentro0 ? "foco adentro" : "foco FUERA") + (fuera ? ", Tab se sale " + fuera + "/12" : ", Tab no se sale"));
    // (se cierra con «Cancelar»: con el foco en un campo, la app ignora Esc a propósito)
    const cancelar = p.locator('[role="dialog"]').getByRole("button", { name: /Cancelar/ }).first();
    if (await cancelar.count()) await cancelar.click(); else await p.keyboard.press("Escape");
    await espera(p, 700);
  }
  ok("tab-55-merma-y-maquila-toman-el-foco", r.every(x => /^foco adentro, Tab no se sale$/.test(x)), `Merma: ${r[0]}; Maquila: ${r[1]}`);
});
// el contraste de un elemento contra su fondo de verdad (los fondos con transparencia se componen hasta uno opaco)
const contrastes = (p, cuales) => p.evaluate(cuales => {
  const nums = c => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const fondo = el => { const capas = []; for (let x = el; x; x = x.parentElement) { const v = nums(getComputedStyle(x).backgroundColor); if (v.length === 3 || (v.length === 4 && v[3] >= 0.999)) { capas.push([v[0], v[1], v[2], 1]); break; } if (v.length === 4 && v[3] > 0) capas.push(v); }
    let c = [255, 255, 255]; for (let i = capas.length - 1; i >= 0; i--) { const [r, g, b, a] = capas[i]; c = [r * a + c[0] * (1 - a), g * a + c[1] * (1 - a), b * a + c[2] * (1 - a)]; } return c; };
  const propio = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();
  return cuales.map(t => { const el = [...document.querySelectorAll("body *")].find(e => propio(e) === t && e.getClientRects().length); if (!el) return t + ": no está";
    const a = lum(nums(getComputedStyle(el).color)), b = lum(fondo(el)); return t + ": " + ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(1); });
}, cuales);
await caso("tab-56-contraste-del-tablero", "vista=produccion", async p => {
  const r = await contrastes(p, ["Activar", "Activa", "Empaque", "A Listas"]);
  const malos = r.filter(x => !/: (\d+\.\d)$/.test(x) || parseFloat(x.split(": ")[1]) < 4.5);
  ok("tab-56-contraste-del-tablero", malos.length === 0, r.join(" · "));
});
await caso("tab-57-contraste-fuera-de-servicio", "vista=produccion&caso=mantenimiento", async p => {
  const r = await p.evaluate(() => { const el = [...document.querySelectorAll("div")].find(d => /^Fuera de servicio/.test([...d.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim())); return el ? null : "no está"; });
  const c = await contrastes(p, ["Fuera de servicio — Rodillo dañado"]);
  ok("tab-57-contraste-fuera-de-servicio", !/no está/.test(c[0]) && parseFloat(c[0].split(": ")[1]) >= 4.5, c.join(" · "));
});
await caso("tab-58-ordenes-con-acento", "vista=produccion", async p => {
  // dos órdenes en maquila sin proveedor: «2 órdenes», con acento
  await p.evaluate(() => window.__cambiar("P-0580", { stage: "maquila_out" })); await espera(p, 400);
  const t = await texto(p);
  ok("tab-58-ordenes-con-acento", /2 órdenes/.test(t) && !/\bordenes\b/.test(t), `el seguimiento de maquila dice «${(t.match(/\d+ [oó]rdenes?/) || ["(nada)"])[0]}»`);
});

// vuelta 3 de v10.84.59, por donde no se diseñó
await caso("tab-59-merma-solo-con-piezas", "vista=produccion", async p => {
  await abrirDe(p, "P-0585", /Registrar merma/);
  await p.locator("#merma-piezas").fill("25"); await p.getByRole("button", { name: /Guardar/ }).first().click(); await espera(p, 700);
  const m = mermas(await log(p));
  ok("tab-59-merma-solo-con-piezas", m.length === 1 && /piezas=25 pliegos=0/.test(m[0]), `25 piezas y pliegos vacío: ${m[0] || "no se guardó"}`);
});
await caso("tab-60-merma-que-la-base-rechaza", "vista=produccion&falla=merma", async p => {
  await abrirDe(p, "P-0585", /Registrar merma/);
  await p.locator("#merma-pliegos").fill("12"); await p.locator("#merma-motivo").fill("Se corrió el registro");
  await p.getByRole("button", { name: /Guardar/ }).first().click(); await espera(p, 900);
  const sigue = await p.locator('[role="dialog"]').count(), pl = sigue ? await p.locator("#merma-pliegos").inputValue() : "", mot = sigue ? await p.locator("#merma-motivo").inputValue() : "";
  const vivo = sigue ? !(await p.getByRole("button", { name: /Guardar/ }).first().isDisabled()) : false;
  ok("tab-60-merma-que-la-base-rechaza", sigue === 1 && pl === "12" && /registro/.test(mot) && vivo, `la base no la acepta: la ventana ${sigue ? "sigue" : "SE CERRÓ"}${sigue ? " con «" + pl + "» y «" + mot + "»; «Guardar» " + (vivo ? "listo para reintentar" : "APAGADO") : ""}`);
});
await caso("tab-61-proveedor-de-puros-espacios", "vista=produccion", async p => {
  await abrirDe(p, "P-0585", /Enviar a maquila/);
  await p.locator('[role="dialog"] input').first().fill("   "); await espera(p, 200);
  const enviar = p.locator('[role="dialog"]').getByRole("button", { name: /^Enviar/ }).first();
  const apagado = await enviar.isDisabled(); await enviar.click({ force: true }).catch(() => {}); await espera(p, 500);
  const l = await log(p);
  // (el envío es «maquila P-0585 a …»; «accion:send_maquila P-0585» es abrir la ventana)
  ok("tab-61-proveedor-de-puros-espacios", apagado && !/maquila P-0585 a /.test(l), `proveedor «   »: «Enviar» ${apagado ? "apagado" : "VIVO"}; ${/maquila P-0585 a /.test(l) ? "LA MANDÓ" : "no la manda"}`);
});
await caso("tab-62-doble-clic-en-enviar-maquila", "vista=produccion", async p => {
  await abrirDe(p, "P-0585", /Enviar a maquila/);
  await p.locator('[role="dialog"] input').first().fill("MAKILA");
  await p.locator('[role="dialog"]').getByRole("button", { name: /^Enviar/ }).first().dblclick(); await espera(p, 900);
  const n = ((await log(p)).match(/maquila P-0585 a MAKILA/g) || []).length;
  ok("tab-62-doble-clic-en-enviar-maquila", n === 1, `doble clic en «Enviar»: la mandó ${n} vez/veces`);
});
await caso("tab-63-contraste-de-las-pastillas", "vista=produccion", async p => {
  const r = await contrastes(p, ["5 en producción", "1 en producción"]);
  const malos = r.filter(x => !/: \d+\.\d$/.test(x) || parseFloat(x.split(": ")[1]) < 4.5);
  ok("tab-63-contraste-de-las-pastillas", malos.length === 0, r.join(" · "));
});

// ── v10.84.60: el mismo paso con la misma red (P1 de la segunda revisión: arrastrar a Empaque escribía al instante, sin
//   «Deshacer», mientras el botón «Empaque» esperaba con «Deshacer») ──────────────────────────────────────────────────────
const tituloEmpaque = p => p.locator("div[style*='sticky'] span", { hasText: /^Empaque$/ }).first();
const drops = (l, pn) => (l.match(new RegExp("drop:" + pn + " → vm_manual", "g")) || []).length;
await caso("tab-64-arrastrar-a-empaque-espera-con-deshacer", "vista=produccion&deshacer_ms=1500", async p => {
  await ficha(p, "P-0591").dragTo(tituloEmpaque(p), { sourcePosition: { x: 20, y: 12 } }); await espera(p, 400);
  const l1 = await log(p), t = await textoFicha(p, "P-0591"), deshacer = await p.getByRole("button", { name: /Deshacer/ }).count();
  await espera(p, 1800); const l2 = await log(p);
  ok("tab-64-arrastrar-a-empaque-espera-con-deshacer", drops(l1, "P-0591") === 0 && deshacer > 0 && drops(l2, "P-0591") === 1,
    `arrastrar P-0591 a Empaque: ${drops(l1, "P-0591") ? "ESCRIBIÓ AL INSTANTE" : "espera"}${deshacer ? " con «Deshacer»" : " SIN «Deshacer»"}; al terminar la espera ${drops(l2, "P-0591") === 1 ? "pasa a Empaque" : "pasó " + drops(l2, "P-0591") + " veces"}`);
});
await caso("tab-65-arrastrar-a-empaque-y-deshacer", "vista=produccion&deshacer_ms=1500", async p => {
  await ficha(p, "P-0591").dragTo(tituloEmpaque(p), { sourcePosition: { x: 20, y: 12 } }); await espera(p, 700);
  const d = p.getByRole("button", { name: /Deshacer/ }).first(); if (await d.count()) await d.click();
  await espera(p, 2000);
  const l = await log(p), e = await etapa(p, "P-0591");
  ok("tab-65-arrastrar-a-empaque-y-deshacer", drops(l, "P-0591") === 0 && e === "in_production@off_pm74:0", `arrastrar a Empaque y «Deshacer»: ${drops(l, "P-0591") ? "PASÓ IGUAL" : "no pasa"}; P-0591 queda en ${e}`);
});
await caso("tab-66-arrastrar-de-listas-a-empaque", "vista=produccion&deshacer_ms=1500", async p => {
  // P-0603 regresó de maquila y está en Listas: puede ir directo a Empaque, con la misma espera, y la espera se ve en SU ficha
  await ficha(p, "P-0603").dragTo(tituloEmpaque(p), { sourcePosition: { x: 20, y: 12 } }); await espera(p, 400);
  const t = await textoFicha(p, "P-0603"), l1 = await log(p);
  await espera(p, 1800); const l2 = await log(p);
  ok("tab-66-arrastrar-de-listas-a-empaque", /Pasa a Empaque/.test(t) && drops(l1, "P-0603") === 0 && drops(l2, "P-0603") === 1,
    `P-0603 de Listas a Empaque: ${/Pasa a Empaque/.test(t) ? "su ficha dice «Pasa a Empaque…»" : drops(l1, "P-0603") ? "ESCRIBIÓ AL INSTANTE" : "no dice nada"}; ${drops(l2, "P-0603") === 1 ? "luego pasa" : "pasó " + drops(l2, "P-0603") + " veces"}`);
});

// ── v10.84.61: en Salidas, esperar la fecha de entrega no es estar estancada (Marcelo, 7-oct, P-0540: «10d estancada» con
//   entrega el 15-oct) ─────────────────────────────────────────────────────────────────────────────────────────────────────
const fichaDeOrden = (p, pn) => p.evaluate(pn => { const c = [...document.querySelectorAll('[role="button"][aria-label^="Orden "]')].find(x => x.getAttribute("aria-label").startsWith("Orden " + pn)); return c ? c.innerText.replace(/\s+/g, " ") : "(no está)"; }, pn);
const enSalidasDesde = (p, dias, entrega) => p.evaluate(([dias, entrega]) => { const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); };   // (la fecha local, no la de UTC)
  window.__cambiar("P-0580", { stage: "salidas", timeline: [{ action: "📦 Empaque → 📤 Salidas", date: new Date(Date.now() - dias * 86400000).toISOString(), to: "salidas" }], due_date: d(entrega) }); }, [dias, entrega]);
await caso("tab-73-salidas-esperando-su-fecha-no-esta-estancada", "vista=fichas&rol=karla", async p => {
  await enSalidasDesde(p, 14, 8); await espera(p, 500);   // dos semanas en Salidas, entrega dentro de 8 días
  const t = await fichaDeOrden(p, "P-0580");
  ok("tab-73-salidas-esperando-su-fecha-no-esta-estancada", !/estancada|sin avance/.test(t) && /P-0580/.test(t), `P-0580 en Salidas desde hace 2 semanas, entrega en 8 días: ${/estancada|sin avance/.test(t) ? "SALE «" + (t.match(/\d+[dh] (estancada|sin avance)/) || [""])[0] + "»" : "no sale estancada"}`);
});
await caso("tab-74-salidas-con-la-entrega-encima-si", "vista=fichas&rol=karla", async p => {
  await enSalidasDesde(p, 14, 0); await espera(p, 500);   // la entrega es HOY y sigue en Salidas
  const t = await fichaDeOrden(p, "P-0580");
  ok("tab-74-salidas-con-la-entrega-encima-si", /estancada/.test(t), `P-0580 en Salidas desde hace 2 semanas con la entrega HOY: ${/estancada/.test(t) ? "sale estancada" : "NO sale (se escondería lo que sí urge)"}`);
});

// ── v10.84.62: la planta de un vistazo (P1 de la segunda revisión: a 1366 la primera pantalla enseñaba 3 de 16 máquinas, y con
//   Listas llena ninguna; las libres ocupaban lo mismo que las cargadas) ────────────────────────────────────────────────────
const FRANJA = '[aria-label="Así va la planta"]';
// ¿se ve en la PRIMERA pantalla (sin bajar) el número de cada orden que está corriendo?
const corriendoALaVista = (p, pns) => p.evaluate(pns => { window.scrollTo(0, 0); const h = innerHeight;
  return pns.filter(pn => ![...document.querySelectorAll("body *")].some(e => { const t = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("");
    if (!t.includes(pn)) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= h; })); }, pns);
const CORRIENDO = ["P-0591", "P-0595", "P-0596", "P-0597"];   // PM74, PM52, la DocuColor (Digital empieza plegada) y la Polar 115
// cuántas de las órdenes que están en «Órdenes Listas» (según el banco: ready o recibidas de maquila, sin pausa) tienen su ficha en
//   pantalla (no depende de cómo se marque la sección: contra la versión anterior también mide)
const enListas = p => p.evaluate(() => { const ids = new Set(window.__ordenes().filter(o => (o.stage === "ready" || o.stage === "maquila_in") && !o.snooze_reason).map(o => o.id));
  return [...document.querySelectorAll("[draggable=true][data-ficha]")].filter(c => ids.has(c.getAttribute("data-ficha")) && c.getClientRects().length).length; });
// ¿la ficha de una orden (fuera de la franja) está entera en la pantalla?
const fichaALaVista = (p, pn) => p.evaluate(pn => { const c = [...document.querySelectorAll("[draggable=true]")].find(x => x.innerText.includes(pn) && !x.closest('[aria-label="Así va la planta"]'));
  if (!c) return "no está"; const b = c.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight ? "a la vista" : "fuera de la vista"; }, pn);
await caso("tab-67-la-planta-de-un-vistazo-a-1366", "vista=produccion", async p => {
  const faltan = await corriendoALaVista(p, CORRIENDO);
  ok("tab-67-la-planta-de-un-vistazo-a-1366", faltan.length === 0, faltan.length ? "sin bajar no se ve qué corre en: " + faltan.join(", ") : "sin bajar se ve qué corre en las 4 máquinas con trabajo");
});
await caso("tab-68-con-listas-llena-tambien", "vista=produccion&caso=lleno", async p => {
  const faltan = await corriendoALaVista(p, CORRIENDO);
  ok("tab-68-con-listas-llena-tambien", faltan.length === 0, faltan.length ? "con 18 en Listas, sin bajar no se ve qué corre en: " + faltan.join(", ") : "con 18 en Listas también se ve todo lo que corre");
});
await caso("tab-69-las-libres-no-ocupan-de-mas", "vista=produccion", async p => {
  // la GTO está libre junto a la PM74 cargada: su tarjeta mide lo que trae, no lo que mide la de al lado
  const h = await p.evaluate(() => { const el = [...document.querySelectorAll("span,div")].find(e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim() === "GTO 1 Color" && !e.closest('[aria-label="Así va la planta"]') && !e.closest("select"));
    if (!el) return -1; let x = el; while (x.parentElement && getComputedStyle(x.parentElement).display !== "grid") x = x.parentElement; return Math.round(x.getBoundingClientRect().height); });
  ok("tab-69-las-libres-no-ocupan-de-mas", h > 0 && h <= 170, `la GTO 1 Color (libre) mide ${h} px de alto`);
});
await caso("tab-70-listas-plegada", "vista=produccion&caso=lleno", async p => {
  const antes = await enListas(p);
  const ver = p.getByRole("button", { name: /Ver las \d+/ }).first(); const hay = await ver.count();
  if (hay) { await ver.click(); await espera(p, 400); }
  const despues = await enListas(p);
  ok("tab-70-listas-plegada", antes > 0 && antes <= 5 && hay > 0 && despues >= 18, `18 órdenes en Listas: se ven ${antes} ${hay ? "con «Ver las…»" : "SIN plegar"}; al abrirla, ${despues}`);
});
await caso("tab-71-la-franja-lleva-a-la-maquina", "vista=produccion", async p => {
  const r = p.locator(FRANJA).getByRole("button", { name: /Polar 115/ }).first(); const hay = await r.count();
  if (hay) { await r.click(); await espera(p, 900); }
  const vis = await fichaALaVista(p, "P-0597");
  ok("tab-71-la-franja-lleva-a-la-maquina", hay > 0 && vis === "a la vista", `tocar «Polar 115» en la franja: ${hay ? "P-0597 " + vis : "NO hay franja"}`);
});
await caso("tab-72-soltar-en-una-libre-de-la-franja", "vista=produccion", async p => {
  const libre = p.locator(FRANJA).getByText("GTO 1 Color", { exact: true }).first(); const hay = await libre.count();
  if (hay) { await ficha(p, "P-0600").dragTo(libre, { sourcePosition: { x: 20, y: 12 } }); await espera(p, 500); }
  const l = await log(p);
  ok("tab-72-soltar-en-una-libre-de-la-franja", hay > 0 && /drop:P-0600 → off_gto/.test(l), `soltar P-0600 en «GTO 1 Color» de la franja: ${hay ? (/drop:P-0600/.test(l) ? "la asigna" : "no la asigna") : "NO hay franja"}`);
});
// ── la franja, por donde no se diseñó ──
await caso("tab-75-franja-fuera-de-servicio-no-asigna-y-lo-dice", "vista=produccion&caso=mantenimiento", async p => {
  const fila = p.locator(FRANJA).getByRole("button", { name: /Printmaster 52/ }).first(); const hay = await fila.count();
  const dice = hay ? (await fila.innerText()).replace(/\s+/g, " ") : "";
  if (hay) { await ficha(p, "P-0600").dragTo(fila, { sourcePosition: { x: 20, y: 12 } }); await espera(p, 500); }
  const l = await log(p), asigna = /drop:P-0600/.test(l), avisa = /aviso\(error\): Printmaster 52 está fuera de servicio/.test(l);
  ok("tab-75-franja-fuera-de-servicio-no-asigna-y-lo-dice", hay > 0 && /Fuera de servicio/.test(dice) && /P-0595 montada/.test(dice) && !asigna && avisa,
    hay ? `la fila dice «${dice}»; soltar P-0600 ahí: ${asigna ? "LA ASIGNA" : avisa ? "no la asigna y lo dice" : "no la asigna y NO DICE NADA"}` : "NO hay fila de la Printmaster 52 en la franja");
});
await caso("tab-76-franja-abre-digital-plegada", "vista=produccion", async p => {
  const r = p.locator(FRANJA).getByRole("button", { name: /DocuColor 252/ }).first(); const hay = await r.count();
  if (hay) { await r.click(); await espera(p, 900); }
  const vis = await fichaALaVista(p, "P-0596");
  ok("tab-76-franja-abre-digital-plegada", hay > 0 && vis === "a la vista", `Digital empieza plegada; tocar «DocuColor 252» en la franja: ${hay ? "P-0596 " + vis : "NO hay franja"}`);
});
await caso("tab-77-franja-sigue-al-tiempo-real", "vista=produccion", async p => {
  // desde otra estación: P-0591 se va a Empaque y P-0593 sube a correr en la Printmaster 74
  await p.evaluate(() => { window.__cambiar("P-0591", { stage: "packaging", current_machine: "vm_manual", machine_queue_position: null });
    window.__cambiar("P-0593", { machine_queue_position: 0, machine_log: [{ machine: "off_pm74", started: new Date().toISOString() }] });
    window.__cambiar("P-0594", { machine_queue_position: 1 }); });
  await espera(p, 400);
  const fila = p.locator(FRANJA).getByRole("button", { name: /Printmaster 74/ }).first();
  const dice = (await fila.count()) ? (await fila.innerText()).replace(/\s+/g, " ") : "(no hay fila)";
  ok("tab-77-franja-sigue-al-tiempo-real", /P-0593/.test(dice) && !/P-0591/.test(dice) && /\+1 en la fila/.test(dice), `la fila de la Printmaster 74 dice «${dice}»`);
});
await caso("tab-78-soltar-en-una-ocupada-de-la-franja", "vista=produccion", async p => {
  const fila = p.locator(FRANJA).getByRole("button", { name: /Printmaster 74/ }).first(); const hay = await fila.count();
  if (hay) { await ficha(p, "P-0600").dragTo(fila, { sourcePosition: { x: 20, y: 12 } }); await espera(p, 500); }
  const l = await log(p);
  ok("tab-78-soltar-en-una-ocupada-de-la-franja", hay > 0 && /drop:P-0600 → off_pm74/.test(l), `soltar P-0600 en «Printmaster 74» de la franja: ${hay ? (/drop:P-0600 → off_pm74/.test(l) ? "la manda a su fila" : "no la manda") : "NO hay franja"}`);
});
await caso("tab-79-franja-con-el-teclado", "vista=produccion", async p => {
  const r = p.locator(FRANJA).getByRole("button", { name: /Polar 115/ }).first(); const hay = await r.count();
  if (hay) { await r.focus(); await p.keyboard.press("Enter"); await espera(p, 900); }
  const foco = await p.evaluate(() => document.activeElement?.getAttribute("data-maquina") || document.activeElement?.tagName);
  ok("tab-79-franja-con-el-teclado", hay > 0 && foco === "ac_polar115", `Enter en «Polar 115» de la franja: el foco queda en ${foco}`);
});
await caso("tab-80-listas-con-pocas-no-se-pliega", "vista=produccion", async p => {
  const n = await enListas(p), sobra = await p.getByRole("button", { name: /Ver las \d+|Ver menos/ }).count();
  ok("tab-80-listas-con-pocas-no-se-pliega", n === 4 && !sobra, `4 en Listas: se ven ${n}${sobra ? ", con un botón para plegar que sobra" : ""}`);
});
await caso("tab-81-buscar-una-de-las-plegadas", "vista=produccion&caso=lleno&buscar=P-0813", async p => {
  const r = await p.evaluate(() => [...document.querySelectorAll("[draggable=true]")].some(x => x.innerText.includes("P-0813") && x.getClientRects().length) ? "se ve" : "escondida");
  ok("tab-81-buscar-una-de-las-plegadas", r === "se ve", `buscar P-0813 (la última de 18 en Listas): ${r}`);
});
await caso("tab-82-ir-a-una-vencida-plegada", "vista=produccion&caso=lleno", async p => {
  await p.getByRole("button", { name: /vencida/ }).first().click(); await espera(p, 300);
  const item = p.locator('[aria-label="Órdenes vencidas"]').getByRole("button", { name: /P-0802/ }).first(); const hay = await item.count();
  if (hay) { await item.click(); await espera(p, 900); }
  const vis = await fichaALaVista(p, "P-0802");
  ok("tab-82-ir-a-una-vencida-plegada", hay > 0 && vis === "a la vista", hay ? `«ir a» P-0802 (la 5ª de Listas, vencida): ${vis}` : "P-0802 no está en la lista de vencidas");
});
await caso("tab-83-listas-abierta-se-recuerda", "vista=produccion&caso=lleno", async p => {
  const ver = p.getByRole("button", { name: /Ver las \d+/ }).first();
  if (await ver.count()) { await ver.click(); await espera(p, 300); }
  await p.evaluate(() => window.__vista("fichas")); await espera(p, 300);
  await p.evaluate(() => window.__vista("produccion")); await espera(p, 500);
  const alVolver = await enListas(p);
  const menos = p.getByRole("button", { name: /Ver menos/ }).first(); const hayMenos = await menos.count();
  if (hayMenos) { await menos.click(); await espera(p, 300); }
  const plegada = await enListas(p), foco = await p.evaluate(() => (document.activeElement?.innerText || "").replace(/\s+/g, " "));
  ok("tab-83-listas-abierta-se-recuerda", alVolver >= 18 && hayMenos > 0 && plegada === 4 && /Ver las/.test(foco),
    `abierta, al salir del tablero y volver se ven ${alVolver}; «Ver menos» ${hayMenos ? "la deja en " + plegada : "NO ESTÁ"}; el foco queda en «${foco.slice(0, 30)}»`);
});
// arrastrar una ficha hasta algo de la franja como lo hace una persona: hacia arriba, al borde (la página sube sola) y ahí se suelta.
//   Chrome manda «dragover» cada ~50 ms aunque el puntero esté quieto, y con eso sube la página; Playwright sólo lo manda al mover
//   el ratón: se imita con un pixel de ida y vuelta cada 50 ms, en el borde y sobre el destino (sin eso, tab-85 fallaba por la prueba)
const alaFranja = async (p, pn, destino) => {
  const quieto = async (x, y, n) => { for (let i = 0; i < n; i++) { await p.mouse.move(x + (i % 2), y); await espera(p, 50); } };
  const src = ficha(p, pn); await src.scrollIntoViewIfNeeded(); const b = await src.boundingBox();
  await p.mouse.move(b.x + 20, b.y + 12); await p.mouse.down();
  await p.mouse.move(b.x + 40, b.y + 30, { steps: 4 }); await p.mouse.move(b.x + 40, 40, { steps: 12 }); await quieto(b.x + 40, 40, 30);
  // 🔧 18-dic (tab-85 salió INESTABLE en el candado de la v10.84.222, de a 4: «no llegó»; sola, 5 de 5): con esperas fijas, bajo la carga del candado la
  //   franja podía seguir moviéndose cuando se medía el destino, o el banco anotar el drop después de los 500 ms. Ahora se mide hasta que su caja se queda
  //   quieta (hasta 2 s, sin soltar la orden) y, después de soltar, se espera a que el banco anote algo (hasta 2.5 s). tab-89, que pide que NO se mueva,
  //   espera lo mismo: así también ve un drop que llega tarde.
  let d = await destino.boundingBox();
  for (let i = 0; i < 20; i++) {
    await p.mouse.move(b.x + 40 + (i % 2), 40); await espera(p, 100);
    const d2 = await destino.boundingBox();
    if (d && d2 && Math.abs(d2.x - d.x) < 1 && Math.abs(d2.y - d.y) < 1) break;
    d = d2;
  }
  if (d) { await p.mouse.move(d.x + d.width / 2, d.y + d.height / 2, { steps: 8 }); await quieto(d.x + d.width / 2, d.y + d.height / 2, 4); }
  await p.mouse.up();
  for (let i = 0; i < 25 && !/drop:/.test(await log(p)); i++) await espera(p, 100);
  await espera(p, 200); return !!d;
};
await caso("tab-85-de-una-maquina-a-la-franja-arrastrando", "vista=produccion", async p => {
  // como lo haría Gerardo: la orden que corre en la PM52 (abajo de la pantalla) a una libre de la franja
  const llego = await alaFranja(p, "P-0595", p.locator(FRANJA).getByText("GTO 1 Color", { exact: true }).first());
  const l = await log(p);
  ok("tab-85-de-una-maquina-a-la-franja-arrastrando", /drop:P-0595 → off_gto/.test(l), `arrastrar P-0595 desde la PM52 hasta «GTO 1 Color» de la franja: ${/drop:P-0595/.test(l) ? (l.match(/drop:P-0595[^\n]*/) || [""])[0] : "no llegó" + (llego ? "" : " (la franja no se veía)")}`);
});
// ── la franja y Listas, vuelta 2: por donde no se diseñó ──
await caso("tab-86-listas-con-5-no-se-pliega-con-6-si", "vista=produccion", async p => {
  // 4 en Listas: a P-0604 se le quita la pausa (5) y luego P-0580 regresa de Salidas (6)
  await p.evaluate(() => window.__cambiar("P-0604", { snooze_reason: null, snooze_stage: null, snoozed_by: null, snooze_kind: null, snoozed_at: null })); await espera(p, 300);
  const con5 = await enListas(p), boton5 = await p.getByRole("button", { name: /Ver las \d+/ }).count();
  await p.evaluate(() => window.__cambiar("P-0580", { stage: "ready" })); await espera(p, 300);
  const con6 = await enListas(p), boton6 = await p.getByRole("button", { name: /Ver las 6/ }).count();
  ok("tab-86-listas-con-5-no-se-pliega-con-6-si", con5 === 5 && !boton5 && con6 === 4 && boton6 === 1,
    `con 5 en Listas se ven ${con5}${boton5 ? " y sobra «Ver las…»" : ""}; con 6 se ven ${con6} ${boton6 ? "con «Ver las 6»" : "SIN «Ver las 6»"}`);
});
const filasDeLaFranja = p => p.evaluate(() => { const f = document.querySelector('[aria-label="Así va la planta"]'); if (!f) return null;
  return { botones: [...f.querySelectorAll("button")].map(b => b.innerText.replace(/\s+/g, " ").trim()), dice: (f.innerText.replace(/\s+/g, " ").match(/\d+ trabajando[^A-Z]*/) || [""])[0].trim() }; });
await caso("tab-87-una-libre-que-arranca-sale-de-libres", "vista=produccion", async p => {
  await p.evaluate(() => window.__cambiar("P-0600", { stage: "in_production", current_machine: "off_gto", machine_queue_position: 0, machine_log: [{ machine: "off_gto", started: new Date().toISOString() }] })); await espera(p, 400);
  const r = await filasDeLaFranja(p), fila = r ? r.botones.find(x => /^GTO 1 Color ./.test(x)) || "" : "", libre = r ? r.botones.includes("GTO 1 Color") : false;
  ok("tab-87-una-libre-que-arranca-sale-de-libres", !!r && /P-0600/.test(fila) && !libre && /^5 trabajando · 11 libres$/.test(r.dice),
    r ? `la GTO arranca P-0600 (desde otra estación): su fila «${fila}»; ${libre ? "SIGUE en Libres" : "ya no está en Libres"}; «${r.dice}»` : "NO hay franja");
});
await caso("tab-88-tablero-vacio-sin-franja", "vista=produccion&caso=vacio", async p => {
  const hay = await p.locator(FRANJA).count(), t = await texto(p);
  ok("tab-88-tablero-vacio-sin-franja", !hay && /Tablero vacío/.test(t), `sin órdenes: ${hay ? "SALE la franja (sólo con libres)" : "sin franja"}; ${/Tablero vacío/.test(t) ? "dice «Tablero vacío»" : "NO dice que está vacío"}`);
});
await caso("tab-89-soltar-en-su-propia-maquina-de-la-franja", "vista=produccion", async p => {
  // P-0595 corre en la PM52 y se suelta en la fila de la PM52: no es un error ni un cambio (como soltarla en su propia tarjeta)
  await alaFranja(p, "P-0595", p.locator(FRANJA).getByRole("button", { name: /Printmaster 52/ }).first());
  const l = await log(p), e = await etapa(p, "P-0595");
  ok("tab-89-soltar-en-su-propia-maquina-de-la-franja", !/drop:P-0595/.test(l) && !/aviso\(error\)/.test(l) && e === "in_production@off_pm52:0",
    `soltar P-0595 en la fila de su propia máquina: ${/drop:P-0595/.test(l) ? "LA MUEVE" : "no la mueve"}; ${/aviso\(error\)/.test(l) ? "AVISA UN ERROR" : "sin aviso"}; queda ${e}`);
});
await caso("tab-90-fuera-de-servicio-y-libre-no-esta-en-libres", "vista=produccion&mant=off_gto", async p => {
  const r = await filasDeLaFranja(p), fila = r ? r.botones.find(x => /^GTO 1 Color ./.test(x)) || "" : "", libre = r ? r.botones.includes("GTO 1 Color") : false;
  const b = p.locator(FRANJA).getByRole("button", { name: /GTO 1 Color/ }).first();
  if (await b.count()) { await ficha(p, "P-0600").dragTo(b, { sourcePosition: { x: 20, y: 12 } }); await espera(p, 500); }
  const l = await log(p), asigna = /drop:P-0600/.test(l), avisa = /aviso\(error\): GTO 1 Color está fuera de servicio/.test(l);
  ok("tab-90-fuera-de-servicio-y-libre-no-esta-en-libres", !!r && /Fuera de servicio/.test(fila) && !libre && !asigna && avisa,
    r ? `la GTO en mantenimiento y sin trabajo: ${libre ? "SALE en Libres" : "fila «" + fila + "»"}; soltar P-0600 ahí: ${asigna ? "LA ASIGNA" : avisa ? "no la asigna y lo dice" : "no dice nada"}` : "NO hay franja");
});
// lo que la franja no puede cortar: el nombre de la máquina y el número de la orden (el cliente sí se recorta, con «…»)
const cortesFranja = p => p.evaluate(() => { const r = [];
  for (const b of document.querySelectorAll('[aria-label="Así va la planta"] button')) { const caja = b.getBoundingClientRect();
    if (b.scrollWidth > b.clientWidth + 1) r.push("«" + b.innerText.replace(/\s+/g, " ").slice(0, 34) + "» se sale");
    for (const s of b.querySelectorAll(":scope > span")) { const t = s.innerText.trim();
      if (s !== b.firstElementChild && !/^P-\d{4}$/.test(t)) continue; const q = s.getBoundingClientRect();
      if (s.scrollWidth > s.clientWidth + 1 || q.right > caja.right + 1) r.push(t + " cortado"); } }
  return r; });
for (const [an, al] of [[1366, 768], [1920, 1080], [768, 1024]])
  await caso("tab-84-la-franja-no-corta-a-" + an, "vista=produccion&caso=mantenimiento", async p => {
    const c = await cortesFranja(p), n = await p.locator(FRANJA + " button").count();
    ok("tab-84-la-franja-no-corta-a-" + an, n > 0 && c.length === 0, n ? (c.length ? c.join(" · ") : n + " renglones y libres, sin cortar nombres ni números") : "NO hay franja");
  }, { width: an, height: al });
// ── v10.84.63: las acciones de Empaque, dentro de la ficha y con palabras (P2 de la segunda revisión: tres íconos sueltos debajo
//   de cada ficha, a 8 px de la siguiente; el camión y el bote se leían «envío» y «borrar») ───────────────────────────────────
// (los botones del tablero miden 40 px de alto con un renglón: bs() trae minHeight 40; dos renglones pasan de 44)
// los botones visibles de la columna de Empaque (la que dice «Empaque» y tiene sus fichas), con su caja, su texto y su ficha
const empaque = (p, pn) => p.evaluate(pn => {
  const card = [...document.querySelectorAll("[draggable=true]")].find(x => x.innerText.includes(pn) && !x.closest('[aria-label="Así va la planta"]') && /Empaque/.test(x.parentElement?.parentElement?.parentElement?.innerText || ""));
  if (!card) return null; const c = card.getBoundingClientRect(); let col = card; for (let i = 0; i < 4 && col.parentElement; i++) col = col.parentElement;
  const botones = [...col.querySelectorAll("button")].filter(b => b.getClientRects().length).map(b => { const r = b.getBoundingClientRect();
    return { texto: b.innerText.replace(/\s+/g, " ").trim(), nombre: b.getAttribute("aria-label") || "", expandible: b.hasAttribute("aria-expanded"),
      dentro: r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1, alto: Math.round(r.height), suya: card.contains(b) || (r.top >= c.bottom - 1 && r.top <= c.bottom + 30) }; });
  return { card: { alto: Math.round(c.height) }, botones };
}, pn);
await caso("tab-91-a-salidas-con-palabra-dentro-de-la-ficha", "vista=produccion", async p => {
  const e = await empaque(p, "P-0585"); const b = e ? e.botones.find(x => /^A Salidas$/.test(x.texto)) : null;
  ok("tab-91-a-salidas-con-palabra-dentro-de-la-ficha", !!b && b.dentro, e ? (b ? `«A Salidas» ${b.dentro ? "dentro de la ficha de P-0585" : "FUERA de la ficha"}` : "no hay un botón que diga «A Salidas» (" + e.botones.filter(x => x.suya).map(x => x.texto || "[" + x.nombre + "]").join(", ") + ")") : "no encuentro P-0585 en Empaque");
});
await caso("tab-92-sin-iconos-sueltos-en-empaque", "vista=produccion", async p => {
  // en la ficha de P-0585, cada botón dice lo que hace con palabra (el «⋯» se vale: dice lo que guarda en su nombre y se abre)
  const e = await empaque(p, "P-0585"); const mudos = e ? e.botones.filter(x => x.suya && !x.texto && !x.expandible) : null;
  ok("tab-92-sin-iconos-sueltos-en-empaque", !!e && mudos.length === 0, e ? (mudos.length ? "botones sin palabra: " + mudos.map(x => "[" + x.nombre + "]").join(", ") : "todos con palabra") : "no encuentro P-0585 en Empaque");
});
await caso("tab-93-a-salidas-hace-salidas", "vista=produccion", async p => {
  const b = await botonDe(p, "P-0585", /^A Salidas/); if (b) { await b.click(); await espera(p, 400); }
  const l = await log(p), n = (l.match(/accion:advance P-0585 salidas/g) || []).length;
  const det = /accion:detail P-0585/.test(l);
  ok("tab-93-a-salidas-hace-salidas", !!b && n === 1 && !det, b ? `«A Salidas» de P-0585: ${n} pedido(s) de pasar a Salidas${det ? "; Y ADEMÁS abre el detalle" : ""}` : "no hay «A Salidas»");
});
await caso("tab-94-doble-clic-en-a-salidas", "vista=produccion", async p => {
  const b = await botonDe(p, "P-0585", /^A Salidas/); if (b) { await b.dblclick(); await espera(p, 600); }
  const l = await log(p), n = (l.match(/accion:advance P-0\d+ salidas/g) || []).length;
  ok("tab-94-doble-clic-en-a-salidas", !!b && n === 1, b ? `doble clic en «A Salidas»: ${n} pedido(s) a Salidas (${(l.match(/accion:advance P-0\d+ salidas/g) || []).join(", ")})` : "no hay «A Salidas»");
});
await caso("tab-95-mas-abre-maquila-y-merma-en-la-ficha", "vista=produccion", async p => {
  const mas = await botonDe(p, "P-0585", /^Más de P-0585/); if (mas) { await mas.click(); await espera(p, 300); }
  const e = await empaque(p, "P-0585"), maq = e?.botones.find(x => /^Enviar a maquila/.test(x.texto)), mer = e?.botones.find(x => /^Registrar merma/.test(x.texto));
  if (maq) { const b = await botonDe(p, "P-0585", /Enviar a maquila/); if (b) await b.click(); await espera(p, 400); }
  const l = await log(p);
  ok("tab-95-mas-abre-maquila-y-merma-en-la-ficha", !!mas && !!maq && maq.dentro && !!mer && mer.dentro && /accion:send_maquila P-0585/.test(l),
    mas ? `«⋯» de P-0585: ${maq ? "«Enviar a maquila» " + (maq.dentro ? "en la ficha" : "FUERA") : "sin maquila"} · ${mer ? "«Registrar merma» " + (mer.dentro ? "en la ficha" : "FUERA") : "sin merma"}; ${/accion:send_maquila P-0585/.test(l) ? "maquila abre su ventana" : "maquila NO hace nada"}` : "no hay «⋯» en la ficha de P-0585");
});
await caso("tab-96-esc-cierra-el-mas-y-regresa-el-foco", "vista=produccion", async p => {
  const mas = await botonDe(p, "P-0585", /^Más de P-0585/); if (mas) { await mas.click(); await espera(p, 300); }
  const abierto = !!(await p.getByRole("group", { name: "Más acciones de la orden" }).count());
  await p.keyboard.press("Escape"); await espera(p, 300);
  const cerrado = !(await p.getByRole("group", { name: "Más acciones de la orden" }).count());
  const foco = await p.evaluate(() => document.activeElement?.getAttribute("data-accion") || document.activeElement?.tagName);
  ok("tab-96-esc-cierra-el-mas-y-regresa-el-foco", !!mas && abierto && cerrado && foco === "mas", mas ? `«⋯» ${abierto ? "abre" : "NO abre"}; Esc ${cerrado ? "lo cierra" : "NO lo cierra"}; el foco queda en ${foco}` : "no hay «⋯»");
});
await caso("tab-97-clic-fuera-cierra-el-mas", "vista=produccion", async p => {
  const mas = await botonDe(p, "P-0585", /^Más de P-0585/); if (mas) { await mas.click(); await espera(p, 300); }
  await p.mouse.click(700, 20); await espera(p, 300);
  const sigue = await p.getByRole("group", { name: "Más acciones de la orden" }).count(), l = await log(p);
  ok("tab-97-clic-fuera-cierra-el-mas", !!mas && !sigue && !/accion:(send_maquila|waste) P-0585/.test(l), mas ? `clic fuera con «⋯» abierto: ${sigue ? "SIGUE abierto" : "se cierra"} sin hacer nada` : "no hay «⋯»");
});
for (const [an, al] of [[1366, 768], [1920, 1080]])
  await caso("tab-98-a-salidas-en-un-renglon-a-" + an, "vista=produccion", async p => {
    const e = await empaque(p, "P-0585"), b = e ? e.botones.find(x => /^A Salidas$/.test(x.texto)) : null;
    ok("tab-98-a-salidas-en-un-renglon-a-" + an, !!b && b.alto <= 44 && b.dentro, b ? `«A Salidas» mide ${b.alto} px de alto, ${b.dentro ? "dentro de la ficha" : "FUERA de la ficha"}` : "no hay «A Salidas»");
  }, { width: an, height: al });
await caso("tab-99-a-salidas-se-lee", "vista=produccion", async p => {
  const r = await contrastes(p, ["A Salidas"]); const v = parseFloat((r[0].split(": ")[1] || "0"));
  ok("tab-99-a-salidas-se-lee", v >= 4.5, r.join(" · "));
});
// ── Empaque, vuelta 2: por donde no se diseñó ──
const abiertos = p => p.getByRole("group", { name: "Más acciones de la orden" }).count();
await caso("tab-101-doble-clic-en-enviar-a-maquila", "vista=produccion", async p => {
  const mas = await botonDe(p, "P-0585", /^Más de P-0585/); if (mas) { await mas.click(); await espera(p, 300); }
  const b = await botonDe(p, "P-0585", /Enviar a maquila/); if (b) { await b.dblclick(); await espera(p, 600); }
  const l = await log(p), n = (l.match(/accion:send_maquila P-0\d+/g) || []).length, det = /accion:detail/.test(l);
  ok("tab-101-doble-clic-en-enviar-a-maquila", !!b && n === 1 && !det, b ? `doble clic en «Enviar a maquila»: ${n} ventana(s) de maquila${det ? "; Y ADEMÁS abre un detalle" : ""}` : "no hay «Enviar a maquila»");
});
await caso("tab-102-un-mas-abierto-a-la-vez", "vista=produccion", async p => {
  const a = await botonDe(p, "P-0585", /^Más de P-0585/); if (a) { await a.click(); await espera(p, 300); }
  const b = await botonDe(p, "P-0586", /^Más de P-0586/); if (b) { await b.click(); await espera(p, 300); }
  const n = await abiertos(p), suyo = await p.evaluate(() => { const g = document.querySelector('[role="group"][aria-label="Más acciones de la orden"]'); return g ? (g.closest("[draggable=true]")?.innerText.match(/P-\d{4}/) || [""])[0] : ""; });
  ok("tab-102-un-mas-abierto-a-la-vez", !!a && !!b && n === 1 && suyo === "P-0586", a && b ? `abrir el «⋯» de P-0585 y luego el de P-0586: ${n} abierto(s), el de ${suyo || "ninguna"}` : "faltan los «⋯»");
});
await caso("tab-103-la-mueven-con-el-mas-abierto", "vista=produccion", async p => {
  // otra estación la pasa a Salidas mientras el «⋯» está abierto: se va con su ficha, y Esc después no truena ni hace nada
  const mas = await botonDe(p, "P-0585", /^Más de P-0585/); if (mas) { await mas.click(); await espera(p, 300); }
  await p.evaluate(() => window.__cambiar("P-0585", { stage: "salidas", current_machine: null, machine_queue_position: null })); await espera(p, 400);
  const n = await abiertos(p); await p.keyboard.press("Escape"); await espera(p, 300);
  const l = await log(p);
  ok("tab-103-la-mueven-con-el-mas-abierto", !!mas && n === 0 && !/accion:(send_maquila|waste) P-0585/.test(l), mas ? `P-0585 se va a Salidas con el «⋯» abierto: ${n ? "el «⋯» SIGUE abierto" : "el «⋯» se va con ella"}; Esc después sin efectos` : "no hay «⋯»");
});
await caso("tab-104-merma-con-el-teclado", "vista=produccion", async p => {
  // el «⋯» abre con el foco en su primera opción; Tab a «Registrar merma» y Enter la abre
  const mas = await botonDe(p, "P-0585", /^Más de P-0585/); if (mas) { await mas.focus(); await p.keyboard.press("Enter"); await espera(p, 300); }
  const f1 = await p.evaluate(() => (document.activeElement?.innerText || "").split("\n")[0]);
  await p.keyboard.press("Tab"); await espera(p, 150);
  const f2 = await p.evaluate(() => (document.activeElement?.innerText || "").split("\n")[0]);
  await p.keyboard.press("Enter"); await espera(p, 500);
  const l = await log(p);
  ok("tab-104-merma-con-el-teclado", !!mas && /^Enviar a maquila/.test(f1) && /^Registrar merma/.test(f2) && /accion:waste P-0585/.test(l), mas ? `Enter en «⋯» → foco en «${f1}»; Tab → «${f2}»; Enter ${/accion:waste P-0585/.test(l) ? "abre la merma de P-0585" : "NO abre la merma"}` : "no hay «⋯»");
});
await caso("tab-100-la-activa-no-cambia", "vista=produccion", async p => {
  // la ficha de la que corre en cada máquina (la misma DragCard, sin pie) sigue sin botones adentro
  const n = await p.evaluate(() => { const c = [...document.querySelectorAll("[draggable=true]")].find(x => x.innerText.includes("P-0591") && !x.closest('[aria-label="Así va la planta"]')); return c ? c.querySelectorAll("button").length : -1; });
  ok("tab-100-la-activa-no-cambia", n === 0, `la ficha activa de P-0591 trae ${n} botón(es) adentro`);
});
// ── v10.84.64: el tablero sano en calma, y a 1920 y en tableta (P2 de la segunda revisión: color pleno en botones de rutina, la
//   llave a 2.6:1, el círculo negro sin explicar, «Disponible» a 3.3:1, la máquina fuera de servicio al 70% y su nombre a ~2.4:1,
//   el aviso de éxito a 3.05:1; a 1920, «▶ / Activar» partido en dos renglones; en tableta, botones de 21-27 px) ──────────────
// el contraste de cada texto (por su texto propio) DENTRO de una raíz, contra lo que tiene detrás
const contrastesEn = (p, raiz, textos) => p.evaluate(([raiz, textos]) => {
  const nums = c => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const fondo = el => { const capas = []; for (let x = el; x; x = x.parentElement) { const v = nums(getComputedStyle(x).backgroundColor); if (v.length === 3 || (v.length === 4 && v[3] >= 0.999)) { capas.push([v[0], v[1], v[2], 1]); break; } if (v.length === 4 && v[3] > 0) capas.push(v); }
    let c = [255, 255, 255]; for (let i = capas.length - 1; i >= 0; i--) { const [r, g, b, a] = capas[i]; c = [r * a + c[0] * (1 - a), g * a + c[1] * (1 - a), b * a + c[2] * (1 - a)]; } return c; };
  const opac = el => { let o = 1; for (let x = el; x; x = x.parentElement) o *= Number(getComputedStyle(x).opacity); return o; };
  const r = document.querySelector(raiz); if (!r) return textos.map(t => t + ": no está la raíz");
  const propio = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();
  return textos.map(t => { const el = t.startsWith("[") ? r.querySelector(t) : [...r.querySelectorAll("*")].find(e => propio(e).startsWith(t) && e.getClientRects().length); if (!el) return t + ": no está";
    const fg = nums(getComputedStyle(el).color), bg = fondo(el), o = opac(el), mix = fg.slice(0, 3).map((c, i) => c * o + bg[i] * (1 - o));
    const a = lum(mix), b = lum(bg); return t + ": " + ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(1); });
}, [raiz, textos]);
const valor = x => parseFloat((x.split(": ")[1] || "0"));
for (const [an, al] of [[1920, 1080], [1600, 900], [1366, 768]])
  await caso("tab-105-la-fila-no-se-parte-a-" + an, "vista=produccion", async p => {
    // una fila en una de Acabados (las tarjetas más angostas): P-0593 pasa a la Polar 115, 1ª en la fila
    await p.evaluate(() => window.__cambiar("P-0593", { current_machine: "ac_polar115", machine_queue_position: 1 })); await espera(p, 400);
    const r = await p.evaluate(() => [...document.querySelectorAll('[data-maquina] button')].filter(b => /^(Activar|A Listas)$/.test(b.innerText.trim()) && b.getClientRects().length)
      .map(b => { const rg = document.createRange(); rg.selectNodeContents(b); const cs = [...rg.getClientRects()].filter(x => x.width > 0 && x.height > 0).map(x => x.top + x.height / 2).sort((u, v) => u - v);
        let lineas = cs.length ? 1 : 0; for (let i = 1; i < cs.length; i++) if (cs[i] - cs[i - 1] > 8) lineas++;
        return { t: b.innerText.trim(), lineas, m: b.closest("[data-maquina]").getAttribute("data-maquina") }; }));
    const partidos = r.filter(x => x.lineas > 1);
    ok("tab-105-la-fila-no-se-parte-a-" + an, r.length >= 4 && partidos.length === 0, r.length ? (partidos.length ? partidos.length + " de " + r.length + " botones en dos renglones: " + partidos.slice(0, 4).map(x => x.t + "@" + x.m + " (" + x.lineas + " renglones)").join(", ") : r.length + " botones de la fila, cada uno en un renglón") : "no hay botones en las filas");
  }, { width: an, height: al });
await caso("tab-106-disponible-y-la-llave-se-leen", "vista=produccion", async p => {
  const r = await contrastesEn(p, '[data-maquina="off_gto"]', ["Disponible", '[aria-label="Poner máquina en mantenimiento"]']);
  ok("tab-106-disponible-y-la-llave-se-leen", valor(r[0]) >= 4.5 && valor(r[1]) >= 3, r.join(" · ") + " (texto 4.5, ícono 3)");
});
await caso("tab-107-fuera-de-servicio-se-lee", "vista=produccion&mant=off_gto", async p => {
  // la GTO fuera de servicio y sin trabajo: su nombre, «En mantenimiento» y «Fuera de servicio», sin opacidad que los apague
  const r = await contrastesEn(p, '[data-maquina="off_gto"]', ["GTO 1 Color", "En mantenimiento", "Fuera de servicio"]);
  ok("tab-107-fuera-de-servicio-se-lee", r.every(x => valor(x) >= 4.5), r.join(" · "));
});
await caso("tab-108-el-tablero-sano-en-calma", "vista=produccion", async p => {
  // ningún botón de rutina relleno de color en las máquinas ni en Empaque (lo relleno queda para las alarmas)
  const r = await p.evaluate(() => { const nums = c => (c.match(/[\d.]+/g) || []).map(Number);
    const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    return [...document.querySelectorAll("[data-maquina] button, [data-ficha] button")].filter(b => b.getClientRects().length).filter(b => { const v = nums(getComputedStyle(b).backgroundColor); return v.length >= 3 && (v.length === 3 || v[3] >= 0.9) && lum(v) < 0.4; }).map(b => b.innerText.trim() || b.getAttribute("aria-label")); });
  ok("tab-108-el-tablero-sano-en-calma", r.length === 0, r.length ? r.length + " botones rellenos: " + [...new Set(r)].join(", ") : "sin botones rellenos de color");
});
await caso("tab-109-cuantas-ordenes-con-palabra", "vista=produccion", async p => {
  const t = await p.locator('[data-maquina="off_pm74"]').innerText().catch(() => "");
  ok("tab-109-cuantas-ordenes-con-palabra", /3 órdenes/.test(t), `la tarjeta de la PM74 ${/3 órdenes/.test(t) ? "dice «3 órdenes»" : "NO dice cuántas órdenes trae con palabra («" + t.replace(/\s+/g, " ").slice(0, 50) + "…»)"}`);
});
await caso("tab-110-en-tableta-los-botones-chicos-crecen", "vista=produccion", async p => {
  const coarse = await p.evaluate(() => matchMedia("(pointer: coarse)").matches);
  const r = await p.evaluate(() => [...document.querySelectorAll('[data-maquina] button')].filter(b => b.getClientRects().length && (/^(Activar|A Listas)$/.test(b.innerText.trim()) || /mantenimiento/.test(b.getAttribute("aria-label") || "")))
    .map(b => ({ t: b.innerText.trim() || "llave", h: Math.round(b.getBoundingClientRect().height) })));
  const chicos = r.filter(x => x.h < 40);
  ok("tab-110-en-tableta-los-botones-chicos-crecen", coarse && r.length > 0 && chicos.length === 0, `pantalla táctil: ${coarse ? "sí" : "NO SE SIMULÓ"}; ${chicos.length ? chicos.length + " de " + r.length + " botones de menos de 40 px (" + [...new Set(chicos.map(x => x.t + " " + x.h + "px"))].slice(0, 4).join(", ") + ")" : r.length + " botones de 40 px o más"}`);
}, { width: 1024, height: 768 }, { hasTouch: true, isMobile: true });
for (const tipo of ["success", "error", "warning", "info"])
  await caso("tab-111-el-aviso-se-lee-" + tipo, "vista=produccion&aviso=" + tipo, async p => {
    const r = await p.evaluate(() => { const el = [...document.querySelectorAll("div")].find(d => d.style.position === "fixed" && d.style.bottom === "24px"); if (!el) return null;
      const nums = c => (c.match(/[\d.]+/g) || []).map(Number);
      const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const a = lum(nums(getComputedStyle(el).color)), b = lum(nums(getComputedStyle(el).backgroundColor)); return ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(1); });
    ok("tab-111-el-aviso-se-lee-" + tipo, r != null && parseFloat(r) >= 4.5, r == null ? "no salió el aviso" : `el aviso de ${tipo}: blanco sobre su color a ${r}:1`);
  });
for (const [an, al] of [[1920, 1080], [1600, 900], [1366, 768]])
  await caso("tab-112-el-folio-de-la-fila-entero-a-" + an, "vista=produccion", async p => {
    // con los botones de la fila sin partirse, el folio no puede quedar tapado ni recortado (lo enseñó la captura a 1920)
    await p.evaluate(() => window.__cambiar("P-0593", { current_machine: "ac_polar115", machine_queue_position: 1 })); await espera(p, 400);
    const r = await p.evaluate(() => { const malos = []; let n = 0;
      for (const chip of document.querySelectorAll("[data-maquina] [data-ficha] span")) { const t = chip.innerText.trim(); if (!/^#P-\d{4}$/.test(t) || !chip.getClientRects().length) continue; n++;
        const c = chip.getBoundingClientRect(), item = chip.closest("[data-ficha]");
        const tapa = [...item.querySelectorAll("button")].some(b => { const r = b.getBoundingClientRect(); return r.width && r.left < c.right - 1 && r.right > c.left + 1 && r.top < c.bottom - 1 && r.bottom > c.top + 1; });
        let recorte = chip.scrollWidth > chip.clientWidth + 1; for (let x = chip.parentElement; x && x !== item && !recorte; x = x.parentElement) { const b = x.getBoundingClientRect(); if (getComputedStyle(x).overflow !== "visible" && (c.right > b.right + 1 || c.left < b.left - 1)) recorte = true; }
        if (tapa || recorte) malos.push(t + (tapa ? " tapado por un botón" : " recortado")); }
      return { n, malos }; });
    ok("tab-112-el-folio-de-la-fila-entero-a-" + an, r.n >= 3 && r.malos.length === 0, r.malos.length ? r.malos.join(", ") : r.n + " folios en las filas, enteros");
  }, { width: an, height: al });
// ── calma y contraste, vuelta 2 ──
await caso("tab-113-fuera-de-servicio-con-trabajo-se-lee", "vista=produccion&caso=mantenimiento", async p => {
  // la PM52 fuera de servicio CON trabajo montado: su nombre, «En mantenimiento» y la palomita para quitarlo
  const r = await contrastesEn(p, '[data-maquina="off_pm52"]', ["Printmaster 52", "En mantenimiento", '[aria-label="Quitar mantenimiento de la máquina"]']);
  ok("tab-113-fuera-de-servicio-con-trabajo-se-lee", valor(r[0]) >= 4.5 && valor(r[1]) >= 4.5 && valor(r[2]) >= 3, r.join(" · ") + " (texto 4.5, ícono 3)");
});
await caso("tab-114-una-orden-en-singular", "vista=produccion", async p => {
  const t = await p.locator('[data-maquina="ac_polar115"]').innerText().catch(() => "");
  ok("tab-114-una-orden-en-singular", /\b1 orden\b/.test(t) && !/1 órdenes/.test(t), `la Polar 115 (una orden) dice «${(t.match(/\d+ (orden|órdenes)\b/) || ["nada"])[0]}»`);
});
for (const [an, al] of [[1920, 1080], [1600, 900], [1366, 768]])
  await caso("tab-115-los-botones-de-la-fila-enteros-a-" + an, "vista=produccion", async p => {
    // los botones de cada orden en la fila, enteros: ni recortados por la tarjeta (la fila esconde lo que se sale) ni fuera de su
    //   orden (lo enseñó un sabotaje: con el folio sin encogerse y sin renglón propio, «A Listas» se salía por la derecha)
    await p.evaluate(() => window.__cambiar("P-0593", { current_machine: "ac_polar115", machine_queue_position: 1 })); await espera(p, 400);
    const r = await p.evaluate(() => { const malos = []; let n = 0;
      for (const item of document.querySelectorAll("[data-maquina] [data-ficha]")) { const i = item.getBoundingClientRect();
        for (const b of item.querySelectorAll("button")) { if (!b.getClientRects().length) continue; n++; const c = b.getBoundingClientRect();
          let fuera = c.right > i.right + 1 || c.left < i.left - 1;
          for (let x = b.parentElement; x && !fuera; x = x.parentElement) { const s = getComputedStyle(x); if (s.overflowX !== "visible" || s.overflow !== "visible") { const k = x.getBoundingClientRect(); if (c.right > k.right + 1 || c.left < k.left - 1) fuera = true; } if (x.hasAttribute("data-maquina")) break; }
          if (fuera) malos.push(b.innerText.trim() + "@" + ((item.innerText.match(/P-\d{4}/) || [""])[0])); } }
      return { n, malos }; });
    ok("tab-115-los-botones-de-la-fila-enteros-a-" + an, r.n >= 6 && r.malos.length === 0, r.malos.length ? "recortados o fuera de su orden: " + r.malos.join(", ") : r.n + " botones en las fichas de las máquinas, enteros");
  }, { width: an, height: al });
// ── v10.84.65: el tablero no dice «vacío» cuando no sabe (P1 de la tercera revisión: «Tablero vacío · 0 trabajando · 15 libres» de 1
//   a 2 s al entrar, y siempre que la lectura fallaba) ────────────────────────────────────────────────────────────────────────
const loQueDice = p => p.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
await caso("tab-116-leyendo-no-dice-vacio", "vista=produccion&lectura=cargando", async p => {
  const t = await loQueDice(p), malo = ["Tablero vacío", "Así va la planta", "Disponible", "libres", "trabajando"].filter(x => t.includes(x));
  ok("tab-116-leyendo-no-dice-vacio", /Leyendo el tablero/.test(t) && malo.length === 0, `mientras lee: ${/Leyendo el tablero/.test(t) ? "dice «Leyendo el tablero…»" : "NO dice que está leyendo"}${malo.length ? "; y dice " + malo.map(x => "«" + x + "»").join(", ") : ""}`);
});
await caso("tab-117-sin-lectura-buena-lo-dice", "vista=produccion&lectura=fallo", async p => {
  const t = await loQueDice(p), malo = ["Tablero vacío", "Así va la planta", "Disponible", "libres", "trabajando"].filter(x => t.includes(x));
  ok("tab-117-sin-lectura-buena-lo-dice", /No se pudo leer el tablero/.test(t) && malo.length === 0, `la primera lectura falló: ${/No se pudo leer el tablero/.test(t) ? "lo dice" : "NO lo dice"}${malo.length ? "; y dice " + malo.map(x => "«" + x + "»").join(", ") : ""}`);
});
await caso("tab-118-vacio-de-verdad-si-lo-dice", "vista=produccion&caso=vacio", async p => {
  const t = await loQueDice(p);
  ok("tab-118-vacio-de-verdad-si-lo-dice", /Tablero vacío/.test(t) && !/Leyendo el tablero/.test(t), `sin órdenes, con la lectura buena: ${/Tablero vacío/.test(t) ? "dice «Tablero vacío»" : "NO lo dice"}`);
});
// v10.84.74 (las puertas de cancelar, lo que abre la ventana): el «⋯» de la ficha decía «Cancelar con nota de crédito» (PrintFlow no
//   emite ninguna) y sus opciones de peligro iban en el rojo y el ámbar de semáforo como TEXTO (4.3:1 y 2.6:1); el del detalle ya iba en
//   tinta. Como Dirección, todas sus opciones pasan AA (4.5:1).
await caso("tab-119-el-mas-de-la-ficha-en-tinta", "vista=fichas&rol=admin", async p => {
  const mas = p.locator('button[title="Más acciones"]').first(); const hay = (await mas.count()) === 1;
  if (hay) { await mas.click(); await espera(p, 300); }
  const malos = await p.evaluate(() => {
    const rgb = c => (c.match(/[\d.]+/g) || []).map(Number);
    const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const fondo = el => { for (let n = el; n; n = n.parentElement) { const c = rgb(getComputedStyle(n).backgroundColor); if (c.length >= 3 && (c[3] === undefined || c[3] > 0.6)) return c; } return [255, 255, 255]; };
    return [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map(el => { const a = lum(rgb(getComputedStyle(el).color)), b = lum(fondo(el));
      return [el.textContent.trim(), (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)]; }).filter(([, r]) => r < 4.5).map(([t, r]) => t.slice(0, 30) + " " + r.toFixed(1) + ":1");
  });
  const nombres = await p.locator('[role="menu"] [role="menuitem"]').allTextContents();
  ok("tab-119-el-mas-de-la-ficha-en-tinta", hay && nombres.length > 0 && malos.length === 0 && !nombres.some(x => /nota de cr[eé]dito/i.test(x)),
    hay ? `${nombres.length} opciones · bajo AA: ${malos.join(" · ") || "ninguna"}` : "no hay «⋯» en la ficha");
});

// v10.84.87 — la ficha suelta (la de «Mis Pendientes»): el doble clic movía otra orden o la misma dos veces (critique de «Mis
//   Pendientes», su P0, medido en vivo: P-0633 → P-0632). Aquí, al pasar a Empaque, la misma ficha pone «Enviar a Salidas» bajo el cursor.
await caso("tab-120-ficha-doble-clic-una-sola-accion", "vista=fichas&rol=produccion", async p => {
  const b = await botonDe(p, "P-0595", /Empaque/);
  await b.dblclick(); await espera(p, 1200);
  const acciones = (await log(p)).match(/accion:[a-z_]+ P-\d+[^\n]*/g) || [];
  ok("tab-120-ficha-doble-clic-una-sola-accion", acciones.length === 1 && /accion:advance P-0595 packaging/.test(acciones[0]),
    `doble clic en «Empaque» de la ficha de P-0595: ${acciones.length} acción(es) [${acciones.join(" | ")}] (debe ser una: el segundo clic no llega a nada)`);
});

// v10.84.87 — vuelta 2: lo mismo con el teclado. Enter dos veces seguidas en «Empaque» de la ficha: el foco se queda en el botón, que
//   ahora dice «Enviar a Salidas» (o «Regresar»); el escudo es para el mouse.
await caso("tab-121-ficha-doble-enter-una-sola-accion", "vista=fichas&rol=produccion", async p => {
  const b = await botonDe(p, "P-0595", /Empaque/);
  await b.focus(); await p.keyboard.press("Enter"); await p.keyboard.press("Enter"); await espera(p, 1200);
  const acciones = (await log(p)).match(/accion:[a-z_]+ P-\d+[^\n]*/g) || [];
  ok("tab-121-ficha-doble-enter-una-sola-accion", acciones.length === 1 && /accion:advance P-0595 packaging/.test(acciones[0]),
    `Enter dos veces en «Empaque» de la ficha de P-0595: ${acciones.length} acción(es) [${acciones.join(" | ")}] (debe ser una)`);
});

// ── v10.84.94 — Germán manda a CTP y a la Procesadora SIN ARRASTRAR (la critique de «Mis Pendientes»: mandar a CTP era sólo arrastrar,
//   sin teclado ni tableta; en 30 días Germán arrastró 114 órdenes, 55 a CTP y 59 a la Procesadora). Lo que DEBE pasar: en su tablero, la
//   orden que espera trae «A CTP», la que está en CTP «A Procesadora» y la de la Procesadora «Placas Listas» (ya estaba); en su ficha
//   (Mis Pendientes), lo mismo en lugar de «Arrastra… en el Tablero». Un clic, una acción: también con doble clic y con Enter; y con la
//   máquina en mantenimiento, el botón apagado diciendo por qué. Vuelta 1: escritas antes del cambio ──
const fichaPn = (p, pn) => p.locator('[role="button"][aria-label^="Orden ' + pn + '"]').first();
const envios = l => l.match(/drop:[^\n]*/g) || [];
await caso("tab-122-german-a-ctp-sin-arrastrar", "vista=german&rol=german", async p => {
  const b = p.locator("[draggable=true]", { hasText: "P-0599" }).getByRole("button", { name: /^A CTP/ });
  const hay = await b.count();
  if (hay) { await b.first().click(); await espera(p, 500); }
  const l = await log(p);
  ok("tab-122-german-a-ctp-sin-arrastrar", hay === 1 && envios(l).length === 1 && /drop:P-0599 → pp_ctp/.test(l) && !/accion:detail/.test(l),
    `P-0599 esperando CTP: ${hay ? "trae «A CTP»" : "NO trae «A CTP» (sólo se arrastra)"}; el registro: ${l.trim().split("\n").slice(-2).join(" | ") || "(nada)"}`);
});
await caso("tab-123-german-a-procesadora-sin-arrastrar", "vista=german&rol=german", async p => {
  const b = p.getByRole("button", { name: /^A Procesadora/ });
  const n = await b.count();
  if (n) { await b.first().click(); await espera(p, 500); }
  const l = await log(p);
  ok("tab-123-german-a-procesadora-sin-arrastrar", n === 1 && envios(l).length === 1 && /drop:P-0610 → pp_proc/.test(l) && !/accion:detail/.test(l),
    `P-0610 en CTP: ${n ? "trae «A Procesadora»" : "NO trae «A Procesadora»"}; el registro: ${l.trim().split("\n").slice(-2).join(" | ") || "(nada)"}`);
});
await caso("tab-124-german-con-el-teclado", "vista=german&rol=german", async p => {
  const b = p.getByRole("button", { name: /^A CTP/ }).first();
  const hay = await b.count();
  if (hay) { await b.focus(); await p.keyboard.press("Enter"); await espera(p, 500); }
  const l = await log(p);
  ok("tab-124-german-con-el-teclado", hay > 0 && envios(l).length === 1 && /drop:P-0599 → pp_ctp/.test(l), `con el teclado (foco y Enter): ${envios(l).join(" | ") || "nada"}`);
});
await caso("tab-125-german-doble-clic-una-sola", "vista=german&rol=german&caso=ctp2", async p => {
  const b = p.getByRole("button", { name: /^A CTP/ }).first();
  const hay = await b.count();
  if (hay) { await b.dblclick(); await espera(p, 900); }
  const l = await log(p);
  ok("tab-125-german-doble-clic-una-sola", hay > 0 && envios(l).length === 1, `doble clic en «A CTP» con dos esperando: ${envios(l).length} envíos (${envios(l).join(" | ") || "ninguno"})`);
});
await caso("tab-126-german-ctp-en-mantenimiento", "vista=german&rol=german&mant=pp_ctp", async p => {
  const b = p.getByRole("button", { name: /^A CTP/ }).first();
  const hay = await b.count();
  const apagado = hay ? await b.isDisabled() : false;
  const porque = hay ? ((await b.getAttribute("title")) || "") : "";
  if (hay) await b.click({ force: true, timeout: 1500 }).catch(() => {});
  await espera(p, 400);
  const l = await log(p);
  ok("tab-126-german-ctp-en-mantenimiento", hay > 0 && apagado && /mantenimiento/i.test(porque) && envios(l).length === 0,
    `CTP en mantenimiento: «A CTP» ${hay ? (apagado ? "apagado" : "PRENDIDO") : "no está"} («${porque}»); envíos: ${envios(l).length}`);
});
for (const [n, pn, re, accion] of [["tab-127-german-ficha-a-ctp", "P-0599", /^A CTP/, /accion:asignar_maquina P-0599 pp_ctp/],
  ["tab-128-german-ficha-a-procesadora", "P-0610", /^A Procesadora/, /accion:asignar_maquina P-0610 pp_proc/],
  ["tab-129-german-ficha-placas-listas", "P-0611", /^Placas Listas/, /accion:advance P-0611 placas_listas/]]) {
  await caso(n, "vista=fichas&rol=german", async p => {
    const f = fichaPn(p, pn);
    const t = ((await f.innerText().catch(() => "")) || "").replace(/\s+/g, " ");
    const b = f.getByRole("button", { name: re });
    const hay = await b.count();
    if (hay) { await b.first().click(); await espera(p, 400); }
    const l = await log(p);
    ok(n, hay === 1 && accion.test(l) && !/Arrastra/.test(t) && !/accion:detail/.test(l),
      `la ficha de ${pn} (Germán): ${hay ? "trae «" + re.source.replace(/[\^\\]/g, "") + "»" : "NO trae el botón"}${/Arrastra/.test(t) ? "; dice «" + (t.match(/Arrastra[^.]*/) || [""])[0].slice(0, 70) + "»" : ""}; el registro: ${l.trim().split("\n").slice(-1)[0] || "(nada)"}`);
  });
}
await caso("tab-130-admin-ficha-a-ctp", "vista=fichas&rol=admin", async p => {
  const t1 = ((await fichaPn(p, "P-0599").innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  const t2 = ((await fichaPn(p, "P-0610").innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  ok("tab-130-admin-ficha-a-ctp", /A CTP/.test(t1) && /A Procesadora/.test(t2) && !/Arrastra/.test(t1 + t2),
    `admin: P-0599 ${/A CTP/.test(t1) ? "trae «A CTP»" : "NO trae «A CTP»"}, P-0610 ${/A Procesadora/.test(t2) ? "trae «A Procesadora»" : "NO trae «A Procesadora»"}${/Arrastra/.test(t1 + t2) ? "; todavía dice «Arrastra…»" : ""}`);
});

// vuelta 3 (por donde no se diseñó): con el dedo, en la tableta (la critique: «sin teclado ni tableta»), y a 1920
await caso("tab-137-german-a-ctp-con-el-dedo", "vista=german&rol=german", async p => {
  const b = p.getByRole("button", { name: /^A CTP/ }).first();
  const hay = await b.count();
  if (hay) { await b.tap(); await espera(p, 600); }
  const l = await log(p);
  ok("tab-137-german-a-ctp-con-el-dedo", hay > 0 && envios(l).length === 1 && /drop:P-0599 → pp_ctp/.test(l), `en la tableta, un toque en «A CTP»: ${envios(l).join(" | ") || "nada"}`);
}, { width: 1024, height: 768 }, { hasTouch: true, isMobile: true });
await caso("tab-138-german-a-1920", "vista=german&rol=german", async p => {
  const d = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  const vis = await p.getByRole("button", { name: /^A CTP/ }).first().isVisible().catch(() => false), vis2 = await p.getByRole("button", { name: /^A Procesadora/ }).first().isVisible().catch(() => false);
  ok("tab-138-german-a-1920", d.sw <= d.cw + 1 && vis && vis2, `a 1920: ancho ${d.sw} contra ${d.cw}; «A CTP» ${vis ? "a la vista" : "NO se ve"}, «A Procesadora» ${vis2 ? "a la vista" : "NO se ve"}`);
}, { width: 1920, height: 1080 });

// ── v10.84.94 — los botones de la ficha: UNA acción rellena en su tinta (pasa AA) y las demás teñidas, como el detalle desde v10.84.46;
//   «Regresar» al «⋯» de la ficha (la critique: «Asignar Folio y Entregar» 3.05:1, «Enviar a Maquila» 2.85, «Recibimos el Trabajo»
//   2.54; del 24 al 45 % de los textos bajo AA según el rol, y «Regresar» iba primero en varias). Vuelta 1 ──
// los botones de etapa de cada ficha (fuera del grupo «Acciones de la orden»): su texto, si van rellenos (fondo oscuro) y su contraste
const botonesDeEtapa = p => p.evaluate(() => {
  const nums = c => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const fondo = el => { const capas = []; for (let x = el; x; x = x.parentElement) { const v = nums(getComputedStyle(x).backgroundColor); if (v.length === 3 || (v.length === 4 && v[3] >= 0.999)) { capas.push([v[0], v[1], v[2], 1]); break; } if (v.length === 4 && v[3] > 0) capas.push(v); }
    let c = [255, 255, 255]; for (let i = capas.length - 1; i >= 0; i--) { const [r, g, b, a] = capas[i]; c = [r * a + c[0] * (1 - a), g * a + c[1] * (1 - a), b * a + c[2] * (1 - a)]; } return c; };
  return [...document.querySelectorAll('[role="button"][aria-label^="Orden "]')].map(f => {
    const pn = f.getAttribute("aria-label").split(",")[0].replace("Orden ", "");
    // la fila de los botones de etapa: los hijos directos de la fila de acciones (la que trae el grupo «Acciones de la orden»)
    const fila = f.querySelector('[role="group"][aria-label="Acciones de la orden"]')?.parentElement;
    const bots = (fila ? [...fila.children] : []).filter(b => b.tagName === "BUTTON" && b.offsetParent && b.textContent.trim() && !b.disabled)
      .map(b => { const bg = fondo(b), lb = lum(bg), lt = lum(nums(getComputedStyle(b).color)); return { t: b.textContent.trim().slice(0, 30), relleno: lb < 0.4, cr: +((Math.max(lb, lt) + 0.05) / (Math.min(lb, lt) + 0.05)).toFixed(2) }; });
    return { pn, bots };
  }).filter(x => x.bots.length);
});
for (const rol of ["produccion", "karla", "german", "admin"]) {
  await caso("tab-131-ficha-una-rellena-y-aa-" + rol, "vista=fichas&rol=" + rol, async p => {
    const fs = await botonesDeEtapa(p);
    const variasRellenas = fs.filter(f => f.bots.filter(b => b.relleno).length > 1).map(f => f.pn + ": " + f.bots.filter(b => b.relleno).map(b => b.t).join(" + "));
    const bajoAA = fs.flatMap(f => f.bots.filter(b => b.cr < 4.5).map(b => f.pn + " «" + b.t + "» " + b.cr + ":1"));
    ok("tab-131-ficha-una-rellena-y-aa-" + rol, fs.length > 0 && variasRellenas.length === 0 && bajoAA.length === 0,
      `${rol}, ${fs.length} fichas con botones: ${variasRellenas.length ? "con VARIAS rellenas: " + variasRellenas.slice(0, 3).join(" · ") : "una rellena a lo más"}; ${bajoAA.length ? "bajo AA: " + bajoAA.slice(0, 4).join(" · ") : "todos ≥ 4.5:1"}`);
  });
}
// el botón de la merma (Gerardo, en máquina): tiene nombre para el lector de pantalla, va teñido y se lee (antes: naranja relleno, «+»
//   blanco de 9 px, sin nombre)
await caso("tab-136-ficha-merma-con-nombre-y-legible", "vista=fichas&rol=produccion", async p => {
  // (desde v10.84.157 la merma va en el «⋯» de la ficha, como en el tablero desde v10.84.63: 0 mermas en 60 días y el bote se leía «borrar»;
  //   la prueba sigue pidiendo lo mismo: que tenga nombre, se lea y no vaya rellena)
  await fichaPn(p, "P-0591").getByRole("button", { name: "Más acciones" }).click().catch(() => {}); await espera(p, 300);
  const b = p.getByRole("menuitem", { name: "Registrar merma" });
  const hay = await b.count();
  const m = hay ? await b.first().evaluate(e => { const nums = c => (c.match(/[\d.]+/g) || []).map(Number);
    const lum = ([r, g, bb]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bb); };
    let capas = []; for (let x = e; x; x = x.parentElement) { const v = nums(getComputedStyle(x).backgroundColor); if (v.length === 3 || (v.length === 4 && v[3] >= 0.999)) { capas.push([v[0], v[1], v[2], 1]); break; } if (v.length === 4 && v[3] > 0) capas.push(v); }
    let c = [255, 255, 255]; for (let i = capas.length - 1; i >= 0; i--) { const [r, g, bb, a] = capas[i]; c = [r * a + c[0] * (1 - a), g * a + c[1] * (1 - a), bb * a + c[2] * (1 - a)]; }
    const lb = lum(c), lt = lum(nums(getComputedStyle(e).color));
    return { cr: +((Math.max(lb, lt) + 0.05) / (Math.min(lb, lt) + 0.05)).toFixed(2), px: parseFloat(getComputedStyle(e).fontSize), relleno: lb < 0.4 }; }) : null;
  ok("tab-136-ficha-merma-con-nombre-y-legible", hay === 1 && m.cr >= 4.5 && m.px >= 11 && !m.relleno,
    hay ? `«Registrar merma»: contraste ${m.cr}:1, letra de ${m.px} px, ${m.relleno ? "RELLENO" : "teñido"}` : "el botón de la merma no tiene nombre («Registrar merma») para el lector de pantalla");
});
// la maquila sin precio ni costo: «Recibimos el Trabajo» apagado y gris, con su porqué; no relleno como si fuera LA acción
await caso("tab-134-ficha-maquila-incompleta-apagada", "vista=fichas&rol=secretaria", async p => {
  await p.evaluate(() => window.__cambiar("P-0603", { stage: "maq_in_progress", order_type: "maquila", maq_price: 0, maq_cost: 0 })); await espera(p, 500);
  const f = fichaPn(p, "P-0603");
  const b = f.getByRole("button", { name: /Recibimos el Trabajo/ });
  const hay = await b.count();
  const apagado = hay ? await b.first().isDisabled() : false;
  const fondo = hay ? await b.first().evaluate(e => getComputedStyle(e).backgroundColor) : "";
  const oscuro = (() => { const v = (fondo.match(/[\d.]+/g) || []).map(Number); if (v.length < 3) return false; const l = (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]) / 255; return (v.length < 4 || v[3] > 0.5) && l < 0.6; })();
  const t = ((await f.innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  ok("tab-134-ficha-maquila-incompleta-apagada", hay === 1 && apagado && !oscuro && /Falta el precio al cliente y el costo del proveedor/.test(t),
    `P-0603 sin precio ni costo: «Recibimos el Trabajo» ${hay ? (apagado ? "apagado" : "PRENDIDO") : "no está"}, ${oscuro ? "RELLENO (" + fondo + ")" : "gris"}; ${/Falta el precio/.test(t) ? "dice qué falta" : "NO dice qué falta"}`);
});
for (const [n, rol, pn] of [["tab-132-regresar-en-el-menu-produccion", "produccion", "P-0591"], ["tab-133-regresar-en-el-menu-german", "german", "P-0610"]]) {
  await caso(n, "vista=fichas&rol=" + rol, async p => {
    const f = fichaPn(p, pn);
    const enFila = await f.getByRole("button", { name: /^Regresar$/ }).count();
    await f.getByRole("button", { name: "Más acciones" }).click().catch(() => {}); await espera(p, 300);
    const item = p.getByRole("menuitem", { name: /Regresar a etapa anterior/ });
    const hay = await item.count();
    if (hay) { await item.first().click(); await espera(p, 400); }
    const l = await log(p);
    ok(n, enFila === 0 && hay === 1 && new RegExp("accion:revert " + pn).test(l),
      `${pn} (${rol}): «Regresar» ${enFila ? "SIGUE en la fila de botones" : "fuera de la fila"}; en «⋯» ${hay ? "está" : "NO está"}; el registro: ${l.trim().split("\n").slice(-1)[0] || "(nada)"}`);
  });
}

// ── v10.84.95 — «Te toca» (queTeToca) dice lo mismo que la ficha: la ficha le da al rol una acción que avanza ⇔ la regla dice «toca».
//   La regla repite las condiciones de `canAct` y de StageFlowButtons; si una cambia sin la otra, aquí se ve (ficha por ficha, rol por
//   rol; las pausadas no cuentan: van aparte). Editar no avanza. Vuelta 1 ──
for (const rol of ["produccion", "preprensa", "german", "secretaria", "vendedor", "karla"]) {
  await caso("tab-135-la-regla-y-la-ficha-" + rol, "vista=fichas&rol=" + rol, async p => {
    const r = await p.evaluate(rol => {
      if (typeof window.__queTeToca !== "function") return null;
      const malos = []; let n = 0;
      for (const o of window.__ordenes()) {
        if (o.snooze_reason) continue;
        const ficha = [...document.querySelectorAll('[role="button"][aria-label^="Orden "]')].find(x => x.getAttribute("aria-label").startsWith("Orden " + (o.production_number || o.id) + ","));
        if (!ficha) continue;
        n++;
        const fila = ficha.querySelector('[role="group"][aria-label="Acciones de la orden"]')?.parentElement;
        const bots = fila ? [...fila.children].filter(e => e.tagName === "BUTTON" && !e.disabled && !/^(Specs y archivo|Revisar y Editar)$/.test(e.textContent.trim())) : [];
        const dice = window.__queTeToca(o, rol, rol);
        if ((bots.length > 0) !== (dice === "toca")) malos.push((o.production_number || o.id) + " (" + o.stage + "): la ficha " + (bots.length ? "da «" + bots.map(b => b.textContent.trim()).join("», «") + "»" : "no da nada") + " y la regla dice «" + dice + "»");
      }
      return { n, malos };
    }, rol);
    ok("tab-135-la-regla-y-la-ficha-" + rol, !!r && r.n > 0 && r.malos.length === 0,
      r ? `${rol}, ${r.n} fichas: ${r.malos.length ? r.malos.slice(0, 3).join(" · ") : "la regla dice lo mismo que cada ficha"}` : "no existe la regla de «Te toca» (la lista no distingue qué le toca a cada quien)");
  });
}

// v10.84.113 — Lupita cancela en cualquier etapa lo que no tiene nada facturado; lo facturado, Dirección (la base lo frena). Su ficha completa ya
//   enseñaba «Cancelar» fuera de sus etapas (el detalle no: incoherente), también en lo que va por partes o se pagó con saldo, que la base le rechaza.
// (desde v10.84.157 «Cancelar orden» de la ficha que no es suya vive en su «⋯», «Más de P-…»: antes era un botón a la vista en cada ficha; se
//   abre el «⋯» y se cuenta la opción)
const cancelarEnFicha = async (p, pn) => {
  const f = p.locator('[role="button"][aria-label^="Orden ' + pn + ',"]').first();
  if (!(await f.count())) return -1;
  const mas = f.getByRole("button", { name: new RegExp("^(Más acciones|Más de " + pn + ")") });
  if (!(await mas.count())) return 0;
  await mas.first().click(); await espera(p, 300);
  const n = await p.getByRole("menuitem", { name: /Cancelar orden/ }).count();
  await p.keyboard.press("Escape"); await espera(p, 200);
  return n;
};
await caso("tab-139-lupita-cancela-en-empaque", "vista=fichas&rol=secretaria", async p => {
  const n = await cancelarEnFicha(p, "P-0585");
  ok("tab-139-lupita-cancela-en-empaque", n === 1, `Lupita, P-0585 en Empaque sin facturar: «Cancelar» ${n === 1 ? "está" : n === -1 ? "(no encontré la ficha)" : "NO está"}`);
});
await caso("tab-140-lupita-no-cancela-con-partes", "vista=fichas&rol=secretaria", async p => {
  await p.evaluate(() => window.__cambiar("P-0580", { has_splits: true, splits: [{ id: "s1", position: 1, doc_type: "factura", invoice_folio: "F-144", qty_portion: 50, amount_portion: 725 },
    { id: "s2", position: 2, doc_type: "por_facturar", qty_portion: 50, amount_portion: 725 }] })); await espera(p, 400);
  const n = await cancelarEnFicha(p, "P-0580");
  ok("tab-140-lupita-no-cancela-con-partes", n === 0, `Lupita, P-0580 en Salidas que va por partes: «Cancelar» ${n === 0 ? "no está" : n === -1 ? "(no encontré la ficha)" : "SÍ está (la base se la rechaza: Dirección)"}`);
});
await caso("tab-141-lupita-no-cancela-con-saldo", "vista=fichas&rol=secretaria", async p => {
  await p.evaluate(() => window.__cambiar("P-0589", { credit_applied_at: "2026-10-15T10:00:00Z" })); await espera(p, 400);
  const n = await cancelarEnFicha(p, "P-0589");
  ok("tab-141-lupita-no-cancela-con-saldo", n === 0, `Lupita, P-0589 pagada con saldo a favor: «Cancelar» ${n === 0 ? "no está" : n === -1 ? "(no encontré la ficha)" : "SÍ está (le movería el saldo: Dirección)"}`);
});

// v10.84.114 — «Facturar por partes» antes de Salidas, también en el «⋯» de la ficha (donde está «Asignar folio anticipado»). La fila de acciones de
//   la ficha sólo sale a quien le toca la etapa (canAct): en Empaque, a Dirección; Karla la abre desde el detalle («En la planta» → su folio → «Más»).
const enMasDeLaFicha = async (p, pn, re) => { const c = p.locator('[role="button"][aria-label^="Orden ' + pn + '"]').first();
  const mas = c.locator('button[title="Más acciones"]'); if (!(await mas.count())) return false; await mas.first().click(); await espera(p, 300);
  const t = await p.locator('[role="menu"]').first().innerText().catch(() => ""); await p.keyboard.press("Escape"); await espera(p, 200); return re.test(t); };
await caso("tab-142-por-partes-en-la-ficha", "vista=fichas&rol=admin", async p => {
  const hay = await enMasDeLaFicha(p, "P-0585", /Facturar por partes/);
  ok("tab-142-por-partes-en-la-ficha", hay, `Dirección, P-0585 en Empaque: en el «⋯» de su ficha «Facturar por partes» ${hay ? "está" : "NO está"}`);
});
await caso("tab-143-por-partes-ficha-no-con-partes", "vista=fichas&rol=admin", async p => {
  await p.evaluate(() => window.__cambiar("P-0585", { has_splits: true, splits: [{ id: "s1", position: 1, doc_type: "factura", invoice_folio: "F-150", invoice_pre_assigned: true, qty_portion: 10, amount_portion: 100 }] })); await espera(p, 400);
  const hay = await enMasDeLaFicha(p, "P-0585", /Facturar por partes/);
  ok("tab-143-por-partes-ficha-no-con-partes", !hay, `Dirección, P-0585 que ya va por partes: «Facturar por partes» ${hay ? "SÍ está (lo que falta es «Facturar siguiente parte»)" : "no está"}`);
});

// v10.84.159 — el reloj de la tarjeta «Activa» del CTP (el tablero de Germán) dice desde cuándo, como «Así va la planta» (v10.84.58): el lunes,
//   P-0610 llevaba «65h 0m» de un CTP que se cargó el viernes
await caso("tab-144-el-reloj-del-ctp-dice-desde-cuando", "vista=german&rol=german&caso=lunes", async p => {
  const t = await p.evaluate(() => {
    const cajas = [...document.querySelectorAll("div")].filter(d => /activa/i.test(d.firstElementChild?.innerText || "") && /P-0610/.test(d.innerText || ""));
    const tarjeta = cajas.sort((a, b) => a.innerText.length - b.innerText.length)[0];
    return tarjeta ? tarjeta.innerText.replace(/\s+/g, " ") : "";
  });
  const reloj = (t.match(/desde (ayer|el [^:]+?) \d{1,2}:\d{2}|\b\d+h \d+m\b|\b\d+m\b/) || ["(sin reloj)"])[0];
  ok("tab-144-el-reloj-del-ctp-dice-desde-cuando", /^desde /.test(reloj), t ? `la tarjeta «Activa» de P-0610 (en el CTP desde hace 65 h): «${reloj}»` : "no encontré la tarjeta «Activa» de P-0610");
});

// (vuelta 3) lo de HOY sigue en horas y minutos: «desde» es sólo para lo que empezó antes de hoy. P-0611 lleva media hora en la procesadora; si
//   la prueba corre entre las 0:00 y las 0:30, empezó ayer y lo correcto es «desde ayer» (la prueba calcula cuál toca)
await caso("tab-145-lo-de-hoy-en-minutos", "vista=german&rol=german&caso=lunes", async p => {
  const r = await p.evaluate(() => {
    const cajas = [...document.querySelectorAll("div")].filter(d => /activa/i.test(d.firstElementChild?.innerText || "") && /P-0611/.test(d.innerText || ""));
    const tarjeta = cajas.sort((a, b) => a.innerText.length - b.innerText.length)[0];
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    return { t: tarjeta ? tarjeta.innerText.replace(/\s+/g, " ") : "", deHoy: Date.now() - 0.5 * 3600000 >= hoy.getTime() };
  });
  const reloj = (r.t.match(/desde (ayer|el [^:]+?) \d{1,2}:\d{2}|\b\d+h \d+m\b|\b\d+m\b/) || ["(sin reloj)"])[0];
  ok("tab-145-lo-de-hoy-en-minutos", r.deHoy ? /^\d+(h \d+)?m$/.test(reloj) : /^desde ayer/.test(reloj),
    r.t ? `P-0611, en la procesadora desde hace 30 min: «${reloj}»${r.deHoy ? "" : " (corrió pasada la medianoche: empezó ayer)"}` : "no encontré la tarjeta «Activa» de P-0611");
});

// v10.84.160 — se lee de un vistazo (la critique del tablero como Producción, 19-oct, con el detector): los contadores y las alarmas sin AA
//   («1 vencida» 4.3:1, el 16 de Listas 3.1, «Órdenes Listas» 2.7, Salidas 3.3, el «ACTIVA» del CTP de Germán 2.2), la fecha de la ficha de una
//   máquina en gris sobre gris (4.1) y lo que se lee de cada orden (qué es, el papel, la entrega) a 9 px. Micro (9 px) es para etiquetas y chips de
//   posición (DESIGN.md): el folio «#P-…» y el turno «1°» se quedan; lo demás que se lee va a 10 px (meta) o más.
// cada texto a la vista: su contraste contra su fondo de verdad (fondos con transparencia compuestos hasta uno opaco; la letra con transparencia,
//   compuesta sobre ese fondo) y su tamaño. Del <select> cuenta lo que enseña cerrado (sus opciones las pinta el sistema); fuera lo escondido y la
//   bitácora del banco.
const textosALaVista = p => p.evaluate(() => {
  const nums = c => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const fondo = el => { const capas = []; for (let x = el; x; x = x.parentElement) { const v = nums(getComputedStyle(x).backgroundColor); if (v.length === 3 || (v.length === 4 && v[3] >= 0.999)) { capas.push([v[0], v[1], v[2], 1]); break; } if (v.length === 4 && v[3] > 0) capas.push(v); }
    let c = [255, 255, 255]; for (let i = capas.length - 1; i >= 0; i--) { const [r, g, b, a] = capas[i]; c = [r * a + c[0] * (1 - a), g * a + c[1] * (1 - a), b * a + c[2] * (1 - a)]; } return c; };
  const propio = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").replace(/\s+/g, " ").trim();
  const out = [];
  for (const e of document.querySelectorAll("body *")) {
    if (e.closest("option, optgroup, script, style, svg, #log, [aria-hidden=true]")) continue;
    const t = e.tagName === "SELECT" ? (e.options[e.selectedIndex]?.text || "").trim() : propio(e); if (!t) continue;
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (!r.width || !r.height || s.visibility === "hidden") continue;
    const bg = fondo(e); let col = nums(s.color);
    if (col.length === 4 && col[3] < 1) col = [0, 1, 2].map(i => col[i] * col[3] + bg[i] * (1 - col[3]));
    // la opacidad de la ficha o de la tarjeta (la cola del CTP iba a .85, la máquina en mantenimiento a .7) también le quita contraste
    let op = 1; for (let x = e; x; x = x.parentElement) op *= Number(getComputedStyle(x).opacity);
    if (op < 1) col = [0, 1, 2].map(i => col[i] * op + bg[i] * (1 - op));
    const a = lum(col), b = lum(bg), fs = parseFloat(s.fontSize);
    const grande = fs >= 24 || (fs >= 18.66 && Number(s.fontWeight) >= 700);
    // lo deshabilitado no pide contraste (WCAG 1.4.3: «parte de un componente inactivo»; el «▶ Activar» de una máquina en mantenimiento va a .5
    //   a propósito, con su porqué en el title); su tamaño sí cuenta
    const apagado = !!e.closest("button:disabled, select:disabled, [aria-disabled=true]");
    out.push({ t: t.slice(0, 44), fs, ratio: Math.round((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) * 10) / 10, min: apagado ? 0 : grande ? 3 : 4.5 });
  }
  return out;
});
// los chips que DESIGN.md deja en micro: el folio de la ficha y el turno en la fila
const esChipMicro = t => /^#?[PH]-\d{3,5}$/.test(t) || /^\d+[º°]$/.test(t);   // (el turno lleva «º», el ordinal; la primera versión sólo aceptaba «°»)
const sinAA = l => l.filter(x => x.ratio < x.min);
const chicos = l => l.filter(x => x.fs < 10 && !esChipMicro(x.t));
const lista = (l, f) => [...new Map(l.map(x => [x.t + f(x), x])).values()].slice(0, Number(process.env.LISTA || 8)).map(x => "«" + x.t + "» " + f(x)).join(" · ");   // (LISTA=40: todos)
await caso("tab-146-los-contadores-y-alarmas-con-aa", "vista=produccion", async p => {
  const r = await p.evaluate(() => {
    const nums = c => (c.match(/[\d.]+/g) || []).map(Number);
    const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const fondo = el => { const capas = []; for (let x = el; x; x = x.parentElement) { const v = nums(getComputedStyle(x).backgroundColor); if (v.length === 3 || (v.length === 4 && v[3] >= 0.999)) { capas.push([v[0], v[1], v[2], 1]); break; } if (v.length === 4 && v[3] > 0) capas.push(v); }
      let c = [255, 255, 255]; for (let i = capas.length - 1; i >= 0; i--) { const [r, g, b, a] = capas[i]; c = [r * a + c[0] * (1 - a), g * a + c[1] * (1 - a), b * a + c[2] * (1 - a)]; } return c; };
    const propio = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").replace(/\s+/g, " ").trim();
    const razon = el => { if (!el) return null; const a = lum(nums(getComputedStyle(el).color)), b = lum(fondo(el)); return Math.round((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) * 10) / 10; };
    const todos = [...document.querySelectorAll("body *")].filter(e => e.getClientRects().length);
    const porTexto = re => todos.find(e => re.test(propio(e)) && !e.closest("button"));
    // el contador de una columna: el número en el mismo renglón que su título
    const cuenta = titulo => { const fila = titulo?.parentElement?.parentElement; return fila ? [...fila.querySelectorAll("*")].find(e => /^\d+$/.test(propio(e))) : null; };
    const chip = [...document.querySelectorAll("button[aria-expanded]")].find(b => /vencida/.test(b.textContent));
    const listas = document.querySelector('[role="region"][aria-label="Órdenes Listas"]');
    const tListas = listas && [...listas.querySelectorAll("*")].find(e => propio(e) === "Órdenes Listas");
    const nListas = listas && [...listas.querySelectorAll("*")].find(e => /^\d+$/.test(propio(e)));
    const emp = porTexto(/^Empaque$/), sal = porTexto(/^Salidas$/), maq = porTexto(/^Maquila$/);
    return [["«2 vencidas»", razon(chip)], ["«Órdenes Listas»", razon(tListas)], ["su número", razon(nListas)], ["«Empaque»", razon(emp)], ["su número", razon(cuenta(emp))],
      ["«Salidas»", razon(sal)], ["su número", razon(cuenta(sal))], ["«clic para ver»", razon(porTexto(/^clic para ver$/))], ["«Maquila»", razon(maq)],
      ["«Enviar a proveedor»", razon(porTexto(/^Enviar a proveedor$/))]];
  });
  const malos = r.filter(([, x]) => x == null || x < 4.5);
  ok("tab-146-los-contadores-y-alarmas-con-aa", malos.length === 0, r.map(([t, x]) => t + " " + (x == null ? "NO ESTÁ" : x + ":1")).join(" · "));
});
await caso("tab-147-todo-el-texto-del-tablero-con-aa", "vista=produccion", async p => {
  const l = await textosALaVista(p), m = sinAA(l);
  ok("tab-147-todo-el-texto-del-tablero-con-aa", l.length > 40 && m.length === 0, `${l.length} textos; ${m.length ? m.length + " sin AA: " + lista(m, x => x.ratio + ":1") : "todos con AA"}`);
});
await caso("tab-148-nada-que-se-lee-a-9-px", "vista=produccion", async p => {
  const l = await textosALaVista(p), m = chicos(l);
  ok("tab-148-nada-que-se-lee-a-9-px", l.length > 40 && m.length === 0, `${l.length} textos; ${m.length ? m.length + " de menos de 10 px: " + lista(m, x => x.fs + " px") : "ninguno de menos de 10 px (fuera de los chips de folio y turno)"}`);
});
await caso("tab-149-el-ctp-de-german-con-aa-y-sin-9-px", "vista=german&rol=german", async p => {
  const l = await textosALaVista(p), m = sinAA(l), c = chicos(l);
  ok("tab-149-el-ctp-de-german-con-aa-y-sin-9-px", l.length > 15 && !m.length && !c.length,
    `${l.length} textos; ${m.length ? "sin AA: " + lista(m, x => x.ratio + ":1") : "todos con AA"}; ${c.length ? "de menos de 10 px: " + lista(c, x => x.fs + " px") : "ninguno de menos de 10 px"}`);
});
// la ficha de Listas: el folio «#P-…» iba en su propia columna, a todo el alto, y lo que es la orden se partía en ~117 px (en producción,
//   «REPORTE DE / INSPECCION DE / ABORDO / 0404FSVR0014 · 1,000 / pzas», cinco renglones, con la ficha a 265 px de ancho): lo que es va a lo ancho
const renglonesDelProducto = (p, pn, texto) => p.evaluate(([pn, texto]) => {
  const f = [...document.querySelectorAll("[data-ficha]")].find(e => e.dataset.ficha === "OP-" + pn); if (!f) return null;
  const el = [...f.querySelectorAll("*")].find(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.includes(texto))); if (!el) return { sin: true };
  const s = getComputedStyle(el), lh = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.2;
  return { renglones: Math.round(el.getBoundingClientRect().height / lh), alto: Math.round(f.getBoundingClientRect().height), ancho: Math.round(f.getBoundingClientRect().width) };
}, [pn, texto]);
// (vuelta 3, por donde no se diseñó) un nombre no se parte a media palabra (la vuelta 2 encontró «RESTAURANTE / S HAKUNA» con overflowWrap:anywhere)
//   y el de 79 letras no pasa de 3 renglones (como en la ficha de una máquina, tab-31)
const palabrasPartidas = (p, pn) => p.evaluate(pn => {
  const f = [...document.querySelectorAll("[data-ficha]")].find(e => e.dataset.ficha === "OP-" + pn); if (!f) return null;
  const nodo = [...f.querySelectorAll("*")].flatMap(e => [...e.childNodes]).find(n => n.nodeType === 3 && n.textContent.trim().length > 8 && /^[A-ZÁÉÍÓÚÑ.,\s]+$/.test(n.textContent.trim()));
  if (!nodo) return { sin: true };
  const partidas = []; const re = /\S+/g; let m;
  while ((m = re.exec(nodo.textContent))) { const r = document.createRange(); r.setStart(nodo, m.index); r.setEnd(nodo, m.index + m[0].length);
    const tops = new Set([...r.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top))); if (tops.size > 1) partidas.push(m[0]); }
  const el = nodo.parentElement, lh = parseFloat(getComputedStyle(el).lineHeight) || 15;
  return { nombre: nodo.textContent.trim(), partidas, renglones: Math.round(el.getBoundingClientRect().height / lh) };
}, pn);
await caso("tab-152-listas-sin-partir-palabras", "vista=produccion", async p => {
  const [a, b] = [await palabrasPartidas(p, "P-0603"), await palabrasPartidas(p, "P-0602")];
  const bien = x => x && !x.sin && x.partidas.length === 0;
  ok("tab-152-listas-sin-partir-palabras", bien(a) && bien(b) && b.renglones <= 3,
    [a, b].map(x => !x ? "no encontré la ficha" : x.sin ? "no encontré el nombre" : `«${x.nombre.slice(0, 30)}»: ${x.partidas.length ? "PARTE «" + x.partidas.join("», «") + "»" : "sin partir palabras"}, ${x.renglones} renglón(es)`).join(" · "));
});
// la máquina y el CTP en mantenimiento (sin trabajo, y con trabajo), la búsqueda que resalta y la lectura que falla: el mismo barrido
for (const [n, q, nota, prep] of [
  ["153", "vista=produccion&caso=mantenimiento&mant=off_gto", "la PM52 (con trabajo) y la GTO (libre) en mantenimiento", null],
  ["154", "vista=german&rol=german&mant=pp_proc", "la Procesadora en mantenimiento y sin trabajo", p => p.evaluate(() => window.__cambiar("P-0611", { stage: "placas_listas", current_machine: null, machine_queue_position: null }))],
  ["155", "vista=produccion&buscar=P-0601", "con la búsqueda que resalta P-0601", null],
  ["156", "vista=produccion&lectura=fallo", "con la lectura que falló", null],
]) {
  await caso(`tab-${n}-barrido-${q.replace(/^vista=\w+&?/, "").replace(/[&=]/g, "-") || "normal"}`, q, async p => {
    if (prep) { await prep(p); await espera(p, 500); }
    const l = await textosALaVista(p), m = sinAA(l), c = chicos(l);
    ok(`tab-${n}-barrido-${q.replace(/^vista=\w+&?/, "").replace(/[&=]/g, "-") || "normal"}`, l.length > 10 && !m.length && !c.length,
      `${nota}: ${l.length} textos; ${m.length ? "sin AA: " + lista(m, x => x.ratio + ":1") : "todos con AA"}; ${c.length ? "de menos de 10 px: " + lista(c, x => x.fs + " px") : "ninguno de menos de 10 px"}`);
  });
}
// v10.84.204 — lo destapó el candado de las 00:06 del 14-dic: tab-153 cayó porque el banco pone el trabajo de la PM52 «hace 2 h», y pasada la medianoche
//   la pastilla del reloj se vuelve la ámbar de «desde ayer 22:25»: 4.4:1 dentro de «Activa» de una máquina en mantenimiento (tres fondos encima de la
//   columna). Antes de medianoche era el reloj azul y pasaba. Aquí, a cualquier hora: el trabajo de la PM52 empezó hace 30 h, la pastilla «desde …» se ve
//   y pasa AA, y lo demás también.
await caso("tab-161-mantenimiento-con-el-trabajo-de-ayer-desde-con-aa", "vista=produccion&caso=mantenimiento&mant=off_gto", async p => {
  await p.evaluate(() => window.__cambiar("P-0595", { machine_log: [{ machine: "off_pm52", started: new Date(Date.now() - 30 * 3600000).toISOString() }] }));
  await espera(p, 500);
  const l = await textosALaVista(p), desde = l.filter(x => /^desde /.test(x.t)), m = sinAA(l);
  ok("tab-161-mantenimiento-con-el-trabajo-de-ayer-desde-con-aa", desde.length >= 1 && desde.every(x => x.ratio >= x.min) && !m.length,
    `«desde …»: ${desde.length ? lista(desde, x => x.ratio + ":1") : "no se ve"}; ${m.length ? "sin AA: " + lista(m, x => x.ratio + ":1") : "todo lo demás con AA"}`);
});
for (const [n, vp] of [["150", { width: 1366, height: 768 }], ["151", { width: 1920, height: 1080 }]]) {
  await caso(`tab-${n}-listas-lo-que-es-a-lo-ancho-${vp.width}`, "vista=produccion", async p => {
    await p.evaluate(() => window.__cambiar("P-0601", { client: "AUTOBUSES DE LA PIEDAD", product_type: "REPORTE DE INSPECCION DE ABORDO 0404FSVR0014", quantity: 1000, paper_type: "AUTOCOPIANTE BCO. COPIA ROSA, COPIA FINAL AZUL" }));
    await espera(p, 400);
    const r = await renglonesDelProducto(p, "P-0601", "REPORTE DE INSPECCION");
    ok(`tab-${n}-listas-lo-que-es-a-lo-ancho-${vp.width}`, !!r && !r.sin && r.renglones <= 2,
      !r ? "no encontré la ficha de P-0601 en Listas" : r.sin ? "la ficha no dice qué es" : `a ${vp.width}, «REPORTE DE INSPECCION DE ABORDO 0404FSVR0014 · 1,000 pzas» en ${r.renglones} renglones (la ficha: ${r.ancho}×${r.alto} px)`);
  }, vp);
}

// ── v10.84.201 — las máquinas de la planta (Marcelo, 4-dic, por Central): la Foil Vektor se da de alta («4 Si porfavor»; «desde noviembre, Memo la opera»),
//   y la Horizon queda inactiva con su nombre, BQ-460 (Gerardo, 1-dic, en la toma de conciencia de la ISO: «No, piezas, no se usa»). La app trae su lista fija
//   (MACHINES); tests/romper/maquinas.mjs la compara con la base. Vuelta 1, escrita ANTES del cambio y corrida contra la v10.84.200.
// (las tarjetas de Acabados quedan abajo de Listas: arrastrar de una a otra con la página corriendo no llega, ni con la app de antes. Se manda como tab-03,
//   con «Enviar a máquina…», y se arrastra a su botón de la franja «Así va la planta», que va arriba, como tab-90)
const botonEnLaFranja = (p, nombre) => p.locator('[aria-label="Así va la planta"]').getByRole("button", { name: new RegExp("^" + nombre) }).first();
await caso("tab-157-la-foil-sale-en-acabados-y-recibe-ordenes", "vista=produccion", async p => {
  const hay = await p.locator('[data-maquina="ac_foil"]').count();
  const dice = hay ? (await p.locator('[data-maquina="ac_foil"]').first().innerText()).replace(/\s+/g, " ") : "";
  // en el selector «Enviar a máquina…» de una orden lista (P-0601), y arrastrando otra (P-0600) a su botón de la franja
  const sel = ficha(p, "P-0601").locator("select").first();
  const opcion = (await sel.locator("option").allTextContents().catch(() => [])).find(o => /Foil Vektor/.test(o));
  if (opcion) { await sel.selectOption({ label: opcion }); await espera(p, 500); }
  const enFranja = await botonEnLaFranja(p, "Foil Vektor").count();
  if (enFranja) { await ficha(p, "P-0600").dragTo(botonEnLaFranja(p, "Foil Vektor"), { sourcePosition: { x: 20, y: 12 } }); await espera(p, 500); }
  const l = await log(p);
  ok("tab-157-la-foil-sale-en-acabados-y-recibe-ordenes", hay === 1 && /Foil Vektor/.test(dice) && /Estampado y suaje/.test(dice) && /drop:P-0601 → ac_foil/.test(l) && /drop:P-0600 → ac_foil/.test(l),
    hay ? `su tarjeta dice «${dice.slice(0, 70)}»; con «Enviar a máquina…»: ${opcion ? (l.match(/drop:P-0601[^\n]*/) || ["no la asigna"])[0] : "NO la ofrece"}; arrastrando a la franja: ${enFranja ? (l.match(/drop:P-0600[^\n]*/) || ["no llegó a nada"])[0] : "NO está en la franja"}`
      : "no hay tarjeta de la Foil (ac_foil) en el tablero");
});
await caso("tab-158-la-horizon-inactiva-no-sale-aunque-tenga-su-paro-abierto", "vista=produccion&mant=ac_horizon", async p => {
  // con su paro abierto (el de verdad dice «FALTAN PIEZAS Y OPERADOR», desde el 27-jul): ni su tarjeta, ni en «Así va la planta», ni en «Enviar a máquina…»
  const tarjeta = await p.locator('[data-maquina="ac_horizon"]').count();
  const r = await filasDeLaFranja(p);
  const enFranja = r ? r.botones.filter(x => /Horizon/.test(x)) : [];
  const opciones = await ficha(p, "P-0601").locator("select").first().locator("option").allTextContents().catch(() => []);
  const t = await loQueDice(p);
  ok("tab-158-la-horizon-inactiva-no-sale-aunque-tenga-su-paro-abierto", tarjeta === 0 && !enFranja.length && !/fuera de servicio/i.test(r?.dice || "") && !opciones.some(o => /Horizon/.test(o)) && !/Horizon/.test(t),
    `tarjeta: ${tarjeta}; en la franja: ${enFranja.join(" · ") || "no"} («${r?.dice || "sin franja"}»); en «Enviar a máquina…»: ${opciones.filter(o => /Horizon/.test(o)).join(", ") || "no"}`);
});
// vuelta 2, por donde no se diseñó: la orden ya en la Foil (su tarjeta y la franja la dicen), y la Foil en paro (como cualquier máquina: no recibe y lo dice)
await caso("tab-159-la-orden-mandada-a-la-foil-se-ve-en-su-tarjeta-y-en-la-franja", "vista=produccion", async p => {
  await ficha(p, "P-0600").dragTo(botonEnLaFranja(p, "Foil Vektor"), { sourcePosition: { x: 20, y: 12 } }).catch(() => {}); await espera(p, 600);
  const tarjeta = (await p.locator('[data-maquina="ac_foil"]').first().innerText().catch(() => "")).replace(/\s+/g, " ");
  const r = await filasDeLaFranja(p), fila = r ? r.botones.find(x => /^Foil Vektor/.test(x)) || "" : "";
  ok("tab-159-la-orden-mandada-a-la-foil-se-ve-en-su-tarjeta-y-en-la-franja", /P-0600/.test(tarjeta) && /P-0600/.test(fila) && /^5 trabajando · 11 libres$/.test(r?.dice || ""),
    `la tarjeta ${/P-0600/.test(tarjeta) ? "trae P-0600" : "NO trae P-0600: «" + tarjeta.slice(0, 80) + "»"}; la franja: «${fila || "sin la Foil"}» («${r?.dice || "sin franja"}»)`);
}, { width: 1920, height: 1080 });
await caso("tab-160-la-foil-en-paro-no-recibe-ordenes-y-lo-dice", "vista=produccion&mant=ac_foil", async p => {
  const dice = (await p.locator('[data-maquina="ac_foil"]').first().innerText().catch(() => "")).replace(/\s+/g, " ");
  // soltarla en su botón de la franja (arriba, a la vista, como tab-90): no la asigna, y el aviso dice por qué (sin el botón, «no la asigna» no probaría nada)
  const enFranja = await botonEnLaFranja(p, "Foil Vektor").count();
  if (enFranja) { await ficha(p, "P-0600").dragTo(botonEnLaFranja(p, "Foil Vektor"), { sourcePosition: { x: 20, y: 12 } }); await espera(p, 500); }
  const l = await log(p), asigna = /drop:P-0600 → ac_foil/.test(l), avisa = /aviso\(error\): Foil Vektor está fuera de servicio/.test(l);
  const op = await ficha(p, "P-0601").locator("select").first().locator("option", { hasText: "Foil Vektor" }).first()
    .evaluate(o => ({ t: o.textContent, apagada: o.disabled })).catch(() => null);
  ok("tab-160-la-foil-en-paro-no-recibe-ordenes-y-lo-dice", /Fuera de servicio/.test(dice) && enFranja > 0 && !asigna && avisa && !!op && op.apagada && /mantenimiento/i.test(op.t),
    `su tarjeta: «${dice.slice(0, 90)}»; soltar P-0600 en la franja: ${!enFranja ? "NO está en la franja" : asigna ? "LA ASIGNA" : avisa ? "no la asigna y lo dice" : "no la asigna ni dice nada"}; en «Enviar a máquina…»: ${op ? "«" + op.t + "»" + (op.apagada ? ", apagada" : ", PRENDIDA") : "no sale"}`);
});

await browser.close();
for (const r of res) console.log(r);
