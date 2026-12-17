// Tratar de ROMPER la contraseña de sitio de PrintFlow (middleware.js, v10.84.162), sin navegador: el middleware de Vercel se importa
// y se le dan peticiones de mentira. Marcelo, 19-oct-2026: «quiero que el acceso a todas las apps sea igual como en cobranzaflow» (la
// contraseña de sitio del navegador antes de la pantalla de entrar, LA MISMA en todas). Hasta v10.84.161 produccion.sygma.mx abría
// directo en su pantalla de entrar; CobranzaFlow, Almacén, Contabilidad y Central ya la pedían. Cada caso afirma lo que DEBERÍA pasar.
// También vigila que los recorridos contra la app publicada (tests/recorrido) manden esa contraseña (tests/recorrido/sitio.mjs).
// Uso: node tests/romper/middleware.mjs   ·   SOLO=<regex> corre sólo los casos que coinciden
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { faltan } from "../encabezados.mjs";   // v10.84.200 — los encabezados de seguridad que se piden (los de Central y Personal)
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const res = [];
const ok = (n, c, x = "") => { if (process.env.SOLO && !new RegExp(process.env.SOLO).test(n)) return; res.push((c ? "PASA  " : "FALLA ") + n + (x ? "  · " + x : "")); };

let middleware = null, config = null, alCargar = "";
// v10.84.204 — MW_RAIZ: de dónde leer middleware.js, vercel.json, el candado y las páginas públicas (la vuelta 1 de mw-14 a mw-18 corrió contra los de la 203,
//   sacados con git show a una carpeta aparte, sin tocar la carpeta de trabajo; Central, 13-dic). Sin ella, la carpeta del repo.
const RAIZ_MW = process.env.MW_RAIZ ? path.resolve(process.env.MW_RAIZ) : RAIZ;
const ARCHIVO = path.join(RAIZ_MW, "middleware.js");
if (fs.existsSync(ARCHIVO)) {
  try { ({ default: middleware, config } = await import(pathToFileURL(ARCHIVO).href)); } catch (e) { alCargar = "middleware.js no se pudo cargar: " + String(e?.message || e).split("\n")[0]; }
} else alCargar = "no hay middleware.js: produccion.sygma.mx abre sin la contraseña de sitio";
const NO_HAY = alCargar;
let esRutaPublicaDe = () => false;   // v10.84.204 — la regla del middleware para las páginas públicas (mw-17)
if (!NO_HAY) { try { ({ esRutaPublica: esRutaPublicaDe = () => false } = await import(pathToFileURL(ARCHIVO).href)); } catch { /* sin ella */ } }

const pedir = (ruta, autorizacion) => new Request(`https://produccion.sygma.mx${ruta}`, { headers: autorizacion ? { authorization: autorizacion } : {} });
const basic = (u, c) => "Basic " + btoa(`${u}:${c}`);
const conVariables = (fn, usuario = "oficina", clave = "clave-de-prueba") => {
  const antes = { u: process.env.BASIC_AUTH_USER, c: process.env.BASIC_AUTH_PASSWORD };
  process.env.BASIC_AUTH_USER = usuario;
  process.env.BASIC_AUTH_PASSWORD = clave;
  try { return fn(); } finally {
    if (antes.u === undefined) delete process.env.BASIC_AUTH_USER; else process.env.BASIC_AUTH_USER = antes.u;
    if (antes.c === undefined) delete process.env.BASIC_AUTH_PASSWORD; else process.env.BASIC_AUTH_PASSWORD = antes.c;
  }
};
const estado = (r) => (r === undefined ? "nada (dejó pasar)" : r?.status);

// ── v10.84.162 — vuelta 1: escritas ANTES del cambio, contra v10.84.161 (sin middleware.js: todas fallan) ──
{
  const fallas = [];
  if (NO_HAY) fallas.push(NO_HAY);
  else {
    delete process.env.BASIC_AUTH_USER; delete process.env.BASIC_AUTH_PASSWORD;
    for (const a of [undefined, basic("oficina", "clave-de-prueba"), basic("", "")]) {
      const r = middleware(pedir("/", a)); if (r?.status !== 503) fallas.push(`sin variables contestó ${estado(r)}`);
    }
    process.env.BASIC_AUTH_USER = "oficina";
    const r = middleware(pedir("/", basic("oficina", ""))); if (r?.status !== 503) fallas.push(`con sólo el usuario puesto contestó ${estado(r)}`);
    delete process.env.BASIC_AUTH_USER;
  }
  ok("mw-01-sin-variables-la-puerta-queda-cerrada", fallas.length === 0, fallas.join("; ") || "");
}
{
  const fallas = [];
  if (NO_HAY) fallas.push(NO_HAY);
  else conVariables(() => {
    for (const ruta of ["/", "/index.html"]) {
      const r = middleware(pedir(ruta));
      if (r?.status !== 401) fallas.push(`${ruta} sin credenciales contestó ${estado(r)}`);
      else {
        if (!/^Basic realm="SYGMA PrintFlow"/.test(r.headers.get("www-authenticate") || "")) fallas.push(`pide: ${r.headers.get("www-authenticate")}`);
        if (r.headers.get("cache-control") !== "no-store") fallas.push("el 401 se puede guardar en caché");
        if (!/authorization/i.test(r.headers.get("vary") || "")) fallas.push("sin «Vary: Authorization» un caché podría dar el 401 de otro");
      }
    }
  });
  ok("mw-02-sin-credenciales-pide-la-de-sygma-printflow", fallas.length === 0, fallas.join("; "));
}
{
  const fallas = [];
  if (NO_HAY) fallas.push(NO_HAY);
  else conVariables(() => {
    const casos = {
      "contraseña mala": basic("oficina", "otra"), "usuario malo": basic("otro", "clave-de-prueba"), "contraseña vacía": basic("oficina", ""),
      "usuario vacío": basic("", "clave-de-prueba"), "sin dos puntos": "Basic " + btoa("oficinaclave-de-prueba"), "no es base64": "Basic ¡¡no-es-base64!!",
      "otro esquema": "Bearer " + btoa("oficina:clave-de-prueba"), "enorme": "Basic " + "A".repeat(5000), "mayúsculas": basic("oficina", "CLAVE-DE-PRUEBA"),
      "con espacio de más": basic("oficina", "clave-de-prueba "), "la buena con algo más": basic("oficina", "clave-de-prueba:extra"), "sólo «Basic»": "Basic",
    };
    for (const [nombre, a] of Object.entries(casos)) { const r = middleware(pedir("/", a)); if (r?.status !== 401) fallas.push(`${nombre}: contestó ${estado(r)}`); }
  });
  ok("mw-03-credenciales-malas-vacias-o-mal-formadas-401", fallas.length === 0, fallas.join("; "));
}
{
  const fallas = [];
  if (NO_HAY) fallas.push(NO_HAY);
  else {
    conVariables(() => {
      if (middleware(pedir("/", basic("oficina", "clave-de-prueba"))) !== undefined) fallas.push("con las buenas no dejó pasar");
      if (middleware(pedir("/", "basic " + btoa("oficina:clave-de-prueba"))) !== undefined) fallas.push("con «basic» en minúsculas no dejó pasar");
      if (middleware(pedir("/assets/index-Abc123.js", basic("oficina", "clave-de-prueba"))) !== undefined) fallas.push("con las buenas no dejó bajar el JS");
    });
    // una contraseña que trae «:» (el navegador manda usuario:contraseña y sólo el PRIMER «:» separa)
    conVariables(() => { if (middleware(pedir("/", basic("oficina", "a:b:c"))) !== undefined) fallas.push("una contraseña con «:» no entró"); }, "oficina", "a:b:c");
  }
  ok("mw-04-con-las-buenas-entra", fallas.length === 0, fallas.join("; "));
}
{
  const fallas = [];
  if (NO_HAY) fallas.push(NO_HAY);
  else {
    const re = new RegExp("^" + config.matcher[0] + "$");
    // lo que pide la contraseña: la página y TODO el JS (la app entera va dentro del bundle) y sus mapas
    const protegidas = ["/", "/index.html", "/assets/index-BPWuIAfw.js", "/assets/vendor-Ab12.js", "/assets/index-x.js.map", "/cualquier/cosa", "/dist/x.json"];
    // lo que el navegador pide sin ella y no dice nada: el logo (las hojas impresas lo cargan desde una ventana en blanco con
    // window.location.origin + "/sygma-logo.png"), los íconos, el CSS y la letra
    const libres = ["/sygma-logo.png", "/favicon.ico", "/assets/index-CQgs9zCH.css", "/fuentes/Geist.woff2", "/x.svg", "/robots.txt"];
    for (const r of protegidas) if (!re.test(r)) fallas.push(`${r} quedó sin contraseña`);
    for (const r of libres) if (re.test(r)) fallas.push(`${r} pide contraseña (se vería roto)`);
    // lo que la app pide por su dirección (fuera de /assets) tiene que estar en «libres» o ir con la contraseña
    const app = fs.readFileSync(path.join(RAIZ, "src", "App.jsx"), "utf8");
    for (const m of app.matchAll(/["'`]\/([A-Za-z0-9_-]+\.(?:png|jpg|svg|ico|mp3|wav|json|pdf|webmanifest))["'`]/g)) {
      if (re.test("/" + m[1]) && !/\.(json|pdf)$/.test(m[1])) fallas.push(`App.jsx usa /${m[1]} y pediría contraseña`);
    }
  }
  ok("mw-05-cubre-la-pagina-y-el-js-no-el-logo-de-las-hojas", fallas.length === 0, fallas.join("; "));
}
{
  const fallas = [];
  if (NO_HAY) fallas.push(NO_HAY);
  else {
    const fuente = fs.readFileSync(ARCHIVO, "utf8").replace(/\/\/.*$/gm, "");
    if (/\bBuffer\b/.test(fuente)) fallas.push("usa Buffer (no existe en el edge de Vercel)");
    if (/\brequire\(|from ['"]node:/.test(fuente)) fallas.push("importa algo de Node");
    if (/console\.(log|info|warn|error)\([^)]*(pass|clave|decoded|authorization)/i.test(fuente)) fallas.push("escribe la credencial en el registro");
  }
  ok("mw-06-corre-en-el-edge-sin-nada-de-node", fallas.length === 0, fallas.join("; "));
}
{
  // «la misma para todas» (Marcelo): la misma puerta que las otras apps, con las MISMAS variables de Vercel, para que la misma
  // contraseña puesta en cada proyecto abra todas.
  const fallas = [];
  const notas = [];
  if (NO_HAY) fallas.push(NO_HAY);
  else {
    const propia = fs.readFileSync(ARCHIVO, "utf8");
    for (const v of ["BASIC_AUTH_USER", "BASIC_AUTH_PASSWORD"]) if (!propia.includes(`process.env.${v}`)) fallas.push(`no lee ${v}`);
    for (const hermana of ["cobranzaflow", "sygma-almacen", "sygma-contabilidad", "sygma-central", "sygma-cotizador"]) {
      const f = path.join(RAIZ, "..", hermana, "middleware.js");
      if (!fs.existsSync(f)) { notas.push(`${hermana}: sin middleware.js a la vista`); continue; }
      const t = fs.readFileSync(f, "utf8");
      for (const v of ["BASIC_AUTH_USER", "BASIC_AUTH_PASSWORD"]) if (!t.includes(`process.env.${v}`)) fallas.push(`${hermana} no lee ${v}: la misma contraseña no la abriría`);
    }
  }
  ok("mw-07-la-misma-puerta-que-las-otras-apps", fallas.length === 0, [...fallas, ...notas.map(n => "nota: " + n)].join("; "));
}
{
  // Los recorridos contra produccion.sygma.mx (Playwright) mandan la contraseña de sitio: todo newContext( pasa por contextoDeSitio
  const fallas = [];
  const dir = path.join(RAIZ, "tests", "recorrido");
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith(".mjs") && x !== "sitio.mjs")) {
    const t = fs.readFileSync(path.join(dir, f), "utf8");
    for (const linea of t.split("\n").filter(l => /\.newContext\(/.test(l))) if (!/contextoDeSitio\(/.test(linea)) fallas.push(`${f}: un newContext sin la contraseña de sitio`);
  }
  if (!fs.existsSync(path.join(dir, "sitio.mjs"))) fallas.push("no hay tests/recorrido/sitio.mjs");
  ok("mw-08-los-recorridos-de-produccion-mandan-la-contrasena", fallas.length === 0, fallas.join("; "));
}
{
  // v10.84.221 — cada recorrido cierra su sesión de claude-pruebas al acabar: la app no puede (su salida se corta en el navegador) y se quedaban abiertas en Auth
  const dir = path.join(RAIZ, "tests", "recorrido"), fallas = []; let n = 0;
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith(".mjs") && x !== "sitio.mjs")) { const t = fs.readFileSync(path.join(dir, f), "utf8"), abre = (t.match(/newContext\(/g) || []).length, cierra = (t.match(/conSalida\(await \w+\.newContext\(/g) || []).length; n += abre; if (abre !== cierra) fallas.push(`${f}: ${abre} contextos, ${cierra} con salida`); }
  ok("mw-19-cada-recorrido-cierra-su-sesion", n > 0 && fallas.length === 0, fallas.join("; ") || `${n} recorridos`);
}
{
  // sólo la sesión que abrió ese contexto, con scope=local, una vez y con lo último que le dio Auth; lo que no es una sesión no cuenta; y si Auth falla, el contexto se cierra igual
  const { conSalida } = await import(pathToFileURL(path.join(RAIZ, "tests", "recorrido", "sitio.mjs")).href), oyentes = [], pedidas = []; let cerrado = 0;
  const jwt = (sid, v) => "eyJ9." + Buffer.from(JSON.stringify({ session_id: sid, v })).toString("base64url") + ".firma", resp = (url, estado, cuerpo) => ({ url: () => url, ok: () => estado < 400, json: async () => cuerpo, request: () => ({ headers: () => ({ apikey: "llave" }) }) });
  const ctx = conSalida({ on: (q, fn) => oyentes.push(fn), close: async () => { cerrado++; } }, async (u, o) => { pedidas.push(u + " " + o.headers.Authorization); throw new Error("Auth no contesta"); }), A = "https://x.supabase.co";
  for (const r of [resp(A + "/auth/v1/token?grant_type=password", 200, { access_token: jwt("s1", 1) }), resp(A + "/auth/v1/token?grant_type=refresh_token", 200, { access_token: jwt("s1", 2) }), resp(A + "/auth/v1/token?grant_type=refresh_token", 400, { code: "x" }), resp(A + "/rest/v1/orders?select=id", 200, []), resp(A + "/auth/v1/token?grant_type=password", 200, { raro: true }), resp(A + "/auth/v1/token?grant_type=password", 200, { access_token: jwt("s2", 1) })]) for (const fn of oyentes) await fn(r);
  await ctx.close(); await ctx.close();
  ok("mw-20-cierra-solo-las-suyas-y-una-vez", pedidas.length === 2 && pedidas.every(x => x.startsWith(A + "/auth/v1/logout?scope=local ")) && pedidas[0].endsWith(jwt("s1", 2)) && pedidas[1].endsWith(jwt("s2", 1)) && cerrado === 2, `${pedidas.length} salidas, ${pedidas.filter(x => /scope=local/.test(x)).length} con scope=local; el contexto se cierra aunque Auth no conteste: ${cerrado === 2}`);
}
{
  // El ayudante: contra la copia local nada; contra producción, la credencial del archivo, limitada a ese dominio; sin el archivo, se
  // detiene diciendo qué falta y SIN escribir la contraseña en ningún lado.
  const fallas = [];
  const ruta = path.join(RAIZ, "tests", "recorrido", "sitio.mjs");
  if (!fs.existsSync(ruta)) fallas.push("no hay tests/recorrido/sitio.mjs");
  else {
    const { contextoDeSitio } = await import(pathToFileURL(ruta).href);
    const tmp = path.join(os.tmpdir(), `pf-sitio-${process.pid}.json`);
    const antes = process.env.SITIO_CREDENCIAL;
    try {
      for (const local of ["http://127.0.0.1:4273", "http://localhost:4173/", undefined, ""]) {
        try { const c = contextoDeSitio(local); if (c && Object.keys(c).length) fallas.push(`a ${local} le mandó credenciales`); }
        catch { fallas.push(`contra la copia local (${local}) pidió la contraseña de sitio y se detuvo`); }
      }
      fs.writeFileSync(tmp, JSON.stringify({ usuario: "oficina", contrasena: "secreto-de-prueba-123" }));
      process.env.SITIO_CREDENCIAL = tmp;
      const c = contextoDeSitio("https://produccion.sygma.mx");
      if (c?.httpCredentials?.username !== "oficina" || c?.httpCredentials?.password !== "secreto-de-prueba-123") fallas.push("contra producción no mandó la credencial del archivo");
      if (c?.httpCredentials?.origin !== "https://produccion.sygma.mx") fallas.push(`la credencial no se limita a produccion.sygma.mx (origin: ${c?.httpCredentials?.origin}): iría también a la base`);
      for (const [nombre, contenido] of [["sin archivo", null], ["sin contraseña", { usuario: "oficina" }], ["no es JSON", "secreto-de-prueba-123 {"]]) {
        if (contenido === null) fs.rmSync(tmp, { force: true }); else fs.writeFileSync(tmp, typeof contenido === "string" ? contenido : JSON.stringify(contenido));
        let msg = "";
        try { contextoDeSitio("https://produccion.sygma.mx"); msg = "(no se detuvo)"; } catch (e) { msg = String(e?.message || e); }
        if (msg === "(no se detuvo)") fallas.push(`${nombre}: siguió sin la contraseña (daría 401 confusos)`);
        else {
          if (!msg.includes(tmp)) fallas.push(`${nombre}: el aviso no dice dónde va la contraseña`);
          if (msg.includes("secreto-de-prueba-123")) fallas.push(`${nombre}: el aviso escribe la contraseña`);
        }
      }
    } finally {
      fs.rmSync(tmp, { force: true });
      if (antes === undefined) delete process.env.SITIO_CREDENCIAL; else process.env.SITIO_CREDENCIAL = antes;
    }
  }
  ok("mw-09-el-recorrido-manda-la-contrasena-solo-a-produccion", fallas.length === 0, fallas.join("; "));
}
{
  // El candado (.githooks/pre-push) corre las pruebas sólo si lo que se sube toca código: middleware.js (en la raíz) también lo es. Sin él
  // en la lista, un cambio a la contraseña de sitio pasaba como «sólo documentos» y se subía sin probar (el Cotizador tenía el mismo hueco).
  // v10.84.201 (lo encontró Central en su app, v1.5.4b): tampoco contaba docs/migrations (permisos, habiles y el banco del plano leen esas migraciones
  //   legibles) ni .githooks (el candado mismo): un commit de sólo eso salía «sólo documentos» y se subía sin pruebas. Y lo que no puede quedar sin commit
  //   (CARPETAS) también las lleva.
  const gancho = fs.readFileSync(path.join(RAIZ, ".githooks", "pre-push"), "utf8");
  const caso = (gancho.match(/case "\$cambios" in\s*\r?\n\s*([^\r\n]+)\)/) || [])[1] || "";
  const carpetas = ((gancho.match(/^CARPETAS="([^"]*)"/m) || [])[1] || "").split(/\s+/);
  const falta = ["*middleware.js*", "*public/*", "*docs/migrations/*", "*.githooks/*"].filter(p => !caso.split("|").includes(p));
  const faltaSinCommit = ["docs/migrations", ".githooks"].filter(c => !carpetas.includes(c));
  ok("mw-10-el-candado-prueba-un-cambio-en-middleware", falta.length === 0 && faltaSinCommit.length === 0,
    `${falta.length ? "el candado no corre las pruebas si sólo cambia: " + falta.join(", ") + " (lista: " + (caso || "no se encontró") + ")" : ""}${faltaSinCommit.length ? (falta.length ? "; " : "") + "puede quedar sin commit: " + faltaSinCommit.join(", ") : ""}`);
}

// ── v10.84.200 — los encabezados de seguridad (Marcelo, 3-dic-2026: «sí, agrega los encabezados de seguridad»; los vio Central revisando la 199 sin
//   escribir). Vuelta 1, escrita ANTES del cambio y corrida contra la v10.84.199, que no tenía vercel.json. Vercel los pone, desde vercel.json, en todo lo que
//   contesta: también en el 401 de middleware.js (así sale en Central) y en lo que abre sin la contraseña (el logo de las hojas, el CSS). Lo que contesta
//   de verdad lo revisa scripts/revisar-produccion.mjs después de subir; aquí, lo que se le pide a Vercel.
const VERCEL = path.join(RAIZ_MW, "vercel.json");
let vercel = null, alLeerVercel = "";
if (!fs.existsSync(VERCEL)) alLeerVercel = "no hay vercel.json: PrintFlow sólo manda el encabezado de HTTPS que pone Vercel";
else { try { vercel = JSON.parse(fs.readFileSync(VERCEL, "utf8")); } catch (e) { alLeerVercel = "vercel.json no es JSON: " + String(e?.message || e).split("\n")[0]; } }
{
  const fallas = [];
  if (alLeerVercel) fallas.push(alLeerVercel);
  else {
    const reglas = Array.isArray(vercel.headers) ? vercel.headers : [];
    // la regla de todas las rutas es "/(.*)" (la de Central, Personal y CobranzaFlow), sin condiciones: `has` o `missing` la dejarían en algunas peticiones
    const todas = reglas.filter(r => r && r.source === "/(.*)" && !r.has && !r.missing);
    if (!todas.length) fallas.push(`ninguna regla para todas las rutas ("/(.*)" sin condiciones); las que hay: ${JSON.stringify(reglas.map(r => r && r.source))}`);
    const h = {};
    for (const r of todas) for (const x of r.headers || []) if (x && typeof x.key === "string") h[x.key.toLowerCase()] = x.value;
    fallas.push(...faltan(k => h[k]));
    // y ninguna otra regla los cambia en algunas rutas (la que va después gana: un DENY de todas las rutas no sirve si /assets/(.*) lo quita)
    // (v10.84.204: la regla de las páginas públicas sólo puede endurecer uno: Referrer-Policy a «no-referrer», que no manda ni el dominio)
    const MAS_ESTRICTO = { "referrer-policy": ["no-referrer"] };
    for (const r of reglas.filter(x => x && !todas.includes(x))) for (const x of r.headers || []) {
      const k = String(x && x.key || "").toLowerCase();
      if (k in h && x.value !== h[k] && !(r.source === "/(autoriza|foto|publico)/(.*)" && (MAS_ESTRICTO[k] || []).includes(x.value))) fallas.push(`la regla "${r.source}" cambia ${k} a «${x.value}»`);
    }
  }
  ok("mw-11-vercel-json-manda-los-cinco-encabezados-en-todas-las-rutas", fallas.length === 0, fallas.join("; "));
}
{
  // vercel.json es sólo para los encabezados: cómo se arma (el preset de Vite del proyecto en Vercel, `vite build` a dist/) y a dónde lleva cada dirección (sin
  //   rewrites ni redirects: la app es una sola página) se quedan como estaban. Una llave más aquí se decide y se prueba aparte. Central y Personal ponen además
  //   "framework" y "buildCommand", que aquí no hacen falta.
  const PERMITIDAS = ["$schema", "headers"];
  const otras = vercel ? Object.keys(vercel).filter(k => !PERMITIDAS.includes(k)) : [];
  ok("mw-12-vercel-json-no-cambia-como-se-arma-ni-a-donde-lleva", otras.length === 0, otras.length ? `vercel.json trae además: ${otras.join(", ")}` : "");
}
{
  // vuelta 2, por donde no se diseñó: con X-Frame-Options DENY ningún marco puede cargar una dirección de PrintFlow, ni desde la misma app. Las hojas impresas
  //   (el vale de caja de App.jsx y la hoja del plano de src/plano/hoja.js) se imprimen en un marco EN BLANCO al que se le escribe la hoja: eso no es una
  //   dirección y sigue saliendo (la tanda plano lo imprime con su banco mandando DENY). Un marco con dirección saldría vacío en producción.
  const archivos = [path.join(RAIZ, "index.html")];
  const recorrer = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) recorrer(f); else if (/\.(jsx?|mjs)$/.test(e.name)) archivos.push(f); } };
  recorrer(path.join(RAIZ, "src"));
  let marcos = 0;
  const conDireccion = [];
  for (const f of archivos) {
    const t = fs.readFileSync(f, "utf8"), rel = path.relative(RAIZ, f).replace(/\\/g, "/");
    for (const m of t.matchAll(/<iframe\b[^>]*>/gi)) { marcos++; if (/\ssrc\s*=/i.test(m[0])) conDireccion.push(`${rel}: ${m[0].slice(0, 70)}`); }
    for (const m of t.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*document\.createElement\(\s*["']iframe["']\s*\)/g)) {
      marcos++;
      const v = m[1].replace(/\$/g, "\\$");
      if (new RegExp(`\\b${v}\\s*\\.\\s*(?:src\\s*=|setAttribute\\(\\s*["']src["']|contentWindow\\s*\\.\\s*location\\b)`).test(t)) conDireccion.push(`${rel}: el marco «${m[1]}» recibe una dirección`);
    }
  }
  ok("mw-13-los-marcos-de-la-app-son-en-blanco-y-con-deny-siguen-saliendo", marcos >= 2 && conDireccion.length === 0,
    marcos < 2 ? `sólo ${marcos} marcos: ¿cambió cómo se imprime? (eran el vale de caja y la hoja del plano)` : conDireccion.join(" · "));
}

// ── v10.84.204 — las páginas públicas (el cliente autoriza su prueba desde el celular; el celular de Pre-prensa manda fotos). Vuelta 1, escrita ANTES del
//   cambio y corrida contra el middleware de la 203 (todas pedían la contraseña: el cliente no la tiene). Sólo /autoriza/, /foto/ y lo suyo en /publico/
//   pasan sin ella; su token va en el fragmento (#t=…) y lo valida la función pública, así que aquí no se mira. Todo lo demás la sigue pidiendo.
const PUBLICAS = ["/autoriza/", "/autoriza/index.html", "/autoriza", "/foto/", "/foto/index.html", "/publico/comun.js", "/publico/autoriza.js", "/publico/foto.js",
  "/publico/config.js", "/publico/publico.css", "/publico/privacidad.html", "/publico/OFL.txt", "/publico/geist-latin.woff2"];
{
  const fallas = [];
  if (NO_HAY) fallas.push(NO_HAY);
  else {
    conVariables(() => { for (const ruta of PUBLICAS) { const r = middleware(pedir(ruta)); if (r !== undefined) fallas.push(`${ruta} contestó ${estado(r)}`); } });
    delete process.env.BASIC_AUTH_USER; delete process.env.BASIC_AUTH_PASSWORD;
    for (const ruta of ["/autoriza/", "/foto/", "/publico/autoriza.js"]) { const r = middleware(pedir(ruta)); if (r !== undefined) fallas.push(`sin las variables, ${ruta} contestó ${estado(r)}`); }
  }
  ok("mw-14-las-paginas-publicas-pasan-sin-la-contrasena", fallas.length === 0, fallas.join("; "));
}
{
  // por donde no se diseñó: lo que se parece y no es, y los caminos que intentan salirse de /publico/
  const fallas = [];
  if (NO_HAY) fallas.push(NO_HAY);
  else conVariables(() => {
    for (const ruta of ["/", "/index.html", "/assets/index-BPWuIAfw.js", "/autoriza/../index.html", "/publico/../assets/index-x.js", "/publico/%2e%2e/index.html", "/publico/sub/x.js",
      "/publico/x.json", "/publico/.js", "/publico/x.js.map", "/autorizacion", "/autoriza/x.js", "/autoriza/otra/", "/fotos/", "/AUTORIZA/", "//autoriza/", "/publico/", "/publico"]) {
      const r = middleware(pedir(ruta));
      if (r?.status !== 401) fallas.push(`${ruta} contestó ${estado(r)}`);
    }
  });
  ok("mw-15-lo-demas-sigue-pidiendo-la-contrasena", fallas.length === 0, fallas.join("; "));
}
{
  // vercel.json: las rutas públicas no se guardan en caché y no mandan ni el dominio como Referer (Central, 13-dic); los otros cuatro, iguales
  const fallas = [];
  if (alLeerVercel) fallas.push(alLeerVercel);
  else {
    const regla = (vercel.headers || []).find(r => r && r.source === "/(autoriza|foto|publico)/(.*)" && !r.has && !r.missing);
    const h = {}; for (const x of regla?.headers || []) h[String(x.key).toLowerCase()] = x.value;
    if (!regla) fallas.push("no hay regla para /(autoriza|foto|publico)/(.*)");
    else {
      if (h["cache-control"] !== "no-store") fallas.push(`cache-control «${h["cache-control"] || "(nada)"}»`);
      if (h["referrer-policy"] !== "no-referrer") fallas.push(`referrer-policy «${h["referrer-policy"] || "(nada)"}»`);
      const otras = Object.keys(h).filter(k => !["cache-control", "referrer-policy"].includes(k));
      if (otras.length) fallas.push(`además cambia: ${otras.join(", ")}`);
      const re = new RegExp("^" + regla.source.replace(/\(\.\*\)/g, ".*") + "$");
      for (const r of ["/autoriza/", "/foto/", "/publico/autoriza.js"]) if (!re.test(r)) fallas.push(`${r} no la recibe`);
      for (const r of ["/", "/assets/x.js", "/autorizacion"]) if (re.test(r)) fallas.push(`${r} también la recibe`);
    }
  }
  ok("mw-16-las-rutas-publicas-sin-cache-y-sin-referer", fallas.length === 0, fallas.join("; "));
}
{
  // las páginas, desde el código: sólo piden lo suyo y el logo, y todo eso pasa sin la contraseña (lo compilado lo revisa la tanda publico)
  const fallas = [];
  for (const f of ["public/autoriza/index.html", "public/foto/index.html"]) {
    const ruta = path.join(RAIZ_MW, f);
    if (!fs.existsSync(ruta)) { fallas.push(`no existe ${f}`); continue; }
    const t = fs.readFileSync(ruta, "utf8");
    for (const m of t.matchAll(/(?:src|href)="([^"]+)"/g)) {
      if (!/^\/(publico\/[A-Za-z0-9_.-]+|sygma-logo\.png)$/.test(m[1])) fallas.push(`${f} pide ${m[1]}`);
      else if (m[1].startsWith("/publico/") && m[1] !== "/publico/config.js" && !fs.existsSync(path.join(RAIZ_MW, "public", m[1]))) fallas.push(`${f} pide ${m[1]}, que no existe`);
      else if (m[1] !== "/sygma-logo.png" && !esRutaPublicaDe(m[1])) fallas.push(`${f} pide ${m[1]}, que el middleware no deja pasar`);
    }
  }
  ok("mw-17-las-paginas-publicas-solo-piden-lo-que-pasa-sin-contrasena", fallas.length === 0, fallas.join("; "));
}
{
  // la función pública vive en supabase/: un cambio sólo ahí también es código (el candado lo prueba y no lo deja sin commit)
  const g = fs.readFileSync(path.join(RAIZ_MW, ".githooks", "pre-push"), "utf8");
  const enLaLista = /\*supabase\/\*/.test(g), enCarpetas = /CARPETAS="[^"]*\bsupabase\b/.test(g);
  ok("mw-18-el-candado-prueba-un-cambio-en-la-funcion-publica", enLaLista && enCarpetas, `en la lista de código ${enLaLista} · en las carpetas sin commit ${enCarpetas}`);
}

for (const r of res) console.log(r);
const fallan = res.filter(r => r.startsWith("FALLA")).length;
console.log(`\nmiddleware: ${res.length - fallan} pasan, ${fallan} fallan`);
process.exitCode = fallan ? 1 : 0;
