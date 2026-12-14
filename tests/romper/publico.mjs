// Tratar de ROMPER las páginas públicas de PrintFlow (v10.84.204): /autoriza/ (el cliente autoriza su prueba desde el celular) y /foto/ (el celular de
// Pre-prensa manda las fotos de la evidencia). Cada caso afirma lo que DEBERÍA vivir el cliente o Pre-prensa (y lo que el auditor necesita): una FALLA es un bug.
// Las páginas son las de verdad: se compila aquí mismo (vite build, con su publico/config.js) contra una Supabase de mentira (https://simulada.supabase.co) y
// la función pública evidencia-publica se simula en el navegador (page.route), contestando lo que contesta la de verdad (supabase/functions/evidencia-publica:
// paraElCliente y codigoParaElCelular de logica.js). Nada sale a producción: antes de empezar se revisa que lo compilado no traiga la base real, y toda
// petición a otro lado que no sea la página o la simulada se corta y se cuenta (las páginas no cargan nada de terceros).
// Lo que se decidió: docs/autorizacion-por-enlace.md. Los datos raros, del catálogo de break-ui (nombres con acentos y guiones, texto de derecha a izquierda,
// emoji, textos larguísimos sin espacios), entran por la función simulada, nunca editando las páginas.
// Uso: node tests/romper/publico.mjs   (lo corre scripts/probar.mjs)   ·   SOLO=<regex> corre sólo esos casos
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { encabezadosDeVercel } from "../../scripts/encabezados-vercel.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DIST = path.join(RAIZ, "tests", "salida", "publico-dist");
const SIMULADA = "https://simulada.supabase.co";
const FUNCION = SIMULADA + "/functions/v1/evidencia-publica";
const TOKEN = "Tk3n_de-prueba-0123456789abcdefg";   // 32: como los que crea la base
const CODIGO = "Cd1g_de-prueba-0123456789abcdefg";
const LIGA_PRUEBA = SIMULADA + "/storage/v1/object/sign/pruebas-cliente/OP-X/" + "a".repeat(64) + ".jpg?token=firmada";
const LIGA_PDF = SIMULADA + "/storage/v1/object/sign/pruebas-cliente/OP-X/" + "a".repeat(64) + ".pdf?token=firmada";
const LIGA_FIRMA = SIMULADA + "/storage/v1/object/sign/evidencias-autorizacion/OP-X/" + "f".repeat(64) + ".png?token=firmada";
const PNG_1x1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const PDF_MINIMO = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
process.env.VITE_SUPABASE_URL = SIMULADA;   // Vite deja ganar a las variables del proceso sobre .env.local: lo compilado habla con la simulada
process.env.VITE_SUPABASE_ANON_KEY = "llave-anon-simulada";

const res = [];
const ok = (n, c, x = "") => res.push((c ? "PASA  " : "FALLA ") + n + (x ? "  · " + x : ""));
const fin = () => { for (const r of res) console.log(r); const mal = res.filter(r => r.startsWith("FALLA")).length; console.log(mal ? `${mal} de ${res.length} FALLAN` : `${res.length} de ${res.length} pasan`); };
const SOLO = process.env.SOLO ? new RegExp(process.env.SOLO) : null;
const corre = n => !SOLO || SOLO.test(n);

// ── compilar las páginas de hoy (con la app, como en Vercel) contra la simulada ──
const { build, preview } = await import("vite");
try {
  await build({ root: RAIZ, logLevel: "error", build: { outDir: DIST, emptyOutDir: true } });
} catch (e) { ok("pub-00-compila", false, String(e.message).split("\n")[0]); fin(); process.exit(0); }
const leer = f => { try { return fs.readFileSync(path.join(DIST, f), "utf8"); } catch { return null; } };
{
  const faltan = ["autoriza/index.html", "foto/index.html", "publico/config.js", "publico/comun.js", "publico/autoriza.js", "publico/foto.js", "publico/publico.css",
    "publico/privacidad.html", "publico/geist-latin.woff2", "publico/OFL.txt"].filter(f => !fs.existsSync(path.join(DIST, f)));
  ok("pub-00a-lo-compilado-trae-las-dos-paginas-y-lo-suyo", faltan.length === 0, faltan.join(", "));
  const config = leer("publico/config.js") || "";
  const bienConfig = config.includes(JSON.stringify(FUNCION)) && !config.includes("uvhardaeooaxjrrgdjwa");
  ok("pub-00b-la-direccion-de-la-funcion-sale-de-la-compilacion", bienConfig, bienConfig ? "" : config.slice(0, 200));
  const malas = [];
  for (const f of ["autoriza/index.html", "foto/index.html"]) {
    const h = leer(f) || "";
    for (const m of h.matchAll(/(?:src|href)="([^"]+)"/g)) if (!/^\/(publico\/[A-Za-z0-9_.-]+|sygma-logo\.png)$/.test(m[1])) malas.push(`${f} pide ${m[1]}`);
    if (!/<meta name="robots" content="noindex, nofollow">/.test(h)) malas.push(`${f} sin noindex`);
    if (!/<meta name="referrer" content="no-referrer">/.test(h)) malas.push(`${f} sin no-referrer`);
    if (/<script(?![^>]*\bsrc=)[^>]*>/.test(h)) malas.push(`${f} trae un script en línea`);
  }
  ok("pub-00c-las-paginas-solo-piden-lo-suyo-sin-nada-de-la-app-ni-de-terceros", malas.length === 0, malas.join("; "));
  const js = ["publico/comun.js", "publico/autoriza.js", "publico/foto.js"].map(leer).join("\n");
  const deFuera = /supabase\.co|uvhardaeooaxjrrgdjwa|https?:\/\/(?!produccion\.sygma\.mx)/.test(js.replace(/\/\/[^\n]*/g, ""));
  ok("pub-00d-el-js-no-trae-la-base-ni-ligas-de-fuera", !deFuera, deFuera ? "el JS de las páginas nombra una dirección de fuera" : "");
  const app = fs.readdirSync(path.join(DIST, "assets")).filter(f => f.endsWith(".js")).map(f => fs.readFileSync(path.join(DIST, "assets", f), "utf8")).join("\n");
  if (app.includes("uvhardaeooaxjrrgdjwa")) { ok("pub-00e-sin-produccion", false, "lo compilado trae la base de producción: no se corre nada"); fin(); process.exit(0); }
}
// (un puerto propio, fuera de los de los bancos y de los de la tanda de la sesión: can-g10)
const servidor = await preview({ root: RAIZ, logLevel: "error", build: { outDir: DIST }, preview: { host: "127.0.0.1", port: 5480, strictPort: true, headers: encabezadosDeVercel(RAIZ) } });
const BASE = String(servidor.resolvedUrls?.local?.[0] || "http://127.0.0.1:5480/").replace(/\/$/, "");
const ORIGEN = new URL(BASE).origin;

// ── la función pública, simulada ──
function sim(o = {}) {
  const ahora = Date.now();
  return Object.assign({
    llamadas: [], terceros: [], alertas: [], errores: [],
    estado: "vigente", motivo: null, tipo: "image/jpeg", nombreArchivo: "prueba-v2.jpg",
    orden: { folio: "P-1288", producto: "Etiquetas para queso fresco", cantidad: 5000, ancho_cm: 5, alto_cm: 3, tamano: null, tintas: "4", tinta_frente: "CMYK", tinta_vuelta: null },
    remitente: { nombre: "Noemí", rol: "preprensa" },
    version: 2, huella: "a".repeat(64), venceEn: new Date(ahora + 7 * 864e5).toISOString(), enviadaEn: new Date(ahora - 3600e3).toISOString(),
    decision: null, cortarRed: {}, guardarYCortar: 0, error500: {}, invalido: null, otraVersion: false, imagenFalla: 0, retraso: 0,
    codigo: { estado: "vigente", fotos: 0, max: 5, venceEn: new Date(ahora + 10 * 60e3).toISOString(), huellas: new Set() },
    subidas: [],
  }, o);
}
const PUNTOS = ["textos", "datos", "medidas", "colores", "logos", "acabados", "frente_vuelta", "cantidad"];
function vista(s, estado) {
  const ve = estado === "vigente" || estado === "decidido", o = s.orden;
  return {
    estado, motivo: s.motivo, ahora: new Date().toISOString(), vence_en: s.venceEn,
    orden: { folio: o.folio, producto: ve ? o.producto : null, cantidad: ve ? o.cantidad : null, ancho_cm: ve ? o.ancho_cm : null, alto_cm: ve ? o.alto_cm : null,
      tamano: ve ? o.tamano : null, tintas: ve ? o.tintas : null, tinta_frente: ve ? o.tinta_frente : null, tinta_vuelta: ve ? o.tinta_vuelta : null },
    remitente: s.remitente,
    prueba: { version: s.version, enviada_en: s.enviadaEn, tipo: ve ? s.tipo : null, nombre: ve ? s.nombreArchivo : null, huella: ve ? s.huella : null,
      url: ve ? (s.tipo === "application/pdf" ? LIGA_PDF : LIGA_PRUEBA) : null },
    decision: estado === "decidido" && s.decision ? { ...s.decision, firma_url: s.decision.decision === "no_autorizo" ? null : LIGA_FIRMA } : null,
  };
}
// lo que pide cada decisión (las reglas de logica.js y de la base)
function validar(c, s) {
  if (!["autorizo", "con_cambios", "no_autorizo"].includes(c.decision)) return "No sé qué decidiste.";
  const rev = Array.isArray(c.revisado) ? [...new Set(c.revisado)] : [];
  if (rev.some(x => !PUNTOS.includes(x))) return "Lo que palomeaste no está en la lista.";
  if (c.decision === "autorizo" && rev.length !== 8) return "Para autorizar, palomea los 8 puntos.";
  if (c.decision !== "autorizo" && String(c.cambios || "").trim().length < 3) return "Escribe qué hay que cambiar.";
  if (String(c.nombre || "").trim().length < 3) return "Escribe tu nombre.";
  if (String(c.puesto || "").trim().length < 2) return "Escribe tu puesto.";
  if (c.prueba_huella !== s.huella) return "No sé qué versión viste: vuelve a abrir el enlace.";
  if (s.tipo === "application/pdf" && c.decision !== "no_autorizo" && c.pdf_revisado !== true) return "Abre el PDF y marca que lo revisaste completo.";
  if (c.decision !== "no_autorizo") {
    const m = /^data:image\/png;base64,(.+)$/.exec(String(c.firma || ""));
    const b = m ? Buffer.from(m[1], "base64") : null;
    if (!b || b.length > 300 * 1024 || !b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "La firma no llegó bien: vuelve a firmar.";
  } else if (c.firma) return "No autorizar no lleva firma.";
  return null;
}
function partesDe(req) {
  const ct = req.headers()["content-type"] || "", m = /boundary=(.+)$/.exec(ct), buf = req.postDataBuffer() || Buffer.alloc(0), out = {};
  if (!m) return out;
  const sep = Buffer.from("--" + m[1].trim());
  let i = buf.indexOf(sep);
  while (i >= 0) {
    const j = buf.indexOf(sep, i + sep.length); if (j < 0) break;
    const parte = buf.slice(i + sep.length + 2, j - 2), k = parte.indexOf("\r\n\r\n");
    if (k >= 0) {
      const cab = parte.slice(0, k).toString("utf8"), nombre = (/name="([^"]+)"/.exec(cab) || [])[1], tipo = (/Content-Type:\s*([^\r\n]+)/i.exec(cab) || [])[1];
      if (nombre) out[nombre] = tipo || /filename=/.test(cab) ? { bytes: parte.slice(k + 4), tipo: (tipo || "application/octet-stream").trim() } : parte.slice(k + 4).toString("utf8");
    }
    i = j;
  }
  return out;
}
// el ancho y el alto de un JPEG (su marcador SOF)
function medidasJpeg(b) {
  if (!b || b[0] !== 0xff || b[1] !== 0xd8) return { ancho: null, alto: null };
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1], largo = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { alto: b.readUInt16BE(i + 5), ancho: b.readUInt16BE(i + 7) };
    i += 2 + largo;
  }
  return { ancho: null, alto: null };
}
async function rutear(ctx, s) {
  await ctx.route("**/*", async route => {
    const req = route.request();
    let url; try { url = new URL(req.url()); } catch { return route.abort(); }
    if (url.origin === ORIGEN) return route.continue();
    if (url.origin !== SIMULADA) { s.terceros.push(req.url()); return route.abort(); }   // nada de terceros (ni la letra de Google)
    const cors = { "access-control-allow-origin": "*", "access-control-expose-headers": "*" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { ...cors, "access-control-allow-methods": "POST,OPTIONS",
      "access-control-allow-headers": req.headers()["access-control-request-headers"] || "*", "access-control-max-age": "600" } });
    if (url.pathname.startsWith("/storage/v1/object/sign/")) {
      if (url.pathname.includes("/pruebas-cliente/") && s.imagenFalla > 0) { s.imagenFalla--; return route.fulfill({ status: 403, headers: cors, body: "" }); }
      const pdf = url.pathname.endsWith(".pdf"), img = url.pathname.includes("/pruebas-cliente/") && s.imagenPrueba;   // (v10.84.206: una prueba de verdad)
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": pdf ? "application/pdf" : img ? "image/jpeg" : "image/png" }, body: pdf ? PDF_MINIMO : img || PNG_1x1 });
    }
    if (url.origin + url.pathname !== FUNCION) return route.fulfill({ status: 404, headers: cors, body: "" });
    const J = (status, obj) => route.fulfill({ status, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(obj) });
    const multipart = String(req.headers()["content-type"] || "").startsWith("multipart/form-data");
    let cuerpo = null;
    if (multipart) cuerpo = partesDe(req); else { try { cuerpo = req.postDataJSON(); } catch { cuerpo = null; } }
    const accion = multipart ? "foto" : (cuerpo && cuerpo.accion) || "?";
    s.llamadas.push({ accion, cuerpo, url: req.url(), referer: req.headers()["referer"] || null });
    if (s.retraso) await new Promise(r => setTimeout(r, s.retraso));
    if ((s.cortarRed[accion] || 0) > 0) { s.cortarRed[accion]--; return route.abort("internetdisconnected"); }
    if ((s.error500[accion] || 0) > 0) { s.error500[accion]--; return J(500, { estado: "error" }); }
    if (accion === "abrir") {
      if (!cuerpo || cuerpo.t !== TOKEN) return J(200, { estado: "no_existe" });
      return J(200, vista(s, s.decision ? "decidido" : s.estado));
    }
    if (accion === "decidir") {
      if (cuerpo.t !== TOKEN) return J(200, { estado: "no_existe" });
      if (s.decision) return J(200, vista(s, "decidido"));
      if (s.estado !== "vigente") return J(200, vista(s, s.estado));
      if (s.otraVersion) return J(200, { estado: "otra_version" });
      if (s.invalido) { const m = s.invalido.mensaje; s.invalido = null; return J(400, { estado: "invalido", mensaje: m }); }
      const v = validar(cuerpo, s);
      if (v) return J(400, { estado: "invalido", mensaje: v });
      s.decision = { decision: cuerpo.decision, revisado: cuerpo.decision === "no_autorizo" ? [] : [...new Set(cuerpo.revisado)], pdf_revisado: !!cuerpo.pdf_revisado,
        cambios: cuerpo.decision === "autorizo" ? null : String(cuerpo.cambios).trim(), nombre: cuerpo.nombre, puesto: cuerpo.puesto, decidida_en: new Date().toISOString(), version: s.version };
      if (s.guardarYCortar > 0) { s.guardarYCortar--; return route.abort("internetdisconnected"); }   // se guardó y la respuesta se perdió
      return J(200, vista(s, "decidido"));
    }
    if (accion === "codigo" || accion === "foto") {
      const c = s.codigo, cod = accion === "codigo" ? cuerpo && cuerpo.c : cuerpo.c;
      if (cod !== CODIGO) return J(200, { estado: "no_existe" });
      const est = c.estado !== "vigente" ? c.estado : Date.parse(c.venceEn) <= Date.now() ? "vencido" : null;
      if (accion === "codigo") {
        const e = est || (c.fotos >= c.max ? "lleno" : "vigente");
        return J(200, { estado: e, motivo: null, ahora: new Date().toISOString(), vence_en: c.venceEn, fotos: c.fotos, max: c.max,
          orden: { folio: s.orden.folio, producto: e === "vigente" ? s.orden.producto : null } });
      }
      if (est) return J(200, { estado: est, fotos: c.fotos, max: c.max });
      const a = cuerpo.archivo;
      if (!a || !a.bytes || !a.bytes.length) return J(400, { estado: "invalido", mensaje: "No llegó la foto." });
      const h = crypto.createHash("sha256").update(a.bytes).digest("hex");
      s.subidas.push({ bytes: a.bytes.length, tipo: a.tipo, ...medidasJpeg(a.bytes), huella: h });
      if (c.huellas.has(h)) return J(200, { estado: "ok", fotos: c.fotos, max: c.max, repetida: true });
      if (c.fotos >= c.max) return J(200, { estado: "lleno", fotos: c.fotos, max: c.max });
      c.huellas.add(h); c.fotos++;
      return J(200, { estado: "ok", fotos: c.fotos, max: c.max, repetida: false });
    }
    return J(400, { estado: "invalido" });
  });
}

const navegador = await chromium.launch();
// las imágenes de prueba, hechas por el navegador (JPEG de verdad: una chica, una grande de 4000 × 3000 y otra distinta)
const IMG = {};
{
  const p = await navegador.newPage();
  const hacer = (w, h, color) => p.evaluate(([w, h, color]) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d");
    x.fillStyle = color; x.fillRect(0, 0, w, h); x.fillStyle = "#fff"; x.fillRect(w / 4, h / 4, w / 2, h / 2);
    return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  }, [w, h, color]);
  IMG.chica = Buffer.from(await hacer(400, 300, "#1f5e3b"), "base64");
  IMG.otra = Buffer.from(await hacer(500, 300, "#7a2e2e"), "base64");
  IMG.grande = Buffer.from(await hacer(4000, 3000, "#2e4a7a"), "base64");
  await p.close();
}
const VISTAS = { celular: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  chico: { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  laptop: { viewport: { width: 1366, height: 768 } }, grande: { viewport: { width: 1920, height: 1080 } } };

async function caso(nombre, fn, { s = sim(), vista: v = "celular", ruta = "/autoriza/#t=" + TOKEN, antes = null } = {}) {
  if (!corre(nombre)) return;
  const ctx = await navegador.newContext({ ...VISTAS[v], locale: "es-MX", timezoneId: "America/Mexico_City" });
  await rutear(ctx, s);
  const page = await ctx.newPage();
  page.on("dialog", d => { s.alertas.push(d.message()); d.dismiss().catch(() => {}); });
  page.on("pageerror", e => s.errores.push(String(e.message || e)));
  try {
    if (antes) await antes(page);   // (antes de abrir: el reloj del celular, por ejemplo)
    if (ruta !== null) await page.goto(BASE + ruta, { waitUntil: "domcontentloaded" });
    const r = await fn(page, s);
    const extra = s.errores.length ? " · error en la página: " + s.errores[0] : s.terceros.length ? " · pidió de fuera: " + s.terceros[0] : "";
    if (r === true && !extra) ok(nombre, true);
    else ok(nombre, false, (typeof r === "string" ? r : r === true ? "" : "no pasó") + extra);
  } catch (e) {
    ok(nombre, false, String(e.message || e).split("\n")[0]);
  } finally { await ctx.close(); }
}
const texto = page => page.evaluate(() => document.body.innerText);
const sinDesborde = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const llamadas = (s, accion) => s.llamadas.filter(l => l.accion === accion);
const visible = (page, sel) => page.locator(sel).first().isVisible();
async function firmar(page) {
  const c = page.locator("#firma canvas");
  await c.scrollIntoViewIfNeeded();
  const b = await c.boundingBox();
  await page.mouse.move(b.x + 30, b.y + 100); await page.mouse.down();
  for (const [dx, dy] of [[60, -30], [110, 20], [160, -40], [210, 10], [260, -20]]) await page.mouse.move(b.x + dx, b.y + 100 + dy, { steps: 4 });
  await page.mouse.up();
}
async function llenar(page, { nombre = "José Pérez", puesto = "Compras", cambios = null, todos = true, firma = true } = {}) {
  if (todos) for (const c of await page.locator("#b-revisar .check input").all()) if (!(await c.isChecked())) await c.check();
  if (cambios !== null) await page.fill("#cambios", cambios);
  await page.fill("#nombre", nombre);
  await page.fill("#puesto", puesto);
  if (firma) await firmar(page);
}
const esperarTexto = (page, t, ms = 5000) => page.waitForFunction(x => document.body.innerText.includes(x), t, { timeout: ms });

// ═══ /autoriza/ ═══
await caso("pub-01-sin-token-dice-que-el-enlace-no-es-valido-y-no-pregunta", async (page, s) => {
  await esperarTexto(page, "Este enlace no es válido");
  return s.llamadas.length === 0 || `llamó a la función ${s.llamadas.length} veces`;
}, { ruta: "/autoriza/" });
await caso("pub-02-un-token-cortado-tampoco", async (page, s) => {
  await esperarTexto(page, "Este enlace no es válido");
  return s.llamadas.length === 0 || "llamó con un token cortado";
}, { ruta: "/autoriza/#t=" + TOKEN.slice(0, 20) });
await caso("pub-03-abre-con-folio-producto-y-quien-la-manda-sin-precio", async (page, s) => {
  await page.waitForSelector(".tarjeta");
  const t = await texto(page);
  const faltan = ["P-1288", "Etiquetas para queso fresco", "5,000 piezas", "5 × 3 cm", "Frente: CMYK", "Te la manda Noemí, Pre-prensa de SYGMA", "¿Dudas? Contesta el mensaje donde te llegó este enlace",
    "versión 2", "El color en tu pantalla puede variar", "Autorizo", "Autorizo con estos cambios", "No autorizo"].filter(x => !t.includes(x));
  const escondido = !(await visible(page, "#b-revisar")) && !(await visible(page, "#b-quien")) && !(await visible(page, "#b-mandar"));
  const img = await page.waitForFunction(() => { const i = document.getElementById("img-prueba"); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 5000 }).then(() => true, () => false);
  const sinPrecio = !/\$\s?\d/.test(t);
  const una = llamadas(s, "abrir").length === 1 && llamadas(s, "abrir")[0].cuerpo.t === TOKEN && !llamadas(s, "abrir")[0].url.includes(TOKEN);
  return (faltan.length === 0 && escondido && img && sinPrecio && una) || `faltan: ${faltan.join(" | ")} · lo de abajo escondido ${escondido} · imagen ${img} · sin precio ${sinPrecio} · una llamada sin el token en la dirección ${una}`;
});
await caso("pub-04-autorizar-de-punta-a-punta", async (page, s) => {
  await page.click(".tarjeta.ok");
  const n8 = await page.locator("#b-revisar .check").count();
  const pide = await page.textContent("#falta");
  await llenar(page);
  const listo = (await page.textContent("#falta")).trim() === "" && (await page.getAttribute("#mandar", "aria-disabled")) === "false";
  await page.click("#mandar");
  await esperarTexto(page, "Autorizaste la prueba");
  const d = llamadas(s, "decidir");
  const c = d[0] && d[0].cuerpo;
  const t = await texto(page);
  const cuerpoBien = d.length === 1 && c.decision === "autorizo" && c.revisado.length === 8 && c.nombre === "José Pérez" && c.puesto === "Compras" && c.cambios === null
    && /^data:image\/png;base64,/.test(c.firma) && c.prueba_huella === "a".repeat(64) && c.t === TOKEN;
  const constancia = ["Los 8 puntos", "José Pérez, Compras", "P-1288 · versión 2", "Este enlace ya no deja cambiar la decisión"].every(x => t.includes(x)) && (await page.locator(".firma-vista img").count()) === 1;
  const sinForma = (await page.locator(".tarjeta").count()) === 0;
  return (n8 === 8 && /palomear 8 puntos/.test(pide) && /tu firma/.test(pide) && listo && cuerpoBien && constancia && sinForma)
    || `8 puntos ${n8} · pedía «${pide}» · listo ${listo} · lo que mandó ${cuerpoBien} (${JSON.stringify({ ...c, firma: c && c.firma ? c.firma.slice(0, 30) : null })}) · constancia ${constancia} · sin la forma ${sinForma}`;
});
await caso("pub-05-con-algo-pendiente-el-boton-lleva-a-lo-que-falta-y-no-manda", async (page, s) => {
  await page.click(".tarjeta.ok");
  await page.fill("#nombre", "José Pérez");
  await page.click("#mandar", { force: true });   // (vuelta 1: sin force, Playwright espera para siempre a un botón con aria-disabled, que en el celular sí se toca)
  await page.waitForTimeout(400);
  const marcado = await page.locator("#b-revisar .check.falta-aqui").count();
  const enPantalla = await page.evaluate(() => { const e = document.querySelector(".falta-aqui"); if (!e) return false; const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; });
  return (llamadas(s, "decidir").length === 0 && marcado === 1 && enPantalla) || `mandó ${llamadas(s, "decidir").length} · marcado ${marcado} · a la vista ${enPantalla}`;
});
await caso("pub-06-autorizar-con-cambios", async (page, s) => {
  await page.click(".tarjeta.av");
  const pide = await page.textContent("#falta");
  await llenar(page, { todos: false, cambios: "El teléfono es 477 123 4567" });
  await page.locator("#b-revisar .check input").first().check();
  await page.click("#mandar");
  await esperarTexto(page, "Autorizaste con cambios");
  const c = llamadas(s, "decidir")[0].cuerpo, t = await texto(page);
  return (/qué cambios/.test(pide) && !/palomear/.test(pide) && c.decision === "con_cambios" && c.cambios === "El teléfono es 477 123 4567" && c.revisado.length === 1 && /^data:image\/png/.test(c.firma)
    && t.includes("El teléfono es 477 123 4567") && t.includes("1 de 8 puntos")) || `pedía «${pide}» · mandó ${JSON.stringify({ ...c, firma: c.firma ? "png" : null })}`;
});
await caso("pub-07-no-autorizo-sin-puntos-ni-firma", async (page, s) => {
  await page.click(".tarjeta.no");
  const sinRevisar = !(await visible(page, "#b-revisar")) && !(await visible(page, "#b-firma"));
  const boton = await page.textContent("#mandar");
  await page.fill("#cambios", "El logo va más grande");
  await page.fill("#nombre", "Ana Gómez"); await page.fill("#puesto", "Mercadotecnia");
  await page.click("#mandar");
  await esperarTexto(page, "No autorizaste la prueba");
  const c = llamadas(s, "decidir")[0].cuerpo, t = await texto(page);
  return (sinRevisar && boton === "No autorizar y pedir otra versión" && c.decision === "no_autorizo" && c.firma === null && c.revisado.length === 0 && t.includes("Qué corregir") && t.includes("El logo va más grande")
    && (await page.locator(".firma-vista").count()) === 0) || `sin puntos ni firma ${sinRevisar} · botón «${boton}» · mandó ${JSON.stringify(c)}`;
});
await caso("pub-08-el-doble-toque-manda-una-sola-decision", async (page, s) => {
  await page.click(".tarjeta.ok"); await llenar(page);
  s.retraso = 600;
  await page.evaluate(() => { const b = document.getElementById("mandar"); b.click(); b.click(); b.click(); });
  await esperarTexto(page, "Autorizaste la prueba", 8000);
  return llamadas(s, "decidir").length === 1 || `mandó ${llamadas(s, "decidir").length}`;
});
await caso("pub-09-sin-senal-al-mandar-no-pierde-lo-escrito-y-el-reintento-ensena-la-constancia", async (page, s) => {
  await page.click(".tarjeta.ok"); await llenar(page);
  s.guardarYCortar = 1;   // se guardó y la respuesta se perdió
  await page.click("#mandar");
  await page.waitForSelector("#error-mandar .error", { timeout: 8000 });
  const msg = await page.textContent("#error-mandar"), nombre = await page.inputValue("#nombre"), habilitado = await page.isEnabled("#mandar");
  await page.click("#mandar");
  await esperarTexto(page, "Autorizaste la prueba");
  return (/no hay señal/.test(msg) && nombre === "José Pérez" && habilitado && llamadas(s, "decidir").length === 2) || `«${msg}» · nombre «${nombre}» · habilitado ${habilitado} · llamadas ${llamadas(s, "decidir").length}`;
});
await caso("pub-10-lo-que-rechaza-la-funcion-se-dice-y-lo-escrito-se-queda", async (page, s) => {
  await page.click(".tarjeta.ok"); await llenar(page);
  s.invalido = { mensaje: "Escribe tu puesto." };
  await page.click("#mandar");
  await page.waitForSelector("#error-mandar .error");
  const msg = await page.textContent("#error-mandar");
  return (msg.includes("Escribe tu puesto.") && (await page.inputValue("#puesto")) === "Compras" && (await page.isEnabled("#mandar"))) || `«${msg}»`;
});
for (const [n, est, motivo, espera] of [
  ["pub-11a-vencido", "vencido", null, "Este enlace ya venció"],
  ["pub-11b-otra-version", "anulado", "nueva_version", "Hay una versión más nueva de esta prueba"],
  ["pub-11c-otro-enlace", "anulado", "nuevo_enlace", "Te mandaron un enlace más nuevo"],
  ["pub-11d-la-orden-ya-no-espera", "ya_no_espera", null, "Esta prueba ya no está esperando tu decisión"],
  ["pub-11e-demasiados-intentos", "demasiados", null, "Espera unos minutos"],
]) {
  await caso(n + "-dice-que-paso-sin-ensenar-la-prueba", async page => {
    await esperarTexto(page, espera);
    const t = await texto(page);
    const pideA = est === "demasiados" || t.includes("Noemí");
    return ((await page.locator("#img-prueba, .tarjeta").count()) === 0 && pideA) || `prueba o tarjetas a la vista, o no dice a quién pedirla: ${t.slice(0, 200)}`;
  }, { s: sim({ estado: est, motivo }) });
}
await caso("pub-11f-el-enlace-que-no-existe", async page => { await esperarTexto(page, "Este enlace no es válido"); return true; }, { ruta: "/autoriza/#t=" + "Z".repeat(32) });
await caso("pub-12-ya-decidida-ensena-su-constancia", async page => {
  await esperarTexto(page, "Ya habías decidido esta prueba");
  const t = await texto(page);
  return (t.includes("Autorizaste la prueba") && t.includes("Ana Gómez, Compras") && (await page.locator(".tarjeta").count()) === 0) || t.slice(0, 300);
}, { s: sim({ decision: { decision: "autorizo", revisado: PUNTOS, pdf_revisado: false, cambios: null, nombre: "Ana Gómez", puesto: "Compras", decidida_en: new Date(Date.now() - 864e5).toISOString(), version: 2 } }) });
await caso("pub-13-el-pdf-se-abre-aparte-y-pide-revisarlo", async (page, s) => {
  await page.waitForSelector("#abrir-pdf");
  const href = await page.getAttribute("#abrir-pdf", "href"), destino = await page.getAttribute("#abrir-pdf", "target");
  await page.click(".tarjeta.ok"); await llenar(page);
  const pide = await page.textContent("#falta");
  await page.check("#pdf-revisado");
  await page.click("#mandar");
  await esperarTexto(page, "Autorizaste la prueba");
  const c = llamadas(s, "decidir")[0].cuerpo;
  return (href === LIGA_PDF && destino === "_blank" && /revisar el PDF/.test(pide) && c.pdf_revisado === true) || `href ${href} · target ${destino} · pedía «${pide}» · pdf_revisado ${c.pdf_revisado}`;
}, { s: sim({ tipo: "application/pdf", nombreArchivo: "Etiqueta-queso-v2.pdf" }) });
await caso("pub-14-sin-senal-al-abrir-deja-reintentar", async (page, s) => {
  await esperarTexto(page, "No se pudo abrir tu prueba", 8000);
  await page.click("#estado-boton");
  await page.waitForSelector(".tarjeta");
  return llamadas(s, "abrir").length === 2 || `abrió ${llamadas(s, "abrir").length} veces`;
}, { s: sim({ cortarRed: { abrir: 1 } }) });
await caso("pub-15-si-la-funcion-falla-lo-dice-sin-culpar-al-cliente", async page => {
  await esperarTexto(page, "Algo falló de nuestro lado");
  return true;
}, { s: sim({ error500: { abrir: 1 } }) });
await caso("pub-16-la-imagen-que-no-carga-se-vuelve-a-pedir-sin-contar-otra-apertura", async (page, s) => {
  await page.waitForSelector(".falla-img", { timeout: 6000 });
  await page.click(".falla-img button");
  await page.waitForFunction(() => { const i = document.getElementById("img-prueba"); return i && !i.classList.contains("oculto") && i.naturalWidth > 0; }, null, { timeout: 6000 });
  const recargas = llamadas(s, "abrir").filter(l => l.cuerpo.recargar === true).length;
  return recargas === 1 || `recargas sin contar: ${recargas}`;
}, { s: sim({ imagenFalla: 1 }) });
await caso("pub-17-ver-en-grande-y-esc-regresa-al-boton", async page => {
  await page.click("#zoom");
  const abierto = await visible(page, ".visor");
  await page.keyboard.press("Escape");
  const cerrado = (await page.locator(".visor").count()) === 0;
  const foco = await page.evaluate(() => document.activeElement && document.activeElement.id);
  return (abierto && cerrado && foco === "zoom") || `abierto ${abierto} · cerrado ${cerrado} · el foco en ${foco}`;
});
await caso("pub-18-lo-que-escribe-otro-no-se-ejecuta", async (page, s) => {
  await page.waitForSelector(".tarjeta");
  const inyectado = await page.locator("h1 img, .quien img").count();
  await page.click(".tarjeta.av");
  await llenar(page, { todos: false, nombre: '<img src=x onerror=alert(1)>', cambios: '"><script>alert(2)</script>' });
  await page.click("#mandar");
  await esperarTexto(page, "Autorizaste con cambios");
  const t = await texto(page);
  return (inyectado === 0 && s.alertas.length === 0 && t.includes("<img src=x onerror=alert(1)>") && (await page.locator(".constancia script, .constancia dd img").count()) === 0)
    || `inyectado ${inyectado} · alertas ${s.alertas.length}`;
}, { s: sim({ orden: { ...sim().orden, producto: '<img src=x onerror=alert("p")>Etiquetas' }, remitente: { nombre: "<b>Noemí</b>", rol: "preprensa" } }) });
// los datos raros (catálogo de break-ui), a 360: nada se sale de la pantalla
const RARO = { folio: "P-1288", producto: "Etiquetas_para_queso_fresco_de_la_cremería_Doña_María_José_Ñúñez-O'Connor_presentación_de_500_gramos_sin_espacios", cantidad: 1000000,
  ancho_cm: 12.5, alto_cm: 3.25, tamano: null, tintas: null, tinta_frente: "Pantone 347 C + Pantone 7406 C + negro", tinta_vuelta: "1 tinta" };
await caso("pub-19-datos-raros-a-360-nada-se-sale", async (page, s) => {
  await page.waitForSelector(".tarjeta");
  const antes = await sinDesborde(page);
  await page.click(".tarjeta.av");
  await llenar(page, { todos: false, nombre: "María José Ñúñez-O'Connor 🌮", puesto: "Jefa de Compras y Abastecimiento Regional del Bajío", cambios: "שלום — el texto en hebreo va a la derecha. " + "x".repeat(300) });
  const durante = await sinDesborde(page);
  await page.click("#mandar");
  await esperarTexto(page, "Autorizaste con cambios");
  const despues = await sinDesborde(page), t = await texto(page);
  return (antes && durante && despues && t.includes("María José Ñúñez-O'Connor 🌮") && t.includes("שלום")) || `antes ${antes} · llenando ${durante} · constancia ${despues}`;
}, { vista: "chico", s: sim({ orden: RARO, remitente: { nombre: "María Fernanda de la Luz Hernández-Villaseñor", rol: "vendedor" } }) });
await caso("pub-20-los-2000-de-cambios-y-ni-uno-mas", async page => {
  await page.click(".tarjeta.no");
  await page.fill("#cambios", "y".repeat(2100));
  const largo = (await page.inputValue("#cambios")).length, cuenta = await page.textContent("#cuenta-cambios");
  return (largo === 2000 && /2000 de 2000/.test(cuenta)) || `quedó de ${largo} · «${cuenta}»`;
});
for (const v of ["chico", "celular", "laptop", "grande"]) {
  await caso(`pub-21-${v}-sin-desborde-tocables-de-44-y-campos-de-16`, async page => {
    await page.click(".tarjeta.ok");
    const m = await page.evaluate(() => {
      const chicos = [...document.querySelectorAll(".tarjeta,.check,.btn,.zoom,.firma .borrar")].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.className + " " + Math.round(e.getBoundingClientRect().height));
      const letra = [...document.querySelectorAll("input[type=text],textarea")].filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).length;
      return { chicos, letra, desborde: document.documentElement.scrollWidth > window.innerWidth + 1 };
    });
    return (!m.chicos.length && !m.letra && !m.desborde) || JSON.stringify(m);
  }, { vista: v });
}
await caso("pub-22-un-toque-sin-querer-no-es-firma-y-borrar-la-quita", async page => {
  await page.click(".tarjeta.ok");
  await page.locator("#firma canvas").scrollIntoViewIfNeeded();
  const b = await page.locator("#firma canvas").boundingBox();
  await page.mouse.click(b.x + 50, b.y + 60);
  const conPunto = await page.textContent("#falta");
  await firmar(page);
  const firmado = await page.textContent("#falta");
  await page.click("#firma .borrar");
  const borrado = await page.textContent("#falta");
  return (/tu firma/.test(conPunto) && !/tu firma/.test(firmado) && /tu firma/.test(borrado)) || `con un punto «${conPunto}» · firmado «${firmado}» · borrado «${borrado}»`;
});
await caso("pub-23-sin-referer-y-el-token-nunca-en-la-direccion", async (page, s) => {
  await page.waitForSelector(".tarjeta");
  await page.click(".tarjeta.no"); await page.fill("#cambios", "Otro color"); await page.fill("#nombre", "José Pérez"); await page.fill("#puesto", "Compras");
  await page.click("#mandar");
  await esperarTexto(page, "No autorizaste");
  const malas = s.llamadas.filter(l => l.referer || l.url.includes(TOKEN));
  return malas.length === 0 || `con Referer o con el token en la dirección: ${malas.map(m => m.accion).join(", ")}`;
});
await caso("pub-24-la-prueba-cambio-mientras-la-veia", async (page, s) => {
  await page.click(".tarjeta.ok"); await llenar(page);
  s.otraVersion = true;
  await page.click("#mandar");
  await esperarTexto(page, "La prueba cambió mientras la veías");
  return (await page.locator("#estado-boton").count()) === 1 || "sin «Abrir otra vez»";
});

// ═══ /foto/ ═══
const RUTA_FOTO = "/foto/#c=" + CODIGO;
await caso("pub-30-sin-codigo-no-pregunta", async (page, s) => {
  await esperarTexto(page, "Este código no es válido");
  return s.llamadas.length === 0 || "llamó sin código";
}, { ruta: "/foto/" });
await caso("pub-31-abre-con-la-orden-cuantas-van-y-cuanto-le-queda", async (page, s) => {
  await page.waitForSelector("#camara", { state: "attached" });
  const t = await texto(page);
  const bien = ["P-1288", "Etiquetas para queso fresco", "0 de 5 fotos", "Tomar foto", "Elegir de la galería"].every(x => t.includes(x)) && /El código vence en (9|10):\d\d/.test(t);
  const camara = await page.getAttribute("#camara", "capture");
  return (bien && camara === "environment" && !llamadas(s, "codigo")[0].url.includes(CODIGO)) || t.slice(0, 300);
}, { ruta: RUTA_FOTO });
await caso("pub-32-una-foto-sube-achicada-y-cuenta", async (page, s) => {
  await page.setInputFiles("#camara", { name: "IMG_2041.jpg", mimeType: "image/jpeg", buffer: IMG.grande });
  await page.waitForSelector(".marca-foto.lista", { timeout: 15000 });
  const t = await texto(page), sub = s.subidas[0] || {};
  return (t.includes("1 de 5 fotos") && sub.tipo === "image/jpeg" && Math.max(sub.ancho, sub.alto) === 2000 && llamadas(s, "foto")[0].cuerpo.c === CODIGO) || `${t.slice(0, 120)} · subida ${JSON.stringify(sub)}`;
}, { ruta: RUTA_FOTO });
await caso("pub-33-la-misma-foto-otra-vez-no-cuenta-doble", async (page, s) => {
  await page.setInputFiles("#camara", { name: "a.jpg", mimeType: "image/jpeg", buffer: IMG.chica });
  await page.waitForSelector(".marca-foto.lista");
  await page.setInputFiles("#galeria", { name: "a.jpg", mimeType: "image/jpeg", buffer: IMG.chica });
  await page.waitForFunction(() => document.body.innerText.includes("Ya estaba"), null, { timeout: 10000 });
  return (await texto(page)).includes("1 de 5 fotos") || "contó doble";
}, { ruta: RUTA_FOTO });
await caso("pub-34-de-seis-con-cuatro-lugares-sube-cuatro-y-lo-dice", async (page, s) => {
  s.codigo.fotos = 1;
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#galeria", { state: "attached" });
  const seis = [0, 1, 2, 3, 4, 5].map(i => ({ name: `f${i}.jpg`, mimeType: "image/jpeg", buffer: i % 2 ? IMG.otra : IMG.chica }));   // (lo que se cuenta es cuántas escoge, no si son distintas)
  await page.setInputFiles("#galeria", seis);
  await page.waitForTimeout(300);
  const aviso = await page.textContent("#aviso-fotos");
  await page.waitForFunction(() => document.querySelectorAll(".fotos li").length === 4 && ![...document.querySelectorAll(".marca-foto")].some(m => /Preparando|Subiendo|espera/.test(m.textContent)), null, { timeout: 20000 });
  return (/Sólo caben 4 más/.test(aviso) && (await page.locator(".fotos li").count()) === 4) || `aviso «${aviso}» · ${await page.locator(".fotos li").count()} renglones`;
}, { ruta: RUTA_FOTO });
await caso("pub-35-con-las-cinco-ya-no-deja-escoger", async (page, s) => {
  s.codigo.fotos = 4;
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#camara", { state: "attached" });
  await page.setInputFiles("#camara", { name: "x.jpg", mimeType: "image/jpeg", buffer: IMG.otra });
  await page.waitForSelector(".marca-foto.lista", { timeout: 15000 });
  const deshabilitado = await page.isDisabled("#camara") && await page.isDisabled("#galeria");
  const t = await texto(page);
  return (deshabilitado && t.includes("5 de 5 fotos") && t.includes("Ya van las 5 fotos")) || `deshabilitado ${deshabilitado} · ${t.slice(0, 200)}`;
}, { ruta: RUTA_FOTO });
await caso("pub-36-sin-senal-la-foto-se-queda-con-reintentar", async (page, s) => {
  s.cortarRed.foto = 1;
  await page.setInputFiles("#camara", { name: "x.jpg", mimeType: "image/jpeg", buffer: IMG.chica });
  await page.waitForSelector("button.marca-foto", { timeout: 15000 });
  await page.click("button.marca-foto");
  await page.waitForSelector(".marca-foto.lista", { timeout: 15000 });
  return ((await texto(page)).includes("1 de 5 fotos") && llamadas(s, "foto").length === 2) || `subidas ${llamadas(s, "foto").length}`;
}, { ruta: RUTA_FOTO });
for (const [n, est, espera] of [["pub-37a-cerrado", "cerrado", "La ventana de la computadora ya se cerró"], ["pub-37b-vencido", "vencido", "Este código ya venció"], ["pub-37c-lleno", "lleno", "Ya van las 5 fotos"]]) {
  await caso(n + "-al-abrir", async page => { await esperarTexto(page, espera); return (await page.locator("#camara").count()) === 0 || "deja escoger fotos"; },
    { ruta: RUTA_FOTO, s: sim({ codigo: { estado: est, fotos: est === "lleno" ? 5 : 0, max: 5, venceEn: new Date(Date.now() + 6e5).toISOString(), huellas: new Set() } }) });
}
await caso("pub-38-el-codigo-vence-con-la-pagina-abierta", async page => {
  await page.waitForSelector("#camara", { state: "attached" });
  await page.waitForFunction(() => document.body.innerText.includes("El código venció"), null, { timeout: 6000 });
  return (await page.isDisabled("#camara")) || "sigue dejando tomar fotos";
}, { ruta: RUTA_FOTO, s: sim({ codigo: { estado: "vigente", fotos: 0, max: 5, venceEn: new Date(Date.now() + 2500).toISOString(), huellas: new Set() } }) });
await caso("pub-39-la-foto-que-no-se-puede-abrir-no-se-manda", async (page, s) => {
  await page.setInputFiles("#camara", { name: "IMG_0001.HEIC", mimeType: "image/heic", buffer: Buffer.from("ftypheic no es una foto que este navegador abra") });
  await page.waitForSelector(".marca-foto.fallo", { timeout: 10000 });
  const aviso = await page.textContent("#aviso-fotos");
  return (llamadas(s, "foto").length === 0 && /no se puede abrir/.test(aviso)) || `subidas ${llamadas(s, "foto").length} · «${aviso}»`;
}, { ruta: RUTA_FOTO });
await caso("pub-40-sin-senal-al-abrir-el-codigo", async (page, s) => {
  await esperarTexto(page, "No se pudo abrir", 8000);
  await page.click("#estado-boton");
  await page.waitForSelector("#camara", { state: "attached" });
  return llamadas(s, "codigo").length === 2 || `abrió ${llamadas(s, "codigo").length}`;
}, { ruta: RUTA_FOTO, s: sim({ cortarRed: { codigo: 1 } }) });
for (const v of ["chico", "laptop"]) {
  await caso(`pub-41-fotos-${v}-sin-desborde`, async page => {
    await page.waitForSelector("#camara", { state: "attached" });
    await page.setInputFiles("#camara", { name: "x.jpg", mimeType: "image/jpeg", buffer: IMG.chica });
    await page.waitForSelector(".marca-foto.lista", { timeout: 15000 });
    return (await sinDesborde(page)) || "se sale de la pantalla";
  }, { ruta: RUTA_FOTO, vista: v });
}

// ═══ vuelta 2: por donde no se diseñó (pasos en orden raro, la pantalla que gira, dos pestañas, lo que cambia en la base mientras la página está abierta) ═══
await caso("pub-60-cambiar-de-decision-despues-de-llenar-manda-lo-de-la-ultima", async (page, s) => {
  await page.click(".tarjeta.ok"); await llenar(page);
  await page.click(".tarjeta.no");
  const pide = await page.textContent("#falta");
  await page.fill("#cambios", "Mejor otro color");
  await page.click("#mandar");
  await esperarTexto(page, "No autorizaste la prueba");
  const c = llamadas(s, "decidir")[0].cuerpo;
  return (/qué hay que corregir/.test(pide) && c.decision === "no_autorizo" && c.firma === null && c.revisado.length === 0 && c.cambios === "Mejor otro color")
    || `pedía «${pide}» · mandó ${JSON.stringify({ ...c, firma: c.firma ? "png" : null })}`;
});
await caso("pub-61-de-no-autorizo-a-autorizo-los-cambios-escritos-no-se-mandan", async (page, s) => {
  await page.click(".tarjeta.no"); await page.fill("#cambios", "El teléfono");
  await page.click(".tarjeta.ok"); await llenar(page);
  await page.click("#mandar");
  await esperarTexto(page, "Autorizaste la prueba");
  const c = llamadas(s, "decidir")[0].cuerpo;
  return (c.decision === "autorizo" && c.cambios === null && /^data:image\/png/.test(c.firma)) || JSON.stringify({ ...c, firma: c.firma ? "png" : null });
});
await caso("pub-62-la-pantalla-gira-y-la-firma-se-queda", async (page, s) => {
  await page.click(".tarjeta.ok"); await llenar(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(250);
  const falta = await page.textContent("#falta");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  await page.click("#mandar");
  await esperarTexto(page, "Autorizaste la prueba");
  const png = llamadas(s, "decidir")[0].cuerpo.firma, bytes = png ? Buffer.from(png.split(",")[1], "base64").length : 0;
  return (!/tu firma/.test(falta) && bytes > 300) || `después de girar pedía «${falta}» · la firma pesa ${bytes} bytes`;
});
await caso("pub-63-decidida-en-otra-pestana-esta-ensena-la-constancia", async (page, s) => {
  await page.click(".tarjeta.ok"); await llenar(page);
  s.decision = { decision: "con_cambios", revisado: ["textos"], pdf_revisado: false, cambios: "Lo pidió mi jefe", nombre: "Otra Persona", puesto: "Gerente", decidida_en: new Date().toISOString(), version: 2 };
  await page.click("#mandar");
  await esperarTexto(page, "Autorizaste con cambios");
  const t = await texto(page);
  return (t.includes("Otra Persona, Gerente") && t.includes("Lo pidió mi jefe")) || t.slice(0, 300);
});
await caso("pub-64-vencio-mientras-llenaba", async (page, s) => {
  await page.click(".tarjeta.ok"); await llenar(page);
  s.estado = "vencido";
  await page.click("#mandar");
  await esperarTexto(page, "Este enlace ya venció");
  return true;
});
await caso("pub-65-le-mandaron-otro-enlace-mientras-llenaba", async (page, s) => {
  await page.click(".tarjeta.no"); await page.fill("#cambios", "Otro color"); await page.fill("#nombre", "José Pérez"); await page.fill("#puesto", "Compras");
  s.estado = "anulado"; s.motivo = "nuevo_enlace";
  await page.click("#mandar");
  await esperarTexto(page, "Te mandaron un enlace más nuevo");
  return true;
});
await caso("pub-66-el-enlace-con-mas-cosas-en-el-fragmento-abre", async page => {
  await page.waitForSelector(".tarjeta");
  return true;
}, { ruta: "/autoriza/#t=" + TOKEN + "&utm=whatsapp" });
await caso("pub-67-abrir-lento-ensena-que-esta-abriendo", async (page, s) => {
  const viendo = await page.waitForFunction(() => document.body.innerText.includes("Abriendo tu prueba"), null, { timeout: 3000 }).then(() => true, () => false);
  await page.waitForSelector(".tarjeta", { timeout: 8000 });
  return viendo || "no dijo que estaba abriendo";
}, { s: sim({ retraso: 1500 }) });
await caso("pub-68-con-el-teclado-se-escoge-y-se-palomea", async page => {
  await page.waitForSelector(".tarjeta");
  await page.focus(".tarjeta.av");
  await page.keyboard.press("Enter");
  const escogida = await page.getAttribute(".tarjeta.av", "aria-checked");   // (v10.84.206: un grupo de radio; era aria-pressed)
  await page.focus("#b-revisar .check input");
  await page.keyboard.press("Space");
  const palomeada = await page.locator("#b-revisar .check input").first().isChecked();
  return (escogida === "true" && palomeada) || `escogida ${escogida} · palomeada ${palomeada}`;
});
await caso("pub-69-mandar-mientras-se-prepara-la-respuesta-no-duplica-ni-se-pierde", async (page, s) => {
  await page.click(".tarjeta.ok"); await llenar(page);
  s.retraso = 1200;
  await page.click("#mandar");
  const mandando = await page.textContent("#mandar");
  await page.click("#mandar", { force: true }).catch(() => {});
  await esperarTexto(page, "Autorizaste la prueba", 8000);
  return (/Mandando/.test(mandando) && llamadas(s, "decidir").length === 1) || `botón «${mandando}» · llamadas ${llamadas(s, "decidir").length}`;
});
await caso("pub-70-foto-png-de-la-galeria-llega-como-jpg", async (page, s) => {
  const png = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 640; c.height = 480; const x = c.getContext("2d"); x.fillStyle = "#c0392b"; x.fillRect(0, 0, 640, 480); return c.toDataURL("image/png").split(",")[1]; });
  await page.setInputFiles("#galeria", { name: "captura.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await page.waitForSelector(".marca-foto.lista", { timeout: 15000 });
  return (s.subidas[0] && s.subidas[0].tipo === "image/jpeg" && s.subidas[0].ancho === 640) || JSON.stringify(s.subidas[0]);
}, { ruta: RUTA_FOTO });
await caso("pub-71-reintentar-cuando-la-ventana-ya-se-cerro-lo-dice", async (page, s) => {
  s.cortarRed.foto = 1;
  await page.setInputFiles("#camara", { name: "x.jpg", mimeType: "image/jpeg", buffer: IMG.chica });
  await page.waitForSelector("button.marca-foto", { timeout: 15000 });
  s.codigo.estado = "cerrado";
  await page.click("button.marca-foto");
  await page.waitForFunction(() => document.body.innerText.includes("La ventana de la computadora ya se cerró"), null, { timeout: 10000 });
  return (await page.isDisabled("#camara")) || "sigue dejando tomar fotos";
}, { ruta: RUTA_FOTO });
await caso("pub-72-la-hora-del-celular-mal-no-cambia-cuanto-le-queda", async page => {
  await page.waitForSelector("#queda");
  const t = await page.textContent("#queda");
  return /vence en (9|10):\d\d/.test(t) || `con el celular 2 horas adelantado dice «${t}»`;
}, { ruta: RUTA_FOTO, antes: page => page.clock.install({ time: new Date(Date.now() + 2 * 3600e3) }) });

// ═══ el aviso de privacidad integral ═══
await caso("pub-50-el-aviso-integral-dice-quien-que-para-que-y-cuanto", async page => {
  const t = await texto(page);
  const faltan = ["Padilla Hnos. Impresora", "PHI960703ME4", "dirección IP", "navegador", "firma", "ISO 9001", "padhnos@hotmail.com", "Cuánto tiempo los guardamos", "no es un dato biométrico"].filter(x => !t.includes(x));
  return (faltan.length === 0 && (await page.locator("script").count()) === 0) || `faltan: ${faltan.join(", ")}`;
}, { ruta: "/publico/privacidad.html" });
await caso("pub-51-el-aviso-simplificado-va-arriba-del-boton-y-liga-el-integral", async page => {
  await page.click(".tarjeta.ok");
  const r = await page.evaluate(() => {
    const a = document.querySelector("#b-mandar .aviso.priv"), b = document.getElementById("mandar");
    return { hay: !!a, arriba: !!a && a.getBoundingClientRect().bottom <= b.getBoundingClientRect().top + 1, liga: a && a.querySelector("a") && a.querySelector("a").getAttribute("href"), texto: a ? a.innerText : "" };
  });
  return (r.hay && r.arriba && r.liga === "/publico/privacidad.html" && ["Padilla Hnos. Impresora", "dirección IP", "navegador", "evidencia"].every(x => r.texto.includes(x))) || JSON.stringify(r);
});

// ── v10.84.205: la primera pasada de /impeccable critique (14-dic, de noche; Marcelo: «para que quede muy bien hecho y fácil de usar»). Vuelta 1, escrita
//   ANTES de cambiar las páginas: cada caso afirma lo que la crítica dijo que falta, y tiene que caer contra la 204 ──
// el color de fondo de verdad (las capas translúcidas mezcladas hasta el primer fondo lleno) y el del texto, con la opacidad de sus contenedores
const COLORES = `(el) => {
  const nums = c => (c.match(/[\\d.]+/g) || []).map(Number);
  const capas = []; for (let x = el; x; x = x.parentElement) { const v = nums(getComputedStyle(x).backgroundColor); if (v.length === 3 || (v.length === 4 && v[3] >= 0.999)) { capas.push([v[0], v[1], v[2], 1]); break; } if (v.length === 4 && v[3] > 0) capas.push(v); }
  let bg = [255, 255, 255]; for (let i = capas.length - 1; i >= 0; i--) { const [r, g, b, a] = capas[i]; bg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)]; }
  let fg = nums(getComputedStyle(el).color).slice(0, 3), op = 1; for (let x = el; x; x = x.parentElement) op *= Number(getComputedStyle(x).opacity);
  const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const fgV = op < 1 ? fg.map((c, i) => c * op + bg[i] * (1 - op)) : fg, a = lum(fgV), b = lum(bg);
  return { op, ratio: Math.round((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) * 10) / 10, lumFondo: Math.round(b * 100) / 100 };
}`;
const colores = (page, sel) => page.locator(sel).first().evaluate(new Function("return " + COLORES)());
await caso("pub-80-el-boton-con-lo-que-falta-se-lee-y-no-se-deslava", async page => {
  await page.click(".tarjeta.ok");
  const c = await colores(page, "#mandar");
  return (c.op === 1 && c.ratio >= 4.5) || `opacidad ${c.op} · contraste ${c.ratio}:1 (lo apagado se dice con su gris, no deslavando el color: DESIGN.md)`;
});
await caso("pub-81-la-version-se-dice-una-vez-y-sin-doble-punto", async page => {
  await page.waitForSelector(".tarjeta");
  const t = await texto(page), antes = t.split("¿Qué decides?")[0];
  const veces = (antes.match(/versi[oó]n 2/gi) || []).length, doble = /[ap]\.\s?m\.\./.test(t) || /\.\.\s/.test(t);
  return (veces === 1 && !doble) || `«versión 2» ${veces} veces antes de decidir · doble punto ${doble}: «${(antes.match(/Versi[oó]n 2[^\n]*/) || [""])[0]}»`;
});
await caso("pub-82-al-palomear-la-prueba-esta-a-un-toque", async page => {
  await page.click(".tarjeta.ok");
  const b = page.locator("#b-revisar").getByRole("button", { name: /ver la prueba/i });
  if (!(await b.count())) return "en la lista no hay cómo volver a ver la prueba (está arriba, fuera de la pantalla, mientras se palomea)";
  await b.first().click();
  await page.waitForSelector(".visor img", { timeout: 3000 }).catch(() => {});
  const ok = await page.evaluate(() => { const i = document.querySelector(".visor img"); return !!i && /pruebas-cliente/.test(i.src); });
  return ok || "el botón no abrió la prueba en grande";
});
await caso("pub-83-la-constancia-y-lo-que-no-se-puede-dicen-que-son-de-sygma", async (page, s) => {
  await page.click(".tarjeta.no");
  await llenar(page, { cambios: "El logo va más grande", todos: false, firma: false });
  await page.click("#mandar");
  await esperarTexto(page, "No autorizaste la prueba");
  const enConstancia = await page.locator('img[alt="SYGMA"]').count();
  const t = await texto(page);
  s.decision = null; s.estado = "vencido";
  await page.goto(BASE + "/autoriza/?otra#t=" + TOKEN, { waitUntil: "domcontentloaded" });
  await esperarTexto(page, "Este enlace ya venció");
  const enVencido = await page.locator('img[alt="SYGMA"]').count(), t2 = await texto(page);
  return (enConstancia >= 1 && t.includes("P-1288") && enVencido >= 1 && t2.includes("P-1288"))
    || `la marca en la constancia ${enConstancia} · en «venció» ${enVencido} · el folio en «venció» ${t2.includes("P-1288")} (una captura sin la marca no dice quién la emitió)`;
});
await caso("pub-84-la-constancia-no-es-un-bloque-de-color-pleno", async page => {
  await page.click(".tarjeta.ok");
  await llenar(page);
  await page.click("#mandar");
  await page.waitForSelector(".constancia .sello h2");
  const c = await colores(page, ".constancia .sello h2");
  return (c.lumFondo >= 0.7 && c.ratio >= 4.5) || `el fondo del sello: luminosidad ${c.lumFondo} (el color pleno de un semáforo no rellena: tinte al 12-15% y la letra en su tinta) · contraste ${c.ratio}:1`;
});
await caso("pub-85-los-iconos-son-dibujados-no-letras", async page => {
  await page.waitForSelector(".tarjeta");
  const r = await page.evaluate(() => [...document.querySelectorAll(".tarjeta .ic, .aviso.color > :first-child")].map(e => ({ svg: !!e.querySelector("svg"), letras: e.textContent.trim() })));
  const malas = r.filter(x => !x.svg || x.letras);
  return (r.length === 4 && !malas.length) || `${malas.length} de ${r.length} son letras o emoji: ${malas.map(x => "«" + x.letras + "»").join(" ")}`;
});
await caso("pub-86-abrir-el-pdf-es-un-boton-sin-subrayado", async page => {
  await page.waitForSelector("#abrir-pdf");
  const d = await page.locator("#abrir-pdf").evaluate(e => getComputedStyle(e).textDecorationLine);
  return d === "none" || `«Abrir el PDF» va con text-decoration «${d}»`;
}, { s: sim({ tipo: "application/pdf", nombreArchivo: "prueba-v2.pdf" }) });
await caso("pub-87-no-autorizo-dice-que-pide-otra-version", async page => {
  await page.click(".tarjeta.no");
  const b = (await page.textContent("#mandar")).trim();
  return /otra versi[oó]n/i.test(b) || `el botón dice «${b}»: no dice qué pasa`;
});
await caso("pub-88-con-las-cinco-fotos-el-aviso-es-de-listo-no-de-error", async (page, s) => {
  s.codigo.fotos = 4;
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#camara", { state: "attached" });
  await page.setInputFiles("#camara", { name: "x.jpg", mimeType: "image/jpeg", buffer: IMG.otra });
  await page.waitForFunction(() => /Ya van las 5 fotos|5 de 5/.test(document.body.innerText), null, { timeout: 15000 });
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => { const a = document.getElementById("aviso-fotos"); return { error: !!a.querySelector(".error"), estado: !!a.querySelector('[role="status"]'), t: a.innerText }; });
  return (!r.error && r.estado && /puedes cerrar/i.test(r.t)) || `el aviso de las 5 va como ${r.error ? "ERROR (caja roja)" : "otra cosa"} · «${r.t}»`;
}, { ruta: RUTA_FOTO });
await caso("pub-89-el-visor-tapa-la-pagina", async page => {
  await page.waitForSelector("#zoom");
  await page.click("#zoom");
  await page.waitForSelector(".visor");
  const a = await page.locator(".visor").evaluate(e => { const v = (getComputedStyle(e).backgroundColor.match(/[\d.]+/g) || []).map(Number); return v.length === 4 ? v[3] : 1; });
  return a === 1 || `el fondo del visor va al ${Math.round(a * 100)} %: se ve la página de atrás mientras se revisa la prueba`;
});
await caso("pub-90-la-lista-dice-cuantos-faltan", async page => {
  await page.click(".tarjeta.ok");
  const cs = page.locator("#b-revisar .check input");
  for (let i = 0; i < 5; i++) await cs.nth(i).check();
  const a = (await page.textContent("#ayuda-revisar")).trim();
  for (let i = 5; i < 8; i++) await cs.nth(i).check();
  const b = (await page.textContent("#ayuda-revisar")).trim();
  return (/faltan 3/i.test(a) && !/faltan/i.test(b)) || `con 5 dice «${a}» · con 8 «${b}»`;
});
await caso("pub-91-la-lista-de-revision-es-una-lista-no-ocho-tarjetas", async page => {
  await page.click(".tarjeta.ok");
  const r = await page.evaluate(() => [...document.querySelectorAll("#b-revisar .check")].map(e => { const s = getComputedStyle(e); return parseFloat(s.borderTopLeftRadius) > 0 && parseFloat(s.borderBottomWidth) > 0 && parseFloat(s.borderTopWidth) > 0; }));
  const cajas = r.filter(Boolean).length;
  return cajas === 0 || `${cajas} de ${r.length} renglones son cajas con su borde y sus esquinas (tarjetas dentro de la tarjeta)`;
});
await caso("pub-92-tomar-foto-ensena-el-foco-del-teclado", async page => {
  await page.waitForSelector("#camara", { state: "attached" });
  await page.focus("#camara");
  await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab");   // (el foco llega por el teclado, como con Tab)
  const r = await page.evaluate(() => ({ en: document.activeElement && document.activeElement.id, o: getComputedStyle(document.getElementById("l-camara")).outlineStyle, bs: getComputedStyle(document.getElementById("l-camara")).boxShadow }));
  return (r.en === "camara" && (r.o !== "none" || /rgb/.test(r.bs))) || `con el foco en «${r.en}», «Tomar foto» no enseña el anillo (outline ${r.o})`;
}, { ruta: RUTA_FOTO });

// ── v10.84.205, vuelta 2: por donde no se diseñó, alrededor de lo de la pasada 1 (escritas después del arreglo: cada una con su sabotaje) ──
await caso("pub-93-con-pdf-la-lista-abre-el-pdf-no-un-visor-vacio", async page => {
  await page.click(".tarjeta.ok");
  const r = await page.evaluate(() => { const a = document.querySelector("#b-revisar .ver-prueba"); return a ? { tag: a.tagName, href: a.getAttribute("href") || "", blank: a.target === "_blank", texto: a.textContent.trim() } : null; });
  return (r && r.tag === "A" && /pruebas-cliente\/.+\.pdf/.test(r.href) && r.blank && /PDF/.test(r.texto)) || `en la lista: ${JSON.stringify(r)}`;
}, { s: sim({ tipo: "application/pdf", nombreArchivo: "prueba-v2.pdf" }) });
await caso("pub-94-ver-la-prueba-sale-donde-se-escribe-y-no-se-repite", async page => {
  const ve = async () => page.evaluate(() => [...document.querySelectorAll(".ver-prueba")].filter(b => b.offsetParent).length);
  await page.click(".tarjeta.no"); const no = await ve();
  await page.click(".tarjeta.av"); const av = await ve();
  await page.click(".tarjeta.ok"); const ok = await ve();
  return (no === 1 && av === 1 && ok === 1) || `a la vista: «no autorizo» ${no} · «con cambios» ${av} · «autorizo» ${ok} (una sola, donde se revisa o se escribe)`;
});
await caso("pub-95-el-visor-de-la-lista-se-cierra-con-esc-y-regresa-al-boton", async page => {
  await page.click(".tarjeta.ok");
  const b = page.locator("#b-revisar button.ver-prueba");
  await b.click();
  await page.waitForSelector(".visor");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  const r = await page.evaluate(() => ({ visor: !!document.querySelector(".visor"), foco: document.activeElement && document.activeElement.classList.contains("ver-prueba"), scroll: document.body.style.overflow }));
  return (!r.visor && r.foco && r.scroll === "") || JSON.stringify(r);
});
await caso("pub-96-la-constancia-con-datos-larguisimos-cabe-a-360", async (page, s) => {
  s.orden = { ...s.orden, folio: "P-12888", producto: "Etiquetas autoadheribles para queso fresco tipo panela de 400 g con barniz UV a registro y suaje especial redondeado" };
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".tarjeta");
  await page.click(".tarjeta.av");
  await llenar(page, { nombre: "María José Hernández-Villaseñor de la Concepción", puesto: "Coordinadora de Compras y Abastecimiento Regional", cambios: "x".repeat(40) + " El teléfono es 477 123 4567", todos: false });
  await page.click("#mandar");
  await page.waitForSelector(".constancia");
  const r = await page.evaluate(() => ({ ancho: document.documentElement.scrollWidth, vista: window.innerWidth, marca: !!document.querySelector('.constancia img[alt="SYGMA"]'), folio: document.querySelector(".constancia .marca").textContent }));
  return (r.ancho <= r.vista && r.marca && /P-12888/.test(r.folio)) || JSON.stringify(r);
}, { vista: "chico" });
await caso("pub-97-un-folio-con-html-se-ve-como-texto", async (page, s) => {
  s.orden = { ...s.orden, folio: '<img src=x onerror="window.__xss=1">P-1288' };
  s.estado = "vencido";
  await page.reload({ waitUntil: "domcontentloaded" });
  await esperarTexto(page, "Este enlace ya venció");
  const r = await page.evaluate(() => ({ xss: !!window.__xss, imgs: document.querySelectorAll(".estado img").length, t: document.querySelector(".estado .marca").textContent }));
  return (!r.xss && r.imgs === 1 && r.t.includes("<img")) || JSON.stringify(r);
});
await caso("pub-98-sin-token-la-marca-sin-folio-ni-null", async page => {
  await esperarTexto(page, "Este enlace no es válido");
  const t = await page.evaluate(() => document.querySelector(".estado .marca") ? document.querySelector(".estado .marca").textContent : "(sin marca)");
  return (/Autorización de prueba/.test(t) && !/null|undefined|·\s*$/.test(t)) || `la marca dice «${t}»`;
}, { ruta: "/autoriza/" });
await caso("pub-99-al-completar-el-boton-toma-su-color-y-se-lee", async page => {
  await page.click(".tarjeta.ok");
  const antes = await colores(page, "#mandar");
  await llenar(page);
  await page.waitForTimeout(400);   // (el color cambia con una transición de .15 s: se mide ya quieto)
  const despues = await colores(page, "#mandar"), aria = await page.getAttribute("#mandar", "aria-disabled");
  const fondo = await page.locator("#mandar").evaluate(e => getComputedStyle(e).backgroundColor);
  return (aria === "false" && despues.op === 1 && despues.ratio >= 4.5 && /rgb\(21, 127, 60\)/.test(fondo) && antes.ratio >= 4.5) || `antes ${JSON.stringify(antes)} · después ${JSON.stringify(despues)} · fondo ${fondo} · aria-disabled ${aria}`;
});
await caso("pub-100-las-fotos-dicen-de-que-orden-tambien-cuando-no-se-puede", async (page, s) => {
  s.codigo.estado = "vencido";
  await page.reload({ waitUntil: "domcontentloaded" });
  await esperarTexto(page, "Este código ya venció");
  const t = await page.evaluate(() => document.querySelector(".estado .marca") ? document.querySelector(".estado .marca").textContent : "(sin marca)");
  return (/Fotos de la evidencia/.test(t) && /P-1288/.test(t)) || `la marca dice «${t}»`;
}, { ruta: RUTA_FOTO });
await caso("pub-101-con-cambios-la-lista-no-cuenta-lo-que-falta", async page => {
  await page.click(".tarjeta.av");
  const a = (await page.textContent("#ayuda-revisar")).trim();
  await page.locator("#b-revisar .check input").first().check();
  const b = (await page.textContent("#ayuda-revisar")).trim();
  return (/sí está bien/.test(a) && a === b && !/faltan/i.test(a)) || `«${a}» → «${b}»`;
});

// ── v10.84.206: la segunda pasada de /impeccable critique. Vuelta 1, escrita ANTES del arreglo: tiene que caer contra la 205 ──
await caso("pub-102-una-prueba-horizontal-se-ve-en-grande-de-verdad", async page => {
  await page.waitForFunction(() => { const i = document.getElementById("img-prueba"); return i && i.complete && i.naturalWidth > 1; }, null, { timeout: 5000 });
  await page.click("#zoom");
  await page.waitForFunction(() => { const i = document.querySelector(".visor img"); return i && i.complete && i.naturalWidth > 1; }, null, { timeout: 5000 });
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => { const i = document.querySelector(".visor img").getBoundingClientRect(); return { alto: Math.round(i.height), ancho: Math.round(i.width), vista: window.innerHeight, vw: window.innerWidth }; });
  return r.alto >= r.vista * 0.5 || `en el celular vertical, la prueba horizontal abre de ${r.ancho}×${r.alto} px en una pantalla de ${r.vw}×${r.vista}: «en grande» es del mismo tamaño que en la página`;
}, { s: sim({ imagenPrueba: IMG.chica }) });
await caso("pub-103-las-tres-decisiones-son-un-grupo-de-opciones", async page => {
  await page.waitForSelector(".tarjeta");
  const r = await page.evaluate(() => ({ grupo: document.querySelectorAll('[role="radiogroup"] .tarjeta[role="radio"]').length, paradas: [...document.querySelectorAll(".tarjeta")].filter(t => t.tabIndex >= 0).length }));
  await page.focus(".tarjeta.ok"); await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  const d = await page.evaluate(() => ({ marcada: (document.querySelector('.tarjeta[aria-checked="true"]') || { dataset: {} }).dataset.d || null, foco: document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.d : null }));
  return (r.grupo === 3 && r.paradas === 1 && d.marcada === "con_cambios" && d.foco === "con_cambios")
    || `grupo de radio ${r.grupo} de 3 · paradas de Tab ${r.paradas} (una) · con la flecha: marcada «${d.marcada}», foco «${d.foco}»`;
});
await caso("pub-104-el-titulo-de-la-lista-cabe-en-un-renglon", async page => {
  await page.click(".tarjeta.ok");
  const r = await page.evaluate(() => { const h = document.getElementById("t-revisar"); const lh = parseFloat(getComputedStyle(h).lineHeight) || 24; return { alto: h.getBoundingClientRect().height, lh }; });
  return r.alto < r.lh * 1.5 || `«Palomea lo que revisaste» mide ${Math.round(r.alto)} px (${Math.round(r.alto / r.lh)} renglones): el botón de al lado lo parte`;
});

// ── v10.84.206, vuelta 2: por donde no se diseñó (escritas después del arreglo: cada una con su sabotaje) ──
await caso("pub-105-las-flechas-dan-la-vuelta-y-tab-sale-del-grupo", async page => {
  await page.waitForSelector(".tarjeta");
  await page.focus(".tarjeta.ok"); await page.keyboard.press("ArrowUp");
  const d = await page.evaluate(() => ({ marcada: (document.querySelector('.tarjeta[aria-checked="true"]') || { dataset: {} }).dataset.d || null, foco: document.activeElement.dataset.d || null }));
  await page.keyboard.press("Tab");
  const fuera = await page.evaluate(() => !document.activeElement.classList.contains("tarjeta"));
  return (d.marcada === "no_autorizo" && d.foco === "no_autorizo" && fuera) || `flecha arriba desde la primera: marcada «${d.marcada}», foco «${d.foco}» · Tab sale del grupo ${fuera}`;
});
await caso("pub-106-una-prueba-vertical-abre-al-ancho", async (page, s) => {
  const b64 = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 300; c.height = 600; const x = c.getContext("2d"); x.fillStyle = "#335"; x.fillRect(0, 0, 300, 600); return c.toDataURL("image/jpeg", 0.9).split(",")[1]; });
  s.imagenPrueba = Buffer.from(b64, "base64");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => { const i = document.getElementById("img-prueba"); return i && i.complete && i.naturalWidth > 1; }, null, { timeout: 5000 });
  await page.click("#zoom");
  await page.waitForFunction(() => { const i = document.querySelector(".visor img"); return i && i.complete && i.naturalWidth > 1; }, null, { timeout: 5000 });
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => ({ ancho: Math.round(document.querySelector(".visor img").getBoundingClientRect().width), vw: window.innerWidth, boton: document.querySelector(".visor [data-z]").textContent }));
  return (Math.abs(r.ancho - r.vw) <= 2 && r.boton === "Acercar") || `la prueba vertical abre de ${r.ancho} px en ${r.vw} · el botón dice «${r.boton}»`;
});
await caso("pub-107-acercar-desde-lo-alto-sube-a-3-y-luego-ajusta", async page => {
  await page.waitForFunction(() => { const i = document.getElementById("img-prueba"); return i && i.complete && i.naturalWidth > 1; }, null, { timeout: 5000 });
  await page.click("#zoom");
  await page.waitForFunction(() => { const i = document.querySelector(".visor img"); return i && i.complete && i.naturalWidth > 1; }, null, { timeout: 5000 });
  await page.waitForTimeout(300);
  const ancho = () => page.evaluate(() => Math.round(document.querySelector(".visor img").getBoundingClientRect().width / document.querySelector(".visor .lienzo").clientWidth * 100));
  const boton = () => page.evaluate(() => document.querySelector(".visor [data-z]").textContent);
  const a0 = await ancho(); await page.click(".visor [data-z]"); const a1 = await ancho(), b1 = await boton(); await page.click(".visor [data-z]"); const a2 = await ancho(), b2 = await boton();
  return (a0 > 100 && a0 < 300 && a1 === 300 && b1 === "Ajustar" && a2 === 100 && b2 === "Acercar") || `ancho al abrir ${a0} % → «Acercar» ${a1} % («${b1}») → ${a2} % («${b2}»)`;
}, { s: sim({ imagenPrueba: IMG.chica }) });

await navegador.close();
await new Promise(r => servidor.httpServer.close(r));
fin();
