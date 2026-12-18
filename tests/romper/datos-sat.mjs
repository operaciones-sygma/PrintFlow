// Tratar de ROMPER los DATOS DEL SAT de cada producto del catálogo y el carrito que no vende como factura un producto sin ellos (v10.84.222, el camino del
// carrito, parte 3; Marcelo, 18-dic-2026: «sí, pásale la parte 1 a CobranzaFlow y empieza con la 3», con el producto sin clave que el carrito NO venda
// como factura y ofrezca «Ponerle sus datos» ahí mismo). El caso: el Flexrider nació el 23-nov sin datos del SAT, la F-437 salió con la clave genérica
// 82121500 y Karla volvió a vender para corregirla (OC-1314 → OC-1353). Cada caso afirma lo que DEBERÍA pasarle a Karla: una FALLA es un bug.
// Vuelta 1: escritas antes de cambiar la pantalla.
// En el banco (el de la venta de inventario, gen-venta-inventario.mjs): los productos de Cuadra con sus datos del SAT de producción; `sat=flexrider` agrega
// «ETIQUETA COLGANTE FLEXRIDER AZUL» como nació (sin datos), `sat=sin-pe` quita los de «Etiqueta colgante», `sat=mala-pe` le pone una clave de 7 números.
// Uso: node datos-sat.mjs <dir-capturas> [puerto=5495]   ·   SOLO=<regex> corre sólo los casos que coinciden
import { chromium } from "playwright";
import { NO_EMPEZO } from "../../scripts/reintento.mjs";
import { deFuera } from "../consola.mjs";
import fs from "node:fs";
const OUT = process.argv[2] || "."; const PORT = Number(process.argv[3] || 5495);
fs.mkdirSync(OUT, { recursive: true });
const res = [];
const ok = (n, c, x = "") => res.push((c ? "PASA  " : "FALLA ") + n + (x ? "  · " + x : ""));
let browser;
try { browser = await chromium.launch({ headless: true }); } catch { browser = await chromium.launch({ headless: true, channel: "chrome" }); }
async function caso(nombre, query, fn, { viewport = { width: 1366, height: 768 } } = {}) {
  if (process.env.SOLO && !new RegExp(process.env.SOLO).test(nombre)) return;
  const ctx = await browser.newContext({ viewport, timezoneId: "America/Mexico_City", locale: "es-MX" });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", e => errs.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error" && !deFuera(m)) errs.push("console: " + m.text()); });
  try {
    page.setDefaultTimeout(5000); page.setDefaultNavigationTimeout(30000);
    await page.goto(`http://127.0.0.1:${PORT}/?${query}`);
    await page.getByText("Inventario Cuadra").first().waitFor({ timeout: 30000 });
    await page.waitForTimeout(400);
    page.empezo = true;   // NO_EMPEZO: hasta aquí sólo se abrió la página
    await fn(page);
    const nativos = (await lineas(page, "alert:")).concat(await lineas(page, "confirm:"));
    if (nativos.length) ok(nombre + " · diálogo nativo", false, nativos.join(" ; ").slice(0, 200));
  } catch (e) { ok(nombre + " (la prueba se cayó)", false, e.message.split("\n")[0] + (page.empezo ? "" : "  " + NO_EMPEZO)); }
  if (errs.length) ok(nombre + " · errores de consola", false, errs.join(" ; ").slice(0, 300) + (page.empezo ? "" : "  " + NO_EMPEZO));
  await page.screenshot({ path: OUT + "/" + nombre + ".png" }).catch(() => {});
  await ctx.close();
}
const log = async p => (await p.textContent("#log")) || "";
const lineas = async (p, pref) => (await log(p)).split("\n").filter(l => l.startsWith(pref));
const espera = (p, ms = 250) => p.waitForTimeout(ms);
const ventas = async p => (await lineas(p, "db bulkSellFromStock ")).map(l => JSON.parse(l.slice("db bulkSellFromStock ".length)));
const ligadas = async p => (await lineas(p, "db venderLigando ")).map(l => JSON.parse(l.slice("db venderLigando ".length)));
const guardados = async p => (await lineas(p, "db guardarPrecioDeProducto ")).map(l => { const r = l.slice("db guardarPrecioDeProducto ".length); const i = r.indexOf(" "); return { id: r.slice(0, i), cambios: JSON.parse(r.slice(i + 1)) }; });
const altas = async p => (await lineas(p, "db saveClientProduct ")).map(l => JSON.parse(l.slice("db saveClientProduct ".length)));
const carrito = p => p.locator('[role="dialog"]').filter({ has: p.locator("h3", { hasText: "Carrito de venta" }) }).last();
const abrirCarrito = async p => { await p.getByRole("button", { name: /Carrito de venta/ }).click(); await carrito(p).waitFor(); await espera(p, 350); };
const agregar = async (p, nombre) => {
  const b = carrito(p).locator(`xpath=.//div[normalize-space(text())="${nombre}"]/ancestor::div[.//button[contains(., "Agregar")]][1]//button[contains(., "Agregar")]`).first();
  await b.click(); await espera(p, 150);
};
const esc = async p => { await p.evaluate(() => document.activeElement?.blur?.()); await p.keyboard.press("Escape"); await espera(p, 300); };
const rx = s => s.replace(/[()]/g, "\\$&");
const kilos = async (p, nombre, v) => { await p.getByLabel(new RegExp("^Kilos de " + rx(nombre))).fill(String(v)); await espera(p, 120); };
const piezas = async (p, nombre, v) => { await p.getByLabel(new RegExp("^Piezas de " + rx(nombre))).fill(String(v)); await espera(p, 120); };
const elegirCliente = async (p, nombre = "MANUFACTURERA DE BOTAS CUADRA") => {
  const s = p.locator("select").filter({ has: p.locator("option", { hasText: "MANUFACTURERA" }) }).first();
  await s.selectOption({ label: nombre }); await espera(p, 300);
};
const botonVender = p => carrito(p).getByRole("button", { name: /^(Vender|Vender y facturar|Vender y ligar)/ });
const textoDe = async loc => ((await loc.innerText().catch(() => "")) || "").replace(/\s+/g, " ");
const FLEX = "ETIQUETA COLGANTE FLEXRIDER AZUL";
// Una venta del Flexrider (100 piezas a su precio de lista, $7.51) a MANUFACTURERA
const ventaFlex = async p => { await abrirCarrito(p); await agregar(p, FLEX); await piezas(p, FLEX, 100); await elegirCliente(p); await espera(p, 300); };
// La venta típica de la tanda venta-inventario: 500 kg de China blanco y 10,000 etiquetas ($47,560.00 con IVA)
const ventaTipica = async p => {
  await abrirCarrito(p);
  await agregar(p, "China blanco (relleno)"); await agregar(p, "Etiqueta colgante");
  await kilos(p, "China blanco (relleno)", 500); await piezas(p, "Etiqueta colgante", 10000);
  await elegirCliente(p); await espera(p, 400);
};
// el botón del renglón del carrito y la ventana de los datos del SAT
const ponerDatos = (p, nombre) => carrito(p).getByRole("button", { name: new RegExp("^(Ponerle|Corregir) sus datos del SAT a " + rx(nombre)) });
const satDialogo = p => p.getByRole("dialog", { name: /Datos del SAT/ });
const precioDialogo = p => p.getByRole("dialog", { name: /Precio y nombre/ });
const campo = (d, etiqueta) => d.getByLabel(etiqueta);
const CLAVE = /^Clave del producto/, CUNIDAD = /^Clave de unidad/, NUNIDAD = /^Nombre de la unidad/, PIEZAS_U = /^Piezas por unidad/;
const valores = async d => Promise.all([CLAVE, CUNIDAD, NUNIDAD, PIEZAS_U].map(async e => (await campo(d, e).count()) ? await campo(d, e).first().inputValue() : null));
const copiarDe = async (d, nombre) => {
  const s = d.getByLabel(/^Copiar de otro producto/);
  const t = await s.locator("option", { hasText: nombre }).first().innerText();
  await s.selectOption({ label: t }); await d.page().waitForTimeout(200);
};
const guardar = d => d.getByRole("button", { name: /^Guardar/ });
const abrirSat = async (p, nombre = FLEX) => { const b = ponerDatos(p, nombre); if (!(await b.count())) return false; await b.click(); await satDialogo(p).waitFor({ timeout: 2000 }).catch(() => {}); await espera(p, 250); return (await satDialogo(p).count()) === 1; };
const abrirPrecio = async (p, nombre) => {
  const b = p.getByRole("button", { name: new RegExp("^Precio y nombre de " + rx(nombre)) });
  if (!(await b.count())) return false;
  await b.click(); await precioDialogo(p).waitFor(); await espera(p, 200); return true;
};
const pie = p => carrito(p).locator("#pf-venta-falta");
// la tarjeta de un producto en el catálogo: el div más adentro que tiene su nombre y su renglón de los datos del SAT (sin ese renglón, no la encuentra)
const tarjeta = (p, nombre) => p.locator(`xpath=//div[.//div[normalize-space(text())="${nombre}"]][.//div[@data-sat-producto]]`).last();
const seVe = async loc => {
  if (!(await loc.count())) return false;
  const r = await loc.first().boundingBox(); if (!r) return false;
  const v = loc.first().page().viewportSize();
  return r.y >= 0 && r.y + r.height <= v.height && r.x >= 0 && r.x + r.width <= v.width;
};
// 🔑 lo que de verdad se ve: el elemento que está en el centro del botón ES el botón (una caja con su propio desplazamiento lo puede tapar aunque quede
//   dentro de la pantalla: así quedó cortado «Ponerle sus datos» en la lista del carrito a 1366, y `seVe` decía que sí)
const seVeDeVerdad = async loc => (await seVe(loc)) && await loc.first().evaluate(el => { const r = el.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && (e === el || el.contains(e)); });
const sinAA = (p, sel = null) => p.evaluate(sel => {
  const nums = c => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const fondo = el => { const capas = []; for (let x = el; x; x = x.parentElement) { const v = nums(getComputedStyle(x).backgroundColor); if (v.length === 3 || (v.length === 4 && v[3] >= 0.999)) { capas.push([v[0], v[1], v[2], 1]); break; } if (v.length === 4 && v[3] > 0) capas.push(v); }
    let c = [255, 255, 255]; for (let i = capas.length - 1; i >= 0; i--) { const [r, g, b, a] = capas[i]; c = [r * a + c[0] * (1 - a), g * a + c[1] * (1 - a), b * a + c[2] * (1 - a)]; } return c; };
  const propio = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();
  const malos = [];
  const raiz = (sel && document.querySelector(sel)) || document.getElementById("root");
  for (const el of raiz.querySelectorAll("*")) {
    if (el.closest("#log,#barra,input,textarea,select,option")) continue;
    const t = propio(el); if (!t || !el.getClientRects().length) continue;
    const s = getComputedStyle(el); if (s.visibility === "hidden" || Number(s.opacity) === 0) continue;
    if (el.closest("button[disabled]")) continue;
    const a = lum(nums(s.color)), b = lum(fondo(el)), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const grande = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && Number(s.fontWeight) >= 700);
    if (k < (grande ? 3 : 4.5) || parseFloat(s.fontSize) < 10) malos.push(t.slice(0, 26) + " " + k.toFixed(1) + (parseFloat(s.fontSize) < 10 ? " (" + s.fontSize + ")" : ""));
  }
  return [...new Set(malos)];
}, sel);

// ── vuelta 1: escritas antes de cambiar la pantalla ───────────────────────────────────────────────────────────────────────────────
// el carrito: como factura nueva, un producto sin datos del SAT no se vende
await caso("sat-01-sin-datos-no-se-vende-como-factura", "sat=flexrider", async p => {
  await ventaFlex(p);
  const b = botonVender(p), habil = await b.isEnabled().catch(() => true);
  await b.click({ force: true, timeout: 1500 }).catch(() => {}); await espera(p, 600);
  const v = await ventas(p), t = await textoDe(carrito(p));
  ok("sat-01-sin-datos-no-se-vende-como-factura", !habil && v.length === 0 && /Sin datos del SAT/i.test(t) && /82121500/.test(t),
    `el Flexrider sin datos del SAT como factura: el botón ${habil ? "SE PUEDE apretar" : "apagado"}, ${v.length} venta(s) mandada(s); el carrito ${/Sin datos del SAT/i.test(t) ? "lo dice" : "NO dice que le faltan los datos del SAT"}${/82121500/.test(t) ? "" : " ni la clave genérica"}`);
});
await caso("sat-02-dice-por-que-junto-al-boton", "sat=flexrider", async p => {
  await ventaFlex(p);
  const t = await textoDe(pie(p)), desc = await botonVender(p).getAttribute("aria-describedby").catch(() => null);
  ok("sat-02-dice-por-que-junto-al-boton", t.includes(FLEX) && /datos del SAT/.test(t) && /Ponerle sus datos/.test(t) && desc === "pf-venta-falta",
    `junto al botón: «${t.slice(0, 160)}»; el botón ${desc === "pf-venta-falta" ? "lo nombra" : "no lo nombra (aria-describedby " + desc + ")"}`);
});
await caso("sat-03-ponerle-sus-datos-abre-encima", "sat=flexrider", async p => {
  await ventaFlex(p);
  const hay = await abrirSat(p);
  const titulo = hay ? await textoDe(satDialogo(p).locator("h3").first()) : "", carritos = await carrito(p).count(), renglon = await p.getByLabel(new RegExp("^Piezas de " + FLEX)).count();
  ok("sat-03-ponerle-sus-datos-abre-encima", hay && titulo.includes(FLEX) && carritos === 1 && renglon === 1,
    !hay ? "NO hay «Ponerle sus datos» en el renglón del Flexrider (o no abre su ventana)" : `la ventana dice «${titulo}»; el carrito ${carritos ? "sigue abierto" : "SE CERRÓ"} ${renglon ? "con su renglón" : "SIN el renglón"}`);
});
await caso("sat-04-copiar-guardar-y-vender", "sat=flexrider", async p => {
  await ventaFlex(p);
  let vals = [], g = null, habil = false;
  if (await abrirSat(p)) {
    const d = satDialogo(p);
    await copiarDe(d, "Etiqueta colgante").catch(() => {});
    vals = await valores(d);
    await guardar(d).click(); await espera(p, 700);
    g = (await guardados(p))[0];
    habil = await botonVender(p).isEnabled().catch(() => false);
    if (habil) { await botonVender(p).click(); await espera(p, 700); }
  }
  const v = (await ventas(p))[0], cerrada = (await satDialogo(p).count()) === 0;
  const s = g?.cambios?.specs || {};
  const bien = g && g.id === "pf" && g.cambios.unit_price === 7.51 && s.nombre_factura === FLEX && JSON.stringify(s.cfdi) === JSON.stringify({ clave_prod_serv: "55121600", clave_unidad: "H87", unidad: "PIEZA", piezas_por_unidad: 1 });
  ok("sat-04-copiar-guardar-y-vender", JSON.stringify(vals) === JSON.stringify(["55121600", "H87", "PIEZA", "1"]) && bien && cerrada && habil && !!v && v.items.length === 1 && v.items[0].client_product_id === "pf" && v.items[0].qty === 100 && Math.abs(v.items[0].amount - 751) < 0.005,
    `copiar de «Etiqueta colgante» llenó ${JSON.stringify(vals)}; guardó ${g ? JSON.stringify(g.cambios) : "nada"}; la ventana ${cerrada ? "se cerró" : "sigue abierta"}; el botón ${habil ? "se encendió" : "SIGUE apagado"}; venta ${v ? JSON.stringify(v.items) : "ninguna"}`);
});
await caso("sat-05-remision-no-pide-datos", "sat=flexrider", async p => {
  await ventaFlex(p);
  await carrito(p).getByRole("button", { name: /^Remisión$/ }).click(); await espera(p, 400);
  const t = await textoDe(carrito(p)), habil = await botonVender(p).isEnabled().catch(() => false);
  if (habil) { await botonVender(p).click(); await espera(p, 700); }
  const v = (await ventas(p))[0];
  ok("sat-05-remision-no-pide-datos", habil && !/Sin datos del SAT/i.test(t) && !!v && v.invoice_type === "remision",
    `como remisión: ${/Sin datos del SAT/i.test(t) ? "PIDE los datos del SAT (la remisión no lleva CFDI)" : "no los pide"}; el botón ${habil ? "encendido" : "apagado"}; ${v ? "vendió " + v.invoice_type : "no vendió"}`);
});
await caso("sat-06-ligar-a-una-hecha-por-adelantado-no-los-pide", "sat=sin-pe&adelantadas=igual", async p => {
  await ventaTipica(p);
  const t = await textoDe(carrito(p)), b = botonVender(p), nombre = await b.innerText().catch(() => ""), habil = await b.isEnabled().catch(() => false);
  if (habil) { await b.click(); await espera(p, 700); }
  const l = (await ligadas(p))[0];
  ok("sat-06-ligar-a-una-hecha-por-adelantado-no-los-pide", /Vender y ligar F-234/.test(nombre) && habil && !/Sin datos del SAT/i.test(t) && !!l,
    `ligando F-234 (ya existe: no se acuña otra): el botón «${nombre.trim()}» ${habil ? "encendido" : "apagado"}; ${/Sin datos del SAT/i.test(t) ? "PIDE los datos del SAT" : "no los pide"}; ${l ? "ligó" : "no ligó"}`);
});
await caso("sat-07-no-es-de-esta-venta-los-vuelve-a-pedir", "sat=sin-pe&adelantadas=igual", async p => {
  await ventaTipica(p);
  await carrito(p).getByRole("button", { name: /No es de esta venta/ }).click(); await espera(p, 500);
  const t = await textoDe(carrito(p)), habil = await botonVender(p).isEnabled().catch(() => true), pd = await ponerDatos(p, "Etiqueta colgante").count();
  ok("sat-07-no-es-de-esta-venta-los-vuelve-a-pedir", !habil && /Sin datos del SAT/i.test(t) && pd === 1,
    `con «No es de esta venta» (factura nueva) y la etiqueta sin datos: el botón ${habil ? "SE PUEDE apretar" : "apagado"}; ${/Sin datos del SAT/i.test(t) ? "lo dice" : "no lo dice"}; ${pd ? "con" : "sin"} «Ponerle sus datos»`);
});
await caso("sat-08-datos-que-no-sirven-tambien-frenan", "sat=mala-pe", async p => {
  await ventaTipica(p);
  const t = await textoDe(carrito(p)), habil = await botonVender(p).isEnabled().catch(() => true), pd = await ponerDatos(p, "Etiqueta colgante").count();
  ok("sat-08-datos-que-no-sirven-tambien-frenan", !habil && /no sirven/i.test(t) && /82121500/.test(t) && pd === 1,
    `la etiqueta con una clave de 7 números (la siembra no la usaría): el botón ${habil ? "SE PUEDE apretar" : "apagado"}; ${/no sirven/i.test(t) ? "dice que no sirven" : "NO dice que sus datos no sirven"}; ${pd ? "ofrece corregirlos" : "no ofrece corregirlos"}`);
});
await caso("sat-09-dos-sin-datos-uno-y-luego-otro", "sat=flexrider,sin-pe", async p => {
  await abrirCarrito(p); await agregar(p, FLEX); await agregar(p, "Etiqueta colgante");
  await piezas(p, FLEX, 100); await piezas(p, "Etiqueta colgante", 200); await elegirCliente(p); await espera(p, 300);
  const antes = (await ponerDatos(p, FLEX).count()) + (await ponerDatos(p, "Etiqueta colgante").count());
  let foco = "", habil1 = true, habil2 = false;
  if (await abrirSat(p, FLEX)) {
    await copiarDe(satDialogo(p), "Cordón para Etiqueta").catch(() => {}); await guardar(satDialogo(p)).click(); await espera(p, 700);   // la etiqueta no tiene: se copia del cordón
    // 🔧 Corregido con el sabotaje s04: leía el texto de lo que tuviera el foco, y con el foco perdido en <body> el texto de toda la página trae «Etiqueta
    //   colgante» (la prueba pasaba sin el arreglo). Ahora, el nombre del botón que tiene el foco
    foco = await p.evaluate(() => document.activeElement?.getAttribute("aria-label") || "(" + (document.activeElement?.tagName || "nada") + ")");
    habil1 = await botonVender(p).isEnabled().catch(() => true);
    if (await abrirSat(p, "Etiqueta colgante")) { await copiarDe(satDialogo(p), "Soporte 3-25").catch(() => {}); await guardar(satDialogo(p)).click(); await espera(p, 700); }
    habil2 = await botonVender(p).isEnabled().catch(() => false);
  }
  ok("sat-09-dos-sin-datos-uno-y-luego-otro", antes === 2 && !habil1 && /^Ponerle sus datos del SAT a Etiqueta colgante/.test(foco) && habil2,
    `${antes} de 2 renglones piden sus datos; con el Flexrider listo el botón ${habil1 ? "YA se encendía (falta la etiqueta)" : "sigue apagado"} y el foco va a «${String(foco).slice(0, 60)}»; con los dos, ${habil2 ? "se enciende" : "SIGUE apagado"}`);
});
await caso("sat-10-esc-con-cambios-pregunta-y-cierra-solo-esa", "sat=flexrider", async p => {
  await ventaFlex(p);
  let pregunta = false, sigue = false, cierra = false;
  if (await abrirSat(p)) {
    const d = satDialogo(p);
    await campo(d, CLAVE).fill("55121600"); await esc(p);
    pregunta = /Salir sin guardar/.test(await textoDe(d));
    if (pregunta) {
      await d.getByRole("button", { name: /Seguir editando/ }).click(); await espera(p, 200);
      sigue = (await campo(d, CLAVE).inputValue()) === "55121600";
      await esc(p); await d.getByRole("button", { name: /^Salir sin guardar/ }).click(); await espera(p, 300);
      cierra = (await satDialogo(p).count()) === 0 && (await carrito(p).count()) === 1;
    }
  }
  ok("sat-10-esc-con-cambios-pregunta-y-cierra-solo-esa", pregunta && sigue && cierra && (await guardados(p)).length === 0,
    `Esc con la clave escrita: ${pregunta ? "pregunta" : "NO pregunta"}; «Seguir editando» ${sigue ? "deja lo escrito" : "no lo deja"}; «Salir sin guardar» ${cierra ? "cierra sólo esa ventana" : "no cierra bien (o se lleva el carrito)"}`);
});
await caso("sat-11-esc-sin-cambios-cierra-solo-esa", "sat=flexrider", async p => {
  await ventaFlex(p);
  const hay = await abrirSat(p); if (hay) await esc(p);
  const n = await satDialogo(p).count(), c = await carrito(p).count();
  ok("sat-11-esc-sin-cambios-cierra-solo-esa", hay && n === 0 && c === 1, !hay ? "no se abrió la ventana" : `Esc sin cambios: la ventana ${n ? "sigue" : "se cerró"} y el carrito ${c ? "sigue" : "SE CERRÓ"}`);
});
await caso("sat-12-doble-clic-guarda-una-vez", "sat=flexrider&lento=1", async p => {
  await ventaFlex(p);
  if (await abrirSat(p)) { await copiarDe(satDialogo(p), "Etiqueta colgante").catch(() => {}); await guardar(satDialogo(p)).dblclick(); await espera(p, 2200); }
  const g = await guardados(p);
  ok("sat-12-doble-clic-guarda-una-vez", g.length === 1, `doble clic en «Guardar»: ${g.length} guardado(s)`);
});
await caso("sat-13-la-base-no-guarda", "sat=flexrider&falla=precio", async p => {
  await ventaFlex(p);
  let sigue = false, alerta = "", vals = [];
  if (await abrirSat(p)) {
    const d = satDialogo(p);
    await copiarDe(d, "Etiqueta colgante").catch(() => {}); await guardar(d).click(); await espera(p, 600);
    sigue = (await satDialogo(p).count()) === 1; alerta = sigue ? await textoDe(d.getByRole("alert")) : ""; vals = sigue ? await valores(d) : [];
  }
  const habil = await botonVender(p).isEnabled().catch(() => true);
  ok("sat-13-la-base-no-guarda", sigue && /No se guard/.test(alerta) && vals[0] === "55121600" && !habil,
    `la base no guarda: la ventana ${sigue ? "se queda" : "se cerró"}; ${alerta ? "dice «" + alerta.slice(0, 80) + "»" : "no dice nada"}; lo escrito ${vals[0] === "55121600" ? "se queda" : "se perdió"}; el carrito ${habil ? "YA deja vender" : "sigue frenado"}`);
});
await caso("sat-14-alguien-mas-lo-cambio-volver-a-leer", "sat=flexrider&falla=cambiado-una", async p => {
  await ventaFlex(p);
  let dice = false, vals = [], g = 0, habil = false, hay = false;
  if (await abrirSat(p)) {
    const d = satDialogo(p);
    await copiarDe(d, "Soporte 3-25").catch(() => {}); await guardar(d).click(); await espera(p, 600);
    dice = /Alguien más cambió este producto/.test(await textoDe(d));
    const v = d.getByRole("button", { name: /^Volver a leer/ }); hay = (await v.count()) === 1;
    if (hay) { await v.click(); await espera(p, 700); vals = await valores(satDialogo(p)); }
    g = (await guardados(p)).length;
    if (await satDialogo(p).count()) { await esc(p); await espera(p, 200); if (await satDialogo(p).count()) await satDialogo(p).getByRole("button", { name: /^Salir sin guardar|^Cancelar/ }).first().click().catch(() => {}); }
    await espera(p, 300); habil = await botonVender(p).isEnabled().catch(() => false);
  }
  ok("sat-14-alguien-mas-lo-cambio-volver-a-leer", dice && hay && vals[0] === "55121600" && g === 1 && habil,
    `otro le puso datos mientras: ${dice ? "lo dice" : "NO lo dice"}; ${hay ? "«Volver a leer»" : "SIN «Volver a leer»"} ${vals.length ? "trae " + JSON.stringify(vals) : ""}; ${g} intento(s) de guardar (debe 1: no pisa lo del otro); el carrito ${habil ? "ya deja vender" : "sigue frenado"}`);
});
await caso("sat-15-volver-a-leer-que-falla", "sat=flexrider&falla=cambiado-y-lectura", async p => {
  await ventaFlex(p);
  let dice = false, vals = [];
  if (await abrirSat(p)) {
    const d = satDialogo(p);
    await copiarDe(d, "Soporte 3-25").catch(() => {}); await guardar(d).click(); await espera(p, 600);
    const v = () => satDialogo(p).getByRole("button", { name: /^Volver a leer/ });
    if (await v().count()) { await v().click(); await espera(p, 700); dice = /No se pudo volver a leer/.test(await textoDe(satDialogo(p))); }
    if (await v().count()) { await v().click(); await espera(p, 700); vals = await valores(satDialogo(p)); }
  }
  ok("sat-15-volver-a-leer-que-falla", dice && vals[0] === "55121600",
    `la relectura falla: ${dice ? "lo dice" : "NO lo dice"}; al repetirla ${vals.length ? "trae " + JSON.stringify(vals) : "no trae nada"}`);
});
await caso("sat-16-lo-mal-escrito-no-se-guarda-y-dice-por-que", "sat=flexrider", async p => {
  await ventaFlex(p);
  const r = {};
  if (await abrirSat(p)) {
    const d = satDialogo(p), prueba = async (k, e, v, re) => {
      await campo(d, CLAVE).fill("55121600"); await campo(d, CUNIDAD).fill("H87"); await campo(d, PIEZAS_U).fill("1");
      await campo(d, e).fill(v); await espera(p, 150);
      r[k] = !(await guardar(d).isEnabled()) && re.test(await textoDe(d)) && (await campo(d, e).getAttribute("aria-invalid")) === "true";
    };
    await prueba("clave7", CLAVE, "5512160", /8 números/);
    await prueba("unidad4", CUNIDAD, "KGMS", /1 a 3 letras o números/);
    await prueba("comas", PIEZAS_U, "1,000", /Sin comas/);
    await prueba("cero", PIEZAS_U, "0", /más de 0/);
    await campo(d, CLAVE).fill("55121600"); await campo(d, CUNIDAD).fill("h87"); await campo(d, PIEZAS_U).fill(""); await espera(p, 150);
    r.minusculas = (await campo(d, CUNIDAD).inputValue()) === "H87" && await guardar(d).isEnabled();
  }
  ok("sat-16-lo-mal-escrito-no-se-guarda-y-dice-por-que", Object.keys(r).length === 5 && Object.values(r).every(Boolean) && (await guardados(p)).length === 0,
    `cada caso (no se guarda y dice por qué): ${JSON.stringify(r)}`);
});
await caso("sat-17-vacia-no-se-guarda-desde-el-carrito", "sat=flexrider", async p => {
  await ventaFlex(p);
  let habil = true, dice = false;
  if (await abrirSat(p)) { const d = satDialogo(p); habil = await guardar(d).isEnabled(); dice = /Escribe sus datos o cópialos de otro producto/.test(await textoDe(d)); }
  ok("sat-17-vacia-no-se-guarda-desde-el-carrito", !habil && dice, `vacía: «Guardar» ${habil ? "SE PUEDE apretar" : "apagado"}; ${dice ? "dice qué hacer" : "no dice qué hacer"}`);
});
await caso("sat-18-se-copia-de-los-que-tienen", "sat=flexrider", async p => {
  await ventaFlex(p);
  let ops = [];
  if (await abrirSat(p)) ops = (await satDialogo(p).getByLabel(/^Copiar de otro producto/).locator("option").allInnerTexts()).map(s => s.trim()).filter(s => s && !/^Elegir/.test(s));
  const nombres = ["China blanco (relleno)", "China impreso", "Cordón para Etiqueta", "Etiqueta colgante", "Soporte 3-25 (grande)"];
  ok("sat-18-se-copia-de-los-que-tienen", ops.length === 5 && nombres.every(n => ops.some(o => o.startsWith(n))) && !ops.some(o => o.includes(FLEX)) && ops.some(o => /55121600 · H87 \(PIEZA\)/.test(o)),
    `«Copiar de otro producto» ofrece ${JSON.stringify(ops)}`);
});

// «Precio y nombre»: los datos del SAT con el precio y el nombre
await caso("sat-19-precio-y-nombre-ensena-sus-datos", "", async p => {
  const hay = await abrirPrecio(p, "Etiqueta colgante");
  const vals = hay ? await valores(precioDialogo(p)) : [];
  ok("sat-19-precio-y-nombre-ensena-sus-datos", JSON.stringify(vals) === JSON.stringify(["55121600", "H87", "PIEZA", "1"]), `«Precio y nombre» de la etiqueta trae ${JSON.stringify(vals)}`);
});
await caso("sat-20-cambiar-sus-datos-conserva-lo-demas", "", async p => {
  let g = null;
  if (await abrirPrecio(p, "China blanco (relleno)")) {
    const d = precioDialogo(p);
    if (await campo(d, CLAVE).count()) { await campo(d, CLAVE).fill("14111500"); await espera(p, 150); await guardar(d).click(); await espera(p, 600); }
    g = (await guardados(p))[0];
  }
  const s = g?.cambios?.specs || {};
  ok("sat-20-cambiar-sus-datos-conserva-lo-demas", !!g && g.cambios.unit_price === 40 && s.cfdi?.clave_prod_serv === "14111500" && s.cfdi?.clave_unidad === "KGM" && s.cfdi?.piezas_por_unidad === 80
    && s.sell_unit === "kg" && s.units_per_kg === 80 && s.nombre_factura === "PAPEL KRAFT PARA RELLENAR 25" && s.nombre_factura_cliente?.["c-fac"] === "PAPEL KRAFT BLANCO PARA RELLENO",
    g ? `guarda ${JSON.stringify(g.cambios)}` : "no guardó (¿no hay campos del SAT en «Precio y nombre»?)");
});
await caso("sat-21-quitar-sus-datos", "", async p => {
  let g = null, tarjetaT = "";
  if (await abrirPrecio(p, "Etiqueta colgante")) {
    const d = precioDialogo(p);
    if (await campo(d, CLAVE).count()) { for (const e of [CLAVE, CUNIDAD, NUNIDAD, PIEZAS_U]) await campo(d, e).fill(""); await espera(p, 150); await guardar(d).click(); await espera(p, 800); }
    g = (await guardados(p))[0];
  }
  tarjetaT = await textoDe(tarjeta(p, "Etiqueta colgante"));
  ok("sat-21-quitar-sus-datos", !!g && !("cfdi" in (g.cambios.specs || {})) && g.cambios.specs?.nombre_factura === "ETIQUETA CUADRA COLGANTE 25 CR" && /Sin datos del SAT/.test(tarjetaT),
    g ? `guarda ${JSON.stringify(g.cambios.specs)}; la tarjeta ${/Sin datos del SAT/.test(tarjetaT) ? "dice «Sin datos del SAT»" : "no lo dice"}` : "no guardó");
});
await caso("sat-22-cambiar-el-precio-sin-tocar-datos-que-no-sirven", "sat=mala-pe", async p => {
  let g = null, dice = false;
  if (await abrirPrecio(p, "Etiqueta colgante")) {
    const d = precioDialogo(p);
    dice = /no sirven/i.test(await textoDe(d));
    await d.getByLabel(/^Precio de lista/).fill("2.30"); await espera(p, 150);
    if (await guardar(d).isEnabled()) { await guardar(d).click(); await espera(p, 600); }
    g = (await guardados(p))[0];
  }
  ok("sat-22-cambiar-el-precio-sin-tocar-datos-que-no-sirven", dice && !!g && g.cambios.unit_price === 2.3 && g.cambios.specs?.cfdi?.clave_prod_serv === "5512160",
    `con los datos guardados que no sirven: ${dice ? "lo dice" : "NO lo dice"}; cambiar sólo el precio ${g ? "guarda " + JSON.stringify(g.cambios) : "NO se puede guardar"} (lo del SAT se queda como estaba hasta que lo corrijan)`);
});
await caso("sat-23-kgm-con-otras-piezas-avisa", "sat=kgm100", async p => {
  let t = "", habil = false;
  if (await abrirPrecio(p, "China blanco (relleno)")) { const d = precioDialogo(p); t = await textoDe(d); await d.getByLabel(/^Precio de lista/).fill("41"); await espera(p, 150); habil = await guardar(d).isEnabled(); }
  ok("sat-23-kgm-con-otras-piezas-avisa", /80 piezas por kilo/.test(t) && habil, `KGM con 100 piezas por unidad y el carrito a 80 por kilo: ${/80 piezas por kilo/.test(t) ? "avisa" : "NO avisa"}; ${habil ? "sin frenar" : "FRENA"}`);
});
await caso("sat-24-la-tarjeta-dice-sus-datos", "sat=flexrider", async p => {
  const e = await textoDe(tarjeta(p, "Etiqueta colgante")), f = await textoDe(tarjeta(p, FLEX)), c = await textoDe(tarjeta(p, "China blanco (relleno)"));
  ok("sat-24-la-tarjeta-dice-sus-datos", /55121600 · H87 \(PIEZA\)/.test(e) && /Sin datos del SAT/.test(f) && /60121117 · KGM \(KILOGRAMOS\) · 80 piezas por unidad/.test(c) && /Precio y nombre/.test(f),
    `la etiqueta: «${(e.match(/[^·]*SAT[^]{0,60}/) || [""])[0].trim()}»; el Flexrider: ${/Sin datos del SAT/.test(f) ? "«Sin datos del SAT»" : "NO dice que le faltan"}; el papel: ${/80 piezas por unidad/.test(c) ? "con sus kilos" : "sin sus 80 piezas por unidad"}`);
});
await caso("sat-25-gerardo-los-ve-y-no-los-cambia", "rol=produccion&sat=flexrider", async p => {
  const t = await textoDe(p.getByRole("dialog", { name: /Inventario Cuadra/ }));
  const n = await p.getByRole("button", { name: /^Precio y nombre/ }).count();
  ok("sat-25-gerardo-los-ve-y-no-los-cambia", /55121600 · H87 \(PIEZA\)/.test(t) && /Sin datos del SAT/.test(t) && !/Precio y nombre/.test(t) && n === 0,
    `Gerardo ${/Sin datos del SAT/.test(t) ? "ve qué falta" : "no ve qué falta"}; ${/Precio y nombre/.test(t) ? "se le dice «Precio y nombre», que no tiene" : "no se le manda a un botón que no tiene"}; ${n} botón(es) para cambiarlos`);
});

// el alta del producto nuevo: ahí nació el Flexrider sin sus datos
const nuevoProducto = async p => {
  await p.getByRole("button", { name: /Nuevo Producto/ }).click(); await espera(p, 400);
  await p.locator("select").filter({ has: p.locator("option", { hasText: "MANUFACTURERA" }) }).first().selectOption({ index: 1 });
  await p.getByPlaceholder(/Tarjeta Presentación/).fill("ETIQUETA COLGANTE ROJA"); await espera(p, 150);
};
const altaDialogo = p => p.getByRole("dialog", { name: /Nuevo Producto/ });
await caso("sat-26-alta-con-datos-copiados", "", async p => {
  await nuevoProducto(p);
  const d = altaDialogo(p), hay = await d.count() ? await d.getByLabel(/^Copiar de otro producto/).count() : 0;
  if (hay) { await copiarDe(d, "Etiqueta colgante"); await guardar(d).click(); await espera(p, 500); }
  const a = (await altas(p))[0];
  ok("sat-26-alta-con-datos-copiados", !!a && JSON.stringify(a.specs?.cfdi) === JSON.stringify({ clave_prod_serv: "55121600", clave_unidad: "H87", unidad: "PIEZA", piezas_por_unidad: 1 }),
    !hay ? "el alta NO ofrece los datos del SAT (así nació el Flexrider)" : a ? `da de alta ${JSON.stringify(a.specs)}` : "no dio de alta");
});
await caso("sat-27-alta-sin-datos-como-siempre", "", async p => {
  await nuevoProducto(p);
  await p.getByRole("button", { name: /^Guardar/ }).click(); await espera(p, 500);
  const a = (await altas(p))[0];
  ok("sat-27-alta-sin-datos-como-siempre", !!a && !("specs" in a), a ? `da de alta ${JSON.stringify(a)} (sin specs: sin nombre ni datos, la base pone {})` : "no dio de alta");
});
await caso("sat-28-alta-con-datos-a-medias-no-se-guarda", "", async p => {
  await nuevoProducto(p);
  const d = altaDialogo(p); let habil = true, dice = false;
  if (await d.count() && await campo(d, CLAVE).count()) { await campo(d, CLAVE).fill("55121600"); await espera(p, 150); habil = await guardar(d).isEnabled(); dice = /Falta la clave de unidad/.test(await textoDe(d)); }
  ok("sat-28-alta-con-datos-a-medias-no-se-guarda", !habil && dice && (await altas(p)).length === 0, `sólo la clave del producto: «Guardar» ${habil ? "SE PUEDE apretar" : "apagado"}; ${dice ? "dice qué falta" : "no dice qué falta"}`);
});
await caso("sat-29-alta-esc-con-algo-escrito-pregunta", "", async p => {
  await nuevoProducto(p);
  await esc(p);
  const d = altaDialogo(p), sigue = await d.count(), pregunta = sigue ? /Salir sin guardar/.test(await textoDe(d)) : false;
  ok("sat-29-alta-esc-con-algo-escrito-pregunta", sigue === 1 && pregunta, `Esc con el nombre escrito: ${sigue ? (pregunta ? "pregunta" : "no pregunta") : "CIERRA y se pierde lo escrito"}`);
});

// a 1366 y 1920: se ve y se lee
for (const [nombre, ancho, alto] of [["1366", 1366, 768], ["1920", 1920, 1080]]) {
  await caso(`sat-30-el-renglon-se-ve-y-se-lee-${nombre}`, "sat=flexrider", async p => {
    await ventaFlex(p);
    const b = ponerDatos(p, FLEX), visible = await seVeDeVerdad(b), malos = await b.count() ? await sinAA(p, '[role="dialog"][aria-labelledby="pf-venta-titulo"]') : ["no hay renglón que medir"];
    ok(`sat-30-el-renglon-se-ve-y-se-lee-${nombre}`, visible && malos.length === 0, `«Ponerle sus datos» ${visible ? "a la vista" : "NO se ve"}; ${malos.length ? "sin AA: " + malos.slice(0, 6).join(" | ") : "se lee"}`);
  }, { viewport: { width: ancho, height: alto } });
  await caso(`sat-31-la-ventana-cabe-y-se-lee-${nombre}`, "sat=flexrider", async p => {
    await ventaFlex(p);
    const hay = await abrirSat(p);
    if (hay) { await copiarDe(satDialogo(p), "China blanco"); await espera(p, 200); }
    const g = hay ? await seVe(guardar(satDialogo(p))) : false, malos = hay ? await sinAA(p, '[role="dialog"][aria-labelledby="pf-sat-titulo"]') : ["no hay ventana"];
    ok(`sat-31-la-ventana-cabe-y-se-lee-${nombre}`, hay && g && malos.length === 0, !hay ? "no se abrió la ventana" : `«Guardar» ${g ? "a la vista" : "NO se ve sin bajar"}; ${malos.length ? "sin AA: " + malos.slice(0, 6).join(" | ") : "se lee"}`);
  }, { viewport: { width: ancho, height: alto } });
}

// ── vuelta 2: por donde no se diseñó ─────────────────────────────────────────────────────────────────────────────────────────────────
await caso("sat-32-lo-raro-se-guarda-limpio", "sat=flexrider", async p => {
  await ventaFlex(p);
  let g = null, habil = false;
  if (await abrirSat(p)) {
    const d = satDialogo(p);
    await campo(d, CLAVE).fill(" 55121600 "); await campo(d, CUNIDAD).fill("h87"); await campo(d, NUNIDAD).fill("PIEZA 🎄 ملصق"); await campo(d, PIEZAS_U).fill(" 1 ");
    await espera(p, 150); await guardar(d).click(); await espera(p, 700);
    g = (await guardados(p))[0]; habil = await botonVender(p).isEnabled().catch(() => false);
  }
  ok("sat-32-lo-raro-se-guarda-limpio", !!g && JSON.stringify(g.cambios.specs?.cfdi) === JSON.stringify({ clave_prod_serv: "55121600", clave_unidad: "H87", unidad: "PIEZA 🎄 ملصق", piezas_por_unidad: 1 }) && habil,
    g ? `con espacios, minúsculas, emoji y árabe guarda ${JSON.stringify(g.cambios.specs?.cfdi)}; el carrito ${habil ? "ya deja vender" : "sigue frenado"}` : "no guardó");
});
await caso("sat-33-clic-afuera-de-la-ventana", "sat=flexrider", async p => {
  await ventaFlex(p);
  let pregunta = false, sinVender = false, cerro = false, carritoSigue = false;
  // 🔧 Corregido en la vuelta 2: el clic afuera llegaba a los ~300 ms de abrir, dentro del escudo de 400 ms de «Ponerle sus datos» (escudoDeClics, contra
  //   el doble clic), que se lo tragaba: la ventana no preguntaba y la prueba se caía. Un clic de verdad llega después; la prueba espera a que pase el escudo
  if (await abrirSat(p)) {
    await campo(satDialogo(p), CLAVE).fill("55121600"); await espera(p, 500); await p.mouse.click(8, 8); await espera(p, 300);
    pregunta = /Salir sin guardar/.test(await textoDe(satDialogo(p))); sinVender = /Salir sin vender/.test(await textoDe(carrito(p)));
    await satDialogo(p).getByRole("button", { name: /^Salir sin guardar/ }).click().catch(() => {}); await espera(p, 300);
    if (await abrirSat(p)) { await espera(p, 500); await p.mouse.click(8, 8); await espera(p, 300); }
    cerro = (await satDialogo(p).count()) === 0; carritoSigue = (await carrito(p).count()) === 1 && !/Salir sin vender/.test(await textoDe(carrito(p)));
  }
  ok("sat-33-clic-afuera-de-la-ventana", pregunta && !sinVender && cerro && carritoSigue,
    `clic afuera con la clave escrita: ${pregunta ? "pregunta" : "NO pregunta"}${sinVender ? " y el CARRITO pregunta si salir sin vender" : ""}; sin cambios, ${cerro ? "cierra" : "no cierra"} y el carrito ${carritoSigue ? "sigue sin preguntar" : "pregunta o se cerró"}`);
});
await caso("sat-34-el-tab-no-se-sale", "sat=flexrider", async p => {
  await ventaFlex(p);
  let fuera = 0, total = 0;
  if (await abrirSat(p)) for (let i = 0; i < 22; i++) {
    await p.keyboard.press(i % 7 === 6 ? "Shift+Tab" : "Tab"); total++;
    if (!(await p.evaluate(() => !!document.activeElement?.closest('[role="dialog"][aria-labelledby="pf-sat-titulo"]')))) fuera++;
  }
  ok("sat-34-el-tab-no-se-sale", total === 22 && fuera === 0, total ? `${fuera} de ${total} Tab dejaron el foco fuera de la ventana` : "no se abrió la ventana");
});
await caso("sat-35-esc-mientras-guarda", "sat=flexrider&lento=1", async p => {
  await ventaFlex(p);
  let durante = 0, despues = 1;
  if (await abrirSat(p)) {
    await copiarDe(satDialogo(p), "Etiqueta colgante"); await guardar(satDialogo(p)).click(); await espera(p, 150);
    await p.keyboard.press("Escape"); await espera(p, 300); durante = await satDialogo(p).count();
    await espera(p, 2000); despues = await satDialogo(p).count();
  }
  const g = await guardados(p), habil = await botonVender(p).isEnabled().catch(() => false);
  ok("sat-35-esc-mientras-guarda", durante === 1 && despues === 0 && g.length === 1 && habil,
    `Esc mientras guarda: la ventana ${durante ? "se queda" : "SE CERRÓ a media escritura"}; al terminar ${despues ? "sigue abierta" : "se cierra"}; ${g.length} guardado(s); el carrito ${habil ? "ya deja vender" : "sigue frenado"}`);
});
await caso("sat-36-con-el-teclado-de-punta-a-punta", "sat=flexrider", async p => {
  await ventaFlex(p);
  const b = ponerDatos(p, FLEX); let alAbrir = "", alFinal = "", g = null;
  if (await b.count()) {
    await b.focus(); await p.keyboard.press("Enter"); await espera(p, 400);
    alAbrir = await p.evaluate(() => document.activeElement?.id || "");
    for (let i = 0; i < 4; i++) { await p.keyboard.press("ArrowDown"); await espera(p, 80); }
    for (let i = 0; i < 12; i++) { if (await p.evaluate(() => /^Guardar/.test(document.activeElement?.textContent?.trim() || ""))) break; await p.keyboard.press("Tab"); }
    await p.keyboard.press("Enter"); await espera(p, 700);
    g = (await guardados(p))[0]; alFinal = await p.evaluate(() => document.activeElement?.getAttribute("data-renglon") || document.activeElement?.tagName || "");
  }
  ok("sat-36-con-el-teclado-de-punta-a-punta", /-copiar$/.test(alAbrir) && g?.cambios?.specs?.cfdi?.clave_prod_serv === "55121600" && alFinal === "pf",
    `al abrir, el foco en «${alAbrir}» (debe ser «Copiar de otro producto»); con flechas, Tab y Enter ${g ? "guardó " + JSON.stringify(g.cambios.specs?.cfdi) : "no guardó"}; el foco termina en «${alFinal}» (debe ser su renglón, pf)`);
});
await caso("sat-37-una-sin-datos-y-una-que-no-sirven", "sat=flexrider,mala-pe", async p => {
  await abrirCarrito(p); await agregar(p, FLEX); await agregar(p, "Etiqueta colgante");
  await piezas(p, FLEX, 100); await piezas(p, "Etiqueta colgante", 200); await elegirCliente(p); await espera(p, 300);
  const t = await textoDe(pie(p)), corr = await carrito(p).getByRole("button", { name: /^Corregir sus datos del SAT a Etiqueta colgante/ }).count();
  let vals = [], err = "";
  if (corr) { await carrito(p).getByRole("button", { name: /^Corregir sus datos del SAT a Etiqueta colgante/ }).click(); await espera(p, 400); vals = await valores(satDialogo(p)); err = await textoDe(satDialogo(p)); }
  // 🔧 Ajustada al cambio del pie (los botones bajaron al pie fijo, uno por producto, porque en el renglón quedaban cortados a 1366): antes buscaba la frase
  //   «"«Ponerle sus datos» o «Corregir sus datos»"» junto al botón
  const pon = await pie(p).getByRole("button", { name: new RegExp("^Ponerle sus datos del SAT a " + FLEX) }).count();
  ok("sat-37-una-sin-datos-y-una-que-no-sirven", pon === 1 && /no sirven/.test(t) && /no tiene/.test(t) && corr === 1 && vals[0] === "5512160" && /son 8 números/.test(err),
    `junto al botón: «${t.slice(0, 160)}»; el Flexrider ${pon ? "con «Ponerle sus datos»" : "SIN botón"}; la etiqueta ${corr ? "ofrece «Corregir sus datos»" : "NO ofrece corregirlos"} y su ventana trae ${JSON.stringify(vals)} ${/son 8 números/.test(err) ? "con el porqué" : "sin decir qué está mal"}`);
});
await caso("sat-38-lo-guardado-desde-el-carrito-se-ve-en-el-catalogo", "sat=flexrider", async p => {
  await ventaFlex(p);
  if (await abrirSat(p)) { await copiarDe(satDialogo(p), "Etiqueta colgante"); await guardar(satDialogo(p)).click(); await espera(p, 700); }
  await carrito(p).getByRole("button", { name: /Cerrar el carrito/ }).click(); await espera(p, 300);
  await carrito(p).getByRole("button", { name: /^Salir sin vender/ }).click().catch(() => {}); await espera(p, 400);
  const card = await textoDe(tarjeta(p, FLEX)); let vals = [];
  if (await abrirPrecio(p, FLEX)) vals = await valores(precioDialogo(p));
  ok("sat-38-lo-guardado-desde-el-carrito-se-ve-en-el-catalogo", /Para el SAT: 55121600 · H87 \(PIEZA\)/.test(card) && vals[0] === "55121600",
    `la tarjeta: «${(card.match(/(Para el SAT|Sin datos del SAT)[^]{0,50}/) || [""])[0]}»; «Precio y nombre» trae ${JSON.stringify(vals)}`);
});
await caso("sat-39-la-base-no-guarda-y-nadie-lo-cambio", "sat=flexrider&falla=cambiado-sin-cambio", async p => {
  await ventaFlex(p);
  let t = "", editable = false;
  if (await abrirSat(p)) {
    const d = satDialogo(p);
    await copiarDe(d, "Etiqueta colgante"); await guardar(d).click(); await espera(p, 600);
    const v = d.getByRole("button", { name: /^Volver a leer/ });
    if (await v.count()) { await v.click(); await espera(p, 700); }
    t = await textoDe(satDialogo(p)); editable = await campo(satDialogo(p), CLAVE).isEditable().catch(() => false);
  }
  ok("sat-39-la-base-no-guarda-y-nadie-lo-cambio", /nadie más lo había cambiado/.test(t) && /permiso/.test(t) && !/Alguien más cambió/.test(t) && editable,
    `volver a leer con la misma hora: ${/nadie más lo había cambiado/.test(t) ? "dice que nadie lo cambió y que puede ser un permiso" : "NO dice qué pasó: «" + t.slice(0, 120) + "»"}; ${editable ? "se puede seguir" : "se queda trabada"}`);
});
await caso("sat-40-un-nombre-sin-espacios-cabe", "nombres=raros&sat=sin-pn", async p => {
  const n = "ETIQUETAPARABOTASSINESPACIOSNINGUNOPARAPARTIRLAPALABRAENRENGLONESDELCATALOGO";
  await abrirCarrito(p); await agregar(p, n); await piezas(p, n, 10); await elegirCliente(p); await espera(p, 300);
  const hay = await abrirSat(p, n);
  const des = hay ? await p.evaluate(() => { const d = document.querySelector('[role="dialog"][aria-labelledby="pf-sat-titulo"]'); return d ? d.scrollWidth - d.clientWidth : 999; }) : 999;
  const g = hay ? await seVe(guardar(satDialogo(p))) : false;
  ok("sat-40-un-nombre-sin-espacios-cabe", hay && des <= 1 && g, !hay ? "no se abrió la ventana del nombre sin espacios" : `se sale ${des} px de lado; «Guardar» ${g ? "a la vista" : "NO se ve"}`);
});
await caso("sat-41-mil-productos-para-copiar", "muchos=1000&sat=flexrider", async p => {
  await ventaFlex(p);
  const t0 = Date.now(); const hay = await abrirSat(p); const ms = Date.now() - t0;
  const n = hay ? await satDialogo(p).getByLabel(/^Copiar de otro producto/).locator("option").count() : 0;
  ok("sat-41-mil-productos-para-copiar", hay && n >= 1005 && ms < 2500, hay ? `${n - 1} productos para copiar; la ventana abrió en ${ms} ms (con la espera de la prueba)` : "no se abrió la ventana");
});
await caso("sat-42-kgm-en-la-ventana-del-carrito", "sat=sin-pb", async p => {
  await abrirCarrito(p); await agregar(p, "China blanco (relleno)"); await kilos(p, "China blanco (relleno)", 10); await elegirCliente(p); await espera(p, 300);
  let sinAviso = false, conAviso = false, habil = false;
  if (await abrirSat(p, "China blanco (relleno)")) {
    const d = satDialogo(p);
    await copiarDe(d, "China impreso"); sinAviso = !/piezas por kilo/.test(await textoDe(d));
    await campo(d, CUNIDAD).fill("KGM"); await campo(d, PIEZAS_U).fill("100"); await espera(p, 150);
    conAviso = /El carrito lo vende a 80 piezas por kilo/.test(await textoDe(d)); habil = await guardar(d).isEnabled();
  }
  ok("sat-42-kgm-en-la-ventana-del-carrito", sinAviso && conAviso && habil, `por millar ${sinAviso ? "sin aviso" : "AVISA de más"}; KGM con 100 ${conAviso ? "avisa (el carrito va a 80 por kilo)" : "NO avisa"} y ${habil ? "deja guardar" : "FRENA"}`);
});
await caso("sat-43-doble-clic-en-ponerle-sus-datos", "sat=flexrider", async p => {
  await ventaFlex(p);
  const b = ponerDatos(p, FLEX); if (await b.count()) { await b.dblclick(); await espera(p, 500); }
  const n = await satDialogo(p).count(), dentro = await p.evaluate(() => !!document.activeElement?.closest('[role="dialog"][aria-labelledby="pf-sat-titulo"]'));
  ok("sat-43-doble-clic-en-ponerle-sus-datos", n === 1 && dentro, `doble clic: ${n} ventana(s); el foco ${dentro ? "adentro" : "FUERA de la ventana"}`);
});
await caso("sat-44-alta-mal-escrito-dice-por-que", "", async p => {
  await nuevoProducto(p);
  const d = altaDialogo(p); let r1 = false, r2 = false;
  if (await d.count() && await campo(d, CLAVE).count()) {
    await campo(d, CLAVE).fill("abc"); await campo(d, CUNIDAD).fill("H87"); await espera(p, 150);
    r1 = !(await guardar(d).isEnabled()) && /son 8 números/.test(await textoDe(d)) && (await campo(d, CLAVE).getAttribute("aria-invalid")) === "true";
    await campo(d, CLAVE).fill("55121600"); await campo(d, PIEZAS_U).fill("-3"); await espera(p, 150);
    r2 = !(await guardar(d).isEnabled()) && /No puede ser negativo/.test(await textoDe(d)) && (await campo(d, PIEZAS_U).getAttribute("aria-invalid")) === "true";
  }
  ok("sat-44-alta-mal-escrito-dice-por-que", r1 && r2 && (await altas(p)).length === 0, `clave «abc»: ${r1 ? "no deja y dice por qué" : "MAL"}; piezas «-3»: ${r2 ? "no deja y dice por qué" : "MAL"}`);
});
await caso("sat-45-alta-con-nombre-y-datos", "", async p => {
  await nuevoProducto(p);
  const d = altaDialogo(p);
  if (await d.count()) { await d.getByLabel(/^Nombre en la factura$/).fill("ETIQUETA ROJA CUADRA"); await copiarDe(d, "Soporte 3-25"); await guardar(d).click(); await espera(p, 500); }
  const a = (await altas(p))[0];
  ok("sat-45-alta-con-nombre-y-datos", !!a && a.specs?.nombre_factura === "ETIQUETA ROJA CUADRA" && a.specs?.cfdi?.clave_prod_serv === "24141508" && Object.keys(a.specs).length === 2,
    a ? `da de alta ${JSON.stringify(a.specs)}` : "no dio de alta");
});
await caso("sat-46-precio-y-nombre-sin-cambios-cierra", "", async p => {
  let cerro = false;
  if (await abrirPrecio(p, "Etiqueta colgante")) { await guardar(precioDialogo(p)).click(); await espera(p, 400); cerro = (await precioDialogo(p).count()) === 0; }
  ok("sat-46-precio-y-nombre-sin-cambios-cierra", cerro && (await guardados(p)).length === 0, `«Guardar» sin cambios: ${cerro ? "cierra" : "no cierra"} y ${(await guardados(p)).length} guardado(s)`);
});
await caso("sat-47-borrar-sus-datos-y-esc-pregunta", "", async p => {
  let pregunta = false;
  if (await abrirPrecio(p, "Etiqueta colgante")) { const d = precioDialogo(p); await campo(d, CLAVE).fill(""); await esc(p); pregunta = /Salir sin guardar/.test(await textoDe(d)); }
  ok("sat-47-borrar-sus-datos-y-esc-pregunta", pregunta, `Esc con la clave borrada: ${pregunta ? "pregunta" : "NO pregunta (se perdería el cambio sin decir)"}`);
});
await caso("sat-48-remision-factura-y-de-regreso", "sat=flexrider", async p => {
  await abrirCarrito(p);
  await carrito(p).getByRole("button", { name: /^Remisión$/ }).click(); await espera(p, 200);
  await agregar(p, FLEX); await piezas(p, FLEX, 100); await elegirCliente(p); await espera(p, 300);
  const r1 = await botonVender(p).isEnabled().catch(() => false);
  await carrito(p).getByRole("button", { name: /^Factura$/ }).click(); await espera(p, 300);
  const f = await botonVender(p).isEnabled().catch(() => true), pd = await ponerDatos(p, FLEX).count();
  if (await abrirSat(p)) { await satDialogo(p).getByRole("button", { name: /^Cancelar/ }).click(); await espera(p, 200); }
  await carrito(p).getByRole("button", { name: /^Remisión$/ }).click(); await espera(p, 300);
  const r2 = await botonVender(p).isEnabled().catch(() => false);
  if (r2) { await botonVender(p).click(); await espera(p, 700); }
  const v = (await ventas(p))[0];
  ok("sat-48-remision-factura-y-de-regreso", r1 && !f && pd === 1 && r2 && v?.invoice_type === "remision",
    `remisión ${r1 ? "deja" : "NO deja"}; a factura ${f ? "DEJA vender sin datos" : "frena"} ${pd ? "con" : "sin"} «Ponerle sus datos»; de regreso a remisión ${r2 ? "deja" : "NO deja"}; ${v ? "vendió " + v.invoice_type : "no vendió"}`);
});

// ── vuelta 3: lo que destaparon las capturas ─────────────────────────────────────────────────────────────────────────────────────────
await caso("sat-49-los-botones-se-ven-sin-bajar-1366", "sat=flexrider,sin-pe", async p => {
  await abrirCarrito(p); await agregar(p, FLEX); await agregar(p, "Etiqueta colgante");
  await piezas(p, FLEX, 100); await piezas(p, "Etiqueta colgante", 200); await elegirCliente(p); await espera(p, 300);
  const f = await seVeDeVerdad(ponerDatos(p, FLEX)), e = await seVeDeVerdad(ponerDatos(p, "Etiqueta colgante")), v = await seVeDeVerdad(botonVender(p));
  ok("sat-49-los-botones-se-ven-sin-bajar-1366", f && e && v, `a 1366, sin bajar: «Ponerle sus datos» del Flexrider ${f ? "se ve" : "NO se ve"}, el de la etiqueta ${e ? "se ve" : "NO se ve"}, y «Vender» ${v ? "se ve" : "NO se ve"}`);
});

await browser.close();
for (const r of res) console.log(r);
const fallan = res.filter(r => r.startsWith("FALLA")).length;
console.log(`\ndatos-sat: ${res.length - fallan} pasan, ${fallan} fallan`);
process.exitCode = fallan ? 1 : 0;
