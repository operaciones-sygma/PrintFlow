// La revisión rápida en producción después de subir (la regla del CLAUDE.md global: «una revisión rápida en producción sin escribir»). Sólo GET y HEAD, y
// un navegador que abre la pantalla de entrar dentro de un marco: no entra a la app ni escribe nada. Revisa lo que las pruebas de la PC no pueden, lo que
// contesta Vercel de verdad (v10.84.200, como scripts/revisar-produccion.mjs de Central):
//   1. sin la contraseña de sitio, la página la pide (401, «SYGMA PrintFlow»), y el JS también: la app entera va en él (middleware.js, v10.84.162);
//   2. con ella abre PrintFlow, y cada JS baja;
//   3. el logo de las hojas y el CSS abren sin ella (el navegador los pide sin ella);
//   4. los encabezados de seguridad (vercel.json, v10.84.200; los de tests/encabezados.mjs) en todo lo que contesta: el 401, la página, cada JS, el CSS,
//      el logo, lo que no existe, un HEAD y la página con algo después del «?»;
//   5. cada archivo llega con su tipo: con nosniff el navegador ya no adivina, y un JS que llegara como texto no correría;
//   6. con un navegador de verdad, otra página no puede meter PrintFlow en un marco (X-Frame-Options: DENY);
//   7. v10.84.204 — las páginas públicas (/autoriza/, /foto/ y lo suyo en /publico/) abren SIN la contraseña, sin caché y sin Referer, y no traen nada de la
//      app; config.js apunta a la función pública, que deja llamar sólo a la página de producción y rechaza sin llegar a la base una petición sin acción,
//      una decisión que no es ninguna, otro método y lo que pesa de más (esto último sin quedarse esperando: el arreglo del 13-dic). Nada de esto escribe.
// Uso: node scripts/revisar-produccion.mjs [https://produccion.sygma.mx …] [--sin-navegador]
//      sin dirección, los dos dominios (la planta entra por print-flow-eosin.vercel.app); --sin-navegador se salta el 6
// La contraseña de sitio sale de donde la leen los recorridos (tests/recorrido/sitio.mjs: credencial-sitio.json o SITIO_CREDENCIAL) y nunca se imprime.
import http from "node:http";
import { chromium } from "playwright";
import { contextoDeSitio } from "../tests/recorrido/sitio.mjs";
import { faltan } from "../tests/encabezados.mjs";

const args = process.argv.slice(2);
const DOMINIOS = args.filter(a => /^https?:\/\//.test(a)).map(a => a.replace(/\/+$/, ""));
if (!DOMINIOS.length) DOMINIOS.push("https://produccion.sygma.mx", "https://print-flow-eosin.vercel.app");
const conNavegador = !args.includes("--sin-navegador");

const resultados = [];
const ok = (cond, texto, detalle = "") => { resultados.push(`${cond ? "✅" : "❌"} ${texto}${cond || !detalle ? "" : "  · " + detalle}`); return cond; };
const TIPOS = { js: /javascript/i, css: /^text\/css/i, png: /^image\/png/i, html: /^text\/html/i };
// la función pública con tope de espera: si se queda callada, la revisión lo dice y sigue (13-dic: el 413 sin leer el cuerpo se quedaba colgado)
const aLaFuncion = (url, init, seg = 30) => fetch(url, { ...init, signal: AbortSignal.timeout(seg * 1000) })
  .catch(e => ({ status: 0, error: e.name === "TimeoutError" ? `se quedó esperando ${seg} s` : e.message, headers: new Headers(), json: async () => null }));
let funcionRevisada = false, telegramRevisado = false;

for (const base of DOMINIOS) {
  resultados.push("", base);
  try {
    const { httpCredentials: c } = contextoDeSitio(base);
    const auth = "Basic " + Buffer.from(`${c.username}:${c.password}`).toString("base64");
    const pedir = async (ruta, conClave, metodo = "GET") => {
      const r = await fetch(base + ruta, { method: metodo, redirect: "manual", headers: conClave ? { authorization: auth } : {} });
      const cuerpo = metodo === "HEAD" ? "" : await r.text().catch(() => "");
      return { status: r.status, h: r.headers, cuerpo };
    };
    const encabezados = (r, que) => { const f = faltan(k => r.h.get(k)); ok(!f.length, `${que}: los cinco encabezados`, f.join(", ")); };
    const tipo = (r, que, clase) => ok(TIPOS[clase].test(r.h.get("content-type") || ""), `${que}: llega como ${clase}`, `content-type «${r.h.get("content-type") || "(nada)"}»`);

    // 1. sin la contraseña, la pide (un 30x a vercel.com sería la protección de Vercel, no la de PrintFlow)
    const sin = await pedir("/", false);
    if (sin.status >= 300 && sin.status < 400) ok(false, "sin la contraseña, la página la pide", `contestó ${sin.status} hacia ${sin.h.get("location")}: la protección de Vercel, no la de PrintFlow`);
    else ok(sin.status === 401 && /SYGMA PrintFlow/.test(sin.h.get("www-authenticate") || ""), "sin la contraseña, la página la pide (401, «SYGMA PrintFlow»)",
      sin.status === 503 ? "503: faltan BASIC_AUTH_USER / BASIC_AUTH_PASSWORD en Vercel" : `contestó ${sin.status} ${sin.h.get("www-authenticate") || ""}`);
    encabezados(sin, "el 401 de la contraseña");

    // 2. con ella abre PrintFlow
    const con = await pedir("/", true);
    ok(con.status === 200 && /<title>PrintFlow/.test(con.cuerpo), "con la contraseña abre PrintFlow", `contestó ${con.status}`);
    encabezados(con, "la página"); tipo(con, "la página", "html");

    // los JS de la página y los pedazos que carga el principal (como el del plano), cada uno con su tipo y sus encabezados
    const js = [...new Set([...con.cuerpo.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map(m => m[1]))];
    const css = [...new Set([...con.cuerpo.matchAll(/href="(\/assets\/[^"]+\.css)"/g)].map(m => m[1]))];
    ok(js.length > 0 && css.length > 0, "la página trae su JS y su CSS", `JS ${js.length}, CSS ${css.length}`);
    if (js.length) {
      const sinJs = await pedir(js[0], false);
      ok(sinJs.status === 401, `sin la contraseña, el JS (${js[0]}) también la pide`, `contestó ${sinJs.status}`);
      encabezados(sinJs, "el 401 del JS");
      const principal = await pedir(js[0], true);
      for (const m of new Set([...principal.cuerpo.matchAll(/assets\/([A-Za-z0-9_.-]+\.js)/g)].map(m => "/assets/" + m[1]))) if (!js.includes(m)) js.push(m);
    }
    let codigo = "";
    for (const ruta of js) {
      const r = await pedir(ruta, true);
      if (!ok(r.status === 200, `con la contraseña, ${ruta} baja`, `contestó ${r.status}`)) continue;
      tipo(r, ruta, "js"); encabezados(r, ruta); codigo += r.cuerpo + "\n";
    }
    // v10.84.221 — la llave con la que la app publicada entra a Supabase: la nueva, y ninguna vieja (un JWT «anon»), que deja de servir a fin de 2026. No se enseña ninguna
    const viejas = [...codigo.matchAll(/eyJ[\w-]{10,}\.(eyJ[\w-]{10,})\.[\w-]{10,}/g)].map(m => { try { return JSON.parse(Buffer.from(m[1], "base64url")).role; } catch { return null; } }).filter(Boolean);
    ok(/sb_publishable_[\w-]{20,}/.test(codigo) && viejas.length === 0, "la app publicada entra con la llave nueva de Supabase y no lleva ninguna vieja", viejas.length ? "todavía lleva la vieja (" + [...new Set(viejas)].join(", ") + ")" : "no trae la nueva");

    // 3. lo que abre sin la contraseña: el CSS y el logo de las hojas (las hojas impresas lo cargan desde una ventana en blanco)
    for (const [ruta, clase] of [...css.map(x => [x, "css"]), ["/sygma-logo.png", "png"]]) {
      const r = await pedir(ruta, false);
      if (!ok(r.status === 200, `${ruta} abre sin la contraseña`, `contestó ${r.status}`)) continue;
      tipo(r, ruta, clase); encabezados(r, ruta);
    }

    // 4. también lo que no existe, un HEAD y la página con algo después del «?»
    const noHay = await pedir("/esto-no-existe-revision.txt", true);
    ok(noHay.status === 404, "lo que no existe contesta 404", `contestó ${noHay.status}`);
    encabezados(noHay, "el 404");
    const cabeza = await pedir("/", true, "HEAD");
    ok(cabeza.status === 200, "un HEAD de la página contesta 200", `contestó ${cabeza.status}`);
    encabezados(cabeza, "el HEAD");
    const conPregunta = await pedir("/?orden=P-0001&vista=todas", true);
    ok(conPregunta.status === 200, "la página con algo después del «?» abre", `contestó ${conPregunta.status}`);
    encabezados(conPregunta, "la página con «?»");

    // 7. v10.84.204 — las páginas públicas: abren SIN la contraseña de sitio (middleware.js), con los encabezados de siempre salvo Referrer-Policy, que es
    //   «no-referrer», y sin caché (vercel.json); no traen nada de la app. La función pública: el permiso del navegador (OPTIONS) sólo para la página de
    //   producción, y una petición sin acción contesta «invalido» sin llegar a la base (nada de esto escribe: ni un intento fallido)
    for (const [ruta, clase] of [["/autoriza/", "html"], ["/foto/", "html"], ["/publico/comun.js", "js"], ["/publico/autoriza.js", "js"], ["/publico/foto.js", "js"],
      ["/publico/config.js", "js"], ["/publico/publico.css", "css"], ["/publico/privacidad.html", "html"]]) {
      const r = await pedir(ruta, false);
      if (!ok(r.status === 200, `${ruta} abre sin la contraseña`, `contestó ${r.status}`)) continue;
      tipo(r, ruta, clase);
      const f = faltan(k => r.h.get(k)).filter(m => !m.startsWith("referrer-policy"));
      ok(!f.length && r.h.get("referrer-policy") === "no-referrer", `${ruta}: los encabezados, con Referrer-Policy no-referrer`, [...f, "referrer-policy «" + (r.h.get("referrer-policy") || "(nada)") + "»"].join(", "));
      ok(/no-store/.test(r.h.get("cache-control") || ""), `${ruta}: sin caché`, `cache-control «${r.h.get("cache-control") || "(nada)"}»`);
    }
    const pagina = await pedir("/autoriza/", false);
    ok(/Autorización de prueba/.test(pagina.cuerpo) && !/\/assets\//.test(pagina.cuerpo), "/autoriza/ es la página del cliente, sin nada de la app", pagina.cuerpo.slice(0, 120));
    const parecida = await pedir("/autorizacion", false);
    ok(parecida.status === 401, "una dirección que se parece (/autorizacion) sigue pidiendo la contraseña", `contestó ${parecida.status}`);
    const cfg = await pedir("/publico/config.js", false), fn = (/PF_FUNCION = "([^"]+)"/.exec(cfg.cuerpo) || [])[1] || "";
    if (ok(/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/evidencia-publica$/.test(fn), "config.js apunta a la función pública", fn || cfg.cuerpo.slice(0, 120))) {
      const pre = await aLaFuncion(fn, { method: "OPTIONS", headers: { origin: "https://produccion.sygma.mx", "access-control-request-method": "POST", "access-control-request-headers": "content-type" } });
      ok(pre.status === 204 && pre.headers.get("access-control-allow-origin") === "https://produccion.sygma.mx", "la función deja llamar a la página de producción", pre.error || `${pre.status} «${pre.headers.get("access-control-allow-origin") || "(nada)"}»`);
      const otra = await aLaFuncion(fn, { method: "OPTIONS", headers: { origin: "https://otro-sitio.example", "access-control-request-method": "POST" } });
      ok(!otra.error && !otra.headers.get("access-control-allow-origin"), "y no a otra página", otra.error || `«${otra.headers.get("access-control-allow-origin")}»`);
      const sinAccion = await aLaFuncion(fn, { method: "POST", headers: { "content-type": "application/json", origin: "https://produccion.sygma.mx" }, body: "{}" });
      const j = await sinAccion.json().catch(() => null);
      ok(sinAccion.status === 400 && j?.estado === "invalido", "una petición sin acción contesta «invalido» (no llega a la base)", sinAccion.error || `${sinAccion.status} ${JSON.stringify(j)}`);
      // lo que se rechaza antes de llegar a la base, una vez (no por dominio: es la misma función). 13-dic: con un cuerpo de más la función contestaba el 413
      // sin leerlo y la plataforma nunca entregaba la respuesta (curl esperó 45 s); la foto de más dejaría el celular «subiendo».
      if (!funcionRevisada) {
        funcionRevisada = true;
        const grande = await aLaFuncion(fn, { method: "POST", headers: { "content-type": "application/json", origin: "https://produccion.sygma.mx" }, body: JSON.stringify({ accion: "decidir", relleno: "x".repeat(700 * 1024) }) });
        ok(grande.status === 413, "la función: un cuerpo de más de 600 KB contesta 413, no se queda esperando", grande.error || `contestó ${grande.status}`);
        const fd = new FormData(); fd.append("c", "x".repeat(32)); fd.append("archivo", new Blob([new Uint8Array(8 * 1024 * 1024 + 200 * 1024)], { type: "image/jpeg" }), "foto.jpg");
        const foto = await aLaFuncion(fn, { method: "POST", headers: { origin: "https://produccion.sygma.mx" }, body: fd }, 90);
        const jf = await foto.json().catch(() => null);
        ok(foto.status === 413 && jf?.mensaje === "La foto pesa demasiado.", "la función: una foto de más de 8 MB dice «La foto pesa demasiado.»", foto.error || `${foto.status} ${JSON.stringify(jf)}`);
        const put = await aLaFuncion(fn, { method: "PUT", headers: { "content-type": "application/json", origin: "https://produccion.sygma.mx" }, body: JSON.stringify({ relleno: "x".repeat(100 * 1024) }) });
        ok(put.status === 405, "la función: otro método con cuerpo contesta 405", put.error || `contestó ${put.status}`);
        const quiza = await aLaFuncion(fn, { method: "POST", headers: { "content-type": "application/json", origin: "https://produccion.sygma.mx" }, body: JSON.stringify({ accion: "decidir", decision: "quiza" }) });
        const jq = await quiza.json().catch(() => null);
        ok(quiza.status === 400 && jq?.mensaje === "No sé qué decidiste.", "la función: decidir sin decisión dice qué falta, sin llegar a la base", quiza.error || `${quiza.status} ${JSON.stringify(jq)}`);
      }
    }

    // 8. v10.84.218 — la función que manda los avisos a Telegram: sin el secreto de la base contesta 401 y no hace nada (ni llega a la base), también con un
    //   cuerpo grande; y sólo acepta POST. Una vez: es la misma para los dos dominios
    if (!telegramRevisado && fn) {
      telegramRevisado = true;
      const tg = fn.replace(/evidencia-publica$/, "telegram-avisos");
      for (const [que, init, espera] of [["sin el secreto", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }, 401], ["sin el secreto y con 300 KB", { method: "POST", body: "x".repeat(300 * 1024) }, 401], ["un GET", {}, 405]]) {
        const r = await aLaFuncion(tg, init), j = await r.json().catch(() => null);
        ok(r.status === espera && ["no", "invalido"].includes(j?.estado), `la función de Telegram: ${que} contesta ${espera}`, r.error || `contestó ${r.status} ${JSON.stringify(j)}`);
      }
    }

    // 6. otra página no puede meter PrintFlow en un marco: un «otro sitio» en esta PC con PrintFlow en un <iframe>, con la contraseña de sitio puesta en el
    //   navegador (sin X-Frame-Options se veía la pantalla de entrar dentro del marco)
    if (conNavegador) {
      const otro = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        r.end(`<!doctype html><meta charset="utf-8"><title>otro sitio</title><p>otro sitio</p><iframe src="${base}/" style="width:900px;height:600px;border:0"></iframe>`); });
      await new Promise(r => otro.listen(0, "127.0.0.1", r));
      const nav = await chromium.launch();
      try {
        const ctx = await nav.newContext({ ...contextoDeSitio(base) });
        const p = await ctx.newPage();
        const negados = [];
        p.on("console", m => { if (/X-Frame-Options|Refused to display/i.test(m.text())) negados.push(m.text().slice(0, 140)); });
        await p.goto(`http://127.0.0.1:${otro.address().port}/`);
        const veredicto = async () => {
          if (negados.length) return "no la pintó";
          const f = p.frames().find(x => x !== p.mainFrame());
          if (!f) return "sin marco";
          if (/^chrome-error:/.test(f.url())) return "no la pintó";
          return (await f.$("input, button").catch(() => null)) ? "la pintó" : "cargando";
        };
        let v = await veredicto();
        for (let i = 0; i < 80 && (v === "sin marco" || v === "cargando"); i++) { await p.waitForTimeout(250); v = await veredicto(); }
        ok(v === "no la pintó", "otra página no puede meter PrintFlow en un marco", `el marco: ${v}`);
      } finally {
        await nav.close();
        otro.closeAllConnections?.();
        await new Promise(r => otro.close(() => r()));
      }
    }
  } catch (e) {
    ok(false, "se pudo revisar " + base, String(e?.message || e).split("\n")[0]);
  }
}

console.log("Revisión de producción (sólo lectura)" + resultados.join("\n"));
const malas = resultados.filter(r => r.startsWith("❌")).length;
console.log(`\n${malas ? malas + " mal" : "todo bien"} (${resultados.filter(r => /^[✅❌]/.test(r)).length} revisiones)`);
// (después de fetch, en Windows Node sale con 9 si se usa process.exit: se deja salir solo)
process.exitCode = malas ? 1 : 0;
