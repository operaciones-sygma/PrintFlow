// Tratar de ROMPER «Facturar por partes» como usuario (banco de PrintFlow). Cada caso afirma lo que DEBERÍA pasar:
// una FALLA es un bug. Uso: node romper-partes.mjs <dir-capturas> [puerto=5199]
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
  const page = await browser.newPage({ viewport });
  const errs = [];
  page.on("pageerror", e => errs.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error" && !deFuera(m)) errs.push("console: " + m.text()); });
  try {
    page.setDefaultTimeout(6000); page.setDefaultNavigationTimeout(30000);   // si algo truena al pintar, que falle rápido y no espere 30 s por caso
    await page.goto(`http://127.0.0.1:${PORT}/?${query}`);
    await page.waitForSelector("#abrir-sig", { timeout: 30000 });   // (la primera carga, con dos tandas a la vez, puede pasar de 6 s: espera hasta 30, como la navegación)
    page.empezo = true;   // 27-nov (NO_EMPEZO): hasta aquí sólo se abrió la página; de aquí en adelante corren las pruebas
    await fn(page);
  } catch (e) { ok(nombre + " (la prueba se cayó)", false, e.message.split("\n")[0] + (page.empezo ? "" : "  " + NO_EMPEZO)); }
  if (errs.length) ok(nombre + " · errores de consola", false, errs.join(" ; ").slice(0, 300) + (page.empezo ? "" : "  " + NO_EMPEZO));
  await page.close();
}
const log = async p => (await p.textContent("#log")) || "";
const cuenta = async (p, pref) => (await log(p)).split("\n").filter(l => l.startsWith(pref)).length;
const ve = async (p, t) => { const l = p.getByText(t); return (await l.count()) > 0 && await l.first().isVisible(); };
const enDialogo = p => p.evaluate(() => document.activeElement?.closest('[role="dialog"]')?.getAttribute("aria-labelledby") || null);
const espera = (p, ms = 250) => p.waitForTimeout(ms);
async function sig(p) { await p.click("#abrir-sig"); await p.getByRole("dialog", { name: /Facturar siguiente parte/ }).waitFor(); await espera(p, 300); }
async function split(p) { await p.click("#abrir-split"); await p.getByRole("dialog", { name: /Facturar por partes/ }).waitFor(); await espera(p, 400); }
async function cancelar(p, ultima) { await p.click(ultima ? "#abrir-cancel-ultima" : "#abrir-cancel"); await p.getByRole("dialog", { name: /Cancelar la parte/ }).waitFor(); await espera(p, 150); }
const facturarBtn = p => p.getByRole("button", { name: /^(Facturar|Emitir (factura|remisión)( por \$[\d,.]+)?)$/ });   // (v10.84.103: dice lo que emite)
// (v10.84.209, cambió por diseño: con partes ligadas el botón dice lo que hace, «Ligar F-130 y F-131» o «Crear 1 folio y ligar F-130»)
const crearBtn = p => p.getByRole("button", { name: /^(Crear \d+ folios?|Ligar F-)/ });
const faltas = async p => { const l = p.getByText(/Falta para crear los folios/); return (await l.count()) ? (await l.first().locator("xpath=..").textContent()) : ""; };
const dosPartes = async (p, a = "2500", b = "2500") => { await p.getByLabel("Cantidad de la parte 1").fill(a); await p.getByLabel("Cantidad de la parte 2").fill(b); await espera(p, 150); };

// ───────────── Facturar siguiente parte
await caso("sig-01 subtotal mayor que el resto", "", async p => {
  await sig(p); await p.locator("#sp-subtotal").fill("99999"); await espera(p);
  ok("sig-01 subtotal mayor que el resto: lo dice y no deja facturar", await ve(p, /no más de \$34,140\.00/) && await facturarBtn(p).isDisabled());
});
await caso("sig-02 subtotal negativo", "", async p => {
  await sig(p); await p.locator("#sp-subtotal").fill("-5"); await espera(p);
  ok("sig-02 subtotal negativo: lo dice y no deja facturar", await ve(p, /mayor a cero/) && await facturarBtn(p).isDisabled());
});
await caso("sig-03 tres decimales", "", async p => {
  await sig(p); await p.locator("#sp-subtotal").fill("100.005"); await espera(p);
  const resumen = await p.getByText(/Se emite/).first().textContent();
  const m = /una factura por \$([\d,]+\.\d{2})/.exec(resumen || "");
  await facturarBtn(p).click(); await espera(p, 400);
  const lg = (await log(p)).split("\n").find(l => l.startsWith("sig:confirm")) || "";
  const enviado = Number((/"amount":([\d.]+)/.exec(lg) || [])[1]);
  const esperado = (Math.round(enviado * 116) / 100).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  ok("sig-03 tres decimales: el resumen dice lo que se manda", m && m[1] === esperado, `resumen $${m && m[1]} · se manda ${enviado} (=$${esperado} con IVA)`);
});
await caso("sig-04 cero piezas", "", async p => {
  await sig(p); await p.locator("#sp-subtotal").fill("10000"); await p.locator("#sp-piezas").fill("0"); await espera(p);
  ok("sig-04 parte con 0 piezas: lo dice y no deja facturar", await ve(p, /Entre 1 y 2,999/) && await facturarBtn(p).isDisabled());
});
await caso("sig-05 todas las piezas con una parte del dinero", "", async p => {
  await sig(p); await p.locator("#sp-subtotal").fill("10000"); await p.locator("#sp-piezas").fill("3000"); await espera(p);
  ok("sig-05 parte del dinero con todas las piezas: lo dice y no deja", await ve(p, /Entre 1 y 2,999/) && await facturarBtn(p).isDisabled());
});
await caso("sig-06 una sola pieza", "unapieza=1", async p => {
  await sig(p);
  ok("sig-06 una sola pieza: sólo completo", await p.locator("#sp-subtotal").isDisabled() && await ve(p, /una sola pieza/) && !(await facturarBtn(p).isDisabled()));
});
await caso("sig-07 sin candidatas", "candidatas=0", async p => {
  await sig(p); await p.getByRole("button", { name: /ya tiene factura: ligarla/ }).click(); await espera(p, 300);
  const dice = await ve(p, /no tiene facturas ni remisiones sin orden/);
  await p.getByRole("button", { name: "Mejor facturar normal" }).click(); await espera(p);
  ok("sig-07 sin candidatas: lo dice y se puede volver a facturar normal", dice && await p.getByRole("button", { name: /ya tiene factura: ligarla/ }).isVisible());
});
// v10.84.96 — si la lectura falla, no dice «no tiene facturas sin orden» (Karla emitiría otra): lo dice y ofrece «Reintentar». Vuelta 1
await caso("sig-36 la lectura falla", "candidatas=falla", async p => {
  await sig(p); await p.getByRole("button", { name: /ya tiene factura: ligarla/ }).click(); await espera(p, 400);
  const mal = await ve(p, /no tiene facturas ni remisiones sin orden/), dice = await ve(p, /No pude leer las facturas hechas sin orden/);
  ok("sig-36 si no se pudieron leer las facturas sin orden: lo dice con «Reintentar» (no que no hay)", !mal && dice && await p.getByRole("button", { name: "Reintentar" }).count() > 0, `dice que no hay=${mal} · dice que no pudo=${dice}`);
});
await caso("sig-08 candidata que no cabe", "", async p => {
  await sig(p); await p.getByRole("button", { name: /ya tiene factura: ligarla/ }).click(); await espera(p, 300);
  ok("sig-08 la factura que rebasa el resto no se puede elegir", await p.getByRole("button", { name: /F-131/ }).isDisabled());
});
await caso("sig-09 folio con cero a la izquierda", "emisor=off", async p => {
  await sig(p); await p.locator("#sp-folio").fill("F-0123"); await espera(p);
  ok("sig-09 emisor apagado, folio F-0123: no deja Y dice por qué", await facturarBtn(p).isDisabled() && await ve(p, /ceros a la izquierda/));
});
await caso("sig-10 folio de remisión en una factura", "emisor=off", async p => {
  await sig(p); await p.locator("#sp-folio").fill("RS-12"); await espera(p);
  ok("sig-10 emisor apagado, factura con RS-12: no deja Y dice por qué", await facturarBtn(p).isDisabled() && await ve(p, /factura lleva folio F- o D-/));
});
await caso("sig-18 histórica con emisor apagado", "historica=1&emisor=off", async p => {
  await sig(p);
  const ph = await p.locator("#sp-folio").getAttribute("placeholder");
  ok("sig-18 histórica con emisor apagado: pide el folio de Alpha", /D-/.test(ph || "") && /Alpha/.test(ph || ""), "placeholder=" + ph);
});
// (v10.84.90) con guarda=lento: con 150 ms, un Esc tardío (máquina cargada) llega ya terminado y el banco deja el diálogo abierto
await caso("sig-19 Esc mientras guarda", "guarda=lento", async p => {
  await sig(p); await facturarBtn(p).click(); await p.keyboard.press("Escape"); await espera(p, 500);
  ok("sig-19 Esc mientras guarda no cierra a medias", (await cuenta(p, "sig:confirm")) === 1 && (await cuenta(p, "sig:cerrado")) === 0);
});
await caso("sig-21 elegir una factura y arrepentirse", "", async p => {
  await sig(p); await p.locator("#sp-subtotal").fill("10000"); await espera(p);
  await p.getByRole("button", { name: /ya tiene factura: ligarla/ }).click(); await espera(p, 300);
  await p.getByRole("button", { name: "Mejor facturar normal" }).click(); await espera(p);
  const sinElegir = await p.locator("#sp-subtotal").inputValue();
  await p.getByRole("button", { name: /ya tiene factura: ligarla/ }).click(); await espera(p, 300);
  await p.getByRole("button", { name: /F-90/ }).click(); await espera(p);
  await p.getByRole("button", { name: "Mejor facturar normal" }).click(); await espera(p);
  ok("sig-21 arrepentirse sin elegir respeta lo tecleado; habiendo elegido, vuelve a todo lo que queda", sinElegir === "10000" && (await p.locator("#sp-subtotal").inputValue()) === "34140" && (await p.locator("#sp-piezas").inputValue()) === "3000", `sin elegir=${sinElegir} · tras elegir=${await p.locator("#sp-subtotal").inputValue()}/${await p.locator("#sp-piezas").inputValue()}`);
});
await caso("sig-20 Tab empieza en el primer control", "", async p => {
  await sig(p); await p.keyboard.press("Tab");
  const t = await p.evaluate(() => document.activeElement?.textContent?.trim());
  ok("sig-20 el primer Tab va a «Todo lo que queda»", t === "Todo lo que queda", "foco=" + t);
});
await caso("sig-11 la base responde con error", "falla=1", async p => {
  await sig(p); await facturarBtn(p).click(); await espera(p, 500);
  const alerta = p.getByRole("alert");
  ok("sig-11 error de la base: lo enseña, el modal sigue y se puede reintentar", (await alerta.count()) === 1 && /rechazó/.test(await alerta.textContent()) && await p.getByRole("dialog", { name: /Facturar siguiente parte/ }).isVisible() && !(await facturarBtn(p).isDisabled()));
});
await caso("sig-12 histórica: sólo ligar", "historica=1", async p => {
  await sig(p);
  ok("sig-12 orden histórica con emisor: la caja de ligar abierta y sin «Mejor facturar normal»", await ve(p, /viene del histórico/) && (await p.getByRole("button", { name: "Mejor facturar normal" }).count()) === 0 && await p.getByRole("button", { name: /F-90/ }).isVisible());
});
await caso("sig-13 histórica: clic fuera con una factura elegida", "historica=1", async p => {
  await sig(p); await p.getByRole("button", { name: /F-77/ }).click(); await espera(p); await p.mouse.click(8, 8); await espera(p);
  ok("sig-13 elegida una factura para ligar, el clic fuera no la tira", await p.getByRole("dialog", { name: /Facturar siguiente parte/ }).isVisible());
});
await caso("sig-14 Esc dentro de un campo / fuera", "", async p => {
  await sig(p); await p.locator("#sp-subtotal").click(); await p.keyboard.press("Escape"); await espera(p);
  const sigue = await p.getByRole("dialog", { name: /Facturar siguiente parte/ }).isVisible();
  await p.getByRole("heading", { name: /Facturar siguiente parte/ }).click(); await p.keyboard.press("Escape"); await espera(p);
  ok("sig-14 Esc dentro del campo no cierra; fuera del campo, sí", sigue && (await cuenta(p, "sig:cerrado")) === 1);
});
await caso("sig-15 doble clic en Facturar", "", async p => {
  await sig(p); await facturarBtn(p).dblclick(); await espera(p, 700);
  ok("sig-15 doble clic en Facturar manda UNA vez", (await cuenta(p, "sig:confirm")) === 1, "veces=" + await cuenta(p, "sig:confirm"));
});
await caso("sig-16 Tab y Mayús+Tab no se salen del diálogo", "", async p => {
  await sig(p);
  await p.keyboard.press("Shift+Tab"); const a = await enDialogo(p);
  for (let i = 0; i < 12; i++) await p.keyboard.press("Tab");
  const b = await enDialogo(p);
  ok("sig-16 el teclado no se sale del diálogo", a === "dlg-siguiente-parte-titulo" && b === "dlg-siguiente-parte-titulo", `Mayús+Tab→${a} · 12×Tab→${b}`);
});
await caso("sig-17 el confirm de ligar atrapa el teclado", "", async p => {
  await sig(p); await p.getByRole("button", { name: /ya tiene factura: ligarla/ }).click(); await espera(p, 300);
  await p.getByRole("button", { name: /F-90/ }).click(); await p.getByRole("button", { name: "Ligar", exact: true }).click();
  await p.getByRole("dialog", { name: /Ligar F-90/ }).waitFor();
  for (let i = 0; i < 3; i++) await p.keyboard.press("Tab");
  ok("sig-17 dentro del confirm, Tab no se va al modal de abajo", (await enDialogo(p)) === "dlg-confirm-titulo", "foco en " + await enDialogo(p));
});

// ───────────── Facturar por partes
await caso("spl-01 veinte partes", "", async p => {
  await split(p); await p.getByLabel("Número de partes").fill("20"); await espera(p, 300);
  const box = await crearBtn(p).boundingBox();
  await p.screenshot({ path: OUT + "/spl-01-veinte.png" });
  ok("spl-01 20 partes: están las 20 y «Crear» se ve sin scroll", (await p.getByLabel("Cantidad de la parte 20").count()) === 1 && box && box.y + box.height <= 768, "botón y=" + (box && Math.round(box.y)));
});
await caso("spl-02 de 20 a 2 con datos", "", async p => {
  await split(p); await p.getByLabel("Número de partes").fill("20"); await espera(p);
  await p.getByLabel("Cantidad de la parte 5").fill("10");
  await p.getByRole("button", { name: "2", exact: true }).click();
  const conf = p.getByRole("dialog", { name: /Quitar las últimas 18 partes/ }); await conf.waitFor();
  await p.getByRole("button", { name: "Quitar 18 partes" }).click(); await espera(p);
  ok("spl-02 bajar de 20 a 2 con datos pregunta y luego quita", (await p.getByLabel("Cantidad de la parte 3").count()) === 0);
});
await caso("spl-03 el resto en medio", "", async p => {
  await split(p); await p.getByRole("button", { name: "3", exact: true }).click();
  await p.getByLabel("Tipo de la parte 1").selectOption("por_facturar"); await p.getByLabel("Cantidad de la parte 1").fill("100"); await espera(p);
  ok("spl-03 «Después» en medio: lo dice", /va al final/.test(await faltas(p)), await faltas(p));
});
await caso("spl-04 dos restos", "", async p => {
  await split(p); await p.getByRole("button", { name: "3", exact: true }).click();
  await p.getByLabel("Tipo de la parte 2").selectOption("por_facturar"); await p.getByLabel("Tipo de la parte 3").selectOption("por_facturar");
  await p.getByLabel("Cantidad de la parte 1").fill("100"); await espera(p);
  ok("spl-04 dos «Después»: lo dice", /sólo puede haber una/.test(await faltas(p)), await faltas(p));
});
await caso("spl-05 todo después, sin cantidades", "", async p => {
  await split(p);
  await p.getByLabel("Tipo de la parte 1").selectOption("por_facturar"); await p.getByLabel("Tipo de la parte 2").selectOption("por_facturar"); await espera(p);
  ok("spl-05 todo «Después» aunque no haya cantidades: lo dice (no sólo «reparte las piezas»)", /al menos una parte se factura hoy/.test(await faltas(p)), (await faltas(p)) || "(sólo la pista neutra)");
});
await caso("spl-06 Corona sin saldo suficiente", "corona=1", async p => {
  await split(p); await p.getByLabel("Tipo de la parte 1").selectOption("corona_saldo"); await p.getByLabel("Cantidad de la parte 1").fill("3000"); await espera(p);
  ok("spl-06 saldo Corona que no alcanza: lo dice", /saldo Corona no alcanza por \$4,140\.00/.test(await faltas(p)) && await ve(p, /Faltan \$4,140\.00/), await faltas(p));
});
await caso("spl-07 sin Corona no hay saldo Corona", "", async p => {
  await split(p);
  ok("spl-07 cliente normal: no ofrece «Saldo Corona»", (await p.getByLabel("Tipo de la parte 1").locator("option[value=corona_saldo]").count()) === 0);
});
await caso("spl-08 ligar sin escribir el folio", "", async p => {
  await split(p); await p.getByRole("button", { name: "Ya tiene factura: ligarla" }).first().click(); await dosPartes(p);
  const f = await faltas(p);
  ok("spl-08 ligar con el folio vacío: dice que falta el folio (no que «no se lee»)", /falta (escribir )?el folio/i.test(f) && !/no se lee/.test(f), f);
});
await caso("spl-09 el mismo folio dos veces", "", async p => {
  await split(p); const l = p.getByRole("button", { name: "Ya tiene factura: ligarla" });
  await l.first().click(); await l.first().click(); await espera(p);
  await p.getByLabel("Folio de la parte 1").fill("F-12"); await p.getByLabel("Folio de la parte 2").fill("F-12"); await dosPartes(p);
  ok("spl-09 folio repetido: lo dice", /repetido/.test(await faltas(p)), await faltas(p));
});
await caso("spl-10 serie de remisión en una factura", "", async p => {
  await split(p); await p.getByRole("button", { name: "Ya tiene factura: ligarla" }).first().click();
  await p.getByLabel("Folio de la parte 1").fill("RS-5"); await dosPartes(p);
  ok("spl-10 factura con RS-: lo dice", /serie del otro tipo/.test(await faltas(p)), await faltas(p));
});
await caso("spl-11 histórica: el folio es el de Alpha", "historica=1", async p => {
  await split(p);
  const ph = await p.getByLabel("Folio de la parte 1").getAttribute("placeholder");
  ok("spl-11 orden histórica: el campo pide el folio de Alpha (D-/R-), no un F-", /D-/.test(ph || "") && !/F-/.test(ph || ""), "placeholder=" + ph);
});
await caso("spl-12 emisor apagado no truena", "emisor=off", async p => {
  await split(p); await dosPartes(p);
  ok("spl-12 emisor apagado: folios sugeridos y sin errores", (await p.getByLabel("Folio de la parte 1").inputValue()).length > 2);
});
await caso("spl-13 anticipados sin razón", "", async p => {
  await split(p); await dosPartes(p); await p.getByRole("button", { name: /Folios anticipados/ }).click();
  await p.getByRole("checkbox").check(); await espera(p);
  const antes = /por qué se anticipan/.test(await faltas(p));
  await p.locator("#split-razon-anticipo").fill("abc"); await espera(p);
  ok("spl-13 anticipados: pide la razón y con 3 letras ya no", antes && !/por qué se anticipan/.test(await faltas(p)) && !(await crearBtn(p).isDisabled()));
});
await caso("spl-14 doble clic en Crear", "folioexiste=0", async p => {
  await split(p); await dosPartes(p); await crearBtn(p).dblclick(); await espera(p, 800);
  ok("spl-14 doble clic en Crear manda UNA vez", (await cuenta(p, "split:intento")) === 1, "veces=" + await cuenta(p, "split:intento"));
});
await caso("spl-15 Esc con el plan capturado", "", async p => {
  await split(p); await dosPartes(p); await p.getByRole("button", { name: /Dividir igual entre 2/ }).click(); await espera(p);
  await p.keyboard.press("Escape"); await espera(p, 300);
  const sigue = await p.getByRole("dialog", { name: /Facturar por partes/ }).isVisible();
  const pregunta = p.getByRole("dialog", { name: /Cerrar sin crear los folios/ });
  const pregunto = (await pregunta.count()) === 1;
  await p.keyboard.press("Escape"); await espera(p, 300);
  const sigueTrasNo = (await pregunta.count()) === 0 && (await p.getByLabel("Cantidad de la parte 2").inputValue()) === "2500";
  await p.getByRole("heading", { name: /Facturar por partes/ }).click(); await p.keyboard.press("Escape"); await pregunta.waitFor();
  await p.getByRole("button", { name: "Cerrar sin crear" }).click(); await espera(p, 300);
  ok("spl-15 Esc con un plan capturado pregunta; Esc a la pregunta lo deja; «Cerrar sin crear» cierra", sigue && pregunto && sigueTrasNo && (await cuenta(p, "split:cerrado")) === 1);
});
await caso("spl-22 Esc sin nada capturado", "", async p => {
  await split(p); await p.keyboard.press("Escape"); await espera(p, 300);
  ok("spl-22 Esc con el plan vacío cierra sin preguntar", (await cuenta(p, "split:cerrado")) === 1);
});
await caso("spl-21 ligar y arrepentirse", "", async p => {
  await split(p); await p.getByRole("button", { name: "Ya tiene factura: ligarla" }).first().click(); await dosPartes(p);
  await p.getByRole("button", { name: "mejor que se asigne solo" }).click(); await espera(p);
  ok("spl-21 «mejor que se asigne solo» quita el aviso del folio y deja crear", !/folio/.test(await faltas(p)) && !(await crearBtn(p).isDisabled()), await faltas(p));
});
await caso("spl-16 monitor 1920", "", async p => {
  await split(p); await p.getByRole("button", { name: "3", exact: true }).click(); await p.getByLabel("Cantidad de la parte 1").fill("2000"); await espera(p);
  await p.screenshot({ path: OUT + "/spl-16-1920.png" });
  ok("spl-16 a 1920 se arma sin errores", true);
}, { width: 1920, height: 1080 });
await caso("spl-17 cuadrar", "", async p => {
  await split(p); await dosPartes(p, "2000", "2000");
  await p.getByRole("button", { name: /^Cuadrar/ }).first().click(); await espera(p);
  ok("spl-17 «Cuadrar» deja el plan listo para crear", !(await crearBtn(p).isDisabled()), await faltas(p));
});
await caso("spl-18 saldo a favor", "saldo=1", async p => {
  await split(p);
  ok("spl-18 con saldo a favor sale el aviso (sin raya larga)", await ve(p, /no lo descuenta/) && !(await ve(p, /—/)));
});
await caso("spl-19 Mayús+Tab no se sale", "", async p => {
  await split(p); await p.keyboard.press("Shift+Tab");
  ok("spl-19 Mayús+Tab al abrir no se va al tablero de atrás", (await enDialogo(p)) === "dlg-split-titulo", "foco en " + await enDialogo(p));
});
await caso("spl-20 la base rechaza", "falla=1&folioexiste=0", async p => {
  await split(p); await dosPartes(p); await crearBtn(p).click(); await espera(p, 500);
  ok("spl-20 si la base rechaza, el plan sigue ahí para reintentar", (await cuenta(p, "toast:error")) === 1 && await p.getByRole("dialog", { name: /Facturar por partes/ }).isVisible() && (await p.getByLabel("Cantidad de la parte 2").inputValue()) === "2500" && !(await crearBtn(p).isDisabled()));
});

// ───────────── Cancelar la parte
await caso("can-01 razón corta", "", async p => {
  await cancelar(p, false); await p.getByText("Vuelve a quedar por facturar").click(); await p.getByLabel("¿Por qué se cancela?").fill("abc");
  const b = p.getByRole("button", { name: /^Cancelar la parte/ }); const corto = await b.isDisabled();
  await p.getByLabel("¿Por qué se cancela?").fill("abcde");
  ok("can-01 razón de menos de 5: no deja; con 5, sí", corto && !(await b.isDisabled()));
});
await caso("can-02 la base rechaza", "falla=1", async p => {
  await cancelar(p, false); await p.getByText("Vuelve a quedar por facturar").click(); await p.getByLabel("¿Por qué se cancela?").fill("se facturó mal");
  await p.getByRole("button", { name: /^Cancelar la parte/ }).click(); await espera(p, 500);
  ok("can-02 error de la base: lo enseña y se puede reintentar", (await p.getByRole("alert").count()) === 1 && !(await p.getByRole("button", { name: /^Cancelar la parte/ }).isDisabled()));
});
await caso("can-03 no es la última", "", async p => {
  await cancelar(p, false); await p.getByText("Se da por perdido").click(); await p.getByLabel("¿Por qué se cancela?").fill("se facturó mal");
  ok("can-03 parte que no es la última + perder: el botón NO dice que cancela la orden", (await p.getByRole("button", { name: "Cancelar la parte", exact: true }).count()) === 1);
});
await caso("can-04 Esc al abrir", "", async p => {
  await cancelar(p, true); await p.keyboard.press("Escape"); await espera(p);
  ok("can-04 Esc al abrir cierra", (await cuenta(p, "cancel:cerrado")) === 1);
});
await caso("can-06 doble clic en cancelar", "", async p => {
  await cancelar(p, false); await p.getByText("Vuelve a quedar por facturar").click(); await p.getByLabel("¿Por qué se cancela?").fill("se facturó mal");
  await p.getByRole("button", { name: /^Cancelar la parte/ }).dblclick(); await espera(p, 700);
  ok("can-06 doble clic en «Cancelar la parte» manda UNA vez", (await cuenta(p, "cancel:confirm")) === 1, "veces=" + await cuenta(p, "cancel:confirm"));
});
await caso("can-07 radio elegido + Mayús+Tab", "", async p => {
  await cancelar(p, true); await p.getByText("Se da por perdido").click();
  for (let i = 0; i < 2; i++) await p.keyboard.press("Shift+Tab");
  ok("can-07 con un radio elegido, Mayús+Tab no se sale", (await enDialogo(p)) === "dlg-cancelar-parte-titulo", "foco en " + await enDialogo(p));
});
await caso("can-05 Mayús+Tab no se sale", "", async p => {
  await cancelar(p, true); for (let i = 0; i < 3; i++) await p.keyboard.press("Shift+Tab");
  ok("can-05 el teclado no se sale del diálogo", (await enDialogo(p)) === "dlg-cancelar-parte-titulo", "foco en " + await enDialogo(p));
});

// ───────────── v10.84.66 — EL CENTAVO DEL CFDI AL LIGAR (RESTAURANTES HAKUNA, 7-oct). F-130 y F-131 se hicieron por adelantado con el
// dinero de la orden ($15,748.57 y $11,811.43 sin IVA), pero el CFDI calcula precio unitario (6 decimales) × cantidad: 20,000 ×
// 0.787429 = $15,748.58 y 15,000 × 0.787429 = $11,811.44. Ligar no cerraba: la siguiente parte tomaba «total ÷ 1.16» (un centavo de
// más) y la última ya no cabía; en el plan las dos sumaban $27,560.02 y las partes ligadas no se mueven. Karla terminó con folios
// nuevos (F-144/F-145) y el trabajo cobrándose dos veces. La base ya toleraba 2 centavos por parte ligada; la pantalla no.
const sigConfirm = async p => { const lg = (await log(p)).split("\n").find(l => l.startsWith("sig:confirm")) || ""; try { return JSON.parse(lg.replace(/^sig:confirm /, "")); } catch { return null; } };
const splitIntento = async p => { const lg = (await log(p)).split("\n").find(l => l.startsWith("split:intento")) || ""; try { return JSON.parse(lg.replace(/^split:intento /, "")); } catch { return null; } };
const ligarCon = async (p, folio) => { await p.getByRole("button", { name: /ya tiene factura: ligarla/ }).click(); await espera(p, 300); await p.getByRole("button", { name: new RegExp(folio) }).click(); await espera(p); };
// Con una factura elegida para ligar, el botón principal dice «Ligar» (no «Facturar»).
const accionBtn = p => p.getByRole("button", { name: /^(Facturar|Ligar|Emitir (factura|remisión)( por \$[\d,.]+)?)$/ });
const confirmarLigar = async (p, folio) => { await accionBtn(p).click(); await espera(p, 300); await p.getByRole("button", { name: new RegExp("^Ligar " + folio) }).click(); await espera(p, 450); };

// v10.84.103 — la critique del 13-oct: «dice “Se emite una remisión por $14,000.00” pero el botón sólo dice “Facturar”». Vuelta 1: antes.
await caso("sig-37 el botón dice lo que emite", "", async p => {
  await sig(p);
  const nombre = ((await facturarBtn(p).first().innerText().catch(() => "")) || "").replace(/\s+/g, " ").trim();
  ok("sig-37 el botón de «Facturar siguiente parte» dice lo que emite y por cuánto («Emitir factura por $…» o «Emitir remisión por $…»)", /^Emitir (factura|remisión) por \$[\d,.]+$/.test(nombre), `«${nombre}»`);
});
// v10.84.103, vuelta 3 — con un subtotal que no sirve (0, o más de lo que queda) el botón y el resumen no prometen una cifra que no se va a emitir
// (con 0 decían «Emitir factura por $0.00»; con de más, «Quedarán $-65,859.00 sin IVA por facturar»)
await caso("sig-38 un subtotal que no sirve no promete cifra", "", async p => {
  await sig(p);
  const leer = async () => ({ boton: ((await facturarBtn(p).first().innerText().catch(() => "")) || "").replace(/\s+/g, " ").trim(),
    apagado: await facturarBtn(p).first().isDisabled().catch(() => null), resumen: ((await p.getByText(/Se emite|subtotal que sirva/).first().innerText().catch(() => "")) || "").replace(/\s+/g, " ") });
  await p.locator("#sp-subtotal").fill("0"); await espera(p); const cero = await leer();
  await p.locator("#sp-subtotal").fill("99999"); await espera(p); const mucho = await leer();
  await p.locator("#sp-subtotal").fill("10000"); await espera(p); const bien = await leer();
  const sinCifra = x => /^Emitir (factura|remisión)$/.test(x.boton) && x.apagado === true && !/\$-|\$0\.00/.test(x.resumen);
  ok("sig-38 con 0 o de más, ni el botón ni el resumen prometen una cifra; con uno que sirve, sí", sinCifra(cero) && sinCifra(mucho) && /^Emitir factura por \$11,600\.00$/.test(bien.boton) && bien.apagado === false,
    `con 0: «${cero.boton}» / «${cero.resumen.slice(0, 90)}» · con de más: «${mucho.boton}» / «${mucho.resumen.slice(0, 110)}» · con 10,000: «${bien.boton}»`);
});
await caso("sig-30 ligar F-130 con el dinero de la orden", "hakuna=1", async p => {
  await sig(p); await ligarCon(p, "F-130");
  const sub = await p.locator("#sp-subtotal").inputValue(); const pz = await p.locator("#sp-piezas").inputValue();
  await confirmarLigar(p, "F-130");
  const c = await sigConfirm(p);
  ok("sig-30 ligar F-130 (su CFDI dice $15,748.58 por el redondeo): la parte lleva $15,748.57, lo de la orden por sus 20,000 piezas",
    sub === "15748.57" && pz === "20000" && c?.amount === 15748.57 && c?.qty === 20000 && c?.folio === "F-130" && c?.allowLink === true, `subtotal ${sub} · piezas ${pz} · manda ${JSON.stringify(c)}`);
});
await caso("sig-31 la última ligada cierra el resto", "hakuna=resto", async p => {
  await sig(p); await ligarCon(p, "F-131");
  const sub = await p.locator("#sp-subtotal").inputValue();
  const habil = await accionBtn(p).isEnabled();
  if (habil) await confirmarLigar(p, "F-131");
  const c = await sigConfirm(p);
  ok("sig-31 ligar F-131 (su CFDI dice $11,811.44) cuando quedan $11,811.43: cierra el resto con todo lo que queda",
    sub === "11811.43" && habil && c?.amount === 11811.43 && c?.qty === 15000 && c?.folio === "F-131", `subtotal ${sub} · Facturar ${habil ? "habilitado" : "apagado"} · manda ${JSON.stringify(c)}`);
});
await caso("sig-32 el resto que dejó la forma vieja", "hakuna=restoviejo", async p => {
  await sig(p); await ligarCon(p, "F-131");
  const sub = await p.locator("#sp-subtotal").inputValue();
  const habil = await accionBtn(p).isEnabled();
  if (habil) await confirmarLigar(p, "F-131");
  const c = await sigConfirm(p);
  ok("sig-32 con $11,811.42 por facturar (F-130 ligada a la manera vieja), F-131 también cierra: son 2 centavos de redondeo",
    sub === "11811.42" && habil && c?.amount === 11811.42 && c?.qty === 15000, `subtotal ${sub} · Facturar ${habil ? "habilitado" : "apagado"} · manda ${JSON.stringify(c)}`);
});
await caso("sig-33 un anticipo de otro importe no se toca", "", async p => {
  await sig(p); await ligarCon(p, "F-90");
  const sub = await p.locator("#sp-subtotal").inputValue();
  ok("sig-33 ligar F-90 (un anticipo, sin piezas en su CFDI): la parte lleva lo de su factura, como siempre", Number(sub) === 5937.5, `subtotal ${sub}`);
});
const dosLigadas = async (p, a, b) => {
  const l = p.getByRole("button", { name: "Ya tiene factura: ligarla" });
  await l.first().click(); await l.first().click(); await espera(p);
  await p.getByLabel("Folio de la parte 1").fill("F-130"); await p.getByLabel("Folio de la parte 2").fill("F-131");
  await dosPartes(p, "20000", "15000");
  if (a) { await p.getByLabel("Subtotal sin IVA de la parte 1").fill(a); await p.getByLabel("Subtotal sin IVA de la parte 2").fill(b); await espera(p, 200); }
};
await caso("spl-30 el plan con las dos ligadas y el centavo de cada CFDI", "hakuna=1", async p => {
  await split(p); await dosLigadas(p, "15748.58", "11811.44");
  const habil = await crearBtn(p).isEnabled().catch(() => false);
  const dice = await ve(p, /redondeo/i);
  if (habil) { await crearBtn(p).click(); await espera(p, 400); }
  const it = await splitIntento(p);
  const montos = (it?.payload || []).map(x => x.amount).join(" + ");
  ok("spl-30 F-130 y F-131 ligadas con lo de su CFDI ($27,560.02): dice que es el redondeo, deja crear y manda lo de la orden ($27,560.00)",
    habil && dice && montos === "15748.57 + 11811.43" && it?.opts?.allowLink === true && (it?.payload || []).map(x => x.folio).join(",") === "F-130,F-131",
    `Crear ${habil ? "habilitado" : "apagado"} · dice el redondeo ${dice} · manda ${montos} · faltas «${(await faltas(p)).slice(0, 160)}»`);
});
await caso("spl-31 tres centavos ya no son redondeo", "hakuna=1", async p => {
  await split(p); await dosLigadas(p, "15748.59", "11811.44");
  ok("spl-31 las ligadas $0.03 arriba de la orden: no deja crear (más de un centavo por factura no es redondeo)", !(await crearBtn(p).isEnabled().catch(() => false)), await faltas(p));
});
await caso("spl-32 sin ligar no se ajusta solo", "hakuna=1", async p => {
  await split(p); await dosPartes(p, "20000", "15000");
  await p.getByLabel("Subtotal sin IVA de la parte 1").fill("15748.58"); await p.getByLabel("Subtotal sin IVA de la parte 2").fill("11811.44"); await espera(p, 200);
  ok("spl-32 dos facturas NUEVAS $0.02 arriba: no deja crear (ahí no hay CFDI que respetar; se cuadra a mano)", !(await crearBtn(p).isEnabled().catch(() => false)), await faltas(p));
});
await caso("spl-33 ligadas con lo de la orden, como siempre", "hakuna=1", async p => {
  await split(p); await dosLigadas(p, "", "");
  const habil = await crearBtn(p).isEnabled().catch(() => false);
  if (habil) { await crearBtn(p).click(); await espera(p, 400); }
  const it = await splitIntento(p);
  ok("spl-33 ligadas por piezas (el dinero sale de la orden): crea y manda $15,748.57 + $11,811.43", habil && (it?.payload || []).map(x => x.amount).join(" + ") === "15748.57 + 11811.43",
    `Crear ${habil ? "habilitado" : "apagado"} · manda ${JSON.stringify(it?.payload)}`);
});

// ── segunda vuelta (por donde no se diseñó) ──
await caso("spl-34 el redondeo hacia abajo", "hakuna=1", async p => {
  await split(p); await dosLigadas(p, "15748.56", "11811.42");
  const habil = await crearBtn(p).isEnabled().catch(() => false);
  const dice = await ve(p, /menos que la orden/);
  if (habil) { await crearBtn(p).click(); await espera(p, 400); }
  const montos = ((await splitIntento(p))?.payload || []).map(x => x.amount).join(" + ");
  ok("spl-34 las ligadas $0.02 ABAJO de la orden: dice «menos», deja crear y manda lo de la orden", habil && dice && montos === "15748.57 + 11811.43", `Crear ${habil} · «menos» ${dice} · manda ${montos}`);
});
const tresLigadas = async (p, a, b, c) => {
  await p.getByLabel("Número de partes").fill("3"); await espera(p, 250);
  const l = p.getByRole("button", { name: "Ya tiene factura: ligarla" });
  await l.first().click(); await l.first().click(); await l.first().click(); await espera(p);
  for (const [i, f] of [[1, "F-130"], [2, "F-131"], [3, "F-132"]]) await p.getByLabel("Folio de la parte " + i).fill(f);
  for (const [i, q] of [[1, "10000"], [2, "10000"], [3, "15000"]]) await p.getByLabel("Cantidad de la parte " + i).fill(q);
  await espera(p, 150);
  for (const [i, v] of [[1, a], [2, b], [3, c]]) await p.getByLabel("Subtotal sin IVA de la parte " + i).fill(v);
  await espera(p, 200);
};
await caso("spl-35 tres ligadas, tres centavos", "hakuna=1", async p => {
  await split(p); await tresLigadas(p, "7874.30", "7874.30", "11811.43");
  const habil = await crearBtn(p).isEnabled().catch(() => false);
  if (habil) { await crearBtn(p).click(); await espera(p, 400); }
  const pay = (await splitIntento(p))?.payload || [];
  const suma = Math.round(pay.reduce((t, x) => t + x.amount, 0) * 100) / 100;
  const movidas = pay.filter((x, i) => Math.round(x.amount * 100) !== Math.round(Number(["7874.30", "7874.30", "11811.43"][i]) * 100)).length;
  ok("spl-35 tres ligadas $0.03 arriba (un centavo cada una): deja crear, suma lo de la orden y cada una se movió a lo más un centavo",
    habil && suma === 27560 && movidas <= 3 && pay.every((x, i) => Math.abs(Math.round(x.amount * 100) - Math.round(Number(["7874.30", "7874.30", "11811.43"][i]) * 100)) <= 1),
    `Crear ${habil} · manda ${pay.map(x => x.amount).join(" + ")} = ${suma}`);
});
await caso("spl-36 tres ligadas, cuatro centavos", "hakuna=1", async p => {
  await split(p); await tresLigadas(p, "7874.31", "7874.30", "11811.43");
  ok("spl-36 tres ligadas $0.04 arriba: más de un centavo por factura no es redondeo, no deja crear", !(await crearBtn(p).isEnabled().catch(() => false)), await faltas(p));
});
await caso("spl-37 una ligada y una libre", "hakuna=1", async p => {
  await split(p);
  await p.getByRole("button", { name: "Ya tiene factura: ligarla" }).first().click(); await espera(p);
  await p.getByLabel("Folio de la parte 1").fill("F-130");
  await dosPartes(p, "20000", "15000");
  await p.getByLabel("Subtotal sin IVA de la parte 1").fill("15748.58"); await p.getByLabel("Subtotal sin IVA de la parte 2").fill("11811.44"); await espera(p, 200);
  const habil = await crearBtn(p).isEnabled().catch(() => false);
  const cuadrar = await ve(p, /Que lo arregle el sistema/);
  ok("spl-37 con una parte libre no se ajusta solo: la libre se cuadra («Cuadrar» a la vista)", !habil && cuadrar, `Crear ${habil} · Cuadrar ${cuadrar}`);
});
await caso("sig-34 piezas en el CFDI pero otro precio", "hakuna=1", async p => {
  await sig(p); await ligarCon(p, "F-133");
  const sub = await p.locator("#sp-subtotal").inputValue();
  ok("sig-34 F-133 (20,000 piezas por $9,999.99: otro precio, no redondeo) lleva lo de su factura ($8,620.68), no lo de la orden", Number(sub) === 8620.68, `subtotal ${sub}`);
});
await caso("sig-35 doble clic al confirmar el ligado", "hakuna=1", async p => {
  await sig(p); await ligarCon(p, "F-130");
  await accionBtn(p).click(); await espera(p, 300);
  await p.getByRole("button", { name: /^Ligar F-130/ }).dblclick().catch(() => {}); await espera(p, 600);
  ok("sig-35 doble clic en «Ligar F-130»: se manda una vez", (await cuenta(p, "sig:confirm")) === 1, `confirmaciones ${await cuenta(p, "sig:confirm")}`);
});
await caso("spl-38 la nota del redondeo cabe a 1366", "hakuna=1", async p => {
  await split(p); await dosLigadas(p, "15748.58", "11811.44");
  const nota = p.getByText(/redondeo de su CFDI/).first();
  const r = await nota.evaluate(el => { const q = el.getBoundingClientRect(); return { izq: Math.round(q.left), der: Math.round(q.right), vista: innerWidth, alto: Math.round(q.height) }; }).catch(() => null);
  await p.screenshot({ path: OUT + "/spl-38-nota-redondeo.png" }).catch(() => {});
  ok("spl-38 a 1366 la nota del redondeo se lee completa, dentro de la pantalla", !!r && r.izq >= 0 && r.der <= r.vista && r.alto < 120, JSON.stringify(r));
});

// ───────────── v10.84.89 — «Facturar por partes» ANTES de Salidas (Karla: F-90 de P-0544 y F-140 de P-0631, anticipos hechos sin
// orden: se liga el anticipo como la primera parte y el resto queda por facturar; la base ya lo aceptaba pre-asignado, la pantalla
// sólo abría en Salidas). Vuelta 1: escritas ANTES del cambio, contra v10.84.88.
await caso("spl-40 antes de Salidas: anticipados a fuerza", "etapa=in_production", async p => {
  await split(p);
  const cb = p.getByRole("checkbox");
  const visible = await cb.count() > 0 && await cb.first().isVisible();
  const marcado = visible && await cb.first().isChecked();
  const fijo = visible && await cb.first().isDisabled();
  const dice = await ve(p, /todavía no llega a Salidas/);
  ok("spl-40 antes de Salidas la ventana sale ya en folios anticipados (sin poder quitarlo) y dice por qué", visible && marcado && fijo && dice, `visible ${visible} · marcado ${marcado} · fijo ${fijo} · dice ${dice}`);
});
await caso("spl-41 antes de Salidas: ligar el anticipo y el resto después", "etapa=in_production&folioexiste=0", async p => {
  await split(p);
  await p.getByRole("button", { name: "Ya tiene factura: ligarla" }).first().click(); await espera(p);
  await p.getByLabel("Folio de la parte 1").fill("F-90");
  await p.getByLabel("Cantidad de la parte 1").fill("2000"); await espera(p, 150);
  await p.getByRole("button", { name: /El resto, después/ }).click(); await espera(p, 300);
  const faltaRazon = /por qué se anticipan/.test(await faltas(p));
  await p.locator("#split-razon-anticipo").fill("Anticipo del 50% ya facturado en F-90"); await espera(p);
  await crearBtn(p).click(); await espera(p, 500);
  const lg = (await log(p)).split("\n").find(l => l.startsWith("split:intento")) || "";
  const j = lg ? JSON.parse(lg.slice("split:intento ".length)) : null;
  const pl = j?.payload || [];
  ok("spl-41 antes de Salidas: F-90 ligada como primera parte (anticipada, con su razón) y el resto por facturar",
    faltaRazon && pl.length === 2 && pl[0].folio === "F-90" && pl[0].pre_assigned === true && /Anticipo/.test(pl[0].reason || "")
    && pl[1].doc_type === "por_facturar" && pl[1].pre_assigned === false && j?.opts?.allowLink === true,
    `pide razón ${faltaRazon} · ${JSON.stringify(pl).slice(0, 220)} · ${JSON.stringify(j?.opts)}`);
});
await caso("spl-42 en Salidas sigue igual", "", async p => {
  await split(p);
  const enlace = await p.getByRole("button", { name: /Folios anticipados/ }).count();
  ok("spl-42 en Salidas los folios anticipados siguen detrás de su enlace y sin marcar", enlace === 1 && await p.getByRole("checkbox").count() === 0);
});

// ───────────── vuelta 2: por donde no se diseñó
await caso("spl-43 antes de Salidas: Esc sin tocar nada", "etapa=in_production", async p => {
  await split(p); await p.keyboard.press("Escape"); await espera(p, 300);
  ok("spl-43 antes de Salidas, Esc sin haber capturado nada cierra sin preguntar (lo anticipado viene puesto, no es captura)", (await cuenta(p, "split:cerrado")) === 1);
});
await caso("spl-44 la tercera salida de la pregunta", "", async p => {
  await p.click("#abrir-conf-extra"); await espera(p, 300);
  const extra = p.getByRole("button", { name: "Facturar por partes y ligar F-90" });
  const hay = await extra.count() === 1;
  await extra.dblclick().catch(() => {}); await espera(p, 400);
  const veces = await cuenta(p, "conf:extra");
  await p.click("#abrir-conf-extra"); await espera(p, 300); await p.keyboard.press("Escape"); await espera(p, 300);
  ok("spl-44 la pregunta de anticipos ofrece «Facturar por partes y ligar F-90»: un clic (aunque sea doble) lo hace una vez, y Esc no lo hace",
    hay && veces === 1 && (await cuenta(p, "conf:extra")) === 1 && (await cuenta(p, "conf:asignar")) === 0, `hay ${hay} · veces ${veces}`);
});
await caso("spl-45 antes de Salidas a 1366: se lee la razón", "etapa=in_production", async p => {
  await split(p);
  const r = await p.locator("#split-razon-anticipo").boundingBox().catch(() => null);
  ok("spl-45 antes de Salidas, la razón (obligatoria) está a la vista sin buscarla detrás de un enlace", !!r && await p.locator("#split-razon-anticipo").isVisible());
});

// ───────────── v10.84.209 — «Facturar por partes» llega llena cuando se pidió ligar (P-0908 de BRANDING, 15-dic)
// «Ligar F-386 y F-420» (de «Asignar folio y entregar») y «Facturar por partes y ligar F-…» abrían la ventana VACÍA. Con «Ya tiene factura: ligarla»
// y las piezas, el importe salía de las piezas a $0.27 ($4,713.12 y $686.88): el semáforo en verde y la base lo rechaza («no coincide»), hasta el
// último paso; y con todas ligadas el botón decía «Crear 2 folios» sin crear ninguno. Lo que DEBE pasar (Marcelo, 15-dic): llega con una parte por
// factura, ligada, con su importe y las piezas en proporción; el importe de una parte ligada sale de su factura (no de las piezas) o la ventana lo
// frena con la cifra de la factura; y el botón dice lo que hace. Vuelta 1: escritas contra el código de antes (la 208).
async function splitDe(p, cual) { await p.click("#abrir-split-" + cual); await p.getByRole("dialog", { name: /Facturar por partes/ }).waitFor(); await espera(p, 600); }
const dlgSplit = p => p.getByRole("dialog", { name: /Facturar por partes/ });
const partesVistas = p => p.evaluate(() => { const d = document.querySelector('[role="dialog"][aria-labelledby="dlg-split-titulo"]'); if (!d) return null;
  const v = sel => { const e = d.querySelector(sel); return e ? e.value : null; };
  const n = d.querySelectorAll('[aria-label^="Cantidad de la parte "]').length;
  return Array.from({ length: n }, (_, k) => { const i = k + 1;
    return { qty: v(`[aria-label="Cantidad de la parte ${i}"]`), sub: v(`[aria-label="Subtotal sin IVA de la parte ${i}"]`), tipo: v(`[aria-label="Tipo de la parte ${i}"]`), folio: v(`[aria-label="Folio de la parte ${i}"]`) }; }); });
const botonFinal = p => dlgSplit(p).getByRole("button").last();   // el de crear o ligar: el último del pie («Volver» va antes)
const textoBoton = async p => ((await botonFinal(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ").trim();
const mandado = it => (it?.payload || []).map(x => [x.qty, x.amount, x.doc_type, x.folio || "-", x.pre_assigned ? "anticipada" : "entrega"].join("·")).join(" + ");
await caso("lig-01 P-0908: llega con F-386 y F-420 ligadas", "folioexiste=0", async p => {
  await splitDe(p, "ligar");
  const ps = await partesVistas(p), boton = await textoBoton(p), habil = await botonFinal(p).isEnabled().catch(() => false);
  const esperado = [{ qty: "17456", sub: "4713", tipo: "factura", folio: "F-386" }, { qty: "2544", sub: "687", tipo: "factura", folio: "F-420" }];
  if (habil) { await botonFinal(p).click(); await espera(p, 500); }
  const it = await splitIntento(p);
  ok("lig-01 «Ligar F-386 y F-420» llega con dos partes ligadas: F-386 (17,456 pzas, $4,713.00) y F-420 (2,544 pzas, $687.00); el botón dice «Ligar F-386 y F-420» y manda eso, ligando",
    JSON.stringify(ps) === JSON.stringify(esperado) && /^Ligar F-386 y F-420/.test(boton) && habil && mandado(it) === "17456·4713·factura·F-386·entrega + 2544·687·factura·F-420·entrega" && it?.opts?.allowLink === true,
    `partes ${JSON.stringify(ps)} · botón «${boton}» ${habil ? "prendido" : "apagado"} · manda ${mandado(it)} · ${JSON.stringify(it?.opts)}`);
});
await caso("lig-02 con un solo anticipo: la parte 1 y el resto después", "folioexiste=0", async p => {
  await splitDe(p, "ligar1");
  const ps = await partesVistas(p), boton = await textoBoton(p), habil = await botonFinal(p).isEnabled().catch(() => false);
  const esperado = [{ qty: "522", sub: "5937.5", tipo: "factura", folio: "F-90" }, { qty: "4478", sub: "50962.5", tipo: "por_facturar", folio: null }];
  if (habil) { await botonFinal(p).click(); await espera(p, 500); }
  const it = await splitIntento(p);
  ok("lig-02 «Facturar por partes y ligar F-90» llega con F-90 en la parte 1 ($5,937.50, 522 pzas) y lo demás en «Después (el resto)» ($50,962.50, 4,478 pzas); el botón dice que liga F-90",
    JSON.stringify(ps) === JSON.stringify(esperado) && /^Ligar F-90/.test(boton) && habil && mandado(it) === "522·5937.5·factura·F-90·entrega + 4478·50962.5·por_facturar·-·entrega" && it?.opts?.allowLink === true,
    `partes ${JSON.stringify(ps)} · botón «${boton}» ${habil ? "prendido" : "apagado"} · manda ${mandado(it)}`);
});
await caso("lig-03 ligar a mano: primero el folio, luego las piezas", "folioexiste=0", async p => {
  await splitDe(p, "cands");
  await p.getByRole("button", { name: "Ya tiene factura: ligarla" }).first().click(); await espera(p);
  await p.getByLabel("Folio de la parte 1").fill("F-386"); await espera(p, 250);
  await p.getByLabel("Cantidad de la parte 1").fill("17456"); await espera(p, 250);
  const sub = await p.getByLabel("Subtotal sin IVA de la parte 1").inputValue();
  ok("lig-03 «Ya tiene factura: ligarla», F-386 y luego 17,456 pzas: la parte lleva $4,713.00, lo de F-386 (no $4,713.12, las piezas a $0.27)", Number(sub) === 4713, `subtotal ${sub}`);
});
await caso("lig-04 ligar a mano: primero las piezas, luego el folio", "folioexiste=0", async p => {
  await splitDe(p, "cands");
  await p.getByRole("button", { name: "Ya tiene factura: ligarla" }).first().click(); await espera(p);
  await p.getByLabel("Cantidad de la parte 1").fill("17456"); await espera(p, 250);
  await p.getByLabel("Folio de la parte 1").fill("F-386"); await espera(p, 250);
  const sub = await p.getByLabel("Subtotal sin IVA de la parte 1").inputValue();
  ok("lig-04 17,456 pzas y luego F-386: el importe se corrige a $4,713.00, lo de F-386", Number(sub) === 4713, `subtotal ${sub}`);
});
await caso("lig-05 un importe que no es el de su factura frena antes de crear", "folioexiste=0", async p => {
  await splitDe(p, "cands");
  await p.getByRole("button", { name: "Ya tiene factura: ligarla" }).first().click(); await espera(p);
  await p.getByLabel("Folio de la parte 1").fill("F-386"); await espera(p, 200);
  await p.getByLabel("Cantidad de la parte 1").fill("17456"); await p.getByLabel("Cantidad de la parte 2").fill("2544"); await espera(p, 200);
  await p.getByLabel("Subtotal sin IVA de la parte 1").fill("4713.12"); await p.getByLabel("Subtotal sin IVA de la parte 2").fill("686.88"); await espera(p, 300);
  const habil = await botonFinal(p).isEnabled().catch(() => false), f = await faltas(p);
  ok("lig-05 F-386 ligada con $4,713.12 escrito a mano (suma $5,400 en verde): no deja crear y dice la cifra de F-386 ($5,467.08 con IVA, $4,713.00 sin IVA)",
    !habil && /F-386/.test(f) && /5,467\.08/.test(f), `botón ${habil ? "PRENDIDO" : "apagado"} · «${f.replace(/\s+/g, " ").slice(0, 220)}»`);
});
await caso("lig-06 una nueva y una ligada: el botón dice las dos cosas", "folioexiste=0", async p => {
  await splitDe(p, "cands");
  await p.getByRole("button", { name: "Ya tiene factura: ligarla" }).first().click(); await espera(p);
  await p.getByLabel("Folio de la parte 1").fill("F-386"); await espera(p, 200);
  await p.getByLabel("Cantidad de la parte 1").fill("17456"); await p.getByLabel("Cantidad de la parte 2").fill("2544"); await espera(p, 200);
  await p.getByLabel("Subtotal sin IVA de la parte 2").fill("687"); await espera(p, 300);
  const boton = await textoBoton(p);
  ok("lig-06 la parte 1 liga F-386 y la 2 es nueva: el botón dice «Crear 1 folio y ligar F-386» (no «Crear 2 folios»)", /^Crear 1 folio y ligar F-386/.test(boton), `«${boton}»`);
});
await caso("lig-07 Esc sin tocar lo que llegó lleno", "folioexiste=0", async p => {
  await splitDe(p, "ligar"); await p.keyboard.press("Escape"); await espera(p, 300);
  ok("lig-07 lo que llegó lleno no es captura de Karla: Esc sin tocar nada cierra sin preguntar", (await cuenta(p, "split:cerrado")) === 1 && (await p.getByRole("dialog", { name: /Cerrar sin crear/ }).count()) === 0);
});
await caso("lig-08 antes de Salidas llega anticipada y con su porqué", "folioexiste=0&etapa=in_production", async p => {
  await splitDe(p, "ligar");
  const razon = await p.locator("#split-razon-anticipo").inputValue().catch(() => ""), habil = await botonFinal(p).isEnabled().catch(() => false);
  if (habil) { await botonFinal(p).click(); await espera(p, 500); }
  const it = await splitIntento(p);
  ok("lig-08 P-0908 antes de Salidas: llega con las dos ligadas, anticipadas y con el porqué escrito (que ya estaban facturadas), y deja ligarlas",
    razon.trim().length >= 3 && /F-386/.test(razon) && habil && mandado(it) === "17456·4713·factura·F-386·anticipada + 2544·687·factura·F-420·anticipada",
    `porqué «${razon}» · botón ${habil ? "prendido" : "apagado"} · manda ${mandado(it)}`);
});

// ── v10.84.209, vuelta 2: por donde no se diseñó
await caso("lig-09 doble clic en «Ligar F-386 y F-420»", "folioexiste=0", async p => {
  await splitDe(p, "ligar"); await botonFinal(p).dblclick().catch(() => {}); await espera(p, 800);
  ok("lig-09 doble clic en «Ligar F-386 y F-420»: se manda UNA vez", (await cuenta(p, "split:intento")) === 1, "veces=" + await cuenta(p, "split:intento"));
});
await caso("lig-10 la base rechaza: lo lleno sigue ahí", "folioexiste=0&falla=1", async p => {
  await splitDe(p, "ligar"); await botonFinal(p).click(); await espera(p, 600);
  const ps = await partesVistas(p), sigue = await dlgSplit(p).isVisible().catch(() => false);
  ok("lig-10 si la base rechaza, la ventana sigue con F-386 y F-420 tal cual, para reintentar", sigue && (await cuenta(p, "toast:error")) === 1 && JSON.stringify(ps) === JSON.stringify([{ qty: "17456", sub: "4713", tipo: "factura", folio: "F-386" }, { qty: "2544", sub: "687", tipo: "factura", folio: "F-420" }]),
    `sigue ${sigue} · ${JSON.stringify(ps)}`);
});
await caso("lig-11 sin la lectura de las sin orden, lo dice en la parte ligada", "folioexiste=0&candidatas=falla", async p => {
  await splitDe(p, "cands");
  await p.getByRole("button", { name: "Ya tiene factura: ligarla" }).first().click(); await espera(p);
  await p.getByLabel("Folio de la parte 1").fill("F-386"); await espera(p, 300);
  const t = ((await dlgSplit(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  ok("lig-11 si no se pudieron leer las facturas sin orden: la parte ligada dice que no se pudo leer su importe (no «no está», que sería falso)", /No se pudo leer su importe/.test(t) && !/No está entre sus facturas sin orden/.test(t), `«${(t.match(/No (se pudo|está)[^.·]*/) || [""])[0]}»`);
});
await caso("lig-12 lo lleno no depende de la lectura", "folioexiste=0&candidatas=falla", async p => {
  await splitDe(p, "ligar");
  const ps = await partesVistas(p), habil = await botonFinal(p).isEnabled().catch(() => false);
  ok("lig-12 con la lectura caída, «Ligar F-386 y F-420» igual llega llena (trae las facturas de la puerta) y deja ligarlas", habil && ps?.[0]?.sub === "4713" && ps?.[1]?.sub === "687", `botón ${habil} · ${JSON.stringify(ps)}`);
});
await caso("lig-13 mover las piezas no mueve el importe de una ligada", "folioexiste=0", async p => {
  await splitDe(p, "ligar");
  await p.getByLabel("Cantidad de la parte 1").fill("17000"); await p.getByLabel("Cantidad de la parte 2").fill("3000"); await espera(p, 300);
  const ps = await partesVistas(p), habil = await botonFinal(p).isEnabled().catch(() => false);
  ok("lig-13 con 17,000 y 3,000 piezas: F-386 sigue en $4,713.00 y F-420 en $687.00 (lo de su factura) y deja ligarlas", ps[0].sub === "4713" && ps[1].sub === "687" && habil, `${JSON.stringify(ps)} · botón ${habil}`);
});
await caso("lig-14 otro folio que no está: el importe vuelve a las piezas y lo dice", "folioexiste=0", async p => {
  await splitDe(p, "ligar");
  await p.getByLabel("Folio de la parte 2").fill("F-999"); await espera(p, 300);
  const ps = await partesVistas(p), t = ((await dlgSplit(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  ok("lig-14 la parte 2 cambia a F-999 (no es de este cliente): su importe vuelve a salir de las piezas ($686.88) y dice que no está entre sus facturas sin orden",
    ps[1].sub === "686.88" && /No está entre sus facturas sin orden/.test(t), `${JSON.stringify(ps[1])}`);
});
await caso("lig-15 otro importe a mano en lo lleno: frena y Esc pregunta", "folioexiste=0", async p => {
  await splitDe(p, "ligar");
  await p.getByLabel("Subtotal sin IVA de la parte 2").fill("690"); await espera(p, 300);
  const habil = await botonFinal(p).isEnabled().catch(() => false), f = await faltas(p);
  await p.locator("#dlg-split-titulo").click(); await p.keyboard.press("Escape"); await espera(p, 300);
  const pregunta = await p.getByRole("dialog", { name: /Cerrar sin crear/ }).count();
  ok("lig-15 F-420 con $690.00 escrito a mano: no deja ligar, dice la cifra de F-420 ($796.92), y Esc ya pregunta (es captura de Karla)", !habil && /F-420/.test(f) && /796\.92/.test(f) && pregunta === 1,
    `botón ${habil} · «${f.replace(/\s+/g, " ").slice(0, 200)}» · pregunta ${pregunta}`);
});
await caso("lig-16 «mejor que se asigne solo» en una de lo lleno", "folioexiste=0", async p => {
  await splitDe(p, "ligar");
  await dlgSplit(p).getByRole("button", { name: "mejor que se asigne solo" }).nth(1).click().catch(() => {}); await espera(p, 300);
  const ps = await partesVistas(p), boton = await textoBoton(p);
  ok("lig-16 la parte 2 pasa a folio nuevo: su importe sale de las piezas y el botón dice «Crear 1 folio y ligar F-386»", ps[1].folio === null && ps[1].sub === "686.88" && /^Crear 1 folio y ligar F-386/.test(boton),
    `${JSON.stringify(ps)} · «${boton}»`);
});
await caso("lig-17 tres piezas y dos facturas", "folioexiste=0&piezas=3", async p => {
  await splitDe(p, "ligar");
  const ps = await partesVistas(p);
  ok("lig-17 P-0908 de 3 piezas: cada parte con al menos una (2 y 1), sumando las 3", ps.map(x => x.qty).join("+") === "2+1", JSON.stringify(ps));
});
await caso("lig-18 lo que se pide ligar se pasa del total", "folioexiste=0&ligar=grande", async p => {
  await splitDe(p, "ligar");
  const ps = await partesVistas(p), t = ((await dlgSplit(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  ok("lig-18 F-386 y F-440 se pasan del total: llega vacía y dice por qué («No se pudo llenar con F-386 y F-440: …»)", /No se pudo llenar con F-386 y F-440/.test(t) && ps.every(x => !x.qty), `«${(t.match(/No se pudo llenar[^.]*\.[^.]*\./) || [""])[0]}» · ${JSON.stringify(ps)}`);
});
for (const [w, h] of [[1366, 768], [1920, 1080]])
  await caso(`lig-19 a ${w}`, "folioexiste=0", async p => {
    await splitDe(p, "ligar");
    const m = await dlgSplit(p).evaluate(d => ({ sw: d.scrollWidth, cw: d.clientWidth }));
    const nota = await p.locator("[data-llena]").isVisible().catch(() => false), b = await botonFinal(p).boundingBox();
    ok(`lig-19 a ${w}: dice de dónde salieron las cifras, no se desborda a lo ancho y «Ligar F-386 y F-420» se ve`, nota && m.sw <= m.cw + 1 && !!b && b.y + b.height <= h, JSON.stringify({ ...m, nota, b }));
  }, { width: w, height: h });
await caso("lig-20 Esc en lo lleno y cambiado, «No» lo deja", "folioexiste=0", async p => {
  await splitDe(p, "ligar");
  await p.getByLabel("Cantidad de la parte 1").fill("17000"); await p.getByLabel("Cantidad de la parte 2").fill("3000"); await espera(p, 200);
  await p.locator("#dlg-split-titulo").click(); await p.keyboard.press("Escape"); await espera(p, 300);
  const q = p.getByRole("dialog", { name: /Cerrar sin crear/ }), pregunta = await q.count();
  await p.keyboard.press("Escape"); await espera(p, 300);
  const ps = await partesVistas(p);
  ok("lig-20 con las piezas cambiadas, Esc pregunta; Esc a la pregunta deja todo como estaba", pregunta === 1 && (await cuenta(p, "split:cerrado")) === 0 && ps?.[0]?.qty === "17000", `pregunta ${pregunta} · ${JSON.stringify(ps)}`);
});

await browser.close();
const fallas = res.filter(r => r.startsWith("FALLA")).length;
console.log(res.join("\n"));
console.log(`\n${res.length - fallas} pasan, ${fallas} fallan`);
