// Tratar de ROMPER LA SESIÓN de PrintFlow: entrar, abrir con la sesión guardada, «Salir», y la sesión que se cierra sola. Cada caso
// afirma lo que DEBERÍA vivir la persona (Karla entra en la mañana; una estación de producción comparte cuenta con otras; otra pestaña
// sale; Auth ya no renueva la sesión; se cae la red): una FALLA es un bug.
//
// La app es la REAL: se compila aquí mismo (el src/ de hoy) contra una Supabase de mentira (https://simulada.supabase.co), y Auth y la
// base se simulan en el navegador (page.route), contestando como contestan de verdad (auth-js 2.106: «session_not_found» es
// AuthSessionMissingError; una renovación rechazada borra la sesión y avisa SIGNED_OUT; un corte de red al renovar NO). Nada sale a
// producción, ni por accidente: antes de empezar se revisa que el compilado no traiga la base real.
// Lo que trae de CobranzaFlow (v3.7.999f y v3.7.999o, y lo que su sesión aprendió): toda salida es sólo de aquí (scope=local; un
// signOut() a secas es GLOBAL y tumba esa cuenta en todas las estaciones y apps); la sesión que se cierra sin «Salir» lleva a entrar
// diciendo por qué; la que se cierra MIENTRAS se entra no deja la app abierta como anónima; y la prueba nunca da la entrada por
// hecha con un tiempo fijo: espera la señal (la app abierta, o la pantalla de entrar sin «Verificando…»).
// Uso: node tests/romper/sesion.mjs [dir-capturas]   (lo corre scripts/probar.mjs)   ·   SOLO=<regex> corre sólo esos casos
//   SESION_PARTE=1 hasta ses-119, 2 desde ses-120, 3 desde ses-200 (v10.84.173 y v10.84.189: ya no cabía en los 12 minutos de una tanda; cada parte compila aparte y en su puerto),
//   4 desde ses-300 (v10.84.190, la cuenta: una sola cuenta nombre@sygma.mx), 5 desde ses-400 (v10.84.193, salir de Diseño pregunta cómo autorizó el cliente),
//   6 desde ses-500 (v10.84.197, «Pon tu contraseña nueva»: los casos de las cinco apps, tests/romper/contrasena-casos.mjs);
//   7 desde ses-600 (v10.84.203, la evidencia de cada autorización del cliente: su depósito, «Firmó la prueba en papel», «Enviar Prueba al Cliente»);
//   8 desde ses-700 (v10.84.204, el enlace del cliente y las fotos con el celular: «Mandar enlace al cliente», la ventana que viene llena, «Con el celular»);
//   9 desde ses-800 (v10.84.209, las facturas sin orden que juntas dan el total: «Ligar F-386 y F-420» y «Facturar por partes» que llega llena);
//   sin SESION_PARTE, todos
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { casosDeContrasena, nuevoServidor, instalar } from "./contrasena-casos.mjs";   // v10.84.197 — los mismos casos en las cinco apps
import { faltan } from "../encabezados.mjs";   // v10.84.200 — los encabezados de seguridad que se piden (ses-540 y ses-541)
import { encabezadosDeVercel } from "../../scripts/encabezados-vercel.mjs";   // v10.84.200 — y el servidor de la app los manda, como Vercel
import { SIMULADA, ANON, carpetaLista, compilarSesion } from "../sesion-compilada.mjs";   // v10.84.212 — la app compilada una vez para las 9 partes

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = process.argv[2] || path.join(RAIZ, "tests", "salida", "sesion");
const PARTE = process.env.SESION_PARTE || "";
const DIST = path.join(RAIZ, "tests", "salida", "sesion-dist" + (PARTE === "2" || PARTE === "3" || PARTE === "4" || PARTE === "5" || PARTE === "6" || PARTE === "7" || PARTE === "8" || PARTE === "9" ? "-" + PARTE : ""));
fs.mkdirSync(OUT, { recursive: true });
// (SIMULADA y ANON vienen de tests/sesion-compilada.mjs: la misma base simulada para la compilación compartida y para esta tanda)
// v10.84.203 — lo que contesta el depósito al bajar una imagen firmada (un PNG de 1×1)
const PNG_1x1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
// v10.84.203 — la parte del archivo de un multipart/form-data (la de «cacheControl» no trae nombre ni tipo); sin multipart, el cuerpo tal cual
function parteDelArchivo(buf, tipo) {
  const m = /boundary=([^;]+)/.exec(tipo || "");
  if (!buf || !m) return { bytes: buf, tipo };
  const sep = Buffer.from("--" + m[1].trim()); let i = buf.indexOf(sep);
  while (i >= 0) {
    const j = buf.indexOf(sep, i + sep.length); if (j < 0) break;
    const parte = buf.slice(i + sep.length + 2, j - 2), k = parte.indexOf("\r\n\r\n");
    if (k >= 0) { const cab = parte.slice(0, k).toString("utf8"), ct = (/Content-Type:\s*([^\r\n]+)/i.exec(cab) || [])[1];
      if (ct || /filename=/i.test(cab)) return { bytes: parte.slice(k + 4), tipo: (ct || "application/octet-stream").trim() }; }
    i = j;
  }
  return { bytes: buf, tipo };
}
// Vite deja ganar a las variables del proceso sobre .env.local: el compilado habla con la simulada, no con producción.
process.env.VITE_SUPABASE_URL = SIMULADA;
process.env.VITE_SUPABASE_ANON_KEY = ANON;

const res = [];
const ok = (n, c, x = "") => res.push((c ? "PASA  " : "FALLA ") + n + (x ? "  · " + x : ""));
const fin = () => { for (const r of res) console.log(r); };

// ── la app de hoy contra la simulada, y servirla ──
// v10.84.212 — la que compiló probar.mjs UNA vez para las 9 partes (SESION_DIST_COMUN), si está lista (completa y de hoy: tests/sesion-compilada.mjs);
//   si no (corrida sola, o la carpeta a medias o de otra versión), la suya, como antes. Antes cada parte compilaba la suya, las nueve a la vez al empezar
//   el candado, y ses-123, ses-312 y ses-189 se quedaron «cargando».
const { preview } = await import("vite");
const COMUN = process.env.SESION_DIST_COMUN || "";
const SERVIDA = COMUN && carpetaLista(COMUN, RAIZ) ? COMUN : DIST;
if (SERVIDA === DIST) {
  if (COMUN) console.log("sesion: la compilación compartida no está lista (a medias o de otra versión): compilo la mía");
  try { await compilarSesion(RAIZ, DIST); }
  catch (e) { ok("ses-00-compila", false, String(e.message).split("\n")[0]); fin(); process.exit(0); }
} else console.log("sesion: uso la compilación compartida (" + path.relative(RAIZ, COMUN) + ")");
{
  const dir = path.join(SERVIDA, "assets");
  const js = fs.readdirSync(dir).filter(f => f.endsWith(".js")).map(f => fs.readFileSync(path.join(dir, f), "utf8")).join("\n");
  if (js.includes("uvhardaeooaxjrrgdjwa") || !js.includes("simulada.supabase.co")) {
    ok("ses-00-sin-produccion", false, "el compilado trae la base de producción o no trae la simulada: no se corre nada");
    fin(); process.exit(0);
  }
}
// (16-oct, la auditoría del candado: era el 5190, el del banco de «plan»; de a 6 tandas corrieron juntas y «plan» no pudo servir su banco. Ahora un
//   puerto fuera de los de los bancos, 5183-5199; can-g10 lo vigila)
const servidor = await preview({ root: RAIZ, logLevel: "error", build: { outDir: SERVIDA }, preview: { host: "127.0.0.1", headers: encabezadosDeVercel(RAIZ), ...(PARTE === "9" ? { port: 5478 } : PARTE === "8" ? { port: 5477 } : PARTE === "7" ? { port: 5476 } : PARTE === "6" ? { port: 5475 } : PARTE === "5" ? { port: 5474 } : PARTE === "4" ? { port: 5473 } : PARTE === "3" ? { port: 5472 } : PARTE === "2" ? { port: 5471 } : { port: 5470 }), strictPort: false } });
const BASE = String(servidor.resolvedUrls?.local?.[0] || "http://127.0.0.1:5470/").replace(/\/$/, "");
const ORIGEN = new URL(BASE).origin;

// ── Auth y la base, simulados ──
const USUARIOS = () => ({
  karla: { uid: "00000000-0000-4000-8000-00000000000a", pass: "buena", role: "karla", display_name: "Karla" },
  gerardo: { uid: "00000000-0000-4000-8000-00000000000b", pass: "buena", role: "produccion", display_name: "Gerardo" },
  bodega: { uid: "00000000-0000-4000-8000-00000000000c", pass: "buena", role: "almacen", display_name: "Bodega" },
  lupita: { uid: "00000000-0000-4000-8000-00000000000d", pass: "buena", role: "secretaria", display_name: "Lupita" },
  german: { uid: "00000000-0000-4000-8000-00000000000e", pass: "buena", role: "german", display_name: "Germán" },
  noemi: { uid: "00000000-0000-4000-8000-00000000000f", pass: "buena", role: "preprensa", display_name: "Noemí" },
  genaro: { uid: "00000000-0000-4000-8000-000000000010", pass: "buena", role: "vendedor", display_name: "Genaro" },
  marcelo: { uid: "00000000-0000-4000-8000-000000000011", pass: "buena", role: "admin", display_name: "Marcelo" },
});
function simulada() {
  return {
    usuarios: USUARIOS(), porSid: new Map(), porRt: new Map(), cuenta: 0,
    salidas: [], peticiones: [], raras: [],
    fallidas: [], consolaErr: [], enCurso: new Map(),   // v10.84.213 — lo que no bajó, lo que dijo la consola y lo que la simulada no ha contestado (queHabia)
    correos: [],       // v10.84.190 — lo que le llegó a Auth, tal cual, en cada entrada
    comoPidioPerfil: [],   // v10.84.190 — con qué función se pidió el perfil, en orden
    entradas: 0, renovaciones: 0, preguntasAuth: 0, perfiles: 0,
    // perillas: cómo contesta cada cosa
    entrar: "ok",      // ok | red                         (POST /auth/v1/token?grant_type=password)
    renovar: "ok",     // ok | rechaza | red               (POST /auth/v1/token?grant_type=refresh_token)
    usuario: "ok",     // ok | red                         (GET /auth/v1/user; una sesión muerta contesta session_not_found)
    perfil: "ok",      // ok | red | falla                 (get_user_session)
    salir: "ok",       // ok | red                         (POST /auth/v1/logout: con «red», la salida se anota y no llega)
    alPedirPerfil: null,   // async (page) => {}: corre ANTES de contestar get_user_session (para cerrar la sesión a media entrada)
    filas: {},         // v10.84.93 — { tabla: [filas] | "falla" }: lo que contesta la base al leer esa tabla (por omisión, nada)
    rpcFalla: null,    // v10.84.94 — el nombre de una RPC que contesta 500 (la base que falla al escribir)
    rpcFallaMensaje: null, // v10.84.207 — con él, esa RPC rechaza como una regla de la base (400, P0001) con ese mensaje, tal cual (muchos traen su punto)
    retraso: {},       // v10.84.95 — { tabla: ms }: la base tarda en contestar esa tabla (la primera lectura lenta)
    rpcRespuestas: {}, // v10.84.96 — { rpc: valor }: lo que contesta esa RPC (por omisión, null)
    relacionFalla: false, // v10.84.179 — leer lo de UNA orden contesta 500 (la orden terminada, al abrir su detalle)
    escrituraFalla: null, // v10.84.150 — una tabla cuyas escrituras (PATCH, POST) contestan 503: la base que no guarda
    ordenesSeMueven: false, // v10.84.172 — un PATCH a una orden contesta su id (sin esto, vacío: «cambió de etapa en otra sesión»)
    validar: null,     // v10.84.175 — { hechas: Set }: como la base de verdad, recuerda lo validado: el UPDATE que lleva su condición y ya estaba no toca nada (contesta [] sin error)
    contesta: {},      // v10.84.194 — { tabla: (método, cuerpo, url) => filas }: lo que contesta un POST o un PATCH a esa tabla (por omisión, [])
    retrasoEscritura: {}, // v10.84.195 — { tabla: ms }: un POST o un PATCH a esa tabla tarda en contestar (lo que se aprieta otra vez mientras guarda)
    paginaFalla: null, // v10.84.215 — { tabla, desde }: leer esa tabla desde ese renglón (la segunda página, con desde 1000) contesta 500
    // v10.84.203 — el depósito de archivos (Storage), como contesta de verdad: lo que se subió (ruta, tipo, bytes, x-upsert), lo que ya existe (el mismo
    //   archivo otra vez contesta 400 con statusCode «409», como Supabase) y la red que se cae al subir («red»: siempre; «una»: sólo la primera vez)
    almacen: [], objetos: new Set(), subirFalla: null,
  };
}
const b64u = o => Buffer.from(JSON.stringify(o)).toString("base64url");
// v10.84.190 — una cuenta puede traer su propio correo (`email`: lupita@sygma.mx) y un usuario de PrintFlow que no se parece (`username`: secretaria); sin `email`, la de
//   siempre (nombre@padillahnos.local). `metaUsername` es lo que trae app_metadata.username (las de @sygma.mx no traen nada, como en producción).
const correoDe = (clave, u) => u.email || clave + "@padillahnos.local";
const metaDe = (clave, u) => ({ provider: "email", providers: ["email"], ...(u.metaUsername ? { username: u.metaUsername } : u.email ? {} : { username: clave }) });
const usuarioAuth = (username, u) => ({ id: u.uid, aud: "authenticated", role: "authenticated", email: correoDe(username, u),
  app_metadata: metaDe(username, u), user_metadata: {}, identities: [], is_anonymous: false,
  created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" });
function sesionNueva(s, username, sid) {
  const u = s.usuarios[username];
  if (!sid) { sid = "sid-" + (++s.cuenta); s.porSid.set(sid, { username, viva: true }); }
  const ahora = Math.floor(Date.now() / 1000), exp = ahora + 3600, rt = "rt-" + sid + "-" + (++s.cuenta);
  s.porRt.set(rt, sid);
  const at = b64u({ alg: "HS256", typ: "JWT" }) + "." + b64u({ aud: "authenticated", exp, iat: ahora, sub: u.uid, email: correoDe(username, u),
    role: "authenticated", session_id: sid, aal: "aal1", is_anonymous: false, app_metadata: metaDe(username, u),
    user_metadata: {} }) + ".firma-simulada";
  return { access_token: at, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: rt, user: usuarioAuth(username, u) };
}
// como un logout global desde otra app u otro equipo: las sesiones de esa cuenta mueren en el servidor (el JWT sigue firmado)
const cerrarSesionesDe = (s, username) => { for (const v of s.porSid.values()) if (v.username === username) v.viva = false; };
const sidDe = tok => { try { return JSON.parse(Buffer.from(tok.split(".")[1], "base64url").toString()).session_id || null; } catch { return null; } };
const subDe = tok => { try { return JSON.parse(Buffer.from(tok.split(".")[1], "base64url").toString()).sub || null; } catch { return null; } };   // el auth.uid() de la base

async function rutear(ctx, s) {
  // v10.84.213 — para decir qué había si la app no enseña la pantalla de entrar (la «cargando» de ses-123, ses-312, ses-189 y ses-503, que cayeron sin
  //   decirlo): lo de la app o de la simulada que no bajó, los errores de la consola (fuera de las fuentes, que se cortan a propósito) y lo que la app
  //   le pidió a la simulada y todavía no tiene respuesta
  const corta = u => { try { const x = new URL(u); return (x.origin === ORIGEN ? "" : "simulada:") + x.pathname.replace(/^.*\/assets\//, "assets/").replace("/rest/v1/", "").replace("/auth/v1/", "auth/"); } catch { return String(u).slice(0, 60); } };
  ctx.on("request", r => { if (r.url().startsWith(SIMULADA)) s.enCurso.set(r, r.method() + " " + corta(r.url()) + " @" + Date.now()); });
  ctx.on("requestfinished", r => { s.enCurso.delete(r); });
  ctx.on("requestfailed", r => { s.enCurso.delete(r); const u = r.url(); if (u.startsWith(ORIGEN) || u.startsWith(SIMULADA)) s.fallidas.push(corta(u) + " " + (r.failure()?.errorText || "?") + " @" + Date.now()); });
  ctx.on("console", m => { if (m.type() === "error" && !/fonts\.(googleapis|gstatic)\.com/.test(m.text() + " " + (m.location()?.url || ""))) s.consolaErr.push(m.text().replace(/\s+/g, " ").slice(0, 140)); });
  await ctx.routeWebSocket(/\/realtime\//, ws => ws.close());   // sin tiempo real: la app usa su respaldo (recarga cada 20 s)
  await ctx.route("**/*", async route => {
    const req = route.request();
    let url; try { url = new URL(req.url()); } catch { return route.abort(); }
    if (url.origin === ORIGEN) return route.continue();
    if (url.origin !== SIMULADA) return route.abort();   // fuentes y cualquier otra cosa: fuera (y nada a producción)
    const m = req.method(), ruta = url.pathname, h = req.headers();
    const cors = { "access-control-allow-origin": "*", "access-control-expose-headers": "*" };
    if (m === "OPTIONS") return route.fulfill({ status: 204, headers: { ...cors, "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,HEAD,OPTIONS",
      "access-control-allow-headers": h["access-control-request-headers"] || "*", "access-control-max-age": "600" } });
    const J = (status, obj, extra = {}) => route.fulfill({ status, headers: { ...cors, "content-type": "application/json",
      "x-supabase-api-version": "2024-01-01", ...extra }, body: obj === undefined ? "" : JSON.stringify(obj) });
    const tok = String(h["authorization"] || "").replace(/^Bearer\s+/i, "");
    const quien = !tok ? "sin" : tok === ANON ? "anon" : "usuario";
    const sid = quien === "usuario" ? sidDe(tok) : null;
    const viva = !!(sid && s.porSid.get(sid)?.viva);
    let cuerpo = {}; try { cuerpo = req.postDataJSON() || {}; } catch { cuerpo = {}; }

    if (ruta === "/auth/v1/token") {
      const gt = url.searchParams.get("grant_type");
      if (gt === "password") {
        s.entradas++;
        s.correos.push(cuerpo.email);
        if (s.retrasoAuth) await new Promise(r => setTimeout(r, s.retrasoAuth));   // v10.84.191 — Auth lento: lo que se aprieta mientras tanto
        if (s.entrar === "red") return route.abort("internetdisconnected");
        if (s.entrar === "muchos") return J(429, { code: "over_request_rate_limit", error_code: "over_request_rate_limit", msg: "Request rate limit reached" });
        // v10.84.190 — como Auth: la cuenta se busca por su correo completo, sin mayúsculas y sin recortar nada (antes, lo de antes de la @ en cualquier dominio).
        const correo = String(cuerpo.email || "").toLowerCase();
        const username = Object.keys(s.usuarios).find(k => correoDe(k, s.usuarios[k]) === correo), u = username && s.usuarios[username];
        if (!u || u.pass !== cuerpo.password) return J(400, { code: "invalid_credentials", error_code: "invalid_credentials", msg: "Invalid login credentials" });
        return J(200, sesionNueva(s, username));
      }
      if (gt === "refresh_token") {
        s.renovaciones++;
        if (s.renovar === "red") return route.abort("internetdisconnected");
        const sidR = s.porRt.get(cuerpo.refresh_token), ses = sidR && s.porSid.get(sidR);
        if (s.renovar === "rechaza" || !ses || !ses.viva)
          return J(400, { code: "refresh_token_not_found", error_code: "refresh_token_not_found", msg: "Invalid Refresh Token: Refresh Token Not Found" });
        return J(200, sesionNueva(s, ses.username, sidR));
      }
    }
    if (ruta === "/auth/v1/user") {
      s.preguntasAuth++;
      if (s.usuario === "red") return route.abort("internetdisconnected");
      if (!viva) return J(403, { code: "session_not_found", error_code: "session_not_found", msg: "Session from session_id claim in JWT does not exist" });
      const username = s.porSid.get(sid).username;
      return J(200, usuarioAuth(username, s.usuarios[username]));
    }
    if (ruta === "/auth/v1/logout") {
      const scope = url.searchParams.get("scope") || "(sin scope: global)";
      s.salidas.push(scope);
      if (s.salir === "red") return route.abort("internetdisconnected");
      const ses = sid && s.porSid.get(sid);
      if (ses) {
        if (scope === "local") ses.viva = false;
        else if (scope === "others") { for (const v of s.porSid.values()) if (v.username === ses.username && v !== ses) v.viva = false; }
        else cerrarSesionesDe(s, ses.username);
      }
      return route.fulfill({ status: 204, headers: cors, body: "" });
    }
    if (ruta.startsWith("/rest/v1/")) {
      s.peticiones.push({ t: Date.now(), m, ruta, quien, viva, cuerpo, orderId: url.searchParams.get("order_id"), qs: url.search });   // v10.84.172 — con su cuerpo: lo que se escribe en la bitácora y en los avisos
      if (esPerfil(ruta)) {
        s.perfiles++;
        s.comoPidioPerfil.push(ruta.slice("/rest/v1/rpc/".length));
        if (s.alPedirPerfil) { const f = s.alPedirPerfil; s.alPedirPerfil = null; await f(req.frame().page()); }
        if (s.perfil === "red") return route.abort("internetdisconnected");
        if (s.perfil === "falla") return J(503, { message: "upstream connect error (prueba)" });
        // v10.84.190 — la app subió antes que la base (PGRST202), y una respuesta sin nada
        if (s.perfil === "no-existe") return J(404, { code: "PGRST202", message: "Could not find the function public.get_my_session without parameters in the schema cache", details: null, hint: null });
        if (s.perfil === "nulo") return J(200, null);
        // v10.84.190 — las dos como en la base: get_user_session busca por el NOMBRE que le pasan (el usuario de PrintFlow, no la clave de la cuenta) y
        //   get_my_session por la CUENTA de la sesión (auth.uid()); como anónima, ésta no se puede ni llamar (REVOKE: la regla 5). `sinPerfil`: esa cuenta no tiene renglón en public.users.
        if (ruta.endsWith("/get_my_session") && quien !== "usuario") return J(401, { code: "42501", message: "permission denied for function get_my_session", details: null, hint: null });
        const claves = Object.keys(s.usuarios);
        const clave = ruta.endsWith("/get_my_session")
          ? claves.find(k => s.usuarios[k].uid === subDe(tok))
          : claves.find(k => (s.usuarios[k].username || k) === cuerpo.p_username);
        const u = clave && s.usuarios[clave];
        if (!u || u.inactivo || u.sinPerfil) return J(200, []);
        return J(200, [{ username: u.username || clave, role: u.role, display_name: u.display_name, active: true }]);
      }
      // PostgREST sólo revisa la firma y el vencimiento del JWT: con una sesión muerta en Auth, las lecturas siguen pasando.
      // Como anónimo, nada (la app de verdad recibe «permission denied»).
      if (quien !== "usuario") return J(401, { code: "42501", message: "permission denied for table " + ruta.split("/").pop(), details: null, hint: null });
      if (s.escrituraFalla && m !== "GET" && m !== "HEAD" && ruta === "/rest/v1/" + s.escrituraFalla) return J(503, { message: "upstream connect error (prueba)" });
      if (m === "GET" || m === "HEAD") {
        const tabla = ruta.slice("/rest/v1/".length), pedida = url.searchParams.get("order_id");
        // v10.84.179 — lo relacionado de UNA orden, como PostgREST: sólo lo suyo
        const deUna = (RELACIONADAS.has(tabla) || tabla === "evidencias_autorizacion") && /^eq\./.test(pedida || "");   // v10.84.203 — y la evidencia de una orden
        if (deUna && s.relacionFalla && RELACIONADAS.has(tabla)) return J(500, { message: "falla de prueba al leer lo de una orden" });
        let filas = deUna && Array.isArray(s.filas[tabla]) ? s.filas[tabla].filter(f => f.order_id === pedida.slice(3)) : s.filas[tabla];
        if ((NUEVAS_204.has(tabla) || CON_FILTROS_215.has(tabla)) && Array.isArray(filas)) {   // v10.84.204 (y v10.84.215, el medidor del CTP)
          for (const [k, v] of url.searchParams) { if (["select", "order", "offset", "limit"].includes(k)) continue;
            if (v.startsWith("eq.")) filas = filas.filter(f => String(f[k]) === v.slice(3)); else if (v.startsWith("in.(")) { const q = v.slice(4, -1).split(",").map(x => x.replace(/^"|"$/g, "")); filas = filas.filter(f => q.includes(String(f[k]))); } else if (v.startsWith("gte.")) filas = filas.filter(f => String(f[k] ?? "") >= v.slice(4)); }
          const ord = url.searchParams.get("order");
          if (ord) { const [col, dir] = ord.split(",")[0].split("."); filas = filas.slice().sort((a, b) => (String(a[col] ?? "") < String(b[col] ?? "") ? -1 : String(a[col] ?? "") > String(b[col] ?? "") ? 1 : 0) * (dir === "desc" ? -1 : 1)); }
        }
        if (s.retraso[tabla]) await new Promise(r => setTimeout(r, s.retraso[tabla]));
        if (filas === "falla") return J(503, { message: "upstream connect error (prueba)" });
        if (!filas) return J(200, [], { "content-range": "*/0" });
        // por páginas, como PostgREST (la app pide de 1,000 en 1,000 hasta que una página llega vacía)
        // v10.84.215 — y como el PostgREST de esta Supabase, 1,000 renglones como MÁXIMO aunque se pidan más (la regla 11; medido el 7-oct, order_timeline
        //   «0-999/9053»): con `.limit(20000)` la simulada contestaba los 20,000 y ninguna prueba podía ver el medidor del CTP quedarse en 1,000
        const desde = Number(url.searchParams.get("offset") || 0), cuantas = Math.min(Number(url.searchParams.get("limit") || TOPE_POSTGREST), TOPE_POSTGREST);
        if (s.paginaFalla && s.paginaFalla.tabla === tabla && desde >= s.paginaFalla.desde) return J(500, { message: "falla de prueba al leer " + tabla + " desde el renglón " + desde });
        // v10.84.173 — y como PostgREST, sólo las columnas que la app pidió: con la fila entera, ninguna prueba podía ver una columna que la pantalla usa y la
        //   lectura no pide (`ligada`, desde v10.84.89). Con «*» o una relación, la fila tal cual.
        const sel = url.searchParams.get("select"), columnas = sel && /^\w+(,\w+)*$/.test(sel) ? sel.split(",") : null;
        const pag = filas.slice(desde, desde + cuantas).map(f => columnas ? Object.fromEntries(columnas.filter(c => c in f).map(c => [c, f[c]])) : f);
        return J(200, pag, { "content-range": pag.length ? desde + "-" + (desde + pag.length - 1) + "/" + filas.length : "*/" + filas.length });
      }
      if (s.rpcFalla && ruta === "/rest/v1/rpc/" + s.rpcFalla) return s.rpcFallaMensaje ? J(400, { code: "P0001", message: s.rpcFallaMensaje }) : J(500, { code: "XX000", message: "falla de prueba en " + s.rpcFalla });
      if (ruta.startsWith("/rest/v1/rpc/") && Object.prototype.hasOwnProperty.call(s.rpcRespuestas, ruta.slice(13))) return J(200, s.rpcRespuestas[ruta.slice(13)]);
      // v10.84.172 — con `ordenesSeMueven`, mover una orden contesta su id: la app pide de vuelta el renglón movido, y vacío es «cambió en otra sesión»
      if (s.ordenesSeMueven && m === "PATCH" && ruta === "/rest/v1/orders") { const id = (url.searchParams.get("id") || "").replace(/^eq\./, ""); return J(200, id ? [{ id }] : []); }
      if (s.validar && m === "PATCH" && ruta === "/rest/v1/orders") {
        const id = (url.searchParams.get("id") || "").replace(/^eq\./, ""), col = Object.keys(cuerpo || {}).find(k => /^validated_by_/.test(k));
        const yaEstaba = col && s.validar.hechas.has(id + col), conCondicion = col && url.searchParams.get(col) === "not.is.true";
        if (col) s.validar.hechas.add(id + col);
        return J(200, yaEstaba && conCondicion ? [] : [{ id }]);
      }
      { const t = ruta.slice("/rest/v1/".length); if ((m === "POST" || m === "PATCH") && s.retrasoEscritura[t]) await new Promise(r => setTimeout(r, s.retrasoEscritura[t])); }   // v10.84.195
      { const t = ruta.slice("/rest/v1/".length); if ((m === "POST" || m === "PATCH") && typeof s.contesta[t] === "function") return J(200, s.contesta[t](m, cuerpo, url)); }   // v10.84.194
      return J(200, ruta.startsWith("/rest/v1/rpc/") ? null : []);
    }
    // v10.84.203 — Storage: subir (POST /object/<depósito>/<ruta>), firmar para ver (POST /object/sign/<depósito> con varias, o /object/sign/<depósito>/<ruta>) y
    //   bajar lo firmado. Sin sesión, la política lo rechaza (400 con statusCode 403, como Supabase).
    if (ruta.startsWith("/storage/v1/")) {
      let bytes = null; try { bytes = req.postDataBuffer(); } catch { bytes = null; }
      // supabase-js sube un Blob en multipart/form-data (como lo recibe Supabase de verdad): lo que cuenta es la parte del archivo, con su tipo
      const parte = parteDelArchivo(bytes, String(h["content-type"] || ""));
      s.almacen.push({ t: Date.now(), m, ruta, quien, tipo: parte.tipo, upsert: String(h["x-upsert"] || ""), bytes: parte.bytes ? parte.bytes.length : 0, cuerpo: parte.bytes });
      const firmarVarias = /^\/storage\/v1\/object\/sign\/([^/]+)$/.exec(ruta), firmarUna = /^\/storage\/v1\/object\/sign\/([^/]+)\/(.+)$/.exec(ruta);
      // v10.84.204 — lo que se bajó de verdad (la foto que mandó el celular, con sus bytes): `s.bytesFirmados["<depósito>/<ruta>"]`
      if (m === "GET" && firmarUna && s.bytesFirmados && s.bytesFirmados[firmarUna[1] + "/" + decodeURIComponent(firmarUna[2])]) return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/octet-stream" }, body: s.bytesFirmados[firmarUna[1] + "/" + decodeURIComponent(firmarUna[2])] });
      if (m === "GET" && firmarUna) return route.fulfill({ status: 200, headers: { ...cors, "content-type": /\.pdf$/.test(firmarUna[2]) ? "application/pdf" : "image/png" }, body: /\.pdf$/.test(firmarUna[2]) ? Buffer.from("%PDF-1.4\n%%EOF\n") : PNG_1x1 });
      if (quien !== "usuario") return J(400, { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" });
      if (m === "POST" && firmarVarias) return J(200, (cuerpo.paths || []).map(pth => ({ path: pth, signedURL: "/object/sign/" + firmarVarias[1] + "/" + pth + "?token=t", error: null })));
      if (m === "POST" && firmarUna) return J(200, { signedURL: "/object/sign/" + firmarUna[1] + "/" + firmarUna[2] + "?token=t" });
      const subir = /^\/storage\/v1\/object\/([^/]+)\/(.+)$/.exec(ruta);
      if (m === "POST" && subir) {
        if (s.subirFalla === "red" || (s.subirFalla === "una" && !s.yaFalloSubir)) { s.yaFalloSubir = true; return route.abort("internetdisconnected"); }
        const llave = subir[1] + "/" + decodeURIComponent(subir[2]);
        if (s.objetos.has(llave)) return J(400, { statusCode: "409", error: "Duplicate", message: "The resource already exists" });
        s.objetos.add(llave);
        return J(200, { Key: llave, Id: "obj-" + s.objetos.size });
      }
    }
    if (ruta.startsWith("/functions/v1/")) return J(200, {});
    s.raras.push(m + " " + ruta);
    return J(404, { message: "simulada: no existe " + ruta });
  });
}

// ── la persona frente a la pantalla ──
let browser;
try { browser = await chromium.launch({ headless: true }); } catch { browser = await chromium.launch({ headless: true, channel: "chrome" }); }
// v10.84.191 — la casilla por su autocompletar: el letrero cambió (corrida doble: la de antes sigue por su placeholder)
const LOGIN = 'input[autocomplete="username"], input[placeholder="Ej: gerardo, noemi, admin"]';
const texto = p => p.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
const estado = p => p.evaluate(sel => {
  if ([...document.querySelectorAll("button")].some(b => b.textContent.trim() === "Salir" && b.offsetParent)) return "app";
  if (/Algo salió mal/.test(document.body.innerText)) return "roto";
  if (document.querySelector(sel)) return /Verificando|Comprobando/.test(document.body.innerText) ? "verificando" : "login";
  return "cargando";
}, LOGIN);
// La señal de que la entrada terminó: la app abierta, o la pantalla de entrar sin «Verificando…». Nunca un tiempo fijo.
async function esperarEntrada(p, ms = 30000) {
  await p.waitForFunction(sel => {
    const app = [...document.querySelectorAll("button")].some(b => b.textContent.trim() === "Salir" && b.offsetParent);
    const login = !!document.querySelector(sel) && !/Verificando|Comprobando/.test(document.body.innerText);
    return app || login || /Algo salió mal/.test(document.body.innerText);
  }, LOGIN, { timeout: ms, polling: 100 }).catch(() => {});
  return estado(p);
}
async function esperarLogin(p, ms = 15000) {
  return p.waitForFunction(sel => !!document.querySelector(sel) && !/Verificando|Comprobando/.test(document.body.innerText), LOGIN, { timeout: ms, polling: 100 })
    .then(() => true, () => false);
}
async function esperarQue(cond, ms = 10000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (cond()) return true; await new Promise(r => setTimeout(r, 50)); } return cond(); }
// espera a que algo deje de moverse (p. ej. los reintentos de la librería): `quieto` ms sin cambios, hasta `tope`
async function esperarQuieto(valor, quieto = 3000, tope = 45000) {
  const t0 = Date.now(); let v = valor(), desde = Date.now();
  while (Date.now() - t0 < tope) { await new Promise(r => setTimeout(r, 200)); const n = valor(); if (n !== v) { v = n; desde = Date.now(); } else if (Date.now() - desde >= quieto) return true; }
  return false;
}
async function abrir(p) { p.__abrio = Date.now(); await p.goto(BASE + "/"); return esperarEntrada(p); }
// v10.84.213 — qué había cuando no salió la pantalla de entrar: la página (la raíz de React vacía = la app ni arrancó; «Cargando...» = la app esperando
//   a Auth), lo que no bajó, la consola, los candados del navegador (el de Auth de supabase-js es lock:sb-simulada-auth-token) y lo que la app le pidió a
//   la simulada desde que se abrió, con lo que sigue sin respuesta
async function queHabia(p, s) {
  const t0 = p.__abrio || Date.now(), rel = x => x.replace(/@(\d+)/, (_, n) => "+" + (Number(n) - t0) + "ms");
  const d = await p.evaluate(async () => {
    let candados = "?";
    try { const q = await navigator.locks.query(); candados = "tomados [" + (q.held || []).map(l => l.name).join(", ") + "] en espera [" + (q.pending || []).map(l => l.name).join(", ") + "]"; } catch { /* sin navigator.locks */ }
    const raiz = document.getElementById("root");
    return "listo " + document.readyState + " · raíz " + (raiz ? raiz.childElementCount : "sin #root") + " · «" + document.body.innerText.replace(/\s+/g, " ").trim().slice(0, 60) + "» · candados " + candados;
  }).catch(e => "(no se pudo leer la página: " + String(e.message).split("\n")[0].slice(0, 80) + ")");
  const pedidas = s.peticiones.filter(x => x.t >= t0).map(x => x.m + " " + x.ruta.replace("/rest/v1/", "").replace("/auth/v1/", "auth/") + " +" + (x.t - t0) + "ms");
  return " · página: " + d + " · no bajó: " + (s.fallidas.map(rel).join(", ") || "nada") + " · consola: " + (s.consolaErr.slice(-3).join(" | ") || "nada") +
    " · a la simulada: " + (pedidas.slice(-6).join(", ") || "nada") + " · sin respuesta: " + ([...s.enCurso.values()].map(rel).join(", ") || "nada");
}
async function entrar(p, s, usuario = "karla", pass = "buena") {
  const antes = s.entradas;
  // v10.84.213 — sin la pantalla de entrar, decir qué había y no «locator.fill: Timeout» (ses-322, 15-dic: abrió sin mirar y la casilla nunca salió)
  if (!(await p.locator(LOGIN).count())) { const e = await esperarEntrada(p, 5000); if (e !== "login") throw new Error("no salió la pantalla de entrar (" + e + ")" + await queHabia(p, s)); }
  await p.locator(LOGIN).fill(usuario);
  await p.getByPlaceholder("Contraseña").fill(pass);
  await p.getByRole("button", { name: "Entrar" }).click();
  await esperarQue(() => s.entradas > antes, 10000);   // Auth recibió la entrada (o la red la cortó)
  return esperarEntrada(p);
}
const RELACIONADAS = new Set(["order_timeline", "order_comments", "order_waste", "order_machine_log", "order_notes"]);
const TOPE_POSTGREST = 1000;   // v10.84.215 — lo más que contesta PostgREST por consulta (el «max rows» del proyecto; la regla 11)
// v10.84.204 — lo del cliente (versiones, enlaces, decisiones, códigos y fotos del celular): como PostgREST, con los filtros eq. y gte. que se pidan y su orden
const NUEVAS_204 = new Set(["pruebas_cliente", "enlaces_cliente", "decisiones_cliente", "codigos_foto", "fotos_celular"]);
// v10.84.215 — el medidor del CTP: las placas desde el mantenimiento (gte.) y los mantenimientos en su orden, como PostgREST; así «Registrar y reiniciar» cuenta desde el nuevo
const CON_FILTROS_215 = new Set(["v_ctp_placas", "v_ctp_fallas", "ctp_maintenance", "notifications"]);   // v10.84.219: y los avisos (read=eq.false, type=in.(…))
// v10.84.190 — las dos maneras de pedir el perfil: por la cuenta (la de hoy) y por el nombre (la de antes; la corrida doble y la vuelta atrás la siguen usando)
function esPerfil(ruta) { return ruta === "/rest/v1/rpc/get_user_session" || ruta === "/rest/v1/rpc/get_my_session"; }
async function abrirYEntrar(p, s, usuario = "karla") {
  const e0 = await abrir(p);
  if (e0 !== "login") throw new Error("al abrir no salió la pantalla de entrar (" + e0 + ")" + await queHabia(p, s));   // v10.84.213
  const e = await entrar(p, s, usuario);
  if (e !== "app") throw new Error("con la contraseña buena no abrió la app (" + e + "): «" + (await texto(p)).slice(0, 120) + "»");
}
const LLAVE = /^sb-.*-auth-token$/;
const sesionGuardada = p => p.evaluate(re => Object.keys(localStorage).some(k => new RegExp(re).test(k)), LLAVE.source);
// la sesión guardada vence; con `avisar`, la pestaña «regresa» (visibilitychange) y la librería intenta renovarla en ese momento
const vencerSesion = (p, avisar = true) => p.evaluate(([re, avisar]) => {
  const k = Object.keys(localStorage).find(k => new RegExp(re).test(k));
  if (!k) return false;
  const v = JSON.parse(localStorage.getItem(k)); v.expires_at = Math.floor(Date.now() / 1000) - 5; localStorage.setItem(k, JSON.stringify(v));
  if (avisar) window.dispatchEvent(new Event("visibilitychange"));
  return true;
}, [LLAVE.source, avisar]);
// a media entrada: la sesión vence, Auth no la renueva y la librería la borra (SIGNED_OUT) ANTES de que llegue el perfil
const cerrarAMediaEntrada = s => { s.renovar = "rechaza"; s.alPedirPerfil = async page => {
  await vencerSesion(page);
  await page.waitForFunction(re => !Object.keys(localStorage).some(k => new RegExp(re).test(k)), LLAVE.source, { timeout: 8000, polling: 50 }).catch(() => {});
}; };
const AVISO_CERRADA = /tu sesión se cerró/i;
const RUIDO = /No se pudo leer de la base|permission denied|No tienes permiso|42501/i;
const soloLocales = s => s.salidas.every(x => x === "local");
const anonimasDesde = (s, t0) => s.peticiones.filter(x => x.t >= t0 && x.quien === "anon" && !esPerfil(x.ruta)).length;
// v10.84.165 — cuáles fueron (ses-07 salió inestable el 20-oct con «como anónima 1» y no decía cuál): el método, la ruta y cuándo, desde t0
const cualesAnonimas = (s, t0) => s.peticiones.filter(x => x.t >= t0 && x.quien === "anon" && !esPerfil(x.ruta))
  .map(x => x.m + " " + x.ruta.replace("/rest/v1/", "") + " +" + (x.t - t0) + "ms").join(", ");

async function caso(nombre, fn, { viewport = { width: 1366, height: 768 } } = {}) {
  const numeroDelCaso = Number((/^ses-(\d+)/.exec(nombre) || [])[1]);
  if (PARTE && (numeroDelCaso >= 800 ? "9" : numeroDelCaso >= 700 ? "8" : numeroDelCaso >= 600 ? "7" : numeroDelCaso >= 500 ? "6" :numeroDelCaso >= 400 ? "5" : numeroDelCaso >= 300 ? "4" : numeroDelCaso >= 200 ? "3" : numeroDelCaso >= 120 ? "2" : "1") !== PARTE) return;
  if (process.env.SOLO && !new RegExp(process.env.SOLO).test(nombre)) return;
  const s = simulada();
  const ctx = await browser.newContext({ viewport });
  await ctx.addInitScript(() => { for (const r of ["admin", "karla", "secretaria", "vendedor", "produccion", "preprensa", "german", "visor", "almacen"]) { try { localStorage.setItem("pf-welcome-" + r, "true"); } catch { /* sin almacenamiento */ } } });
  await rutear(ctx, s);
  const errs = [];
  const nueva = async () => {
    const pg = await ctx.newPage(); pg.setDefaultTimeout(10000);
    pg.on("pageerror", e => errs.push("pageerror: " + e.message));
    // un error de la app (no el «Failed to fetch» que la librería escribe cuando la red está caída a propósito)
    pg.on("console", m => { const x = m.text(); if (m.type() === "error" && /TypeError|ReferenceError|Cannot read|is not a function|Minified React/i.test(x) && !/Failed to fetch|ERR_INTERNET_DISCONNECTED|NetworkError/i.test(x)) errs.push("consola: " + x.slice(0, 160)); });
    pg.on("dialog", d => { errs.push("diálogo del navegador: " + d.message().slice(0, 60)); d.dismiss().catch(() => {}); });
    return pg;
  };
  const p = await nueva();
  try { await fn({ p, s, ctx, nueva }); }
  catch (e) { ok(nombre + " (la prueba se cayó)", false, String(e.message).split("\n")[0]); }
  if (errs.length) ok(nombre + " · errores de la página", false, errs.join(" ; ").slice(0, 300));
  if (s.raras.length) ok(nombre + " · la app pidió algo que la simulada no conoce", false, [...new Set(s.raras)].join(", ").slice(0, 200));
  const pags = ctx.pages();
  for (let i = 0; i < pags.length; i++) await pags[i].screenshot({ path: path.join(OUT, nombre + (i ? "-" + (i + 1) : "") + ".png") }).catch(() => {});
  await ctx.close();
}

// ════════════════════════ «Salir» ════════════════════════
await caso("ses-01-salir-solo-de-aqui", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  await p.getByRole("button", { name: "Salir", exact: true }).click();
  const login = await esperarLogin(p);
  await esperarQue(() => s.salidas.length > 0, 5000);
  const t = await texto(p);
  ok("ses-01-salir-solo-de-aqui", login && s.salidas.length >= 1 && soloLocales(s) && !AVISO_CERRADA.test(t),
    `«Salir» lleva a entrar (${login}), sale sólo de aquí (salidas: ${s.salidas.join(" ") || "ninguna"}) y no dice que la sesión «se cerró» sola`);
});

await caso("ses-11-doble-clic-salir", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  await p.getByRole("button", { name: "Salir", exact: true }).dblclick();
  const login = await esperarLogin(p);
  await esperarQuieto(() => s.salidas.length, 1500, 8000);
  const t = await texto(p);
  ok("ses-11-doble-clic-salir", login && s.salidas.length >= 1 && s.salidas.length <= 2 && soloLocales(s) && !AVISO_CERRADA.test(t),
    `doble clic en «Salir»: a entrar ${login}, salidas ${s.salidas.join(" ") || "ninguna"}, aviso de sesión cerrada ${AVISO_CERRADA.test(t)}`);
});

// ════════════════════════ la sesión que se cierra sin «Salir» ════════════════════════
await caso("ses-02-renovacion-rechazada", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  s.renovar = "rechaza";   // Auth ya no renueva la sesión (la cerraron en otro lado, o caducó)
  await vencerSesion(p);
  const login = await esperarLogin(p, 15000);
  const t0 = Date.now();
  await esperarQuieto(() => s.peticiones.length, 2500, 10000);   // ¿la app sigue pidiendo cosas como anónima?
  const t = await texto(p);
  const anon = anonimasDesde(s, t0);
  ok("ses-02-renovacion-rechazada", login && AVISO_CERRADA.test(t) && anon === 0 && !RUIDO.test(t),
    `si Auth ya no renueva la sesión, la app lleva a entrar (${login}) diciendo que la sesión se cerró (${AVISO_CERRADA.test(t)}), deja de pedir como anónima (${anon}${anon ? ": " + cualesAnonimas(s, t0) : ""}) y sin errores de las pantallas: «${t.slice(0, 140)}»`);
});

await caso("ses-03-otra-pestana-sale", async ({ p, s, nueva }) => {
  await abrirYEntrar(p, s);
  const b = await nueva();
  await b.goto(BASE + "/");
  const eb = await esperarEntrada(b);
  if (eb !== "app") throw new Error("la segunda pestaña no abrió con la sesión guardada (" + eb + ")");
  await p.getByRole("button", { name: "Salir", exact: true }).click();
  const loginA = await esperarLogin(p);
  const loginB = await esperarLogin(b, 15000);
  const tA = await texto(p), tB = await texto(b);
  ok("ses-03-otra-pestana-sale", loginA && loginB && AVISO_CERRADA.test(tB) && !AVISO_CERRADA.test(tA) && soloLocales(s),
    `«Salir» en una pestaña: la otra va a entrar (${loginB}) con el aviso (${AVISO_CERRADA.test(tB)}); la que salió no lo dice (${!AVISO_CERRADA.test(tA)}); salidas ${s.salidas.join(" ")}`);
});

await caso("ses-04-abrir-sesion-cerrada-en-otro-lado", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  cerrarSesionesDe(s, "karla");   // un logout global desde otra app u otro equipo, mientras la pestaña estaba cerrada
  await p.reload();
  const e = await esperarEntrada(p);
  const t = await texto(p);
  ok("ses-04-abrir-sesion-cerrada-en-otro-lado", e === "login" && AVISO_CERRADA.test(t) && soloLocales(s),
    `al abrir con una sesión que ya cerraron en otro lado pide entrar de una vez (${e}) con el aviso (${AVISO_CERRADA.test(t)}); salidas ${s.salidas.join(" ") || "ninguna"} · Auth consultado ${s.preguntasAuth}`);
});

await caso("ses-07-se-cierra-a-media-entrada", async ({ p, s }) => {
  const e0 = await abrir(p);
  if (e0 !== "login") throw new Error("al abrir no salió la pantalla de entrar (" + e0 + ")" + await queHabia(p, s));   // v10.84.213
  cerrarAMediaEntrada(s);
  const t0 = Date.now();
  const e = await entrar(p, s);
  await esperarQuieto(() => s.peticiones.length, 2500, 10000);
  const t = await texto(p), anon = anonimasDesde(s, t0), fin_ = await estado(p);
  ok("ses-07-se-cierra-a-media-entrada", e === "login" && fin_ === "login" && AVISO_CERRADA.test(t) && anon === 0 && !RUIDO.test(t),
    `si la sesión se cierra mientras se entra, la app no abre a medias: ${e}/${fin_}, aviso ${AVISO_CERRADA.test(t)}, peticiones como anónima ${anon}${anon ? " (" + cualesAnonimas(s, t0) + ")" : ""}: «${t.slice(0, 140)}»`);
});

await caso("ses-08-se-cierra-al-abrir", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  cerrarAMediaEntrada(s);
  const t0 = Date.now();
  await p.reload();
  const e = await esperarEntrada(p);
  await esperarQuieto(() => s.peticiones.length, 2500, 10000);
  const t = await texto(p), anon = anonimasDesde(s, t0), fin_ = await estado(p);
  ok("ses-08-se-cierra-al-abrir", e === "login" && fin_ === "login" && AVISO_CERRADA.test(t) && anon === 0 && !RUIDO.test(t),
    `si la sesión se cierra mientras la app la recupera al abrir, no abre a medias: ${e}/${fin_}, aviso ${AVISO_CERRADA.test(t)}, como anónima ${anon}${anon ? " (" + cualesAnonimas(s, t0) + ")" : ""}: «${t.slice(0, 140)}»`);
});

await caso("ses-10-volver-a-entrar-quita-el-aviso", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  s.renovar = "rechaza";
  await vencerSesion(p);
  const login = await esperarLogin(p, 15000);
  const conAviso = AVISO_CERRADA.test(await texto(p));
  s.renovar = "ok";
  const e = await entrar(p, s);
  const t1 = await texto(p);
  let sinAvisoAlSalir = false;
  if (e === "app") { await p.getByRole("button", { name: "Salir", exact: true }).click(); await esperarLogin(p); sinAvisoAlSalir = !AVISO_CERRADA.test(await texto(p)); }
  ok("ses-10-volver-a-entrar-quita-el-aviso", login && conAviso && e === "app" && !AVISO_CERRADA.test(t1) && sinAvisoAlSalir,
    `con el aviso de sesión cerrada (${conAviso}) se vuelve a entrar (${e}), el aviso se va (${!AVISO_CERRADA.test(t1)}) y «Salir» después no lo resucita (${sinAvisoAlSalir})`);
});

await caso("ses-09-red-al-renovar-no-saca", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  s.renovar = "red";   // la red se cae justo al renovar: la sesión NO se cerró
  const r0 = s.renovaciones;
  await vencerSesion(p);
  await esperarQue(() => s.renovaciones > r0, 8000);
  await esperarQuieto(() => s.renovaciones, 4000, 45000);   // la librería reintenta ~25 s y se rinde sin borrar la sesión
  const e = await estado(p), t = await texto(p);
  ok("ses-09-red-al-renovar-no-saca", s.renovaciones > r0 && e === "app" && s.salidas.length === 0 && !AVISO_CERRADA.test(t),
    `un corte de red al renovar no saca a nadie ni dice que la sesión se cerró: ${e}, intentos ${s.renovaciones - r0}, salidas ${s.salidas.length}`);
});

// ════════════════════════ al abrir la app con la sesión guardada ════════════════════════
await caso("ses-05-abrir-sin-red-al-comprobar", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  s.perfil = "red";   // la cuenta no se pudo comprobar: la red, no la cuenta
  const salidas0 = s.salidas.length;
  await p.reload();
  const e = await esperarEntrada(p);
  const t = await texto(p), guardada = await sesionGuardada(p);
  const reintentar = p.getByRole("button", { name: /Reintentar/i });
  const hay = await reintentar.isVisible().catch(() => false);
  let abre = "—";
  if (hay) { s.perfil = "ok"; const n1 = s.perfiles; await reintentar.click(); await esperarQue(() => s.perfiles > n1, 10000); abre = await esperarEntrada(p); }
  ok("ses-05-abrir-sin-red-al-comprobar", s.salidas.length === salidas0 && guardada && /no se pudo comprobar/i.test(t) && hay && abre === "app",
    `si al abrir no se pudo comprobar la cuenta por la red, no saca a nadie (salidas ${s.salidas.slice(salidas0).join(" ") || "ninguna"}, sesión guardada ${guardada}), lo dice (${/no se pudo comprobar/i.test(t)}) y «Reintentar» (${hay}) abre sin contraseña (${abre}) · «${t.slice(0, 120)}» (${e})`);
});

await caso("ses-17-reintentar-doble-clic", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  s.perfil = "red";
  await p.reload();
  await esperarEntrada(p);
  const reintentar = p.getByRole("button", { name: /Reintentar/i });
  if (!(await reintentar.isVisible().catch(() => false))) { ok("ses-17-reintentar-doble-clic", false, "no hay «Reintentar» cuando la cuenta no se pudo comprobar por la red"); return; }
  const n0 = s.perfiles, salidas0 = s.salidas.length;
  await reintentar.dblclick();
  await esperarQuieto(() => s.perfiles, 1500, 10000);
  const t = await texto(p), guardada = await sesionGuardada(p);
  s.perfil = "ok";
  const sigue = await reintentar.isVisible().catch(() => false);
  if (sigue) { const n1 = s.perfiles; await reintentar.click(); await esperarQue(() => s.perfiles > n1, 10000); }
  const e = sigue ? await esperarEntrada(p) : await estado(p);
  ok("ses-17-reintentar-doble-clic", s.perfiles - n0 <= 2 && s.salidas.length === salidas0 && guardada && /no se pudo comprobar/i.test(t) && sigue && e === "app",
    `doble clic en «Reintentar» con la red caída: ${s.perfiles - n0} consultas, salidas ${s.salidas.length - salidas0}, sesión guardada ${guardada}, sigue el aviso ${/no se pudo comprobar/i.test(t)}; con la red de vuelta abre (${e})`);
});

await caso("ses-06-abrir-cuenta-desactivada", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  s.usuarios.karla.inactivo = true;   // la desactivaron (o ya no tiene perfil en PrintFlow) con su sesión guardada
  await p.reload();
  const e = await esperarEntrada(p);
  await esperarQue(() => s.salidas.length > 0, 5000);
  const t = await texto(p);
  // v10.84.196 — desde el 29-nov la cuenta de antes sin perfil lee «Ya no se entra con esta cuenta…» y cómo se entra ahora (ses-355): también es decir por qué
  ok("ses-06-abrir-cuenta-desactivada", e === "login" && s.salidas.length >= 1 && soloLocales(s) && /desactivad|ya no existe|no está activ|Ya no se entra con esta cuenta/i.test(t),
    `una cuenta sin perfil activo sale sólo de aquí (salidas: ${s.salidas.join(" ") || "ninguna"}) y la pantalla de entrar dice por qué: «${t.slice(0, 140)}» (${e})`);
});

await caso("ses-16-abrir-rol-de-otra-app", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  s.usuarios.karla.role = "almacen";   // le cambiaron el rol a uno de otra app con su sesión guardada
  await p.reload();
  const e = await esperarEntrada(p);
  await esperarQue(() => s.salidas.length > 0, 5000);
  const t = await texto(p);
  ok("ses-16-abrir-rol-de-otra-app", e === "login" && s.salidas.length >= 1 && soloLocales(s) && /no tiene acceso a PrintFlow/i.test(t),
    `al abrir, un rol que no es de PrintFlow no entra (${e}), sale sólo de aquí (${s.salidas.join(" ") || "ninguna"}) y lo dice: «${t.slice(0, 140)}»`);
});

await caso("ses-18-abrir-sin-red-al-renovar", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  s.renovar = "red";
  await vencerSesion(p, false);   // vencida, sin avisar: al abrir, la librería tiene que renovarla y la red no deja
  await p.reload();
  const e = await esperarEntrada(p, 60000);
  const t = await texto(p), guardada = await sesionGuardada(p);
  ok("ses-18-abrir-sin-red-al-renovar", s.salidas.length === 0 && guardada && /no se pudo comprobar/i.test(t) && /Reintentar/.test(t),
    `si al abrir no hay red para renovar la sesión, no la tira (guardada ${guardada}, salidas ${s.salidas.length}) y dice que no se pudo comprobar con «Reintentar»: «${t.slice(0, 140)}» (${e})`);
});

// ════════════════════════ al entrar con la contraseña ════════════════════════
await caso("ses-12-entrar-sin-red-al-comprobar", async ({ p, s }) => {
  await abrir(p);
  s.perfil = "red";
  const e = await entrar(p, s);
  const t = await texto(p);
  ok("ses-12-entrar-sin-red-al-comprobar", e === "login" && /no se pudo (comprobar|conectar)/i.test(t) && !/incorrect/i.test(t) && soloLocales(s),
    `contraseña buena pero la cuenta no se pudo comprobar por la red: dice que fue la conexión, no «contraseña incorrecta»: «${t.slice(0, 140)}» · salidas ${s.salidas.join(" ") || "ninguna"}`);
});

await caso("ses-13-entrar-sin-red-a-auth", async ({ p, s }) => {
  await abrir(p);
  s.entrar = "red";
  const e = await entrar(p, s);
  const t = await texto(p);
  ok("ses-13-entrar-sin-red-a-auth", e === "login" && /no se pudo (comprobar|conectar)/i.test(t) && !/incorrect/i.test(t),
    `sin red para entrar, dice que fue la conexión y no «contraseña incorrecta»: «${t.slice(0, 140)}»`);
});

await caso("ses-14-contrasena-equivocada", async ({ p, s }) => {
  // v10.84.204b — si al abrir no sale la pantalla de entrar, lo dice con el estado de la página (el 14-dic, en el arranque del candado, se cayó
  //   sin decir por qué: 30 s sin pantalla de entrar y luego un fill de 10 s; sola, 6 de 6 en 6-7 s cada una)
  const e0 = await abrir(p);
  if (e0 !== "login") throw new Error("al abrir no salió la pantalla de entrar en 30 s (" + e0 + "): «" + (await texto(p)).slice(0, 100) + "»" + await queHabia(p, s));   // v10.84.213
  const e = await entrar(p, s, "karla", "mala");
  const t = await texto(p);
  ok("ses-14-contrasena-equivocada", e === "login" && /Usuario o contraseña incorrectos/.test(t) && s.salidas.length === 0,
    `con la contraseña equivocada dice «Usuario o contraseña incorrectos» (${e}): «${t.slice(0, 120)}»`);
});

await caso("ses-15-entrar-rol-de-otra-app", async ({ p, s }) => {
  await abrir(p);
  const e = await entrar(p, s, "bodega");
  await esperarQue(() => s.salidas.length > 0, 5000);
  const t = await texto(p);
  ok("ses-15-entrar-rol-de-otra-app", e === "login" && /no tiene acceso a PrintFlow/i.test(t) && !/incorrect/i.test(t) && s.salidas.length >= 1 && soloLocales(s),
    `una cuenta de otra app (rol almacén) con su contraseña buena: dice que no tiene acceso a PrintFlow, no «contraseña incorrecta», y sale sólo de aquí (${s.salidas.join(" ") || "ninguna"}): «${t.slice(0, 140)}»`);
});

await caso("ses-21-doble-clic-entrar", async ({ p, s }) => {
  await abrir(p);
  await p.locator(LOGIN).fill("karla");
  await p.getByPlaceholder("Contraseña").fill("buena");
  await p.getByRole("button", { name: "Entrar" }).dblclick();
  await esperarQue(() => s.entradas > 0, 10000);
  const e = await esperarEntrada(p);
  await esperarQuieto(() => s.entradas + s.perfiles, 1500, 8000);
  ok("ses-21-doble-clic-entrar", e === "app" && s.entradas === 1 && s.salidas.length === 0,
    `doble clic en «Entrar»: una sola entrada a Auth (${s.entradas}), abre (${e}), sin salidas (${s.salidas.length})`);
});

// ════════════════════════ vuelta 2: por donde no se diseñó ════════════════════════
await caso("ses-22-entrar-cuenta-desactivada", async ({ p, s }) => {
  await abrir(p);
  s.usuarios.karla.inactivo = true;
  const e = await entrar(p, s);
  await esperarQue(() => s.salidas.length > 0, 5000);
  const t = await texto(p);
  ok("ses-22-entrar-cuenta-desactivada", e === "login" && /ya no está activa|Ya no se entra con esta cuenta/i.test(t) && !/incorrect/i.test(t) && s.salidas.length >= 1 && soloLocales(s),
    `contraseña buena de una cuenta desactivada: dice que ya no está activa (no «contraseña incorrecta») y sale sólo de aquí (${s.salidas.join(" ") || "ninguna"}): «${t.slice(0, 140)}»`);
});

await caso("ses-23-abrir-sesion-vencida-y-revocada", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  cerrarSesionesDe(s, "karla");   // la cerraron en otro lado...
  await vencerSesion(p, false);   // ...y además ya venció: al abrir, la librería intenta renovarla y Auth la rechaza
  await p.reload();
  const e = await esperarEntrada(p);
  const t = await texto(p);
  ok("ses-23-abrir-sesion-vencida-y-revocada", e === "login" && AVISO_CERRADA.test(t) && soloLocales(s),
    `al abrir con una sesión vencida que Auth ya no renueva: pide entrar (${e}) diciendo que se cerró (${AVISO_CERRADA.test(t)}); salidas ${s.salidas.join(" ") || "ninguna"}`);
});

await caso("ses-24-el-aviso-se-va-al-intentar", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  s.renovar = "rechaza";
  await vencerSesion(p);
  await esperarLogin(p, 15000);
  const conAviso = AVISO_CERRADA.test(await texto(p));
  s.renovar = "ok";
  const e1 = await entrar(p, s, "karla", "mala");
  const t1 = await texto(p);
  const e2 = await entrar(p, s, "karla", "buena");
  ok("ses-24-el-aviso-se-va-al-intentar", conAviso && e1 === "login" && !AVISO_CERRADA.test(t1) && /Usuario o contraseña incorrectos/.test(t1) && e2 === "app",
    `con el aviso de sesión cerrada (${conAviso}), una contraseña mala enseña sólo su error (${!AVISO_CERRADA.test(t1) && /incorrectos/.test(t1)}), y la buena entra (${e2})`);
});

await caso("ses-25-sin-red-y-entra-con-contrasena", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  s.perfil = "red";
  await p.reload();
  await esperarEntrada(p);
  const conAviso = /no se pudo comprobar/i.test(await texto(p));
  s.perfil = "ok";
  const e = await entrar(p, s);
  const t = await texto(p);
  ok("ses-25-sin-red-y-entra-con-contrasena", conAviso && e === "app" && !/no se pudo comprobar/i.test(t),
    `con «No se pudo comprobar tu sesión» (${conAviso}) también se puede entrar con la contraseña (${e}) y el aviso se va`);
});

await caso("ses-26-cerrada-con-la-paleta-abierta", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  await p.keyboard.press("Control+k");
  const abierta = await p.waitForFunction(() => { const i = document.querySelector('input[aria-label="Buscar vista o acción"]'); return !!(i && i.offsetParent); }, null, { timeout: 4000 }).then(() => true, () => false);
  s.renovar = "rechaza";
  await vencerSesion(p);
  const login = await esperarLogin(p, 15000);
  const encima = await p.evaluate(() => [...document.querySelectorAll('[role="dialog"],[aria-modal="true"]')].filter(d => d.offsetParent).length);
  let escribe = false;
  try { await p.locator(LOGIN).fill("karla"); escribe = (await p.locator(LOGIN).inputValue()) === "karla"; } catch { escribe = false; }
  ok("ses-26-cerrada-con-la-paleta-abierta", abierta && login && encima === 0 && escribe && AVISO_CERRADA.test(await texto(p)),
    `con la paleta (Ctrl+K) abierta (${abierta}) y la sesión que se cierra: a entrar (${login}), nada encima (${encima}), se puede escribir el usuario (${escribe})`);
});

await caso("ses-27-abrir-base-con-error-503", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  s.perfil = "falla";   // la base contesta 503 a get_user_session
  await p.reload();
  const e = await esperarEntrada(p);
  const t = await texto(p), guardada = await sesionGuardada(p);
  ok("ses-27-abrir-base-con-error-503", e === "login" && s.salidas.length === 0 && guardada && /no se pudo comprobar/i.test(t) && /Reintentar/.test(t),
    `si al abrir la base contesta con error (503), no saca a nadie (salidas ${s.salidas.length}, guardada ${guardada}) y ofrece «Reintentar»: «${t.slice(0, 120)}»`);
});

await caso("ses-28-reintentar-y-ya-la-cerraron", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  s.perfil = "red";
  await p.reload();
  await esperarEntrada(p);
  const reintentar = p.getByRole("button", { name: /Reintentar/i });
  if (!(await reintentar.isVisible().catch(() => false))) { ok("ses-28-reintentar-y-ya-la-cerraron", false, "no hay «Reintentar»"); return; }
  s.perfil = "ok";
  cerrarSesionesDe(s, "karla");   // mientras tanto la cerraron en otro lado
  const n1 = s.preguntasAuth;
  await reintentar.click();
  await esperarQue(() => s.preguntasAuth > n1, 10000);
  const e = await esperarEntrada(p);
  const t = await texto(p);
  ok("ses-28-reintentar-y-ya-la-cerraron", e === "login" && AVISO_CERRADA.test(t) && !/Reintentar/.test(t) && soloLocales(s),
    `«Reintentar» cuando ya la cerraron en otro lado: no abre (${e}) y dice que la sesión se cerró, ya sin «Reintentar»; salidas ${s.salidas.join(" ") || "ninguna"}`);
});

await caso("ses-32-dos-pestanas-renovacion-rechazada", async ({ p, s, nueva }) => {
  await abrirYEntrar(p, s);
  const b = await nueva();
  await b.goto(BASE + "/");
  if ((await esperarEntrada(b)) !== "app") throw new Error("la segunda pestaña no abrió con la sesión guardada");
  s.renovar = "rechaza";
  await vencerSesion(p);
  const a = await esperarLogin(p, 15000), bb = await esperarLogin(b, 15000);
  const tA = await texto(p), tB = await texto(b);
  ok("ses-32-dos-pestanas-renovacion-rechazada", a && bb && AVISO_CERRADA.test(tA) && AVISO_CERRADA.test(tB) && s.salidas.every(x => x === "local"),
    `Auth ya no renueva la sesión y hay dos pestañas: las dos van a entrar (${a}/${bb}) con el aviso (${AVISO_CERRADA.test(tA)}/${AVISO_CERRADA.test(tB)})`);
});

await caso("ses-33-salir-con-la-red-caida", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  s.salir = "red";   // «Salir» no alcanza a llegar a Auth
  await p.getByRole("button", { name: "Salir", exact: true }).click();
  const login = await esperarLogin(p);
  await esperarQue(() => s.salidas.length > 0, 5000);
  await p.waitForFunction(re => !Object.keys(localStorage).some(k => new RegExp(re).test(k)), LLAVE.source, { timeout: 5000, polling: 100 }).catch(() => {});
  const guardada = await sesionGuardada(p), t = await texto(p);
  await p.reload();
  const e = await esperarEntrada(p);
  ok("ses-33-salir-con-la-red-caida", login && !guardada && !AVISO_CERRADA.test(t) && e === "login" && soloLocales(s),
    `«Salir» con la red caída: a entrar (${login}) sin aviso de sesión cerrada, la sesión se borra de este equipo (guardada ${guardada}) y al recargar no vuelve a entrar sola (${e})`);
});

await caso("ses-34-otra-cuenta-despues-del-aviso", async ({ p, s }) => {
  await abrirYEntrar(p, s, "karla");
  s.renovar = "rechaza";
  await vencerSesion(p);
  await esperarLogin(p, 15000);
  s.renovar = "ok";
  const e = await entrar(p, s, "gerardo");
  const t = await texto(p);
  ok("ses-34-otra-cuenta-despues-del-aviso", e === "app" && /Gerardo/.test(t) && /Tablero/.test(t) && !/Folios/.test(t) && !AVISO_CERRADA.test(t),
    `después del aviso entra otra cuenta (Gerardo, producción) y la app es la suya, sin nada de la anterior (Karla): ${e} · «${t.slice(0, 160)}»`);
});

for (const [id, viewport] of [["ses-29-sin-red-a-1366", { width: 1366, height: 768 }], ["ses-30-sin-red-a-1920", { width: 1920, height: 1080 }]]) {
  await caso(id, async ({ p, s }) => {
    await abrirYEntrar(p, s);
    s.perfil = "red";
    await p.reload();
    await esperarEntrada(p);
    const vp = p.viewportSize();
    const dentro = async loc => { const b = await loc.boundingBox(); return !!b && b.y >= 0 && b.x >= 0 && b.y + b.height <= vp.height && b.x + b.width <= vp.width; };
    const aviso = p.locator("[data-aviso-sesion]").first();
    const hayAviso = await aviso.isVisible().catch(() => false);
    const r = hayAviso && await dentro(aviso), b1 = await dentro(p.getByRole("button", { name: /Reintentar/i })), b2 = await dentro(p.getByRole("button", { name: "Entrar" }));
    const sinBarra = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const alto = hayAviso ? (await aviso.boundingBox()).height : 0;
    ok(id, r && b1 && b2 && sinBarra, `a ${vp.width}: el aviso de la red (${r}, ${Math.round(alto)} px de alto), «Reintentar» (${b1}) y «Entrar» (${b2}) a la vista sin bajar; sin barra horizontal (${sinBarra})`);
  }, { viewport });
}

// ════════════════════════ vuelta 3: que el aviso no salga de más ════════════════════════
await caso("ses-35-primera-vez-sin-aviso", async ({ p }) => {
  const e = await abrir(p);
  const t = await texto(p);
  ok("ses-35-primera-vez-sin-aviso", e === "login" && !(await p.locator("[data-aviso-sesion]").count()) && !/sesión se cerró|no se pudo comprobar/i.test(t),
    `un equipo sin sesión guardada abre la pantalla de entrar a secas, sin avisos (${e}): «${t.slice(0, 100)}»`);
});

await caso("ses-36-salir-y-recargar-sin-aviso", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  await p.getByRole("button", { name: "Salir", exact: true }).click();
  await esperarLogin(p);
  await esperarQue(() => s.salidas.length > 0, 5000);
  await p.reload();
  const e = await esperarEntrada(p);
  const t = await texto(p);
  ok("ses-36-salir-y-recargar-sin-aviso", e === "login" && !(await p.locator("[data-aviso-sesion]").count()) && !AVISO_CERRADA.test(t),
    `después de «Salir», recargar abre la pantalla de entrar sin decir que la sesión «se cerró» (${e})`);
});

await caso("ses-39-aviso-en-tableta", async ({ p, s }) => {
  await abrirYEntrar(p, s);
  s.perfil = "red";
  await p.reload();
  await esperarEntrada(p);
  const vp = p.viewportSize();
  const b = await p.locator("[data-aviso-sesion]").first().boundingBox().catch(() => null);
  const r = await p.getByRole("button", { name: /Reintentar/i }).boundingBox().catch(() => null);
  const sinBarra = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const dentro = x => !!x && x.x >= 0 && x.x + x.width <= vp.width;
  ok("ses-39-aviso-en-tableta", dentro(b) && dentro(r) && r.height >= 40 && sinBarra,
    `en una tableta (${vp.width}×${vp.height}): el aviso cabe a lo ancho (${dentro(b)}), «Reintentar» cabe y es tocable (${r ? Math.round(r.height) : 0} px ≥40), sin barra horizontal (${sinBarra})`);
}, { viewport: { width: 800, height: 1280 } });

// ════════════════════════ el aviso, en las dos pantallas de Marcelo ════════════════════════
for (const [id, viewport] of [["ses-19-aviso-a-1366", { width: 1366, height: 768 }], ["ses-20-aviso-a-1920", { width: 1920, height: 1080 }]]) {
  await caso(id, async ({ p, s }) => {
    await abrirYEntrar(p, s);
    s.renovar = "rechaza";
    await vencerSesion(p);
    await esperarLogin(p, 15000);
    const aviso = p.getByText(AVISO_CERRADA).first();
    if (!(await aviso.isVisible().catch(() => false))) { ok(id, false, "no hay aviso de sesión cerrada en la pantalla de entrar"); return; }
    const m = await aviso.evaluate(el => {
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      const rgb = c => (c.match(/[\d.]+/g) || []).map(Number);
      let bg = null; for (let n = el; n; n = n.parentElement) { const c = rgb(getComputedStyle(n).backgroundColor); if (c.length >= 3 && (c[3] === undefined || c[3] > 0.5)) { bg = c; break; } }
      bg = bg || [255, 255, 255];
      const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const a = lum(rgb(cs.color)), b = lum(bg), contraste = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      return { dentro: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth, contraste: Math.round(contraste * 10) / 10, letra: parseFloat(cs.fontSize) };
    });
    const entrarBtn = await p.getByRole("button", { name: "Entrar" }).boundingBox();
    const vp = p.viewportSize();
    const btnDentro = !!entrarBtn && entrarBtn.y >= 0 && entrarBtn.y + entrarBtn.height <= vp.height;
    const sinBarra = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    ok(id, m.dentro && m.contraste >= 4.5 && m.letra >= 12 && btnDentro && sinBarra,
      `a ${vp.width}: el aviso se ve entero (${m.dentro}), con contraste ${m.contraste} (≥4.5) y letra de ${m.letra} px (≥12); «Entrar» a la vista sin bajar (${btnDentro}); sin barra horizontal (${sinBarra})`);
    // v10.84.72 — DESIGN.md: nada de franjas laterales de color (border-left grueso) en avisos; borde completo de 1 px o tinte
    const bordes = await p.locator("[data-aviso-sesion]").first().evaluate(el => { const cs = getComputedStyle(el); return [cs.borderLeftWidth, cs.borderRightWidth, cs.borderTopWidth].map(parseFloat); }).catch(() => null);
    ok(id + "-sin-franja", !!bordes && bordes[0] <= 1.5 && bordes[0] === bordes[1] && bordes[1] === bordes[2],
      `el aviso no lleva franja lateral de color: bordes izquierdo/derecho/arriba ${bordes ? bordes.join("/") : "?"} px`);
  }, { viewport });
}

// ════════════════════════ el menú de cada rol (v10.84.93) ════════════════════════
// Viven aquí porque ésta es la tanda que corre la app ENTERA (el menú se arma en App, no en un componente del banco). La critique de
// «Mis Pendientes» (13-oct, 17/40): Karla tenía DOS colas para las mismas órdenes, «Pendientes» (las fichas) y «Folios» (su vista de
// verdad: «Por foliar» y «En la planta»), y el número del menú contaba también lo que con folio anticipado sigue en la planta, donde no
// tiene nada que hacer todavía. Lo que DEBE pasar: «Pendientes» la lleva a Folios, no hay otra entrada «Folios», y el número es el de
// «Por foliar» (sin lo que está en espera). Los demás roles no cambian. Vuelta 1: escritas antes del cambio.
const haceH = h => new Date(Date.now() - h * 3600000).toISOString();
const ordenK = (pn, x) => ({ id: "OP-" + pn, production_number: pn, client: "LIC. ORLANDO CASAS", client_id: "c1", product: "FORMATO DE SALIDA",
  product_type: "Formatos", categoria: "formas", quantity: 100, price: 1450, created_at: haceH(120), updated_at: haceH(2), created_by: "secretaria",
  order_type: "interna", priority: "normal", ...x });
const ORDENES_KARLA = () => [
  ordenK("P-0901", { stage: "salidas" }),                                                            // por foliar
  ordenK("P-0902", { stage: "maq_received", order_type: "maquila" }),                                // por foliar (maquila recibida)
  ordenK("P-0903", { stage: "salidas", snooze_reason: "Esperando que el cliente pida su factura", snooze_stage: "salidas",
    snooze_kind: "factura", snoozed_by: "karla", snoozed_at: haceH(5) }),                            // en espera: no cuenta
  ordenK("P-0904", { stage: "in_production", invoice_pre_assigned: true, invoice_folio: "F-9904" }), // folio anticipado, en la planta
];
const entradasDelMenu = p => p.evaluate(() => [...document.querySelectorAll("button[title]")].map(b => b.title)
  .filter(t => /^(Pendientes|Folios|Tablero)( \(\d+\))?$/.test(t)));
const tituloDeLaVista = p => p.evaluate(() => { const h = document.querySelector("h2"); return h ? h.textContent.replace(/\s+/g, " ").trim() : ""; });
// el Despertador del día: con órdenes en la base sale al entrar («escribe SI ENTIENDO») y tapa los clics; se contesta y se cierra
const despertar = async p => {
  if (await p.getByText(/escribe SI ENTIENDO/i).first().waitFor({ timeout: 5000 }).then(() => true, () => false)) {
    await p.getByPlaceholder(/Escribe aquí/).first().fill("SI ENTIENDO"); await p.waitForTimeout(800); }
  for (let k = 0; k < 2; k++) { await p.keyboard.press("Escape"); await p.waitForTimeout(200); }
};
// con la lectura caída, la librería reintenta el 503 antes de rendirse: se espera la señal de la app, no un tiempo fijo
const esperarFalla = p => p.waitForFunction(() => /No se pudo leer de la base|No se pudieron leer/i.test(document.body.innerText), null, { timeout: 45000, polling: 200 })
  .then(() => true, () => false);
const esperarMenu = (p, re) => p.waitForFunction(src => [...document.querySelectorAll("button[title]")].some(b => new RegExp(src).test(b.title)),
  re.source, { timeout: 15000, polling: 100 }).then(() => true, () => false);
await caso("ses-40-karla-una-sola-cola", async ({ p, s }) => {
  s.filas = { orders: ORDENES_KARLA() };
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes \(\d+\)$/); await despertar(p);
  const menu = await entradasDelMenu(p);
  await p.locator('button[title^="Pendientes"]').first().click(); await p.waitForTimeout(700);
  const vista = await tituloDeLaVista(p);
  const porFoliar = ((await p.getByRole("tab", { name: /Por foliar/ }).first().innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  ok("ses-40-karla-una-sola-cola", menu.filter(t => /^Pendientes/.test(t)).length === 1 && !menu.some(t => /^Folios/.test(t))
    && menu.includes("Pendientes (2)") && /Pendientes de Folio/.test(vista) && /\b2\b/.test(porFoliar),
    `el menú de Karla: ${JSON.stringify(menu)} (una sola cola, con las 2 por foliar); «Pendientes» abre «${vista}»; la pestaña: «${porFoliar}»`);
});
await caso("ses-41-karla-la-paleta-lleva-a-folios", async ({ p, s }) => {
  s.filas = { orders: ORDENES_KARLA() };
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes \(\d+\)$/); await despertar(p);
  const ir = async q => {
    await p.keyboard.press("Control+k"); await p.waitForTimeout(300);
    await p.getByRole("combobox").last().fill(q); await p.waitForTimeout(250);
    await p.keyboard.press("Enter"); await p.waitForTimeout(700);
    return tituloDeLaVista(p);
  };
  const conPendientes = await ir("pendientes");
  await p.locator('button[title="Dashboard"]').first().click(); await p.waitForTimeout(400);
  const conFolio = await ir("folio");
  ok("ses-41-karla-la-paleta-lleva-a-folios", /Pendientes de Folio/.test(conPendientes) && /Pendientes de Folio/.test(conFolio),
    `Ctrl+K «pendientes» abre «${conPendientes}»; «folio» abre «${conFolio}» (las dos, su cola)`);
});
await caso("ses-42-karla-sin-lectura-no-cuenta", async ({ p, s }) => {
  s.filas = { orders: "falla" };
  await abrirYEntrar(p, s, "karla");
  const fallo = await esperarFalla(p); await despertar(p);
  const menu = await entradasDelMenu(p);
  await p.locator('button[title^="Pendientes"]').first().click(); await p.waitForTimeout(700);
  const t = await texto(p);
  const presume = (t.match(/Por foliar\s*0|En la planta\s*0|Sin pendientes|Sin órdenes en salida/i) || [""])[0];
  ok("ses-42-karla-sin-lectura-no-cuenta", fallo && menu.includes("Pendientes") && !menu.some(x => /^Pendientes \(\d+\)$/.test(x))
    && /no se pud(o|ieron) leer/i.test(t) && !presume,
    `con la lectura caída: el menú ${JSON.stringify(menu)} (sin número); la vista ${/no se pud(o|ieron) leer/i.test(t) ? "dice que no pudo leer" : "NO dice que no pudo leer"}`
    + (presume ? ` y PRESUME cero («${presume}»)` : ""));
});
// Folios mismo (se llega por la paleta, que antes y después lo encuentra con «folio»), con la lectura caída: ni cifras ni «vacío»
await caso("ses-46-karla-folios-sin-lectura-no-presume-cero", async ({ p, s }) => {
  s.filas = { orders: "falla" };
  await abrirYEntrar(p, s, "karla");
  const fallo = await esperarFalla(p); await despertar(p);
  await p.keyboard.press("Control+k"); await p.waitForTimeout(300);
  await p.getByRole("combobox").last().fill("folio"); await p.waitForTimeout(250);
  await p.keyboard.press("Enter"); await p.waitForTimeout(700);
  const v = await tituloDeLaVista(p), t = await texto(p);
  const presume = (t.match(/Por foliar\s*0|En la planta\s*0|Sin órdenes en salida/i) || [""])[0];
  ok("ses-46-karla-folios-sin-lectura-no-presume-cero", fallo && /Pendientes de Folio/.test(v) && /no se pudieron leer tus pendientes de folio/i.test(t) && !presume,
    `con la lectura caída, «${v}» ${/no se pudieron leer tus pendientes de folio/i.test(t) ? "dice que no pudo leer" : "NO dice que no pudo leer sus pendientes"}`
    + (presume ? ` y PRESUME cero («${presume}»)` : ""));
});
await caso("ses-45-karla-reintentar-trae-el-numero", async ({ p, s }) => {
  s.filas = { orders: "falla" };
  await abrirYEntrar(p, s, "karla");
  const fallo = await esperarFalla(p); await despertar(p);
  const antes = await entradasDelMenu(p);
  s.filas = { orders: ORDENES_KARLA() };   // la base vuelve
  const reintentar = p.getByRole("button", { name: /^Reintentar/ }).first();
  const hay = await reintentar.isVisible().catch(() => false);
  if (hay) await reintentar.click();
  const llego = await esperarMenu(p, /^Pendientes \(\d+\)$/);
  const despues = await entradasDelMenu(p);
  ok("ses-45-karla-reintentar-trae-el-numero", fallo && hay && llego && despues.includes("Pendientes (2)") && !antes.some(x => /\(\d+\)/.test(x)),
    `con la lectura caída el menú decía ${JSON.stringify(antes)}; ${hay ? "con «Reintentar»" : "SIN «Reintentar»"} dice ${JSON.stringify(despues)}`);
});
// la otra pantalla de Marcelo (1920): la misma cola, y el menú plegado conserva su entrada con su nombre en el «title»
await caso("ses-47-karla-una-sola-cola-1920", async ({ p, s }) => {
  s.filas = { orders: ORDENES_KARLA() };
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes \(\d+\)$/); await despertar(p);
  const menu = await entradasDelMenu(p);
  await p.locator('button[title^="Pendientes"]').first().click(); await p.waitForTimeout(700);
  const vista = await tituloDeLaVista(p);
  const ancho = await p.evaluate(() => document.documentElement.scrollWidth);
  await p.getByTitle("Colapsar menú").first().click().catch(() => {}); await p.waitForTimeout(400);
  const plegado = await entradasDelMenu(p);
  ok("ses-47-karla-una-sola-cola-1920", JSON.stringify(menu) === '["Pendientes (2)"]' && /Pendientes de Folio/.test(vista) && ancho <= 1920 && plegado.includes("Pendientes (2)"),
    `a 1920: el menú ${JSON.stringify(menu)}, «Pendientes» abre «${vista}», ancho ${ancho}; plegado: ${JSON.stringify(plegado)}`);
}, { viewport: { width: 1920, height: 1080 } });
for (const [n, quien, tablero] of [["ses-43-gerardo-sus-pendientes-siguen", "gerardo", true], ["ses-44-lupita-sus-pendientes-siguen", "lupita", false]]) {
  await caso(n, async ({ p, s }) => {
    s.filas = { orders: ORDENES_KARLA() };
    await abrirYEntrar(p, s, quien);
    await esperarMenu(p, /^Pendientes \(\d+\)$/); await despertar(p);
    const menu = await entradasDelMenu(p);
    await p.locator('button[title^="Pendientes"]').first().click(); await p.waitForTimeout(700);
    const v = await tituloDeLaVista(p);
    // la paleta es de todos: lo que cada quien busca por su nombre la sigue encontrando
    await p.keyboard.press("Control+k"); await p.waitForTimeout(300);
    await p.getByRole("combobox").last().fill(tablero ? "tablero" : "nueva"); await p.waitForTimeout(250);
    await p.keyboard.press("Enter"); await p.waitForTimeout(700);
    const v2 = await tituloDeLaVista(p);
    const esperado = tablero ? /Tablero de Producción/ : /Nueva|Orden de Producción|Nueva orden/i;
    ok(n, /Mis Pendientes/.test(v) && !menu.some(t => /^Folios/.test(t)) && menu.includes("Tablero") === tablero && esperado.test(v2 + " " + (await texto(p)).slice(0, 300)),
      `${quien}: el menú ${JSON.stringify(menu)}; «Pendientes» abre «${v}» (como antes); Ctrl+K «${tablero ? "tablero" : "nueva"}» abre «${v2}»`);
  });
}

// ════════════════════════ Germán sin arrastrar (v10.84.94) ════════════════════════
// Con la app entera: lo que el banco del tablero no ve porque lo hace App. El botón de la ficha («A CTP») llama a la app, y la app frena
// si CTP está en mantenimiento (el tablero lo frena al soltar; `assignMachine` no frena las máquinas de preprensa). Y en su tablero, un
// doble clic en «A CTP» manda UNA vez (con dos esperando, la segunda sube al lugar de la primera). Vuelta 1: escritas antes del cambio.
const ORDENES_GERMAN = () => [
  ordenK("P-0599", { stage: "ctp", client: "IMPRENTA LEON", product_type: "Volantes", categoria: "folletos" }),
  ordenK("P-0598", { stage: "ctp", client: "CERVECERIA MODELO", product_type: "Etiquetas", categoria: "etiquetas", created_at: haceH(130) }),
];
const escrituras = (s, t0) => s.peticiones.filter(x => x.t >= t0 && x.m !== "GET" && x.m !== "HEAD" && !esPerfil(x.ruta)
  && x.ruta !== "/rest/v1/rpc/log_wakeup_ack" && x.ruta !== "/rest/v1/notifications").map(x => x.m + " " + x.ruta);
await caso("ses-48-german-a-ctp-en-mantenimiento-no-manda", async ({ p, s }) => {
  s.filas = { orders: ORDENES_GERMAN(), maintenance_log: [{ id: "m-ctp", machine_id: "pp_ctp", started_at: haceH(1), ended_at: null, notes: "Cambio de lámpara", started_by: "german" }] };
  await abrirYEntrar(p, s, "german");
  await esperarMenu(p, /^Pendientes \(\d+\)$/); await despertar(p);
  await p.locator('button[title^="Pendientes"]').first().click(); await p.waitForTimeout(700);
  const ficha = p.locator('[role="button"][aria-label^="Orden P-0599"]').first();
  const b = ficha.getByRole("button", { name: /^A CTP/ });
  const hay = await b.count();
  const t0 = Date.now();
  if (hay) { await b.first().click(); await p.waitForTimeout(1200); }
  const esc = escrituras(s, t0), t = await texto(p);
  ok("ses-48-german-a-ctp-en-mantenimiento-no-manda", hay === 1 && esc.length === 0 && /CTP está en mantenimiento/.test(t),
    `la ficha de P-0599 ${hay ? "trae «A CTP»" : "NO trae «A CTP»"}; con CTP en mantenimiento: ${esc.length ? "SE MANDÓ (" + esc.join(", ") + ")" : "no se mandó"}`
    + `; ${/CTP está en mantenimiento/.test(t) ? "lo dice" : "NO dice por qué"}`);
});
// vuelta 3: la base contesta con error al mover la orden: la app lo dice y no canta «asignada»
await caso("ses-55-german-a-ctp-la-base-falla", async ({ p, s }) => {
  s.filas = { orders: ORDENES_GERMAN() }; s.rpcFalla = "move_order_in_queue";
  await abrirYEntrar(p, s, "german");
  await esperarMenu(p, /^Tablero/); await despertar(p);
  await p.locator('button[title="Tablero"]').first().click(); await p.waitForTimeout(900);
  const b = p.getByRole("button", { name: /^A CTP/ }).first();
  const hay = await b.count();
  if (hay) { await b.click(); await p.waitForTimeout(1800); }
  const t = await texto(p);
  // (lo que dice la app: «❌ P-0599 no pasó a la CTP: … El tablero se vuelve a leer de la base.»; el éxito: «… ya corre en la CTP» o «→ CTP, 2º en
  //  la fila». Corregida en la vuelta 3 de v10.84.94: buscaba «No se pudo» o «error», que la app no dice)
  const mal = /no pasó a la CTP/.test(t), canta = /ya corre en la CTP|→ CTP, \d+º en la fila/.test(t);
  ok("ses-55-german-a-ctp-la-base-falla", hay > 0 && mal && !canta,
    `con la base fallando, «A CTP»: ${mal ? "lo dice («" + (t.match(/[^.]*no pasó a la CTP[^.]*/) || [""])[0].trim().slice(0, 100) + "»)" : "NO dice que falló"}${canta ? " y CANTA que se asignó" : ""}`);
});
await caso("ses-49-german-doble-clic-a-ctp-una-vez", async ({ p, s }) => {
  s.filas = { orders: ORDENES_GERMAN() };
  await abrirYEntrar(p, s, "german");
  await esperarMenu(p, /^Tablero/); await despertar(p);
  await p.locator('button[title="Tablero"]').first().click(); await p.waitForTimeout(900);
  const b = p.getByRole("button", { name: /^A CTP/ }).first();
  const hay = await b.count();
  const t0 = Date.now();
  if (hay) { await b.dblclick(); await p.waitForTimeout(1500); }
  const mov = s.peticiones.filter(x => x.t >= t0 && x.ruta === "/rest/v1/rpc/move_order_in_queue").length;
  ok("ses-49-german-doble-clic-a-ctp-una-vez", hay > 0 && mov === 1,
    `el tablero de Germán ${hay ? "trae «A CTP»" : "NO trae «A CTP»"}; doble clic: ${mov} envío(s) a la cola de CTP`);
});

// ════════════════════════ «Te toca» y «Espera a otro» (v10.84.95) ════════════════════════
// La critique de «Mis Pendientes» (P1-B): la lista enseñaba lo de las etapas del rol, no lo que cada quien tiene que hacer. Lo que DEBE
// pasar: fichas sólo para lo que te toca; lo que espera a otro, plegado, un renglón por orden (dónde va, con quién, desde cuándo,
// «Recordar»); lo que se mueve en el Tablero, una línea; lo pausado, una línea que lleva a «En espera»; el menú cuenta lo que te toca; y
// el vendedor ve dónde van las suyas. Vuelta 1: escritas antes del cambio.
const fichasEnLaVista = p => p.evaluate(() => [...document.querySelectorAll('[role="button"][aria-label^="Orden "]')].map(x => x.getAttribute("aria-label").split(",")[0].replace("Orden ", "")));
const renglonesEspera = p => p.evaluate(() => [...document.querySelectorAll("[data-espera]")].map(x => x.getAttribute("data-espera") + " · " + x.innerText.replace(/\s+/g, " ")));
const abrirPendientes = async p => { await p.locator('button[title^="Pendientes"]').first().click(); await p.waitForTimeout(800); };
await caso("ses-50-noemi-lo-que-ya-valido-espera-a-otro", async ({ p, s }) => {
  s.filas = { orders: [ordenK("P-0905", { stage: "draft", validated_by_preprensa: true }), ordenK("P-0906", { stage: "draft" }), ordenK("P-0907", { stage: "design" })] };
  await abrirYEntrar(p, s, "noemi");
  await esperarMenu(p, /^Pendientes \(\d+\)$/); await despertar(p);
  const menu = await entradasDelMenu(p);
  await abrirPendientes(p);
  const fichas = await fichasEnLaVista(p);
  await p.locator("[data-espera-a-otro] summary").first().click().catch(() => {}); await p.waitForTimeout(300);
  const espera = await renglonesEspera(p);
  ok("ses-50-noemi-lo-que-ya-valido-espera-a-otro", menu.includes("Pendientes (2)") && fichas.includes("P-0906") && fichas.includes("P-0907") && !fichas.includes("P-0905")
    && espera.length === 1 && /^P-0905/.test(espera[0]) && /Gerardo/.test(espera[0]),
    `Noemí: el menú ${JSON.stringify(menu)}; fichas [${fichas.join(", ")}]; espera a otro: ${JSON.stringify(espera)}`);
});
await caso("ses-51-gerardo-lo-del-tablero-en-una-linea", async ({ p, s }) => {
  s.filas = { orders: [ordenK("P-0908", { stage: "ready" }), ordenK("P-0909", { stage: "ready", created_at: haceH(100) }), ordenK("P-0910", { stage: "packaging" })] };
  await abrirYEntrar(p, s, "gerardo");
  await esperarMenu(p, /^Pendientes \(\d+\)$/); await despertar(p);
  const menu = await entradasDelMenu(p);
  await abrirPendientes(p);
  const fichas = await fichasEnLaVista(p);
  const linea = ((await p.locator("[data-en-tablero]").first().innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  await p.locator("[data-en-tablero]").getByRole("button", { name: /Ir al Tablero/ }).click().catch(() => {}); await p.waitForTimeout(800);
  const v = await tituloDeLaVista(p);
  ok("ses-51-gerardo-lo-del-tablero-en-una-linea", menu.includes("Pendientes (1)") && JSON.stringify(fichas) === '["P-0910"]' && /\b2\b.*Tablero/.test(linea) && /Tablero de Producción/.test(v),
    `Gerardo: el menú ${JSON.stringify(menu)}; fichas [${fichas.join(", ")}]; la línea: «${linea}»; «Ir al Tablero» abre «${v}»`);
});
await caso("ses-52-genaro-ve-donde-van-las-suyas", async ({ p, s }) => {
  s.filas = { orders: [ordenK("P-0911", { stage: "in_production", created_by: "genaro", agent: "Genaro", current_machine: "off_pm74", machine_queue_position: 0 }),
    ordenK("P-0912", { stage: "proof_client", created_by: "genaro", agent: "Genaro" }), ordenK("P-0913", { stage: "maq_sent", order_type: "maquila", created_by: "lupita", agent: "Manuel" })] };
  await abrirYEntrar(p, s, "genaro");
  await esperarMenu(p, /^Pendientes \(\d+\)$/); await despertar(p);
  const menu = await entradasDelMenu(p);
  await abrirPendientes(p);
  const fichas = await fichasEnLaVista(p);
  await p.locator("[data-espera-a-otro] summary").first().click().catch(() => {}); await p.waitForTimeout(300);
  const espera = await renglonesEspera(p);
  ok("ses-52-genaro-ve-donde-van-las-suyas", menu.includes("Pendientes (1)") && JSON.stringify(fichas) === '["P-0912"]' && espera.length === 1 && /^P-0911/.test(espera[0]) && /Gerardo/.test(espera[0]),
    `Genaro: el menú ${JSON.stringify(menu)}; fichas [${fichas.join(", ")}]; espera a otro: ${JSON.stringify(espera)} (P-0913 no es suya)`);
});
await caso("ses-53-lo-pausado-en-una-linea", async ({ p, s }) => {
  s.filas = { orders: [ordenK("P-0914", { stage: "proof_client" }), ordenK("P-0915", { stage: "proof_client", snooze_reason: "Esperando que el cliente responda", snooze_stage: "proof_client", snooze_kind: "cliente", snoozed_by: "secretaria", snoozed_at: haceH(24 * 9) }),
    ordenK("P-0916", { stage: "maq_sent", order_type: "maquila", snooze_reason: "Esperando material", snooze_stage: "maq_sent", snooze_kind: "material", snoozed_by: "secretaria", snoozed_at: haceH(30) })] };
  await abrirYEntrar(p, s, "lupita");
  await esperarMenu(p, /^Pendientes \(\d+\)$/); await despertar(p);
  await abrirPendientes(p);
  const fichas = await fichasEnLaVista(p);
  const linea = ((await p.locator("[data-en-pausa]").first().innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  await p.locator("[data-en-pausa]").getByRole("button", { name: /En espera/ }).click().catch(() => {}); await p.waitForTimeout(800);
  const v = await tituloDeLaVista(p);
  ok("ses-53-lo-pausado-en-una-linea", JSON.stringify(fichas) === '["P-0914"]' && /\b2\b en pausa/.test(linea) && /9 días/.test(linea) && /En espera/.test(v),
    `Lupita: fichas [${fichas.join(", ")}] (las pausadas, sin ficha); la línea: «${linea}»; el botón abre «${v}»`);
});
// vuelta 3, por donde no se diseñó: las dos pantallas de Marcelo con un cliente de nombre larguísimo, la base que falla al leer, y el
// modo alterno de la pantalla (admin «Ver como rol»)
const LARGO = "GOBIERNO DEL ESTADO DE GUANAJUATO, SECRETARÍA DE EDUCACIÓN PÚBLICA DEL ESTADO, DIRECCIÓN GENERAL DE ADMINISTRACIÓN";
for (const [n, vp] of [["ses-56-noemi-espera-a-otro-a-1366", { width: 1366, height: 768 }], ["ses-56b-noemi-espera-a-otro-a-1920", { width: 1920, height: 1080 }]]) {
  await caso(n, async ({ p, s }) => {
    s.filas = { orders: [ordenK("P-0905", { stage: "draft", validated_by_preprensa: true, client: LARGO }), ordenK("P-0906", { stage: "draft", client: LARGO })] };
    await abrirYEntrar(p, s, "noemi");
    await esperarMenu(p, /^Pendientes \(\d+\)$/); await despertar(p);
    await abrirPendientes(p);
    await p.locator("[data-espera-a-otro] summary").first().click().catch(() => {}); await p.waitForTimeout(300);
    const m = await p.evaluate(() => { const r = document.querySelector('[data-espera="P-0905"]'); const b = r && r.getBoundingClientRect();
      return { ancho: document.documentElement.scrollWidth, vp: document.documentElement.clientWidth, renglon: b ? Math.round(b.right) : null, alto: b ? Math.round(b.height) : null }; });
    ok(n, m.renglon != null && m.ancho <= m.vp + 1 && m.renglon <= m.vp && m.alto <= 90,
      `a ${vp.width}: ancho ${m.ancho} de ${m.vp}; el renglón de P-0905 (cliente de ${LARGO.length} letras) termina en ${m.renglon} y mide ${m.alto} px de alto`);
  }, { viewport: vp });
}
await caso("ses-57-pendientes-sin-lectura-sin-grupos", async ({ p, s }) => {
  s.filas = { orders: "falla" };
  await abrirYEntrar(p, s, "noemi");
  const fallo = await esperarFalla(p); await despertar(p);
  const menu = await entradasDelMenu(p);
  await abrirPendientes(p);
  const t = await texto(p), grupos = await p.locator("[data-espera-a-otro], [data-en-tablero], [data-en-pausa]").count();
  // el renglón bajo «Mis Pendientes», sin cifras (decía «0 pendientes» desde antes de v10.84.95, y con ella «0 te tocan»)
  const sub = ((await p.locator("h2 + p").first().innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  ok("ses-57-pendientes-sin-lectura-sin-grupos", fallo && menu.includes("Pendientes") && grupos === 0 && /No se pudieron leer tus pendientes/.test(t) && !/\d/.test(sub),
    `con la lectura caída: el menú ${JSON.stringify(menu)}; ${grupos} grupos a la vista; ${/No se pudieron leer tus pendientes/.test(t) ? "dice que no pudo leer" : "NO dice que no pudo leer"}; el renglón de arriba: «${sub}»`);
});
await caso("ses-58-admin-ver-como-noemi", async ({ p, s }) => {
  s.filas = { orders: [ordenK("P-0905", { stage: "draft", validated_by_preprensa: true }), ordenK("P-0906", { stage: "draft" }), ordenK("P-0907", { stage: "design" })] };
  await abrirYEntrar(p, s, "marcelo");
  await esperarMenu(p, /^Pendientes \(\d+\)$/); await despertar(p);
  await abrirPendientes(p);
  const todas = await fichasEnLaVista(p);
  await p.getByRole("button", { name: "Noemí", exact: true }).first().click(); await p.waitForTimeout(600);
  const comoNoemi = await fichasEnLaVista(p);
  await p.locator("[data-espera-a-otro] summary").first().click().catch(() => {}); await p.waitForTimeout(300);
  const espera = await renglonesEspera(p);
  ok("ses-58-admin-ver-como-noemi", todas.length === 3 && JSON.stringify([...comoNoemi].sort()) === '["P-0906","P-0907"]' && espera.length === 1 && /^P-0905/.test(espera[0]),
    `admin: fichas [${todas.join(", ")}]; como Noemí: [${comoNoemi.join(", ")}] y espera a otro ${JSON.stringify(espera)}`);
});
// vuelta 4: la primera lectura tarda: mientras, «Leyendo de la base…» sin cifras ni grupos; ya leído, las cifras
await caso("ses-59-pendientes-leyendo-sin-cifras", async ({ p, s }) => {
  s.filas = { orders: [ordenK("P-0905", { stage: "draft", validated_by_preprensa: true }), ordenK("P-0906", { stage: "draft" })] }; s.retraso = { orders: 4000 };   // (por página: la app pide dos, la segunda vacía)
  await abrirYEntrar(p, s, "noemi");
  await abrirPendientes(p);
  const t1 = await texto(p), grupos = await p.locator("[data-espera-a-otro], [data-en-tablero], [data-en-pausa]").count();
  const sub1 = ((await p.locator("h2 + p").first().innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  const leido = await p.waitForFunction(() => [...document.querySelectorAll("button[title]")].some(b => /^Pendientes \(\d+\)$/.test(b.title)), null, { timeout: 40000, polling: 200 })
    .then(() => true, () => false);
  await despertar(p);
  const t2 = await texto(p);
  ok("ses-59-pendientes-leyendo-sin-cifras", /Leyendo/.test(t1) && !/\d/.test(sub1) && grupos === 0 && leido && /1 te toca/.test(t2),
    `leyendo: ${/Leyendo/.test(t1) ? "lo dice" : "NO dice que está leyendo"}; el renglón de arriba: «${sub1}», ${grupos} grupos; ya leído: ${(t2.match(/\d+ te tocan?[^·]*(· [^·]+)?/) || ["(sin cifras)"])[0].slice(0, 60)}`);
});
// ════════════════════════ un error de lectura no es permiso (v10.84.96) ════════════════════════
// La critique del flujo de facturas de Karla (13-oct, P1): en P-0544 la lectura de las facturas sin orden falló y la app siguió a
// `assign_invoice` (F-90, el 50% ya pagado, se habría cobrado dos veces). Con la app entera: Karla abre el folio anticipado de una orden en
// máquina con esa lectura fallando; lo que DEBE pasar: lo dice, no deja seguir, y no se intenta asignar. Vuelta 1: escrita antes.
await caso("ses-60-folio-anticipado-sin-lectura-no-asigna", async ({ p, s }) => {
  s.filas = { orders: [ordenK("P-0919", { stage: "in_production", client: "DISEÑO EN ESTRUCTURAS DE EXPOSICION", product_type: "Formatos", price: 12000, quantity: 2000,
    current_machine: "off_pm74", machine_queue_position: 0 })] };
  s.rpcFalla = "list_linkable_invoices_for_order";
  s.rpcRespuestas = { get_folio_emitter_enabled: true };   // el sistema asigna el folio (si no, la ventana lo pide a mano y no se llega a confirmar)
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  await p.locator('button[title="Todas"]').first().click(); await p.waitForTimeout(800);
  // (la ficha se abre con Enter, como dice su nombre: un clic al centro cae en «Recordar a Gerardo»)
  await p.locator('[role="button"][aria-label^="Orden P-0919"]').first().focus(); await p.keyboard.press("Enter"); await p.waitForTimeout(800);
  await p.getByRole("button", { name: /Más acciones/ }).first().click(); await p.waitForTimeout(300);
  await p.getByRole("menuitem", { name: /Asignar folio anticipado/ }).first().click(); await p.waitForTimeout(1500);
  const dlg = p.getByRole("dialog", { name: /Folio anticipado/ });
  const dice = /No pude revisar si/.test((await dlg.innerText().catch(() => "")) || "");
  await dlg.getByRole("button", { name: "Factura", exact: true }).click().catch(() => {}); await p.waitForTimeout(300);
  await dlg.getByLabel("Cliente paga adelantado").check().catch(() => {});
  await dlg.getByRole("button", { name: "No pagada", exact: true }).click().catch(() => {}); await p.waitForTimeout(300);
  const seguir = dlg.getByRole("button", { name: "Continuar" });
  const apagado = await seguir.isDisabled().catch(() => false);
  if (!apagado) { await seguir.click().catch(() => {}); await p.waitForTimeout(400); await dlg.getByRole("button", { name: "Confirmar folio" }).click().catch(() => {}); await p.waitForTimeout(2000); }
  const asignar = s.peticiones.filter(x => x.ruta === "/rest/v1/rpc/assign_invoice").length;
  ok("ses-60-folio-anticipado-sin-lectura-no-asigna", dice && apagado && asignar === 0,
    `con la lectura de las facturas sin orden fallando: ${dice ? "lo dice" : "NO lo dice"}; «Continuar» ${apagado ? "apagado" : "PRENDIDO"}; intentos de asignar: ${asignar}`);
});
// ════════════════════════ las puertas saben de su OC (v10.84.97) ════════════════════════
// La critique del flujo de facturas de Karla (13-oct, P1): las 4 fichas de PORTLAND en «Por foliar» no decían que eran de OC-0960, y la OC
// no decía que F-143 y F-155 (hechas sin orden) suman exacto lo que falta. Vuelta 1: escritas antes del cambio.
const PORTLAND = () => {
  const o = (pn, price, x = {}) => ordenK(pn, { stage: "salidas", client: "PORTLAND LEATHER", client_company: "PORTLAND LEATHER", product_type: "ETIQUETA PLG",
    categoria: "etiquetas", price, quantity: 10000, purchase_order_id: "OC-0960", ...x });
  // (P-0631 va en su OC «simple», como toda orden suelta en producción: una OC de UNA orden no lleva la marca)
  return { orders: [o("P-0592", 11200), o("P-0593", 8800), o("P-0594", 11200), o("P-0595", 8800),
      ordenK("P-0631", { stage: "salidas", client: "TRANSPORTES CASTORES DE BAJA", purchase_order_id: "OC-0957" })],
    purchase_orders: [{ id: "OC-0960", client: "PORTLAND LEATHER", client_id: "c1", status: "open", total: 40000, is_simple_oc: false, is_web_oc: false,
      created_at: haceH(200), created_by: "secretaria", vendedor: "Genaro" },
      { id: "OC-0957", client: "TRANSPORTES CASTORES DE BAJA", client_id: "c2", status: "in_progress", total: 14260, is_simple_oc: true, is_web_oc: false,
      created_at: haceH(150), created_by: "secretaria", vendedor: "Genaro" }] };
};
const F143_F155 = [{ doc_number: "F-143", doc_type: "factura", amount: 3066.78, issued_date: "2026-10-09", dias_sin_orden: 4, monto_cuadra: false },
  { doc_number: "F-155", doc_type: "factura", amount: 43333.22, issued_date: "2026-10-11", dias_sin_orden: 2, monto_cuadra: false }];
await caso("ses-61-karla-la-ficha-dice-su-oc", async ({ p, s }) => {
  s.filas = PORTLAND();
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes \(\d+\)$/); await despertar(p);
  await p.locator('button[title^="Pendientes"]').first().click(); await p.waitForTimeout(800);
  const fichas = await p.locator("[data-oc-de-la-ficha]").allInnerTexts().catch(() => []);
  const t = await texto(p);
  const repetido = /PORTLAND LEATHER · PORTLAND LEATHER/.test(t);
  if (fichas.length) { await p.locator("[data-oc-de-la-ficha]").first().click(); await p.waitForTimeout(1200); }
  const t2 = await texto(p), detalle = await p.getByRole("dialog").count();   // (la marca va dentro de la ficha: su clic no abre la orden)
  ok("ses-61-karla-la-ficha-dice-su-oc", fichas.length === 4 && fichas.every(x => /OC-0960 · 4 órdenes/.test(x)) && !repetido && /OC-0960/.test(t2) && /Productos \(4\)/.test(t2) && detalle === 0,
    `fichas con su OC: ${JSON.stringify(fichas)} (P-0631, en su OC de una, sin); nombre repetido: ${repetido}; al tocarla: ${/Productos \(4\)/.test(t2) ? "abre OC-0960" : "NO abre la OC"}${detalle ? " y ABRE el detalle de la orden" : ""}`);
});
await caso("ses-62-la-oc-dice-que-sus-facturas-sin-orden-suman", async ({ p, s }) => {
  s.filas = PORTLAND(); s.rpcRespuestas = { list_linkable_invoices_for_oc: F143_F155, get_folio_emitter_enabled: true };
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  await p.locator('button[title^="Órdenes de Compra"]').first().click(); await p.waitForTimeout(800);
  await p.getByText("OC-0960", { exact: false }).first().click(); await p.waitForTimeout(1200);
  const aviso = ((await p.locator("[data-sin-orden-de-la-oc]").first().innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  const b = p.getByRole("button", { name: /Ligar en el plan matriz/ });
  const hay = await b.count();
  if (hay) { await b.click(); await p.waitForTimeout(1500); }
  const plan = /Plan matriz de facturación/.test(await texto(p));
  ok("ses-62-la-oc-dice-que-sus-facturas-sin-orden-suman", /F-143/.test(aviso) && /F-155/.test(aviso) && /46,400\.00/.test(aviso) && /justo lo que falta/.test(aviso) && hay === 1 && plan,
    `el aviso: «${aviso.slice(0, 200)}»; «Ligar en el plan matriz» ${hay ? "abre " + (plan ? "el plan" : "OTRA cosa") : "NO está"}`);
});
// vuelta 3, por donde no se diseñó: la lectura que falla (y «Reintentar»), una orden todavía en la planta, facturas que no suman, otro rol,
// una orden cancelada en la OC, la búsqueda, y la otra pantalla de Marcelo
const abrirOC = async (p, quien, s) => {
  await abrirYEntrar(p, s, quien);
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  await p.locator('button[title^="Órdenes de Compra"]').first().click(); await p.waitForTimeout(800);
  await p.getByText("OC-0960", { exact: false }).first().click(); await p.waitForTimeout(1500);
};
const avisoOC = async p => ((await p.locator("[data-sin-orden-de-la-oc]").first().innerText().catch(() => "")) || "").replace(/\s+/g, " ");
await caso("ses-63-la-oc-sin-lectura-lo-dice", async ({ p, s }) => {
  s.filas = PORTLAND(); s.rpcFalla = "list_linkable_invoices_for_oc";
  await abrirOC(p, "karla", s);
  const t1 = await texto(p), dice = /No pude revisar si PORTLAND LEATHER tiene facturas hechas sin orden/.test(t1), aviso1 = await p.locator("[data-sin-orden-de-la-oc]").count();
  s.rpcFalla = null; s.rpcRespuestas = { list_linkable_invoices_for_oc: F143_F155 };
  await p.getByRole("button", { name: "Reintentar" }).first().click().catch(() => {}); await p.waitForTimeout(1500);
  const aviso2 = await avisoOC(p);
  ok("ses-63-la-oc-sin-lectura-lo-dice", dice && aviso1 === 0 && /F-143/.test(aviso2) && /justo lo que falta/.test(aviso2),
    `sin la lectura: ${dice ? "lo dice" : "NO lo dice"} (aviso de facturas: ${aviso1}); con «Reintentar» y la base de vuelta: «${aviso2.slice(0, 120)}»`);
});
await caso("ses-64-la-oc-con-una-en-la-planta", async ({ p, s }) => {
  const f = PORTLAND(); f.orders[3] = { ...f.orders[3], stage: "packaging" };
  s.filas = f; s.rpcRespuestas = { list_linkable_invoices_for_oc: F143_F155 };
  await abrirOC(p, "karla", s);
  const aviso = await avisoOC(p), b = await p.getByRole("button", { name: /Ligar en el plan matriz/ }).count();
  const plan = await p.getByRole("button", { name: /^Plan matriz$/ }).count();
  // (v10.84.101: el plan ya abre antes de Salidas, con anticipadas; antes afirmaba «El plan abre cuando todas lleguen a Salidas» y sin el botón)
  ok("ses-64-la-oc-con-una-en-la-planta", /F-155/.test(aviso) && /van anticipadas en el plan/.test(aviso) && b === 1 && plan === 1,
    `con P-0595 en Empaque: «${aviso.slice(0, 220)}»; «Ligar en el plan matriz»: ${b}; «Plan matriz» en la barra: ${plan}`);
});
await caso("ses-65-la-oc-con-una-que-no-suma", async ({ p, s }) => {
  s.filas = PORTLAND(); s.rpcRespuestas = { list_linkable_invoices_for_oc: [F143_F155[0]] };
  await abrirOC(p, "karla", s);
  const aviso = await avisoOC(p), b = await p.getByRole("button", { name: /Ligar en el plan matriz/ }).count();
  ok("ses-65-la-oc-con-una-que-no-suma", /F-143/.test(aviso) && !/justo lo que falta/.test(aviso) && /lígala en el plan matriz/.test(aviso) && b === 1,
    `sólo F-143 (no suma la OC): «${aviso.slice(0, 200)}»; «Ligar en el plan matriz»: ${b}`);
});
await caso("ses-66-la-oc-de-lupita-sin-aviso-ni-lectura", async ({ p, s }) => {
  s.filas = PORTLAND(); s.rpcRespuestas = { list_linkable_invoices_for_oc: F143_F155 };
  await abrirOC(p, "lupita", s);
  const aviso = await p.locator("[data-sin-orden-de-la-oc]").count(), lecturas = s.peticiones.filter(x => x.ruta === "/rest/v1/rpc/list_linkable_invoices_for_oc").length;
  const abierta = /Productos \(4\)/.test(await texto(p));
  ok("ses-66-la-oc-de-lupita-sin-aviso-ni-lectura", abierta && aviso === 0 && lecturas === 0, `Lupita en OC-0960 (${abierta ? "abierta" : "NO abrió"}): aviso ${aviso}, lecturas de facturas sin orden ${lecturas} (no factura)`);
});
await caso("ses-67-la-cancelada-no-cuenta-y-la-busqueda-no-cambia-la-cuenta", async ({ p, s }) => {
  const f = PORTLAND(); f.orders.push(ordenK("P-0596", { stage: "cancelled", client: "PORTLAND LEATHER", client_company: "PORTLAND LEATHER", purchase_order_id: "OC-0960", cancelled_at: haceH(5) }));
  s.filas = f;
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes \(\d+\)$/); await despertar(p);
  await p.locator('button[title^="Pendientes"]').first().click(); await p.waitForTimeout(800);
  const todas = await p.locator("[data-oc-de-la-ficha]").allInnerTexts().catch(() => []);
  await p.getByPlaceholder("Buscar orden...").first().fill("P-0592"); await p.waitForTimeout(900);
  const buscando = await p.locator("[data-oc-de-la-ficha]").allInnerTexts().catch(() => []);
  ok("ses-67-la-cancelada-no-cuenta-y-la-busqueda-no-cambia-la-cuenta", todas.length === 4 && todas.every(x => /OC-0960 · 4 órdenes/.test(x)) && buscando.length === 1 && /OC-0960 · 4 órdenes/.test(buscando[0]),
    `con P-0596 cancelada: ${JSON.stringify(todas)}; buscando P-0592: ${JSON.stringify(buscando)}`);
});
for (const [n, vp] of [["ses-68-la-marca-de-la-oc-cabe-a-1366", { width: 1366, height: 768 }], ["ses-68b-la-marca-de-la-oc-cabe-a-1920", { width: 1920, height: 1080 }]]) {
  await caso(n, async ({ p, s }) => {
    s.filas = PORTLAND();
    await abrirYEntrar(p, s, "karla");
    await esperarMenu(p, /^Pendientes \(\d+\)$/); await despertar(p);
    await p.locator('button[title^="Pendientes"]').first().click(); await p.waitForTimeout(800);
    const r = await p.evaluate(() => [...document.querySelectorAll("[data-oc-de-la-ficha]")].map(b => { let f = b.parentElement; while (f && !/14px/.test(getComputedStyle(f).borderRadius)) f = f.parentElement;
      const a = b.getBoundingClientRect(), c = f ? f.getBoundingClientRect() : null; return c ? (a.left >= c.left - 0.5 && a.right <= c.right + 0.5 && a.height < 40) : false; }));
    const ancho = await p.evaluate(() => document.documentElement.scrollWidth);
    // con el teclado: Enter en la marca lleva a la OC y no abre la orden
    await p.locator("[data-oc-de-la-ficha]").first().focus(); await p.keyboard.press("Enter"); await p.waitForTimeout(1200);
    const oc = /Productos \(4\)/.test(await texto(p)), detalle = await p.getByRole("dialog").count();
    ok(n, r.length === 4 && r.every(Boolean) && ancho <= vp.width && oc && detalle === 0, `marcas dentro de su ficha y en un renglón: ${JSON.stringify(r)}; ancho ${ancho}; Enter en la marca: ${oc ? "abre OC-0960" : "NO abre la OC"}${detalle ? " y ABRE la orden" : ""}`);
  }, { viewport: vp });
}
// ════════════════════════ el dinero con AA (v10.84.99) ════════════════════════
// La critique del flujo de facturas de Karla (13-oct, P1): el importe verde de cada ficha y «Asignar Folio y Entregar» (blanco sobre verde)
// daban 3.05:1; la barra de la OC, cuatro botones rellenos, uno con degradado. Se mide en la app entera, como se ve. Vuelta 1: escritas antes.
const CONTRASTE = () => {
  const nums = c => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const fondo = el => { const capas = []; for (let x = el; x; x = x.parentElement) { const v = nums(getComputedStyle(x).backgroundColor); if (v.length === 3 || (v.length === 4 && v[3] >= 0.999)) { capas.push([v[0], v[1], v[2], 1]); break; } if (v.length === 4 && v[3] > 0) capas.push(v); }
    let c = [255, 255, 255]; for (let i = capas.length - 1; i >= 0; i--) { const [r, g, b, a] = capas[i]; c = [r * a + c[0] * (1 - a), g * a + c[1] * (1 - a), b * a + c[2] * (1 - a)]; } return c; };
  window.__cr = el => { const lb = lum(fondo(el)), lt = lum(nums(getComputedStyle(el).color).slice(0, 3)); return +((Math.max(lb, lt) + 0.05) / (Math.min(lb, lt) + 0.05)).toFixed(2); };
  window.__relleno = el => lum(fondo(el)) < 0.4;
};
const COLA_AA = () => {
  const f = PORTLAND();
  f.orders[0] = { ...f.orders[0], due_date: "2026-10-01" };   // vencida
  f.orders.push(ordenK("P-0640", { stage: "salidas", snooze_reason: "Esperando que el cliente pida factura", snooze_stage: "salidas", snooze_kind: "awaiting_client_invoice", snoozed_by: "karla", snoozed_at: haceH(5) }));
  f.orders.push(ordenK("P-0641", { stage: "delivered", client: "HAKUNA", client_company: "HAKUNA", price: 10000, quantity: 1000, delivered_at: haceH(48) }));
  f.order_invoice_splits = [
    { id: "s1", order_id: "OP-P-0641", position: 1, doc_type: "factura", folio: "F-9001", amount_portion: 6000, qty_portion: 600, cancelled_at: null, created_at: haceH(48) },
    { id: "s2", order_id: "OP-P-0641", position: 2, doc_type: "por_facturar", folio: null, amount_portion: 4000, qty_portion: 400, cancelled_at: null, created_at: haceH(48) }];
  return f;
};
await caso("ses-69-la-cola-de-karla-con-aa", async ({ p, s }) => {
  s.filas = COLA_AA();
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes \(\d+\)$/); await despertar(p);
  await p.locator('button[title^="Pendientes"]').first().click(); await p.waitForTimeout(900);
  await p.evaluate(CONTRASTE);
  const r = await p.evaluate(() => {
    const de = sel => [...document.querySelectorAll(sel)];
    return {
      importe: de("div,span").filter(d => d.children.length === 0 && /^\$[\d,]+\.\d{2}$/.test(d.textContent.trim())).map(window.__cr),   // (v10.84.106: el importe va en su <span>, junto a «sin IVA»)
      botones: de("button").filter(b => /Asignar Folio y Entregar/.test(b.textContent)).map(window.__cr),
      entrega: de("div").filter(d => /^Entrega:/.test(d.textContent.trim())).map(window.__cr),
      faltan: de("div").filter(d => /^Faltan \$/.test(d.textContent.trim())).map(window.__cr),
      cuenta: de("summary").filter(x => /Por facturar en partes/.test(x.textContent)).map(x => x.querySelector("span")).filter(Boolean).map(window.__cr),
    };
  });
  const todos = [...r.importe, ...r.botones, ...r.entrega, ...r.faltan, ...r.cuenta], repetido = /HAKUNA · HAKUNA/.test(await texto(p));
  ok("ses-69-la-cola-de-karla-con-aa", r.importe.length >= 5 && r.botones.length === 5 && r.entrega.length >= 1 && r.faltan.length === 1 && r.cuenta.length === 1 && todos.every(x => x >= 4.5) && !repetido,
    `contraste (AA pide 4.5): importes ${JSON.stringify(r.importe)} · «Asignar Folio y Entregar» ${JSON.stringify(r.botones)} · entrega vencida ${JSON.stringify(r.entrega)} · «Faltan» ${JSON.stringify(r.faltan)} · la cuenta de partes ${JSON.stringify(r.cuenta)}${repetido ? " · el cliente SALE dos veces en la tarjeta de partes" : ""}`);
});
await caso("ses-70-la-barra-de-la-oc-con-aa", async ({ p, s }) => {
  s.filas = PORTLAND(); s.rpcRespuestas = { list_linkable_invoices_for_oc: [] };
  await abrirOC(p, "karla", s);
  await p.evaluate(CONTRASTE);
  const r = await p.evaluate(() => [...document.querySelectorAll("button")].filter(b => /^(Asignar folio|Pre-asignar folio|Plan matriz|Agregar Producto Existente)$/.test(b.textContent.trim()))
    .map(b => ({ t: b.textContent.trim(), cr: window.__cr(b), degradado: getComputedStyle(b).backgroundImage !== "none", relleno: window.__relleno(b) })));
  const rellenos = r.filter(x => x.relleno).map(x => x.t);
  ok("ses-70-la-barra-de-la-oc-con-aa", r.length === 4 && r.every(x => x.cr >= 4.5 && !x.degradado) && JSON.stringify(rellenos) === '["Asignar folio"]',
    `${r.map(x => x.t + " " + x.cr + (x.degradado ? " (DEGRADADO)" : "") + (x.relleno ? " (relleno)" : "")).join(" · ")}`);
});
// la medida con ancho y sin alto («3×nullcm» en las 4 órdenes de OC-0960, en la OC y en el detalle)
await caso("ses-71-la-medida-sin-null", async ({ p, s }) => {
  const f = PORTLAND(); f.orders = f.orders.map(o => o.purchase_order_id === "OC-0960" ? { ...o, paper_type: "AUTOADHERIBLE", width_cm: 3, height_cm: null } : o);
  s.filas = f; s.rpcRespuestas = { list_linkable_invoices_for_oc: [] };
  await abrirOC(p, "karla", s);
  const enLaOC = await texto(p);
  await p.locator('[role="button"][aria-label^="Orden P-0592"]').first().focus().catch(() => {}); await p.keyboard.press("Enter"); await p.waitForTimeout(1000);
  const detalle = ((await p.getByRole("dialog").first().innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  ok("ses-71-la-medida-sin-null", !/null/.test(enLaOC) && /3 cm de ancho/.test(enLaOC) && !/null/.test(detalle) && /3 cm de ancho/.test(detalle),
    `en la OC: ${(enLaOC.match(/AUTOADHERIBLE[^·]{0,40}/) || ["(sin papel)"])[0]} · en el detalle: ${(detalle.match(/medidas.{0,30}/i) || ["(sin medidas)"])[0]}`);
});
// vuelta 3: la medida también en los pedidos web (un carrito de dos, WebCartChildRow, y uno suelto, WebOrdersBandeja): lo compartido, en cada uso
await caso("ses-72-la-medida-en-los-pedidos-web", async ({ p, s }) => {
  const w = (pn, x) => ordenK(pn, { stage: "web_pending", paper_type: "COUCHÉ", width_cm: 3, height_cm: null, web_folio: "W-" + pn.slice(2), ...x });
  s.filas = { orders: [w("P-0701", { cart_folio: "C-0101" }), w("P-0702", { cart_folio: "C-0101" }), w("P-0703", {})] };
  await abrirYEntrar(p, s, "lupita");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  await p.locator('button[title^="Pedidos Web"]').first().click(); await p.waitForTimeout(900);
  const t = await texto(p), veces = (t.match(/3 cm de ancho/g) || []).length;
  ok("ses-72-la-medida-en-los-pedidos-web", !/null/.test(t) && veces >= 3, `«3 cm de ancho» ${veces} veces · ${/null/.test(t) ? "TODAVÍA dice null" : "sin null"}`);
});
// ════════════════════════ el dinero en verde, con AA en toda la app (v10.84.102) ════════════════════════
// La revisión en producción de v10.84.99 encontró los importes de «En Maquila» al pie de la vista de Karla a 3.0:1; el mismo verde en el total
// de la OC y su lista (la critique: «lo que carga dinero no pasa AA en la cola y en la OC»). Vuelta 1: escritas antes del cambio.
const importesBajos = p => p.evaluate(() => [...document.querySelectorAll("div,span,b")].filter(d => d.children.length === 0 && /^\$[\d,]+\.\d{2}$/.test(d.textContent.trim()))
  .map(d => window.__cr(d)).filter(x => x < 4.5));
await caso("ses-73-el-total-de-la-oc-con-aa", async ({ p, s }) => {
  s.filas = PORTLAND(); s.rpcRespuestas = { list_linkable_invoices_for_oc: [] };
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  await p.locator('button[title^="Órdenes de Compra"]').first().click(); await p.waitForTimeout(900);
  await p.evaluate(CONTRASTE);
  const lista = await importesBajos(p), enLista = await p.evaluate(() => [...document.querySelectorAll("div,span,b")].filter(d => d.children.length === 0 && /^\$[\d,]+\.\d{2}$/.test(d.textContent.trim())).length);
  await p.getByText("OC-0960", { exact: false }).first().click(); await p.waitForTimeout(1200);
  await p.evaluate(CONTRASTE);
  const detalle = await importesBajos(p);
  ok("ses-73-el-total-de-la-oc-con-aa", enLista > 0 && lista.length === 0 && detalle.length === 0, `importes bajo AA: en la lista ${JSON.stringify(lista)} (de ${enLista}) · en el detalle ${JSON.stringify(detalle)}`);
});
await caso("ses-74-en-maquila-con-aa", async ({ p, s }) => {
  s.filas = { orders: [ordenK("P-0750", { stage: "maq_sent", order_type: "maquila", maq_price: 4260, price: 3000, maquila_provider: "SERIGRAFÍA LÓPEZ", maq_provider: "SERIGRAFÍA LÓPEZ" }),
    ordenK("P-0751", { stage: "salidas" })] };
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  await p.locator('button[title^="Pendientes"]').first().click(); await p.waitForTimeout(900);
  await p.evaluate(CONTRASTE);
  const maq = await p.evaluate(() => { const sec = [...document.querySelectorAll("span")].find(x => /^En Maquila$/.test(x.textContent.trim())); const caja = sec && sec.closest("div[style*='border-radius: 16px']");
    return caja ? [...caja.querySelectorAll("div,span")].filter(d => d.children.length === 0 && /^\$[\d,]+\.\d{2}$/.test(d.textContent.trim())).map(d => window.__cr(d)) : null; });
  ok("ses-74-en-maquila-con-aa", Array.isArray(maq) && maq.length > 0 && maq.every(x => x >= 4.5), `importes de «En Maquila»: ${JSON.stringify(maq)}`);
});
// ════════════════════════ lo menor de la pasada 1 (v10.84.103) ════════════════════════
// La critique del flujo de facturas de Karla (13-oct): Karla entraba al Dashboard; la lista de OC escondía las de un solo producto (Hotsson:
// OC-0944 y OC-0949) sin un «ver todas»; «Nueva OC» se cerraba con un clic fuera aunque tuviera datos y «Crear OC» apagado sin porqué;
// «Agregar Producto Existente» sin rol de diálogo. Vuelta 1: escritas antes del cambio.
const HOTSSON_Y_PORTLAND = () => {
  const f = PORTLAND();
  f.orders.push(ordenK("P-0621", { stage: "in_production", client: "INMOBILIARIA HOTSSON", client_id: "c3", purchase_order_id: "OC-0944", price: 80370, quantity: 9000 }));
  f.purchase_orders.push({ id: "OC-0944", client: "INMOBILIARIA HOTSSON", client_id: "c3", status: "in_progress", total: 80370, is_simple_oc: true, is_web_oc: false,
    created_at: haceH(100), created_by: "secretaria", vendedor: "Genaro" });
  return f;
};
await caso("ses-75-karla-entra-a-su-cola", async ({ p, s }) => {
  s.filas = PORTLAND();
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p); await p.waitForTimeout(500);
  const v = await tituloDeLaVista(p);
  ok("ses-75-karla-entra-a-su-cola", /Pendientes de Folio/.test(v), `al entrar, Karla ve «${v}»`);
});
await caso("ses-76-las-oc-de-un-solo-producto", async ({ p, s }) => {
  s.filas = HOTSSON_Y_PORTLAND(); s.rpcRespuestas = { list_linkable_invoices_for_oc: [] };
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  await p.locator('button[title^="Órdenes de Compra"]').first().click(); await p.waitForTimeout(900);
  const antes = await p.getByText("OC-0944", { exact: false }).count();
  const casilla = p.getByLabel(/Ver también las de un solo producto/), hay = await casilla.count();
  if (hay) { await casilla.check(); await p.waitForTimeout(500); }
  const despues = await p.getByText("OC-0944", { exact: false }).count();
  if (despues) { await p.getByText("OC-0944", { exact: false }).first().click(); await p.waitForTimeout(1200); }
  const nota = await p.locator("[data-oc-simple]").count(), agregar = await p.getByRole("button", { name: /Agregar Producto Existente/ }).count();
  ok("ses-76-las-oc-de-un-solo-producto", antes === 0 && hay === 1 && despues > 0 && nota === 1 && agregar === 0,
    `OC-0944 antes ${antes} · casilla ${hay} · después ${despues} · en OC-0944: la nota ${nota}, «Agregar Producto Existente» ${agregar}`);
});
await caso("ses-77-nueva-oc-no-se-pierde", async ({ p, s }) => {
  s.filas = PORTLAND();
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  await p.locator('button[title^="Órdenes de Compra"]').first().click(); await p.waitForTimeout(800);
  await p.getByRole("button", { name: /\+ Nueva OC/ }).first().click(); await p.waitForTimeout(500);
  const dlg = p.getByRole("dialog", { name: /Nueva Orden de Compra/ });
  const porque = /Falta el cliente/.test((await dlg.innerText().catch(() => "")) || "");
  await dlg.locator("input").first().fill("CLIENTE DE PRUEBA"); await p.waitForTimeout(300);
  await p.mouse.click(5, 5); await p.waitForTimeout(400);
  const q = p.getByRole("dialog", { name: /¿Cerrar sin crear la OC\?/ }), pregunta = await q.count();
  if (pregunta) { await q.getByRole("button", { name: "Seguir capturando" }).click(); await p.waitForTimeout(300); }
  const sigue = await dlg.count(), valor = sigue ? await dlg.locator("input").first().inputValue().catch(() => "") : "";
  ok("ses-77-nueva-oc-no-se-pierde", porque && pregunta === 1 && sigue === 1 && valor === "CLIENTE DE PRUEBA",
    `sin cliente dice por qué: ${porque} · clic fuera con algo capturado: ${pregunta ? "pregunta" : "NO pregunta"} · la forma ${sigue ? "sigue con «" + valor + "»" : "SE CERRÓ"}`);
});
await caso("ses-78-agregar-existente-es-dialogo", async ({ p, s }) => {
  s.filas = PORTLAND(); s.rpcRespuestas = { list_linkable_invoices_for_oc: [] };
  await abrirOC(p, "karla", s);
  await p.getByRole("button", { name: /Agregar Producto Existente/ }).first().click(); await p.waitForTimeout(500);
  const d = await p.getByRole("dialog", { name: "Agregar Producto Existente" }).count();
  ok("ses-78-agregar-existente-es-dialogo", d === 1, `diálogo con nombre: ${d}`);
});
// vuelta 3 (v10.84.103), por donde no se diseñó: Esc en vez del clic fuera, la forma vacía, y el vendedor dueño de la OC (la base no lo deja mover)
const nuevaOC = async (p, s) => {
  s.filas = PORTLAND();
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  await p.locator('button[title^="Órdenes de Compra"]').first().click(); await p.waitForTimeout(800);
  await p.getByRole("button", { name: /\+ Nueva OC/ }).first().click(); await p.waitForTimeout(500);
  return p.getByRole("dialog", { name: /Nueva Orden de Compra/ });
};
await caso("ses-79-nueva-oc-esc-pregunta", async ({ p, s }) => {
  const dlg = await nuevaOC(p, s);
  await dlg.locator("input").first().fill("CLIENTE DE PRUEBA"); await p.waitForTimeout(300);
  await dlg.locator("#createoc-modal-title").click(); await p.waitForTimeout(200);   // fuera del campo (en un campo, Esc es del campo)
  await p.keyboard.press("Escape"); await p.waitForTimeout(400);
  const q = p.getByRole("dialog", { name: /¿Cerrar sin crear la OC\?/ }), pregunta = await q.count();
  if (pregunta) { await p.keyboard.press("Escape"); await p.waitForTimeout(400); }
  const quedaPregunta = await q.count(), sigue = await dlg.count(), valor = sigue ? await dlg.locator("input").first().inputValue().catch(() => "") : "";
  ok("ses-79-nueva-oc-esc-pregunta", pregunta === 1 && quedaPregunta === 0 && sigue === 1 && valor === "CLIENTE DE PRUEBA",
    `Esc con algo capturado: ${pregunta ? "pregunta" : "NO pregunta"} · Esc en la pregunta: ${quedaPregunta ? "la pregunta SIGUE" : "se va"} · la forma ${sigue ? "sigue con «" + valor + "»" : "SE CERRÓ"}`);
});
await caso("ses-80-nueva-oc-vacia-cierra-sin-preguntar", async ({ p, s }) => {
  const dlg = await nuevaOC(p, s);
  await p.mouse.click(5, 5); await p.waitForTimeout(400);
  const pregunta = await p.getByRole("dialog", { name: /¿Cerrar sin crear la OC\?/ }).count(), sigue = await dlg.count();
  ok("ses-80-nueva-oc-vacia-cierra-sin-preguntar", pregunta === 0 && sigue === 0, `sin nada capturado, el clic fuera: ${pregunta ? "PREGUNTA" : "no pregunta"} · la forma ${sigue ? "SIGUE" : "se cierra"}`);
});
await caso("ses-81-el-vendedor-no-mueve-ordenes-a-su-oc", async ({ p, s }) => {
  s.filas = PORTLAND(); s.rpcRespuestas = { list_linkable_invoices_for_oc: [] };
  await abrirYEntrar(p, s, "genaro");
  await esperarMenu(p, /^Órdenes de Compra/); await despertar(p);
  await p.locator('button[title^="Órdenes de Compra"]').first().click(); await p.waitForTimeout(800);
  await p.locator("button:not([title])").filter({ hasText: /^Todas$/ }).first().click(); await p.waitForTimeout(600);   // el interruptor «Mis Órdenes / Todas»
  const lista = (await texto(p)).replace(/\s+/g, " ");
  if (!/OC-0960/.test(lista)) { ok("ses-81-el-vendedor-no-mueve-ordenes-a-su-oc", false, "Genaro no ve OC-0960 en la lista: «" + lista.slice(0, 300) + "»"); return; }
  await p.getByText("OC-0960", { exact: false }).first().click(); await p.waitForTimeout(1500);
  const enLaOC = /Productos \(4\)/.test(await texto(p)), agregar = await p.getByRole("button", { name: /Agregar Producto Existente/ }).count();
  ok("ses-81-el-vendedor-no-mueve-ordenes-a-su-oc", enLaOC && agregar === 0, `Genaro en OC-0960 (la suya): ${enLaOC ? "abre" : "NO abre"} · «Agregar Producto Existente» ${agregar} (la base sólo deja a Dirección, Lupita y Karla)`);
});
// v10.84.104 — la pasada 2 (P1-2): «Facturar a un tercero (razón social distinta a la de la orden)» describía justo el caso Hotsson, donde NO se
// usa (paga quien pidió y sólo cambia la razón social del CFDI); la explicación salía hasta marcar la casilla y decía «pídelo a Dirección
// mientras llega a Por Timbrar», pero «CFDI a nombre de» ya está en CobranzaFlow (v3.7.726: Por Timbrar → Datos) y lo hace Karla.
// Y lo menor que vi en las capturas de la guía: «Agregar 2 ordenes» sin acento, y el menú que recorta el acento de «Órdenes». Vuelta 1: antes.
const abrirAsignarP0631 = async (p, s) => {
  s.filas = PORTLAND(); s.rpcRespuestas = { list_linkable_invoices_for_order: [], get_folio_emitter_enabled: true };
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p); await p.waitForTimeout(800);
  await p.getByRole("button", { name: /Asignar Folio y Entregar/ }).nth(4).click(); await p.waitForTimeout(1500);
  const dlg = p.getByRole("dialog", { name: /Asignar folio/i });
  await dlg.getByRole("button", { name: /^Factura(\s|$)/ }).first().click(); await p.waitForTimeout(500);
  return dlg;
};
await caso("ses-82-el-tercero-dice-donde-esta-cfdi-a-nombre-de", async ({ p, s }) => {
  const dlg = await abrirAsignarP0631(p, s);
  await dlg.getByLabel(/Facturar a un tercero/).check(); await p.waitForTimeout(400);
  const t = ((await dlg.innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  const dice = /Por Timbrar → Datos/.test(t), viejo = /pídelo a Dirección|mientras llega a Por Timbrar/.test(t);
  ok("ses-82-el-tercero-dice-donde-esta-cfdi-a-nombre-de", dice && !viejo, `dice dónde está («Por Timbrar → Datos»): ${dice} · el texto viejo («pídelo a Dirección…»): ${viejo}`);
});
await caso("ses-83-el-tercero-dice-quien-paga-antes-de-marcar", async ({ p, s }) => {
  const dlg = await abrirAsignarP0631(p, s);
  const etiqueta = ((await dlg.getByLabel(/Facturar a un tercero/).evaluate(el => el.closest("label")?.innerText || "").catch(() => "")) || "").replace(/\s+/g, " ");
  const t = ((await dlg.innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  const engana = /razón social distinta a la de la orden/.test(etiqueta), dicePaga = /otra empresa paga/i.test(etiqueta);
  const alternativa = /CFDI a nombre de/.test(t) && /Por Timbrar/.test(t);
  // (y que ahí no se escribe en «Razón social»: el foco de «Datos» cae ahí y cambia la ficha del cliente — lo señaló CobranzaFlow)
  const cuidado = /no escribas en «Razón social»/.test(t);
  ok("ses-83-el-tercero-dice-quien-paga-antes-de-marcar", !engana && dicePaga && alternativa && cuidado,
    `la casilla: «${etiqueta.slice(0, 90)}» · antes de marcar dice el otro camino («CFDI a nombre de» en Por Timbrar): ${alternativa} · que no se escriba en «Razón social»: ${cuidado}`);
});
const HOTSSON_NUEVA = () => {
  const f = PORTLAND();
  const h = (pn, x) => ordenK(pn, { client: "INMOBILIARIA HOTSSON", client_company: "INMOBILIARIA HOTSSON", client_id: "c3", stage: "in_production", ...x });
  f.orders.push(h("P-0621", { purchase_order_id: "OC-0944", price: 80370, quantity: 658 }), h("P-0623", { purchase_order_id: "OC-0949", price: 33730, quantity: 426 }));
  const oc = (id, x) => ({ id, client: "INMOBILIARIA HOTSSON", client_id: "c3", is_web_oc: false, created_by: "secretaria", vendedor: "Genaro", ...x });
  f.purchase_orders.push(oc("OC-0944", { status: "in_progress", total: 80370, is_simple_oc: true, created_at: haceH(300) }),
    oc("OC-0949", { status: "in_progress", total: 33730, is_simple_oc: true, created_at: haceH(290) }),
    oc("OC-0970", { status: "open", total: 0, is_simple_oc: false, created_at: haceH(1), created_by: "karla" }));
  return f;
};
await caso("ses-84-agregar-dice-ordenes-con-acento", async ({ p, s }) => {
  s.filas = HOTSSON_NUEVA(); s.rpcRespuestas = { list_linkable_invoices_for_oc: [] };
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  await p.locator('button[title^="Órdenes de Compra"]').first().click(); await p.waitForTimeout(900);
  await p.getByText("OC-0970", { exact: false }).first().click(); await p.waitForTimeout(1200);
  await p.getByRole("button", { name: /Agregar Producto Existente/ }).first().click(); await p.waitForTimeout(600);
  const d = p.getByRole("dialog", { name: "Agregar Producto Existente" });
  const boton = async () => ((await d.getByRole("button", { name: /^Agregar \d+ (orden|órden)/ }).innerText().catch(() => "")) || "").replace(/\s+/g, " ").trim();
  await d.getByText("P-0621", { exact: false }).first().click(); await p.waitForTimeout(200); const uno = await boton();
  await d.getByText("P-0623", { exact: false }).first().click(); await p.waitForTimeout(200); const dos = await boton();
  ok("ses-84-agregar-dice-ordenes-con-acento", uno === "Agregar 1 orden" && dos === "Agregar 2 órdenes", `con una: «${uno}» · con dos: «${dos}»`);
});
await caso("ses-85-el-menu-no-recorta-acentos", async ({ p, s }) => {
  s.filas = PORTLAND();
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Órdenes de Compra/); await despertar(p); await p.mouse.move(700, 400); await p.waitForTimeout(300);
  const b = p.locator('button[title^="Órdenes de Compra"]').first();
  // (la franja de arriba de la etiqueta, donde van los acentos: comparando el botón entero, en producción salía 1 pixel distinto, el borde de la «a» final)
  const r = await b.evaluate(el => { const x = el.querySelector("span").getBoundingClientRect(); return { x: x.left, y: x.top, w: x.width, h: x.height }; });
  const clip = { x: Math.floor(r.x), y: Math.max(0, Math.floor(r.y) - 4), width: Math.ceil(r.w), height: Math.ceil(r.h * 0.45) + 4 };
  const antes = await p.screenshot({ clip });
  await b.evaluate(el => { const sp = el.querySelector("span"); if (sp) sp.style.overflow = "visible"; });
  const despues = await p.screenshot({ clip });
  const igual = Buffer.compare(antes, despues) === 0;
  ok("ses-85-el-menu-no-recorta-acentos", igual, igual ? "la etiqueta se ve igual sin recortar" : "la etiqueta recorta algo arriba (el acento de la «Ó» de «Órdenes»)");
});
// vuelta 3 (v10.84.104): el aviso en la ventana del tercero del PLAN (donde Karla haría lo de Hotsson), y «Ir a OC-0960» desde una orden de la OC
// sin facturas sin orden (la ventana ya lo dice siempre)
await caso("ses-86-el-plan-avisa-antes-de-elegir-tercero", async ({ p, s }) => {
  s.filas = PORTLAND(); s.rpcRespuestas = { list_linkable_invoices_for_oc: [], get_folio_emitter_enabled: true };
  await abrirOC(p, "karla", s);
  await p.getByRole("button", { name: /^Plan matriz$/ }).first().click(); await p.waitForTimeout(1500);
  await p.getByRole("button", { name: /Facturar a tercero/ }).first().click(); await p.waitForTimeout(600);
  const d = p.getByRole("dialog", { name: /a cargo de un tercero/ });
  const t = ((await d.innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  ok("ses-86-el-plan-avisa-antes-de-elegir-tercero", /¿Paga PORTLAND LEATHER y sólo quiere el CFDI a otra de sus razones sociales\?/.test(t) && /Por Timbrar → Datos/.test(t) && /no escribas en «Razón social»/.test(t), `«${t.slice(0, 300)}»`);
});
await caso("ses-87-la-orden-de-la-oc-lleva-a-su-oc", async ({ p, s }) => {
  s.filas = PORTLAND(); s.rpcRespuestas = { list_linkable_invoices_for_order: [], list_linkable_invoices_for_oc: [], get_folio_emitter_enabled: true };
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p); await p.waitForTimeout(800);
  await p.getByRole("button", { name: /Asignar Folio y Entregar/ }).first().click(); await p.waitForTimeout(1500);
  const dlg = p.getByRole("dialog", { name: /Asignar folio/i });
  const nota = ((await dlg.locator("[data-oc-de-la-orden]").innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  await dlg.getByRole("button", { name: /Ir a OC-0960/ }).click().catch(() => {}); await p.waitForTimeout(1500);
  const enLaOC = /Productos \(4\)/.test(await texto(p)), cerrada = (await dlg.count()) === 0;
  ok("ses-87-la-orden-de-la-oc-lleva-a-su-oc", /una de las 4 órdenes de OC-0960/.test(nota) && cerrada && enLaOC, `la nota: «${nota}» · la ventana se cierra ${cerrada} · abre OC-0960 ${enLaOC}`);
});
// v10.84.106 — lo barato de la pasada 2: Esc con el foco en la casilla del tercero (P2-4), los botones de la cola con su orden (P2-5) y los
// importes que dicen si llevan IVA (P2-3). Vuelta 1: antes.
await caso("ses-88-esc-en-la-casilla-del-tercero", async ({ p, s }) => {
  s.filas = PORTLAND(); s.rpcRespuestas = { list_linkable_invoices_for_oc: [], get_folio_emitter_enabled: true };
  await abrirOC(p, "karla", s);
  await p.getByRole("button", { name: /^Plan matriz$/ }).first().click(); await p.waitForTimeout(1500);
  await p.getByRole("button", { name: /Facturar a tercero/ }).first().click(); await p.waitForTimeout(600);
  const d = p.getByRole("dialog", { name: /a cargo de un tercero/ });
  await d.getByLabel(/Facturar a un tercero/).focus(); await p.keyboard.press("Escape"); await p.waitForTimeout(500);
  const sigue = await d.count(), plan = /Plan matriz de facturación/.test(await texto(p));
  ok("ses-88-esc-en-la-casilla-del-tercero", sigue === 0 && plan, `con el foco en la casilla, Esc: la ventana del tercero ${sigue ? "SIGUE" : "se cierra"} · el plan ${plan ? "sigue" : "SE CERRÓ"}`);
});
await caso("ses-89-los-botones-de-la-cola-dicen-su-orden", async ({ p, s }) => {
  s.filas = PORTLAND();
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p); await p.waitForTimeout(800);
  const nombres = await p.getByRole("button", { name: /Asignar Folio y Entregar/ }).evaluateAll(bs => bs.map(b => b.getAttribute("aria-label") || b.textContent.trim()));
  const distintos = new Set(nombres).size, castores = nombres.filter(n => /P-0631/.test(n) && /CASTORES/.test(n)).length;
  ok("ses-89-los-botones-de-la-cola-dicen-su-orden", nombres.length === 5 && distintos === 5 && castores === 1, `${nombres.length} botones, ${distintos} nombres distintos · ${JSON.stringify(nombres.slice(0, 2))}`);
});
await caso("ses-90-los-importes-dicen-si-llevan-iva", async ({ p, s }) => {
  s.filas = PORTLAND(); s.rpcRespuestas = { list_linkable_invoices_for_oc: F143_F155, get_folio_emitter_enabled: true };
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p); await p.waitForTimeout(800);
  const cola = (await texto(p)).replace(/\s+/g, " ");
  await p.locator('button[title^="Órdenes de Compra"]').first().click(); await p.waitForTimeout(800);
  await p.getByText("OC-0960", { exact: false }).first().click(); await p.waitForTimeout(1500);
  const oc = (await texto(p)).replace(/\s+/g, " ");
  const enCola = /\$11,200\.00 sin IVA/.test(cola), total = /Total sin IVA \$40,000\.00/.test(oc), juntas = /Juntas suman \$46,400\.00 con IVA/.test(oc);
  ok("ses-90-los-importes-dicen-si-llevan-iva", enCola && total && juntas, `la cola: ${enCola} · el total de la OC: ${total} · «Juntas suman … con IVA»: ${juntas}`);
});
// «Recordar», con las mismas reglas que el «⋯» de la ficha (accionesDeLaFicha: no en un borrador, que es de dos roles)
await caso("ses-54-recordar-desde-espera-a-otro", async ({ p, s }) => {
  s.filas = { orders: [ordenK("P-0911", { stage: "in_production", created_by: "genaro", agent: "Genaro", current_machine: "off_pm74", machine_queue_position: 0 }),
    ordenK("P-0918", { stage: "draft", created_by: "genaro", agent: "Genaro" })] };
  await abrirYEntrar(p, s, "genaro");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  await abrirPendientes(p);
  await p.locator("[data-espera-a-otro] summary").first().click().catch(() => {}); await p.waitForTimeout(300);
  const b = p.locator('[data-espera="P-0911"]').getByRole("button", { name: /Recordar/ });
  const hay = await b.count(), enBorrador = await p.locator('[data-espera="P-0918"]').getByRole("button", { name: /Recordar/ }).count();
  const t0 = Date.now();
  if (hay) { await b.first().click(); await p.waitForTimeout(1200); }
  const avisos = s.peticiones.filter(x => x.t >= t0 && x.m === "POST" && x.ruta === "/rest/v1/notifications").length;
  ok("ses-54-recordar-desde-espera-a-otro", hay === 1 && enBorrador === 0 && avisos >= 1,
    `P-0911 en máquina (con Gerardo): ${hay ? "trae «Recordar»" : "NO trae «Recordar»"}; el borrador P-0918: ${enBorrador ? "TRAE «Recordar»" : "sin «Recordar» (como su ficha)"}; avisos mandados: ${avisos}`);
});

// ════════════════════════ «Planta» (v10.84.119) ════════════════════════
// Con la app entera (el banco del plano copia el montaje, aquí va el de verdad): el menú la da sólo a Producción y a Dirección, el módulo
// diferido se baja y pinta las máquinas del plano original, lee sus versiones, y salir con cambios sin guardar pregunta (el navClick de App). Vuelta 1.
// (v10.84.164) cambió por diseño: las del plano original, no un 14 escrito (con las dos manuales son 16; el candado de la 164 frenó aquí)
const PIEZAS_DEL_PLANO = (await import(new URL("../../src/plano/plantaBaja.js", import.meta.url))).MAQUINAS.length;
await caso("ses-91-gerardo-abre-la-planta", async ({ p, s }) => {
  await abrirYEntrar(p, s, "gerardo");
  const hay = await esperarMenu(p, /^Planta$/); await despertar(p);
  await p.locator('button[title="Planta"]').first().click();
  const pinto = await p.locator("[data-plano-lienzo] polygon[data-pieza]").first().waitFor({ timeout: 20000 }).then(() => true, () => false);
  const n = await p.locator("[data-plano-lienzo] polygon[data-pieza]").count();
  const leyo = s.peticiones.some(x => x.m === "GET" && x.ruta === "/rest/v1/plano_versiones");
  // un cambio (girar la PM-74 con R) y salir por el menú: pregunta
  await p.locator('[data-pieza="m-2"]').click({ force: true }); await p.keyboard.press("r"); await p.waitForTimeout(300);
  const estado = (await p.locator("[data-plano-estado]").innerText().catch(() => "")).trim();
  await p.locator('button[title="Entregas"]').first().click(); await p.waitForTimeout(500);
  const pregunta = await p.getByRole("dialog").innerText().catch(() => "");
  await p.getByRole("button", { name: "Seguir aquí" }).click().catch(() => {}); await p.waitForTimeout(300);
  const sigue = await p.locator("[data-plano-lienzo]").count();
  ok("ses-91-gerardo-abre-la-planta", hay && pinto && n === PIEZAS_DEL_PLANO && leyo && /sin guardar/i.test(estado) && /cambios sin guardar/i.test(pregunta) && sigue === 1,
    `Gerardo: «Planta» en el menú ${hay ? "sí" : "NO"}; el plano ${pinto ? "pintó " + n + " piezas" : "NO PINTÓ"}; leyó sus versiones ${leyo ? "sí" : "NO"}; tras girar «${estado}»; salir ${pregunta ? "pregunta" : "NO PREGUNTA"} y «Seguir aquí» ${sigue ? "se queda" : "SALIÓ"}`);
});
for (const [quien, debe] of [["marcelo", true], ["karla", false], ["lupita", false], ["german", false], ["noemi", false], ["genaro", false]]) {
  await caso("ses-92-planta-solo-produccion-y-direccion-" + quien, async ({ p, s }) => {
    await abrirYEntrar(p, s, quien);
    await esperarMenu(p, /^(Dashboard|Pendientes|Tablero|Todas)( \(\d+\))?$/); await despertar(p);
    const hay = await p.locator('button[title="Planta"]').count();
    ok("ses-92-planta-solo-produccion-y-direccion-" + quien, (hay > 0) === debe, `${quien}: «Planta» en el menú ${hay ? "sí" : "no"} (${debe ? "debe estar" : "no debe estar"})`);
  });
}

// ════════════════════════ «Datos Pendientes (N)» (v10.84.136) ════════════════════════
// La decisión de Marcelo del 16-oct: el menú de Lupita y Karla dice cuántas órdenes tienen algo URGENTE por capturar (sin precio, sin cantidad, maquila
// sin proveedor o costo, y sin fecha sólo ya por entregar); la que tiene dos faltas cuenta una vez; sin lectura, sin número. Aquí, porque el menú lo arma
// App. Vuelta 1: escritas antes del cambio.
const enUnMes = () => new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
const ORDENES_DATOS = () => [
  ordenK("P-0920", { stage: "salidas" }),                                                  // por entregar sin fecha: cuenta
  ordenK("P-0921", { stage: "packaging" }),                                                // por entregar sin fecha: cuenta
  ordenK("P-0922", { stage: "design" }),                                                   // sin fecha, todavía en proceso: no cuenta
  ordenK("P-0923", { stage: "ready", due_date: enUnMes(), price: 0 }),                     // sin precio: cuenta
  ordenK("P-0924", { stage: "salidas", price: 0 }),                                        // sin precio y sin fecha: cuenta UNA vez
  ordenK("P-0925", { stage: "in_production", due_date: enUnMes(), client_phone: "" }),     // sin teléfono del cliente: no cuenta
];
const entradaDatos = p => p.evaluate(() => [...document.querySelectorAll("button[title]")].map(b => b.title).filter(t => /^Datos Pendientes( \(\d+\))?$/.test(t)));
for (const [n, quien] of [["ses-93-lupita-datos-pendientes-cuenta-lo-urgente", "lupita"], ["ses-94-karla-datos-pendientes-cuenta-lo-urgente", "karla"]]) {
  await caso(n, async ({ p, s }) => {
    s.filas = { orders: ORDENES_DATOS() };
    await abrirYEntrar(p, s, quien);
    await esperarMenu(p, /^Datos Pendientes/); await despertar(p); await p.waitForTimeout(400);
    const menu = await entradaDatos(p);
    await p.locator('button[title^="Datos Pendientes"]').first().click(); await p.waitForTimeout(700);
    const sub = ((await texto(p)).match(/\d+ (orden|órdenes) con algo urgente por capturar|Nada urgente por capturar/) || [""])[0];
    ok(n, JSON.stringify(menu) === '["Datos Pendientes (4)"]' && sub === "4 órdenes con algo urgente por capturar",
      `${quien}: el menú ${JSON.stringify(menu)} (4: dos por entregar sin fecha, una sin precio y una sin precio y sin fecha; no suman la de diseño sin fecha ni la sin teléfono); la vista: «${sub || "no dice cuántas"}»`);
  });
}
await caso("ses-95-datos-pendientes-sin-lectura-sin-numero", async ({ p, s }) => {
  s.filas = { orders: "falla" };
  await abrirYEntrar(p, s, "lupita");
  const fallo = await esperarFalla(p); await despertar(p);
  const antes = await entradaDatos(p);
  s.filas = { orders: ORDENES_DATOS() };   // la base vuelve
  const reintentar = p.getByRole("button", { name: /^Reintentar/ }).first();
  const hay = await reintentar.isVisible().catch(() => false);
  if (hay) await reintentar.click();
  const llego = await esperarMenu(p, /^Datos Pendientes \(\d+\)$/);
  const despues = await entradaDatos(p);
  ok("ses-95-datos-pendientes-sin-lectura-sin-numero", fallo && JSON.stringify(antes) === '["Datos Pendientes"]' && hay && llego && JSON.stringify(despues) === '["Datos Pendientes (4)"]',
    `con la lectura caída el menú decía ${JSON.stringify(antes)}; ${hay ? "con «Reintentar»" : "SIN «Reintentar»"} dice ${JSON.stringify(despues)}`);
});

// ════════════════════════ lo atrasado (v10.84.140) ════════════════════════
// Marcelo, 16-oct: la orden lista que espera a que el cliente pida su factura «aparece roja»: en «Pendientes de Folio» de Karla (su sección «En espera»)
// y en la vista «En espera». Aquí, porque las dos las arma App. Vuelta 1: escritas antes del cambio.
const haceDias = d => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
const ORDENES_ESPERA = () => [
  ordenK("P-0930", { stage: "salidas", due_date: haceDias(3), snooze_reason: "El cliente aún no ha pedido factura/remisión", snooze_kind: "awaiting_client_invoice",
    snooze_stage: "salidas", snoozed_by: "karla", snoozed_at: haceH(30) }),
  ordenK("P-0931", { stage: "salidas", due_date: haceDias(3) }),   // sin la espera: falta foliar y entregar (sí va en rojo)
];
// (la ficha es la caja MÁS CHICA con su folio y su «Entrega:»: la primera que aparece puede ser la que envuelve también a las otras fichas)
const colorDeLaEntrega = (p, pn) => p.evaluate(pn => { const card = [...document.querySelectorAll("div")].filter(d => d.innerText && d.innerText.includes(pn) && /Entrega:/.test(d.innerText)).sort((a, b) => a.innerText.length - b.innerText.length)[0];
  const linea = card && [...card.querySelectorAll("div")].find(d => /^Entrega:/.test((d.innerText || "").trim())); return linea ? getComputedStyle(linea).color : ""; }, pn);
await caso("ses-96-karla-la-que-espera-al-cliente-no-va-en-rojo", async ({ p, s }) => {
  s.filas = { orders: ORDENES_ESPERA() };
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p); await p.waitForTimeout(800);
  const espera = await colorDeLaEntrega(p, "P-0930"), sinEspera = await colorDeLaEntrega(p, "P-0931");
  ok("ses-96-karla-la-que-espera-al-cliente-no-va-en-rojo", !!espera && espera !== "rgb(185, 28, 28)" && sinEspera === "rgb(185, 28, 28)",
    `«Pendientes de Folio»: la fecha de P-0930 (en espera de la factura, vencida hace 3 días) en ${espera || "no sale"}; la de P-0931 (sin la espera) en ${sinEspera || "no sale"} (ésa sí, rojo)`);
});
await caso("ses-97-en-espera-no-dice-vencida", async ({ p, s }) => {
  s.filas = { orders: ORDENES_ESPERA() };
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^En espera/); await despertar(p);
  await p.locator('button[title^="En espera"]').first().click(); await p.waitForTimeout(900);
  const t = await texto(p), dice = (t.match(/\d+ vencida/) || [""])[0];
  // (en «En espera» la ficha es la compacta, sin «Entrega:»: su «RETRASO» va junto al folio; P-0930 es la única en espera)
  ok("ses-97-en-espera-no-dice-vencida", /P-0930/.test(t) && !dice && !/RETRASO/.test(t), `la vista «En espera» con P-0930 (espera la factura del cliente): ${dice ? "DICE «" + dice + "»" : "no dice «vencida»"}; ${/RETRASO/.test(t) ? "su ficha DICE «RETRASO»" : /P-0930/.test(t) ? "su ficha sin «RETRASO»" : "P-0930 NO SALE"}`);
});

// ── v10.84.150 (Marcelo, 17-oct: «escojo tus recomendaciones»): «Ya pidió factura» de Karla la regresa a Salidas y abre de una vez «Asignar folio y
//   entregar», con la orden ya reactivada (antes la regresaba y Karla tenía que ir a buscarla a su cola). Si la base no la reactivó, no abre nada; un doble
//   clic reactiva una sola vez; Dirección y lo que ese botón no folia (el re-trabajo cubierto por otro folio), como antes. Escritas antes del arreglo ──
const YA_PIDIO = (x = {}) => ordenK("P-0940", { stage: "salidas", due_date: haceDias(2), snooze_reason: "El cliente aún no ha pedido factura/remisión",
  snooze_kind: "awaiting_client_invoice", snooze_stage: "salidas", snoozed_by: "karla", snoozed_at: haceH(50), ...x });
const abrirEnEspera = async (p, s, quien) => {
  await abrirYEntrar(p, s, quien); await esperarMenu(p, /^En espera/); await despertar(p);
  await p.locator('button[title^="En espera"]').first().click(); await p.waitForTimeout(900);
};
const botonYaPidio = p => p.getByRole("button", { name: /^Ya pidió factura/ }).first();
const etiquetaYaPidio = async p => ((await botonYaPidio(p).innerText().catch(() => "")) || "").replace(/\s+/g, " ").trim();
const ventanaDeFolio = (p, ms = 4000) => p.locator("#invoice-modal-title").first().waitFor({ timeout: ms }).then(() => true, () => false);
const escriturasA = (s, t0, ruta, m) => s.peticiones.filter(x => x.t >= t0 && x.ruta === ruta && x.m === m).length;
await caso("ses-98-karla-ya-pidio-factura-abre-asignar-folio", async ({ p, s }) => {
  s.filas = { orders: [YA_PIDIO()] };
  await abrirEnEspera(p, s, "karla");
  const etiqueta = await etiquetaYaPidio(p);
  const t0 = Date.now(); await botonYaPidio(p).click();
  const abrio = await ventanaDeFolio(p), patch = escriturasA(s, t0, "/rest/v1/orders", "PATCH");
  ok("ses-98-karla-ya-pidio-factura-abre-asignar-folio", abrio && patch === 1 && /Asignar folio/.test(etiqueta),
    `Karla en «En espera», P-0940 (lista, espera la factura del cliente): el botón dice «${etiqueta}»; al tocarlo, ${patch} reactivación en la base y «Asignar folio y entregar» ${abrio ? "se abre" : "NO se abre (hay que ir a buscarla a su cola)"}`);
});
await caso("ses-99-si-la-base-no-la-reactivo-no-abre-el-folio", async ({ p, s }) => {
  s.filas = { orders: [YA_PIDIO()] };
  await abrirEnEspera(p, s, "karla");
  s.escrituraFalla = "orders";
  await botonYaPidio(p).click();
  const abrio = await ventanaDeFolio(p, 3000), t = await texto(p);
  ok("ses-99-si-la-base-no-la-reactivo-no-abre-el-folio", !abrio && /P-0940/.test(t),
    `la base no guardó la reactivación (503): «Asignar folio y entregar» ${abrio ? "SE ABRE (para una orden que sigue en espera)" : "no se abre"}; P-0940 ${/P-0940/.test(t) ? "sigue en «En espera»" : "ya no sale"}`);
});
await caso("ses-100-doble-clic-reactiva-una-vez", async ({ p, s }) => {
  s.filas = { orders: [YA_PIDIO()] };
  await abrirEnEspera(p, s, "karla");
  const t0 = Date.now(); await botonYaPidio(p).dblclick(); await p.waitForTimeout(2500);
  const patch = escriturasA(s, t0, "/rest/v1/orders", "PATCH"), bitacora = escriturasA(s, t0, "/rest/v1/order_timeline", "POST");
  ok("ses-100-doble-clic-reactiva-una-vez", patch === 1 && bitacora === 1, `doble clic en «Ya pidió factura»: ${patch} reactivaciones en la base y ${bitacora} renglones «🔔 Reactivada» en la bitácora (debe 1 y 1)`);
});
await caso("ses-101-direccion-reactiva-como-antes", async ({ p, s }) => {
  s.filas = { orders: [YA_PIDIO()] };
  await abrirEnEspera(p, s, "marcelo");
  const etiqueta = await etiquetaYaPidio(p);
  const t0 = Date.now(); await botonYaPidio(p).click();
  const abrio = await ventanaDeFolio(p, 3000), patch = escriturasA(s, t0, "/rest/v1/orders", "PATCH");
  ok("ses-101-direccion-reactiva-como-antes", !!etiqueta && patch === 1 && !abrio, `Dirección, «${etiqueta}»: ${patch} reactivación y «Asignar folio y entregar» ${abrio ? "SE ABRE" : "no se abre (como antes: folia Karla)"}`);
});
await caso("ses-102-lo-que-ese-boton-no-folia-sigue-como-antes", async ({ p, s }) => {
  s.filas = { orders: [YA_PIDIO({ return_covered_by_folio: "F-120" })] };
  await abrirEnEspera(p, s, "karla");
  const etiqueta = await etiquetaYaPidio(p);
  const t0 = Date.now(); await botonYaPidio(p).click();
  const abrio = await ventanaDeFolio(p, 3000), patch = escriturasA(s, t0, "/rest/v1/orders", "PATCH");
  ok("ses-102-lo-que-ese-boton-no-folia-sigue-como-antes", !!etiqueta && !/Asignar folio/.test(etiqueta) && patch === 1 && !abrio,
    `P-0940 es un re-trabajo cubierto por F-120 (se entrega sin folio nuevo): el botón dice «${etiqueta}»; ${patch} reactivación; «Asignar folio y entregar» ${abrio ? "SE ABRE (pediría un folio que no lleva)" : "no se abre"}`);
});
// (la otra puerta: «Esperan factura del cliente», al pie de su cola; su botón llamaba directo a reactivar)
await caso("ses-103-desde-su-cola-tambien", async ({ p, s }) => {
  s.filas = { orders: [YA_PIDIO()] };
  await abrirYEntrar(p, s, "karla"); await esperarMenu(p, /^Pendientes/); await despertar(p);
  await p.locator('button[title^="Pendientes"]').first().click(); await p.waitForTimeout(900);
  const etiqueta = await etiquetaYaPidio(p);
  const t0 = Date.now(); await botonYaPidio(p).click();
  const abrio = await ventanaDeFolio(p), patch = escriturasA(s, t0, "/rest/v1/orders", "PATCH");
  ok("ses-103-desde-su-cola-tambien", abrio && patch === 1 && /Asignar folio/.test(etiqueta),
    `Karla en «Pendientes de Folio» («Esperan factura del cliente»): el botón dice «${etiqueta}»; ${patch} reactivación; «Asignar folio y entregar» ${abrio ? "se abre" : "NO se abre"}`);
});

// ── vuelta 2 (v10.84.150): sin precio, Esc con el folio abierto, la maquila recibida ──
await caso("ses-104-sin-precio-pide-el-precio-primero", async ({ p, s }) => {
  s.filas = { orders: [YA_PIDIO({ price: 0 })] };
  await abrirEnEspera(p, s, "karla");
  await botonYaPidio(p).click();
  const precio = await p.locator("#pricecapture-modal-title").first().waitFor({ timeout: 4000 }).then(() => true, () => false);
  ok("ses-104-sin-precio-pide-el-precio-primero", precio, `P-0940 sin precio: «Ya pidió factura» ${precio ? "pide primero el precio (como «Asignar folio y entregar» de siempre)" : "NO pide el precio"}`);
});
await caso("ses-105-esc-cierra-el-folio-y-la-orden-queda-reactivada", async ({ p, s }) => {
  s.filas = { orders: [YA_PIDIO()] };
  await abrirEnEspera(p, s, "karla");
  await botonYaPidio(p).click();
  const abrio = await ventanaDeFolio(p);
  await p.keyboard.press("Escape"); await p.waitForTimeout(900);
  const sigue = await p.locator("#invoice-modal-title").count(), t = await texto(p);
  ok("ses-105-esc-cierra-el-folio-y-la-orden-queda-reactivada", abrio && !sigue && !/P-0940/.test(t),
    `con «Asignar folio y entregar» ${abrio ? "abierta" : "SIN ABRIR"}, Esc: ${sigue ? "SIGUE abierta" : "se cierra"}; P-0940 ${/P-0940/.test(t) ? "SIGUE en «En espera»" : "ya no está en espera (quedó reactivada, en su cola)"}`);
});
await caso("ses-106-la-maquila-recibida-tambien", async ({ p, s }) => {
  s.filas = { orders: [YA_PIDIO({ stage: "maq_received", order_type: "maquila", price: 0, maq_price: 1450, maq_cost: 800, maq_provider: "PEÑA", snooze_stage: "maq_received" })] };
  await abrirEnEspera(p, s, "karla");
  await botonYaPidio(p).click();
  const abrio = await ventanaDeFolio(p);
  ok("ses-106-la-maquila-recibida-tambien", abrio, `la maquila recibida que esperaba la factura: «Asignar folio y entregar» ${abrio ? "se abre" : "NO se abre"}`);
});

// ── v10.84.158 — EL MARCO (la barra de arriba y el menú), su /impeccable critique (19-oct, 25/40; snapshot .impeccable/critique/2026-10-19T09-25-00Z__…).
//   Escritas antes del arreglo (vuelta 1). En 30 días, el Inventario Cuadra lo movieron Karla y Dirección; Gerardo y Lupita, 0, y en cada pantalla
//   tenían tres botones llenos de color sólo con ícono (Inventario, Corona, CSV), lo más saturado de la pantalla; la paleta se llamaba «Ctrl K». ──
// (vuelta 1: las cuentas de la base simulada son por persona —lupita, gerardo—, no por rol: la primera corrida no pudo ni entrar; era de la prueba)
// la luminancia del fondo de un botón, mezclando los fondos translúcidos con lo de abajo (memoria: contraste con fondos translúcidos)
const herramientas = p => p.evaluate(() => {
  const nums = c => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const fondo = el => { const capas = []; for (let x = el; x; x = x.parentElement) { const v = nums(getComputedStyle(x).backgroundColor); if (v.length === 3 || (v.length === 4 && v[3] >= 0.999)) { capas.push([v[0], v[1], v[2], 1]); break; } if (v.length === 4 && v[3] > 0) capas.push(v); }
    let c = [255, 255, 255]; for (let i = capas.length - 1; i >= 0; i--) { const [r, g, b, a] = capas[i]; c = [r * a + c[0] * (1 - a), g * a + c[1] * (1 - a), b * a + c[2] * (1 - a)]; } return c; };
  return ["Inventario Cuadra", "Apartado Corona", "Exportar CSV"].map(n => { const b = document.querySelector(`button[aria-label^="${n}"]`); if (!b) return { n, hay: false };
    return { n, hay: true, lleno: lum(fondo(b)) < 0.4, texto: b.innerText.replace(/\s+/g, " ").trim() }; });
});
await caso("ses-107-las-herramientas-de-arriba-sin-color-lleno", async ({ p, s }) => {
  await abrirYEntrar(p, s, "lupita"); await despertar(p);
  const h = (await herramientas(p)).filter(x => x.hay);
  const llenas = h.filter(x => x.lleno).map(x => x.n);
  ok("ses-107-las-herramientas-de-arriba-sin-color-lleno", h.length === 3 && llenas.length === 0,
    `Lupita a 1366: ${h.length} herramientas arriba; ${llenas.length ? "LLENAS de color: " + llenas.join(", ") : "ninguna llena de color"}`);
});
await caso("ses-108-las-herramientas-de-arriba-dicen-que-son", async ({ p, s }) => {
  await abrirYEntrar(p, s, "lupita"); await despertar(p);
  const h = (await herramientas(p)).filter(x => x.hay);
  const mudas = h.filter(x => !x.texto).map(x => x.n);
  ok("ses-108-las-herramientas-de-arriba-dicen-que-son", h.length === 3 && mudas.length === 0,
    `Lupita a 1366: ${mudas.length ? "sólo ícono (sin palabra a la vista): " + mudas.join(", ") : "cada una con su palabra: " + h.map(x => "«" + x.texto + "»").join(" ")}`);
});
await caso("ses-109-la-paleta-dice-que-hace", async ({ p, s }) => {
  await abrirYEntrar(p, s, "gerardo"); await despertar(p);
  const t = ((await p.getByRole("button", { name: "Abrir paleta de comandos" }).first().innerText().catch(() => "")) || "").replace(/\s+/g, " ").trim();
  ok("ses-109-la-paleta-dice-que-hace", /Ir a/i.test(t), `el botón de la paleta dice «${t}» (se pide que diga qué hace: «Ir a…», con su atajo al lado)`);
});
await caso("ses-110-el-menu-no-anima-su-ancho", async ({ p, s }) => {
  await abrirYEntrar(p, s, "gerardo"); await despertar(p);
  const t = await p.evaluate(() => { const m = [...document.querySelectorAll("div")].find(d => getComputedStyle(d).position === "sticky" && d.querySelector('button[title="Dashboard"]'));
    return m ? getComputedStyle(m).transitionProperty + " / " + getComputedStyle(m).transitionDuration : null; });
  // (vuelta 2: sin transición, el navegador dice «all / 0s», la de omisión; la primera versión tomaba «all» como animación: era de la prueba)
  const anima = t != null && /\bwidth\b|\ball\b/.test(t.split(" / ")[0]) && t.split(" / ")[1].split(",").some(d => parseFloat(d) > 0);
  ok("ses-110-el-menu-no-anima-su-ancho", t != null && !anima, `la transición del menú: ${t ?? "no encontré el menú"} (animar el ancho recalcula toda la página en cada cuadro)`);
});
await caso("ses-111-mis-ordenes-se-lee", async ({ p, s }) => {
  await abrirYEntrar(p, s, "lupita"); await despertar(p);
  const px = await p.evaluate(() => { const b = [...document.querySelectorAll("button:not([title])")].find(x => /^Mis Órdenes$/.test(x.innerText.trim())); return b ? parseFloat(getComputedStyle(b).fontSize) : null; });
  ok("ses-111-mis-ordenes-se-lee", px != null && px >= 11, `«Mis Órdenes | Todas» a ${px ?? "?"} px (se pide 11 o más)`);
});
await caso("ses-112-angosto-sin-palabra-pero-con-nombre", async ({ p, s }) => {
  await abrirYEntrar(p, s, "lupita"); await despertar(p);
  const h = (await herramientas(p)).filter(x => x.hay);
  const sinNombre = await p.evaluate(() => ["Inventario Cuadra", "Apartado Corona", "Exportar CSV"].filter(n => !document.querySelector(`button[aria-label^="${n}"]`)));
  const ancho = await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
  ok("ses-112-angosto-sin-palabra-pero-con-nombre", h.length === 3 && sinNombre.length === 0 && ancho,
    `a 1024: ${h.length} herramientas con su nombre para el lector de pantalla${sinNombre.length ? "; SIN nombre: " + sinNombre.join(", ") : ""}; la página ${ancho ? "no se sale" : "SE SALE de ancho"}`);
}, { viewport: { width: 1024, height: 768 } });
// ── vuelta 3: por donde no se diseñó: el borde de 1200 px y la barra más llena (Dirección: el sol, la campana, las tres herramientas, «Mis Órdenes») ──
for (const [ancho, conPalabra] of [[1200, true], [1199, false]]) {
  await caso(`ses-113-el-borde-de-1200-a-${ancho}`, async ({ p, s }) => {
    await abrirYEntrar(p, s, "lupita"); await despertar(p);
    const h = (await herramientas(p)).filter(x => x.hay);
    const ok_ = h.length === 3 && h.every(x => conPalabra ? !!x.texto : !x.texto);
    const sale = await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    ok(`ses-113-el-borde-de-1200-a-${ancho}`, ok_ && !sale, `a ${ancho}: ${h.map(x => x.n.split(" ")[0] + (x.texto ? " «" + x.texto + "»" : " (sólo ícono)")).join(", ")}; la página ${sale ? "SE SALE de ancho" : "no se sale"}`);
  }, { viewport: { width: ancho, height: 800 } });
}
await caso("ses-114-la-barra-de-direccion-cabe-a-1366", async ({ p, s }) => {
  await abrirYEntrar(p, s, "marcelo"); await despertar(p);
  const r = await p.evaluate(() => {
    const salir = [...document.querySelectorAll("button")].find(b => b.innerText.trim() === "Salir");
    const buscar = document.querySelector('input[placeholder="Buscar orden..."]');
    const rs = salir?.getBoundingClientRect();
    return { sale: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, salir: rs ? rs.right <= innerWidth : false, buscar: buscar ? Math.round(buscar.getBoundingClientRect().width) : null };
  });
  ok("ses-114-la-barra-de-direccion-cabe-a-1366", !r.sale && r.salir && (r.buscar ?? 0) >= 90,
    `Dirección a 1366: la página ${r.sale ? "SE SALE" : "no se sale"}; «Salir» ${r.salir ? "a la vista" : "FUERA de la pantalla"}; el buscador mide ${r.buscar} px (se piden 90 o más)`);
});

// ════════════════════════ el emisor de folios se pregunta CON SESIÓN, en cuanto se entra (v10.84.165) ════════════════════════
// ses-07 salió inestable el 20-oct («como anónima 1»): era la lectura del emisor (`get_folio_emitter_enabled`) que App hacía AL MONTAR, todavía en
// la pantalla de entrar. La base se la niega a anon (siempre, también en producción), así que quien entraba desde cero se quedaba con el emisor
// «apagado» hasta 5 min o hasta cambiar de ventana: sin «Folio de Alpha» (registrar el folio que Alpha ya emitió; sin esa puerta se le acuña uno
// propio y salen dos CFDI de la misma venta, v10.80.8). Lo que DEBE vivir Karla: entra y la puerta está; y una relectura que falla no se la quita.
// Vuelta 1: escritas antes del cambio.
const ORDEN_EN_SALIDAS = () => ({ orders: [ordenK("P-0951", { stage: "salidas", client: "TRANSPORTES CASTORES DE BAJA" })] });
const EMISOR = "/rest/v1/rpc/get_folio_emitter_enabled";
const preguntasAlEmisor = s => s.peticiones.filter(x => x.ruta === EMISOR).length;
// el «Más» del detalle de una orden (por «Todas»; la ficha se abre con Enter): lo que ofrece, en texto
const masDeLaOrden = async (p, pn) => {
  await p.locator('button[title="Todas"]').first().click(); await p.waitForTimeout(800);
  await p.locator(`[role="button"][aria-label^="Orden ${pn}"]`).first().focus(); await p.keyboard.press("Enter"); await p.waitForTimeout(800);
  // (dentro del detalle: la ficha de atrás también tiene su «Más acciones», tapado por la ventana)
  const dlg = p.getByRole("dialog").last();
  await dlg.getByRole("button", { name: "Más acciones", exact: true }).click(); await p.waitForTimeout(300);
  return (await dlg.getByRole("menu", { name: "Más acciones" }).getByRole("menuitem").allInnerTexts().catch(() => [])).map(x => x.replace(/\s+/g, " ").trim());
};
const cerrarTodo = async p => { for (let k = 0; k < 3; k++) { await p.keyboard.press("Escape"); await p.waitForTimeout(250); } };
const conFolioDeAlpha = menu => menu.some(x => /Folio de Alpha/.test(x));
// la persona regresa a la pestaña (el aviso que la app escucha en `document`; el de la librería de Auth es otro, en `window`)
const regresaALaPestana = p => p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

await caso("ses-115-la-pantalla-de-entrar-no-pide-nada", async ({ p, s }) => {
  const e0 = await abrir(p);
  await esperarQuieto(() => s.peticiones.length, 2500, 10000);
  const pedidas = s.peticiones.map(x => x.m + " " + x.ruta.replace("/rest/v1/", "") + " (" + x.quien + ")");
  ok("ses-115-la-pantalla-de-entrar-no-pide-nada", e0 === "login" && pedidas.length === 0,
    `sin nadie adentro, la pantalla de entrar (${e0}) no le pide nada a la base (a lo anónimo la base le contesta «sin permiso»): ${pedidas.length ? pedidas.join(", ") : "nada"}`);
});
await caso("ses-116-karla-entra-y-ya-tiene-folio-de-alpha", async ({ p, s }) => {
  s.filas = ORDEN_EN_SALIDAS(); s.rpcRespuestas = { get_folio_emitter_enabled: true };
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  const menu = await masDeLaOrden(p, "P-0951");
  const conSesion = s.peticiones.filter(x => x.ruta === EMISOR && x.quien === "usuario").length;
  ok("ses-116-karla-entra-y-ya-tiene-folio-de-alpha", conFolioDeAlpha(menu),
    `con el sistema emitiendo, Karla entra desde cero y en «Más» de P-0951 (en Salidas, sin folio) «Folio de Alpha» ${conFolioDeAlpha(menu) ? "está" : "NO está"} sin esperar 5 min ni cambiar de ventana; el menú: ${JSON.stringify(menu).slice(0, 200)}; preguntas al emisor con su sesión: ${conSesion}`);
});
await caso("ses-117-una-relectura-que-falla-no-quita-folio-de-alpha", async ({ p, s }) => {
  s.filas = ORDEN_EN_SALIDAS(); s.rpcRespuestas = { get_folio_emitter_enabled: true };
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  const antes = await masDeLaOrden(p, "P-0951"); await cerrarTodo(p);
  s.rpcFalla = "get_folio_emitter_enabled";   // la base deja de contestar esa lectura (un 500)
  const n0 = preguntasAlEmisor(s);
  await regresaALaPestana(p);
  const pregunto = await esperarQue(() => preguntasAlEmisor(s) > n0, 5000); await p.waitForTimeout(500);
  const despues = await masDeLaOrden(p, "P-0951");
  ok("ses-117-una-relectura-que-falla-no-quita-folio-de-alpha", conFolioDeAlpha(antes) && pregunto && conFolioDeAlpha(despues),
    `«Folio de Alpha» al entrar: ${conFolioDeAlpha(antes) ? "sí" : "NO"}; al regresar a la pestaña la app ${pregunto ? "volvió a preguntar" : "NO volvió a preguntar"} y la base falló; después: ${conFolioDeAlpha(despues) ? "sigue" : "SE FUE (un error de lectura no es «apagado»)"}`);
});
// por donde no se diseñó: el emisor APAGADO (antes del corte) no ofrece la puerta, y la primera lectura que falla se arregla al volver
await caso("ses-118-emisor-apagado-sin-folio-de-alpha", async ({ p, s }) => {
  s.filas = ORDEN_EN_SALIDAS(); s.rpcRespuestas = { get_folio_emitter_enabled: false };
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  const menu = await masDeLaOrden(p, "P-0951");
  ok("ses-118-emisor-apagado-sin-folio-de-alpha", menu.length > 0 && !conFolioDeAlpha(menu),
    `con el emisor apagado (Alpha folia todo), «Más» de P-0951 ${conFolioDeAlpha(menu) ? "OFRECE «Folio de Alpha»" : "no ofrece «Folio de Alpha»"}; el menú: ${JSON.stringify(menu).slice(0, 200)}`);
});
await caso("ses-119-si-la-primera-lectura-falla-se-arregla-al-volver", async ({ p, s }) => {
  s.filas = ORDEN_EN_SALIDAS(); s.rpcRespuestas = { get_folio_emitter_enabled: true }; s.rpcFalla = "get_folio_emitter_enabled";
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  const antes = await masDeLaOrden(p, "P-0951"); await cerrarTodo(p);
  s.rpcFalla = null;   // la base vuelve
  const n0 = preguntasAlEmisor(s);
  await regresaALaPestana(p);
  const pregunto = await esperarQue(() => preguntasAlEmisor(s) > n0, 5000); await p.waitForTimeout(500);
  const despues = await masDeLaOrden(p, "P-0951");
  ok("ses-119-si-la-primera-lectura-falla-se-arregla-al-volver", !conFolioDeAlpha(antes) && pregunto && conFolioDeAlpha(despues),
    `con la lectura del emisor fallando al entrar, «Folio de Alpha» ${conFolioDeAlpha(antes) ? "SALE (sin saber si el sistema emite)" : "no sale"}; al regresar a la pestaña con la base de vuelta ${pregunto ? "pregunta" : "NO pregunta"} y ${conFolioDeAlpha(despues) ? "ya sale" : "SIGUE SIN SALIR"}`);
});

// ════════════════════════ Hotsson: facturada en su plan POR ADELANTADO, llega a Salidas (v10.84.172) ════════════════════════
// Karla, 3-nov 10:27 (WhatsApp, con dos capturas): «¿Cómo puedo cerrar ya estas órdenes de producción con esas facturas? ¿Por qué me dice esto?».
// OC-0966 de INMOBILIARIA HOTSSON: sus 11 facturas (F-159 a F-169, hechas sin orden en CobranzaFlow) se ligaron en el plan matriz el 14-oct con
// P-0621 y P-0623 todavía en la planta, y llegaron a Salidas el 2-nov. Su ficha ofrece «Marcar como Entregada» (v10.80.19 la abrió con las cuatro
// patas) y al tocarla: «Esta orden no tiene folio fiscal. Usa "Asignar Folio y Entregar"», un botón que ella no tiene; el guardia de la acción se
// quedó con tres (v10.80.13, sin el plan matriz). La base sí la deja (`deliver_only` → `orden_ya_facturada`, las cuatro). Atoradas en Salidas.
// En la misma pantalla, la ficha le ofrecía «El cliente no pide factura», su guía decía «Asigna el folio fiscal… y marca entregada», y la OC
// «Asignar folio» y «Pre-asignar folio» (la base los rechaza: «OC no tiene productos pendientes de facturar»). Lo que DEBE vivir Karla: la ficha la
// entrega, la ventana dice con qué facturas va (sin «folio anticipado» vacío ni «estado de pago no registrado»), la bitácora y los avisos dicen
// su plan (no «folio null»), y nada le ofrece foliar otra vez lo que ya está facturado. Los datos, como en producción el 3-nov.
// Vuelta 1: escritas antes del cambio.
const PLAN_HOTSSON = [   // [folio, piezas y monto sin IVA de P-0621, de P-0623, pago]
  ["F-159", 110, 13435.71, 50, 3958.92, "paid"], ["F-160", 60, 7328.57, 40, 3167.14, "paid"], ["F-161", 50, 6107.14, 30, 2375.35, "paid"],
  ["F-162", 60, 7328.57, 30, 2375.35, "paid"], ["F-163", 92, 11237.14, 30, 2375.35, "paid"], ["F-164", 50, 6107.14, 50, 3958.92, "paid"],
  ["F-165", 50, 6107.14, 50, 3958.92, "paid"], ["F-166", 70, 8550, 30, 2375.35, "paid"], ["F-167", 50, 6107.14, 50, 3958.92, "paid"],
  ["F-168", 50, 6107.14, 50, 3958.92, "paid"], ["F-169", 16, 1954.29, 16, 1266.85, "unpaid"]];
const LIGADO = "2026-10-14T21:26:00Z";
// `etapa`: la de las dos (o { "P-0623": "packaging" }); `sinPlan`: las que NO van en el plan (la OC queda mixta); `extra`: campos por orden; `grupos`: campos por folio
const HOTSSON_PLAN = ({ etapa = "salidas", sinPlan = [], extra = {}, plan = PLAN_HOTSSON, grupos: porFolio = {} } = {}) => {
  const st = pn => typeof etapa === "string" ? etapa : (etapa[pn] || "salidas");
  const o = (pn, x) => ordenK(pn, { stage: st(pn), client: "INMOBILIARIA HOTSSON", client_company: "INMOBILIARIA HOTSSON", client_id: "c3", purchase_order_id: "OC-0966",
    created_by: "genaro", agent: "Genaro", due_date: "2026-11-16", created_at: "2026-10-09T16:00:00Z", ...x, ...(extra[pn] || {}) });
  const orders = [o("P-0621", { product: "AGENDAS 2027 PORTADAS MEDIDA 18.5 X 23 PASTA DURA", product_type: "Agendas", categoria: "libros", price: 80370, quantity: 658 }),
    o("P-0623", { product: "CALENDARIOS 2027 BASE MEDIDA EXT. 41 X 21", product_type: "Calendarios", categoria: "calendarios", price: 33730, quantity: 426 })];
  const enPlan = pn => !sinPlan.includes(pn);
  const groups = plan.map(([folio, , m1, , m2, pago], i) => ({ id: "g-" + (i + 1), purchase_order_id: "OC-0966", position: i + 1, label: null, folio, doc_type: "factura",
    total_amount: Math.round(((enPlan("P-0621") ? m1 : 0) + (enPlan("P-0623") ? m2 : 0)) * 100) / 100, invoice_pre_assigned: false, invoice_reason: null, payment_status: pago,
    invoiced_at: LIGADO, invoiced_by: "karla", cancelled_at: null, cancellation_reason: null, cancelled_by: null, nc_invoice_id: null, created_at: LIGADO,
    bill_to_client_id: null, bill_to_name: null, bill_to_rfc: null, ligada: true, ...(porFolio[folio] || {}) }));   // el renglón completo, como en producción
  const lines = plan.flatMap(([, q1, m1, q2, m2], i) => [
    enPlan("P-0621") && { id: "l-" + (i + 1) + "a", oc_invoice_split_group_id: "g-" + (i + 1), order_id: "OP-P-0621", qty_portion: q1, amount_portion: m1, cancelled_at: null, created_at: LIGADO },
    enPlan("P-0623") && { id: "l-" + (i + 1) + "b", oc_invoice_split_group_id: "g-" + (i + 1), order_id: "OP-P-0623", qty_portion: q2, amount_portion: m2, cancelled_at: null, created_at: LIGADO }]).filter(Boolean);
  return { orders, oc_invoice_split_groups: groups, oc_invoice_split_lines: lines,
    purchase_orders: [{ id: "OC-0966", client: "INMOBILIARIA HOTSSON", client_id: "c3", status: "open", total: 114100, is_simple_oc: false, is_web_oc: false,
      created_at: "2026-10-09T16:00:00Z", created_by: "karla", vendedor: "Genaro" }] };
};
const abrirHotsson = async (p, s, quien = "karla") => {
  await abrirYEntrar(p, s, quien);
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  await p.locator('button[title^="Órdenes de Compra"]').first().click(); await p.waitForTimeout(800);
  await p.getByText("OC-0966", { exact: false }).first().click(); await p.waitForTimeout(1500);
};
const fichaDe = (p, pn) => p.locator(`[role="button"][aria-label^="Orden ${pn},"]`).first();
const entregaDe = (p, pn) => fichaDe(p, pn).getByRole("button", { name: "Marcar como Entregada", exact: true });
const ventanaDeEntrega = p => p.getByRole("dialog", { name: /Marcar como Entregada/ });
const textoDe = async loc => ((await loc.innerText().catch(() => "")) || "").replace(/\s+/g, " ").trim();
// lo que la app escribió (POST) en esa ruta desde t0, renglón por renglón
const escrito = (s, ruta, t0 = 0) => s.peticiones.filter(x => x.t >= t0 && x.m === "POST" && x.ruta === ruta).flatMap(x => Array.isArray(x.cuerpo) ? x.cuerpo : [x.cuerpo || {}]);
const ENTREGA = "/rest/v1/rpc/deliver_only";
// abre la ventana de entrega desde la ficha y confirma (si sale); devuelve lo que dijo la pantalla
const entregarDesdeLaFicha = async (p, s, pn, { confirmar = true } = {}) => {
  const b = entregaDe(p, pn), hay = await b.count();
  if (hay) { await b.click(); await p.waitForTimeout(700); }
  const tras = await texto(p), ventana = await ventanaDeEntrega(p).count(), dice = ventana ? await textoDe(ventanaDeEntrega(p)) : "";
  if (ventana && confirmar) {
    const n0 = escrito(s, ENTREGA).length;
    await ventanaDeEntrega(p).getByRole("button", { name: /Confirmar Entrega/ }).click().catch(() => {});
    await esperarQue(() => escrito(s, ENTREGA).length > n0, 6000); await p.waitForTimeout(1200);
  }
  return { hay, ventana, dice, tras };
};

await caso("ses-120-hotsson-la-ficha-entrega-lo-facturado-en-su-plan", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN();
  await abrirHotsson(p, s);
  const r = await entregarDesdeLaFicha(p, s, "P-0621");
  const rpc = escrito(s, ENTREGA);
  ok("ses-120-hotsson-la-ficha-entrega-lo-facturado-en-su-plan", r.hay === 1 && r.ventana === 1 && !/no tiene folio fiscal/i.test(r.tras) && rpc.length === 1 && rpc[0].p_order_id === "OP-P-0621",
    `«Marcar como Entregada» de P-0621: ${r.hay ? "está" : "NO está"}; al tocarla ${r.ventana ? "abre la ventana de entrega" : /no tiene folio fiscal/i.test(r.tras) ? "dice «" + (r.tras.match(/[^.]*no tiene folio fiscal[^.]*\.[^.]*\./i) || [""])[0].trim() + "» (lo que vio Karla)" : "no abre nada"}; deliver_only: ${rpc.length} vez(es)${rpc[0] ? " con " + rpc[0].p_order_id : ""}`);
});
await caso("ses-121-hotsson-la-ventana-dice-con-que-facturas", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN();
  await abrirHotsson(p, s);
  const r = await entregarDesdeLaFicha(p, s, "P-0621", { confirmar: false });
  const v = r.dice;
  ok("ses-121-hotsson-la-ventana-dice-con-que-facturas", r.ventana === 1 && /plan de la OC-0966/.test(v) && /F-159/.test(v) && /F-169/.test(v) && /658 de 658/.test(v) && /por cobrar/i.test(v)
    && !/Folio anticipado/i.test(v) && !/Estado de pago no registrado/i.test(v) && !/null|undefined|NaN/.test(v),
    `la ventana de P-0621: «${v.slice(0, 420)}»`);
});
await caso("ses-122-hotsson-la-bitacora-y-los-avisos-dicen-su-plan", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN();
  await abrirHotsson(p, s);
  const t0 = Date.now();
  await entregarDesdeLaFicha(p, s, "P-0621");
  await esperarQue(() => escrito(s, "/rest/v1/notifications", t0).length > 0, 6000); await p.waitForTimeout(500);
  const tl = escrito(s, "/rest/v1/order_timeline", t0).map(x => String(x.action || "")).filter(a => /Entregada/.test(a));
  const av = [...new Set(escrito(s, "/rest/v1/notifications", t0).map(x => String(x.message || "")))];
  ok("ses-122-hotsson-la-bitacora-y-los-avisos-dicen-su-plan", tl.length === 1 && /plan de la OC-0966/.test(tl[0]) && !/null|undefined/.test(tl[0])
    && av.length === 1 && /P-0621 entregada/.test(av[0]) && /plan de la OC-0966/.test(av[0]) && !/null|undefined/.test(av[0]),
    `la bitácora: ${JSON.stringify(tl)}; los avisos: ${JSON.stringify(av)}`);
});
await caso("ses-123-hotsson-la-ficha-no-ofrece-no-pide-factura-ni-asignar-folio", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN();
  await abrirHotsson(p, s);
  const f = fichaDe(p, "P-0621");
  const noPide = await f.getByRole("button", { name: /no pide factura/i }).count();
  const asignar = await f.getByRole("button", { name: /Asignar Folio y Entregar/i }).count();
  const guias = await f.locator("[title]").evaluateAll(els => els.map(e => e.getAttribute("title")).filter(t => /folio fiscal|entregada/i.test(t || "")));
  const mas = f.getByRole("button", { name: "Más acciones", exact: true });
  let menu = [];
  if (await mas.count()) { await mas.click(); await p.waitForTimeout(300); menu = (await f.getByRole("menuitem").allInnerTexts().catch(() => [])).map(x => x.replace(/\s+/g, " ").trim()); await p.keyboard.press("Escape"); }
  ok("ses-123-hotsson-la-ficha-no-ofrece-no-pide-factura-ni-asignar-folio", noPide === 0 && asignar === 0 && !menu.some(x => /no pide factura/i.test(x)) && !guias.some(t => /Asigna el folio/i.test(t)),
    `en la ficha de P-0621 (11 facturas en su plan): «El cliente no pide factura» ${noPide}, «Asignar Folio y Entregar» ${asignar}; su «Más»: ${JSON.stringify(menu)}; la guía: ${JSON.stringify(guias)}`);
});
await caso("ses-124-hotsson-el-mas-del-detalle-sin-no-pide-factura", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN();
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  const menu = await masDeLaOrden(p, "P-0621");
  ok("ses-124-hotsson-el-mas-del-detalle-sin-no-pide-factura", menu.length > 0 && !menu.some(x => /no pide factura/i.test(x)),
    `«Más» del detalle de P-0621: ${JSON.stringify(menu).slice(0, 260)}`);
});
await caso("ses-125-hotsson-la-oc-no-ofrece-foliar-lo-ya-facturado", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN(); s.rpcRespuestas = { list_linkable_invoices_for_oc: [] };
  await abrirHotsson(p, s);
  const asignar = await p.getByRole("button", { name: "Asignar folio", exact: true }).count(), pre = await p.getByRole("button", { name: /Pre-asignar folio/ }).count();
  const t = await texto(p), lecturas = s.peticiones.filter(x => x.ruta === "/rest/v1/rpc/list_linkable_invoices_for_oc").length;
  ok("ses-125-hotsson-la-oc-no-ofrece-foliar-lo-ya-facturado", asignar === 0 && pre === 0 && /Productos 2 · 2 facturad/.test(t) && lecturas === 0,
    `OC-0966 con sus 2 órdenes en el plan: «Asignar folio» ${asignar}, «Pre-asignar folio» ${pre}; «${(t.match(/Productos[^A-Z]{0,40}/) || [""])[0].trim()}»; lecturas de facturas sin orden: ${lecturas}`);
});
// la OC mixta: P-0621 en el plan, P-0623 no. La base folia sólo lo que no está facturado (`NOT orden_ya_facturada`): la ventana de la OC lo dice así
await caso("ses-126-oc-mixta-asignar-folio-cuenta-solo-lo-que-falta", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN({ sinPlan: ["P-0623"] }); s.rpcRespuestas = { list_linkable_invoices_for_oc: [], get_folio_emitter_enabled: true };
  await abrirHotsson(p, s);
  const b = p.getByRole("button", { name: "Asignar folio", exact: true }), hay = await b.count();
  if (hay) { await b.first().click(); await p.waitForTimeout(1200); }
  const v = await textoDe(p.getByRole("dialog").last());
  ok("ses-126-oc-mixta-asignar-folio-cuenta-solo-lo-que-falta", hay === 1 && /\b1 por facturar/.test(v) && /33,730\.00/.test(v) && !/114,100\.00/.test(v) && !/2 por facturar/.test(v)
    && /1 ya está facturada: P-0621 en el plan de la OC/.test(v),
    `OC-0966 con P-0621 en el plan y P-0623 sin: «Asignar folio» ${hay}; la ventana: «${v.slice(0, 300)}»`);
});
// pasar a Salidas la última de una OC ya facturada en su plan: no le dice «ya puedes asignar folio a la OC»
await caso("ses-127-hotsson-pasar-a-salidas-no-manda-a-foliar-la-oc", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN({ etapa: { "P-0623": "packaging" } }); s.ordenesSeMueven = true;
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  await p.locator('button[title^="Pendientes"]').first().click(); await p.waitForTimeout(800);
  await p.getByRole("tab", { name: /En la planta/ }).first().click().catch(() => {}); await p.waitForTimeout(600);
  const b = p.locator('[data-orden="OP-P-0623"] button').filter({ hasText: /Pasar/ }), hay = await b.count();
  if (hay) { await b.first().click(); await p.waitForTimeout(500); }
  const pregunta = p.locator('[aria-labelledby="dlg-confirm-titulo"]');
  if (await pregunta.count()) { await pregunta.getByRole("button", { name: /^Sí/ }).first().click().catch(() => {}); }
  const dijo = await p.waitForFunction(() => /ya está en Salidas/.test(document.body.innerText), null, { timeout: 8000, polling: 100 }).then(() => true, () => false);
  const t = await texto(p);
  ok("ses-127-hotsson-pasar-a-salidas-no-manda-a-foliar-la-oc", hay === 1 && dijo && !/asignar folio a OC-0966/i.test(t),
    `«Pasar a Salidas» de P-0623: ${hay}; lo que dijo: «${(t.match(/P-0623[^.]*ya está en Salidas[^.]*\./) || [""])[0]}»`);
});

// ── vuelta 2, por donde no se diseñó: lo de antes sigue igual (folio propio, partes, agrupada), la lectura del plan que falla, la base que rechaza,
//    el doble clic, Esc y el clic afuera, el plan que se cancela con la ventana abierta, 30 facturas (el tope del plan) con un cliente de nombre
//    larguísimo en las dos pantallas de Marcelo, la maquila recibida, otro rol y la OC mixta ──
// tres que se entregan sin folio nuevo, una por cada pata que no es el plan, en la cola de Karla («Pendientes de Folio»)
const TRES_PATAS = () => ({
  orders: [ordenK("P-0960", { stage: "salidas", invoice_folio: "F-9904", invoice_pre_assigned: true, invoice_type: "factura", payment_status: "unpaid", invoiced_by: "karla", invoiced_at: haceH(30) }),
    ordenK("P-0961", { stage: "salidas", price: 5000, quantity: 500 }),
    ordenK("P-0962", { stage: "salidas", grouped_invoice_folio: "F-180" })],
  order_invoice_splits: [
    { id: "sp-1", order_id: "OP-P-0961", position: 1, qty_portion: 300, amount_portion: 3000, doc_type: "factura", invoice_folio: "F-170", invoice_pre_assigned: true, payment_status: "unpaid", cancelled_at: null, cancellation_reason: null, cancelled_by: null, created_at: haceH(40) },
    { id: "sp-2", order_id: "OP-P-0961", position: 2, qty_portion: 200, amount_portion: 2000, doc_type: "por_facturar", invoice_folio: null, invoice_pre_assigned: false, payment_status: null, cancelled_at: null, cancellation_reason: null, cancelled_by: null, created_at: haceH(40) }] });
const entregaEnLaCola = (p, pn) => p.getByRole("button", { name: new RegExp("^Marcar como Entregada · " + pn + "\\b") });
const entregarDesdeLaCola = async (p, s, pn) => {
  await entregaEnLaCola(p, pn).first().click().catch(() => {}); await p.waitForTimeout(700);
  const dice = await textoDe(ventanaDeEntrega(p)), t0 = Date.now();
  await ventanaDeEntrega(p).getByRole("button", { name: /Confirmar Entrega/ }).click().catch(() => {});
  await esperarQue(() => escrito(s, "/rest/v1/notifications", t0).length > 0, 6000); await p.waitForTimeout(400);
  return { dice, tl: escrito(s, "/rest/v1/order_timeline", t0).map(x => String(x.action || "")).filter(a => /Entregada/.test(a)),
    av: [...new Set(escrito(s, "/rest/v1/notifications", t0).map(x => String(x.message || "")))], rpc: escrito(s, ENTREGA, t0).map(x => x.p_order_id) };
};
await caso("ses-128-el-folio-anticipado-se-entrega-como-siempre", async ({ p, s }) => {
  s.filas = TRES_PATAS();
  await abrirYEntrar(p, s, "karla"); await esperarMenu(p, /^Pendientes/); await despertar(p);
  const r = await entregarDesdeLaCola(p, s, "P-0960");
  ok("ses-128-el-folio-anticipado-se-entrega-como-siempre", /Folio anticipado ya asignado/i.test(r.dice) && /F-9904/.test(r.dice) && /Estado de pago: No pagada/.test(r.dice)
    && JSON.stringify(r.rpc) === '["OP-P-0960"]' && r.tl.length === 1 && r.tl[0] === "✅ Entregada (folio F-9904 ya asignado)" && r.av.length === 1 && /folio F-9904 \(anticipado\)/.test(r.av[0]),
    `la ventana: «${r.dice.slice(0, 200)}»; deliver_only ${JSON.stringify(r.rpc)}; la bitácora ${JSON.stringify(r.tl)}; el aviso ${JSON.stringify(r.av)}`);
});
await caso("ses-129-por-partes-dice-sus-partes-y-lo-que-falta", async ({ p, s }) => {
  s.filas = TRES_PATAS();
  await abrirYEntrar(p, s, "karla"); await esperarMenu(p, /^Pendientes/); await despertar(p);
  const r = await entregarDesdeLaCola(p, s, "P-0961");
  ok("ses-129-por-partes-dice-sus-partes-y-lo-que-falta", /Facturada por partes/.test(r.dice) && /F-170/.test(r.dice) && /300 de 500 piezas/.test(r.dice) && /Facturar siguiente parte/.test(r.dice)
    && !/Folio anticipado/i.test(r.dice) && !/null|undefined|NaN/.test(r.dice) && JSON.stringify(r.rpc) === '["OP-P-0961"]'
    && r.tl.length === 1 && /por partes: F-170/.test(r.tl[0]) && r.av.length === 1 && /por partes: F-170/.test(r.av[0]) && !/null/.test(r.tl[0] + r.av[0]),
    `la ventana: «${r.dice.slice(0, 260)}»; la bitácora ${JSON.stringify(r.tl)}; el aviso ${JSON.stringify(r.av)}`);
});
await caso("ses-130-la-agrupada-dice-su-factura", async ({ p, s }) => {
  s.filas = TRES_PATAS();
  await abrirYEntrar(p, s, "karla"); await esperarMenu(p, /^Pendientes/); await despertar(p);
  const r = await entregarDesdeLaCola(p, s, "P-0962");
  ok("ses-130-la-agrupada-dice-su-factura", /factura agrupada F-180/.test(r.dice) && !/Folio anticipado/i.test(r.dice) && !/Estado de pago/.test(r.dice) && !/null|undefined|NaN/.test(r.dice)
    && JSON.stringify(r.rpc) === '["OP-P-0962"]' && r.tl.length === 1 && /factura agrupada F-180/.test(r.tl[0]) && r.av.length === 1 && /factura agrupada F-180/.test(r.av[0]),
    `la ventana: «${r.dice.slice(0, 220)}»; la bitácora ${JSON.stringify(r.tl)}; el aviso ${JSON.stringify(r.av)}`);
});
await caso("ses-131-sin-la-lectura-del-plan-no-ofrece-nada-de-folio", async ({ p, s }) => {
  s.filas = { ...HOTSSON_PLAN(), oc_invoice_split_lines: "falla" }; s.rpcRespuestas = { list_linkable_invoices_for_oc: [] };
  await abrirYEntrar(p, s, "karla"); await esperarMenu(p, /^Pendientes/);
  const aviso = await p.waitForFunction(() => /No se pudo verificar la facturación/.test(document.body.innerText), null, { timeout: 30000, polling: 200 }).then(() => true, () => false);
  await despertar(p);
  await p.locator('button[title^="Órdenes de Compra"]').first().click(); await p.waitForTimeout(800);
  await p.getByText("OC-0966", { exact: false }).first().click(); await p.waitForTimeout(1500);
  const f = fichaDe(p, "P-0621");
  const n = { entregar: await f.getByRole("button", { name: "Marcar como Entregada", exact: true }).count(), foliar: await f.getByRole("button", { name: /Asignar Folio y Entregar/ }).count(),
    noPide: await f.getByRole("button", { name: /no pide factura/i }).count(), oc: await p.getByRole("button", { name: "Asignar folio", exact: true }).count() };
  ok("ses-131-sin-la-lectura-del-plan-no-ofrece-nada-de-folio", aviso && n.entregar === 0 && n.foliar === 0 && n.noPide === 0 && n.oc === 0,
    `con el plan sin leer (aviso: ${aviso ? "sí" : "NO"}), en P-0621 y su OC: ${JSON.stringify(n)} (todo en 0: no se sabe)`);
});
await caso("ses-132-la-base-rechaza-la-entrega", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN(); s.rpcFalla = "deliver_only";
  await abrirHotsson(p, s);
  const t0 = Date.now();
  await entregarDesdeLaFicha(p, s, "P-0621");
  await p.waitForTimeout(800);
  const t = await texto(p), tl = escrito(s, "/rest/v1/order_timeline", t0).filter(x => /Entregada/.test(String(x.action || ""))).length;
  const sigue = await entregaDe(p, "P-0621").count() + (await ventanaDeEntrega(p).count());
  ok("ses-132-la-base-rechaza-la-entrega", /falla de prueba en deliver_only/.test(t) && tl === 0 && sigue > 0 && escrito(s, "/rest/v1/notifications", t0).length === 0,
    `la base rechaza: ${/falla de prueba/.test(t) ? "lo dice" : "NO lo dice"}; bitácora «Entregada» ${tl}; avisos ${escrito(s, "/rest/v1/notifications", t0).length}; P-0621 ${sigue ? "sigue por entregar" : "YA NO SE VE"}`);
});
await caso("ses-133-doble-clic-en-confirmar-entrega-una-vez", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN();
  await abrirHotsson(p, s);
  await entregaDe(p, "P-0621").click().catch(() => {}); await p.waitForTimeout(700);
  // los dos clics en el mismo instante, al mismo botón (el de Playwright pega el segundo donde estaba, y el botón cambia a «Procesando…»)
  await ventanaDeEntrega(p).getByRole("button", { name: /Confirmar Entrega/ }).evaluate(b => { b.click(); b.click(); }).catch(() => {});
  await esperarQuieto(() => escrito(s, ENTREGA).length, 2500, 10000);
  const n = escrito(s, ENTREGA).length, tl = escrito(s, "/rest/v1/order_timeline").filter(x => /Entregada/.test(String(x.action || ""))).length;
  ok("ses-133-doble-clic-en-confirmar-entrega-una-vez", n === 1 && tl === 1, `dos clics en «Confirmar Entrega»: deliver_only ${n} vez(es), bitácora «Entregada» ${tl}`);
});
await caso("ses-134-esc-y-clic-afuera-no-entregan", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN();
  await abrirHotsson(p, s);
  await entregaDe(p, "P-0621").click().catch(() => {}); await p.waitForTimeout(600);
  const abrio1 = await ventanaDeEntrega(p).count();
  await p.keyboard.press("Escape"); await p.waitForTimeout(500);
  const tras1 = await ventanaDeEntrega(p).count();
  await entregaDe(p, "P-0621").click().catch(() => {}); await p.waitForTimeout(600);
  const abrio2 = await ventanaDeEntrega(p).count();
  await p.mouse.click(8, 8); await p.waitForTimeout(500);
  const tras2 = await ventanaDeEntrega(p).count();
  ok("ses-134-esc-y-clic-afuera-no-entregan", abrio1 === 1 && tras1 === 0 && abrio2 === 1 && tras2 === 0 && escrito(s, ENTREGA).length === 0,
    `Esc: abrió ${abrio1}, quedó ${tras1}; clic afuera: abrió ${abrio2}, quedó ${tras2}; deliver_only ${escrito(s, ENTREGA).length}`);
});
await caso("ses-135-el-plan-se-cancela-con-la-ventana-abierta", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN();
  await abrirHotsson(p, s);
  await entregaDe(p, "P-0621").click().catch(() => {}); await p.waitForTimeout(700);
  const antes = await textoDe(ventanaDeEntrega(p));
  // en otra sesión cancelan el plan entero: la recarga trae sus facturas y sus líneas canceladas
  const ya = "2026-11-03T17:00:00Z";
  s.filas = { ...s.filas, oc_invoice_split_groups: s.filas.oc_invoice_split_groups.map(g => ({ ...g, cancelled_at: ya })), oc_invoice_split_lines: s.filas.oc_invoice_split_lines.map(l => ({ ...l, cancelled_at: ya })) };
  await regresaALaPestana(p);
  const dice = await p.waitForFunction(() => /Ya no está facturada/.test(document.body.innerText), null, { timeout: 10000, polling: 200 }).then(() => true, () => false);
  const b = ventanaDeEntrega(p).getByRole("button", { name: /Confirmar Entrega/ });
  const apagado = await b.isDisabled().catch(() => false);
  await b.click({ force: true, timeout: 2000 }).catch(() => {}); await p.waitForTimeout(800);
  ok("ses-135-el-plan-se-cancela-con-la-ventana-abierta", /plan de la OC-0966/.test(antes) && dice && apagado && escrito(s, ENTREGA).length === 0,
    `al abrir: ${/plan de la OC-0966/.test(antes) ? "su plan" : "«" + antes.slice(0, 80) + "»"}; cancelado el plan, la ventana ${dice ? "dice «Ya no está facturada»" : "NO lo dice"}; «Confirmar Entrega» ${apagado ? "apagado" : "PRENDIDO"}; deliver_only ${escrito(s, ENTREGA).length}`);
});
// 30 facturas, el tope del plan (v10.84.107), y el cliente de nombre más largo: la ventana cabe y su botón se ve, a 1366 y a 1920
const PLAN_30 = Array.from({ length: 30 }, (_, i) => ["F-" + (300 + i), i < 28 ? 22 : 21, i < 28 ? 2687.14 : 2565.04, i < 6 ? 15 : 14, i < 6 ? 1187.68 : 1108.46, i % 3 ? "paid" : "unpaid"]);
await caso("ses-136-treinta-facturas-y-nombre-largo-en-las-dos-pantallas", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN({ plan: PLAN_30, extra: { "P-0621": { client: LARGO } } });
  await abrirHotsson(p, s);
  const medir = () => p.evaluate(() => {
    const d = [...document.querySelectorAll('[role="dialog"]')].find(x => /Marcar como Entregada/.test(x.textContent || ""));
    if (!d) return null;
    const b = [...d.querySelectorAll("button")].find(x => /Confirmar Entrega/.test(x.textContent || "")), r = b ? b.getBoundingClientRect() : null;
    return { boton: !!r && r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth, ancho: d.scrollWidth <= d.clientWidth + 1, pagina: document.documentElement.scrollWidth <= innerWidth + 1,
      facturas: d.querySelectorAll('[role="listitem"]').length };
  });
  await entregaDe(p, "P-0621").click().catch(() => {}); await p.waitForTimeout(700);
  const a1366 = await medir(), dice = await textoDe(ventanaDeEntrega(p));
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(500);
  const a1920 = await medir();
  const bien = m => !!m && m.boton && m.ancho && m.pagina && m.facturas === 30;
  ok("ses-136-treinta-facturas-y-nombre-largo-en-las-dos-pantallas", bien(a1366) && bien(a1920) && /30 facturas/.test(dice) && /658 de 658/.test(dice) && /10 por cobrar/.test(dice),
    `a 1366: ${JSON.stringify(a1366)}; a 1920: ${JSON.stringify(a1920)}; «${dice.slice(0, 160)}»`);
});
await caso("ses-137-la-maquila-recibida-del-plan-se-entrega", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN({ etapa: { "P-0623": "maq_received" }, extra: { "P-0623": { order_type: "maquila", maq_price: 33730, maq_cost: 21000, maquila_provider: "SERIGRAFÍA LÓPEZ" } } });
  await abrirHotsson(p, s);
  const r = await entregarDesdeLaFicha(p, s, "P-0623");
  const rpc = escrito(s, ENTREGA);
  ok("ses-137-la-maquila-recibida-del-plan-se-entrega", r.hay === 1 && r.ventana === 1 && /plan de la OC-0966/.test(r.dice) && /426 de 426/.test(r.dice) && rpc.length === 1 && rpc[0].p_order_id === "OP-P-0623",
    `P-0623 (maquila recibida): «Marcar como Entregada» ${r.hay}; ventana ${r.ventana} «${r.dice.slice(0, 140)}»; deliver_only ${rpc.length}`);
});
await caso("ses-138-lupita-no-entrega-lo-del-plan", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN(); s.rpcRespuestas = { list_linkable_invoices_for_oc: [] };
  await abrirHotsson(p, s, "lupita");
  const n = { entregar: await p.getByRole("button", { name: "Marcar como Entregada", exact: true }).count(), foliar: await p.getByRole("button", { name: /Asignar Folio y Entregar/ }).count(),
    noPide: await p.getByRole("button", { name: /no pide factura/i }).count() };
  ok("ses-138-lupita-no-entrega-lo-del-plan", n.entregar === 0 && n.foliar === 0 && n.noPide === 0, `Lupita en OC-0966: ${JSON.stringify(n)} (es de Karla y Dirección)`);
});
// la OC mixta: P-0621 en el plan, P-0623 no. Lo que falta es P-0623 (con IVA, $39,126.80): el aviso de las facturas sin orden lo compara con eso, y cada
//   ficha ofrece lo suyo (P-0623 se folia y puede esperar al cliente; P-0621 sólo se entrega)
await caso("ses-139-oc-mixta-cada-ficha-lo-suyo-y-lo-que-falta", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN({ sinPlan: ["P-0623"] });
  s.rpcRespuestas = { list_linkable_invoices_for_oc: [{ doc_number: "F-171", doc_type: "factura", amount: 39126.80, issued_date: "2026-11-01", dias_sin_orden: 2, monto_cuadra: false }] };
  await abrirHotsson(p, s);
  const aviso = ((await p.locator("[data-sin-orden-de-la-oc]").first().innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  const f1 = fichaDe(p, "P-0621"), f3 = fichaDe(p, "P-0623");
  const n = { p0621: { entregar: await f1.getByRole("button", { name: "Marcar como Entregada", exact: true }).count(), noPide: await f1.getByRole("button", { name: /no pide factura/i }).count() },
    p0623: { foliar: await f3.getByRole("button", { name: /Asignar Folio y Entregar/ }).count(), noPide: await f3.getByRole("button", { name: /no pide factura/i }).count() } };
  ok("ses-139-oc-mixta-cada-ficha-lo-suyo-y-lo-que-falta", /F-171/.test(aviso) && /justo lo que falta/.test(aviso) && n.p0621.entregar === 1 && n.p0621.noPide === 0 && n.p0623.foliar === 1 && n.p0623.noPide === 1,
    `el aviso: «${aviso.slice(0, 200)}»; las fichas: ${JSON.stringify(n)}`);
});

// ════════════════════════ La factura ligada se ve ligada (v10.84.173) ════════════════════════
// 3-nov, en la captura de Karla: las 11 facturas de Hotsson sin su etiqueta «LIGADA». `reload` no pedía la columna `ligada` (ni `bill_to_name`), así que la vista del
// plan y su ventana nunca la vieron en producción (13 ligadas: OC-0960 y OC-0966): a Dirección le ofrecían «Cancelar factura» y le decían «se cancela en CobranzaFlow,
// con saldo 0», cuando la base sólo la desliga (ni la cancela ni toca sus cobros). El banco del plan le da `ligada` por props, por eso pasaba; aquí va la lectura de verdad.
// Vuelta 1: escritas antes del cambio.
const CANCELA_GRUPO = "/rest/v1/rpc/cancel_oc_invoice_split_group";
const RESPUESTAS_PLAN = { list_linkable_invoices_for_oc: [], cancel_oc_invoice_split_group: { oc_id: "OC-0966", doc_type: "factura", lines_cancelled: 2 } };
const grupoDelPlan = p => p.getByRole("button", { name: /^(Desligar|Cancelar) factura$/ });
const ventanaDelPlan = p => p.locator('[role="dialog"][aria-labelledby="dlg-cancelar-matriz-titulo"]');
const motivoDelPlan = p => p.locator("#cancelar-matriz-motivo");
const confirmarDelPlan = (p, folio) => ventanaDelPlan(p).getByRole("button", { name: new RegExp("^(Desligar|Cancelar) " + folio + "( y sus \\d+ líneas| y su línea)?$") });
const delPlan = async p => ({ ligadas: await p.getByText("LIGADA · ya existía", { exact: true }).count(), desligar: await p.getByRole("button", { name: "Desligar factura", exact: true }).count(),
  cancelar: await p.getByRole("button", { name: "Cancelar factura", exact: true }).count(), lineas: await p.locator('button[title^="Saca esta orden de la factura"]').count() });
// lo que deja la base al desligar: la factura y sus líneas con cancelled_at, y `ligada` se queda
const conDesligadas = (f, folios) => {
  const ya = "2026-11-03T17:00:00Z", motivo = "Se ligó la factura equivocada", ids = new Set(f.oc_invoice_split_groups.filter(g => folios.includes(g.folio)).map(g => g.id));
  return { ...f, oc_invoice_split_groups: f.oc_invoice_split_groups.map(g => ids.has(g.id) ? { ...g, cancelled_at: ya, cancellation_reason: motivo, cancelled_by: "marcelo" } : g),
    oc_invoice_split_lines: f.oc_invoice_split_lines.map(l => ids.has(l.oc_invoice_split_group_id) ? { ...l, cancelled_at: ya, cancellation_reason: "Grupo cancelado: " + motivo, cancelled_by: "marcelo" } : l) };
};
for (const quien of ["karla", "lupita"]) await caso(`ses-140-ligadas-${quien}-las-ve-ligadas-sin-botones`, async ({ p, s }) => {
  s.filas = HOTSSON_PLAN(); s.rpcRespuestas = RESPUESTAS_PLAN;
  await abrirHotsson(p, s, quien);
  const n = await delPlan(p);
  ok(`ses-140-ligadas-${quien}-las-ve-ligadas-sin-botones`, n.ligadas === 11 && n.desligar === 0 && n.cancelar === 0 && n.lineas === 0, `${quien} en OC-0966: ${JSON.stringify(n)} (11 ligadas y sin botones: desligar es de Dirección)`);
});
await caso("ses-141-ligadas-direccion-desliga-no-cancela", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN(); s.rpcRespuestas = RESPUESTAS_PLAN;
  await abrirHotsson(p, s, "marcelo");
  const n = await delPlan(p);
  ok("ses-141-ligadas-direccion-desliga-no-cancela", n.ligadas === 11 && n.desligar === 11 && n.cancelar === 0 && n.lineas === 0, `Dirección en OC-0966: ${JSON.stringify(n)} (a una ligada no se le quita un renglón)`);
});
await caso("ses-142-ligada-la-ventana-dice-que-se-desliga", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN(); s.rpcRespuestas = RESPUESTAS_PLAN;
  await abrirHotsson(p, s, "marcelo");
  await grupoDelPlan(p).last().click(); await p.waitForTimeout(500);
  const v = await textoDe(ventanaDelPlan(p));
  ok("ses-142-ligada-la-ventana-dice-que-se-desliga", /Desligar F-169 del plan de OC-0966/.test(v) && /F-169 no se cancela/.test(v) && /sin orden de producción/.test(v) && /Por qué se desliga/.test(v) && /Desligar F-169 y sus 2 líneas/.test(v)
    && !/se cancela en CobranzaFlow/.test(v) && !/saldo 0/.test(v) && !/timbrada ante el SAT/.test(v) && !/No se deshace/.test(v) && !/Por qué se cancela/.test(v), `la ventana dice: «${v.slice(0, 420)}»`);
});
await caso("ses-143-desligar-llama-a-la-base-y-dice-desligada", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN(); s.rpcRespuestas = RESPUESTAS_PLAN;
  await abrirHotsson(p, s, "marcelo");
  await grupoDelPlan(p).last().click(); await p.waitForTimeout(500);
  await motivoDelPlan(p).fill("Se ligó la factura equivocada");
  s.filas = conDesligadas(s.filas, ["F-169"]);   // lo que hace la base: la recarga ya la trae desligada
  await confirmarDelPlan(p, "F-169").click();
  await esperarQue(() => escrito(s, CANCELA_GRUPO).length > 0, 6000); await p.waitForTimeout(900);
  const rpc = escrito(s, CANCELA_GRUPO), t = await texto(p), sigue = await ventanaDelPlan(p).count(), n = await delPlan(p);
  ok("ses-143-desligar-llama-a-la-base-y-dice-desligada", rpc.length === 1 && rpc[0].p_group_id === "g-11" && /equivocada/.test(rpc[0].p_reason) && /F-169 desligada/.test(t) && !/F-169 cancelada/.test(t) && sigue === 0 && n.desligar === 10,
    `RPC ${rpc.length} (${rpc[0]?.p_group_id}); ventana abierta ${sigue}; aviso: ${(t.match(/F-169 [a-z]+[^.]{0,60}/) || ["ninguno"])[0]}; ${JSON.stringify(n)}`);
});
await caso("ses-144-la-desligada-no-dice-cancelada", async ({ p, s }) => {
  s.filas = conDesligadas(HOTSSON_PLAN(), ["F-169"]); s.rpcRespuestas = RESPUESTAS_PLAN;
  await abrirHotsson(p, s, "marcelo");
  const n = await delPlan(p), t = await texto(p), c = { desligada: await p.getByText("DESLIGADA", { exact: true }).count(), cancelada: await p.getByText("CANCELADA", { exact: true }).count(),
    enLineas: await p.getByText("(desligada)", { exact: true }).count(), lineasCanceladas: await p.getByText("(cancelada)", { exact: true }).count() };
  const r = await entregarDesdeLaFicha(p, s, "P-0621", { confirmar: false });
  ok("ses-144-la-desligada-no-dice-cancelada", n.ligadas === 10 && n.desligar === 10 && c.desligada === 1 && c.cancelada === 0 && c.enLineas === 2 && c.lineasCanceladas === 0 && /10 facturas del plan/.test(t) && /· 1 desligada/.test(t) && !/· 1 cancelada/.test(t)
    && /10 facturas/.test(r.dice) && !/F-169/.test(r.dice), `${JSON.stringify(n)} ${JSON.stringify(c)}; la ventana de entrega: «${r.dice.slice(0, 120)}»`);
});
// la de control: pasa antes y después del cambio. La que no se ligó sigue siendo «Cancelar», con lo que eso hace
await caso("ses-145-la-que-no-se-ligo-se-cancela-como-siempre", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN({ plan: PLAN_HOTSSON.slice(0, 2), grupos: { "F-159": { ligada: false }, "F-160": { ligada: false } } }); s.rpcRespuestas = RESPUESTAS_PLAN;
  await abrirHotsson(p, s, "marcelo");
  const n = await delPlan(p);
  await grupoDelPlan(p).last().click(); await p.waitForTimeout(500);
  const v = await textoDe(ventanaDelPlan(p));
  await motivoDelPlan(p).fill("El cliente canceló el pedido");
  await confirmarDelPlan(p, "F-160").click();
  await esperarQue(() => escrito(s, CANCELA_GRUPO).length > 0, 6000); await p.waitForTimeout(900);
  const t = await texto(p);
  ok("ses-145-la-que-no-se-ligo-se-cancela-como-siempre", n.cancelar === 2 && n.desligar === 0 && n.lineas === 4 && n.ligadas === 0 && /Cancelar F-160 del plan de OC-0966/.test(v) && /se cancela en CobranzaFlow/.test(v) && /No se deshace/.test(v) && /Por qué se cancela/.test(v)
    && !/sin orden de producción/.test(v) && /F-160 cancelada/.test(t), `${JSON.stringify(n)}; la ventana: «${v.slice(0, 240)}»; el aviso: ${(t.match(/F-160 [a-z]+[^.]{0,40}/) || ["ninguno"])[0]}`);
});
await caso("ses-146-cada-factura-del-plan-lo-suyo", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN({ plan: PLAN_HOTSSON.slice(0, 3), grupos: { "F-160": { ligada: false }, "F-161": { ligada: null } } }); s.rpcRespuestas = RESPUESTAS_PLAN;
  await abrirHotsson(p, s, "marcelo");
  const n = await delPlan(p);
  ok("ses-146-cada-factura-del-plan-lo-suyo", n.ligadas === 1 && n.desligar === 1 && n.cancelar === 2 && n.lineas === 4, `F-159 ligada, F-160 no, F-161 sin dato: ${JSON.stringify(n)}`);
});
await caso("ses-147-el-tercero-que-paga-se-ve", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN({ plan: PLAN_HOTSSON.slice(0, 3), grupos: { "F-160": { ligada: false, bill_to_client_id: "c9", bill_to_name: "Aleksandra Wiśniewska-Kowalczyk", bill_to_rfc: "XAXX010101000" },
    "F-161": { ligada: false, bill_to_client_id: "c10", bill_to_name: "نور الهدى عبد الرحمن", bill_to_rfc: "XAXX010101000" } } }); s.rpcRespuestas = RESPUESTAS_PLAN;
  await abrirHotsson(p, s);
  const t = await p.locator("[data-tercero]").allInnerTexts();
  ok("ses-147-el-tercero-que-paga-se-ve", t.length === 2 && /Paga: Aleksandra Wiśniewska-Kowalczyk \(tercero\)/.test(t[0]) && /نور الهدى عبد الرحمن/.test(t[1]), `«Paga»: ${JSON.stringify(t)}`);
});
await caso("ses-148-la-base-no-deja-desligar", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN(); s.rpcRespuestas = RESPUESTAS_PLAN; s.rpcFalla = "cancel_oc_invoice_split_group";
  await abrirHotsson(p, s, "marcelo");
  await grupoDelPlan(p).last().click(); await p.waitForTimeout(500);
  await motivoDelPlan(p).fill("Se ligó la factura equivocada");
  await confirmarDelPlan(p, "F-169").click();
  await p.waitForFunction(() => /la base no lo aceptó/.test(document.body.innerText), null, { timeout: 8000, polling: 200 }).catch(() => {});   // (`motivoDeLaBase`: lo técnico no se enseña)
  const v = await textoDe(ventanaDelPlan(p)), valor = await motivoDelPlan(p).inputValue().catch(() => ""), t = await texto(p);
  ok("ses-148-la-base-no-deja-desligar", /No se desligó F-169: la base no lo aceptó/.test(v) && !/No se canceló/.test(v) && valor === "Se ligó la factura equivocada" && !/F-169 desligada/.test(t),
    `la ventana: «${v.slice(-170)}»; el motivo se queda: «${valor}»`);
});
await caso("ses-149-doble-clic-en-desligar-una-vez", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN(); s.rpcRespuestas = RESPUESTAS_PLAN;
  await abrirHotsson(p, s, "marcelo");
  await grupoDelPlan(p).last().click(); await p.waitForTimeout(500);
  await motivoDelPlan(p).fill("Se ligó la factura equivocada");
  await confirmarDelPlan(p, "F-169").evaluate(b => { b.click(); b.click(); }).catch(() => {});
  await esperarQuieto(() => escrito(s, CANCELA_GRUPO).length, 2500, 10000);
  ok("ses-149-doble-clic-en-desligar-una-vez", escrito(s, CANCELA_GRUPO).length === 1, `dos clics al confirmar: cancel_oc_invoice_split_group ${escrito(s, CANCELA_GRUPO).length} vez(es)`);
});
await caso("ses-150-esc-y-clic-afuera-con-motivo-no-desligan", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN(); s.rpcRespuestas = RESPUESTAS_PLAN;
  await abrirHotsson(p, s, "marcelo");
  await grupoDelPlan(p).last().click(); await p.waitForTimeout(700);
  await motivoDelPlan(p).fill("Se ligó la factura equivocada");
  await p.keyboard.press("Escape"); await p.waitForTimeout(400);
  const pregunta = await texto(p);
  await p.getByRole("button", { name: "Seguir aquí", exact: true }).click().catch(() => {}); await p.waitForTimeout(400);
  const valor = await motivoDelPlan(p).inputValue().catch(() => "");
  await p.mouse.click(4, 400); await p.waitForTimeout(400);
  const cerrar = p.getByRole("button", { name: /^Cerrar sin (desligar|cancelar)$/ }), preguntaAfuera = await cerrar.count();
  await cerrar.click().catch(() => {}); await p.waitForTimeout(400);
  ok("ses-150-esc-y-clic-afuera-con-motivo-no-desligan", /¿Cerrar sin desligar\?/.test(pregunta) && /No se desliga nada/.test(pregunta) && !/sin cancelar/.test(pregunta) && valor === "Se ligó la factura equivocada" && preguntaAfuera === 1
    && await ventanaDelPlan(p).count() === 0 && escrito(s, CANCELA_GRUPO).length === 0, `Esc: «${(pregunta.match(/¿Cerrar[^?]*\?[^.]*\.[^.]*\./) || ["sin pregunta"])[0]}»; el motivo sigue: «${valor}»; clic afuera pregunta ${preguntaAfuera}; RPC ${escrito(s, CANCELA_GRUPO).length}`);
});
await caso("ses-151-se-desliga-en-otra-sesion-con-la-ventana-abierta", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN(); s.rpcRespuestas = RESPUESTAS_PLAN;
  await abrirHotsson(p, s, "marcelo");
  await grupoDelPlan(p).last().click(); await p.waitForTimeout(500);
  s.filas = conDesligadas(s.filas, ["F-169"]);
  await regresaALaPestana(p);
  const llego = await p.waitForFunction(() => /en otra sesión/.test(document.body.innerText), null, { timeout: 10000, polling: 200 }).then(() => true, () => false);
  const v = await textoDe(ventanaDelPlan(p)), b = confirmarDelPlan(p, "F-169"), apagado = await b.isDisabled().catch(() => false);
  await b.click({ force: true, timeout: 2000 }).catch(() => {}); await p.waitForTimeout(600);
  ok("ses-151-se-desliga-en-otra-sesion-con-la-ventana-abierta", llego && /se desligó en otra sesión/.test(v) && /Ya está desligada/.test(v) && !/se canceló/.test(v) && !/0 líneas/.test(v) && apagado && escrito(s, CANCELA_GRUPO).length === 0,
    `la ventana: «${v.slice(0, 300)}»; confirmar ${apagado ? "apagado" : "PRENDIDO"}; RPC ${escrito(s, CANCELA_GRUPO).length}`);
});
// lo raro de la lista de break-ui, por la base: una etiqueta y un tercero sin dónde cortar, en las dos pantallas de Marcelo
await caso("ses-152-el-plan-ligado-cabe-en-las-dos-pantallas", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN({ grupos: { "F-159": { label: "IMG_20250914_183022_HDR_portrait_edited_edited.HEIC".repeat(4), bill_to_client_id: "c9", bill_to_name: "IMG_20250914_183022_HDR_portrait_edited_edited.HEIC".repeat(6) } } }); s.rpcRespuestas = RESPUESTAS_PLAN;
  await abrirHotsson(p, s, "marcelo");
  const medir = async () => {
    await grupoDelPlan(p).last().scrollIntoViewIfNeeded().catch(() => {}); await p.waitForTimeout(300);
    return p.evaluate(() => {
      const botones = [...document.querySelectorAll("button")].filter(b => b.innerText.trim() === "Desligar factura"), ult = botones[botones.length - 1], r = ult?.getBoundingClientRect();
      const hit = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
      const raros = [...document.querySelectorAll("span,div")].filter(e => !e.children.length && /IMG_2025/.test(e.textContent)).concat([...document.querySelectorAll("[data-tercero]")]);
      const seSalen = raros.filter(e => { const card = e.closest('div[style*="border-radius: 8px"]'), q = document.createRange(); q.selectNodeContents(e); return card && q.getBoundingClientRect().right > card.getBoundingClientRect().right + 1; }).length;   // el texto, no su caja
      return { botones: botones.length, fuera: botones.filter(b => { const q = b.getBoundingClientRect(); return q.left < 0 || q.right > innerWidth; }).length, seVe: !!hit && (hit === ult || !!ult?.contains(hit)),
        raros: raros.length, seSalen, pagina: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
    });
  };
  // su ventana también: el botón de confirmar se ve (lo que tapa o recorta, el renglón de hasta abajo)
  const medirVentana = async () => {
    await grupoDelPlan(p).last().click(); await p.waitForTimeout(400);
    const r = await confirmarDelPlan(p, "F-169").evaluate(b => { const q = b.getBoundingClientRect(), hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return !!hit && (hit === b || b.contains(hit)) && q.bottom <= innerHeight; }).catch(() => false);
    await ventanaDelPlan(p).getByRole("button", { name: "Volver", exact: true }).click().catch(() => {}); await p.waitForTimeout(300);
    return r;
  };
  const a1366 = await medir(), v1366 = await medirVentana();
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(400);
  const a1920 = await medir(), v1920 = await medirVentana();
  const bien = a => a.botones === 11 && a.fuera === 0 && a.seVe && a.raros >= 2 && a.seSalen === 0 && !a.pagina;
  ok("ses-152-el-plan-ligado-cabe-en-las-dos-pantallas", bien(a1366) && bien(a1920) && v1366 && v1920, `1366: ${JSON.stringify(a1366)}, ventana ${v1366} · 1920: ${JSON.stringify(a1920)}, ventana ${v1920}`);
});
// la lectura de las facturas del plan se cae y la de sus líneas no: se sabe que hay plan, no con qué facturas. Nada de foliar ni de entregar «con 0 facturas»: se avisa
await caso("ses-153-sin-leer-las-facturas-del-plan-no-ofrece-nada-de-folio", async ({ p, s }) => {
  s.filas = { ...HOTSSON_PLAN(), oc_invoice_split_groups: "falla" }; s.rpcRespuestas = RESPUESTAS_PLAN;
  await abrirYEntrar(p, s, "karla"); await esperarMenu(p, /^Pendientes/);
  const aviso = await p.waitForFunction(() => /No se pudo verificar la facturación/.test(document.body.innerText), null, { timeout: 30000, polling: 200 }).then(() => true, () => false);
  await despertar(p);
  await p.locator('button[title^="Órdenes de Compra"]').first().click(); await p.waitForTimeout(800);
  await p.getByText("OC-0966", { exact: false }).first().click(); await p.waitForTimeout(1500);
  const f = fichaDe(p, "P-0621");
  const n = { entregar: await f.getByRole("button", { name: "Marcar como Entregada", exact: true }).count(), foliar: await f.getByRole("button", { name: /Asignar Folio y Entregar/ }).count(),
    noPide: await f.getByRole("button", { name: /no pide factura/i }).count(), oc: await p.getByRole("button", { name: "Asignar folio", exact: true }).count() };
  ok("ses-153-sin-leer-las-facturas-del-plan-no-ofrece-nada-de-folio", aviso && n.entregar === 0 && n.foliar === 0 && n.noPide === 0 && n.oc === 0,
    `con las facturas del plan sin leer (aviso: ${aviso ? "sí" : "NO"}), en P-0621 y su OC: ${JSON.stringify(n)} (todo en 0: no se sabe)`);
});
// todas desligadas: la orden ya no está facturada, así que le toca su folio; el plan lo cuenta como desligadas, no canceladas
await caso("ses-154-toda-desligada-la-orden-vuelve-a-por-facturar", async ({ p, s }) => {
  s.filas = conDesligadas(HOTSSON_PLAN(), PLAN_HOTSSON.map(x => x[0])); s.rpcRespuestas = RESPUESTAS_PLAN;
  await abrirHotsson(p, s);
  const f = fichaDe(p, "P-0621"), t = await texto(p);
  const n = { entregar: await f.getByRole("button", { name: "Marcar como Entregada", exact: true }).count(), foliar: await f.getByRole("button", { name: /Asignar Folio y Entregar/ }).count(),
    desligadas: await p.getByText("DESLIGADA", { exact: true }).count(), canceladas: await p.getByText("CANCELADA", { exact: true }).count() };
  ok("ses-154-toda-desligada-la-orden-vuelve-a-por-facturar", n.entregar === 0 && n.foliar === 1 && n.desligadas === 11 && n.canceladas === 0 && /· 11 desligadas/.test(t) && !/11 canceladas/.test(t), JSON.stringify(n));
});
// ── vuelta 2: por donde no se diseñó ──
// se cae la lectura de las facturas y vuelve: lo que se cerró por no saber regresa solo, sin F5
await caso("ses-155-la-lectura-de-las-facturas-vuelve-y-se-puede-entregar", async ({ p, s }) => {
  const bien = HOTSSON_PLAN();
  s.filas = { ...bien, oc_invoice_split_groups: "falla" }; s.rpcRespuestas = RESPUESTAS_PLAN;
  await abrirYEntrar(p, s, "karla"); await esperarMenu(p, /^Pendientes/);
  await p.waitForFunction(() => /No se pudo verificar la facturación/.test(document.body.innerText), null, { timeout: 30000, polling: 200 }).catch(() => {});
  await despertar(p);
  await p.locator('button[title^="Órdenes de Compra"]').first().click(); await p.waitForTimeout(800);
  await p.getByText("OC-0966", { exact: false }).first().click(); await p.waitForTimeout(1500);
  const antes = await entregaDe(p, "P-0621").count();
  s.filas = bien;
  await regresaALaPestana(p);
  const volvio = await entregaDe(p, "P-0621").waitFor({ timeout: 15000 }).then(() => true, () => false);
  const n = await delPlan(p);
  ok("ses-155-la-lectura-de-las-facturas-vuelve-y-se-puede-entregar", antes === 0 && volvio && n.ligadas === 11, `caída: «Marcar como Entregada» ${antes}; de vuelta: ${volvio ? "sí" : "NO"}, ${JSON.stringify(n)}`);
});
// una remisión ligada de un solo renglón: sin IVA, «y su línea» (no «sus 1 líneas») y «(1 línea)»
await caso("ses-156-la-remision-ligada-de-una-linea", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN({ plan: [["R-0456", 110, 13435.71, 50, 3958.92, "unpaid"]], sinPlan: ["P-0623"], grupos: { "R-0456": { doc_type: "remision" } } });
  s.rpcRespuestas = { ...RESPUESTAS_PLAN, cancel_oc_invoice_split_group: { oc_id: "OC-0966", doc_type: "remision", lines_cancelled: 1 } };
  await abrirHotsson(p, s, "marcelo");
  await grupoDelPlan(p).last().click(); await p.waitForTimeout(500);
  const v = await textoDe(ventanaDelPlan(p));
  await motivoDelPlan(p).fill("Se ligó la remisión equivocada");
  await confirmarDelPlan(p, "R-0456").click();
  await esperarQue(() => escrito(s, CANCELA_GRUPO).length > 0, 6000); await p.waitForTimeout(900);
  const t = await texto(p);
  ok("ses-156-la-remision-ligada-de-una-linea", /Desligar R-0456 del plan/.test(v) && /Desligar R-0456 y su línea/.test(v) && /con su línea/.test(v) && !/sus 1 líneas/.test(v) && !/con IVA/.test(v) && /R-0456 desligada del plan \(1 línea\)/.test(t),
    `la ventana: «${v.slice(0, 200)}»; el aviso: ${(t.match(/R-0456 [a-z]+[^.]{0,50}/) || ["ninguno"])[0]}`);
});
// la que NO es ligada, cancelada en otra sesión con la ventana abierta: dice lo que pasó y nada de lo que iba a pasar
await caso("ses-157-la-normal-cancelada-en-otra-sesion-con-la-ventana-abierta", async ({ p, s }) => {
  const g = { ligada: false };
  s.filas = HOTSSON_PLAN({ plan: PLAN_HOTSSON.slice(0, 2), grupos: { "F-159": g, "F-160": g } }); s.rpcRespuestas = RESPUESTAS_PLAN;
  await abrirHotsson(p, s, "marcelo");
  await grupoDelPlan(p).last().click(); await p.waitForTimeout(500);
  s.filas = conDesligadas(s.filas, ["F-160"]);
  await regresaALaPestana(p);
  const llego = await p.waitForFunction(() => /en otra sesión/.test(document.body.innerText), null, { timeout: 10000, polling: 200 }).then(() => true, () => false);
  const v = await textoDe(ventanaDelPlan(p));
  ok("ses-157-la-normal-cancelada-en-otra-sesion-con-la-ventana-abierta", llego && /se canceló en otra sesión/.test(v) && /Ya está cancelada/.test(v) && !/desligó|desligada/.test(v) && !/se cancela en CobranzaFlow/.test(v) && !/timbrada ante el SAT/.test(v) && !/0 líneas/.test(v) && !/No se deshace/.test(v),
    `la ventana: «${v.slice(0, 300)}»`);
});
// la desligada con un motivo sin dónde cortar: se queda dentro de su renglón, en las dos pantallas
await caso("ses-158-el-motivo-sin-cortes-de-la-desligada-cabe", async ({ p, s }) => {
  const LARGO_SIN_CORTES = "IMG_20250914_183022_HDR_portrait_edited_edited.HEIC".repeat(9);   // 459 caracteres: el campo admite 500
  const f = conDesligadas(HOTSSON_PLAN(), ["F-169"]);
  f.oc_invoice_split_groups = f.oc_invoice_split_groups.map(g => g.folio === "F-169" ? { ...g, cancellation_reason: LARGO_SIN_CORTES } : g);
  s.filas = f; s.rpcRespuestas = RESPUESTAS_PLAN;
  await abrirHotsson(p, s, "marcelo");
  const medir = () => p.evaluate(() => {
    const m = [...document.querySelectorAll("div")].find(e => !e.children.length && /^Motivo: IMG_2025/.test(e.textContent));
    const card = m?.closest('div[style*="border-radius: 8px"]');
    const q = document.createRange(); if (m) q.selectNodeContents(m);   // el texto, no su caja
    return { hay: !!m, seSale: m && card ? q.getBoundingClientRect().right > card.getBoundingClientRect().right + 1 : null, pagina: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
  });
  const a1366 = await medir();
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(400);
  const a1920 = await medir();
  const bien = a => a.hay && a.seSale === false && !a.pagina;
  ok("ses-158-el-motivo-sin-cortes-de-la-desligada-cabe", bien(a1366) && bien(a1920), `1366: ${JSON.stringify(a1366)} · 1920: ${JSON.stringify(a1920)}`);
});

// ════════════════════════ v10.84.175 — validar una sola vez, y «Tiempo por etapa» con la bitácora que manda la base ════════════════════════
// (41 órdenes en 120 días con «✅ Validada» y «Ambos validaron» escritos dos veces, de 1 a 45 s después y por la misma persona: P-0712, P-0705, P-0669. Una recarga que salió antes de
//  guardar regresa la orden sin validar y el botón vuelve a salir: la simulada lee lo de siempre, así que aquí la recarga llega con la orden como estaba.)
const escritoEnLaBitacora = s => s.peticiones.filter(x => x.m === "POST" && x.ruta === "/rest/v1/order_timeline").map(x => x.cuerpo?.action || "");
const validarDosVeces = async (p, s, quien, pn, boton, marca) => {
  s.validar = { hechas: new Set() };
  await abrirYEntrar(p, s, quien);
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  await abrirPendientes(p);
  const b = fichaDe(p, pn).getByRole("button", { name: boton, exact: true });
  await b.click();
  await esperarQue(() => escritoEnLaBitacora(s).some(a => /Ambos validaron/.test(a)), 8000);
  await p.waitForTimeout(300);
  await p.evaluate(() => window.dispatchEvent(new Event("focus")));   // la recarga que llega con la orden como estaba: el botón regresa
  const regreso = await b.waitFor({ timeout: 8000 }).then(() => true, () => false);
  if (regreso) { await p.waitForTimeout(250); await b.click(); await p.waitForTimeout(1500); }
  const esc = escritoEnLaBitacora(s), t = await texto(p);
  return { regreso, validadas: esc.filter(a => marca.test(a)).length, ambos: esc.filter(a => /Ambos validaron/.test(a)).length, aviso: /ya estaba validada/.test(t) };
};
await caso("ses-159-noemi-doble-clic-con-la-recarga-vieja-no-escribe-dos-veces", async ({ p, s }) => {
  s.filas = { orders: [ordenK("P-0950", { stage: "draft", validated_by_production: true, validated_by_preprensa: false })] };
  const r = await validarDosVeces(p, s, "noemi", "P-0950", "Validar Pre-prensa", /Validada por Pre-prensa/);
  ok("ses-159-noemi-doble-clic-con-la-recarga-vieja-no-escribe-dos-veces", r.regreso && r.validadas === 1 && r.ambos === 1 && r.aviso, JSON.stringify(r));
});
await caso("ses-160-gerardo-doble-clic-con-la-recarga-vieja-no-escribe-dos-veces", async ({ p, s }) => {
  s.filas = { orders: [ordenK("P-0951", { stage: "draft", validated_by_production: false, validated_by_preprensa: true })] };
  const r = await validarDosVeces(p, s, "gerardo", "P-0951", "Validar Producción", /Validada por Producción/);
  ok("ses-160-gerardo-doble-clic-con-la-recarga-vieja-no-escribe-dos-veces", r.regreso && r.validadas === 1 && r.ambos === 1 && r.aviso, JSON.stringify(r));
});
// el UPDATE no mueve la orden sin sus condiciones: si en la base ya avanzó, un clic viejo no la regresa a Diseño (antes ponía la etapa sin mirar en cuál iba)
await caso("ses-161-validar-lleva-sus-condiciones", async ({ p, s }) => {
  s.filas = { orders: [ordenK("P-0952", { stage: "draft", validated_by_production: true, validated_by_preprensa: false })] };
  s.validar = { hechas: new Set() };
  await abrirYEntrar(p, s, "noemi");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  await abrirPendientes(p);
  const pedidas = []; p.on("request", r => { if (r.method() === "PATCH" && /\/rest\/v1\/orders/.test(r.url())) pedidas.push(decodeURIComponent(r.url())); });
  await fichaDe(p, "P-0952").getByRole("button", { name: "Validar Pre-prensa", exact: true }).click();
  await esperarQue(() => escritoEnLaBitacora(s).some(a => /Ambos validaron/.test(a)), 8000);
  ok("ses-161-validar-lleva-sus-condiciones", pedidas.some(u => /stage=eq\.draft/.test(u) && /validated_by_preprensa=not\.is\.true/.test(u)), pedidas.join(" | ").slice(0, 240));
});
// el arreglo solo (`autoFix`: las dos validaciones puestas y la orden en Validar) escribe a dónde fue: sin etapa, «Tiempo por etapa» la seguía contando en Validar (P-0430)
await caso("ses-162-el-arreglo-solo-anota-a-donde-fue", async ({ p, s }) => {
  s.filas = { orders: [ordenK("P-0953", { stage: "draft", validated_by_production: true, validated_by_preprensa: true }), ordenK("P-0954", { stage: "draft", validated_by_production: true, validated_by_preprensa: true, plate_status: "existing" })] };
  await abrirYEntrar(p, s, "karla");
  await esperarQue(() => s.peticiones.filter(x => x.m === "POST" && x.ruta === "/rest/v1/order_timeline" && /Ambos validaron/.test(x.cuerpo?.action || "")).length >= 2, 8000);
  const es = s.peticiones.filter(x => x.m === "POST" && x.ruta === "/rest/v1/order_timeline" && /Ambos validaron/.test(x.cuerpo?.action || "")).map(x => ({ id: x.cuerpo.order_id, a: x.cuerpo.to_stage }));
  ok("ses-162-el-arreglo-solo-anota-a-donde-fue", es.some(x => x.id === "OP-P-0953" && x.a === "design") && es.some(x => x.id === "OP-P-0954" && x.a === "ready"), JSON.stringify(es));
});
// con la app real: la bitácora como la manda la base (to_stage, by_user, created_at) llega al panel del detalle, con quién tardó y cada máquina
await caso("ses-163-tiempo-por-etapa-con-la-bitacora-de-la-base", async ({ p, s }) => {
  const ev = (h, to_stage, by_user, action) => ({ order_id: "OP-P-0955", action, by_user, color: "#8e8e93", created_at: haceH(h), to_stage });
  s.filas = { orders: [ordenK("P-0955", { stage: "in_production", created_at: haceH(120), validated_by_production: true, validated_by_preprensa: true, current_machine: "off_pm52", machine_queue_position: 0 })],
    order_timeline: [ev(120, "draft", "secretaria", "📋 Orden creada"), ev(119, null, "preprensa", "✅ Validada por Pre-prensa"), ev(100, null, "produccion", "✅ Validada por Producción"),
      ev(100, "design", "produccion", "📝 → 🎨 Ambos validaron → Diseño"), ev(90, "ctp", "preprensa", "🎨 Diseño → 💿 CTP"), ev(80, "ctp", "german", "🏭 CTP"), ev(79, "ctp", "german", "🏭 Procesadora"),
      ev(70, "placas_listas", "german", "💿 CTP → 📋 Placas Listas"), ev(60, "ready", "produccion", "📋 Placas Listas → ✅ Lista para imprimir"), ev(50, "in_production", "produccion", "🏭 Printmaster 52 (turno 2)"), ev(10, "in_production", "produccion", "🏭 Polar 115")] };
  await abrirYEntrar(p, s, "marcelo");
  await esperarMenu(p, /^Todas|^Pendientes/); await despertar(p);
  await p.locator('button[title="Todas"]').first().click(); await p.waitForTimeout(800);
  await fichaDe(p, "P-0955").click(); await p.waitForTimeout(600);
  const dlg = p.getByRole("dialog").first();
  await dlg.getByRole("button", { name: /Tiempo por etapa/ }).click(); await p.waitForTimeout(200);
  const t = (await dlg.innerText()).replace(/\s+/g, " ");
  ok("ses-163-tiempo-por-etapa-con-la-bitacora-de-la-base", /Noemí.{0,60}validó/.test(t) && /Gerardo.{0,60}validó/.test(t) && /En fila/.test(t) && /Procesadora/.test(t) && /Máquina · la sigue Gerardo/.test(t) && /Printmaster 52/.test(t) && /Polar 115.{0,80}ahora/.test(t), `el detalle: «${(t.match(/Tiempo por etapa.{0,420}/) || [t.slice(0, 200)])[0]}»`);
});

// el mismo panel en la ficha abierta («Historial y notas»), que es más angosta: se lee y nada se sale, en las dos pantallas de Marcelo, y tocarlo no abre el detalle
await caso("ses-164-tiempo-por-etapa-en-la-ficha-abierta", async ({ p, s }) => {
  const ev = (h, to_stage, by_user, action) => ({ order_id: "OP-P-0956", action, by_user, color: "#8e8e93", created_at: haceH(h), to_stage });
  s.filas = { orders: [ordenK("P-0956", { stage: "in_production", created_at: haceH(120), validated_by_production: true, validated_by_preprensa: true, current_machine: "off_pm52", machine_queue_position: 0 })],
    order_timeline: [ev(120, "draft", "secretaria", "📋 Orden creada"), ev(119, null, "preprensa", "✅ Validada por Pre-prensa"), ev(100, null, "produccion", "✅ Validada por Producción"),
      ev(100, "design", "produccion", "📝 → 🎨 Ambos validaron → Diseño"), ev(90, "in_production", "produccion", "🏭 Printmaster 52 (turno 2)"), ev(10, "in_production", "produccion", "🏭 Müller Martini")] };
  await abrirYEntrar(p, s, "marcelo");
  await esperarMenu(p, /^Todas|^Pendientes/); await despertar(p);
  await p.locator('button[title="Todas"]').first().click(); await p.waitForTimeout(800);
  const ficha = fichaDe(p, "P-0956");
  await ficha.getByRole("button", { name: /Historial y notas de P-0956/ }).click(); await p.waitForTimeout(250);
  await ficha.getByRole("button", { name: /Tiempo por etapa/ }).click(); await p.waitForTimeout(250);
  const medir = () => ficha.evaluate(f => { const c = f.getBoundingClientRect(); const fuera = [...f.querySelectorAll("span,div")].filter(e => [...e.childNodes].some(x => x.nodeType === 3 && x.textContent.trim()) && e.getClientRects().length).filter(e => { const q = document.createRange(); q.selectNodeContents(e); return q.getBoundingClientRect().right > c.right + 1; }).map(e => e.textContent.trim().slice(0, 30));
    return { fuera, pagina: document.documentElement.scrollWidth > document.documentElement.clientWidth, ancho: Math.round(c.width) }; });
  // v10.84.176 — y al abrirlo se ve: ninguna barra de arriba lo tapa (elementFromPoint: lo que un recorte tapa, un boundingBox no lo ve)
  const seVeLaEtapa = await ficha.evaluate(f => { const e = f.querySelector('[data-etapa="draft"]'); if (!e) return false; const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + 20, r.top + 8); return !!h && (e === h || e.contains(h)); });
  const a1366 = await medir(), t = (await ficha.innerText()).replace(/\s+/g, " "), detalle = await p.getByRole("dialog").count();
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(400);
  const a1920 = await medir();
  const bien = a => !a.fuera.length && !a.pagina;
  ok("ses-164-tiempo-por-etapa-en-la-ficha-abierta", seVeLaEtapa && bien(a1366) && bien(a1920) && detalle === 0 && /Noemí.{0,60}validó/.test(t) && /Gerardo.{0,60}validó/.test(t) && /Printmaster 52/.test(t) && /Müller Martini/.test(t), `1366: ${JSON.stringify(a1366)} · 1920: ${JSON.stringify(a1920)} · diálogos: ${detalle} · «${(t.match(/Tiempo por etapa.{0,200}/) || [""])[0]}»`);
});

// v10.84.177 — con la app real: a Dirección el resumen se le ve sin abrir el panel, con la bitácora de la base, y el encabezado dice cuánto lleva
// 29-nov-2026 (sólo la prueba): las horas contaban desde el reloj de verdad, y en domingo (o el lunes temprano) las 40 horas desde que se
// activó en la máquina son de fin de semana: 0 horas hábiles, y el encabezado no dice «lleva … en Máquina». Caía con el código de antes y
// con el de la 197; el viernes pasaba. Ahora el reloj del navegador se fija en un miércoles a mediodía y las horas se cuentan desde ahí.
const MIERCOLES_165 = new Date("2026-11-25T13:00:00-06:00");
const haceH165 = h => new Date(MIERCOLES_165.getTime() - h * 3600000).toISOString();
await caso("ses-165-el-resumen-con-la-bitacora-de-la-base", async ({ p, s }) => {
  const ev = (h, to_stage, by_user, action) => ({ order_id: "OP-P-0957", action, by_user, color: "#8e8e93", created_at: haceH165(h), to_stage });
  s.filas = { orders: [ordenK("P-0957", { stage: "in_production", created_at: haceH165(120), updated_at: haceH165(2), validated_by_production: true, validated_by_preprensa: true, current_machine: "off_pm52", machine_queue_position: 0 })],
    order_timeline: [ev(120, "draft", "secretaria", "📋 Orden creada"), ev(119, null, "preprensa", "✅ Validada por Pre-prensa"), ev(100, null, "produccion", "✅ Validada por Producción"),
      ev(100, "design", "produccion", "📝 → 🎨 Ambos validaron → Diseño"), ev(50, "in_production", "produccion", "🏭 Printmaster 52 (turno 2)"), ev(40, null, "system", "⏯️ Auto-activada (cola promoción)")] };
  await abrirYEntrar(p, s, "marcelo");
  await esperarMenu(p, /^Todas|^Pendientes/); await despertar(p);
  await p.clock.setFixedTime(MIERCOLES_165);
  await p.locator('button[title="Todas"]').first().click(); await p.waitForTimeout(800);
  await fichaDe(p, "P-0957").click(); await p.waitForTimeout(600);
  const dlg = p.getByRole("dialog").first();
  const t = (await dlg.innerText()).replace(/\s+/g, " "), res = await dlg.locator("[data-resumen]").count();
  ok("ses-165-el-resumen-con-la-bitacora-de-la-base", res === 1 && /Lleva \S+( \S+)? hábiles( \(≈\d+ días\))? · /.test(t) && /Máquina \S+/.test(t) && /lleva \S+( \S+)? en Máquina/.test(t), `resumen ${res}; «${(t.match(/Tiempo por etapa.{0,200}/) || [t.slice(0, 200)])[0]}»`);
});

// v10.84.178 — con la app real, en la ficha abierta (que es un `role=button`): el teclado dentro del panel no abre el detalle, y el panel enseña su foco (el CSS global, que sólo trae la app)
await caso("ses-166-el-teclado-en-el-panel-no-abre-el-detalle", async ({ p, s }) => {
  const ev = (h, to_stage, by_user, action) => ({ order_id: "OP-P-0958", action, by_user, color: "#8e8e93", created_at: haceH(h), to_stage });
  s.filas = { orders: [ordenK("P-0958", { stage: "in_production", created_at: haceH(120), validated_by_production: true, validated_by_preprensa: true, current_machine: "off_pm52", machine_queue_position: 0 })],
    order_timeline: [ev(120, "draft", "secretaria", "📋 Orden creada"), ev(119, null, "preprensa", "✅ Validada por Pre-prensa"), ev(100, null, "produccion", "✅ Validada por Producción"),
      ev(100, "design", "produccion", "📝 → 🎨 Ambos validaron → Diseño"), ev(50, "in_production", "produccion", "🏭 Printmaster 52")] };
  await abrirYEntrar(p, s, "marcelo");
  await esperarMenu(p, /^Todas|^Pendientes/); await despertar(p);
  await p.locator('button[title="Todas"]').first().click(); await p.waitForTimeout(800);
  const ficha = fichaDe(p, "P-0958");
  await ficha.getByRole("button", { name: /Historial y notas de P-0958/ }).click(); await p.waitForTimeout(250);
  const b = ficha.getByRole("button", { name: /Tiempo por etapa/ });
  await b.focus(); await p.keyboard.press("Enter"); await p.waitForTimeout(250);
  const abierto = await b.getAttribute("aria-expanded"), d1 = await p.getByRole("dialog").count();
  await p.keyboard.press("Tab"); await p.waitForTimeout(100);
  const foco = await p.evaluate(() => { const a = document.activeElement, s = getComputedStyle(a); return { rol: a.getAttribute("role"), anillo: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0 }; });
  await p.keyboard.press("Enter"); await p.waitForTimeout(250);
  const d2 = await p.getByRole("dialog").count();
  ok("ses-166-el-teclado-en-el-panel-no-abre-el-detalle", abierto === "true" && d1 === 0 && foco.rol === "region" && foco.anillo && d2 === 0, JSON.stringify({ abierto, d1, foco, d2 }));
});

// v10.84.179 — con la app real: desde «Todas» o la búsqueda, una orden terminada abría sin su bitácora, sus notas ni su merma hasta que alguien apretara «Cargar Archivo Completo» (`loadOrders(true)` no las trae:
//   1,092 de 1,127 órdenes), y el panel «Tardó…» no salía. Lo vio la revisión en producción de la 178. Se leen al abrir su detalle.
const TERMINADA = (pn, x = {}) => ordenK(pn, { stage: "delivered", created_at: haceH(200), delivered_at: haceH(20), validated_by_production: true, validated_by_preprensa: true, ...x });
const bitacoraDe = (pn, extra = []) => { const ev = (h, to_stage, by_user, action) => ({ order_id: "OP-" + pn, action, by_user, color: "#8e8e93", created_at: haceH(h), to_stage });
  return [ev(200, "draft", "secretaria", "📋 Orden creada"), ev(199, null, "preprensa", "✅ Validada por Pre-prensa"), ev(190, null, "produccion", "✅ Validada por Producción"), ev(190, "design", "produccion", "📝 → 🎨 Ambos validaron → Diseño"),
    ...extra.map(e => ev(...e)), ev(150, "salidas", "produccion", "📦 Empaque → 📤 Salidas"), ev(20, "delivered", "karla", "🎉 Entregada")]; };
const aTodas = async (p, s, usuario = "marcelo") => { await abrirYEntrar(p, s, usuario); await esperarMenu(p, /^Todas|^Pendientes/); await despertar(p); await p.locator('button[title="Todas"]').first().click(); await p.waitForTimeout(800); };
const leerTexto = async l => (await l.innerText()).replace(/\s+/g, " ");
const lecturasDe = (s, pn) => s.peticiones.filter(x => x.m === "GET" && x.ruta === "/rest/v1/order_timeline" && x.orderId === "eq.OP-" + pn).length;
const esperaPanel = dlg => dlg.getByRole("button", { name: /Tiempo por etapa/ }).waitFor({ timeout: 6000 }).catch(() => {});
await caso("ses-167-la-entregada-abre-con-su-bitacora-y-sus-notas", async ({ p, s }) => {
  s.filas = { orders: [TERMINADA("P-0960")], order_timeline: bitacoraDe("P-0960"), order_notes: [{ id: "n1", order_id: "OP-P-0960", text: "Se entrega en la bodega de atrás", by_user: "karla", created_at: haceH(30) }] };
  await aTodas(p, s);
  await fichaDe(p, "P-0960").click();
  const dlg = p.getByRole("dialog").first(); await esperaPanel(dlg);
  const t = await leerTexto(dlg);
  ok("ses-167-la-entregada-abre-con-su-bitacora-y-sus-notas", /Tardó [^·]*hábiles/.test(t) && /Se entrega en la bodega de atrás/.test(t), `«${t.slice(0, 260)}»`);
});
await caso("ses-168-mientras-lee-lo-dice-y-no-dice-que-no-hay", async ({ p, s }) => {
  s.filas = { orders: [TERMINADA("P-0961")], order_timeline: bitacoraDe("P-0961") };
  await aTodas(p, s);
  s.retraso.order_timeline = 2000;
  await fichaDe(p, "P-0961").click(); await p.waitForTimeout(700);
  const dlg = p.getByRole("dialog").first(), t1 = await leerTexto(dlg), estado = await dlg.getByRole("status").count();
  await esperaPanel(dlg);
  const t2 = await leerTexto(dlg);
  ok("ses-168-mientras-lee-lo-dice-y-no-dice-que-no-hay", /Leyendo/.test(t1) && !/Sin movimientos|No se pudo/.test(t1) && estado > 0 && /Tardó/.test(t2) && !/Leyendo/.test(t2), `al abrir, ${estado} status: «${t1.slice(0, 200)}» · después: «${t2.slice(0, 200)}»`);
});
await caso("ses-169-si-no-se-pudo-leer-lo-dice-y-reintenta", async ({ p, s }) => {
  s.filas = { orders: [TERMINADA("P-0962")], order_timeline: bitacoraDe("P-0962") };
  await aTodas(p, s);
  s.relacionFalla = true;
  await fichaDe(p, "P-0962").click();
  const dlg = p.getByRole("dialog").first();
  await dlg.getByRole("alert").waitFor({ timeout: 8000 }).catch(() => {});
  const t1 = await leerTexto(dlg);
  s.relacionFalla = false;
  await dlg.getByRole("button", { name: "Reintentar" }).click({ timeout: 2000 }).catch(() => {});
  await esperaPanel(dlg);
  const t2 = await leerTexto(dlg);
  ok("ses-169-si-no-se-pudo-leer-lo-dice-y-reintenta", /No se pudo leer/.test(t1) && !/Sin movimientos|Leyendo/.test(t1) && /Tardó/.test(t2) && !/No se pudo leer/.test(t2), `con la falla: «${t1.slice(0, 200)}» · al reintentar: «${t2.slice(0, 200)}»`);
});
await caso("ses-170-sin-movimientos-lo-dice", async ({ p, s }) => {
  s.filas = { orders: [TERMINADA("H-3499")], order_timeline: bitacoraDe("P-0960") };   // la bitácora de otra orden no se le cuela
  await aTodas(p, s);
  await fichaDe(p, "H-3499").click(); await p.waitForTimeout(1200);
  const t = await leerTexto(p.getByRole("dialog").first());
  ok("ses-170-sin-movimientos-lo-dice", /Sin movimientos/.test(t) && !/Leyendo|Tardó/.test(t), `«${t.slice(0, 220)}»`);
});
await caso("ses-171-la-venta-de-inventario-no-enseña-tiempos", async ({ p, s }) => {
  s.filas = { orders: [TERMINADA("P-0964", { source: "stock" })] };
  await aTodas(p, s);
  s.retraso.order_timeline = 800;
  await fichaDe(p, "P-0964").click(); await p.waitForTimeout(300);
  const dlg = p.getByRole("dialog").first(), t1 = await leerTexto(dlg);
  await p.waitForTimeout(1200);
  const t2 = await leerTexto(dlg);
  ok("ses-171-la-venta-de-inventario-no-enseña-tiempos", /Venta de inventario: no pasó por la planta/.test(t1) && /Venta de inventario: no pasó por la planta/.test(t2) && !/Leyendo|Sin movimientos|Tardó/.test(t1 + t2), `«${t2.slice(0, 200)}»`);
});
await caso("ses-172-la-recarga-no-se-la-lleva", async ({ p, s }) => {
  s.filas = { orders: [TERMINADA("P-0965")], order_timeline: bitacoraDe("P-0965") };
  await aTodas(p, s);
  await fichaDe(p, "P-0965").click();
  const dlg = p.getByRole("dialog").first(); await esperaPanel(dlg);
  const lecturasOrdenes = () => s.peticiones.filter(x => x.m === "GET" && x.ruta === "/rest/v1/orders").length, antes = lecturasOrdenes();
  await esperarQue(() => lecturasOrdenes() > antes, 25000); await p.waitForTimeout(800);
  const t = await leerTexto(dlg);
  ok("ses-172-la-recarga-no-se-la-lleva", lecturasOrdenes() > antes && /Tardó/.test(t) && !/Leyendo|Sin movimientos/.test(t) && lecturasDe(s, "P-0965") === 1, `${lecturasOrdenes() - antes} recargas, ${lecturasDe(s, "P-0965")} lecturas: «${t.slice(0, 200)}»`);
});
await caso("ses-173-abrirla-otra-vez-no-la-vuelve-a-leer", async ({ p, s }) => {
  s.filas = { orders: [TERMINADA("P-0966")], order_timeline: bitacoraDe("P-0966") };
  await aTodas(p, s);
  await fichaDe(p, "P-0966").click();
  const dlg = p.getByRole("dialog").first(); await esperaPanel(dlg);
  await p.keyboard.press("Escape"); await p.waitForTimeout(350);
  await fichaDe(p, "P-0966").click(); await p.waitForTimeout(120);
  const t = await leerTexto(p.getByRole("dialog").first());
  ok("ses-173-abrirla-otra-vez-no-la-vuelve-a-leer", lecturasDe(s, "P-0966") === 1 && /Tardó/.test(t) && !/Leyendo/.test(t), `${lecturasDe(s, "P-0966")} lecturas: «${t.slice(0, 200)}»`);
});
// se cierra mientras lee y se abre otra: la respuesta tarde cae en SU orden, no en la que se está viendo
await caso("ses-174-la-respuesta-tarde-cae-en-su-orden", async ({ p, s }) => {
  s.filas = { orders: [TERMINADA("P-0967"), TERMINADA("P-0968")], order_timeline: [
    ...bitacoraDe("P-0967", [[170, "draft", "preprensa", "↩️ Regresada de 🎨 Diseño → 📝 Validar · Razón: sólo de la 67"], [160, "design", "produccion", "📝 → 🎨 Ambos validaron → Diseño"]]), ...bitacoraDe("P-0968")] };
  await aTodas(p, s);
  s.retraso.order_timeline = 1500;
  await fichaDe(p, "P-0967").click(); await p.waitForTimeout(200);
  await p.keyboard.press("Escape"); await p.waitForTimeout(250);
  await fichaDe(p, "P-0968").click(); await p.waitForTimeout(2600);
  const t68 = await leerTexto(p.getByRole("dialog").first());
  await p.keyboard.press("Escape"); await p.waitForTimeout(350);
  await fichaDe(p, "P-0967").click(); await p.waitForTimeout(300);
  const t67 = await leerTexto(p.getByRole("dialog").first());
  ok("ses-174-la-respuesta-tarde-cae-en-su-orden", /P-0968/.test(t68) && /Tardó/.test(t68) && !/regresó/.test(t68) && /P-0967/.test(t67) && /regresó 1 vez/.test(t67), `68: «${t68.slice(0, 160)}» · 67: «${t67.slice(0, 160)}»`);
});
// vuelta 2: la falla no se queda pegada al volver a abrir; lo que se escribe mientras lee no se pierde al llegar la respuesta; y abrirla otra vez mientras lee no la lee dos veces
await caso("ses-179-si-fallo-al-volver-a-abrir-la-vuelve-a-leer", async ({ p, s }) => {
  s.filas = { orders: [TERMINADA("P-0973")], order_timeline: bitacoraDe("P-0973") };
  await aTodas(p, s);
  s.relacionFalla = true;
  await fichaDe(p, "P-0973").click();
  await p.getByRole("dialog").first().getByRole("alert").waitFor({ timeout: 8000 }).catch(() => {});
  await p.keyboard.press("Escape"); await p.waitForTimeout(350);
  s.relacionFalla = false;
  await fichaDe(p, "P-0973").click();
  const dlg = p.getByRole("dialog").first(); await esperaPanel(dlg);
  const t = await leerTexto(dlg);
  ok("ses-179-si-fallo-al-volver-a-abrir-la-vuelve-a-leer", /Tardó/.test(t) && !/No se pudo leer/.test(t) && lecturasDe(s, "P-0973") === 2, `${lecturasDe(s, "P-0973")} lecturas: «${t.slice(0, 200)}»`);
});
await caso("ses-180-la-nota-escrita-mientras-lee-no-se-pierde", async ({ p, s }) => {
  s.filas = { orders: [TERMINADA("P-0974")], order_timeline: bitacoraDe("P-0974"), order_notes: [{ id: "n1", order_id: "OP-P-0974", text: "La de antes", by_user: "karla", created_at: haceH(30) }] };
  await aTodas(p, s);
  s.retraso.order_notes = 1500;
  await fichaDe(p, "P-0974").click(); await p.waitForTimeout(250);
  const dlg = p.getByRole("dialog").first(), campo = dlg.getByPlaceholder("Escribe una nota y Enter");
  await campo.fill("La de ahorita"); await campo.press("Enter");
  await p.waitForTimeout(2600);
  const t = await leerTexto(dlg);
  ok("ses-180-la-nota-escrita-mientras-lee-no-se-pierde", /La de antes/.test(t) && /La de ahorita/.test(t), `«${(t.match(/NOTAS RÁPIDAS.{0,160}/i) || [t.slice(0, 200)])[0]}»`);
});
await caso("ses-181-abrirla-mientras-lee-no-la-lee-dos-veces", async ({ p, s }) => {
  s.filas = { orders: [TERMINADA("P-0975")], order_timeline: bitacoraDe("P-0975") };
  await aTodas(p, s);
  s.retraso.order_timeline = 1500;
  await fichaDe(p, "P-0975").click(); await p.waitForTimeout(250);
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  await fichaDe(p, "P-0975").click();
  const dlg = p.getByRole("dialog").first(); await esperaPanel(dlg); await p.waitForTimeout(300);
  const t = await leerTexto(dlg);
  ok("ses-181-abrirla-mientras-lee-no-la-lee-dos-veces", /Tardó/.test(t) && lecturasDe(s, "P-0975") === 1, `${lecturasDe(s, "P-0975")} lecturas: «${t.slice(0, 160)}»`);
});
await caso("ses-175-la-activa-no-lee-de-mas", async ({ p, s }) => {
  s.filas = { orders: [ordenK("P-0969", { stage: "ctp", created_at: haceH(50), validated_by_production: true, validated_by_preprensa: true })], order_timeline: bitacoraDe("P-0969").slice(0, 4) };
  await aTodas(p, s);
  await fichaDe(p, "P-0969").click(); await p.waitForTimeout(900);
  const t = await leerTexto(p.getByRole("dialog").first());
  ok("ses-175-la-activa-no-lee-de-mas", lecturasDe(s, "P-0969") === 0 && /Tiempo por etapa/.test(t), `${lecturasDe(s, "P-0969")} lecturas: «${t.slice(0, 160)}»`);
});
// Gerardo también: el panel le sale abajo, y la orden cancelada dice «Duró»
await caso("ses-176-gerardo-ve-la-cancelada-con-su-bitacora", async ({ p, s }) => {
  s.filas = { orders: [TERMINADA("P-0970", { stage: "cancelled", cancelled_at: haceH(20), delivered_at: null })], order_timeline: bitacoraDe("P-0970").slice(0, 4) };
  await aTodas(p, s, "gerardo");
  await fichaDe(p, "P-0970").click();
  const dlg = p.getByRole("dialog").first(); await esperaPanel(dlg);
  const t = await leerTexto(dlg);
  ok("ses-176-gerardo-ve-la-cancelada-con-su-bitacora", /Duró [^·]*hábiles/.test(t), `«${(t.match(/Tiempo por etapa.{0,140}/) || [t.slice(0, 200)])[0]}»`);
});

// v10.84.180 — el encabezado con la app real: la pausada no alarma con el reloj parado (P-0431: «lleva 58h» en rojo y en presente, en pausa desde septiembre), y lo que se pasa dice contra qué
const enSalidas = (pn, x = {}) => { const ev = (h, to_stage, by_user, action) => ({ order_id: "OP-" + pn, action, by_user, color: "#8e8e93", created_at: haceH(h), to_stage });
  return { orders: [ordenK(pn, { stage: "salidas", created_at: haceH(400), validated_by_production: true, validated_by_preprensa: true, ...x })], order_timeline: [ev(400, "draft", "secretaria", "📋 Orden creada"), ev(399, "salidas", "produccion", "📦 Empaque → 📤 Salidas"), ...(x.snooze_reason ? [ev(2, null, "karla", "🧾 En espera: el cliente no ha pedido factura")] : [])] }; };
await caso("ses-177-la-pausada-no-alarma-en-el-encabezado", async ({ p, s }) => {
  s.filas = enSalidas("P-0971", { snooze_reason: "El cliente aún no ha pedido factura/remisión", snooze_stage: "salidas", snoozed_by: "karla" });
  await aTodas(p, s);
  const f = fichaDe(p, "P-0971"); await f.focus(); await p.keyboard.press("Enter"); await p.waitForTimeout(700);   // con el teclado: el clic al centro de la ficha pausada cae en su franja
  const t = await leerTexto(p.getByRole("dialog").first());
  ok("ses-177-la-pausada-no-alarma-en-el-encabezado", /\d\S*( \S+)? en Salidas hasta la pausa/.test(t) && !/lleva \S+( \S+)? en Salidas/.test(t), `«${(t.match(/.{40}en Salidas.{30}/) || [t.slice(0, 200)])[0]}»`);
});
await caso("ses-178-lo-que-se-pasa-dice-contra-que", async ({ p, s }) => {
  s.filas = enSalidas("P-0972");
  await aTodas(p, s);
  await fichaDe(p, "P-0972").click(); await p.waitForTimeout(700);
  const t = await leerTexto(p.getByRole("dialog").first());
  ok("ses-178-lo-que-se-pasa-dice-contra-que", /lleva \S+( \S+)? en Salidas · lo normal 23h/.test(t) && !/más de lo normal/.test(t), `«${(t.match(/lleva.{0,60}/) || [t.slice(0, 200)])[0]}»`);
});

// v10.84.181 — al abrirlo se ve lo que se pasó, aunque quede bajo el corte a 1366: leer la alarma y buscar su evidencia era bajar a ciegas
await caso("ses-182-al-abrir-se-ve-lo-que-se-paso", async ({ p, s }) => {
  const ev = (h, to_stage, by_user, action) => ({ order_id: "OP-P-0976", action, by_user, color: "#8e8e93", created_at: haceH(h), to_stage });
  s.filas = { orders: [TERMINADA("P-0976")], order_timeline: [ev(400, "draft", "secretaria", "📋 Orden creada"), ev(399, null, "preprensa", "✅ Validada por Pre-prensa"), ev(399, null, "produccion", "✅ Validada por Producción"), ev(399, "design", "produccion", "📝 → 🎨 Ambos validaron → Diseño"), ev(398, "ctp", "preprensa", "🎨 Diseño → 💿 CTP"), ev(397, "placas_listas", "german", "💿 CTP → 📋 Placas Listas"), ev(396, "ready", "produccion", "📋 → ✅ Lista"), ev(395, "in_production", "produccion", "🏭 Printmaster 52"), ev(394, "packaging", "produccion", "🏭 📦 Empaque"), ev(393, "salidas", "produccion", "📦 Empaque → 📤 Salidas"), ev(20, "delivered", "karla", "🎉 Entregada")] };
  await aTodas(p, s);
  await fichaDe(p, "P-0976").click();
  const dlg = p.getByRole("dialog").first(); await esperaPanel(dlg);
  await dlg.getByRole("button", { name: /Tiempo por etapa/ }).click(); await p.waitForTimeout(350);
  const m = await dlg.evaluate(d => { const e = d.querySelector("[data-peor]"); if (!e) return { hay: false }; const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + 40, r.top + 8); return { hay: true, se: !!h && (e === h || e.contains(h)), top: Math.round(r.top) }; });
  ok("ses-182-al-abrir-se-ve-lo-que-se-paso", m.hay && m.se, JSON.stringify(m));
}, { viewport: { width: 1366, height: 768 } });
// bitácora con renglones y sin etapas (48 órdenes): antes desaparecía en silencio, al revés de la que no trae renglones
await caso("ses-183-renglones-sin-etapas-lo-dice", async ({ p, s }) => {
  s.filas = { orders: [TERMINADA("P-0977")], order_timeline: [{ order_id: "OP-P-0977", action: "🎉 Entregada", by_user: "karla", color: "#8e8e93", created_at: haceH(20), to_stage: null }] };
  await aTodas(p, s);
  await fichaDe(p, "P-0977").click(); await p.waitForTimeout(1200);
  const t = await leerTexto(p.getByRole("dialog").first());
  ok("ses-183-renglones-sin-etapas-lo-dice", /Sin movimientos/.test(t), `«${t.slice(0, 200)}»`);
});

// «Ver fechas» se recuerda entre órdenes, como abierto o cerrado
await caso("ses-184-ver-fechas-se-recuerda-entre-ordenes", async ({ p, s }) => {
  s.filas = { orders: [TERMINADA("P-0978"), TERMINADA("P-0979")], order_timeline: [...bitacoraDe("P-0978"), ...bitacoraDe("P-0979")] };
  await aTodas(p, s);
  await fichaDe(p, "P-0978").click();
  let dlg = p.getByRole("dialog").first(); await esperaPanel(dlg);
  await dlg.getByRole("button", { name: /Tiempo por etapa/ }).click(); await p.waitForTimeout(150);
  await dlg.getByRole("button", { name: "Ver fechas" }).click(); await p.waitForTimeout(150);
  await p.keyboard.press("Escape"); await p.waitForTimeout(350);
  await fichaDe(p, "P-0979").click();
  dlg = p.getByRole("dialog").first(); await esperaPanel(dlg); await p.waitForTimeout(200);
  const hay = await dlg.getByRole("button", { name: "Ocultar fechas" }).count(), t = await leerTexto(dlg);
  ok("ses-184-ver-fechas-se-recuerda-entre-ordenes", hay === 1 && /P-0979/.test(t) && /Entró/.test(t), `«Ocultar fechas» ${hay}: «${t.slice(0, 160)}»`);
});

// v10.84.182 — abrir no se lleva el botón: se queda pegado arriba, con lo que se pasó debajo y a la vista
await caso("ses-185-al-abrir-se-quedan-el-boton-y-la-prueba", async ({ p, s }) => {
  const ev = (h, to_stage, by_user, action) => ({ order_id: "OP-P-0980", action, by_user, color: "#8e8e93", created_at: haceH(h), to_stage });
  s.filas = { orders: [TERMINADA("P-0980")], order_timeline: [ev(400, "draft", "secretaria", "📋 Orden creada"), ev(399, null, "preprensa", "✅ Validada por Pre-prensa"), ev(399, null, "produccion", "✅ Validada por Producción"), ev(399, "design", "produccion", "📝 → 🎨 Ambos validaron → Diseño"),
    ...[0, 1, 2].flatMap(k => [ev(398.9 - k, "draft", "preprensa", "↩️ Regresada de 🎨 Diseño → 📝 Validar · Razón: vuelta " + k), ev(398.7 - k, null, "preprensa", "✅ Validada por Pre-prensa"), ev(398.6 - k, null, "produccion", "✅ Validada por Producción"), ev(398.6 - k, "design", "produccion", "📝 → 🎨 Ambos validaron → Diseño")]),
    ev(395.5, "ctp", "preprensa", "🎨 Diseño → 💿 CTP"), ev(395.4, "placas_listas", "german", "💿 CTP → 📋 Placas Listas"), ev(395.3, "ready", "produccion", "📋 → ✅ Lista"), ev(395.2, "in_production", "produccion", "🏭 Printmaster 52"), ev(395.1, "packaging", "produccion", "🏭 📦 Empaque"), ev(395, "salidas", "produccion", "📦 Empaque → 📤 Salidas"), ev(20, "delivered", "karla", "🎉 Entregada")] };
  await aTodas(p, s);
  await fichaDe(p, "P-0980").click();
  const dlg = p.getByRole("dialog").first(); await esperaPanel(dlg);
  await dlg.getByRole("button", { name: /Tiempo por etapa/ }).click(); await p.waitForTimeout(350);
  const m = await dlg.evaluate(d => { const pinta = e => { if (!e) return false; const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + 40, r.top + 8); return !!h && (e === h || e.contains(h)); }; const b = [...d.querySelectorAll("button")].find(x => /Tiempo por etapa/.test(x.textContent)); return { boton: pinta(b), peor: pinta(d.querySelector("[data-peor]")) }; });
  ok("ses-185-al-abrir-se-quedan-el-boton-y-la-prueba", m.boton && m.peor, JSON.stringify(m));
}, { viewport: { width: 1366, height: 768 } });
// el encabezado también dice «hábiles»: para Producción es lo único visible al abrir
await caso("ses-186-el-encabezado-dice-habiles", async ({ p, s }) => {
  s.filas = enSalidas("P-0981");
  await aTodas(p, s);
  await fichaDe(p, "P-0981").click(); await p.waitForTimeout(700);
  const t = await leerTexto(p.getByRole("dialog").first());
  ok("ses-186-el-encabezado-dice-habiles", /lleva \S+( \S+)? hábiles en Salidas · lo normal 23h/.test(t), `«${(t.match(/lleva.{0,60}/) || [t.slice(0, 200)])[0]}»`);
});

// v10.84.184 — «Tiempos» de Analytics con la app real: lo terminado no trae su bitácora hasta «Cargar datos completos» (la regla 12), y `loadArchive` enciende la pantalla ANTES de que llegue: con las órdenes a medias, la tabla diría
//   cifras que no son. Marcelo, 4-nov: «no sé quién tardó, Gerardo o Noemí»; 5-nov, a la tabla: «te doy el sí». Fechas fijas: lo que ya salió de una etapa no depende del reloj. Noemí 1 h 30 m, Gerardo 30 m.
const ENTREGADA_FIJA = pn => { const ev = (f, to_stage, by_user, action) => ({ order_id: "OP-" + pn, action, by_user, color: "#8e8e93", created_at: f.replace(" ", "T") + "-06:00", to_stage });
  return { orders: [ordenK(pn, { stage: "delivered", created_at: "2026-10-05T09:00:00-06:00", delivered_at: "2026-10-06T12:00:00-06:00", validated_by_production: true, validated_by_preprensa: true })],
    order_timeline: [ev("2026-10-05 09:00:00", "draft", "secretaria", "📋 Orden creada"), ev("2026-10-05 09:30:00", null, "produccion", "✅ Validada por Producción"), ev("2026-10-05 10:30:00", null, "preprensa", "✅ Validada por Pre-prensa"), ev("2026-10-05 10:30:00", "design", "preprensa", "📝 → 🎨 Ambos validaron → Diseño"), ev("2026-10-05 11:00:00", "salidas", "produccion", "📦 Empaque → 📤 Salidas"), ev("2026-10-06 12:00:00", "delivered", "karla", "🎉 Entregada")] }; };
const aAnalytics = async (p, s) => { await abrirYEntrar(p, s, "marcelo"); await esperarMenu(p, /^Todas|^Pendientes/); await despertar(p); await p.locator('button[title="Analytics"]').first().click(); await p.getByRole("button", { name: /Cargar datos completos/ }).waitFor({ timeout: 6000 }); };
const cargarYTiempos = async p => { await p.getByRole("button", { name: /Cargar datos completos/ }).click(); await p.getByRole("tab", { name: "Tiempos" }).click({ timeout: 6000 }); };
const verTodo = async p => { await p.getByRole("radio", { name: "Todo", exact: true }).click({ timeout: 6000 }); await p.waitForTimeout(200); };
const celdaT = async (p, q, e, c) => { const l = p.locator(`[data-tiempos] tr[data-quien="${q}"][data-etapa="${e}"] [data-c="${c}"]`); return (await l.count()) ? (await l.first().innerText()).replace(/\s+/g, " ").trim() : null; };
await caso("ses-187-tiempos-con-lo-terminado", async ({ p, s }) => {
  s.filas = ENTREGADA_FIJA("P-0990");
  await aAnalytics(p, s); await cargarYTiempos(p);
  await p.locator("[data-tiempos] table").waitFor({ timeout: 8000 }).catch(() => {});
  await verTodo(p);
  const n = await celdaT(p, "Noemí", "draft", "mediana"), g = await celdaT(p, "Gerardo", "draft", "mediana");
  ok("ses-187-tiempos-con-lo-terminado", n === "1h 30m" && g === "30m", `Noemí ${n}, Gerardo ${g}`);
});
await caso("ses-188-mientras-lee-no-dice-cifras", async ({ p, s }) => {
  s.filas = ENTREGADA_FIJA("P-0991");
  await aAnalytics(p, s);
  s.retraso.order_timeline = 3000;
  await cargarYTiempos(p); await p.waitForTimeout(400);
  const leyendo = await p.locator("[data-tiempos-leyendo]").count(), tabla = await p.locator("[data-tiempos] table").count(), vacio = await p.locator("[data-tiempos-vacio]").count();
  s.retraso.order_timeline = 0;
  await p.locator("[data-tiempos-leyendo]").waitFor({ state: "detached", timeout: 12000 }).catch(() => {});
  await verTodo(p);   // (la orden es de octubre: en «Este mes» ya no sale)
  const despues = await p.locator("[data-tiempos] table").count(), l2 = await p.locator("[data-tiempos-leyendo]").count();
  ok("ses-188-mientras-lee-no-dice-cifras", leyendo === 1 && tabla === 0 && vacio === 0 && despues === 1 && l2 === 0, JSON.stringify({ leyendo, tabla, vacio, despues, l2 }));
});
await caso("ses-189-si-no-se-pudo-leer-no-dice-cifras-y-se-reintenta", async ({ p, s }) => {
  const buenas = ENTREGADA_FIJA("P-0992");
  s.filas = buenas;
  await aAnalytics(p, s);
  s.filas = { ...buenas, order_timeline: "falla" };
  await cargarYTiempos(p);
  const boton = p.getByRole("button", { name: /Cargar datos completos/ });
  await boton.waitFor({ timeout: 20000 }).catch(() => {});
  const regreso = await boton.count(), t1 = await texto(p), cifras = await p.locator("[data-tiempos] table").count();
  s.filas = buenas;
  await cargarYTiempos(p);
  await p.locator("[data-tiempos] table").waitFor({ timeout: 10000 }).catch(() => {});
  await verTodo(p);
  const n = await celdaT(p, "Noemí", "draft", "mediana");
  ok("ses-189-si-no-se-pudo-leer-no-dice-cifras-y-se-reintenta", regreso === 1 && cifras === 0 && /No se pudo cargar el archivo completo/.test(t1) && n === "1h 30m", `el botón ${regreso}; tablas ${cifras}; Noemí ${n}; «${t1.slice(0, 160)}»`);
});
await caso("ses-190-de-la-tabla-a-la-orden-la-misma-cifra", async ({ p, s }) => {
  s.filas = ENTREGADA_FIJA("P-0993");
  await aAnalytics(p, s); await cargarYTiempos(p);
  await p.locator("[data-tiempos] table").waitFor({ timeout: 8000 }).catch(() => {});
  await verTodo(p);
  await p.locator('[data-tiempos] tr[data-quien="Noemí"][data-etapa="draft"] button').first().click();
  await p.locator("[data-lenta]").first().click({ timeout: 3000 });
  const dlg = p.getByRole("dialog").first(); await esperaPanel(dlg);
  const t = await leerTexto(dlg);
  ok("ses-190-de-la-tabla-a-la-orden-la-misma-cifra", /Noemí 1h 30m/.test(t) && /Gerardo 30m/.test(t), `«${(t.match(/.{0,50}Validar.{0,80}/) || [t.slice(0, 200)])[0]}»`);
});
await caso("ses-191-sigue-despues-de-recargar", async ({ p, s }) => {
  s.filas = ENTREGADA_FIJA("P-0994");
  await aAnalytics(p, s); await cargarYTiempos(p);
  await p.locator("[data-tiempos] table").waitFor({ timeout: 8000 }).catch(() => {});
  await verTodo(p);
  const antes = await celdaT(p, "Noemí", "draft", "veces"), lecturas = () => s.peticiones.filter(x => x.m === "GET" && x.ruta === "/rest/v1/orders").length, l0 = lecturas();
  await p.waitForTimeout(22000);   // la recarga de cada 20 s: `loadOrders(true)` no trae lo relacionado de lo terminado, y lo que ya estaba se conserva
  const despues = await celdaT(p, "Noemí", "draft", "veces"), l1 = lecturas();
  ok("ses-191-sigue-despues-de-recargar", antes === "1" && despues === "1" && l1 > l0, `${antes} → ${despues}; lecturas de las órdenes ${l0} → ${l1}`);
});
await caso("ses-192-solo-direccion", async ({ p, s }) => {
  s.filas = ENTREGADA_FIJA("P-0995");
  await abrirYEntrar(p, s, "karla"); await esperarMenu(p, /^Pendientes/); await despertar(p);
  const n = await p.locator('button[title="Analytics"]').count();
  ok("ses-192-solo-direccion", n === 0, `Karla ve Analytics: ${n}`);
});

// v10.84.186 — Marcelo, 5-nov, por Central: el rojo, el ámbar y quién se pasó, sólo Dirección; los tiempos, todos; en el detalle y en la ficha. Con la app real: el rol lo da la sesión, no el banco. Vuelta 1: escritas antes del código
for (const quien of ["gerardo", "noemi", "german", "karla", "lupita"]) await caso(`ses-193-${quien}-ve-los-tiempos-sin-marcas-en-el-detalle`, async ({ p, s }) => {
  s.filas = enSalidas("P-0996");
  await aTodas(p, s, quien);
  await fichaDe(p, "P-0996").click();
  const dlg = p.getByRole("dialog").first(); await esperaPanel(dlg);
  const t = await leerTexto(dlg), marcas = await dlg.locator("[data-nivel]").count();
  ok(`ses-193-${quien}-ve-los-tiempos-sin-marcas-en-el-detalle`, marcas === 0 && !/lo normal|nada fuera|ninguna etapa se pasó/.test(t) && /lleva \S+( \S+)? hábiles en Salidas/.test(t), `${marcas} marcas; «${(t.match(/lleva.{0,60}/) || [t.slice(0, 200)])[0]}»`);
});
await caso("ses-194-direccion-si-ve-las-marcas-en-el-detalle", async ({ p, s }) => {
  s.filas = enSalidas("P-0997");
  await aTodas(p, s);
  await fichaDe(p, "P-0997").click();
  const dlg = p.getByRole("dialog").first(); await esperaPanel(dlg);
  const t = await leerTexto(dlg), marcas = await dlg.locator("[data-nivel]").count();
  ok("ses-194-direccion-si-ve-las-marcas-en-el-detalle", marcas > 0 && /lo normal 23h/.test(t), `${marcas} marcas; «${(t.match(/lleva.{0,60}/) || [t.slice(0, 200)])[0]}»`);
});
for (const [quien, conMarcas] of [["gerardo", false], ["karla", false], ["marcelo", true]]) await caso(`ses-195-${quien}-en-la-ficha`, async ({ p, s }) => {
  s.filas = enSalidas("P-0998");
  await aTodas(p, s, quien);
  const f = fichaDe(p, "P-0998");
  await f.getByRole("button", { name: /Historial/ }).first().click(); await p.waitForTimeout(400);
  const t = await leerTexto(f), marcas = await f.locator("[data-nivel]").count();
  ok(`ses-195-${quien}-en-la-ficha`, /Tiempo por etapa/.test(t) && /hábiles/.test(t) && (conMarcas ? marcas > 0 && /lo normal 23h/.test(t) : marcas === 0 && !/lo normal/.test(t)), `${marcas} marcas; «${(t.match(/Tiempo por etapa.{0,90}/) || [t.slice(0, 200)])[0]}»`);
});
// v10.84.186, vuelta 2. El vendedor, con lo suyo; y lo entregado: su bitácora se lee al abrir (regla 12) y su fecha llega por `reload`, que contesta sólo lo que pide
await caso("ses-196-genaro-ve-lo-suyo-sin-marcas", async ({ p, s }) => {
  s.filas = enSalidas("P-0999", { created_by: "genaro", agent: "Genaro" });
  await aTodas(p, s, "genaro");
  await fichaDe(p, "P-0999").click();
  const dlg = p.getByRole("dialog").first(); await esperaPanel(dlg);
  const t = await leerTexto(dlg), marcas = await dlg.locator("[data-nivel]").count();
  ok("ses-196-genaro-ve-lo-suyo-sin-marcas", marcas === 0 && !/lo normal|nada fuera|ninguna etapa se pasó/.test(t) && /lleva \S+( \S+)? hábiles en Salidas/.test(t), `${marcas} marcas; «${(t.match(/lleva.{0,60}/) || [t.slice(0, 200)])[0]}»`);
});
// Noemí tardó 13 h en Validar (lo normal, 5) y estuvo 70 h en Salidas (lo normal, 23): las dos, el doble. Quedó lista el 6-oct y se marcó entregada el 16
const ENTREGADA_AL_DOBLE = (pn, due_date) => { const ev = (f, to_stage, by_user, action) => ({ order_id: "OP-" + pn, action, by_user, color: "#8e8e93", created_at: f.replace(" ", "T") + "-06:00", to_stage });
  return { orders: [ordenK(pn, { stage: "delivered", due_date, created_at: "2026-10-05T09:00:00-06:00", delivered_at: "2026-10-16T12:00:00-06:00", validated_by_production: true, validated_by_preprensa: true })],
    order_timeline: [ev("2026-10-05 09:00:00", "draft", "secretaria", "📋 Orden creada"), ev("2026-10-05 10:00:00", null, "produccion", "✅ Validada por Producción"), ev("2026-10-06 13:00:00", null, "preprensa", "✅ Validada por Pre-prensa"), ev("2026-10-06 13:00:00", "design", "preprensa", "📝 → 🎨 Ambos validaron → Diseño"), ev("2026-10-06 15:00:00", "salidas", "produccion", "📦 Empaque → 📤 Salidas"), ev("2026-10-16 12:00:00", "delivered", "karla", "🎉 Entregada")] }; };
const nivelesDelDetalle = async (p, pn, quien) => {
  await fichaDe(p, pn).click();
  const dlg = p.getByRole("dialog").first(); await esperaPanel(dlg);
  await dlg.getByRole("button", { name: /Tiempo por etapa/ }).click(); await p.waitForTimeout(300);
  return dlg.locator("[data-nivel]").evaluateAll(l => l.map(x => x.getAttribute("data-nivel")));
};
await caso("ses-197-lo-entregado-a-tiempo-a-direccion-en-ambar", async ({ p, s }) => {
  s.filas = ENTREGADA_AL_DOBLE("P-1001", "2026-10-06");
  await aTodas(p, s);
  const n = await nivelesDelDetalle(p, "P-1001");
  ok("ses-197-lo-entregado-a-tiempo-a-direccion-en-ambar", n.length >= 2 && n.every(x => x === "sobre"), n.join());
});
await caso("ses-198-lo-entregado-tarde-a-direccion-en-rojo", async ({ p, s }) => {
  s.filas = ENTREGADA_AL_DOBLE("P-1002", "2026-10-01");
  await aTodas(p, s);
  const n = await nivelesDelDetalle(p, "P-1002");
  ok("ses-198-lo-entregado-tarde-a-direccion-en-rojo", n.includes("doble"), n.join());
});
await caso("ses-199-lo-entregado-a-karla-sin-marcas", async ({ p, s }) => {
  s.filas = ENTREGADA_AL_DOBLE("P-1003", "2026-10-01");
  await aTodas(p, s, "karla");
  const n = await nivelesDelDetalle(p, "P-1003"), t = await leerTexto(p.getByRole("dialog").first());
  ok("ses-199-lo-entregado-a-karla-sin-marcas", n.length === 0 && !/lo normal/.test(t) && /70h/.test(t), `${n.join()} · «${(t.match(/Tiempo por etapa.{0,120}/) || [t.slice(0, 200)])[0]}»`);
});

// ── v10.84.189 — Marcelo, 6-nov (ISO 9001): con la app real, lo que se guarda y a nombre de quién. En Diseño, «Cliente autorizó sin prueba»; y la fecha de entrega estándar en las puertas que no pasan por la forma. Vuelta 1: escritas antes del código
const EV187 = (pn, h, to_stage, by_user, action) => ({ order_id: "OP-" + pn, action, by_user, color: "#8e8e93", created_at: haceH(h), to_stage });
const enDiseno = (pn, x = {}) => ({ orders: [ordenK(pn, { stage: "design", created_at: haceH(30), validated_by_production: true, validated_by_preprensa: true, ...x })], order_timeline: [EV187(pn, 30, "draft", "secretaria", "📋 Orden creada"), EV187(pn, 28, "design", "produccion", "📝 → 🎨 Ambos validaron → Diseño")] });
const escritoEn = (s, tabla, m = "POST") => s.peticiones.filter(x => x.m === m && x.ruta === "/rest/v1/" + tabla);
const abrirOrden = async (p, s, pn, quien = "noemi") => { await aTodas(p, s, quien); const f = fichaDe(p, pn); await f.focus(); await p.keyboard.press("Enter"); const d = p.getByRole("dialog").first(); await d.waitFor({ timeout: 8000 }); await p.waitForTimeout(400); return d; };
// v10.84.193 — Marcelo, 27-nov (ISO 9001: de ~603 salidas de Diseño desde junio, 8 con registro de que el cliente aprobó): «Directo a CTP» y «Sin CTP, Lista»
//   PREGUNTAN cómo autorizó el cliente: aprobó la prueba, autorizó sin ver prueba (quién del cliente y por dónde) o es reimpresión sin cambios de P-…. El botón
//   suelto «Cliente autorizó sin prueba» de la 189 se fue (es una de las tres respuestas): las pruebas de abajo cuidan lo mismo que cuidaban, por la puerta nueva.
const BOTON_AUT = /^Cliente autorizó sin prueba/;   // el botón suelto de la 189: ya no debe estar
const ventanaAut = p => p.getByRole("dialog", { name: /Cómo autorizó el cliente/ });
const autorizar = async (p, donde, boton = "Directo a CTP") => { await donde.getByRole("button", { name: boton, exact: true }).click(); await ventanaAut(p).waitFor({ timeout: 6000 }); await p.waitForTimeout(500); };
const COMO = { aprobo: /^Aprobó la prueba/, sin: /^Autorizó sin ver prueba/, reimpresion: /^Es reimpresión sin cambios/, firmo: /^Firmó la prueba en papel/ };
// la respuesta como la da Noemí: cómo autorizó, quién del cliente y por dónde (o de cuál orden es la reimpresión)
// v10.84.203 — y la evidencia: por omisión «La subo después» (si la ventana la ofrece: con la app de antes no está, y la corrida doble sigue igual), o null para
//   dejarla sin decidir (la prueba sube un archivo después). «firmo»: quién del cliente firmó y quién la llevó (de la lista, u «Otra persona» con su nombre)
const responder = async (p, { como = "sin", quien = "Lic. Ramírez", canal = "Correo", de = null, otra = null, llevo = null, otraPersona = null, evidencia = "despues", v: vent = null } = {}) => {
  const v = vent || ventanaAut(p);
  await v.getByRole("radio", { name: COMO[como] }).check();
  if (como === "reimpresion") {
    if (de) await v.getByRole("radio", { name: new RegExp("^" + de + " ") }).check();
    if (otra != null) await v.getByLabel(/Otra orden/).fill(otra);
  } else if (como === "firmo") {
    if (quien != null) await v.getByLabel(/Quién del cliente firmó/).fill(quien);
    if (llevo) await v.getByLabel(/Quién la llevó/).selectOption({ label: llevo });
    if (otraPersona != null) await v.getByLabel(/Nombre de quien la llevó/).fill(otraPersona);
  } else {
    if (quien != null) await v.getByLabel(/Quién del cliente/).fill(quien);
    if (canal) await v.getByRole("radio", { name: new RegExp("^" + canal + "$") }).check();
  }
  if (evidencia === "despues" && como !== "reimpresion") { const c = v.getByRole("checkbox", { name: /La subo después/ }); if (await c.count()) await c.check(); }
  await p.waitForTimeout(200);
};
const PASAR = /^Registrar y pasar a /;
const pasar = async (p, como = "click") => { const b = ventanaAut(p).getByRole("button", { name: PASAR }); if (como === "dblclick") await b.dblclick(); else await b.click(); };
const LINEA_AUT = "✅ Cliente autorizó sin prueba de color";   // lo que escribía la 189 (2 órdenes, 9-nov): se sigue leyendo
const LINEA_SIN = "✅ Cliente autorizó sin ver prueba", LINEA_APROBO = "✅ Cliente aprobó la prueba", LINEA_REIMP = "✅ Reimpresión sin cambios de ";
const A_CTP = " · 🎨 Diseño → 💿 CTP", A_LISTA = " · 🎨 Diseño → ✅ Lista para imprimir";
// las etiquetas menores de la ficha van detrás de «+N» (v10.84.56): se abren para leerlas
const fichaConEtiquetas = async (p, pn) => { const b = fichaDe(p, pn).getByRole("button", { name: /Mostrar \d+ etiqueta/ }); if (await b.count()) { await b.first().click(); await p.waitForTimeout(200); } return leerTexto(fichaDe(p, pn)); };
for (const [id, boton, destino, avisoA, cola] of [["ses-200-noemi-autoriza-y-pasa-a-ctp", "Directo a CTP", "ctp", "german", A_CTP], ["ses-201-noemi-autoriza-y-pasa-sin-ctp-a-lista", "Sin CTP, Lista", "ready", "produccion", A_LISTA]]) await caso(id, async ({ p, s }) => {
  s.filas = enDiseno("P-1100"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1100");
  await autorizar(p, dlg, boton);
  await responder(p, { como: "sin", quien: "Lic. Ramírez", canal: "Correo" });
  const pide = await leerTexto(ventanaAut(p));
  const t0 = Date.now();
  await pasar(p);
  await esperarQue(() => escritoEn(s, "order_comments").length > 0, 6000);
  await p.waitForTimeout(400);
  const dice = LINEA_SIN + " · Lic. Ramírez por correo";
  const u = escritoEn(s, "orders", "PATCH")[0], tl = escritoEn(s, "order_timeline").map(x => x.cuerpo).find(x => String(x.action).startsWith(LINEA_SIN)), av = escritoEn(s, "notifications").map(x => x.cuerpo), com = escritoEn(s, "order_comments")[0]?.cuerpo;
  ok(id, !!u && com?.text === dice && u.cuerpo.stage === destino && !isNaN(Date.parse(u.cuerpo.proof_approved)) && Date.parse(u.cuerpo.proof_approved) >= t0 - 60000 && /stage=eq\.design/.test(u.qs) && !!tl && tl.action === dice + cola && tl.by_user === "preprensa" && tl.to_stage === destino && av.some(a => a.target_role === avisoA) && /a tu nombre/i.test(pide),
    `PATCH ${JSON.stringify(u?.cuerpo)} ${u?.qs} · bitácora ${JSON.stringify(tl)} · comentario «${com?.text}» · avisos ${av.map(a => a.target_role).join()} · «${pide.slice(0, 90)}»`);
});
await caso("ses-202-tambien-desde-la-ficha", async ({ p, s }) => {
  s.filas = enDiseno("P-1101"); s.ordenesSeMueven = true;
  await aTodas(p, s, "noemi");
  await autorizar(p, fichaDe(p, "P-1101"));
  await responder(p);
  await pasar(p);
  await esperarQue(() => escritoEn(s, "order_timeline").length > 0, 6000);
  const u = escritoEn(s, "orders", "PATCH")[0];
  ok("ses-202-tambien-desde-la-ficha", u?.cuerpo?.stage === "ctp" && !!u?.cuerpo?.proof_approved, JSON.stringify(u?.cuerpo));
});
await caso("ses-203-esc-y-todavia-no-no-escriben-nada", async ({ p, s }) => {
  s.filas = enDiseno("P-1102"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1102");
  await autorizar(p, dlg);
  await p.keyboard.press("Escape"); await p.waitForTimeout(400);
  const tras1 = await ventanaAut(p).count(), sigue1 = await dlg.count();
  await autorizar(p, dlg);
  await ventanaAut(p).getByRole("button", { name: /Todavía no/ }).click(); await p.waitForTimeout(400);
  const tras2 = await ventanaAut(p).count(), sigue2 = await dlg.getByRole("button", { name: "Directo a CTP", exact: true }).count();
  const n = s.peticiones.filter(x => x.m !== "GET" && x.m !== "HEAD" && /orders|order_timeline|order_comments/.test(x.ruta) && !/rpc/.test(x.ruta)).length;
  ok("ses-203-esc-y-todavia-no-no-escriben-nada", tras1 === 0 && tras2 === 0 && sigue1 >= 1 && sigue2 === 1 && n === 0, `ventana ${tras1},${tras2} · detalle ${sigue1},${sigue2} · escrituras ${n}`);
});
for (const [id, boton] of [["ses-204a-doble-clic-en-pasar-a-ctp-una-sola-vez", "Directo a CTP"], ["ses-204b-doble-clic-en-sin-ctp-una-sola-vez", "Sin CTP, Lista"]]) await caso(id, async ({ p, s }) => {
  s.filas = enDiseno("P-1103"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1103");
  await autorizar(p, dlg, boton);
  await responder(p);
  await pasar(p, "dblclick");
  await p.waitForTimeout(1800);
  const u = escritoEn(s, "orders", "PATCH").length, tl = escritoEn(s, "order_timeline").filter(x => String(x.cuerpo.action).startsWith(LINEA_SIN)).length;
  ok(id, u === 1 && tl === 1, `${u} PATCH · ${tl} renglones`);
});
await caso("ses-205-otra-sesion-la-movio-no-se-anota-nada", async ({ p, s }) => {
  s.filas = enDiseno("P-1104"); s.ordenesSeMueven = false;   // el UPDATE con su condición no encuentra la orden
  const dlg = await abrirOrden(p, s, "P-1104");
  await autorizar(p, dlg);
  await responder(p);
  await pasar(p);
  await p.waitForTimeout(1500);
  const tl = escritoEn(s, "order_timeline").length, c = escritoEn(s, "order_comments").length, t = await texto(p);
  ok("ses-205-otra-sesion-la-movio-no-se-anota-nada", tl === 0 && c === 0 && /otra sesión/.test(t), `${tl} renglones · ${c} comentarios · «${(t.match(/.{40}otra sesión.{30}/) || [""])[0]}»`);
});
await caso("ses-206-la-base-no-guarda-no-se-anota-nada-y-lo-dice", async ({ p, s }) => {
  s.filas = enDiseno("P-1105"); s.escrituraFalla = "orders";
  const dlg = await abrirOrden(p, s, "P-1105");
  await autorizar(p, dlg);
  await responder(p);
  await pasar(p);
  await p.waitForTimeout(1800);
  const tl = escritoEn(s, "order_timeline").length, t = await texto(p);
  ok("ses-206-la-base-no-guarda-no-se-anota-nada-y-lo-dice", tl === 0 && /no pasó a «CTP»/.test(t), `${tl} renglones · «${(t.match(/.{30}no pasó.{50}/) || [t.slice(0, 80)])[0]}»`);
});
await caso("ses-207-sin-el-renglon-de-quien-no-queda-autorizada", async ({ p, s }) => {
  s.filas = enDiseno("P-1106"); s.ordenesSeMueven = true; s.escrituraFalla = "order_timeline";
  const dlg = await abrirOrden(p, s, "P-1106");
  await autorizar(p, dlg);
  await responder(p);
  await pasar(p);
  await esperarQue(() => escritoEn(s, "orders", "PATCH").length >= 2, 6000);
  await p.waitForTimeout(500);
  const u = escritoEn(s, "orders", "PATCH").map(x => x.cuerpo), t = await texto(p);
  ok("ses-207-sin-el-renglon-de-quien-no-queda-autorizada", u.length === 2 && u[1].stage === "design" && u[1].proof_approved === null && /no se pudo registrar/i.test(t) && /Diseño/.test(t), `${JSON.stringify(u)} · «${(t.match(/.{30}registrar.{60}/) || [t.slice(0, 80)])[0]}»`);
});
for (const quien of ["gerardo", "german", "karla", "lupita"]) await caso(`ses-208-${quien}-no-lo-ve`, async ({ p, s }) => {
  s.filas = enDiseno("P-1107");
  const dlg = await abrirOrden(p, s, "P-1107", quien);
  const n = await dlg.getByRole("button", { name: /^(Cliente autorizó sin prueba|Directo a CTP|Sin CTP, Lista)/ }).count();
  ok(`ses-208-${quien}-no-lo-ve`, n === 0, `${n} botones`);
});
// v10.84.193 — eran «se queda como estaba» (la 189 no tocaba estos dos): desde el 27-nov preguntan, y sin respuesta no se mueve nada
for (const [id, boton, hacia] of [["ses-209-directo-a-ctp-ya-pregunta", "Directo a CTP", /Pasa a «CTP»/], ["ses-210-sin-ctp-lista-ya-pregunta", "Sin CTP, Lista", /sin CTP a «Lista para imprimir»/]]) await caso(id, async ({ p, s }) => {
  s.filas = enDiseno("P-1108"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1108");
  await dlg.getByRole("button", { name: boton, exact: true }).click(); await p.waitForTimeout(900);
  const v = await ventanaAut(p).count(), t = v ? await leerTexto(ventanaAut(p)) : "", vieja = await p.getByRole("button", { name: /Sí, pasar/ }).count(), pasarSin = v ? await ventanaAut(p).getByRole("button", { name: PASAR }).isDisabled() : null;
  ok(id, v === 1 && vieja === 0 && /¿Cómo autorizó el cliente P-1108\?/.test(t) && hacia.test(t) && pasarSin === true && escritoEn(s, "orders", "PATCH").length === 0,
    `ventana ${v} · «¿Pasar…?» ${vieja} · sin responder, «Registrar» ${pasarSin === true ? "apagado" : "prendido o no está"} · ${escritoEn(s, "orders", "PATCH").length} PATCH · «${t.slice(0, 120)}»`);
});
for (const [id, accion, by, dice, marca, otra] of [["ses-211-lo-guardado-sin-prueba-se-ve", LINEA_AUT + " · 🎨 Diseño → 💿 CTP", "preprensa", /Sin prueba de color.{0,40}Noemí|Noemí.{0,40}Sin prueba de color/, "Autorizó", "Prueba"], ["ses-212-lo-guardado-con-prueba-se-ve", "✅ Prueba aprobada", "secretaria", /Con prueba de color.{0,40}Lupita|Lupita.{0,40}Con prueba de color/, "Prueba", "Autorizó"]]) await caso(id, async ({ p, s }) => {
  const pn = "P-1109", cuando = haceH(2);
  s.filas = { orders: [ordenK(pn, { stage: "ctp", created_at: haceH(30), validated_by_production: true, validated_by_preprensa: true, proof_approved: cuando })], order_timeline: [EV187(pn, 30, "draft", "secretaria", "📋 Orden creada"), EV187(pn, 2, "ctp", by, accion)] };
  await aTodas(p, s, "marcelo");
  const ficha = await fichaConEtiquetas(p, pn);
  const f = fichaDe(p, pn); await f.focus(); await p.keyboard.press("Enter"); const d = p.getByRole("dialog").first(); await d.waitFor({ timeout: 8000 }); await p.waitForTimeout(500);
  const t = await leerTexto(d);
  ok(id, dice.test(t) && new RegExp("(^|\\s)" + marca + "(\\s|$)").test(ficha) && !new RegExp("(^|\\s)" + otra + "(\\s|$)").test(ficha), `detalle «${(t.match(/Cliente autorizó.{0,70}/i) || [t.slice(0, 100)])[0]}» · ficha «${ficha.slice(0, 180)}»`);
});
await caso("ses-222-lo-terminado-no-afirma-hasta-leer-su-bitacora", async ({ p, s }) => {
  const pn = "P-1118";   // en «delivered» la bitácora no viene en la carga (regla 12): la ficha no puede decir «Prueba» de lo que fue sin prueba
  s.filas = { orders: [ordenK(pn, { stage: "delivered", delivered_at: haceH(5), created_at: haceH(90), invoice_folio: "F-118", validated_by_production: true, validated_by_preprensa: true, proof_approved: haceH(60) })], order_timeline: [EV187(pn, 90, "draft", "secretaria", "📋 Orden creada"), EV187(pn, 60, "ctp", "preprensa", LINEA_AUT + " · 🎨 Diseño → 💿 CTP")] };
  await aTodas(p, s, "marcelo");
  const ficha = await fichaConEtiquetas(p, pn);
  const f = fichaDe(p, pn); await f.focus(); await p.keyboard.press("Enter"); const d = p.getByRole("dialog").first(); await d.waitFor({ timeout: 8000 }); await p.waitForTimeout(1200);
  const t = await leerTexto(d);
  ok("ses-222-lo-terminado-no-afirma-hasta-leer-su-bitacora", /(^|\s)Autorizó(\s|$)/.test(ficha) && !/(^|\s)Prueba(\s|$)/.test(ficha) && /Sin prueba de color/.test(t) && /Noemí/.test(t), `ficha «${ficha.slice(0, 150)}» · detalle «${(t.match(/Cliente autorizó.{0,70}/i) || [t.slice(0, 100)])[0]}»`);
});
await caso("ses-213-se-movio-con-la-ventana-abierta-no-registra", async ({ p, s }) => {
  s.filas = enDiseno("P-1110"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1110");
  await autorizar(p, dlg);
  await responder(p);   // ya respondida, a un clic de registrar
  s.filas = { ...s.filas, orders: s.filas.orders.map(o => ({ ...o, stage: "ctp" })) };
  await p.waitForTimeout(22000);   // la recarga de cada 20 s
  const t = await texto(p), siPuede = await p.getByRole("button", { name: PASAR }).count();
  ok("ses-213-se-movio-con-la-ventana-abierta-no-registra", siPuede === 0 && /no se registró nada/i.test(t) && escritoEn(s, "orders", "PATCH").length === 0, `botón ${siPuede} · ${escritoEn(s, "orders", "PATCH").length} PATCH · «${(t.match(/.{60}registró.{20}/) || [""])[0]}»`);
});
// duplicar no pasa por la forma: la copia no hereda la fecha de hace meses
const VIERNES_S = new Date("2026-11-06T10:00:00-06:00");
for (const [id, cantidad, vieja, fecha] of [["ses-214-duplicar-lleva-la-estandar-no-la-vieja", 100, "2026-03-10", "2026-11-19"], ["ses-215-duplicar-una-sin-fecha-tambien", 100, null, "2026-11-19"], ["ses-216-duplicar-un-tiraje-grande", 20000, "2026-03-10", "2026-11-23"]]) await caso(id, async ({ p, s }) => {
  s.filas = { orders: [ordenK("P-1111", { stage: "delivered", delivered_at: haceH(400), created_at: haceH(900), quantity: cantidad, due_date: vieja, invoice_folio: "F-11", agent: "Manuel", validated_by_production: true, validated_by_preprensa: true })], order_timeline: [] };
  s.rpcRespuestas.next_production_number = "P-1211";
  await aTodas(p, s, "marcelo");
  await p.clock.setFixedTime(VIERNES_S);
  await fichaDe(p, "P-1111").getByRole("button", { name: "Duplicar" }).click();
  await esperarQue(() => escritoEn(s, "orders").length > 0, 8000);
  await p.waitForTimeout(600);
  const c = escritoEn(s, "orders")[0]?.cuerpo, t = await texto(p), fila = Array.isArray(c) ? c[0] : c;
  ok(id, fila?.due_date === fecha && !!fila?.delivery_calculated_at && /P-1211/.test(t), `${fila?.due_date} · ${fila?.delivery_calculated_at} · «${(t.match(/.{10}P-1211.{40}/) || [""])[0]}»`);
});
// la devolución: la RPC clona la fecha de la orden original; lo vencido o vacío recibe la estándar, por la app
const pedirDevolucion = async (p, s, pns) => {
  await abrirYEntrar(p, s, "marcelo"); await esperarMenu(p, /^Devoluciones/); await despertar(p);
  await p.locator('button[title="Devoluciones"]').first().click(); await p.waitForTimeout(600);
  await p.getByRole("button", { name: /Cargar archivo para registrar devoluciones/ }).click(); await p.getByPlaceholder(/Motivo de la devolución/).waitFor({ timeout: 8000 }); await p.waitForTimeout(400);
  for (const pn of pns) await p.getByText(pn, { exact: false }).first().click();
  await p.getByPlaceholder(/Motivo de la devolución/).fill("Error de corte");
  await p.clock.setFixedTime(VIERNES_S);
  await p.getByRole("button", { name: /Registrar devolución/ }).click();
};
const entregadaConFolio = pn => ordenK(pn, { stage: "delivered", delivered_at: haceH(100), created_at: haceH(300), invoice_folio: "F-" + pn.slice(2), due_date: "2026-10-01", quantity: 20000, validated_by_production: true, validated_by_preprensa: true });
const devuelta = (pn, due) => ordenK(pn, { stage: "design", source: "devolucion", return_covered_by_folio: "F-1", due_date: due, quantity: 20000, created_at: haceH(0), validated_by_production: false });
await caso("ses-217-la-devolucion-no-hereda-la-fecha-vencida", async ({ p, s }) => {
  s.filas = { orders: [entregadaConFolio("P-1112")], order_timeline: [] };
  s.rpcRespuestas.create_return = [devuelta("P-1212", "2026-10-01")];
  await pedirDevolucion(p, s, ["P-1112"]);
  await esperarQue(() => escritoEn(s, "orders", "PATCH").length > 0, 8000);
  await p.waitForTimeout(800);
  const u = escritoEn(s, "orders", "PATCH")[0], v = await p.locator("#ff-entrega").inputValue().catch(() => "");
  ok("ses-217-la-devolucion-no-hereda-la-fecha-vencida", u?.cuerpo?.due_date === "2026-11-23" && !!u?.cuerpo?.delivery_calculated_at && /id=eq\.OP-P-1212/.test(u?.qs || "") && v === "2026-11-23", `${JSON.stringify(u?.cuerpo)} ${u?.qs} · en la forma ${v}`);
});
await caso("ses-218-la-devolucion-con-fecha-por-delante-la-conserva", async ({ p, s }) => {
  s.filas = { orders: [entregadaConFolio("P-1113")], order_timeline: [] };
  s.rpcRespuestas.create_return = [devuelta("P-1213", "2026-12-15")];
  await pedirDevolucion(p, s, ["P-1113"]);
  await p.waitForTimeout(1800);
  const v = await p.locator("#ff-entrega").inputValue().catch(() => "");
  ok("ses-218-la-devolucion-con-fecha-por-delante-la-conserva", escritoEn(s, "orders", "PATCH").length === 0 && v === "2026-12-15", `${escritoEn(s, "orders", "PATCH").length} PATCH · ${v}`);
});
await caso("ses-219-la-devolucion-en-lote-cada-una-con-su-fecha", async ({ p, s }) => {
  s.filas = { orders: [entregadaConFolio("P-1114"), entregadaConFolio("P-1115")], order_timeline: [] };
  s.rpcRespuestas.create_return = [devuelta("P-1214", null), { ...devuelta("P-1215", "2026-10-01"), quantity: 100 }];
  await pedirDevolucion(p, s, ["P-1114", "P-1115"]);
  await esperarQue(() => escritoEn(s, "orders", "PATCH").length >= 2, 8000);
  const u = escritoEn(s, "orders", "PATCH").map(x => [x.qs.match(/OP-P-\d+/)?.[0], x.cuerpo.due_date].join("="));
  ok("ses-219-la-devolucion-en-lote-cada-una-con-su-fecha", u.length === 2 && u.includes("OP-P-1214=2026-11-23") && u.includes("OP-P-1215=2026-11-19"), u.join(" · "));
});
await caso("ses-220-si-la-fecha-no-se-guarda-la-devolucion-sigue-y-lo-dice", async ({ p, s }) => {
  s.filas = { orders: [entregadaConFolio("P-1116")], order_timeline: [] };
  s.rpcRespuestas.create_return = [devuelta("P-1216", null)];
  s.escrituraFalla = "orders";
  await pedirDevolucion(p, s, ["P-1116"]);
  await p.waitForTimeout(1800);
  const t = await texto(p);
  ok("ses-220-si-la-fecha-no-se-guarda-la-devolucion-sigue-y-lo-dice", /P-1216/.test(t) && /no se le pudo poner (la|su) fecha/i.test(t), `«${(t.match(/.{40}fecha.{60}/) || [t.slice(0, 100)])[0]}»`);
});
// una orden nueva, de punta a punta: lo que llega a la base (la columna tiene que pasar por `saveOrder`)
await caso("ses-221-la-orden-nueva-llega-a-la-base-con-su-fecha", async ({ p, s }) => {
  s.filas = { orders: [], order_timeline: [] };
  s.rpcRespuestas.next_production_number = "P-1217"; s.rpcRespuestas.create_client_from_printflow = "c-nuevo";
  await abrirYEntrar(p, s, "lupita"); await esperarMenu(p, /^Nueva/); await despertar(p);
  await p.locator('button[title="Nueva"]').first().click(); await p.waitForTimeout(600);
  await p.clock.setFixedTime(VIERNES_S);
  await p.getByPlaceholder("Cliente (escribe para buscar)").first().fill("CLIENTE DE PRUEBA"); await p.keyboard.press("Tab"); await p.waitForTimeout(400);
  await p.getByPlaceholder("correo@ej.com").first().fill("x@correo.mx"); await p.getByPlaceholder("XAXX010101000").first().fill("XAXX010101000");
  await p.getByPlaceholder("Escribe o busca un tipo...").first().fill("Etiquetas"); await p.keyboard.press("Tab");
  await p.getByPlaceholder("Ejemplo · 1000").first().fill("20000"); await p.waitForTimeout(200);
  const vend = p.locator("#ff-agent"); if (await vend.count()) await vend.selectOption({ label: "Manuel" }).catch(() => {});
  await p.getByRole("button", { name: /Crear Orden/ }).click();
  await p.waitForTimeout(800);
  const crearCliente = p.getByRole("button", { name: /crear cliente nuevo/i }); if (await crearCliente.count()) { await crearCliente.first().click(); await p.waitForTimeout(600); }
  await esperarQue(() => escritoEn(s, "orders").length > 0, 8000);
  const c = escritoEn(s, "orders")[0]?.cuerpo, fila = Array.isArray(c) ? c[0] : c;
  ok("ses-221-la-orden-nueva-llega-a-la-base-con-su-fecha", fila?.due_date === "2026-11-23" && !!fila?.delivery_calculated_at, `${fila?.due_date} · ${fila?.delivery_calculated_at} · «${(await texto(p)).slice(0, 120)}»`);
});

// ── v10.84.189, vuelta 2: por donde no se diseñó ──
await caso("ses-223-ctrl-enter-no-autoriza-solo", async ({ p, s }) => {
  s.filas = enDiseno("P-1120"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1120");
  await p.keyboard.press("Control+Enter"); await p.waitForTimeout(800);
  const t = await texto(p), v = await ventanaAut(p).count(), n = escritoEn(s, "orders", "PATCH").length;
  ok("ses-223-ctrl-enter-no-autoriza-solo", v === 0 && n === 0 && /¿Pasar P-1120 a «Prueba/.test(t), `ventana ${v} · ${n} PATCH · «${(t.match(/¿Pasar.{0,50}/) || [""])[0]}»`);
});
// v10.84.193 — todo con el teclado, como quien no suelta el teclado: la primera respuesta ya tiene el foco, Espacio la elige, Tab a quién, Tab a por dónde, y el
//   Tab nunca se sale de la ventana; «Todavía no» con Enter no escribe nada
await caso("ses-224-con-el-teclado", async ({ p, s }) => {
  s.filas = enDiseno("P-1121"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1121");
  await autorizar(p, dlg);
  const foco = () => p.evaluate(() => { const a = document.activeElement; return { tipo: a?.type || a?.tagName, nombre: (a?.labels?.[0]?.textContent || a?.textContent || a?.getAttribute?.("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 40), dentro: !!a?.closest('[role="dialog"]')?.matches('[aria-labelledby]') && /Cómo autorizó/.test(a.closest('[role="dialog"]').textContent) }; });
  const a = await foco();
  await p.keyboard.press("Space"); await p.keyboard.press("Tab"); const b = await foco();
  await p.keyboard.type("Ana Pérez"); await p.keyboard.press("Tab"); const c = await foco();
  await p.keyboard.press("Space");
  const recorrido = [];
  // v10.84.203 — con la evidencia, también por teclado se decide: en «La subo después», Espacio (sin decidir, «Registrar y pasar» está apagado y Tab lo salta)
  for (let i = 0; i < 14; i++) { await p.keyboard.press("Tab"); const f = await foco(); recorrido.push(f); if (f.tipo === "checkbox" && /La subo después/.test(f.nombre)) await p.keyboard.press("Space"); if (/^Registrar y pasar/.test(f.nombre)) break; }
  const llego = /^Registrar y pasar/.test(recorrido[recorrido.length - 1]?.nombre || ""), siempreDentro = [a, b, c, ...recorrido].every(f => f.dentro);
  if (llego) { await p.keyboard.press("Enter"); await esperarQue(() => escritoEn(s, "order_timeline").length > 0, 6000); }
  const tl = escritoEn(s, "order_timeline")[0]?.cuerpo?.action || "";
  ok("ses-224-con-el-teclado", a.tipo === "radio" && /^Aprobó la prueba/.test(a.nombre) && b.tipo === "text" && c.tipo === "radio" && /^WhatsApp/.test(c.nombre) && llego && siempreDentro && tl === LINEA_APROBO + " · Ana Pérez por WhatsApp" + A_CTP,
    `${[a, b, c, ...recorrido].map(f => f.tipo + ":" + f.nombre + (f.dentro ? "" : " (FUERA)")).join(" → ")} · «${tl}»`);
});
await caso("ses-225-al-autorizar-el-detalle-ya-lo-dice", async ({ p, s }) => {
  s.filas = enDiseno("P-1122"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1122");
  await autorizar(p, dlg);
  await responder(p);
  await pasar(p);
  await esperarQue(() => escritoEn(s, "order_comments").length > 0, 6000); await p.waitForTimeout(500);
  const t = await leerTexto(dlg), boton = await dlg.getByRole("button", { name: BOTON_AUT }).count(), todo = await texto(p);
  ok("ses-225-al-autorizar-el-detalle-ya-lo-dice", /Sin ver prueba · Lic\. Ramírez por correo/.test(t) && /Noemí/.test(t) && boton === 0 && /Quedó la autorización del cliente/.test(todo), `«${(t.match(/Cliente autorizó.{0,90}/) || [t.slice(0, 100)])[0]}» · botón ${boton}`);
});
await caso("ses-226-cambiar-la-fecha-le-quita-lo-de-estandar", async ({ p, s }) => {
  s.filas = { orders: [ordenK("P-1123", { stage: "ctp", created_at: haceH(90), due_date: "2026-11-06", delivery_calculated_at: haceH(90), validated_by_production: true, validated_by_preprensa: true })], order_timeline: [] };
  await abrirYEntrar(p, s, "marcelo"); await esperarMenu(p, /^Entregas/); await despertar(p);
  await p.clock.setFixedTime(new Date("2026-11-06T10:00:00-06:00"));
  await p.locator('button[title="Entregas"]').first().click(); await p.waitForTimeout(900);
  await p.getByRole("button", { name: /LIC\. ORLANDO CASAS|P-1123/ }).first().click();
  const v = p.getByRole("dialog", { name: /Cambiar la fecha de entrega/ }); await v.waitFor({ timeout: 6000 });
  await v.locator('input[type="date"]').fill("2026-11-20"); await v.getByPlaceholder(/el cliente pidió moverla/).fill("El cliente pidió moverla");
  await v.getByRole("button").last().click();
  await esperarQue(() => escritoEn(s, "orders", "PATCH").length > 0, 6000);
  const u = escritoEn(s, "orders", "PATCH")[0]?.cuerpo;
  ok("ses-226-cambiar-la-fecha-le-quita-lo-de-estandar", u?.due_date === "2026-11-20" && u?.delivery_calculated_at === null, JSON.stringify(u));
});
for (const [id, vp] of [["ses-227a-a-1366", { width: 1366, height: 768 }], ["ses-227b-a-1920", { width: 1920, height: 1080 }]]) await caso(id + "-los-botones-de-la-ficha-se-ven-enteros", async ({ p, s }) => {
  s.filas = enDiseno("P-1124");
  await aTodas(p, s, "noemi");
  const f = fichaDe(p, "P-1124"); await f.scrollIntoViewIfNeeded();
  const r = await f.evaluate(c => { const cr = c.getBoundingClientRect(); return [...c.querySelectorAll("button")].filter(b => /Prueba de Color|Cliente autorizó|Directo a CTP|Sin CTP/.test(b.textContent)).map(b => { const x = b.getBoundingClientRect(), e = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2); return { t: b.textContent.trim().slice(0, 14), dentro: x.left >= cr.left - 1 && x.right <= cr.right + 1, seVe: !!e && (e === b || b.contains(e)) }; }); });
  // v10.84.193 — tres: «Prueba de Color», «Directo a CTP» y «Sin CTP, Lista» (el suelto de la 189 se fue)
  ok(id + "-los-botones-de-la-ficha-se-ven-enteros", r.length === 3 && !r.some(x => /^Cliente autor/.test(x.t)) && r.every(x => x.dentro && x.seVe), JSON.stringify(r));
}, { viewport: vp });
await caso("ses-228-datos-raros-en-la-ventana-y-en-el-aviso", async ({ p, s }) => {
  const raro = "María-José Ñúñez 🎉 Benachrichtigungseinstellungen عربي <script>alert(1)</script>";
  s.filas = enDiseno("P-1125", { client: raro, client_company: raro, product_type: "IMG_20250914_183022_HDR_portrait_edited_edited.HEIC" }); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1125");
  await autorizar(p, dlg);
  await responder(p, { como: "aprobo", quien: raro, canal: "WhatsApp" });
  const caja = await ventanaAut(p).boundingBox();
  await pasar(p);
  await esperarQue(() => escritoEn(s, "order_comments").length > 0, 6000); await p.waitForTimeout(500);
  const r = await p.evaluate(() => ({ ancho: document.documentElement.scrollWidth, ventana: innerWidth, script: [...document.querySelectorAll("script")].some(x => /alert\(1\)/.test(x.textContent)) }));
  ok("ses-228-datos-raros-en-la-ventana-y-en-el-aviso", !!caja && caja.x >= 0 && caja.x + caja.width <= 1366 && r.ancho <= r.ventana && !r.script, JSON.stringify({ caja, ...r }));
});
await caso("ses-229-la-web-sigue-calculando-al-validar", async ({ p, s }) => {
  // la puerta que no puede pedirla: el cliente no elige fecha; la pone la validación de Pre-prensa, con la regla de la web
  s.filas = { orders: [ordenK("P-1126", { stage: "draft", source: "web", web_print_method: "offset", finishes: "Barniz Mate", due_date: null, validated_by_production: true, validated_by_preprensa: false, created_at: haceH(30) })], order_timeline: [] };
  s.validar = { hechas: new Set() };
  const dlg = await abrirOrden(p, s, "P-1126");
  await p.clock.setFixedTime(new Date("2026-11-06T10:00:00-06:00"));
  await dlg.getByRole("button", { name: /Validar Pre-prensa/ }).click();
  await esperarQue(() => escritoEn(s, "orders", "PATCH").length > 0, 6000);
  const u = escritoEn(s, "orders", "PATCH")[0]?.cuerpo;
  ok("ses-229-la-web-sigue-calculando-al-validar", u?.due_date === "2026-11-24" && !!u?.delivery_calculated_at, JSON.stringify(u));
});

// ════════════════════════ v10.84.193: salir de Diseño pregunta cómo autorizó el cliente (ISO 9001, Marcelo 27-nov) ════════════════════════
// Lo medido el 27-nov: desde el 9-nov, 3 de 76 salidas de Diseño dejaron registro; «Directo a CTP» (36) y «Sin CTP, Lista» (37) no registraban nada, y 44 de
//   75 eran del mismo cliente y el mismo producto que una orden anterior (reimpresiones). Lo que debería pasar: la pregunta, en un clic, y el renglón de la
//   bitácora que lo dice (quién del cliente y por dónde, o de cuál P- es la reimpresión), a nombre de quien la pasó. Vuelta 1: escritas antes del código
//   (SESION_PARTE=5, desde ses-400; las de la 189 que cuidan lo mismo por la puerta nueva siguen en la parte 3).
const ANTERIORES = () => [
  ordenK("P-1301", { stage: "delivered", delivered_at: haceH(880), created_at: haceH(900), invoice_folio: "F-1301" }),                           // el mismo producto: la primera
  ordenK("P-1302", { stage: "delivered", delivered_at: haceH(480), created_at: haceH(500), product_type: "Volantes", invoice_folio: "F-1302" }),   // más nueva, otro producto
  ordenK("P-1303", { stage: "delivered", delivered_at: haceH(380), created_at: haceH(400), client: "IMPRESOS DEL BAJÍO", client_company: "IMPRESOS DEL BAJÍO", client_id: "c2", invoice_folio: "F-1303" }),   // otro cliente
  ordenK("P-1304", { stage: "cancelled", cancelled_at: haceH(290), created_at: haceH(300) }),                                                      // cancelada
  ordenK("P-1305", { stage: "draft", created_at: haceH(5) }),                                                                                       // más nueva que la de Diseño
];
const conAnteriores = (pn, ant = ANTERIORES()) => { const f = enDiseno(pn); return { ...f, orders: [...f.orders, ...ant] }; };
const opcionesDe = p => ventanaAut(p).getByRole("radiogroup", { name: /De cuál orden/ }).getByRole("radio").evaluateAll(l => l.map(r => ((r.labels && r.labels[0] && r.labels[0].textContent) || r.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ")));
const pasarApagado = p => ventanaAut(p).getByRole("button", { name: PASAR }).isDisabled();
for (const [id, canal, frase] of [["ses-400-aprobo-la-prueba-por-whatsapp", "WhatsApp", "por WhatsApp"], ["ses-401-aprobo-la-prueba-por-correo", "Correo", "por correo"], ["ses-403-en-persona-se-dice-bien", "En persona", "en persona"]]) await caso(id, async ({ p, s }) => {
  s.filas = enDiseno("P-1400"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1400");
  await autorizar(p, dlg);
  await responder(p, { como: "aprobo", quien: "Ana Pérez", canal });
  const t0 = Date.now();
  await pasar(p);
  await esperarQue(() => escritoEn(s, "order_comments").length > 0, 6000); await p.waitForTimeout(300);
  const dice = LINEA_APROBO + " · Ana Pérez " + frase;
  const u = escritoEn(s, "orders", "PATCH")[0]?.cuerpo, tl = escritoEn(s, "order_timeline")[0]?.cuerpo, com = escritoEn(s, "order_comments")[0]?.cuerpo;
  ok(id, u?.stage === "ctp" && Date.parse(u?.proof_approved) >= t0 - 60000 && tl?.action === dice + A_CTP && tl?.by_user === "preprensa" && tl?.to_stage === "ctp" && com?.text === dice && com?.by_user === "sistema",
    `${JSON.stringify(u)} · «${tl?.action}» por ${tl?.by_user} · comentario «${com?.text}» de ${com?.by_user}`);
});
await caso("ses-404-reimpresion-de-una-anterior-del-cliente", async ({ p, s }) => {
  s.filas = conAnteriores("P-1400"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1400");
  await autorizar(p, dlg);
  await ventanaAut(p).getByRole("radio", { name: COMO.reimpresion }).check(); await p.waitForTimeout(300);
  const ofrece = await opcionesDe(p).catch(() => []);
  await responder(p, { como: "reimpresion", de: "P-1301" });
  await pasar(p);
  await esperarQue(() => escritoEn(s, "order_timeline").length > 0, 6000); await p.waitForTimeout(300);
  const u = escritoEn(s, "orders", "PATCH")[0]?.cuerpo, tl = escritoEn(s, "order_timeline")[0]?.cuerpo, com = escritoEn(s, "order_comments")[0]?.cuerpo;
  // del mismo cliente, antes que ella y sin cancelar; primero las del mismo producto
  ok("ses-404-reimpresion-de-una-anterior-del-cliente", ofrece.length === 2 && /^P-1301 /.test(ofrece[0]) && /Formatos/.test(ofrece[0]) && /^P-1302 /.test(ofrece[1]) && u?.stage === "ctp" && !!u?.proof_approved && tl?.action === LINEA_REIMP + "P-1301" + A_CTP && com?.text === LINEA_REIMP + "P-1301",
    `ofrece ${JSON.stringify(ofrece)} · ${JSON.stringify(u)} · «${tl?.action}» · «${com?.text}»`);
});
await caso("ses-405-reimpresion-escribiendo-el-numero", async ({ p, s }) => {
  s.filas = conAnteriores("P-1400"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1400");
  await autorizar(p, dlg);
  await responder(p, { como: "reimpresion", otra: " p-1302 " });
  await pasar(p);
  await esperarQue(() => escritoEn(s, "order_timeline").length > 0, 6000);
  const tl = escritoEn(s, "order_timeline")[0]?.cuerpo;
  ok("ses-405-reimpresion-escribiendo-el-numero", tl?.action === LINEA_REIMP + "P-1302" + A_CTP, `«${tl?.action}»`);
});
await caso("ses-406-una-que-no-existe-o-ella-misma-no-deja", async ({ p, s }) => {
  s.filas = conAnteriores("P-1400"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1400");
  await autorizar(p, dlg);
  await responder(p, { como: "reimpresion", otra: "P-9999" });
  const a = await leerTexto(ventanaAut(p)), da = await pasarApagado(p);
  await ventanaAut(p).getByLabel(/Otra orden/).fill("P-1400"); await p.waitForTimeout(250);
  const b = await leerTexto(ventanaAut(p)), db = await pasarApagado(p);
  ok("ses-406-una-que-no-existe-o-ella-misma-no-deja", /No encuentro P-9999/.test(a) && da && /Es esta misma orden/.test(b) && db && escritoEn(s, "orders", "PATCH").length === 0,
    `«${(a.match(/No encuentro.{0,40}/) || ["(no lo dice)"])[0]}» ${da ? "apagado" : "PRENDIDO"} · «${(b.match(/misma orden.{0,30}/) || ["(no lo dice)"])[0]}» ${db ? "apagado" : "PRENDIDO"}`);
});
for (const [id, num, dice] of [["ses-407-de-otro-cliente-avisa-y-deja", "P-1303", /P-1303 es de otro cliente: IMPRESOS DEL BAJÍO/], ["ses-408-una-cancelada-avisa-y-deja", "P-1304", /P-1304 se canceló/]]) await caso(id, async ({ p, s }) => {
  s.filas = conAnteriores("P-1400"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1400");
  await autorizar(p, dlg);
  await responder(p, { como: "reimpresion", otra: num });
  const t = await leerTexto(ventanaAut(p)), apagado = await pasarApagado(p);
  if (!apagado) await pasar(p);
  await esperarQue(() => escritoEn(s, "order_timeline").length > 0, 6000);
  const tl = escritoEn(s, "order_timeline")[0]?.cuerpo;
  ok(id, dice.test(t) && !apagado && tl?.action === LINEA_REIMP + num + A_CTP, `«${(t.match(new RegExp(num + ".{0,50}")) || ["(no avisa)"])[0]}» · ${apagado ? "apagado" : "prendido"} · «${tl?.action}»`);
});
await caso("ses-409-sin-ordenes-anteriores-lo-dice", async ({ p, s }) => {
  s.filas = enDiseno("P-1400"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1400");
  await autorizar(p, dlg);
  await ventanaAut(p).getByRole("radio", { name: COMO.reimpresion }).check(); await p.waitForTimeout(300);
  const t = await leerTexto(ventanaAut(p)), campo = await ventanaAut(p).getByLabel(/Otra orden/).count();
  ok("ses-409-sin-ordenes-anteriores-lo-dice", /No hay órdenes anteriores de este cliente/.test(t) && campo === 1, `«${t.slice(0, 220)}» · campo ${campo}`);
});
await caso("ses-410-mil-anteriores-ofrece-cinco-y-cabe", async ({ p, s }) => {
  const mil = Array.from({ length: 1000 }, (_, i) => ordenK("P-" + (2000 + i), { stage: "delivered", delivered_at: haceH(50 + i), created_at: haceH(60 + i), product_type: i % 3 ? "Volantes" : "Formatos", invoice_folio: "F-" + (5000 + i) }));
  s.filas = conAnteriores("P-1400", mil); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1400");
  await autorizar(p, dlg);
  const t0 = Date.now();
  await ventanaAut(p).getByRole("radio", { name: COMO.reimpresion }).check();
  const ofrece = await opcionesDe(p).catch(() => []), ms = Date.now() - t0, caja = await ventanaAut(p).boundingBox();
  // las del mismo producto (Formatos: P-2000, P-2003, P-2006…), de la más nueva a la más vieja
  ok("ses-410-mil-anteriores-ofrece-cinco-y-cabe", ofrece.length === 5 && ["P-2000", "P-2003", "P-2006", "P-2009", "P-2012"].every((n, i) => ofrece[i]?.startsWith(n + " ")) && ms < 2500 && !!caja && caja.y >= 0 && caja.y + caja.height <= 768,
    `${ms} ms · ${JSON.stringify(ofrece.map(x => x.slice(0, 26)))} · caja ${JSON.stringify(caja)}`);
});
await caso("ses-411-sin-respuesta-completa-no-deja-pasar", async ({ p, s }) => {
  s.filas = enDiseno("P-1400"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1400");
  await autorizar(p, dlg);
  const v = ventanaAut(p), r = [];
  r.push(await pasarApagado(p));                                                     // nada elegido
  await v.getByRole("radio", { name: COMO.aprobo }).check(); await p.waitForTimeout(150); r.push(await pasarApagado(p));   // sin quién
  await v.getByLabel(/Quién del cliente/).fill("   "); await p.waitForTimeout(150); r.push(await pasarApagado(p));      // sólo espacios
  await v.getByLabel(/Quién del cliente/).fill("A"); await p.waitForTimeout(150); r.push(await pasarApagado(p));        // una letra
  await v.getByLabel(/Quién del cliente/).fill("Ana"); await p.waitForTimeout(150); r.push(await pasarApagado(p));      // sin por dónde
  const falta = await leerTexto(v);
  await v.getByRole("radio", { name: /^WhatsApp$/ }).check(); await p.waitForTimeout(150);
  // v10.84.203 — completa también es decir la evidencia: sin ella sigue apagado; con «La subo después», prendido (con la app de antes no hay casilla)
  { const c = v.getByRole("checkbox", { name: /La subo después/ }); if (await c.count()) { r.push(await pasarApagado(p)); await c.check(); await p.waitForTimeout(150); } }
  r.push(!(await pasarApagado(p)));   // completa: prendido
  ok("ses-411-sin-respuesta-completa-no-deja-pasar", r.every(Boolean) && /Falta.{0,30}por dónde/i.test(falta) && escritoEn(s, "orders", "PATCH").length === 0, `${r.join()} · «${(falta.match(/Falta.{0,60}/) || ["(no dice qué falta)"])[0]}»`);
});
await caso("ses-412-esc-con-algo-escrito-pregunta", async ({ p, s }) => {
  s.filas = enDiseno("P-1400"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1400");
  await autorizar(p, dlg);
  await responder(p, { como: "aprobo", quien: "Ana Pérez", canal: "WhatsApp" });   // el foco queda en «WhatsApp» (una casilla: Esc ahí sí cuenta)
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  const pregunta = await ventanaAut(p).getByRole("alert").count(), sigue = await ventanaAut(p).count();
  await ventanaAut(p).getByRole("button", { name: /Seguir aquí/ }).click(); await p.waitForTimeout(200);
  const nombre = await ventanaAut(p).getByLabel(/Quién del cliente/).inputValue();
  await ventanaAut(p).getByRole("radio", { name: /^WhatsApp$/ }).focus(); await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  await ventanaAut(p).getByRole("button", { name: /Salir sin registrar/ }).click(); await p.waitForTimeout(400);
  const cerro = (await ventanaAut(p).count()) === 0, detalle = await dlg.count();
  const n = s.peticiones.filter(x => x.m !== "GET" && x.m !== "HEAD" && /orders|order_timeline|order_comments/.test(x.ruta) && !/rpc/.test(x.ruta)).length;
  ok("ses-412-esc-con-algo-escrito-pregunta", pregunta === 1 && sigue === 1 && nombre === "Ana Pérez" && cerro && detalle >= 1 && n === 0, `pregunta ${pregunta} · sigue ${sigue} · «${nombre}» · cerró ${cerro} · detalle ${detalle} · escrituras ${n}`);
});
await caso("ses-413-clic-fuera-con-algo-escrito-pregunta", async ({ p, s }) => {
  s.filas = enDiseno("P-1400"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1400");
  await autorizar(p, dlg);
  await p.waitForTimeout(400);   // (el escudo contra el doble clic dura 600 ms desde «Directo a CTP»: un clic antes no llega, a propósito)
  await p.mouse.click(8, 8); await p.waitForTimeout(300);   // sin nada elegido: se cierra
  const vacia = (await ventanaAut(p).count()) === 0;
  await autorizar(p, dlg);
  await responder(p, { como: "reimpresion", otra: "P-1301" });
  await p.mouse.click(8, 8); await p.waitForTimeout(300);
  const pregunta = await ventanaAut(p).getByRole("alert").count();
  await ventanaAut(p).getByRole("button", { name: /Salir sin registrar/ }).click(); await p.waitForTimeout(400);
  const cerro = (await ventanaAut(p).count()) === 0, n = escritoEn(s, "orders", "PATCH").length + escritoEn(s, "order_timeline").length;
  ok("ses-413-clic-fuera-con-algo-escrito-pregunta", vacia && pregunta === 1 && cerro && n === 0, `sin nada se cerró ${vacia} · pregunta ${pregunta} · cerró ${cerro} · escrituras ${n}`);
});
for (const [id, primero, despues, debe] of [["ses-414a-de-reimpresion-a-aprobo-no-arrastra", { como: "reimpresion", otra: "P-1301" }, { como: "aprobo", quien: "Ana Pérez", canal: "WhatsApp" }, LINEA_APROBO + " · Ana Pérez por WhatsApp" + A_CTP],
  ["ses-414b-de-aprobo-a-reimpresion-no-arrastra", { como: "aprobo", quien: "Ana Pérez", canal: "WhatsApp" }, { como: "reimpresion", otra: "P-1301" }, LINEA_REIMP + "P-1301" + A_CTP]]) await caso(id, async ({ p, s }) => {
  s.filas = conAnteriores("P-1400"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1400");
  await autorizar(p, dlg);
  await responder(p, primero); await responder(p, despues);
  await pasar(p);
  await esperarQue(() => escritoEn(s, "order_timeline").length > 0, 6000); await p.waitForTimeout(300);
  const tl = escritoEn(s, "order_timeline")[0]?.cuerpo, com = escritoEn(s, "order_comments")[0]?.cuerpo;
  ok(id, tl?.action === debe && com?.text === debe.replace(A_CTP, ""), `«${tl?.action}» · «${com?.text}»`);
});
await caso("ses-415-lo-guardado-se-ve-en-la-ficha-y-en-el-detalle", async ({ p, s }) => {
  const enCtp = (pn, accion) => ({ o: ordenK(pn, { stage: "ctp", created_at: haceH(30), validated_by_production: true, validated_by_preprensa: true, proof_approved: haceH(2) }), t: [EV187(pn, 30, "draft", "secretaria", "📋 Orden creada"), EV187(pn, 2, "ctp", "preprensa", accion)] });
  const c = [enCtp("P-1410", LINEA_APROBO + " · Ana Pérez por WhatsApp" + A_CTP), enCtp("P-1411", LINEA_SIN + " · Lic. Ramírez por correo" + A_CTP), enCtp("P-1412", LINEA_REIMP + "P-1301" + A_CTP)];
  s.filas = { orders: c.map(x => x.o), order_timeline: c.flatMap(x => x.t) };
  await aTodas(p, s, "marcelo");
  const f = [await fichaConEtiquetas(p, "P-1410"), await fichaConEtiquetas(p, "P-1411"), await fichaConEtiquetas(p, "P-1412")];
  const palabra = (t, w) => new RegExp("(^|\\s)" + w + "(\\s|$)").test(t);
  const det = [];
  for (const pn of ["P-1410", "P-1411", "P-1412"]) { const fi = fichaDe(p, pn); await fi.focus(); await p.keyboard.press("Enter"); const d = p.getByRole("dialog").first(); await d.waitFor({ timeout: 8000 }); await p.waitForTimeout(400); det.push((await leerTexto(d)).match(/Cliente autorizó.{0,90}/i)?.[0] || "(sin el renglón)"); await p.keyboard.press("Escape"); await p.waitForTimeout(400); }
  ok("ses-415-lo-guardado-se-ve-en-la-ficha-y-en-el-detalle", palabra(f[0], "Aprobó") && !palabra(f[0], "Prueba") && palabra(f[1], "Autorizó") && palabra(f[2], "Reimpresión")
    && /Aprobó la prueba · Ana Pérez por WhatsApp · .+ · Noemí/.test(det[0]) && /Sin ver prueba · Lic\. Ramírez por correo · .+ · Noemí/.test(det[1]) && /Reimpresión sin cambios de P-1301 · .+ · Noemí/.test(det[2]),
    `fichas ${f.map(x => x.slice(0, 90)).join(" | ")} · detalles ${det.join(" | ")}`);
});
await caso("ses-416-quien-con-datos-raros-se-guarda-limpio", async ({ p, s }) => {
  s.filas = enDiseno("P-1400"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1400");
  await autorizar(p, dlg);
  await responder(p, { como: "aprobo", quien: "  María-José Ñúñez · → 🎉 عربي <b>x</b>\tsegunda  ", canal: "WhatsApp" });
  await pasar(p);
  await esperarQue(() => escritoEn(s, "order_timeline").length > 0, 6000); await p.waitForTimeout(500);
  const tl = escritoEn(s, "order_timeline")[0]?.cuerpo?.action || "", t = await leerTexto(dlg);
  const negritas = await p.evaluate(() => [...document.querySelectorAll('[role="dialog"] b')].some(b => b.textContent === "x"));
  // sin «·» ni «→» dentro del nombre (el renglón se lee por ellos), sin tabuladores ni espacios de más
  ok("ses-416-quien-con-datos-raros-se-guarda-limpio", tl === LINEA_APROBO + " · María-José Ñúñez 🎉 عربي <b>x</b> segunda por WhatsApp" + A_CTP && /María-José Ñúñez 🎉 عربي <b>x<\/b> segunda por WhatsApp/.test(t) && !negritas, `«${tl}» · negritas ${negritas}`);
});
await caso("ses-417-un-nombre-larguisimo-se-corta-a-60", async ({ p, s }) => {
  s.filas = enDiseno("P-1400"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1400");
  await autorizar(p, dlg);
  await responder(p, { como: "sin", quien: "Benachrichtigungseinstellungen".repeat(4), canal: "Correo" });
  await pasar(p);
  await esperarQue(() => escritoEn(s, "order_timeline").length > 0, 6000); await p.waitForTimeout(500);
  const tl = escritoEn(s, "order_timeline")[0]?.cuerpo?.action || "", nombre = (tl.match(/^✅ Cliente autorizó sin ver prueba · (.+) por correo · /) || [])[1] || "";
  const r = await p.evaluate(() => ({ ancho: document.documentElement.scrollWidth, ventana: innerWidth, sale: [...document.querySelectorAll('[role="dialog"]')].some(d => d.scrollWidth > d.clientWidth + 1) }));
  ok("ses-417-un-nombre-larguisimo-se-corta-a-60", nombre.length > 0 && nombre.length <= 60 && r.ancho <= r.ventana && !r.sale, `${nombre.length} letras · ${JSON.stringify(r)}`);
});
for (const [id, vp] of [["ses-418a-a-1366", { width: 1366, height: 768 }], ["ses-418b-a-1920", { width: 1920, height: 1080 }]]) await caso(id + "-la-pregunta-cabe-con-lo-mas-largo", async ({ p, s }) => {
  const ocho = Array.from({ length: 8 }, (_, i) => ordenK("P-" + (1310 + i), { stage: "delivered", delivered_at: haceH(200 + i), created_at: haceH(210 + i), product_type: "Formatos de salida con folio consecutivo y copia al carbón", invoice_folio: "F-" + (1310 + i) }));
  s.filas = conAnteriores("P-1400", [...ANTERIORES(), ...ocho]); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1400");
  await autorizar(p, dlg);
  await responder(p, { como: "reimpresion", otra: "P-1303" });   // con la lista y el aviso de otro cliente: lo más alto que se pone
  const caja = await ventanaAut(p).boundingBox();
  const r = await ventanaAut(p).evaluate(d => { const b = [...d.querySelectorAll("button")].find(x => /^Registrar y pasar/.test(x.textContent.trim())); if (!b) return null; const x = b.getBoundingClientRect(), e = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2); return { seVe: !!e && (e === b || b.contains(e)), deLado: d.scrollWidth > d.clientWidth + 1 }; });
  ok(id + "-la-pregunta-cabe-con-lo-mas-largo", !!caja && caja.x >= 0 && caja.y >= 0 && caja.x + caja.width <= vp.width && caja.y + caja.height <= vp.height && !!r && r.seVe && !r.deLado, JSON.stringify({ caja, ...r }));
}, { viewport: vp });
await caso("ses-419-direccion-desde-la-ficha-sin-ctp", async ({ p, s }) => {
  s.filas = enDiseno("P-1400"); s.ordenesSeMueven = true;
  await aTodas(p, s, "marcelo");
  await autorizar(p, fichaDe(p, "P-1400"), "Sin CTP, Lista");
  await responder(p, { como: "sin", quien: "Ana", canal: "Correo" });   // v10.84.203 — era «Teléfono»: ya no se ofrece (ses-605)
  await pasar(p);
  await esperarQue(() => escritoEn(s, "order_timeline").length > 0, 6000);
  const u = escritoEn(s, "orders", "PATCH")[0]?.cuerpo, tl = escritoEn(s, "order_timeline")[0]?.cuerpo;
  ok("ses-419-direccion-desde-la-ficha-sin-ctp", u?.stage === "ready" && !!u?.proof_approved && tl?.action === LINEA_SIN + " · Ana por correo" + A_LISTA && tl?.by_user === "admin", `${JSON.stringify(u)} · «${tl?.action}» por ${tl?.by_user}`);
});
// ── v10.84.193, vuelta 2: por donde no se diseñó (escritas después del código: cada una con su sabotaje) ──
await caso("ses-420-el-numero-escrito-de-varias-formas", async ({ p, s }) => {
  s.filas = conAnteriores("P-1400"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1400");
  await autorizar(p, dlg);
  await ventanaAut(p).getByRole("radio", { name: COMO.reimpresion }).check();
  const campo = ventanaAut(p).getByLabel(/Otra orden/), r = {};
  for (const x of ["p1302", "1302", " P - 1302 ", "P--1302", "P-13O2"]) { await campo.fill(x); await p.waitForTimeout(150); r[x] = { apagado: await pasarApagado(p), dice: ((await leerTexto(ventanaAut(p))).match(/Escribe el número[^.]*\.|No encuentro[^.]*\./) || [""])[0] }; }
  // sin guion, sólo el número o con espacios: es P-1302; con dos guiones o una O en vez de cero: que lo escriba bien
  ok("ses-420-el-numero-escrito-de-varias-formas", !r["p1302"].apagado && !r["1302"].apagado && !r[" P - 1302 "].apagado && r["P--1302"].apagado && /Escribe el número/.test(r["P--1302"].dice) && r["P-13O2"].apagado && /Escribe el número/.test(r["P-13O2"].dice), JSON.stringify(r));
});
await caso("ses-421-sin-ficha-del-cliente-busca-por-el-nombre", async ({ p, s }) => {
  const f = enDiseno("P-1400", { client_id: null, client: "VOGLIA DE MEXICO", client_company: "VOGLIA DE MEXICO" });
  s.filas = { ...f, orders: [...f.orders,
    ordenK("P-1320", { client_id: null, stage: "delivered", delivered_at: haceH(300), created_at: haceH(310), client: "voglia de mexico ", client_company: "voglia de mexico ", invoice_folio: "F-1320" }),
    ordenK("P-1321", { client_id: null, stage: "delivered", delivered_at: haceH(200), created_at: haceH(210), client: "OTRA EMPRESA", client_company: "OTRA EMPRESA", invoice_folio: "F-1321" })] };
  s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1400");
  await autorizar(p, dlg);
  await ventanaAut(p).getByRole("radio", { name: COMO.reimpresion }).check(); await p.waitForTimeout(250);
  const ofrece = await opcionesDe(p).catch(() => []);
  // sin ficha, el mismo nombre (sin importar mayúsculas ni espacios) es el mismo cliente; otro nombre sin ficha, no
  ok("ses-421-sin-ficha-del-cliente-busca-por-el-nombre", ofrece.length === 1 && /^P-1320 /.test(ofrece[0]), JSON.stringify(ofrece));
});
await caso("ses-422-doble-clic-en-directo-a-ctp-una-sola-pregunta", async ({ p, s }) => {
  s.filas = enDiseno("P-1400"); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1400");
  await dlg.getByRole("button", { name: "Directo a CTP", exact: true }).dblclick(); await p.waitForTimeout(900);
  // el segundo clic no cierra la pregunta que abrió el primero (caería en su fondo) ni mueve nada
  const n = await ventanaAut(p).count(), u = escritoEn(s, "orders", "PATCH").length;
  ok("ses-422-doble-clic-en-directo-a-ctp-una-sola-pregunta", n === 1 && u === 0, `${n} preguntas · ${u} PATCH`);
});
await caso("ses-424-datos-raros-en-la-lista-y-el-aviso-no-se-salen", async ({ p, s }) => {
  const largo = "Benachrichtigungseinstellungen".repeat(6);   // 180 letras sin un espacio (catálogo de break-ui)
  const raras = [ordenK("P-1330", { stage: "delivered", delivered_at: haceH(300), created_at: haceH(310), product_type: "عربي 🎉 " + "Etiquetasautoadheribles".repeat(4), invoice_folio: "F-1330" }),
    ordenK("P-1331", { stage: "delivered", delivered_at: haceH(200), created_at: haceH(210), client: largo, client_company: largo, client_id: "c9", invoice_folio: "F-1331" })];
  s.filas = conAnteriores("P-1400", raras); s.ordenesSeMueven = true;
  const dlg = await abrirOrden(p, s, "P-1400");
  await autorizar(p, dlg);
  await responder(p, { como: "reimpresion", otra: "P-1331" });   // el aviso de otro cliente con su nombre larguísimo, y la lista con el producto raro
  // (sabotaje: sin el corte del aviso NO caía) el texto que se sale no es un elemento: se mide el desborde de cada uno (scrollWidth), no sus cajas
  const r = await ventanaAut(p).evaluate(d => { const sale = [...d.querySelectorAll("*")].filter(x => !/^(INPUT|TEXTAREA|SELECT)$/.test(x.tagName) && x.scrollWidth > x.clientWidth + 2).map(x => x.tagName + ":" + (x.textContent || "").slice(0, 24) + " " + x.scrollWidth + ">" + x.clientWidth); return { deLado: d.scrollWidth > d.clientWidth + 1, sale: sale.slice(0, 4) }; });
  const t = await leerTexto(ventanaAut(p));
  ok("ses-424-datos-raros-en-la-lista-y-el-aviso-no-se-salen", !r.deLado && r.sale.length === 0 && /es de otro cliente/.test(t) && /P-1330 /.test(t), JSON.stringify(r));
});

// ════════════════════════ v10.84.194: «No conformidades» (ISO 9001 8.7 y 10.2, Marcelo 27-nov) ════════════════════════
// Lo que debería vivir quien la atiende: abrir la lista y que la base agregue lo nuevo; ver qué está abierto; decir si es no conformidad (o por qué no), la causa, qué se
//   hizo y si funcionó, sin pisar lo que otro guardó; anotar una queja de WhatsApp. Sin lectura no dice «no hay» (regla 12). La tabla, simulada (s.filas y s.contesta).
const NCF = (folio, x = {}) => ({ id: "nc-" + folio, folio, origen: "regreso", clave: "regreso:" + folio, order_id: "OP-P-1400", ocurrio_en: haceH(20), que_paso: "P-1400: ↩️ Regresada de 💿 CTP → 🎨 Diseño · Razón: ERROR DE DISEÑO", cliente: "LIC. ORLANDO CASAS", canal: null, es_no_conformidad: null, por_que_no: null, causa: null, que_se_hizo: null, funciono: null, historial: [], creada_en: haceH(20), creada_por: "sistema", cambiada_en: null, cambiada_por: null, ...x });
const TRES_NC = () => [NCF("NC-0001"), NCF("NC-0002", { origen: "queja", clave: null, que_paso: "El rojo salió naranja", canal: "whatsapp", es_no_conformidad: true, causa: "Perfil RGB", que_se_hizo: "Se reimprimió", funciono: true, creada_por: "secretaria" }), NCF("NC-0003", { es_no_conformidad: false, por_que_no: "Ya había placas" })];
const conNC = (filas = TRES_NC()) => ({ orders: [ordenK("P-1400", { stage: "ctp", created_at: haceH(30), validated_by_production: true, validated_by_preprensa: true })], order_timeline: [], no_conformidades: filas });
const aNC = async (p, s, quien = "noemi") => { await abrirYEntrar(p, s, quien); await esperarMenu(p, /^No conformidades$/); await despertar(p); await p.locator('button[title="No conformidades"]').first().click(); await p.waitForTimeout(900); };
const ventanaNC = (p, folio) => p.getByRole("dialog", { name: new RegExp("^" + folio) });
const abrirNC = async (p, folio) => { await p.getByRole("button", { name: new RegExp("^" + folio) }).first().click(); await ventanaNC(p, folio).waitFor({ timeout: 6000 }); await p.waitForTimeout(300); };
const guardarApagado = (p, folio) => ventanaNC(p, folio).getByRole("button", { name: "Guardar", exact: true }).isDisabled();
const ventanaAnotar = p => p.getByRole("dialog", { name: "Anotar una no conformidad" });
const devuelveLoGuardado = s => { s.contesta.no_conformidades = (m, cuerpo, url) => { if (m === "POST") return [{ ...NCF("NC-0004"), id: "nc-nueva", clave: null, ...cuerpo, folio: "NC-0004", creada_por: "preprensa", es_no_conformidad: true }]; const id = (url.searchParams.get("id") || "").replace(/^eq\./, ""); const f = (s.filas.no_conformidades || []).find(x => x.id === id); return f ? [{ ...f, ...cuerpo, cambiada_en: new Date().toISOString(), cambiada_por: "preprensa" }] : []; }; };
// (vuelta 1, de la prueba) la bodega (Almacén) ni entra a PrintFlow («Esa cuenta no tiene acceso»): no hay a quién no enseñársela; y el menú se lee cuando ya está
for (const [quien, ve] of [["noemi", true], ["marcelo", true], ["karla", true], ["lupita", true], ["gerardo", true], ["german", true], ["genaro", true]]) await caso(`ses-430-${quien}-${ve ? "ve" : "no-ve"}-no-conformidades`, async ({ p, s }) => {
  s.filas = conNC();
  await abrirYEntrar(p, s, quien); await esperarMenu(p, /^Todas$/); await despertar(p);
  // (vuelta 1, de la prueba) entradasDelMenu sólo da Pendientes, Folios y Tablero (es de la cola de Karla): aquí, todos los títulos del menú
  const menu = await p.evaluate(() => [...document.querySelectorAll("button[title]")].map(b => b.title));
  ok(`ses-430-${quien}-${ve ? "ve" : "no-ve"}-no-conformidades`, menu.includes("No conformidades") === ve, menu.join(" | "));
});
await caso("ses-431-al-abrir-pide-lo-nuevo-y-ensena-lo-abierto", async ({ p, s }) => {
  s.filas = conNC(); s.rpcRespuestas.nc_detectar = 0;
  await aNC(p, s);
  const pidio = s.peticiones.filter(x => /rpc\/nc_detectar|\/rest\/v1\/no_conformidades/.test(x.ruta)).map(x => x.m + " " + x.ruta.replace("/rest/v1/", ""));
  const t = await texto(p), tabs = await p.getByRole("tab").evaluateAll(l => l.map(b => b.textContent.trim()));
  ok("ses-431-al-abrir-pide-lo-nuevo-y-ensena-lo-abierto", pidio[0] === "POST rpc/nc_detectar" && pidio.includes("GET no_conformidades") && tabs.join() === "Abiertas (1),Cerradas (1),No eran (1),Todas (3)" && /NC-0001/.test(t) && !/NC-0002/.test(t) && /Por revisar/.test(t),
    `${pidio.join(", ")} · ${tabs.join(", ")}`);
});
await caso("ses-432-sin-lectura-no-dice-que-no-hay", async ({ p, s }) => {
  s.filas = { ...conNC(), no_conformidades: "falla" };
  await aNC(p, s);
  // (vuelta 1, de la prueba) con 503 la librería reintenta la lectura 3 veces (1, 2 y 4 s) antes de avisar: se espera el aviso, no 900 ms
  await p.getByText(/No se pudieron leer las no conformidades/).first().waitFor({ timeout: 12000 }).catch(() => {});
  const t = await texto(p), reintentar = await p.getByRole("button", { name: "Reintentar" }).count();
  ok("ses-432-sin-lectura-no-dice-que-no-hay", /No se pudieron leer las no conformidades/.test(t) && reintentar >= 1 && !/No hay no conformidades/.test(t) && !/Abiertas \(0\)/.test(t), `«${(t.match(/No se pudieron.{0,80}/) || [t.slice(0, 120)])[0]}» · reintentar ${reintentar}`);
});
await caso("ses-433-si-la-deteccion-falla-lo-dice-y-ensena-lo-registrado", async ({ p, s }) => {
  s.filas = conNC(); s.rpcFalla = "nc_detectar";
  await aNC(p, s);
  const t = await texto(p);
  ok("ses-433-si-la-deteccion-falla-lo-dice-y-ensena-lo-registrado", /No se pudo revisar si hay nuevas/.test(t) && /NC-0001/.test(t), (t.match(/No se pudo revisar.{0,80}/) || [t.slice(0, 120)])[0]);
});
await caso("ses-434-atenderla-guarda-solo-lo-que-cambio", async ({ p, s }) => {
  s.filas = conNC(); devuelveLoGuardado(s);
  await aNC(p, s);
  await abrirNC(p, "NC-0001");
  const v = ventanaNC(p, "NC-0001");
  await v.getByRole("radio", { name: /^Sí, salió mal/ }).check();
  await v.getByLabel("Causa", { exact: true }).fill("El archivo venía en RGB");
  await v.getByLabel("Qué se hizo", { exact: true }).fill("Se corrigió el perfil");
  await v.getByRole("button", { name: "Guardar", exact: true }).click();
  await esperarQue(() => escritoEn(s, "no_conformidades", "PATCH").length > 0, 6000); await p.waitForTimeout(500);
  const u = escritoEn(s, "no_conformidades", "PATCH")[0], t = await texto(p);
  ok("ses-434-atenderla-guarda-solo-lo-que-cambio", JSON.stringify(u?.cuerpo) === JSON.stringify({ es_no_conformidad: true, causa: "El archivo venía en RGB", que_se_hizo: "Se corrigió el perfil" }) && /id=eq\.nc-NC-0001/.test(u?.qs) && /cambiada_en=is\.null/.test(u?.qs) && /Quedó NC-0001/.test(t) && (await ventanaNC(p, "NC-0001").count()) === 0,
    `${JSON.stringify(u?.cuerpo)} ${u?.qs} · «${(t.match(/Quedó NC.{0,40}/) || [""])[0]}»`);
});
await caso("ses-435-no-era-pide-su-porque", async ({ p, s }) => {
  s.filas = conNC(); devuelveLoGuardado(s);
  await aNC(p, s);
  await abrirNC(p, "NC-0001");
  const v = ventanaNC(p, "NC-0001");
  await v.getByRole("radio", { name: /^No era/ }).check(); await p.waitForTimeout(150);
  const antes = await guardarApagado(p, "NC-0001"), falta = await leerTexto(v);
  await v.getByLabel(/Por qué no es no conformidad/).fill("Ya había placas del trabajo anterior"); await p.waitForTimeout(150);
  const despues = await guardarApagado(p, "NC-0001");
  await v.getByRole("button", { name: "Guardar", exact: true }).click();
  await esperarQue(() => escritoEn(s, "no_conformidades", "PATCH").length > 0, 6000);
  const u = escritoEn(s, "no_conformidades", "PATCH")[0]?.cuerpo;
  ok("ses-435-no-era-pide-su-porque", antes && /Falta: el porqué/.test(falta) && !despues && JSON.stringify(u) === JSON.stringify({ es_no_conformidad: false, por_que_no: "Ya había placas del trabajo anterior" }), `${antes},${despues} · ${JSON.stringify(u)}`);
});
await caso("ses-436-funciono-sin-decir-que-se-hizo-no-deja", async ({ p, s }) => {
  s.filas = conNC([NCF("NC-0001", { es_no_conformidad: true, causa: "Perfil RGB" })]); devuelveLoGuardado(s);
  await aNC(p, s);
  await abrirNC(p, "NC-0001");
  const v = ventanaNC(p, "NC-0001");
  await v.getByRole("radio", { name: /^Sí$/ }).check(); await p.waitForTimeout(150);
  const apagado = await guardarApagado(p, "NC-0001"), t = await leerTexto(v);
  ok("ses-436-funciono-sin-decir-que-se-hizo-no-deja", apagado && /Falta: qué se hizo/.test(t) && escritoEn(s, "no_conformidades", "PATCH").length === 0, `${apagado} · «${(t.match(/Falta.{0,60}/) || [""])[0]}»`);
});
await caso("ses-437-si-otro-la-cambio-no-pisa", async ({ p, s }) => {
  s.filas = conNC(); s.contesta.no_conformidades = () => [];   // el UPDATE con su condición no encuentra la fila: alguien más guardó
  await aNC(p, s);
  await abrirNC(p, "NC-0001");
  const v = ventanaNC(p, "NC-0001");
  await v.getByRole("radio", { name: /^Sí, salió mal/ }).check();
  await v.getByLabel("Causa", { exact: true }).fill("Otra causa");
  const lecturas0 = s.peticiones.filter(x => x.m === "GET" && /\/no_conformidades$/.test(x.ruta)).length;
  await v.getByRole("button", { name: "Guardar", exact: true }).click(); await p.waitForTimeout(1200);
  const t = await leerTexto(v).catch(() => ""), lecturas1 = s.peticiones.filter(x => x.m === "GET" && /\/no_conformidades$/.test(x.ruta)).length;
  ok("ses-437-si-otro-la-cambio-no-pisa", /Alguien más la cambió/.test(t) && (await ventanaNC(p, "NC-0001").count()) === 1 && lecturas1 > lecturas0, `«${(t.match(/Alguien más.{0,60}/) || [t.slice(0, 80)])[0]}» · lecturas ${lecturas0}→${lecturas1}`);
});
await caso("ses-438-anotar-una-queja-de-whatsapp", async ({ p, s }) => {
  s.filas = conNC(); devuelveLoGuardado(s);
  await aNC(p, s, "lupita");
  await p.getByRole("button", { name: /Anotar una queja/ }).click(); await ventanaAnotar(p).waitFor({ timeout: 6000 });
  const v = ventanaAnotar(p);
  await v.getByLabel(/De qué orden/).fill("p-1400"); await p.waitForTimeout(150);
  const sugerido = await v.getByLabel("Cliente", { exact: true }).getAttribute("placeholder");
  await v.getByRole("radio", { name: /^WhatsApp$/ }).check();
  await v.getByLabel(/Qué pasó/).fill("El rojo salió naranja");
  await v.getByRole("button", { name: "Anotar", exact: true }).click();
  await esperarQue(() => escritoEn(s, "no_conformidades").length > 0, 6000); await p.waitForTimeout(500);
  const c = escritoEn(s, "no_conformidades")[0]?.cuerpo, t = await texto(p);
  ok("ses-438-anotar-una-queja-de-whatsapp", sugerido === "LIC. ORLANDO CASAS" && JSON.stringify(c) === JSON.stringify({ origen: "queja", que_paso: "El rojo salió naranja", cliente: "LIC. ORLANDO CASAS", canal: "whatsapp", order_id: "OP-P-1400" }) && /Quedó anotada NC-0004/.test(t) && /NC-0004/.test(t),
    `«${sugerido}» · ${JSON.stringify(c)}`);
});
await caso("ses-439-anotar-lo-que-falta-no-deja", async ({ p, s }) => {
  s.filas = conNC(); devuelveLoGuardado(s);
  await aNC(p, s, "karla");
  await p.getByRole("button", { name: /Anotar una queja/ }).click(); await ventanaAnotar(p).waitFor({ timeout: 6000 });
  const v = ventanaAnotar(p), apagado = () => v.getByRole("button", { name: "Anotar", exact: true }).isDisabled();
  await v.getByLabel(/Qué pasó/).fill("Llegó incompleto"); await p.waitForTimeout(150);
  const sinCanal = await apagado();
  await v.getByLabel(/De qué orden/).fill("P-9999"); await p.waitForTimeout(150);
  const t = await leerTexto(v), conNumeroMalo = await apagado();
  await v.getByLabel(/De qué orden/).fill(""); await v.getByRole("radio", { name: /^Otra/ }).check(); await p.waitForTimeout(150);
  const otraSinCanal = !(await apagado());
  ok("ses-439-anotar-lo-que-falta-no-deja", sinCanal && conNumeroMalo && /No encuentro P-9999/.test(t) && otraSinCanal && escritoEn(s, "no_conformidades").length === 0, `${sinCanal},${conNumeroMalo},${otraSinCanal}`);
});
await caso("ses-440-doble-clic-en-anotar-una-sola-vez", async ({ p, s }) => {
  s.filas = conNC(); devuelveLoGuardado(s);
  await aNC(p, s, "lupita");
  await p.getByRole("button", { name: /Anotar una queja/ }).click(); await ventanaAnotar(p).waitFor({ timeout: 6000 });
  const v = ventanaAnotar(p);
  await v.getByRole("radio", { name: /^Teléfono$/ }).check();
  await v.getByLabel(/Qué pasó/).fill("Faltaron 200 piezas");
  await v.getByRole("button", { name: "Anotar", exact: true }).dblclick(); await p.waitForTimeout(1500);
  ok("ses-440-doble-clic-en-anotar-una-sola-vez", escritoEn(s, "no_conformidades").length === 1, `${escritoEn(s, "no_conformidades").length} POST`);
});
await caso("ses-441-esc-con-algo-escrito-pregunta", async ({ p, s }) => {
  s.filas = conNC(); devuelveLoGuardado(s);
  await aNC(p, s, "lupita");
  await p.getByRole("button", { name: /Anotar una queja/ }).click(); await ventanaAnotar(p).waitFor({ timeout: 6000 });
  const v = ventanaAnotar(p);
  await v.getByLabel(/Qué pasó/).fill("Algo pasó"); await v.getByRole("radio", { name: /^Correo$/ }).check();   // el foco en una casilla: Esc cuenta
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  const pregunta = await v.getByRole("alert").count();
  await v.getByRole("button", { name: "Salir sin anotar" }).click(); await p.waitForTimeout(300);
  ok("ses-441-esc-con-algo-escrito-pregunta", pregunta === 1 && (await ventanaAnotar(p).count()) === 0 && escritoEn(s, "no_conformidades").length === 0, `pregunta ${pregunta}`);
});
await caso("ses-442-german-la-ve-y-no-la-atiende", async ({ p, s }) => {
  s.filas = conNC();
  await aNC(p, s, "german");
  const anotar = await p.getByRole("button", { name: /Anotar una queja/ }).count();
  await abrirNC(p, "NC-0001");
  const v = ventanaNC(p, "NC-0001"), guardar = await v.getByRole("button", { name: "Guardar", exact: true }).count(), t = await leerTexto(v);
  ok("ses-442-german-la-ve-y-no-la-atiende", anotar === 0 && guardar === 0 && /La atienden Dirección/.test(t), `anotar ${anotar} · guardar ${guardar}`);
});
await caso("ses-443-ver-la-orden-abre-su-detalle", async ({ p, s }) => {
  s.filas = conNC();
  await aNC(p, s);
  await abrirNC(p, "NC-0001");
  await ventanaNC(p, "NC-0001").getByRole("button", { name: /^Ver P-1400/ }).click(); await p.waitForTimeout(900);
  const d = await p.getByRole("dialog").first().textContent().catch(() => "");
  ok("ses-443-ver-la-orden-abre-su-detalle", /P-1400/.test(d) && (await ventanaNC(p, "NC-0001").count()) === 0, (d || "").slice(0, 100));
});
await caso("ses-444-datos-raros-no-se-salen", async ({ p, s }) => {
  const raro = "Benachrichtigungseinstellungen".repeat(6) + " 🎉 عربي <script>alert(1)</script>";
  s.filas = conNC([NCF("NC-0001", { que_paso: raro, cliente: raro })]);
  await aNC(p, s);
  const lista = await p.evaluate(() => [...document.querySelectorAll("main *, [role=tablist] ~ div *")].filter(x => x.scrollWidth > x.clientWidth + 2 && !/^(INPUT|TEXTAREA)$/.test(x.tagName) && /NC-0001|Benach/.test(x.textContent || "")).length);
  await abrirNC(p, "NC-0001");
  const r = await ventanaNC(p, "NC-0001").evaluate(d => ({ sale: [...d.querySelectorAll("*")].filter(x => x.scrollWidth > x.clientWidth + 2 && !/^(INPUT|TEXTAREA)$/.test(x.tagName)).length, script: [...document.querySelectorAll("script")].some(x => /alert\(1\)/.test(x.textContent)) }));
  ok("ses-444-datos-raros-no-se-salen", lista === 0 && r.sale === 0 && !r.script, JSON.stringify({ lista, ...r }));
});
for (const [id, vp] of [["ses-445a-a-1366", { width: 1366, height: 768 }], ["ses-445b-a-1920", { width: 1920, height: 1080 }]]) await caso(id + "-atenderla-cabe", async ({ p, s }) => {
  s.filas = conNC([NCF("NC-0001", { historial: Array.from({ length: 12 }, (_, i) => ({ en: haceH(10 - i / 2), por: "admin", cambios: { causa: [null, "Causa número " + i] } })) })]);
  await aNC(p, s);
  await abrirNC(p, "NC-0001");
  const v = ventanaNC(p, "NC-0001");
  await v.getByRole("radio", { name: /^Sí, salió mal/ }).check();
  const caja = await v.boundingBox(), r = await v.evaluate(d => { const b = [...d.querySelectorAll("button")].find(x => x.textContent.trim() === "Guardar"); if (!b) return null; const x = b.getBoundingClientRect(), e = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2); return { seVe: !!e && (e === b || b.contains(e)) }; });
  ok(id + "-atenderla-cabe", !!caja && caja.y >= 0 && caja.y + caja.height <= vp.height && caja.x + caja.width <= vp.width && !!r && r.seVe, JSON.stringify({ caja, ...r }));
}, { viewport: vp });
// ── v10.84.194, vuelta 2: por donde no se diseñó (escritas después del código: cada una con su sabotaje) ──
await caso("ses-447-vaciar-la-causa-la-regresa-a-por-atender", async ({ p, s }) => {
  s.filas = conNC([NCF("NC-0001", { es_no_conformidad: true, causa: "RGB", que_se_hizo: "Se corrigió" })]); devuelveLoGuardado(s);
  await aNC(p, s);
  await abrirNC(p, "NC-0001");
  await ventanaNC(p, "NC-0001").getByLabel("Causa", { exact: true }).fill("   ");
  await ventanaNC(p, "NC-0001").getByRole("button", { name: "Guardar", exact: true }).click();
  await esperarQue(() => escritoEn(s, "no_conformidades", "PATCH").length > 0, 6000); await p.waitForTimeout(400);
  const u = escritoEn(s, "no_conformidades", "PATCH")[0]?.cuerpo, t = await texto(p);
  // sólo espacios es vaciarla: va null (no «   »), y la lista la regresa a «Por atender»
  ok("ses-447-vaciar-la-causa-la-regresa-a-por-atender", JSON.stringify(u) === JSON.stringify({ causa: null }) && /NC-0001.{0,160}Por atender/.test(t), `${JSON.stringify(u)} · «${(t.match(/NC-0001.{0,120}/) || [""])[0]}»`);
});
await caso("ses-448-cerrarla-la-pasa-a-cerradas", async ({ p, s }) => {
  s.filas = conNC([NCF("NC-0001", { es_no_conformidad: true, causa: "RGB", que_se_hizo: "Se corrigió el perfil" }), NCF("NC-0005", { origen: "queja", clave: null, es_no_conformidad: true })]); devuelveLoGuardado(s);
  await aNC(p, s);
  const antes = await p.getByRole("tab").evaluateAll(l => l.map(b => b.textContent.trim()).join());
  await abrirNC(p, "NC-0001");
  await ventanaNC(p, "NC-0001").getByRole("radio", { name: /^Sí$/ }).check();
  await ventanaNC(p, "NC-0001").getByRole("button", { name: "Guardar", exact: true }).click();
  await esperarQue(() => escritoEn(s, "no_conformidades", "PATCH").length > 0, 6000); await p.waitForTimeout(500);
  const despues = await p.getByRole("tab").evaluateAll(l => l.map(b => b.textContent.trim()).join()), enAbiertas = await p.getByRole("button", { name: /^NC-0001/ }).count();
  ok("ses-448-cerrarla-la-pasa-a-cerradas", antes === "Abiertas (2),Cerradas (0),No eran (0),Todas (2)" && despues === "Abiertas (1),Cerradas (1),No eran (0),Todas (2)" && enAbiertas === 0, `${antes} → ${despues} · en abiertas ${enAbiertas}`);
});
await caso("ses-449-la-lectura-lenta-no-dice-que-no-hay", async ({ p, s }) => {
  s.filas = conNC(); s.retraso.no_conformidades = 3500;
  await aNC(p, s);
  const durante = await texto(p);
  await p.getByText(/^NC-0001/).first().waitFor({ timeout: 10000 }).catch(() => {});
  const luego = await texto(p);
  ok("ses-449-la-lectura-lenta-no-dice-que-no-hay", /Leyendo/.test(durante) && !/No hay no conformidades/.test(durante) && !/Abiertas \(0\)/.test(durante) && /NC-0001/.test(luego), `durante «${(durante.match(/No conformidades.{0,120}/g) || [""]).pop()}»`);
});
await caso("ses-450-la-base-no-guarda-y-lo-escrito-se-queda", async ({ p, s }) => {
  s.filas = conNC(); s.escrituraFalla = "no_conformidades";
  await aNC(p, s);
  await abrirNC(p, "NC-0001");
  const v = ventanaNC(p, "NC-0001");
  await v.getByRole("radio", { name: /^Sí, salió mal/ }).check();
  await v.getByLabel("Causa", { exact: true }).fill("El archivo venía en RGB");
  await v.getByRole("button", { name: "Guardar", exact: true }).click(); await p.waitForTimeout(1500);
  const t = await leerTexto(v).catch(() => ""), sigue = await ventanaNC(p, "NC-0001").count(), causa = sigue ? await v.getByLabel("Causa", { exact: true }).inputValue() : "";
  ok("ses-450-la-base-no-guarda-y-lo-escrito-se-queda", sigue === 1 && causa === "El archivo venía en RGB" && /No se guardó/.test(t), `ventana ${sigue} · «${causa}» · «${(t.match(/No se guardó.{0,60}/) || [""])[0]}»`);
});
await caso("ses-451-la-orden-escrita-sin-p", async ({ p, s }) => {
  s.filas = conNC(); devuelveLoGuardado(s);
  await aNC(p, s, "lupita");
  await p.getByRole("button", { name: /Anotar una queja/ }).click(); await ventanaAnotar(p).waitFor({ timeout: 6000 });
  const v = ventanaAnotar(p);
  await v.getByLabel(/De qué orden/).fill("1400");
  await v.getByRole("radio", { name: /^En persona$/ }).check();
  await v.getByLabel(/Qué pasó/).fill("Vino a reclamar en mostrador");
  await v.getByRole("button", { name: "Anotar", exact: true }).click();
  await esperarQue(() => escritoEn(s, "no_conformidades").length > 0, 6000);
  const c = escritoEn(s, "no_conformidades")[0]?.cuerpo;
  ok("ses-451-la-orden-escrita-sin-p", c?.order_id === "OP-P-1400" && c?.canal === "persona" && c?.cliente === "LIC. ORLANDO CASAS", JSON.stringify(c));
});
// ════════════════════════ v10.84.195: «Indicadores del mes» (ISO 9001 6.2, 9.1.3 y 9.3; las metas de Marcelo, 27-nov) ════════════════════════
// Lo que debería ver Dirección: cada mes guardado contra las metas de ESE día (no las de hoy), el mes en curso «hasta hoy», sin lectura nada falso, y su
//   revisión con quién y cuándo. Vuelta 1: escritas contra la primera versión. La base, simulada (s.filas, s.rpcRespuestas, s.contesta).
const METAS_C = (u = 85) => [{ clave: "entrega_a_tiempo", nombre: "Entrega a tiempo", meta: u + "% o más (entregada o lista a más tardar su día)", umbral: u, sentido: "al_menos", orden: 1 }, { clave: "regresos_por_falla", nombre: "Regresos de etapa por falla", meta: "1 o menos al mes", umbral: 1, sentido: "a_lo_mas", orden: 2 }, { clave: "devoluciones", nombre: "Devoluciones", meta: "0 al mes", umbral: 0, sentido: "a_lo_mas", orden: 3 }, { clave: "quejas", nombre: "Quejas del cliente", meta: "2 o menos al mes", umbral: 2, sentido: "a_lo_mas", orden: 4 }, { clave: "merma", nombre: "Merma", meta: "Que se registre en toda orden que la tenga", umbral: null, sentido: null, orden: 5 }];
const VALORES = (x = {}) => ({ mes: "2026-11", entrega_a_tiempo: { pct: 85.5, a_tiempo: 47, con_fecha: 55, sin_fecha: 33 }, regresos_por_falla: { n: 2, por_revisar: 1, no_eran: 1 }, devoluciones: { n: 0 }, quejas: { n: 3 }, merma: { renglones: 0, ordenes: 0, piezas: 0, pliegos: 0 }, no_conformidades: { del_mes: 14, abiertas: 6, cerradas: 7, no_eran: 1 }, diseno: { salidas: 95, con_autorizacion: 40 }, ...x });
const MES_NOV = (x = {}) => ({ mes: "2026-11-01", valores: VALORES(), metas: METAS_C(), guardado_en: "2026-12-01T06:20:00Z", guardado_por: "cada noche", revision: null, acciones: null, revisado_por: null, revisado_en: null, ...x });
const conInd = (meses = [MES_NOV()], enCurso = VALORES({ mes: "2026-12", quejas: { n: 0 }, regresos_por_falla: { n: 0, por_revisar: 0, no_eran: 0 } })) => ({ filas: { orders: [ordenK("P-1400", { stage: "ctp" })], order_timeline: [], indicadores_mes: meses, metas_calidad: METAS_C() }, enCurso });
const aInd = async (p, s, quien = "marcelo") => { await abrirYEntrar(p, s, quien); await esperarMenu(p, /^Indicadores del mes$/); await despertar(p); await p.locator('button[title="Indicadores del mes"]').first().click(); await p.waitForTimeout(900); };
const aIndEl = async (p, s, cuando) => { await abrirYEntrar(p, s, "marcelo"); await esperarMenu(p, /^Indicadores del mes$/); await despertar(p); await p.clock.setFixedTime(new Date(cuando)); await p.locator('button[title="Indicadores del mes"]').first().click(); await p.waitForTimeout(900); };
const filaDe = (p, nombre, seccion) => p.getByRole("region", { name: seccion }).getByRole("row", { name: new RegExp("^" + nombre) }).first().innerText().then(t => t.replace(/\s+/g, " ")).catch(() => "(sin la fila)");
for (const [quien, ve] of [["marcelo", true], ["karla", false], ["noemi", false], ["lupita", false], ["gerardo", false]]) await caso(`ses-460-${quien}-${ve ? "ve" : "no-ve"}-los-indicadores`, async ({ p, s }) => {
  const c = conInd(); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await abrirYEntrar(p, s, quien); await esperarMenu(p, /^Todas$/); await despertar(p);
  const menu = await p.evaluate(() => [...document.querySelectorAll("button[title]")].map(b => b.title));
  ok(`ses-460-${quien}-${ve ? "ve" : "no-ve"}-los-indicadores`, menu.includes("Indicadores del mes") === ve, menu.filter(t => /Indicadores|Analytics/.test(t)).join(" | ") || "(ninguna)");
});
await caso("ses-461-el-mes-guardado-contra-sus-metas", async ({ p, s }) => {
  const c = conInd(); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const sec = "Indicadores de noviembre de 2026", f = {};
  for (const n of ["Entrega a tiempo", "Regresos de etapa por falla", "Devoluciones", "Quejas del cliente", "Merma"]) f[n] = await filaDe(p, n, sec);
  ok("ses-461-el-mes-guardado-contra-sus-metas", /85\.5% \(47 de 55 con fecha; 33 sin fecha/.test(f["Entrega a tiempo"]) && /✓ Cumple/.test(f["Entrega a tiempo"]) && /✗ No cumple/.test(f["Regresos de etapa por falla"]) && /1 por revisar/.test(f["Regresos de etapa por falla"]) && /✓ Cumple/.test(f["Devoluciones"]) && /✗ No cumple/.test(f["Quejas del cliente"]) && /No se registró merma/.test(f["Merma"]) && /—$/.test(f["Merma"].trim()),
    JSON.stringify(f));
});
await caso("ses-462-el-mes-en-curso-hasta-hoy", async ({ p, s }) => {
  const c = conInd(); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const t = await p.getByRole("region", { name: "El mes en curso" }).innerText().then(x => x.replace(/\s+/g, " ")).catch(() => "");
  ok("ses-462-el-mes-en-curso-hasta-hoy", /diciembre de 2026 · hasta hoy/.test(t) && /Quejas del cliente.{0,80}✓ Cumple/.test(t), t.slice(0, 200));
});
await caso("ses-463-sin-lectura-no-dice-nada-falso", async ({ p, s }) => {
  const c = conInd(); s.filas = { ...c.filas, indicadores_mes: "falla" }; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  await p.getByText(/No se pudieron leer los indicadores/).first().waitFor({ timeout: 12000 }).catch(() => {});   // (con 503 la librería reintenta ~7 s)
  const t = await texto(p);
  ok("ses-463-sin-lectura-no-dice-nada-falso", /No se pudieron leer los indicadores/.test(t) && !/Todavía no se guarda ningún mes/.test(t), (t.match(/No se pudieron.{0,60}|Todavía no se guarda.{0,40}/) || [t.slice(0, 120)])[0]);
});
await caso("ses-464-si-el-mes-en-curso-falla-lo-dice", async ({ p, s }) => {
  const c = conInd(); s.filas = c.filas; s.rpcFalla = "indicadores_del_mes_en_curso";
  await aInd(p, s);
  const t = await texto(p);
  ok("ses-464-si-el-mes-en-curso-falla-lo-dice", /No se pudo leer el mes en curso/.test(t) && /noviembre de 2026/.test(t), (t.match(/No se pudo leer el mes.{0,60}/) || [t.slice(0, 120)])[0]);
});
await caso("ses-465-sin-meses-guardados-lo-dice", async ({ p, s }) => {
  const c = conInd([]); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = VALORES();
  await aIndEl(p, s, "2026-11-27T12:00:00-06:00");   // (vuelta 2: el reloj fijo; sin él, desde el 1-dic la prueba dependería del día en que corre)
  const t = await texto(p);
  ok("ses-465-sin-meses-guardados-lo-dice", /Todavía no se guarda ningún mes: el primero, noviembre, se guarda solo el 1 de diciembre/.test(t), (t.match(/Todavía no.{0,90}/) || [t.slice(0, 120)])[0]);
});
await caso("ses-466-la-revision-queda-con-quien", async ({ p, s }) => {
  const c = conInd(); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  s.contesta.indicadores_mes = (m, cuerpo) => [{ ...MES_NOV(), ...cuerpo, revisado_por: "admin", revisado_en: new Date().toISOString() }];
  await aInd(p, s);
  const r = p.getByRole("region", { name: "Indicadores de noviembre de 2026" });
  await r.getByLabel(/Revisión de Dirección/).fill("85% a tiempo, en la meta; las quejas, arriba");
  await r.getByLabel(/Lo que se decide hacer/).fill("Revisar con Lupita las quejas de color");
  await r.getByRole("button", { name: "Guardar la revisión" }).click();
  await esperarQue(() => escritoEn(s, "indicadores_mes", "PATCH").length > 0, 6000); await p.waitForTimeout(500);
  const u = escritoEn(s, "indicadores_mes", "PATCH")[0], t = await texto(p);
  ok("ses-466-la-revision-queda-con-quien", JSON.stringify(u?.cuerpo) === JSON.stringify({ revision: "85% a tiempo, en la meta; las quejas, arriba", acciones: "Revisar con Lupita las quejas de color" }) && /mes=eq\.2026-11-01/.test(u?.qs) && /Revisado por Administrador/.test(t) && /Quedó la revisión de noviembre de 2026/.test(t),
    `${JSON.stringify(u?.cuerpo)} ${u?.qs}`);
});
await caso("ses-467-sin-entregas-con-fecha-no-inventa", async ({ p, s }) => {
  const c = conInd([MES_NOV({ valores: VALORES({ entrega_a_tiempo: { pct: null, a_tiempo: 0, con_fecha: 0, sin_fecha: 4 } }) })]); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const f = await filaDe(p, "Entrega a tiempo", "Indicadores de noviembre de 2026");
  ok("ses-467-sin-entregas-con-fecha-no-inventa", /Sin entregas con fecha \(4 sin fecha\)/.test(f) && /—$/.test(f.trim()) && !/NaN|null|0%|✗/.test(f), f);
});
await caso("ses-468-cada-mes-con-las-metas-de-ese-dia", async ({ p, s }) => {
  const c = conInd([MES_NOV({ metas: METAS_C(90) })]); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = VALORES({ mes: "2026-12" });
  await aInd(p, s);
  const guardado = await filaDe(p, "Entrega a tiempo", "Indicadores de noviembre de 2026"), hoy = await filaDe(p, "Entrega a tiempo", "El mes en curso");
  // noviembre se guardó con la meta de 90 (85.5 no cumple); el mes en curso, con la de hoy (85: cumple)
  ok("ses-468-cada-mes-con-las-metas-de-ese-dia", /90% o más/.test(guardado) && /✗ No cumple/.test(guardado) && /85% o más/.test(hoy) && /✓ Cumple/.test(hoy), `${guardado} | ${hoy}`);
});
for (const [id, vp] of [["ses-469a-a-1366", { width: 1366, height: 768 }], ["ses-469b-a-1920", { width: 1920, height: 1080 }]]) await caso(id + "-con-datos-raros-no-se-sale", async ({ p, s }) => {
  const largo = "Benachrichtigungseinstellungen".repeat(6);
  const metas = METAS_C().map((m, i) => i === 3 ? { ...m, meta: largo + " 🎉 عربي" } : m);   // (vuelta 2: lo raro también donde se lee, en la meta guardada con el mes)
  const c = conInd([MES_NOV({ metas, revision: largo + " 🎉 عربي", acciones: largo, revisado_por: "admin", revisado_en: haceH(2) })]); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const r = await p.evaluate(() => ({ ancho: document.documentElement.scrollWidth, ventana: innerWidth, sale: [...document.querySelectorAll("section *")].filter(x => !/^(INPUT|TEXTAREA|TABLE|TBODY|THEAD|TR)$/.test(x.tagName) && x.scrollWidth > x.clientWidth + 2 && getComputedStyle(x).overflowX !== "auto").length }));
  ok(id + "-con-datos-raros-no-se-sale", r.ancho <= r.ventana && r.sale === 0, JSON.stringify(r));
}, { viewport: vp });
// v10.84.195 — vuelta 2, por donde no se diseñó: el doble clic al guardar, la base que no guarda o no devuelve la fila, las metas que no llegan, un mes guardado
//   con otra forma (sin una cifra), salir por el menú con la revisión escrita, volver a leer con algo escrito, y el mes que el trabajo de la noche no guardó.
const REV = r => r.getByLabel(/Revisión de Dirección/), ACC = r => r.getByLabel(/Lo que se decide hacer/), NOV = p => p.getByRole("region", { name: "Indicadores de noviembre de 2026" });
const guardaYDevuelve = s => { s.contesta.indicadores_mes = (m, cuerpo) => [{ ...MES_NOV(), ...cuerpo, revisado_por: "admin", revisado_en: new Date().toISOString() }]; };
await caso("ses-470-doble-clic-en-guardar-la-revision-guarda-una-vez", async ({ p, s }) => {
  const c = conInd(); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso; guardaYDevuelve(s); s.retrasoEscritura.indicadores_mes = 800;
  await aInd(p, s);
  await REV(NOV(p)).fill("En la meta");
  await NOV(p).getByRole("button", { name: "Guardar la revisión" }).dblclick();
  await p.waitForTimeout(1800);
  const n = escritoEn(s, "indicadores_mes", "PATCH").length;
  ok("ses-470-doble-clic-en-guardar-la-revision-guarda-una-vez", n === 1, n + " PATCH");
});
await caso("ses-471-si-la-base-no-guarda-lo-escrito-se-queda", async ({ p, s }) => {
  const c = conInd(); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso; s.escrituraFalla = "indicadores_mes";
  await aInd(p, s);
  const r = NOV(p), escrito = "Quejas arriba de la meta: revisar el color con Lupita ✍️ (Peña-Núñez)";
  await REV(r).fill(escrito); await ACC(r).fill("Junta el lunes");
  await r.getByRole("button", { name: "Guardar la revisión" }).click();
  await r.getByText(/No se guardó la revisión/).first().waitFor({ timeout: 8000 }).catch(() => {});
  const t = await r.innerText(), v1 = await REV(r).inputValue().catch(() => "(sin la caja)"), v2 = await ACC(r).inputValue().catch(() => "(sin la caja)");
  const habil = await r.getByRole("button", { name: "Guardar la revisión" }).isEnabled().catch(() => false), todo = await texto(p);
  ok("ses-471-si-la-base-no-guarda-lo-escrito-se-queda", /No se guardó la revisión/.test(t) && v1 === escrito && v2 === "Junta el lunes" && habil && !/Quedó la revisión/.test(todo),
    `${(t.match(/No se guard.{0,60}/) || ["(sin aviso)"])[0]} | ${v1 === escrito} ${v2} ${habil}`);
});
await caso("ses-472-sin-la-fila-de-vuelta-no-dice-que-quedo", async ({ p, s }) => {
  const c = conInd(); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso; s.contesta.indicadores_mes = () => [];
  await aInd(p, s);
  const r = NOV(p);
  await REV(r).fill("En la meta");
  await r.getByRole("button", { name: "Guardar la revisión" }).click();
  await p.waitForTimeout(1200);
  const t = await texto(p), v = await REV(r).inputValue().catch(() => "(sin la caja)");
  ok("ses-472-sin-la-fila-de-vuelta-no-dice-que-quedo", /No se sabe si se guardó/.test(t) && !/Quedó la revisión|Revisado por/.test(t) && v === "En la meta",
    (t.match(/No se sabe.{0,50}|Quedó la.{0,30}|Revisado por.{0,30}/) || ["(nada)"])[0] + " | " + v);
});
await caso("ses-473-sin-las-metas-el-mes-en-curso-no-se-queda-leyendo", async ({ p, s }) => {
  const c = conInd(); s.filas = { ...c.filas, metas_calidad: "falla" }; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  await p.getByText(/No se pudieron leer los indicadores/).first().waitFor({ timeout: 12000 }).catch(() => {}); await p.waitForTimeout(300);   // (con 503 la librería reintenta ~7 s)
  const enCurso = await p.getByRole("region", { name: "El mes en curso" }).innerText().then(x => x.replace(/\s+/g, " ")).catch(() => "(sin la sección)");
  const nov = await filaDe(p, "Entrega a tiempo", "Indicadores de noviembre de 2026");
  ok("ses-473-sin-las-metas-el-mes-en-curso-no-se-queda-leyendo", !/Leyendo/.test(enCurso) && /metas/.test(enCurso) && /✓ Cumple/.test(nov), enCurso.slice(0, 140) + " | " + nov.slice(-12));
});
await caso("ses-474-un-mes-guardado-sin-una-cifra-no-la-inventa", async ({ p, s }) => {
  const v = VALORES(); delete v.entrega_a_tiempo; delete v.quejas; delete v.merma; delete v.no_conformidades;
  const c = conInd([MES_NOV({ valores: v })]); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const sec = "Indicadores de noviembre de 2026", e = await filaDe(p, "Entrega a tiempo", sec), q = await filaDe(p, "Quejas del cliente", sec), m = await filaDe(p, "Merma", sec), d = await filaDe(p, "Devoluciones", sec);
  const todo = await p.getByRole("region", { name: sec }).innerText().then(x => x.replace(/\s+/g, " ")).catch(() => "");
  ok("ses-474-un-mes-guardado-sin-una-cifra-no-la-inventa", [e, q, m].every(f => /Sin dato/.test(f) && !/Cumple|No cumple/.test(f)) && !/Sin entregas con fecha|No se registró merma|No conformidades del mes/.test(todo) && /✓ Cumple/.test(d) && /Salidas de Diseño a CTP o Lista: 95/.test(todo),
    [e, q, m].map(f => f.slice(-26)).join(" | "));
});
await caso("ses-475-salir-con-la-revision-escrita-pregunta", async ({ p, s }) => {
  const c = conInd(); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const escrito = "Vamos en 85%: revisar los calendarios";
  await REV(NOV(p)).fill(escrito);
  const pregunta = p.getByRole("dialog", { name: /Salir sin guardar la revisión/ });
  await p.locator('button[title="Analytics"]').first().click(); await p.waitForTimeout(500);
  const pregunto = await pregunta.isVisible().catch(() => false);
  if (pregunto) { await pregunta.getByRole("button", { name: /Seguir escribiendo/ }).click(); await p.waitForTimeout(400); }
  const sigue = await REV(NOV(p)).inputValue({ timeout: 1500 }).catch(() => "(sin la revisión)");
  await p.locator('button[title="Analytics"]').first().click(); await p.waitForTimeout(500);
  if (await pregunta.isVisible().catch(() => false)) { await pregunta.getByRole("button", { name: /^Salir sin guardar$/ }).click(); await p.waitForTimeout(700); }
  const fuera = !(await p.getByRole("heading", { name: "Indicadores del mes" }).isVisible().catch(() => false));
  ok("ses-475-salir-con-la-revision-escrita-pregunta", pregunto && sigue === escrito && fuera, `pregunto=${pregunto} sigue=${sigue === escrito ? "sí" : sigue} fuera=${fuera}`);
});
await caso("ses-476-el-2-de-diciembre-sin-noviembre-guardado-lo-dice", async ({ p, s }) => {
  const c = conInd([]); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = VALORES({ mes: "2026-12" });
  await aIndEl(p, s, "2026-12-02T10:00:00-06:00");
  const t = await texto(p);
  ok("ses-476-el-2-de-diciembre-sin-noviembre-guardado-lo-dice", /Falta noviembre de 2026/.test(t) && /printflow-indicadores-mes/.test(t) && !/se guarda solo el 1 de diciembre/.test(t), (t.match(/Falta .{0,110}|Todavía no.{0,60}/) || [t.slice(0, 120)])[0]);
});
await caso("ses-477-el-1-de-diciembre-antes-de-la-1-todavia-no-alarma", async ({ p, s }) => {
  const c = conInd([]); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = VALORES({ mes: "2026-12" });
  await aIndEl(p, s, "2026-12-01T00:25:00-06:00");
  const t = await texto(p);
  ok("ses-477-el-1-de-diciembre-antes-de-la-1-todavia-no-alarma", !/Falta noviembre/.test(t) && /Todavía no se guarda ningún mes/.test(t), (t.match(/Falta .{0,80}|Todavía no.{0,60}/) || [t.slice(0, 120)])[0]);
});
await caso("ses-478-en-enero-sin-diciembre-dice-cual-falta", async ({ p, s }) => {
  const c = conInd([MES_NOV()]); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = VALORES({ mes: "2027-01" });
  await aIndEl(p, s, "2027-01-05T09:00:00-06:00");
  const t = await texto(p);
  ok("ses-478-en-enero-sin-diciembre-dice-cual-falta", /Falta diciembre de 2026/.test(t) && !/Falta noviembre/.test(t) && /Indicadores de noviembre|noviembre de 2026/.test(t), (t.match(/Falta .{0,80}/) || ["(sin aviso)"])[0]);
});
await caso("ses-479-volver-a-leer-no-borra-lo-escrito", async ({ p, s }) => {
  const c = conInd(); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  await REV(NOV(p)).fill("Escrito a medias");
  await p.getByRole("button", { name: "Volver a leer" }).click(); await p.waitForTimeout(1200);
  const v = await REV(NOV(p)).inputValue().catch(() => "(sin la caja)");
  ok("ses-479-volver-a-leer-no-borra-lo-escrito", v === "Escrito a medias", v);
});
// ════════════════════════ v10.84.198: las metas del 6.2 y la entrega a tiempo del 9.1.3 (Marcelo, 2-dic) ════════════════════════
// «Se quedan las metas del 6.2: entregas 80 %, clientes 7 de 9, quejas atendidas en 10 días hábiles, capacitación 100 % y merma con línea base. Las entregas a
//   tiempo se miden como el 9.1.3: las órdenes que vencen en el mes… lo demás que mides puede quedarse como dato, no como meta.» Lo que debería ver Dirección: las
//   cinco del 6.2 en su orden; la entrega con las que vencían; lo que no mide PrintFlow dicho, sin «cumple»; sin quejas, sin un 100 % inventado; lo demás como dato.
//   Un mes guardado con las metas de antes se sigue viendo con las suyas. Vuelta 1: escritas contra la 197.
const METAS_62 = () => [
  { clave: "entrega_a_tiempo", nombre: "Entregas a tiempo", meta: "80 % o más: de las órdenes que vencen en el mes, las que llegaron a Empaque o Salidas (la maquila, recibida) a más tardar su fecha", umbral: 80, sentido: "al_menos", orden: 1, desde: "2026-11-05", fuente: null },
  { clave: "merma", nombre: "Merma", meta: "Se fija con la línea base de noviembre y diciembre de 2026", umbral: null, sentido: null, orden: 2, desde: "2026-11-05", fuente: null },
  { clave: "satisfaccion", nombre: "Clientes satisfechos", meta: "7 o más de 9: la calificación promedio de la encuesta", umbral: 7, sentido: "al_menos", orden: 3, desde: "2026-11-05", fuente: "La encuesta de satisfacción (VEN-F-01), cada semestre" },
  { clave: "quejas_atendidas", nombre: "Quejas atendidas a tiempo", meta: "100 % atendidas en 10 días hábiles", umbral: 100, sentido: "al_menos", orden: 4, desde: "2026-11-05", fuente: null },
  { clave: "capacitacion", nombre: "Personal capacitado", meta: "100 % de las capacitaciones programadas", umbral: 100, sentido: "al_menos", orden: 5, desde: "2026-11-05", fuente: "El programa de capacitación (ADM-F-02), cada trimestre" }];
const ENT_NOV = { regla: "9.1.3", vencen: 59, a_tiempo: 44, tarde: 15, sin_llegar: 0, de_maquila: 8, por_vencer: 0, pct: 74.6 };
const QA0 = { recibidas: 0, a_tiempo: 0, tarde: 0, sin_atender: 0, en_plazo: 0, pct: null };
const VALORES_62 = (x = {}) => VALORES({ entrega_a_tiempo: ENT_NOV, quejas_atendidas: QA0, ...x });
const MES_NOV_62 = (x = {}) => MES_NOV({ valores: VALORES_62(), metas: METAS_62(), guardado_por: "rehecho 2-dic: metas del 6.2, entrega del 9.1.3", ...x });
const DIC_HOY = (x = {}) => VALORES_62({ mes: "2026-12", entrega_a_tiempo: { regla: "9.1.3", vencen: 12, a_tiempo: 11, tarde: 1, sin_llegar: 0, de_maquila: 1, por_vencer: 80, pct: 91.7 }, quejas: { n: 0 }, regresos_por_falla: { n: 0, por_revisar: 0, no_eran: 0 }, ...x });
const conInd62 = (meses = [MES_NOV_62()], enCurso = DIC_HOY()) => { const c = conInd(meses, enCurso); return { filas: { ...c.filas, metas_calidad: METAS_62() }, enCurso }; };
const nombresDeFilas = (p, seccion) => p.getByRole("region", { name: seccion }).locator("tbody tr td:first-child").allInnerTexts().then(a => a.map(t => t.trim())).catch(() => []);
const textoSec = (p, seccion) => p.getByRole("region", { name: seccion }).innerText().then(t => t.replace(/\s+/g, " ")).catch(() => "(sin la sección)");
const SEC_NOV = "Indicadores de noviembre de 2026", SEC_HOY = "El mes en curso";
const LAS_5 = ["Entregas a tiempo", "Merma", "Clientes satisfechos", "Quejas atendidas a tiempo", "Personal capacitado"];
await caso("ses-480-las-cinco-metas-del-6-2-en-su-orden", async ({ p, s }) => {
  const c = conInd62(); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const nov = await nombresDeFilas(p, SEC_NOV), hoy = await nombresDeFilas(p, SEC_HOY), merma = await filaDe(p, "Merma", SEC_NOV);
  ok("ses-480-las-cinco-metas-del-6-2-en-su-orden", JSON.stringify(nov) === JSON.stringify(LAS_5) && JSON.stringify(hoy) === JSON.stringify(LAS_5) && /línea base/.test(merma) && /—$/.test(merma.trim()),
    JSON.stringify(nov) + " | " + JSON.stringify(hoy));
});
await caso("ses-481-la-entrega-como-el-9-1-3", async ({ p, s }) => {
  const c = conInd62(); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const f = await filaDe(p, "Entregas a tiempo", SEC_NOV);
  ok("ses-481-la-entrega-como-el-9-1-3", /80 % o más/.test(f) && /74\.6% \(44 de 59 que vencían/.test(f) && /15 llegaron tarde/.test(f) && /✗ No cumple/.test(f) && !/con fecha|sin fecha/.test(f), f);
});
await caso("ses-482-el-mes-en-curso-no-cuenta-lo-que-vence-despues", async ({ p, s }) => {
  const c = conInd62(); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const f = await filaDe(p, "Entregas a tiempo", SEC_HOY);
  ok("ses-482-el-mes-en-curso-no-cuenta-lo-que-vence-despues", /91\.7% \(11 de 12 que vencían/.test(f) && /80 vencen después/.test(f) && /✓ Cumple/.test(f), f);
});
await caso("ses-483-lo-que-no-mide-printflow-lo-dice-sin-cumple", async ({ p, s }) => {
  const c = conInd62(); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const cl = await filaDe(p, "Clientes satisfechos", SEC_NOV), ca = await filaDe(p, "Personal capacitado", SEC_NOV);
  ok("ses-483-lo-que-no-mide-printflow-lo-dice-sin-cumple", [cl, ca].every(x => /Se mide fuera de PrintFlow/.test(x) && /—$/.test(x.trim()) && !/Sin dato|Cumple/.test(x)) && /VEN-F-01/.test(cl) && /ADM-F-02/.test(ca) && /7 o más de 9/.test(cl), cl + " | " + ca);
});
await caso("ses-484-sin-quejas-no-inventa-un-100", async ({ p, s }) => {
  const c = conInd62(); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const f = await filaDe(p, "Quejas atendidas a tiempo", SEC_NOV);
  ok("ses-484-sin-quejas-no-inventa-un-100", /Sin quejas en el mes/.test(f) && /—$/.test(f.trim()) && !/100%|Cumple|Sin dato/.test(f.replace(/100 % atendidas/, "")), f);
});
await caso("ses-485-quejas-atendidas-con-sus-cifras", async ({ p, s }) => {
  const c = conInd62([MES_NOV_62({ valores: VALORES_62({ quejas_atendidas: { recibidas: 5, a_tiempo: 3, tarde: 1, sin_atender: 0, en_plazo: 1, pct: 75 }, quejas: { n: 5 } }) })]); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const f = await filaDe(p, "Quejas atendidas a tiempo", SEC_NOV);
  ok("ses-485-quejas-atendidas-con-sus-cifras", /75% \(3 de 4 en 10 días hábiles/.test(f) && /1 tarde/.test(f) && /1 sigue en plazo/.test(f) && /✗ No cumple/.test(f), f);
});
await caso("ses-486-lo-demas-como-dato-sin-meta", async ({ p, s }) => {
  const c = conInd62(); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const filas = await nombresDeFilas(p, SEC_NOV), t = await textoSec(p, SEC_NOV);
  const dato = (t.match(/Datos del mes, sin meta:.*$/) || [""])[0];
  ok("ses-486-lo-demas-como-dato-sin-meta", !filas.some(n => /Regresos|Devoluciones|Quejas del cliente/.test(n)) && /Regresos por falla: 2 \(1 por revisar/.test(dato) && /Devoluciones: 0/.test(dato) && /Quejas recibidas: 3/.test(dato) && /No conformidades del mes: 14/.test(dato) && /Salidas de Diseño a CTP o Lista: 95/.test(dato) && !/Cumple/.test(dato),
    JSON.stringify(filas) + " | " + dato.slice(0, 220));
});
await caso("ses-487-un-mes-guardado-con-las-metas-de-antes-se-ve-con-las-suyas", async ({ p, s }) => {
  const c = conInd62([MES_NOV()]); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const nov = await nombresDeFilas(p, SEC_NOV), hoy = await nombresDeFilas(p, SEC_HOY), e = await filaDe(p, "Entrega a tiempo", SEC_NOV);
  ok("ses-487-un-mes-guardado-con-las-metas-de-antes-se-ve-con-las-suyas", JSON.stringify(nov) === JSON.stringify(["Entrega a tiempo", "Regresos de etapa por falla", "Devoluciones", "Quejas del cliente", "Merma"]) && JSON.stringify(hoy) === JSON.stringify(LAS_5) && /85\.5% \(47 de 55 con fecha/.test(e),
    JSON.stringify(nov) + " | " + JSON.stringify(hoy));
});
for (const [id, vp] of [["ses-488a-a-1366", { width: 1366, height: 768 }], ["ses-488b-a-1920", { width: 1920, height: 1080 }]]) await caso(id + "-las-metas-del-6-2-con-datos-raros-no-se-salen", async ({ p, s }) => {
  const largo = "Benachrichtigungseinstellungen".repeat(5) + " 🎉 عربي";
  const metas = METAS_62().map(m => m.fuente ? { ...m, fuente: m.fuente + " " + largo } : m.clave === "merma" ? { ...m, meta: largo } : m);
  const c = conInd62([MES_NOV_62({ metas, valores: VALORES_62({ quejas_atendidas: { recibidas: 1234, a_tiempo: 999, tarde: 200, sin_atender: 30, en_plazo: 5, pct: 81.3 } }) })]); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const r = await p.evaluate(() => ({ ancho: document.documentElement.scrollWidth, ventana: innerWidth, sale: [...document.querySelectorAll("section *")].filter(x => !/^(INPUT|TEXTAREA|TABLE|TBODY|THEAD|TR)$/.test(x.tagName) && x.scrollWidth > x.clientWidth + 2 && getComputedStyle(x).overflowX !== "auto").length }));
  ok(id + "-las-metas-del-6-2-con-datos-raros-no-se-salen", r.ancho <= r.ventana && r.sale === 0, JSON.stringify(r));
}, { viewport: vp });

// v10.84.198 — vuelta 2, por donde no se diseñó: el mes en curso sin vencidas todavía, un mes sin órdenes que vencieran, quejas todas en plazo, una sola de
//   cada cosa (los singulares), una meta que la pantalla no conoce (y una «de fuera» que trae cifra), un mes guardado sin metas.
const ENT = x => ({ regla: "9.1.3", vencen: 0, a_tiempo: 0, tarde: 0, sin_llegar: 0, de_maquila: 0, por_vencer: 0, pct: null, ...x });
await caso("ses-489-el-mes-en-curso-sin-vencidas-todavia", async ({ p, s }) => {
  const c = conInd62([MES_NOV_62()], DIC_HOY({ entrega_a_tiempo: ENT({ por_vencer: 7 }) })); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const f = await filaDe(p, "Entregas a tiempo", SEC_HOY);
  ok("ses-489-el-mes-en-curso-sin-vencidas-todavia", /Todavía no vence ninguna · 7 vencen después: todavía no cuentan/.test(f) && /—$/.test(f.trim()) && !/Cumple|NaN|null|0%/.test(f), f);
});
await caso("ses-490-un-mes-sin-ordenes-que-vencieran", async ({ p, s }) => {
  const c = conInd62([MES_NOV_62({ valores: VALORES_62({ entrega_a_tiempo: ENT({}) }) })]); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const f = await filaDe(p, "Entregas a tiempo", SEC_NOV);
  ok("ses-490-un-mes-sin-ordenes-que-vencieran", /Ninguna orden vencía en el mes/.test(f) && /—$/.test(f.trim()) && !/Cumple|NaN|null|0%/.test(f), f);
});
await caso("ses-491-quejas-todas-en-plazo", async ({ p, s }) => {
  const c = conInd62([MES_NOV_62({ valores: VALORES_62({ quejas_atendidas: { recibidas: 2, a_tiempo: 0, tarde: 0, sin_atender: 0, en_plazo: 2, pct: null }, quejas: { n: 2 } }) })]); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const f = await filaDe(p, "Quejas atendidas a tiempo", SEC_NOV);
  ok("ses-491-quejas-todas-en-plazo", /2 quejas, todas todavía en plazo/.test(f) && /—$/.test(f.trim()) && !/Cumple|NaN|null/.test(f), f);
});
await caso("ses-492-una-sola-de-cada-cosa-en-singular", async ({ p, s }) => {
  const c = conInd62([MES_NOV_62()], DIC_HOY({ entrega_a_tiempo: ENT({ vencen: 3, a_tiempo: 1, tarde: 1, sin_llegar: 1, de_maquila: 1, por_vencer: 1, pct: 33.3 }), quejas_atendidas: { recibidas: 2, a_tiempo: 0, tarde: 0, sin_atender: 1, en_plazo: 1, pct: 0 } }));
  s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const e = await filaDe(p, "Entregas a tiempo", SEC_HOY), q = await filaDe(p, "Quejas atendidas a tiempo", SEC_HOY);
  ok("ses-492-una-sola-de-cada-cosa-en-singular", /33\.3% \(1 de 3 que vencían; 1 llegó tarde; 1 sin llegar\) · 1 de maquila, contada al recibirse · 1 vence después: todavía no cuenta/.test(e) && /✗ No cumple/.test(e) &&
    /0% \(0 de 1 en 10 días hábiles; 1 sin atender y ya fuera de plazo\) · 1 sigue en plazo/.test(q) && /✗ No cumple/.test(q), e + " | " + q);
});
await caso("ses-493-una-meta-que-la-pantalla-no-conoce-y-una-de-fuera-con-cifra", async ({ p, s }) => {
  const metas = [...METAS_62(), { clave: "x_nueva", nombre: "Algo nuevo", meta: "Lo que diga Dirección", umbral: 5, sentido: "al_menos", orden: 6, desde: "2026-12-01", fuente: null }];
  const c = conInd62([MES_NOV_62({ metas, valores: VALORES_62({ satisfaccion: 8.5, capacitacion: { pct: 40 } }) })]); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const x = await filaDe(p, "Algo nuevo", SEC_NOV), cl = await filaDe(p, "Clientes satisfechos", SEC_NOV), ca = await filaDe(p, "Personal capacitado", SEC_NOV);
  ok("ses-493-una-meta-que-la-pantalla-no-conoce-y-una-de-fuera-con-cifra", /Sin dato/.test(x) && /—$/.test(x.trim()) && [cl, ca].every(f => /Se mide fuera de PrintFlow/.test(f) && /—$/.test(f.trim()) && !/Cumple/.test(f)), [x, cl, ca].join(" | "));
});
await caso("ses-494-un-mes-guardado-sin-metas-se-lee-con-los-renglones-de-antes", async ({ p, s }) => {
  const c = conInd62([MES_NOV_62({ metas: [] })]); s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const nov = await nombresDeFilas(p, SEC_NOV), e = await filaDe(p, "Entrega a tiempo", SEC_NOV);
  ok("ses-494-un-mes-guardado-sin-metas-se-lee-con-los-renglones-de-antes", JSON.stringify(nov) === JSON.stringify(["Entrega a tiempo", "Regresos de etapa por falla", "Devoluciones", "Quejas del cliente", "Merma"]) && /74\.6% \(44 de 59 que vencían/.test(e) && /—$/.test(e.trim()),
    JSON.stringify(nov) + " | " + e);
});

await caso("ses-446-el-historial-dice-quien-y-que", async ({ p, s }) => {
  s.filas = conNC([NCF("NC-0001", { es_no_conformidad: true, causa: "RGB", historial: [{ en: haceH(3), por: "admin", cambios: { es_no_conformidad: [null, true], causa: [null, "RGB"] } }], cambiada_en: haceH(3), cambiada_por: "admin" })]);
  await aNC(p, s);
  await abrirNC(p, "NC-0001");
  const v = ventanaNC(p, "NC-0001");
  await v.getByText(/^Historial \(1\)/).click(); await p.waitForTimeout(200);
  const t = await leerTexto(v);
  ok("ses-446-el-historial-dice-quien-y-que", /Administrador: ¿Es no conformidad\? «Sí» · Causa «RGB»/.test(t), (t.match(/Historial.{0,120}/) || [t.slice(0, 120)])[0]);
});

// ════════════════════════ v10.84.190: el perfil por la cuenta, no por el nombre (paso 2 de una sola cuenta) ════════════════════════
// Una sesión guardada de la cuenta `clave`, como si ya hubiera entrado en este navegador: sin escribir su nombre en ningún lado.
async function guardarSesionDe(ctx, s, clave) {
  const ses = sesionNueva(s, clave);
  await ctx.addInitScript(([k, v]) => { if (!sessionStorage.getItem("__sembrada")) { sessionStorage.setItem("__sembrada", "1"); localStorage.setItem(k, v); } },
    ["sb-simulada-auth-token", JSON.stringify(ses)]);
}
const perfilGuardado = p => p.evaluate(() => { try { return JSON.parse(localStorage.getItem("pf-session")); } catch { return null; } });
const UID_LUPITA_NUEVA = "00000000-0000-4000-8000-000000000020";
const lupitaLigada = () => ({ uid: UID_LUPITA_NUEVA, pass: "buena", role: "secretaria", display_name: "Lupita", username: "secretaria", email: "lupita@sygma.mx" });

await caso("ses-300-entrar-pide-el-perfil-por-la-cuenta", async ({ p, s }) => {
  await abrirYEntrar(p, s, "karla");
  const v = await perfilGuardado(p);
  ok("ses-300-entrar-pide-el-perfil-por-la-cuenta", s.comoPidioPerfil.length > 0 && s.comoPidioPerfil.every(x => x === "get_my_session") && v?.username === "karla" && v?.role === "karla",
    `pidió con ${s.comoPidioPerfil.join(", ") || "nada"}; perfil ${JSON.stringify(v)}`);
});
await caso("ses-301-abrir-pide-el-perfil-por-la-cuenta", async ({ p, s }) => {
  await abrirYEntrar(p, s, "gerardo");
  s.comoPidioPerfil.length = 0;
  await p.reload();
  const e = await esperarEntrada(p);
  ok("ses-301-abrir-pide-el-perfil-por-la-cuenta", e === "app" && s.comoPidioPerfil.length > 0 && s.comoPidioPerfil.every(x => x === "get_my_session"),
    `al recargar: ${e}; pidió con ${s.comoPidioPerfil.join(", ") || "nada"}`);
});
await caso("ses-302-el-correo-no-se-parece-a-su-usuario", async ({ p, s, ctx }) => {
  // lupita@sygma.mx con su renglón de PrintFlow, «secretaria» (el 29-nov): por el nombre buscaría «lupita» y diría que la cuenta ya no está activa
  delete s.usuarios.lupita;
  s.usuarios.lupitaNueva = lupitaLigada();
  await guardarSesionDe(ctx, s, "lupitaNueva");
  const e = await abrir(p);
  const v = await perfilGuardado(p), t = await texto(p);
  ok("ses-302-el-correo-no-se-parece-a-su-usuario", e === "app" && v?.username === "secretaria" && v?.role === "secretaria" && v?.displayName === "Lupita" && !/ya no está activa/.test(t),
    `abrió: ${e}; perfil ${JSON.stringify(v)}; «${t.slice(0, 100)}»`);
});
await caso("ses-303-el-nombre-de-la-sesion-no-da-el-perfil-de-otro", async ({ p, s, ctx }) => {
  // la cuenta de Gerardo con app_metadata.username de otra persona: manda la cuenta, no lo que venga escrito en la sesión
  s.usuarios.gerardo.metaUsername = "marcelo";
  await guardarSesionDe(ctx, s, "gerardo");
  const e = await abrir(p);
  const v = await perfilGuardado(p);
  ok("ses-303-el-nombre-de-la-sesion-no-da-el-perfil-de-otro", e === "app" && v?.username === "gerardo" && v?.role === "produccion", `abrió: ${e}; perfil ${JSON.stringify(v)}`);
});
await caso("ses-304-sesion-guardada-de-una-cuenta-sin-printflow", async ({ p, s, ctx }) => {
  // Lucero, Manuel: cuentas de verdad, sin renglón en public.users. Sale sólo de aquí: sus otras apps siguen.
  s.usuarios.lucero = { uid: "00000000-0000-4000-8000-000000000021", pass: "buena", role: "tesoreria", display_name: "Lucero", email: "lucero@sygma.mx", sinPerfil: true };
  await guardarSesionDe(ctx, s, "lucero");
  const e = await abrir(p);
  await esperarQue(() => s.salidas.length > 0, 5000);
  const t = await texto(p);
  ok("ses-304-sesion-guardada-de-una-cuenta-sin-printflow", e === "login" && /no está activa|no tiene/i.test(t) && soloLocales(s) && s.salidas.length >= 1 && !(await sesionGuardada(p)),
    `abrió: ${e}; salidas ${s.salidas.join(" ") || "ninguna"}; «${t.slice(0, 120)}»`);
});
await caso("ses-305-entrar-con-una-cuenta-desactivada", async ({ p, s }) => {
  s.usuarios.gerardo.inactivo = true;
  const e0 = await abrir(p);
  const e = await entrar(p, s, "gerardo");
  const t = await texto(p);
  ok("ses-305-entrar-con-una-cuenta-desactivada", e0 === "login" && e === "login" && /ya no está activa|Ya no se entra con esta cuenta/.test(t) && soloLocales(s) && !(await sesionGuardada(p)), `${e}; «${t.slice(0, 120)}»`);
});
await caso("ses-306-abrir-con-una-cuenta-desactivada", async ({ p, s, ctx }) => {
  s.usuarios.gerardo.inactivo = true;
  await guardarSesionDe(ctx, s, "gerardo");
  const e = await abrir(p);
  await esperarQue(() => s.salidas.length > 0, 5000);
  const t = await texto(p);
  ok("ses-306-abrir-con-una-cuenta-desactivada", e === "login" && /ya no está activa|Ya no se entra con esta cuenta/.test(t) && soloLocales(s), `${e}; salidas ${s.salidas.join(" ") || "ninguna"}`);
});
await caso("ses-307-cambia-el-correo-y-conserva-la-cuenta", async ({ p, s }) => {
  // El 29-nov: Gerardo pasa a gerardo@sygma.mx con el mismo id. Quien ya estaba adentro no se entera: ni lo saca ni le cambia el perfil.
  await abrirYEntrar(p, s, "gerardo");
  s.usuarios.gerardo.email = "gerardo@sygma.mx";
  await p.reload();
  const e = await esperarEntrada(p);
  const v = await perfilGuardado(p);
  ok("ses-307-cambia-el-correo-y-conserva-la-cuenta", e === "app" && v?.username === "gerardo" && v?.role === "produccion" && s.salidas.length === 0, `${e}; perfil ${JSON.stringify(v)}; salidas ${s.salidas.join(" ") || "ninguna"}`);
});
await caso("ses-308-salir-y-entrar-con-otra-cuenta-en-el-mismo-navegador", async ({ p, s }) => {
  await abrirYEntrar(p, s, "karla");
  await p.getByRole("button", { name: "Salir", exact: true }).click();
  await esperarLogin(p);
  const e = await entrar(p, s, "gerardo");
  const v = await perfilGuardado(p);
  ok("ses-308-salir-y-entrar-con-otra-cuenta-en-el-mismo-navegador", e === "app" && v?.username === "gerardo" && v?.role === "produccion", `${e}; perfil ${JSON.stringify(v)}`);
});
await caso("ses-309-la-pantalla-de-entrar-no-pide-ningun-perfil", async ({ p, s }) => {
  const e = await abrir(p);
  await new Promise(r => setTimeout(r, 800));
  ok("ses-309-la-pantalla-de-entrar-no-pide-ningun-perfil", e === "login" && s.perfiles === 0, `${e}; pidió ${s.comoPidioPerfil.join(", ") || "nada"}`);
});
await caso("ses-310-la-base-no-contesta-el-perfil-al-entrar", async ({ p, s }) => {
  s.perfil = "falla";
  await abrir(p);
  const e = await entrar(p, s, "karla");
  const t = await texto(p);
  ok("ses-310-la-base-no-contesta-el-perfil-al-entrar", e === "login" && /no se pudo comprobar/i.test(t) && !/incorrect|ya no está activa/i.test(t) && soloLocales(s), `${e}; «${t.slice(0, 120)}»`);
});
await caso("ses-311-sin-red-el-perfil-al-abrir-no-saca-a-nadie", async ({ p, s, ctx }) => {
  s.perfil = "red";
  await guardarSesionDe(ctx, s, "karla");
  await p.goto(BASE + "/");
  const hay = await p.getByRole("button", { name: "Reintentar" }).waitFor({ state: "visible", timeout: 30000 }).then(() => true, () => false);
  const guardada = await sesionGuardada(p);
  s.perfil = "ok";
  if (hay) await p.getByRole("button", { name: "Reintentar" }).click();
  const e = await esperarEntrada(p);
  ok("ses-311-sin-red-el-perfil-al-abrir-no-saca-a-nadie", hay && guardada && s.salidas.length === 0 && e === "app", `«Reintentar» ${hay}; guardada ${guardada}; salidas ${s.salidas.join(" ") || "ninguna"}; después ${e}`);
});

// ── v10.84.190, vuelta 2: por donde no se diseñó ──
await caso("ses-312-le-cambian-el-rol-y-al-recargar-manda-el-nuevo", async ({ p, s }) => {
  await abrirYEntrar(p, s, "gerardo");
  s.usuarios.gerardo.role = "visor";
  await p.reload();
  const e = await esperarEntrada(p);
  const v = await perfilGuardado(p);
  ok("ses-312-le-cambian-el-rol-y-al-recargar-manda-el-nuevo", e === "app" && v?.role === "visor", `${e}; perfil ${JSON.stringify(v)}`);
});
await caso("ses-313-la-app-subio-antes-que-la-base-al-abrir-no-saca-a-nadie", async ({ p, s, ctx }) => {
  s.perfil = "no-existe";
  await guardarSesionDe(ctx, s, "karla");
  await p.goto(BASE + "/");
  const hay = await p.getByRole("button", { name: "Reintentar" }).waitFor({ state: "visible", timeout: 30000 }).then(() => true, () => false);
  const guardada = await sesionGuardada(p);
  ok("ses-313-la-app-subio-antes-que-la-base-al-abrir-no-saca-a-nadie", hay && guardada && s.salidas.length === 0, `«Reintentar» ${hay}; guardada ${guardada}; salidas ${s.salidas.join(" ") || "ninguna"}`);
});
await caso("ses-314-la-app-subio-antes-que-la-base-al-entrar-no-dice-que-la-desactivaron", async ({ p, s }) => {
  s.perfil = "no-existe";
  await abrir(p);
  const e = await entrar(p, s, "karla");
  const t = await texto(p);
  ok("ses-314-la-app-subio-antes-que-la-base-al-entrar-no-dice-que-la-desactivaron", e === "login" && /no se pudo comprobar/i.test(t) && !/ya no está activa|incorrect/i.test(t) && soloLocales(s), `${e}; «${t.slice(0, 120)}»`);
});
await caso("ses-315-la-base-contesta-sin-nada", async ({ p, s }) => {
  s.perfil = "nulo";
  await abrir(p);
  const e = await entrar(p, s, "karla");
  const t = await texto(p);
  ok("ses-315-la-base-contesta-sin-nada", e === "login" && /ya no está activa|Ya no se entra con esta cuenta/.test(t) && soloLocales(s) && !(await sesionGuardada(p)), `${e}; «${t.slice(0, 120)}»`);
});
await caso("ses-316-dos-pestanas-otra-cuenta-la-segunda-no-toma-el-perfil-de-la-primera", async ({ p, s, nueva }) => {
  await abrirYEntrar(p, s, "karla");
  const antes = s.comoPidioPerfil.length;
  const b = await nueva();
  await b.goto(BASE + "/");
  const e = await esperarEntrada(b);
  const v = await perfilGuardado(b);
  ok("ses-316-dos-pestanas-otra-cuenta-la-segunda-no-toma-el-perfil-de-la-primera", e === "app" && v?.username === "karla" && s.comoPidioPerfil.length > antes, `${e}; ${JSON.stringify(v)}`);
});

// ════════════════════════ v10.84.191: también con el correo completo (paso 3 de una sola cuenta) ════════════════════════
const UID_KARLA_NUEVA = "00000000-0000-4000-8000-000000000030";
// El 29-nov: karla@sygma.mx (la cuenta de CobranzaFlow) con el renglón de PrintFlow de Karla, y la cuenta de antes sin renglón.
const ligarKarla = s => { s.usuarios.karla.sinPerfil = true; s.usuarios.karlaNueva = { uid: UID_KARLA_NUEVA, pass: "buena", role: "karla", display_name: "Karla", username: "karla", email: "karla@sygma.mx" }; };
const ultimoCorreo = s => s.correos[s.correos.length - 1];
const avisoDeEntrada = p => p.locator('[role="alert"]').first().innerText().catch(() => "");

await caso("ses-320-el-nombre-de-siempre-sigue-entrando", async ({ p, s }) => {
  await abrir(p);
  const e = await entrar(p, s, "gerardo");
  ok("ses-320-el-nombre-de-siempre-sigue-entrando", e === "app" && ultimoCorreo(s) === "gerardo@padillahnos.local", `${e}; a Auth le llegó ${ultimoCorreo(s)}`);
});
await caso("ses-321-el-nombre-con-mayusculas-y-espacios", async ({ p, s }) => {
  await abrir(p);
  const e = await entrar(p, s, "  GERARDO ");
  ok("ses-321-el-nombre-con-mayusculas-y-espacios", e === "app" && ultimoCorreo(s) === "gerardo@padillahnos.local", `${e}; a Auth le llegó ${ultimoCorreo(s)}`);
});
await caso("ses-322-con-el-correo-completo", async ({ p, s }) => {
  ligarKarla(s);
  await abrir(p);
  const e = await entrar(p, s, "karla@sygma.mx");
  const v = await perfilGuardado(p);
  ok("ses-322-con-el-correo-completo", e === "app" && ultimoCorreo(s) === "karla@sygma.mx" && v?.username === "karla" && v?.role === "karla", `${e}; a Auth le llegó ${ultimoCorreo(s)}; perfil ${JSON.stringify(v)}`);
});
await caso("ses-323-el-correo-con-mayusculas-y-espacios", async ({ p, s }) => {
  ligarKarla(s);
  await abrir(p);
  const e = await entrar(p, s, "  Karla@SYGMA.mx ");
  ok("ses-323-el-correo-con-mayusculas-y-espacios", e === "app" && ultimoCorreo(s) === "karla@sygma.mx", `${e}; a Auth le llegó ${ultimoCorreo(s)}`);
});
await caso("ses-324-con-acento-como-se-llaman", async ({ p, s }) => {
  // Noemí y Germán escriben su nombre como se escribe; el correo no lleva acentos
  s.usuarios.noemi.email = "noemi@sygma.mx";
  await abrir(p);
  const e1 = await entrar(p, s, "Noemí@sygma.mx");
  const c1 = ultimoCorreo(s);
  await p.getByRole("button", { name: "Salir", exact: true }).click().catch(() => {});
  await esperarLogin(p);
  const e2 = await entrar(p, s, "Germán");
  ok("ses-324-con-acento-como-se-llaman", e1 === "app" && c1 === "noemi@sygma.mx" && e2 === "app" && ultimoCorreo(s) === "german@padillahnos.local", `${e1} con ${c1}; ${e2} con ${ultimoCorreo(s)}`);
});
await caso("ses-325-correo-bueno-sin-printflow", async ({ p, s }) => {
  // Lucero o Manuel: su contraseña está bien y no tienen PrintFlow. No es «la desactivaron», y no se le cierra nada más que aquí.
  s.usuarios.lucero = { uid: "00000000-0000-4000-8000-000000000021", pass: "buena", role: "tesoreria", display_name: "Lucero", email: "lucero@sygma.mx", sinPerfil: true };
  await abrir(p);
  const e = await entrar(p, s, "lucero@sygma.mx");
  await esperarQue(() => s.salidas.length > 0, 5000);
  const t = await texto(p);
  ok("ses-325-correo-bueno-sin-printflow", e === "login" && /no tiene PrintFlow/.test(t) && !/desactivaron|ya no está activa|incorrect/i.test(t) && soloLocales(s) && s.salidas.length >= 1 && !(await sesionGuardada(p)),
    `${e}; salidas ${s.salidas.join(" ") || "ninguna"}; «${t.slice(0, 160)}»`);
});
await caso("ses-326-correo-con-contrasena-mala", async ({ p, s }) => {
  ligarKarla(s);
  await abrir(p);
  const e = await entrar(p, s, "karla@sygma.mx", "mala");
  const t = await avisoDeEntrada(p);
  ok("ses-326-correo-con-contrasena-mala", e === "login" && /correo o contraseña incorrectos/i.test(t) && s.salidas.length === 0, `${e}; «${t}»`);
});
await caso("ses-327-el-correo-de-antes-completo", async ({ p, s }) => {
  await abrir(p);
  const e = await entrar(p, s, "karla@padillahnos.local");
  ok("ses-327-el-correo-de-antes-completo", e === "app" && ultimoCorreo(s) === "karla@padillahnos.local", `${e}; a Auth le llegó ${ultimoCorreo(s)}`);
});
// Los datos raros del catálogo de break-ui: nada truena, Auth contesta lo suyo y lo que trae @ nunca se le pega el dominio de antes.
for (const [i, raro] of [
  ["a", "a@b.co"],
  ["b", "bartholomew.fitzgerald@northwind-industries-holdings.example.com"],
  ["c", "first.last+billing-notifications@example.com"],
  ["d", "@sygma.mx"],
  ["e", "karla@"],
  ["f", "<script>alert(1)</script>@sygma.mx"],
  ["g", "🦊@sygma.mx"],
  ["h", "نور@sygma.mx"],
  ["i", "a@b@c.example.com"],
  ["j", "x".repeat(2000) + "@sygma.mx"],
].map(([k, v]) => [k, v])) {
  await caso("ses-328-" + i + "-dato-raro", async ({ p, s }) => {
    await abrir(p);
    const e = await entrar(p, s, raro);
    const t = await avisoDeEntrada(p);
    const c = String(ultimoCorreo(s) || "");
    const cabe = await p.locator(LOGIN).first().evaluate(el => { const r = el.getBoundingClientRect(); return r.right <= document.documentElement.clientWidth && document.documentElement.scrollWidth <= document.documentElement.clientWidth; });
    ok("ses-328-" + i + "-dato-raro", e === "login" && /incorrectos/i.test(t) && !c.endsWith("@padillahnos.local") && cabe, `${e}; «${t}»; a Auth: ${c.slice(0, 60)}; cabe ${cabe}`);
  });
}
await caso("ses-329-doble-enter-es-una-sola-entrada", async ({ p, s }) => {
  ligarKarla(s);
  await abrir(p);
  await p.locator(LOGIN).fill("karla@sygma.mx");
  const pass = p.getByPlaceholder("Contraseña");
  await pass.fill("buena");
  await p.evaluate(() => { const c = [...document.querySelectorAll('input[type="password"]')][0]; c.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); c.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
  const e = await esperarEntrada(p);
  ok("ses-329-doble-enter-es-una-sola-entrada", e === "app" && s.entradas === 1, `${e}; ${s.entradas} entradas a Auth`);
});
await caso("ses-330-doble-clic-en-entrar-es-una-sola-entrada", async ({ p, s }) => {
  ligarKarla(s);
  await abrir(p);
  await p.locator(LOGIN).fill("karla@sygma.mx");
  await p.getByPlaceholder("Contraseña").fill("buena");
  await p.evaluate(() => { const b = [...document.querySelectorAll("button")].find(x => x.textContent.trim() === "Entrar"); b.click(); b.click(); });
  const e = await esperarEntrada(p);
  ok("ses-330-doble-clic-en-entrar-es-una-sola-entrada", e === "app" && s.entradas === 1, `${e}; ${s.entradas} entradas a Auth`);
});
for (const [tam, viewport] of [["1366", { width: 1366, height: 768 }], ["1920", { width: 1920, height: 1080 }], ["390", { width: 390, height: 844 }]]) {
  await caso("ses-331-" + tam + "-la-pantalla-dice-que-se-puede-con-correo", async ({ p }) => {
    await abrir(p);
    const c = p.locator(LOGIN).first();
    const ph = await c.getAttribute("placeholder"), etiqueta = await texto(p);
    const atr = await c.evaluate(el => ({ ac: el.getAttribute("autocomplete"), cap: el.getAttribute("autocapitalize"), sp: el.getAttribute("spellcheck"), im: el.getAttribute("inputmode") }));
    const dentro = await c.evaluate(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; });
    ok("ses-331-" + tam + "-la-pantalla-dice-que-se-puede-con-correo", /correo/i.test(etiqueta) && /correo|@sygma\.mx/i.test(ph || "") && !/admin/i.test(ph || "") && atr.ac === "username" && atr.cap === "none" && atr.sp === "false" && dentro,
      `letrero «${ph}»; atributos ${JSON.stringify(atr)}; dentro ${dentro}`);
  }, { viewport });
}
await caso("ses-332-correo-sin-red", async ({ p, s }) => {
  ligarKarla(s);
  s.entrar = "red";
  await abrir(p);
  const e = await entrar(p, s, "karla@sygma.mx");
  const t = await avisoDeEntrada(p);
  ok("ses-332-correo-sin-red", e === "login" && /no se pudo conectar/i.test(t) && !/incorrect/i.test(t), `${e}; «${t}»`);
});
await caso("ses-333-el-dia-del-cambio-la-cuenta-de-antes-abierta-y-luego-la-nueva", async ({ p, s }) => {
  // Lunes 30-nov en la mañana: Karla abre con la sesión de su cuenta de antes, ya sin renglón; entra con la nueva y queda igual que antes.
  await abrirYEntrar(p, s, "karla");
  const antes = await perfilGuardado(p);
  ligarKarla(s);
  await p.reload();
  const e1 = await esperarEntrada(p);
  const e2 = e1 === "login" ? await entrar(p, s, "karla@sygma.mx") : e1;
  const v = await perfilGuardado(p);
  ok("ses-333-el-dia-del-cambio-la-cuenta-de-antes-abierta-y-luego-la-nueva", e1 === "login" && e2 === "app" && v?.username === antes?.username && v?.role === antes?.role && soloLocales(s), `${e1} → ${e2}; ${JSON.stringify(antes)} → ${JSON.stringify(v)}`);
});
await caso("ses-334-gerardo-cambio-de-correo-con-el-nombre-ya-no-y-con-el-correo-si", async ({ p, s }) => {
  // El 29-nov, a Gerardo (el mismo id y la misma contraseña): el nombre le pega el dominio de antes y Auth ya no lo conoce; el correo nuevo entra
  s.usuarios.gerardo.email = "gerardo@sygma.mx";
  await abrir(p);
  const e1 = await entrar(p, s, "gerardo");
  const t = await avisoDeEntrada(p);
  const e2 = await entrar(p, s, "gerardo@sygma.mx");
  const v = await perfilGuardado(p);
  ok("ses-334-gerardo-cambio-de-correo-con-el-nombre-ya-no-y-con-el-correo-si", e1 === "login" && /incorrectos/i.test(t) && e2 === "app" && v?.username === "gerardo", `${e1} «${t}» → ${e2}; ${JSON.stringify(v)}`);
});

// ── v10.84.191, vuelta 2: por donde no se diseñó ──
await caso("ses-335-sin-escribir-nada-de-verdad", async ({ p, s }) => {
  await abrir(p);
  await p.locator(LOGIN).fill("     ");
  await p.getByPlaceholder("Contraseña").fill("buena");
  await p.getByRole("button", { name: "Entrar" }).click();
  await new Promise(r => setTimeout(r, 400));
  const t = await avisoDeEntrada(p);
  ok("ses-335-sin-escribir-nada-de-verdad", s.entradas === 0 && /usuario o correo/i.test(t), `${s.entradas} entradas a Auth; «${t}»`);
});
await caso("ses-336-la-contrasena-va-tal-cual", async ({ p, s }) => {
  // A las contraseñas no se les quitan espacios ni mayúsculas: lo que se recorta es sólo el correo.
  ligarKarla(s);
  s.usuarios.karlaNueva.pass = " Con Espacios ";
  await abrir(p);
  const e = await entrar(p, s, "karla@sygma.mx", " Con Espacios ");
  ok("ses-336-la-contrasena-va-tal-cual", e === "app", e);
});
await caso("ses-337-se-equivoca-y-vuelve-a-intentar", async ({ p, s }) => {
  ligarKarla(s);
  await abrir(p);
  const e1 = await entrar(p, s, "karla@sygma.mx", "mala");
  const e2 = await entrar(p, s, "karla@sygma.mx", "buena");
  ok("ses-337-se-equivoca-y-vuelve-a-intentar", e1 === "login" && e2 === "app" && s.entradas === 2, `${e1} → ${e2}; ${s.entradas} entradas`);
});
await caso("ses-338-enter-otra-vez-con-auth-lento", async ({ p, s }) => {
  ligarKarla(s);
  s.retrasoAuth = 1500;
  await abrir(p);
  await p.locator(LOGIN).fill("karla@sygma.mx");
  const pass = p.getByPlaceholder("Contraseña");
  await pass.fill("buena");
  await pass.press("Enter");
  await new Promise(r => setTimeout(r, 500));
  await pass.press("Enter").catch(() => {});
  const e = await esperarEntrada(p);
  ok("ses-338-enter-otra-vez-con-auth-lento", e === "app" && s.entradas === 1, `${e}; ${s.entradas} entradas a Auth`);
});
await caso("ses-339-demasiados-intentos-con-correo", async ({ p, s }) => {
  ligarKarla(s);
  s.entrar = "muchos";
  await abrir(p);
  const e = await entrar(p, s, "karla@sygma.mx");
  const t = await avisoDeEntrada(p);
  ok("ses-339-demasiados-intentos-con-correo", e === "login" && /demasiados intentos/i.test(t) && !/incorrect/i.test(t), `${e}; «${t}»`);
});
await caso("ses-340-de-una-cuenta-sin-printflow-a-la-de-siempre", async ({ p, s }) => {
  s.usuarios.lucero = { uid: "00000000-0000-4000-8000-000000000021", pass: "buena", role: "tesoreria", display_name: "Lucero", email: "lucero@sygma.mx", sinPerfil: true };
  await abrir(p);
  const e1 = await entrar(p, s, "lucero@sygma.mx");
  const e2 = await entrar(p, s, "karla");
  const t = await texto(p), v = await perfilGuardado(p);
  ok("ses-340-de-una-cuenta-sin-printflow-a-la-de-siempre", e1 === "login" && e2 === "app" && v?.username === "karla" && !/todavía no tiene PrintFlow/.test(t), `${e1} → ${e2}; ${JSON.stringify(v)}`);
});
await caso("ses-341-rol-de-otra-app-con-correo", async ({ p, s }) => {
  // Arturo, después del cambio: arturo@sygma.mx y su rol es de Almacén. Lo dice como siempre, y no se le cierra Almacén.
  s.usuarios.arturo = { uid: "00000000-0000-4000-8000-000000000022", pass: "buena", role: "almacen", display_name: "Arturo", username: "arturo", email: "arturo@sygma.mx" };
  await abrir(p);
  const e = await entrar(p, s, "arturo@sygma.mx");
  await esperarQue(() => s.salidas.length > 0, 5000);
  const t = await texto(p);
  ok("ses-341-rol-de-otra-app-con-correo", e === "login" && /no tiene acceso a PrintFlow/i.test(t) && soloLocales(s), `${e}; salidas ${s.salidas.join(" ") || "ninguna"}; «${t.slice(0, 120)}»`);
});

// ════════════════════════ v10.84.196: lo que dice la pantalla de entrar desde el 29-nov (paso 5 de una sola cuenta; docs/una-sola-cuenta/paso5_pantallas.md) ════════════════════════
// Ese domingo los usuarios de siempre (nombre@padillahnos.local) dejan de existir en Auth: la app no rechaza el nombre (la cuenta de pruebas lo sigue usando), pero lo que
// se lee dice cómo se entra ahora, con el correo de esa persona: secretaria es Lupita y admin es Marcelo. Lo raro no inventa un correo.
const COMO_SE_ENTRA = c => new RegExp("Ahora se entra con tu correo completo: " + c.replace(/[.@]/g, m => "\\" + m));
const etiquetas = p => p.evaluate(() => [...document.querySelectorAll("label")].map(l => l.textContent.trim()));
const cabeEnPantalla = p => p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
for (const [tam, viewport] of [["1366", { width: 1366, height: 768 }], ["390", { width: 390, height: 844 }]]) {
  await caso("ses-350-" + tam + "-la-casilla-dice-correo", async ({ p }) => {
    await abrir(p);
    const l = await etiquetas(p), ph = await p.locator(LOGIN).first().getAttribute("placeholder");
    ok("ses-350-" + tam + "-la-casilla-dice-correo", l.includes("Correo") && !l.some(x => /usuario/i.test(x)) && ph === "Ej: gerardo@sygma.mx" && await cabeEnPantalla(p), `${JSON.stringify(l)} · «${ph}»`);
  }, { viewport });
}
await caso("ses-351-el-nombre-que-ya-no-existe-dice-como-se-entra", async ({ p, s }) => {
  s.usuarios.gerardo.email = "gerardo@sygma.mx";   // el 29-nov: la misma cuenta, con su correo nuevo
  await abrir(p);
  const e = await entrar(p, s, "gerardo");
  const t = await avisoDeEntrada(p);
  ok("ses-351-el-nombre-que-ya-no-existe-dice-como-se-entra", e === "login" && /Usuario o contraseña incorrectos/.test(t) && COMO_SE_ENTRA("gerardo@sygma.mx").test(t), `${e}; «${t}»`);
});
await caso("ses-352-secretaria-y-admin-dicen-el-correo-de-quien-son", async ({ p, s }) => {
  await abrir(p);
  const e1 = await entrar(p, s, "secretaria"); const t1 = await avisoDeEntrada(p);
  const e2 = await entrar(p, s, "Admin"); const t2 = await avisoDeEntrada(p);
  ok("ses-352-secretaria-y-admin-dicen-el-correo-de-quien-son", e1 === "login" && COMO_SE_ENTRA("lupita@sygma.mx").test(t1) && e2 === "login" && COMO_SE_ENTRA("marcelo@sygma.mx").test(t2), `«${t1}» · «${t2}»`);
});
await caso("ses-353-con-acento-mayusculas-y-espacios", async ({ p, s }) => {
  s.usuarios.noemi.email = "noemi@sygma.mx";
  await abrir(p);
  const e = await entrar(p, s, "  Noemí ");
  const t = await avisoDeEntrada(p);
  ok("ses-353-con-acento-mayusculas-y-espacios", e === "login" && COMO_SE_ENTRA("noemi@sygma.mx").test(t), `${e}; «${t}»`);
});
await caso("ses-354-la-cuenta-de-antes-ya-sin-renglon-al-entrar", async ({ p, s }) => {
  // Karla ya ligada: su cuenta de antes sigue en Auth (hasta apagarla) y su contraseña está bien, pero el renglón ya es de karla@sygma.mx
  ligarKarla(s);
  await abrir(p);
  const e = await entrar(p, s, "karla");
  await esperarQue(() => s.salidas.length > 0, 5000);
  const t = await avisoDeEntrada(p);
  ok("ses-354-la-cuenta-de-antes-ya-sin-renglon-al-entrar", e === "login" && /Ya no se entra con esta cuenta/.test(t) && COMO_SE_ENTRA("karla@sygma.mx").test(t) && !/desactivaron|incorrect/i.test(t) && soloLocales(s) && !(await sesionGuardada(p)),
    `${e}; salidas ${s.salidas.join(" ") || "ninguna"}; «${t}»`);
});
await caso("ses-355-la-cuenta-de-antes-abierta-dice-como-se-entra", async ({ p, s, ctx }) => {
  ligarKarla(s);
  await guardarSesionDe(ctx, s, "karla");
  const e = await abrir(p);
  await esperarQue(() => s.salidas.length > 0, 5000);
  const t = await texto(p);
  ok("ses-355-la-cuenta-de-antes-abierta-dice-como-se-entra", e === "login" && /Ya no se entra con esta cuenta/.test(t) && COMO_SE_ENTRA("karla@sygma.mx").test(t) && soloLocales(s), `${e}; salidas ${s.salidas.join(" ") || "ninguna"}; «${t.slice(0, 220)}»`);
});
await caso("ses-356-correo-bueno-sin-printflow-desde-el-29", async ({ p, s }) => {
  s.usuarios.lucero = { uid: "00000000-0000-4000-8000-000000000021", pass: "buena", role: "tesoreria", display_name: "Lucero", email: "lucero@sygma.mx", sinPerfil: true };
  await abrir(p);
  const e = await entrar(p, s, "lucero@sygma.mx");
  await esperarQue(() => s.salidas.length > 0, 5000);
  const t = await avisoDeEntrada(p);
  ok("ses-356-correo-bueno-sin-printflow-desde-el-29", e === "login" && /esa cuenta no tiene PrintFlow\. Si debería, pídele a Marcelo que te dé acceso\./.test(t) && !/todavía|usuario de siempre/i.test(t) && soloLocales(s), `${e}; «${t}»`);
});
await caso("ses-357-sin-pasar-y-con-la-contrasena-mala", async ({ p, s }) => {
  // alguien que el 29-nov se quedó con su cuenta de antes (no entró con la nueva): con el nombre y la contraseña mala, las dos cosas
  await abrir(p);
  const e = await entrar(p, s, "karla", "mala");
  const t = await avisoDeEntrada(p);
  ok("ses-357-sin-pasar-y-con-la-contrasena-mala", e === "login" && /Usuario o contraseña incorrectos/.test(t) && COMO_SE_ENTRA("karla@sygma.mx").test(t) && s.salidas.length === 0, `${e}; «${t}»`);
});
for (const [i, raro] of [["a", "🦊"], ["b", "a"], ["c", "gerardo smith"], ["d", "<script>alert(1)</script>"], ["e", "نور"], ["f", "x".repeat(300)]]) {
  await caso("ses-358-" + i + "-lo-raro-no-inventa-un-correo", async ({ p, s }) => {
    await abrir(p);
    const e = await entrar(p, s, raro);
    const t = await avisoDeEntrada(p);
    ok("ses-358-" + i + "-lo-raro-no-inventa-un-correo", e === "login" && /Ahora se entra con tu correo completo: nombre@sygma\.mx/.test(t) && !t.includes(raro.slice(0, 20) + "@sygma.mx") && await cabeEnPantalla(p), `${e}; «${t.slice(0, 160)}»`);
  });
}
await caso("ses-359-a-390-el-aviso-cabe-con-un-correo-largo", async ({ p, s }) => {
  await abrir(p);
  const e = await entrar(p, s, "bartholomew.fitzgerald-montenegro");
  const t = await avisoDeEntrada(p);
  const aviso = await p.locator('[role="alert"]').first().evaluate(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= document.documentElement.clientWidth; }).catch(() => false);
  ok("ses-359-a-390-el-aviso-cabe-con-un-correo-largo", e === "login" && COMO_SE_ENTRA("bartholomew.fitzgerald-montenegro@sygma.mx").test(t) && aviso && await cabeEnPantalla(p), `${e}; dentro ${aviso}; «${t}»`);
}, { viewport: { width: 390, height: 844 } });

// ── v10.84.208 — la letra de lo que sale a <body> (las ventanas en un portal): la de la app, Geist. Van aquí, antes de la parte 6, porque ses-532 las usa
//   («Pon tu contraseña nueva») y las ses-752 a 758 también («No es de esta orden»). Ningún banco lo podía ver: su página pone Geist en <body>.
const LETRA_APP = /^\s*["']?Geist( Mono)?["']?\s*(,|$)/;
const letraDe = loc => loc.evaluate(el => getComputedStyle(el).fontFamily, null, { timeout: 3000 }).catch(() => "(no está)");
// lo que se ve fuera de la raíz de la app (lo que sale a <body>) en otra letra: «etiqueta «texto» (su letra)»
const fueraDeLaLetra = p => p.evaluate(() => {
  const raiz = document.getElementById("root"), malos = [];
  for (const el of document.body.querySelectorAll("*")) {
    if ((raiz && raiz.contains(el)) || ["SCRIPT", "STYLE", "LINK", "NOSCRIPT"].includes(el.tagName)) continue;
    const propio = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();
    if (!propio || !el.getClientRects().length) continue;
    const f = getComputedStyle(el).fontFamily;
    if (!/^\s*["']?Geist( Mono)?["']?\s*(,|$)/.test(f)) malos.push(el.tagName.toLowerCase() + " «" + propio.slice(0, 28) + "» (" + f + ")");
  }
  return malos;
}).catch(e => ["(no se pudo medir: " + String(e.message).split("\n")[0] + ")"]);

// ── v10.84.197 — «Pon tu contraseña nueva» (SESION_PARTE=6, desde ses-500): los casos de las cinco apps (contrasena-casos.mjs), con la app real de
//   aquí y la Supabase de mentira de esta tanda. Karla entra con su contraseña; el caso recarga y la marca llega por Auth (lo contesta el caso, que
//   también hace de Auth al cambiarla y de la función de la base al quitar la marca). Nada sale a producción.
if (!PARTE || PARTE === "6") {
  await casosDeContrasena({
    ok: (id, c, desc, det) => ok(id, c, det ? desc + " · " + det : desc),
    adentro: async p => (await estado(p)) === "app",
    enEntrar: async p => (await estado(p)) === "login",
    abrir: async ({ viewport, movil, colorScheme, nombre }) => {
      const s = simulada();
      const ctx = await browser.newContext({ viewport, isMobile: !!movil, hasTouch: !!movil, colorScheme });
      await ctx.addInitScript(() => { for (const r of ["admin", "karla", "secretaria", "vendedor", "produccion", "preprensa", "german", "visor", "almacen"]) { try { localStorage.setItem("pf-welcome-" + r, "true"); } catch { /* sin almacenamiento */ } } });
      await rutear(ctx, s);
      const errs = [];
      const p = await ctx.newPage(); p.setDefaultTimeout(10000);
      p.on("pageerror", e => errs.push("pageerror: " + e.message));
      try { await abrirYEntrar(p, s, "karla"); } catch (e) { await ctx.close().catch(() => {}); throw e; }   // v10.84.213 — sin dejar el contexto abierto
      return { page: p, salidas: s.salidas, cerrar: async () => { if (errs.length) ok(nombre + "-errores", false, errs.join(" | ").slice(0, 300)); await ctx.close(); } };
    },
  }, { prefijo: "ses-5", junta: "", celular: true, solo: process.env.SOLO ? new RegExp(process.env.SOLO) : null });

  // Los de PrintFlow (la vuelta 2: por donde no se diseñó). Con la marca en la cuenta, como los de arriba.
  const dialogoPF = p => p.getByRole("dialog", { name: /contraseña nueva/i });
  const conLaMarca = async (nombre, fn) => {
    if (process.env.SOLO && !new RegExp(process.env.SOLO).test(nombre)) return;
    const s = simulada();
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    await ctx.addInitScript(() => { for (const r of ["admin", "karla", "secretaria", "vendedor", "produccion", "preprensa", "german", "visor", "almacen"]) { try { localStorage.setItem("pf-welcome-" + r, "true"); } catch { /* sin almacenamiento */ } } });
    await rutear(ctx, s);
    const p = await ctx.newPage(); p.setDefaultTimeout(10000);
    const errs = []; p.on("pageerror", e => errs.push("pageerror: " + e.message));
    try {
      await abrirYEntrar(p, s, "karla");
      const srv = nuevoServidor();
      await instalar(p, srv);
      await p.reload({ waitUntil: "domcontentloaded" });
      await dialogoPF(p).waitFor({ timeout: 15000 });
      await fn(p, s, srv);
    } catch (e) { ok(nombre, false, "la prueba se cayó: " + String(e?.message || e).split("\n")[0]); }
    if (errs.length) ok(nombre + "-errores", false, errs.join(" | ").slice(0, 300));
    await ctx.close();
  };
  await conLaMarca("ses-530", async (p, s) => {
    // sale sin ponerla y vuelve a entrar con su contraseña: la marca sigue, así que se la vuelve a pedir; y la entrada deja que el navegador llene la guardada
    await dialogoPF(p).getByRole("button", { name: "Salir" }).click();
    const e0 = await esperarEntrada(p);
    const llenable = await p.evaluate(() => ({ correo: document.querySelector('input[autocomplete="username"]')?.getAttribute("autocomplete"), contrasena: document.querySelector('input[type="password"]')?.getAttribute("autocomplete") }));
    ok("ses-530b", e0 === "login" && llenable.correo === "username" && llenable.contrasena === "current-password", "la pantalla de entrar deja que el navegador llene la contraseña que guardó (username y current-password) · " + JSON.stringify(llenable));
    await entrar(p, s, "karla");
    const otraVez = await dialogoPF(p).isVisible().catch(() => false) || await dialogoPF(p).waitFor({ timeout: 10000 }).then(() => true, () => false);
    ok("ses-530", otraVez && soloLocales(s), "si sale sin ponerla y vuelve a entrar, se la vuelve a pedir (la marca no se va hasta que la cambia); la salida fue sólo de aquí · salidas " + JSON.stringify(s.salidas));
  });
  await conLaMarca("ses-531", async p => {
    // al terminar, PrintFlow lo dice con su aviso de siempre y la app se usa
    const casillas = dialogoPF(p).locator('input[autocomplete="new-password"]');
    await casillas.nth(0).fill("Listo-2026"); await casillas.nth(1).fill("Listo-2026");
    await dialogoPF(p).getByRole("button", { name: "Guardar y entrar" }).click();
    const seFue = await dialogoPF(p).waitFor({ state: "hidden", timeout: 10000 }).then(() => true, () => false);
    const aviso = await p.getByText("Listo: ya quedó tu contraseña nueva.").first().waitFor({ timeout: 5000 }).then(() => true, () => false);
    ok("ses-531", seFue && aviso && (await estado(p)) === "app", "al terminar, PrintFlow lo dice con su aviso («Listo: ya quedó tu contraseña nueva.») y la app se usa · se fue " + seFue + " · aviso " + aviso);
  });
  // v10.84.208 — la otra ventana que sale a <body>: también en la letra de la app (la vuelta 1 de la letra; ésta ya la ponía en su contenedor y pasaba)
  await conLaMarca("ses-532", async p => {
    const d = dialogoPF(p);
    const vistas = [["el título", await letraDe(d.locator("#pon-la-tuya-titulo"))], ["la explicación", await letraDe(d.locator("#pon-la-tuya-que"))], ["«Guardar y entrar»", await letraDe(d.getByRole("button", { name: "Guardar y entrar" }))]];
    const malos = await fueraDeLaLetra(p);
    ok("ses-532", vistas.every(([, f]) => LETRA_APP.test(f)) && malos.length === 0, "«Pon tu contraseña nueva» (la otra ventana que sale a <body>) en la letra de la app: " + vistas.map(([k, f]) => k + " en " + f).join(", ") + " · lo de <body> en otra letra: " + (malos.length ? malos.slice(0, 3).join(" · ") : "nada"));
  });
}

// ── v10.84.200 — los encabezados de seguridad, con la app REAL (Marcelo, 3-dic-2026: «sí, agrega los encabezados de seguridad»). El servidor de esta tanda
//   manda los de vercel.json, como Vercel (scripts/encabezados-vercel.mjs), así que todas las ses-* corren con ellos. Vuelta 1, escrita ANTES del cambio y
//   corrida contra la v10.84.199 (sin vercel.json). En la parte 6 (desde ses-500).
await caso("ses-540-la-app-se-sirve-con-los-encabezados-de-produccion-y-se-entra", async ({ p, s }) => {
  const vistas = [];
  p.on("response", r => { if (r.url().startsWith(BASE + "/")) vistas.push(r); });
  await abrirYEntrar(p, s);
  const adentro = (await estado(p)) === "app";
  const mal = [];
  for (const r of vistas) {
    const h = await r.allHeaders().catch(() => ({}));
    const f = faltan(k => h[k]);
    if (f.length) mal.push(new URL(r.url()).pathname + ": " + f.join(", "));
  }
  ok("ses-540-la-app-se-sirve-con-los-encabezados-de-produccion-y-se-entra", adentro && vistas.length >= 2 && mal.length === 0,
    `${adentro ? "entró" : "NO entró"}; ${vistas.length} archivos de la app; ${mal.length ? mal.length + " sin los encabezados, como " + mal.slice(0, 2).join(" · ") : "todos con los cinco"}`);
});
await caso("ses-541-otra-pagina-no-puede-meter-printflow-en-un-marco", async ({ p }) => {
  // «otro sitio» (otro puerto: otro origen) con PrintFlow en un marco. Con X-Frame-Options: DENY el navegador no la pinta; sin él se veía la pantalla de
  //   entrar dentro del marco, y una página de fuera podía taparla con otra cosa para que alguien le diera clic sin saberlo.
  const { createServer } = await import("node:http");
  const otro = createServer((q, r) => { r.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    r.end(`<!doctype html><meta charset="utf-8"><title>otro sitio</title><p>otro sitio</p><iframe src="${BASE}/" style="width:900px;height:600px;border:0"></iframe>`); });
  await new Promise(r => otro.listen(0, "127.0.0.1", r));
  const OTRO = `http://127.0.0.1:${otro.address().port}`;
  try {
    await p.route(u => u.origin === OTRO, r => r.continue());   // (rutear corta lo que no es la app ni la base simulada: esta página sí pasa)
    const negados = [];
    p.on("console", m => { if (/X-Frame-Options|Refused to display/i.test(m.text())) negados.push(m.text().slice(0, 120)); });
    await p.goto(OTRO + "/");
    const veredicto = async () => {
      if (negados.length) return "no la pintó";
      const f = p.frames().find(x => x !== p.mainFrame());
      if (!f) return "sin marco";
      if (/^chrome-error:/.test(f.url())) return "no la pintó";
      return (await f.$("input, button").catch(() => null)) ? "la pintó" : "cargando";
    };
    let v = await veredicto();
    for (let i = 0; i < 60 && (v === "sin marco" || v === "cargando"); i++) { await p.waitForTimeout(250); v = await veredicto(); }
    ok("ses-541-otra-pagina-no-puede-meter-printflow-en-un-marco", v === "no la pintó", `el marco: ${v}${negados.length ? " («" + negados[0] + "»)" : ""}`);
  } finally {
    otro.closeAllConnections?.();
    await new Promise(r => otro.close(() => r()));
  }
});
await caso("ses-542-a-otro-sitio-solo-le-llega-el-dominio-de-printflow", async ({ p, s }) => {
  // vuelta 2, por donde no se diseñó: Referrer-Policy strict-origin-when-cross-origin. Lo que PrintFlow le pide a otro sitio (una foto, un enlace) dice de dónde
  //   viene sólo con el dominio: ni la ruta ni lo de después del «?», donde podría ir un folio o un cliente. Es lo que el navegador ya hacía; ahora queda
  //   escrito y vigilado (un «unsafe-url» lo mandaría todo).
  const { createServer } = await import("node:http");
  const llegaron = [];
  const otro = createServer((q, r) => { llegaron.push(q.headers.referer || "(sin referer)"); r.writeHead(204); r.end(); });
  await new Promise(r => otro.listen(0, "127.0.0.1", r));
  const OTRO = `http://127.0.0.1:${otro.address().port}`;
  try {
    await p.route(u => u.origin === OTRO, r => r.continue());   // (rutear corta lo que no es la app ni la base simulada: este sitio sí pasa)
    await abrirYEntrar(p, s);
    await p.evaluate(() => history.replaceState(null, "", "/?orden=P-0735&cliente=Fern%C3%A1ndez"));
    await p.evaluate(u => fetch(u, { mode: "no-cors" }).catch(() => {}), OTRO + "/foto.png");
    await esperarQue(() => llegaron.length > 0, 5000);
    ok("ses-542-a-otro-sitio-solo-le-llega-el-dominio-de-printflow", llegaron.length > 0 && llegaron.every(x => x === BASE + "/"), `llegó: ${llegaron.join(", ") || "nada"}`);
  } finally {
    otro.closeAllConnections?.();
    await new Promise(r => otro.close(() => r()));
  }
});
// ════════════════════════ v10.84.203: la evidencia de cada autorización del cliente (ISO 9001 8.2.3 y 8.6; Marcelo, 13-dic, por Central) ════════════════════════
// En la etapa 1 de la certificación (10-dic) el auditor pidió la evidencia de las aprobaciones de las pruebas. Lo medido del 30-nov al 11-dic: 38 autorizaciones
//   (11 «aprobó la prueba», 18 «sin ver prueba», 7 reimpresiones, 2 con prueba de color); de las 29 con canal, 17 por correo, 7 por WhatsApp, 5 en persona y
//   ninguna por teléfono. Lo que debería pasar (decidido antes del código, por lo que significa para Noemí y para el auditor):
//   · al registrar cómo autorizó el cliente se adjunta la evidencia (la foto de la prueba firmada, el PDF o la captura del correo o del WhatsApp: con la cámara,
//     con un archivo o con Ctrl+V), o se dice «La subo después» y la orden queda «Falta la evidencia» hasta que alguien la agregue (su detalle o «Evidencias»);
//   · la reimpresión no la pide; «Teléfono» ya no se ofrece (los Términos, VEN-D-03 5.2, aceptan firmada, correo o WhatsApp) y lo ya registrado se sigue leyendo;
//   · «Firmó la prueba en papel» dice quién del cliente firmó y quién la llevó (un vendedor de la lista o un nombre escrito);
//   · «Cliente Aprobó» (después de la prueba de color) pregunta lo mismo, y «Enviar Prueba al Cliente» (también Pre-prensa) pregunta con quién va;
//   · todo va a su propio depósito privado (evidencias-autorizacion), nunca a order-files (ahí se achica a los 30 días y se borra con la orden): la foto achicada
//     en el navegador (unos 2000 px), el PDF tal cual, y la base la registra con su huella (evidencia_agregar). Un archivo equivocado no se borra: «No es de esta
//     orden», con su porqué (evidencia_no_es_de_esta_orden).
//   Vuelta 1: escritas antes del código (SESION_PARTE=7, desde ses-600).
const { createHash } = await import("node:crypto");
const zlib = await import("node:zlib");
const BUCKET_EV = "evidencias-autorizacion";
const huellaDe = b => createHash("sha256").update(b).digest("hex");
// una imagen de verdad, sin librerías (un PNG con su CRC): el navegador la decodifica y la app la achica
const crc32 = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return b => { let c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
function pngDe(ancho, alto, [r, g, b] = [200, 40, 40]) {
  const fila = Buffer.alloc(1 + ancho * 3); for (let x = 0; x < ancho; x++) { fila[1 + x * 3] = r; fila[2 + x * 3] = (g + (x >> 4)) & 255; fila[3 + x * 3] = (b + x) & 255; }
  const crudo = Buffer.concat(Array.from({ length: alto }, () => fila));
  const trozo = (tipo, datos) => { const l = Buffer.alloc(4); l.writeUInt32BE(datos.length); const td = Buffer.concat([Buffer.from(tipo), datos]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(ancho, 0); ihdr.writeUInt32BE(alto, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo("IHDR", ihdr), trozo("IDAT", zlib.deflateSync(crudo)), trozo("IEND", Buffer.alloc(0))]);
}
// lo que mide un JPEG (su marca SOF), para saber a cuánto lo achicó la app
function medidasJpeg(buf) {
  if (!buf || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2; while (i + 9 < buf.length) { if (buf[i] !== 0xff) return null; const mk = buf[i + 1], len = buf.readUInt16BE(i + 2); if (mk >= 0xc0 && mk <= 0xc3) return { alto: buf.readUInt16BE(i + 5), ancho: buf.readUInt16BE(i + 7) }; i += 2 + len; }
  return null;
}
const pdfDe = (kb = 20) => Buffer.concat([Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\n"), Buffer.alloc(kb * 1024, 32), Buffer.from("\n%%EOF\n")]);
const subidasA = (s, depo = BUCKET_EV) => s.almacen.filter(x => x.m === "POST" && x.ruta.startsWith("/storage/v1/object/" + depo + "/"));
const llamadasA = (s, rpc) => s.peticiones.filter(x => x.m === "POST" && x.ruta === "/rest/v1/rpc/" + rpc);
const aOrderFiles = s => s.almacen.filter(x => /order-files/.test(x.ruta)).length;
// lo que la base guarda y contesta (evidencia_agregar, evidencias_que_faltan, evidencia_no_es_de_esta_orden)
const EVID = (pn, id, tlId, x = {}) => ({ id, order_id: "OP-" + pn, production_number: pn, autorizacion_tl_id: tlId, autorizacion_texto: "", autorizacion_en: haceH(2),
  ruta: "OP-" + pn + "/" + "a".repeat(64) + ".jpg", huella: "a".repeat(64), nombre: "prueba-firmada.jpg", tipo: "image/jpeg", bytes: 812345, origen: "foto",
  subida_por: USUARIOS().noemi.uid, subida_por_usuario: "preprensa", subida_en: haceH(1), anulada_en: null, anulada_por: null, anulada_por_usuario: null, anulada_motivo: null, ...x });
const FALTA = (pn, tlId, accion) => ({ order_id: "OP-" + pn, production_number: pn, autorizacion_tl_id: tlId, autorizacion_texto: accion, autorizacion_en: haceH(2) });
const conLaBaseDeEvidencias = (s, faltan = []) => {
  s.evidencias = []; s.faltanEv = faltan.slice();
  s.contesta["rpc/evidencia_agregar"] = (m, c) => {
    const f = EVID(String(c.p_order_id).replace(/^OP-/, ""), "ev-n" + (s.evidencias.length + 1), c.p_autorizacion_tl_id ?? 9001, { ruta: c.p_ruta, huella: c.p_huella, nombre: c.p_nombre,
      tipo: c.p_tipo, bytes: c.p_bytes, origen: c.p_origen, subida_en: new Date().toISOString() });
    s.evidencias.push(f);
    s.filas.evidencias_autorizacion = [...(Array.isArray(s.filas.evidencias_autorizacion) ? s.filas.evidencias_autorizacion : []), f];
    s.faltanEv = s.faltanEv.filter(x => x.order_id !== c.p_order_id);
    return f;
  };
  s.contesta["rpc/evidencias_que_faltan"] = () => s.faltanEv;
  s.contesta["rpc/evidencia_no_es_de_esta_orden"] = (m, c) => {
    const f = (Array.isArray(s.filas.evidencias_autorizacion) ? s.filas.evidencias_autorizacion : []).find(x => x.id === c.p_id);
    if (!f) return null;
    Object.assign(f, { anulada_en: new Date().toISOString(), anulada_por_usuario: "preprensa", anulada_motivo: String(c.p_motivo || "").trim() });
    return f;
  };
};
const EVT = (pn, id, h, to_stage, by_user, action) => ({ id, order_id: "OP-" + pn, action, by_user, color: "#8e8e93", created_at: haceH(h), to_stage });
const enPrueba = (pn, x = {}) => ({ orders: [ordenK(pn, { stage: "proof_printing", created_at: haceH(30), validated_by_production: true, validated_by_preprensa: true, ...x })],
  order_timeline: [EVT(pn, 1, 30, "draft", "secretaria", "📋 Orden creada"), EVT(pn, 2, 28, "design", "produccion", "📝 → 🎨 Ambos validaron → Diseño"), EVT(pn, 3, 6, "proof_printing", "preprensa", "🎨 Diseño → 🖨️ Prueba")] });
const enAprobacion = (pn, envio = "🖨️ Prueba → 👤 Aprobación", x = {}) => { const f = enPrueba(pn, { stage: "proof_client", ...x }); f.order_timeline.push(EVT(pn, 4, 3, "proof_client", "german", envio)); return f; };
const autorizada = (pn, tlId, accion, x = {}) => ({ orders: [ordenK(pn, { stage: "ctp", created_at: haceH(30), proof_approved: haceH(2), validated_by_production: true, validated_by_preprensa: true, ...x })],
  order_timeline: [EVT(pn, 1, 30, "draft", "secretaria", "📋 Orden creada"), EVT(pn, 2, 28, "design", "produccion", "📝 → 🎨 Ambos validaron → Diseño"), EVT(pn, tlId, 2, "ctp", "preprensa", accion)] });
const juntas = (...fs) => ({ orders: fs.flatMap(f => f.orders), order_timeline: fs.flatMap(f => f.order_timeline) });
const ventanaAprob = p => p.getByRole("dialog", { name: /Cómo aprobó el cliente la prueba/ });
const ventanaEnvio = p => p.getByRole("dialog", { name: /Cómo le llega la prueba al cliente/ });
const ventanaAgregar = p => p.getByRole("dialog", { name: /Agregar evidencia/ });
const seccionEvidencia = v => v.getByRole("group", { name: /Evidencia de la autorización/ });
const subirArchivo = (v, archivos) => v.locator('input[type="file"]:not([capture])').setInputFiles(archivos);
const tomarFoto = (v, archivo) => v.locator('input[type="file"][capture]').setInputFiles(archivo);
const listaEv = v => v.getByRole("list", { name: /Archivos de la evidencia/ });
// los archivos ya preparados (achicados y con su huella): cada uno dice su tamaño y ninguno dice «preparando»
const archivosListos = async (v, n, ms = 15000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const xs = await listaEv(v).getByRole("listitem").allInnerTexts().catch(() => []);
    if (xs.length === n && xs.every(x => /\d+(\.\d+)? (KB|MB)/.test(x) && !/preparando/i.test(x))) return true;
    await new Promise(r => setTimeout(r, 150));
  }
  return false;
};
// Ctrl+V con una captura: el evento «paste» con el archivo, como lo manda el navegador
const pegarCaptura = (v, buf, tipo = "image/png") => v.evaluate((el, [b64, tipo]) => {
  const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), f = new File([bin], "image.png", { type: tipo }), dt = new DataTransfer(); dt.items.add(f);
  el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
}, [buf.toString("base64"), tipo]);
const abrirFicha = async (p, pn) => { const f = fichaDe(p, pn); await f.focus(); await p.keyboard.press("Enter"); const d = p.getByRole("dialog").first(); await d.waitFor({ timeout: 8000 }); await p.waitForTimeout(400); return d; };
const registrarEn = v => v.getByRole("button", { name: /^Registrar y pasar a / }).click();
const dicho = (t, re) => (re.exec(t) || ["(no lo dice)"])[0];

await caso("ses-600-aprobo-con-una-foto-va-a-su-deposito", async ({ p, s }) => {
  s.filas = enDiseno("P-1600"); s.ordenesSeMueven = true; conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, "P-1600");
  await autorizar(p, dlg);
  const v = ventanaAut(p);
  await responder(p, { como: "aprobo", quien: "Ana Pérez", canal: "WhatsApp", evidencia: null });
  await subirArchivo(v, { name: "IMG_2041.png", mimeType: "image/png", buffer: pngDe(3000, 2000) });
  await archivosListos(v, 1);
  await pasar(p);
  await esperarQue(() => llamadasA(s, "evidencia_agregar").length > 0, 15000); await p.waitForTimeout(400);
  const sub = subidasA(s), rpc = llamadasA(s, "evidencia_agregar").map(x => x.cuerpo), tl = escritoEn(s, "order_timeline")[0]?.cuerpo, u = escritoEn(s, "orders", "PATCH")[0]?.cuerpo;
  const m = sub[0] && medidasJpeg(sub[0].cuerpo), h = sub[0] ? huellaDe(sub[0].cuerpo) : "", lado = m ? Math.max(m.ancho, m.alto) : 0;
  ok("ses-600-aprobo-con-una-foto-va-a-su-deposito", u?.stage === "ctp" && tl?.action === LINEA_APROBO + " · Ana Pérez por WhatsApp" + A_CTP && sub.length === 1 && aOrderFiles(s) === 0
    && sub[0].tipo === "image/jpeg" && sub[0].upsert !== "true" && lado >= 1600 && lado <= 2000 && sub[0].ruta === "/storage/v1/object/" + BUCKET_EV + "/OP-P-1600/" + h + ".jpg"
    && rpc.length === 1 && rpc[0].p_order_id === "OP-P-1600" && rpc[0].p_huella === h && rpc[0].p_ruta === "OP-P-1600/" + h + ".jpg" && rpc[0].p_tipo === "image/jpeg"
    && rpc[0].p_bytes === sub[0].bytes && rpc[0].p_origen === "archivo" && /IMG_2041/.test(rpc[0].p_nombre || ""),
    `«${tl?.action}» · subidas ${sub.map(x => x.ruta.replace("/storage/v1/object/", "") + " " + x.tipo + " " + x.bytes + "B").join(", ") || "ninguna"} · medidas ${JSON.stringify(m)} · a order-files ${aOrderFiles(s)} · rpc ${JSON.stringify(rpc).slice(0, 260)}`);
});
await caso("ses-601-sin-evidencia-no-deja-pasar-y-dice-que-falta", async ({ p, s }) => {
  s.filas = enDiseno("P-1601"); s.ordenesSeMueven = true; conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, "P-1601");
  await autorizar(p, dlg);
  const v = ventanaAut(p);
  await responder(p, { como: "sin", quien: "Lic. Ramírez", canal: "Correo", evidencia: null });
  const apagado = await pasarApagado(p), pie = await leerTexto(v);
  const casilla = v.getByRole("checkbox", { name: /La subo después/ }), hay = await casilla.count();
  if (hay) { await casilla.check(); await p.waitForTimeout(200); }
  const conCasilla = hay ? await pasarApagado(p) : true;
  ok("ses-601-sin-evidencia-no-deja-pasar-y-dice-que-falta", apagado && /Falta: [^.]*evidencia/.test(pie) && hay === 1 && !conCasilla && escritoEn(s, "orders", "PATCH").length === 0,
    `sin evidencia: ${apagado ? "no deja" : "DEJA PASAR"}; el pie: «${dicho(pie, /Falta:[^.]*\./)}»; «La subo después» ${hay ? "está" : "NO ESTÁ"}; con ella: ${conCasilla ? "sigue sin dejar" : "deja"}`);
});
await caso("ses-602-la-subo-despues-queda-falta-la-evidencia", async ({ p, s }) => {
  s.filas = enDiseno("P-1602"); s.ordenesSeMueven = true; conLaBaseDeEvidencias(s);
  const accion = LINEA_APROBO + " · Ana Pérez por WhatsApp" + A_CTP;
  s.contesta["rpc/evidencias_que_faltan"] = () => escritoEn(s, "orders", "PATCH").length ? [FALTA("P-1602", null, accion)] : [];
  const dlg = await abrirOrden(p, s, "P-1602");
  await autorizar(p, dlg);
  await responder(p, { como: "aprobo", quien: "Ana Pérez", canal: "WhatsApp" });   // con «La subo después»
  await pasar(p);
  await esperarQue(() => escritoEn(s, "order_timeline").length > 0, 6000);
  const vio = await p.getByText(/Falta la evidencia/).first().waitFor({ timeout: 8000 }).then(() => true, () => false);
  const boton = await p.getByRole("button", { name: /Agregar evidencia/ }).count(), tl = escritoEn(s, "order_timeline")[0]?.cuerpo;
  ok("ses-602-la-subo-despues-queda-falta-la-evidencia", tl?.action === accion && subidasA(s).length === 0 && llamadasA(s, "evidencia_agregar").length === 0 && vio && boton >= 1,
    `«${tl?.action}» · subidas ${subidasA(s).length} · «Falta la evidencia» ${vio ? "se ve" : "NO SE VE"} · «Agregar evidencia» ${boton}`);
});
await caso("ses-603-firmo-la-prueba-en-papel-con-quien-la-llevo", async ({ p, s }) => {
  s.filas = enDiseno("P-1603"); s.ordenesSeMueven = true; conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, "P-1603");
  await autorizar(p, dlg);
  const v = ventanaAut(p);
  if (!(await v.getByRole("radio", { name: COMO.firmo }).count())) { ok("ses-603-firmo-la-prueba-en-papel-con-quien-la-llevo", false, "no está la respuesta «Firmó la prueba en papel»"); return; }
  await responder(p, { como: "firmo", quien: "Ana Pérez", llevo: "Pepe Chuy", evidencia: null });
  await tomarFoto(v, { name: "foto.png", mimeType: "image/png", buffer: pngDe(2400, 3200) });
  await archivosListos(v, 1);
  await pasar(p);
  await esperarQue(() => llamadasA(s, "evidencia_agregar").length > 0, 15000); await p.waitForTimeout(400);
  const tl = escritoEn(s, "order_timeline")[0]?.cuerpo, com = escritoEn(s, "order_comments")[0]?.cuerpo, rpc = llamadasA(s, "evidencia_agregar")[0]?.cuerpo;
  const dice = "✅ Cliente firmó la prueba · Ana Pérez · la llevó Pepe Chuy", m = medidasJpeg(subidasA(s)[0]?.cuerpo);
  ok("ses-603-firmo-la-prueba-en-papel-con-quien-la-llevo", tl?.action === dice + A_CTP && com?.text === dice && rpc?.p_origen === "foto" && subidasA(s).length === 1 && m && m.alto <= 2000 && m.alto >= 1600,
    `«${tl?.action}» · comentario «${com?.text}» · origen ${rpc?.p_origen} · medidas ${JSON.stringify(m)}`);
});
await caso("ses-604-la-llevo-otra-persona-con-su-nombre", async ({ p, s }) => {
  s.filas = enDiseno("P-1604"); s.ordenesSeMueven = true; conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, "P-1604");
  await autorizar(p, dlg);
  const v = ventanaAut(p);
  if (!(await v.getByRole("radio", { name: COMO.firmo }).count())) { ok("ses-604-la-llevo-otra-persona-con-su-nombre", false, "no está la respuesta «Firmó la prueba en papel»"); return; }
  await responder(p, { como: "firmo", quien: "Ana Pérez", llevo: "Otra persona" });
  const sinNombre = await pasarApagado(p), pie = await leerTexto(v);
  await v.getByLabel(/Nombre de quien la llevó/).fill("Don Chuy (mensajero)"); await p.waitForTimeout(200);
  await pasar(p);
  await esperarQue(() => escritoEn(s, "order_timeline").length > 0, 6000);
  const tl = escritoEn(s, "order_timeline")[0]?.cuerpo;
  ok("ses-604-la-llevo-otra-persona-con-su-nombre", sinNombre && /Falta: [^.]*quién la llevó/.test(pie) && tl?.action === "✅ Cliente firmó la prueba · Ana Pérez · la llevó Don Chuy (mensajero)" + A_CTP,
    `sin el nombre: ${sinNombre ? "no deja" : "DEJA"} («${dicho(pie, /Falta:[^.]*\./)}») · «${tl?.action}»`);
});
await caso("ses-605-telefono-ya-no-se-ofrece-y-lo-de-antes-se-lee", async ({ p, s }) => {
  s.filas = juntas(enDiseno("P-1605"), autorizada("P-1606", 7606, LINEA_APROBO + " · Ana Pérez por teléfono" + A_CTP)); conLaBaseDeEvidencias(s);
  const d1 = await abrirOrden(p, s, "P-1606");
  const antes = await leerTexto(d1);
  await p.keyboard.press("Escape"); await p.waitForTimeout(500);
  const d2 = await abrirFicha(p, "P-1605");
  await autorizar(p, d2);
  const v = ventanaAut(p);
  await v.getByRole("radio", { name: COMO.aprobo }).check(); await p.waitForTimeout(200);
  const canales = await v.getByRole("radiogroup", { name: /Por dónde/ }).getByRole("radio").evaluateAll(l => l.map(r => ((r.labels && r.labels[0] && r.labels[0].textContent) || "").trim()));
  ok("ses-605-telefono-ya-no-se-ofrece-y-lo-de-antes-se-lee", JSON.stringify(canales) === JSON.stringify(["WhatsApp", "Correo", "En persona"]) && /Aprobó la prueba · Ana Pérez por teléfono/.test(antes),
    `canales ${JSON.stringify(canales)} · la de antes dice «${dicho(antes, /Cliente autorizó.{0,80}/i)}»`);
});
await caso("ses-606-la-reimpresion-no-pide-evidencia", async ({ p, s }) => {
  s.filas = conAnteriores("P-1607"); s.ordenesSeMueven = true; conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, "P-1607");
  await autorizar(p, dlg);
  const v = ventanaAut(p);
  await responder(p, { como: "reimpresion", de: "P-1301" });
  const grupo = await seccionEvidencia(v).count(), apagado = await pasarApagado(p);
  await pasar(p);
  await esperarQue(() => escritoEn(s, "order_timeline").length > 0, 6000); await p.waitForTimeout(300);
  const tl = escritoEn(s, "order_timeline")[0]?.cuerpo;
  ok("ses-606-la-reimpresion-no-pide-evidencia", grupo === 0 && !apagado && tl?.action === LINEA_REIMP + "P-1301" + A_CTP && subidasA(s).length === 0,
    `la sección de evidencia: ${grupo ? "SE PIDE" : "no se pide"} · ${apagado ? "NO DEJA PASAR" : "deja pasar"} · «${tl?.action}»`);
});
await caso("ses-607-una-captura-con-ctrl-v", async ({ p, s }) => {
  s.filas = enDiseno("P-1608"); s.ordenesSeMueven = true; conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, "P-1608");
  await autorizar(p, dlg);
  const v = ventanaAut(p);
  await responder(p, { como: "sin", quien: "Lic. Ramírez", canal: "Correo", evidencia: null });
  await pegarCaptura(v, pngDe(1280, 900));
  const listo = await archivosListos(v, 1);
  await pasar(p);
  await esperarQue(() => llamadasA(s, "evidencia_agregar").length > 0, 15000); await p.waitForTimeout(300);
  const rpc = llamadasA(s, "evidencia_agregar")[0]?.cuerpo, sub = subidasA(s), m = medidasJpeg(sub[0]?.cuerpo);
  ok("ses-607-una-captura-con-ctrl-v", listo && rpc?.p_origen === "captura" && sub.length === 1 && sub[0].tipo === "image/jpeg" && m?.ancho === 1280 && m?.alto === 900,
    `${listo ? "la captura se puso" : "LA CAPTURA NO SE PUSO"} · origen ${rpc?.p_origen} · subidas ${sub.length} · medidas ${JSON.stringify(m)} (una chica no se agranda)`);
});
await caso("ses-608-tomar-foto-subir-archivo-o-pegar", async ({ p, s }) => {
  s.filas = enDiseno("P-1609"); conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, "P-1609");
  await autorizar(p, dlg);
  const v = ventanaAut(p);
  await responder(p, { como: "aprobo", quien: "Ana", canal: "Correo", evidencia: null });
  const g = seccionEvidencia(v), foto = await g.getByRole("button", { name: /Tomar foto/ }).count(), arch = await g.getByRole("button", { name: /Subir archivo/ }).count();
  const camara = await v.locator('input[type="file"][capture]').evaluateAll(l => l.map(i => i.accept + "|" + i.getAttribute("capture")));
  const varios = await v.locator('input[type="file"]:not([capture])').evaluateAll(l => l.map(i => i.accept + "|" + i.multiple));
  const t = await leerTexto(g).catch(() => "");
  ok("ses-608-tomar-foto-subir-archivo-o-pegar", foto === 1 && arch === 1 && camara.length === 1 && /image/.test(camara[0]) && /environment/.test(camara[0]) && varios.length === 1 && /pdf/.test(varios[0]) && /image/.test(varios[0]) && /true$/.test(varios[0]) && /Ctrl\+V/.test(t),
    `«Tomar foto» ${foto} · «Subir archivo» ${arch} · cámara ${JSON.stringify(camara)} · archivos ${JSON.stringify(varios)} · ${/Ctrl\+V/.test(t) ? "dice Ctrl+V" : "NO DICE Ctrl+V"}`);
});
await caso("ses-609-una-foto-y-un-pdf", async ({ p, s }) => {
  s.filas = enDiseno("P-1610"); s.ordenesSeMueven = true; conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, "P-1610");
  await autorizar(p, dlg);
  const v = ventanaAut(p);
  await responder(p, { como: "sin", quien: "Lic. Ramírez", canal: "Correo", evidencia: null });
  const pdf = pdfDe(40);
  await subirArchivo(v, [{ name: "IMG_1.png", mimeType: "image/png", buffer: pngDe(1600, 1200) }, { name: "correo-de-ana.pdf", mimeType: "application/pdf", buffer: pdf }]);
  await archivosListos(v, 2);
  await pasar(p);
  await esperarQue(() => llamadasA(s, "evidencia_agregar").length >= 2, 15000); await p.waitForTimeout(300);
  const sub = subidasA(s), dePdf = sub.find(x => /\.pdf$/.test(x.ruta)), rpc = llamadasA(s, "evidencia_agregar").map(x => x.cuerpo);
  ok("ses-609-una-foto-y-un-pdf", sub.length === 2 && !!dePdf && dePdf.tipo === "application/pdf" && Buffer.compare(dePdf.cuerpo, pdf) === 0 && dePdf.ruta.endsWith("/OP-P-1610/" + huellaDe(pdf) + ".pdf")
    && rpc.length === 2 && rpc.some(r => r.p_tipo === "application/pdf" && r.p_huella === huellaDe(pdf) && r.p_nombre === "correo-de-ana.pdf") && aOrderFiles(s) === 0,
    `subidas ${sub.map(x => x.ruta.split("/").pop().slice(-12) + " " + x.tipo + " " + x.bytes + "B").join(", ") || "ninguna"} · el PDF ${dePdf && Buffer.compare(dePdf.cuerpo, pdf) === 0 ? "tal cual" : "CAMBIADO o no se subió"} · rpc ${rpc.length}`);
});
await caso("ses-610-quitar-un-archivo-antes-de-guardar", async ({ p, s }) => {
  s.filas = enDiseno("P-1611"); s.ordenesSeMueven = true; conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, "P-1611");
  await autorizar(p, dlg);
  const v = ventanaAut(p);
  await responder(p, { como: "sin", quien: "Lic. Ramírez", canal: "Correo", evidencia: null });
  await subirArchivo(v, [{ name: "IMG_equivocada.png", mimeType: "image/png", buffer: pngDe(800, 600) }, { name: "correo.pdf", mimeType: "application/pdf", buffer: pdfDe(10) }]);
  await archivosListos(v, 2);
  await v.getByRole("button", { name: /Quitar IMG_equivocada/ }).click(); await p.waitForTimeout(300);
  const quedan = await listaEv(v).getByRole("listitem").count();
  await pasar(p);
  await esperarQue(() => llamadasA(s, "evidencia_agregar").length > 0, 15000); await p.waitForTimeout(500);
  const sub = subidasA(s);
  ok("ses-610-quitar-un-archivo-antes-de-guardar", quedan === 1 && sub.length === 1 && /\.pdf$/.test(sub[0].ruta), `quedan ${quedan} · subidas ${sub.map(x => x.ruta.split(".").pop()).join(", ") || "ninguna"}`);
});
await caso("ses-611-cliente-aprobo-pregunta-como-y-guarda-la-evidencia", async ({ p, s }) => {
  s.filas = enAprobacion("P-1612"); s.ordenesSeMueven = true; conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, "P-1612");
  await dlg.getByRole("button", { name: "Cliente Aprobó", exact: true }).click();
  const v = ventanaAprob(p);
  if (!(await v.waitFor({ timeout: 6000 }).then(() => true, () => false))) { ok("ses-611-cliente-aprobo-pregunta-como-y-guarda-la-evidencia", false, "«Cliente Aprobó» no pregunta cómo aprobó: «" + (await texto(p)).slice(0, 140) + "»"); return; }
  const opciones = await v.getByRole("radio").evaluateAll(l => l.map(r => ((r.labels && r.labels[0] && r.labels[0].textContent) || "").trim().replace(/\s+/g, " ")));
  await responder(p, { como: "firmo", quien: "Ana Pérez", llevo: "Pepe Chuy", evidencia: null, v });
  await tomarFoto(v, { name: "foto.png", mimeType: "image/png", buffer: pngDe(1800, 2400) });
  await archivosListos(v, 1);
  await registrarEn(v);
  await esperarQue(() => llamadasA(s, "evidencia_agregar").length > 0, 15000); await p.waitForTimeout(400);
  const u = escritoEn(s, "orders", "PATCH")[0]?.cuerpo, tl = escritoEn(s, "order_timeline")[0]?.cuerpo, av = escritoEn(s, "notifications").map(x => x.cuerpo);
  ok("ses-611-cliente-aprobo-pregunta-como-y-guarda-la-evidencia", opciones.some(o => /^Firmó la prueba en papel/.test(o)) && opciones.some(o => /^La aprobó por/.test(o)) && !opciones.some(o => /reimpresión|sin ver/i.test(o))
    && u?.stage === "ctp" && !!u?.proof_approved && tl?.action === "✅ Prueba aprobada · firmó Ana Pérez · la llevó Pepe Chuy · 👤 Aprobación → 💿 CTP" && av.some(a => a.target_role === "german" && /Prueba aprobada/.test(a.message || "")) && subidasA(s).length === 1,
    `opciones ${JSON.stringify(opciones)} · ${JSON.stringify(u)} · «${tl?.action}» · avisos ${av.map(a => a.target_role + ": " + String(a.message).slice(0, 40)).join(" | ")}`);
});
await caso("ses-612-cliente-aprobo-desde-la-ficha-tambien-pregunta", async ({ p, s }) => {
  s.filas = enAprobacion("P-1613"); s.ordenesSeMueven = true; conLaBaseDeEvidencias(s);
  await aTodas(p, s, "noemi");
  const b = fichaDe(p, "P-1613").getByRole("button", { name: "Cliente Aprobó", exact: true });
  if (!(await b.count())) { ok("ses-612-cliente-aprobo-desde-la-ficha-tambien-pregunta", false, "la ficha de Noemí no tiene «Cliente Aprobó»"); return; }
  await b.click(); await p.waitForTimeout(600);
  const abrio = await ventanaAprob(p).count(), movio = escritoEn(s, "orders", "PATCH").length;
  ok("ses-612-cliente-aprobo-desde-la-ficha-tambien-pregunta", abrio === 1 && movio === 0, `${abrio ? "pregunta" : "NO PREGUNTA"} · la orden ${movio ? "SE MOVIÓ sin preguntar" : "no se movió"}`);
});
await caso("ses-613-enviar-prueba-preprensa-tambien-y-pregunta-con-quien-va", async ({ p, s }) => {
  s.filas = enPrueba("P-1614"); s.ordenesSeMueven = true; conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, "P-1614", "noemi");
  const b = dlg.getByRole("button", { name: /Enviar Prueba al Cliente/ });
  if (!(await b.count())) { ok("ses-613-enviar-prueba-preprensa-tambien-y-pregunta-con-quien-va", false, "Noemí no tiene «Enviar Prueba al Cliente»"); return; }
  await b.click();
  const v = ventanaEnvio(p);
  if (!(await v.waitFor({ timeout: 6000 }).then(() => true, () => false))) { ok("ses-613-enviar-prueba-preprensa-tambien-y-pregunta-con-quien-va", false, "«Enviar Prueba al Cliente» no pregunta con quién va"); return; }
  await v.getByRole("radio", { name: /^La lleva una persona/ }).check();
  await v.getByLabel(/Quién la lleva/).selectOption({ label: "Pepe Chuy" }); await p.waitForTimeout(200);
  await registrarEn(v);
  await esperarQue(() => escritoEn(s, "order_timeline").length > 0, 6000); await p.waitForTimeout(300);
  const u = escritoEn(s, "orders", "PATCH")[0]?.cuerpo, tl = escritoEn(s, "order_timeline")[0]?.cuerpo;
  ok("ses-613-enviar-prueba-preprensa-tambien-y-pregunta-con-quien-va", u?.stage === "proof_client" && tl?.action === "📤 Prueba al cliente: la lleva Pepe Chuy · 🖨️ Prueba → 👤 Aprobación" && tl?.by_user === "preprensa",
    `${JSON.stringify(u)} · «${tl?.action}» por ${tl?.by_user}`);
});
await caso("ses-614-enviar-prueba-por-correo", async ({ p, s }) => {
  s.filas = enPrueba("P-1615"); s.ordenesSeMueven = true; conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, "P-1615", "german");
  await dlg.getByRole("button", { name: /Enviar Prueba al Cliente/ }).click();
  const v = ventanaEnvio(p);
  if (!(await v.waitFor({ timeout: 6000 }).then(() => true, () => false))) { ok("ses-614-enviar-prueba-por-correo", false, "«Enviar Prueba al Cliente» no pregunta con quién va"); return; }
  await v.getByRole("radio", { name: /^Por correo/ }).check(); await p.waitForTimeout(200);
  await registrarEn(v);
  await esperarQue(() => escritoEn(s, "order_timeline").length > 0, 6000);
  const tl = escritoEn(s, "order_timeline")[0]?.cuerpo;
  ok("ses-614-enviar-prueba-por-correo", tl?.action === "📤 Prueba al cliente: por correo · 🖨️ Prueba → 👤 Aprobación" && tl?.by_user === "german", `«${tl?.action}» por ${tl?.by_user}`);
});
await caso("ses-615-esperando-al-cliente-dice-quien-la-lleva", async ({ p, s }) => {
  s.filas = enAprobacion("P-1616", "📤 Prueba al cliente: la lleva Pepe Chuy · 🖨️ Prueba → 👤 Aprobación"); conLaBaseDeEvidencias(s);
  await aTodas(p, s, "noemi");
  const ficha = await fichaConEtiquetas(p, "P-1616");
  const dlg = await abrirFicha(p, "P-1616"), det = await leerTexto(dlg);
  ok("ses-615-esperando-al-cliente-dice-quien-la-lleva", /la lleva Pepe Chuy/i.test(ficha) && /Esperando al cliente · la lleva Pepe Chuy/.test(det),
    `la ficha: ${/la lleva Pepe Chuy/i.test(ficha) ? "lo dice" : "NO LO DICE («" + ficha.slice(0, 120) + "»)"} · el detalle: «${dicho(det, /Esperando al cliente.{0,40}/)}»`);
});
await caso("ses-616-cliente-aprobo-ya-sabe-quien-la-llevo", async ({ p, s }) => {
  s.filas = enAprobacion("P-1617", "📤 Prueba al cliente: la lleva Pepe Chuy · 🖨️ Prueba → 👤 Aprobación"); conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, "P-1617");
  await dlg.getByRole("button", { name: "Cliente Aprobó", exact: true }).click();
  const v = ventanaAprob(p);
  if (!(await v.waitFor({ timeout: 6000 }).then(() => true, () => false))) { ok("ses-616-cliente-aprobo-ya-sabe-quien-la-llevo", false, "«Cliente Aprobó» no pregunta"); return; }
  await v.getByRole("radio", { name: COMO.firmo }).check(); await p.waitForTimeout(200);
  const sel = await v.getByLabel(/Quién la llevó/).evaluate(e => e.options[e.selectedIndex]?.text || "").catch(() => "(no está)");
  ok("ses-616-cliente-aprobo-ya-sabe-quien-la-llevo", sel === "Pepe Chuy", `«¿Quién la llevó?» trae «${sel}»`);
});
await caso("ses-617-el-detalle-ensena-la-evidencia", async ({ p, s }) => {
  const accion = LINEA_APROBO + " · Ana Pérez por WhatsApp" + A_CTP;
  s.filas = { ...autorizada("P-1618", 7618, accion), evidencias_autorizacion: [EVID("P-1618", "ev-1", 7618, { nombre: "prueba-firmada.jpg" }),
    EVID("P-1618", "ev-2", 7618, { nombre: "correo-de-ana.pdf", tipo: "application/pdf", ruta: "OP-P-1618/" + "b".repeat(64) + ".pdf", huella: "b".repeat(64), origen: "archivo", subida_por_usuario: "secretaria" })] };
  conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, "P-1618");
  await dlg.getByText("prueba-firmada.jpg").first().waitFor({ timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(600);
  const t = await leerTexto(dlg), firmadas = s.almacen.filter(x => x.m === "POST" && /\/object\/sign\//.test(x.ruta));
  ok("ses-617-el-detalle-ensena-la-evidencia", /prueba-firmada\.jpg/.test(t) && /correo-de-ana\.pdf/.test(t) && /Noemí/.test(t) && /Lupita/.test(t) && !/Falta la evidencia/.test(t)
    && firmadas.length >= 1 && firmadas.every(x => x.ruta.includes(BUCKET_EV)) && aOrderFiles(s) === 0,
    `${/prueba-firmada/.test(t) ? "la foto" : "SIN LA FOTO"} · ${/correo-de-ana/.test(t) ? "el PDF" : "SIN EL PDF"} · quién: ${/Noemí/.test(t) ? "Noemí" : "-"} ${/Lupita/.test(t) ? "Lupita" : "-"} · firmadas ${firmadas.map(x => x.ruta.replace("/storage/v1/object/sign/", "")).join(", ") || "ninguna"}`);
});
await caso("ses-618-agregar-la-evidencia-desde-el-detalle", async ({ p, s }) => {
  const accion = LINEA_SIN + " · Lic. Ramírez por correo" + A_CTP;
  s.filas = autorizada("P-1619", 7619, accion); conLaBaseDeEvidencias(s, [FALTA("P-1619", 7619, accion)]);
  const dlg = await abrirOrden(p, s, "P-1619");
  const falta = await dlg.getByText(/Falta la evidencia/).first().waitFor({ timeout: 8000 }).then(() => true, () => false);
  const b = dlg.getByRole("button", { name: /Agregar evidencia/ });
  if (!(await b.count())) { ok("ses-618-agregar-la-evidencia-desde-el-detalle", false, `${falta ? "dice" : "NO DICE"} «Falta la evidencia» y no está «Agregar evidencia»`); return; }
  await b.first().click();
  const v = ventanaAgregar(p); await v.waitFor({ timeout: 6000 });
  await subirArchivo(v, { name: "captura-correo.png", mimeType: "image/png", buffer: pngDe(1400, 1000) });
  await archivosListos(v, 1);
  await v.getByRole("button", { name: /^Guardar la evidencia/ }).click();
  await esperarQue(() => llamadasA(s, "evidencia_agregar").length > 0, 15000); await p.waitForTimeout(1000);
  const rpc = llamadasA(s, "evidencia_agregar")[0]?.cuerpo, despues = await dlg.getByText(/Falta la evidencia/).count(), t = await leerTexto(dlg);
  ok("ses-618-agregar-la-evidencia-desde-el-detalle", falta && rpc?.p_order_id === "OP-P-1619" && rpc?.p_autorizacion_tl_id === 7619 && subidasA(s).length === 1 && despues === 0 && /captura-correo/.test(t),
    `antes ${falta ? "«Falta la evidencia»" : "NO DECÍA QUE FALTA"} · rpc ${JSON.stringify(rpc || {}).slice(0, 200)} · después ${despues ? "SIGUE DICIENDO QUE FALTA" : "ya no falta"} · ${/captura-correo/.test(t) ? "se ve el archivo" : "NO SE VE EL ARCHIVO"}`);
});
await caso("ses-619-no-es-de-esta-orden-con-su-porque", async ({ p, s }) => {
  const accion = LINEA_SIN + " · Lic. Ramírez por correo" + A_CTP;
  s.filas = { ...autorizada("P-1620", 7620, accion), evidencias_autorizacion: [EVID("P-1620", "ev-9", 7620, { nombre: "foto-equivocada.jpg" })] }; conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, "P-1620");
  await dlg.getByText("foto-equivocada.jpg").first().waitFor({ timeout: 8000 }).catch(() => {});
  const b = dlg.getByRole("button", { name: /No es de esta orden/ });
  if (!(await b.count())) { ok("ses-619-no-es-de-esta-orden-con-su-porque", false, "no está «No es de esta orden»"); return; }
  await b.first().click();
  const v = p.getByRole("dialog", { name: /No es de esta orden/ }); await v.waitFor({ timeout: 6000 });
  await v.getByLabel(/Por qué/).fill("no"); await p.waitForTimeout(200);
  const corto = await v.getByRole("button", { name: /^Marcar/ }).isDisabled();
  await v.getByLabel(/Por qué/).fill("Es la prueba de P-1590"); await p.waitForTimeout(200);
  await v.getByRole("button", { name: /^Marcar/ }).click();
  await esperarQue(() => llamadasA(s, "evidencia_no_es_de_esta_orden").length > 0, 8000); await p.waitForTimeout(800);
  const rpc = llamadasA(s, "evidencia_no_es_de_esta_orden")[0]?.cuerpo, t = await leerTexto(dlg);
  ok("ses-619-no-es-de-esta-orden-con-su-porque", corto && rpc?.p_id === "ev-9" && rpc?.p_motivo === "Es la prueba de P-1590" && /No es de esta orden: Es la prueba de P-1590/.test(t) && !s.almacen.some(x => x.m === "DELETE"),
    `con «no»: ${corto ? "no deja" : "DEJA"} · rpc ${JSON.stringify(rpc || {})} · el detalle: «${dicho(t, /No es de esta orden:.{0,40}/)}» · borrados ${s.almacen.filter(x => x.m === "DELETE").length}`);
});
await caso("ses-620-sin-leer-la-evidencia-no-dice-que-no-hay", async ({ p, s }) => {
  const accion = LINEA_APROBO + " · Ana Pérez por WhatsApp" + A_CTP;
  s.filas = { ...autorizada("P-1621", 7621, accion), evidencias_autorizacion: "falla" }; conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, "P-1621");
  const vio = await dlg.getByText(/No se pudo leer la evidencia/).first().waitFor({ timeout: 25000 }).then(() => true, () => false);
  const t = await leerTexto(dlg), reintentar = await dlg.getByRole("button", { name: /Reintentar/ }).count();
  ok("ses-620-sin-leer-la-evidencia-no-dice-que-no-hay", vio && reintentar >= 1 && !/Sin evidencia|no tiene evidencia/i.test(t), `${vio ? "dice que no la pudo leer" : "NO DICE QUE NO LA PUDO LEER"} · Reintentar ${reintentar} · «${dicho(t, /Evidencia.{0,80}/)}»`);
});
await caso("ses-621-produccion-ve-que-falta-y-no-agrega", async ({ p, s }) => {
  const accion = LINEA_APROBO + " · Ana Pérez por WhatsApp" + A_CTP;
  s.filas = autorizada("P-1622", 7622, accion); conLaBaseDeEvidencias(s, [FALTA("P-1622", 7622, accion)]);
  const dlg = await abrirOrden(p, s, "P-1622", "gerardo");
  const falta = await dlg.getByText(/Falta la evidencia/).first().waitFor({ timeout: 8000 }).then(() => true, () => false);
  const boton = await dlg.getByRole("button", { name: /Agregar evidencia/ }).count();
  ok("ses-621-produccion-ve-que-falta-y-no-agrega", falta && boton === 0, `Gerardo: ${falta ? "ve que falta" : "NO VE QUE FALTA"} · «Agregar evidencia» ${boton}`);
});
await caso("ses-622-el-vendedor-agrega-a-su-orden", async ({ p, s }) => {
  const accion = LINEA_APROBO + " · Ana Pérez por WhatsApp" + A_CTP;
  s.filas = autorizada("P-1623", 7623, accion, { agent: "Genaro", created_by: "genaro" }); conLaBaseDeEvidencias(s, [FALTA("P-1623", 7623, accion)]);
  const dlg = await abrirOrden(p, s, "P-1623", "genaro");
  const b = dlg.getByRole("button", { name: /Agregar evidencia/ });
  if (!(await b.count())) { ok("ses-622-el-vendedor-agrega-a-su-orden", false, "el vendedor no tiene «Agregar evidencia» en su orden"); return; }
  await b.first().click();
  const v = ventanaAgregar(p); await v.waitFor({ timeout: 6000 });
  await pegarCaptura(v, pngDe(900, 1600));
  await archivosListos(v, 1);
  await v.getByRole("button", { name: /^Guardar la evidencia/ }).click();
  await esperarQue(() => llamadasA(s, "evidencia_agregar").length > 0, 15000);
  const rpc = llamadasA(s, "evidencia_agregar")[0];
  ok("ses-622-el-vendedor-agrega-a-su-orden", rpc?.cuerpo?.p_order_id === "OP-P-1623" && rpc?.cuerpo?.p_origen === "captura" && subidasA(s).length === 1, JSON.stringify(rpc?.cuerpo || {}).slice(0, 200));
});
await caso("ses-623-la-lista-de-las-que-les-falta-la-evidencia", async ({ p, s }) => {
  const a1 = LINEA_SIN + " · Lic. Ramírez por correo" + A_CTP;
  s.filas = juntas(autorizada("P-1624", 7624, a1), autorizada("P-1625", 7625, a1)); conLaBaseDeEvidencias(s, [FALTA("P-1624", 7624, a1), FALTA("P-1625", 7625, a1)]);
  await abrirYEntrar(p, s, "noemi"); await esperarMenu(p, /^Todas|^Pendientes/); await despertar(p);
  await esperarMenu(p, /^Evidencias \(2\)/);
  const entrada = p.locator('button[title^="Evidencias"]').first();
  if (!(await entrada.count())) { ok("ses-623-la-lista-de-las-que-les-falta-la-evidencia", false, "Noemí no tiene «Evidencias» en el menú"); return; }
  const titulo = await entrada.getAttribute("title");
  await entrada.click(); await p.waitForTimeout(900);
  const lista = p.getByRole("list", { name: /Falta la evidencia/ }), antes = await lista.getByRole("listitem").allInnerTexts().catch(() => []);
  const fila = lista.getByRole("listitem").filter({ hasText: "P-1624" });
  await fila.getByRole("button", { name: /Agregar evidencia/ }).click();
  const v = ventanaAgregar(p); await v.waitFor({ timeout: 6000 });
  await subirArchivo(v, { name: "correo.pdf", mimeType: "application/pdf", buffer: pdfDe(12) });
  await archivosListos(v, 1);
  await v.getByRole("button", { name: /^Guardar la evidencia/ }).click();
  await esperarQue(() => llamadasA(s, "evidencia_agregar").length > 0, 15000); await esperarMenu(p, /^Evidencias \(1\)/); await p.waitForTimeout(500);
  const despues = await lista.getByRole("listitem").allInnerTexts().catch(() => []), titulo2 = await entrada.getAttribute("title");
  ok("ses-623-la-lista-de-las-que-les-falta-la-evidencia", titulo === "Evidencias (2)" && antes.length === 2 && antes.some(x => /P-1624/.test(x)) && antes.some(x => /P-1625/.test(x))
    && llamadasA(s, "evidencia_agregar")[0]?.cuerpo?.p_order_id === "OP-P-1624" && titulo2 === "Evidencias (1)" && despues.length === 1 && /P-1625/.test(despues[0]),
    `menú «${titulo}» → «${titulo2}» · antes ${JSON.stringify(antes.map(x => x.slice(0, 30)))} · después ${JSON.stringify(despues.map(x => x.slice(0, 30)))}`);
});
await caso("ses-624-la-lista-sin-lectura-no-dice-que-no-falta-ninguna", async ({ p, s }) => {
  s.filas = autorizada("P-1626", 7626, LINEA_SIN + " · Lic. Ramírez por correo" + A_CTP); conLaBaseDeEvidencias(s); s.rpcFalla = "evidencias_que_faltan";
  await abrirYEntrar(p, s, "noemi"); await esperarMenu(p, /^Todas|^Pendientes/); await despertar(p);
  const entrada = p.locator('button[title^="Evidencias"]').first();
  if (!(await entrada.count())) { ok("ses-624-la-lista-sin-lectura-no-dice-que-no-falta-ninguna", false, "Noemí no tiene «Evidencias» en el menú"); return; }
  const titulo = await entrada.getAttribute("title");
  await entrada.click(); await p.waitForTimeout(1200);
  const t = await texto(p);
  ok("ses-624-la-lista-sin-lectura-no-dice-que-no-falta-ninguna", titulo === "Evidencias" && /No se pudo leer/.test(t) && !/No falta ninguna|Todas tienen su evidencia/i.test(t),
    `menú «${titulo}» · ${/No se pudo leer/.test(t) ? "dice que no pudo leer" : "NO DICE QUE NO PUDO LEER"} · ${/No falta ninguna|Todas tienen/i.test(t) ? "DICE QUE NO FALTA NINGUNA" : ""}`);
});
await caso("ses-625-indicadores-cuentan-la-evidencia", async ({ p, s }) => {
  const c = conInd62([MES_NOV_62()], DIC_HOY({ autorizaciones: { n: 30, piden: 25, con_evidencia: 21, con_evidencia_piden: 20, desde: "2026-12-14" } }));
  s.filas = c.filas; s.rpcRespuestas.indicadores_del_mes_en_curso = c.enCurso;
  await aInd(p, s);
  const hoy = await textoSec(p, SEC_HOY), nov = await textoSec(p, SEC_NOV);
  ok("ses-625-indicadores-cuentan-la-evidencia", /Autorizaciones con su evidencia: 20 de 25/.test(hoy) && !/Autorizaciones con su evidencia/.test(nov),
    `el mes en curso: «${dicho(hoy, /Autorizaciones con su evidencia[^.]*/)}» · noviembre (sin el dato): ${/Autorizaciones con su evidencia/.test(nov) ? "LO DICE" : "no dice nada"}`);
});

// ── v10.84.203, vuelta 2: por donde no se diseñó (escritas después del código, cada una con su sabotaje). Los datos raros, del catálogo de break-ui
//   (nombres con acentos, guiones, emoji y texto de derecha a izquierda; 0, 1 y muchos archivos), entran por donde entran los datos: el archivo que se escoge
//   o se pega. Lo que debería pasar: el doble clic registra y sube una vez; Esc con algo puesto pregunta; lo que no sirve (vacío, HEIC, un PDF de más de 10 MB,
//   el mismo dos veces, más de seis) se dice al ponerlo y no se sube; si la red se cae a media subida, la autorización ya quedó y se dice qué no subió, con
//   «Reintentar»; la orden que otra sesión movió no sube nada; y a 1366, a 1920 y en el celular el botón se alcanza y nada se sale.
const prepararAut = async (p, s, pn, x = {}) => { s.filas = enDiseno(pn); s.ordenesSeMueven = true; conLaBaseDeEvidencias(s); Object.assign(s, x); const dlg = await abrirOrden(p, s, pn); await autorizar(p, dlg); await responder(p, { como: "aprobo", quien: "Ana Pérez", canal: "WhatsApp", evidencia: null }); return { dlg, v: ventanaAut(p) }; };
const avisoDe = v => seccionEvidencia(v).getByRole("alert").innerText().then(t => t.replace(/\s+/g, " ")).catch(() => "");
const sinSalirse = loc => loc.evaluate(el => [el, ...el.querySelectorAll("*")].every(n => n.scrollWidth <= n.clientWidth + 1 || getComputedStyle(n).overflowX !== "visible" || n.tagName === "INPUT")).catch(() => false);
const dentroDeLaPantalla = (p, loc) => loc.evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1 && r.width > 0; }).catch(() => false);

await caso("ses-640-doble-clic-registra-y-sube-una-vez", async ({ p, s }) => {
  const { v } = await prepararAut(p, s, "P-1640");
  await subirArchivo(v, { name: "IMG_1.png", mimeType: "image/png", buffer: pngDe(1600, 1200) });
  await archivosListos(v, 1);
  await pasar(p, "dblclick");
  await esperarQue(() => llamadasA(s, "evidencia_agregar").length > 0, 15000); await p.waitForTimeout(1500);
  const n = { patch: escritoEn(s, "orders", "PATCH").length, tl: escritoEn(s, "order_timeline").length, sub: subidasA(s).length, rpc: llamadasA(s, "evidencia_agregar").length };
  ok("ses-640-doble-clic-registra-y-sube-una-vez", n.patch === 1 && n.tl === 1 && n.sub === 1 && n.rpc === 1, JSON.stringify(n));
});
await caso("ses-641-esc-con-la-foto-puesta-pregunta", async ({ p, s }) => {
  const { v } = await prepararAut(p, s, "P-1641");
  await subirArchivo(v, { name: "IMG_1.png", mimeType: "image/png", buffer: pngDe(800, 600) });
  await archivosListos(v, 1);
  await p.keyboard.press("Escape"); await p.waitForTimeout(400);
  const pregunta = await v.getByText(/¿Salir sin registrar\?/).count();
  await v.getByRole("button", { name: "Seguir aquí" }).click().catch(() => {}); await p.waitForTimeout(300);
  const sigue = await listaEv(v).getByRole("listitem").count();
  ok("ses-641-esc-con-la-foto-puesta-pregunta", pregunta === 1 && sigue === 1 && escritoEn(s, "orders", "PATCH").length === 0 && subidasA(s).length === 0,
    `Esc con la foto: ${pregunta ? "pregunta" : "NO PREGUNTA"} · después de «Seguir aquí» la foto ${sigue ? "sigue" : "SE PERDIÓ"} · escrituras ${escritoEn(s, "orders", "PATCH").length}`);
});
for (const [id, archivo, re] of [
  ["ses-642-un-archivo-de-0-bytes-se-dice", { name: "vacio.png", mimeType: "image/png", buffer: Buffer.alloc(0) }, /vacío/],
  ["ses-643-una-foto-heic-del-iphone-se-dice", { name: "IMG_0001.HEIC", mimeType: "image/heic", buffer: Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic"), Buffer.alloc(4000, 7)]) }, /las fotos HEIC del iPhone no se abren en esta computadora.*Tomar foto/],
  ["ses-644-un-pdf-de-mas-de-10-mb-se-dice", { name: "correo-enorme.pdf", mimeType: "application/pdf", buffer: pdfDe(11 * 1024) }, /10 MB/],
  ["ses-645-un-archivo-que-no-es-foto-ni-pdf-se-dice", { name: "contrato.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: Buffer.alloc(3000, 9) }, /no es foto ni PDF/],
]) await caso(id, async ({ p, s }) => {
  const { v } = await prepararAut(p, s, "P-1642");
  await subirArchivo(v, archivo); await p.waitForTimeout(1500);
  const aviso = await avisoDe(v), quedan = await listaEv(v).getByRole("listitem").count(), apagado = await pasarApagado(p);
  ok(id, re.test(aviso) && aviso.includes(archivo.name) && quedan === 0 && apagado && subidasA(s).length === 0, `aviso «${aviso}» · en la lista ${quedan} · ${apagado ? "no deja pasar" : "DEJA PASAR"}`);
});
await caso("ses-646-el-mismo-archivo-dos-veces-va-una", async ({ p, s }) => {
  const { v } = await prepararAut(p, s, "P-1646");
  const foto = pngDe(900, 700);
  await subirArchivo(v, { name: "IMG_1.png", mimeType: "image/png", buffer: foto }); await archivosListos(v, 1);
  await subirArchivo(v, { name: "IMG_1 (copia).png", mimeType: "image/png", buffer: foto }); await p.waitForTimeout(1500);
  const aviso = await avisoDe(v), quedan = await listaEv(v).getByRole("listitem").count();
  ok("ses-646-el-mismo-archivo-dos-veces-va-una", quedan === 1 && /ya está en la lista/.test(aviso), `en la lista ${quedan} · aviso «${aviso}»`);
});
await caso("ses-647-hasta-seis-archivos", async ({ p, s }) => {
  const { v } = await prepararAut(p, s, "P-1647");
  await subirArchivo(v, Array.from({ length: 7 }, (_, i) => ({ name: "IMG_" + i + ".png", mimeType: "image/png", buffer: pngDe(300 + i * 10, 200) })));
  await archivosListos(v, 6, 20000);
  const aviso = await avisoDe(v), quedan = await listaEv(v).getByRole("listitem").count();
  ok("ses-647-hasta-seis-archivos", quedan === 6 && /hasta 6/.test(aviso), `en la lista ${quedan} · aviso «${aviso}»`);
});
await caso("ses-648-se-cae-la-red-a-media-subida-y-se-reintenta", async ({ p, s }) => {
  const { v } = await prepararAut(p, s, "P-1648", { subirFalla: "una" });
  await subirArchivo(v, { name: "IMG_1.png", mimeType: "image/png", buffer: pngDe(1200, 900) }); await archivosListos(v, 1);
  await pasar(p);
  const fallo = await v.getByText(/No se subió/).first().waitFor({ timeout: 15000 }).then(() => true, () => false);
  const dice = await leerTexto(v).catch(() => "");
  await v.getByRole("button", { name: "Reintentar" }).click().catch(() => {});
  await esperarQue(() => llamadasA(s, "evidencia_agregar").length > 0, 15000); await p.waitForTimeout(800);
  const cerrada = await ventanaAut(p).count();
  ok("ses-648-se-cae-la-red-a-media-subida-y-se-reintenta", fallo && /Ya quedó la autorización/.test(dice) && /sin conexión/.test(dice) && escritoEn(s, "orders", "PATCH").length === 1 && escritoEn(s, "order_timeline").length === 1 && llamadasA(s, "evidencia_agregar").length === 1 && cerrada === 0,
    `${fallo ? "dice que no se subió" : "NO DICE QUE NO SE SUBIÓ"} («${dicho(dice, /Ya quedó[^]{0,120}/)}») · autorizaciones ${escritoEn(s, "orders", "PATCH").length} · registros ${llamadasA(s, "evidencia_agregar").length} · la ventana ${cerrada ? "SIGUE ABIERTA" : "se cerró"}`);
});
await caso("ses-649-la-red-no-vuelve-y-la-sube-despues", async ({ p, s }) => {
  const accion = LINEA_APROBO + " · Ana Pérez por WhatsApp" + A_CTP;
  const { v } = await prepararAut(p, s, "P-1649", { subirFalla: "red" });
  s.contesta["rpc/evidencias_que_faltan"] = () => escritoEn(s, "orders", "PATCH").length && !llamadasA(s, "evidencia_agregar").length ? [FALTA("P-1649", null, accion)] : [];
  await subirArchivo(v, { name: "IMG_1.png", mimeType: "image/png", buffer: pngDe(1200, 900) }); await archivosListos(v, 1);
  await pasar(p);
  await v.getByText(/No se subió/).first().waitFor({ timeout: 15000 }).catch(() => {});
  await v.getByRole("button", { name: "La subo después" }).click().catch(() => {});
  const vio = await p.getByText(/Falta la evidencia/).first().waitFor({ timeout: 8000 }).then(() => true, () => false);
  ok("ses-649-la-red-no-vuelve-y-la-sube-despues", vio && (await ventanaAut(p).count()) === 0 && escritoEn(s, "orders", "PATCH").length === 1, `${vio ? "la orden dice «Falta la evidencia»" : "NO DICE QUE FALTA"} · autorizaciones ${escritoEn(s, "orders", "PATCH").length}`);
});
await caso("ses-650-la-base-no-registra-el-archivo-se-dice", async ({ p, s }) => {
  const { v } = await prepararAut(p, s, "P-1650", { rpcFalla: "evidencia_agregar" });
  await subirArchivo(v, { name: "IMG_1.png", mimeType: "image/png", buffer: pngDe(1000, 800) }); await archivosListos(v, 1);
  await pasar(p);
  const fallo = await v.getByText(/No se subió/).first().waitFor({ timeout: 15000 }).then(() => true, () => false);
  ok("ses-650-la-base-no-registra-el-archivo-se-dice", fallo && (await v.getByRole("button", { name: "Reintentar" }).count()) === 1 && escritoEn(s, "orders", "PATCH").length === 1, `${fallo ? "lo dice, con «Reintentar»" : "NO LO DICE"}`);
});
await caso("ses-651-el-deposito-ya-tenia-el-archivo-se-registra-igual", async ({ p, s }) => {
  const { v } = await prepararAut(p, s, "P-1651");
  await subirArchivo(v, { name: "IMG_1.png", mimeType: "image/png", buffer: pngDe(1000, 800) }); await archivosListos(v, 1);
  // el mismo archivo ya estaba en el depósito (otra persona lo subió, o un intento de antes que se cortó después de subir): Storage contesta 409
  const orig = s.objetos.has.bind(s.objetos); s.objetos.has = k => k.startsWith(BUCKET_EV + "/OP-P-1651/") ? true : orig(k);
  await pasar(p);
  await esperarQue(() => llamadasA(s, "evidencia_agregar").length > 0, 15000); await p.waitForTimeout(800);
  ok("ses-651-el-deposito-ya-tenia-el-archivo-se-registra-igual", llamadasA(s, "evidencia_agregar").length === 1 && (await ventanaAut(p).count()) === 0, `registros ${llamadasA(s, "evidencia_agregar").length} · la ventana ${(await ventanaAut(p).count()) ? "SIGUE ABIERTA" : "se cerró"}`);
});
await caso("ses-652-otra-sesion-la-movio-no-sube-nada", async ({ p, s }) => {
  const { v } = await prepararAut(p, s, "P-1652", { ordenesSeMueven: false });   // el UPDATE no encuentra la orden en Diseño: «cambió de etapa en otra sesión»
  await subirArchivo(v, { name: "IMG_1.png", mimeType: "image/png", buffer: pngDe(1000, 800) }); await archivosListos(v, 1);
  await pasar(p); await p.waitForTimeout(2500);
  const t = await texto(p);
  ok("ses-652-otra-sesion-la-movio-no-sube-nada", subidasA(s).length === 0 && llamadasA(s, "evidencia_agregar").length === 0 && escritoEn(s, "order_timeline").length === 0 && /otra sesión/.test(t),
    `subidas ${subidasA(s).length} · registros ${llamadasA(s, "evidencia_agregar").length} · bitácora ${escritoEn(s, "order_timeline").length} · ${/otra sesión/.test(t) ? "lo dice" : "NO DICE QUE OTRA SESIÓN LA MOVIÓ"}`);
});
await caso("ses-653-nombres-raros-no-se-salen-y-se-guardan-tal-cual", async ({ p, s }) => {
  const { v } = await prepararAut(p, s, "P-1653");
  const nombre = "Prueba firmada — María-José Ñúñez 🎉 عربي AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA.png";
  await subirArchivo(v, { name: nombre, mimeType: "image/png", buffer: pngDe(700, 500) }); await archivosListos(v, 1);
  const bien = await sinSalirse(listaEv(v));
  await pasar(p);
  await esperarQue(() => llamadasA(s, "evidencia_agregar").length > 0, 15000);
  ok("ses-653-nombres-raros-no-se-salen-y-se-guardan-tal-cual", bien && llamadasA(s, "evidencia_agregar")[0]?.cuerpo?.p_nombre === nombre, `${bien ? "nada se sale" : "ALGO SE SALE"} · guardado «${llamadasA(s, "evidencia_agregar")[0]?.cuerpo?.p_nombre}»`);
});
for (const [id, viewport] of [["ses-654-a-1366-con-seis-archivos-el-boton-a-la-vista", { width: 1366, height: 768 }], ["ses-655-a-1920-con-seis-archivos-el-boton-a-la-vista", { width: 1920, height: 1080 }]]) await caso(id, async ({ p, s }) => {
  const { v } = await prepararAut(p, s, "P-1654");
  await subirArchivo(v, [0, 1, 2, 3, 4, 5].map(i => ({ name: "IMG_" + i + ".png", mimeType: "image/png", buffer: pngDe(800 + i, 600) }))); await archivosListos(v, 6, 20000);   // las seis: la ventana ya no cabe y se desliza
  const boton = v.getByRole("button", { name: PASAR }), ve = await dentroDeLaPantalla(p, boton), bien = await sinSalirse(v);
  ok(id, ve && bien, `«Registrar y pasar» ${ve ? "a la vista" : "FUERA DE LA PANTALLA"} · ${bien ? "nada se sale" : "ALGO SE SALE"}`);
}, { viewport });
await caso("ses-656-en-el-celular-la-camara-y-el-boton", async ({ p, s }) => {
  const { v } = await prepararAut(p, s, "P-1656");
  const foto = v.getByRole("button", { name: /Tomar foto/ }), ve = await dentroDeLaPantalla(p, foto);
  await tomarFoto(v, { name: "foto.png", mimeType: "image/png", buffer: pngDe(1500, 2000) }); await archivosListos(v, 1);
  const boton = v.getByRole("button", { name: PASAR }), veBoton = await dentroDeLaPantalla(p, boton), ancho = await v.evaluate(el => el.getBoundingClientRect().width <= innerWidth + 1);
  ok("ses-656-en-el-celular-la-camara-y-el-boton", ve && veBoton && ancho, `«Tomar foto» ${ve ? "a la vista" : "FUERA"} · «Registrar» ${veBoton ? "a la vista" : "FUERA"} · la ventana ${ancho ? "cabe" : "SE SALE DE LO ANCHO"}`);
}, { viewport: { width: 390, height: 844 } });
await caso("ses-657-enviar-prueba-esc-con-algo-elegido-pregunta", async ({ p, s }) => {
  s.filas = enPrueba("P-1657"); s.ordenesSeMueven = true; conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, "P-1657", "german");
  await dlg.getByRole("button", { name: /Enviar Prueba al Cliente/ }).click();
  const v = ventanaEnvio(p); await v.waitFor({ timeout: 6000 });
  await v.getByRole("radio", { name: /^La lleva una persona/ }).check(); await v.getByLabel(/Quién la lleva/).selectOption({ label: "Genaro" });
  await p.keyboard.press("Escape"); await p.waitForTimeout(400);
  const pregunta = await v.getByText(/¿Salir sin registrar\?/).count();
  ok("ses-657-enviar-prueba-esc-con-algo-elegido-pregunta", pregunta === 1 && escritoEn(s, "orders", "PATCH").length === 0, `${pregunta ? "pregunta" : "NO PREGUNTA"} · escrituras ${escritoEn(s, "orders", "PATCH").length}`);
});
await caso("ses-658-enviar-prueba-doble-clic-un-renglon", async ({ p, s }) => {
  s.filas = enPrueba("P-1658"); s.ordenesSeMueven = true; conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, "P-1658", "german");
  await dlg.getByRole("button", { name: /Enviar Prueba al Cliente/ }).click();
  const v = ventanaEnvio(p); await v.waitFor({ timeout: 6000 });
  await v.getByRole("radio", { name: /^Por WhatsApp/ }).check(); await p.waitForTimeout(200);
  // los dos clics sobre el MISMO botón y en seguida (con .dblclick() el segundo caía fuera: el botón cambia a «Registrando…» y se mueve, y su sabotaje no caía)
  await v.getByRole("button", { name: /^Registrar y pasar a / }).evaluate(b => { b.click(); b.click(); });
  await esperarQue(() => escritoEn(s, "order_timeline").length > 0, 6000); await p.waitForTimeout(1200);
  ok("ses-658-enviar-prueba-doble-clic-un-renglon", escritoEn(s, "orders", "PATCH").length === 1 && escritoEn(s, "order_timeline").length === 1 && escritoEn(s, "order_timeline")[0]?.cuerpo?.action === "📤 Prueba al cliente: por WhatsApp · 🖨️ Prueba → 👤 Aprobación",
    `escrituras ${escritoEn(s, "orders", "PATCH").length} · renglones ${escritoEn(s, "order_timeline").length} · «${escritoEn(s, "order_timeline")[0]?.cuerpo?.action}»`);
});
await caso("ses-659-agregar-desde-el-detalle-esc-con-la-foto-pregunta", async ({ p, s }) => {
  const accion = LINEA_SIN + " · Lic. Ramírez por correo" + A_CTP;
  s.filas = autorizada("P-1659", 7659, accion); conLaBaseDeEvidencias(s, [FALTA("P-1659", 7659, accion)]);
  const dlg = await abrirOrden(p, s, "P-1659");
  await dlg.getByRole("button", { name: /Agregar evidencia/ }).first().click();
  const v = ventanaAgregar(p); await v.waitFor({ timeout: 6000 });
  await pegarCaptura(v, pngDe(800, 600)); await archivosListos(v, 1);
  await p.keyboard.press("Escape"); await p.waitForTimeout(400);
  const pregunta = await v.getByText(/¿Salir sin guardar\?/).count();
  ok("ses-659-agregar-desde-el-detalle-esc-con-la-foto-pregunta", pregunta === 1 && subidasA(s).length === 0, `${pregunta ? "pregunta" : "NO PREGUNTA"} · subidas ${subidasA(s).length}`);
});
// v10.84.207 — el punto final, una sola vez (la crítica de la noche del 14-dic): la hora de fDT termina en «a.m.» o «p.m.» y muchos mensajes de la base traen
//   su punto; pegarles otro dejaba «03:37 a.m..» y «no se desliga..». Dos puntos seguidos que no son unos puntos suspensivos («...») son el error.
const dosPuntos = t => /[^.]\.\.(?!\.)/.test(t);
await caso("ses-660-agregar-evidencia-dice-la-autorizacion-con-un-solo-punto", async ({ p, s }) => {
  const accion = LINEA_SIN + " · Lic. Ramírez por correo" + A_CTP;
  s.filas = autorizada("P-1660", 7660, accion); conLaBaseDeEvidencias(s, [FALTA("P-1660", 7660, accion)]);
  const dlg = await abrirOrden(p, s, "P-1660");
  await dlg.getByRole("button", { name: /Agregar evidencia/ }).first().click();
  const v = ventanaAgregar(p); await v.waitFor({ timeout: 6000 });
  const t = ((await v.locator("#agregar-ev-desc").innerText().catch(() => "")) || "").replace(/\s+/g, " ").trim();
  ok("ses-660-agregar-evidencia-dice-la-autorizacion-con-un-solo-punto", /^Cliente autorizó: .+ · .+[ap]\.\s?m\. Queda a tu nombre/.test(t) && !dosPuntos(t), `«${t.slice(0, 200)}»`);
});

// ═══ v10.84.204 — LA PARTE 2: EL ENLACE DEL CLIENTE Y LAS FOTOS CON EL CELULAR (Marcelo, 13-dic, por Central: «sí, van todas las recomendadas») ═══
//   Lo que se decidió: docs/autorizacion-por-enlace.md. En la app:
//   · «Mandar enlace al cliente» en el detalle de la orden que espera al cliente (Diseño o «Aprobación»): la versión que va a ver (la última, o una nueva,
//     achicada a 3000 px) y el enlace, que se enseña UNA vez, con Copiar, WhatsApp y correo; el detalle dice cómo va (enviado, abierto, apagado) y lo que decidió;
//   · lo que el cliente decide NO mueve la orden: la ficha dice «El cliente autorizó · por registrar» y la ventana de registrar viene llena, con su firma como
//     evidencia (ya está en el depósito: sólo se registra, origen «enlace»);
//   · «Con el celular»: un código con su QR; las fotos que manda el celular llegan solas a la lista y se guardan tal cual (origen «celular»); las que llegaron y
//     no se registraron se ofrecen después; la firma del enlace que no se pudo agregar al registrar, también.
//   Vuelta 1: escritas contra la primera versión (SESION_PARTE=8, desde ses-700).
const BUCKET_PRUEBAS = "pruebas-cliente", BUCKET_FOTOS = "fotos-celular";
const TOKEN_204 = "Tk3n_de-prueba-0123456789abcdefg", CODIGO_204 = "Cd1g_de-prueba-0123456789abcdefg";
const HF_204 = "f".repeat(64);
const OCHO_204 = ["textos", "datos", "medidas", "colores", "logos", "acabados", "frente_vuelta", "cantidad"];
const CON_CONTACTO = { client_phone: "4771234567", client_lada: "+52", client_email: "compras@lacteosdelbajio.mx", product: "Etiquetas para queso fresco" };
const PRUEBA204 = (pn, v = 1, x = {}) => ({ id: "pr-" + pn + "-" + v, order_id: "OP-" + pn, version: v, ruta: "OP-" + pn + "/" + String(v).repeat(64) + ".jpg", huella: String(v).repeat(64),
  nombre: "prueba-v" + v + ".jpg", tipo: "image/jpeg", bytes: 204800, subida_en: haceH(5), subida_por_usuario: "preprensa", ...x });
const ENLACE204 = (pn, id, x = {}) => ({ id, order_id: "OP-" + pn, prueba_id: "pr-" + pn + "-1", creado_en: haceH(4), creado_por_nombre: "Noemí", creado_por_rol: "preprensa",
  vence_en: new Date(Date.now() + 6 * 864e5).toISOString(), abierto_en: null, ultima_apertura: null, aperturas: 0, decidido_en: null, anulado_en: null, anulado_motivo: null, ...x });
const DECISION204 = (pn, enlaceId, x = {}) => ({ id: "de-" + enlaceId, enlace_id: enlaceId, order_id: "OP-" + pn, decision: "autorizo", revisado: OCHO_204, cambios: null,
  nombre: "José Pérez", puesto: "Compras", decidida_en: haceH(1), prueba_version: 1, prueba_tipo: "image/jpeg", firma_ruta: "OP-" + pn + "/" + HF_204 + ".png", firma_huella: HF_204, firma_bytes: 4321, ...x });
// la base del cliente: lo que contestan sus funciones (como la migración v10.84.204; el ensayo la probó contra producción)
const conLaBaseDelCliente = (s, { pruebas = [], enlaces = [], decisiones = [], fotos = [] } = {}) => {
  conLaBaseDeEvidencias(s);
  Object.assign(s.filas, { pruebas_cliente: pruebas.slice(), enlaces_cliente: enlaces.slice(), decisiones_cliente: decisiones.slice(), fotos_celular: fotos.slice(), codigos_foto: [] });
  s.contesta["rpc/prueba_cliente_agregar"] = (m, c) => {
    const ya = s.filas.pruebas_cliente.find(x => x.ruta === c.p_ruta); if (ya) return ya;
    const v = s.filas.pruebas_cliente.filter(x => x.order_id === c.p_order_id).length + 1;
    const f = { id: "pr-n" + v, order_id: c.p_order_id, version: v, ruta: c.p_ruta, huella: c.p_huella, nombre: c.p_nombre, tipo: c.p_tipo, bytes: c.p_bytes, subida_en: new Date().toISOString(), subida_por_usuario: "preprensa" };
    s.filas.enlaces_cliente.forEach(x => { if (x.order_id === c.p_order_id && !x.decidido_en && !x.anulado_en) Object.assign(x, { anulado_en: new Date().toISOString(), anulado_motivo: "nueva_version" }); });
    s.filas.pruebas_cliente.unshift(f); return f;
  };
  s.contesta["rpc/enlace_crear"] = (m, c) => {
    const pr = s.filas.pruebas_cliente.find(x => x.id === c.p_prueba_id);
    s.filas.enlaces_cliente.forEach(x => { if (x.order_id === c.p_order_id && !x.decidido_en && !x.anulado_en) Object.assign(x, { anulado_en: new Date().toISOString(), anulado_motivo: "nuevo_enlace" }); });
    const e = ENLACE204(String(c.p_order_id).replace(/^OP-/, ""), "en-n" + (s.filas.enlaces_cliente.length + 1), { prueba_id: c.p_prueba_id, creado_en: new Date().toISOString(), vence_en: new Date(Date.now() + 7 * 864e5).toISOString() });
    s.filas.enlaces_cliente.unshift(e);
    return { enlace_id: e.id, token: TOKEN_204, vence_en: e.vence_en, version: pr ? pr.version : 1, creado_en: e.creado_en };
  };
  s.contesta["rpc/enlace_anular"] = (m, c) => { const e = s.filas.enlaces_cliente.find(x => x.id === c.p_enlace_id); if (e && !e.anulado_en) Object.assign(e, { anulado_en: new Date().toISOString(), anulado_motivo: "a_mano" }); return e || null; };
  s.contesta["rpc/codigo_foto_crear"] = (m, c) => { const id = "cf-" + (s.filas.codigos_foto.length + 1); s.filas.codigos_foto.push({ id, order_id: c.p_order_id });
    return { codigo_id: id, codigo: CODIGO_204, vence_en: new Date(Date.now() + 10 * 60e3).toISOString(), max_fotos: 5, ahora: new Date().toISOString() }; };
  s.contesta["rpc/codigo_foto_cerrar"] = (m, c) => ({ id: c.p_codigo_id, cerrado_motivo: c.p_motivo });
};
// una foto que llegó del celular (de paso): su renglón y sus bytes (lo que contesta su liga firmada)
const fotoDelCelular = (s, pn, codigoId, buf, tipo = "image/png") => {
  const h = huellaDe(buf), ext = tipo === "image/png" ? "png" : "jpg", ruta = "OP-" + pn + "/" + h + "." + ext;
  s.bytesFirmados = { ...(s.bytesFirmados || {}), [BUCKET_FOTOS + "/" + ruta]: buf };
  const f = { id: "fc-" + h.slice(0, 8), codigo_id: codigoId, order_id: "OP-" + pn, ruta, huella: h, tipo, bytes: buf.length, subida_en: new Date().toISOString() };
  s.filas.fotos_celular = [...(Array.isArray(s.filas.fotos_celular) ? s.filas.fotos_celular : []), f];
  return f;
};
const grupoEnlace = d => d.getByRole("group", { name: "El enlace al cliente" });
const ventanaEnlace = p => p.getByRole("dialog", { name: /Mandar enlace al cliente|El enlace de/ });
const mandarEnlaceDesde = async (p, dlg) => { await grupoEnlace(dlg).getByRole("button", { name: /Mandar (otro )?enlace/ }).click(); const v = ventanaEnlace(p); await v.waitFor({ timeout: 6000 }); await p.waitForTimeout(400); return v; };
const ligaDe = v => v.locator("#enlace-liga").inputValue().catch(() => "");
const esperarLiga = async (v, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const x = await ligaDe(v); if (x) return x; await new Promise(r => setTimeout(r, 150)); } return ""; };
const ventanaAgregar204 = p => p.getByRole("dialog", { name: /Agregar evidencia/ });

await caso("ses-700-mandar-enlace-sube-la-version-achicada-y-ensena-el-enlace-una-vez", async ({ p, s }) => {
  s.filas = enDiseno("P-1700", CON_CONTACTO); conLaBaseDelCliente(s);
  const dlg = await abrirOrden(p, s, "P-1700");
  const sinEnlace = await leerTexto(grupoEnlace(dlg)).catch(() => "");
  const v = await mandarEnlaceDesde(p, dlg);
  await v.locator('input[type="file"]').setInputFiles({ name: "Etiqueta queso v1.png", mimeType: "image/png", buffer: pngDe(4000, 3000) });
  await v.getByText(/Imagen · \d/).waitFor({ timeout: 15000 });
  await v.getByRole("button", { name: "Crear el enlace" }).click();
  const liga = await esperarLiga(v);
  const sub = subidasA(s, BUCKET_PRUEBAS), m = sub[0] && medidasJpeg(sub[0].cuerpo), h = sub[0] ? huellaDe(sub[0].cuerpo) : "";
  const ag = llamadasA(s, "prueba_cliente_agregar").map(x => x.cuerpo), cr = llamadasA(s, "enlace_crear").map(x => x.cuerpo);
  const wa = await v.getByRole("link", { name: /WhatsApp/ }).getAttribute("href").catch(() => ""), correo = await v.getByRole("link", { name: /Correo/ }).getAttribute("href").catch(() => "");
  const textoWa = (() => { try { return decodeURIComponent(new URL(wa).searchParams.get("text") || ""); } catch { return ""; } })();
  ok("ses-700-mandar-enlace-sube-la-version-achicada-y-ensena-el-enlace-una-vez",
    /Sin enlace/.test(sinEnlace) && sub.length === 1 && sub[0].tipo === "image/jpeg" && m && Math.max(m.ancho, m.alto) === 3000 && sub[0].ruta === "/storage/v1/object/" + BUCKET_PRUEBAS + "/OP-P-1700/" + h + ".jpg"
    && ag.length === 1 && ag[0].p_ruta === "OP-P-1700/" + h + ".jpg" && ag[0].p_huella === h && ag[0].p_bytes === sub[0].bytes && cr.length === 1 && cr[0].p_prueba_id === "pr-n1"
    && liga === "https://produccion.sygma.mx/autoriza/#t=" + TOKEN_204 && wa.startsWith("https://wa.me/524771234567?text=") && textoWa.includes(liga) && textoWa.includes("P-1700")
    && correo.startsWith("mailto:compras%40lacteosdelbajio.mx?") && decodeURIComponent(correo).includes(liga) && aOrderFiles(s) === 0,
    `antes «${sinEnlace.slice(0, 80)}» · subidas ${sub.map(x => x.ruta + " " + x.tipo + " " + x.bytes).join(", ") || "ninguna"} · medidas ${JSON.stringify(m)} · agregar ${JSON.stringify(ag).slice(0, 160)} · crear ${JSON.stringify(cr)} · liga «${liga}» · wa «${wa.slice(0, 60)}» · correo «${correo.slice(0, 60)}»`);
});
await caso("ses-701-con-una-version-ya-subida-se-manda-esa-sin-subir-nada", async ({ p, s }) => {
  s.filas = enDiseno("P-1701", CON_CONTACTO); conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1701", 1)] });
  const dlg = await abrirOrden(p, s, "P-1701");
  const v = await mandarEnlaceDesde(p, dlg);
  const escogida = await v.getByRole("radio", { name: /La versión 1/ }).isChecked().catch(() => false);
  await v.getByRole("button", { name: "Crear el enlace" }).click();
  const liga = await esperarLiga(v);
  const cr = llamadasA(s, "enlace_crear").map(x => x.cuerpo);
  ok("ses-701-con-una-version-ya-subida-se-manda-esa-sin-subir-nada", escogida && !!liga && subidasA(s, BUCKET_PRUEBAS).length === 0 && llamadasA(s, "prueba_cliente_agregar").length === 0 && cr.length === 1 && cr[0].p_prueba_id === "pr-P-1701-1",
    `la versión 1 escogida ${escogida} · liga «${liga}» · subidas ${subidasA(s, BUCKET_PRUEBAS).length} · crear ${JSON.stringify(cr)}`);
});
await caso("ses-702-cerrar-sin-mandarlo-pregunta-y-con-copiar-ya-no", async ({ p, s }) => {
  s.filas = enDiseno("P-1702", CON_CONTACTO); conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1702", 1)] });
  await p.context().grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  const dlg = await abrirOrden(p, s, "P-1702");
  const v = await mandarEnlaceDesde(p, dlg);
  await v.getByRole("button", { name: "Crear el enlace" }).click(); await esperarLiga(v);
  await v.getByRole("button", { name: "Listo" }).click(); await p.waitForTimeout(300);
  const pregunta = await v.getByText(/Cerrar sin mandarlo/).count(), sigue = await v.count();
  await v.getByRole("button", { name: "Seguir aquí" }).click();
  await v.getByRole("button", { name: /^Copiar/ }).click(); await p.waitForTimeout(300);
  const copiado = await v.getByRole("button", { name: /Copiado/ }).count();
  await v.getByRole("button", { name: "Listo" }).click(); await p.waitForTimeout(400);
  ok("ses-702-cerrar-sin-mandarlo-pregunta-y-con-copiar-ya-no", pregunta === 1 && sigue === 1 && copiado === 1 && (await ventanaEnlace(p).count()) === 0,
    `pregunta ${pregunta} · seguía ${sigue} · «Copiado» ${copiado} · al final abierta ${await ventanaEnlace(p).count()}`);
});
await caso("ses-703-si-la-base-no-crea-el-enlace-lo-dice-y-se-reintenta", async ({ p, s }) => {
  s.filas = enDiseno("P-1703", CON_CONTACTO); conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1703", 1)] });
  s.rpcFalla = "enlace_crear";
  const dlg = await abrirOrden(p, s, "P-1703");
  const v = await mandarEnlaceDesde(p, dlg);
  await v.getByRole("button", { name: "Crear el enlace" }).click(); await p.waitForTimeout(1200);
  const err = await leerTexto(v), sinLiga = !(await ligaDe(v));
  s.rpcFalla = null;
  await v.getByRole("button", { name: "Crear el enlace" }).click();
  const liga = await esperarLiga(v);
  ok("ses-703-si-la-base-no-crea-el-enlace-lo-dice-y-se-reintenta", /No se creó el enlace/.test(err) && sinLiga && !!liga, `«${dicho(err, /No se creó[^.]*\./)}» · sin liga ${sinLiga} · después «${liga}»`);
});
await caso("ses-704-produccion-y-visor-no-mandan-enlace", async ({ p, s }) => {
  s.filas = enDiseno("P-1704", CON_CONTACTO); conLaBaseDelCliente(s);
  const dlg = await abrirOrden(p, s, "P-1704", "gerardo");
  const boton = await dlg.getByRole("button", { name: /Mandar (otro )?enlace/ }).count();
  ok("ses-704-produccion-y-visor-no-mandan-enlace", boton === 0, `Gerardo ve «Mandar enlace» ${boton} veces`);
});
await caso("ses-705-la-orden-que-ya-no-espera-no-ofrece-mandar-pero-dice-lo-que-decidio", async ({ p, s }) => {
  const f = autorizada("P-1705", 9705, "✅ Cliente aprobó la prueba por el enlace · José Pérez (Compras)" + A_CTP);
  s.filas = f; conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1705", 1)], enlaces: [ENLACE204("P-1705", "en-1", { decidido_en: haceH(3) })], decisiones: [DECISION204("P-1705", "en-1", { decidida_en: haceH(3) })] });
  const dlg = await abrirOrden(p, s, "P-1705");
  const g = await leerTexto(grupoEnlace(dlg)).catch(() => ""), boton = await dlg.getByRole("button", { name: /Mandar (otro )?enlace/ }).count();
  ok("ses-705-la-orden-que-ya-no-espera-no-ofrece-mandar-pero-dice-lo-que-decidio", boton === 0 && /El cliente autorizó por el enlace/.test(g) && /José Pérez \(Compras\)/.test(g) && !/Falta registrarla/.test(g),
    `botón ${boton} · «${g.slice(0, 200)}»`);
});
await caso("ses-706-el-enlace-vivo-dice-como-va-y-se-apaga", async ({ p, s }) => {
  s.filas = enDiseno("P-1706", CON_CONTACTO); conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1706", 1)], enlaces: [ENLACE204("P-1706", "en-1", { aperturas: 2, abierto_en: haceH(3), ultima_apertura: haceH(2) })] });
  const dlg = await abrirOrden(p, s, "P-1706");
  const g = grupoEnlace(dlg), antes = await leerTexto(g);
  await g.getByRole("button", { name: "Apagar el enlace" }).click();
  { const si = g.getByRole("button", { name: /Sí, apagarlo/ }); await si.waitFor({ timeout: 1500 }).catch(() => {}); if (await si.count()) await si.click(); }   // (v10.84.206: pregunta antes)
  await p.waitForTimeout(1200);
  const an = llamadasA(s, "enlace_anular").map(x => x.cuerpo), despues = await leerTexto(g);
  ok("ses-706-el-enlace-vivo-dice-como-va-y-se-apaga", /Enviado el .+ por Noemí · versión 1 · vale hasta el .+ · lo abrió 2 veces/.test(antes) && an.length === 1 && an[0].p_enlace_id === "en-1" && /se apagó a mano/.test(despues),
    `antes «${antes.slice(0, 200)}» · anular ${JSON.stringify(an)} · después «${despues.slice(0, 160)}»`);
});
await caso("ses-707-autorizo-por-el-enlace-la-ficha-y-el-detalle-dicen-por-registrar", async ({ p, s }) => {
  s.filas = enDiseno("P-1707", CON_CONTACTO); conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1707", 1)], enlaces: [ENLACE204("P-1707", "en-1", { decidido_en: haceH(1) })], decisiones: [DECISION204("P-1707", "en-1")] });
  await aTodas(p, s, "noemi");
  const ficha = await leerTexto(fichaDe(p, "P-1707")).catch(() => "");
  const dlg = await abrirFicha(p, "P-1707");
  const g = await leerTexto(grupoEnlace(dlg)).catch(() => ""), enElDetalle = await leerTexto(dlg);
  ok("ses-707-autorizo-por-el-enlace-la-ficha-y-el-detalle-dicen-por-registrar", /El cliente autorizó · por registrar/.test(ficha) && /El cliente autorizó por el enlace/.test(g) && /José Pérez \(Compras\)/.test(g)
    && /revisó los 8 puntos/.test(g) && /Falta registrarla/.test(g) && /El cliente autorizó · por registrar/.test(enElDetalle),
    `ficha «${dicho(ficha, /El cliente[^·]*· por registrar/)}» · grupo «${g.slice(0, 220)}»`);
});
await caso("ses-708-registrar-viene-lleno-y-la-firma-entra-como-evidencia-sin-subirla", async ({ p, s }) => {
  s.filas = enDiseno("P-1708", CON_CONTACTO); s.ordenesSeMueven = true;
  conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1708", 1)], enlaces: [ENLACE204("P-1708", "en-1", { decidido_en: haceH(1) })], decisiones: [DECISION204("P-1708", "en-1")] });
  const dlg = await abrirOrden(p, s, "P-1708");
  await autorizar(p, dlg);
  const v = ventanaAut(p), t = await leerTexto(v);
  const escogida = await v.getByRole("radio", { name: /^Autorizó por el enlace/ }).isChecked().catch(() => false), despues = await v.getByRole("checkbox", { name: /La subo después/ }).count();
  const apagado = await pasarApagado(p);
  await pasar(p);
  await esperarQue(() => llamadasA(s, "evidencia_agregar").length > 0, 15000); await p.waitForTimeout(400);
  const u = escritoEn(s, "orders", "PATCH")[0]?.cuerpo, tl = escritoEn(s, "order_timeline")[0]?.cuerpo, rpc = llamadasA(s, "evidencia_agregar").map(x => x.cuerpo);
  ok("ses-708-registrar-viene-lleno-y-la-firma-entra-como-evidencia-sin-subirla", escogida && /José Pérez · Compras/.test(t) && despues === 0 && !apagado && u?.stage === "ctp"
    && tl?.action === "✅ Cliente aprobó la prueba por el enlace · José Pérez (Compras)" + A_CTP && rpc.length === 1 && rpc[0].p_origen === "enlace" && rpc[0].p_ruta === "OP-P-1708/" + HF_204 + ".png"
    && rpc[0].p_huella === HF_204 && rpc[0].p_tipo === "image/png" && rpc[0].p_bytes === 4321 && /Firma de José Pérez/.test(rpc[0].p_nombre || "") && subidasA(s).length === 0,
    `escogida ${escogida} · «La subo después» ${despues} · apagado ${apagado} · etapa ${u?.stage} · «${tl?.action}» · evidencia ${JSON.stringify(rpc).slice(0, 220)} · subidas ${subidasA(s).length}`);
});
await caso("ses-709-con-cambios-la-ventana-los-ensena-y-el-renglon-lo-dice", async ({ p, s }) => {
  s.filas = enDiseno("P-1709", CON_CONTACTO); s.ordenesSeMueven = true;
  conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1709", 1)], enlaces: [ENLACE204("P-1709", "en-1", { decidido_en: haceH(1) })], decisiones: [DECISION204("P-1709", "en-1", { decision: "con_cambios", cambios: "El teléfono es 477 123 4567", revisado: ["textos"] })] });
  await aTodas(p, s, "noemi");
  const ficha = await leerTexto(fichaDe(p, "P-1709")).catch(() => "");
  const dlg = await abrirFicha(p, "P-1709");
  await autorizar(p, dlg);
  const v = ventanaAut(p), t = await leerTexto(v);
  await pasar(p);
  await esperarQue(() => escritoEn(s, "order_timeline").length > 0, 15000);
  const tl = escritoEn(s, "order_timeline")[0]?.cuerpo;
  ok("ses-709-con-cambios-la-ventana-los-ensena-y-el-renglon-lo-dice", /Autorizó con cambios · por registrar/.test(ficha) && /Pidió estos cambios: El teléfono es 477 123 4567/.test(t)
    && tl?.action === "✅ Cliente aprobó la prueba por el enlace, con cambios · José Pérez (Compras)" + A_CTP, `ficha «${dicho(ficha, /Autorizó con cambios[^·]*· por registrar/)}» · ventana «${dicho(t, /Pidió[^.]*/)}» · «${tl?.action}»`);
});
await caso("ses-710-no-autorizo-la-ficha-lo-dice-y-registrar-no-ofrece-el-enlace", async ({ p, s }) => {
  s.filas = enDiseno("P-1710", CON_CONTACTO);
  conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1710", 1)], enlaces: [ENLACE204("P-1710", "en-1", { decidido_en: haceH(1) })], decisiones: [DECISION204("P-1710", "en-1", { decision: "no_autorizo", cambios: "El logo va más grande", revisado: [], firma_ruta: null, firma_huella: null, firma_bytes: null })] });
  await aTodas(p, s, "noemi");
  const ficha = await leerTexto(fichaDe(p, "P-1710")).catch(() => "");
  const dlg = await abrirFicha(p, "P-1710");
  const g = await leerTexto(grupoEnlace(dlg)).catch(() => "");
  await autorizar(p, dlg);
  const opcion = await ventanaAut(p).getByRole("radio", { name: /por el enlace/ }).count();
  ok("ses-710-no-autorizo-la-ficha-lo-dice-y-registrar-no-ofrece-el-enlace", /El cliente no autorizó/.test(ficha) && /Qué corregir: El logo va más grande/.test(g) && /Mandar otro enlace/.test(g) && opcion === 0,
    `ficha «${dicho(ficha, /El cliente no autorizó/)}» · grupo «${g.slice(0, 200)}» · opción del enlace ${opcion}`);
});
await caso("ses-711-la-decision-de-un-enlace-viejo-no-cuenta", async ({ p, s }) => {
  s.filas = enDiseno("P-1711", CON_CONTACTO);
  conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1711", 2, { id: "pr-P-1711-2" }), PRUEBA204("P-1711", 1)],
    enlaces: [ENLACE204("P-1711", "en-2", { prueba_id: "pr-P-1711-2", creado_en: haceH(1) }), ENLACE204("P-1711", "en-1", { creado_en: haceH(6), decidido_en: haceH(5) })],
    decisiones: [DECISION204("P-1711", "en-1", { decidida_en: haceH(5) })] });
  await aTodas(p, s, "noemi");
  const ficha = await leerTexto(fichaDe(p, "P-1711")).catch(() => "");
  const dlg = await abrirFicha(p, "P-1711");
  await autorizar(p, dlg);
  const opcion = await ventanaAut(p).getByRole("radio", { name: /por el enlace/ }).count();
  ok("ses-711-la-decision-de-un-enlace-viejo-no-cuenta", !/por registrar/.test(ficha) && opcion === 0, `ficha «${dicho(ficha, /[^·]*por registrar/)}» · opción ${opcion}`);
});
await caso("ses-712-la-decision-ya-registrada-no-se-ofrece-otra-vez", async ({ p, s }) => {
  s.filas = enDiseno("P-1712", { ...CON_CONTACTO, proof_approved: haceH(1) });
  conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1712", 1)], enlaces: [ENLACE204("P-1712", "en-1", { decidido_en: haceH(3) })], decisiones: [DECISION204("P-1712", "en-1", { decidida_en: haceH(3) })] });
  await aTodas(p, s, "noemi");
  const ficha = await leerTexto(fichaDe(p, "P-1712")).catch(() => "");
  ok("ses-712-la-decision-ya-registrada-no-se-ofrece-otra-vez", !/por registrar/.test(ficha), `ficha «${dicho(ficha, /[^·]*por registrar/)}»`);
});
await caso("ses-713-cliente-aprobo-con-el-enlace-dice-prueba-aprobada-por-el-enlace", async ({ p, s }) => {
  const f = enAprobacion("P-1713", "🖨️ Prueba → 👤 Aprobación", CON_CONTACTO);
  s.filas = f; s.ordenesSeMueven = true;
  conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1713", 1)], enlaces: [ENLACE204("P-1713", "en-1", { decidido_en: haceH(1) })], decisiones: [DECISION204("P-1713", "en-1")] });
  const dlg = await abrirOrden(p, s, "P-1713");
  await dlg.getByRole("button", { name: "Cliente Aprobó", exact: true }).click();
  const v = ventanaAprob(p); await v.waitFor({ timeout: 6000 });
  const escogida = await v.getByRole("radio", { name: /^La aprobó por el enlace/ }).isChecked().catch(() => false);
  await v.getByRole("button", { name: PASAR }).click();
  await esperarQue(() => escritoEn(s, "order_timeline").length > 0, 15000);
  const tl = escritoEn(s, "order_timeline")[0]?.cuerpo;
  ok("ses-713-cliente-aprobo-con-el-enlace-dice-prueba-aprobada-por-el-enlace", escogida && String(tl?.action || "").startsWith("✅ Prueba aprobada por el enlace · José Pérez (Compras) · "), `escogida ${escogida} · «${tl?.action}»`);
});
await caso("ses-714-la-firma-del-enlace-se-ve-como-tal-en-la-evidencia", async ({ p, s }) => {
  const f = autorizada("P-1714", 9714, "✅ Cliente aprobó la prueba por el enlace · José Pérez (Compras)" + A_CTP);
  s.filas = f; conLaBaseDelCliente(s);
  s.filas.evidencias_autorizacion = [EVID("P-1714", "ev-1", 9714, { ruta: "OP-P-1714/" + HF_204 + ".png", huella: HF_204, nombre: "Firma de José Pérez.png", tipo: "image/png", bytes: 4321, origen: "enlace" })];
  const dlg = await abrirOrden(p, s, "P-1714");
  const t = await leerTexto(seccionEvidencia(dlg)).catch(() => "");
  ok("ses-714-la-firma-del-enlace-se-ve-como-tal-en-la-evidencia", /Firma del cliente, por el enlace/.test(t), `«${t.slice(0, 200)}»`);
});
await caso("ses-715-con-el-celular-la-foto-llega-sola-y-se-guarda-tal-cual", async ({ p, s }) => {
  s.filas = enDiseno("P-1715", CON_CONTACTO); s.ordenesSeMueven = true; conLaBaseDelCliente(s);
  const dlg = await abrirOrden(p, s, "P-1715");
  await autorizar(p, dlg);
  const v = ventanaAut(p);
  await responder(p, { como: "aprobo", quien: "Ana Pérez", canal: "WhatsApp", evidencia: null });
  await seccionEvidencia(v).getByRole("button", { name: "Con el celular" }).click();
  const panel = v.getByRole("group", { name: "Fotos con el celular" });
  await panel.getByText("https://produccion.sygma.mx/foto/#c=" + CODIGO_204).waitFor({ timeout: 8000 });
  const qr = await panel.getByRole("img", { name: /Código QR/ }).count(), creado = llamadasA(s, "codigo_foto_crear").map(x => x.cuerpo);
  const foto = fotoDelCelular(s, "P-1715", "cf-1", pngDe(800, 600));
  const llego = await listaEv(v).getByText(/Foto del celular 1/).waitFor({ timeout: 9000 }).then(() => true, () => false);
  const cuenta = await leerTexto(panel);
  await pasar(p);
  await esperarQue(() => llamadasA(s, "evidencia_agregar").length > 0, 15000); await p.waitForTimeout(400);
  const sub = subidasA(s), rpc = llamadasA(s, "evidencia_agregar").map(x => x.cuerpo);
  ok("ses-715-con-el-celular-la-foto-llega-sola-y-se-guarda-tal-cual", qr === 1 && creado.length === 1 && creado[0].p_order_id === "OP-P-1715" && llego && /1 de 5 fotos/.test(cuenta)
    && sub.length === 1 && huellaDe(sub[0].cuerpo) === foto.huella && sub[0].ruta === "/storage/v1/object/" + BUCKET_EV + "/OP-P-1715/" + foto.huella + ".png"
    && rpc.length === 1 && rpc[0].p_origen === "celular" && rpc[0].p_huella === foto.huella,
    `QR ${qr} · creado ${JSON.stringify(creado)} · llegó ${llego} · «${dicho(cuenta, /\d+ de 5 fotos/)}» · subidas ${sub.map(x => x.ruta).join(", ")} · evidencia ${JSON.stringify(rpc).slice(0, 200)}`);
});
await caso("ses-716-al-cerrar-la-ventana-el-codigo-se-cierra", async ({ p, s }) => {
  s.filas = enDiseno("P-1716", CON_CONTACTO); conLaBaseDelCliente(s);
  const dlg = await abrirOrden(p, s, "P-1716");
  await autorizar(p, dlg);
  const v = ventanaAut(p);
  await responder(p, { como: "aprobo", quien: "Ana Pérez", canal: "WhatsApp", evidencia: null });
  await seccionEvidencia(v).getByRole("button", { name: "Con el celular" }).click();
  await v.getByRole("group", { name: "Fotos con el celular" }).getByText(/produccion\.sygma\.mx\/foto/).waitFor({ timeout: 8000 });
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  const salir = v.getByRole("button", { name: "Salir sin registrar" }); if (await salir.count()) await salir.click();
  await esperarQue(() => llamadasA(s, "codigo_foto_cerrar").length > 0, 5000);
  const ce = llamadasA(s, "codigo_foto_cerrar").map(x => x.cuerpo);
  ok("ses-716-al-cerrar-la-ventana-el-codigo-se-cierra", ce.length >= 1 && ce[0].p_codigo_id === "cf-1" && ce[0].p_motivo === "ventana", `cerrar ${JSON.stringify(ce)}`);
});
await caso("ses-717-la-foto-que-llega-a-medias-no-entra", async ({ p, s }) => {
  s.filas = enDiseno("P-1717", CON_CONTACTO); conLaBaseDelCliente(s);
  const dlg = await abrirOrden(p, s, "P-1717");
  await autorizar(p, dlg);
  const v = ventanaAut(p);
  await responder(p, { como: "aprobo", quien: "Ana Pérez", canal: "WhatsApp", evidencia: null });
  await seccionEvidencia(v).getByRole("button", { name: "Con el celular" }).click();
  const panel = v.getByRole("group", { name: "Fotos con el celular" });
  await panel.getByText(/produccion\.sygma\.mx\/foto/).waitFor({ timeout: 8000 });
  const foto = fotoDelCelular(s, "P-1717", "cf-1", pngDe(600, 400));
  s.bytesFirmados[BUCKET_FOTOS + "/" + foto.ruta] = pngDe(600, 400).subarray(0, 300);   // llegó cortada
  const aviso = await panel.getByText(/llegó incompleta/).waitFor({ timeout: 9000 }).then(() => true, () => false);
  const enLista = await listaEv(v).getByText(/Foto del celular/).count().catch(() => 0);
  ok("ses-717-la-foto-que-llega-a-medias-no-entra", aviso && enLista === 0, `aviso ${aviso} · en la lista ${enLista}`);
});
await caso("ses-718-las-fotos-del-celular-que-no-se-registraron-se-ofrecen-despues", async ({ p, s }) => {
  const f = autorizada("P-1718", 9718, LINEA_APROBO + " · Ana Pérez por WhatsApp" + A_CTP);
  s.filas = f; conLaBaseDelCliente(s);
  const foto = fotoDelCelular(s, "P-1718", "cf-viejo", pngDe(700, 500));
  const dlg = await abrirOrden(p, s, "P-1718");
  await seccionEvidencia(dlg).getByRole("button", { name: "Agregar evidencia" }).click();
  const v = ventanaAgregar204(p); await v.waitFor({ timeout: 6000 });
  // (vuelta 1: contaba antes de que la ventana terminara de leer las fotos; la nota llega después de su lectura)
  const nota = await v.getByText(/Llegó 1 foto del celular para esta orden que no se registró/).waitFor({ timeout: 8000 }).then(() => 1, () => 0);
  await v.getByRole("button", { name: "Agregarla" }).click();
  await listaEv(v).getByText(/Foto del celular/).waitFor({ timeout: 8000 });
  await v.getByRole("button", { name: /^Guardar la evidencia/ }).click();
  await esperarQue(() => llamadasA(s, "evidencia_agregar").length > 0, 15000);
  const rpc = llamadasA(s, "evidencia_agregar").map(x => x.cuerpo);
  ok("ses-718-las-fotos-del-celular-que-no-se-registraron-se-ofrecen-despues", nota === 1 && rpc.length === 1 && rpc[0].p_origen === "celular" && rpc[0].p_huella === foto.huella,
    `nota ${nota} · evidencia ${JSON.stringify(rpc).slice(0, 200)}`);
});
await caso("ses-719-la-firma-del-enlace-que-falto-se-ofrece-al-agregar-evidencia", async ({ p, s }) => {
  const f = autorizada("P-1719", 9719, "✅ Cliente aprobó la prueba por el enlace · José Pérez (Compras)" + A_CTP);
  s.filas = f; conLaBaseDelCliente(s, { enlaces: [ENLACE204("P-1719", "en-1", { decidido_en: haceH(3) })], decisiones: [DECISION204("P-1719", "en-1", { decidida_en: haceH(3) })] });
  const dlg = await abrirOrden(p, s, "P-1719");
  await seccionEvidencia(dlg).getByRole("button", { name: "Agregar evidencia" }).click();
  const v = ventanaAgregar204(p); await v.waitFor({ timeout: 6000 });
  // (vuelta 1: contaba antes de que la ventana terminara de leer las decisiones del cliente)
  const nota = await v.getByText(/La firma de José Pérez por el enlace/).waitFor({ timeout: 8000 }).then(() => 1, () => 0);
  await v.getByRole("button", { name: "Agregarla" }).click(); await p.waitForTimeout(300);
  await v.getByRole("button", { name: /^Guardar la evidencia/ }).click();
  await esperarQue(() => llamadasA(s, "evidencia_agregar").length > 0, 15000);
  const rpc = llamadasA(s, "evidencia_agregar").map(x => x.cuerpo);
  ok("ses-719-la-firma-del-enlace-que-falto-se-ofrece-al-agregar-evidencia", nota === 1 && rpc.length === 1 && rpc[0].p_origen === "enlace" && rpc[0].p_huella === HF_204 && subidasA(s).length === 0,
    `nota ${nota} · evidencia ${JSON.stringify(rpc).slice(0, 200)} · subidas ${subidasA(s).length}`);
});
await caso("ses-720-sin-leer-el-enlace-no-dice-nada-falso", async ({ p, s }) => {
  s.filas = enDiseno("P-1720", CON_CONTACTO); conLaBaseDelCliente(s);
  s.filas.enlaces_cliente = "falla";
  const dlg = await abrirOrden(p, s, "P-1720");
  // (vuelta 1: leía en seguida y salía «Leyendo…», lo correcto: supabase-js reintenta tres veces un GET con 503, ~7 s, antes de que llegue el error)
  await grupoEnlace(dlg).getByText(/No se pudo leer el enlace al cliente/).waitFor({ timeout: 12000 }).catch(() => {});
  const g = await leerTexto(grupoEnlace(dlg)).catch(() => "");
  ok("ses-720-sin-leer-el-enlace-no-dice-nada-falso", /No se pudo leer el enlace al cliente/.test(g) && /Reintentar/.test(g) && !/Sin enlace/.test(g), `«${g.slice(0, 160)}»`);
});
await caso("ses-721-el-doble-clic-en-crear-el-enlace-crea-uno", async ({ p, s }) => {
  s.filas = enDiseno("P-1721", CON_CONTACTO); conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1721", 1)] });
  s.retrasoEscritura = { ...(s.retrasoEscritura || {}), "rpc/enlace_crear": 600 };
  const dlg = await abrirOrden(p, s, "P-1721");
  const v = await mandarEnlaceDesde(p, dlg);
  await v.getByRole("button", { name: "Crear el enlace" }).evaluate(b => { b.click(); b.click(); });
  await esperarLiga(v);
  ok("ses-721-el-doble-clic-en-crear-el-enlace-crea-uno", llamadasA(s, "enlace_crear").length === 1, `crear ${llamadasA(s, "enlace_crear").length}`);
});
await caso("ses-722-un-archivo-que-no-es-prueba-se-dice-y-no-deja-crear", async ({ p, s }) => {
  s.filas = enDiseno("P-1722", CON_CONTACTO); conLaBaseDelCliente(s);
  const dlg = await abrirOrden(p, s, "P-1722");
  const v = await mandarEnlaceDesde(p, dlg);
  await v.locator('input[type="file"]').setInputFiles({ name: "notas.txt", mimeType: "text/plain", buffer: Buffer.from("no es una prueba") });
  await p.waitForTimeout(500);
  const t = await leerTexto(v), apagado = await v.getByRole("button", { name: "Crear el enlace" }).isDisabled();
  ok("ses-722-un-archivo-que-no-es-prueba-se-dice-y-no-deja-crear", /no es imagen ni PDF/.test(t) && apagado, `«${dicho(t, /«notas\.txt»[^.]*\./)}» · apagado ${apagado}`);
});

// ── v10.84.204 — vuelta 2, por donde no se diseñó: lo que cambia mientras la ventana está abierta, el código que vence, los datos raros (catálogo de break-ui),
//   el vendedor con lo suyo, las dos pantallas de Marcelo y lo que falla al registrar ──
await caso("ses-730-la-orden-que-se-movio-mientras-mandaba-lo-dice-la-base", async ({ p, s }) => {
  s.filas = enDiseno("P-1730", CON_CONTACTO); conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1730", 1)] });
  const dlg = await abrirOrden(p, s, "P-1730");
  const v = await mandarEnlaceDesde(p, dlg);
  // la base lo rechaza como lo rechaza la de verdad (P0001 con su mensaje)
  await p.route(/\/rest\/v1\/rpc\/enlace_crear/, r => r.fulfill({ status: 400, headers: { "access-control-allow-origin": "*", "content-type": "application/json" },
    body: JSON.stringify({ code: "P0001", message: "P-1730 no está esperando la autorización del cliente: ya está en otra etapa.", details: null, hint: null }) }));
  await v.getByRole("button", { name: "Crear el enlace" }).click(); await p.waitForTimeout(1200);
  const t = await leerTexto(v);
  ok("ses-730-la-orden-que-se-movio-mientras-mandaba-lo-dice-la-base", /No se creó el enlace: P-1730 no está esperando la autorización del cliente/.test(t) && !(await ligaDe(v)), `«${dicho(t, /No se creó[^.]*\./)}»`);
});
await caso("ses-731-el-vendedor-manda-el-enlace-de-lo-suyo", async ({ p, s }) => {
  s.filas = enDiseno("P-1731", { ...CON_CONTACTO, created_by: "genaro", agent: "Genaro" }); conLaBaseDelCliente(s);
  const dlg = await abrirOrden(p, s, "P-1731", "genaro");
  const boton = await dlg.getByRole("button", { name: "Mandar enlace al cliente" }).count();
  ok("ses-731-el-vendedor-manda-el-enlace-de-lo-suyo", boton === 1, `Genaro ve «Mandar enlace al cliente» ${boton} veces en su orden`);
});
await caso("ses-732-el-codigo-que-vence-ofrece-otro-y-cierra-el-viejo", async ({ p, s }) => {
  s.filas = enDiseno("P-1732", CON_CONTACTO); conLaBaseDelCliente(s);
  let n = 0;
  s.contesta["rpc/codigo_foto_crear"] = (m, c) => { n++; return { codigo_id: "cf-" + n, codigo: CODIGO_204, vence_en: new Date(Date.now() + (n === 1 ? 1500 : 600000)).toISOString(), max_fotos: 5, ahora: new Date().toISOString() }; };
  const dlg = await abrirOrden(p, s, "P-1732");
  await autorizar(p, dlg);
  const v = ventanaAut(p);
  await responder(p, { como: "aprobo", quien: "Ana Pérez", canal: "WhatsApp", evidencia: null });
  await seccionEvidencia(v).getByRole("button", { name: "Con el celular" }).click();
  const panel = v.getByRole("group", { name: "Fotos con el celular" });
  await panel.getByText(/El código venció/).waitFor({ timeout: 9000 });
  await panel.getByRole("button", { name: "Otro código" }).click();
  await panel.getByText(/Vence en (9|10):\d\d/).waitFor({ timeout: 8000 });
  const ce = llamadasA(s, "codigo_foto_cerrar").map(x => x.cuerpo);
  ok("ses-732-el-codigo-que-vence-ofrece-otro-y-cierra-el-viejo", n === 2 && ce.some(x => x.p_codigo_id === "cf-1"), `códigos ${n} · cerrados ${JSON.stringify(ce)}`);
});
await caso("ses-733-si-no-se-crea-el-codigo-lo-dice-y-se-reintenta", async ({ p, s }) => {
  s.filas = enDiseno("P-1733", CON_CONTACTO); conLaBaseDelCliente(s);
  s.rpcFalla = "codigo_foto_crear";
  const dlg = await abrirOrden(p, s, "P-1733");
  await autorizar(p, dlg);
  const v = ventanaAut(p);
  await responder(p, { como: "aprobo", quien: "Ana Pérez", canal: "WhatsApp", evidencia: null });
  await seccionEvidencia(v).getByRole("button", { name: "Con el celular" }).click();
  const panel = v.getByRole("group", { name: "Fotos con el celular" });
  const err = await panel.getByText(/No se pudo crear el código/).waitFor({ timeout: 8000 }).then(() => true, () => false);
  s.rpcFalla = null;
  await panel.getByRole("button", { name: "Reintentar" }).click();
  const listo = await panel.getByText(/produccion\.sygma\.mx\/foto/).waitFor({ timeout: 8000 }).then(() => true, () => false);
  ok("ses-733-si-no-se-crea-el-codigo-lo-dice-y-se-reintenta", err && listo, `error ${err} · después ${listo}`);
});
await caso("ses-734-con-seis-archivos-ya-la-foto-del-celular-no-entra-y-lo-dice", async ({ p, s }) => {
  s.filas = enDiseno("P-1734", CON_CONTACTO); conLaBaseDelCliente(s);
  const dlg = await abrirOrden(p, s, "P-1734");
  await autorizar(p, dlg);
  const v = ventanaAut(p);
  await responder(p, { como: "aprobo", quien: "Ana Pérez", canal: "WhatsApp", evidencia: null });
  await subirArchivo(v, [1, 2, 3, 4, 5, 6].map(i => ({ name: "f" + i + ".png", mimeType: "image/png", buffer: pngDe(200 + i, 150) })));
  await archivosListos(v, 6);
  await seccionEvidencia(v).getByRole("button", { name: "Con el celular" }).click();
  const panel = v.getByRole("group", { name: "Fotos con el celular" });
  await panel.getByText(/produccion\.sygma\.mx\/foto/).waitFor({ timeout: 8000 });
  fotoDelCelular(s, "P-1734", "cf-1", pngDe(640, 480));
  const aviso = await seccionEvidencia(v).getByText(/no entró/).waitFor({ timeout: 9000 }).then(() => true, () => false);
  const cuantos = await listaEv(v).getByRole("listitem").count();
  ok("ses-734-con-seis-archivos-ya-la-foto-del-celular-no-entra-y-lo-dice", aviso && cuantos === 6, `aviso ${aviso} · en la lista ${cuantos}`);
});
await caso("ses-735-datos-raros-del-cliente-se-leen-sin-romper-la-ficha-ni-el-detalle", async ({ p, s }) => {
  const largo = "María José Ñúñez-O'Connor de la Santísima Trinidad Hernández-Villaseñor 🌮", cambios = "שלום — " + "y".repeat(1990);
  s.filas = enDiseno("P-1735", CON_CONTACTO);
  conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1735", 1)], enlaces: [ENLACE204("P-1735", "en-1", { decidido_en: haceH(1) })],
    decisiones: [DECISION204("P-1735", "en-1", { decision: "con_cambios", nombre: largo, puesto: "<img src=x onerror=alert(1)> Jefa de Compras y Abastecimiento", cambios, revisado: ["textos"] })] });
  let alerta = false; p.on("dialog", d => { alerta = true; d.dismiss().catch(() => {}); });
  await aTodas(p, s, "noemi");
  const dlg = await abrirFicha(p, "P-1735");
  const g = grupoEnlace(dlg), t = await leerTexto(g);
  const desborda = await dlg.evaluate(el => el.scrollWidth > el.clientWidth + 1);
  await autorizar(p, dlg);
  const v = ventanaAut(p), desbordaV = await v.evaluate(el => { const c = el.firstElementChild || el; return c.scrollWidth > c.clientWidth + 1; });
  ok("ses-735-datos-raros-del-cliente-se-leen-sin-romper-la-ficha-ni-el-detalle", t.includes("María José Ñúñez-O'Connor") && t.includes("<img src=x onerror=alert(1)>") && !alerta && !desborda && !desbordaV,
    `en el detalle ${t.includes("María José")} · el puesto como texto ${t.includes("<img src=x")} · alerta ${alerta} · desborda el detalle ${desborda} · la ventana ${desbordaV}`);
}, { viewport: { width: 1366, height: 768 } });
await caso("ses-736-la-ventana-del-enlace-a-1920-y-a-1366-se-ve-completa", async ({ p, s }) => {
  s.filas = enDiseno("P-1736", CON_CONTACTO); conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1736", 1)] });
  const dlg = await abrirOrden(p, s, "P-1736");
  const v = await mandarEnlaceDesde(p, dlg);
  await v.getByRole("button", { name: "Crear el enlace" }).click(); await esperarLiga(v);
  const r = await v.evaluate(el => { const b = el.getBoundingClientRect(); return { dentro: b.top >= 0 && b.bottom <= window.innerHeight && b.left >= 0 && b.right <= window.innerWidth, desborda: el.scrollWidth > el.clientWidth + 1 }; });
  const botones = await v.getByRole("button", { name: /^Copiar/ }).isVisible() && await v.getByRole("link", { name: /WhatsApp/ }).isVisible() && await v.getByRole("link", { name: /Correo/ }).isVisible();
  ok("ses-736-la-ventana-del-enlace-a-1920-y-a-1366-se-ve-completa", r.dentro && !r.desborda && botones, JSON.stringify({ ...r, botones }));
}, { viewport: { width: 1920, height: 1080 } });
await caso("ses-737-si-la-firma-no-se-registra-al-pasar-se-dice-y-la-orden-queda-falta-la-evidencia", async ({ p, s }) => {
  s.filas = enDiseno("P-1737", CON_CONTACTO); s.ordenesSeMueven = true;
  conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1737", 1)], enlaces: [ENLACE204("P-1737", "en-1", { decidido_en: haceH(1) })], decisiones: [DECISION204("P-1737", "en-1")] });
  s.rpcFalla = "evidencia_agregar";
  const dlg = await abrirOrden(p, s, "P-1737");
  await autorizar(p, dlg);
  await pasar(p);
  const v = ventanaAut(p);
  const falla = await v.getByText(/No se subió: «Firma de José Pérez\.png»/).waitFor({ timeout: 12000 }).then(() => true, () => false);
  const u = escritoEn(s, "orders", "PATCH")[0]?.cuerpo;
  ok("ses-737-si-la-firma-no-se-registra-al-pasar-se-dice-y-la-orden-queda-falta-la-evidencia", falla && u?.stage === "ctp" && (await v.getByRole("button", { name: "La subo después" }).count()) === 1,
    `la falla ${falla} · etapa ${u?.stage}`);
});
await caso("ses-738-escoger-otra-respuesta-y-regresar-al-enlace-sigue-lleno", async ({ p, s }) => {
  s.filas = enDiseno("P-1738", CON_CONTACTO); s.ordenesSeMueven = true;
  conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1738", 1)], enlaces: [ENLACE204("P-1738", "en-1", { decidido_en: haceH(1) })], decisiones: [DECISION204("P-1738", "en-1")] });
  const dlg = await abrirOrden(p, s, "P-1738");
  await autorizar(p, dlg, "Sin CTP, Lista");
  const v = ventanaAut(p);
  await v.getByRole("radio", { name: COMO.aprobo }).check(); await p.waitForTimeout(200);
  const pideCanal = await pasarApagado(p);
  await v.getByRole("radio", { name: /^Autorizó por el enlace/ }).check(); await p.waitForTimeout(200);
  await pasar(p);
  await esperarQue(() => escritoEn(s, "order_timeline").length > 0, 15000);
  const tl = escritoEn(s, "order_timeline")[0]?.cuerpo;
  ok("ses-738-escoger-otra-respuesta-y-regresar-al-enlace-sigue-lleno", pideCanal && tl?.action === "✅ Cliente aprobó la prueba por el enlace · José Pérez (Compras)" + A_LISTA, `con «Aprobó» pedía más ${pideCanal} · «${tl?.action}»`);
});
await caso("ses-739-el-doble-clic-al-registrar-por-el-enlace-registra-una-vez", async ({ p, s }) => {
  s.filas = enDiseno("P-1739", CON_CONTACTO); s.ordenesSeMueven = true;
  conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1739", 1)], enlaces: [ENLACE204("P-1739", "en-1", { decidido_en: haceH(1) })], decisiones: [DECISION204("P-1739", "en-1")] });
  const dlg = await abrirOrden(p, s, "P-1739");
  await autorizar(p, dlg);
  await ventanaAut(p).getByRole("button", { name: PASAR }).evaluate(b => { b.click(); b.click(); });
  await esperarQue(() => llamadasA(s, "evidencia_agregar").length > 0, 15000); await p.waitForTimeout(800);
  ok("ses-739-el-doble-clic-al-registrar-por-el-enlace-registra-una-vez", escritoEn(s, "orders", "PATCH").length === 1 && llamadasA(s, "evidencia_agregar").length === 1,
    `PATCH ${escritoEn(s, "orders", "PATCH").length} · evidencia ${llamadasA(s, "evidencia_agregar").length}`);
});

// ── v10.84.206: la segunda pasada de /impeccable critique en las piezas de la app. Vuelta 1, escrita ANTES del arreglo: tiene que caer contra la 205 ──
await caso("ses-740-con-el-enlace-listo-lo-lleno-es-mandarlo", async ({ p, s }) => {
  s.filas = enDiseno("P-1740", CON_CONTACTO); conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1740", 1)] });
  const dlg = await abrirOrden(p, s, "P-1740");
  const v = await mandarEnlaceDesde(p, dlg);
  await v.getByRole("button", { name: "Crear el enlace" }).click();
  await esperarLiga(v);
  await p.waitForTimeout(600);   // (los botones cambian de fondo con una transición: React reusa «Cancelar» como «Listo»; se mide ya quieto)
  const r = await v.evaluate(d => {
    const lum = c => { const n = (c.match(/[\d.]+/g) || []).map(Number), f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(n[0]) + 0.7152 * f(n[1]) + 0.0722 * f(n[2]); };
    const ctrls = [...d.querySelectorAll("button, a")].filter(e => e.offsetParent).map(e => { const bg = getComputedStyle(e).backgroundColor, a = (bg.match(/[\d.]+/g) || [])[3]; return { t: e.textContent.trim(), bg, lleno: a !== "0" && lum(bg) < 0.5 }; });
    return { llenos: ctrls.filter(c => c.lleno).map(c => c.t), todos: ctrls.map(c => c.t + " = " + c.bg) };
  });
  ok("ses-740-con-el-enlace-listo-lo-lleno-es-mandarlo", r.llenos.length === 1 && /WhatsApp al cliente/.test(r.llenos[0]),
    `lo lleno: ${JSON.stringify(r.llenos)} de ${JSON.stringify(r.todos)} (con el enlace listo, lo que falta es mandarlo: «Listo» sólo cierra)`);
});
await caso("ses-741-el-reloj-del-codigo-no-se-anuncia-cada-3-segundos", async ({ p, s }) => {
  s.filas = enDiseno("P-1741", CON_CONTACTO); conLaBaseDelCliente(s);
  const dlg = await abrirOrden(p, s, "P-1741");
  await autorizar(p, dlg);
  const v = ventanaAut(p);
  await responder(p, { como: "aprobo", quien: "Ana Pérez", canal: "WhatsApp", evidencia: null });
  await seccionEvidencia(v).getByRole("button", { name: "Con el celular" }).click();
  const panel = v.getByRole("group", { name: "Fotos con el celular" });
  await panel.getByText(/de 5 fotos/).waitFor({ timeout: 8000 });
  const vivos = await panel.evaluate(g => [...g.querySelectorAll("[aria-live]")].map(e => e.textContent.trim()));
  ok("ses-741-el-reloj-del-codigo-no-se-anuncia-cada-3-segundos", vivos.length >= 1 && vivos.every(t => !/Vence en/.test(t)) && vivos.some(t => /de 5 fotos/.test(t)),
    `lo que se anuncia: ${JSON.stringify(vivos)} (el reloj cambia cada 3 s y el lector de pantalla lo repetiría sin parar; sólo las fotos que llegan)`);
});
await caso("ses-742-apagar-el-enlace-pregunta-antes", async ({ p, s }) => {
  s.filas = enDiseno("P-1742", CON_CONTACTO); conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1742", 1)], enlaces: [ENLACE204("P-1742", "en-1")] });
  const dlg = await abrirOrden(p, s, "P-1742");
  const g = grupoEnlace(dlg);
  await g.getByRole("button", { name: "Apagar el enlace" }).click(); await p.waitForTimeout(700);
  const sinPreguntar = llamadasA(s, "enlace_anular").length;
  const si = g.getByRole("button", { name: /Sí, apagarlo/ }), pregunta = await si.count();
  if (pregunta) { await si.click(); await p.waitForTimeout(900); }
  ok("ses-742-apagar-el-enlace-pregunta-antes", sinPreguntar === 0 && pregunta === 1 && llamadasA(s, "enlace_anular").length === 1,
    `al tocar «Apagar»: ${sinPreguntar} llamadas sin preguntar · pregunta ${pregunta} · después ${llamadasA(s, "enlace_anular").length} (apagarlo deja al cliente sin poder decidir)`);
});

await caso("ses-743-al-decir-no-el-foco-regresa-a-apagar", async ({ p, s }) => {
  s.filas = enDiseno("P-1743", CON_CONTACTO); conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1743", 1)], enlaces: [ENLACE204("P-1743", "en-1")] });
  const dlg = await abrirOrden(p, s, "P-1743");
  const g = grupoEnlace(dlg);
  await g.getByRole("button", { name: "Apagar el enlace" }).click();
  const no = g.getByRole("button", { name: "No", exact: true });
  await no.waitFor({ timeout: 3000 });
  const enNo = await no.evaluate(b => b === document.activeElement);
  await p.keyboard.press("Enter"); await p.waitForTimeout(400);
  const r = await p.evaluate(() => ({ foco: document.activeElement === document.body ? "BODY" : (document.activeElement.textContent || "").trim().slice(0, 30) }));
  ok("ses-743-al-decir-no-el-foco-regresa-a-apagar", enNo && r.foco === "Apagar el enlace" && llamadasA(s, "enlace_anular").length === 0,
    `el foco en «No» al preguntar ${enNo} · después de «No», en «${r.foco}» · llamadas ${llamadasA(s, "enlace_anular").length}`);
});
await caso("ses-744-sin-telefono-lo-lleno-es-copiar", async ({ p, s }) => {
  s.filas = enDiseno("P-1744", { ...CON_CONTACTO, client_phone: "" }); conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1744", 1)] });
  const dlg = await abrirOrden(p, s, "P-1744");
  const v = await mandarEnlaceDesde(p, dlg);
  await v.getByRole("button", { name: "Crear el enlace" }).click();
  await esperarLiga(v); await p.waitForTimeout(600);
  const llenos = await v.evaluate(d => {
    const lum = c => { const n = (c.match(/[\d.]+/g) || []).map(Number), f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(n[0]) + 0.7152 * f(n[1]) + 0.0722 * f(n[2]); };
    return [...d.querySelectorAll("button, a")].filter(e => e.offsetParent).filter(e => { const bg = getComputedStyle(e).backgroundColor; return (bg.match(/[\d.]+/g) || [])[3] !== "0" && lum(bg) < 0.5; }).map(e => e.textContent.trim());
  });
  ok("ses-744-sin-telefono-lo-lleno-es-copiar", llenos.length === 1 && /Copiar/.test(llenos[0]), `lo lleno sin teléfono: ${JSON.stringify(llenos)}`);
});
// v10.84.207 — el punto final, una sola vez (vuelta 1: escritas contra la 206). El enlace apagado decía «se apagó a mano el 14-dic, 03:37 a.m..» y, por otro
//   enlace, «se apagó porque se mandó otro el 14-dic…» (el porqué en medio de la fecha): la hora con su punto, y el porqué al final.
await caso("ses-745-el-enlace-apagado-a-mano-dice-la-hora-con-un-solo-punto", async ({ p, s }) => {
  s.filas = enDiseno("P-1745", CON_CONTACTO); conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1745", 1)], enlaces: [ENLACE204("P-1745", "en-1", { anulado_en: haceH(2), anulado_motivo: "a_mano" })] });
  const dlg = await abrirOrden(p, s, "P-1745");
  const t = (await leerTexto(grupoEnlace(dlg))).trim();
  ok("ses-745-el-enlace-apagado-a-mano-dice-la-hora-con-un-solo-punto", /se apagó a mano el .+[ap]\.\s?m\.$/.test(t) && !dosPuntos(t), `«${t.slice(0, 200)}»`);
});
await caso("ses-746-el-enlace-apagado-por-otro-dice-la-hora-y-despues-el-porque", async ({ p, s }) => {
  s.filas = enDiseno("P-1746", CON_CONTACTO); conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1746", 1)], enlaces: [ENLACE204("P-1746", "en-1", { anulado_en: haceH(2), anulado_motivo: "nuevo_enlace" })] });
  const dlg = await abrirOrden(p, s, "P-1746");
  const t = (await leerTexto(grupoEnlace(dlg))).trim();
  ok("ses-746-el-enlace-apagado-por-otro-dice-la-hora-y-despues-el-porque", /se apagó el .+[ap]\.\s?m\., porque se mandó otro\.$/.test(t) && !dosPuntos(t), `«${t.slice(0, 200)}»`);
});
// el porqué de la base que ya trae su punto (153 de los 420 RAISE de docs/migrations): «No se desligó F-169: … no se desliga..». El mismo `motivoDeLaBase(e)+"."`
//   en diez lugares (cancelar, ligar, folio, la forma de la orden); éste prueba uno con la app real, y ses-748 lee el código de todos.
await caso("ses-747-el-porque-de-la-base-que-ya-trae-su-punto-sale-con-uno", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN(); s.rpcRespuestas = RESPUESTAS_PLAN; s.rpcFalla = "cancel_oc_invoice_split_group"; s.rpcFallaMensaje = "F-169 ya tiene un pago aplicado: no se desliga.";
  await abrirHotsson(p, s, "marcelo");
  await grupoDelPlan(p).last().click(); await p.waitForTimeout(500);
  await motivoDelPlan(p).fill("Se ligó la factura equivocada");
  await confirmarDelPlan(p, "F-169").click();
  await p.waitForFunction(() => /no se desliga/.test(document.body.innerText), null, { timeout: 8000, polling: 200 }).catch(() => {});
  const v = await textoDe(ventanaDelPlan(p));
  ok("ses-747-el-porque-de-la-base-que-ya-trae-su-punto-sale-con-uno", /No se desligó F-169: F-169 ya tiene un pago aplicado: no se desliga\.(?!\.)/.test(v) && !dosPuntos(v), `la ventana: «${v.slice(-170)}»`);
});
// y el guardián: ningún texto de la app le pega un punto a lo que puede traer el suyo (la hora de fDT o fmtDate, el porqué de motivoDeLaBase). Lee el código.
await caso("ses-748-ningun-texto-pega-un-punto-despues-de-la-hora-o-del-porque-de-la-base", async () => {
  const src = fs.readFileSync(path.join(RAIZ, "src", "App.jsx"), "utf8"), malos = [];
  for (const nombre of ["fDT", "fmtDate", "motivoDeLaBase"]) {
    const re = new RegExp("(?<![A-Za-z0-9_.])" + nombre + "\\(", "g"); let m;
    while ((m = re.exec(src))) {
      let i = m.index + m[0].length, prof = 1;
      while (i < src.length && prof) { if (src[i] === "(") prof++; else if (src[i] === ")") prof--; i++; }
      const sigue = src.slice(i, i + 14).replace(/^[\s)]*/, "");   // (también «(porque||motivoDeLaBase(e))+". …»)
      if (/^(\+\s*["'`]\.|\}\.)/.test(sigue) && !/^(\+\s*["'`]\.\.\.|\}\.\.\.)/.test(sigue)) malos.push(nombre + " en el renglón " + (src.slice(0, m.index).split("\n").length));
    }
  }
  ok("ses-748-ningun-texto-pega-un-punto-despues-de-la-hora-o-del-porque-de-la-base", malos.length === 0, malos.length ? "le pegan un punto: " + malos.join(", ") : "ninguno");
});
// v10.84.207, vuelta 2 (escritas después del arreglo; saboteadas contra la 206): otro porqué, ninguno, y el porqué de la base con signo, con abreviatura o sin punto
await caso("ses-749-el-enlace-apagado-por-otra-version-dice-la-hora-y-despues-el-porque", async ({ p, s }) => {
  s.filas = enDiseno("P-1749", CON_CONTACTO); conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1749", 1)], enlaces: [ENLACE204("P-1749", "en-1", { anulado_en: haceH(10), anulado_motivo: "nueva_version" })] });
  const dlg = await abrirOrden(p, s, "P-1749");
  const t = (await leerTexto(grupoEnlace(dlg))).trim();
  ok("ses-749-el-enlace-apagado-por-otra-version-dice-la-hora-y-despues-el-porque", /se apagó el .+[ap]\.\s?m\., porque hay otra versión\.$/.test(t) && !dosPuntos(t), `«${t.slice(0, 200)}»`);
});
await caso("ses-750-el-enlace-apagado-sin-porque-conocido-cierra-con-la-hora", async ({ p, s }) => {
  s.filas = enDiseno("P-1750", CON_CONTACTO); conLaBaseDelCliente(s, { pruebas: [PRUEBA204("P-1750", 1)], enlaces: [ENLACE204("P-1750", "en-1", { anulado_en: haceH(14), anulado_motivo: null })] });
  const dlg = await abrirOrden(p, s, "P-1750");
  const t = (await leerTexto(grupoEnlace(dlg))).trim();
  ok("ses-750-el-enlace-apagado-sin-porque-conocido-cierra-con-la-hora", /se apagó el .+[ap]\.\s?m\.$/.test(t) && !/porque/.test(t) && !dosPuntos(t), `«${t.slice(0, 200)}»`);
});
await caso("ses-751-el-porque-de-la-base-con-signo-abreviatura-o-sin-punto-cierra-bien", async ({ p, s }) => {
  s.filas = HOTSSON_PLAN(); s.rpcRespuestas = RESPUESTAS_PLAN; s.rpcFalla = "cancel_oc_invoice_split_group";
  await abrirHotsson(p, s, "marcelo");
  await grupoDelPlan(p).last().click(); await p.waitForTimeout(500);
  await motivoDelPlan(p).fill("Se ligó la factura equivocada");
  const vistos = [];
  for (const [mensaje, espera] of [["¿Ya la cobraste?", "No se desligó F-169: ¿Ya la cobraste\\?"], ["F-169 es de HOTSSON, S.A.", "No se desligó F-169: F-169 es de HOTSSON, S\\.A\\."], ["F-169 ya está cancelada", "No se desligó F-169: F-169 ya está cancelada"]]) {
    s.rpcFallaMensaje = mensaje;
    await confirmarDelPlan(p, "F-169").click();
    await p.waitForFunction(src => new RegExp(src).test(document.body.innerText), espera, { timeout: 8000, polling: 200 }).catch(() => {});
    const v = (await ventanaDelPlan(p).innerText().catch(() => "")) || "";   // (con sus renglones: textoDe los junta)
    vistos.push(((v.split("\n").find(l => /No se desligó F-169/.test(l)) || "").trim()));
    await p.waitForTimeout(800);   // (el escudo contra el doble clic dura 500 ms)
  }
  ok("ses-751-el-porque-de-la-base-con-signo-abreviatura-o-sin-punto-cierra-bien", /¿Ya la cobraste\?$/.test(vistos[0]) && /HOTSSON, S\.A\.$/.test(vistos[1]) && /ya está cancelada\.$/.test(vistos[2]) && !vistos.some(dosPuntos),
    vistos.map(x => "«" + x + "»").join(" · "));
});

// ════════════ v10.84.208 — «No es de esta orden» en la letra de la app, y lo escrito no se pierde con un Esc o un clic afuera ════════════
// Central, 14-dic 10:39, con el sí de Marcelo («sí, pásaselo a PrintFlow»): haciendo la guía de Noemí, la ventana salía en Times. Es un portal a <body>, y
//   la letra de la app vivía en el contenedor de la app, no en <body>: lo que sale a <body> no la heredaba.
// Vuelta 1, escrita ANTES del arreglo y corrida contra la v10.84.207: la letra (752, 753, y 757 a 1920), lo escrito con Esc (754) y con el fondo (755); y lo
//   que ya hacía bien se queda (756: sin nada escrito cierra sin preguntar; 758: el doble clic la marca una vez).
const POR_QUE_NO_ES = "Es la foto de la orden P-1590";
const abrirNoEs = async (p, s, pn, nombre = "foto-equivocada.jpg") => {
  const tl = 7000 + Number(pn.slice(2)) % 1000;
  s.filas = { ...autorizada(pn, tl, LINEA_SIN + " · Lic. Ramírez por correo" + A_CTP), evidencias_autorizacion: [EVID(pn, "ev-" + pn, tl, { nombre })] }; conLaBaseDeEvidencias(s);
  const dlg = await abrirOrden(p, s, pn);
  await dlg.getByText(nombre).first().waitFor({ timeout: 8000 }).catch(() => {});
  const b = dlg.getByRole("button", { name: /No es de esta orden/ });
  if (!(await b.count())) return { dlg, v: null };
  await b.first().click();
  const v = p.getByRole("dialog", { name: /No es de esta orden/ }); await v.waitFor({ timeout: 6000 });
  return { dlg, v };
};
const sinLaVentana = (n, v) => { if (v) return false; ok(n, false, "no está «No es de esta orden»"); return true; };
const textoDeLaAlerta = async v => ((await v.getByRole("alert").first().innerText({ timeout: 1500 }).catch(() => "")) || "").replace(/\s+/g, " ").trim();
await caso("ses-752-no-es-de-esta-orden-sale-en-la-letra-de-la-app", async ({ p, s }) => {
  const n = "ses-752-no-es-de-esta-orden-sale-en-la-letra-de-la-app";
  const { dlg, v } = await abrirNoEs(p, s, "P-1752"); if (sinLaVentana(n, v)) return;
  const partes = [["el título", v.locator("#no-es-titulo")], ["la explicación", v.locator("p").first()], ["la pregunta", v.locator('label[for="no-es-porque"]')], ["la casilla", v.locator("#no-es-porque")], ["«Cancelar»", v.getByRole("button", { name: "Cancelar" })]];
  const vistas = []; for (const [k, loc] of partes) vistas.push([k, await letraDe(loc)]);
  const atras = await letraDe(dlg.getByText("foto-equivocada.jpg").first());   // el detalle de atrás: la letra de la app
  const malas = vistas.filter(([, f]) => !LETRA_APP.test(f));
  ok(n, malas.length === 0 && LETRA_APP.test(atras), (malas.length ? "en otra letra: " + malas.map(([k, f]) => k + " (" + f + ")").join(", ") : "las cinco en " + vistas[0][1]) + " · el detalle de atrás, en " + atras);
});
await caso("ses-753-si-ya-la-habian-marcado-lo-dice-en-la-letra-de-la-app-y-nada-sale-en-otra", async ({ p, s }) => {
  const n = "ses-753-si-ya-la-habian-marcado-lo-dice-en-la-letra-de-la-app-y-nada-sale-en-otra";
  const { v } = await abrirNoEs(p, s, "P-1753"); if (sinLaVentana(n, v)) return;
  // alguien más la marcó mientras estaba abierta: la base dice que ya estaba
  s.rpcFalla = "evidencia_no_es_de_esta_orden"; s.rpcFallaMensaje = "Ya estaba marcada «No es de esta orden».";
  await v.getByLabel(/Por qué/).fill(POR_QUE_NO_ES);
  await v.getByRole("button", { name: /^Marcar/ }).click();
  await v.getByRole("alert").first().waitFor({ timeout: 8000 }).catch(() => {});
  const t = await textoDeLaAlerta(v), f = await letraDe(v.getByRole("alert").first()), malos = await fueraDeLaLetra(p);
  ok(n, t === "No se marcó: Ya estaba marcada «No es de esta orden»." && LETRA_APP.test(f) && malos.length === 0,
    `dice «${t}» en ${f} · lo que sale a <body> en otra letra: ${malos.length ? malos.slice(0, 4).join(" · ") : "nada"}`);
});
await caso("ses-754-con-el-porque-escrito-esc-pregunta-y-no-lo-pierde", async ({ p, s }) => {
  const n = "ses-754-con-el-porque-escrito-esc-pregunta-y-no-lo-pierde";
  const { v } = await abrirNoEs(p, s, "P-1754"); if (sinLaVentana(n, v)) return;
  const casilla = v.getByLabel(/Por qué/);
  await casilla.fill(POR_QUE_NO_ES);
  // en la casilla Esc no hace nada (la convención de la app: en un campo de texto Esc no cierra)
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  const enLaCasilla = { abierta: await v.isVisible().catch(() => false), preguntas: await v.getByRole("alert").count().catch(() => 0) };
  // con el foco ya fuera de la casilla (un Tab: «Cancelar»), Esc pregunta y lo escrito se queda
  await p.keyboard.press("Tab"); const desde = await p.evaluate(() => (document.activeElement?.textContent || document.activeElement?.tagName || "").trim().slice(0, 24));
  await p.keyboard.press("Escape"); await p.waitForTimeout(400);
  const abierta = await v.isVisible().catch(() => false);
  const pregunta = abierta ? await textoDeLaAlerta(v) : "", escrito = abierta ? await casilla.inputValue({ timeout: 1500 }).catch(() => "") : "";
  let regresa = "no se probó";
  if (abierta && pregunta) {
    await v.getByRole("button", { name: "Seguir aquí" }).click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(300);
    regresa = (await v.getByRole("alert").count()) === 0 && (await casilla.inputValue({ timeout: 1500 }).catch(() => "")) === POR_QUE_NO_ES ? "sí" : "NO";
  }
  ok(n, enLaCasilla.abierta && enLaCasilla.preguntas === 0 && abierta && /¿Salir sin marcarla\?/.test(pregunta) && escrito === POR_QUE_NO_ES && regresa === "sí",
    `Esc en la casilla: ${enLaCasilla.abierta ? "nada" : "LA CERRÓ"}${enLaCasilla.preguntas ? " (Y PREGUNTÓ)" : ""} · Esc desde «${desde}»: ${abierta ? "sigue abierta" : "SE CERRÓ Y SE PERDIÓ LO ESCRITO"} · pregunta «${pregunta.slice(0, 80)}» · lo escrito «${escrito}» · «Seguir aquí» regresa a lo escrito: ${regresa}`);
});
await caso("ses-755-con-el-porque-escrito-soltar-afuera-no-la-cierra-y-el-clic-afuera-pregunta", async ({ p, s }) => {
  const n = "ses-755-con-el-porque-escrito-soltar-afuera-no-la-cierra-y-el-clic-afuera-pregunta";
  const { v } = await abrirNoEs(p, s, "P-1755"); if (sinLaVentana(n, v)) return;
  const casilla = v.getByLabel(/Por qué/);
  await casilla.fill(POR_QUE_NO_ES);
  const cb = await casilla.boundingBox(), vb = await v.boundingBox(), afuera = { x: Math.max(8, vb.x - 40), y: vb.y + vb.height / 2 };
  // escoger lo escrito arrastrando y soltar ya afuera, sobre el fondo: eso no es un clic afuera
  await p.mouse.move(cb.x + cb.width - 12, cb.y + 14); await p.mouse.down();
  await p.mouse.move(cb.x + 8, cb.y + 14, { steps: 5 }); await p.mouse.move(afuera.x, afuera.y, { steps: 5 }); await p.mouse.up();
  await p.waitForTimeout(400);
  const trasSoltar = { abierta: await v.isVisible().catch(() => false), preguntas: await v.getByRole("alert").count().catch(() => 0), escrito: await casilla.inputValue({ timeout: 1500 }).catch(() => "") };
  // un clic de verdad en el fondo, con algo escrito: pregunta y no la cierra
  if (trasSoltar.abierta) { await p.mouse.click(afuera.x, afuera.y); await p.waitForTimeout(400); }
  const trasClic = { abierta: await v.isVisible().catch(() => false), pregunta: await textoDeLaAlerta(v), escrito: await casilla.inputValue({ timeout: 1500 }).catch(() => "") };
  ok(n, trasSoltar.abierta && trasSoltar.preguntas === 0 && trasSoltar.escrito === POR_QUE_NO_ES && trasClic.abierta && /¿Salir sin marcarla\?/.test(trasClic.pregunta) && trasClic.escrito === POR_QUE_NO_ES,
    `al soltar afuera: ${trasSoltar.abierta ? "abierta" : "SE CERRÓ"}, ${trasSoltar.preguntas} preguntas, «${trasSoltar.escrito}» · con un clic afuera: ${trasClic.abierta ? "abierta" : "SE CERRÓ"}, «${trasClic.pregunta.slice(0, 80)}», «${trasClic.escrito}»`);
});
await caso("ses-756-sin-nada-escrito-esc-y-el-clic-afuera-la-cierran-sin-preguntar", async ({ p, s }) => {
  const n = "ses-756-sin-nada-escrito-esc-y-el-clic-afuera-la-cierran-sin-preguntar";
  const { dlg, v } = await abrirNoEs(p, s, "P-1756"); if (sinLaVentana(n, v)) return;
  await p.keyboard.press("Tab"); await p.keyboard.press("Escape");   // (desde «Cancelar»: en la casilla Esc no cierra, la convención de la app)
  const conEsc = await v.waitFor({ state: "hidden", timeout: 3000 }).then(() => true, () => false);
  if (!conEsc) { ok(n, false, "sin nada escrito, Esc desde «Cancelar»: SIGUE ABIERTA"); return; }
  // otra vez, con sólo espacios (no hay nada que perder), y un clic en el fondo
  await dlg.getByRole("button", { name: /No es de esta orden/ }).first().click(); await v.waitFor({ timeout: 6000 }).catch(() => {});
  await v.getByLabel(/Por qué/).fill("   ");
  const vb = await v.boundingBox(); await p.mouse.click(Math.max(8, vb.x - 40), vb.y + vb.height / 2);
  const conClic = await v.waitFor({ state: "hidden", timeout: 3000 }).then(() => true, () => false);
  const detalle = await dlg.isVisible().catch(() => false);
  ok(n, conEsc && conClic && detalle, `con Esc: se cerró · con sólo espacios y un clic afuera: ${conClic ? "se cerró" : "SIGUE ABIERTA"} · el detalle de atrás: ${detalle ? "sigue" : "SE CERRÓ TAMBIÉN"}`);
});
await caso("ses-757-a-1920-el-nombre-de-la-camara-se-parte-adentro-y-en-la-letra-de-la-app", async ({ p, s }) => {
  const n = "ses-757-a-1920-el-nombre-de-la-camara-se-parte-adentro-y-en-la-letra-de-la-app", nombre = "IMG_20250914_183022_HDR_portrait_edited_edited.HEIC";
  const { v } = await abrirNoEs(p, s, "P-1757", nombre); if (sinLaVentana(n, v)) return;
  const m = await v.evaluate(d => { const t = d.querySelector("#no-es-titulo"), r = t.getBoundingClientRect(), rd = d.getBoundingClientRect();
    return { letra: getComputedStyle(t).fontFamily, texto: t.textContent, sale: Math.round(Math.max(r.right - rd.right, t.scrollWidth - t.clientWidth, d.scrollWidth - d.clientWidth)), cabe: rd.left >= 0 && rd.right <= innerWidth && rd.top >= 0 && rd.bottom <= innerHeight }; });
  ok(n, LETRA_APP.test(m.letra) && m.texto.includes(nombre) && m.sale <= 0 && m.cabe,
    `el título en ${m.letra} · ${m.texto.includes(nombre) ? "el nombre completo" : "EL NOMBRE NO ESTÁ COMPLETO"} · se sale ${m.sale} px · la ventana ${m.cabe ? "cabe en la pantalla" : "NO CABE"}`);
}, { viewport: { width: 1920, height: 1080 } });
await caso("ses-758-doble-clic-en-marcar-la-marca-una-vez", async ({ p, s }) => {
  const n = "ses-758-doble-clic-en-marcar-la-marca-una-vez";
  const { v } = await abrirNoEs(p, s, "P-1758"); if (sinLaVentana(n, v)) return;
  await v.getByLabel(/Por qué/).fill(POR_QUE_NO_ES);
  await v.getByRole("button", { name: /^Marcar/ }).dblclick();
  await esperarQue(() => llamadasA(s, "evidencia_no_es_de_esta_orden").length > 0, 8000); await p.waitForTimeout(1200);
  const k = llamadasA(s, "evidencia_no_es_de_esta_orden").length;
  ok(n, k === 1, `${k} marcas`);
});
// (vuelta 1, también contra la 207) lo que destapó ses-754: el Tab de la ventana se iba al detalle de atrás. React pasa los eventos de un portal a sus padres
//   de React aunque en la página esté fuera de ellos, y el atrapa-Tab del detalle se llevaba el foco a su primer botón; con Ctrl+Enter, el detalle apretaba su
//   botón principal (el de pasar la orden) desde un botón de la ventana.
const dondeEstaElFoco = p => p.evaluate(() => { const a = document.activeElement, d = document.querySelector('[role="dialog"][aria-labelledby="no-es-titulo"]');
  return (d && d.contains(a) ? "" : "AFUERA: ") + (a?.id || (a?.textContent || "").trim().slice(0, 30) || a?.tagName || "nada"); });
await caso("ses-759-el-tab-se-queda-en-la-ventana-y-da-la-vuelta", async ({ p, s }) => {
  const n = "ses-759-el-tab-se-queda-en-la-ventana-y-da-la-vuelta";
  const { v } = await abrirNoEs(p, s, "P-1759"); if (sinLaVentana(n, v)) return;
  await v.getByLabel(/Por qué/).fill(POR_QUE_NO_ES);   // («Marcar» se prende: son tres paradas)
  const vuelta = [];
  for (let i = 0; i < 3; i++) { await p.keyboard.press("Tab"); await p.waitForTimeout(120); vuelta.push(await dondeEstaElFoco(p)); }
  await p.keyboard.press("Shift+Tab"); await p.waitForTimeout(120); const atras = await dondeEstaElFoco(p);
  ok(n, vuelta.join(" → ") === "Cancelar → Marcar «No es de esta orden» → no-es-porque" && atras === "Marcar «No es de esta orden»",
    `con Tab desde la casilla: ${vuelta.join(" → ")} · con Shift+Tab desde la casilla: ${atras}`);
});
await caso("ses-760-ctrl-enter-en-la-ventana-no-aprieta-el-boton-principal-del-detalle", async ({ p, s }) => {
  const n = "ses-760-ctrl-enter-en-la-ventana-no-aprieta-el-boton-principal-del-detalle";
  const { v } = await abrirNoEs(p, s, "P-1760"); if (sinLaVentana(n, v)) return;
  await v.getByLabel(/Por qué/).fill(POR_QUE_NO_ES);
  // el botón principal del detalle (el que aprieta Ctrl+Enter, y lo declara con aria-keyshortcuts): se cuenta cada clic que recibe
  const principal = await p.evaluate(() => { const b = document.querySelector('button[aria-keyshortcuts="Control+Enter"]'); if (!b) return "";
    b.addEventListener("click", () => { window.__principal = (window.__principal || 0) + 1; }, true); return (b.textContent || "").trim(); });
  const vecesQueApreto = [];
  for (const boton of ["Cancelar", /^Marcar/]) {
    await v.getByRole("button", { name: boton }).focus({ timeout: 3000 }).catch(() => {});
    await p.keyboard.press("Control+Enter"); await p.waitForTimeout(500);
    vecesQueApreto.push(await p.evaluate(() => window.__principal || 0));
    if (!(await v.isVisible().catch(() => false))) break;   // (si el Enter cerró la ventana, ya no hay de dónde)
  }
  const apreto = vecesQueApreto[vecesQueApreto.length - 1] || 0;
  ok(n, !!principal && apreto === 0, `el principal del detalle: «${principal || "NO HAY"}» · Ctrl+Enter en los botones de la ventana lo apretó ${apreto} ${apreto === 1 ? "vez" : "veces"} (${vecesQueApreto.join(", ")})`);
});
// v10.84.208, vuelta 2 (escritas DESPUÉS del arreglo; saboteadas): la pregunta de salir por donde no se diseñó: escribir con ella a la vista, Esc o el fondo dos
//   veces, «Cancelar», mientras marca, con la base que no la marcó, con el teclado, y en las dos pantallas
const preguntaDeSalir = v => v.getByRole("alert").filter({ hasText: "¿Salir sin marcarla?" });
const escDesdeCancelar = async p => { await p.keyboard.press("Tab"); await p.keyboard.press("Escape"); await p.waitForTimeout(300); };   // (en la casilla Esc no cierra)
await caso("ses-761-con-la-pregunta-a-la-vista-escribir-la-quita-y-marcar-sigue-sirviendo", async ({ p, s }) => {
  const n = "ses-761-con-la-pregunta-a-la-vista-escribir-la-quita-y-marcar-sigue-sirviendo";
  const { v } = await abrirNoEs(p, s, "P-1761"); if (sinLaVentana(n, v)) return;
  const casilla = v.getByLabel(/Por qué/);
  await casilla.fill(POR_QUE_NO_ES); await escDesdeCancelar(p);
  const pregunto = await preguntaDeSalir(v).count();
  await casilla.click(); await p.keyboard.press("End"); await p.keyboard.type(" de Cuadra"); await p.waitForTimeout(200);
  const sigue = await preguntaDeSalir(v).count();
  await v.getByRole("button", { name: /^Marcar/ }).click();
  await esperarQue(() => llamadasA(s, "evidencia_no_es_de_esta_orden").length > 0, 8000);
  const cerro = await v.waitFor({ state: "hidden", timeout: 6000 }).then(() => true, () => false);
  const rpc = llamadasA(s, "evidencia_no_es_de_esta_orden");
  ok(n, pregunto === 1 && sigue === 0 && rpc.length === 1 && rpc[0]?.cuerpo?.p_motivo === POR_QUE_NO_ES + " de Cuadra" && cerro,
    `preguntó: ${pregunto} · al escribir, la pregunta ${sigue ? "SIGUE" : "se quita"} · ${rpc.length} marcas, con «${rpc[0]?.cuerpo?.p_motivo || ""}» · la ventana ${cerro ? "se cerró" : "SIGUE ABIERTA"}`);
});
await caso("ses-762-esc-dos-veces-o-dos-clics-afuera-sale-sin-marcar-y-el-foco-regresa", async ({ p, s }) => {
  const n = "ses-762-esc-dos-veces-o-dos-clics-afuera-sale-sin-marcar-y-el-foco-regresa";
  const { dlg, v } = await abrirNoEs(p, s, "P-1762"); if (sinLaVentana(n, v)) return;
  await v.getByLabel(/Por qué/).fill(POR_QUE_NO_ES); await escDesdeCancelar(p);
  const pregunto = await preguntaDeSalir(v).count();
  await p.keyboard.press("Escape");
  const conEsc = await v.waitFor({ state: "hidden", timeout: 3000 }).then(() => true, () => false); await p.waitForTimeout(150);
  const foco = await p.evaluate(() => { const a = document.activeElement; return { texto: (a?.textContent || "").trim().slice(0, 40), enElDetalle: !!a?.closest?.('[role="dialog"][aria-label^="Detalle de orden"]') }; });
  // con el ratón: un clic afuera pregunta, el segundo sale
  await dlg.getByRole("button", { name: /No es de esta orden/ }).first().click(); await v.waitFor({ timeout: 6000 }).catch(() => {});
  await v.getByLabel(/Por qué/).fill(POR_QUE_NO_ES);
  const vb = await v.boundingBox(), afuera = { x: Math.max(8, vb.x - 40), y: vb.y + vb.height / 2 };
  await p.mouse.click(afuera.x, afuera.y); await p.waitForTimeout(300);
  const preguntoConClic = await preguntaDeSalir(v).count();
  await p.mouse.click(afuera.x, afuera.y);
  const conClic = await v.waitFor({ state: "hidden", timeout: 3000 }).then(() => true, () => false);
  const marcas = llamadasA(s, "evidencia_no_es_de_esta_orden").length, detalle = await dlg.isVisible().catch(() => false);
  ok(n, pregunto === 1 && conEsc && foco.enElDetalle && /No es de esta orden/.test(foco.texto) && preguntoConClic === 1 && conClic && marcas === 0 && detalle,
    `Esc: preguntó ${pregunto}, el segundo ${conEsc ? "salió" : "NO SALIÓ"}; el foco en «${foco.texto}»${foco.enElDetalle ? " del detalle" : " (FUERA DEL DETALLE)"} · clic afuera: preguntó ${preguntoConClic}, el segundo ${conClic ? "salió" : "NO SALIÓ"} · ${marcas} marcas · el detalle ${detalle ? "sigue" : "SE CERRÓ"}`);
});
await caso("ses-763-cancelar-con-algo-escrito-sale-sin-preguntar", async ({ p, s }) => {
  const n = "ses-763-cancelar-con-algo-escrito-sale-sin-preguntar";
  const { dlg, v } = await abrirNoEs(p, s, "P-1763"); if (sinLaVentana(n, v)) return;
  await v.getByLabel(/Por qué/).fill(POR_QUE_NO_ES);
  await v.getByRole("button", { name: "Cancelar" }).click();
  const cerro = await v.waitFor({ state: "hidden", timeout: 2000 }).then(() => true, () => false);
  const marcas = llamadasA(s, "evidencia_no_es_de_esta_orden").length, detalle = await dlg.isVisible().catch(() => false);
  ok(n, cerro && marcas === 0 && detalle, `«Cancelar» con el porqué escrito: ${cerro ? "salió sin preguntar" : "NO SALIÓ (¿preguntó?)"} · ${marcas} marcas · el detalle ${detalle ? "sigue" : "SE CERRÓ"}`);
});
await caso("ses-764-mientras-marca-esc-y-el-fondo-no-hacen-nada", async ({ p, s }) => {
  const n = "ses-764-mientras-marca-esc-y-el-fondo-no-hacen-nada";
  const { v } = await abrirNoEs(p, s, "P-1764"); if (sinLaVentana(n, v)) return;
  s.retrasoEscritura = { ...(s.retrasoEscritura || {}), "rpc/evidencia_no_es_de_esta_orden": 2500 };
  await v.getByLabel(/Por qué/).fill(POR_QUE_NO_ES);
  await v.getByRole("button", { name: /^Marcar/ }).click(); await p.waitForTimeout(250);
  await p.keyboard.press("Escape"); await p.waitForTimeout(200);
  const vb = await v.boundingBox(); if (vb) await p.mouse.click(Math.max(8, vb.x - 40), vb.y + vb.height / 2); await p.waitForTimeout(200);
  const durante = { abierta: await v.isVisible().catch(() => false), preguntas: await preguntaDeSalir(v).count().catch(() => 0), boton: ((await v.getByRole("button", { name: /Marcando/ }).count().catch(() => 0)) ? "Marcando…" : "otro") };
  const cerro = await v.waitFor({ state: "hidden", timeout: 8000 }).then(() => true, () => false);
  const marcas = llamadasA(s, "evidencia_no_es_de_esta_orden").length;
  ok(n, durante.abierta && durante.preguntas === 0 && durante.boton === "Marcando…" && cerro && marcas === 1,
    `mientras marca, con Esc y un clic afuera: ${durante.abierta ? "sigue" : "SE CERRÓ"}, ${durante.preguntas} preguntas, el botón «${durante.boton}» · al terminar ${cerro ? "se cerró" : "NO SE CERRÓ"} · ${marcas} marcas`);
});
await caso("ses-765-la-pregunta-cabe-y-va-en-la-letra-de-la-app-a-1366-y-a-1920", async ({ p, s }) => {
  const n = "ses-765-la-pregunta-cabe-y-va-en-la-letra-de-la-app-a-1366-y-a-1920";
  const { v } = await abrirNoEs(p, s, "P-1765", "IMG_20250914_183022_HDR_portrait_edited_edited.HEIC"); if (sinLaVentana(n, v)) return;
  await v.getByLabel(/Por qué/).fill("نور الهدى عبد الرحمن 👩🏽‍💻 Đặng Thị Ngọc Hân — no es de esta orden"); await escDesdeCancelar(p);
  const medir = () => v.evaluate(d => { const a = [...d.querySelectorAll('[role="alert"]')].find(x => /Salir sin marcarla/.test(x.textContent)); if (!a) return null;
    const r = a.getBoundingClientRect(), rd = d.getBoundingClientRect(), bs = [...a.querySelectorAll("button")].map(b => b.getBoundingClientRect());
    return { letra: getComputedStyle(a.querySelector("span") || a).fontFamily, sale: Math.round(Math.max(r.right - rd.right, rd.left - r.left, d.scrollWidth - d.clientWidth, ...bs.map(b => b.right - r.right))),
      botones: bs.length, cabe: rd.top >= 0 && rd.bottom <= innerHeight && rd.right <= innerWidth }; });
  const a1366 = await medir();
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(300);
  const a1920 = await medir(), malos = await fueraDeLaLetra(p);
  const bien = m => !!m && LETRA_APP.test(m.letra) && m.sale <= 0 && m.botones === 2 && m.cabe;
  const dicho = m => m ? `${m.letra}, se sale ${m.sale} px, ${m.botones} botones, ${m.cabe ? "cabe" : "NO CABE"}` : "SIN PREGUNTA";
  ok(n, bien(a1366) && bien(a1920) && malos.length === 0, `a 1366: ${dicho(a1366)} · a 1920: ${dicho(a1920)} · lo de <body> en otra letra: ${malos.length ? malos.slice(0, 3).join(" · ") : "nada"}`);
});
await caso("ses-766-con-el-teclado-la-pregunta-se-recorre-adentro-y-seguir-aqui-regresa-a-la-casilla", async ({ p, s }) => {
  const n = "ses-766-con-el-teclado-la-pregunta-se-recorre-adentro-y-seguir-aqui-regresa-a-la-casilla";
  const { v } = await abrirNoEs(p, s, "P-1766"); if (sinLaVentana(n, v)) return;
  const casilla = v.getByLabel(/Por qué/);
  await casilla.fill(POR_QUE_NO_ES); await escDesdeCancelar(p);   // (el foco, en «Cancelar»)
  const vuelta = [];
  for (let i = 0; i < 5; i++) { await p.keyboard.press("Tab"); await p.waitForTimeout(100); vuelta.push(await dondeEstaElFoco(p)); }
  // desde la casilla, Tab llega a «Seguir aquí»; Enter ahí regresa a escribir
  await casilla.focus(); await p.keyboard.press("Tab"); await p.waitForTimeout(100); const enSeguir = await dondeEstaElFoco(p);
  await p.keyboard.press("Enter"); await p.waitForTimeout(200);
  const preguntas = await preguntaDeSalir(v).count(); await p.keyboard.type(" de Cuadra"); await p.waitForTimeout(150);
  const escrito = await casilla.inputValue({ timeout: 1500 }).catch(() => "");
  const esperada = "Marcar «No es de esta orden» → no-es-porque → Seguir aquí → Salir sin marcar → Cancelar";
  ok(n, vuelta.join(" → ") === esperada && enSeguir === "Seguir aquí" && preguntas === 0 && escrito === POR_QUE_NO_ES + " de Cuadra",
    `Tab desde «Cancelar»: ${vuelta.join(" → ")} · de la casilla, Tab: ${enSeguir} · Enter: ${preguntas ? "LA PREGUNTA SIGUE" : "se quita"} y lo que se escribe va a la casilla: «${escrito}»`);
});
await caso("ses-767-si-la-base-no-la-marco-esc-pregunta-y-salir-sin-marcar-cierra", async ({ p, s }) => {
  const n = "ses-767-si-la-base-no-la-marco-esc-pregunta-y-salir-sin-marcar-cierra";
  const { dlg, v } = await abrirNoEs(p, s, "P-1767"); if (sinLaVentana(n, v)) return;
  s.rpcFalla = "evidencia_no_es_de_esta_orden"; s.rpcFallaMensaje = "Ya estaba marcada «No es de esta orden».";
  await v.getByLabel(/Por qué/).fill(POR_QUE_NO_ES);
  await v.getByRole("button", { name: /^Marcar/ }).click();
  await v.getByRole("alert").filter({ hasText: "No se marcó" }).waitFor({ timeout: 8000 }).catch(() => {});
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);   // (el foco quedó en «Marcar»)
  const alertas = (await v.getByRole("alert").allInnerTexts().catch(() => [])).map(x => x.replace(/\s+/g, " ").trim());
  await v.getByRole("button", { name: "Salir sin marcar" }).click({ timeout: 3000 }).catch(() => {});
  const cerro = await v.waitFor({ state: "hidden", timeout: 3000 }).then(() => true, () => false), detalle = await dlg.isVisible().catch(() => false);
  ok(n, alertas.some(x => x.startsWith("No se marcó: Ya estaba marcada")) && alertas.some(x => x.startsWith("¿Salir sin marcarla?")) && cerro && detalle,
    `con el error a la vista, Esc: ${alertas.map(x => "«" + x.slice(0, 60) + "»").join(" y ") || "NADA"} · «Salir sin marcar»: ${cerro ? "salió" : "NO SALIÓ"} · el detalle ${detalle ? "sigue" : "SE CERRÓ"}`);
});


// ═══ v10.84.209 — LAS FACTURAS SIN ORDEN QUE JUNTAS DAN EL TOTAL (P-0908 de BRANDING, 15-dic; Marcelo: «sí, pásaselo a la sesión de PrintFlow») ═══
//   Karla abrió «Asignar folio y entregar» de P-0908 ($5,400 + IVA = $6,264.00, 20,000 pzas): F-386 ($5,467.08, pagada) y F-420 ($796.92), hechas sin
//   orden, juntas dan el total, y la ventana decía «No son del importe de esta orden». «Facturar por partes y ligar F-386» abría la ventana de partes
//   VACÍA; con las piezas, el importe salía a $0.27 la pieza ($4,713.12 y $686.88) y la base lo rechazaba hasta el final; y con las dos ligadas el botón
//   decía «Crear 2 folios». Con la app ENTERA (el camino pasa por App: handleAction y la ventana de partes que se monta llena), por cada puerta:
//   «Asignar folio y entregar» (el aviso y la pregunta de «Continuar»), el folio anticipado (su aviso y la pregunta de App al confirmar) y «Facturar
//   por partes» del detalle (sin nada lleno, pero con el importe de la factura). Vuelta 1: escritas contra el código de antes (SESION_PARTE=9, desde ses-800).
const F386_209 = { doc_number: "F-386", doc_type: "factura", amount: 5467.08, balance: 0, issued_date: "2026-12-04", status: "pagada", cfdi_status: "stamped",
  dias_sin_orden: 11, monto_cuadra: false, notas: "FACTURA POR ADELANTADO, sin orden de producción." };
const F420_209 = { doc_number: "F-420", doc_type: "factura", amount: 796.92, balance: 796.92, issued_date: "2026-12-10", status: "pendiente", cfdi_status: "stamped",
  dias_sin_orden: 5, monto_cuadra: false, notas: "FACTURA POR ADELANTADO, sin orden de producción." };
const BRANDING_209 = (x = {}) => ({ orders: [ordenK("P-0908", { id: "OP-MXGSFHJUTEC", stage: "salidas", client: "BRANDING RETAIL MEXICO", client_company: "BRANDING RETAIL MEXICO",
    client_id: "c9", product_type: "Etiquetas", product: "ETIQUETAS", categoria: "etiquetas", price: 5400, quantity: 20000, purchase_order_id: "OC-1299", ...x })],
  purchase_orders: [{ id: "OC-1299", client: "BRANDING RETAIL MEXICO", client_id: "c9", status: "in_progress", total: 5400, is_simple_oc: true, is_web_oc: false,
    created_at: haceH(300), created_by: "secretaria", vendedor: "Genaro" }] });
const LIGADAS_209 = { order_id: "OP-MXGSFHJUTEC", splits_count: 2, por_facturar: 0, linked_folios: ["F-386", "F-420"], all_pre_assigned: false };
const base209 = (s, cands = [F386_209, F420_209], x = {}) => { s.filas = BRANDING_209(x);
  s.rpcRespuestas = { list_linkable_invoices_for_order: cands, get_folio_emitter_enabled: true, assign_invoice_splits: LIGADAS_209 }; };
const dlgPartes209 = p => p.getByRole("dialog", { name: /Facturar por partes/ });
// lo que la ventana de partes trae en cada renglón (cantidad, subtotal, tipo y folio)
const partes209 = p => p.evaluate(() => { const d = document.querySelector('[role="dialog"][aria-labelledby="dlg-split-titulo"]'); if (!d) return null;
  const v = sel => { const e = d.querySelector(sel); return e ? e.value : null; };
  const n = d.querySelectorAll('[aria-label^="Cantidad de la parte "]').length;
  return Array.from({ length: n }, (_, k) => { const i = k + 1;
    return [v(`[aria-label="Cantidad de la parte ${i}"]`), v(`[aria-label="Subtotal sin IVA de la parte ${i}"]`), v(`[aria-label="Tipo de la parte ${i}"]`), v(`[aria-label="Folio de la parte ${i}"]`)].join("·"); }); });
const LAS_DOS_209 = "17456·4713·factura·F-386 | 2544·687·factura·F-420";
const lasPartes209 = async p => { await dlgPartes209(p).waitFor({ timeout: 8000 }).catch(() => {}); await p.waitForTimeout(900); return ((await partes209(p)) || []).join(" | "); };
// lo que se mandó a la base: cada parte (piezas, subtotal, tipo, folio, anticipada o no) y si se pidió ligar
const splitsMandados209 = s => s.peticiones.filter(x => x.ruta === "/rest/v1/rpc/assign_invoice_splits").map(x => ({
  partes: (x.cuerpo?.p_splits || []).map(y => [y.qty, y.amount, y.doc_type, y.folio || "-", y.pre_assigned ? "anticipada" : "entrega"].join("·")).join(" + "), ligar: x.cuerpo?.p_allow_link }));
const asignarP0908 = async (p, s) => {
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p); await p.waitForTimeout(800);
  await p.getByRole("button", { name: /Asignar Folio y Entregar/ }).first().click(); await p.waitForTimeout(1500);
  return p.getByRole("dialog", { name: /Asignar folio/i });
};
await caso("ses-800-asignar-folio-dice-que-suman-y-liga-las-dos", async ({ p, s }) => {
  const n = "ses-800-asignar-folio-dice-que-suman-y-liga-las-dos";
  base209(s);
  const dlg = await asignarP0908(p, s);
  const t = ((await dlg.innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  const suman = /F-386 y F-420 suman \$6,264\.00, el total de esta orden/.test(t);
  await dlg.getByRole("button", { name: /^Ligar F-386 y F-420$/ }).click({ timeout: 3000 }).catch(() => {});
  const vistas = await lasPartes209(p);
  const boton = ((await dlgPartes209(p).getByRole("button").last().innerText().catch(() => "")) || "").replace(/\s+/g, " ").trim();
  await dlgPartes209(p).getByRole("button").last().click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(1500);
  const mandados = splitsMandados209(s), cerrada = (await dlgPartes209(p).count()) === 0, aviso = ((await texto(p)).match(/[^.·]*F-386[^.·]*F-420[^.·]*ligad[^.·]*/) || [""])[0];
  ok(n, suman && vistas === LAS_DOS_209 && /^Ligar F-386 y F-420/.test(boton) && mandados.length === 1
    && mandados[0].partes === "17456·4713·factura·F-386·entrega + 2544·687·factura·F-420·entrega" && mandados[0].ligar === true && cerrada && !!aviso,
    `«suman…» ${suman} · la ventana de partes: «${vistas}» · su botón «${boton}» · a la base: ${JSON.stringify(mandados)} · se cerró ${cerrada} · el aviso «${aviso.trim()}»`);
});
await caso("ses-801-continuar-pregunta-y-su-salida-llega-llena", async ({ p, s }) => {
  const n = "ses-801-continuar-pregunta-y-su-salida-llega-llena";
  base209(s);
  const dlg = await asignarP0908(p, s);
  await dlg.getByRole("button", { name: /^Factura(\s|$)/ }).first().click(); await p.waitForTimeout(400);
  await dlg.getByRole("button", { name: "No pagada", exact: true }).click(); await p.waitForTimeout(300);
  await dlg.getByRole("button", { name: "Continuar" }).click(); await p.waitForTimeout(600);
  const q = p.getByRole("dialog", { name: /factura.* sin (orden|ligar)/ }), hay = await q.count();
  const t = hay ? ((await q.innerText().catch(() => "")) || "").replace(/\s+/g, " ") : "";
  await q.getByRole("button", { name: /^Ligar F-386 y F-420$/ }).click({ timeout: 3000 }).catch(() => {});
  const vistas = await lasPartes209(p);
  ok(n, hay === 1 && /suman \$6,264\.00/.test(t) && vistas === LAS_DOS_209, `la pregunta ${hay}: «${t.slice(0, 200)}» · la ventana de partes: «${vistas}»`);
});
await caso("ses-802-con-una-sola-llega-con-ella-y-el-resto-despues", async ({ p, s }) => {
  const n = "ses-802-con-una-sola-llega-con-ella-y-el-resto-despues";
  base209(s, [F386_209]);
  const dlg = await asignarP0908(p, s);
  await dlg.getByRole("button", { name: /Facturar por partes( y ligar F-386)?$/ }).first().click({ timeout: 3000 }).catch(() => {});
  const vistas = await lasPartes209(p);
  ok(n, vistas === "17456·4713·factura·F-386 | 2544·687·por_facturar·", `la ventana de partes: «${vistas}» (F-386 en la parte 1 y lo demás en «Después (el resto)»)`);
});
const anticipadoP0908 = async (p, s) => {
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  await p.locator('button[title="Todas"]').first().click(); await p.waitForTimeout(800);
  await p.locator('[role="button"][aria-label^="Orden P-0908"]').first().focus(); await p.keyboard.press("Enter"); await p.waitForTimeout(800);
  await p.getByRole("button", { name: /Más acciones/ }).first().click(); await p.waitForTimeout(300);
  await p.getByRole("menuitem", { name: /Asignar folio anticipado/ }).first().click(); await p.waitForTimeout(1500);
  return p.getByRole("dialog", { name: /Folio anticipado/ });
};
const EN_MAQUINA_209 = { stage: "in_production", current_machine: "off_pm74", machine_queue_position: 0 };
await caso("ses-803-folio-anticipado-liga-las-dos-anticipadas", async ({ p, s }) => {
  const n = "ses-803-folio-anticipado-liga-las-dos-anticipadas";
  base209(s, undefined, EN_MAQUINA_209); s.rpcRespuestas.assign_invoice_splits = { ...LIGADAS_209, all_pre_assigned: true };
  const dlg = await anticipadoP0908(p, s);
  const t = ((await dlg.innerText().catch(() => "")) || "").replace(/\s+/g, " ");
  await dlg.getByRole("button", { name: /^Ligar F-386 y F-420$/ }).click({ timeout: 3000 }).catch(() => {});
  const vistas = await lasPartes209(p);
  const razon = await p.locator("#split-razon-anticipo").inputValue().catch(() => "");
  await dlgPartes209(p).getByRole("button").last().click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(1500);
  const mandados = splitsMandados209(s);
  ok(n, /F-386 y F-420 suman \$6,264\.00/.test(t) && vistas === LAS_DOS_209 && razon.trim().length >= 3 && mandados.length === 1
    && mandados[0].partes === "17456·4713·factura·F-386·anticipada + 2544·687·factura·F-420·anticipada" && mandados[0].ligar === true,
    `«suman…» ${/suman/.test(t)} · la ventana de partes: «${vistas}» · el porqué «${razon}» · a la base: ${JSON.stringify(mandados)}`);
});
await caso("ses-804-la-pregunta-del-folio-anticipado-llega-llena", async ({ p, s }) => {
  const n = "ses-804-la-pregunta-del-folio-anticipado-llega-llena";
  base209(s, undefined, EN_MAQUINA_209);
  const dlg = await anticipadoP0908(p, s);
  await dlg.getByRole("button", { name: "Factura", exact: true }).click().catch(() => {}); await p.waitForTimeout(300);
  await dlg.getByLabel("Cliente paga adelantado").check().catch(() => {});
  await dlg.getByRole("button", { name: "No pagada", exact: true }).click().catch(() => {}); await p.waitForTimeout(300);
  await dlg.getByRole("button", { name: "Continuar" }).click().catch(() => {}); await p.waitForTimeout(400);
  await dlg.getByRole("button", { name: "Confirmar folio" }).click().catch(() => {}); await p.waitForTimeout(1200);
  const q = p.getByRole("dialog", { name: /factura por adelantado sin ligar|facturas? sin orden/ }), hay = await q.count();
  const t = hay ? ((await q.innerText().catch(() => "")) || "").replace(/\s+/g, " ") : "";
  await q.getByRole("button", { name: /^Ligar F-386 y F-420$/ }).click({ timeout: 3000 }).catch(() => {});
  const vistas = await lasPartes209(p), asignar = s.peticiones.filter(x => x.ruta === "/rest/v1/rpc/assign_invoice").length;
  ok(n, hay === 1 && /suman \$6,264\.00/.test(t) && vistas === LAS_DOS_209 && asignar === 0,
    `la pregunta de App ${hay}: «${t.slice(0, 200)}» · la ventana de partes: «${vistas}» · asignar folio ${asignar}`);
});
await caso("ses-805-por-partes-del-detalle-el-importe-sale-de-la-factura", async ({ p, s }) => {
  const n = "ses-805-por-partes-del-detalle-el-importe-sale-de-la-factura";
  base209(s);
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  await p.locator('button[title="Todas"]').first().click(); await p.waitForTimeout(800);
  await p.locator('[role="button"][aria-label^="Orden P-0908"]').first().focus(); await p.keyboard.press("Enter"); await p.waitForTimeout(800);
  // (en Salidas, «Facturar por partes» es un botón del detalle, a la vista; no va en «Más»)
  await p.getByRole("dialog").getByRole("button", { name: /^Facturar por partes$/ }).first().click(); await p.waitForTimeout(1500);
  const v = dlgPartes209(p), vacia = await lasPartes209(p);
  await v.getByRole("button", { name: "Ya tiene factura: ligarla" }).first().click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(200);
  await v.getByLabel("Folio de la parte 1").fill("F-386").catch(() => {}); await v.getByLabel("Cantidad de la parte 1").fill("17456").catch(() => {}); await p.waitForTimeout(400);
  const sub = await v.getByLabel("Subtotal sin IVA de la parte 1").inputValue().catch(() => "");
  ok(n, /^0?·/.test(vacia) && Number(sub) === 4713, `desde el detalle llega vacía («${vacia}») · F-386 con 17,456 pzas: subtotal ${sub} (las piezas a $0.27 darían 4713.12)`);
});

// ── v10.84.209, vuelta 2: por donde no se diseñó (la base que rechaza, el doble clic, Esc sin tocar nada)
const abrirLlena209 = async (p, s) => {
  const dlg = await asignarP0908(p, s);
  await dlg.getByRole("button", { name: /^Ligar F-386 y F-420$/ }).click({ timeout: 3000 }).catch(() => {});
  await lasPartes209(p);
  return dlgPartes209(p);
};
await caso("ses-806-si-la-base-no-la-liga-la-ventana-sigue-llena-y-dice-por-que", async ({ p, s }) => {
  const n = "ses-806-si-la-base-no-la-liga-la-ventana-sigue-llena-y-dice-por-que";
  base209(s); s.rpcFalla = "assign_invoice_splits"; s.rpcFallaMensaje = "Split 2: F-420 ya está ligada a OP-XRT2: no se re-liga";
  const v = await abrirLlena209(p, s);
  await v.getByRole("button").last().click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(1500);
  const sigue = await v.isVisible().catch(() => false), vistas = ((await partes209(p)) || []).join(" | "), dice = /F-420 ya está ligada/.test(await texto(p));
  ok(n, sigue && vistas === LAS_DOS_209 && dice, `la ventana ${sigue ? "sigue" : "SE CERRÓ"} con «${vistas}» · dice por qué: ${dice}`);
});
await caso("ses-807-doble-clic-en-ligar-llama-una-vez", async ({ p, s }) => {
  const n = "ses-807-doble-clic-en-ligar-llama-una-vez";
  // (la respuesta por `contesta`, que espera el retraso; la de rpcRespuestas contesta antes)
  base209(s); delete s.rpcRespuestas.assign_invoice_splits; s.contesta["rpc/assign_invoice_splits"] = () => LIGADAS_209; s.retrasoEscritura["rpc/assign_invoice_splits"] = 800;
  const v = await abrirLlena209(p, s);
  await v.getByRole("button").last().dblclick({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(2000);
  const veces = splitsMandados209(s).length;
  ok(n, veces === 1, `doble clic en «Ligar F-386 y F-420» (la base tarda 0.8 s): se llamó ${veces} ${veces === 1 ? "vez" : "veces"}`);
});
await caso("ses-808-esc-sin-tocar-lo-lleno-cierra-y-no-liga", async ({ p, s }) => {
  const n = "ses-808-esc-sin-tocar-lo-lleno-cierra-y-no-liga";
  base209(s);
  const v = await abrirLlena209(p, s);
  await p.locator("#dlg-split-titulo").click().catch(() => {}); await p.keyboard.press("Escape"); await p.waitForTimeout(600);
  const cerro = (await v.count()) === 0, pregunta = await p.getByRole("dialog", { name: /Cerrar sin crear/ }).count(), veces = splitsMandados209(s).length;
  ok(n, cerro && pregunta === 0 && veces === 0, `Esc sin tocar nada: la ventana ${cerro ? "se cierra" : "SIGUE"} · pregunta ${pregunta} · se llamó a la base ${veces} veces`);
});

// (vuelta 2) la otra puerta del detalle: antes de Salidas, «Facturar por partes» va en «Más» (v10.84.114). Llega vacía y anticipada, y el importe de
// una parte ligada sale de su factura (la ventana lee las facturas sin orden del cliente en cualquier puerta)
await caso("ses-809-mas-del-detalle-antes-de-salidas-el-importe-sale-de-la-factura", async ({ p, s }) => {
  const n = "ses-809-mas-del-detalle-antes-de-salidas-el-importe-sale-de-la-factura";
  base209(s, undefined, EN_MAQUINA_209);
  await abrirYEntrar(p, s, "karla");
  await esperarMenu(p, /^Pendientes/); await despertar(p);
  await p.locator('button[title="Todas"]').first().click(); await p.waitForTimeout(800);
  await p.locator('[role="button"][aria-label^="Orden P-0908"]').first().focus(); await p.keyboard.press("Enter"); await p.waitForTimeout(800);
  await p.getByRole("button", { name: /Más acciones/ }).first().click(); await p.waitForTimeout(300);
  await p.getByRole("menuitem", { name: /^Facturar por partes/ }).first().click({ timeout: 4000 }).catch(() => {}); await p.waitForTimeout(1500);
  const v = dlgPartes209(p), vacia = await lasPartes209(p);
  const anticipada = await v.getByRole("checkbox").first().isChecked().catch(() => false);
  await v.getByRole("button", { name: "Ya tiene factura: ligarla" }).first().click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(200);
  await v.getByLabel("Folio de la parte 1").fill("F-386").catch(() => {}); await v.getByLabel("Cantidad de la parte 1").fill("17456").catch(() => {}); await p.waitForTimeout(400);
  const sub = await v.getByLabel("Subtotal sin IVA de la parte 1").inputValue().catch(() => "");
  ok(n, /^0?·/.test(vacia) && anticipada && Number(sub) === 4713, `«Más» → «Facturar por partes» antes de Salidas: llega vacía («${vacia}») y anticipada (${anticipada}) · F-386 con 17,456 pzas: subtotal ${sub}`);
});

// ── v10.84.213 — la «cargando» dice qué había (Central, 15-dic: ses-123, ses-312, ses-189 y ses-503 cayeron con «al abrir no salió la pantalla de entrar
//   (cargando)» y nada más; ses-322 con «locator.fill: Timeout»). Aquí el JS de la app no baja, a propósito: la página queda sin app y la prueba lo dice.
await caso("ses-810-si-el-js-de-la-app-no-baja-lo-dice", async ({ p, s, ctx }) => {
  await ctx.route(/\/assets\/index-[^/]+\.js$/, r => r.abort("failed"));
  let msg = "";
  try { await abrirYEntrar(p, s); } catch (e) { msg = String(e.message); }
  ok("ses-810-si-el-js-de-la-app-no-baja-lo-dice", /pantalla de entrar \(cargando\)/.test(msg) && /no bajó: assets\/index-[^ ,]+\.js net::ERR_FAILED/.test(msg) && /raíz 0/.test(msg),
    `al abrir sin el JS de la app, dice cuál no bajó y que la raíz quedó vacía: «${msg.slice(0, 300)}»`);
});
await caso("ses-811-entrar-sin-la-pantalla-de-entrar-lo-dice", async ({ p, s, ctx }) => {
  await ctx.route(/\/assets\/index-[^/]+\.js$/, r => r.abort("failed"));
  p.__abrio = Date.now(); await p.goto(BASE + "/");
  let msg = "";
  try { await entrar(p, s); } catch (e) { msg = String(e.message); }
  ok("ses-811-entrar-sin-la-pantalla-de-entrar-lo-dice", /no salió la pantalla de entrar/.test(msg) && /no bajó: assets\/index-/.test(msg) && !/locator\.fill/.test(msg),
    `entrar sin la casilla dice qué había, no «locator.fill: Timeout»: «${msg.slice(0, 300)}»`);
});

// ── v10.84.213 — el candado de Auth tomado (Central, 15-dic): ses-812 destapó que la app se quedaba en «⏳ Cargando...» sin salida si otro tiene
//   tomado lock:sb-…-auth-token (otra pestaña con una renovación trabada por la red; la librería no lo roba). Desde la 213, a los 10 s la pantalla de
//   entrar dice qué hacer, lo que conteste tarde ya no cambia nada y «Reintentar» recarga. El candado lo toma un guion que corre antes que la app.
const CANDADO_AUTH = "lock:sb-simulada-auth-token";
// para siempre; o sólo en la primera carga (`unaVez`); o en la carga siguiente a la que deja la marca «candado-ms» en sessionStorage, por esos ms
const tomarCandado = (ctx, modo) => ctx.addInitScript(([nombre, modo]) => {
  try {
    let ms = 0;
    if (modo === "unaVez") { if (sessionStorage.getItem("candado-ya")) return; sessionStorage.setItem("candado-ya", "1"); }
    else if (modo === "marca") { const m = sessionStorage.getItem("candado-ms"); if (!m) return; sessionStorage.removeItem("candado-ms"); ms = Number(m); }
    navigator.locks.request(nombre, () => new Promise(r => { if (ms) setTimeout(r, ms); }));
  } catch { /* sin navigator.locks */ }
}, [CANDADO_AUTH, modo]);
const avisoDelTope = p => p.evaluate(() => { const a = document.querySelector('[data-aviso-sesion]'); return a ? a.innerText.replace(/\s+/g, " ") : ""; });
const botonReintentar = p => p.locator('[data-aviso-sesion] button', { hasText: "Reintentar" });
await caso("ses-812-el-candado-de-auth-tomado-no-la-deja-en-cargando", async ({ p, ctx }) => {
  const n = "ses-812-el-candado-de-auth-tomado-no-la-deja-en-cargando";
  await tomarCandado(ctx, "siempre");
  const t0 = Date.now(); const e0 = await abrir(p); const ms = Date.now() - t0;
  const aviso = await avisoDelTope(p), reintentar = await botonReintentar(p).isVisible().catch(() => false);
  ok(n, e0 === "login" && /otra pestaña/.test(aviso) && /Reintentar/.test(aviso) && reintentar && ms >= 9000 && ms < 16000,
    `con el candado de Auth tomado desde antes de arrancar: ${e0} a los ${ms} ms · «${aviso.slice(0, 160)}» · «Reintentar» ${reintentar ? "a la vista" : "NO está"}`);
});
await caso("ses-813-reintentar-recarga-y-sin-el-candado-entra-como-siempre", async ({ p, s, ctx }) => {
  const n = "ses-813-reintentar-recarga-y-sin-el-candado-entra-como-siempre";
  await tomarCandado(ctx, "unaVez");
  const e0 = await abrir(p);
  if (e0 !== "login") throw new Error("a los 30 s no salió la pantalla de entrar (" + e0 + ")" + await queHabia(p, s));
  const t0 = Date.now();
  await Promise.all([p.waitForEvent("load", { timeout: 10000 }).catch(() => {}), botonReintentar(p).click({ timeout: 3000 })]);
  const e1 = await esperarEntrada(p, 10000), ms = Date.now() - t0, aviso = await avisoDelTope(p);
  ok(n, e1 === "login" && aviso === "" && ms < 8000, `«Reintentar» recarga y, sin el candado, la pantalla de entrar sale como siempre: ${e1} en ${ms} ms · aviso «${aviso.slice(0, 100)}»`);
});
await caso("ses-814-con-la-sesion-guardada-lo-que-contesta-tarde-no-cambia-nada", async ({ p, s, ctx }) => {
  const n = "ses-814-con-la-sesion-guardada-lo-que-contesta-tarde-no-cambia-nada";
  await tomarCandado(ctx, "marca");
  await abrirYEntrar(p, s);
  await p.evaluate(() => sessionStorage.setItem("candado-ms", "12000"));   // la carga siguiente arranca con el candado tomado 12 s
  const salidas0 = s.salidas.length, t0 = Date.now();
  await p.reload();
  const e1 = await esperarEntrada(p, 20000), ms1 = Date.now() - t0, aviso = await avisoDelTope(p);
  await p.waitForTimeout(Math.max(0, 16000 - (Date.now() - t0)));   // el candado se suelta a los 12 s: lo que conteste después ya no cuenta
  const e2 = await estado(p), aviso2 = await avisoDelTope(p);
  await Promise.all([p.waitForEvent("load", { timeout: 10000 }).catch(() => {}), botonReintentar(p).click({ timeout: 3000 }).catch(() => {})]);
  const e3 = await esperarEntrada(p, 15000);
  ok(n, e1 === "login" && /otra pestaña/.test(aviso) && /sigue guardada/.test(aviso) && ms1 < 16000 && e2 === "login" && aviso2 === aviso && e3 === "app" && s.salidas.length === salidas0,
    `con la sesión guardada y el candado tomado 12 s: a los ${ms1} ms ${e1} («${aviso.slice(0, 120)}»); a los 16 s sigue ${e2} con el mismo aviso (${aviso2 === aviso}); «Reintentar» → ${e3}; salidas ${s.salidas.length - salidas0}`);
});
await caso("ses-816-con-el-candado-todavia-tomado-reintentar-vuelve-a-avisar", async ({ p, s, ctx }) => {
  // (Central, 15:39) por donde no se diseñó: la otra pestaña sigue con el candado; «Reintentar» recarga y a los 10 s da el mismo aviso, no la pantalla
  //   en blanco ni otra cosa
  const n = "ses-816-con-el-candado-todavia-tomado-reintentar-vuelve-a-avisar";
  await tomarCandado(ctx, "siempre");
  const e0 = await abrir(p);
  if (e0 !== "login") throw new Error("a los 30 s no salió la pantalla de entrar (" + e0 + ")" + await queHabia(p, s));
  const aviso0 = await avisoDelTope(p), t0 = Date.now();
  await Promise.all([p.waitForEvent("load", { timeout: 10000 }).catch(() => {}), botonReintentar(p).click({ timeout: 3000 })]);
  const e1 = await esperarEntrada(p, 20000), ms = Date.now() - t0, aviso1 = await avisoDelTope(p), reintentar = await botonReintentar(p).isVisible().catch(() => false);
  ok(n, e1 === "login" && aviso1 === aviso0 && /otra pestaña/.test(aviso1) && reintentar && ms >= 9000 && ms < 16000,
    `con el candado todavía tomado, «Reintentar» recarga y a los ${ms} ms: ${e1} · el mismo aviso: ${aviso1 === aviso0} («${aviso1.slice(0, 100)}») · «Reintentar» ${reintentar ? "a la vista" : "NO está"}`);
});
await caso("ses-815-sin-candado-el-tope-no-sale", async ({ p, s }) => {
  const n = "ses-815-sin-candado-el-tope-no-sale";
  const e0 = await abrir(p);
  if (e0 !== "login") throw new Error("al abrir no salió la pantalla de entrar (" + e0 + ")" + await queHabia(p, s));
  await p.waitForTimeout(12000);
  const aviso = await avisoDelTope(p);
  ok(n, aviso === "", `la pantalla de entrar sin candado, 12 s después: ${aviso ? "salió «" + aviso.slice(0, 100) + "»" : "sin aviso"}`);
});

// ── v10.84.215 — el medidor del CTP con más de 1,000 placas (Central, 16-dic) ──
// CTPMaintenanceCounter (el tablero de Germán) leía almacen.v_ctp_placas con .limit(20000) y v_ctp_fallas con .limit(5000), y PostgREST contesta 1,000
// renglones como máximo, en silencio (la regla 11). Las placas únicas desde el mantenimiento del 25-ago iban en 981 el 16-dic, y con la «1a» de Marcelo
// (15-dic: cada exposición del CTP es una placa) son 1,388: el medidor se iba a quedar en 1,000 placas y en el m² de esas mil, sin decirlo, y el semáforo
// del mantenimiento con ellas. Lo que debe ver Germán: TODAS las placas desde el mantenimiento, su m² y el semáforo con ellas, y todas las fallas; si una
// página no llega, «No se pudo cargar el medidor del CTP» con «Reintentar», nunca una cifra a medias (la regla 12), y mientras vuelve a leer, «Cargando»,
// no un medidor en ceros y en verde. Las cifras de ses-817 son las de producción del 16-dic con la 1a (567 chicas, 818 grandes y 3 sin tamaño).
// Vuelta 1: escritas contra el código de antes, con la simulada cortando en 1,000 como PostgREST.
const MANT_CTP = [{ id: "mant-25-ago", performed_at: "2026-08-25T15:30:17.652Z", registered_by: "german", notes: null, voided_at: null }];
const M2_PLACA = { chica: 0.204, grande: 0.450725 };   // 510×400 y 745×605 mm
// las placas desde el mantenimiento, intercaladas como salen del CTP: la página que corta en 1,000 se lleva de las tres clases, no las de una sola
function placasCTP(chicas, grandes, sinTamano = 0) {
  const tipos = [...Array(chicas).fill("chica"), ...Array(grandes).fill("grande"), ...Array(sinTamano).fill(null)], n = tipos.length;
  const t0 = Date.parse("2026-08-25T16:00:00Z");
  return tipos.map((t, i) => ({ t, k: (i * 7919) % n })).sort((a, b) => a.k - b.k)
    .map(({ t }, i) => ({ id: 500000 + i, expuesta_at: new Date(t0 + i * 7000000).toISOString(), tamano: t, m2: t ? M2_PLACA[t] : null }));
}
// las fallas, la más nueva primero (así las pide la app); `desdeMant` de ellas, después del mantenimiento del 25-ago
function fallasCTP(n, desdeMant) {
  const nueva = Date.parse("2026-12-15T18:00:00Z"), antes = Date.parse("2026-08-25T15:00:00Z");
  return Array.from({ length: n }, (_, i) => ({ id: 900000 + n - i, codigo: 7806, texto: i === 0 ? "La placa se soltó del tambor (prueba)" : "Placa perdida",
    ocurrio_at: new Date(i < desdeMant ? nueva - i * 3600000 : antes - (i - desdeMant + 1) * 5 * 3600000).toISOString() }));
}
const nfMX = n => n.toLocaleString("es-MX"), m2MX = n => n.toLocaleString("es-MX", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
// la tarjeta del medidor como se lee (cargando, con error o con sus cifras), desde su título
const tarjetaCTP = t => { const i = t.search(/Mantenimiento CTP m² medidos por Prinect|Cargando medidor del CTP|No se pudo cargar el medidor del CTP/); return i < 0 ? "(no está el medidor)" : t.slice(i, i + 700); };
// (los rótulos van en mayúsculas por CSS, y innerText los da así: se buscan sin distinguir)
const medidorLeido = p => p.waitForFunction(() => /placas desde el mantenimiento|placas registradas \(sin base\)|No se pudo cargar el medidor del CTP/i.test(document.body.innerText),
  null, { timeout: 15000, polling: 100 }).then(() => true, () => false);
async function tableroDeGerman(p, s) {
  await abrirYEntrar(p, s, "german");
  await esperarMenu(p, /^Tablero/); await despertar(p);
  await p.locator('button[title="Tablero"]').first().click();
  await medidorLeido(p);
  return tarjetaCTP(await texto(p));
}
const lecturasCTP = (s, tabla) => s.peticiones.filter(x => x.m === "GET" && x.ruta === "/rest/v1/" + tabla).length;
const reintentarMedidor = p => p.locator("div", { hasText: /^No se pudo cargar el medidor del CTP/ }).first().getByRole("button", { name: "Reintentar" });
await caso("ses-817-el-medidor-cuenta-todas-las-placas-desde-el-mantenimiento", async ({ p, s }) => {
  const n = "ses-817-el-medidor-cuenta-todas-las-placas-desde-el-mantenimiento";
  s.filas = { orders: ORDENES_GERMAN(), ctp_maintenance: MANT_CTP, v_ctp_placas: placasCTP(567, 818, 3) };
  const t = await tableroDeGerman(p, s);
  const dice = [nfMX(1385) + " placas", "567 chicas · 818 grandes · 3 sin clasificar", m2MX(567 * M2_PLACA.chica + 818 * M2_PLACA.grande) + " m² desde el último mantenimiento", "Mantenimiento vencido"];
  const faltan = dice.filter(x => !t.includes(x));
  ok(n, !faltan.length, `con 1,388 renglones desde el mantenimiento (${lecturasCTP(s, "v_ctp_placas")} lectura(s) de v_ctp_placas): `
    + (faltan.length ? "NO dice «" + faltan.join("», «") + "»; dice «" + t.slice(0, 360) + "»" : "dice «" + dice.join("», «") + "»"));
});
await caso("ses-818-con-1001-placas-cuenta-la-1001", async ({ p, s }) => {
  const n = "ses-818-con-1001-placas-cuenta-la-1001";
  s.filas = { orders: ORDENES_GERMAN(), ctp_maintenance: MANT_CTP, v_ctp_placas: placasCTP(501, 500) };
  const t = await tableroDeGerman(p, s);
  const dice = [nfMX(1001) + " placas", "501 chicas · 500 grandes", m2MX(501 * M2_PLACA.chica + 500 * M2_PLACA.grande) + " m² desde el último mantenimiento", "Se acerca el mantenimiento"];
  const faltan = dice.filter(x => !t.includes(x));
  ok(n, !faltan.length && !/sin clasificar|Mantenimiento vencido/.test(t), `a 1920, una placa más que el tope (${lecturasCTP(s, "v_ctp_placas")} lectura(s)): `
    + (faltan.length ? "NO dice «" + faltan.join("», «") + "»; dice «" + t.slice(0, 360) + "»" : "dice «" + dice.join("», «") + "»") + (/sin clasificar|Mantenimiento vencido/.test(t) ? " · y dice de más" : ""));
}, { viewport: { width: 1920, height: 1080 } });
await caso("ses-819-si-la-segunda-pagina-no-llega-no-cuenta-a-medias", async ({ p, s }) => {
  const n = "ses-819-si-la-segunda-pagina-no-llega-no-cuenta-a-medias";
  s.filas = { orders: ORDENES_GERMAN(), ctp_maintenance: MANT_CTP, v_ctp_placas: placasCTP(567, 818, 3) };
  s.paginaFalla = { tabla: "v_ctp_placas", desde: 1000 };
  const t = await tableroDeGerman(p, s);
  const dice = /^No se pudo cargar el medidor del CTP/.test(t), cifra = (/([\d,]+) placas/.exec(t) || [])[1];
  let despues = "(no hubo «Reintentar»)";
  if (dice && await reintentarMedidor(p).count()) {
    s.paginaFalla = null; await reintentarMedidor(p).click();
    await p.waitForFunction(() => /1,385 placas/.test(document.body.innerText), null, { timeout: 10000, polling: 100 }).catch(() => {});
    despues = tarjetaCTP(await texto(p));
  }
  const bien = /1,385 placas/.test(despues);
  ok(n, dice && !cifra && bien, `la segunda página de v_ctp_placas falla: ${dice ? "«No se pudo cargar el medidor del CTP»" : "NO lo dice («" + t.slice(0, 200) + "»)"}`
    + (cifra ? " · y enseña «" + cifra + " placas», una cifra a medias" : "") + ` · «Reintentar» con la base bien: ${bien ? "1,385 placas" : "«" + despues.slice(0, 160) + "»"}`);
});
await caso("ses-820-reintentar-no-ensena-ceros-mientras-lee", async ({ p, s }) => {
  const n = "ses-820-reintentar-no-ensena-ceros-mientras-lee";
  s.filas = { orders: ORDENES_GERMAN(), ctp_maintenance: MANT_CTP, v_ctp_placas: placasCTP(12, 8) };
  s.paginaFalla = { tabla: "v_ctp_placas", desde: 0 };
  const t = await tableroDeGerman(p, s);
  if (!/^No se pudo cargar el medidor del CTP/.test(t)) throw new Error("con la lectura de v_ctp_placas fallando no salió «No se pudo cargar el medidor»: «" + t.slice(0, 160) + "»");
  s.paginaFalla = null; s.retraso.v_ctp_placas = 1500;
  await reintentarMedidor(p).click(); await p.waitForTimeout(500);
  const durante = tarjetaCTP(await texto(p));
  await p.waitForFunction(() => /\b20 placas/.test(document.body.innerText), null, { timeout: 10000, polling: 100 }).catch(() => {});
  const despues = tarjetaCTP(await texto(p));
  const ceros = /\b0 placas|\b0\.0 m² desde/.test(durante);
  ok(n, /^Cargando medidor del CTP/.test(durante) && !ceros && /\b20 placas/.test(despues),
    `al darle «Reintentar», mientras lee: «${durante.slice(0, 120)}»${ceros ? " (el medidor en ceros, como si el CTP no hubiera hecho nada)" : ""} · después: ${/\b20 placas/.test(despues) ? "20 placas" : "«" + despues.slice(0, 120) + "»"}`);
});
await caso("ses-821-las-fallas-historicas-pasan-de-mil", async ({ p, s }) => {
  const n = "ses-821-las-fallas-historicas-pasan-de-mil";
  s.filas = { orders: ORDENES_GERMAN(), ctp_maintenance: MANT_CTP, v_ctp_placas: placasCTP(5, 5), v_ctp_fallas: fallasCTP(1200, 30) };
  const t = await tableroDeGerman(p, s);
  const dice = [nfMX(1200) + " históricas", "30 desde el mantenimiento", "La placa se soltó del tambor (prueba)"];
  const faltan = dice.filter(x => !t.includes(x));
  ok(n, !faltan.length, `1,200 fallas, 30 desde el mantenimiento (${lecturasCTP(s, "v_ctp_fallas")} lectura(s) de v_ctp_fallas): `
    + (faltan.length ? "NO dice «" + faltan.join("», «") + "»; dice «" + t.slice(t.search(/placas fallidas/i), t.search(/placas fallidas/i) + 220) + "»" : "dice «" + dice.join("», «") + "»"));
});
// la vuelta 2, por donde no se diseñó: ninguna placa, sin mantenimiento anotado (toda la historia), registrar el mantenimiento con el medidor
//   vencido (lo primero que hará Germán con la 1a), el doble clic en «Reintentar» y la página de las fallas que no llega
await caso("ses-822-sin-placas-desde-el-mantenimiento-cero-y-en-calma", async ({ p, s }) => {
  const n = "ses-822-sin-placas-desde-el-mantenimiento-cero-y-en-calma";
  s.filas = { orders: ORDENES_GERMAN(), ctp_maintenance: MANT_CTP, v_ctp_placas: [] };
  const t = await tableroDeGerman(p, s);
  const bien = /\b0 placas/.test(t) && /\b0\.0 m² desde el último mantenimiento/.test(t) && !/Mantenimiento vencido|Se acerca el mantenimiento|sin clasificar|No se pudo cargar/.test(t);
  ok(n, bien, `sin placas desde el mantenimiento (${lecturasCTP(s, "v_ctp_placas")} lectura(s)): «${t.slice(0, 300)}»`);
});
await caso("ses-823-sin-mantenimiento-anotado-cuenta-toda-la-historia", async ({ p, s }) => {
  const n = "ses-823-sin-mantenimiento-anotado-cuenta-toda-la-historia";
  s.filas = { orders: ORDENES_GERMAN(), ctp_maintenance: [], v_ctp_placas: placasCTP(1500, 1000) };
  const t = await tableroDeGerman(p, s);
  const dice = [nfMX(2500) + " placas", "1,500 chicas · 1,000 grandes", m2MX(1500 * M2_PLACA.chica + 1000 * M2_PLACA.grande) + " m² registrados (sin mantenimiento base aún)"];
  const faltan = dice.filter(x => !t.includes(x)), alarma = /Mantenimiento vencido|Se acerca el mantenimiento/.test(t);
  ok(n, !faltan.length && !alarma && /placas registradas \(sin base\)/i.test(t), `sin ningún mantenimiento anotado, 2,500 placas (${lecturasCTP(s, "v_ctp_placas")} lecturas): `
    + (faltan.length ? "NO dice «" + faltan.join("», «") + "»" : "dice «" + dice.join("», «") + "»") + (alarma ? " · y suena la alarma sin ciclo que medir" : "") + ` («${t.slice(0, 200)}»)`);
});
await caso("ses-824-registrar-el-mantenimiento-con-el-medidor-vencido", async ({ p, s }) => {
  const n = "ses-824-registrar-el-mantenimiento-con-el-medidor-vencido";
  s.filas = { orders: ORDENES_GERMAN(), ctp_maintenance: MANT_CTP.slice(), v_ctp_placas: placasCTP(567, 818, 3) };
  let registrado = null;
  s.contesta.ctp_maintenance = (m, cuerpo) => { if (m === "POST") { registrado = { id: "mant-nuevo", performed_at: new Date().toISOString(), voided_at: null, ...(Array.isArray(cuerpo) ? cuerpo[0] : cuerpo) }; s.filas.ctp_maintenance.unshift(registrado); } return []; };
  const t0 = await tableroDeGerman(p, s);
  await p.getByRole("button", { name: "Registrar mantenimiento" }).first().click();
  const dlg = p.getByRole("dialog", { name: "Registrar mantenimiento del CTP" });
  const enElDialogo = ((await dlg.innerText({ timeout: 5000 }).catch(() => "")) || "").replace(/\s+/g, " ");
  await dlg.getByRole("button", { name: /Registrar y reiniciar/ }).click();
  await dlg.waitFor({ state: "detached", timeout: 8000 }).catch(() => {});
  await p.waitForFunction(() => /\b0 placas/.test(document.body.innerText), null, { timeout: 8000, polling: 100 }).catch(() => {});
  const t1 = tarjetaCTP(await texto(p));
  const antes = /1,385 placas/.test(t0) && /Mantenimiento vencido/.test(t0), dialogo = /484\.4 m² \(1,385 placas\)/.test(enElDialogo);
  const despues = /\b0 placas/.test(t1) && /\b0\.0 m² desde el último mantenimiento/.test(t1) && !/Mantenimiento vencido/.test(t1);
  ok(n, antes && dialogo && !!registrado && despues, `antes: ${antes ? "1,385 placas y vencido" : "«" + t0.slice(0, 160) + "»"} · la ventana: «${enElDialogo.slice(0, 200)}» · `
    + `${registrado ? "se registró (por " + registrado.registered_by + ")" : "NO se registró"} · después: ${despues ? "0 placas y en calma" : "«" + t1.slice(0, 200) + "»"}`);
});
await caso("ses-825-doble-clic-en-reintentar-cuenta-una-vez", async ({ p, s }) => {
  const n = "ses-825-doble-clic-en-reintentar-cuenta-una-vez";
  s.filas = { orders: ORDENES_GERMAN(), ctp_maintenance: MANT_CTP, v_ctp_placas: placasCTP(567, 818, 3) };
  s.paginaFalla = { tabla: "v_ctp_placas", desde: 1000 };
  const t = await tableroDeGerman(p, s);
  if (!/^No se pudo cargar el medidor del CTP/.test(t)) throw new Error("con la segunda página fallando no salió «No se pudo cargar el medidor»: «" + t.slice(0, 160) + "»");
  s.paginaFalla = null;
  await reintentarMedidor(p).dblclick();
  await p.waitForFunction(() => /1,385 placas/.test(document.body.innerText), null, { timeout: 10000, polling: 100 }).catch(() => {});
  await p.waitForTimeout(1500);
  const t1 = tarjetaCTP(await texto(p));
  ok(n, /1,385 placas/.test(t1) && /567 chicas · 818 grandes · 3 sin clasificar/.test(t1) && !/No se pudo cargar/.test(t1),
    `doble clic en «Reintentar»: «${t1.slice(0, 260)}» (${lecturasCTP(s, "v_ctp_placas")} lecturas de v_ctp_placas en total)`);
});
await caso("ses-826-si-las-fallas-no-llegan-el-medidor-sigue", async ({ p, s }) => {
  const n = "ses-826-si-las-fallas-no-llegan-el-medidor-sigue";
  s.filas = { orders: ORDENES_GERMAN(), ctp_maintenance: MANT_CTP, v_ctp_placas: placasCTP(567, 818, 3), v_ctp_fallas: fallasCTP(1200, 30) };
  s.paginaFalla = { tabla: "v_ctp_fallas", desde: 1000 };
  const t = await tableroDeGerman(p, s);
  const medidor = /1,385 placas/.test(t) && /Mantenimiento vencido/.test(t), fallas = /No se pudieron cargar las fallas ahora/.test(t), cifra = /([\d,]+) históricas/.exec(t);
  ok(n, medidor && fallas && !cifra, `la segunda página de v_ctp_fallas falla: el medidor ${medidor ? "sigue (1,385 placas, vencido)" : "NO sigue"}; las fallas `
    + (fallas ? "dicen que no se pudieron cargar" : "NO lo dicen") + (cifra ? " y enseñan «" + cifra[1] + " históricas», a medias" : "") + ` («${t.slice(t.search(/placas fallidas/i), t.search(/placas fallidas/i) + 160)}»)`);
});

// ── v10.84.219 — la falla de Telegram y los 300 m² del CTP, también en el Despertador de Dirección (Marcelo, 17-dic), con la app real y lo que de verdad le pide a la base
const avisoPara = (id, type, message, horas, x = {}) => ({ id, target_role: "admin", order_id: null, type, message, reason: null, by_user: "sistema", by_uid: null, read: false, created_at: haceH(horas), ...x });
const ALARMA_219 = "No te están llegando por Telegram los avisos de PrintFlow desde el 15 de diciembre a las 10:05 a.m.: la llave del bot no sirve: hay que ponerla otra vez en Supabase. En la campana sí están.";
const AVISOS_219 = () => [avisoPara("a-tel", "telegram_caido", ALARMA_219, 20), ...Array.from({ length: 60 }, (_, i) => avisoPara("a-" + i, "order_edit", "✏️ Lupita editó la orden " + i, 1 + i / 10, { order_id: "OP-P-09" + String(i).padStart(2, "0"), by_user: "secretaria" }))];
const PARADA_219 = () => [ordenK("P-0991", { stage: "packaging", needs_reprint: true, client: "REIMPRIMIR SA" })];
const ventanaDespertador = p => p.getByRole("dialog", { name: /Buen(os|as) (días|tardes|noches)/ });
const pideAvisosDelDespertador = s => s.peticiones.filter(x => x.m === "GET" && x.ruta === "/rest/v1/notifications" && /type=in\./.test(decodeURIComponent(x.qs))).map(x => decodeURIComponent(x.qs));
const marcaLeidos = s => s.peticiones.filter(x => x.m === "PATCH" && x.ruta === "/rest/v1/notifications");
await caso("ses-830-la-alarma-con-sesenta-avisos-encima", async ({ p, s }) => {
  const n = "ses-830-la-alarma-con-sesenta-avisos-encima";
  s.filas = { orders: PARADA_219(), notifications: AVISOS_219() };
  await abrirYEntrar(p, s, "marcelo");
  const sale = await ventanaDespertador(p).waitFor({ timeout: 12000 }).then(() => true, () => false), t = sale ? (await ventanaDespertador(p).innerText()).replace(/\s+/g, " ") : "";
  const q = pideAvisosDelDespertador(s);
  if (sale) { await p.getByPlaceholder(/Escribe aquí/).first().fill("SI ENTIENDO"); await esperarQue(() => marcaLeidos(s).length > 0, 5000); await p.waitForTimeout(600); }
  const m = marcaLeidos(s), cerro = !(await ventanaDespertador(p).count());
  ok(n, t.includes(ALARMA_219) && /P-0991/.test(t) && /1 aviso y 1 pendiente esperan tu acción/.test(t) && q.length >= 1 && /read=eq\.false/.test(q[0]) && /target_role=eq\.admin/.test(q[0]) && cerro
    && m.length === 1 && /^\?id=in\.\("?a-tel"?\)$/.test(decodeURIComponent(m[0].qs)) && JSON.stringify(m[0].cuerpo) === '{"read":true}',
    `la campana trae 50 y la alarma es la 61: el Despertador ${t.includes(ALARMA_219) ? "la dice completa, con la orden parada" : "NO la dice («" + t.slice(0, 140) + "»)"}; pide ${q[0] || "nada"}; al confirmar ${cerro ? "se cierra" : "NO se cierra"} y marca ${m.map(x => decodeURIComponent(x.qs) + " " + JSON.stringify(x.cuerpo)).join(" | ") || "nada"}`);
});
await caso("ses-831-la-base-tarda-en-dar-los-avisos", async ({ p, s }) => {
  const n = "ses-831-la-base-tarda-en-dar-los-avisos";
  s.filas = { orders: PARADA_219(), notifications: AVISOS_219() }; s.retraso = { notifications: 3500 };
  await abrirYEntrar(p, s, "marcelo");
  const sale = await ventanaDespertador(p).waitFor({ timeout: 12000 }).then(() => true, () => false), t = sale ? (await ventanaDespertador(p).innerText()).replace(/\s+/g, " ") : "";
  ok(n, sale && t.includes(ALARMA_219) && /P-0991/.test(t), `los avisos tardan 3.5 s: el Despertador ${!sale ? "NO sale" : t.includes(ALARMA_219) ? "los espera y sale una vez, con todo" : "salió SIN la alarma, y ya no la diría hasta mañana"}`);
});
await caso("ses-832-no-se-pudo-marcar-y-se-trabaja", async ({ p, s }) => {
  const n = "ses-832-no-se-pudo-marcar-y-se-trabaja";
  s.filas = { orders: PARADA_219(), notifications: AVISOS_219() }; s.escrituraFalla = "notifications";
  await abrirYEntrar(p, s, "marcelo");
  await ventanaDespertador(p).waitFor({ timeout: 12000 }); await p.getByPlaceholder(/Escribe aquí/).first().fill("SI ENTIENDO"); await esperarQue(() => marcaLeidos(s).length > 0, 5000); await p.waitForTimeout(800);
  const cerro = !(await ventanaDespertador(p).count());
  await p.evaluate(() => window.dispatchEvent(new Event("focus"))); await p.waitForTimeout(1500);   // vuelve a la pestaña: la app lee otra vez
  const vuelve = await ventanaDespertador(p).count(), dia = p.getByRole("button", { name: /Tus pendientes de hoy/ }), cuenta = (await dia.count()) ? await dia.first().getAttribute("aria-label") : "";
  await p.locator('button[title="Dashboard"]').first().click({ timeout: 3000 }).catch(() => {}); const abre = await p.locator('button[title="Dashboard"]').first().isVisible();
  ok(n, cerro && !vuelve && /: 2$/.test(cuenta || "") && abre, `la base no guarda el «leído»: la ventana ${cerro ? "se cierra" : "NO se cierra"}${vuelve ? " y VUELVE a salir" : " y no vuelve a salir hoy"}; «${cuenta || "sin botón del día"}» (la orden y el aviso, que sigue pendiente); la app se usa`);
});
await caso("ses-833-sale-direccion-y-entra-karla", async ({ p, s }) => {
  const n = "ses-833-sale-direccion-y-entra-karla";
  s.filas = { orders: [...PARADA_219(), ...ORDENES_KARLA()], notifications: AVISOS_219() };
  await abrirYEntrar(p, s, "marcelo"); await ventanaDespertador(p).waitFor({ timeout: 12000 }); await despertar(p);
  const pidio = pideAvisosDelDespertador(s).length; s.peticiones.length = 0;
  await p.getByRole("button", { name: "Salir", exact: true }).click(); await esperarLogin(p);
  await entrar(p, s, "karla"); await p.waitForTimeout(2500);
  const t = await texto(p), suya = pideAvisosDelDespertador(s).length;
  ok(n, pidio >= 1 && !/No te están llegando por Telegram/.test(t) && suya === 0, `en la misma pestaña: Karla ${/No te están llegando por Telegram/.test(t) ? "VE la alarma de Dirección" : "no ve la alarma de Dirección"}; la pidió ${suya} veces`);
});

await caso("ses-834-sale-karla-y-entra-direccion", async ({ p, s }) => {
  const n = "ses-834-sale-karla-y-entra-direccion";
  s.filas = { orders: [...PARADA_219(), ...ORDENES_KARLA()], notifications: AVISOS_219() };
  await abrirYEntrar(p, s, "karla"); await despertar(p); await p.getByRole("button", { name: "Salir", exact: true }).click(); await esperarLogin(p);
  s.retraso = { notifications: 3500 };   // los de Dirección tardan: lo que quedó de Karla (que no los pide) no cuenta como «ya se leyeron»
  await entrar(p, s, "marcelo");
  const sale = await ventanaDespertador(p).waitFor({ timeout: 12000 }).then(() => true, () => false), t = sale ? (await ventanaDespertador(p).innerText()).replace(/\s+/g, " ") : "";
  ok(n, sale && t.includes(ALARMA_219), `en la misma pestaña, después de Karla: el Despertador de Dirección ${!sale ? "NO sale" : t.includes(ALARMA_219) ? "dice la alarma" : "salió SIN la alarma"}`);
});


await browser.close();
await servidor.close();
fin();
