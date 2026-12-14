// Tratar de ROMPER el DETALLE DE LA ORDEN (DetailModal) en su banco. Cada caso afirma lo que DEBERÍA ver o poder hacer la
// persona (Karla folia y entrega, producción avanza, Marcelo administra, un vendedor sólo ve lo suyo): una FALLA es un bug.
// Los datos salen del banco (tests/banco/gen-detalle.mjs), copiados de órdenes reales (P-0554, P-0571, P-0580, P-0607…).
// Uso: node detalle.mjs <dir-capturas> [puerto=5196]
import { chromium } from "playwright";
import { deFuera } from "../consola.mjs";   // (un recurso de fuera que no cargó no es error de la app)
import fs from "node:fs";
const OUT = process.argv[2] || "."; const PORT = Number(process.argv[3] || 5196);
fs.mkdirSync(OUT, { recursive: true });
const res = [];
const ok = (n, c, x = "") => res.push((c ? "PASA  " : "FALLA ") + n + (x ? "  · " + x : ""));
let browser;
try { browser = await chromium.launch({ headless: true }); } catch { browser = await chromium.launch({ headless: true, channel: "chrome" }); }
async function caso(nombre, query, fn, viewport = { width: 1366, height: 768 }) {
  if (process.env.SOLO && !new RegExp(process.env.SOLO).test(nombre)) return;   // SOLO=det-16[23] corre sólo esos (sabotajes)
  const page = await browser.newPage({ viewport });
  const errs = [], popups = [];
  page.on("pageerror", e => errs.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error" && !deFuera(m)) errs.push("console: " + m.text()); });
  page.on("popup", async pp => { popups.push(pp.url()); await pp.close().catch(() => {}); });
  page.on("dialog", async d => { errs.push("diálogo del navegador: " + d.message().slice(0, 60)); await d.dismiss().catch(() => {}); });
  page.popups = popups;
  try {
    page.setDefaultTimeout(6000); page.setDefaultNavigationTimeout(30000);
    await page.goto(`http://127.0.0.1:${PORT}/?${query}`);
    await page.waitForSelector("#abrir-detalle", { timeout: 30000 });   // (la primera carga, con dos tandas a la vez, puede pasar de 6 s: espera hasta 30, como la navegación)
    await page.click("#abrir-detalle"); await page.waitForTimeout(700);
    await fn(page);
  } catch (e) { ok(nombre + " (la prueba se cayó)", false, e.message.split("\n")[0]); }
  if (errs.length) ok(nombre + " · errores de consola", false, errs.join(" ; ").slice(0, 300));
  await page.screenshot({ path: OUT + "/" + nombre + ".png" }).catch(() => {});
  await page.close();
}
const espera = (p, ms = 300) => p.waitForTimeout(ms);
// (15-oct) la ventana que abre un clic, contada cuando se abre: hasta 8 s y luego un poco más, por si se abriera dos veces (con 4 tandas a la vez
//   Chrome a veces tardaba más de 1.2 s en crearla y det-172 contaba «0 veces»: una espera fija era un supuesto de la prueba)
const esperaVentana = async (p, hasta = 8000) => { for (let k = 0; k < hasta / 200 && !p.popups.length; k++) await espera(p, 200); await espera(p, 600); };
const log = async p => (await p.textContent("#log")) || "";
const dlg = p => p.getByRole("dialog").first();
const textoDlg = p => dlg(p).evaluate(d => d.innerText);
// los botones visibles del diálogo con fondo oscuro o saturado («relleno»), por su texto
const rellenos = p => p.evaluate(() => {
  const d = document.querySelector('[role="dialog"]');
  const parse = s => { const m = String(s).match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(",").map(x => parseFloat(x)); return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 }; };
  const mezcla = (t, b) => ({ r: t.r * t.a + b.r * (1 - t.a), g: t.g * t.a + b.g * (1 - t.a), b: t.b * t.a + b.b * (1 - t.a), a: 1 });
  const lum = c => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const fondo = el => { const capas = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) capas.push(c); } let base = { r: 255, g: 255, b: 255, a: 1 }; for (let i = capas.length - 1; i >= 0; i--) base = mezcla(capas[i], base); return base; };
  return [...d.querySelectorAll("button")].filter(b => b.offsetParent && b.textContent.trim()).map(b => ({ t: b.textContent.trim().slice(0, 32), l: lum(fondo(b)) })).filter(x => x.l < 0.4).map(x => x.t);
});
// contraste de TODO el texto del diálogo (también el de los botones), compuesto contra su fondo real
const peoresContrastes = p => p.evaluate(() => {
  const raiz = [...document.querySelectorAll('[role="dialog"]')].pop();
  const parse = s => { const m = String(s).match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(",").map(x => parseFloat(x)); return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 }; };
  const mezcla = (t, b) => ({ r: t.r * t.a + b.r * (1 - t.a), g: t.g * t.a + b.g * (1 - t.a), b: t.b * t.a + b.b * (1 - t.a), a: 1 });
  const lum = c => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const fondo = el => { const capas = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) capas.push(c); } let base = { r: 255, g: 255, b: 255, a: 1 }; for (let i = capas.length - 1; i >= 0; i--) base = mezcla(capas[i], base); return base; };
  const malos = [];
  for (const el of raiz.querySelectorAll("*")) {
    const directo = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (!directo || !el.offsetParent) continue;
    if (el.closest("button:disabled") || el.closest("details:not([open])")) continue;
    const s = getComputedStyle(el); const fg0 = parse(s.color); if (!fg0) continue;
    const bg = fondo(el); const fg = fg0.a < 1 ? mezcla(fg0, bg) : fg0;
    const L1 = lum(fg), L2 = lum(bg); const cr = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const px = parseFloat(s.fontSize), grande = px >= 24 || (px >= 18.66 && parseInt(s.fontWeight) >= 700);
    if (cr < (grande ? 3 : 4.5)) malos.push(cr.toFixed(1) + ":1 «" + el.textContent.trim().slice(0, 30) + "»");
  }
  return malos;
});
// el encabezado = lo que se ve arriba SIN bajar: todo lo que está por encima del cuerpo que hace scroll (o los primeros 190 px)
const encabezado = p => p.evaluate(() => {
  const d = document.querySelector('[role="dialog"]'); const top = d.getBoundingClientRect().top;
  let cuerpo = [...d.querySelectorAll("*")].find(e => e !== d && /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 4);
  const limite = cuerpo ? cuerpo.getBoundingClientRect().top : top + 190;
  return [...d.querySelectorAll("*")].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && e.getBoundingClientRect().bottom <= limite + 1 && e.getBoundingClientRect().height > 0)
    .map(e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("")).join(" ");
});
const abrirMas = async p => { const b = p.getByRole("button", { name: /Más acciones/ }); if (!(await b.count())) return false; await b.click(); await espera(p, 250); return true; };
const itemsMas = p => p.getByRole("menuitem").evaluateAll(xs => xs.map(x => x.textContent.trim()));
// ¿Se VE ese texto en el diálogo? Con innerText, que deja fuera lo escondido: textContent lo cuenta, y el pie entero «empezaba»
// con la guía aunque estuviera oculta (det-57 y det-75 pasaban contra v10.84.47; lo destapó la corrida doble)
const guiaVisible = (p, re) => dlg(p).evaluate((d, src) => new RegExp(src).test(d.innerText), re.source);

// (det-01 a det-04, y det-42 a det-44 más abajo, probaban el borrado del archivo desde el detalle, después de descargarlo: v10.84.93 lo
//  quitó —«el archivo es el historial»—; det-172 a det-175, al final, cuidan que no regrese. Borrar uno a propósito sigue en «Archivos».)

// ── P1: el foco no se sale del diálogo ──────────────────────────────────────────────────────────────────────────────────
for (const [n, tecla] of [["det-05-tab-no-se-sale", "Tab"], ["det-06-shift-tab-no-se-sale", "Shift+Tab"]]) {
  await caso(n, "caso=salidas&rol=karla", async p => {
    let fuera = 0; for (let i = 0; i < 30; i++) { await p.keyboard.press(tecla); if (!(await p.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')))) fuera++; }
    ok(n, fuera === 0, `de 30 ${tecla}, ${fuera} sacaron el foco del detalle`);
  });
}

// ── P2: el pie queda al ras del borde (nada se asoma debajo) ───────────────────────────────────────────────────────────
for (const [n, q, vp] of [["det-10-pie-al-ras", "caso=factura&rol=karla", { width: 1366, height: 768 }], ["det-11-pie-al-ras-1920", "caso=salidas&rol=admin", { width: 1920, height: 1080 }]]) {
  await caso(n, q, async p => {
    const mide = () => p.evaluate(() => {
      const d = document.querySelector('[role="dialog"]'); const r = d.getBoundingClientRect();
      const bots = [...d.querySelectorAll("button")].filter(b => /^Cerrar$/.test(b.textContent.trim()));
      const pie = bots.length ? bots[bots.length - 1].getBoundingClientRect() : null;
      return { abajo: Math.round(r.bottom), pie: pie ? Math.round(pie.bottom) : null };
    });
    // entre «Cerrar» y el borde del diálogo sólo cabe el margen del pie: si algo del cuerpo se asoma ahí, falla. Se mide AL
    //   ABRIR (con el cuerpo arriba, que es cuando se asomaba) y con el cuerpo hasta el fondo.
    const asomaAhora = () => p.evaluate(() => {
      const d = document.querySelector('[role="dialog"]'); const r = d.getBoundingClientRect();
      const bots = [...d.querySelectorAll("button")].filter(x => /^Cerrar$/.test(x.textContent.trim()));
      const yb = bots[bots.length - 1].getBoundingClientRect().bottom;
      const vistos = [];
      for (let y = Math.ceil(yb) + 2; y < r.bottom - 1; y += 3) for (const x of [r.left + 40, r.left + r.width / 2, r.right - 60]) {
        const el = document.elementFromPoint(x, y); if (el && d.contains(el) && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) vistos.push(el.textContent.trim().slice(0, 20));
      }
      return [...new Set(vistos)];
    });
    const a = await mide(), asomaArriba = await asomaAhora();
    await dlg(p).evaluate(d => { for (const e of [d, ...d.querySelectorAll("*")]) if (/(auto|scroll)/.test(getComputedStyle(e).overflowY)) e.scrollTop = e.scrollHeight; });
    await espera(p, 300);
    const b = await mide(), asomaAbajo = await asomaAhora();
    const asoma = [...new Set([...asomaArriba, ...asomaAbajo])];
    ok(n, a.pie !== null && asoma.length === 0 && b.abajo - b.pie <= 28, `bajo «Cerrar» se asoma: ${asoma.join(" | ") || "nada"} (borde ${b.abajo}, botón ${b.pie})`);
  }, vp);
}

// ── P2: UNA acción rellena (la del rol), lo demás teñido, y todo pasa contraste ─────────────────────────────────────────
for (const [n, q, espero] of [
  ["det-12-karla-salidas-una-rellena", "caso=salidas&rol=karla", /^Asignar Folio y Entregar/],
  ["det-13-admin-borrador-una-rellena", "caso=borrador&rol=admin", /^Enviar a Diseño/],
  ["det-14-produccion-borrador-una-rellena", "caso=borrador&rol=produccion", /^Validar Producción/],
  ["det-15-sin-flujo-imprimir-rellena", "caso=factura&rol=karla", /^Imprimir/],
]) {
  await caso(n, q, async p => {
    const r = await rellenos(p);
    ok(n, r.length === 1 && espero.test(r[0]), `rellenos: ${r.join(" | ") || "ninguno"}`);
  });
}
for (const [n, q] of [["det-16-contraste-salidas", "caso=salidas&rol=karla"], ["det-17-contraste-borrador", "caso=borrador&rol=admin"], ["det-18-contraste-factura-admin", "caso=factura&rol=admin"], ["det-19-contraste-cancelada", "caso=cancelada&rol=admin"]]) {
  await caso(n, q, async p => {
    const m = await peoresContrastes(p);
    ok(n, m.length === 0, m.length ? m.slice(0, 4).join(" · ") : "todo se lee (≥ 4.5:1)");
  });
}

// ── P2: lo raro y lo destructivo, en «⋯ Más» (con su explicación); el pie sin repetir «editar» ───────────────────────────
await caso("det-20-cancelar-nc-en-mas", "caso=factura&rol=admin", async p => {
  const suelto = await p.getByRole("button", { name: /Cancelar Orden \(con NC\)/ }).count();
  const hay = await abrirMas(p);
  const items = hay ? await itemsMas(p) : [];
  // (v10.84.73) la opción se llamaba «Cancelar con nota de crédito»; ahora «Cancelar con su folio» (PrintFlow no emite ninguna nota)
  ok("det-20-cancelar-nc-en-mas", suelto === 0 && items.some(x => /Cancelar con su folio/i.test(x)), `suelto: ${suelto ? "SÍ (botón rojo enorme)" : "no"}; en «Más»: ${items.join(" | ") || "(no hay «Más»)"}`);
});
await caso("det-21-anticipado-en-mas", "caso=maquila&rol=karla", async p => {
  const suelto = await p.getByRole("button", { name: /Asignar Folio Anticipado/ }).count();
  const hay = await abrirMas(p);
  const items = hay ? await itemsMas(p) : [];
  ok("det-21-anticipado-en-mas", suelto === 0 && items.some(x => /folio anticipado/i.test(x)), `suelto: ${suelto ? "SÍ (tarjeta naranja)" : "no"}; en «Más»: ${items.join(" | ") || "(no hay «Más»)"}`);
});
await caso("det-22-regresar-en-mas", "caso=salidas&rol=karla", async p => {
  const suelto = await p.getByRole("button", { name: /^Regresar$/ }).count();
  const hay = await abrirMas(p);
  const items = hay ? await itemsMas(p) : [];
  ok("det-22-regresar-en-mas", suelto === 0 && items.some(x => /Regresar/.test(x)), `suelto: ${suelto ? "SÍ" : "no"}; en «Más»: ${items.join(" | ") || "(no hay «Más»)"}`);
});
await caso("det-23-mas-explica", "caso=cancelada&rol=admin", async p => {
  const hay = await abrirMas(p);
  const t = hay ? await p.getByRole("menu").innerText() : "";
  ok("det-23-mas-explica", /Deshacer cancelación/.test(t) && /vuelve a/i.test(t), "«Deshacer cancelación» en «Más» " + (/vuelve a/i.test(t) ? "dice qué hace" : "NO dice qué hace"));
});
await caso("det-24-mas-despacha", "caso=factura&rol=admin", async p => {
  await abrirMas(p);
  await p.getByRole("menuitem", { name: /Cancelar con su folio/i }).click(); await espera(p, 300);   // v10.84.73: antes «…con nota de crédito»
  ok("det-24-mas-despacha", /accion:cancel_with_nc/.test(await log(p)), "elegir «Cancelar con su folio» " + (/accion:cancel_with_nc/.test(await log(p)) ? "pide la cancelación (con su propio diálogo)" : "NO hace nada"));
});
await caso("det-25-esc-cierra-el-menu-primero", "caso=factura&rol=admin", async p => {
  await abrirMas(p);
  await p.keyboard.press("Escape"); await espera(p, 250);
  const menu = await p.getByRole("menu").count(), d1 = await p.getByRole("dialog").count();
  await p.keyboard.press("Escape"); await espera(p, 250);
  const d2 = await p.getByRole("dialog").count();
  ok("det-25-esc-cierra-el-menu-primero", menu === 0 && d1 === 1 && d2 === 0, `1er Esc: menú ${menu ? "abierto" : "cerrado"}, detalle ${d1 ? "abierto" : "CERRADO"}; 2º Esc: detalle ${d2 ? "abierto" : "cerrado"}`);
});
await caso("det-26-un-editar", "caso=borrador&rol=admin", async p => {
  const eds = await p.getByRole("button", { name: /^(Editar|Revisar y Editar)$/ }).evaluateAll(xs => xs.filter(x => x.offsetParent).map(x => x.textContent.trim()));
  ok("det-26-un-editar", eds.length === 1, `botones de editar la orden: ${eds.join(" | ") || "ninguno"}`);
});

// ── P2: el encabezado dice de quién, qué, cuánto y para cuándo (sin bajar); la imagen como miniatura ─────────────────────
await caso("det-27-encabezado-karla", "caso=factura&rol=karla", async p => {
  const t = await encabezado(p);
  const falta = [["cliente", /SILVIA MARGARITA/], ["cantidad", /5,000 pzas/], ["importe", /\$5,649\.00/], ["entrega", /29/], ["folio", /F-117/]].filter(([, re]) => !re.test(t)).map(([k]) => k);
  ok("det-27-encabezado-karla", falta.length === 0, falta.length ? "arriba falta: " + falta.join(", ") : "arriba: de quién, qué, cuánto, para cuándo y el folio");
});
// (desde v10.84.54 el ID interno es sólo para admin —la segunda revisión independiente: lo veían todos—; la prueba sigue
//  comprobando que no va arriba y que admin lo encuentra en el cuerpo)
await caso("det-28-sin-id-interno-arriba", "caso=factura&rol=admin", async p => {
  const arriba = await encabezado(p), todo = await textoDlg(p);
  ok("det-28-sin-id-interno-arriba", !/OP-MUH77BVYVQW/.test(arriba) && /OP-MUH77BVYVQW/.test(todo), `id interno: arriba ${/OP-MUH77BVYVQW/.test(arriba) ? "SÍ" : "no"}; en el detalle ${/OP-MUH77BVYVQW/.test(todo) ? "sí (para soporte)" : "NO"}`);
});
await caso("det-29-miniatura", "caso=factura&rol=karla", async p => {
  const altos = await dlg(p).evaluate(d => [...d.querySelectorAll("img")].map(i => Math.round(i.getBoundingClientRect().height)));
  ok("det-29-miniatura", altos.length > 0 && Math.max(...altos) <= 96, `alto de las imágenes al abrir: ${altos.join(", ") || "ninguna"} px`);
});
await caso("det-30-miniatura-se-amplia", "caso=factura&rol=karla", async p => {
  await dlg(p).locator("img").first().click();
  // (15-oct) abre en grande en una ventana (se espera a que se abra) o dentro del detalle
  for (let k = 0; k < 40 && !p.popups.length && !(await p.locator('[role="dialog"] img').evaluateAll(xs => xs.some(i => i.getBoundingClientRect().height > 300)).catch(() => false)); k++) await espera(p, 200);
  ok("det-30-miniatura-se-amplia", p.popups.length >= 1 || (await p.locator('[role="dialog"] img').evaluateAll(xs => xs.some(i => i.getBoundingClientRect().height > 300))), `tocar la imagen ${p.popups.length ? "la abre en grande" : "NO la abre"}`);
});
await caso("det-31-vendedor-ajeno-sin-precio", "caso=factura&rol=vendedor&login=genaro", async p => {
  const t = await textoDlg(p);
  ok("det-31-vendedor-ajeno-sin-precio", !/\$5,649/.test(t) && !/ALEJANDRA DELGADO/.test(t) && !/erigrafia/.test(t), "un vendedor que no es dueño " + (/\$5,649|ALEJANDRA|erigrafia/.test(t) ? "VE precio o contactos" : "no ve precio ni contactos"));
});
await caso("det-32-produccion-sin-precio", "caso=factura&rol=produccion", async p => {
  const t = await textoDlg(p);
  ok("det-32-produccion-sin-precio", !/\$5,649/.test(t), "producción " + (/\$5,649/.test(t) ? "VE el precio" : "no ve el precio"));
});

// ── Los menores ─────────────────────────────────────────────────────────────────────────────────────────────────────────
await caso("det-33-nc-sin-folio", "caso=cancelada&rol=admin", async p => {
  const t = await textoDlg(p);
  ok("det-33-nc-sin-folio", !/NC emitida/i.test(t), "cancelada SIN folio: " + (/NC emitida/i.test(t) ? "dice «NC emitida en SAT: Pendiente» (no hubo factura)" : "no habla de nota de crédito"));
});
await caso("det-34-flujo-vacio", "caso=cancelada&rol=admin", async p => {
  const t = await textoDlg(p);
  ok("det-34-flujo-vacio", !/\bFLUJO\b|\bFlujo\b/.test(t), /FLUJO|Flujo/.test(t) ? "sale «FLUJO» sin botones" : "sin rótulo vacío");
});
await caso("det-35-sin-emojis", "caso=resto&rol=karla", async p => {
  const t = await textoDlg(p);
  const em = t.match(/\p{Extended_Pictographic}/gu) || [];
  ok("det-35-sin-emojis", em.length === 0, em.length ? "emojis: " + [...new Set(em)].join(" ") : "sin emojis");
});
await caso("det-36-placa-solo-antes-de-ctp", "caso=factura&rol=karla", async p => {
  const entregada = /Nueva placa CTP requerida/.test(await textoDlg(p));
  ok("det-36-placa-solo-antes-de-ctp", !entregada, "en una orden ENTREGADA " + (entregada ? "sigue «Nueva placa CTP requerida»" : "ya no sale lo de la placa"));
});
await caso("det-37-placa-en-borrador", "caso=borrador&rol=admin", async p => {
  ok("det-37-placa-en-borrador", /Nueva placa CTP requerida/.test(await textoDlg(p)), "en un borrador, lo de la placa " + (/Nueva placa CTP requerida/.test(await textoDlg(p)) ? "sí sale" : "NO sale"));
});
await caso("det-38-precio-sin-repetir", "caso=factura&rol=karla", async p => {
  const t = await textoDlg(p);
  ok("det-38-precio-sin-repetir", !/Precio MXN/i.test(t), /Precio MXN/i.test(t) ? "«PRECIO» y «PRECIO MXN»" : "el precio se dice una vez");
});
await caso("det-39-descargar", "caso=archivo&rol=preprensa", async p => {
  const t = await textoDlg(p);
  ok("det-39-descargar", /Descargar/.test(t) && !/Click para/i.test(t), /Click para/i.test(t) ? "dice «Click para descargar»" : "dice «Descargar»");
});
await caso("det-40-visor-no-imprime", "caso=factura&rol=visor", async p => {
  const n = await p.getByRole("button", { name: /Imprimir/ }).count();
  ok("det-40-visor-no-imprime", n === 0, "el visor (sólo lectura) " + (n ? "VE «Imprimir»" : "no ve «Imprimir»"));
});

// ── Tercera vuelta: por donde NO se diseñó ─────────────────────────────────────────────────────────────────────────────
// el barrido: en cada etapa con el rol que la mueve, a lo más UNA acción rellena y todo el texto pasa AA
for (const [etapa, rol] of [["design", "preprensa"], ["proof_printing", "german"], ["proof_client", "secretaria"], ["ctp", "german"], ["placas_listas", "german"],
  ["ready", "produccion"], ["in_production", "produccion"], ["packaging", "produccion"], ["salidas", "karla"], ["maq_created", "secretaria"], ["maq_sent", "secretaria"],
  ["maq_in_progress", "secretaria"], ["maq_received", "karla"], ["delivered", "admin"]]) {
  const n = `det-41-barrido-${etapa}-${rol}`;
  await caso(n, `caso=salidas&etapa=${etapa}&rol=${rol}`, async p => {
    const r = await rellenos(p), m = await peoresContrastes(p);
    ok(n, r.length <= 1 && m.length === 0, `rellenos: ${r.join(" | ") || "ninguno"}; contraste: ${m.slice(0, 3).join(" · ") || "bien"}`);
  });
}
// (det-42 a det-44 —doble clic en «Sí, borrar», reintentar tras el error, «Conservar»— eran del mismo borrado desde el detalle que
//  v10.84.93 quitó: ver la nota de det-01 a det-04)
await caso("det-45-clic-fuera-del-menu", "caso=factura&rol=admin", async p => {
  await abrirMas(p);
  await dlg(p).locator("text=Producto").first().click(); await espera(p, 300);
  ok("det-45-clic-fuera-del-menu", (await p.getByRole("menu").count()) === 0 && (await p.getByRole("dialog").count()) === 1, "clic dentro del detalle, fuera del menú: " + ((await p.getByRole("menu").count()) ? "el menú SIGUE abierto" : "cierra el menú y el detalle sigue"));
});
await caso("det-46-menu-con-teclado", "caso=factura&rol=admin", async p => {
  await p.getByRole("button", { name: /Más acciones/ }).focus(); await p.keyboard.press("Enter"); await espera(p, 300);
  const foco = await p.evaluate(() => document.activeElement?.getAttribute("role"));
  await p.keyboard.press("Enter"); await espera(p, 300);
  ok("det-46-menu-con-teclado", foco === "menuitem" && /accion:/.test(await log(p)), `con el teclado: el foco ${foco === "menuitem" ? "entra al menú" : "NO entra al menú"} y Enter ${/accion:/.test(await log(p)) ? "elige" : "NO elige"}`);
});
await caso("det-47-menu-cabe", "caso=factura&rol=admin", async p => {
  await abrirMas(p);
  const r = await p.evaluate(() => { const m = document.querySelector('[role="menu"]').getBoundingClientRect(), d = document.querySelector('[role="dialog"]').getBoundingClientRect(); return { m: [m.top, m.bottom], d: [d.top, d.bottom], h: innerHeight }; });
  ok("det-47-menu-cabe", r.m[0] >= r.d[0] - 1 && r.m[1] <= r.d[1] + 1 && r.m[0] >= 0, `el menú va de ${Math.round(r.m[0])} a ${Math.round(r.m[1])}; el detalle de ${Math.round(r.d[0])} a ${Math.round(r.d[1])}`);
});
for (const [n, q, vp] of [["det-48-tablet", "caso=salidas&rol=karla", { width: 834, height: 1112 }], ["det-49-nombre-largo", "caso=factura&rol=admin&cliente=" + encodeURIComponent("FABRICACIÓN Y DISTRIBUCIÓN DE ARTÍCULOS PROMOCIONALES DEL BAJÍO SOCIEDAD ANÓNIMA DE CAPITAL VARIABLE"), { width: 1366, height: 768 }]]) {
  await caso(n, q, async p => {
    const r = await dlg(p).evaluate(d => { const x = [...d.querySelectorAll("button")].find(b => b.getAttribute("aria-label") === "Cerrar"); const rx = x.getBoundingClientRect(), rd = d.getBoundingClientRect();
      return { desborda: d.scrollWidth > d.clientWidth + 1 || [...d.querySelectorAll("*")].some(e => e.getBoundingClientRect().right > rd.right + 1 && e.offsetParent), x: rx.right <= rd.right + 1 && rx.left >= rd.left }; });
    ok(n, !r.desborda && r.x, `${r.desborda ? "algo se SALE del detalle a lo ancho" : "nada se sale a lo ancho"}; la «×» ${r.x ? "se ve" : "queda FUERA"}`);
  }, vp);
}
await caso("det-50-en-espera", "caso=espera&rol=karla", async p => {
  const t = await textoDlg(p);
  const quitar = await p.getByRole("button", { name: /Quitar espera/ }).count();
  ok("det-50-en-espera", /En espera:/.test(t) && quitar === 1 && (await rellenos(p)).length <= 1, `en espera: ${/En espera:/.test(t) ? "lo dice" : "NO lo dice"}; «Quitar espera» ${quitar ? "está" : "NO está"}`);
});
await caso("det-51-maquila-sin-precio", "caso=maquila&rol=karla", async p => {
  const t = await textoDlg(p);
  ok("det-51-maquila-sin-precio", !/NaN|\$0\.00|undefined|null/.test(t), /NaN|\$0\.00|undefined|null/.test(t) ? "sale basura: " + (t.match(/NaN|\$0\.00|undefined|null/) || [])[0] : "sin precio, no inventa uno");
});
await caso("det-52-sin-imagen", "caso=maquila&rol=karla", async p => {
  const imgs = await dlg(p).locator("img").count();
  const t = await encabezado(p);
  ok("det-52-sin-imagen", imgs === 0 && /LIC\. ORLANDO CASAS/.test(t), `sin imagen: ${imgs} imágenes; el encabezado ${/ORLANDO/.test(t) ? "dice el cliente" : "NO dice el cliente"}`);
});

// ── Segunda critique (37/40): el «Nombre interno» (ClientAliasManager, sólo admin y secretaría lo administran) ─────────────
await caso("det-53-nombre-interno-contraste", "caso=factura&rol=admin", async p => {
  const m = await peoresContrastes(p);
  ok("det-53-nombre-interno-contraste", m.length === 0, m.length ? m.slice(0, 3).join(" · ") : "todo se lee (≥ 4.5:1)");
});
await caso("det-54-nombre-interno-despues-del-contacto", "caso=factura&rol=admin", async p => {
  const r = await dlg(p).evaluate(d => {
    const ni = [...d.querySelectorAll("*")].find(e => /^Nombre interno$/i.test(e.textContent.trim()) && e.children.length <= 1);
    const rfc = [...d.querySelectorAll("dt")].find(e => /RFC/i.test(e.textContent));
    return ni && rfc ? { ni: Math.round(ni.getBoundingClientRect().top), rfc: Math.round(rfc.getBoundingClientRect().top) } : null;
  });
  ok("det-54-nombre-interno-despues-del-contacto", !!r && r.ni > r.rfc, r ? `«Nombre interno» en y=${r.ni}; el RFC en y=${r.rfc}` : "no encontré el «Nombre interno» o el RFC");
});
await caso("det-55-nombre-interno-error-en-tinta", "caso=factura&rol=admin&falla=alias", async p => {
  await p.getByPlaceholder("+ nombre interno").fill("SILVIA MTZ"); await p.keyboard.press("Enter"); await espera(p, 500);
  const t = await textoDlg(p), m = await peoresContrastes(p);
  ok("det-55-nombre-interno-error-en-tinta", /permiso denegado/.test(t) && m.length === 0, `si la base rechaza: ${/permiso denegado/.test(t) ? "lo dice" : "NO lo dice"}; contraste: ${m.slice(0, 2).join(" · ") || "bien"}`);
});
await caso("det-56-nombre-interno-se-guarda", "caso=factura&rol=admin", async p => {
  await p.getByPlaceholder("+ nombre interno").fill("SILVIA MTZ"); await p.keyboard.press("Enter"); await espera(p, 500);
  const t = await textoDlg(p);
  ok("det-56-nombre-interno-se-guarda", /SILVIA MTZ/.test(t) && /rpc:add_client_alias/.test(await log(p)) && (await p.getByRole("dialog").count()) === 1,
    `agregar un nombre interno con Enter: ${/SILVIA MTZ/.test(t) ? "sale como etiqueta" : "NO sale"} y el detalle ${(await p.getByRole("dialog").count()) ? "sigue abierto" : "SE CERRÓ"}`);
});

// ── Cuarta pasada (35/40, mirando los roles de piso) ─────────────────────────────────────────────────────────────────────
// (v10.84.94: Germán en CTP ya no tiene sólo la guía «Arrastra esta orden a CTP y Procesadora»: trae «A CTP». Antes era
//  det-57-guia-sin-botones, que afirmaba la guía; cambió a propósito con los botones de Germán)
await caso("det-57-german-en-ctp-trae-su-boton", "caso=salidas&etapa=ctp&rol=german", async p => {
  const b = dlg(p).getByRole("button", { name: /^A CTP/ });
  const hay = await b.count(), guia = await guiaVisible(p, /Arrastra esta orden a CTP y Procesadora/);
  if (hay) { await b.first().click(); await espera(p, 400); }
  const l = await log(p);
  ok("det-57-german-en-ctp-trae-su-boton", hay === 1 && !guia && /asignar_maquina/.test(l) && /pp_ctp/.test(l),
    `Germán en CTP: ${hay ? "trae «A CTP»" : "NO trae «A CTP»"}${guia ? "; todavía dice «Arrastra…»" : ""}; el registro: ${l.trim().split(/\r?\n/).slice(-1)[0] || "(nada)"}`);
});
await caso("det-58-sin-cliente-vacio", "caso=factura&rol=produccion", async p => {
  const vacio = await dlg(p).evaluate(d => { const r = [...d.querySelectorAll("div")].find(x => x.textContent.trim() === "Cliente" && x.children.length <= 1);
    if (!r) return false; const sig = r.nextElementSibling; return !sig || /^(Producto|Especificaciones)$/i.test(sig.textContent.trim()); });
  ok("det-58-sin-cliente-vacio", !vacio, vacio ? "producción ve el rótulo «CLIENTE» sin nada debajo" : "sin rótulos vacíos");
});
await caso("det-59-no-pide-factura-en-mas", "caso=salidas&rol=karla", async p => {
  const suelto = await p.getByRole("button", { name: /El cliente no pide factura/ }).count();
  const hay = await abrirMas(p);
  const t = hay ? await p.getByRole("menu").innerText() : "";
  let despacha = false;
  if (/no pide factura/i.test(t)) { await p.getByRole("menuitem", { name: /no pide factura/i }).click(); await espera(p, 300); despacha = /accion:snooze_invoice/.test(await log(p)); }
  ok("det-59-no-pide-factura-en-mas", suelto === 0 && /no pide factura/i.test(t) && /hasta que (el cliente )?(la )?pida/i.test(t) && despacha,
    `suelto: ${suelto ? "SÍ" : "no"}; en «Más»: ${/no pide factura/i.test(t) ? (/hasta que/i.test(t) ? "con su explicación" : "SIN explicación") : "NO está"}; ${despacha ? "la pone en espera" : "no hace nada"}`);
});
await caso("det-60-pie-dos-renglones", "caso=salidas&rol=karla", async p => {
  // sólo los botones del pie (el último hijo del diálogo): los del cuerpo que quedan cerca del borde no cuentan
  const filas = await dlg(p).evaluate(d => { const bs = [...d.lastElementChild.querySelectorAll("button")].filter(b => b.offsetParent);
    return [...new Set(bs.map(b => Math.round(b.getBoundingClientRect().top / 8)))].length; });
  ok("det-60-pie-dos-renglones", filas <= 2, `renglones de botones en el pie: ${filas}`);
});
await caso("det-61-ctrl-enter-accion-del-rol", "caso=salidas&rol=karla", async p => {
  await p.keyboard.press("Control+Enter"); await espera(p, 300);
  ok("det-61-ctrl-enter-accion-del-rol", /accion:deliver_with_invoice/.test(await log(p)), "Ctrl+Enter " + (/accion:deliver_with_invoice/.test(await log(p)) ? "hace «Asignar Folio y Entregar»" : "NO hace nada"));
});
await caso("det-62-ctrl-enter-imprimir", "caso=factura&rol=karla", async p => {
  await p.keyboard.press("Control+Enter"); await espera(p, 300);
  ok("det-62-ctrl-enter-imprimir", /imprimir/.test(await log(p)), "sin acción de flujo, Ctrl+Enter " + (/imprimir/.test(await log(p)) ? "imprime" : "NO hace nada"));
});
await caso("det-63-ctrl-enter-no-escribiendo", "caso=factura&rol=admin", async p => {
  await p.getByPlaceholder("+ nombre interno").fill("SILVIA"); await p.getByPlaceholder("+ nombre interno").press("Control+Enter"); await espera(p, 300);
  const l = await log(p);
  ok("det-63-ctrl-enter-no-escribiendo", !/accion:|imprimir/.test(l) && (await p.getByRole("dialog").count()) === 1, "Ctrl+Enter escribiendo un nombre interno " + (/accion:|imprimir/.test(l) ? "DISPARA la acción" : "no dispara nada"));
});
await caso("det-64-atajo-declarado", "caso=salidas&rol=karla", async p => {
  const n = await dlg(p).locator('button[aria-keyshortcuts="Control+Enter"]').evaluateAll(xs => xs.filter(x => x.offsetParent).map(x => x.textContent.trim()));
  ok("det-64-atajo-declarado", n.length === 1 && /Asignar Folio y Entregar/.test(n[0]), `botón con el atajo declarado: ${n.join(" | ") || "ninguno"}`);
});
await caso("det-65-encabezado-sin-hueco", "caso=salidas&rol=produccion&sinentrega=1", async p => {
  const hueco = await dlg(p).evaluate(d => { const enc = d.firstElementChild; return [...enc.querySelectorAll("div")].some(x => x.childElementCount === 0 && !x.textContent.trim() && parseFloat(getComputedStyle(x).marginTop) > 0); });
  ok("det-65-encabezado-sin-hueco", !hueco, hueco ? "el encabezado deja un renglón vacío (sin entrega ni importe a la vista)" : "sin renglones vacíos arriba");
});

// ── Cuarta pasada, vuelta 3: por donde NO se diseñó (el atajo y la guía en los casos raros) ──────────────────────────────
const primeraAccion = l => (l.match(/accion:\S+|imprimir/) || ["nada"])[0];
// (v10.84.94: admin en CTP sin máquina ya no tiene sólo la guía «Arrastra a CTP en el Tablero»: «A CTP» es la acción y Ctrl+Enter la hace,
//  como en cualquier etapa del detalle. Antes era det-66-guia-y-atajo-sin-botones, que afirmaba la guía e «Imprimir»)
await caso("det-66-admin-en-ctp-ctrl-enter-a-ctp", "caso=salidas&etapa=ctp&rol=admin", async p => {
  const guia = await guiaVisible(p, /Arrastra a CTP en el Tablero/);
  await p.keyboard.press("Control+Enter"); await espera(p, 300);
  const l = await log(p);
  ok("det-66-admin-en-ctp-ctrl-enter-a-ctp", !guia && /asignar_maquina/.test(l) && !/imprimir/.test(l), `admin en CTP sin máquina: ${guia ? "todavía dice «Arrastra…»; " : ""}Ctrl+Enter hace: ${primeraAccion(l)}`);
});
await caso("det-67-ctrl-enter-con-mas-abierto", "caso=salidas&rol=karla", async p => {
  const hay = await abrirMas(p);
  await p.keyboard.press("Control+Enter"); await espera(p, 300);
  const l = await log(p);
  ok("det-67-ctrl-enter-con-mas-abierto", hay && !/accion:|imprimir/.test(l) && (await p.getByRole("dialog").count()) === 1,
    `con «Más» abierto (el foco en su primera opción), Ctrl+Enter hace: ${primeraAccion(l)}`);
});
await caso("det-68-doble-ctrl-enter", "caso=salidas&rol=karla", async p => {
  await p.keyboard.press("Control+Enter"); await p.keyboard.press("Control+Enter"); await espera(p, 400);
  const n = ((await log(p)).match(/accion:deliver_with_invoice/g) || []).length;
  ok("det-68-doble-ctrl-enter", n === 1, `dos Ctrl+Enter seguidos: «Asignar Folio y Entregar» ${n} ${n === 1 ? "vez" : "veces"}`);
});
await caso("det-69-cambia-con-el-detalle-abierto", "caso=salidas&rol=karla", async p => {
  await p.evaluate(() => window.__cambiar({ invoice_folio: "F-200", invoice_type: "factura" })); await espera(p, 400);
  const n = await dlg(p).locator('button[aria-keyshortcuts="Control+Enter"]').evaluateAll(xs => xs.filter(x => x.offsetParent).map(x => x.textContent.trim()));
  const hay = await abrirMas(p); const t = hay ? await p.getByRole("menu").innerText() : "";
  if (hay) { await p.keyboard.press("Escape"); await espera(p, 250); }
  await p.keyboard.press("Control+Enter"); await espera(p, 300);
  const l = await log(p);
  ok("det-69-cambia-con-el-detalle-abierto", n.length === 1 && /Marcar como Entregada/.test(n[0]) && !/no pide factura/i.test(t) && /accion:deliver_only/.test(l) && !/deliver_with_invoice/.test(l),
    `le ponen folio con el detalle abierto: el atajo en ${n.join(" | ") || "ningún botón"}; «Poner en espera» ${/no pide factura/i.test(t) ? "SIGUE en «Más»" : "ya no sale"}; Ctrl+Enter hace: ${primeraAccion(l)}`);
});
await caso("det-70-ctrl-enter-con-foco-en-cerrar", "caso=salidas&rol=karla", async p => {
  await p.getByRole("button", { name: "Cerrar", exact: true }).last().focus();   // el del pie (arriba está la ×)
  await p.keyboard.press("Control+Enter"); await espera(p, 300);
  // desde v10.84.53 el detalle se queda abierto debajo de la ventana de la acción (antes se cerraba: cerrado 1 vez)
  const l = await log(p), cerrado = (l.match(/(^|\n)cerrado/g) || []).length;
  ok("det-70-ctrl-enter-con-foco-en-cerrar", /accion:deliver_with_invoice/.test(l) && cerrado === 0, `el foco en «Cerrar»: Ctrl+Enter hace ${primeraAccion(l)} (el detalle se cerró ${cerrado} vez/veces)`);
});
await caso("det-71-ctrl-enter-boton-apagado", "caso=maquila&rol=admin", async p => {
  // «Recibimos el Trabajo» apagado (falta el precio al cliente): el atajo nunca lo aprieta. Desde v10.84.49 hace «Editar», que
  // lo destraba (antes no hacía nada: la quinta critique pidió que la acción principal sea la que lo destraba)
  await p.keyboard.press("Control+Enter"); await espera(p, 300);
  const l = await log(p);
  ok("det-71-ctrl-enter-boton-apagado", !/accion:advance/.test(l) && /accion:edit\b/.test(l), `con la acción apagada, Ctrl+Enter hace: ${primeraAccion(l)}`);
});
const filasDelPie = p => dlg(p).evaluate(d => { const bs = [...d.lastElementChild.querySelectorAll("button")].filter(b => b.offsetParent);
  return [...new Set(bs.map(b => Math.round(b.getBoundingClientRect().top / 8)))].length; });
await caso("det-72-pie-admin-1366", "caso=salidas&rol=admin", async p => {
  const f = await filasDelPie(p);
  ok("det-72-pie-admin-1366", f <= 2, `admin en Salidas a 1366: renglones de botones en el pie: ${f}`);
});
await caso("det-73-pie-karla-1920", "caso=salidas&rol=karla", async p => {
  const f = await filasDelPie(p);
  ok("det-73-pie-karla-1920", f <= 2, `karla en Salidas a 1920: renglones de botones en el pie: ${f}`);
}, { width: 1920, height: 1080 });
await caso("det-74-en-espera", "caso=espera&rol=karla", async p => {
  const hay = await abrirMas(p); const t = hay ? await p.getByRole("menu").innerText() : "";
  if (hay) { await p.keyboard.press("Escape"); await espera(p, 250); }
  await p.keyboard.press("Control+Enter"); await espera(p, 300);
  const l = await log(p);
  ok("det-74-en-espera", !/no pide factura/i.test(t) && /imprimir/.test(l) && !/accion:/.test(l),
    `orden ya en espera: «Poner en espera» ${/no pide factura/i.test(t) ? "SALE OTRA VEZ en «Más»" : "no sale"}; Ctrl+Enter hace: ${primeraAccion(l)}`);
});
await caso("det-76-escape-de-mas-regresa-el-foco", "caso=salidas&rol=karla", async p => {
  // el bug que encontraron det-69 y det-74: Escape cerraba «Más» y el foco se iba al <body> (sin Tab atrapado ni Ctrl+Enter)
  await abrirMas(p); await p.keyboard.press("Escape"); await espera(p, 250);
  const r = await p.evaluate(() => { const a = document.activeElement; return { dentro: !!a?.closest('[role="dialog"]'), quien: a?.getAttribute("aria-label") || a?.tagName }; });
  const abierto = (await p.getByRole("dialog").count()) === 1;
  await p.keyboard.press("Tab"); await espera(p, 100);
  const trasTab = await p.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));
  ok("det-76-escape-de-mas-regresa-el-foco", r.dentro && /Más acciones/.test(r.quien) && abierto && trasTab,
    `Escape cierra «Más»: el foco queda en ${r.quien}${r.dentro ? "" : " (FUERA del diálogo)"}; el detalle ${abierto ? "sigue abierto" : "SE CERRÓ"}; Tab ${trasTab ? "sigue dentro" : "SE SALE al tablero"}`);
});
// ── vuelta 4: lo que podían romper los arreglos de la vuelta 3 ─────────────────────────────────────────────────────────
await caso("det-77-mas-se-cierra-con-clic-fuera", "caso=salidas&rol=karla", async p => {
  await abrirMas(p);
  await dlg(p).getByText("Especificaciones", { exact: false }).first().click(); await espera(p, 250);
  const menu = await p.getByRole("menu").count();
  await p.keyboard.press("Control+Enter"); await espera(p, 300);
  const l = await log(p);
  ok("det-77-mas-se-cierra-con-clic-fuera", menu === 0 && /accion:deliver_with_invoice/.test(l), `clic fuera de «Más»: el menú ${menu ? "SIGUE abierto" : "se cierra"}; luego Ctrl+Enter hace: ${primeraAccion(l)}`);
});
await caso("det-78-vendedor-ajeno-sin-atajo", "caso=salidas&rol=vendedor&login=otro", async p => {
  await p.keyboard.press("Control+Enter"); await espera(p, 300);
  const l = await log(p), n = await dlg(p).locator("[aria-keyshortcuts]").count();
  ok("det-78-vendedor-ajeno-sin-atajo", !/accion:|imprimir/.test(l) && n === 0 && (await p.getByRole("dialog").count()) === 1,
    `un vendedor con la orden de otro: Ctrl+Enter hace ${primeraAccion(l)}; botones con atajo: ${n}`);
});
await caso("det-79-enter-normal-en-mas", "caso=salidas&rol=karla", async p => {
  await abrirMas(p); await p.keyboard.press("Enter"); await espera(p, 300);
  const l = await log(p);
  ok("det-79-enter-normal-en-mas", /accion:snooze_invoice/.test(l), `Enter (sin Ctrl) en la opción enfocada de «Más» hace: ${primeraAccion(l)}`);
});
await caso("det-75-guia-produccion-lista", "caso=salidas&etapa=ready&rol=produccion", async p => {
  const vis = await guiaVisible(p, /Arrastra esta orden a una máquina/);
  ok("det-75-guia-produccion-lista", vis, `producción con la orden lista para imprimir: la guía ${vis ? "se ve" : "NO se ve"}`);
});

// ── v10.84.49: la quinta critique (revisor independiente, 23/40), lo urgente ──────────────────────────────────────────────
// El «#HEX» de un Pantone escribe en el catálogo de TODAS las órdenes: no se guarda a medio teclear, y lo que se guarda es lo
// que la persona terminó de escribir.
const campoHex = p => dlg(p).locator('input[type="text"][placeholder="#HEX"]').first();
const teclear = async (p, txt) => { await campoHex(p).click(); for (const ch of txt) { await p.keyboard.type(ch); await espera(p, 80); } };
const guardados = async p => ((await log(p)).match(/rpc:upsert_pantone [^\n]*/g) || []);
await caso("det-80-hex-no-guarda-a-medias", "caso=pantone&rol=german", async p => {
  await teclear(p, "ff0000"); await espera(p, 300);
  const antes = await guardados(p);
  await p.keyboard.press("Enter"); await espera(p, 300);
  const g = await guardados(p);
  ok("det-80-hex-no-guarda-a-medias", antes.length === 0 && g.length === 1 && /PANTONE 7621 C #ff0000$/.test(g[0]),
    `teclear «ff0000» guardó antes de Enter: ${antes.join(" | ") || "nada"}; con Enter: ${g.slice(antes.length).join(" | ") || "nada"}`);
});
await caso("det-81-hex-invalido-lo-dice", "caso=pantone&rol=german", async p => {
  await teclear(p, "12zz"); await p.keyboard.press("Enter"); await espera(p, 300);
  const t = await textoDlg(p), g = await guardados(p);
  ok("det-81-hex-invalido-lo-dice", g.length === 0 && /6 (dígitos|caracteres)/i.test(t), `«12zz» + Enter: ${g.length ? "GUARDÓ " + g.join(" | ") : "no guarda"}; ${/6 (dígitos|caracteres)/i.test(t) ? "dice cómo va" : "NO dice qué está mal"}`);
});
await caso("det-82-hex-con-nombre", "caso=pantone&rol=german", async p => {
  const n = await campoHex(p).evaluate(el => el.getAttribute("aria-label") || (el.labels && el.labels[0] ? el.labels[0].textContent : "") || "");
  ok("det-82-hex-con-nombre", /7621/.test(n), `el campo del HEX se llama: «${n || "(sin nombre)"}»`);
});
await caso("det-83-hex-pegado", "caso=pantone&rol=german", async p => {
  await campoHex(p).fill("#7A2E8C"); await p.keyboard.press("Tab"); await espera(p, 300);
  const g = await guardados(p);
  ok("det-83-hex-pegado", g.length === 1 && /#7a2e8c$/.test(g[0]), `pegar «#7A2E8C» y salir del campo guardó: ${g.join(" | ") || "nada"}`);
});
await caso("det-84-hex-la-base-rechaza", "caso=pantone&rol=german&falla=pantone", async p => {
  await teclear(p, "ff0000"); await p.keyboard.press("Enter"); await espera(p, 400);
  const t = await textoDlg(p), m = await peoresContrastes(p);
  const v = await campoHex(p).count() ? await campoHex(p).inputValue() : "(el campo desapareció)";
  ok("det-84-hex-la-base-rechaza", /No se pudo guardar/.test(t) && /ff0000/i.test(v) && m.length === 0,
    `la base rechaza: ${/No se pudo guardar/.test(t) ? "lo dice" : "NO lo dice"}; el campo conserva «${v}»; contraste: ${m.slice(0, 2).join(" · ") || "bien"}`);
});
await caso("det-85-selector-no-guarda-al-arrastrar", "caso=pantone&rol=german", async p => {
  const c = dlg(p).locator('input[type="color"]').first();
  const poner = v => c.evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); }, v);
  for (const v of ["#110000", "#880000", "#ff0000"]) { await poner(v); await espera(p, 450); }
  const antes = await guardados(p);
  await c.evaluate(el => el.dispatchEvent(new Event("change", { bubbles: true }))); await espera(p, 300);
  const g = await guardados(p);
  ok("det-85-selector-no-guarda-al-arrastrar", antes.length === 0 && g.length === 1 && /#ff0000$/.test(g[0]),
    `arrastrar en el selector (con pausas) guardó: ${antes.join(" | ") || "nada"}; al soltar: ${g.slice(antes.length).join(" | ") || "nada"}`);
});
// el botón que no se puede apretar se ve apagado, dice por qué, y la acción principal es la que lo destraba
await caso("det-86-boton-apagado-se-ve-apagado", "caso=maquila&rol=admin", async p => {
  const r = await dlg(p).evaluate(d => { const b = [...d.querySelectorAll("button")].find(x => /Recibimos el Trabajo/.test(x.textContent)); if (!b) return null;
    const m = getComputedStyle(b).backgroundColor.match(/[\d.]+/g).map(Number); const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    return { apagado: b.disabled, lum: 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]), cursor: getComputedStyle(b).cursor, atajo: b.getAttribute("aria-keyshortcuts") }; });
  const t = await textoDlg(p);
  ok("det-86-boton-apagado-se-ve-apagado", !!r && r.apagado && r.lum > 0.6 && r.cursor === "not-allowed" && !r.atajo && /Falta[^\n]*precio/i.test(t),
    r ? `«Recibimos el Trabajo» apagado: fondo ${r.lum > 0.6 ? "claro" : "OSCURO, parece activo"}, cursor ${r.cursor}, atajo ${r.atajo || "ninguno"}; ${/Falta[^\n]*precio/i.test(t) ? "dice qué falta" : "NO dice qué falta"}` : "no encontré el botón");
});
await caso("det-87-editar-destraba-admin", "caso=maquila&rol=admin", async p => {
  const n = await dlg(p).locator('button[aria-keyshortcuts="Control+Enter"]').evaluateAll(xs => xs.filter(x => x.offsetParent).map(x => x.textContent.trim()));
  await p.keyboard.press("Control+Enter"); await espera(p, 300);
  const l = await log(p);
  ok("det-87-editar-destraba-admin", n.length === 1 && /Editar/.test(n[0]) && /accion:edit\b/.test(l), `falta el precio: el atajo en ${n.join(" | ") || "ningún botón"}; Ctrl+Enter hace: ${primeraAccion(l)}`);
});
await caso("det-88-editar-maquila-destraba-secretaria", "caso=maquila&rol=secretaria", async p => {
  const n = await dlg(p).locator('button[aria-keyshortcuts="Control+Enter"]').evaluateAll(xs => xs.filter(x => x.offsetParent).map(x => x.textContent.trim()));
  ok("det-88-editar-maquila-destraba-secretaria", n.length === 1 && /Editar Maquila/.test(n[0]), `secretaria, falta el precio: el atajo en ${n.join(" | ") || "ningún botón"}`);
});
// el historial que no carga NO es un historial vacío, y lo que enseña se lee
await caso("det-89-historial-error-no-es-vacio", "caso=factura&rol=admin&falla=historial1", async p => {
  await dlg(p).getByRole("button", { name: /Historial de cambios/ }).click(); await espera(p, 300);
  const t1 = await textoDlg(p);
  const hay = await dlg(p).getByRole("button", { name: /Reintentar/ }).count();
  if (hay) { await dlg(p).getByRole("button", { name: /Reintentar/ }).click(); await espera(p, 300); }
  const t2 = await textoDlg(p);
  ok("det-89-historial-error-no-es-vacio", /No se pudo cargar/.test(t1) && !/Sin cambios registrados/.test(t1) && hay > 0 && /Precio/.test(t2),
    `el historial no carga: ${/Sin cambios registrados/.test(t1) ? "dice «Sin cambios registrados» (MIENTE)" : /No se pudo cargar/.test(t1) ? "lo dice" : "no dice nada"}; «Reintentar» ${hay ? "sí" : "NO"}; luego ${/Precio/.test(t2) ? "carga" : "sigue sin cargar"}`);
});
await caso("det-90-historial-se-lee", "caso=factura&rol=admin", async p => {
  await dlg(p).getByRole("button", { name: /Historial de cambios/ }).click(); await espera(p, 300);
  const m = await peoresContrastes(p);
  const riel = await dlg(p).evaluate(d => [...d.querySelectorAll("div")].some(x => parseFloat(getComputedStyle(x).borderLeftWidth) >= 2 && getComputedStyle(x).borderLeftStyle !== "none"));
  ok("det-90-historial-se-lee", m.length === 0 && !riel, `historial abierto: contraste ${m.slice(0, 3).join(" · ") || "bien"}; riel a la izquierda: ${riel ? "SÍ" : "no"}`);
});
await caso("det-91-tiempo-por-etapa-se-lee", "caso=salidas&rol=karla", async p => {
  await dlg(p).getByRole("button", { name: /Tiempo por etapa/ }).click(); await espera(p, 300);
  const m = await peoresContrastes(p);
  ok("det-91-tiempo-por-etapa-se-lee", m.length === 0, `«Tiempo por etapa» abierto: ${m.slice(0, 3).join(" · ") || "todo se lee"}`);
});
// v10.84.175 — con una bitácora de verdad, dentro del detalle real, en las dos pantallas de Marcelo: se lee, nada se sale y lo de abajo del panel se alcanza
for (const [n, viewport] of [["1366", { width: 1366, height: 768 }], ["1920", { width: 1920, height: 1080 }]]) {
  await caso("det-237-tiempo-por-etapa-con-bitacora-" + n, "caso=tiempos&rol=admin", async p => {
    await dlg(p).getByRole("button", { name: /Tiempo por etapa/ }).click(); await espera(p, 300);
    const m = await peoresContrastes(p), t = (await textoDlg(p)).replace(/\s+/g, " ");
    const fuera = await dlg(p).evaluate(d => { const c = d.getBoundingClientRect(); return [...d.querySelectorAll("span,div")].filter(e => [...e.childNodes].some(x => x.nodeType === 3 && x.textContent.trim()) && e.getClientRects().length).filter(e => { const q = document.createRange(); q.selectNodeContents(e); const r = q.getBoundingClientRect(); return r.right > c.right + 1; }).map(e => e.textContent.trim().slice(0, 30)); });
    ok("det-237-tiempo-por-etapa-con-bitacora-" + n, m.length === 0 && fuera.length === 0 && /Noemí[^·]{0,40}validó/.test(t) && /Gerardo[^·]{0,40}validó/.test(t) && /Razón: cambio de medida/.test(t) && /Printmaster 74/.test(t) && /Polar 115/.test(t) && !/aquí ahora/.test(t),
      `contraste: ${m.slice(0, 3).join(" · ") || "bien"}; se sale: ${fuera.slice(0, 3).join(" · ") || "nada"}; ${(t.match(/Tiempo por etapa.{0,160}/) || [""])[0]}`);
  }, viewport);
}
// v10.84.176 — al abrirlo se ve (Marcelo, 4-nov: «para que sea visible»): el botón queda hasta abajo del cuerpo del detalle y el panel se abría abajo de la orilla; otro desplazamiento para llegar a Noemí y Gerardo.
//   Medido con elementFromPoint: lo que un recorte tapa, un boundingBox no lo ve. Y el botón sigue a la vista: con un panel más alto que el cuerpo, el panel no lo saca de la pantalla.
await caso("det-238-al-abrir-tiempo-por-etapa-se-ve", "caso=tiempos&rol=admin", async p => {
  const b = dlg(p).getByRole("button", { name: /Tiempo por etapa/ });
  await b.evaluate(x => x.scrollIntoView({ block: "end", behavior: "instant" })); await espera(p, 200);
  await b.click(); await espera(p, 300);
  const visto = await dlg(p).evaluate(d => { const seVe = e => { if (!e) return false; const r = e.getBoundingClientRect(), x = r.left + Math.min(r.width, 40) / 2, y = r.top + r.height / 2; const h = document.elementFromPoint(x, y); return !!h && (e === h || e.contains(h)); };   /* el renglón o algo suyo: un contenedor que lo envuelve no dice que se vea (lo destapó el sabotaje) */
    const pinta = re => [...d.querySelectorAll("span")].find(s => re.test(s.textContent.trim()) && !s.children.length);
    return { boton: seVe([...d.querySelectorAll("button")].find(x => /Tiempo por etapa/.test(x.textContent))), etapa: seVe(d.querySelector('[data-etapa="draft"]')), noemi: seVe(pinta(/^Noemí$/)), gerardo: seVe(pinta(/^Gerardo$/)) }; });
  ok("det-238-al-abrir-tiempo-por-etapa-se-ve", visto.boton && visto.etapa && visto.noemi && visto.gerardo, JSON.stringify(visto));
});
// v10.84.177 — P1 4 de su crítica: «hay que ir por él». El encabezado dice cuánto lleva; a Dirección, el panel va arriba y su resumen se ve sin bajar; abierto se recuerda entre órdenes
const yDe = (p, re) => dlg(p).evaluate((d, src) => { const r = new RegExp(src, "i"); const e = [...d.querySelectorAll("*")].find(x => !x.children.length && r.test(x.textContent.trim())); return e ? Math.round(e.getBoundingClientRect().top) : null; }, re.source);
await caso("det-239-el-encabezado-dice-cuanto-lleva", "caso=tiemposviva&rol=admin", async p => {
  const t = await encabezado(p), d = (await textoDlg(p)).replace(/\s+/g, " ");
  ok("det-239-el-encabezado-dice-cuanto-lleva", /Le toca a\s*Gerardo/.test(t) && /lleva /.test(t) && /lleva \S+( \S+)? en Máquina/.test(d), `«${String(t).slice(-200)}»`);
});
await caso("det-240-en-maquila-dice-con-quien", "caso=tiemposmaquila&rol=admin", async p => {
  const t = await encabezado(p), d = (await textoDlg(p)).replace(/\s+/g, " ");
  ok("det-240-en-maquila-dice-con-quien", /lleva /.test(t) && /lleva \S+( \S+)? con MAKILA/.test(d), `«${String(t).slice(-200)}»`);
});
await caso("det-241-terminada-no-dice-que-lleva", "caso=tiempos&rol=admin", async p => {
  const t = await encabezado(p);
  ok("det-241-terminada-no-dice-que-lleva", !/lleva /.test(t), `«${String(t).slice(-200)}»`);
});
await caso("det-242-a-quien-no-es-suya-no-se-le-dice", "caso=tiemposviva&rol=vendedor&login=otro", async p => {
  const t = await textoDlg(p);
  ok("det-242-a-quien-no-es-suya-no-se-le-dice", !/lleva |hábiles/.test(t), `«${(t.match(/.{30}(lleva |hábiles).{20}/) || ["no lo dice"])[0]}»`);
});
await caso("det-243-a-direccion-arriba-y-se-ve-sin-bajar", "caso=tiempos&rol=admin", async p => {
  const yBoton = await dlg(p).getByRole("button", { name: /Tiempo por etapa/ }).evaluate(b => Math.round(b.getBoundingClientRect().top)), yProducto = await yDe(p, /^Producto$/);
  const seVe = await dlg(p).evaluate(d => { const e = d.querySelector("[data-resumen]"); if (!e) return false; const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + 20, r.top + 6); return !!h && (e === h || e.contains(h)); });
  ok("det-243-a-direccion-arriba-y-se-ve-sin-bajar", yBoton < yProducto && seVe, `botón y=${yBoton}, «Producto» y=${yProducto}, el resumen se ve: ${seVe}`);
});
await caso("det-244-a-los-demas-se-queda-abajo", "caso=tiempos&rol=karla", async p => {
  const yBoton = await dlg(p).getByRole("button", { name: /Tiempo por etapa/ }).evaluate(b => Math.round(b.getBoundingClientRect().top)), yProducto = await yDe(p, /^Producto$/);
  ok("det-244-a-los-demas-se-queda-abajo", yBoton > yProducto, `botón y=${yBoton}, «Producto» y=${yProducto}`);
});
const reabrir = async p => { await dlg(p).getByRole("button", { name: /^Cerrar$/ }).first().click(); await espera(p, 300); await p.click("#abrir-detalle"); await espera(p, 500); };
await caso("det-245-abierto-se-recuerda-entre-ordenes", "caso=tiempos&rol=admin", async p => {
  await dlg(p).getByRole("button", { name: /Tiempo por etapa/ }).click(); await espera(p, 200);
  await reabrir(p);
  const t = await textoDlg(p), a = await dlg(p).getByRole("button", { name: /Tiempo por etapa/ }).getAttribute("aria-expanded");
  await dlg(p).getByRole("button", { name: /Tiempo por etapa/ }).click(); await espera(p, 200);
  await reabrir(p);
  const a2 = await dlg(p).getByRole("button", { name: /Tiempo por etapa/ }).getAttribute("aria-expanded");
  ok("det-245-abierto-se-recuerda-entre-ordenes", /Sólo cuenta el horario/.test(t) && a === "true" && a2 === "false", `abierto al volver: ${a}; cerrado al volver: ${a2}`);
});
// recordarlo no mueve la ventana: a quien lo tiene abajo no le salta el detalle al abrir otra orden
await caso("det-246-recordado-no-desplaza-al-abrir", "caso=tiempos&rol=karla", async p => {
  await dlg(p).getByRole("button", { name: /Tiempo por etapa/ }).click(); await espera(p, 200);
  await reabrir(p);
  const arriba = await dlg(p).evaluate(d => [...d.querySelectorAll("div")].filter(e => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map(e => e.scrollTop)[0]);
  ok("det-246-recordado-no-desplaza-al-abrir", arriba === 0, `el cuerpo quedó en ${arriba}`);
});
// «Más» es un menú: las flechas se mueven, y Tab lo cierra sin perder el foco
await caso("det-92-flechas-en-mas", "caso=salidas&rol=admin", async p => {
  await abrirMas(p);
  const foco = () => p.evaluate(() => { const xs = [...document.querySelectorAll('[role="menuitem"]')]; return xs.indexOf(document.activeElement) + "/" + xs.length; });
  const f0 = await foco(); await p.keyboard.press("ArrowDown"); const f1 = await foco();
  await p.keyboard.press("End"); const f2 = await foco(); await p.keyboard.press("Home"); const f3 = await foco();
  await p.keyboard.press("ArrowUp"); const f4 = await foco();
  const n = Number(f0.split("/")[1]);
  ok("det-92-flechas-en-mas", n >= 2 && f0.startsWith("0/") && f1.startsWith("1/") && f2.startsWith((n - 1) + "/") && f3.startsWith("0/") && f4.startsWith((n - 1) + "/"),
    `foco: al abrir ${f0}, ↓ ${f1}, Fin ${f2}, Inicio ${f3}, ↑ ${f4}`);
});
await caso("det-93-tab-cierra-mas", "caso=salidas&rol=karla", async p => {
  await abrirMas(p); await p.keyboard.press("Tab"); await espera(p, 250);
  const menu = await p.getByRole("menu").count();
  const r = await p.evaluate(() => { const a = document.activeElement; return { dentro: !!a?.closest('[role="dialog"]'), quien: a?.getAttribute("aria-label") || a?.textContent?.trim().slice(0, 20) || a?.tagName }; });
  ok("det-93-tab-cierra-mas", menu === 0 && r.dentro, `Tab con «Más» abierto: el menú ${menu ? "SIGUE abierto" : "se cierra"}; el foco en ${r.quien}${r.dentro ? "" : " (FUERA del diálogo)"}`);
});
await caso("det-94-importe-sin-iva", "caso=factura&rol=admin", async p => {
  const t = await dlg(p).evaluate(d => d.firstElementChild.innerText);
  ok("det-94-importe-sin-iva", /\$5,649\.00\s*sin IVA/.test(t), `el importe arriba: ${(t.match(/\$[\d,]+\.\d\d[^\n·]*/) || ["(no está)"])[0].trim()}`);
});
await caso("det-96-hex-sobrevive-una-actualizacion", "caso=pantone&rol=german", async p => {
  // la vuelta 2 lo encontró: Row y Seccion se definían DENTRO del detalle y cada render volvía a montar lo de adentro; con la
  // orden que se actualiza mientras se escribe (el tiempo real), se perdía lo escrito en el «#HEX»
  await teclear(p, "7a2e");
  await p.evaluate(() => window.__cambiar({ notes: "la actualizó otra persona" })); await espera(p, 300);
  const v = await campoHex(p).count() ? await campoHex(p).inputValue() : "(el campo desapareció)";
  const foco = await p.evaluate(() => document.activeElement?.getAttribute("aria-label") || document.activeElement?.tagName);
  ok("det-96-hex-sobrevive-una-actualizacion", v === "7a2e" && /HEX/.test(foco), `escribiendo «7a2e», llega una actualización: el campo tiene «${v}» y el foco está en ${foco}`);
});
// ── v10.84.49, vuelta 3: por donde no se diseñó (el «#HEX») ─────────────────────────────────────────────────────────────
await caso("det-97-hex-doble-enter", "caso=pantone&rol=german", async p => {
  await teclear(p, "ff0000"); await p.keyboard.press("Enter"); await p.keyboard.press("Enter"); await espera(p, 400);
  const g = await guardados(p);
  ok("det-97-hex-doble-enter", g.length === 1, `doble Enter guardó ${g.length} vez/veces: ${g.join(" | ")}`);
});
await caso("det-98-hex-corto-con-enter", "caso=pantone&rol=german", async p => {
  await teclear(p, "#FFF"); await p.keyboard.press("Enter"); await espera(p, 300);
  const g = await guardados(p);
  ok("det-98-hex-corto-con-enter", g.length === 1 && /#ffffff$/.test(g[0]), `«#FFF» + Enter (el atajo de 3 dígitos, a propósito): ${g.join(" | ") || "nada"}`);
});
await caso("det-99-hex-corto-al-salir", "caso=pantone&rol=german", async p => {
  await teclear(p, "fff"); await p.keyboard.press("Tab"); await espera(p, 300);
  const g = await guardados(p), t = await textoDlg(p);
  ok("det-99-hex-corto-al-salir", g.length === 0 && /6 dígitos/.test(t), `«fff» y salir del campo: ${g.length ? "GUARDÓ " + g.join(" | ") : "no guarda"}; ${/6 dígitos/.test(t) ? "dice cómo va" : "NO dice nada"}`);
});
await caso("det-100-hex-esc-no-pierde", "caso=pantone&rol=german", async p => {
  await teclear(p, "7a2e"); await p.keyboard.press("Escape"); await espera(p, 300);
  const abierto = await p.getByRole("dialog").count(), g = await guardados(p);
  const v = abierto && await campoHex(p).count() ? await campoHex(p).inputValue() : "(cerrado)";
  ok("det-100-hex-esc-no-pierde", abierto === 1 && v === "7a2e" && g.length === 0, `escribiendo «7a2e», Esc: el detalle ${abierto ? "sigue" : "SE CERRÓ"}, el campo tiene «${v}», guardó ${g.length}`);
});
// el mismo campo en la FORMA de la orden (PantoneInput): el mismo bug, el mismo arreglo
const campoHexForma = p => p.locator('input[type="text"][placeholder="#HEX"]').first();
await caso("det-101-forma-hex-no-guarda-a-medias", "pantoneinput=1", async p => {
  await campoHexForma(p).click(); for (const ch of "ff0000") { await p.keyboard.type(ch); await espera(p, 80); }
  const antes = await guardados(p); await p.keyboard.press("Enter"); await espera(p, 300);
  const g = await guardados(p);
  ok("det-101-forma-hex-no-guarda-a-medias", antes.length === 0 && g.length === 1 && /PANTONE 7621 C #ff0000$/.test(g[0]),
    `en la forma, teclear «ff0000» guardó antes de Enter: ${antes.join(" | ") || "nada"}; con Enter: ${g.slice(antes.length).join(" | ") || "nada"}`);
});
await caso("det-102-forma-hex-la-base-rechaza", "pantoneinput=1&falla=pantone", async p => {
  await campoHexForma(p).click(); for (const ch of "ff0000") { await p.keyboard.type(ch); await espera(p, 80); }
  await p.keyboard.press("Enter"); await espera(p, 400);
  const t = await p.evaluate(() => document.body.innerText);
  const v = await campoHexForma(p).count() ? await campoHexForma(p).inputValue() : "(el campo desapareció)";
  ok("det-102-forma-hex-la-base-rechaza", /No se pudo guardar/.test(t) && v === "ff0000", `en la forma, la base rechaza: ${/No se pudo guardar/.test(t) ? "lo dice" : "NO lo dice"}; el campo conserva «${v}»`);
});
// ── v10.84.50: que el detalle sepa lo que sabe la ficha (las alertas, la máquina, a quién le toca, reimprimir) ─────────────
// el texto del encabezado del detalle, en un renglón (innerText separa con saltos los elementos de un inline-flex)
const textoArriba = p => dlg(p).evaluate(d => d.firstElementChild.innerText.replace(/\s+/g, " "));
await caso("det-103-alertas-arriba", "caso=alertas&rol=admin", async p => {
  const t = await textoArriba(p);
  const faltan = ["RETRASO", "Urgente", "Reimprimir · v1 obsoleta"].filter(x => !t.toLowerCase().includes(x.toLowerCase()));
  ok("det-103-alertas-arriba", !faltan.length, faltan.length ? "le faltan arriba (la ficha sí las dice): " + faltan.join(", ") : "RETRASO, Urgente y Reimprimir arriba, como en la ficha");
});
await caso("det-104-maquila-falta-arriba", "caso=maquila&rol=secretaria", async p => {
  const t = await textoArriba(p);
  ok("det-104-maquila-falta-arriba", /Falta precio/i.test(t), /Falta precio/i.test(t) ? "arriba dice qué le falta a la maquila" : "arriba NO dice que falta el precio (la ficha sí)");
});
await caso("det-105-maquina-y-reloj", "caso=alertas&rol=produccion", async p => {
  const t = await textoArriba(p);
  // v10.84.159 — o DESDE CUÁNDO, si entró antes de hoy (det-205): la prueba pedía horas y minutos, que era el formato y no lo que significa
  const reloj = /\d+\s*(m|min|h|d)\b|desde (ayer|el [^:]+?) \d{1,2}:\d{2}/.test(t.replace(/Entrega[^\n·]*/, ""));
  ok("det-105-maquina-y-reloj", /Printmaster 74/.test(t) && reloj, `arriba: ${/Printmaster 74/.test(t) ? "la máquina" : "SIN la máquina"} y ${reloj ? "cuánto lleva" : "SIN el tiempo"}`);
});
await caso("det-106-le-toca-a", "caso=salidas&etapa=ctp&rol=admin", async p => {
  const t = await textoArriba(p);
  ok("det-106-le-toca-a", /Le toca a Germán/.test(t), /Le toca a/.test(t) ? "dice a quién le toca: " + (t.match(/Le toca a [^\n·]*/) || [""])[0] : "NO dice a quién le toca");
});
await caso("det-107-entregada-no-le-toca", "caso=factura&rol=admin", async p => {
  const t = await textoArriba(p);
  ok("det-107-entregada-no-le-toca", !/Le toca a/.test(t), /Le toca a/.test(t) ? "una orden ENTREGADA dice a quién le toca" : "entregada: no dice a quién le toca");
});
await caso("det-108-reimprimir", "caso=alertas&rol=admin", async p => {
  const n = await dlg(p).getByRole("button", { name: /Reimprimir/ }).count();
  ok("det-108-reimprimir", n === 1, n ? "el botón dice «Reimprimir»" : "con la copia impresa obsoleta, el botón sigue diciendo «Imprimir»");
});
await caso("det-109-alertas-se-leen", "caso=alertas&rol=admin", async p => {
  const m = await peoresContrastes(p);
  ok("det-109-alertas-se-leen", m.length === 0, m.length ? m.slice(0, 3).join(" · ") : "todo se lee (≥ 4.5:1)");
});
await caso("det-111-le-toca-al-vendedor-de-la-maquila", "caso=maquila&rol=karla&agente=Genaro", async p => {
  // como la ficha (orderResponsible): la maquila de un vendedor con usuario le toca a él, no a Lupita
  const t = await textoArriba(p);
  ok("det-111-le-toca-al-vendedor-de-la-maquila", /Le toca a Genaro/.test(t), "la maquila de Genaro: " + ((t.match(/Le toca a [^\n·]*/) || ["no dice a quién le toca"])[0]));
});
// ── v10.84.50, vuelta 3: por donde no se diseñó ─────────────────────────────────────────────────────────────────────
await caso("det-112-en-espera-sin-repetir", "caso=espera&rol=karla", async p => {
  const t = await textoArriba(p);
  // desde v10.84.54 «En espera» SÍ va arriba (la segunda revisión independiente: arriba decía RETRASO y la espera sólo en el pie)
  ok("det-112-en-espera-sin-repetir", /En espera/.test(t) && !/Le toca a/.test(t), `en espera: arriba ${/En espera/.test(t) ? "lo dice" : "NO dice que está en espera"}; ${/Le toca a/.test(t) ? "dice a quién le toca (está detenida)" : "no dice a quién le toca"}`);
});
await caso("det-113-cancelada-sin-pendientes", "caso=cancelada&rol=admin", async p => {
  const t = await textoArriba(p);
  ok("det-113-cancelada-sin-pendientes", !/Le toca a|RETRASO/.test(t), /Le toca a|RETRASO/.test(t) ? "una orden CANCELADA dice: " + (t.match(/Le toca a [^·]*|RETRASO/) || [""])[0] : "cancelada: ni retraso ni a quién le toca");
});
await caso("det-114-todas-las-alertas-1366", "caso=todas&rol=admin", async p => {
  const r = await dlg(p).evaluate(d => ({ enc: d.firstElementChild.getBoundingClientRect().height, total: d.getBoundingClientRect().height }));
  const m = await peoresContrastes(p), t = await textoArriba(p);
  const faltan = ["RETRASO", "Sin logo SYGMA", "Reimprimir · v3 obsoleta", "Devuelta", "Editada tras facturar", "Re-trabajo", "Facturar a"].filter(x => !t.includes(x));
  ok("det-114-todas-las-alertas-1366", r.enc <= r.total * 0.5 && !m.length && !faltan.length,
    `todas las alertas a 1366: encabezado ${Math.round(r.enc)} de ${Math.round(r.total)} px; ${faltan.length ? "faltan " + faltan.join(", ") : "están todas"}; contraste ${m.slice(0, 2).join(" · ") || "bien"}`);
});
await caso("det-115-reimprimir-se-quita-en-vivo", "caso=alertas&rol=admin", async p => {
  await p.evaluate(() => window.__cambiar({ needs_reprint: false })); await espera(p, 300);
  const t = await textoArriba(p), n = await dlg(p).getByRole("button", { name: /Reimprimir/ }).count();
  ok("det-115-reimprimir-se-quita-en-vivo", !/Reimprimir/.test(t) && n === 0, `ya reimpresa (con el detalle abierto): arriba ${/Reimprimir/.test(t) ? "SIGUE «Reimprimir»" : "ya no lo dice"}; el botón ${n ? "SIGUE «Reimprimir»" : "dice «Imprimir»"}`);
});
await caso("det-110-encabezado-no-se-come-el-cuerpo", "caso=alertas&rol=admin", async p => {
  const r = await dlg(p).evaluate(d => ({ enc: d.firstElementChild.getBoundingClientRect().height, total: d.getBoundingClientRect().height }));
  ok("det-110-encabezado-no-se-come-el-cuerpo", r.enc <= r.total * 0.42, `a 1366, el encabezado mide ${Math.round(r.enc)} de ${Math.round(r.total)} px`);
});
await caso("det-95-rotulo-nombre-interno", "caso=factura&rol=admin", async p => {
  // el elemento que TIENE el texto (no el contenedor de afuera, cuyo textContent también es «Nombre interno»: así pasaba sin deber)
  const px = await dlg(p).evaluate(d => { const e = [...d.querySelectorAll("*")].find(x => [...x.childNodes].some(n => n.nodeType === 3 && /Nombre interno/i.test(n.textContent))); return e ? parseFloat(getComputedStyle(e).fontSize) : 0; });
  ok("det-95-rotulo-nombre-interno", px >= 10, `«Nombre interno» a ${px} px (los rótulos de la app: 10 px)`);
});

// ── v10.84.51: un solo juego de acciones (la quinta critique: la ficha y el detalle tenían acciones distintas) ────────────
const textoMas = async p => (await abrirMas(p)) ? await p.getByRole("menu").innerText() : "";
await caso("det-116-mas-tiene-lo-de-la-ficha", "caso=salidas&rol=admin", async p => {
  const t = await textoMas(p);
  const faltan = ["Poner en espera", "Duplicar", "Cancelar orden", "Borrar orden"].filter(x => !t.includes(x));
  ok("det-116-mas-tiene-lo-de-la-ficha", !faltan.length, faltan.length ? "admin en Salidas: a «Más» le falta lo que la ficha sí ofrece: " + faltan.join(", ") : "«Más» ofrece lo mismo que la ficha");
});
await caso("det-117-mas-con-las-palabras-de-la-ficha", "caso=salidas&rol=karla", async p => {
  const t = await textoMas(p);
  ok("det-117-mas-con-las-palabras-de-la-ficha", /El cliente no pide factura/.test(t) && !/Poner en espera: no ha pedido/.test(t),
    /El cliente no pide factura/.test(t) ? "«El cliente no pide factura», como en la ficha" : "dice otra cosa que la ficha: " + t.split("\n")[0]);
});
await caso("det-118-recordar-al-responsable", "caso=salidas&etapa=ctp&rol=karla", async p => {
  // desde v10.84.54 «Recordar» va a la vista en el pie (antes en «Más»), como en la ficha
  const b = dlg(p).getByRole("button", { name: /Recordar a Germán/ });
  const hay = await b.count();
  let l = "";
  if (hay) { await b.click(); await espera(p, 300); l = await log(p); }
  ok("det-118-recordar-al-responsable", /accion:nudge_responsible/.test(l), hay ? "«Recordar a Germán» " + (/nudge/.test(l) ? "le avisa" : "NO hace nada") : "Karla ve una orden de Germán y no puede recordarle (la ficha sí)");
});
await caso("det-119-registrar-merma", "caso=alertas&rol=produccion", async p => {
  const t = await textoMas(p);
  let l = "";
  if (/Registrar merma/.test(t)) { await p.getByRole("menuitem", { name: /Registrar merma/ }).click(); await espera(p, 300); l = await log(p); }
  ok("det-119-registrar-merma", /accion:waste/.test(l), /Registrar merma/.test(t) ? "«Registrar merma» " + (/waste/.test(l) ? "la pide" : "NO hace nada") : "producción en máquina no puede registrar merma desde el detalle (la ficha sí)");
});
await caso("det-120-avisar-falta-archivo", "caso=web&rol=preprensa", async p => {
  const t = await textoMas(p);
  ok("det-120-avisar-falta-archivo", /falta archivo/i.test(t), /falta archivo/i.test(t) ? "un pedido web sin archivo: «Avisar a Lupita: falta archivo»" : "pedido web sin archivo: no hay cómo avisar a Lupita (la ficha sí)");
});
await caso("det-121-agregar-nota", "caso=factura&rol=admin", async p => {
  const campo = dlg(p).getByRole("textbox", { name: /nota/i }).first();
  const hay = await campo.count();
  if (hay) { await campo.fill("Llamar antes de entregar"); await campo.press("Enter"); await espera(p, 300); }
  const l = await log(p), abierto = await p.getByRole("dialog").count();
  ok("det-121-agregar-nota", hay > 0 && /accion:quick_note Llamar antes de entregar/.test(l) && abierto === 1,
    hay ? `agregar una nota: ${/quick_note/.test(l) ? "la manda" : "NO la manda"}; el detalle ${abierto ? "sigue abierto" : "SE CERRÓ"}` : "no hay dónde agregar una nota (la ficha sí)");
});
await caso("det-122-reactivar-con-la-palabra-de-la-ficha", "caso=espera&rol=karla", async p => {
  await p.evaluate(() => window.__cambiar({ snooze_kind: "awaiting_client_invoice" })); await espera(p, 300);
  // (desde v10.84.150 la ficha y el detalle le dicen a Karla «Ya pidió factura · Asignar folio» cuando ese botón la folia; antes, «· Reactivar»)
  const b = dlg(p).getByRole("button", { name: /Ya pidió factura · (Asignar folio|Reactivar)/ }), n = await b.count(), dice = n ? ((await b.first().innerText()) || "").replace(/\s+/g, " ").trim() : "";
  ok("det-122-reactivar-con-la-palabra-de-la-ficha", n === 1 && /Asignar folio/.test(dice), n ? `esperaba la factura: «${dice}» (a Karla, como en la ficha: «Ya pidió factura · Asignar folio»)` : "esperaba la factura y dice «Quitar espera» (la ficha: «Ya pidió factura · …»)");
});
await caso("det-123-vendedor-ajeno-sin-acciones", "caso=salidas&rol=vendedor&login=otro", async p => {
  const t = await textoMas(p);
  ok("det-123-vendedor-ajeno-sin-acciones", !/Cancelar|Borrar|Duplicar|Poner en espera/.test(t), t ? "un vendedor con la orden de otro ve en «Más»: " + t.split("\n").filter(x => /Cancelar|Borrar|Duplicar|espera/.test(x)).join(", ") : "un vendedor con la orden de otro: sin acciones");
});
await caso("det-124-mas-cabe-1366", "caso=salidas&rol=admin", async p => {
  await abrirMas(p);
  const r = await p.evaluate(() => { const m = document.querySelector('[role="menu"]'); if (!m) return null; const b = m.getBoundingClientRect(), d = document.querySelector('[role="dialog"]').getBoundingClientRect();
    return { arriba: Math.round(b.top), abajo: Math.round(b.bottom), dTop: Math.round(d.top), alto: innerHeight }; });
  ok("det-124-mas-cabe-1366", !!r && r.arriba >= r.dTop && r.abajo <= r.alto, r ? `«Más» de admin a 1366: de y=${r.arriba} a y=${r.abajo} (el diálogo empieza en ${r.dTop})` : "no abrió");
});

// ── v10.84.51, vuelta 3: por donde no se diseñó ─────────────────────────────────────────────────────────────────────
const campoNota = p => dlg(p).getByRole("textbox", { name: /Agregar una nota/i }).first();
await caso("det-125-nota-doble-enter", "caso=factura&rol=admin", async p => {
  await campoNota(p).fill("Llamar antes de entregar"); await campoNota(p).press("Enter"); await campoNota(p).press("Enter"); await espera(p, 300);
  const n = ((await log(p)).match(/accion:quick_note/g) || []).length;
  ok("det-125-nota-doble-enter", n === 1, `doble Enter en la nota: se mandó ${n} vez/veces`);
});
await caso("det-126-nota-vacia", "caso=factura&rol=admin", async p => {
  await campoNota(p).fill("    "); await campoNota(p).press("Enter"); await espera(p, 300);
  const n = ((await log(p)).match(/accion:quick_note/g) || []).length;
  const apagado = await dlg(p).getByRole("button", { name: "Agregar", exact: true }).isDisabled();
  ok("det-126-nota-vacia", n === 0 && apagado, `una nota de puros espacios: ${n ? "SE MANDÓ" : "no se manda"}; «Agregar» ${apagado ? "apagado" : "PRENDIDO"}`);
});
await caso("det-127-esc-escribiendo-nota", "caso=factura&rol=admin", async p => {
  await campoNota(p).fill("hola"); await campoNota(p).press("Escape"); await espera(p, 300);
  const abierto = await p.getByRole("dialog").count(), v = abierto ? await campoNota(p).inputValue() : "(cerrado)";
  ok("det-127-esc-escribiendo-nota", abierto === 1 && v === "hola", `escribiendo una nota, Esc: el detalle ${abierto ? "sigue" : "SE CERRÓ"} y la nota dice «${v}»`);
});
await caso("det-128-mas-con-todo-cabe-650", "caso=salidas&rol=admin", async p => {
  await p.evaluate(() => window.__cambiar({ purchase_order_id: "oc1" })); await espera(p, 300);
  await abrirMas(p);
  const r = await p.evaluate(() => { const m = document.querySelector('[role="menu"]'); if (!m) return null; const b = m.getBoundingClientRect(), d = document.querySelector('[role="dialog"]').getBoundingClientRect();
    return { n: m.querySelectorAll('[role="menuitem"]').length, arriba: Math.round(b.top), abajo: Math.round(b.bottom), dTop: Math.round(d.top), alto: innerHeight }; });
  ok("det-128-mas-con-todo-cabe-650", !!r && r.arriba >= r.dTop && r.abajo <= r.alto, r ? `«Más» de admin con ${r.n} opciones a 1366×650: de y=${r.arriba} a y=${r.abajo} (el diálogo empieza en ${r.dTop})` : "no abrió");
}, { width: 1366, height: 650 });

// ── v10.84.53: actuar no cierra el detalle (la quinta critique: «abrir una acción destruye el detalle») ──────────────────
const cuantosDialogos = p => p.getByRole("dialog").count();
const focoEn = p => p.evaluate(() => { const a = document.activeElement, d = document.querySelector('[role="dialog"]');
  return { enDetalle: !!(d && a && d.contains(a)), quien: a?.getAttribute("aria-label") || a?.textContent?.trim().slice(0, 30) || a?.tagName }; });
await caso("det-129-asignar-folio-encima-del-detalle", "caso=salidas&rol=karla", async p => {
  await dlg(p).getByRole("button", { name: /Asignar Folio y Entregar/ }).click(); await espera(p, 300);
  const dos = await cuantosDialogos(p), l1 = await log(p);
  await p.keyboard.press("Escape"); await espera(p, 300);
  const uno = await cuantosDialogos(p), f = await focoEn(p), l2 = await log(p);
  ok("det-129-asignar-folio-encima-del-detalle", dos === 2 && !/cerrado/.test(l1) && uno === 1 && /ventana cerrada/.test(l2) && f.enDetalle && /Asignar Folio/.test(f.quien),
    `«Asignar Folio y Entregar»: ${dos === 2 ? "su ventana se abre ENCIMA del detalle" : /cerrado/.test(l1) ? "el detalle SE CIERRA antes" : "?"}; Esc: ${uno === 1 ? "cierra sólo la ventana" : "cierra " + (2 - uno) + " cosa(s)"}; el foco en ${f.quien}${f.enDetalle ? "" : " (FUERA del detalle)"}`);
});
await caso("det-130-cancelar-desde-mas-regresa", "caso=salidas&rol=admin", async p => {
  await abrirMas(p); await p.getByRole("menuitem", { name: /Cancelar orden/ }).click(); await espera(p, 300);
  const dos = await cuantosDialogos(p);
  if (dos === 2) { await p.getByRole("button", { name: "Cancelar", exact: true }).last().click(); await espera(p, 300); }
  const uno = await cuantosDialogos(p), f = await focoEn(p);
  ok("det-130-cancelar-desde-mas-regresa", dos === 2 && uno === 1 && f.enDetalle && /Más acciones/.test(f.quien),
    `«Cancelar orden» desde «Más»: ${dos === 2 ? "su ventana encima" : "el detalle SE CERRÓ"}; al cancelarla, ${uno === 1 ? "el detalle sigue" : "?"} y el foco en ${f.quien}`);
});
await caso("det-131-al-terminar-regresa-a-la-orden", "caso=salidas&rol=karla", async p => {
  await p.keyboard.press("Control+Enter"); await espera(p, 300);
  const hay = await p.getByRole("button", { name: "Hecho" }).count();
  if (hay) { await p.getByRole("button", { name: "Hecho" }).click(); await espera(p, 400); }
  const t = await textoArriba(p).catch(() => ""), f = await focoEn(p);
  ok("det-131-al-terminar-regresa-a-la-orden", hay === 1 && /F-300/.test(t) && /Entregada/.test(t) && f.enDetalle,
    hay ? `al terminar: el detalle ${/F-300/.test(t) ? "enseña la orden ya entregada con F-300" : "NO se actualizó: " + t.slice(0, 60)}; el foco ${f.enDetalle ? "en el detalle" : "FUERA"}` : "Ctrl+Enter no abrió la ventana encima del detalle");
});
await caso("det-132-editar-sigue-cerrando", "caso=factura&rol=admin", async p => {
  await dlg(p).getByRole("button", { name: "Editar", exact: true }).click(); await espera(p, 300);
  const l = await log(p), n = await cuantosDialogos(p);
  ok("det-132-editar-sigue-cerrando", /cerrado/.test(l) && /accion:edit/.test(l) && n === 0, `«Editar» (lleva a otra pantalla): ${/cerrado/.test(l) && n === 0 ? "cierra el detalle" : "NO lo cierra"}`);
});
await caso("det-133-ventana-sin-rol-tambien-regresa", "caso=salidas&rol=admin&ventana=sinrol", async p => {
  await abrirMas(p); await p.getByRole("menuitem", { name: /Regresar a etapa anterior/ }).click(); await espera(p, 300);
  const hay = await p.locator("[data-ventana]").count();
  await p.keyboard.press("Escape"); await espera(p, 300);
  const sigue = await cuantosDialogos(p), f = await focoEn(p), queda = await p.locator("[data-ventana]").count();
  ok("det-133-ventana-sin-rol-tambien-regresa", hay === 1 && queda === 0 && sigue === 1 && f.enDetalle,
    `una ventana sin role="dialog" (como seis de la app): ${hay ? "se abre" : "no se abrió"}; Esc ${queda ? "NO la cierra" : "la cierra"}, el detalle ${sigue ? "sigue" : "SE CERRÓ"}, el foco ${f.enDetalle ? "regresa a él" : "queda FUERA"}`);
});

// ── v10.84.53, vuelta 3: por donde no se diseñó ─────────────────────────────────────────────────────────────────────
await caso("det-134-doble-clic-en-asignar", "caso=salidas&rol=karla", async p => {
  await dlg(p).getByRole("button", { name: /Asignar Folio y Entregar/ }).dblclick(); await espera(p, 400);
  const l = await log(p), n = (l.match(/accion:deliver_with_invoice/g) || []).length, detalle = await p.locator('[role="dialog"][aria-label^="Detalle de orden"]').count();
  ok("det-134-doble-clic-en-asignar", n === 1 && detalle === 1, `doble clic en «Asignar Folio y Entregar»: la acción ${n} vez/veces; el detalle ${detalle ? "sigue" : "SE CERRÓ"}${/ventana cerrada/.test(l) ? " (el 2º clic cayó en el fondo de la ventana y la cerró)" : ""}`);
});
await caso("det-135-esc-esc", "caso=salidas&rol=karla", async p => {
  await dlg(p).getByRole("button", { name: /Asignar Folio y Entregar/ }).click(); await espera(p, 300);
  await p.keyboard.press("Escape"); await espera(p, 250); const uno = await cuantosDialogos(p);
  await p.keyboard.press("Escape"); await espera(p, 250); const cero = await cuantosDialogos(p);
  const l = await log(p);
  ok("det-135-esc-esc", uno === 1 && cero === 0 && /ventana cerrada[\s\S]*cerrado/.test(l), `Esc: quedan ${uno} diálogo(s) (debe ser el detalle); otro Esc: quedan ${cero}`);
});
await caso("det-136-sin-ventana-el-detalle-sigue", "caso=salidas&rol=karla&ventana=nunca", async p => {
  const b = dlg(p).getByRole("button", { name: /Asignar Folio y Entregar/ });
  await b.click(); await espera(p, 3500);
  const n = await cuantosDialogos(p), f = await focoEn(p);
  ok("det-136-sin-ventana-el-detalle-sigue", n === 1 && f.enDetalle && /Asignar Folio/.test(f.quien), `la app no abre ventana (sólo un aviso): el detalle ${n ? "sigue" : "SE CERRÓ"} y el foco en ${f.quien}${f.enDetalle ? "" : " (FUERA)"}`);
});

await caso("det-137-ventana-que-no-toma-el-foco", "caso=salidas&rol=admin&ventana=sinfoco", async p => {
  // la encontró la prueba con las ventanas REALES (ver-encima): «Cancelar orden» y «Poner en espera» no se declaran
  // role="dialog" ni toman el foco, y al cerrarlas con Esc el foco se quedaba en el <body>
  await abrirMas(p); await p.getByRole("menuitem", { name: /Cancelar orden/ }).click(); await espera(p, 400);
  const hay = await p.locator("[data-ventana]").count();
  await p.keyboard.press("Escape"); await espera(p, 400);
  const queda = await p.locator("[data-ventana]").count(), sigue = await cuantosDialogos(p), f = await focoEn(p);
  ok("det-137-ventana-que-no-toma-el-foco", hay === 1 && queda === 0 && sigue === 1 && f.enDetalle && /Más acciones/.test(f.quien),
    `una ventana sin rol y sin foco: ${hay ? "se abre" : "no se abrió"}; con Esc ${queda ? "NO se cierra" : "se cierra"}, el detalle ${sigue ? "sigue" : "SE CERRÓ"}, el foco en ${f.quien}${f.enDetalle ? "" : " (FUERA del detalle)"}`);
});

// ── v10.84.54: la segunda revisión independiente (24/40) ────────────────────────────────────────────────────────────────
await caso("det-138-doble-clic-no-llega-al-tablero", "caso=alertas&rol=produccion", async p => {
  // [P1] el primer clic avanzaba y cerraba el detalle; el segundo caía en el tablero (en producción abrió otra orden con su
  // propio «Empaque» bajo el cursor)
  // desde v10.84.55 avanzar pregunta (el P1 de la tercera revisión): el doble clic abre la pregunta y no avanza solo
  await dlg(p).getByRole("button", { name: "Empaque", exact: true }).dblclick(); await espera(p, 700);
  const l = await log(p), n = (l.match(/accion:advance/g) || []).length, pregunta = await p.getByText(/¿Pasar P-0591/).count();
  ok("det-138-doble-clic-no-llega-al-tablero", n === 0 && pregunta > 0 && !/clic en el tablero/.test(l), `doble clic en «Empaque»: avanzó ${n} vez/veces${pregunta ? " (pregunta antes)" : ""}; el 2º clic ${/clic en el tablero/.test(l) ? "LE LLEGÓ AL TABLERO" : "no llegó a nada"}`);
});
await caso("det-139-reimprimir-no-en-entregada", "caso=factura&rol=admin", async p => {
  await p.evaluate(() => window.__cambiar({ needs_reprint: true, print_version: 1 })); await espera(p, 300);
  const t = await textoArriba(p), n = await dlg(p).getByRole("button", { name: /Reimprimir/ }).count();
  ok("det-139-reimprimir-no-en-entregada", !/Reimprimir/.test(t) && n === 0, `una orden ENTREGADA con la copia «obsoleta»: arriba ${/Reimprimir/.test(t) ? "dice «Reimprimir» (falsa alarma)" : "no dice nada"}; el botón ${n ? "dice «Reimprimir»" : "dice «Imprimir»"}`);
});
await caso("det-140-sin-precio", "caso=salidas&rol=karla", async p => {
  await p.evaluate(() => window.__cambiar({ price: null })); await espera(p, 300);
  const t = await textoArriba(p);
  ok("det-140-sin-precio", /Sin precio/.test(t), /Sin precio/.test(t) ? "arriba: «Sin precio» (antes de foliar)" : "una orden sin precio no lo dice arriba (la ficha sí)");
});
const campoNotaR = p => dlg(p).getByRole("textbox", { name: /Agregar una nota/i }).first();
await caso("det-141-nota-sin-guardar-pregunta", "caso=factura&rol=admin", async p => {
  await campoNotaR(p).fill("Llamar antes de entregar");
  await p.mouse.click(30, 400); await espera(p, 400);   // un clic fuera del detalle
  const pregunta = await p.getByText(/sin guardar/i).count(), detalle = await p.locator('[role="dialog"][aria-label^="Detalle de orden"]').count();
  let sigue = "";
  if (pregunta) { await p.getByRole("button", { name: /Seguir escribiendo/ }).click(); await espera(p, 300); sigue = await campoNotaR(p).inputValue().catch(() => "(cerrado)"); }
  ok("det-141-nota-sin-guardar-pregunta", pregunta > 0 && detalle === 1 && sigue === "Llamar antes de entregar",
    `una nota escrita y un clic fuera: ${pregunta ? "pregunta antes de cerrar" : detalle ? "no pregunta" : "SE CERRÓ y la nota se perdió"}; al seguir, la nota dice «${sigue}»`);
});
await caso("det-142-nota-rechazada-regresa", "caso=factura&rol=admin&falla=nota", async p => {
  await campoNotaR(p).fill("Llamar antes de entregar"); await campoNotaR(p).press("Enter"); await espera(p, 1500);
  const v = await campoNotaR(p).inputValue(), t = await textoDlg(p);
  ok("det-142-nota-rechazada-regresa", v === "Llamar antes de entregar" && /No se guardó/.test(t), `la base rechaza la nota: el campo ${v ? "la tiene otra vez" : "QUEDÓ VACÍO (se perdió)"}; ${/No se guardó/.test(t) ? "lo dice" : "no dice nada"}`);
});
await caso("det-143-recordar-a-la-vista", "caso=salidas&etapa=ctp&rol=karla", async p => {
  const n = await dlg(p).getByRole("button", { name: /Recordar a Germán/ }).count();
  ok("det-143-recordar-a-la-vista", n === 1, n ? "«Recordar a Germán» a la vista, como en la ficha" : "su única acción está escondida en «Más» (en la ficha se ve)");
});
await caso("det-144-borrar-no-con-folio", "caso=factura&rol=admin", async p => {
  const t = await textoMas(p);
  ok("det-144-borrar-no-con-folio", !/Borrar orden/.test(t), /Borrar orden/.test(t) ? "ofrece «Borrar orden» en una orden con folio (la app la rechaza)" : "con folio no ofrece borrar");
});
await caso("det-145-espera-sin-raya-larga", "caso=espera&rol=karla", async p => {
  const t = await textoDlg(p);
  ok("det-145-espera-sin-raya-larga", !/—/.test(t), /—/.test(t) ? "usa raya larga: " + (t.match(/.{0,30}—.{0,20}/) || [""])[0] : "sin rayas largas");
});
await caso("det-146-asignado-por-con-nombre", "caso=factura&rol=admin", async p => {
  // el VALOR del renglón (el rótulo va en mayúsculas por CSS e innerText las aplica: «ASIGNADO POR karla» pasaba sin deber)
  const v = await dlg(p).evaluate(d => { const dt = [...d.querySelectorAll("dt")].find(x => /Asignado por/i.test(x.textContent)); return dt ? dt.nextElementSibling.textContent.trim() : null; });
  ok("det-146-asignado-por-con-nombre", v === "Karla", `«Asignado por»: ${v === null ? "no está" : "«" + v + "»"}`);
});
await caso("det-147-id-interno-solo-admin", "caso=salidas&rol=karla", async p => {
  const t = await textoDlg(p);
  ok("det-147-id-interno-solo-admin", !/ID interno/i.test(t), /ID interno/i.test(t) ? "Karla ve el ID interno (sólo le sirve a admin)" : "sin ID interno");
});
await caso("det-148-telefono-se-llama", "caso=factura&rol=admin", async p => {
  const n = await dlg(p).locator('a[href^="tel:"]').count();
  ok("det-148-telefono-se-llama", n === 1, n ? "el teléfono se toca para llamar" : "el teléfono no se puede tocar para llamar");
});
await caso("det-149-notas-vacias-sin-rotulo", "caso=factura&rol=admin", async p => {
  await p.evaluate(() => window.__cambiar({ notes: "   \n  " })); await espera(p, 300);
  const n = await dlg(p).evaluate(d => [...d.querySelectorAll("div")].filter(x => x.textContent.trim() === "Notas" && x.children.length <= 1).length);
  ok("det-149-notas-vacias-sin-rotulo", n === 0, n ? "un rótulo «Notas» sin nada debajo" : "sin rótulo vacío");
});
await caso("det-150-empaque-sin-repetir", "caso=empaque&rol=produccion", async p => {
  const t = await textoArriba(p);
  ok("det-150-empaque-sin-repetir", !/Empaque\s+Empaque/.test(t), /Empaque\s+Empaque/.test(t) ? "arriba: «Empaque · Empaque» (la etapa y la máquina del mismo nombre)" : "la etapa una vez, con su reloj");
});

// ── v10.84.54, vuelta 3: por donde no se diseñó ─────────────────────────────────────────────────────────────────────
await caso("det-151-cerrar-sin-guardar-cierra", "caso=factura&rol=admin", async p => {
  await campoNotaR(p).fill("Llamar antes de entregar"); await p.mouse.click(30, 400); await espera(p, 400);
  const hay = await p.getByRole("button", { name: "Cerrar sin guardar" }).count();
  if (hay) { await p.getByRole("button", { name: "Cerrar sin guardar" }).click(); await espera(p, 400); }
  const l = await log(p), n = await p.locator('[role="dialog"]').count();
  ok("det-151-cerrar-sin-guardar-cierra", hay === 1 && /cerrado/.test(l) && n === 0, hay ? `«Cerrar sin guardar»: ${n === 0 ? "cierra" : "NO cierra"}` : "no preguntó");
});
await caso("det-152-esc-con-nota-y-foco-fuera", "caso=factura&rol=admin", async p => {
  await campoNotaR(p).fill("Llamar antes de entregar");
  await dlg(p).getByRole("button", { name: /Más acciones/ }).focus(); await p.keyboard.press("Escape"); await espera(p, 400);
  const pregunta = await p.getByText(/sin guardar/i).count(), detalle = await p.locator('[role="dialog"][aria-label^="Detalle de orden"]').count();
  ok("det-152-esc-con-nota-y-foco-fuera", pregunta > 0 && detalle === 1, `una nota escrita, el foco en «Más» y Esc: ${pregunta ? "pregunta" : detalle ? "no pregunta" : "SE CERRÓ y la nota se perdió"}`);
});
await caso("det-153-hex-a-medias-pregunta", "caso=pantone&rol=german", async p => {
  await teclear(p, "7a2"); await p.mouse.click(30, 400); await espera(p, 400);
  const pregunta = await p.getByText(/sin guardar/i).count(), detalle = await p.locator('[role="dialog"][aria-label^="Detalle de orden"]').count(), g = await guardados(p);
  ok("det-153-hex-a-medias-pregunta", pregunta > 0 && detalle === 1 && g.length === 0, `un HEX a medias y un clic fuera: ${pregunta ? "pregunta" : detalle ? "no pregunta" : "SE CERRÓ"}; guardó ${g.length}`);
});
await caso("det-154-doble-clic-en-recordar", "caso=salidas&etapa=ctp&rol=karla", async p => {
  await dlg(p).getByRole("button", { name: /Recordar a Germán/ }).dblclick(); await espera(p, 700);
  const l = await log(p), n = (l.match(/accion:nudge_responsible/g) || []).length;
  ok("det-154-doble-clic-en-recordar", n === 1 && !/clic en el tablero/.test(l), `doble clic en «Recordar»: le avisó ${n} vez/veces; el 2º clic ${/clic en el tablero/.test(l) ? "LE LLEGÓ AL TABLERO" : "no llegó a nada"}`);
});

// ── v10.84.55: la tercera revisión independiente (27/40, se cierra la pantalla): su P1, avanzar sin pregunta ─────────────
await caso("det-155-avanzar-pregunta", "caso=alertas&rol=produccion", async p => {
  await dlg(p).getByRole("button", { name: "Empaque", exact: true }).click(); await espera(p, 700);
  const t = await p.evaluate(() => document.body.innerText), l1 = await log(p);
  let l2 = "";
  if (/¿Pasar P-0591/.test(t)) { await p.getByRole("button", { name: /Sí, pasar/ }).click(); await espera(p, 400); l2 = await log(p); }
  ok("det-155-avanzar-pregunta", /¿Pasar P-0591 a «Empaque»\?/.test(t) && /Printmaster 74/.test(t) && !/accion:advance/.test(l1) && /accion:advance packaging/.test(l2),
    `«Empaque»: ${/¿Pasar/.test(t) ? "pregunta" + (/Printmaster 74/.test(t) ? " y dice que deja la Printmaster 74" : " (sin decir qué máquina deja)") : /accion:advance/.test(l1) ? "AVANZÓ SIN PREGUNTAR" : "no hace nada"}; al confirmar, ${/accion:advance packaging/.test(l2) ? "avanza" : "no avanza"}`);
});
await caso("det-156-ctrl-enter-avance-pregunta", "caso=alertas&rol=produccion", async p => {
  await p.keyboard.press("Control+Enter"); await espera(p, 400);
  const pregunta = await p.getByText(/¿Pasar P-0591/).count(), l1 = await log(p);
  await p.keyboard.press("Escape"); await espera(p, 400);
  const queda = await p.getByText(/¿Pasar P-0591/).count(), detalle = await p.locator('[role="dialog"][aria-label^="Detalle de orden"]').count(), l2 = await log(p);
  ok("det-156-ctrl-enter-avance-pregunta", pregunta > 0 && !/accion:advance/.test(l2) && queda === 0 && detalle === 1,
    `Ctrl+Enter sobre «Empaque»: ${pregunta ? "pregunta" : /accion:advance/.test(l1) ? "AVANZÓ SIN PREGUNTAR" : "no hace nada"}; Esc ${queda ? "no cierra la pregunta" : "la cierra"} y el detalle ${detalle ? "sigue" : "SE CERRÓ"}`);
});
await caso("det-157-salidas-no-pregunta-dos-veces", "caso=empaque&rol=produccion", async p => {
  // App ya pregunta antes de mandar a Salidas: el detalle no pregunta otra vez
  await dlg(p).getByRole("button", { name: /Enviar a Salidas/ }).click(); await espera(p, 700);
  const l = await log(p), pregunta = await p.getByText(/¿Pasar P-0585/).count();
  ok("det-157-salidas-no-pregunta-dos-veces", /accion:advance salidas/.test(l) && pregunta === 0, `«Enviar a Salidas»: ${pregunta ? "el detalle PREGUNTA (y App también: dos veces)" : /accion:advance salidas/.test(l) ? "va a la pregunta de App" : "no hace nada"}`);
});
await caso("det-158-seguir-escribiendo-regresa-al-campo", "caso=factura&rol=admin", async p => {
  await campoNotaR(p).fill("Llamar antes de entregar"); await p.mouse.click(30, 400); await espera(p, 400);
  if (await p.getByRole("button", { name: /Seguir escribiendo/ }).count()) { await p.getByRole("button", { name: /Seguir escribiendo/ }).click(); await espera(p, 300); }
  const foco = await p.evaluate(() => document.activeElement?.getAttribute("aria-label") || document.activeElement?.tagName);
  ok("det-158-seguir-escribiendo-regresa-al-campo", /Agregar una nota/.test(foco), `«Seguir escribiendo»: el foco queda en ${foco}`);
});
await caso("det-159-pregunta-vieja-no-mueve", "caso=alertas&rol=produccion", async p => {
  // otra persona la pasa a Salidas mientras la pregunta está abierta: «Sí, pasar» la regresaría a Empaque
  await dlg(p).getByRole("button", { name: "Empaque", exact: true }).click(); await espera(p, 700);
  const abierta = await p.getByText(/¿Pasar P-0591/).count();
  await p.evaluate(() => window.__cambiar({ stage: "salidas", current_machine: "vm_manual" })); await espera(p, 400);
  const sigue = await p.getByRole("button", { name: /Sí, pasar/ }).count();
  if (sigue) { await p.getByRole("button", { name: /Sí, pasar/ }).click(); await espera(p, 400); }
  const l = await log(p), t = await p.evaluate(() => document.querySelector('[role="dialog"][aria-label^="Detalle de orden"]')?.innerText || "");
  ok("det-159-pregunta-vieja-no-mueve", abierta > 0 && !/accion:advance/.test(l) && sigue === 0 && /Salidas/.test(t) && /no se hizo/i.test(t),
    `la orden cambia a Salidas con la pregunta abierta: ${sigue ? "la pregunta SIGUE" : "la pregunta se cierra"}; ${/accion:advance/.test(l) ? "AVANZÓ (la regresó)" : "no avanzó"}; ${/no se hizo/i.test(t) ? "lo dice" : "no dice nada"}`);
});
await caso("det-160-cargar-a-stock-pregunta", "caso=empaque&rol=produccion", async p => {
  await p.evaluate(() => window.__cambiar({ stock_role: "production", stock_loaded: false, client_product_id: "cp1" })); await espera(p, 400);
  await dlg(p).getByRole("button", { name: /Cargar a Stock/ }).click(); await espera(p, 700);
  const t = await p.evaluate(() => document.body.innerText), l1 = await log(p);
  let l2 = "";
  if (/¿Cargar P-0585/.test(t)) { await p.getByRole("button", { name: /Sí, cargar/ }).click(); await espera(p, 400); l2 = await log(p); }
  ok("det-160-cargar-a-stock-pregunta", /¿Cargar P-0585 a stock\?/.test(t) && /inventario/.test(t) && !/accion:load_stock/.test(l1) && /accion:load_stock/.test(l2),
    `«Cargar a Stock»: ${/¿Cargar/.test(t) ? "pregunta" : /accion:load_stock/.test(l1) ? "CARGÓ SIN PREGUNTAR" : "no hace nada"}; al confirmar, ${/accion:load_stock/.test(l2) ? "carga" : "no carga"}`);
});
// v10.84.203 — «Cliente Aprobó» ya no pregunta con «¿El cliente aprobó la prueba de …?» del detalle: abre la ventana de App, «¿Cómo aprobó el cliente la prueba de
//   color …?» (quién del cliente, por dónde o quién la llevó, y la evidencia; la prueba con la app real es ses-611 de sesion-7), encima del detalle, como «Directo a CTP»
//   (det-255). Antes de la 203 esta prueba pedía la pregunta del detalle: era la regla de entonces.
await caso("det-161-cliente-aprobo-pregunta-en-app-y-el-detalle-se-queda", "caso=alertas&rol=admin", async p => {
  await p.evaluate(() => window.__cambiar({ stage: "proof_client", current_machine: null })); await espera(p, 400);
  await dlg(p).getByRole("button", { name: /Cliente Aprobó/ }).click(); await espera(p, 800);
  const l = await log(p), abierto = await p.locator('[role="dialog"]').count(), t = await textoDlg(p);
  ok("det-161-cliente-aprobo-pregunta-en-app-y-el-detalle-se-queda", /accion:approve_proof/.test(l) && !/accion:advance/.test(l) && abierto >= 1 && !/aprobó la prueba de P-0591\?/.test(t),
    `${(l.match(/accion:\S+( \S+)?/g) || []).join() || "ninguna acción"} · diálogos ${abierto} · ${/aprobó la prueba de P-0591/.test(t) ? "PREGUNTA EL DETALLE (dos veces)" : "el detalle no pregunta"}`);
});
// vuelta 3 de v10.84.55, por donde no se diseñó
await caso("det-162-doble-clic-en-si-pasar", "caso=alertas&rol=produccion", async p => {
  await dlg(p).getByRole("button", { name: "Empaque", exact: true }).click(); await espera(p, 800);
  await p.getByRole("button", { name: /Sí, pasar/ }).dblclick(); await espera(p, 800);
  const l = await log(p), n = (l.match(/accion:advance/g) || []).length;
  ok("det-162-doble-clic-en-si-pasar", n === 1 && !/clic en el tablero/.test(l), `doble clic en «Sí, pasar»: avanzó ${n} vez/veces; el 2º clic ${/clic en el tablero/.test(l) ? "LE LLEGÓ AL TABLERO" : "no llegó a nada"}`);
});
await caso("det-163-cancelar-regresa-al-boton", "caso=alertas&rol=produccion", async p => {
  await dlg(p).getByRole("button", { name: "Empaque", exact: true }).click(); await espera(p, 800);
  await p.getByRole("button", { name: /No, cancelar/ }).click(); await espera(p, 400);
  const foco = await p.evaluate(() => (document.activeElement?.innerText || document.activeElement?.tagName || "").trim());
  const l = await log(p);
  ok("det-163-cancelar-regresa-al-boton", foco === "Empaque" && !/accion:advance/.test(l), `«No, cancelar»: el foco queda en «${foco}»${/accion:advance/.test(l) ? " y AVANZÓ" : ""}`);
});
await caso("det-164-clic-fuera-de-la-pregunta", "caso=alertas&rol=produccion", async p => {
  await dlg(p).getByRole("button", { name: "Empaque", exact: true }).click(); await espera(p, 800);
  await p.mouse.click(20, 20); await espera(p, 400);
  const pregunta = await p.getByText(/¿Pasar P-0591/).count(), detalle = await p.locator('[role="dialog"][aria-label^="Detalle de orden"]').count(), l = await log(p);
  // (que la pregunta siga o se cierre da igual: lo que no puede pasar es que avance, que se cierre el detalle o que el clic
  //   le llegue al tablero)
  ok("det-164-clic-fuera-de-la-pregunta", detalle === 1 && !/accion:advance/.test(l) && !/clic en el tablero/.test(l),
    `clic fuera con la pregunta abierta: la pregunta ${pregunta ? "sigue" : "SE CERRÓ"}, el detalle ${detalle ? "sigue" : "SE CERRÓ"}${/accion:advance/.test(l) ? ", AVANZÓ" : ""}${/clic en el tablero/.test(l) ? ", el clic LLEGÓ AL TABLERO" : ""}`);
});
await caso("det-165-el-teclado-no-confirma-solo", "caso=alertas&rol=produccion", async p => {
  // Ctrl+Enter abre la pregunta; otro Ctrl+Enter y un Enter de inercia no la confirman: abre en la respuesta segura
  //   (la versión de sólo dos Ctrl+Enter pasaba aunque la pregunta abriera con el foco en «Sí»: un sabotaje lo mostró)
  await p.keyboard.press("Control+Enter"); await espera(p, 400);
  await p.keyboard.press("Control+Enter"); await espera(p, 400);
  await p.keyboard.press("Enter"); await espera(p, 400);
  const l = await log(p), detalle = await p.locator('[role="dialog"][aria-label^="Detalle de orden"]').count();
  ok("det-165-el-teclado-no-confirma-solo", !/accion:advance/.test(l) && detalle === 1, `Ctrl+Enter, Ctrl+Enter y Enter: ${/accion:advance/.test(l) ? "AVANZÓ (la pregunta abrió con el foco en «Sí»)" : "no avanza"}; el detalle ${detalle ? "sigue" : "se cerró"}`);
});
await caso("det-166-enviar-a-diseno-dice-las-validaciones", "caso=alertas&rol=admin", async p => {
  await p.evaluate(() => window.__cambiar({ stage: "draft", current_machine: null, validated_by_production: true, validated_by_preprensa: false })); await espera(p, 400);
  await dlg(p).getByRole("button", { name: /Enviar a Diseño/ }).click(); await espera(p, 800);
  const t = await p.evaluate(() => document.body.innerText), l = await log(p);
  ok("det-166-enviar-a-diseno-dice-las-validaciones", /¿Pasar P-0591 a «Diseño»\?/.test(t) && /validación de Pre-prensa/.test(t) && !/accion:advance/.test(l),
    `«Enviar a Diseño» con Pre-prensa sin validar: ${/¿Pasar/.test(t) ? "pregunta" + (/validación de Pre-prensa/.test(t) ? " y dice que da por hecha la de Pre-prensa" : " SIN decir que da por hecha la validación") : "no pregunta"}`);
});
await caso("det-167-la-pregunta-a-1920", "caso=alertas&rol=produccion", async p => {
  await dlg(p).getByRole("button", { name: "Empaque", exact: true }).click(); await espera(p, 800);
  const caja = await p.getByRole("button", { name: /Sí, pasar/ }).boundingBox(), cancelar = await p.getByRole("button", { name: /No, cancelar/ }).boundingBox();
  ok("det-167-la-pregunta-a-1920", !!caja && !!cancelar && caja.y + caja.height <= 1080 && Math.abs(caja.y - cancelar.y) < 2, `a 1920: «Sí, pasar» ${caja ? "en y=" + Math.round(caja.y) : "NO SE VE"}, junto a «No, cancelar»`);
}, { width: 1920, height: 1080 });

// ── v10.84.67: Karla pasa a Salidas lo que ya está listo y Gerardo no ha pasado (en «Más», con dónde está) ──
await caso("det-160-karla-pasa-a-salidas-desde-empaque", "caso=empaque&rol=karla", async p => {
  const hay = await abrirMas(p);
  const t = hay ? await p.getByRole("menu").innerText() : "";
  let despacha = false, encima = false;
  if (/pasar a Salidas/i.test(t)) { await p.getByRole("menuitem", { name: /pasar a Salidas/i }).click(); await espera(p, 300); const l = await log(p); despacha = /accion:jalar_a_salidas/.test(l); encima = !/cerrado/.test(l) && (await cuantosDialogos(p)) === 2; }
  ok("det-160-karla-pasa-a-salidas-desde-empaque", /pasar a Salidas/i.test(t) && /Empaque/.test(t) && /aviso/.test(t) && despacha && encima,
    `en «Más»: ${/pasar a Salidas/i.test(t) ? "está" + (/Empaque/.test(t) ? ", dice dónde sigue" : ", SIN decir dónde sigue") + (/aviso/.test(t) ? " y que Gerardo recibe aviso" : " y NO dice del aviso") : "NO está"}; ${despacha ? "la pide a App" : "no hace nada"}${despacha ? (encima ? ", con la pregunta encima del detalle" : ", y el detalle SE CIERRA") : ""}`);
});
await caso("det-161-karla-pasa-a-salidas-desde-la-maquina", "caso=alertas&rol=karla", async p => {
  const hay = await abrirMas(p);
  const t = hay ? await p.getByRole("menu").innerText() : "";
  ok("det-161-karla-pasa-a-salidas-desde-la-maquina", /pasar a Salidas/i.test(t) && /Printmaster 74/.test(t) && /corriendo/.test(t),
    /pasar a Salidas/i.test(t) ? (/Printmaster 74/.test(t) ? "dice en qué máquina sigue" + (/corriendo/.test(t) ? " y que corre" : " pero NO que corre") : "NO dice la máquina: «" + t.replace(/\s+/g, " ").slice(0, 160) + "»") : "NO está en «Más»");
});
for (const [q, quien] of [["caso=salidas&rol=karla", "Karla con la orden ya en Salidas"], ["caso=empaque&rol=produccion", "Gerardo (tiene su «A Salidas»)"], ["caso=empaque&rol=admin", "Dirección (tiene «Enviar a Salidas»)"], ["caso=borrador&rol=karla", "Karla con la orden por validar"]])
  await caso("det-162-pasar-a-salidas-no-para-" + q.replace(/[^a-z]+/g, "-"), q, async p => {
    const hay = await abrirMas(p);
    const t = hay ? await p.getByRole("menu").innerText() : "";
    ok("det-162-pasar-a-salidas-no-para-" + q.replace(/[^a-z]+/g, "-"), !/Ya está lista: pasar a Salidas/.test(t), (/Ya está lista: pasar a Salidas/.test(t) ? "LO OFRECE a " : "no se le ofrece a ") + quien);
  });
// ── v10.84.91 — la categoría del trabajo en el detalle (vuelta 1: escritas antes del cambio) ──
const valorDe = (p, etq) => dlg(p).evaluate((d, e) => { const dt = [...d.querySelectorAll("dt")].find(x => x.textContent.trim().toLowerCase() === e.toLowerCase());
  return dt && dt.nextElementSibling ? dt.nextElementSibling.textContent.trim() : null; }, etq);
await caso("det-168-la-categoria-con-su-nombre", "caso=factura", async p => {
  const v = await valorDe(p, "Categoría");
  ok("det-168-la-categoria-con-su-nombre", v === "Formas, talonarios y formatos", `«Categoría» dice «${v}» («Formatos»: el nombre de la lista, no el código)`);
});
await caso("det-169-la-venta-de-inventario-lo-dice", "caso=inventario", async p => {
  const v = await valorDe(p, "Categoría");
  ok("det-169-la-venta-de-inventario-lo-dice", v === "Venta de inventario", `una venta de inventario: «Categoría» dice «${v}» (no lleva: es un canal)`);
});
await caso("det-170-sin-clasificar-a-la-vista", "caso=sinclasificar&rol=secretaria", async p => {
  const v = await valorDe(p, "Categoría");
  ok("det-170-sin-clasificar-a-la-vista", v === "Sin clasificar", `un nombre que ninguna regla conoce: «Categoría» dice «${v}» (a la vista, para corregirla)`);
});
await caso("det-171-el-historial-nombra-la-categoria", "caso=factura&rol=admin&historial=cat", async p => {
  await dlg(p).getByRole("button", { name: /Historial de cambios/ }).click(); await espera(p, 400);
  const t = (await textoDlg(p)).replace(/\s+/g, " ");
  const tramo = (t.match(/Categor[ií]a.{0,120}/) || [""])[0];
  ok("det-171-el-historial-nombra-la-categoria", /Otro/.test(tramo) && /Formas, talonarios y formatos/.test(tramo) && !/\bformas\b/.test(tramo),
    `el historial: «${tramo.slice(0, 120)}» (los nombres de la lista, no «otro → formas»)`);
});

// ── v10.84.93 — descargar el archivo de producción ya no propone borrarlo (Marcelo, 13-oct: «el archivo es el historial»; un clic en
//   «Sí, borrar» perdía el archivo de impresión para siempre; borrar uno a propósito sigue en «Archivos»). Vuelta 1: escritas antes del
//   cambio, contra el detalle que lo proponía a preprensa, Germán y admin ──
for (const [n, rol] of [["det-172-descargar-no-propone-borrar", "preprensa"], ["det-173-descargar-no-propone-borrar-german", "german"],
  ["det-174-descargar-no-propone-borrar-admin", "admin"]]) {
  await caso(n, "caso=archivo&rol=" + rol, async p => {
    await p.getByRole("link", { name: /arte final\.pdf/ }).click(); await esperaVentana(p);
    const t = (await textoDlg(p)).replace(/\s+/g, " ");
    const borrar = await dlg(p).getByRole("button", { name: /borrar/i }).count();
    const sigue = await p.getByRole("link", { name: /arte final\.pdf/ }).count();
    ok(n, !/Ya descargaste|Bórralo|del servidor/i.test(t) && borrar === 0 && sigue === 1 && p.popups.length === 1,
      `${rol} descarga: ${/Ya descargaste|Bórralo/i.test(t) ? "le PROPONE borrarlo («" + (t.match(/¿Ya descargaste[^?]*\?/) || ["?"])[0] + "»)" : "no le propone borrarlo"}; `
      + `botones de borrar: ${borrar}; el archivo ${sigue ? "sigue" : "YA NO SALE"}; se abrió ${p.popups.length} vez`);
  });
}
await caso("det-175-descargar-dos-veces-no-escribe", "caso=archivo&rol=preprensa", async p => {
  const l0 = (await log(p)).length;
  const enlace = p.getByRole("link", { name: /arte final\.pdf/ });
  await enlace.click(); await espera(p, 700); await enlace.click(); await espera(p, 1200);
  // y lo que haría alguien que descarga y sigue con el teclado: Enter sobre lo que tenga el foco
  await p.keyboard.press("Enter"); await espera(p, 800);
  const l = (await log(p)).slice(l0);
  ok("det-175-descargar-dos-veces-no-escribe", !/storage:remove|tabla:update/.test(l) && await p.getByRole("link", { name: /arte final\.pdf/ }).count() === 1,
    `descargar dos veces y Enter: ${/storage:remove|tabla:update/.test(l) ? "SE BORRÓ/ESCRIBIÓ (" + l.trim().slice(0, 80) + ")" : "nada se borra ni se escribe"}`);
});

// v10.84.112 — «Corregir precio» en «Más» del detalle (Marcelo, 15-oct: «a karla no le aparece la opción de editar en printflow»): Karla, en una orden
// sin facturar; ni el vendedor, ni una ya facturada. Vuelta 1: antes del cambio.
await caso("det-176-karla-corrige-el-precio", "caso=salidas&rol=karla", async p => {
  const hay = await abrirMas(p);
  const t = hay ? await p.getByRole("menu").innerText() : "";
  let despacha = false, encima = false;
  if (/Corregir precio/.test(t)) { await p.getByRole("menuitem", { name: /Corregir precio/ }).click(); await espera(p, 300); const l = await log(p); despacha = /accion:corregir_precio/.test(l); encima = !/cerrado/.test(l) && (await cuantosDialogos(p)) === 2; }
  ok("det-176-karla-corrige-el-precio", /Corregir precio/.test(t) && /historial/.test(t) && despacha && encima,
    `en «Más»: ${/Corregir precio/.test(t) ? "está" : "NO está"}; ${despacha ? "la pide a App" : "no hace nada"}${despacha ? (encima ? ", encima del detalle" : ", y el detalle SE CIERRA") : ""}`);
});
await caso("det-177-el-vendedor-no-corrige-el-precio", "caso=salidas&rol=vendedor", async p => {
  const hay = await abrirMas(p);
  const t = hay ? await p.getByRole("menu").innerText() : "";
  ok("det-177-el-vendedor-no-corrige-el-precio", !/Corregir precio/.test(t), `vendedor: ${/Corregir precio/.test(t) ? "LO VE" : "no lo ve"}`);
});
await caso("det-178-la-facturada-no-se-corrige-aqui", "caso=factura&rol=karla", async p => {
  const hay = await abrirMas(p);
  const t = hay ? await p.getByRole("menu").innerText() : "";
  ok("det-178-la-facturada-no-se-corrige-aqui", !/Corregir precio/.test(t), `facturada (Karla): ${/Corregir precio/.test(t) ? "LO VE" : "no lo ve"}`);
});

// v10.84.112 — «Reimprimir» es para producción (CobranzaFlow, 15-oct): en Salidas la hoja ya no se usa; la marca de la base (que pone cualquier
//   cambio de precio tras imprimir, también «Corregir precio») no sale arriba ni en el botón. Vuelta 1: contra lo de antes, sí salía.
await caso("det-179-reimprimir-no-en-salidas", "caso=salidas&rol=admin", async p => {
  await p.evaluate(() => window.__cambiar({ needs_reprint: true, print_version: 1 })); await espera(p, 300);
  const t = await textoArriba(p), n = await dlg(p).getByRole("button", { name: /Reimprimir/ }).count();
  ok("det-179-reimprimir-no-en-salidas", !/Reimprimir/.test(t) && n === 0, `en Salidas con la copia «obsoleta» (cambió el precio): arriba ${/Reimprimir/.test(t) ? "dice «Reimprimir» (no hay hoja que reimprimir)" : "no dice nada"}; el botón ${n ? "dice «Reimprimir»" : "dice «Imprimir»"}`);
});

// v10.84.113 — Lupita cancela en CUALQUIER etapa lo que no tiene nada facturado (Marcelo, 15-oct: «Lupita no puede cancelar órdenes de producción»;
//   esa mañana P-0629 se canceló desde Empaque y la tuvo que cancelar Dirección). Antes «Cancelar orden» pedía que la etapa fuera suya. Lo facturado
//   (partes, folio, saldo a favor) sigue siendo de Dirección: la base se lo rechaza, así que no se le ofrece. El vendedor, como antes.
const cancelarEnMas = async p => { const hay = await abrirMas(p); return hay ? /Cancelar orden/.test(await p.getByRole("menu").innerText()) : false; };
await caso("det-180-lupita-cancela-en-empaque", "caso=salidas&rol=secretaria&etapa=packaging", async p => {
  const hay = await cancelarEnMas(p);
  let despacha = false;
  if (hay) { await p.getByRole("menuitem", { name: /Cancelar orden/ }).click(); await espera(p, 300); despacha = /accion:cancel_order/.test(await log(p)); }
  ok("det-180-lupita-cancela-en-empaque", hay && despacha, `Lupita, una orden en Empaque sin facturar: «Cancelar orden» ${hay ? "está" : "NO está"}${hay ? (despacha ? " y la pide a App" : " pero no hace nada") : ""}`);
});
await caso("det-181-lupita-cancela-en-maquina", "caso=salidas&rol=secretaria&etapa=in_production", async p => {
  const hay = await cancelarEnMas(p);
  ok("det-181-lupita-cancela-en-maquina", hay, `Lupita, una orden en máquina sin facturar: «Cancelar orden» ${hay ? "está" : "NO está"}`);
});
await caso("det-182-lupita-no-cancela-con-partes", "caso=resto&rol=secretaria&etapa=salidas", async p => {
  const hay = await cancelarEnMas(p);
  ok("det-182-lupita-no-cancela-con-partes", !hay, `Lupita, una orden en Salidas que va por partes: «Cancelar orden» ${hay ? "SÍ está (la base se la rechaza: la cancela Dirección)" : "no está"}`);
});
await caso("det-183-lupita-no-cancela-con-saldo", "caso=salidas&rol=secretaria&etapa=packaging", async p => {
  await p.evaluate(() => window.__cambiar({ credit_applied_at: "2026-10-15T10:00:00Z" })); await espera(p, 300);
  const hay = await cancelarEnMas(p);
  ok("det-183-lupita-no-cancela-con-saldo", !hay, `Lupita, una orden pagada con saldo a favor: «Cancelar orden» ${hay ? "SÍ está (le movería el saldo al cliente: Dirección)" : "no está"}`);
});
await caso("det-184-lupita-no-cancela-con-folio-anticipado", "caso=salidas&rol=secretaria&etapa=packaging", async p => {
  await p.evaluate(() => window.__cambiar({ invoice_folio: "F-181", invoice_type: "factura", invoice_pre_assigned: true })); await espera(p, 300);
  const hay = await cancelarEnMas(p);
  ok("det-184-lupita-no-cancela-con-folio-anticipado", !hay, `Lupita, una orden con folio anticipado: «Cancelar orden» ${hay ? "SÍ está" : "no está"}`);
});
await caso("det-185-el-vendedor-como-antes", "caso=salidas&rol=vendedor&etapa=packaging", async p => {
  const hay = await cancelarEnMas(p);
  ok("det-185-el-vendedor-como-antes", !hay, `el vendedor, una orden en Empaque: «Cancelar orden» ${hay ? "SÍ está (esto no se le dio)" : "no está, como antes"}`);
});
await caso("det-186-lupita-en-su-etapa-con-saldo", "caso=borrador&rol=secretaria", async p => {
  await p.evaluate(() => window.__cambiar({ credit_applied_at: "2026-10-15T10:00:00Z" })); await espera(p, 300);
  const hay = await cancelarEnMas(p);
  ok("det-186-lupita-en-su-etapa-con-saldo", !hay, `Lupita, en captura, una orden ya pagada con saldo a favor: «Cancelar orden» ${hay ? "SÍ está (la base se la rechaza: Dirección)" : "no está"}`);
});
// vuelta 3, por donde no se diseñó: lo que la base le rechazaría y la pantalla no siempre ve
await caso("det-187-lupita-sin-saber-si-va-por-partes", "caso=salidas&rol=secretaria&etapa=packaging", async p => {
  await p.evaluate(() => window.__cambiar({ fiscal_desconocido: true })); await espera(p, 300);
  const hay = await cancelarEnMas(p);
  ok("det-187-lupita-sin-saber-si-va-por-partes", !hay, `Lupita, sin saber si la orden va por partes (la lectura falló): «Cancelar orden» ${hay ? "SÍ está (una lectura que falla no es permiso)" : "no está"}`);
});
await caso("det-188-lupita-en-grupo-de-oc", "caso=salidas&rol=secretaria&etapa=packaging", async p => {
  await p.evaluate(() => window.__cambiar({ oc_invoice_group_id: "g-oc-1" })); await espera(p, 300);
  const hay = await cancelarEnMas(p);
  ok("det-188-lupita-en-grupo-de-oc", !hay, `Lupita, una orden de un grupo de OC facturado: «Cancelar orden» ${hay ? "SÍ está (es de Dirección)" : "no está"}`);
});

// v10.84.114 — «Facturar por partes» antes de Salidas, a la vista (Marcelo, 15-oct: «vi con Karla y no vi ninguna opción para poder hacerlo… que
//   funcione en cualquier etapa»). La base lo acepta desde v10.84.89 (cada parte va como folio anticipado; la orden se entrega en Salidas), pero
//   antes de Salidas sólo se llegaba por «Asignar folio anticipado», y ahí sólo salía si el cliente ya tenía una factura hecha sin orden.
const enMas = async (p, re) => { const hay = await abrirMas(p); return hay ? re.test(await p.getByRole("menu").innerText()) : false; };
await caso("det-189-karla-por-partes-en-empaque", "caso=salidas&rol=karla&etapa=packaging", async p => {
  const hay = await enMas(p, /Facturar por partes/);
  let despacha = false, encima = false;
  if (hay) { await p.getByRole("menuitem", { name: /Facturar por partes/ }).click(); await espera(p, 300); const l = await log(p); despacha = /accion:split_invoice/.test(l); encima = !/cerrado/.test(l) && (await cuantosDialogos(p)) === 2; }
  ok("det-189-karla-por-partes-en-empaque", hay && despacha && encima, `Karla, una orden en Empaque: «Facturar por partes» ${hay ? "está" : "NO está"}${hay ? (despacha ? ", la pide a App" + (encima ? " y se abre encima del detalle" : " y el detalle SE CIERRA") : " pero no hace nada") : ""}`);
});
await caso("det-190-karla-por-partes-en-maquina", "caso=salidas&rol=karla&etapa=in_production", async p => {
  const hay = await enMas(p, /Facturar por partes/);
  ok("det-190-karla-por-partes-en-maquina", hay, `Karla, una orden en máquina: «Facturar por partes» ${hay ? "está" : "NO está"}`);
});
await caso("det-191-por-partes-en-salidas-no-se-repite", "caso=salidas&rol=karla", async p => {
  const hay = await enMas(p, /Facturar por partes/);
  ok("det-191-por-partes-en-salidas-no-se-repite", !hay, `en Salidas «Facturar por partes» es su botón de siempre: en «Más» ${hay ? "SE REPITE" : "no se repite"}`);
});
await caso("det-192-por-partes-no-para-lupita", "caso=salidas&rol=secretaria&etapa=packaging", async p => {
  const hay = await enMas(p, /Facturar por partes/);
  ok("det-192-por-partes-no-para-lupita", !hay, `Lupita: «Facturar por partes» ${hay ? "SÍ está (es de Karla y Dirección; la base se lo rechaza)" : "no está"}`);
});
await caso("det-193-por-partes-no-con-folio-anticipado", "caso=salidas&rol=karla&etapa=packaging", async p => {
  await p.evaluate(() => window.__cambiar({ invoice_folio: "F-181", invoice_type: "factura", invoice_pre_assigned: true })); await espera(p, 300);
  const hay = await enMas(p, /Facturar por partes/);
  ok("det-193-por-partes-no-con-folio-anticipado", !hay, `con folio anticipado: «Facturar por partes» ${hay ? "SÍ está (es uno u otro)" : "no está"}`);
});
await caso("det-194-por-partes-no-sin-precio", "caso=salidas&rol=karla&etapa=packaging", async p => {
  await p.evaluate(() => window.__cambiar({ price: null })); await espera(p, 300);
  const hay = await enMas(p, /Facturar por partes/);
  ok("det-194-por-partes-no-sin-precio", !hay, `sin precio: «Facturar por partes» ${hay ? "SÍ está (App la rechaza: «Captura el precio antes»)" : "no está"}`);
});
// vuelta 3, por donde no se diseñó: la maquila lleva su precio al cliente en maq_price (price va vacío)
await caso("det-195-por-partes-maquila", "caso=maquila&rol=karla", async p => {
  const sin = await enMas(p, /Facturar por partes/); await p.keyboard.press("Escape"); await espera(p, 200);
  await p.evaluate(() => window.__cambiar({ maq_price: 972 })); await espera(p, 300);
  const con = await enMas(p, /Facturar por partes/);
  ok("det-195-por-partes-maquila", !sin && con, `una maquila en proceso: sin precio al cliente «Facturar por partes» ${sin ? "SÍ está" : "no está"}; con $972 (maq_price) ${con ? "está" : "NO está"}`);
});

// v10.84.116 — Karla recibe de maquila desde «Más» (la maquila completa con el proveedor, con su precio al cliente y su costo), y dice a
//   quién se le avisa (Lupita, o el vendedor que la lleva); Lupita, no desde aquí (lo suyo es «Recibimos el Trabajo»). Vuelta 1: contra v10.84.115.
const itemRecibir = p => p.getByRole("menuitem", { name: /Ya llegó de la maquila/ });
await caso("det-196-karla-recibe-de-maquila", "caso=maquila&rol=karla", async p => {
  const sin = await enMas(p, /Ya llegó de la maquila/); await p.keyboard.press("Escape"); await espera(p, 200);
  await p.evaluate(() => window.__cambiar({ maq_price: 972 })); await espera(p, 300);
  const con = await enMas(p, /Ya llegó de la maquila/);
  const t = con ? (await itemRecibir(p).innerText()).replace(/\s+/g, " ") : "";
  let despacha = false;
  if (con) { await itemRecibir(p).click(); await espera(p, 300); despacha = /accion:jalar_a_salidas/.test(await log(p)); }
  ok("det-196-karla-recibe-de-maquila", !sin && con && /Lupita/.test(t) && /MAKILA/.test(t) && despacha,
    `una maquila con el proveedor: sin precio al cliente «Ya llegó de la maquila» ${sin ? "SÍ está" : "no está"}; con $972 ${con ? "«" + t + "»" + (despacha ? " y la pide a App" : " pero no hace nada") : "NO está"}`);
});
await caso("det-197-lupita-no-desde-mas", "caso=maquila&rol=secretaria", async p => {
  await p.evaluate(() => window.__cambiar({ maq_price: 972 })); await espera(p, 300);
  const hay = await enMas(p, /Ya llegó de la maquila/);
  ok("det-197-lupita-no-desde-mas", !hay, `Lupita: «Ya llegó de la maquila» en «Más» ${hay ? "SÍ está (lo suyo es «Recibimos el Trabajo»)" : "no está"}`);
});
await caso("det-198-avisa-al-vendedor-que-la-lleva", "caso=maquila&rol=karla&agente=Genaro", async p => {
  await p.evaluate(() => window.__cambiar({ maq_price: 972 })); await espera(p, 300);
  const con = await enMas(p, /Ya llegó de la maquila/);
  const t = con ? (await itemRecibir(p).innerText()).replace(/\s+/g, " ") : "";
  ok("det-198-avisa-al-vendedor-que-la-lleva", con && /Genaro/.test(t) && !/Lupita/.test(t), `la maquila de Genaro: ${con ? "«" + t + "»" : "«Ya llegó de la maquila» NO está"}`);
});

// (vuelta 3) sin proveedor capturado, y el precio al cliente en el límite (0 y negativo no; centavos sí, como doAdv)
await caso("det-199-sin-proveedor-no-dice-null", "caso=maquila&rol=karla", async p => {
  await p.evaluate(() => window.__cambiar({ maq_price: 972, maq_provider: null })); await espera(p, 300);
  const con = await enMas(p, /Ya llegó de la maquila/);
  const t = con ? (await itemRecibir(p).innerText()).replace(/\s+/g, " ") : "";
  ok("det-199-sin-proveedor-no-dice-null", con && !/null|undefined|\(\)/.test(t), `sin proveedor: ${con ? "«" + t + "»" : "«Ya llegó de la maquila» NO está"}`);
});
await caso("det-200-precio-en-el-limite", "caso=maquila&rol=karla", async p => {
  const r = [];
  for (const v of [0, -5, 0.5]) {
    await p.evaluate(v => window.__cambiar({ maq_price: v }), v); await espera(p, 250);
    r.push(v + ":" + (await enMas(p, /Ya llegó de la maquila/) ? "sí" : "no")); await p.keyboard.press("Escape"); await espera(p, 200);
  }
  ok("det-200-precio-en-el-limite", r.join(" ") === "0:no -5:no 0.5:sí", "precio al cliente → «Ya llegó de la maquila»: " + r.join(" · "));
});

// v10.84.117 — también la que Lupita no marcó como enviada (Marcelo, 15-oct). Vuelta 1: contra v10.84.116.
await caso("det-201-sin-marcar-como-enviada", "caso=maquila&rol=karla&etapa=maq_created", async p => {
  await p.evaluate(() => window.__cambiar({ maq_price: 972 })); await espera(p, 300);
  const con = await enMas(p, /Ya llegó de la maquila/);
  const t = con ? (await itemRecibir(p).innerText()).replace(/\s+/g, " ") : "";
  ok("det-201-sin-marcar-como-enviada", con && /no la marcó como enviada/.test(t) && /Lupita/.test(t), `la maquila sin marcar como enviada: ${con ? "«" + t + "»" : "«Ya llegó de la maquila» NO está"}`);
});

// (vuelta 3) la de un vendedor con usuario: «Genaro no la marcó como enviada», y el aviso para él
await caso("det-202-sin-enviar-de-genaro", "caso=maquila&rol=karla&etapa=maq_created&agente=Genaro", async p => {
  await p.evaluate(() => window.__cambiar({ maq_price: 972 })); await espera(p, 300);
  const con = await enMas(p, /Ya llegó de la maquila/);
  const t = con ? (await itemRecibir(p).innerText()).replace(/\s+/g, " ") : "";
  ok("det-202-sin-enviar-de-genaro", con && /Genaro no la marcó como enviada/.test(t) && /a Genaro le llega aviso/.test(t) && !/Lupita/.test(t), `la de Genaro sin marcar como enviada: ${con ? "«" + t + "»" : "«Ya llegó de la maquila» NO está"}`);
});

// v10.84.118 — «Corregir precio» también de lo ya foliado sin timbrar (la entrega 2 de CobranzaFlow): «Más» la ofrece con su folio; con cobros no, ni al
//   vendedor. Vuelta 1: contra v10.84.117.
await caso("det-203-corregir-la-foliada", "caso=salidas&rol=karla", async p => {
  await p.evaluate(() => window.__cambiar({ invoice_folio: "F-181", invoice_type: "factura", invoice_pre_assigned: true, payment_status: "unpaid" })); await espera(p, 300);
  const hay = await enMas(p, /Corregir precio/);
  const t = hay ? (await p.getByRole("menuitem", { name: /Corregir precio/ }).innerText()).replace(/\s+/g, " ") : "";
  let despacha = false;
  if (hay) { await p.getByRole("menuitem", { name: /Corregir precio/ }).click(); await espera(p, 300); despacha = /accion:corregir_precio/.test(await log(p)); }
  ok("det-203-corregir-la-foliada", hay && /F-181/.test(t) && /mismo folio/.test(t) && despacha, `con F-181 anticipada: ${hay ? "«" + t + "»" + (despacha ? " y la pide a App" : " pero no hace nada") : "«Corregir precio» NO está"}`);
});
await caso("det-204-la-foliada-con-cobros-no", "caso=salidas&rol=karla", async p => {
  await p.evaluate(() => window.__cambiar({ invoice_folio: "F-181", invoice_type: "factura", payment_status: "partial" })); await espera(p, 300);
  const conCobro = await enMas(p, /Corregir precio/); await p.keyboard.press("Escape"); await espera(p, 200);
  ok("det-204-la-foliada-con-cobros-no", !conCobro, `F-181 con un pago parcial: «Corregir precio» ${conCobro ? "SÍ está (la base lo frena: «ya tiene cobros»)" : "no está"}`);
});

// v10.84.159 — el reloj del detalle dice DESDE CUÁNDO cuando la orden entró a su máquina antes de hoy (como el tablero desde v10.84.58): P-0591
//   lleva en la Printmaster 74 desde el 6-oct, y el detalle lo decía en cientos de horas corridas
await caso("det-205-el-reloj-dice-desde-cuando", "caso=alertas&rol=produccion", async p => {
  const t = await textoArriba(p);
  const reloj = (t.match(/desde (ayer|el [^:]+?) \d{1,2}:\d{2}|\b\d+h \d+m\b|\b\d+m\b/) || ["(sin reloj)"])[0];
  ok("det-205-el-reloj-dice-desde-cuando", /^desde /.test(reloj), `P-0591, en la Printmaster 74 desde el 6-oct: «${reloj}»`);
});

// v10.84.161 — el detalle, hoja de trabajo para el piso (la critique del detalle como Producción, 19-oct): Gerardo abre la orden desde el tablero para
//   correrla y a 1366 lo primero eran «Tipo» y «Cantidad» (los dice el encabezado), la categoría, quién la creó y el vendedor; los acabados y las
//   notas («OC 9889») quedaban abajo del corte del cuerpo (414 px a la vista de 775). A quien corre el trabajo (Producción, Pre-prensa, Germán), lo
//   que se corre primero; a todos, sin repetir lo del encabezado. La oficina conserva su orden (el cliente primero).
const delDetalle = p => dlg(p).evaluate(d => {
  const propio = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").replace(/\s+/g, " ").trim();
  const secciones = [...d.querySelectorAll("div")].map(e => ({ t: propio(e), y: e.getBoundingClientRect().top }))
    .filter(x => /^(Cliente|Producto|Especificaciones|Notas)$/.test(x.t));
  const cuerpo = [...d.querySelectorAll("*")].find(e => { const s = getComputedStyle(e); return /(auto|scroll)/.test(s.overflowY) && e.clientHeight > 150; });
  const fondo = cuerpo ? cuerpo.getBoundingClientRect().bottom : innerHeight;
  const filas = [...d.querySelectorAll("dl")].map(x => ({ l: (x.querySelector("dt")?.textContent || "").trim(), v: (x.querySelector("dd")?.textContent || "").trim(), abajo: x.getBoundingClientRect().bottom }));
  const notas = [...d.querySelectorAll("div")].find(e => /OC 9889/.test(propio(e)));
  return { orden: secciones.sort((a, b) => a.y - b.y).map(x => x.t), filas: filas.map(f => ({ l: f.l, v: f.v, aLaVista: f.abajo <= fondo + 1 })),
    notasALaVista: notas ? notas.getBoundingClientRect().top < fondo - 8 : null, encabezado: (d.querySelector("h2, h3")?.closest("div")?.parentElement?.innerText || "").replace(/\s+/g, " ").slice(0, 200) };
});
const ESPECS = ["Papel", "Medidas", "Tintas Frente", "Acabados"];
for (const [n, rol, etapa] of [["206", "produccion", "in_production"], ["209", "preprensa", "design"], ["210", "german", "ctp"]]) {
  await caso(`det-${n}-${rol}-ve-primero-lo-que-corre`, `caso=factura&rol=${rol}&etapa=${etapa}`, async p => {
    const r = await delDetalle(p);
    const iE = r.orden.indexOf("Especificaciones"), iP = r.orden.indexOf("Producto");
    const ocultas = ESPECS.filter(l => { const f = r.filas.find(x => x.l === l); return !f || !f.aLaVista; });
    ok(`det-${n}-${rol}-ve-primero-lo-que-corre`, iE >= 0 && (iP < 0 || iE < iP) && ocultas.length === 0,
      `${rol}, a 1366: ${r.orden.join(" → ") || "(sin secciones)"}; ${ocultas.length ? "abajo del corte: " + ocultas.join(", ") : "papel, medidas, tintas y acabados a la vista"}`);
  });
}
await caso("det-207-las-notas-a-la-vista-de-produccion", "caso=factura&rol=produccion&etapa=in_production", async p => {
  await p.evaluate(() => window.__cambiar({ notes: "OC 9889 · empacar de 100 en 100 con ligas" })); await espera(p, 400);
  const r = await delDetalle(p);
  ok("det-207-las-notas-a-la-vista-de-produccion", r.notasALaVista === true, r.notasALaVista == null ? "las notas no salen en el detalle" : `las notas («OC 9889…») ${r.notasALaVista ? "a la vista" : "ABAJO del corte (hay que bajar para leerlas)"}; orden: ${r.orden.join(" → ")}`);
});
for (const [n, rol] of [["208", "karla"], ["211", "produccion"]]) {
  await caso(`det-${n}-sin-repetir-el-encabezado-${rol}`, `caso=factura&rol=${rol}`, async p => {
    const r = await delDetalle(p);
    const repetidas = r.filas.filter(f => (f.l === "Tipo" && f.v === "Formatos") || (f.l === "Cantidad" && /5,000/.test(f.v))).map(f => f.l + " «" + f.v + "»");
    ok(`det-${n}-sin-repetir-el-encabezado-${rol}`, repetidas.length === 0, repetidas.length ? `repite lo del encabezado («Formatos · 5,000 pzas»): ${repetidas.join(", ")}` : "el cuerpo no repite el tipo ni la cantidad del encabezado");
  });
}
// (vuelta 3, por donde no se diseñó) la orden SIN tipo: el encabezado enseña la descripción, y el cuerpo no la repite; la maquila como Producción (sin
//   especificaciones) abre y dice lo que es; el vendedor que no es dueño sigue sin ver las notas (pueden traer acuerdos); Dirección conserva su orden
await caso("det-213-sin-tipo-no-repite-la-descripcion", "caso=factura&rol=produccion&etapa=in_production", async p => {
  await p.evaluate(() => window.__cambiar({ product_type: null })); await espera(p, 400);
  // (la primera versión buscaba el encabezado como h2/h3, y el detalle no los usa: era de la prueba; ahora cuenta cuántas veces sale en todo el detalle)
  const veces = await dlg(p).evaluate(d => (d.textContent.match(/FORMATO 5 PUNTOS DE SEGURIDAD/g) || []).length);
  ok("det-213-sin-tipo-no-repite-la-descripcion", veces === 1,
    `sin tipo: «FORMATO 5 PUNTOS DE SEGURIDAD» sale ${veces} vez/veces en el detalle (${veces === 1 ? "en el encabezado" : veces ? "el cuerpo la REPITE" : "NO dice qué es"})`);
});
await caso("det-214-la-maquila-como-produccion", "caso=maquila&rol=produccion", async p => {
  const r = await delDetalle(p);
  ok("det-214-la-maquila-como-produccion", r.orden.includes("Producto") && !r.filas.some(f => f.l === "Costo" || f.l === "Precio"),
    `una maquila, como Producción: ${r.orden.join(" → ") || "(sin secciones)"}; ${r.filas.some(f => f.l === "Costo" || f.l === "Precio") ? "VE el costo o el precio" : "sin costo ni precio"}`);
});
await caso("det-215-el-vendedor-ajeno-no-ve-las-notas", "caso=factura&rol=vendedor&login=otro", async p => {
  await p.evaluate(() => window.__cambiar({ notes: "OC 9889 · le dejamos el 10% por pronto pago" })); await espera(p, 400);
  const t = await textoDlg(p);
  ok("det-215-el-vendedor-ajeno-no-ve-las-notas", !/OC 9889/.test(t), `un vendedor que no es dueño: las notas ${/OC 9889/.test(t) ? "SE VEN (pueden traer acuerdos y descuentos)" : "no se ven"}`);
});
await caso("det-216-direccion-conserva-su-orden", "caso=factura&rol=admin", async p => {
  const r = await delDetalle(p);
  const iC = r.orden.indexOf("Cliente"), iP = r.orden.indexOf("Producto"), iE = r.orden.indexOf("Especificaciones");
  ok("det-216-direccion-conserva-su-orden", iC === 0 && iP < iE && r.filas.some(f => f.l === "ID interno"), `Dirección: ${r.orden.join(" → ")}; ${r.filas.some(f => f.l === "ID interno") ? "con su ID interno" : "SIN el ID interno"}`);
});
// la oficina conserva su orden: el cliente y lo que es, antes que las especificaciones (Lupita captura y llama al cliente)
await caso("det-212-la-oficina-conserva-su-orden", "caso=factura&rol=secretaria", async p => {
  const r = await delDetalle(p);
  const iC = r.orden.indexOf("Cliente"), iP = r.orden.indexOf("Producto"), iE = r.orden.indexOf("Especificaciones");
  ok("det-212-la-oficina-conserva-su-orden", iC === 0 && iP >= 0 && iP < iE, `Lupita: ${r.orden.join(" → ")}`);
});

// ── v10.84.171 — LA ORDEN DE UNA OC CON FOLIO COMPARTIDO CANCELADO DICE DÓNDE SE LIBERA (Marcelo, 2-nov: «me dice Karla que canceló la factura 236, pero las
//   órdenes ligadas a esa factura no se liberaron»). P-0685 va en la OC-1060, cuya F-236 se canceló ante el SAT: «Liberar folio cancelado» no sale en la orden
//   (order_folio_is_cancelled la deja a su OC) y el camino («Liberar folio de la OC») vivía sólo en el detalle de la OC, en «Histórico». Vuelta 1: escritas
//   antes del arreglo, contra v10.84.170.
await caso("det-217-la-orden-de-una-oc-con-folio-cancelado-dice-donde-se-libera", "caso=ocfoliocancelado&rol=karla", async p => {
  await espera(p, 400);
  const t = (await textoDlg(p)).replace(/\s+/g, " ");
  const dice = /F-236 ya está cancelada/.test(t) && /OC-1060/.test(t) && /se libera desde la OC/i.test(t);
  const b = dlg(p).getByRole("button", { name: /Abrir la OC-1060/ }); const hay = await b.count();
  if (hay) { await b.click(); await espera(p, 300); }
  const lleva = /accion:liberar_folio_oc/.test(await log(p));
  ok("det-217-la-orden-de-una-oc-con-folio-cancelado-dice-donde-se-libera", dice && !!hay && lleva,
    `${dice ? "dice que F-236 está cancelada y que se libera desde la OC-1060" : "NO dice que F-236 está cancelada ni dónde se libera"}; ${hay ? (lleva ? "«Abrir la OC-1060» lleva a la OC" : "«Abrir la OC-1060» no hace nada") : "SIN «Abrir la OC-1060»"}`);
});
await caso("det-218-en-mas-esta-liberar-desde-la-oc", "caso=ocfoliocancelado&rol=karla", async p => {
  await espera(p, 400);
  const hay = await enMas(p, /Liberar folio desde la OC-1060/);
  let lleva = false;
  if (hay) { await p.getByRole("menuitem", { name: /Liberar folio desde la OC-1060/ }).click(); await espera(p, 300); lleva = /accion:liberar_folio_oc/.test(await log(p)); }
  ok("det-218-en-mas-esta-liberar-desde-la-oc", hay && lleva, `en «Más» ${hay ? "está «Liberar folio desde la OC-1060»" + (lleva ? " y lleva a la OC" : " pero no hace nada") : "NO está «Liberar folio desde la OC-1060» (Karla lo busca donde vive «Liberar folio cancelado»)"}`);
});
await caso("det-222-la-orden-sola-con-folio-cancelado-tambien-lo-dice", "caso=foliocancelado&rol=karla", async p => {
  await espera(p, 400);
  const t = (await textoDlg(p)).replace(/\s+/g, " ");
  const dice = /F-117 ya está cancelada/.test(t) && /Liberar folio cancelado/.test(t);
  const enMasHay = await enMas(p, /Liberar folio cancelado/);
  ok("det-222-la-orden-sola-con-folio-cancelado-tambien-lo-dice", dice && enMasHay,
    `una orden sola con F-117 cancelada: ${dice ? "lo dice y dónde se libera" : "NO lo dice a la vista"}; en «Más» ${enMasHay ? "está «Liberar folio cancelado»" : "NO está «Liberar folio cancelado»"}`);
});

// ── v10.84.171, vuelta 2: por donde no se diseñó (escritas después del arreglo; las que cuidan una pieza se sabotean quitándola) ─────────────────────
for (const rol of ["secretaria", "vendedor", "produccion"]) await caso(`det-219-solo-direccion-y-karla-${rol}`, `caso=ocfoliocancelado&rol=${rol}`, async p => {
  await espera(p, 400);
  const t = await textoDlg(p); const pregunto = /db:ocSharedFolioIsCancelled/.test(await log(p));
  ok(`det-219-solo-direccion-y-karla-${rol}`, !/se libera desde la OC/i.test(t) && !pregunto,
    `${rol}: ${/se libera desde la OC/i.test(t) ? "SÍ ve cómo liberar el folio (es de Dirección y Karla)" : "no lo ve"}${pregunto ? "; y le preguntó a la base" : ""}`);
});
await caso("det-220-con-la-lectura-caida-no-afirma-nada", "caso=ocfoliocancelado&rol=karla&falla=oc", async p => {
  await espera(p, 500);
  const t = await textoDlg(p);
  ok("det-220-con-la-lectura-caida-no-afirma-nada", !/ya está cancelada/.test(t) && /F-236/.test(t),
    `sin la lectura: ${/ya está cancelada/.test(t) ? "AFIRMA que está cancelada" : "no afirma nada"} (el folio F-236 ${/F-236/.test(t) ? "se sigue viendo" : "NO se ve"})`);
});
await caso("det-221-con-otro-folio-en-la-oc-no-se-confunde", "caso=ocfoliocancelado&rol=karla&ocfolio=F-999", async p => {
  await espera(p, 400);
  const t = await textoDlg(p); const pregunto = /db:ocSharedFolioIsCancelled/.test(await log(p));
  ok("det-221-con-otro-folio-en-la-oc-no-se-confunde", !/se libera desde la OC/i.test(t) && !pregunto,
    `la OC lleva otro folio (F-999) que la orden (F-236): ${/se libera desde la OC/i.test(t) ? "SÍ dice que se libera desde la OC" : "no lo dice"}${pregunto ? " y preguntó por la OC" : ""}`);
});
await caso("det-223-la-factura-viva-no-dice-nada", "caso=factura&rol=karla", async p => {
  await espera(p, 400);
  const t = await textoDlg(p);
  ok("det-223-la-factura-viva-no-dice-nada", !/ya está cancelada/.test(t), `F-117 viva: ${/ya está cancelada/.test(t) ? "DICE que está cancelada" : "no dice nada"}`);
});
await caso("det-224-si-cambia-el-folio-con-el-detalle-abierto", "caso=ocfoliocancelado&rol=karla", async p => {
  await espera(p, 400);
  const antes = /F-236 ya está cancelada/.test(await textoDlg(p));
  await p.evaluate(() => window.__cambiar({ invoice_folio: "F-253" })); await espera(p, 600);
  const t = await textoDlg(p);
  ok("det-224-si-cambia-el-folio-con-el-detalle-abierto", antes && !/ya está cancelada/.test(t) && /F-253/.test(t),
    `con F-236 cancelada: ${antes ? "lo dice" : "NO lo dice"}; al pasar a F-253 (viva) con el detalle abierto: ${/ya está cancelada/.test(t) ? "SIGUE diciendo que está cancelada" : "ya no lo dice"}`);
});
await caso("det-225-el-aviso-se-lee", "caso=ocfoliocancelado&rol=karla", async p => {
  await espera(p, 400);
  const hay = /F-236 ya está cancelada/.test(await textoDlg(p)); const malos = await peoresContrastes(p);
  ok("det-225-el-aviso-se-lee", hay && malos.length === 0, !hay ? "no hay aviso que medir" : malos.length ? "sin AA: " + malos.slice(0, 6).join(" | ") : "se lee");
});

// v10.84.174 — «en printflow en el archivo no me deja editar el precio» (Marcelo, 3-nov, P-0430): a la orden entregada y por partes, Dirección no le veía ni «Editar» ni «Corregir
//   precio», y la base dice «La corrige Dirección». Ahora «Corregir precio» en «Más», con lo que falta; sólo Dirección y sólo si falta algo. Vuelta 1: contra v10.84.172.
await caso("det-226-direccion-corrige-lo-que-falta", "caso=resto&rol=admin", async p => {
  const hay = await enMas(p, /Corregir precio/);
  const t = hay ? (await p.getByRole("menuitem", { name: /Corregir precio/ }).innerText()).replace(/\s+/g, " ") : "";
  let despacha = false, encima = false;
  if (hay) { await p.getByRole("menuitem", { name: /Corregir precio/ }).click(); await espera(p, 300); const l = await log(p); despacha = /accion:corregir_precio/.test(l); encima = !/cerrado/.test(l) && (await cuantosDialogos(p)) === 2; }
  ok("det-226-direccion-corrige-lo-que-falta", hay && /Faltan \$11,811\.43 por facturar/.test(t) && /no se toca/.test(t) && despacha && encima,
    hay ? "«" + t + "»" + (despacha ? (encima ? " · encima del detalle" : " · y el detalle SE CIERRA") : " · no hace nada") : "«Corregir precio» NO está");
});
await caso("det-227-tambien-antes-de-entregar", "caso=resto&rol=admin&etapa=salidas", async p => {
  const hay = await enMas(p, /Corregir precio/);
  ok("det-227-tambien-antes-de-entregar", hay, `en Salidas con lo que falta: «Corregir precio» ${hay ? "está" : "NO está"}`);
});
for (const [rol, nombre] of [["karla", "karla"], ["secretaria", "lupita"], ["vendedor", "el-vendedor"], ["produccion", "produccion"], ["visor", "el-visor"]])
  await caso("det-228-" + nombre + "-no-corrige-lo-que-falta", "caso=resto&rol=" + rol, async p => {
    const hay = await enMas(p, /Corregir precio/);
    ok("det-228-" + nombre + "-no-corrige-lo-que-falta", !hay, `${rol}: «Corregir precio» ${hay ? "SÍ está (por tabla la base se lo rechaza)" : "no está"}`);
  });
await caso("det-229-sin-nada-por-facturar-no-hay-que-corregir", "caso=partes&rol=admin", async p => {
  const hay = await enMas(p, /Corregir precio/);
  ok("det-229-sin-nada-por-facturar-no-hay-que-corregir", !hay, `todas sus partes con folio: «Corregir precio» ${hay ? "SÍ está (no hay un resto que absorba el cambio)" : "no está"}`);
});
await caso("det-230-sigue-sin-editar-por-la-forma", "caso=resto&rol=admin", async p => {
  // la forma de la orden no se abre: cambia mucho más que el precio, y una entregada y partida ya tiene documentos
  ok("det-230-sigue-sin-editar-por-la-forma", (await p.getByRole("button", { name: /^Editar$/ }).count()) === 0, "«Editar» en la entregada y por partes");
});
// v10.84.174 — «es que está en archivo, ¿la regreso a salidas?» (Marcelo, 3-nov): «Facturar siguiente parte» vivía sólo en la ficha y en la cola de Karla, y el Archivo abre el detalle, sin ficha.
for (const [rol, nombre] of [["admin", "direccion"], ["karla", "karla"]])
  await caso("det-231-" + nombre + "-factura-lo-que-falta-desde-el-detalle", "caso=resto&rol=" + rol, async p => {
    const hay = await enMas(p, /Facturar siguiente parte/);
    const t = hay ? (await p.getByRole("menuitem", { name: /Facturar siguiente parte/ }).innerText()).replace(/\s+/g, " ") : "";
    let despacha = false, encima = false;
    if (hay) { await p.getByRole("menuitem", { name: /Facturar siguiente parte/ }).click(); await espera(p, 300); const l = await log(p); despacha = /accion:facturar_siguiente_parte/.test(l); encima = !/cerrado/.test(l) && (await cuantosDialogos(p)) === 2; }
    ok("det-231-" + nombre + "-factura-lo-que-falta-desde-el-detalle", hay && /Faltan \$11,811\.43 por facturar/.test(t) && despacha && encima,
      hay ? "«" + t + "»" + (despacha ? (encima ? " · encima del detalle" : " · y el detalle SE CIERRA") : " · no hace nada") : "«Facturar siguiente parte» NO está");
  });
for (const [rol, nombre] of [["secretaria", "lupita"], ["vendedor", "el-vendedor"], ["produccion", "produccion"], ["visor", "el-visor"]])
  await caso("det-232-" + nombre + "-no-factura-lo-que-falta", "caso=resto&rol=" + rol, async p => {
    const hay = await enMas(p, /Facturar siguiente parte/);
    ok("det-232-" + nombre + "-no-factura-lo-que-falta", !hay, `${rol}: «Facturar siguiente parte» ${hay ? "SÍ está (la base sólo deja a Dirección y Karla)" : "no está"}`);
  });
await caso("det-233-sin-nada-por-facturar-no-se-ofrece", "caso=partes&rol=karla", async p => {
  const hay = await enMas(p, /Facturar siguiente parte/);
  ok("det-233-sin-nada-por-facturar-no-se-ofrece", !hay, `todas sus partes con folio: «Facturar siguiente parte» ${hay ? "SÍ está" : "no está"}`);
});
await caso("det-234-cancelada-no-se-ofrece", "caso=resto&rol=karla&etapa=cancelled", async p => {
  const hay = await enMas(p, /Facturar siguiente parte/);
  ok("det-234-cancelada-no-se-ofrece", !hay, `cancelada: «Facturar siguiente parte» ${hay ? "SÍ está (la base la rechaza)" : "no está"}`);
});
await caso("det-235-dice-donde-a-quien-puede", "caso=resto&rol=karla", async p => {
  const t = await textoDlg(p);
  ok("det-235-dice-donde-a-quien-puede", /Se factura con Facturar siguiente parte, en «Más»/.test(t), t.match(/Facturado.{0,160}/)?.[0] || "(no dice «Facturado»)");
});
await caso("det-236-no-se-lo-dice-a-quien-no-puede", "caso=resto&rol=secretaria", async p => {
  const t = await textoDlg(p);
  ok("det-236-no-se-lo-dice-a-quien-no-puede", /Se factura con Facturar siguiente parte\./.test(t) && !/en «Más»/.test(t), t.match(/Facturado.{0,160}/)?.[0] || "(no dice «Facturado»)");
});

// v10.84.186 — Marcelo, 5-nov, por Central: el rojo, el ámbar y quién se pasó, sólo Dirección; los tiempos, todos. Vuelta 1: escritas antes del código
await caso("det-247-direccion-ve-lo-que-se-paso", "caso=tiemposrojo&rol=admin", async p => {
  const t = (await textoDlg(p)).replace(/\s+/g, " "), m = await dlg(p).locator("[data-nivel]").count();
  ok("det-247-direccion-ve-lo-que-se-paso", /lleva \S+( \S+)? hábiles en CTP · lo normal 8h/.test(t) && m > 0, `${m} marcas; «${(t.match(/lleva.{0,60}/) || [t.slice(0, 200)])[0]}»`);
});
for (const rol of ["produccion", "preprensa", "german", "karla", "secretaria", "visor"]) await caso(`det-248-${rol}-ve-el-tiempo-sin-marcas`, `caso=tiemposrojo&rol=${rol}`, async p => {
  const t = (await textoDlg(p)).replace(/\s+/g, " "), m = await dlg(p).locator("[data-nivel]").count();
  ok(`det-248-${rol}-ve-el-tiempo-sin-marcas`, /lleva \S+( \S+)? hábiles en CTP/.test(t) && !/lo normal|nada fuera|ninguna etapa se pasó/.test(t) && m === 0, `${m} marcas; «${(t.match(/lleva.{0,60}/) || [t.slice(0, 200)])[0]}»`);
});
// v10.84.186, vuelta 2: el vendedor. La suya la ve sin marcas; la de otro, como siempre, sin tiempos
await caso("det-249-el-vendedor-ve-lo-suyo-sin-marcas", "caso=tiemposrojo&rol=vendedor", async p => {
  const t = (await textoDlg(p)).replace(/\s+/g, " "), m = await dlg(p).locator("[data-nivel]").count();
  ok("det-249-el-vendedor-ve-lo-suyo-sin-marcas", /lleva \S+( \S+)? hábiles en CTP/.test(t) && !/lo normal|nada fuera|ninguna etapa se pasó/.test(t) && m === 0, `${m} marcas; «${(t.match(/lleva.{0,60}/) || [t.slice(0, 200)])[0]}»`);
});
await caso("det-250-lo-de-otro-vendedor-sin-tiempos", "caso=tiemposrojo&rol=vendedor&agente=Genaro", async p => {
  const t = (await textoDlg(p)).replace(/\s+/g, " "), m = await dlg(p).locator("[data-nivel]").count();
  ok("det-250-lo-de-otro-vendedor-sin-tiempos", !/Tiempo por etapa|hábiles/.test(t) && m === 0, `${m} marcas; «${t.slice(0, 200)}»`);
});
// a 1920, la pantalla grande de Marcelo: el mismo renglón
await caso("det-251-a-1920-tampoco", "caso=tiemposrojo&rol=produccion", async p => {
  const t = (await textoDlg(p)).replace(/\s+/g, " "), m = await dlg(p).locator("[data-nivel]").count();
  ok("det-251-a-1920-tampoco", /lleva \S+( \S+)? hábiles en CTP/.test(t) && !/lo normal/.test(t) && m === 0, `${m} marcas`);
}, { width: 1920, height: 1080 });

// ── v10.84.189 — Marcelo, 6-nov (la auditoría interna de ISO 9001, 12-nov): en Diseño, marcar que el cliente autorizó sin prueba de color. Hoy «Cliente Aprobó» sólo sale después de la prueba, y en 30 días ninguna orden pasó por ahí. Vuelta 1: escritas antes del código
const BOTON_AUT = /Cliente autorizó sin prueba/;
const aDiseno = p => p.evaluate(() => window.__cambiar({ stage: "design", current_machine: null }));
const LINEA_AUT = { action: "✅ Cliente autorizó sin prueba de color · 🎨 Diseño → 💿 CTP", date: "2026-11-06T16:00:00Z", by: "preprensa", to: "ctp" };
// v10.84.193 — Marcelo, 27-nov: «Directo a CTP» y «Sin CTP, Lista» preguntan cómo autorizó el cliente (la pregunta es de App, encima del detalle); el botón suelto
//   «Cliente autorizó sin prueba» se fue: es una de las tres respuestas. Estas cuidan lo mismo que cuidaban, con los tres botones de hoy
const SALEN = /^(Directo a CTP|Sin CTP, Lista)/;
for (const [id, rol] of [["det-252-noemi", "preprensa"], ["det-253-direccion", "admin"]]) await caso(id + "-ve-los-tres-en-diseno", "caso=alertas&rol=" + rol, async p => {
  await aDiseno(p); await espera(p, 400);
  const nombres = await dlg(p).getByRole("button").evaluateAll(l => l.map(b => (b.textContent || "").trim()));
  const i = n => nombres.findIndex(x => x.startsWith(n));
  ok(id + "-ve-los-tres-en-diseno", i("Prueba de Color") >= 0 && i("Directo a CTP") > i("Prueba de Color") && i("Sin CTP, Lista") > i("Directo a CTP") && i("Cliente autorizó sin prueba") < 0, nombres.filter(x => /Prueba|autorizó|CTP/.test(x)).join(" | "));
});
for (const [rol, etapa] of [["produccion", "design"], ["german", "design"], ["karla", "design"], ["secretaria", "design"], ["vendedor", "design"], ["preprensa", "ctp"], ["admin", "ctp"], ["preprensa", "proof_client"], ["preprensa", "draft"], ["admin", "ready"]]) await caso(`det-254-${rol}-en-${etapa}-no-lo-tiene`, "caso=alertas&rol=" + rol, async p => {
  await p.evaluate(e => window.__cambiar({ stage: e, current_machine: null }), etapa); await espera(p, 400);
  const n = await dlg(p).getByRole("button", { name: BOTON_AUT }).count(), m = await dlg(p).getByRole("button", { name: SALEN }).count();
  ok(`det-254-${rol}-en-${etapa}-no-lo-tiene`, n === 0 && m === 0, `${n} sueltos · ${m} de salir de Diseño`);
});
await caso("det-254-flujos-en-diseno-solo-pre-prensa-y-direccion", "flujos=1", async p => {
  const t = k => p.locator(`[data-k="${k}"]`).innerText({ timeout: 3000 }).catch(() => "(no está)");
  const si = await Promise.all(["design|preprensa", "design|admin"].map(t)), no = await Promise.all(["design|produccion", "design|german", "design|karla", "design|secretaria", "design|vendedor", "ctp|preprensa", "ctp|admin", "proof_client|preprensa", "proof_client|admin", "draft|preprensa", "draft|admin", "ready|admin"].map(t));
  const sale = x => /Directo a CTP/.test(x) && /Sin CTP, Lista/.test(x);
  ok("det-254-flujos-en-diseno-solo-pre-prensa-y-direccion", si.every(x => sale(x) && !BOTON_AUT.test(x)) && !no.some(x => /Directo a CTP|Sin CTP, Lista/.test(x) || BOTON_AUT.test(x)) && !no.includes("(no está)"), `sí: ${si.map(sale).join()} · no: ${no.map(x => /Directo a CTP|Sin CTP, Lista/.test(x)).join()}`);
});
for (const [id, boton, arg] of [["det-255-directo-a-ctp-pregunta-en-app-y-el-detalle-se-queda", "Directo a CTP", "ctp"], ["det-267-sin-ctp-lista-pregunta-en-app-y-el-detalle-se-queda", "Sin CTP, Lista", "ready"]]) await caso(id, "caso=alertas&rol=preprensa", async p => {
  await aDiseno(p); await espera(p, 400);
  await dlg(p).getByRole("button", { name: boton, exact: true }).click(); await espera(p, 800);
  const l = await log(p), abierto = await p.locator('[role="dialog"]').count(), t = await textoDlg(p);
  // no pregunta dos veces: la pregunta de «¿Pasar P-… a …?» del detalle no sale; la de App dice cómo autorizó el cliente
  ok(id, new RegExp("accion:salir_de_diseno " + arg).test(l) && !/accion:advance/.test(l) && abierto >= 1 && !/¿Pasar .* a «/.test(t), `${(l.match(/accion:\S+( \S+)?/g) || []).join()} · diálogos ${abierto}`);
});
await caso("det-256-el-detalle-dice-quien-y-cuando", "caso=alertas&rol=karla", async p => {
  await p.evaluate(x => window.__cambiar({ stage: "ctp", current_machine: null, proof_approved: x.date, timeline: [x] }), LINEA_AUT); await espera(p, 400);
  const t = (await dlg(p).innerText()).replace(/\s+/g, " ");
  ok("det-256-el-detalle-dice-quien-y-cuando", /Cliente autorizó\s+Sin prueba de color · 06-nov[^·]* · Noemí/i.test(t), (t.match(/Cliente autorizó.{0,70}/i) || [t.slice(0, 120)])[0]);
});
await caso("det-257-la-aprobada-con-prueba-dice-con-prueba", "caso=alertas&rol=karla", async p => {
  await p.evaluate(() => window.__cambiar({ stage: "ctp", current_machine: null, proof_approved: "2026-11-06T16:00:00Z", timeline: [{ action: "✅ Prueba aprobada", date: "2026-11-06T16:00:00Z", by: "secretaria", to: "ctp" }] })); await espera(p, 400);
  const t = (await dlg(p).innerText()).replace(/\s+/g, " ");
  ok("det-257-la-aprobada-con-prueba-dice-con-prueba", /Cliente autorizó\s+Con prueba de color · 06-nov[^·]* · Lupita/i.test(t) && !/Sin prueba de color/.test(t), (t.match(/Cliente autorizó.{0,70}/i) || [t.slice(0, 120)])[0]);
});
await caso("det-258-regresada-a-diseno-ya-no-esta-autorizada", "caso=alertas&rol=karla", async p => {
  await p.evaluate(x => window.__cambiar({ stage: "design", current_machine: null, proof_approved: null, timeline: [x] }), LINEA_AUT); await espera(p, 400);
  const t = (await dlg(p).innerText()).replace(/\s+/g, " ");
  ok("det-258-regresada-a-diseno-ya-no-esta-autorizada", !/Cliente autorizó|Sin prueba de color/i.test(t), (t.match(/Cliente autorizó.{0,70}/i) || ["(sin el renglón)"])[0]);
});
await caso("det-259-una-vieja-sin-bitacora-no-inventa-a-nadie", "caso=alertas&rol=karla", async p => {
  await p.evaluate(() => window.__cambiar({ stage: "ctp", current_machine: null, proof_approved: "2026-05-06T16:00:00Z", timeline: [] })); await espera(p, 400);
  const t = (await dlg(p).innerText()).replace(/\s+/g, " "), r = (t.match(/Cliente autorizó.{0,50}/i) || [""])[0];
  ok("det-259-una-vieja-sin-bitacora-no-inventa-a-nadie", /Cliente autorizó/i.test(r) && !/prueba de color/.test(r) && !/Noemí|Lupita|undefined|null/.test(r), r);
});
await caso("det-260-lo-ultimo-manda-si-hubo-de-las-dos", "caso=alertas&rol=karla", async p => {
  await p.evaluate(x => window.__cambiar({ stage: "ctp", current_machine: null, proof_approved: "2026-11-09T16:00:00Z", timeline: [x, { action: "✅ Prueba aprobada", date: "2026-11-09T16:00:00Z", by: "secretaria", to: "ctp" }] }), LINEA_AUT); await espera(p, 400);
  const t = (await dlg(p).innerText()).replace(/\s+/g, " ");
  ok("det-260-lo-ultimo-manda-si-hubo-de-las-dos", /Con prueba de color/.test(t) && !/Sin prueba de color/.test(t), (t.match(/Cliente autorizó.{0,70}/i) || [""])[0]);
});
await caso("det-261-la-entrega-dice-si-es-la-estandar", "caso=factura&rol=karla", async p => {
  await p.evaluate(() => window.__cambiar({ due_date: "2026-11-19", delivery_calculated_at: "2026-11-06T16:00:00Z" })); await espera(p, 400);
  const a = (await dlg(p).innerText()).replace(/\s+/g, " ");
  await p.evaluate(() => window.__cambiar({ delivery_calculated_at: null })); await espera(p, 400);
  const b = (await dlg(p).innerText()).replace(/\s+/g, " ");
  ok("det-261-la-entrega-dice-si-es-la-estandar", /ENTREGA\s+jue 19-nov · estándar/.test(a) && /ENTREGA\s+jue 19-nov/.test(b) && !/· estándar/.test(b),   // (v10.84.192) y el día de la semana, como lo dice Lupita al teléfono
    `${(a.match(/ENTREGA\s.{0,30}/) || [a.slice(0, 200)])[0]} | ${(b.match(/ENTREGA\s.{0,30}/) || [""])[0]}`);
});

await caso("det-266-una-fecha-de-dedazo-de-las-de-antes-se-dice-como-antes", "caso=factura&rol=karla", async p => {
  await p.evaluate(() => window.__cambiar({ due_date: "0026-06-01", delivery_calculated_at: null })); await espera(p, 400);
  const a = (await dlg(p).innerText()).replace(/\s+/g, " ");
  // (sabotajes) y sin día de la semana: esa fecha no existe (sin los candados de fechaEnPalabras salía «mar 1-jun», el martes de 1926, y pasaba)
  ok("det-266-una-fecha-de-dedazo-de-las-de-antes-se-dice-como-antes", /ENTREGA\s+\S+/.test(a) && !/undefined|NaN|Invalid/.test(a) && !/ENTREGA\s+(lun|mar|mié|jue|vie|sáb|dom)\s/.test(a), (a.match(/ENTREGA\s.{0,30}/) || [""])[0]);
});

// ── v10.84.189, vuelta 2 ──
await caso("det-262-lo-principal-sigue-siendo-prueba-de-color", "caso=alertas&rol=preprensa", async p => {
  await aDiseno(p); await espera(p, 400);
  const principal = await dlg(p).locator('button[style*="--principal"]').evaluateAll(l => l.map(b => (b.textContent || "").trim()));
  ok("det-262-lo-principal-sigue-siendo-prueba-de-color", principal.length === 1 && /^Prueba de Color/.test(principal[0]), principal.join(" | "));
});
await caso("det-263-en-pausa-se-porta-como-los-otros-dos", "caso=alertas&rol=preprensa", async p => {
  await p.evaluate(() => window.__cambiar({ stage: "design", current_machine: null, snooze_reason: "El cliente enviará corrección", snooze_stage: "design", snoozed_by: "preprensa", snooze_kind: "awaiting_client" })); await espera(p, 400);
  const a = await dlg(p).getByRole("button", { name: "Sin CTP, Lista", exact: true }).count(), b = await dlg(p).getByRole("button", { name: "Directo a CTP", exact: true }).count(), c = await dlg(p).getByRole("button", { name: BOTON_AUT }).count();
  ok("det-263-en-pausa-se-porta-como-los-otros-dos", a === b && c === 0, `Sin CTP ${a} · Directo a CTP ${b} · suelto ${c}`);
});
for (const [id, vp] of [["det-264a-a-1366", { width: 1366, height: 768 }], ["det-264b-a-1920", { width: 1920, height: 1080 }], ["det-264c-a-360", { width: 360, height: 740 }]]) await caso(id + "-los-tres-botones-caben", "caso=alertas&rol=preprensa", async p => {
  await aDiseno(p); await espera(p, 500);
  const r = await dlg(p).evaluate(d => { const c = d.getBoundingClientRect(); return [...d.querySelectorAll("button")].filter(b => /Prueba de Color|Cliente autorizó|Directo a CTP|Sin CTP/.test(b.textContent)).map(b => { const x = b.getBoundingClientRect(); return { t: b.textContent.trim().slice(0, 16), dentro: x.left >= c.left - 1 && x.right <= c.right + 1, alto: Math.round(x.height), corte: b.scrollWidth > b.clientWidth + 1 }; }); });
  ok(id + "-los-tres-botones-caben", r.length === 3 && !r.some(x => /^Cliente autor/.test(x.t)) && r.every(x => x.dentro && !x.corte), JSON.stringify(r));
}, vp);
// ── v10.84.193 — lo que se guarda al salir de Diseño, como se lee en el detalle (Karla, Dirección, quien sea): cómo, quién del cliente, por dónde, cuándo y quién lo registró ──
const RENGLON = (action, date = "2026-11-27T16:00:00Z") => ({ action, date, by: "preprensa", to: "ctp" });
for (const [id, accion, dice] of [
  ["det-268-aprobo-la-prueba", "✅ Cliente aprobó la prueba · Ana Pérez por WhatsApp · 🎨 Diseño → 💿 CTP", /Cliente autorizó\s+Aprobó la prueba · Ana Pérez por WhatsApp · 27-nov[^·]* · Noemí/i],
  ["det-269-sin-ver-prueba", "✅ Cliente autorizó sin ver prueba · Lic. Ramírez por correo · 🎨 Diseño → 💿 CTP", /Cliente autorizó\s+Sin ver prueba · Lic\. Ramírez por correo · 27-nov[^·]* · Noemí/i],
  ["det-270-reimpresion", "✅ Reimpresión sin cambios de P-1301 · 🎨 Diseño → 💿 CTP", /Cliente autorizó\s+Reimpresión sin cambios de P-1301 · 27-nov[^·]* · Noemí/i],
  ["det-271-en-persona", "✅ Cliente aprobó la prueba · Don Beto en persona · 🎨 Diseño → ✅ Lista para imprimir", /Cliente autorizó\s+Aprobó la prueba · Don Beto en persona · 27-nov[^·]* · Noemí/i],
  // un «por» dentro del nombre no se confunde con el de por dónde
  ["det-272-un-por-dentro-del-nombre", "✅ Cliente aprobó la prueba · Ana por parte de compras por correo · 🎨 Diseño → 💿 CTP", /Aprobó la prueba · Ana por parte de compras por correo · 27-nov/],
  // (vuelta 2) la reimpresión de una de las de antes del corte (H-…), y un renglón sin «por dónde» (escrito a mano en la base): no inventa ni dice «null»
  ["det-274-reimpresion-de-una-h", "✅ Reimpresión sin cambios de H-3657 · 🎨 Diseño → 💿 CTP", /Cliente autorizó\s+Reimpresión sin cambios de H-3657 · 27-nov[^·]* · Noemí/i],
  ["det-275-sin-por-donde-no-inventa", "✅ Cliente aprobó la prueba · Ana · 🎨 Diseño → 💿 CTP", /Cliente autorizó\s+Aprobó la prueba · 27-nov[^·]* · Noemí/i],
]) await caso(id, "caso=alertas&rol=karla", async p => {
  await p.evaluate(x => window.__cambiar({ stage: "ctp", current_machine: null, proof_approved: x.date, timeline: [x] }), RENGLON(accion)); await espera(p, 400);
  const t = (await dlg(p).innerText()).replace(/\s+/g, " ");
  ok(id, dice.test(t) && !/undefined|null/.test((t.match(/Cliente autorizó.{0,100}/i) || [""])[0]), (t.match(/Cliente autorizó.{0,100}/i) || [t.slice(0, 140)])[0]);
});
// de las de la 189 (9-nov) a la de hoy: manda la última, y una regresada a Diseño ya no está autorizada
await caso("det-273-la-ultima-manda-tambien-con-las-nuevas", "caso=alertas&rol=karla", async p => {
  await p.evaluate(x => window.__cambiar({ stage: "ctp", current_machine: null, proof_approved: "2026-11-27T17:00:00Z", timeline: x }), [RENGLON("✅ Cliente autorizó sin prueba de color · 🎨 Diseño → 💿 CTP", "2026-11-09T16:00:00Z"), { action: "↩️ CTP → 🎨 Diseño", date: "2026-11-20T16:00:00Z", by: "german", to: "design" }, RENGLON("✅ Reimpresión sin cambios de P-1301 · 🎨 Diseño → 💿 CTP", "2026-11-27T17:00:00Z")]); await espera(p, 400);
  const t = (await dlg(p).innerText()).replace(/\s+/g, " ");
  ok("det-273-la-ultima-manda-tambien-con-las-nuevas", /Reimpresión sin cambios de P-1301/.test(t) && !/Sin prueba de color/.test(t), (t.match(/Cliente autorizó.{0,90}/i) || [""])[0]);
});

await browser.close();
for (const r of res) console.log(r);
const fallan = res.filter(r => r.startsWith("FALLA")).length;
console.log(`\ndetalle: ${res.length - fallan} pasan, ${fallan} fallan`);
process.exitCode = fallan ? 1 : 0;
