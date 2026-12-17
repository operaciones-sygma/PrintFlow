// Tratar de ROMPER el «DESPERTADOR» (la ventana grande que cada quien ve al entrar en el día y que sólo se cierra escribiendo SI ENTIENDO), su
// /impeccable critique del 16-oct. Cada caso afirma lo que DEBERÍA pasarle a quien lo ve: una FALLA es un bug. Vuelta 1: escritas antes del arreglo.
// El reloj del navegador va fijo en el miércoles 14-oct-2026 a las 12:00 de México (o la hora que diga el caso).
// En el banco: 6 paradas de verdad (P-0611 reimprimir, P-0612 sin folio, P-0613 vencida —de Manuel: Lupita la persigue—, P-0614 cinco días sin
// avanzar, P-0615 por validar, P-0616 el cliente no aprueba), 3 con datos por capturar (P-0704/P-0705 sin fecha, P-0707 sin precio: el Despertador no
// las pide) y 2 sanas (P-0620 en máquina). Detrás, una «app» con su buscador y dos botones (#atras-*).
// Desde dsp-32 (v10.84.219), los avisos que Dirección no ve en su campana: Telegram que no sale y los 300 m² del CTP.
// Uso: node despertador.mjs <dir-capturas> [puerto=5179]   ·   SOLO=<regex> corre sólo los casos que coinciden
import { chromium } from "playwright";
import { deFuera } from "../consola.mjs";
import fs from "node:fs";
const OUT = process.argv[2] || "."; const PORT = Number(process.argv[3] || 5179);
fs.mkdirSync(OUT, { recursive: true });
const res = [];
const ok = (n, c, x = "") => res.push((c ? "PASA  " : "FALLA ") + n + (x ? "  · " + x : ""));
const MEDIODIA = new Date("2026-10-14T12:00:00-06:00");
let browser;
try { browser = await chromium.launch({ headless: true }); } catch { browser = await chromium.launch({ headless: true, channel: "chrome" }); }
async function caso(nombre, query, fn, { viewport = { width: 1366, height: 768 }, hora = MEDIODIA, esperar = true } = {}) {
  if (process.env.SOLO && !new RegExp(process.env.SOLO).test(nombre)) return;
  const ctx = await browser.newContext({ viewport, timezoneId: "America/Mexico_City", locale: "es-MX" });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", e => errs.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error" && !deFuera(m)) errs.push("console: " + m.text()); });
  try {
    page.setDefaultTimeout(6000); page.setDefaultNavigationTimeout(30000);
    await page.clock.setFixedTime(hora);
    await page.goto(`http://127.0.0.1:${PORT}/?${query}`);
    await page.locator("#atras-salir").waitFor({ timeout: 30000 });
    if (esperar) { await campo(page).waitFor({ timeout: 8000 }); await page.waitForTimeout(250); }
    await fn(page);
    const nativos = (await lineas(page, "alert:")).concat(await lineas(page, "confirm:"));
    if (nativos.length) ok(nombre + " · diálogo nativo", false, nativos.join(" ; ").slice(0, 200));
  } catch (e) { ok(nombre + " (la prueba se cayó)", false, e.message.split("\n")[0]); }
  if (errs.length) ok(nombre + " · errores de consola", false, errs.join(" ; ").slice(0, 300));
  await page.screenshot({ path: OUT + "/" + nombre + ".png" }).catch(() => {});
  await ctx.close();
}
const log = async p => (await p.textContent("#log")) || "";
const lineas = async (p, pref) => (await log(p)).split("\n").filter(l => l.startsWith(pref));
const espera = (p, ms = 300) => p.waitForTimeout(ms);
// el campo de SI ENTIENDO (el único fuera de la app de atrás) y si la ventana sigue abierta
const campo = p => p.locator("input:not(#atras-buscar)").first();
const abierto = async p => (await p.locator("input:not(#atras-buscar)").count()) > 0;
// el texto VIVO de la ventana, con su CSS (una copia suelta no aplica el text-transform)
const textoVentana = p => p.evaluate(() => { const i = [...document.querySelectorAll("input")].find(x => x.id !== "atras-buscar"); let v = i; for (let k = 0; k < 6 && v && v.parentElement && !/fixed/.test(getComputedStyle(v).position); k++) v = v.parentElement; return (v?.innerText || "").replace(/\s+/g, " "); });
const escribir = async (p, t) => { await campo(p).click(); await campo(p).pressSequentially(t, { delay: 15 }); await espera(p, 450); };
const registros = async p => (await lineas(p, "rpc log_wakeup_ack")).length;
const sinAA = p => p.evaluate(() => {
  const nums = c => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const fondo = el => { const capas = []; for (let x = el; x; x = x.parentElement) { const v = nums(getComputedStyle(x).backgroundColor); if (v.length === 3 || (v.length === 4 && v[3] >= 0.999)) { capas.push([v[0], v[1], v[2], 1]); break; } if (v.length === 4 && v[3] > 0) capas.push(v); }
    let c = [255, 255, 255]; for (let i = capas.length - 1; i >= 0; i--) { const [r, g, b, a] = capas[i]; c = [r * a + c[0] * (1 - a), g * a + c[1] * (1 - a), b * a + c[2] * (1 - a)]; } return c; };
  const propio = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();
  const malos = [];
  for (const el of document.querySelectorAll("#root *")) {
    if (el.closest("#log,#barra,#lista")) continue;
    const t = propio(el); if (!t || !el.getClientRects().length) continue;
    const s = getComputedStyle(el); if (s.visibility === "hidden" || Number(s.opacity) === 0) continue;
    const a = lum(nums(s.color)), b = lum(fondo(el)), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const grande = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && Number(s.fontWeight) >= 700);
    if (k < (grande ? 3 : 4.5) || parseFloat(s.fontSize) < 11) malos.push(t.slice(0, 30) + " " + k.toFixed(1) + (parseFloat(s.fontSize) < 11 ? " (" + s.fontSize + ")" : ""));
  }
  return [...new Set(malos)];
});

// ── vuelta 1: escritas antes del arreglo ─────────────────────────────────────────────────────────────────────────────────────────────
await caso("dsp-01-es-una-ventana", "", async p => {
  const d = p.getByRole("dialog", { name: /Buen(os|as) (días|tardes|noches)/ });
  const n = await d.count(); const modal = n ? await d.first().getAttribute("aria-modal") : null;
  ok("dsp-01-es-una-ventana", n === 1 && modal === "true", `role=dialog con su nombre: ${n}; aria-modal: ${modal}`);
});
await caso("dsp-02-el-campo-tiene-nombre", "", async p => {
  const n = await p.getByRole("textbox", { name: /SI ENTIENDO/i }).count();
  ok("dsp-02-el-campo-tiene-nombre", n === 1, `el campo con un nombre que dice qué escribir: ${n}`);
});
await caso("dsp-03-si-con-coma", "", async p => {
  await escribir(p, "Sí, entiendo");
  ok("dsp-03-si-con-coma", !(await abierto(p)) && (await registros(p)) === 1, `«Sí, entiendo»: ${(await abierto(p)) ? "la ventana NO se cierra" : "se cierra"}; registros: ${await registros(p)}`);
});
await caso("dsp-04-con-signos", "", async p => {
  await escribir(p, "¡Sí entiendo!");
  ok("dsp-04-con-signos", !(await abierto(p)) && (await registros(p)) === 1, `«¡Sí entiendo!»: ${(await abierto(p)) ? "la ventana NO se cierra" : "se cierra"}`);
});
await caso("dsp-05-la-fecha", "", async p => {
  const t = await textoVentana(p);
  ok("dsp-05-la-fecha", /Miércoles, 14 de octubre/.test(t), `la fecha: «${(t.match(/(lunes|martes|miércoles|jueves|viernes|sábado|domingo)[^·]{0,24}/i) || [""])[0].trim()}»`);
});
await caso("dsp-06-saludo-de-la-tarde", "", async p => {
  const t = await textoVentana(p);
  ok("dsp-06-saludo-de-la-tarde", /Buenas tardes/.test(t) && !/Buenos días/.test(t) && !/antes de empezar el día/.test(t),
    `a las 16:30: ${(t.match(/Buen[oa]s \w+/) || ["sin saludo"])[0]}${/antes de empezar el día/.test(t) ? "; dice «antes de empezar el día»" : ""}`);
}, { hora: new Date("2026-10-14T16:30:00-06:00") });
await caso("dsp-07-elegir-y-abrir", "", async p => {
  await p.getByText("P-0613", { exact: true }).first().click(); await espera(p, 200);
  await campo(p).pressSequentially("SI ENTIENDO", { delay: 15 }); await espera(p, 450);
  const abre = (await lineas(p, "accion OP-P-0613 detail")).length;
  ok("dsp-07-elegir-y-abrir", abre === 1 && !(await abierto(p)), `tocar P-0613 y confirmar: ${abre ? "abre P-0613" : "NO abre nada"}; la ventana ${(await abierto(p)) ? "sigue" : "se cerró"}`);
});
await caso("dsp-08-tab-no-se-sale", "", async p => {
  await campo(p).focus();
  const fuera = [];
  for (let i = 0; i < 14; i++) {
    await p.keyboard.press(i % 5 === 4 ? "Shift+Tab" : "Tab");
    const donde = await p.evaluate(() => { const a = document.activeElement; return !a || a === document.body ? "body" : a.closest("#barra,#lista") ? (a.id || a.tagName) : ""; });
    if (donde) fuera.push(donde);
  }
  ok("dsp-08-tab-no-se-sale", fuera.length === 0, fuera.length ? "el foco cayó en la app de atrás: " + [...new Set(fuera)].join(", ") : "el foco no sale de la ventana");
});
await caso("dsp-09-lectura-fallida", "lectura=falla-primera", async p => {
  await espera(p, 2600);
  const sale = await abierto(p); const t = sale ? await textoVentana(p) : "";
  ok("dsp-09-lectura-fallida", sale && /P-0616/.test(t), `la primera lectura falló y la segunda salió bien: ${sale ? "el Despertador sale" : "el Despertador NO sale en todo el día"}`);
}, { esperar: false });
await caso("dsp-10-AA", "", async p => {
  const m = await sinAA(p);
  ok("dsp-10-AA", m.length === 0, m.length ? "sin AA o de menos de 11 px: " + m.slice(0, 8).join(" | ") : "todo con AA");
});
await caso("dsp-11-sin-datos-por-capturar", "", async p => {
  const t = await textoVentana(p);
  const datos = ["P-0704", "P-0705", "P-0707"].filter(x => t.includes(x));
  ok("dsp-11-sin-datos-por-capturar", datos.length === 0 && /P-0616/.test(t) && /P-0613/.test(t), `Lupita: ${datos.length ? "pide datos por capturar: " + datos.join(", ") : "sin datos por capturar"}; P-0616 ${/P-0616/.test(t) ? "sí" : "NO"}, P-0613 ${/P-0613/.test(t) ? "sí" : "NO"}`);
});
await caso("dsp-12-gerardo-sin-lo-montado", "rol=produccion", async p => {
  const t = await textoVentana(p);
  ok("dsp-12-gerardo-sin-lo-montado", /P-0611/.test(t) && /P-0614/.test(t) && !/P-0620/.test(t), `Gerardo: reimprimir ${/P-0611/.test(t) ? "sí" : "NO"}, la quieta ${/P-0614/.test(t) ? "sí" : "NO"}, la montada en máquina ${/P-0620/.test(t) ? "SÍ (no debería)" : "no"}`);
});
for (const [ancho, alto] of [[1366, 768], [1920, 1080]]) {
  await caso(`dsp-13-se-ve-el-campo-${ancho}`, "rol=admin", async p => {
    const r = await campo(p).boundingBox(); const ancha = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    ok(`dsp-13-se-ve-el-campo-${ancho}`, !!r && r.y >= 0 && r.y + r.height <= alto && !ancha, `el campo ${r ? "de " + Math.round(r.y) + " a " + Math.round(r.y + r.height) + " px" : "no está"} (alto ${alto})${ancha ? "; la página se sale a lo ancho" : ""}`);
  }, { viewport: { width: ancho, height: alto } });
}
await caso("dsp-14-direccion-por-persona", "rol=admin", async p => {
  const quien = ["Gerardo", "Karla", "Lupita"];
  const hay = {}; for (const q of quien) hay[q] = await p.getByRole("heading", { name: new RegExp(q) }).count();
  ok("dsp-14-direccion-por-persona", quien.every(q => hay[q] >= 1), "encabezados por persona: " + quien.map(q => q + " " + hay[q]).join(", "));
});
await caso("dsp-15-esc-no-cierra", "", async p => {
  await campo(p).focus(); await p.keyboard.press("Escape"); await espera(p);
  const sigue = await abierto(p); const enCampo = await p.evaluate(() => { const a = document.activeElement; return !!a && a.tagName === "INPUT" && a.id !== "atras-buscar"; });
  ok("dsp-15-esc-no-cierra", sigue && enCampo && (await registros(p)) === 0, `Esc: la ventana ${sigue ? "sigue" : "se cerró"}; el foco ${enCampo ? "en el campo" : "fuera del campo"}`);
});

// ── vuelta 2: por donde no se diseñó (escritas con el arreglo pensado, corridas también contra lo de antes) ─────────────────────────────
await caso("dsp-16-elegir-otra", "", async p => {
  await p.getByText("P-0613", { exact: true }).first().click(); await espera(p, 150);
  await p.getByText("P-0616", { exact: true }).first().click(); await espera(p, 150);
  await campo(p).pressSequentially("SI ENTIENDO", { delay: 15 }); await espera(p, 450);
  const a13 = (await lineas(p, "accion OP-P-0613")).length, a16 = (await lineas(p, "accion OP-P-0616 detail")).length;
  ok("dsp-16-elegir-otra", a16 === 1 && a13 === 0, `tocar P-0613 y luego P-0616: abre P-0616 ${a16} vez, P-0613 ${a13}`);
});
await caso("dsp-17-elegir-y-soltar", "", async p => {
  const f = p.getByText("P-0613", { exact: true }).first();
  await f.click(); await espera(p, 150); await f.click(); await espera(p, 150);
  await campo(p).pressSequentially("SI ENTIENDO", { delay: 15 }); await espera(p, 450);
  const abre = await lineas(p, "accion ");
  ok("dsp-17-elegir-y-soltar", abre.length === 0 && !(await abierto(p)), `tocarla dos veces la suelta: ${abre.length ? "abre " + abre.join(", ") : "no abre nada"}; la ventana ${(await abierto(p)) ? "sigue" : "se cerró"}`);
});
await caso("dsp-18-escribir-mal-lo-dice", "", async p => {
  await escribir(p, "Si entendí");
  const pista = await p.evaluate(() => [...document.querySelectorAll("[aria-live]")].map(e => e.innerText.trim()).filter(Boolean).join(" | "));
  const inval = await campo(p).getAttribute("aria-invalid");
  ok("dsp-18-escribir-mal-lo-dice", (await abierto(p)) && /SI ENTIENDO/.test(pista) && inval === "true", `«Si entendí»: la ventana ${(await abierto(p)) ? "sigue" : "se cerró"}; lo que dice: «${pista || "nada"}»; aria-invalid ${inval}`);
});
await caso("dsp-19-el-registro-falla", "falla=registro", async p => {
  await escribir(p, "SI ENTIENDO");
  ok("dsp-19-el-registro-falla", !(await abierto(p)) && (await registros(p)) === 1, `la base no registra: la ventana ${(await abierto(p)) ? "NO se cierra" : "se cierra igual"}; intentos de registro: ${await registros(p)}`);
});
await caso("dsp-20-telefono", "rol=admin", async p => {
  const r = await campo(p).boundingBox(); const ancha = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  ok("dsp-20-telefono", !!r && r.y + r.height <= 844 && r.x >= 0 && r.x + r.width <= 390 && !ancha, `a 390 px: el campo ${r ? Math.round(r.x) + "-" + Math.round(r.x + r.width) + " × " + Math.round(r.y) + "-" + Math.round(r.y + r.height) : "no está"}${ancha ? "; la página se sale a lo ancho" : ""}`);
}, { viewport: { width: 390, height: 844 } });
await caso("dsp-21-una-sola-confirmacion", "", async p => {
  await campo(p).click(); await campo(p).pressSequentially("SI ENTIENDOO", { delay: 5 }); await espera(p, 800);
  ok("dsp-21-una-sola-confirmacion", (await registros(p)) === 1, `escribir de corrido «SI ENTIENDOO»: registros ${await registros(p)}`);
});
await caso("dsp-22-ya-confirmo-hoy", "caso=confirmado", async p => {
  await espera(p, 1500);
  ok("dsp-22-ya-confirmo-hoy", !(await abierto(p)), `ya confirmó hoy: el Despertador ${(await abierto(p)) ? "sale otra vez" : "no sale"}`);
}, { esperar: false });
await caso("dsp-23-sin-pendientes", "caso=sana", async p => {
  await espera(p, 1500);
  ok("dsp-23-sin-pendientes", !(await abierto(p)), `sin pendientes: el Despertador ${(await abierto(p)) ? "sale (vacío)" : "no sale"}`);
}, { esperar: false });
await caso("dsp-24-noemi-valida", "rol=preprensa", async p => {
  const t = await textoVentana(p);
  ok("dsp-24-noemi-valida", /P-0615/.test(t) && !/P-0611/.test(t), `Noemí: por validar ${/P-0615/.test(t) ? "sí" : "NO"}; reimprimir (de Gerardo) ${/P-0611/.test(t) ? "SÍ (no le toca)" : "no"}`);
});
await caso("dsp-25-la-entrega-no-miente", "rol=produccion", async p => {
  // P-0614 lleva 5 días sin avanzar, pero se entrega el 30-oct: su fecha no es una vencida
  const c = await p.evaluate(() => {
    const pn = [...document.querySelectorAll("span")].find(s => s.textContent.trim() === "P-0614"); if (!pn) return null;
    let caja = pn; for (let k = 0; k < 4 && caja && !caja.querySelector("svg"); k++) caja = caja.parentElement;
    const f = caja && [...caja.querySelectorAll("span")].find(s => s.querySelector("svg") && /\d/.test(s.textContent));
    return f ? getComputedStyle(f).color : null;
  });
  const n = (c || "").match(/\d+/g)?.map(Number) || [];
  const roja = n.length >= 3 && n[0] > 150 && n[1] < 90;
  ok("dsp-25-la-entrega-no-miente", !!c && !roja, `la entrega del 30-oct de P-0614 (5 días sin avanzar): ${c ? (roja ? "en ROJO, como vencida" : "sin rojo") : "no la encuentro"}`);
});
await caso("dsp-26-esc-no-borra", "", async p => {
  await campo(p).click(); await campo(p).pressSequentially("SI ENT", { delay: 15 }); await p.keyboard.press("Escape"); await espera(p);
  const v = await campo(p).inputValue().catch(() => "");
  ok("dsp-26-esc-no-borra", (await abierto(p)) && v === "SI ENT", `Esc a media frase: la ventana ${(await abierto(p)) ? "sigue" : "se cerró"}; lo escrito: «${v}»`);
});

// ── v10.84.134 — «Tus pendientes de hoy»: el Despertador se vuelve a abrir en el día (decisión de Marcelo, 16-oct); escritas antes del arreglo ──
const botonDelDia = p => p.getByRole("button", { name: /Tus pendientes de hoy/ });
await caso("dsp-27-reabrir-del-dia", "", async p => {
  await escribir(p, "SI ENTIENDO");
  const hay = await botonDelDia(p).count();
  if (hay) { await botonDelDia(p).first().click(); await espera(p, 400); }
  const t = hay ? (await p.getByRole("dialog").first().innerText().catch(() => "")).replace(/\s+/g, " ") : "";   // sólo la ventana (detrás está la lista de órdenes)
  const sinFrase = !(await p.locator("input:not(#atras-buscar)").count());
  ok("dsp-27-reabrir-del-dia", hay >= 1 && /P-0616/.test(t) && /P-0613/.test(t) && sinFrase, `ya confirmado: el botón ${hay ? "sí" : "NO"}; ${hay ? (/P-0616/.test(t) ? "la lista sale" : "la lista no sale") + (sinFrase ? ", sin pedir SI ENTIENDO" : ", PIDE SI ENTIENDO") : ""}`);
});
await caso("dsp-28-reabrir-abre-la-orden", "", async p => {
  await escribir(p, "SI ENTIENDO");
  if (await botonDelDia(p).count()) { await botonDelDia(p).first().click(); await espera(p, 400); await p.getByText("P-0616", { exact: true }).first().click(); await espera(p, 400); }
  const abre = (await lineas(p, "accion OP-P-0616 detail")).length, reg = await registros(p);
  ok("dsp-28-reabrir-abre-la-orden", abre === 1 && reg === 1, `en «Tus pendientes de hoy», tocar P-0616: ${abre ? "la abre" : "NO la abre"}; registros de confirmación ${reg} (debe 1: el repaso no confirma)`);
});
await caso("dsp-29-reabrir-esc-cierra", "", async p => {
  await escribir(p, "SI ENTIENDO");
  let abierto2 = false, cerrado = false;
  if (await botonDelDia(p).count()) { await botonDelDia(p).first().click(); await espera(p, 400); abierto2 = await p.getByRole("dialog").count() > 0; await p.keyboard.press("Escape"); await espera(p); cerrado = !(await p.getByRole("dialog").count()); }
  ok("dsp-29-reabrir-esc-cierra", abierto2 && cerrado, `el repaso: ${abierto2 ? "se abre" : "no se abre"}; Esc ${cerrado ? "lo cierra" : "no lo cierra"}`);
});
await caso("dsp-30-sin-pendientes-sin-boton", "caso=sana", async p => {
  await espera(p, 1500);
  ok("dsp-30-sin-pendientes-sin-boton", !(await botonDelDia(p).count()), (await botonDelDia(p).count()) ? "sin pendientes, sale el botón" : "sin pendientes, no hay botón");
}, { esperar: false });
await caso("dsp-31-confirmado-hoy-boton", "caso=confirmado", async p => {
  await espera(p, 1500);
  const hay = await botonDelDia(p).count(), nombre = hay ? await botonDelDia(p).first().getAttribute("aria-label") : "";
  ok("dsp-31-confirmado-hoy-boton", hay >= 1 && /\b2\b/.test(nombre || ""), `ya confirmó hoy (otra vez entra): el botón ${hay ? "sí, «" + nombre + "»" : "NO"} (Lupita tiene 2: P-0613 y P-0616)`);
}, { esperar: false });

// ── v10.84.219 — lo que su campana no le enseña: si Telegram no sale y los 300 m² del CTP, también en el Despertador de Dirección (Marcelo, 17-dic: «sí a las
//   tres»; su campana tenía 1,762 avisos sin leer desde el 17-oct y Telegram estuvo dos meses y medio caído sin que nadie lo viera). Vuelta 1: antes del código ──
const dialogo = p => p.getByRole("dialog").first();
const enLaVentana = async p => ((await dialogo(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
const losAvisos = p => dialogo(p).getByRole("group", { name: /^Avisos/ });
const marcados = async p => (await lineas(p, "marcar ")).map(l => l.slice(7));
const sinLeer = p => p.evaluate(() => window.__base().filter(x => !x.read).map(x => x.id).sort().join(","));
const delBoton = async p => { const b = botonDelDia(p); return (await b.count()) ? Number(((await b.first().getAttribute("aria-label")) || "").match(/\d+/)?.[0] ?? -1) : 0; };
await caso("dsp-32-telegram-no-sale", "rol=admin&avisos=telegram", async p => {
  const g = await losAvisos(p).count(), t = g ? (await losAvisos(p).first().innerText()).replace(/\s+/g, " ") : "";
  ok("dsp-32-telegram-no-sale", /No te están llegando por Telegram los avisos de PrintFlow desde el 12 de octubre a las 10:05 a\.m\.: falta la llave del bot en Supabase/.test(t) && /\bTelegram\b/.test(t) && /14.oct/.test(t),
    `el Despertador de Dirección: ${g ? "«" + t.slice(0, 200) + "»" : "no dice nada de Telegram"}`);
});
await caso("dsp-33-los-300-del-ctp", "rol=admin&avisos=ctp", async p => {
  const g = await losAvisos(p).count(), t = g ? (await losAvisos(p).first().innerText()).replace(/\s+/g, " ") : "";
  ok("dsp-33-los-300-del-ctp", /El CTP llegó a 300 m² de placa desde el mantenimiento del 25 de agosto\. Toca llamar a Scan Pro/.test(t) && /Mantenimiento del CTP/.test(t) && /13.oct/.test(t),
    `${g ? "«" + t.slice(0, 200) + "»" : "no dice nada del CTP"}`);
});
await caso("dsp-34-los-avisos-primero", "rol=admin&avisos=ambos", async p => {
  const v = await p.evaluate(() => { const d = document.querySelector("[role=dialog]"), g = [...d.querySelectorAll("[role=group]")], a = g.findIndex(x => /^Avisos/.test(x.getAttribute("aria-label") || ""));
    const r = a >= 0 && g[a].getBoundingClientRect(), o = [...d.querySelectorAll("button")].find(b => /P-06/.test(b.textContent))?.getBoundingClientRect(); return { a, n: a >= 0 ? g[a].querySelectorAll("[data-aviso]").length : 0, antes: !!r && !!o && r.bottom <= o.top + 1 }; });
  ok("dsp-34-los-avisos-primero", v.a === 0 && v.n === 2 && v.antes, v.a < 0 ? "sin grupo de avisos" : `el grupo de avisos es el ${v.a + 1}.º, con ${v.n}; ${v.antes ? "arriba de las órdenes" : "NO está arriba de las órdenes"}`);
});
await caso("dsp-35-la-cuenta-los-dice", "rol=admin&avisos=ambos", async p => {
  const t = await enLaVentana(p), ordenes = await dialogo(p).getByRole("button", { name: /P-06\d\d/ }).count();
  const m = /(\d+) avisos? y (\d+) pendientes esperan tu acción/.exec(t);
  ok("dsp-35-la-cuenta-los-dice", !!m && m[1] === "2" && Number(m[2]) === ordenes && ordenes > 0, `${m ? "«" + m[0] + "»" : "dice «" + ((/[^.]*(espera|esperan) tu acción/.exec(t) || ["nada"])[0]).trim().slice(-80) + "»"}; órdenes en la lista: ${ordenes}`);
});
await caso("dsp-36-solo-hay-avisos", "rol=admin&caso=sana&avisos=ctp", async p => {
  await espera(p, 1200);
  const abre = await abierto(p), t = abre ? await enLaVentana(p) : "";
  if (abre) await escribir(p, "SI ENTIENDO");
  ok("dsp-36-solo-hay-avisos", abre && /1 aviso para ti\./.test(t) && !/pendiente/.test(t) && !/Toca el/.test(t) && !(await abierto(p)), abre ? `sin órdenes paradas, sale con el aviso: «${t.slice(0, 160)}»; al confirmar ${(await abierto(p)) ? "NO se cierra" : "se cierra"}` : "sin órdenes paradas, el aviso NO sale");
}, { esperar: false });
await caso("dsp-37-al-confirmar-se-marcan-leidos", "rol=admin&avisos=ambos", async p => {
  const antes = await sinLeer(p); await escribir(p, "SI ENTIENDO");
  const m = await marcados(p), queda = await sinLeer(p);
  const campana = (await lineas(p, "campana ")).map(l => l.slice(8)).join(" | ");
  ok("dsp-37-al-confirmar-se-marcan-leidos", m.length === 1 && m[0] === "c1,t14" && antes === "c1,o1,o2,o4,t14" && queda === "o1,o2,o4" && campana === "c1,t14", `sin leer antes: ${antes}; marcados: ${m.join(" | ") || "ninguno"}; siguen sin leer (los que no enseñó): ${queda}; en la campana quedan leídos: ${campana || "ninguno"}`);
});
await caso("dsp-38-el-registro-dice-cuales", "rol=admin&avisos=ctp", async p => {
  const ordenes = await dialogo(p).getByRole("button", { name: /P-06\d\d/ }).count(); await escribir(p, "SI ENTIENDO");
  const r = await p.evaluate(() => window.__registro), a = (r?.p_items || []).find(x => /CTP/.test(x.pn || ""));
  ok("dsp-38-el-registro-dice-cuales", r?.p_items_count === ordenes + 1 && r.p_items.length === ordenes + 1 && /300 m²/.test(a?.why || ""), `el registro: ${r?.p_items_count} cosas (${ordenes} órdenes y 1 aviso); el aviso: ${JSON.stringify(a || null).slice(0, 120)}`);
});
await caso("dsp-39-la-que-se-repite-una-vez", "rol=admin&avisos=repetidos", async p => {
  const n = await p.locator("[data-aviso]").count(), t = n ? (await losAvisos(p).first().innerText()).replace(/\s+/g, " ") : "";
  await escribir(p, "SI ENTIENDO"); const m = await marcados(p);
  ok("dsp-39-la-que-se-repite-una-vez", n === 1 && /14.oct/.test(t) && m.length === 1 && m[0] === "t12,t13,t14", `la misma alarma de tres días: sale ${n} vez${n === 1 ? ", la más nueva (" + (/\d\d.oct[^A-Z]*m\./.exec(t) || ["?"])[0] + ")" : ""}; al confirmar marca ${m.join(" | ") || "ninguna"}`);
});
await caso("dsp-40-lo-demas-se-queda-en-la-campana", "rol=admin&avisos=otros", async p => {
  const t = await enLaVentana(p);
  ok("dsp-40-lo-demas-se-queda-en-la-campana", !/Telegram|300 m²|ANDRES MATA|\baviso/i.test(t) && (await losAvisos(p).count()) === 0 && (await marcados(p)).length === 0, `órdenes nuevas, uno ya leído y el de la campana de Germán: ${/Telegram|300 m²|ANDRES MATA|\baviso/i.test(t) ? "ENTRARON" : "no entran"}`);
});
for (const rol of ["secretaria", "german", "produccion"]) await caso("dsp-41-a-los-demas-no-" + rol, `rol=${rol}&avisos=ambos`, async p => {
  await espera(p, 900); const t = (await abierto(p)) ? await enLaVentana(p) : "";
  ok("dsp-41-a-los-demas-no-" + rol, !/Telegram|300 m²|\baviso/i.test(t) && (await lineas(p, "leer avisos")).length === 0, `${rol}: ${/Telegram|300 m²|\baviso/i.test(t) ? "le salen los de Dirección" : "sin avisos de Dirección"}; los pide ${(await lineas(p, "leer avisos")).length} veces`);
}, { esperar: false });
await caso("dsp-42-no-se-pudieron-leer", "rol=admin&avisos=ambos&lectura=avisos-falla", async p => {
  await espera(p, 1500); const abre = await abierto(p), t = abre ? await enLaVentana(p) : "", leyo = (await lineas(p, "leer avisos")).length;
  ok("dsp-42-no-se-pudieron-leer", abre && leyo >= 1 && /P-0616/.test(t) && !/\baviso/i.test(t), `la base no los da (los pidió ${leyo} veces): el Despertador ${abre ? "sale con sus órdenes" : "NO sale"}${/\baviso/i.test(t) ? " y habla de avisos" : ""}`);
}, { esperar: false });
await caso("dsp-43-no-contesta-y-no-se-queda-esperando", "rol=admin&avisos=ambos&lectura=avisos-nunca", async p => {
  const t0 = Date.now(), sale = await campo(p).waitFor({ timeout: 11000 }).then(() => true, () => false), s = (Date.now() - t0) / 1000, t = sale ? await enLaVentana(p) : "", leyo = (await lineas(p, "leer avisos")).length;
  ok("dsp-43-no-contesta-y-no-se-queda-esperando", sale && leyo >= 1 && s < 10 && /P-0616/.test(t), `la lectura de los avisos no contesta (pedida ${leyo} veces): el Despertador ${sale ? "sale a los " + s.toFixed(1) + " s con sus órdenes" : "NO sale"}`);
}, { esperar: false });
await caso("dsp-44-no-se-pudieron-marcar", "rol=admin&avisos=ctp&falla=marcar", async p => {
  const ordenes = await dialogo(p).getByRole("button", { name: /P-06\d\d/ }).count(); await escribir(p, "SI ENTIENDO");
  const cerro = !(await abierto(p)), n = await delBoton(p);
  ok("dsp-44-no-se-pudieron-marcar", cerro && n === ordenes + 1 && (await marcados(p)).length === 1, `la base no los marca: la ventana ${cerro ? "se cierra" : "NO se cierra"}; «Tus pendientes de hoy» cuenta ${n} (${ordenes} órdenes y el aviso, que sigue sin leer)`);
});
await caso("dsp-45-llega-uno-durante-el-dia", "rol=admin", async p => {
  await escribir(p, "SI ENTIENDO"); const antes = await delBoton(p);
  await p.evaluate(() => window.__llega({ id: "nuevo", type: "ctp_mantenimiento", message: "El CTP llegó a 300 m² de placa desde el mantenimiento del 25 de agosto. Toca llamar a Scan Pro para la visita de la póliza.", created_at: "2026-10-14T11:55:00-06:00" }));
  await espera(p, 400); const despues = await delBoton(p), solo = !(await abierto(p));
  await botonDelDia(p).first().click(); await espera(p, 400); const t = await enLaVentana(p); await p.keyboard.press("Escape"); await espera(p);
  ok("dsp-45-llega-uno-durante-el-dia", antes > 0 && despues === antes + 1 && solo && /300 m²/.test(t) && (await marcados(p)).length === 0, `ya confirmado: el botón pasa de ${antes} a ${despues}${solo ? "" : " y la ventana SE ABRIÓ SOLA"}; en «Tus pendientes de hoy» ${/300 m²/.test(t) ? "está" : "NO está"}; verlo ahí marca ${(await marcados(p)).length}`);
});
await caso("dsp-46-repasar-cuando-solo-hay-avisos", "rol=admin&caso=confirmado-sana&avisos=ctp", async p => {
  await espera(p, 1000); const n = await delBoton(p); let dentro = null, cerro = null;
  if (n) { await botonDelDia(p).first().click(); await espera(p, 400); dentro = await p.evaluate(() => !!document.querySelector("[role=dialog]")?.contains(document.activeElement)); await p.keyboard.press("Escape"); await espera(p); cerro = !(await p.getByRole("dialog").count()); }
  ok("dsp-46-repasar-cuando-solo-hay-avisos", n === 1 && dentro === true && cerro === true, `el botón cuenta ${n}; el teclado ${dentro ? "entra a la ventana" : "NO entra a la ventana"}; Esc ${cerro ? "la cierra" : "no la cierra"}`);
}, { esperar: false });
for (const [ancho, alto] of [[1366, 768], [1920, 1080], [390, 844]]) await caso("dsp-47-textos-largos-" + ancho, "rol=admin&avisos=largo", async p => {
  const r = await campo(p).boundingBox(), v = await p.evaluate(() => { const d = document.querySelector("[role=dialog]"); return { pagina: document.documentElement.scrollWidth > innerWidth + 1, adentro: [...d.querySelectorAll("*")].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "visible" && e.tagName !== "INPUT").length, n: d.querySelectorAll("[data-aviso]").length, se_sale: [...d.querySelectorAll("[data-aviso] *")].some(e => e.getBoundingClientRect().right > d.getBoundingClientRect().right) }; });
  ok("dsp-47-textos-largos-" + ancho, v.n === 3 && !!r && r.y >= 0 && r.y + r.height <= alto && !v.pagina && !v.adentro && !v.se_sale, `${v.n} avisos; el campo ${r ? "de " + Math.round(r.y) + " a " + Math.round(r.y + r.height) + " de " + alto : "no está"}${v.pagina || v.adentro || v.se_sale ? "; algo SE SALE a lo ancho" : "; nada se sale"}`);
}, { viewport: { width: ancho, height: alto } });
await caso("dsp-48-avisos-con-AA", "rol=admin&avisos=ambos", async p => {
  const m = await sinAA(p), n = await p.locator("[data-aviso]").count();
  ok("dsp-48-avisos-con-AA", n === 2 && m.length === 0, m.length ? "sin AA o de menos de 11 px: " + m.slice(0, 8).join(" | ") : n + " avisos, todo con AA");
});
await caso("dsp-49-ya-confirmo-hoy-y-llega-uno", "rol=admin&caso=confirmado&avisos=telegram", async p => {
  await espera(p, 1500); const abre = await abierto(p), n = await delBoton(p);
  ok("dsp-49-ya-confirmo-hoy-y-llega-uno", !abre && n === 7 && (await lineas(p, "leer avisos")).length >= 1, `ya confirmó hoy: la ventana ${abre ? "SALE otra vez" : "no sale"}; el botón cuenta ${n} (6 órdenes y el aviso)`);
}, { esperar: false });
await caso("dsp-50-dos-personas-dos-avisos", "rol=admin&avisos=personas", async p => {
  const t = await p.locator("[data-aviso]").allInnerTexts(); await escribir(p, "SI ENTIENDO");
  ok("dsp-50-dos-personas-dos-avisos", t.length === 2 && t.some(x => /A Noemí no le/.test(x) && /13.oct/.test(x)) && t.some(x => /A Karla no le/.test(x)) && (await marcados(p))[0] === "k1,n1,n2", `a Noemí (dos veces) y a Karla no les llega: ${t.length} avisos; al confirmar marca ${(await marcados(p)).join(" | ") || "ninguno"}`);
});
await caso("dsp-51-confirmar-de-corrido-marca-una-vez", "rol=admin&avisos=ambos", async p => {
  await campo(p).click(); await campo(p).pressSequentially("SI ENTIENDOO", { delay: 5 }); await espera(p, 800);
  ok("dsp-51-confirmar-de-corrido-marca-una-vez", (await marcados(p)).length === 1 && (await registros(p)) === 1, `«SI ENTIENDOO» de corrido: marca ${(await marcados(p)).length} vez, registra ${await registros(p)}`);
});
await caso("dsp-52-elegir-una-orden-con-avisos", "rol=admin&avisos=ambos", async p => {
  await p.locator("[data-aviso]").first().click().catch(() => {}); await p.getByText("P-0613", { exact: true }).first().click(); await espera(p, 150);
  await campo(p).pressSequentially("SI ENTIENDO", { delay: 15 }); await espera(p, 450);
  const abre = await lineas(p, "accion ");
  ok("dsp-52-elegir-una-orden-con-avisos", abre.length === 1 && abre[0] === "accion OP-P-0613 detail" && (await marcados(p)).length === 1, `tocar un aviso (no abre nada) y luego P-0613: ${abre.join(", ") || "no abre nada"}`);
});
await caso("dsp-54-el-que-entra-mientras-lo-lee", "rol=admin&avisos=ambos", async p => {
  const ordenes = await dialogo(p).getByRole("button", { name: /P-06\d\d/ }).count();
  await campo(p).pressSequentially("SI ENT", { delay: 15 });
  await p.evaluate(() => window.__llega({ id: "nuevo", type: "telegram_caido", message: "A Karla no le están llegando por Telegram los avisos de PrintFlow desde el 14 de octubre a las 10:05 a.m.: el bot está bloqueado o el chat se borró. En su campana sí están.", created_at: "2026-10-14T11:59:00-06:00" }));
  await espera(p, 400); const aLaVista = await p.locator("[data-aviso]").count(), v = await campo(p).inputValue();
  await campo(p).pressSequentially("IENDO", { delay: 15 }); await espera(p, 450);
  const m = await marcados(p), queda = await sinLeer(p), n = await delBoton(p);
  ok("dsp-54-el-que-entra-mientras-lo-lee", aLaVista === 2 && v === "SI ENT" && m.length === 1 && m[0] === "c1,t14" && /\bnuevo\b/.test(queda) && n === ordenes + 1, `entra uno a media frase (lo escrito sigue: «${v}»); a la vista ${aLaVista}; marca ${m.join(" | ") || "ninguno"}; el nuevo sigue sin leer (${queda}) y en «Tus pendientes de hoy» (${n}: ${ordenes} órdenes y él)`);
});
{ // los tipos son los que escribe la base: si uno cambia de nombre en su migración, su aviso dejaría de salir y nada más lo diría
  const raiz = new URL("../../", import.meta.url), app = fs.readFileSync(new URL("src/App.jsx", raiz), "utf8"), tipos = [...(/const AVISOS_AL_DESPERTADOR=\{([^}]*)\}/.exec(app)?.[1] || "").matchAll(/(\w+):/g)].map(m => m[1]).sort();
  const sql = ["v10.84.217_aviso_a_los_300_m2.sql", "v10.84.218_telegram_sin_n8n.sql"].map(f => fs.readFileSync(new URL("docs/migrations/" + f, raiz), "utf8")).join("\n"), escribe = [...new Set([...sql.matchAll(/\('admin', null, '(\w+)', v_msg/g)].map(m => m[1]))].sort();
  if (!process.env.SOLO || new RegExp(process.env.SOLO).test("dsp-53-los-tipos-que-escribe-la-base")) ok("dsp-53-los-tipos-que-escribe-la-base", tipos.length === 2 && JSON.stringify(tipos) === JSON.stringify(escribe), `App: ${tipos.join(", ") || "ninguno"}; la base: ${escribe.join(", ")}`);
}

// vuelta 2: por donde no se diseñó (escrita con el código hecho)
await caso("dsp-55-la-primera-lectura-falla-y-hay-avisos", "rol=admin&avisos=ambos&lectura=falla-primera", async p => {
  await espera(p, 1000); const antes = await abierto(p); await campo(p).waitFor({ timeout: 8000 }).catch(() => {}); await espera(p, 300);
  const t = (await abierto(p)) ? await enLaVentana(p) : "";
  ok("dsp-55-la-primera-lectura-falla-y-hay-avisos", !antes && /2 avisos y 6 pendientes/.test(t) && /P-0616/.test(t), `sin una lectura buena de las órdenes ${antes ? "YA SALIÓ (con los avisos solos: ese día no diría las órdenes)" : "no sale"}; con la buena, ${/2 avisos y 6 pendientes/.test(t) ? "sale con los 2 avisos y las 6 órdenes" : "«" + t.slice(0, 120) + "»"}`);
}, { esperar: false });
await caso("dsp-56-el-tab-cuando-solo-hay-avisos", "rol=admin&caso=sana&avisos=ctp", async p => {
  await campo(p).focus(); const fuera = [];
  for (let i = 0; i < 8; i++) { await p.keyboard.press(i % 3 === 2 ? "Shift+Tab" : "Tab"); await espera(p, 30); const d = await p.evaluate(() => { const a = document.activeElement; return !a || a === document.body ? "body" : a.closest("#barra,#lista") ? a.id || a.tagName : ""; }); if (d) fuera.push(d); }
  ok("dsp-56-el-tab-cuando-solo-hay-avisos", fuera.length === 0, fuera.length ? "el foco cayó en la app de atrás: " + [...new Set(fuera)].join(", ") : "el foco no sale de la ventana");
});
await caso("dsp-57-un-aviso-sin-texto-no-tumba-la-ventana", "rol=admin&avisos=nulo", async p => {
  const n = await p.locator("[data-aviso]").count(); await escribir(p, "SI ENTIENDO");
  ok("dsp-57-un-aviso-sin-texto-no-tumba-la-ventana", n === 1 && !(await abierto(p)) && (await marcados(p))[0] === "z1", `un aviso con el texto en nulo: ${n ? "sale con su título" : "no sale"}; la ventana ${(await abierto(p)) ? "NO se cierra" : "se cierra"}`);
});
await caso("dsp-58-lo-leen-en-otro-lado", "rol=admin&caso=confirmado-sana&avisos=ctp", async p => {
  await espera(p, 900); await botonDelDia(p).first().click(); await espera(p, 300); const antes = await enLaVentana(p);
  await p.evaluate(() => window.__leido("c1")); await espera(p, 400);
  const t = await enLaVentana(p), dentro = await p.evaluate(() => !!document.querySelector("[role=dialog]")?.contains(document.activeElement)); await p.keyboard.press("Escape"); await espera(p);
  ok("dsp-58-lo-leen-en-otro-lado", /1 aviso para ti/.test(antes) && /Ya no tienes pendientes/.test(t) && !/300 m²/.test(t) && dentro && !(await p.getByRole("dialog").count()) && !(await botonDelDia(p).count()), `con «Tus pendientes de hoy» abierto lo leen en la campana: dice «${(/Ya no tienes[^.]*\./.exec(t) || [t.slice(0, 80)])[0]}»; el teclado ${dentro ? "sigue adentro" : "SE SALIÓ"}; Esc la cierra y el botón se va`);
}, { esperar: false });
await caso("dsp-59-uno-de-hace-dos-meses", "rol=admin&avisos=viejo", async p => {
  const t = await enLaVentana(p);
  ok("dsp-59-uno-de-hace-dos-meses", !/Telegram/.test(t) && /6 pendientes esperan/.test(t), `una alarma de agosto que nadie leyó (si siguiera, habría una de ayer): ${/Telegram/.test(t) ? "SALE como si fuera de hoy" : "no sale"}`);
});

await browser.close();
for (const r of res) console.log(r);
const fallan = res.filter(r => r.startsWith("FALLA")).length;
console.log(`\ndespertador: ${res.length - fallan} pasan, ${fallan} fallan`);
process.exitCode = fallan ? 1 : 0;
