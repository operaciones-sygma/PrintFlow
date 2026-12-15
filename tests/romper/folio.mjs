// Tratar de ROMPER «Asignar folio» (InvoiceModal, PreInvoiceModal, MultiPaymentPicker) en el banco de folio. Cada caso afirma lo
// que DEBERÍA pasar: una FALLA es un bug. Uso: node romper-folio.mjs <dir-capturas> [puerto=5199]
import { chromium } from "playwright";
import { NO_EMPEZO } from "../../scripts/reintento.mjs";   // 27-nov: la marca de lo que ni empezó (la segunda oportunidad, igual en las cuatro apps)
import { deFuera } from "../consola.mjs";   // (un recurso de fuera que no cargó no es error de la app)
import fs from "node:fs";
const OUT = process.argv[2] || "."; const PORT = Number(process.argv[3] || 5199);
fs.mkdirSync(OUT, { recursive: true });
const res = [];
const ok = (n, c, x = "") => res.push((c ? "PASA  " : "FALLA ") + n + (x ? "  · " + x : ""));
let browser;
try { browser = await chromium.launch({ headless: true }); } catch { browser = await chromium.launch({ headless: true, channel: "chrome" }); }
async function caso(nombre, query, fn, viewport = { width: 1366, height: 768 }) {
  if (process.env.SOLO && !new RegExp(process.env.SOLO).test(nombre)) return;   // SOLO=inv-3[3-9] corre sólo esos (sabotajes)
  const page = await browser.newPage({ viewport });
  const errs = [];
  page.on("pageerror", e => errs.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error" && !deFuera(m)) errs.push("console: " + m.text()); });
  try {
    page.setDefaultTimeout(6000); page.setDefaultNavigationTimeout(30000);
    await page.goto(`http://127.0.0.1:${PORT}/?${query}`);
    await page.waitForSelector("#abrir-inv", { timeout: 30000 });   // (la primera carga, con dos tandas a la vez, puede pasar de 6 s: espera hasta 30, como la navegación)
    page.empezo = true;   // 27-nov (NO_EMPEZO): hasta aquí sólo se abrió la página; de aquí en adelante corren las pruebas
    await fn(page);
  } catch (e) { ok(nombre + " (la prueba se cayó)", false, e.message.split("\n")[0] + (page.empezo ? "" : "  " + NO_EMPEZO)); }
  if (errs.length) ok(nombre + " · errores de consola", false, errs.join(" ; ").slice(0, 300) + (page.empezo ? "" : "  " + NO_EMPEZO));
  await page.close();
}
const log = async p => (await p.textContent("#log")) || "";
const cuenta = async (p, pref) => (await log(p)).split("\n").filter(l => l.startsWith(pref)).length;
const ve = async (p, t) => { const l = p.getByText(t); return (await l.count()) > 0 && await l.first().isVisible(); };
const espera = (p, ms = 250) => p.waitForTimeout(ms);
const enDialogo = p => p.evaluate(() => document.activeElement?.closest('[role="dialog"]')?.getAttribute("aria-labelledby") || null);
const fondo = (p, loc) => loc.evaluate(el => getComputedStyle(el).backgroundColor);
async function inv(p) { await p.click("#abrir-inv"); await p.getByRole("dialog", { name: /Asignar folio/i }).waitFor(); await espera(p, 400); }
async function pre(p) { await p.click("#abrir-pre"); await p.getByRole("dialog").first().waitFor(); await espera(p, 400); }
const dlgInv = p => p.getByRole("dialog", { name: /Asignar folio/i });
const dlgPre = p => p.getByRole("dialog", { name: /Folio anticipado/i });
// (v10.84.70) la palabra completa: «Facturar por partes» también empieza con «Factura»
const tipo = (p, t) => p.getByRole("button", { name: new RegExp("^" + t + "(\\s|$)") }).first();
const continuar = p => p.getByRole("button", { name: "Continuar" });
// (v10.84.70, segunda revisión) el botón final de la vista previa dice lo que hace («Emitir y entregar», «Ligar F-… y entregar»…);
//   antes era «Confirmar» para todo. Las pruebas de antes lo buscan por aquí.
const final = p => dlgInv(p).getByRole("button", { name: /^(Confirmar|Emitir y entregar|Asignar \S+ y entregar|Ligar \S+ y entregar|Aplicar saldo y entregar|Cargar a stock)/ }).last();
async function pagada(p, monto = "66004", metodo = "Transferencia") {
  await p.getByRole("button", { name: "Pagada", exact: true }).click(); await espera(p, 150);
  await p.getByRole("radio", { name: metodo }).first().click();
  await p.getByLabel("Monto del pago 1").fill(monto); await espera(p, 150);
}

// ───────────── InvoiceModal
await caso("inv-01 el total a la vista", "", async p => {
  await inv(p);
  const antes = await ve(p, /Subtotal \$56,900\.00 · con IVA \$66,004\.00/);
  await tipo(p, "Factura").click(); await espera(p);
  const fac = await ve(p, /Total \$66,004\.00 con IVA/);
  await tipo(p, "Remisión").click(); await espera(p);
  ok("inv-01 el total se ve al abrir, con factura (con IVA) y con remisión (sin IVA)", antes && fac && await ve(p, /Total \$56,900\.00 · remisión, sin IVA/));
});
await caso("inv-02 la vista previa dice cuánto y a quién", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  await p.getByRole("button", { name: "No pagada", exact: true }).click(); await continuar(p).click(); await espera(p);
  await p.screenshot({ path: OUT + "/inv-02-vista-previa.png" });
  ok("inv-02 vista previa: «Factura por $66,004.00 … a PORTLAND STUDIO»", await ve(p, /Factura por \$66,004\.00/) && await ve(p, /a PORTLAND STUDIO/));
});
await caso("inv-03 clic fuera con pagos capturados", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p);
  await p.mouse.click(8, 8); await espera(p);
  ok("inv-03 con un pago capturado, el clic fuera no cierra", await dlgInv(p).isVisible() && (await cuenta(p, "inv:cerrado")) === 0);
});
await caso("inv-04 Esc con pagos capturados", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p);
  await p.getByRole("heading", { name: /Asignar folio/i }).click(); await p.keyboard.press("Escape"); await espera(p);
  const pregunta = p.getByRole("dialog", { name: /Cerrar sin asignar el folio/ });
  const pregunto = (await pregunta.count()) === 1;
  await p.keyboard.press("Escape"); await espera(p);
  const sigue = (await pregunta.count()) === 0 && (await p.getByLabel("Monto del pago 1").inputValue()) === "66004";
  await p.getByRole("heading", { name: /Asignar folio/i }).click(); await p.keyboard.press("Escape"); await pregunta.waitFor();
  await p.getByRole("button", { name: "Cerrar sin asignar" }).click(); await espera(p);
  ok("inv-04 Esc con pagos pregunta; Esc a la pregunta los deja; «Cerrar sin asignar» cierra", pregunto && sigue && (await cuenta(p, "inv:cerrado")) === 1);
});
await caso("inv-05 Esc sin nada capturado", "", async p => {
  await inv(p); await p.keyboard.press("Escape"); await espera(p);
  ok("inv-05 Esc sin nada capturado cierra de inmediato", (await cuenta(p, "inv:cerrado")) === 1);
});
await caso("inv-06 cambiar de tipo con pagos", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p);
  await tipo(p, "Remisión").click(); await espera(p);
  const pregunto = (await p.getByRole("dialog", { name: /Cambiar el tipo de comprobante/ }).count()) === 1;
  await p.getByRole("button", { name: "No, cancelar" }).click(); await espera(p);
  ok("inv-06 cambiar de tipo con pagos pregunta, y «No» los deja", pregunto && (await p.getByLabel("Monto del pago 1").inputValue()) === "66004");
});
await caso("inv-07 Corona: «Aplicar saldo» con pagos", "cliente=corona", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p);
  await p.getByRole("button", { name: /^Aplicar saldo/ }).click(); await espera(p);
  ok("inv-07 Corona: «Aplicar saldo» con pagos capturados pregunta antes de borrarlos", (await p.getByRole("dialog", { name: /Cambiar el tipo de comprobante/ }).count()) === 1);
});
await caso("inv-08 Cuadra: «Sin factura · Stock» con pagos", "cliente=cuadra", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p);
  await p.getByRole("button", { name: /^Sin factura · Stock/ }).click(); await espera(p);
  ok("inv-08 Cuadra: «Sin factura · Stock» con pagos pregunta antes de borrarlos", (await p.getByRole("dialog", { name: /Cambiar el tipo de comprobante/ }).count()) === 1);
});
await caso("inv-09 no se pudo saber quién pone el folio", "emisor=falla", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  await p.getByRole("button", { name: "No pagada", exact: true }).click().catch(() => {});
  ok("inv-09 si falla la consulta del emisor, lo dice y no deja continuar (ni pide folio a mano)", await ve(p, /No se pudo confirmar si el folio lo asigna el sistema/) && await continuar(p).isDisabled() && (await p.locator("#invoice-folio").count()) === 0);
});
await caso("inv-10 reintentar el emisor", "emisor=falla1", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  await p.getByRole("button", { name: "Reintentar" }).click(); await espera(p, 500);
  ok("inv-10 «Reintentar» vuelve a preguntar y, si contesta, sigue normal", await ve(p, /El folio lo asigna el sistema/) && !(await ve(p, /No se pudo confirmar/)));
});
await caso("inv-11 emisor apagado: la sugerencia pasa", "emisor=off", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  await p.getByRole("button", { name: /^Usar F-137/ }).click(); await espera(p);
  const usa = (await p.locator("#invoice-folio").inputValue()) === "F-137" && !(await ve(p, /sin ceros a la izquierda/));
  await p.locator("#invoice-folio").fill("F-0137"); await espera(p);
  const ceros = await ve(p, /sin ceros a la izquierda/);
  await p.locator("#invoice-folio").fill("D-6001"); await espera(p);
  ok("inv-11 emisor apagado: «Usar F-137» queda válido; F-0137 dice por qué no; D-6001 (Alpha) vale", usa && ceros && !(await ve(p, /sin ceros a la izquierda/)));
});
await caso("inv-12 folio menor", "emisor=off", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  await p.locator("#invoice-folio").fill("F-100"); await p.getByRole("button", { name: "No pagada", exact: true }).click(); await espera(p);
  const avisa = await ve(p, /menor al último registrado/);
  await continuar(p).click();
  const q = p.getByRole("dialog", { name: /folio menor al último/ }); await q.waitFor();
  await p.getByRole("button", { name: "Usar F-100" }).click(); await espera(p);
  ok("inv-12 folio menor: avisa, pregunta en el sistema y sigue con F-100", avisa && await ve(p, /Folio F-100/));
});
await caso("inv-13 contraste del botón de remisión", "", async p => {
  await inv(p); await tipo(p, "Remisión").click(); await espera(p);
  await p.getByRole("button", { name: "No pagada", exact: true }).click(); await espera(p);
  const bg = await fondo(p, continuar(p));
  // (v10.84.70: un color para la acción en todos los tipos; antes cada tipo con el suyo y el verde era también «Pagada»)
  ok("inv-13 «Continuar» de remisión en el color de la acción (slate #4a6572), legible", bg === "rgb(74, 101, 114)", bg);
});
await caso("inv-14 foco y Tab", "", async p => {
  await inv(p); const a = await enDialogo(p);
  await p.keyboard.press("Shift+Tab"); const b = await enDialogo(p);
  for (let i = 0; i < 15; i++) await p.keyboard.press("Tab");
  ok("inv-14 el foco entra y Tab/Mayús+Tab no se salen", a === "invoice-modal-title" && b === "invoice-modal-title" && (await enDialogo(p)) === "invoice-modal-title", `${a} · ${b} · ${await enDialogo(p)}`);
});
await caso("inv-15 sin precio", "precio0=1", async p => {
  await inv(p); const h = await ve(p, /Sin precio capturado/);
  await tipo(p, "Factura").click(); await espera(p); await p.getByRole("button", { name: "No pagada", exact: true }).click(); await continuar(p).click(); await espera(p);
  ok("inv-15 sin precio: lo dice arriba y en la vista previa (no «por $0.00»)", h && await ve(p, /Factura sin precio capturado/) && !(await ve(p, /por \$0\.00/)));
});
await caso("inv-16 doble clic en Confirmar", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await p.getByRole("button", { name: "No pagada", exact: true }).click(); await continuar(p).click(); await espera(p);
  await final(p).dblclick(); await espera(p, 700);
  ok("inv-16 doble clic en Confirmar manda UNA vez", (await cuenta(p, "inv:confirm")) === 1, "veces=" + await cuenta(p, "inv:confirm"));
});
await caso("inv-17 la base rechaza", "falla=1", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p); await continuar(p).click(); await espera(p);
  await final(p).click(); await espera(p, 600);
  ok("inv-17 si la base rechaza, el modal sigue con lo capturado para reintentar", (await cuenta(p, "toast:error")) === 1 && await dlgInv(p).isVisible() && !(await final(p).isDisabled()));
});
await caso("inv-18 tercero a medias bloquea", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await p.getByRole("button", { name: "No pagada", exact: true }).click();
  await p.click("#tercero-medias"); await espera(p);
  const bloquea = await continuar(p).isDisabled();
  await p.click("#tercero-listo"); await espera(p);
  ok("inv-18 un tercero a medias no deja continuar; completo, sí", bloquea && !(await continuar(p).isDisabled()));
});
await caso("inv-19 cliente lento", "lenta=1", async p => {
  await p.click("#abrir-inv"); await dlgInv(p).waitFor();
  const cargando = await ve(p, /Cargando datos del cliente/) && await tipo(p, "Factura").isDisabled();
  await p.waitForTimeout(8600);   // (v10.84.70: el tope es 8 s, como todo lo que se consulta al abrir; eran 5)
  ok("inv-19 cliente lento: tipos apagados mientras carga; a los 8 s, aviso con «Recargar» (en tinta)", cargando && await ve(p, /No se terminó de cargar el cliente/) && await p.getByRole("button", { name: "Recargar" }).isVisible());
});
await caso("inv-20 efectivo: la nota sin pago", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await p.getByRole("button", { name: "No pagada", exact: true }).click(); await espera(p);
  ok("inv-20 «No pagada» al entregar dice que el efectivo se captura aquí", await ve(p, /el vale de caja se crea aquí/));
});
await caso("inv-21 pagos a 1366 (captura)", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p, "40000");
  await p.getByRole("button", { name: /Agregar otro pago/ }).click(); await p.getByRole("radio", { name: "Efectivo" }).nth(1).click(); await p.getByLabel("Monto del pago 2").fill("26004"); await espera(p);
  await p.screenshot({ path: OUT + "/inv-21-pagos.png" });
  const caja = await continuar(p).boundingBox();
  ok("inv-21 dos pagos cubren el total, dejan continuar, y «Continuar» se ve sin scroll a 1366×768", await ve(p, /Cubierto/) && !(await continuar(p).isDisabled()) && caja && caja.y + caja.height <= 768, "botón y=" + (caja && Math.round(caja.y)));
});

// ───────────── segunda tanda: por donde NO se diseñó el arreglo
await caso("inv-22 pagada que no cuadra", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p, "65000");
  ok("inv-22 «Pagada» con $65,000 de $66,004: dice cuánto falta y no deja continuar", await ve(p, /Te faltan \$1,004\.00/) && await continuar(p).isDisabled());
});
await caso("inv-23 parcial que cubre todo", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  await p.getByRole("button", { name: "Parcial", exact: true }).click(); await p.getByRole("radio", { name: "Transferencia" }).first().click();
  await p.getByLabel("Monto del pago 1").fill("70000"); await espera(p);
  ok("inv-23 «Parcial» que cubre o pasa el total: lo dice y no deja", await ve(p, /Lo capturado (pasa del|cubre el) total/) && await continuar(p).isDisabled());
});
await caso("inv-24 «Otro» sin motivo", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p, "66004", "Otro");
  const bloquea = await continuar(p).isDisabled() && await ve(p, /Elige el motivo/);
  // (v10.84.72: el aviso se acortó a propósito; la prueba buscaba el texto largo de antes)
  const aviso = await p.evaluate(() => ([...document.querySelectorAll('[role="dialog"] div')].find(d => /^¿Es efectivo\?/.test((d.innerText || "").trim()))?.innerText) || "");
  ok("inv-24 «Otro» sin motivo no deja continuar y lo dice; el aviso de efectivo sin raya larga", bloquea && /Usa «Efectivo»/.test(aviso) && !/—/.test(aviso), "«" + aviso.slice(0, 90) + "»");
});
await caso("inv-25 «Atrás» conserva lo capturado", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p);
  await continuar(p).click(); await espera(p); await p.getByRole("button", { name: /Atrás/ }).click(); await espera(p);
  ok("inv-25 «Atrás» desde la vista previa conserva tipo y pagos", (await p.getByLabel("Monto del pago 1").inputValue()) === "66004" && !(await continuar(p).isDisabled()));
});
await caso("inv-26 Corona: saldo que no alcanza", "cliente=corona", async p => {
  // (v10.84.141: decía «El saldo quedará negativo… se permite descubierto», y la base no lo deja: apply_credit_no_folio frena con «Saldo Corona
  //   insuficiente… Registra el depósito antes»; Marcelo, 16-oct: «No, como está la base»)
  await inv(p); await p.getByRole("button", { name: /^Aplicar saldo/ }).click(); await espera(p);
  ok("inv-26 Corona con saldo menor que la orden: dice que no alcanza, cuánto falta, y no deja seguir", await ve(p, /No alcanza el saldo/) && await ve(p, /faltan \$26,900\.00/) && await ve(p, /−\$56,900\.00/)
    && !(await ve(p, /se permite|descubierto/i)) && await continuar(p).isDisabled());
});
await caso("inv-27 Cuadra de punta a punta", "cliente=cuadra", async p => {
  await inv(p); await p.getByRole("button", { name: /^Sin factura · Stock/ }).click(); await espera(p, 400);
  // con UN producto en el catálogo se preselecciona a propósito: se quita para probar que sin producto no deja
  const preseleccionado = (await p.locator("#cuadra-sku-select").inputValue()) === "sku1";
  await p.locator("#cuadra-sku-select").selectOption(""); await espera(p);
  const sinSku = preseleccionado && await continuar(p).isDisabled();
  await p.locator("#cuadra-sku-select").selectOption("sku1"); await espera(p);
  await continuar(p).click(); await espera(p);
  const prev = await ve(p, /Etiqueta Cuadra/) && await ve(p, /Stock después/);
  await final(p).click(); await espera(p, 400);
  const lg = (await log(p)).split("\n").find(l => l.startsWith("inv:confirm")) || "";
  ok("inv-27 Cuadra: sin producto no deja; con producto, vista previa y manda stock_load con su SKU", sinSku && prev && /"stock_load"/.test(lg) && /"sku1"/.test(lg), lg.slice(0, 120));
});
await caso("inv-28 Esc dentro de un campo", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p);
  await p.getByLabel("Monto del pago 1").click(); await p.keyboard.press("Escape"); await espera(p);
  ok("inv-28 Esc con el cursor en un campo no cierra ni pregunta", await dlgInv(p).isVisible() && (await p.getByRole("dialog", { name: /Cerrar sin asignar/ }).count()) === 0);
});
// (v10.84.90) con guarda=lento: con 150 ms, en el candado cargado el Esc llegaba ya terminado de guardar y preguntar era lo correcto
await caso("inv-29 Esc y clic fuera mientras guarda", "guarda=lento", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await p.getByRole("button", { name: "No pagada", exact: true }).click(); await continuar(p).click(); await espera(p);
  await final(p).click(); await p.keyboard.press("Escape"); await p.mouse.click(8, 8); await espera(p, 500);
  ok("inv-29 mientras guarda, ni Esc ni el clic fuera cierran ni preguntan", (await cuenta(p, "inv:cerrado")) === 0 && (await p.getByRole("dialog", { name: /Cerrar sin asignar/ }).count()) === 0,
    "cerrado " + await cuenta(p, "inv:cerrado") + " · pregunta " + await p.getByRole("dialog", { name: /Cerrar sin asignar/ }).count() + " · asignaciones " + await cuenta(p, "inv:confirm"));
});
await caso("inv-30 remisión en la vista previa", "", async p => {
  await inv(p); await tipo(p, "Remisión").click(); await espera(p); await p.getByRole("button", { name: "No pagada", exact: true }).click(); await continuar(p).click(); await espera(p);
  ok("inv-30 remisión: «Remisión por $56,900.00 · sin IVA»", await ve(p, /Remisión por \$56,900\.00/) && await ve(p, /sin IVA · a PORTLAND STUDIO/));
});
await caso("inv-31 saldo a favor", "cliente=saldo", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  ok("inv-31 cliente con saldo a favor: el aviso sale al elegir el tipo", await ve(p, /no los? descuenta/));   // (v10.84.72: «no los descuenta», los $5,000.00)
});
await caso("inv-32 dos Esc seguidos", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p);
  await p.getByRole("heading", { name: /Asignar folio/i }).click();
  await p.keyboard.press("Escape"); await p.keyboard.press("Escape"); await espera(p, 300);
  ok("inv-32 dos Esc seguidos: la pregunta sale y se cierra, el modal y los pagos siguen", (await p.getByRole("dialog", { name: /Cerrar sin asignar/ }).count()) === 0 && await dlgInv(p).isVisible() && (await p.getByLabel("Monto del pago 1").inputValue()) === "66004");
});
await caso("pre-11 razón «Otro» vacía o corta", "", async p => {
  await pre(p); await p.getByRole("button", { name: "Factura", exact: true }).click(); await espera(p);
  await p.getByLabel("Otro (especificar)").check(); await espera(p);
  const sinPagos = (await p.getByRole("button", { name: "No pagada", exact: true }).count()) === 0;
  await p.getByLabel("Razón del folio anticipado (otra)").fill("ab"); await espera(p);
  const corta = (await p.getByRole("button", { name: "No pagada", exact: true }).count()) === 0;
  await p.getByLabel("Razón del folio anticipado (otra)").fill("abc"); await espera(p);
  ok("pre-11 razón «Otro» vacía o de 2 letras no avanza; con 3, sí", sinPagos && corta && (await p.getByRole("button", { name: "No pagada", exact: true }).count()) === 1);
});
await caso("pre-12 emisor apagado pide folio", "emisor=off", async p => {
  await pre(p); await p.getByRole("button", { name: "Factura", exact: true }).click(); await espera(p);
  await p.getByLabel("Cliente paga adelantado").check(); await p.getByRole("button", { name: "No pagada", exact: true }).click(); await espera(p);
  const sinFolio = await continuar(p).isDisabled();
  await p.getByRole("button", { name: /^Usar F-137/ }).click(); await espera(p);
  ok("pre-12 emisor apagado: sin folio no deja; con la sugerencia, sí", sinFolio && !(await continuar(p).isDisabled()));
});

// ───────────── PreInvoiceModal
await caso("pre-01 faltan datos", "incompleto=1", async p => {
  await pre(p);
  const d = p.getByRole("dialog", { name: /Faltan datos de la orden/ });
  const foco = await p.evaluate(() => document.activeElement?.textContent?.trim());
  await p.keyboard.press("Escape"); await espera(p);
  ok("pre-01 datos incompletos: diálogo con nombre, foco en «Entendido» y Esc cierra", (await d.count()) === 0 && foco === "Entendido" && (await cuenta(p, "pre:cerrado")) === 1, "foco=" + foco);
});
await caso("pre-02 total a la vista (maquila)", "maquila=1", async p => {
  await pre(p);
  ok("pre-02 maquila: el total usa maq_price (antes no se veía)", await ve(p, /Subtotal \$12,000\.00 · con IVA \$13,920\.00/));
});
await caso("pre-03 captura y clic fuera / Esc", "", async p => {
  await pre(p); await p.getByRole("button", { name: "Factura", exact: true }).click(); await espera(p);
  await p.getByLabel("Cliente paga adelantado").check(); await espera(p);
  await p.mouse.click(8, 8); await espera(p);
  const fuera = await dlgPre(p).isVisible();
  await p.getByRole("heading", { name: /Folio anticipado/i }).click(); await p.keyboard.press("Escape"); await espera(p);
  ok("pre-03 con la razón elegida, el clic fuera no cierra y Esc pregunta", fuera && (await p.getByRole("dialog", { name: /Cerrar sin asignar el folio/ }).count()) === 1);
});
await caso("pre-04 cambiar de tipo con pagos", "", async p => {
  await pre(p); await p.getByRole("button", { name: "Factura", exact: true }).click(); await espera(p);
  await p.getByLabel("Cliente paga adelantado").check(); await pagada(p);
  await p.getByRole("button", { name: "Remisión", exact: true }).click(); await espera(p);
  ok("pre-04 cambiar de tipo con pagos pregunta", (await p.getByRole("dialog", { name: /Cambiar el tipo de comprobante/ }).count()) === 1);
});
await caso("pre-05 vista previa", "", async p => {
  await pre(p); await p.getByRole("button", { name: "Factura", exact: true }).click(); await espera(p);
  await p.getByLabel("Cliente paga adelantado").check(); await p.getByRole("button", { name: "No pagada", exact: true }).click(); await espera(p);
  const bg = await fondo(p, continuar(p));
  await continuar(p).click(); await espera(p);
  await p.screenshot({ path: OUT + "/pre-05-vista-previa.png" });
  ok("pre-05 vista previa con importe, cliente y razón; botones en ámbar oscuro (#b45309)", await ve(p, /Factura por \$66,004\.00/) && await ve(p, /Razón: Cliente paga adelantado/) && bg === "rgb(180, 83, 9)", bg);
});
await caso("pre-06 no se pudo saber quién pone el folio", "emisor=falla", async p => {
  await pre(p); await p.getByRole("button", { name: "Factura", exact: true }).click(); await espera(p);
  ok("pre-06 si falla la consulta del emisor, lo dice y no deja continuar", await ve(p, /No se pudo confirmar si el folio lo asigna el sistema/) && await continuar(p).isDisabled());
});
await caso("pre-07 doble clic en Confirmar folio", "", async p => {
  await pre(p); await p.getByRole("button", { name: "Factura", exact: true }).click(); await espera(p);
  await p.getByLabel("Cliente paga adelantado").check(); await p.getByRole("button", { name: "No pagada", exact: true }).click(); await continuar(p).click(); await espera(p);
  await p.getByRole("button", { name: "Confirmar folio" }).dblclick(); await espera(p, 700);
  ok("pre-07 doble clic en «Confirmar folio» manda UNA vez", (await cuenta(p, "pre:confirm")) === 1, "veces=" + await cuenta(p, "pre:confirm"));
});
await caso("pre-08 sin «Datos completos» ni rayas", "", async p => {
  await pre(p); await p.getByRole("button", { name: "Factura", exact: true }).click(); await espera(p);
  await p.getByLabel("Cliente paga adelantado").check(); await espera(p);
  ok("pre-08 ya no sale «Datos completos.» y no hay rayas largas", !(await ve(p, /Datos completos/)) && !(await ve(p, /—/)));
});
await caso("pre-09 PreInvoice: la nota sin pago", "", async p => {
  await pre(p); await p.getByRole("button", { name: "Factura", exact: true }).click(); await espera(p);
  await p.getByLabel("Cliente paga adelantado").check(); await p.getByRole("button", { name: "No pagada", exact: true }).click(); await espera(p);
  ok("pre-09 en el folio anticipado (sin efectivo aquí), la nota manda a Tesorería", await ve(p, /Tesorería crea el vale de caja/));
});
await caso("pre-10 Tab no se sale", "", async p => {
  await pre(p); await p.keyboard.press("Shift+Tab");
  ok("pre-10 Mayús+Tab al abrir no se sale del diálogo", (await enDialogo(p)) === "preinvoice-modal-title", "foco en " + await enDialogo(p));
});

// ───────────── v10.84.70-70: la critique independiente del 8-oct (23/40). Escritas ANTES del arreglo (vuelta 1).
// Contraste WCAG entre dos colores «rgb(…)»/«rgba(…)» (el fondo con alfa se mezcla sobre blanco frío)
const rgb = s => { const m = String(s).match(/[\d.]+/g) || []; const [r, g, b, a = 1] = m.map(Number); return [r, g, b, a]; };
const sobre = (c, f = [252, 253, 254]) => c.slice(0, 3).map((v, i) => v * c[3] + f[i] * (1 - c[3]));
const lumin = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contraste = (fg, bg) => { const B = sobre(rgb(bg)), F = sobre(rgb(fg), B); const [a, b] = [lumin(F), lumin(B)].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05); };
const colores = loc => loc.evaluate(el => { const cs = getComputedStyle(el); return { fg: cs.color, bg: cs.backgroundColor, borde: cs.borderTopColor, letra: cs.fontFamily, peso: cs.fontWeight, opacidad: Number(cs.opacity) }; });
const pagoNo = p => p.getByRole("button", { name: "No pagada", exact: true });

// [P1] Enter-Enter no emite sin leer la vista previa
await caso("inv-33 Enter, Enter desde «Continuar»", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await continuar(p).focus(); await p.keyboard.press("Enter"); await espera(p, 120);
  const foco = await p.evaluate(() => (document.activeElement?.innerText || "").trim());
  await p.keyboard.press("Enter"); await espera(p, 700);
  ok("inv-33 Enter, Enter: el primero abre la vista previa y el segundo NO emite (el foco no cae en «Confirmar»)", (await cuenta(p, "inv:confirm")) === 0 && !/^(Confirmar|Emitir y entregar)/.test(foco), "foco tras el 1er Enter: «" + foco + "» · emitió " + await cuenta(p, "inv:confirm"));
});
await caso("inv-34 doble clic en «Continuar»", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await continuar(p).dblclick(); await espera(p, 700);
  ok("inv-34 doble clic en «Continuar» se queda en la vista previa (no emite)", (await cuenta(p, "inv:confirm")) === 0 && await ve(p, /Factura por \$66,004\.00/));
});
await caso("inv-35 Ctrl+Enter", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await p.getByRole("heading", { name: /Asignar folio/i }).click(); await p.keyboard.press("Control+Enter"); await espera(p, 400);
  const abrio = await ve(p, /Factura por \$66,004\.00/);
  await p.keyboard.press("Control+Enter"); await espera(p, 600);
  ok("inv-35 Ctrl+Enter abre la vista previa, y en la vista previa no emite", abrio && (await cuenta(p, "inv:confirm")) === 0, "abrió=" + abrio + " · emitió " + await cuenta(p, "inv:confirm"));
});
await caso("inv-36 confirmar a propósito con el teclado", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await continuar(p).click(); await espera(p, 700);
  await final(p).focus(); await p.keyboard.press("Enter"); await espera(p, 600);
  ok("inv-36 con el foco puesto en «Confirmar», Enter sí emite (una vez)", (await cuenta(p, "inv:confirm")) === 1);
});
// [P1] lo capturado no se pierde sin preguntar
await caso("inv-37 «Volver» con un pago", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p);
  await p.getByRole("button", { name: /^(Volver|Cancelar)$/ }).click(); await espera(p, 400);
  const q = p.getByRole("dialog", { name: /Cerrar sin asignar el folio/ });
  const pregunto = (await q.count()) === 1;
  if (pregunto) { await p.getByRole("button", { name: /Seguir capturando|No, cancelar/ }).click(); await espera(p); }
  ok("inv-37 «Volver»/«Cancelar» con un pago capturado pregunta, y «Seguir capturando» lo deja", pregunto && (await cuenta(p, "inv:cerrado")) === 0 && (await p.getByLabel("Monto del pago 1").inputValue().catch(() => "")).replace(/,/g, "").startsWith("66004"));
});
await caso("inv-38 «No pagada» con dos pagos", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p, "40000");
  await p.getByRole("button", { name: /Agregar otro pago/ }).click(); await p.getByRole("radio", { name: "Efectivo" }).nth(1).click(); await p.getByLabel("Monto del pago 2").fill("26004"); await espera(p);
  await pagoNo(p).click(); await espera(p, 300);
  const q = p.getByRole("dialog", { name: /Quitar los pagos/ });
  if (await q.count()) await p.getByRole("button", { name: /Seguir con los pagos|No, cancelar/ }).click().catch(() => {});
  await p.getByRole("button", { name: "Pagada", exact: true }).click(); await espera(p, 300);
  const m1 = (await p.getByLabel("Monto del pago 1").inputValue().catch(() => "")).replace(/,/g, ""), m2 = (await p.getByLabel("Monto del pago 2").inputValue().catch(() => "")).replace(/,/g, "");
  ok("inv-38 «No pagada» con dos pagos no los pierde: al regresar a «Pagada» siguen los dos", m1.startsWith("40000") && m2.startsWith("26004"), "pago 1=«" + m1 + "» · pago 2=«" + m2 + "»");
});
await caso("inv-39 «Volver» sin nada capturado", "", async p => {
  await inv(p); await p.getByRole("button", { name: /^(Volver|Cancelar)$/ }).click(); await espera(p, 300);
  ok("inv-39 «Volver»/«Cancelar» sin nada capturado cierra de inmediato", (await cuenta(p, "inv:cerrado")) === 1);
});
// [P1] lo que sabe la base, al abrir y dentro del diálogo
await caso("inv-40 anticipo del mismo importe, al abrir", "anticipo=mismo", async p => {
  await inv(p); await espera(p, 400);
  await p.screenshot({ path: OUT + "/inv-40-mismo-importe.png" });
  const liga = p.getByRole("button", { name: /^Ligar F-9135 y entregar/ });
  ok("inv-40 al abrir pregunta si F-9135 ($66,004.00) es la factura de este trabajo, y el botón principal es «Ligar F-9135 y entregar»", await ve(p, /F-9135/) && await ve(p, /\$66,004\.00/) && (await liga.count()) === 1 && await liga.isEnabled());
});
await caso("inv-41 ligar de punta a punta", "anticipo=mismo", async p => {
  await inv(p); await espera(p, 400);
  await p.getByRole("button", { name: /^Ligar F-9135 y entregar/ }).click(); await espera(p, 600);
  const prev = await ve(p, /Vas a ligar F-9135/) && await ve(p, /no se emite (un )?folio nuevo/i);
  await final(p).click(); await espera(p, 600);
  ok("inv-41 «Ligar…» lleva a una vista previa que lo dice y al confirmar liga F-9135 sin emitir otro folio", prev && (await cuenta(p, "inv:ligar F-9135")) === 1 && (await cuenta(p, "inv:confirm")) === 0);
});
await caso("inv-42 al ligar no se piden pagos", "anticipo=mismo", async p => {
  await inv(p); await espera(p, 400);
  ok("inv-42 con F-9135 por ligar no se piden pagos aquí: dice su estado y que el cobro va en CobranzaFlow", (await p.getByRole("button", { name: "Pagada", exact: true }).count()) === 0 && await ve(p, /CobranzaFlow/) && await ve(p, /pendiente|pagada/i));
});
await caso("inv-43 anticipo de otro importe", "anticipo=otro", async p => {
  await inv(p); await espera(p, 400);
  await p.screenshot({ path: OUT + "/inv-43-otro-importe.png" });
  const dice = await ve(p, /F-9140/) && await ve(p, /\$2,157\.60/);
  await p.getByRole("button", { name: /Facturar por partes/ }).click(); await espera(p, 300);
  ok("inv-43 al abrir dice que F-9140 ($2,157.60) es de otro importe y «Facturar por partes» lleva ahí", dice && (await cuenta(p, "inv:partes")) === 1);
});
await caso("inv-44 de otro importe, la factura completa sigue", "anticipo=otro", async p => {
  await inv(p); await espera(p, 400); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await continuar(p).click(); await espera(p, 700);
  // (v10.84.104: «Continuar» pregunta antes por F-9140; aquí se contesta «de todos modos»)
  await p.getByRole("button", { name: /Asignar el folio de todos modos/ }).click().catch(() => {}); await espera(p, 600);
  const prev = await ve(p, /F-9140/) && await ve(p, /sin ligar/);
  await final(p).click(); await espera(p, 600);
  ok("inv-44 con una de otro importe se puede emitir la completa; la vista previa dice que F-9140 se queda sin ligar y no se pregunta otra vez", prev && (await cuenta(p, "inv:confirm")) === 1);
});
await caso("inv-45 no se pudieron leer", "anticipo=falla", async p => {
  await inv(p); await espera(p, 400);
  const avisa = await ve(p, /No se pudo revisar si (ya )?hay una factura por adelantado|No pude revisar si .* tiene facturas hechas sin orden/) && await p.getByRole("button", { name: "Reintentar" }).first().isVisible();
  await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  // (v10.84.96 — antes afirmaba «sin efectivo deja seguir»: la base sólo frena una del MISMO importe, y un anticipo o una parte de otro
  //  importe se cobraba dos veces. Ahora no deja seguir, con o sin efectivo, hasta leer o hasta que Karla marque que revisó)
  const sinEfectivo = await continuar(p).isDisabled() && await ve(p, /Sin revisar las facturas hechas sin orden no se emite/);
  await p.getByLabel(/Ya revisé en CobranzaFlow/).check(); await espera(p, 200);
  const conCasilla = !(await continuar(p).isDisabled());
  ok("inv-45 si no se pudieron leer: lo dice con «Reintentar» y no deja seguir (con o sin efectivo) hasta que Karla marca que revisó en CobranzaFlow", avisa && sinEfectivo && conCasilla, `avisa=${avisa} · sin lectura frena=${sinEfectivo} · con la casilla sigue=${conCasilla}`);
});
await caso("inv-46 el error de la base, dentro", "falla=1", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p); await continuar(p).click(); await espera(p, 700);
  await final(p).click(); await espera(p, 700);
  const alerta = dlgInv(p).getByRole("alert");
  const txt = (await alerta.count()) ? (await alerta.first().innerText()) : "";
  ok("inv-46 si la base rechaza, el diálogo lo dice adentro (role=alert), en palabras, y lo capturado sigue", /sin conexión/.test(txt) && await dlgInv(p).isVisible(), "alerta: «" + txt.slice(0, 90) + "»");
});
await caso("inv-47 se emitió por adelantado mientras capturaba", "adelantada=1", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await continuar(p).click(); await espera(p, 700);
  await final(p).click(); await espera(p, 900);
  ok("inv-47 si la base dice que ya hay una por adelantado, el diálogo lo dice y ofrece «Ligar F-9135 y entregar»", await dlgInv(p).isVisible() && await ve(p, /F-9135/) && (await p.getByRole("button", { name: /^Ligar F-9135 y entregar/ }).count()) === 1);
});
// [P2] capturar un pago
await caso("inv-48 «Pagada» trae el total", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  await p.getByRole("button", { name: "Pagada", exact: true }).click(); await espera(p, 200);
  const v = (await p.getByLabel("Monto del pago 1").inputValue()).replace(/,/g, "");
  ok("inv-48 «Pagada» llena el pago 1 con el total ($66,004.00)", Number(v) === 66004, "monto=«" + v + "»");
});
await caso("inv-49 otro pago trae lo que falta", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p, "40000");
  await p.getByRole("button", { name: /Agregar otro pago/ }).click(); await espera(p, 200);
  const v = (await p.getByLabel("Monto del pago 2").inputValue()).replace(/,/g, "");
  ok("inv-49 «Agregar otro pago» lo llena con lo que falta ($26,004.00)", Number(v) === 26004, "monto=«" + v + "»");
});
await caso("inv-50 la rueda no cambia el dinero", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p);
  const campo = p.getByLabel("Monto del pago 1"); await campo.click(); const caja = await campo.boundingBox();
  await p.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2); await p.mouse.wheel(0, 120); await espera(p, 200); await p.mouse.wheel(0, -240); await espera(p, 200);
  const v = (await campo.inputValue()).replace(/,/g, "");
  // (vuelta 1: la rueda sola no lo mueve en el navegador sin pantalla; el campo numérico sí se mueve con las flechas, y con la rueda en Windows)
  await campo.press("ArrowDown"); await espera(p, 150); const v2 = (await campo.inputValue()).replace(/,/g, "");
  const tipoCampo = await campo.getAttribute("type");
  ok("inv-50 con el cursor en el monto, ni la rueda ni las flechas cambian el dinero (no es un campo numérico)", Number(v) === 66004 && Number(v2) === 66004 && tipoCampo !== "number", "rueda=«" + v + "» · ↓=«" + v2 + "» · type=" + tipoCampo);
});
await caso("inv-51 el monto: dos decimales y sin signo", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p, "66004.004");
  const a = (await p.getByLabel("Monto del pago 1").inputValue()).replace(/,/g, "");
  await p.getByLabel("Monto del pago 1").fill("-500"); await espera(p, 150);
  const b = (await p.getByLabel("Monto del pago 1").inputValue()).replace(/,/g, "");
  ok("inv-51 el monto no acepta un tercer decimal ni el signo menos", !/\.\d{3}/.test(a) && !b.includes("-"), "«66004.004» → «" + a + "» · «-500» → «" + b + "»");
});
await caso("inv-52 el monto a la vista a 1366", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  await p.getByRole("button", { name: "Pagada", exact: true }).click(); await espera(p, 300);
  const c = await p.getByLabel("Monto del pago 1").boundingBox();
  ok("inv-52 a 1366×768, al elegir «Pagada» el monto se ve sin hacer scroll", !!c && c.y >= 0 && c.y + c.height <= 768 - 80, "y=" + (c && Math.round(c.y)));
});
await caso("inv-53 el tipo elegido se encoge", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 300);
  const c = await tipo(p, "Factura").boundingBox();
  ok("inv-53 elegido el tipo, su control mide como mucho 64 px de alto (antes ~140)", !!c && c.height <= 64, "alto=" + (c && Math.round(c.height)));
});
await caso("inv-54 a 1920 no hace scroll con dos pagos", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p, "40000");
  await p.getByRole("button", { name: /Agregar otro pago/ }).click(); await p.getByRole("radio", { name: "Efectivo" }).nth(1).click(); await p.getByLabel("Monto del pago 2").fill("26004"); await espera(p, 300);
  await p.screenshot({ path: OUT + "/inv-54-1920.png" });
  const hace = await dlgInv(p).evaluate(d => [...d.querySelectorAll("*")].some(el => el.scrollHeight > el.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(el).overflowY)));
  ok("inv-54 a 1920×1080 con dos pagos, el diálogo cabe sin scroll", !hace);
}, { width: 1920, height: 1080 });
await caso("inv-55 métodos en una línea y con flechas", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  await p.getByRole("button", { name: "Pagada", exact: true }).click(); await espera(p, 200);
  const grupo = p.getByRole("radiogroup", { name: /Método de pago 1/ }); const c = await grupo.boundingBox();
  await p.getByRole("radio", { name: "Transferencia" }).first().click(); await p.getByRole("radio", { name: "Transferencia" }).first().focus();
  await p.keyboard.press("ArrowRight"); await espera(p, 150);
  const sel = await grupo.getByRole("radio", { checked: true }).first().innerText().catch(() => "");
  ok("inv-55 los métodos van en un renglón (≤ 48 px) y la flecha → cambia de método", !!c && c.height <= 48 && /Tarjeta/.test(sel), "alto=" + (c && Math.round(c.height)) + " · tras → «" + sel.trim() + "»");
});
// [P2] el color y el botón apagado
await caso("inv-56 «Continuar» apagado dice por qué y se lee", "", async p => {
  await inv(p); await espera(p, 300);
  const col = await colores(continuar(p));
  const razon1 = await ve(p, /Elige (si es )?factura o remisión|Elige el tipo/);
  await tipo(p, "Factura").click(); await espera(p);
  const razon2 = await ve(p, /Elige (el estado de pago|si ya pagó)/);
  // (vuelta 1: el contraste sin la opacidad daba 4.70; el botón estaba al 40% y se leía a 1.7:1. Un estado no se dice con opacidad.)
  ok("inv-56 «Continuar» apagado: se lee (≥ 4.5:1, sin transparencia) y una línea dice qué falta (tipo, luego el pago)", col.opacidad >= 0.99 && contraste(col.fg, col.bg) >= 4.5 && razon1 && razon2, "opacidad=" + col.opacidad + " · contraste=" + contraste(col.fg, col.bg).toFixed(2) + " · razón tipo=" + razon1 + " · razón pago=" + razon2);
});
await caso("inv-57 un solo color para la acción", "cliente=corona&saldoCorona=60000", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  const fac = (await colores(continuar(p))).bg;
  await tipo(p, "Remisión").click(); await espera(p); const q = p.getByRole("dialog", { name: /Cambiar el tipo/ }); if (await q.count()) await p.getByRole("button", { name: /^Cambiar/ }).click(); await espera(p); await pagoNo(p).click(); await espera(p);
  const rem = (await colores(continuar(p))).bg;
  await p.getByRole("button", { name: /^Aplicar saldo/ }).click(); await espera(p); if (await q.count()) await p.getByRole("button", { name: /^Cambiar/ }).click(); await espera(p);
  const cor = (await colores(continuar(p))).bg;
  ok("inv-57 «Continuar» tiene el mismo color con factura, remisión y «Aplicar saldo»", fac === rem && rem === cor, [fac, rem, cor].join(" · "));
});
await caso("inv-58 el tipo no usa los colores del pago", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 300); const f = (await colores(tipo(p, "Factura"))).borde;
  await tipo(p, "Remisión").click(); await espera(p, 300); const r = (await colores(tipo(p, "Remisión"))).borde;
  ok("inv-58 Factura y Remisión elegidas se marcan con el mismo color (el del sistema), no violeta y verde", f === r, f + " · " + r);
});
await caso("inv-59 «No pagada» no es un aviso", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p, 200);
  const c = await colores(pagoNo(p));
  const ambar = ["rgb(255, 149, 0)", "rgb(229, 138, 18)", "rgb(180, 83, 9)"];
  ok("inv-59 «No pagada» elegida (el crédito de siempre) no va en ámbar de aviso", !ambar.includes(c.borde) && !ambar.includes(c.fg), c.borde + " · " + c.fg);
});
await caso("inv-60 quitar un pago", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p, "40000");
  await p.getByRole("button", { name: /Agregar otro pago/ }).click(); await espera(p, 200);
  const b = p.getByRole("button", { name: "Quitar el pago 2" });
  const hay = (await b.count()) === 1; const c = hay ? await colores(b) : { letra: "", peso: "" };
  ok("inv-60 quitar un pago es una «×» discreta («Quitar el pago 2»), en la letra del sistema y sin negrita", hay && /Geist/.test(c.letra) && Number(c.peso) <= 600 && !(await ve(p, /^Eliminar$/)), "existe=" + hay + " · " + c.letra.split(",")[0] + " " + c.peso);
});
await caso("inv-61 no regaña antes de tiempo", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  await p.getByRole("button", { name: "Pagada", exact: true }).click(); await espera(p, 300);
  ok("inv-61 recién elegida «Pagada», no salen «incompleto» ni el ⚠ de la referencia en ámbar", !(await ve(p, /· incompleto/)) && (await dlgInv(p).locator('label:has-text("Ref bancaria") svg').count()) === 0);
});
// menores
await caso("inv-62 «día(s)»", "anticipo=otro", async p => {
  await inv(p); await espera(p, 400);
  ok("inv-62 los días van en su número («hace 1 día»), sin «día(s)»", !(await ve(p, /día\(s\)/)) && await ve(p, /hace 1 día\b/));
});
await caso("inv-63 la vista previa nombra los métodos y el vale", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p, "40000");
  await p.getByRole("button", { name: /Agregar otro pago/ }).click(); await p.getByRole("radio", { name: "Efectivo" }).nth(1).click(); await p.getByLabel("Monto del pago 2").fill("26004"); await espera(p);
  await continuar(p).click(); await espera(p, 700);
  ok("inv-63 la vista previa dice «Transferencia» y «Efectivo» (no los ids) y que se crea e imprime el vale de caja", await ve(p, /Transferencia/) && await ve(p, /Efectivo/) && !(await ve(p, /transferencia \+ efectivo/)) && await ve(p, /vale de caja/i));
});
await caso("inv-64 sin precio no se piden pagos", "precio0=1", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 300);
  const pagadaHay = (await p.getByRole("button", { name: "Pagada", exact: true }).count()) > 0 && await p.getByRole("button", { name: "Pagada", exact: true }).isEnabled();
  ok("inv-64 sin precio no deja capturar pagos (no «$0.00 ✓ Cubierto») y dice por qué", !pagadaHay && await ve(p, /sin precio/i));
});
await caso("inv-65 la pregunta de cerrar", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p);
  await p.getByRole("heading", { name: /Asignar folio/i }).click(); await p.keyboard.press("Escape"); await espera(p, 300);
  const d = p.getByRole("dialog", { name: /Cerrar sin asignar/ });
  const desc = await d.getAttribute("aria-describedby").catch(() => null);
  ok("inv-65 la pregunta de cerrar dice «Seguir capturando» (no «No, cancelar») y se describe para el lector de pantalla", (await p.getByRole("button", { name: "Seguir capturando" }).count()) === 1 && !!desc, "aria-describedby=" + desc);
});
await caso("inv-66 los estados de pago se anuncian", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p, 200);
  ok("inv-66 «No pagada / Parcial / Pagada» dicen cuál está elegido (aria-pressed)", (await pagoNo(p).getAttribute("aria-pressed")) === "true" && (await p.getByRole("button", { name: "Pagada", exact: true }).getAttribute("aria-pressed")) === "false");
});

// ───────────── v10.84.70, segunda tanda: por donde NO se diseñó el arreglo
// (sabotaje S4, 8-oct: un doble clic en «Ligar…» no ligaba aunque se quitara el escudo, porque la vista previa mide otro alto y el pie
//  se mueve: el segundo clic caía en otro lado, por suerte. Se comprueba el escudo mismo: está puesto justo después del clic.)
const hayEscudo = p => p.evaluate(() => !!document.querySelector('[data-escudo="1"]'));
await caso("inv-67 doble clic en «Ligar» y en «Confirmar»", "anticipo=mismo", async p => {
  await inv(p); await espera(p, 400);
  await p.getByRole("button", { name: /^Ligar F-9135 y entregar/ }).click();
  const escudo = await hayEscudo(p); await espera(p, 700);
  const enVista = await ve(p, /Vas a ligar F-9135/) && (await cuenta(p, "inv:ligar")) === 0;
  await final(p).dblclick(); await espera(p, 800);
  ok("inv-67 tras «Ligar…» queda el escudo (el segundo clic no llega a «Confirmar») y doble clic en «Confirmar» liga UNA vez", escudo && enVista && (await cuenta(p, "inv:ligar")) === 1, "escudo=" + escudo + " · ligó " + await cuenta(p, "inv:ligar"));
});
await caso("inv-82 el escudo después de «Continuar»", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await continuar(p).click(); const escudo = await hayEscudo(p);
  ok("inv-82 tras «Continuar» queda el escudo medio segundo (el segundo clic de un doble clic no llega a «Confirmar»)", escudo);
});
await caso("inv-68 ligar cuando la base falla", "anticipo=mismo&falla=1", async p => {
  await inv(p); await espera(p, 400);
  await p.getByRole("button", { name: /^Ligar F-9135 y entregar/ }).click(); await espera(p, 700);
  await final(p).click(); await espera(p, 700);
  const alerta = dlgInv(p).getByRole("alert"); const txt = (await alerta.count()) ? await alerta.first().innerText() : "";
  ok("inv-68 si ligar falla, el diálogo lo dice adentro y se puede reintentar (sigue «Confirmar»)", /No se ligó F-9135/.test(txt) && await final(p).isEnabled(), "«" + txt.slice(0, 80) + "»");
});
await caso("inv-69 «No es de este trabajo» y de regreso", "anticipo=mismo", async p => {
  await inv(p); await espera(p, 400);
  await p.getByRole("button", { name: "No es de este trabajo" }).click(); await espera(p, 300);
  const avisa = await ve(p, /no deja emitir otra factura por \$66,004\.00/);
  await tipo(p, "Factura").click(); await espera(p); await pagada(p);
  await p.getByRole("button", { name: /^Ligar F-9135 a esta orden$/ }).click(); await espera(p, 300);
  const regreso = (await p.getByRole("button", { name: /^Ligar F-9135 y entregar/ }).count()) === 1;
  await p.getByRole("button", { name: "No es de este trabajo" }).click(); await espera(p, 300);
  const sigue = (await p.getByLabel("Monto del pago 1").inputValue()).replace(/,/g, "").startsWith("66004");
  ok("inv-69 «No es de este trabajo» avisa que la base no deja otra por el mismo importe; «Ligar F-9135 a esta orden» regresa, y lo capturado no se pierde", avisa && regreso && sigue, `avisa=${avisa} · regresa=${regreso} · pago sigue=${sigue}`);
});
await caso("inv-70 la lectura tarda más que el tope", "anticipo=lenta", async p => {
  await p.click("#abrir-inv"); await dlgInv(p).waitFor(); await espera(p, 900);
  const revisando = await ve(p, /Revisando si ya se facturó por adelantado/);
  await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  const apagado = await continuar(p).isDisabled();
  // (tercera revisión: espera a lo que mide, no segundos fijos. Medía en la ventana entre los 8 s del tope y los 9.5 s de la
  //  respuesta tardía, y el escudo contra el doble clic retrasó sus clics ~0.4 s: medía tarde, ya con F-9140 en pantalla)
  // (v10.84.72: al tope dice que TARDA —no «falló la red»—; lo que mide sigue igual: sin efectivo se puede seguir)
  // (v10.84.96 — al tope, sin la lectura, «Continuar» sigue apagado: antes afirmaba que sin efectivo se podía seguir)
  const tope = await p.getByText(/está tardando|No pude revisar si/).first().waitFor({ timeout: 9000 }).then(() => true, () => false)
    && await continuar(p).isDisabled();
  const tarde = await p.getByText(/F-9140/).first().waitFor({ timeout: 4000 }).then(() => true, () => false);
  ok("inv-70 mientras revisa, «Continuar» espera y lo dice; a los 8 s, sin la lectura, sigue apagado; si llega tarde, lo muestra", revisando && apagado && tope && tarde, `revisando=${revisando} · apagado=${apagado} · tope=${tope} · tarde=${tarde}`);
});
await caso("inv-71 «Reintentar» la lectura", "anticipo=falla1", async p => {
  await inv(p); await espera(p, 400);
  const avisa = await ve(p, /No (se pudo|pude) revisar/);
  await p.getByRole("button", { name: "Reintentar" }).first().click(); await espera(p, 600);
  ok("inv-71 «Reintentar» vuelve a leer y, si contesta, dice lo que encontró (F-9140)", avisa && await ve(p, /F-9140/) && !(await ve(p, /No (se pudo|pude) revisar/)));
});
await caso("inv-72 el foco al regresar con «Atrás»", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await continuar(p).click(); await espera(p, 700);
  const enVista = await p.evaluate(() => document.activeElement?.getAttribute("role") === "group");
  await p.getByRole("button", { name: /Atrás/ }).click(); await espera(p, 400);
  const dentro = await enDialogo(p);
  ok("inv-72 en la vista previa el foco está en ella; con «Atrás» regresa al diálogo (no al fondo)", enVista && dentro === "invoice-modal-title", `vista=${enVista} · tras Atrás=${dentro}`);
});
await caso("inv-73 Ctrl+Enter con el botón apagado", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  await p.getByRole("heading", { name: /Asignar folio/i }).click(); await p.keyboard.press("Control+Enter"); await espera(p, 400);
  ok("inv-73 Ctrl+Enter sin poder seguir (falta el pago) no abre la vista previa", !(await ve(p, /Factura por \$66,004\.00/)) && await continuar(p).isDisabled());
});
await caso("inv-74 Ctrl+Enter para ligar", "anticipo=mismo", async p => {
  await inv(p); await espera(p, 400);
  await p.getByRole("heading", { name: /Asignar folio/i }).click(); await p.keyboard.press("Control+Enter"); await espera(p, 500);
  const vista = await ve(p, /Vas a ligar F-9135/);
  await p.keyboard.press("Control+Enter"); await espera(p, 500);
  ok("inv-74 Ctrl+Enter lleva a la vista previa de ligar, y ahí no liga solo", vista && (await cuenta(p, "inv:ligar")) === 0);
});
await caso("inv-75 pegar un monto con comas", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p, "66,004.00");
  const v = await p.getByLabel("Monto del pago 1").inputValue();
  ok("inv-75 «66,004.00» pegado queda en 66004.00 y cubre el total", Number(v) === 66004 && await ve(p, /Cubierto/), "«" + v + "»");
});
await caso("inv-76 las flechas en los extremos", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  await p.getByRole("button", { name: "Pagada", exact: true }).click(); await espera(p, 200);
  const r0 = p.getByRole("radiogroup", { name: /Método de pago 1/ }).getByRole("radio").first(); await r0.focus();
  await p.keyboard.press("ArrowLeft"); await espera(p, 150);
  const ultimo = await p.getByRole("radiogroup", { name: /Método de pago 1/ }).getByRole("radio", { checked: true }).innerText().catch(() => "");
  await p.keyboard.press("Home"); await espera(p, 150);
  const primero = await p.getByRole("radiogroup", { name: /Método de pago 1/ }).getByRole("radio", { checked: true }).innerText().catch(() => "");
  const foco = await p.evaluate(() => document.activeElement?.getAttribute("role"));
  ok("inv-76 ← desde el primero va al último («Otro»), Inicio regresa al primero («Efectivo»), y el foco sigue en el grupo", /Otro/.test(ultimo) && /Efectivo/.test(primero) && foco === "radio", `← «${ultimo.trim()}» · Inicio «${primero.trim()}» · foco ${foco}`);
});
await caso("inv-77 Corona en dos columnas", "cliente=corona&saldoCorona=60000", async p => {
  // (v10.84.141: con el saldo que no alcanza ya no se llega aquí; el signo del saldo negativo lo mide inv-26 en el primer paso)
  await inv(p); await p.getByRole("button", { name: /^Aplicar saldo/ }).click(); await espera(p, 300);
  await continuar(p).click(); await espera(p, 700);
  ok("inv-77 «Aplicar saldo» dice la acción y el monto («Descontar $56,900.00…») y el saldo después", await ve(p, /Descontar \$56,900\.00 de lo facturado por adelantado/) && await ve(p, /\$3,100\.00/) && !(await ve(p, /No alcanza/)));
});
await caso("inv-78 Cuadra en dos columnas", "cliente=cuadra", async p => {
  await inv(p); await p.getByRole("button", { name: /^Sin factura · Stock/ }).click(); await espera(p, 400);
  const c = await continuar(p).boundingBox();
  ok("inv-78 «Sin factura · Stock» a 1366: dice que no lleva pago y «Continuar» se ve sin scroll", await ve(p, /Cargar a stock no lleva pago/) && !!c && c.y + c.height <= 768, "y=" + (c && Math.round(c.y)));
});
await caso("inv-79 «No pagada» y de regreso con un parcial", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  await p.getByRole("button", { name: "Parcial", exact: true }).click(); await espera(p, 200);
  await p.getByRole("radio", { name: "Cheque" }).first().click(); await p.getByLabel("Monto del pago 1").fill("1000"); await espera(p, 150);
  await pagoNo(p).click(); await espera(p, 200);
  const dice = await ve(p, /pago que capturaste se guardó/);
  await p.getByRole("button", { name: "Parcial", exact: true }).click(); await espera(p, 200);
  const v = await p.getByLabel("Monto del pago 1").inputValue();
  ok("inv-79 «No pagada» dice que el pago se guardó; al volver a «Parcial» regresa el cheque de $1,000", dice && Number(v) === 1000 && (await p.getByRole("radio", { name: "Cheque", checked: true }).count()) === 1, "monto=«" + v + "»");
});
await caso("inv-80 Esc en el modo de ligar", "anticipo=mismo", async p => {
  await inv(p); await espera(p, 400);
  await p.getByRole("heading", { name: /Asignar folio/i }).click(); await p.keyboard.press("Escape"); await espera(p, 300);
  ok("inv-80 con F-9135 por ligar y nada capturado, Esc cierra sin preguntar", (await cuenta(p, "inv:cerrado")) === 1);
});
await caso("inv-81 a 1920 la vista previa no se estira", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await continuar(p).click(); await espera(p, 700);
  const c = await p.getByRole("group", { name: /Lo que vas a emitir/ }).boundingBox();
  ok("inv-81 a 1920 el resumen de la vista previa mide como mucho 560 px de ancho (se lee de una mirada)", !!c && c.width <= 562, "ancho=" + (c && Math.round(c.width)));
}, { width: 1920, height: 1080 });

// ───────────── v10.84.70, segunda revisión independiente (28/40): escritas ANTES de su arreglo
await caso("inv-83 el efectivo capturado y la factura por adelantado", "adelantada=1", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  await p.getByRole("button", { name: "Pagada", exact: true }).click(); await espera(p, 200);
  await p.getByRole("radio", { name: "Efectivo" }).first().click(); await p.getByLabel(/Quién entregó el efectivo del pago 1/).fill("Sr. Ramírez"); await espera(p, 150);
  await continuar(p).click(); await espera(p, 700); await final(p).click(); await espera(p, 900);
  const dice = await ve(p, /Capturaste \$66,004\.00 en efectivo/) && await ve(p, /no se cobra aquí/);
  const liga = p.getByRole("button", { name: /^Ligar F-9135 y entregar/ }).first();
  const frena = await liga.isDisabled();
  await p.getByLabel("Lo registro en CobranzaFlow").check(); await espera(p, 200);
  await liga.click(); await espera(p, 700);
  const enVista = await ve(p, /no se cobra aquí/);
  await final(p).click(); await espera(p, 700);
  const lg = (await log(p)).split("\n").find(l => l.startsWith("inv:ligar")) || "";
  ok("inv-83 con efectivo y la del mismo importe: dice lo capturado, no deja ligar sin reconocerlo, la vista previa lo repite y App recibe lo que no se cobró", dice && frena && enVista && /sinCobrar/.test(lg) && /Ram/.test(lg), `dice=${dice} · frena=${frena} · vista=${enVista} · «${lg.slice(0, 120)}»`);
});
await caso("inv-84 «No es de este trabajo» y el mismo tipo", "anticipo=mismo", async p => {
  await inv(p); await espera(p, 400);
  await p.getByRole("button", { name: "No es de este trabajo" }).click(); await espera(p, 300);
  await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  ok("inv-84 con la factura del mismo importe sin ligar, emitir otra factura no se deja (la base la rechaza) y se dice por qué", await continuar(p).isDisabled() && await ve(p, /la base no deja emitir otra factura por \$66,004\.00/));
});
await caso("inv-85 el foco tras la pregunta de cambiar el tipo", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p);
  await tipo(p, "Remisión").click(); await espera(p, 300);
  await p.getByRole("button", { name: "No, cancelar" }).click(); await espera(p, 400);
  ok("inv-85 al cerrar «¿Cambiar el tipo?», el foco regresa al diálogo (no al fondo)", (await enDialogo(p)) === "invoice-modal-title", "foco en " + await enDialogo(p));
});
await caso("inv-86 el foco tras un error", "falla=1", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await continuar(p).click(); await espera(p, 700);
  await final(p).click(); await espera(p, 800);
  const rol = await p.evaluate(() => document.activeElement?.getAttribute("role"));
  ok("inv-86 si la base rechaza, el foco va al aviso del error, dentro del diálogo", rol === "alert" && (await enDialogo(p)) === "invoice-modal-title", "rol=" + rol);
});
await caso("inv-87 «Facturar por partes» con algo capturado", "anticipo=otro", async p => {
  await inv(p); await espera(p, 400); await tipo(p, "Factura").click(); await espera(p); await pagada(p);
  await p.getByRole("button", { name: /Facturar por partes/ }).click(); await espera(p, 300);
  ok("inv-87 con un pago capturado, «Facturar por partes» pregunta antes de tirarlo", (await cuenta(p, "inv:partes")) === 0 && (await p.getByRole("dialog", { name: /Facturar por partes/ }).count()) === 1);
});
await caso("inv-88 decidir si se liga, con qué compararla", "anticipo=mismo", async p => {
  await inv(p); await espera(p, 400);
  const pregunta = await ve(p, /F-9135 es del mismo importe: ¿es la factura de este trabajo\?/);
  const compara = await ve(p, /Esta orden/) && await ve(p, /P-0600/);
  const b = await p.getByRole("button", { name: "No es de este trabajo" }).boundingBox();
  ok("inv-88 el aviso pregunta si es de este trabajo, pone la orden junto a F-9135, y «No es de este trabajo» es un botón (≥ 32 px)", pregunta && compara && !!b && b.height >= 32, `pregunta=${pregunta} · compara=${compara} · alto=${b && Math.round(b.height)}`);
});
await caso("inv-89 «Parcial» que cubre el total", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  await p.getByRole("button", { name: "Parcial", exact: true }).click(); await p.getByRole("radio", { name: "Transferencia" }).first().click();
  await p.getByLabel("Monto del pago 1").fill("66004"); await espera(p, 200);
  ok("inv-89 «Parcial» por el total no dice «Cubierto» y la razón manda a «Pagada»", !(await ve(p, /✓?\s*Cubierto/)) && await ve(p, /elige «Pagada»/));
});
await caso("inv-90 el botón final dice lo que hace", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await continuar(p).click(); await espera(p, 700);
  ok("inv-90 el botón final dice «Emitir y entregar» (no «Confirmar»)", (await p.getByRole("button", { name: /^Emitir y entregar/ }).count()) === 1 && (await p.getByRole("button", { name: /^Confirmar$/ }).count()) === 0);
});
await caso("inv-91 la instrucción no es un aviso", "", async p => {
  await inv(p); await espera(p, 300);
  const c = await colores(p.getByText(/Elige si es factura o remisión/).first());
  ok("inv-91 «Elige si es factura o remisión.» va en gris (instrucción), no en ámbar de aviso", !["rgb(180, 83, 9)", "rgb(229, 138, 18)", "rgb(255, 149, 0)"].includes(c.fg), c.fg);
});
await caso("inv-92 sin precio, «No pagada» sola", "precio0=1", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 300);
  ok("inv-92 sin precio, «No pagada» queda elegida sola y se puede continuar", (await pagoNo(p).getAttribute("aria-pressed")) === "true" && !(await continuar(p).isDisabled()));
});
await caso("inv-93 Cuadra queda «En stock»", "cliente=cuadra", async p => {
  await inv(p); await p.getByRole("button", { name: /^Sin factura · Stock/ }).click(); await espera(p, 400); await continuar(p).click(); await espera(p, 700);
  ok("inv-93 la vista previa de Cuadra dice que queda «En stock» (no «Entregada»)", await ve(p, /En stock/) && !(await ve(p, /quedará Entregada/)));
});
await caso("inv-94 los tipos mientras carga el cliente", "lenta=1", async p => {
  await p.click("#abrir-inv"); await dlgInv(p).waitFor(); await espera(p, 600);
  const c = await colores(tipo(p, "Factura"));
  ok("inv-94 mientras carga el cliente, los tipos apagados no van con opacidad (se leen)", c.opacidad >= 0.99, "opacidad=" + c.opacidad);
});
await caso("inv-95 agregar un pago lleva a él", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p, "40000");
  await p.getByRole("button", { name: /Agregar otro pago/ }).click(); await espera(p, 300);
  const enfocado = await p.evaluate(() => { const a = document.activeElement; return a?.getAttribute("role") === "radio" && /Método de pago 2/.test(a.closest('[role="radiogroup"]')?.getAttribute("aria-label") || ""); });
  ok("inv-95 «Agregar otro pago» deja el foco en el método del pago 2", enfocado);
}, { width: 1366, height: 657 });
await caso("inv-96 Corona: con saldo que no alcanza no se llega a la vista previa", "cliente=corona", async p => {
  // (v10.84.141: era «la vista previa repite que el saldo queda negativo»; con la decisión no se llega a la vista previa: ni con el botón ni con Ctrl+Enter)
  await inv(p); await p.getByRole("button", { name: /^Aplicar saldo/ }).click(); await espera(p, 300);
  await p.keyboard.press("Control+Enter"); await espera(p, 700);
  ok("inv-96 con saldo que no alcanza, Ctrl+Enter tampoco lleva a la vista previa", await continuar(p).isDisabled() && !(await ve(p, /Descontar \$56,900\.00 de lo facturado por adelantado/)) && await ve(p, /No alcanza el saldo/));
});

// ───────────── v10.84.70, tercera revisión independiente (30/40), el P1: el segundo clic de un doble clic caía en lo que la ventana
// acababa de poner bajo el cursor (está centrada y cambia de alto). Escritas ANTES del arreglo.
const metodoElegido = (p, n) => p.getByRole("radiogroup", { name: new RegExp("Método de pago " + n + "$") }).getByRole("radio", { checked: true }).count();
await caso("inv-97 doble clic en «Agregar otro pago»", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  await p.getByRole("button", { name: "Pagada", exact: true }).click(); await espera(p, 200);
  await p.getByRole("radio", { name: "Cheque" }).first().click(); await p.getByLabel("Monto del pago 1").fill("30000"); await espera(p, 200);
  await p.getByRole("button", { name: /Agregar otro pago/ }).dblclick(); await espera(p, 600);
  const elegido = await metodoElegido(p, 2);
  ok("inv-97 doble clic en «Agregar otro pago»: el pago 2 no queda con un método elegido solo (y no se puede continuar)", elegido === 0 && await continuar(p).isDisabled(), "métodos elegidos en el pago 2: " + elegido);
});
await caso("inv-98 doble clic en «Pagada»", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  await p.getByRole("button", { name: "Pagada", exact: true }).dblclick(); await espera(p, 600);
  const elegido = await metodoElegido(p, 1);
  ok("inv-98 doble clic en «Pagada»: el pago 1 (que ya trae el total) no queda con un método elegido solo", elegido === 0, "métodos elegidos: " + elegido);
});
await caso("inv-99 doble clic en «No es de este trabajo»", "anticipo=mismo", async p => {
  await inv(p); await espera(p, 400);
  await p.getByRole("button", { name: "No es de este trabajo" }).dblclick(); await espera(p, 600);
  const elegidos = await p.getByRole("button", { pressed: true }).count();
  ok("inv-99 doble clic en «No es de este trabajo»: no queda elegido ningún tipo de comprobante", elegidos === 0, "elegidos: " + elegidos);
});
await caso("inv-100 doble clic en «Ligar F-9135 a esta orden»", "anticipo=mismo", async p => {
  await inv(p); await espera(p, 400);
  await p.getByRole("button", { name: "No es de este trabajo" }).click(); await espera(p, 600);
  await p.getByRole("button", { name: /^Ligar F-9135 a esta orden$/ }).dblclick(); await espera(p, 600);
  ok("inv-100 doble clic en «Ligar F-9135 a esta orden»: la ventana no se cierra", await dlgInv(p).isVisible() && (await cuenta(p, "inv:cerrado")) === 0);
});
await caso("inv-101 el fondo cierra sólo si el clic empezó en él", "", async p => {
  await inv(p); await espera(p, 300);
  const t = await p.getByRole("heading", { name: /Asignar folio/i }).boundingBox();
  await p.mouse.move(t.x + 10, t.y + t.height / 2); await p.mouse.down(); await p.mouse.move(8, 8, { steps: 4 }); await p.mouse.up(); await espera(p, 300);
  const sigue = await dlgInv(p).isVisible() && (await cuenta(p, "inv:cerrado")) === 0;
  await p.mouse.click(8, 8); await espera(p, 300);
  ok("inv-101 arrastrar desde la ventana y soltar en el fondo no la cierra; un clic en el fondo sí (sin nada capturado)", sigue && (await cuenta(p, "inv:cerrado")) === 1, "sigue tras arrastrar=" + sigue);
});

// ───────────── v10.84.72: lo que dejó la tercera revisión independiente (30/40), escrito ANTES del arreglo
const encabezado = p => p.evaluate(() => { const h = document.getElementById("invoice-modal-title"); let t = "", n = h?.nextElementSibling;
  for (let i = 0; i < 3 && n; i++, n = n.nextElementSibling) t += " " + n.innerText; return t.replace(/\s+/g, " ").trim(); });
await caso("inv-102 ligar: el encabezado dice lo que se liga", "anticipo=mismo", async p => {
  await inv(p); await espera(p, 300);
  await p.getByRole("button", { name: "No es de este trabajo" }).click(); await espera(p, 700);
  await tipo(p, "Remisión").click(); await espera(p, 600);
  const conRemision = await ve(p, /Total \$56,900\.00 · remisión, sin IVA/);
  await p.getByRole("button", { name: /Ligar F-9135 a esta orden/ }).click(); await espera(p, 700);
  const e1 = await encabezado(p);
  ok("inv-102 al regresar a ligar, el encabezado describe F-9135 ($66,004.00 con IVA), no el total de la remisión", conRemision && /66,004\.00/.test(e1) && !/56,900\.00|remisión, sin IVA/.test(e1), "«" + e1.slice(0, 150) + "»");
  await p.getByRole("button", { name: /^Ligar F-9135 y entregar/ }).click(); await espera(p, 700);
  const e2 = await encabezado(p);
  ok("inv-102b la vista previa de ligar tampoco enseña arriba el total de otro camino", /66,004\.00/.test(e2) && !/56,900\.00|remisión, sin IVA/.test(e2), "«" + e2.slice(0, 150) + "»");
});
await caso("inv-103 saldo a favor junto al pago, con cuánto cobrar", "cliente=saldo", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 600);
  await p.getByRole("button", { name: "Pagada", exact: true }).click(); await espera(p, 500);
  const info = await p.evaluate(() => { const d = document.querySelector('[role="dialog"]'), r = d.getBoundingClientRect();
    const e = [...d.querySelectorAll("div,p")].filter(x => /a favor/.test(x.innerText || "") && /61,004\.00/.test(x.innerText || "")).sort((a, b) => a.innerText.length - b.innerText.length)[0];
    if (!e) return { hay: false }; const b = e.getBoundingClientRect(); return { hay: true, enElPago: b.left > r.left + r.width * 0.45, t: e.innerText.slice(0, 120) }; });
  const boton = p.getByRole("button", { name: /Cobrar sólo \$61,004\.00/ });
  const hayBoton = (await boton.count()) > 0;
  if (hayBoton) { await boton.click(); await espera(p, 700); }
  const parcial = (await p.getByRole("button", { name: "Parcial", exact: true }).getAttribute("aria-pressed")) === "true";
  const monto = await p.getByLabel("Monto del pago 1").inputValue().catch(() => "");
  ok("inv-103 con $5,000.00 a favor, junto al pago dice cuánto cobrar ($61,004.00) y un botón lo deja así (Parcial por $61,004.00)", info.hay && info.enElPago && hayBoton && parcial && monto === "61004.00", JSON.stringify(info) + " · botón " + hayBoton + " · parcial " + parcial + " · monto " + monto);
  let enVista = false;
  if (hayBoton) { await p.getByRole("radio", { name: "Transferencia" }).first().click(); await espera(p, 500); await continuar(p).click(); await espera(p, 700);
    enVista = await dlgInv(p).getByRole("group", { name: "Lo que vas a emitir" }).isVisible().catch(() => false); }
  ok("inv-103b la vista previa repite el saldo a favor ($5,000.00 que se aplican en CobranzaFlow)", enVista && await ve(p, /5,000\.00/) && await ve(p, /a favor/), "en la vista previa " + enVista);
});
await caso("inv-104 sin precio, una sola nota que no se contradice", "precio0=1", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 600);
  const t = (await dlgInv(p).innerText()).replace(/\s+/g, " ");
  const contradice = /elige «Pagada» o «Parcial»/.test(t) || /irá a CobranzaFlow como pendiente/.test(t);
  ok("inv-104 sin precio no ofrece «Pagada»/«Parcial» con efectivo ni dice que irá a CobranzaFlow como pendiente, y dice cuándo la ve CobranzaFlow", !contradice && /cuando se capture el precio/.test(t), "contradice " + contradice);
});
await caso("inv-105 la ventana no cambia de ancho ni se mueve arriba", "anticipo=mismo", async p => {
  await inv(p); await espera(p, 300);
  const caja = async () => await dlgInv(p).boundingBox();
  const a = await caja();
  await p.getByRole("button", { name: "No es de este trabajo" }).click(); await espera(p, 700);
  const b = await caja();
  await tipo(p, "Factura").click(); await espera(p, 700);
  const c = await caja();
  await p.getByRole("button", { name: "Pagada", exact: true }).click(); await espera(p, 700);
  const d = await caja();
  const anchos = [a, b, c, d].map(x => Math.round(x.width)), tops = [a, b, c, d].map(x => Math.round(x.y));
  ok("inv-105 un solo ancho y la orilla de arriba quieta (ligar → camino normal → Factura → Pagada)", new Set(anchos).size === 1 && Math.max(...tops) - Math.min(...tops) <= 2, "anchos " + anchos.join("/") + " · arriba " + tops.join("/"));
});
await caso("inv-106 «Cubierto» sólo con el pago completo", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 500);
  await p.getByRole("button", { name: "Pagada", exact: true }).click(); await espera(p, 500);   // trae el total, sin método
  const falta = await ve(p, /falta el método/), cub1 = await ve(p, /Cubierto/);
  await p.getByRole("radio", { name: "Transferencia" }).first().click(); await espera(p, 500);
  const cub2 = await ve(p, /Cubierto/);
  ok("inv-106 con el total pero sin método no dice «Cubierto»; con el método, sí", falta && !cub1 && cub2, "falta el método " + falta + " · Cubierto sin método " + cub1 + " · con método " + cub2);
});
await caso("inv-107 tras quitar un pago, el foco sigue en la ventana", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 500);
  await pagada(p, "30000", "Transferencia");
  await p.getByRole("button", { name: /Agregar otro pago/ }).click(); await espera(p, 800);
  await p.getByRole("button", { name: "Quitar el pago 2" }).click(); await espera(p, 800);
  const f = await p.evaluate(() => { const a = document.activeElement, d = a?.closest?.('[role="dialog"]');
    return { enUnControl: !!d && a !== d && a !== document.body, cual: a?.getAttribute?.("aria-label") || (a?.textContent || "").trim().slice(0, 30) || a?.tagName }; });
  ok("inv-107 al quitar el pago 2, el foco va a un control de la ventana (no al <body> ni al panel)", f.enUnControl, JSON.stringify(f));
});
await caso("inv-108 tras «Atrás», el foco regresa a «Continuar»", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 500);
  await p.getByRole("button", { name: "No pagada", exact: true }).click(); await espera(p, 500);
  await continuar(p).click(); await espera(p, 800);
  await p.getByRole("button", { name: /Atrás/ }).click(); await espera(p, 600);
  const foco = await p.evaluate(() => (document.activeElement?.textContent || "").trim().slice(0, 30) || document.activeElement?.tagName);
  ok("inv-108 al regresar con «Atrás», el foco va a «Continuar» (el botón que abrió la vista previa)", /^Continuar/.test(foco), "foco en «" + foco + "»");
});
await caso("inv-109 la vista previa enseña la referencia de un pago único", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 500);
  await pagada(p, "66004", "Transferencia");
  await p.getByLabel("Referencia bancaria del pago 1").fill("RASTREO778899"); await espera(p, 300);
  await continuar(p).click(); await espera(p, 800);
  ok("inv-109 la vista previa dice la referencia del pago (RASTREO778899)", await ve(p, /RASTREO778899/));
});
await caso("inv-110 la vista previa dice quién entregó el efectivo", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 500);
  await pagada(p, "66004", "Efectivo");
  await p.getByLabel("Quién entregó el efectivo del pago 1").fill("Sr. Ramírez"); await espera(p, 300);
  await continuar(p).click(); await espera(p, 800);
  ok("inv-110 la vista previa dice quién entregó el efectivo (Sr. Ramírez)", await ve(p, /Sr\. Ramírez/));
});
await caso("inv-111 el aviso de «Otro» es corto", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 500);
  await pagada(p, "66004", "Otro"); await espera(p, 300);
  const m = await p.evaluate(() => { const el = [...document.querySelectorAll('[role="dialog"] div')].find(d => /^¿Es efectivo\?/.test((d.innerText || "").trim()));
    return el ? { palabras: el.innerText.trim().split(/\s+/).length, negritas: el.querySelectorAll("b,strong").length } : null; });
  ok("inv-111 «¿Es efectivo?» en 30 palabras o menos y con 2 negritas o menos", !!m && m.palabras <= 30 && m.negritas <= 2, JSON.stringify(m));
});
await caso("inv-112 Corona: lo facturado por adelantado no va en verde", "cliente=corona&saldoCorona=60000", async p => {   // (v10.84.141: con un saldo que alcanza, para llegar a la vista previa)
  await inv(p); await espera(p, 300);
  await p.getByRole("button", { name: /Aplicar saldo/ }).click(); await espera(p, 600);
  const color = () => p.evaluate(() => { const el = [...document.querySelectorAll('[role="dialog"] div')].find(d => d.children.length === 0 && /^\$60,000\.00$/.test(d.textContent.trim()));
    return el ? getComputedStyle(el).color : null; });
  const verde = c => !c || c === "rgb(4, 120, 87)" || c === "rgb(16, 185, 129)";
  const c1 = await color();
  await continuar(p).click(); await espera(p, 800);
  const c2 = await color();
  ok("inv-112 «$60,000.00» (lo facturado por adelantado, no dinero del cliente) no va en esmeralda, ni al elegir ni en la vista previa", !!c1 && !!c2 && !verde(c1) && !verde(c2), "al elegir " + c1 + " · vista previa " + c2);
});
await caso("inv-113 folio a mano: la serie de remisiones en una factura lo dice", "emisor=off", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 600);
  await p.locator("#invoice-folio").fill("RS-1250"); await espera(p, 300);
  ok("inv-113 «RS-1250» en una factura dice que RS- es de remisiones (no el mensaje genérico)", await ve(p, /RS- es (la serie )?de (las )?remisiones/i));
});
await caso("inv-114 folio a mano muy arriba del siguiente avisa", "emisor=off", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 600);
  await p.locator("#invoice-folio").fill("F-200"); await espera(p, 300);
  ok("inv-114 «F-200» (63 arriba de F-137) avisa del hueco que deja", await ve(p, /hueco/i));
});
await caso("inv-115 al tope de 8 s dice que tarda; si llega tarde, lo dice", "anticipo=lenta", async p => {
  await inv(p);
  await p.waitForTimeout(8700);
  const t1 = (await dlgInv(p).innerText()).replace(/\s+/g, " ");
  await p.waitForTimeout(1900);   // el banco contesta a los ~9.6 s
  const t2 = (await dlgInv(p).innerText()).replace(/\s+/g, " ");
  ok("inv-115 a los 8.7 s dice que la revisión tarda, no que falló la red", !/falló la red/.test(t1) && /tard/i.test(t1), "«" + ((t1.match(/[^.]*(No se pudo revisar|tard)[^.]*\./i) || [""])[0]).slice(0, 120) + "»");
  ok("inv-115b cuando la revisión llega tarde, lo dice", /lleg/i.test(t2), "");
});
await caso("inv-116 el cliente que llega tarde lo dice", "cliente=corona&lenta=1", async p => {
  await inv(p);
  await p.waitForTimeout(8600);
  const antes = await p.getByRole("button", { name: /Aplicar saldo/ }).count();
  await p.waitForTimeout(2300);   // el banco contesta a los 10 s
  const despues = await p.getByRole("button", { name: /Aplicar saldo/ }).count();
  const t = (await dlgInv(p).innerText()).replace(/\s+/g, " ");
  ok("inv-116 cuando el cliente llega tarde y trae «Aplicar saldo», la ventana lo dice", antes === 0 && despues === 1 && /lleg/i.test(t), "antes " + antes + " · después " + despues);
});
await caso("inv-117 sin tipo de producto, el encabezado no deja un «·» colgando", "incompleto=1", async p => {
  await inv(p);
  const e = await p.evaluate(() => document.getElementById("invoice-modal-title").nextElementSibling.innerText.trim());
  ok("inv-117 «PORTLAND STUDIO» sin « ·» al final", !/·\s*$/.test(e), "«" + e + "»");
});

// ───────────── v10.84.72, vuelta 2: por donde no se diseñó
const metodosElegidos = p => p.evaluate(() => [...document.querySelectorAll('[role="dialog"] [role="radio"][aria-checked="true"][data-metodo]')].length);
await caso("inv-118 el saldo a favor que cubre todo", "cliente=saldo&saldo=70000", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 600);
  const dice = await ve(p, /Cubre toda la factura/);
  const b = p.getByRole("button", { name: /Dejarla «No pagada»/ });
  const hay = (await b.count()) > 0; if (hay) { await b.click(); await espera(p, 700); }
  const np = (await p.getByRole("button", { name: "No pagada", exact: true }).getAttribute("aria-pressed")) === "true";
  ok("inv-118 con $70,000.00 a favor (más que la factura): lo dice y «Dejarla «No pagada»» la deja así", dice && hay && np, "dice " + dice + " · botón " + hay + " · No pagada " + np);
});
await caso("inv-119 el saldo a favor con remisión (sin IVA)", "cliente=saldo", async p => {
  await inv(p); await tipo(p, "Remisión").click(); await espera(p, 600);
  ok("inv-119 con remisión ($56,900.00 sin IVA) dice «Cóbrale $51,900.00» y el botón lo deja así", await ve(p, /Cóbrale \$51,900\.00/) && (await p.getByRole("button", { name: /Cobrar sólo \$51,900\.00/ }).count()) === 1);
});
await caso("inv-120 doble clic en «Cobrar sólo»", "cliente=saldo", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 600);
  await p.getByRole("button", { name: /Cobrar sólo \$61,004\.00/ }).dblclick(); await espera(p, 800);
  const pagos = await p.getByRole("group", { name: /^Pago \d+$/ }).count();
  const monto = await p.getByLabel("Monto del pago 1").inputValue().catch(() => "");
  const parcial = (await p.getByRole("button", { name: "Parcial", exact: true }).getAttribute("aria-pressed")) === "true";
  const metodos = await metodosElegidos(p);
  ok("inv-120 doble clic en «Cobrar sólo $61,004.00»: un pago de $61,004.00 en Parcial, sin método elegido por el segundo clic", pagos === 1 && monto === "61004.00" && parcial && metodos === 0, "pagos " + pagos + " · monto " + monto + " · parcial " + parcial + " · métodos elegidos " + metodos);
});
await caso("inv-121 el saldo a favor con dos pagos", "cliente=saldo", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 600);
  await pagada(p, "30000", "Transferencia");
  await p.getByRole("button", { name: /Agregar otro pago/ }).click(); await espera(p, 800);
  const cifras = await ve(p, /Cóbrale \$61,004\.00/), boton = await p.getByRole("button", { name: /Cobrar sólo/ }).count();
  ok("inv-121 con dos pagos capturados, la nota sigue diciendo cuánto cobrar y no hay botón que los junte en uno", cifras && boton === 0, "cifras " + cifras + " · botones " + boton);
});
await caso("inv-122 el folio que salta pregunta antes", "emisor=off", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 600);
  await p.locator("#invoice-folio").fill("F-200"); await espera(p, 200);
  await p.getByRole("button", { name: "No pagada", exact: true }).click(); await espera(p, 500);
  await continuar(p).click(); await espera(p, 700);
  const preg = p.getByRole("dialog", { name: /Saltar 63 folios/ });
  const pregunto = (await preg.count()) === 1;
  await p.keyboard.press("Escape"); await espera(p, 500);
  const sigue = (await dlgInv(p).getByRole("group", { name: "Lo que vas a emitir" }).count()) === 0;
  await continuar(p).click(); await espera(p, 700);
  await p.getByRole("button", { name: "Usar F-200" }).click(); await espera(p, 800);
  ok("inv-122 «F-200» con F-137 libre: «Continuar» pregunta «¿Saltar 63 folios?»; Esc no sigue; «Usar F-200» lleva a la vista previa con F-200", pregunto && sigue && await ve(p, /Folio F-200/), "preguntó " + pregunto + " · Esc no siguió " + sigue);
});
await caso("inv-123 el folio uno arriba", "emisor=off", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 600);
  await p.locator("#invoice-folio").fill("F-138"); await espera(p, 300);
  ok("inv-123 «F-138» dice que deja un hueco de 1 folio (en singular)", await ve(p, /hueco de 1 folio en/));
});
await caso("inv-124 el cliente normal que llega tarde no hace ruido", "lenta=1", async p => {
  await inv(p);
  await p.waitForTimeout(10700);   // el banco contesta a los 10 s
  const t = (await dlgInv(p).innerText()).replace(/\s+/g, " ");
  ok("inv-124 un cliente normal (sin saldo ni modo especial) que llega tarde no deja avisos: no cambió nada", !/Llegaron los datos/.test(t) && !/No se terminó de cargar el cliente/.test(t), "«" + t.slice(0, 120) + "»");
});
await caso("inv-125 la laptop corta (1366×657): el botón a la vista", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 500);
  await pagada(p, "66004", "Transferencia");
  const caja = await dlgInv(p).boundingBox(), b = await continuar(p).boundingBox();
  ok("inv-125 a 1366×657, la ventana empieza a la vista y «Continuar» se ve sin bajar", caja.y >= 0 && !!b && b.y + b.height <= 657, "ventana y=" + Math.round(caja.y) + " · Continuar abajo=" + (b ? Math.round(b.y + b.height) : "?"));
}, { width: 1366, height: 657 });
await caso("inv-126 la ventana angosta tampoco cambia de ancho", "anticipo=mismo", async p => {
  await inv(p); await espera(p, 300);
  const a = await dlgInv(p).boundingBox();
  await p.getByRole("button", { name: "No es de este trabajo" }).click(); await espera(p, 700);
  const b = await dlgInv(p).boundingBox();
  ok("inv-126 a 1024 de ancho, ligar y el camino normal miden lo mismo", Math.round(a.width) === Math.round(b.width) && Math.abs(a.y - b.y) <= 2, "anchos " + Math.round(a.width) + "/" + Math.round(b.width) + " · arriba " + Math.round(a.y) + "/" + Math.round(b.y));
}, { width: 1024, height: 768 });
await caso("inv-127 «Atrás» desde la vista previa de ligar", "anticipo=mismo", async p => {
  await inv(p); await espera(p, 300);
  await p.getByRole("button", { name: /^Ligar F-9135 y entregar/ }).click(); await espera(p, 800);
  await p.getByRole("button", { name: /Atrás/ }).click(); await espera(p, 600);
  const foco = await p.evaluate(() => (document.activeElement?.textContent || "").trim().slice(0, 40));
  ok("inv-127 al regresar con «Atrás» desde ligar, el foco va a «Ligar F-9135 y entregar»", /^Ligar F-9135 y entregar/.test(foco), "foco en «" + foco + "»");
});
await caso("inv-128 tras quitar el pago 1, el foco sigue en la ventana", "", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p, 500);
  await pagada(p, "30000", "Transferencia");
  await p.getByRole("button", { name: /Agregar otro pago/ }).click(); await espera(p, 800);
  await p.getByRole("button", { name: "Quitar el pago 1" }).click(); await espera(p, 800);
  const f = await p.evaluate(() => { const a = document.activeElement; return { radio: a?.getAttribute?.("role") === "radio", grupo: a?.closest?.('[role="group"]')?.getAttribute("aria-label") || null }; });
  ok("inv-128 al quitar el pago 1, el foco va al método del pago que queda", f.radio && f.grupo === "Pago 1", JSON.stringify(f));
});

// ── v10.84.90 — OCUPADO DESDE EL CLIC (el candado vio inv-29 fallar con la máquina cargada: la ref de «ocupado» la ponía un efecto,
//   DESPUÉS de pintar). Aquí el clic y la tecla (o dos clics) van en el MISMO instante, antes de que React vuelva a pintar: es el hueco,
//   sin depender de la carga. Vuelta 1: escritas ANTES del arreglo.
const enElMismoInstante = (loc, que) => loc.evaluate((b, q) => { b.click();
  if (q === "esc") document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); else b.click(); }, que);
const preguntaCerrar = p => p.getByRole("dialog", { name: /Cerrar sin/ }).count();
async function hastaLaVistaPrevia(p) { await inv(p); await tipo(p, "Factura").click(); await espera(p); await p.getByRole("button", { name: "No pagada", exact: true }).click(); await continuar(p).click(); await espera(p); }
async function preHastaConfirmar(p) { await pre(p); await p.getByRole("button", { name: "Factura", exact: true }).click(); await espera(p);
  await p.getByLabel("Cliente paga adelantado").check(); await p.getByRole("button", { name: "No pagada", exact: true }).click(); await continuar(p).click(); await espera(p); }
await caso("inv-129 Esc en el mismo instante del clic en «Asignar»", "", async p => {
  await hastaLaVistaPrevia(p); await enElMismoInstante(final(p), "esc"); await espera(p, 600);
  const cerr = await cuenta(p, "inv:cerrado"), preg = await preguntaCerrar(p), conf = await cuenta(p, "inv:confirm");
  ok("inv-129 Esc en el mismo instante del clic en «Asignar»: ni pregunta ni cierra, y asigna una vez", cerr === 0 && preg === 0 && conf === 1, `cerrado ${cerr} · pregunta ${preg} · asignaciones ${conf}`);
});
await caso("inv-130 dos clics en el mismo instante en «Asignar»", "", async p => {
  await hastaLaVistaPrevia(p); await enElMismoInstante(final(p), "dos"); await espera(p, 600);
  ok("inv-130 dos clics en el mismo instante en «Asignar»: una sola asignación", (await cuenta(p, "inv:confirm")) === 1, "asignaciones " + await cuenta(p, "inv:confirm"));
});
await caso("pre-13 Esc en el mismo instante del clic en «Confirmar folio»", "", async p => {
  await preHastaConfirmar(p); await enElMismoInstante(p.getByRole("button", { name: "Confirmar folio" }), "esc"); await espera(p, 600);
  const cerr = await cuenta(p, "pre:cerrado"), preg = await preguntaCerrar(p), conf = await cuenta(p, "pre:confirm");
  ok("pre-13 folio anticipado: Esc en el mismo instante del clic en «Confirmar folio»: ni pregunta ni cierra", cerr === 0 && preg === 0 && conf === 1, `cerrado ${cerr} · pregunta ${preg} · veces ${conf}`);
});
await caso("pre-14 dos clics en el mismo instante en «Confirmar folio»", "", async p => {
  await preHastaConfirmar(p); await enElMismoInstante(p.getByRole("button", { name: "Confirmar folio" }), "dos"); await espera(p, 600);
  ok("pre-14 folio anticipado: dos clics en el mismo instante: una sola vez", (await cuenta(p, "pre:confirm")) === 1, "veces " + await cuenta(p, "pre:confirm"));
});
// ── v10.84.96 — el folio anticipado lee al abrir las facturas hechas sin orden (la critique del 13-oct, P1: P-0544 y F-90; con la lectura
//   caída se asignaba por el total). Vuelta 1: escritas antes del cambio ──
const llenarPre = async p => { await p.getByRole("button", { name: "Factura", exact: true }).click(); await espera(p);
  await p.getByLabel("Cliente paga adelantado").check(); await p.getByRole("button", { name: "No pagada", exact: true }).click(); await espera(p, 200); };
await caso("pre-30 el anticipo de otro importe, al abrir, con su camino", "anticipo=otro", async p => {
  await pre(p); await espera(p, 400);
  const dice = await ve(p, /F-9140/) && await ve(p, /hecha(s)? sin orden/);
  const b = p.getByRole("button", { name: /Facturar por partes y ligar F-9140/ });
  const hay = await b.count();
  if (hay) { await b.click(); await espera(p, 400); }
  ok("pre-30 folio anticipado: al abrir dice que el cliente ya tiene F-9140 sin orden y ofrece «Facturar por partes y ligar F-9140»", dice && hay === 1 && (await cuenta(p, "pre:partes")) === 1, `dice=${dice} · botón=${hay} · partes=${await cuenta(p, "pre:partes")}`);
});
await caso("pre-31 si no se pudieron leer, no se asigna (salvo que Karla revise)", "anticipo=falla", async p => {
  await pre(p); await espera(p, 400);
  const avisa = await ve(p, /No pude revisar si/) && await p.getByRole("button", { name: "Reintentar" }).first().isVisible();
  await llenarPre(p);
  const frena = await continuar(p).isDisabled() && await ve(p, /Sin revisar las facturas hechas sin orden no se asigna/);
  await p.getByLabel(/Ya revisé en CobranzaFlow/).check(); await espera(p, 200);
  const sigue = !(await continuar(p).isDisabled());
  if (sigue) { await continuar(p).click(); await espera(p); await p.getByRole("button", { name: "Confirmar folio" }).click(); await espera(p, 600); }
  const conf = (await log(p)).split("\n").find(l => l.startsWith("pre:confirm")) || "";
  ok("pre-31 folio anticipado: si no se pudieron leer lo dice con «Reintentar» y no deja seguir; con «Ya revisé en CobranzaFlow» sí, y la app lo sabe", avisa && frena && sigue && /,true\]$/.test(conf), `avisa=${avisa} · frena=${frena} · sigue=${sigue} · «${conf.slice(-60)}»`);
});
await caso("pre-32 «Reintentar» la lectura", "anticipo=falla1", async p => {
  await pre(p); await espera(p, 400);
  const avisa = await ve(p, /No pude revisar si/);
  await p.getByRole("button", { name: "Reintentar" }).first().click(); await espera(p, 600);
  await llenarPre(p);
  ok("pre-32 folio anticipado: «Reintentar» vuelve a leer, dice lo que encontró (F-9140) y ya deja seguir", avisa && await ve(p, /F-9140/) && !(await ve(p, /No pude revisar si/)) && !(await continuar(p).isDisabled()));
});
await caso("pre-33 la lectura tarda más que el tope", "anticipo=lenta", async p => {
  await pre(p); await espera(p, 500); await llenarPre(p);
  const revisando = await ve(p, /Revisando si .* tiene facturas hechas sin orden/) && await continuar(p).isDisabled();
  const tope = await p.getByText(/está tardando/).first().waitFor({ timeout: 9000 }).then(() => true, () => false) && await continuar(p).isDisabled();
  const llega = await p.getByText(/F-9140/).first().waitFor({ timeout: 4000 }).then(() => true, () => false);
  ok("pre-33 folio anticipado: mientras revisa no deja seguir y lo dice; a los 8 s dice que tarda (sigue apagado); si llega, la muestra", revisando && tope && llega, `revisando=${revisando} · tope=${tope} · llega=${llega}`);
});
await caso("pre-34 la del mismo importe se dice al abrir", "anticipo=mismo", async p => {
  await pre(p); await espera(p, 400);
  ok("pre-34 folio anticipado: la factura sin orden del mismo importe se dice al abrir (al confirmar se ofrece ligarla)", await ve(p, /es justo del importe de este trabajo/));
});
// vuelta 3 (por donde no se diseñó): marca la casilla y luego «Reintentar» sí lee: la casilla se suelta y la app recibe lo leído
await caso("pre-35 la casilla y luego la lectura buena", "anticipo=falla1", async p => {
  await pre(p); await espera(p, 400); await llenarPre(p);
  await p.getByLabel(/Ya revisé en CobranzaFlow/).check(); await espera(p, 200);
  await p.getByRole("button", { name: "Reintentar" }).first().click(); await espera(p, 600);
  const sinCasilla = (await p.getByLabel(/Ya revisé en CobranzaFlow/).count()) === 0, f9140 = await ve(p, /F-9140/);
  await continuar(p).click(); await espera(p); await p.getByRole("button", { name: "Confirmar folio" }).click(); await espera(p, 600);
  const conf = (await log(p)).split("\n").find(l => l.startsWith("pre:confirm")) || "";
  ok("pre-35 folio anticipado: con la casilla marcada, si «Reintentar» sí lee, la casilla se va, se ve F-9140 y la app recibe lo leído (no la casilla)", sinCasilla && f9140 && /F-9140/.test(conf) && /,false\]$/.test(conf), `casilla fuera=${sinCasilla} · F-9140=${f9140} · «${conf.slice(-80)}»`);
});
// ── v10.84.97 — si la orden es una de VARIAS de una OC (PORTLAND: P-0592 a P-0595 de OC-0960, con F-143 y F-155 cubriendo un pedazo de
//   cada una), el camino de la factura sin orden es el plan matriz de la OC, no «Facturar por partes» de UNA orden (la critique del
//   13-oct, P1). Vuelta 1: escritas antes del cambio ──
await caso("inv-132 orden de una OC: lleva a la OC", "anticipo=otro&oc=1", async p => {
  await inv(p); await espera(p, 500);
  const dice = await ve(p, /una de las 4 de/) && await ve(p, /se liga en su plan matriz/);
  const partes = await p.getByRole("button", { name: /^Facturar por partes$/ }).count();
  const b = p.getByRole("button", { name: /Ir a OC-0960/ });
  const hay = await b.count();
  if (hay) { await b.click(); await espera(p, 400); }
  ok("inv-132 una orden de OC-0960 con F-9140 sin orden: dice que es una de las 4 de la OC y que se liga en su plan, lleva a la OC y no ofrece «Facturar por partes»", dice && hay === 1 && partes === 0 && (await cuenta(p, "inv:oc OC-0960")) === 1, `dice=${dice} · «Ir a»=${hay} · «Facturar por partes»=${partes}`);
});
await caso("inv-133 orden suelta: sigue «Facturar por partes»", "anticipo=otro", async p => {
  await inv(p); await espera(p, 500);
  // (v10.84.209, cambió por diseño: el botón dice lo que su texto ya decía, «…y liga F-9140 como la primera parte», y la lleva puesta)
  ok("inv-133 una orden sin OC con F-9140 sin orden: sigue ofreciendo «Facturar por partes y ligar F-9140» (y no habla de OC)", await p.getByRole("button", { name: /^Facturar por partes y ligar F-9140$/ }).count() === 1 && !(await ve(p, /una de las \d+ de/)));
});
// vuelta 3: doble clic en «Ir a OC-0960» (una vez)
await caso("inv-134 doble clic en «Ir a la OC»", "anticipo=otro&oc=1", async p => {
  await inv(p); await espera(p, 500);
  await p.getByRole("button", { name: /Ir a OC-0960/ }).dblclick().catch(() => {}); await espera(p, 400);
  ok("inv-134 doble clic en «Ir a OC-0960»: lleva una vez", (await cuenta(p, "inv:oc OC-0960")) === 1, `${await cuenta(p, "inv:oc OC-0960")} veces`);
});
// v10.84.101 — el folio anticipado de una orden de una OC de varias también lleva a la OC (su plan ya abre antes de Salidas). Vuelta 1: antes.
await caso("pre-36 folio anticipado de una orden de OC: lleva a la OC", "anticipo=otro&oc=1", async p => {
  await pre(p); await espera(p, 500);
  const dice = await ve(p, /una de las 4 de/) && await ve(p, /se liga en su plan matriz/);
  const partes = await p.getByRole("button", { name: /^Facturar por partes/ }).count();
  const b = p.getByRole("button", { name: /Ir a OC-0960/ }), hay = await b.count();
  if (hay) { await b.click(); await espera(p, 400); }
  ok("pre-36 el folio anticipado de una orden de OC-0960 con F-9140 sin orden: dice que se liga en el plan de la OC y lleva a ella, sin «Facturar por partes»", dice && hay === 1 && partes === 0 && (await cuenta(p, "pre:oc OC-0960")) === 1, `dice=${dice} · «Ir a»=${hay} · «Facturar por partes»=${partes}`);
});
await caso("ent-01 «Confirmar Entrega»: Esc en el mismo instante no cierra mientras entrega", "", async p => {
  await p.click("#abrir-ent"); await p.getByRole("dialog").first().waitFor(); await espera(p, 300);
  await enElMismoInstante(p.getByRole("button", { name: /Confirmar Entrega/ }), "esc"); await espera(p, 600);
  const cerr = await cuenta(p, "ent:cerrado"), conf = await cuenta(p, "ent:confirm");
  ok("ent-01 «Confirmar Entrega»: Esc en el mismo instante no cierra mientras entrega", cerr === 0 && conf === 1, `cerrado ${cerr} · entregas ${conf}`);
});
await caso("ent-02 «Confirmar Entrega»: dos clics en el mismo instante, una entrega", "", async p => {
  await p.click("#abrir-ent"); await p.getByRole("dialog").first().waitFor(); await espera(p, 300);
  await enElMismoInstante(p.getByRole("button", { name: /Confirmar Entrega/ }), "dos"); await espera(p, 600);
  ok("ent-02 «Confirmar Entrega»: dos clics en el mismo instante, una entrega", (await cuenta(p, "ent:confirm")) === 1, "entregas " + await cuenta(p, "ent:confirm"));
});
await caso("prc-01 «Capturar precio»: Esc en el mismo instante no cierra; dos clics, una captura", "", async p => {
  await p.click("#abrir-precio"); await p.getByRole("dialog").first().waitFor(); await espera(p, 300);
  await p.getByPlaceholder("0.00").fill("1500"); await espera(p, 150);
  await enElMismoInstante(p.getByRole("button", { name: /Capturar y continuar/ }), "esc"); await espera(p, 600);
  const cerr = await cuenta(p, "precio:cerrado"), cap = await cuenta(p, "precio:captura");
  await enElMismoInstante(p.getByRole("button", { name: /Capturar y continuar/ }), "dos"); await espera(p, 600);
  const cap2 = await cuenta(p, "precio:captura") - cap;
  ok("prc-01 «Capturar precio»: Esc en el mismo instante no cierra; dos clics, una captura", cerr === 0 && cap === 1 && cap2 === 1, `cerrado ${cerr} · capturas ${cap} · con dos clics ${cap2}`);
});
await caso("prc-02 «Sin precio, continuar»: dos clics en el mismo instante, una vez", "", async p => {
  await p.click("#abrir-precio"); await p.getByRole("dialog").first().waitFor(); await espera(p, 300);
  await enElMismoInstante(p.getByRole("button", { name: /Sin precio, continuar/ }), "dos"); await espera(p, 600);
  ok("prc-02 «Sin precio, continuar»: dos clics en el mismo instante, una vez", (await cuenta(p, "precio:omitir")) === 1, "veces " + await cuenta(p, "precio:omitir"));
});

// vuelta 2 (por donde no se diseñó): «ocupado» se suelta al terminar, también si la base falla: se reintenta y Esc vuelve a preguntar
// v10.84.104 — la pasada 2 de la critique (P1-1): con facturas del cliente hechas sin orden de OTRO importe, «Continuar» pregunta, como el
// folio anticipado (antes: un aviso gris arriba y un renglón al final; un clic foliaba P-0595 sola aunque F-143 y F-155 ya la cubrían). En una
// orden de una OC de varias, la salida es la OC; y aunque no haya facturas sin orden, la ventana dice de qué OC es. Vuelta 1: antes.
const preguntaAnt = p => p.getByRole("dialog", { name: /factura.* sin (orden|ligar)|sola\?$/ });
await caso("inv-135 orden suelta con una de otro importe: «Continuar» pregunta", "anticipo=otro", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await continuar(p).click(); await espera(p, 500);
  const q = preguntaAnt(p), hay = await q.count();
  const salidas = hay ? (await q.getByRole("button").allInnerTexts()).map(x => x.replace(/\s+/g, " ").trim()) : [];
  const vistaAntes = await final(p).count();
  if (hay) { await q.getByRole("button", { name: /Asignar el folio de todos modos/ }).click(); await espera(p, 500); }
  const vistaDespues = await final(p).count();
  if (vistaDespues) { await dlgInv(p).getByRole("button", { name: /Atrás/ }).click(); await espera(p, 300); await continuar(p).click(); await espera(p, 500); }
  const otraVez = await preguntaAnt(p).count(), vistaFinal = await final(p).count();
  ok("inv-135 orden suelta con F-9140 sin orden de otro importe: «Continuar» pregunta (asignar de todos modos, o facturar por partes y ligarla) antes de la vista previa, y una sola vez",
    hay === 1 && vistaAntes === 0 && salidas.some(x => /Asignar el folio de todos modos/.test(x)) && salidas.some(x => /Facturar por partes y ligar F-9140/.test(x)) && vistaDespues === 1 && otraVez === 0 && vistaFinal === 1,
    `pregunta ${hay} · botones ${JSON.stringify(salidas)} · vista previa antes ${vistaAntes}, después ${vistaDespues} · al regresar: pregunta ${otraVez}, vista previa ${vistaFinal}`);
});
await caso("inv-136 orden de una OC con una de otro importe: pregunta con la salida a la OC", "anticipo=otro&oc=1", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await continuar(p).click(); await espera(p, 500);
  const q = preguntaAnt(p), hay = await q.count();
  const titulo = hay ? ((await q.locator("h3").first().innerText().catch(() => "")) || "") : "";
  const ir = hay ? await q.getByRole("button", { name: /Ir a OC-0960/ }).count() : 0;
  const sola = hay ? await q.getByRole("button", { name: /Foliar sólo esta orden/ }).count() : 0;
  if (ir) { await q.getByRole("button", { name: /Ir a OC-0960/ }).click(); await espera(p, 400); }
  ok("inv-136 una orden de OC-0960 con F-9140 sin orden: «Continuar» pregunta «¿Foliar … sola?» con «Ir a OC-0960» y «Foliar sólo esta orden»; «Ir a» lleva a la OC",
    hay === 1 && /sola\?/.test(titulo) && ir === 1 && sola === 1 && (await cuenta(p, "inv:oc OC-0960")) === 1, `pregunta ${hay} «${titulo}» · «Ir a» ${ir} · «Foliar sólo esta orden» ${sola} · lleva ${await cuenta(p, "inv:oc OC-0960")}`);
});
await caso("inv-137 orden de una OC sin facturas sin orden: dice de qué OC es", "oc=1", async p => {
  await inv(p); await espera(p, 400);
  const dice = await ve(p, /una de las 4 órdenes de OC-0960/);
  const hay = await dlgInv(p).getByRole("button", { name: /Ir a OC-0960/ }).count();
  await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p); await continuar(p).click(); await espera(p, 500);
  const pregunta = await preguntaAnt(p).count(), vista = await final(p).count();
  ok("inv-137 una orden de OC-0960 sin facturas sin orden: la ventana dice que es una de las 4 órdenes de OC-0960, con «Ir a OC-0960», y «Continuar» no pregunta",
    dice && hay === 1 && pregunta === 0 && vista === 1, `dice ${dice} · «Ir a» ${hay} · pregunta ${pregunta} · vista previa ${vista}`);
});
await caso("inv-138 la vista previa de una orden de OC manda al plan, no a «factura por partes»", "anticipo=otro&oc=1", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await continuar(p).click(); await espera(p, 500);
  await preguntaAnt(p).getByRole("button", { name: /Foliar sólo esta orden/ }).click().catch(() => {}); await espera(p, 500);
  const t = ((await dlgInv(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  const frase = (t.match(/se queda.? sin ligar:[^.]*\./) || [""])[0];   // (desde «se queda»: el punto de «$2,157.60» cortaba la frase)
  ok("inv-138 en la vista previa de una orden de OC-0960, F-9140 sin ligar dice que se liga en el plan de la OC (no «factura por partes»)",
    /plan/i.test(frase) && !/factura por partes/i.test(frase), `«${frase}»`);
});
await caso("inv-139 doble clic en «Continuar» con la pregunta: una pregunta", "anticipo=otro", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await continuar(p).dblclick(); await espera(p, 500);
  const n = await preguntaAnt(p).count();
  await p.keyboard.press("Escape"); await espera(p, 400);
  const quedan = await preguntaAnt(p).count(), vista = await final(p).count(), sigue = await dlgInv(p).count();
  ok("inv-139 doble clic en «Continuar»: una sola pregunta; Esc la cierra y deja la ventana en el primer paso (sin vista previa)",
    n === 1 && quedan === 0 && vista === 0 && sigue === 1, `preguntas ${n} · tras Esc: ${quedan} · vista previa ${vista} · la ventana ${sigue}`);
});
await caso("inv-140 una remisión con una factura sin orden: no pregunta por ella", "anticipo=otro", async p => {
  await inv(p); await tipo(p, "Remisión").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await continuar(p).click(); await espera(p, 500);
  ok("inv-140 con F-9140 (una factura) sin orden, una remisión no pregunta por ella (como el folio anticipado: por las del mismo tipo)",
    (await preguntaAnt(p).count()) === 0 && (await final(p).count()) === 1);
});
// vuelta 3 (v10.84.104), por donde no se diseñó: el doble clic en la respuesta, y las dos preguntas seguidas (la de las facturas sin orden y
// la del folio menor, con el emisor apagado)
await caso("inv-141 doble clic en «Asignar el folio de todos modos»", "anticipo=otro", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await continuar(p).click(); await espera(p, 500);
  await preguntaAnt(p).getByRole("button", { name: /Asignar el folio de todos modos/ }).dblclick().catch(() => {}); await espera(p, 700);
  const vista = await final(p).count(), emitio = await cuenta(p, "inv:confirm");
  ok("inv-141 doble clic en «Asignar el folio de todos modos»: llega a la vista previa y no emite (el segundo clic no cae en «Emitir»)", vista === 1 && emitio === 0, `vista previa ${vista} · emitidas ${emitio}`);
});
await caso("inv-142 las dos preguntas seguidas: facturas sin orden y folio menor", "anticipo=otro&emisor=off", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p);
  await p.locator("#invoice-folio").fill("F-100"); await pagoNo(p).click(); await espera(p);
  await continuar(p).click(); await espera(p, 500);
  const primera = await preguntaAnt(p).count();
  await preguntaAnt(p).getByRole("button", { name: /Asignar el folio de todos modos/ }).click().catch(() => {}); await espera(p, 500);
  const segunda = await p.getByRole("dialog", { name: /folio menor al último/ }).count();
  await p.getByRole("button", { name: "Usar F-100" }).click().catch(() => {}); await espera(p, 500);
  const llega = await ve(p, /Folio F-100/);
  ok("inv-142 con F-9140 sin orden y un folio menor: pregunta por F-9140, luego por el folio menor, y llega a la vista previa con F-100",
    primera === 1 && segunda === 1 && llega, `primera ${primera} · segunda ${segunda} · vista previa con F-100 ${llega}`);
});
// v10.84.106 — la pasada 2 (P2-7): «No pude revisar…» sin hablar de «la base» (decía «(la base no contestó o no dejó leerlas)» y «(la base sólo
// frena una del mismo importe)»). Vuelta 1: antes.
await caso("inv-143 «No pude revisar…» sin «la base»", "anticipo=falla", async p => {
  await inv(p); await espera(p, 500);
  const t = ((await dlgInv(p).locator("[data-sin-revision]").innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  ok("inv-143 el aviso de «No pude revisar…» dice qué pasa sin hablar de «la base»", /No pude revisar si/.test(t) && !/la base/.test(t), `«${t.slice(0, 220)}»`);
});
// vuelta 3 (v10.84.106): Esc con el foco en una casilla y algo capturado pregunta (antes, en una casilla Esc no hacía nada)
await caso("inv-144 Esc en la casilla «Ya revisé» con algo capturado pregunta", "anticipo=falla", async p => {
  // (el tipo solo no cuenta como capturado en esta ventana —el clic fuera tampoco pregunta—; el pago elegido sí)
  await inv(p); await espera(p, 500); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await dlgInv(p).getByLabel(/Ya revisé en CobranzaFlow/).focus(); await p.keyboard.press("Escape"); await espera(p, 400);
  const q = await p.getByRole("dialog", { name: /¿Cerrar sin asignar/ }).count(), sigue = await dlgInv(p).count();
  ok("inv-144 Esc con el foco en la casilla «Ya revisé en CobranzaFlow» y el pago elegido pregunta «¿Cerrar sin asignar…?» y la ventana sigue", q === 1 && sigue === 1, `pregunta ${q} · la ventana ${sigue}`);
});
await caso("inv-145 Esc en la casilla sin nada capturado cierra", "anticipo=falla", async p => {
  await inv(p); await espera(p, 500);
  await dlgInv(p).getByLabel(/Ya revisé en CobranzaFlow/).focus(); await p.keyboard.press("Escape"); await espera(p, 400);
  ok("inv-145 Esc con el foco en la casilla y nada capturado cierra la ventana, como Esc en cualquier otro lado (antes no hacía nada)", (await dlgInv(p).count()) === 0 && (await cuenta(p, "inv:cerrado")) + (await cuenta(p, "cerrado")) >= 0);
});
await caso("inv-131 la base rechaza: se puede reintentar y Esc vuelve a preguntar", "falla=1", async p => {
  await hastaLaVistaPrevia(p); await final(p).click(); await espera(p, 600);
  const err = await ve(p, /No se asignó el folio/);
  await final(p).click(); await espera(p, 600);
  const veces = await cuenta(p, "inv:confirm");
  await p.keyboard.press("Escape"); await espera(p, 300);
  const preg = await preguntaCerrar(p);
  ok("inv-131 la base rechaza: se puede reintentar y Esc vuelve a preguntar (no se queda «ocupado»)", err && veces === 2 && preg === 1, `error a la vista ${err} · intentos ${veces} · Esc pregunta ${preg}`);
});
await caso("pre-15 folio anticipado: la base rechaza; se reintenta", "falla=1", async p => {
  await preHastaConfirmar(p); await p.getByRole("button", { name: "Confirmar folio" }).click(); await espera(p, 600);
  const b = p.getByRole("button", { name: "Confirmar folio" }), hay = (await b.count()) > 0 && await b.isEnabled();
  if (hay) { await b.click(); await espera(p, 600); }
  ok("pre-15 folio anticipado: la base rechaza; se reintenta (no se queda «ocupado»)", hay && (await cuenta(p, "pre:confirm")) === 2, `botón habilitado ${hay} · intentos ${await cuenta(p, "pre:confirm")}`);
});
await caso("ent-03 «Confirmar Entrega»: al terminar, Esc cierra (no se queda «ocupado»)", "", async p => {
  await p.click("#abrir-ent"); await p.getByRole("dialog").first().waitFor(); await espera(p, 300);
  await p.getByRole("button", { name: /Confirmar Entrega/ }).click(); await espera(p, 600);
  await p.keyboard.press("Escape"); await espera(p, 300);
  ok("ent-03 «Confirmar Entrega»: al terminar, Esc cierra (no se queda «ocupado»)", (await cuenta(p, "ent:confirm")) === 1 && (await cuenta(p, "ent:cerrado")) === 1,
    `entregas ${await cuenta(p, "ent:confirm")} · cerrado ${await cuenta(p, "ent:cerrado")}`);
});

// v10.84.112 — Karla corrige el precio antes de facturar (Marcelo, 15-oct: «a karla no le aparece la opción de editar en printflow»). P-0600:
// capturada en $40,000 (aquí $56,900), era $60,500; F-180 ($70,180) ya está timbrada sin orden. Vuelta 1: antes del cambio.
const dlgCorr = p => p.getByRole("dialog", { name: /Corregir el precio/ });
const corregirA = async (p, precio, motivo) => {
  await dlgInv(p).getByRole("button", { name: /Corregir precio/ }).click(); await dlgCorr(p).waitFor({ timeout: 3000 }); await espera(p, 200);
  if (precio != null) await dlgCorr(p).getByLabel(/Precio correcto/).fill(String(precio));
  if (motivo != null) await dlgCorr(p).getByLabel(/Por qué cambia/).fill(motivo);
  await espera(p, 200);
};
const guardarCorr = p => dlgCorr(p).getByRole("button", { name: /^Cambiar a/ });   // (vuelta 2: sin precio válido dice «Cambiar a …», sin «$»)
await caso("inv-146 Karla corrige el precio y se ofrece ligar F-180", "corregir=1&anticipo=f180", async p => {
  await inv(p); await espera(p, 400);
  const antes = ((await dlgInv(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  let despues = "", hay = false;
  try {
    await corregirA(p, "60500", "Se capturó mal: el cliente aceptó $60,500");
    hay = true;
    await guardarCorr(p).click(); await espera(p, 1200);
    despues = ((await dlgInv(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  } catch (e) { despues = "(" + e.message.split("\n")[0] + ")"; }
  const l = await log(p);
  ok("inv-146 en «Asignar folio» Karla corrige $56,900 → $60,500 (con su porqué), la ventana se reabre con el precio nuevo y F-180 sale del mismo importe para ligarla",
    // (vuelta 2: con F-180 del mismo importe la ventana se reabre en modo ligar: «Se liga F-180 · factura por $70,180.00», no «Subtotal»)
    hay && /Subtotal \$56,900\.00/.test(antes) && /corregir:guardar 60500 Se capturó mal/.test(l) && /Se liga F-180/.test(despues) && /\$70,180\.00/.test(despues) && /F-180 es del mismo importe/.test(despues) && !(await dlgCorr(p).count()),
    `botón ${hay} · antes «${antes.slice(0, 120)}» · después «${despues.slice(0, 200)}»`);
});
await caso("inv-147 corregir: lo que no se puede guardar", "corregir=1", async p => {
  await inv(p); await espera(p, 300);
  let r = [];
  try {
    await corregirA(p, "56900", "Se capturó mal el precio");
    r.push(await guardarCorr(p).isDisabled(), /mismo precio/i.test((await dlgCorr(p).innerText()) || ""));
    await dlgCorr(p).getByLabel(/Precio correcto/).fill("60500"); await dlgCorr(p).getByLabel(/Por qué cambia/).fill("mal"); await espera(p, 150);
    r.push(await guardarCorr(p).isDisabled());
    await dlgCorr(p).getByLabel(/Precio correcto/).fill("-5"); await dlgCorr(p).getByLabel(/Por qué cambia/).fill("Se capturó mal el precio"); await espera(p, 150);
    r.push(await guardarCorr(p).isDisabled());
    await dlgCorr(p).getByLabel(/Precio correcto/).fill("60,500.00"); await espera(p, 150);
    r.push(!(await guardarCorr(p).isDisabled()));
  } catch (e) { r.push("(" + e.message.split("\n")[0] + ")"); }
  ok("inv-147 no deja guardar el mismo precio (y lo dice), un porqué de menos de 5 letras ni un precio negativo; «60,500.00» con comas sí",
    r.length === 5 && r.every(x => x === true), JSON.stringify(r));
});
await caso("inv-148 corregir: Esc con algo escrito pregunta", "corregir=1", async p => {
  await inv(p); await espera(p, 300);
  let pregunta = false, sigue = false, cierraVacio = false;
  try {
    await corregirA(p, "60500", null);
    await p.keyboard.press("Escape"); await espera(p, 400);
    pregunta = /Salir sin cambiar el precio/.test((await p.locator("body").innerText()) || ""); sigue = (await dlgCorr(p).count()) === 1;
    await p.keyboard.press("Escape"); await espera(p, 300);   // cierra la pregunta: sigue capturando
    await dlgCorr(p).getByLabel(/Precio correcto/).fill(""); await espera(p, 150);
    await p.keyboard.press("Escape"); await espera(p, 400);
    cierraVacio = (await dlgCorr(p).count()) === 0 && /corregir:cerrado/.test(await log(p)) && await dlgInv(p).isVisible();
  } catch (e) { }
  ok("inv-148 Esc con el precio escrito pregunta «¿Salir sin cambiar el precio?» y no lo tira; sin nada escrito, cierra y «Asignar folio» sigue abierta",
    pregunta && sigue && cierraVacio, `pregunta ${pregunta} · sigue ${sigue} · vacío cierra ${cierraVacio}`);
});
await caso("inv-149 corregir: el doble clic guarda una vez", "corregir=1", async p => {
  await inv(p); await espera(p, 300);
  try { await corregirA(p, "60500", "Se capturó mal el precio"); await guardarCorr(p).dblclick(); await espera(p, 900); } catch (e) { }
  ok("inv-149 doble clic en «Cambiar a $60,500.00»: se guarda una vez", (await cuenta(p, "corregir:guardar")) === 1, (await cuenta(p, "corregir:guardar")) + " veces");
});
await caso("inv-150 corregir: el rechazo se queda en la ventana", "corregir=falla", async p => {
  await inv(p); await espera(p, 300);
  let dice = "", sigue = false, inv0 = "";
  try {
    await corregirA(p, "60500", "Se capturó mal el precio"); await guardarCorr(p).click(); await espera(p, 900);
    dice = ((await dlgCorr(p).getByRole("alert").innerText().catch(() => "")) || ""); sigue = (await dlgCorr(p).count()) === 1;
    inv0 = ((await dlgInv(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  } catch (e) { }
  ok("inv-150 si la base no acepta el precio, lo dice dentro de la ventana (que sigue con lo escrito) y la orden se queda en $56,900",
    /no aceptó el precio/.test(dice) && sigue && /Subtotal \$56,900\.00/.test(inv0), `«${dice}» · sigue ${sigue}`);
});
await caso("inv-151 sin permiso no hay «Corregir precio»", "", async p => {
  await inv(p); await espera(p, 300);
  ok("inv-151 a quien no le toca (App no le pasa onCorregirPrecio), «Asignar folio» no ofrece «Corregir precio»",
    (await dlgInv(p).getByRole("button", { name: /Corregir precio/ }).count()) === 0);
});

// vuelta 3, por donde no se diseñó: la maquila, sin precio, el cero de más, mientras emite, el Tab y las pantallas
await caso("inv-152 corregir una maquila", "corregir=1&maquila=1", async p => {
  await inv(p); await espera(p, 300);
  let hoy = "", despues = "";
  try {
    await corregirA(p, "15000", "Se capturó mal la maquila");
    hoy = ((await dlgCorr(p).innerText()) || "").replace(/\s+/g, " ");
    await guardarCorr(p).click(); await espera(p, 1000);
    despues = ((await dlgInv(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  } catch (e) { despues = "(" + e.message.split("\n")[0] + ")"; }
  ok("inv-152 una maquila: «Hoy» es su precio al cliente ($12,000, maq_price), se guarda $15,000 y «Asignar folio» vuelve con subtotal $15,000",
    /Hoy: \$12,000\.00 sin IVA/.test(hoy) && /precio al cliente/.test(hoy) && /corregir:guardar 15000 /.test(await log(p)) && /Subtotal \$15,000\.00/.test(despues),
    `hoy «${hoy.slice(0, 160)}» · después «${despues.slice(0, 140)}»`);
});
await caso("inv-153 corregir sin precio capturado", "corregir=1&precio0=1", async p => {
  await inv(p); await espera(p, 300);
  let txt = "";
  try { await corregirA(p, null, null); txt = ((await dlgCorr(p).innerText()) || "").replace(/\s+/g, " "); } catch (e) { txt = "(" + e.message.split("\n")[0] + ")"; }
  ok("inv-153 sin precio capturado, «Hoy» lo dice en palabras (no «$0.00 sin IVA · $0.00 la pieza»)", /Hoy: sin precio capturado/.test(txt) && !/\$0\.00/.test(txt), txt.slice(0, 200));
});
await caso("inv-154 corregir: el cero de más", "corregir=1", async p => {
  await inv(p); await espera(p, 300);
  const r = [];
  try {
    await corregirA(p, "569000", "Se capturó mal el precio");
    const t1 = ((await dlgCorr(p).innerText()) || "").replace(/\s+/g, " ");
    r.push(/Cambia mucho: de \$56,900\.00 a \$569,000\.00/.test(t1), !(await guardarCorr(p).isDisabled()));
    await dlgCorr(p).getByLabel(/Precio correcto/).fill("60500"); await espera(p, 150);
    r.push(!/Cambia mucho/.test((await dlgCorr(p).innerText()) || ""));
    await dlgCorr(p).getByLabel(/Precio correcto/).fill("5690"); await espera(p, 150);
    r.push(/Cambia mucho: de \$56,900\.00 a \$5,690\.00/.test(((await dlgCorr(p).innerText()) || "").replace(/\s+/g, " ")));
  } catch (e) { r.push("(" + e.message.split("\n")[0] + ")"); }
  ok("inv-154 un cero de más ($569,000) o de menos ($5,690) dice «Cambia mucho: de … a …» sin frenar; $60,500 no", r.length === 4 && r.every(x => x === true), JSON.stringify(r));
});
await caso("inv-155 corregir: no mientras «Asignar folio» emite", "corregir=1&guarda=lento", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await p.getByRole("button", { name: "No pagada", exact: true }).click(); await continuar(p).click(); await espera(p);
  let apagado = null;
  try {
    await final(p).click(); await espera(p, 300);
    apagado = await dlgInv(p).getByRole("button", { name: /Corregir precio/ }).isDisabled();
    await dlgInv(p).getByRole("button", { name: /Corregir precio/ }).click({ force: true, timeout: 1000 }).catch(() => {});
    await espera(p, 300);
  } catch (e) { }
  ok("inv-155 mientras «Asignar folio» emite, «Corregir precio» está apagado y no abre nada (el precio no cambia a media emisión)",
    apagado === true && (await cuenta(p, "inv:corregir")) === 0 && (await dlgCorr(p).count()) === 0, `apagado ${apagado} · abrió ${await cuenta(p, "inv:corregir")}`);
});
await caso("inv-156 corregir: el Tab se queda en la ventana", "corregir=1", async p => {
  await inv(p); await espera(p, 300);
  let dentro = [];
  try {
    await corregirA(p, "60500", "Se capturó mal el precio");
    for (let i = 0; i < 9; i++) { await p.keyboard.press(i % 3 === 2 ? "Shift+Tab" : "Tab"); dentro.push(await p.evaluate(() => !!document.activeElement?.closest("[aria-labelledby='corregir-precio-titulo']"))); }
  } catch (e) { dentro.push("(" + e.message.split("\n")[0] + ")"); }
  ok("inv-156 con Tab y Shift+Tab el foco no se sale de «Corregir el precio» (no llega a «Asignar folio» de atrás)", dentro.length === 9 && dentro.every(x => x === true), JSON.stringify(dentro));
});
// las pantallas: la laptop (1366×768), el monitor (1920×1080) y la chica (683×384, la laptop al 200%): la ventana cabe completa o se
// desliza por dentro; el título y «Cambiar a» se alcanzan, también con el aviso del cero de más y el rechazo de la base
for (const [id, w, h] of [["inv-157", 1366, 768], ["inv-158", 1920, 1080], ["inv-159", 683, 384]]) {   // un id por pantalla: el candado cuenta por id
  await caso(`${id} corregir a ${w}×${h}`, "corregir=falla", async p => {
    await inv(p); await espera(p, 300);
    // (vuelta 3: en 384 px de alto el título y el botón no caben A LA VEZ; lo que importa es que el rechazo se vea al momento y que el título y
    //  «Cambiar a» se alcancen deslizando la ventana. Antes del arreglo la ventana empezaba arriba de la pantalla y el título no se alcanzaba)
    let caja = null, aviso = null, titulo = null, boton = null, alerta = "";
    try {
      await corregirA(p, "569000", "Se capturó mal el precio"); await guardarCorr(p).click(); await espera(p, 900);
      alerta = (await dlgCorr(p).getByRole("alert").innerText().catch(() => "")) || "";
      caja = await dlgCorr(p).boundingBox();
      aviso = await dlgCorr(p).getByRole("alert").boundingBox();
      await dlgCorr(p).getByRole("heading", { name: /Corregir el precio/ }).scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {});
      titulo = await dlgCorr(p).getByRole("heading", { name: /Corregir el precio/ }).boundingBox();
      await guardarCorr(p).scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {});
      boton = await guardarCorr(p).boundingBox();
    } catch (e) { alerta = "(" + e.message.split("\n")[0] + ")"; }
    const dentro = b => !!b && b.y >= 0 && b.y + b.height <= h + 0.5;
    ok(`${id} a ${w}×${h} la ventana de corregir cabe en la pantalla (o se desliza por dentro): el rechazo se ve al momento, y el título y «Cambiar a» se alcanzan`,
      /no aceptó el precio/.test(alerta) && dentro(caja) && dentro(aviso) && dentro(titulo) && dentro(boton),
      `ventana ${caja ? Math.round(caja.y) + "+" + Math.round(caja.height) : "-"} · aviso ${aviso ? Math.round(aviso.y) : "-"} · título ${titulo ? Math.round(titulo.y) : "-"} · botón ${boton ? Math.round(boton.y) : "-"} · «${alerta.slice(0, 50)}»`);
  }, { width: w, height: h });
}

// v10.84.114 — «Facturar por partes» siempre a la vista en el folio anticipado (Marcelo, 15-oct, con P-0648 de GRUPO VISION: «no veo el facturar
//   por partes»): antes sólo salía dentro del aviso de las facturas sin orden de otro importe. Vuelta 1: contra v10.84.113.
await caso("pre-37 folio anticipado sin facturas sin orden: «Facturar por partes» a la vista", "", async p => {
  await pre(p); await espera(p, 500);
  const b = dlgPre(p).getByRole("button", { name: /^Facturar por partes$/ }), hay = await b.count();
  if (hay) { await b.first().click(); await espera(p, 300); }
  ok("pre-37 el folio anticipado de una orden sin facturas sin orden ofrece «Facturar por partes» (un anticipo y el resto después), y lleva ahí", hay === 1 && (await cuenta(p, "pre:partes")) === 1,
    `botones ${hay} · fue a partes ${await cuenta(p, "pre:partes")}`);
});
await caso("pre-38 con un anticipo de otro importe, un solo «Facturar por partes»", "anticipo=otro", async p => {
  await pre(p); await espera(p, 500);
  const n = await dlgPre(p).getByRole("button", { name: /^Facturar por partes/ }).count();
  ok("pre-38 con F-9140 de otro importe, «Facturar por partes» sale UNA vez (el del aviso, que liga F-9140), no dos", n === 1, n + " botones");
});
await caso("pre-39 una orden de OC sin facturas sin orden también puede ir por partes", "oc=1", async p => {
  await pre(p); await espera(p, 500);
  const n = await dlgPre(p).getByRole("button", { name: /^Facturar por partes$/ }).count();
  ok("pre-39 una orden de OC-0960 sin facturas sin orden: «Facturar por partes» a la vista (partir UNA orden lo acepta la base; el plan de la OC es para repartir facturas entre órdenes)", n === 1, n + " botones");
});

// v10.84.115 — «Corregir precio», la revisión de CobranzaFlow: el porqué de 8 letras; «¿tecleaste el total con IVA?» (el precio de hoy por 1.16,
//   o el importe de una factura sin orden del cliente) y la factura que queda del mismo importe; y en «Asignar folio» con algo capturado, preguntar
//   antes (al corregir, la ventana se vuelve a abrir con el precio nuevo y lo capturado se pierde). Vuelta 1: contra v10.84.114.
await caso("inv-160 corregir: el porqué de 8 letras", "corregir=1", async p => {
  await inv(p); await espera(p, 300);
  const r = [];
  try {
    await corregirA(p, "60500", "ya está"); r.push(await guardarCorr(p).isDisabled());
    await dlgCorr(p).getByLabel(/Por qué cambia/).fill("   ya está   "); await espera(p, 150); r.push(await guardarCorr(p).isDisabled());
    await dlgCorr(p).getByLabel(/Por qué cambia/).fill("se capturó"); await espera(p, 150); r.push(!(await guardarCorr(p).isDisabled()));
  } catch (e) { r.push("(" + e.message.split("\n")[0] + ")"); }
  ok("inv-160 un porqué de 7 letras no guarda (tampoco con espacios en las orillas); de 8 o más, sí", r.length === 3 && r.every(x => x === true), JSON.stringify(r));
});
await caso("inv-161 corregir: tecleó el total de F-180 (con IVA)", "corregir=1&anticipo=f180", async p => {
  await inv(p); await espera(p, 500);
  let t = "";
  try { await corregirA(p, "70180", "Se capturó mal el precio"); await espera(p, 400); t = ((await dlgCorr(p).innerText()) || "").replace(/\s+/g, " "); } catch (e) { t = "(" + e.message.split("\n")[0] + ")"; }
  ok("inv-161 con $70,180 (el total de F-180, con IVA) pregunta «¿Tecleaste el total con IVA?» y dice el precio sin IVA ($60,500.00)",
    /tecleaste el total con IVA/i.test(t) && /F-180/.test(t) && /\$60,500\.00/.test(t), t.slice(0, 260));
});
await caso("inv-162 corregir: con el precio bueno, F-180 queda del mismo importe", "corregir=1&anticipo=f180", async p => {
  await inv(p); await espera(p, 500);
  let t = "";
  try { await corregirA(p, "60500", "Se capturó mal el precio"); await espera(p, 400); t = ((await dlgCorr(p).innerText()) || "").replace(/\s+/g, " "); } catch (e) { t = "(" + e.message.split("\n")[0] + ")"; }
  ok("inv-162 con $60,500 dice que F-180 ($70,180.00) queda del mismo importe (y no pregunta por el IVA)", /F-180/.test(t) && /mismo importe/.test(t) && !/tecleaste el total con IVA/i.test(t), t.slice(0, 260));
});
await caso("inv-163 corregir: tecleó el precio de hoy con IVA", "corregir=1", async p => {
  await inv(p); await espera(p, 300);
  let t = "";
  try { await corregirA(p, "66004", "Se capturó mal el precio"); await espera(p, 300); t = ((await dlgCorr(p).innerText()) || "").replace(/\s+/g, " "); } catch (e) { t = "(" + e.message.split("\n")[0] + ")"; }
  ok("inv-163 con $66,004 (el precio de hoy, $56,900, más IVA) pregunta «¿Tecleaste el total con IVA?»", /tecleaste el total con IVA/i.test(t), t.slice(0, 220));
});
await caso("inv-164 corregir desde «Asignar folio» con algo capturado pregunta", "corregir=1", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await p.getByRole("button", { name: "No pagada", exact: true }).click(); await espera(p, 300);
  let pregunta = false, antes = 0, despues = 0;
  try {
    await dlgInv(p).getByRole("button", { name: /Corregir precio/ }).click(); await espera(p, 400);
    pregunta = /se pierde lo que capturaste/i.test((await p.locator("body").innerText()) || ""); antes = await cuenta(p, "inv:corregir");
    const si = p.getByRole("button", { name: /^Corregir precio$/ }).last(); if (pregunta && await si.count()) { await si.click(); await espera(p, 400); } despues = await cuenta(p, "inv:corregir");
  } catch (e) { }
  ok("inv-164 en «Asignar folio» con la factura y el pago elegidos, «Corregir precio» pregunta primero (lo capturado se pierde) y al decir que sí, corrige",
    pregunta && antes === 0 && despues === 1, `pregunta ${pregunta} · antes ${antes} · después ${despues}`);
});

// ── v10.84.118 — «Corregir precio» de lo YA FOLIADO sin timbrar, por la puerta de la base (la entrega 2 de CobranzaFlow, v3.7.1010). P-0648 con F-181
//   anticipada por $46,400 ($40,000 + IVA). Al abrir la ventana revisa en la base; con un precio, dice en cuánto queda la factura con el mismo folio y
//   sus avisos; sólo guarda lo que la base revisó con ESE precio, con lo que se vio. Vuelta 1: contra v10.84.117.
async function foliada(p) { await p.click("#abrir-foliada"); await dlgCorr(p).waitFor(); await espera(p, 400); }
const textoCorr = async p => ((await dlgCorr(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
const revisados = p => p.evaluate(() => (window.__revisar ? window.__revisar() : []));
// la ventana ya está abierta (no viene de «Asignar folio»): sólo se llenan el precio y el porqué
const llenarCorr = async (p, precio, motivo) => { if (precio != null) await dlgCorr(p).getByLabel(/Precio correcto/).fill(String(precio));
  if (motivo != null) await dlgCorr(p).getByLabel(/Por qué cambia/).fill(motivo); await espera(p, 200); };
await caso("inv-165 foliada: revisa al abrir, dice en cuánto queda F-181 y guarda con lo que se vio", "foliada=1", async p => {
  await foliada(p);
  const al = await textoCorr(p); let con = "", l = "";
  try { await llenarCorr(p, "60500", "Se capturó mal: el cliente aceptó $60,500"); await espera(p, 900); con = await textoCorr(p);
    await guardarCorr(p).click({ timeout: 3000 }); await espera(p, 900); } catch (e) { con = con || "(" + e.message.split("\n")[0] + ")"; }
  l = await log(p); const r = await revisados(p);
  ok("inv-165 al abrir revisa F-181 en la base ($46,400.00 con IVA); con $60,500 dice «de $46,400.00 a $70,180.00, con el mismo folio» y guarda con lo visto (precio, folio, importe)",
    /F-181/.test(al) && /\$46,400\.00/.test(al) && r[0] === null && r.includes(60500) && /de \$46,400\.00 a \$70,180\.00/.test(con) && /mismo folio/.test(con)
    && /corregir:guardar 60500 Se capturó mal: el cliente aceptó \$60,500 visto=\{"precio":40000,"folio":"F-181","importe":46400\}/.test(l),
    `al abrir «${al.slice(0, 160)}» · con el precio «${con.slice(0, 200)}» · revisados ${JSON.stringify(r)} · log ${l.split("\n").filter(x => /corregir/.test(x)).join(" | ")}`);
});
await caso("inv-166 foliada y timbrada: dice por qué no y el camino, y no deja escribir ni guardar", "foliada=timbrada", async p => {
  await foliada(p);
  const t = await textoCorr(p), cerrado = await dlgCorr(p).getByLabel(/Precio correcto/).isDisabled().catch(() => false);
  const guardarHay = await guardarCorr(p).count(), guardarApagado = guardarHay ? await guardarCorr(p).isDisabled() : true;
  ok("inv-166 F-181 timbrada: «ya está timbrada ante el SAT» con su camino (Cancelaciones, «Liberar folio»…); el precio cerrado y sin guardar",
    /ya está timbrada ante el SAT/.test(t) && /Liberar folio/.test(t) && cerrado && guardarApagado, `«${t.slice(0, 260)}» · precio cerrado ${cerrado} · guardar apagado ${guardarApagado}`);
});
await caso("inv-167 foliada: si otra factura ya cubre el precio nuevo, no guarda y dice el camino", "foliada=cubierta", async p => {
  await foliada(p); let t = "", apagado = false;
  try { await llenarCorr(p, "60500", "Se capturó mal: el cliente aceptó $60,500"); await espera(p, 900); t = await textoCorr(p); apagado = await guardarCorr(p).isDisabled(); } catch (e) { t = "(" + e.message.split("\n")[0] + ")"; }
  ok("inv-167 con $60,500, F-180 (sin orden) ya cubre el trabajo: lo dice con su camino («Avísale a Dirección…») y no deja guardar (dos CFDI por la misma venta)",
    /F-180/.test(t) && /dos CFDI/.test(t) && /Avísale a Dirección/.test(t) && apagado, `«${t.slice(0, 280)}» · guardar apagado ${apagado}`);
});
await caso("inv-168 foliada: si no se pudo revisar, no deja guardar y ofrece reintentar", "foliada=falla1", async p => {
  await foliada(p);
  const t1 = await textoCorr(p); let t2 = "", deja = false;
  try { await dlgCorr(p).getByRole("button", { name: /Reintentar/ }).click({ timeout: 3000 }); await espera(p, 600);
    await llenarCorr(p, "60500", "Se capturó mal: el cliente aceptó $60,500"); await espera(p, 900); t2 = await textoCorr(p); deja = !(await guardarCorr(p).isDisabled()); } catch (e) { t2 = "(" + e.message.split("\n")[0] + ")"; }
  ok("inv-168 la revisión falla: «No se pudo revisar F-181…» con «Reintentar» y sin guardar; al reintentar revisa y ya deja",
    /No se pudo revisar/.test(t1) && /Reintentar/.test(t1) && /de \$46,400\.00 a \$70,180\.00/.test(t2) && deja, `primero «${t1.slice(0, 160)}» · después «${t2.slice(0, 160)}» · deja ${deja}`);
});
await caso("inv-169 foliada: los avisos de la base", "foliada=avisos", async p => {
  await foliada(p); let t = "";
  try { await llenarCorr(p, "60500", "Se capturó mal: el cliente aceptó $60,500"); await espera(p, 900); t = await textoCorr(p); } catch (e) { t = "(" + e.message.split("\n")[0] + ")"; }
  const bien = [/Tecleaste el total con IVA/.test(t), /Cambia mucho/.test(t), /F-170/.test(t) && /sin orden/.test(t), /conceptos/.test(t), /campana de CobranzaFlow/.test(t)];
  ok("inv-169 dice lo que avisa la base: el total con IVA, que cambia mucho, F-170 sin orden de otro importe, que vuelva a cuadrar sus conceptos y que a esta hora el aviso llega a la campana de CobranzaFlow",
    bien.every(Boolean), ["IVA", "cambia mucho", "F-170", "conceptos", "fuera de horario"].map((x, i) => (bien[i] ? "" : "NO ") + x).join(" · ") + " · «" + t.slice(0, 200) + "»");
});
await caso("inv-170 foliada: lo que la base rechaza al guardar se queda en la ventana", "foliada=1&guarda=rechazo", async p => {
  await foliada(p); let t = "", sigue = false;
  try { await llenarCorr(p, "60500", "Se capturó mal: el cliente aceptó $60,500"); await espera(p, 900); await guardarCorr(p).click({ timeout: 3000 }); await espera(p, 900);
    t = await textoCorr(p); sigue = (await dlgCorr(p).count()) === 1; } catch (e) { t = "(" + e.message.split("\n")[0] + ")"; }
  ok("inv-170 «El importe de F-181 cambió mientras lo revisabas…» se dice dentro de la ventana (que sigue abierta, con «Volver a revisar»)",
    sigue && /El importe de F-181 cambió mientras lo revisabas/.test(t) && /Volver a revisar/.test(t), `sigue ${sigue} · «${t.slice(0, 260)}»`);
});
await caso("inv-171 foliada: mientras revisa no guarda, y sólo cuenta la revisión del último precio", "foliada=lenta", async p => {
  await foliada(p); await espera(p, 1500); let apagado = null, t = "", l = "";
  try { const dlg = dlgCorr(p);
    await dlg.getByLabel(/Por qué cambia/).fill("Se capturó mal: el cliente aceptó"); await dlg.getByLabel(/Precio correcto/).fill("50000"); await espera(p, 600);
    await dlg.getByLabel(/Precio correcto/).fill("60500"); await espera(p, 300);
    apagado = await guardarCorr(p).isDisabled(); t = await textoCorr(p);
    await p.keyboard.press("Control+Enter"); await espera(p, 300); l = await log(p);
    await espera(p, 2500); t = t + " ‖ " + await textoCorr(p); } catch (e) { t = "(" + e.message.split("\n")[0] + ")"; }
  ok("inv-171 mientras revisa «Revisando…» y no guarda (tampoco con Ctrl+Enter); al llegar dice lo de $60,500 (no lo de $50,000)",
    apagado === true && /Revisando/.test(t) && !/corregir:guardar/.test(l) && /a \$70,180\.00/.test(t) && !/a \$58,000\.00/.test(t.split("‖")[1] || ""), `apagado ${apagado} · «${t.slice(0, 300)}»`);
});
await caso("inv-172 foliada: el doble clic guarda una vez", "foliada=1", async p => {
  await foliada(p);
  try { await llenarCorr(p, "60500", "Se capturó mal: el cliente aceptó $60,500"); await espera(p, 900); await guardarCorr(p).dblclick({ timeout: 3000 }); await espera(p, 900); } catch (e) {}
  ok("inv-172 doble clic en «Cambiar a $60,500.00» de la foliada: se guarda una vez", (await cuenta(p, "corregir:guardar")) === 1, (await cuenta(p, "corregir:guardar")) + " veces");
});
await caso("inv-173 foliada SIN precio: la factura nace con el precio", "foliada=sinprecio", async p => {
  await foliada(p); let t = "", l = "";
  try { await llenarCorr(p, "60500", "Se capturó al foliar sin el precio"); await espera(p, 900); t = await textoCorr(p);
    await guardarCorr(p).click({ timeout: 3000 }); await espera(p, 900); l = await log(p); } catch (e) { t = t || "(" + e.message.split("\n")[0] + ")"; }
  ok("inv-173 P-0648 se folió sin precio: «F-181 nace por $70,180.00» y guarda con lo visto (sin precio ni importe)",
    /F-181 nace por \$70,180\.00/.test(t) && /visto=\{"precio":null,"folio":"F-181","importe":null\}/.test(l), `«${t.slice(0, 220)}» · ${l.split("\n").filter(x => /guardar/.test(x)).join(" | ")}`);
});

// (vuelta 3, por donde no se diseñó)
await caso("inv-174 foliada: Esc con algo escrito pregunta", "foliada=1", async p => {
  await foliada(p); let pregunta = false, sigue = false;
  try { await llenarCorr(p, "60500", null); await dlgCorr(p).getByLabel(/Precio correcto/).press("Escape"); await espera(p, 400);
    pregunta = (await p.getByText(/Salir sin cambiar el precio/).count()) > 0; sigue = (await dlgCorr(p).count()) === 1; } catch (e) {}
  ok("inv-174 Esc con el precio escrito pregunta «¿Salir sin cambiar el precio?» y no guarda nada", pregunta && sigue && !/corregir:guardar/.test(await log(p)), `pregunta ${pregunta} · sigue ${sigue}`);
});
await caso("inv-175 foliada: si la timbran con la ventana abierta, ya no deja guardar", "foliada=timbra2", async p => {
  await foliada(p); let t = "", apagado = null;
  try { await llenarCorr(p, "60500", "Se capturó mal: el cliente aceptó $60,500"); await espera(p, 900); t = await textoCorr(p); apagado = await guardarCorr(p).isDisabled(); } catch (e) { t = "(" + e.message.split("\n")[0] + ")"; }
  ok("inv-175 la timbraron mientras Karla capturaba: con el precio, la base dice «ya está timbrada» con su camino y no deja guardar",
    /ya está timbrada ante el SAT/.test(t) && /Liberar folio/.test(t) && apagado === true, `apagado ${apagado} · «${t.slice(0, 260)}»`);
});
await caso("inv-176 foliada con remisión: sin «con IVA»", "foliada=remision", async p => {
  await foliada(p); let t = "";
  try { await llenarCorr(p, "60500", "Se capturó mal: el cliente aceptó $60,500"); await espera(p, 900); t = await textoCorr(p); } catch (e) { t = "(" + e.message.split("\n")[0] + ")"; }
  ok("inv-176 una remisión (RS-1250) no lleva IVA: «RS-1250: $40,000.00, sin timbrar» y «de $40,000.00 a $60,500.00, con el mismo folio», sin «con IVA»",
    /RS-1250: \$40,000\.00, sin timbrar/.test(t) && /RS-1250: de \$40,000\.00 a \$60,500\.00, con el mismo folio/.test(t) && !/con IVA, con el mismo folio/.test(t), `«${t.slice(0, 320)}»`);
});
await caso("inv-177 foliada con avisos en una pantalla chica: todo se alcanza", "foliada=avisos", async p => {
  await foliada(p); let r = null;
  try { await llenarCorr(p, "60500", "Se capturó mal: el cliente aceptó $60,500"); await espera(p, 900);
    r = await dlgCorr(p).evaluate(d => { const b = d.getBoundingClientRect(), h = d.querySelector("h3")?.getBoundingClientRect();
      return { cabe: b.top >= -1 && b.bottom <= innerHeight + 1, desliza: d.scrollHeight > d.clientHeight + 1 ? getComputedStyle(d).overflowY : "no hace falta", titulo: !!h && h.top >= b.top - 1 }; });
    await guardarCorr(p).scrollIntoViewIfNeeded(); r.boton = await guardarCorr(p).isVisible(); } catch (e) { r = { error: e.message.split("\n")[0] }; }
  ok("inv-177 a 683×384, con todos los avisos, la ventana cabe (se desliza por dentro), el título se ve y se alcanza «Cambiar a …»",
    !!r && r.cabe && r.titulo && r.boton && ["auto", "scroll", "no hace falta"].includes(r.desliza), JSON.stringify(r));
}, { width: 683, height: 384 });
await caso("inv-178 foliada: «Volver a revisar» después del rechazo", "foliada=1&guarda=rechazo", async p => {
  await foliada(p); let antes = 0, despues = 0, deja = null, t = "";
  try { await llenarCorr(p, "60500", "Se capturó mal: el cliente aceptó $60,500"); await espera(p, 900); await guardarCorr(p).click({ timeout: 3000 }); await espera(p, 900);
    antes = (await revisados(p)).length; await dlgCorr(p).getByRole("button", { name: /Volver a revisar/ }).click({ timeout: 3000 }); await espera(p, 1300);
    despues = (await revisados(p)).length; deja = !(await guardarCorr(p).isDisabled()); t = await textoCorr(p); } catch (e) { t = "(" + e.message.split("\n")[0] + ")"; }
  ok("inv-178 «Volver a revisar» lee otra vez la factura y el precio, quita el aviso del rechazo y deja volver a intentar",
    despues >= antes + 2 && deja === true && !/cambió mientras lo revisabas/.test(t), `revisiones ${antes} → ${despues} · deja ${deja} · «${t.slice(0, 160)}»`);
});
await caso("inv-179 foliada: lo nuevo se lee (≥ 4.5:1)", "foliada=avisos", async p => {
  await foliada(p); let malos = [];
  try { await llenarCorr(p, "60500", "Se capturó mal: el cliente aceptó $60,500"); await espera(p, 900);
    const xs = await dlgCorr(p).evaluate(d => { const bg = getComputedStyle(d).backgroundColor;
      return [...d.querySelectorAll("div, span, b")].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && !e.closest("button, input, textarea"))
        .map(e => ({ t: e.textContent.trim().slice(0, 40), fg: getComputedStyle(e).color, bg: (() => { let x = e; while (x && x !== d) { const b = getComputedStyle(x).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(b)) return b; x = x.parentElement; } return bg; })() })); });
    malos = xs.filter(x => contraste(x.fg, x.bg) < 4.5).map(x => "«" + x.t + "» " + contraste(x.fg, x.bg).toFixed(2)); } catch (e) { malos = ["(" + e.message.split("\n")[0] + ")"]; }
  ok("inv-179 lo que dice la ventana de la foliada (el estado, en cuánto queda y los avisos) se lee a 4.5:1 o más", !malos.length, malos.slice(0, 6).join(" · "));
});

// (vuelta 3: al leer inv-175 se vio que arriba seguía «F-181: … sin timbrar» mientras abajo decía «ya está timbrada»: la ventana se contradecía)
await caso("inv-180 foliada: si la timbran con la ventana abierta, arriba ya no dice «sin timbrar» y se cierra a escribir", "foliada=timbra2", async p => {
  await foliada(p); let t = "", cerrado = null;
  try { await llenarCorr(p, "60500", "Se capturó mal: el cliente aceptó $60,500"); await espera(p, 900); t = await textoCorr(p);
    cerrado = await dlgCorr(p).getByLabel(/Precio correcto/).isDisabled(); } catch (e) { t = "(" + e.message.split("\n")[0] + ")"; }
  ok("inv-180 la timbraron con la ventana abierta: ya no dice «sin timbrar» (lo de hoy es «ya está timbrada», una vez) y el precio se cierra",
    /ya está timbrada ante el SAT/.test(t) && !/sin timbrar/.test(t) && t.split("ya está timbrada").length === 2 && cerrado === true, `cerrado ${cerrado} · «${t.slice(0, 320)}»`);
});

// ── v10.84.141: «Aplicar saldo» como la base: sin descubierto ──
await caso("inv-181 Corona: alcanza justo", "cliente=corona&saldoCorona=56900", async p => {
  await inv(p); await p.getByRole("button", { name: /^Aplicar saldo/ }).click(); await espera(p);
  ok("inv-181 con el saldo justo (queda en $0.00) deja seguir y no dice que falte", !(await continuar(p).isDisabled()) && !(await ve(p, /No alcanza/)));
});
await caso("inv-182 Corona: un centavo de redondeo no frena", "cliente=corona&saldoCorona=56899.995", async p => {
  await inv(p); await p.getByRole("button", { name: /^Aplicar saldo/ }).click(); await espera(p);
  ok("inv-182 medio centavo abajo (la base acepta hasta −$0.01) deja seguir", !(await continuar(p).isDisabled()) && !(await ve(p, /No alcanza/)));
});
await caso("inv-183 Corona: sin saldo, con factura sí", "cliente=corona", async p => {
  await inv(p); await p.getByRole("button", { name: /^Aplicar saldo/ }).click(); await espera(p);
  const apagado = await continuar(p).isDisabled();
  await tipo(p, "Factura").click(); await espera(p); const q = p.getByRole("dialog", { name: /Cambiar el tipo/ }); if (await q.count()) await p.getByRole("button", { name: /^Cambiar/ }).click(); await espera(p);
  await pagoNo(p).click(); await espera(p);
  ok("inv-183 con saldo que no alcanza, «Aplicar saldo» no deja seguir, pero con factura sí (no pagada)", apagado && !(await continuar(p).isDisabled()) && !(await ve(p, /No alcanza/)));
});

// ── v10.84.174: lo que falta de una orden por partes (Marcelo, 3-nov, P-0430: RS-12 ya pagada y «restan $12,600»). La misma ventana de «Corregir precio», con lo que falta. Vuelta 1: contra v10.84.172. ──
const abrirResto = async p => { await p.click("#abrir-resto"); await dlgCorr(p).waitFor({ timeout: 3000 }); await espera(p, 200); };
const campoFalta = p => dlgCorr(p).getByLabel(/Lo que falta, sin IVA/), campoPorque = p => dlgCorr(p).getByLabel(/Por qué cambia/);
const textoR = async p => ((await dlgCorr(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
const MOTIVO_R = "Lo que falta se cobra a $0.18 la pieza";
await caso("rst-01 dice lo que falta y lo que no cambia", "resto=1", async p => {
  await abrirResto(p); const t = await textoR(p);
  ok("rst-01 al abrir: falta $14,000.00 sin IVA de 70,000 pzas a $0.20, la orden vale $24,000.00 y lo ya facturado ($10,000.00) no cambia; el subtítulo dice las 120,000 de la orden",
    /Falta por facturar: \$14,000\.00 sin IVA · 70,000 pzas · \$0\.20 la pieza/.test(t) && /La orden vale \$24,000\.00; lo ya facturado \(\$10,000\.00\) no cambia/.test(t) && /120,000 pzas/.test(t)
    && !/Hoy:/.test(t) && !/con IVA/.test(t) && (await campoFalta(p).count()) === 1, `«${t.slice(0, 300)}»`);
});
await caso("rst-02 de P-0430: 12,600", "resto=1", async p => {
  await abrirResto(p); await campoFalta(p).fill("12600"); await espera(p, 150); const t = await textoR(p);
  await campoPorque(p).fill(MOTIVO_R); await espera(p, 150); await guardarCorr(p).click(); await espera(p, 700);
  const l = await log(p);
  ok("rst-02 con $12,600 dice «La orden queda en $22,600.00 · $0.18 la pieza»; guarda lo que falta (no el precio de la orden), con su porqué y sin lo «visto» de la foliada, y se cierra",
    /La orden queda en \$22,600\.00 · \$0\.18 la pieza/.test(t) && /corregir:guardar 12600 Lo que falta se cobra a \$0\.18 la pieza visto=null/.test(l) && (await dlgCorr(p).count()) === 0, `«${t.slice(0, 280)}» · ${l.slice(-120)}`);
});
await caso("rst-03 lo mismo de hoy no se guarda", "resto=1", async p => {
  await abrirResto(p); let r = [];
  for (const v of ["14000", "14,000.00", "$14,000"]) { await campoFalta(p).fill(v); await campoPorque(p).fill(MOTIVO_R); await espera(p, 120); r.push(await guardarCorr(p).isDisabled() && /Es lo que falta hoy/.test(await textoR(p))); }
  ok("rst-03 $14,000 (también con comas o con «$»): «Es lo que falta hoy» y no deja guardar", r.every(Boolean), JSON.stringify(r));
});
await caso("rst-04 lo que no es un monto no se guarda", "resto=1", async p => {
  await abrirResto(p); const r = {};
  for (const v of ["0", "-5", "abc", "", "1e", "١٢٣"]) { await campoFalta(p).fill(v); await campoPorque(p).fill(MOTIVO_R); await espera(p, 100); r[v || "(vacío)"] = await guardarCorr(p).isDisabled(); }
  await campoFalta(p).fill("12,600.00"); await campoPorque(p).fill("mal"); await espera(p, 100); r["porqué corto"] = await guardarCorr(p).isDisabled();
  await campoPorque(p).fill(MOTIVO_R); await espera(p, 100); const conComas = !(await guardarCorr(p).isDisabled());
  ok("rst-04 0, negativo, letras, vacío o un porqué de menos de 8 letras no dejan guardar; «12,600.00» con comas sí", Object.values(r).every(Boolean) && conComas, JSON.stringify({ r, conComas }));
});
await caso("rst-05 el dedazo del IVA y el del cero", "resto=1", async p => {
  await abrirResto(p); await campoFalta(p).fill("16240"); await espera(p, 150); const iva = await textoR(p);
  await campoFalta(p).fill("1260"); await espera(p, 150); const poco = await textoR(p);
  await campoFalta(p).fill("126000"); await espera(p, 150); const mucho = await textoR(p);
  ok("rst-05 $16,240 pregunta «¿Tecleaste el total con IVA?» (es lo que falta hoy con IVA; aquí va $14,000.00) y un cero de más o de menos dice «Cambia mucho»",
    /¿Tecleaste el total con IVA\? \$16,240\.00 es lo que falta hoy con IVA; aquí va sin IVA: \$14,000\.00/.test(iva) && /Cambia mucho/.test(poco) && /Cambia mucho/.test(mucho), `«${iva.slice(120, 420)}»`);
});
await caso("rst-06 Esc y clic fuera", "resto=1", async p => {
  await abrirResto(p); await campoFalta(p).fill("12600"); await espera(p, 150);
  await p.keyboard.press("Escape"); await espera(p, 350); const pregunta = /Salir sin cambiar el precio/.test(await p.locator("body").innerText()), sigue = (await dlgCorr(p).count()) === 1;
  await p.keyboard.press("Escape"); await espera(p, 300); const valor = await campoFalta(p).inputValue();
  await p.mouse.click(8, 8); await espera(p, 350); const fuera = /Salir sin cambiar el precio/.test(await p.locator("body").innerText()); await p.keyboard.press("Escape"); await espera(p, 300);
  await campoFalta(p).fill(""); await espera(p, 120); await p.keyboard.press("Escape"); await espera(p, 350);
  ok("rst-06 Esc o clic fuera con algo escrito preguntan y no lo tiran; sin nada escrito, Esc cierra", pregunta && sigue && valor === "12600" && fuera && (await dlgCorr(p).count()) === 0, `pregunta ${pregunta} · sigue ${sigue} · «${valor}» · fuera ${fuera}`);
});
await caso("rst-07 el doble clic guarda una vez", "resto=1", async p => {
  await abrirResto(p); await campoFalta(p).fill("12600"); await campoPorque(p).fill(MOTIVO_R); await espera(p, 150); await guardarCorr(p).dblclick(); await espera(p, 900);
  ok("rst-07 doble clic en «Cambiar a $12,600.00»: se guarda una vez", (await cuenta(p, "corregir:guardar")) === 1, (await cuenta(p, "corregir:guardar")) + " veces");
});
await caso("rst-08 Ctrl+Enter guarda una vez", "resto=1", async p => {
  await abrirResto(p); await campoFalta(p).fill("12600"); await campoPorque(p).fill(MOTIVO_R); await espera(p, 150);
  await p.keyboard.press("Control+Enter"); await p.keyboard.press("Control+Enter"); await espera(p, 900);
  ok("rst-08 Ctrl+Enter dos veces: se guarda una vez", (await cuenta(p, "corregir:guardar")) === 1, (await cuenta(p, "corregir:guardar")) + " veces");
});
await caso("rst-09 el rechazo se queda en la ventana", "resto=falla", async p => {
  await abrirResto(p); await campoFalta(p).fill("12600"); await campoPorque(p).fill(MOTIVO_R); await espera(p, 150); await guardarCorr(p).click(); await espera(p, 800);
  const dice = (await dlgCorr(p).getByRole("alert").innerText().catch(() => "")) || "", valor = await campoFalta(p).inputValue(), porque = await campoPorque(p).inputValue(), vuelve = await guardarCorr(p).isEnabled();
  ok("rst-09 si la base no acepta, lo dice dentro de la ventana, conserva lo escrito y deja reintentar", /no aceptó el precio/.test(dice) && valor === "12600" && porque === MOTIVO_R && vuelve && !/Volver a revisar/.test(dice), `«${dice}» · «${valor}» · reintenta ${vuelve}`);
});
await caso("rst-10 facturan un pedazo con la ventana abierta", "resto=1", async p => {
  await abrirResto(p); await campoFalta(p).fill("5000"); await campoPorque(p).fill(MOTIVO_R); await espera(p, 150);
  await p.evaluate(() => window.__restoCambia()); await espera(p, 200); const t = await textoR(p), valor = await campoFalta(p).inputValue();
  ok("rst-10 si facturan un pedazo con la ventana abierta, dice lo de ahora ($7,000.00 de 35,000 pzas, y la orden queda en $22,000.00) y no tira lo escrito",
    /Falta por facturar: \$7,000\.00 sin IVA · 35,000 pzas/.test(t) && /La orden queda en \$22,000\.00/.test(t) && valor === "5000", `«${t.slice(0, 320)}» · «${valor}»`);
});
await caso("rst-11 facturan todo con la ventana abierta", "resto=1", async p => {
  await abrirResto(p); await campoFalta(p).fill("12600"); await campoPorque(p).fill(MOTIVO_R); await espera(p, 150);
  await p.evaluate(() => window.__restoSeAcaba()); await espera(p, 200);
  const t = await textoR(p), alerta = (await dlgCorr(p).getByRole("alert").innerText().catch(() => "")) || "", apagado = await guardarCorr(p).isDisabled(), cerrado = await campoFalta(p).isDisabled();
  await guardarCorr(p).click({ force: true }).catch(() => {}); await p.keyboard.press("Control+Enter"); await espera(p, 500);
  ok("rst-11 si ya se facturó todo con la ventana abierta, lo dice, se cierra a escribir y no guarda ni con Ctrl+Enter", /Ya no falta nada por facturar/.test(alerta) && apagado && cerrado && (await cuenta(p, "corregir:guardar")) === 0 && !/La orden queda en/.test(t),
    `«${alerta}» · apagado ${apagado} · cerrado ${cerrado} · guardó ${await cuenta(p, "corregir:guardar")}`);
});
await caso("rst-12 una sola pieza", "resto=1&piezas=1", async p => {
  await abrirResto(p); const t = await textoR(p);
  ok("rst-12 si falta una pieza dice «1 pza» y su precio", /· 1 pza · \$14,000\.00 la pieza/.test(t) && !/1 pzas/.test(t), `«${t.slice(0, 220)}»`);
});
await caso("rst-13 se lee", "resto=1", async p => {
  await abrirResto(p); await campoFalta(p).fill("12600"); await espera(p, 150);
  const xs = await dlgCorr(p).evaluate(d => [...d.querySelectorAll("div,b,label,p,h3")].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())).map(e => {
    let f = e, bg = "rgba(0, 0, 0, 0)"; while (f && (bg === "rgba(0, 0, 0, 0)" || bg === "transparent")) { bg = getComputedStyle(f).backgroundColor; f = f.parentElement; }
    return { t: e.innerText.slice(0, 40), fg: getComputedStyle(e).color, bg }; }));
  const malos = xs.filter(x => contraste(x.fg, x.bg) < 4.5).map(x => "«" + x.t + "» " + contraste(x.fg, x.bg).toFixed(2));
  ok("rst-13 todo lo que dice la ventana se lee (≥ 4.5:1)", xs.length > 5 && malos.length === 0, malos.slice(0, 5).join(" | ") || xs.length + " textos");
});
// lo que entra raro por el dato (el catálogo de break-ui): un nombre sin cortes de verdad, acentos con guiones, de derecha a izquierda, emoji
for (const [n, nombre] of [["sin-cortes", "IMG_20260815_143022_FINAL_v3_RETOCADA_CLIENTE_ETIQUETAS_STEVE_MADDEN_NUEVA_MEDIDA.HEIC"], ["acentos", "Aleksandra Wiśniewska-Kowalczyk y Seán O'Brien-Ó Súilleabháin"], ["rtl", "نور الهدى عبد الرحمن"], ["emoji", "👩🏽‍💻 Priya 🦊"]])
  for (const [w, h] of [[1366, 768], [1920, 1080], [683, 384]])
    await caso(`rst-14 ${n} a ${w}`, "resto=1&nombre=" + encodeURIComponent(nombre), async p => {
      await abrirResto(p);
      const m = await dlgCorr(p).evaluate(d => ({ sw: d.scrollWidth, cw: d.clientWidth, top: d.getBoundingClientRect().top, bottom: d.getBoundingClientRect().bottom, vh: innerHeight, texto: d.innerText }));
      ok(`rst-14 ${n} a ${w}: la ventana cabe, no se desborda a lo ancho y dice el nombre`, m.sw <= m.cw && m.top >= 0 && m.bottom <= m.vh && m.texto.includes(nombre), JSON.stringify({ sw: m.sw, cw: m.cw, top: m.top, bottom: m.bottom, vh: m.vh }));
    }, { width: w, height: h });

// ───────────── v10.84.209 — las facturas sin orden que JUNTAS dan el total (P-0908 de BRANDING, 15-dic)
// Karla abrió «Asignar folio y entregar» de P-0908 ($5,400 + IVA = $6,264.00). F-386 ($5,467.08) y F-420 ($796.92), hechas sin orden, juntas dan
// el total, y la ventana decía «No son del importe de esta orden… liga F-386 como la primera parte». Lo que DEBE pasar (Marcelo, 15-dic): lo dice
// («F-386 y F-420 suman $6,264.00, el total de esta orden») y ofrece «Ligar F-386 y F-420», que lleva a «Facturar por partes» con las dos; lo mismo
// en la pregunta de «Continuar» y en el folio anticipado; y con una sola, «Facturar por partes y ligar F-…» la lleva puesta. Vuelta 1: escritas
// contra el código de antes (la 208).
const partesLog = async p => (await log(p)).split("\n").filter(l => /^(inv|pre):partes/.test(l));
await caso("inv-184 P-0908: dice que F-386 y F-420 suman el total y ofrece ligarlas", "orden=p0908&anticipo=p0908", async p => {
  await inv(p); await espera(p, 400);
  const t = ((await dlgInv(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  const suman = /F-386 y F-420 suman \$6,264\.00, el total de esta orden/.test(t), noSon = /No son del importe de esta orden/.test(t);
  const b = dlgInv(p).getByRole("button", { name: /^Ligar F-386 y F-420$/ }), hay = await b.count();
  if (hay) { await b.click(); await espera(p, 400); }
  const lg = await partesLog(p);
  ok("inv-184 P-0908 con F-386 y F-420 sin orden: dice «F-386 y F-420 suman $6,264.00, el total de esta orden» (no «No son del importe») y «Ligar F-386 y F-420» lleva a «Facturar por partes» con las dos",
    suman && !noSon && hay === 1 && JSON.stringify(lg) === JSON.stringify(["inv:partes F-386,F-420"]), `«suman…» ${suman} · «No son del importe» ${noSon} · botón ${hay} · ${JSON.stringify(lg)}`);
});
await caso("inv-185 P-0908: «Continuar» pregunta con las dos y ofrece ligarlas", "orden=p0908&anticipo=p0908", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await continuar(p).click(); await espera(p, 500);
  const q = preguntaAnt(p), hay = await q.count();
  const t = hay ? ((await q.innerText().catch(() => "")) || "").replace(/\s+/g, " ") : "";
  const salidas = hay ? (await q.getByRole("button").allInnerTexts()).map(x => x.replace(/\s+/g, " ").trim()) : [];
  const ligar = q.getByRole("button", { name: /^Ligar F-386 y F-420$/ });
  if (hay && await ligar.count()) { await ligar.click(); await espera(p, 400); }
  const lg = await partesLog(p);
  ok("inv-185 P-0908, «Continuar» con factura: la pregunta dice que juntas suman $6,264.00 y su salida es «Ligar F-386 y F-420» (con las dos)",
    hay === 1 && /suman \$6,264\.00/.test(t) && salidas.some(x => /^Ligar F-386 y F-420$/.test(x)) && JSON.stringify(lg) === JSON.stringify(["inv:partes F-386,F-420"]),
    `pregunta ${hay} · «${t.slice(0, 240)}» · botones ${JSON.stringify(salidas)} · ${JSON.stringify(lg)}`);
});
await caso("inv-186 con una sola, la pregunta la lleva puesta", "anticipo=otro", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await continuar(p).click(); await espera(p, 500);
  await preguntaAnt(p).getByRole("button", { name: /Facturar por partes y ligar F-9140/ }).click().catch(() => {}); await espera(p, 400);
  const lg = await partesLog(p);
  ok("inv-186 con F-9140 sola: «Facturar por partes y ligar F-9140» de la pregunta lleva a «Facturar por partes» con F-9140 (no vacía)", JSON.stringify(lg) === JSON.stringify(["inv:partes F-9140"]), JSON.stringify(lg));
});
await caso("inv-187 con una sola, el aviso la lleva puesta", "anticipo=otro", async p => {
  await inv(p); await espera(p, 400);
  const b = dlgInv(p).getByRole("button", { name: /^Facturar por partes y ligar F-9140$/ }), hay = await b.count();
  if (hay) { await b.click(); await espera(p, 400); }
  const lg = await partesLog(p);
  ok("inv-187 con F-9140 sola: el aviso de arriba ofrece «Facturar por partes y ligar F-9140» (lo que dice su texto) y la lleva puesta", hay === 1 && JSON.stringify(lg) === JSON.stringify(["inv:partes F-9140"]), `botón ${hay} · ${JSON.stringify(lg)}`);
});
await caso("inv-188 con otra de otro trabajo, ofrece sólo la pareja", "orden=p0908&anticipo=p0908mas", async p => {
  await inv(p); await espera(p, 400);
  const t = ((await dlgInv(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  const b = dlgInv(p).getByRole("button", { name: /^Ligar F-386 y F-420$/ }), hay = await b.count();
  if (hay) { await b.click(); await espera(p, 400); }
  ok("inv-188 con F-430 de otro trabajo además: dice que F-386 y F-420 suman el total y liga esas dos, no F-430", /F-386 y F-420 suman \$6,264\.00/.test(t) && hay === 1 && JSON.stringify(await partesLog(p)) === JSON.stringify(["inv:partes F-386,F-420"]),
    `botón ${hay} · ${JSON.stringify(await partesLog(p))}`);
});
// por donde no se diseñó
await caso("inv-189 tres centavos de más ya no suman", "orden=p0908&anticipo=p0908lejos", async p => {
  await inv(p); await espera(p, 400);
  const t = ((await dlgInv(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  const ligar = await dlgInv(p).getByRole("button", { name: /^Ligar F-386 y F-420/ }).count();
  ok("inv-189 F-386 + F-420 por $796.95 ($0.03 más que el total): no dice que suman el total ni ofrece ligarlas (la base no las ligaría)", !/suman \$6,264/.test(t) && ligar === 0, `«${t.slice(0, 200)}» · botón ${ligar}`);
});
await caso("inv-190 una factura y una remisión no se suman", "orden=p0908&anticipo=p0908rem", async p => {
  await inv(p); await espera(p, 400);
  const t = ((await dlgInv(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  ok("inv-190 F-386 (factura) y RS-420 (remisión por $687): no se dan por «suman el total» (no son del mismo tipo)", !/suman/.test(t) && (await dlgInv(p).getByRole("button", { name: /^Ligar F-386/ }).count()) === 0, `«${t.slice(0, 200)}»`);
});
await caso("inv-191 tres que suman el total", "orden=p0908&anticipo=p0908tres", async p => {
  await inv(p); await espera(p, 400);
  const t = ((await dlgInv(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  const b = dlgInv(p).getByRole("button", { name: /^Ligar F-501, F-502 y F-503$/ }), hay = await b.count();
  if (hay) { await b.click(); await espera(p, 400); }
  ok("inv-191 F-501 + F-502 + F-503 = $6,264.00: lo dice y liga las tres", /F-501, F-502 y F-503 suman \$6,264\.00/.test(t) && hay === 1 && JSON.stringify(await partesLog(p)) === JSON.stringify(["inv:partes F-501,F-502,F-503"]),
    `«${(t.match(/F-501[^.]*\./) || [""])[0]}» · botón ${hay} · ${JSON.stringify(await partesLog(p))}`);
});
await caso("inv-192 dos parejas: no escoge sola", "orden=p0908&anticipo=p0908dos", async p => {
  await inv(p); await espera(p, 400);
  const t = ((await dlgInv(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  const botones = (await dlgInv(p).getByRole("button", { name: /^Ligar F-\d+ y F-\d+$/ }).allInnerTexts()).map(x => x.trim());
  await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p); await continuar(p).click(); await espera(p, 500);
  const enLaPregunta = await preguntaAnt(p).getByRole("button", { name: /^Ligar F-/ }).count();
  ok("inv-192 con dos parejas que suman el total (F-386/F-387 y F-420/F-421): dice que hay más de una forma, ofrece cada una y la pregunta no escoge por Karla",
    /más de una forma/.test(t) && botones.length >= 2 && enLaPregunta === 0, `«${(t.match(/[^.]*más de una forma[^.]*\./) || [""])[0]}» · botones ${JSON.stringify(botones)} · en la pregunta ${enLaPregunta}`);
});
await caso("inv-193 una orden de una OC de varias va a su OC", "orden=p0908&anticipo=p0908&oc=1", async p => {
  await inv(p); await espera(p, 400);
  const ligar = await dlgInv(p).getByRole("button", { name: /^Ligar F-386 y F-420$/ }).count(), oc = await dlgInv(p).getByRole("button", { name: /Ir a OC-0960/ }).count();
  ok("inv-193 si la orden es una de las 4 de una OC, las facturas sin orden se ligan en su plan matriz (como siempre): «Ir a OC-0960», no «Ligar F-386 y F-420» aquí", ligar === 0 && oc >= 1, `ligar ${ligar} · ir a la OC ${oc}`);
});
await caso("inv-194 una que no cabe no se ofrece como parte", "orden=p0908&anticipo=p0908grande", async p => {
  await inv(p); await espera(p, 400);
  const b = dlgInv(p).getByRole("button", { name: /^Facturar por partes y ligar F-386$/ }), hay = await b.count();
  const grande = await dlgInv(p).getByRole("button", { name: /ligar F-440/ }).count();
  if (hay) { await b.click(); await espera(p, 400); }
  ok("inv-194 con F-386 ($5,467.08, cabe) y F-440 ($9,999.99, más que la orden): ofrece ligar F-386, nunca F-440", hay === 1 && grande === 0 && JSON.stringify(await partesLog(p)) === JSON.stringify(["inv:partes F-386"]),
    `botón F-386 ${hay} · F-440 ${grande} · ${JSON.stringify(await partesLog(p))}`);
});
await caso("inv-195 de una pieza no se parte en dos", "orden=p0908&anticipo=p0908&piezas=1", async p => {
  await inv(p); await espera(p, 400);
  const t = ((await dlgInv(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  const ligar = await dlgInv(p).getByRole("button", { name: /^Ligar F-386 y F-420$/ }).count();
  ok("inv-195 P-0908 de 1 pieza: dice que suman el total pero que una pieza no se parte en dos partes, y no ofrece un camino que no se puede terminar", /suman \$6,264\.00/.test(t) && /pieza/.test(t) && ligar === 0,
    `«${(t.match(/[^.]*suman[^.]*\.[^.]*\./) || [""])[0]}» · botón ${ligar}`);
});
await caso("inv-196 la vista previa lo repite", "orden=p0908&anticipo=p0908", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await continuar(p).click(); await espera(p, 500);
  await preguntaAnt(p).getByRole("button", { name: /Asignar el folio de todos modos/ }).click().catch(() => {}); await espera(p, 500);
  const t = ((await dlgInv(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  const frase = (t.match(/F-386[^.]*se quedan? sin ligar[^.]*\./) || [""])[0];
  ok("inv-196 «de todos modos»: la vista previa dice que F-386 y F-420 suman el total y se quedan sin ligar (no «si era un anticipo…»)", /suman/.test(frase) && /F-420/.test(frase), `«${frase || t.slice(0, 200)}»`);
});
// ── el folio anticipado (PreInvoiceModal)
await caso("pre-40 P-0908 en el folio anticipado: dice que suman y ofrece ligarlas", "orden=p0908&anticipo=p0908&etapa=in_production", async p => {
  await pre(p); await espera(p, 400);
  const t = ((await dlgPre(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  const b = dlgPre(p).getByRole("button", { name: /^Ligar F-386 y F-420$/ }), hay = await b.count();
  if (hay) { await b.click(); await espera(p, 400); }
  ok("pre-40 folio anticipado de P-0908: dice «F-386 y F-420 suman $6,264.00, el total de esta orden» y «Ligar F-386 y F-420» lleva a «Facturar por partes» con las dos",
    /F-386 y F-420 suman \$6,264\.00, el total de esta orden/.test(t) && hay === 1 && JSON.stringify(await partesLog(p)) === JSON.stringify(["pre:partes F-386,F-420"]),
    `«${(t.match(/[^.]*suman[^.]*\./) || [""])[0]}» · botón ${hay} · ${JSON.stringify(await partesLog(p))}`);
});
await caso("pre-41 con una sola, la lleva puesta", "anticipo=otro", async p => {
  await pre(p); await espera(p, 400);
  await dlgPre(p).getByRole("button", { name: /Facturar por partes y ligar F-9140/ }).click().catch(() => {}); await espera(p, 400);
  ok("pre-41 folio anticipado con F-9140 sola: «Facturar por partes y ligar F-9140» la lleva puesta", JSON.stringify(await partesLog(p)) === JSON.stringify(["pre:partes F-9140"]), JSON.stringify(await partesLog(p)));
});

// ── v10.84.209, vuelta 2: por donde no se diseñó
await caso("inv-197 doble clic en «Ligar F-386 y F-420» del aviso", "orden=p0908&anticipo=p0908", async p => {
  await inv(p); await espera(p, 400);
  await dlgInv(p).getByRole("button", { name: /^Ligar F-386 y F-420$/ }).dblclick().catch(() => {}); await espera(p, 700);
  ok("inv-197 doble clic en «Ligar F-386 y F-420»: lleva a «Facturar por partes» UNA vez", JSON.stringify(await partesLog(p)) === JSON.stringify(["inv:partes F-386,F-420"]), JSON.stringify(await partesLog(p)));
});
await caso("inv-198 «Ligar F-386 y F-420» con un pago capturado", "orden=p0908&anticipo=p0908", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagada(p, "6264");
  await dlgInv(p).getByRole("button", { name: /^Ligar F-386 y F-420$/ }).click(); await espera(p, 400);
  const q = p.getByRole("dialog", { name: /Facturar por partes/ }), pregunta = await q.count(), antes = (await partesLog(p)).length;
  if (pregunta) { await q.getByRole("button", { name: /Ir a Facturar por partes/ }).click(); await espera(p, 400); }
  ok("inv-198 con un pago capturado, «Ligar F-386 y F-420» pregunta antes de tirarlo, y al aceptar lleva las dos", pregunta === 1 && antes === 0 && JSON.stringify(await partesLog(p)) === JSON.stringify(["inv:partes F-386,F-420"]),
    `pregunta ${pregunta} · antes ${antes} · ${JSON.stringify(await partesLog(p))}`);
});
await caso("inv-199 doble clic en «Ligar F-386 y F-420» de la pregunta", "orden=p0908&anticipo=p0908", async p => {
  await inv(p); await tipo(p, "Factura").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await continuar(p).click(); await espera(p, 500);
  await preguntaAnt(p).getByRole("button", { name: /^Ligar F-386 y F-420$/ }).dblclick().catch(() => {}); await espera(p, 700);
  ok("inv-199 doble clic en «Ligar F-386 y F-420» de la pregunta: UNA vez, y no asigna folio", JSON.stringify(await partesLog(p)) === JSON.stringify(["inv:partes F-386,F-420"]) && (await cuenta(p, "inv:confirm")) === 0,
    JSON.stringify(await partesLog(p)));
});
for (const [w, h] of [[1366, 768], [1920, 1080]])
  await caso(`inv-200 a ${w} el aviso de las que suman se lee y cabe`, "orden=p0908&anticipo=p0908", async p => {
    await inv(p); await espera(p, 400);
    const aviso = dlgInv(p).locator('[data-sin-orden-otras="suman"]');
    const m = await aviso.evaluate(el => { const r = el.getBoundingClientRect(), d = el.closest('[role="dialog"]').getBoundingClientRect();
      return { dentro: r.left >= d.left - 1 && r.right <= d.right + 1, sw: el.scrollWidth, cw: el.clientWidth }; }).catch(() => null);
    const xs = await aviso.evaluate(el => [...el.querySelectorAll("div,b,li,button,span")].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())).map(e => {
      let f = e, bg = "rgba(0, 0, 0, 0)"; while (f && (bg === "rgba(0, 0, 0, 0)" || bg === "transparent")) { bg = getComputedStyle(f).backgroundColor; f = f.parentElement; }
      return { t: e.innerText.slice(0, 40), fg: getComputedStyle(e).color, bg }; })).catch(() => []);
    const malos = xs.filter(x => contraste(x.fg, x.bg) < 4.5).map(x => "«" + x.t + "» " + contraste(x.fg, x.bg).toFixed(2));
    const b = await dlgInv(p).getByRole("button", { name: /^Ligar F-386 y F-420$/ }).boundingBox();
    ok(`inv-200 a ${w}: el aviso de F-386 y F-420 cabe en la ventana sin desbordarse, todo se lee (≥ 4.5:1) y «Ligar F-386 y F-420» está a la vista`,
      !!m && m.dentro && m.sw <= m.cw + 1 && xs.length > 3 && malos.length === 0 && !!b && b.y + b.height <= h, JSON.stringify({ m, malos: malos.slice(0, 3), b }));
  }, { width: w, height: h });
await caso("inv-201 con remisión elegida no se habla de las facturas que suman", "orden=p0908&anticipo=p0908", async p => {
  await inv(p); await tipo(p, "Remisión").click(); await espera(p); await pagoNo(p).click(); await espera(p);
  await continuar(p).click(); await espera(p, 500);
  const q = await preguntaAnt(p).count(), vista = await final(p).count();
  ok("inv-201 con «Remisión»: F-386 y F-420 son facturas, «Continuar» no pregunta por ellas (pasa a la vista previa)", q === 0 && vista === 1, `pregunta ${q} · vista previa ${vista}`);
});
await caso("pre-42 doble clic en «Ligar F-386 y F-420» del folio anticipado", "orden=p0908&anticipo=p0908&etapa=in_production", async p => {
  await pre(p); await espera(p, 400);
  await dlgPre(p).getByRole("button", { name: /^Ligar F-386 y F-420$/ }).dblclick().catch(() => {}); await espera(p, 700);
  ok("pre-42 doble clic en «Ligar F-386 y F-420» del folio anticipado: UNA vez", JSON.stringify(await partesLog(p)) === JSON.stringify(["pre:partes F-386,F-420"]), JSON.stringify(await partesLog(p)));
});
await caso("pre-43 dos parejas en el folio anticipado: no escoge sola", "orden=p0908&anticipo=p0908dos&etapa=in_production", async p => {
  await pre(p); await espera(p, 400);
  const t = ((await dlgPre(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  const botones = (await dlgPre(p).getByRole("button", { name: /^Ligar F-\d+ y F-\d+$/ }).allInnerTexts()).map(x => x.trim());
  ok("pre-43 con dos parejas que suman el total: dice que hay más de una forma y ofrece cada una", /más de una forma/.test(t) && botones.length >= 2, `botones ${JSON.stringify(botones)}`);
});

await browser.close();
const fallas = res.filter(r => r.startsWith("FALLA")).length;
console.log(res.join("\n"));
console.log(`\n${res.length - fallas} pasan, ${fallas} fallan`);
