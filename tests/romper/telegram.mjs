// Tanda «telegram» (v10.84.218): PrintFlow le habla directo a Telegram, sin n8n. Marcelo, 16-dic: «ya no he recibido notificaciones de sygma telegram desde el
// 1ro de octubre» y «hagamoslo sin n8n». El n8n que reenviaba dejó de existir el 2-oct y nadie se enteró en dos meses y medio. Guía: docs/telegram.md.
//
// Lo que no puede pasar: que un aviso no salga y nadie lo diga, que salga dos veces, que le llegue a quien no, que salgan los miles atrasados, que suene de
// noche, que la campana dependa de Telegram, o que la llave del bot, el secreto o un chat se asomen en una respuesta, en los registros o en la base.
//
// Partes:
//   · las palabras de cada mensaje (supabase/functions/telegram-avisos/logica.js, sin base);
//   · de punta a punta: la migración REAL en un Postgres de verdad (PGlite, tests/base-local.mjs, con los permisos que Supabase da de más), la función REAL
//     corriendo en node, pg_net de mentira (la cola que se entrega) y un Telegram de mentira que rechaza lo que rechaza el de verdad (más de 4096 letras, el
//     texto vacío, más de un mensaje por segundo al mismo chat, la llave mala). Un solo reloj de prueba para la base y la función;
//   · la base (sólo lectura, con SUPABASE_ACCESS_TOKEN; sin él, FALLA): lo instalado es lo del archivo, quién puede correrlo, y que Telegram esté saliendo.
// Uso: node tests/romper/telegram.mjs              (lo corre scripts/probar.mjs; con --local, sin la base viva)
//      node tests/romper/telegram.mjs --sabotajes  le quita un candado a la vez a la migración o a la función (local), y su prueba tiene que caer
//      node tests/romper/telegram.mjs --ensayar docs/migrations/<archivo>.sql […]   esas migraciones y sus casos contra la base viva, en una transacción que
//        termina en RAISE: se deshace todo (pg_net encola en la transacción: no sale nada)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { abrirBaseDeAvisos, leerLF, MX, SQL_EXECUTE } from "../base-local.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PROYECTO = "uvhardaeooaxjrrgdjwa";
const enMigraciones = f => path.join(RAIZ, "docs", "migrations", f);
const MIGRACION = enMigraciones("v10.84.218_telegram_sin_n8n.sql"), VUELTA_ATRAS = enMigraciones("v10.84.218_telegram_sin_n8n_vuelta_atras.sql");
// v10.84.220 — abierto a todos, dos tipos sólo en la campana, y la alarma que ya se arregló se marca leída (trae telegram_revisar completa: manda sobre la de la 218)
const ABIERTA = enMigraciones("v10.84.220_telegram_a_todos.sql"), ABIERTA_ATRAS = enMigraciones("v10.84.220_telegram_a_todos_vuelta_atras.sql");
const LOGICA = path.join(RAIZ, "supabase", "functions", "telegram-avisos", "logica.js");
const DIRECCION = `https://${PROYECTO}.supabase.co/functions/v1/telegram-avisos`;
const MD5_DE_ANTES = "b0c5362c01f937eba95068a5e41a4c3f";   // el disparador de antes, como estaba en la base el 16-dic (la vuelta atrás lo deja letra por letra)
const PARA_LA_FUNCION = ["public.telegram_tomar(text,boolean)", "public.telegram_anotar(text,jsonb)", "public.telegram_chats(text)"];
const SOLO_LA_BASE = ["public.telegram_ajuste(text)", "public.telegram_personas(boolean)", "public.telegram_tocar()", "public.telegram_revisar()"];
const iEnsayo = process.argv.indexOf("--ensayar"), SABOTAJES = process.argv.includes("--sabotajes");
let res = [];
const ok = (n, c, x = "") => { res.push({ ok: !!c, t: (c ? "PASA  " : "FALLA ") + n + (x ? "  · " + x : "") }); };
const prueba = async (n, fn) => { try { const [c, x] = await fn(); ok(n, c, x); } catch (e) { ok(n, false, "se cayó: " + String(e?.message || e).split("\n")[0]); } };
const J = JSON.stringify;
const roto = t => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(t);   // medio emoji

// la gente como está en la base (16-dic), con chats de mentira; y uno que ya no está, con su chat todavía ligado
const GENTE = [["admin", "admin", "Administrador", true, "1000000001", true], ["secretaria", "secretaria", "Lupita", true, "1000000002", true], ["gerardo", "produccion", "Gerardo", true, "1000000003", true],
  ["noemi", "preprensa", "Noemí", true, "1000000004", true], ["german", "german", "Germán", true, "1000000005", true], ["karla", "karla", "Karla", true, "1000000006", true],
  ["genaro", "vendedor", "Genaro", true, "1000000007", true], ["arturo", "almacen", "Arturo", true, null, true], ["claude-pruebas", "visor", "Claude (pruebas)", true, null, false],
  ["ya-no-esta", "produccion", "Alguien que ya no está", false, "1000000009", true]];
const LLAVE = "7700000001:AAF-llave_de_mentira_del_bot_0123456789";   // con la forma de una de verdad
const CHATS = GENTE.map(g => g[4]).filter(Boolean);

// ── Las palabras (sin base) ──
async function palabras(L) {
  const T = Date.parse(MX("2027-01-20 10:00")), a = o => ({ id: 1, creado: new Date(T).toISOString(), mensaje: "", ...o });
  await prueba("tel-01-como-en-la-campana-y-con-el-folio", async () => { const t = L.textoDe(a({ mensaje: "📤 Orden de ANDRES MATA lista para entrega — CALENDARIOS ", folio: "P-0914" }), T);
    const dos = L.textoDe(a({ mensaje: "✏️ Lupita editó la orden\nCambios:\n• Precio: (vacío) → $80,000.00", folio: "P-0868" }), T);
    return [t === "📤 Orden de ANDRES MATA lista para entrega — CALENDARIOS · P-0914" && dos === "✏️ Lupita editó la orden · P-0868\nCambios:\n• Precio: (vacío) → $80,000.00", `«${t}» · varias líneas: ${J(dos)}`]; });
  await prueba("tel-02-no-repite-el-folio-ni-el-motivo", async () => { const m = "❌ P-0712 cancelada: GAS NOEL. Motivo: EL CLIENTE NO MANDÓ ARCHIVOS", t = L.textoDe(a({ mensaje: m, folio: "P-0712", motivo: "EL CLIENTE NO MANDÓ ARCHIVOS" }), T);
    const con = L.textoDe(a({ mensaje: "❌ Orden cancelada: GAS NOEL", folio: "P-0712", motivo: "Fue una prueba" }), T);
    return [t === m && con === "❌ Orden cancelada: GAS NOEL · P-0712\nMotivo: Fue una prueba", `«${t}» · ${J(con)}`]; });
  await prueba("tel-03-varios-en-un-solo-mensaje", async () => { const r = L.juntar([a({ id: 7, mensaje: "Uno", folio: "P-0001" }), a({ id: 8, mensaje: "Dos", folio: "P-0002" }), a({ id: 9, mensaje: "Tres" })], T);
    return [r.length === 1 && r[0].texto === "3 avisos de PrintFlow\n\nUno · P-0001\n\nDos · P-0002\n\nTres" && J(r[0].ids) === "[7,8,9]", J(r)]; });
  await prueba("tel-04-los-que-no-caben-van-en-otro-y-ninguno-se-parte", async () => { const avisos = Array.from({ length: 200 }, (_, i) => a({ id: i + 1, mensaje: `⚠️ Orden estancada: CLIENTE CON UN NOMBRE LARGO ${i + 1} — ETIQUETA DE PRESENTACIÓN CACTUS lleva 6d estancada en 📤 Salidas`, folio: "P-" + String(i + 1).padStart(4, "0") }));
    const r = L.juntar(avisos, T), ids = r.flatMap(x => x.ids), enteros = avisos.every((x, i) => r.filter(m => m.texto.includes(L.textoDe(x, T) + "\n\n") || m.texto.endsWith(L.textoDe(x, T))).length === 1);
    return [r.every(x => x.texto.length <= 4096 && x.texto.startsWith(x.ids.length + " avisos de PrintFlow")) && J(ids) === J(avisos.map(x => x.id)) && enteros, `200 avisos en ${r.length} mensajes; el más largo, ${Math.max(...r.map(x => x.texto.length))} letras; enteros: ${enteros}`]; });
  await prueba("tel-05-uno-enorme-se-corta-sin-partir-un-emoji", async () => { const largos = ["🖨️💿📤".repeat(3000), "x" + "💿".repeat(4000), "y".repeat(9000)].map(m => L.juntar([a({ mensaje: m, folio: "P-0001", motivo: "💿".repeat(3000) })], T)[0].texto);
    const junto = L.juntar([a({ id: 1, mensaje: "💿".repeat(4000) }), a({ id: 2, mensaje: "Corto" })], T);
    return [largos.every(t => t.length <= 4096 && t.endsWith("…") && !roto(t)) && junto.length === 2 && junto[1].texto === "Corto", `${largos.map(t => t.length).join(", ")} letras · uno enorme y uno corto: ${junto.length} mensajes`]; });
  await prueba("tel-06-el-que-sale-tarde-dice-de-que-hora-es", async () => { const de = f => a({ mensaje: "Placas listas", creado: new Date(Date.parse(MX(f))).toISOString() }), t = (f, min) => L.textoDe(de(f), Date.parse(MX(f)) + min * 60000);
    const v = [t("2027-01-20 10:05", 35), t("2027-01-20 13:05", 35), t("2027-01-20 12:00", 35), t("2027-01-20 10:05", 9)];
    return [v[0] === "Placas listas\n(aviso de las 10:05 a.m.)" && v[1].endsWith("(aviso de la 1:05 p.m.)") && v[2].endsWith("(aviso de las 12:00 p.m.)") && v[3] === "Placas listas", J(v)]; });
  await prueba("tel-07-textos-raros-tal-cual", async () => { const raros = ["<b>no es negrita</b> & *tampoco* _esto_ [ni](esto)", "أهلا — طلب", "Señor Ñandú 👩🏽‍🏭", "a\nb\n\nc"];
    const v = raros.map(m => L.textoDe(a({ mensaje: m }), T)), vacio = L.textoDe(a({ mensaje: "   ", folio: "P-0914" }), T), nada = L.textoDe(a({ mensaje: "" }), T), nulo = L.textoDe(a({ mensaje: null, folio: null, motivo: null }), T);
    return [J(v) === J(raros) && vacio === "P-0914" && nada.trim().length > 0 && nulo === nada, `vacío con folio: «${vacio}» · vacío sin nada: «${nada}»`]; });
}

// ── De punta a punta ──
async function local({ migracion = leerLF(MIGRACION), abierta = leerLF(ABIERTA), L }) {
  const base = await abrirBaseDeAvisos(RAIZ);
  if (!base) return ok("tel-09-sin-pglite", true, "no se corrió lo local: esta copia no tiene ../sygma-almacen con PGlite");
  const { db, q, reloj } = base;
  await db.exec(`
    create table public.orders (id text primary key, production_number text);
    create table public.users (id uuid primary key default gen_random_uuid(), username text not null, role text not null, display_name text not null, active boolean default true,
      created_at timestamptz default now(), telegram_chat_id text, telegram_enabled boolean default true, user_id uuid);
    create table public.app_config (key text primary key, value jsonb not null, updated_at timestamptz default now(), updated_by text);
    create table public.telegram_log (id bigserial primary key, notification_id uuid, chat_id text, request_id bigint, status text not null, error_message text, payload jsonb, sent_at timestamptz default now());
    alter table public.telegram_log enable row level security;
    create policy telegram_log_no_direct_access on public.telegram_log for all using (false);
    create schema net;
    create table net.http_request_queue (id bigserial primary key, url text, headers jsonb, body text, timeout_milliseconds int);
    create table net._http_response (id bigint, status_code int, content_type text, headers jsonb, content text, timed_out boolean, error_msg text, created timestamptz default now());
    create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$
      insert into net.http_request_queue (url, headers, body, timeout_milliseconds) values ($1, $4, $2::text, $5) returning id $$;
    insert into public.app_config (key, value) values ('telegram_webhook_url', '"https://lo-de-antes.prueba/webhook/x"'), ('telegram_webhook_secret', '"el-secreto-de-antes"'), ('telegram_enabled_globally', 'true'), ('chemical_prices', '{}');
    insert into public.orders values ('OP-1', 'P-0914'), ('OP-2', 'P-0712');`);
  for (const g of GENTE) await q("insert into public.users (username, role, display_name, active, telegram_chat_id, telegram_enabled) values ($1, $2, $3, $4, $5, $6)", g);
  // el disparador de antes, sacado de la vuelta atrás: si no es letra por letra el que estaba en la base, aquí se ve
  const vueltaAtras = leerLF(VUELTA_ATRAS), deAntes = vueltaAtras.slice(vueltaAtras.indexOf("CREATE OR REPLACE FUNCTION public.trigger_telegram_notify()"), vueltaAtras.indexOf("END$function$;") + "END$function$;".length);
  await db.exec(deAntes);
  await db.exec("create trigger trg_telegram_notify after insert on public.notifications for each row execute function public.trigger_telegram_notify();");
  const md5Vivo = async () => (await q("select md5(prosrc) as m from pg_proc where oid = 'public.trigger_telegram_notify()'::regprocedure"))[0].m;
  const conReloj = t => t.replace(/\bnow\(\)/g, "public.reloj()"), aplicable = conReloj(migracion), aplicable220 = conReloj(abierta);   // el mismo reloj de prueba para la base y la función

  // lo que dejó el n8n muerto: miles de avisos en «queued», con la forma que tenían
  await q("insert into public.telegram_log (notification_id, request_id, status, payload, sent_at) select gen_random_uuid(), g, 'queued', jsonb_build_object('target_role', 'secretaria', 'type', 'new_order', 'message', 'ATRASADO ' || g), now() from generate_series(1, 4270) g");
  const huellaDeLosViejos = async () => (await q("select count(*)::int as n, md5(string_agg(id || status || coalesce(error_message, '') || sent_at, ',' order by id)) as h from public.telegram_log where payload ->> 'message' like 'ATRASADO%'"))[0];
  const viejos0 = await huellaDeLosViejos();

  await prueba("tel-48-si-el-disparador-vivo-cambio-no-se-aplica", async () => { const antes = await md5Vivo(); await db.exec(deAntes.replace("RETURN NEW;", "RETURN NEW; -- alguien lo cambió")); let truena = "";
    try { await db.exec("begin;" + aplicable + "commit;"); } catch (e) { truena = e.message; } await db.exec("rollback;"); await db.exec(deAntes);
    const [{ n }] = await q("select count(*)::int as n from pg_proc where proname like 'telegram\\_%'");
    return [antes === MD5_DE_ANTES && /ya no es la que se revisó/.test(truena) && n === 0, `la de antes: ${antes === MD5_DE_ANTES ? "letra por letra la de la base" : "NO es la de la base (" + antes + ")"} · cambiada: «${truena.split("\n")[0]}», ${n} funciones puestas`]; });
  await db.exec(aplicable);
  await prueba("tel-68-si-la-revision-viva-cambio-no-se-abre", async () => { const [{ m: h }] = await q("select md5(prosrc) as m from pg_proc where oid = 'public.telegram_revisar()'::regprocedure"), pide = /is distinct from '([0-9a-f]{32})'/.exec(leerLF(ABIERTA))?.[1];
    const nuestra = cuerpoDe(MIGRACION, "telegram_revisar"), [{ h: deArchivo }] = await q("select md5($1) as h", [nuestra]); let truena = "";   // en la base viva es la del archivo; aquí lleva el reloj de prueba
    try { await db.exec("begin;" + aplicable220 + "commit;"); } catch (e) { truena = e.message; } await db.exec("rollback;"); const [{ solo }] = await q("select value #>> '{}' as solo from public.app_config where key = 'telegram_solo_a'");
    return [pide === deArchivo && h !== pide && /ya no es la de la v10\.84\.218/.test(truena) && solo === "admin", `la huella que pide es ${pide === deArchivo ? "la del archivo de la 218" : "OTRA"} · con una distinta: «${truena.split("\n")[0]}», sigue sólo con ${solo}`]; });
  await db.exec(aplicable220.replace(/is distinct from '[0-9a-f]{32}'/, "is null"));   // aquí la función lleva el reloj de prueba: su huella no es la de la base (tel-68)

  const AJUSTES_220 = Object.fromEntries((await q("select key, value from public.app_config where key in ('telegram_solo_a', 'telegram_solo_campana')")).map(x => [x.key, x.value]));   // lo que deja puesto, leído de la base

  // ── el mundo de mentira ──
  const m = { T: 0 };
  const hora = async f => { m.T = Date.parse(MX(f)); await reloj(new Date(m.T).toISOString()); };
  const pasan = async min => { m.T += min * 60000; await reloj(new Date(m.T).toISOString()); };
  const tg = (estado, cuerpo) => new Response(typeof cuerpo === "string" ? cuerpo : J(cuerpo), { status: estado });
  const nombreDe = chat => GENTE.find(g => g[4] === chat)?.[0] || chat;
  const pedir = async (url, o) => { m.enCurso++; try { return await contestar(url, o); } finally { m.enCurso--; } };
  const contestar = async (url, o) => {
    if (url.startsWith("https://base.prueba/rest/v1/rpc/")) {
      const nombre = url.split("/").pop(), llave = o.headers.apikey;
      m.llaves.push(llave + (o.headers.Authorization ? " con Bearer" : ""));
      if (!m.llavesBuenas.includes(llave) || (o.headers.Authorization && !llave.startsWith("eyJ"))) return tg(401, { message: "Invalid API key" });
      const r = m.reglaBase?.(nombre); if (r) return r;
      const datos = JSON.parse(o.body), ks = Object.keys(datos);
      try {
        return tg(200, J(await db.transaction(async tx => { await tx.query("set local role service_role");
          return (await tx.query(`select public.${nombre}(${ks.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`, ks.map(k => (datos[k] && typeof datos[k] === "object" ? J(datos[k]) : datos[k])))).rows[0].r; })));
      } catch (e) { return tg(/permission denied/.test(e.message) ? 403 : 400, { message: e.message }); }
    }
    const t = /^https:\/\/api\.telegram\.org\/bot([^/]+)\/(\w+)$/.exec(url);
    if (!t) throw new TypeError(`error sending request for url (${url})`);
    const [, llave, metodo] = t, datos = JSON.parse(o.body), yo = nombreDe(datos.chat_id);
    m.llamadas.push(metodo + (datos.chat_id ? " " + yo : ""));
    const r = m.regla?.(metodo, yo, datos);
    if (r === "corta") throw new TypeError(`error sending request for url (${url}): connection reset by peer`);
    if (r) return r;
    if (llave !== LLAVE) return tg(401, { ok: false, error_code: 401, description: "Unauthorized" });
    if (metodo === "getMe") return tg(200, { ok: true, result: { id: 7700000001, is_bot: true, username: "SygmaPrintFlowBot" } });
    if (metodo === "getChat") return tg(200, { ok: true, result: { id: datos.chat_id, type: "private", first_name: "De " + yo, last_name: "Apellido", username: yo } });
    if (!String(datos.text || "").trim()) return tg(400, { ok: false, error_code: 400, description: "Bad Request: message text is empty" });
    if (datos.text.length > 4096) return tg(400, { ok: false, error_code: 400, description: "Bad Request: message is too long" });
    if (m.T - (m.ultimo[yo] ?? -1e9) < 1000) return tg(429, { ok: false, error_code: 429, description: "Too Many Requests: retry after 1", parameters: { retry_after: 1 } });
    m.ultimo[yo] = m.T; m.enviados.push({ a: yo, texto: datos.text });
    return tg(200, { ok: true, result: { message_id: m.enviados.length } });
  };
  // el tiempo de mentira: avanza hasta la espera más corta, y sólo cuando nadie está trabajando (varias llamadas a la vez esperan juntas, como de verdad)
  const esperar = ms => { m.esperas.push(ms); return new Promise(listo => m.relojes.push({ hasta: m.T + ms, listo })); };
  const quieto = async () => { for (let n = 0; n < 3;) { await new Promise(r => setImmediate(r)); n = m.enCurso === 0 ? n + 1 : 0; } };
  const hastaQue = async p => { let acabo = false; const q1 = p.finally(() => { acabo = true; }); q1.catch(() => null);
    while (!acabo) { await quieto(); if (acabo || !m.relojes.length) continue; await m.alEsperar?.();
      const t = Math.min(...m.relojes.map(x => x.hasta)); if (t > m.T) { m.T = t; await reloj(new Date(t).toISOString()); }
      const ya = m.relojes.filter(x => x.hasta <= m.T); m.relojes = m.relojes.filter(x => x.hasta > m.T); ya.forEach(x => x.listo()); }
    return q1; };
  const acabar = async () => { while (m.tareas.length) await hastaQue(Promise.all(m.tareas.splice(0))); };
  const servir = L.servidor({ leer: n => m.env[n] ?? "", pedir, esperar, despues: p => m.tareas.push(p), ahora: () => m.T, anotarRegistro: x => m.registros.push(J(x)) });
  // pg_net manda lo que tiene en su cola, todo junto; y se espera a que la función acabe lo que dejó para después
  const entregar = async () => {
    const cola = await q("delete from net.http_request_queue returning id, url, headers, body");
    await hastaQue(Promise.all(cola.map(async x => { let estado = null, error = null; m.enCurso++;
      if (m.funcion === "no existe") error = "Couldn't resolve host name"; else if (typeof m.funcion === "number") estado = m.funcion;
      else { m.direcciones.add(x.url); const r = await servir(new Request(x.url, { method: "POST", headers: x.headers, body: x.body })); estado = r.status; m.respuestas.push(await r.text()); }
      await q("insert into net._http_response (id, status_code, error_msg) values ($1, $2, $3)", [x.id, estado, error]); m.enCurso--; })));
    await acabar();
    return cola.length;
  };
  const avisa = async (a, tipo = "new_order", mensaje = "Aviso", { orden = null, motivo = null } = {}) => (await q("insert into public.notifications (target_role, order_id, type, message, reason, by_user) values ($1, $2, $3, $4, $5, 'sistema') returning id", [a, orden, tipo, mensaje, motivo]))[0]?.id;
  const revisar = async () => { const [{ r }] = await q("select public.telegram_revisar() as r"); return r; };
  const fila = () => q("select usuario, status, error_message as porque, intentos from public.telegram_log where usuario is not null order by id");
  const estados = async () => (await fila()).map(x => x.usuario + ":" + x.status).join(" ");
  const campana = async () => (await q("select count(*)::int as n from public.notifications"))[0].n;
  const alarmas = () => q("select message from public.notifications where type = 'telegram_caido' order by created_at, message").then(r => r.map(x => x.message));
  const ajuste = (k, v) => (v === undefined ? q("delete from public.app_config where key = $1", [k]) : q("insert into public.app_config (key, value) values ($1, $2::jsonb) on conflict (key) do update set value = excluded.value", [k, J(v)]));
  const enviados = () => m.enviados.map(x => x.a).join(",");
  const todo = async () => { await entregar(); return m.enviados; };
  const limpio = async ({ abierto = true } = {}) => {
    await db.exec("delete from public.telegram_log where usuario is not null or status in ('skipped', 'trigger_error'); delete from public.notifications; delete from net.http_request_queue; delete from net._http_response; delete from public.app_config where key in ('telegram_alarmas', 'telegram_solo_campana', 'telegram_solo_a'); update public.app_config set value = 'true' where key = 'telegram_enabled_globally'; update public.users set telegram_enabled = (username <> 'claude-pruebas'), active = (username <> 'ya-no-esta');");
    if (!abierto) await ajuste("telegram_solo_a", "admin");
    Object.assign(m, { enviados: [], llamadas: [], esperas: [], registros: [], respuestas: [], llaves: [], tareas: [], direcciones: new Set(), ultimo: {}, regla: null, reglaBase: null, funcion: null, alEsperar: null, relojes: [], enCurso: 0, llavesBuenas: ["sb_secret_prueba", "eyJ-la-vieja"],
      env: { SUPABASE_URL: "https://base.prueba", SUPABASE_SERVICE_ROLE_KEY: "sb_secret_prueba", TELEGRAM_BOT_TOKEN: LLAVE } });
    await hora("2027-01-20 10:00");   // un miércoles, en horario
  };
  const error = (codigo, dice, mas = {}) => tg(codigo, { ok: false, error_code: codigo, description: dice, ...mas });

  // ── a quién, y qué ──
  await prueba("tel-10-a-cada-quien-lo-suyo", async () => { await limpio(); for (const a of ["admin", "secretaria", "produccion", "preprensa", "german", "karla", "genaro"]) await avisa(a, "new_order", "Para " + a, { orden: "OP-1" });
    const e = await todo(), bien = [["admin", "admin"], ["secretaria", "secretaria"], ["gerardo", "produccion"], ["noemi", "preprensa"], ["german", "german"], ["karla", "karla"], ["genaro", "genaro"]];
    return [e.length === 7 && bien.every(([u, a]) => e.filter(x => x.a === u && x.texto === `Para ${a} · P-0914`).length === 1) && [...m.direcciones].join() === DIRECCION && !(await estados()).replace(/\w[\w-]*:sent/g, "").trim(), `${e.map(x => x.a + " «" + x.texto + "»").join(" · ")}`]; });
  await prueba("tel-11-a-nadie-mas", async () => { await limpio(); for (const a of ["vendedor", "visor", "almacen", "gerardo", "noemi", "import-historico", ""]) await avisa(a); const e = await todo();
    return [e.length === 0 && (await fila()).length === 0 && (await campana()) === 7, `destinos que no son la campana de nadie con Telegram: ${e.length} mensajes, ${(await fila()).length} en la fila, ${await campana()} en la campana`]; });
  await prueba("tel-12-quien-ya-no-esta-o-lo-apago-no-recibe", async () => { await limpio(); await avisa("produccion", "new_order", "Para Gerardo"); await avisa("preprensa"); await q("update public.users set telegram_enabled = false where username = 'noemi'"); const e = await todo();
    await hora("2027-01-20 12:00"); await revisar(); await revisar(); const al = await alarmas();
    return [enviados() === "gerardo" && al.length === 0, `enviados a: ${enviados()} (ni a «ya no está», que también es de Producción) · Noemí lo apagó con uno en la fila: ${await estados()} · alarmas: ${al.length}`]; });
  await prueba("tel-13-a-direccion-solo-lo-suyo", async () => { await limpio(); const si = ["new_order", "stale_alert", "order_edit", "ctp_mantenimiento", "telegram_caido"], no = ["validation", "salidas", "delivery", "oc_change", "date_change", "machine_change", "delivered"];
    for (const t of [...si, ...no]) await avisa("admin", t, "tipo " + t); const e = await todo(), junto = e.map(x => x.texto).join("\n");
    return [e.length === 1 && si.every(t => junto.includes("tipo " + t)) && no.every(t => !junto.includes("tipo " + t)) && (await campana()) === 12, `al teléfono: ${si.filter(t => junto.includes("tipo " + t)).join(", ")} · sólo en la campana: ${no.filter(t => !junto.includes("tipo " + t)).join(", ")}`]; });
  await prueba("tel-14-los-tipos-que-se-dejen-solo-en-la-campana", async () => { await limpio(); await ajuste("telegram_solo_campana", ["validation", "oc_change"]); for (const t of ["validation", "oc_change", "salidas"]) await avisa("secretaria", t, "tipo " + t); const e = await todo();
    return [e.length === 1 && e[0].texto === "tipo salidas" && (await campana()) === 3, `al teléfono: «${e.map(x => x.texto).join("», «")}» · en la campana: ${await campana()}`]; });
  await prueba("tel-15-la-rafaga-en-un-solo-mensaje", async () => { await limpio(); for (let i = 1; i <= 14; i++) await avisa("secretaria", "stale_alert", "Estancada " + i, { orden: "OP-2" }); const llamadas = await entregar(), e = m.enviados;
    return [llamadas === 14 && e.length === 1 && e[0].texto.startsWith("14 avisos de PrintFlow") && Array.from({ length: 14 }, (_, i) => `Estancada ${i + 1} · P-0712`).every(t => e[0].texto.split("\n\n").includes(t)) && (await fila()).every(x => x.status === "sent" && x.intentos === 1),
      `${llamadas} llamadas a la vez: ${e.length} mensaje(s), el primero «${e[0]?.texto.split("\n")[0]}»`]; });
  await prueba("tel-51-a-un-chat-un-mensaje-por-segundo", async () => { await limpio(); for (let i = 1; i <= 60; i++) await avisa("secretaria", "stale_alert", `Estancada ${i}: ` + "x".repeat(170)); await entregar();
    return [m.enviados.length === 3 && m.llamadas.length === 3 && (await fila()).every(x => x.status === "sent"), `60 avisos largos: ${m.enviados.length} mensajes en ${m.llamadas.length} llamadas (sin que Telegram tenga que frenar)`]; });
  await prueba("tel-52-la-rafaga-que-va-llegando", async () => { await limpio(); await avisa("secretaria", "new_order", "Aviso 1"); m.alEsperar = async () => { m.alEsperar = null; for (let i = 2; i <= 14; i++) await avisa("secretaria", "new_order", "Aviso " + i); };
    const n = await entregar() + await entregar(); return [n === 14 && m.enviados.length === 1 && m.enviados[0].texto.startsWith("14 avisos de PrintFlow"), `${n} llamadas, la primera sola y 13 en los siguientes segundos: ${m.enviados.length} mensaje(s)`]; });
  await prueba("tel-16-lo-que-llega-mientras-se-manda-tambien-sale", async () => { await limpio(); await avisa("secretaria", "new_order", "El primero"); let una = false;
    m.regla = () => { if (!una) { una = true; m.tareas.push(avisa("secretaria", "new_order", "El segundo").then(() => null)); } return null; };
    await entregar(); await entregar(); return [m.enviados.length === 2 && m.enviados[1].texto === "El segundo" && (await fila()).every(x => x.status === "sent"), m.enviados.map(x => x.texto).join(" · ")]; });
  await prueba("tel-17-los-miles-atrasados-nunca-salen", async () => { await limpio(); await avisa("secretaria", "new_order", "El de hoy"); await todo(); await hora("2027-01-20 11:35"); await revisar(); await entregar(); const v = await huellaDeLosViejos();
    return [m.enviados.length === 1 && m.enviados[0].texto === "El de hoy" && J(v) === J(viejos0), `${v.n} atrasados, ${J(v) === J(viejos0) ? "sin tocar" : "CAMBIARON"} · salió: ${m.enviados.map(x => x.texto.slice(0, 40)).join(" · ")}`]; });

  // ── la segunda vuelta: por donde no se diseñó ──
  await prueba("tel-53-muchos-de-golpe-una-sola-llamada", async () => { await limpio(); await q("insert into public.notifications (target_role, type, message, by_user) select case when g % 3 = 0 then 'secretaria' else 'karla' end, 'stale_alert', 'Aviso número ' || g || ' ' || repeat('x', 60), 'sistema' from generate_series(1, 450) g"); const n = await entregar(), f = await fila();
    const dichos = m.enviados.flatMap(x => [...x.texto.matchAll(/Aviso número (\d+) /g)].map(y => x.a + y[1]));
    return [n === 1 && f.length === 450 && f.every(x => x.status === "sent") && dichos.length === 450 && new Set(dichos).size === 450 && m.llamadas.length === m.enviados.length, `450 avisos en una instrucción: ${n} llamada, ${m.enviados.length} mensajes, ${new Set(dichos).size} avisos distintos dichos una vez`]; });
  await prueba("tel-54-cada-transaccion-toca-por-su-cuenta", async () => { await limpio(); await avisa("karla"); await avisa("karla"); const a = (await q("select count(*)::int as n from net.http_request_queue"))[0].n; let b = 0;
    await db.transaction(async tx => { for (let i = 0; i < 5; i++) await tx.query("insert into public.notifications (target_role, type, message) values ('karla', 'new_order', 'En una')"); }); b = (await q("select count(*)::int as n from net.http_request_queue"))[0].n - a;
    const ids = await q("select distinct request_id as r from public.telegram_log where usuario is not null"); await entregar();
    return [a === 2 && b === 1 && ids.length === 3 && (await fila()).every(x => x.status === "sent"), `dos transacciones: ${a} llamadas · cinco avisos en una: ${b} · ${(await fila()).length} enviados`]; });
  await prueba("tel-55-si-cambio-de-telefono-va-al-nuevo", async () => { await limpio(); await avisa("karla", "new_order", "Al nuevo"); await q("update public.users set telegram_chat_id = '1000000066' where username = 'karla'"); await entregar(); await q("update public.users set telegram_chat_id = '1000000006' where username = 'karla'");
    return [enviados() === "1000000066", `cambió su chat con un aviso en la fila: salió a ${enviados() === "1000000066" ? "el nuevo" : "EL DE ANTES"}`]; });
  await prueba("tel-56-sin-nada-en-la-fila-no-espera-ni-llama", async () => { await limpio(); await q("select public.telegram_tocar()"); await entregar(); return [J(m.respuestas) === J(['{"estado":"nada"}']) && m.esperas.length === 0 && m.llamadas.length === 0, `${m.respuestas.join()} · ${m.esperas.length} esperas`]; });
  await prueba("tel-57-ajustes-escritos-de-otra-forma", async () => { await limpio(); await ajuste("telegram_solo_campana", "validation"); await ajuste("telegram_solo_a", null); await avisa("secretaria", "validation", "No va"); await avisa("secretaria", "salidas", "Sí va"); await entregar(); const a = m.enviados.map(x => x.texto).join();
    await limpio(); await ajuste("telegram_enabled_globally", "true"); await ajuste("telegram_solo_campana", []); await avisa("secretaria", "validation", "Ahora sí"); await entregar(); return [a === "Sí va" && m.enviados[0]?.texto === "Ahora sí", `un texto en vez de lista, y un nulo en «sólo a»: «${a}» · lista vacía: «${m.enviados[0]?.texto}»`]; });
  await prueba("tel-58-preguntar-no-aparta", async () => { await limpio(); await avisa("karla"); const [{ s }] = await q("select value #>> '{}' as s from public.app_config where key = 'telegram_webhook_secret'"); const [{ r }] = await q("select public.telegram_tomar($1, false) as r", [s]), e1 = await estados();
    const [{ r: r2 }] = await q("select public.telegram_tomar($1) as r", [s]), [{ r: r3 }] = await q("select public.telegram_tomar($1) as r", [s]); return [r.pendientes === 1 && !r.avisos && e1 === "karla:queued" && r2.avisos.length === 1 && r3.avisos.length === 0, `preguntar: ${J(r)}, sigue ${e1} · tomar: ${r2.avisos.length}, y otra vez: ${r3.avisos.length}`]; });
  await prueba("tel-59-de-todo-un-dia-nada-se-pierde-ni-se-repite", async () => { await limpio(); let n = 0, k = 0; const azar = () => (k = (k * 1103515245 + 12345) % 2147483648) / 2147483648, gente = ["admin", "secretaria", "produccion", "preprensa", "german", "karla", "genaro"], puestos = [];   // un día con Telegram y la función fallando a ratos
      m.regla = met => (met === "sendMessage" && azar() < 0.25 ? (azar() < 0.5 ? "corta" : tg(503, "<html>")) : null);
      for (let i = 0; i < 160; i++) { m.funcion = azar() < 0.15 ? 500 : null; const a = gente[Math.floor(azar() * 7)], t = `Día ${++n}.`; if (await avisa(a, "new_order", t)) puestos.push(t); if (azar() < 0.8) await entregar(); await pasan(azar() * 6); if (i % 12 === 11) { await revisar(); await entregar(); } }
      m.funcion = null; m.regla = null; await q("select public.telegram_tocar()"); await entregar(); const f = await q("select status, payload ->> 'message' as t from public.telegram_log where usuario is not null and payload ->> 'type' = 'new_order'"), salidas = m.enviados.flatMap(x => x.texto.match(/Día \d+\./g) || []);
      const cuenta = {}; for (const x of f) cuenta[x.status] = (cuenta[x.status] || 0) + 1; const enviadosDeVerdad = f.filter(x => x.status === "sent").map(x => x.t);
      return [f.length === puestos.length && new Set(salidas).size === salidas.length && J([...salidas].sort()) === J([...enviadosDeVerdad].sort()) && !cuenta.sending && !cuenta.queued && cuenta.sent > puestos.length * 0.9, `${puestos.length} avisos: ${J(cuenta)}; salieron ${salidas.length}, ninguno dos veces, y lo anotado es lo que salió`]; });

  // ── quién puede llamarla ──
  await prueba("tel-18-sin-el-secreto-no-hace-nada", async () => { await limpio(); await avisa("secretaria", "new_order", "Sigue aquí"); const [{ headers }] = await q("delete from net.http_request_queue returning headers"); const v = [];
    for (const [met, h] of [["POST", {}], ["POST", { "X-Webhook-Secret": "el-secreto-de-antes" }], ["POST", { "X-Webhook-Secret": headers["X-Webhook-Secret"].slice(1) }], ["GET", { "X-Webhook-Secret": headers["X-Webhook-Secret"] }]]) v.push((await servir(new Request(DIRECCION, { method: met, headers: h }))).status);
    const antes = [m.tareas.length, m.llamadas.length, await estados()]; const r = await servir(new Request(DIRECCION, { method: "POST", headers, body: J({ chat: "999", texto: "otra cosa", mensaje: "otra cosa" }) })); await acabar();
    return [J(v) === "[401,401,401,405]" && J(antes) === J([0, 0, "secretaria:queued"]) && r.status === 202 && m.enviados.length === 1 && m.enviados[0].texto === "Sigue aquí", `sin secreto, el de antes, uno incompleto y GET: ${v.join(", ")} · con el bueno y otro texto en el cuerpo, sale el de la base: «${m.enviados[0]?.texto}»`]; });
  await prueba("tel-19-las-llaves-de-la-base", async () => { const v = []; for (const [env, buenas] of [[{ SUPABASE_SERVICE_ROLE_KEY: "eyJ-la-vieja" }, ["eyJ-la-vieja"]], [{ SUPABASE_SECRET_KEYS: '{"default":"sb_secret_prueba"}', SUPABASE_SERVICE_ROLE_KEY: "eyJ-la-vieja" }, ["sb_secret_prueba"]],
      [{ SUPABASE_SECRET_KEYS: '{"default":"sb_secret_apagada"}', SUPABASE_SERVICE_ROLE_KEY: "sb_secret_prueba" }, ["sb_secret_prueba"]], [{ SUPABASE_SECRET_KEYS: "no es json", SUPABASE_SERVICE_ROLE_KEY: "sb_secret_prueba" }, ["sb_secret_prueba"]]]) {
      await limpio(); delete m.env.SUPABASE_SERVICE_ROLE_KEY; Object.assign(m.env, env); m.llavesBuenas = buenas; await avisa("karla"); await todo(); v.push([m.enviados.length, [...new Set(m.llaves)].join(" y ")]); }
    return [v.every(x => x[0] === 1) && v[0][1] === "eyJ-la-vieja con Bearer" && v[1][1] === "sb_secret_prueba", J(v)]; });

  // ── lo que contesta Telegram ──
  await prueba("tel-20-si-pide-esperar-espera-y-sale-una-vez", async () => { await limpio(); let n = 0; m.regla = met => (met === "sendMessage" && n++ === 0 ? error(429, "Too Many Requests: retry after 7", { parameters: { retry_after: 7 } }) : null); await avisa("secretaria"); await todo();
    return [m.enviados.length === 1 && m.esperas.includes(7000) && (await estados()) === "secretaria:sent", `esperas ${m.esperas.join(", ")} ms · ${await estados()}`]; });
  await prueba("tel-21-si-pide-esperar-mucho-se-queda-en-la-fila", async () => { await limpio(); m.regla = met => (met === "sendMessage" ? error(429, "Too Many Requests: retry after 300", { parameters: { retry_after: 300 } }) : null); await avisa("secretaria", "new_order", "Uno"); await todo(); const a1 = [await estados(), m.llamadas.length];
    m.regla = null; await pasan(6); await avisa("secretaria", "new_order", "Dos"); await todo();
    return [a1[0] === "secretaria:queued" && a1[1] === 1 && m.enviados.length === 1 && /^2 avisos de PrintFlow\n\nUno\n\nDos$/.test(m.enviados[0].texto) && !m.esperas.some(x => x > 30000), `primero: ${a1.join(", ")} llamada · con el siguiente: ${J(m.enviados[0]?.texto)}`]; });
  await prueba("tel-22-quien-bloqueo-al-bot-no-detiene-a-los-demas", async () => { await limpio(); m.regla = (met, a) => (met === "sendMessage" && a === "gerardo" ? error(403, "Forbidden: bot was blocked by the user") : null);
    for (const a of ["produccion", "preprensa", "karla"]) await avisa(a); await todo(); const antes = m.llamadas.length; await avisa("karla"); await todo(); const f = (await fila())[0];
    return [enviados() === "noemi,karla,karla" && f.status === "failed" && f.porque === "el bot está bloqueado o el chat se borró" && m.llamadas.slice(antes).join() === "sendMessage karla", `salieron: ${enviados()} · Gerardo: ${f.status}, «${f.porque}», y no se le vuelve a intentar`]; });
  await prueba("tel-23-el-chat-que-no-existe-y-el-mensaje-que-no-acepta", async () => { await limpio(); m.regla = (met, a) => (a === "karla" ? error(400, "Bad Request: chat not found") : a === "noemi" ? error(400, "Bad Request: algo nuevo") : a === "german" ? error(403, "Forbidden: user is deactivated") : null);
    for (const a of ["karla", "preprensa", "german"]) await avisa(a); await todo(); const f = await fila();
    return [f.every(x => x.status === "failed") && f[0].porque === "Telegram no encuentra el chat" && f[1].porque === "Telegram no aceptó el mensaje (400)" && f[2].porque === "esa cuenta de Telegram ya no existe", f.map(x => x.usuario + ": " + x.porque).join(" · ")]; });
  for (const [id, que, llave, porque, llamadas] of [["tel-24-la-llave-que-no-sirve", "la llave mala", "7700000001:la-de-antes", "la llave del bot no sirve: hay que ponerla otra vez en Supabase", 1], ["tel-25-sin-la-llave", "sin llave", "", "falta la llave del bot en Supabase", 0]]) await prueba(id, async () => {
    await limpio(); m.env.TELEGRAM_BOT_TOKEN = llave; for (const a of ["secretaria", "produccion", "preprensa", "karla"]) await avisa(a, "new_order", "Para " + a); await todo(); const f = await fila(), n = m.llamadas.length;
    await pasan(20); m.env.TELEGRAM_BOT_TOKEN = " " + LLAVE + "\n"; await avisa("german"); await todo();
    return [n === llamadas && f.every(x => x.status === "queued" && x.porque === porque) && m.enviados.length === 5 && m.enviados[0].texto === "Para secretaria\n(aviso de las 10:00 a.m.)" && (await fila()).every(x => x.status === "sent" && x.porque === null),
      `${que}: ${n} llamada(s) a Telegram y los 4 siguen en la fila («${f[0].porque}») · con la buena: ${m.enviados.length} salen, «${m.enviados[0]?.texto.replace("\n", " ")}»`]; });
  await prueba("tel-26-nada-secreto-se-asoma", async () => { await limpio(); const [{ s }] = await q("select value #>> '{}' as s from public.app_config where key = 'telegram_webhook_secret'"); let n = 0;
    m.regla = (met, a) => (a === "secretaria" ? "corta" : a === "karla" ? error(403, "Forbidden: bot was blocked") : a === "gerardo" && n++ < 1 ? tg(500, "<html>bot" + LLAVE + "</html>") : null);
    for (const a of ["secretaria", "karla", "produccion", "preprensa"]) await avisa(a, "new_order", "TEXTO DEL AVISO"); await todo(); await hora("2027-01-20 11:35"); await revisar();
    const log = J(await q("select status, error_message, payload, chat_id from public.telegram_log where usuario is not null")), afuera = m.respuestas.join(" ") + " " + m.registros.join(" "), campanas = J(await q("select message from public.notifications where type = 'telegram_caido'"));
    const malo = [["la llave", LLAVE], ["el secreto", s], ...CHATS.map(c => ["un chat", c]), ["un texto", "TEXTO DEL AVISO"]].flatMap(([q1, v]) => [[q1 + " en las respuestas o los registros", afuera.includes(v)], [q1 + " en la bitácora", q1 !== "un texto" && log.includes(v)], [q1 + " en la campana", campanas.includes(v)]]).filter(x => x[1]).map(x => x[0]);
    return [malo.length === 0 && m.registros.length > 0 && log.includes("Telegram no contestó"), malo.join("; ") || `con errores que traen la dirección con la llave: ni en ${m.respuestas.length} respuestas, ni en ${m.registros.length} registros, ni en la bitácora, ni en la campana`]; });
  await prueba("tel-27-una-pagina-de-error-no-es-para-siempre", async () => { await limpio(); let n = 0; m.regla = met => (met === "sendMessage" && n++ < 3 ? tg(502, "<html>Bad gateway</html>") : null); await avisa("karla", "new_order", "Uno"); await todo(); const a1 = await estados(); await avisa("karla", "new_order", "Dos"); await todo();
    return [a1 === "karla:queued" && m.enviados.length === 1 && /Uno\n\nDos$/.test(m.enviados[0].texto), `tres veces 502: ${a1} · con el siguiente salen los dos: ${J(m.enviados[0]?.texto)}`]; });

  // ── cuando la base o la función fallan ──
  await prueba("tel-28-si-no-pudo-anotar-no-lo-manda-dos-veces", async () => { await limpio(); m.reglaBase = n => (n === "telegram_anotar" ? tg(503, "{}") : null); await avisa("karla", "new_order", "Sólo una vez"); await todo(); const a1 = await estados(); m.reglaBase = null;
    await avisa("karla", "new_order", "Otro"); await todo(); const juntos = m.enviados.map(x => x.texto); await pasan(15); await revisar(); const f = (await fila())[0];
    return [a1 === "karla:sending" && juntos.filter(t => t.includes("Sólo una vez")).length === 1 && f.status === "failed" && /^no se supo si salió/.test(f.porque), `salió ${juntos.filter(t => t.includes("Sólo una vez")).length} vez · quedó ${a1} y a los 15 minutos: ${f.status}, «${f.porque}»`]; });
  await prueba("tel-30-la-funcion-caida-y-la-revision-de-cada-hora", async () => { await limpio(); m.funcion = 500; await avisa("karla", "new_order", "Placas listas", { orden: "OP-1" }); await todo(); const a1 = await estados(); m.funcion = null; await hora("2027-01-20 10:35"); const r = await revisar(); await entregar();
    return [a1 === "karla:queued" && r.tocada === true && r.vencidos === 0 && m.enviados.length === 1 && m.enviados[0].texto === "Placas listas · P-0914\n(aviso de las 10:00 a.m.)", `${a1}; a las 10:35 ${J(r)} y sale ${J(m.enviados[0]?.texto)}`]; });
  await prueba("tel-31-a-la-hora-ya-no-se-manda-y-dice-por-que", async () => { const v = []; for (const [f, porque] of [[500, "la función que los manda contestó 500"], ["no existe", "la función que los manda no contestó"], [null, "nadie los tomó de la fila"]]) {
      await limpio(); m.funcion = f; await avisa("karla"); if (f === null) await q("delete from net.http_request_queue"); else await entregar(); m.funcion = null; await hora("2027-01-20 11:10"); await avisa("karla", "new_order", "Uno nuevo"); await entregar(); await hora("2027-01-20 11:35"); await revisar(); await entregar();
      const x = (await fila())[0]; v.push([x.status === "expired" && x.porque === porque && !m.enviados.some(e => e.texto.includes("Aviso")) && m.enviados.some(e => e.texto === "Uno nuevo"), x.porque]); }
    return [v.every(x => x[0]), v.map(x => x[1]).join(" · ")]; });
  await prueba("tel-32-si-no-se-puede-ni-tocar-la-campana-si-se-guarda", async () => { await limpio(); await db.exec("alter function net.http_post(text, jsonb, jsonb, jsonb, int) rename to http_post_rota"); const id = await avisa("karla", "new_order", "Con pg_net roto"); const f = (await fila())[0]; await db.exec("alter function net.http_post_rota(text, jsonb, jsonb, jsonb, int) rename to http_post");
    await hora("2027-01-20 10:35"); await revisar(); await entregar();
    return [!!id && (await campana()) === 1 && f?.status === "queued" && f.porque === "la base no pudo llamar a la función que los manda" && m.enviados.length === 1, `campana: ${await campana()} · fila: ${f?.status}, «${f?.porque?.slice(0, 60)}» · la revisión lo saca: ${m.enviados.length}`]; });
  await prueba("tel-33-si-se-rompe-todo-la-campana-si-se-guarda", async () => { await limpio(); await db.exec("alter table public.telegram_log rename to telegram_log_rota"); const a = await avisa("karla"), b = await avisa("admin", "salidas"); await db.exec("alter table public.telegram_log_rota rename to telegram_log");
    await ajuste("telegram_enabled_globally", "quién sabe"); const c = await avisa("karla"); const [{ n }] = await q("select count(*)::int as n from public.telegram_log where status = 'trigger_error'");
    return [!!a && !!b && !!c && (await campana()) === 3 && n === 1, `sin la bitácora y con un ajuste que no se entiende: ${await campana()} avisos en la campana, ${n} error anotado`]; });
  await prueba("tel-34-de-noche-no-suena", async () => { await limpio(); await hora("2027-01-20 18:59"); await avisa("karla", "new_order", "El de las 6:59"); await pasan(1.2); await entregar(); const a1 = m.enviados.length;
    m.funcion = 500; await hora("2027-01-20 18:30"); await avisa("karla", "new_order", "El atorado"); await entregar(); m.funcion = null; await hora("2027-01-20 19:10"); await q("select public.telegram_tocar()"); await entregar(); const a2 = m.enviados.length, fuera = await avisa("karla", "new_order", "De noche");
    await hora("2027-01-20 19:35"); await revisar(); await entregar(); await hora("2027-01-21 09:35"); await revisar(); await entregar();
    return [a1 === 1 && a2 === 1 && !fuera && m.enviados.length === 1 + (await alarmas()).length && !m.enviados.some(x => x.texto === "El atorado"), `el de las 6:59, a las 7:00: ${a1 ? "sale" : "SE PERDIÓ"} · el atorado desde las 6:30, a las 7:10: ${a2 === 1 ? "no suena" : "SUENA"} · al otro día: ${(await fila()).map(x => x.status).join(", ")}`]; });
  await prueba("tel-35-apagado", async () => { await limpio(); await avisa("karla", "new_order", "Antes de apagarlo"); await ajuste("telegram_enabled_globally", false); await avisa("karla"); await entregar(); await hora("2027-01-20 13:35"); await revisar();
    return [m.enviados.length === 0 && (await fila()).length === 1 && (await campana()) === 2 && (await alarmas()).length === 0 && m.respuestas.every(x => x === '{"estado":"apagado"}'), `${m.enviados.length} mensajes, ${await campana()} en la campana, ${(await alarmas()).length} alarmas · la función contesta ${[...new Set(m.respuestas)].join()}`]; });
  await prueba("tel-36-primero-solo-direccion-y-luego-todos", async () => { await limpio({ abierto: false }); for (const a of ["admin", "secretaria", "produccion"]) await avisa(a, "new_order", "En la prueba"); await todo(); const a1 = enviados(), f1 = await estados();
    await ajuste("telegram_solo_a"); for (const a of ["admin", "secretaria", "produccion"]) await avisa(a, "new_order", "Ya abierto"); await todo(); const e2 = m.enviados.slice(1);
    return [a1 === "admin" && f1 === "admin:sent" && e2.map(x => x.a).join() === "admin,secretaria,gerardo" && e2.every(x => x.texto === "Ya abierto"), `sólo Dirección: ${a1} (${f1}) · abierto: ${e2.map(x => x.a + " «" + x.texto + "»").join(", ")}`]; });
  await prueba("tel-37-borrar-la-campana-no-quita-el-mensaje", async () => { await limpio(); await avisa("karla", "new_order", "Lo borraron antes"); await q("delete from public.notifications"); await todo(); return [m.enviados[0]?.texto === "Lo borraron antes", J(m.enviados)]; });

  // ── la alarma: que no vuelva a fallar callado ──
  const GENERAL = (dia, h, p) => `Telegram no está mandando los avisos de PrintFlow a nadie desde el ${dia} a ${h}: ${p}. En la campana sí están.`;
  await prueba("tel-38-si-no-sale-a-nadie-lo-dice-una-vez-al-dia", async () => { await limpio(); m.funcion = "no existe"; for (const a of ["secretaria", "produccion"]) await avisa(a); await entregar(); const pasos = [];
    const paso = async f => { await hora(f); await revisar(); await entregar(); pasos.push((await alarmas()).length); };
    await paso("2027-01-20 10:35"); await paso("2027-01-20 11:35"); const a1 = await alarmas(); await paso("2027-01-20 12:35"); await paso("2027-01-20 18:35"); await avisa("karla"); await paso("2027-01-21 09:35");
    m.funcion = null; await avisa("secretaria"); await entregar(); await avisa("produccion"); await entregar(); await avisa("karla"); await entregar(); await avisa("admin"); await entregar(); await paso("2027-01-21 10:35"); await paso("2027-01-22 09:35"); const [{ v }] = await q("select value as v from public.app_config where key = 'telegram_alarmas'");
    m.funcion = 500; await avisa("secretaria"); await avisa("produccion"); await entregar(); await paso("2027-01-22 11:35"); const otra = (await alarmas()).filter(x => x.includes("22 de enero"));
    return [J(pasos.slice(0, 5)) === "[0,1,1,1,2]" && a1[0] === GENERAL("20 de enero", "las 10:00 a.m.", "la función que los manda no contestó") && pasos[5] === 2 && pasos[6] === 2 && J(v) === "{}" && otra.length === 1 && otra[0] === GENERAL("22 de enero", "las 9:35 a.m.", "la función que los manda contestó 500"),
      `10:35, 11:35, 12:35, 18:35 y al otro día: ${pasos.slice(0, 5).join(", ")} · «${a1[0]}» · arreglado: ${pasos.slice(5, 7).join(", ")} · otra caída: «${otra[0]}»`]; });
  await prueba("tel-39-fuera-de-horario-espera-a-la-manana", async () => { await limpio(); m.funcion = "no existe"; await hora("2027-01-22 18:20"); await avisa("secretaria"); await avisa("karla"); await entregar(); const v = []; for (const f of ["2027-01-22 19:35", "2027-01-23 11:35", "2027-01-25 08:35", "2027-01-25 09:35"]) { await hora(f); await revisar(); v.push((await alarmas()).length); }
    return [J(v) === "[0,0,0,1]" && (await alarmas())[0] === GENERAL("22 de enero", "las 6:20 p.m.", "la función que los manda no contestó"), `viernes 19:35, sábado, lunes 8:35 y 9:35: ${v.join(", ")} · «${(await alarmas())[0]}»`]; });
  await prueba("tel-40-borrar-la-campana-no-la-repite", async () => { await limpio(); m.funcion = "no existe"; await avisa("secretaria"); await avisa("karla"); await entregar(); await hora("2027-01-20 11:35"); await revisar(); const a = (await alarmas()).length; await q("delete from public.notifications"); await hora("2027-01-20 12:35"); await revisar();
    return [a === 1 && (await alarmas()).length === 0, `avisó ${a}; borrada, en la siguiente hora: ${(await alarmas()).length}`]; });
  await prueba("tel-41-si-es-una-persona-lo-dice-de-ella-y-cada-semana", async () => { await limpio(); m.regla = (met, a) => (a === "noemi" ? error(403, "Forbidden: bot was blocked by the user") : null); for (let i = 0; i < 3; i++) { await avisa("preprensa"); await avisa("karla"); await entregar(); await pasan(1); }
    const v = []; for (const f of ["2027-01-20 10:35", "2027-01-20 11:35", "2027-01-21 10:35", "2027-01-26 10:35", "2027-01-27 10:35"]) { await hora(f); await revisar(); await entregar(); v.push((await alarmas()).length); }
    const t = "A Noemí no le están llegando por Telegram los avisos de PrintFlow desde el 20 de enero a las 10:00 a.m.: el bot está bloqueado o el chat se borró. En su campana sí están.", alTelefono = m.enviados.filter(x => x.a === "admin").map(x => x.texto);
    return [J(v) === "[1,1,1,1,2]" && (await alarmas())[0] === t && alTelefono.length === 2 && alTelefono[0] === t, `10:35, 11:35, al otro día, a los 6 y a los 7 días: ${v.join(", ")} · «${(await alarmas())[0]}» · y al teléfono de Marcelo: ${alTelefono.length}`]; });
  await prueba("tel-42-la-tuya", async () => { await limpio({ abierto: false }); m.env.TELEGRAM_BOT_TOKEN = ""; await avisa("admin"); await entregar(); await hora("2027-01-20 11:35"); await revisar(); const a = await alarmas();
    return [a.length === 1 && a[0] === "No te están llegando por Telegram los avisos de PrintFlow desde el 20 de enero a las 10:00 a.m.: falta la llave del bot en Supabase. En la campana sí están.", `«${a[0]}»`]; });
  await prueba("tel-43-sin-falsas-alarmas", async () => { const v = []; // todo bien; un tropiezo que se arregló; uno que falló hace rato pero ya salieron otros; uno solo, de hace poco
    await limpio(); await avisa("karla"); await entregar(); await hora("2027-01-20 11:35"); await revisar(); v.push((await alarmas()).length);
    await limpio(); m.funcion = 500; await avisa("karla"); await entregar(); m.funcion = null; await hora("2027-01-20 10:35"); await revisar(); await entregar(); await hora("2027-01-20 11:35"); await revisar(); v.push((await alarmas()).length);
    await limpio(); m.funcion = 500; await avisa("karla"); await avisa("secretaria"); await entregar(); m.funcion = null; await hora("2027-01-20 11:10"); await q("update public.telegram_log set status = 'expired' where usuario is not null"); await avisa("karla"); await avisa("secretaria"); await entregar(); await hora("2027-01-20 11:35"); await revisar(); v.push((await alarmas()).length);
    await limpio(); m.regla = () => error(403, "Forbidden"); await avisa("karla"); await entregar(); await hora("2027-01-20 10:35"); await revisar(); v.push((await alarmas()).length);
    return [v.every(x => x === 0), `alarmas: ${v.join(", ")}`]; });

  // ── v10.84.220: abierto a todos, y la alarma que ya se arregló se marca leída ──
  const ponerLosDeLa220 = async () => { await ajuste("telegram_solo_campana", AJUSTES_220.telegram_solo_campana); if (AJUSTES_220.telegram_solo_a !== undefined) await ajuste("telegram_solo_a", AJUSTES_220.telegram_solo_a); };
  const sinLeer = () => q("select message from public.notifications where target_role = 'admin' and read is not true order by created_at, message").then(r => r.map(x => x.message));
  await prueba("tel-63-abierto-a-todos-menos-dos-tipos", async () => { await limpio(); await ponerLosDeLa220(); for (const a of ["admin", "secretaria", "produccion", "preprensa", "german", "karla", "genaro"]) for (const t of ["new_order", "validation", "oc_change"]) await avisa(a, t, t + " de " + a); await todo();
    const a = m.enviados.map(x => x.a).sort().join(), raros = m.enviados.filter(x => /validation|oc_change/.test(x.texto)).length;
    return [a === "admin,genaro,gerardo,german,karla,noemi,secretaria" && raros === 0 && (await campana()) === 21, `les llega a: ${a} · «validó» y «cambió de OC» al teléfono: ${raros} · en la campana, los ${await campana()}`]; });
  await prueba("tel-64-lo-que-ya-se-arreglo-se-marca-leido", async () => { await limpio(); m.funcion = "no existe"; for (const a of ["secretaria", "karla"]) await avisa(a); await avisa("admin", "salidas", "Otro aviso sin leer"); await entregar();
    await hora("2027-01-20 11:35"); await revisar(); await entregar(); await hora("2027-01-21 09:35"); await avisa("secretaria"); await avisa("karla"); await entregar(); await revisar(); await entregar(); const antes = (await sinLeer()).filter(x => x.startsWith("Telegram no está")).length;
    m.funcion = null; await hora("2027-01-21 10:10"); const r1 = await revisar(); await entregar(); const durante = (await sinLeer()).length; await hora("2027-01-21 10:35"); const r2 = await revisar(), ya = await sinLeer(), [{ v }] = await q("select value as v from public.app_config where key = 'telegram_alarmas'");
    return [antes === 2 && r1.leidas === 0 && durante === 3 && r2.leidas === 2 && J(ya) === '["Otro aviso sin leer"]' && J(v) === "{}", `dos días caído: ${antes} alarmas sin leer · arreglado, en la revisión en que todavía no sale nada: marca ${r1.leidas} · ya que salió: marca ${r2.leidas}; sin leer queda ${J(ya)}`]; });
  await prueba("tel-65-solo-la-de-quien-ya-recibe", async () => { await limpio(); let malas = ["noemi", "karla"]; m.regla = (met, a) => (malas.includes(a) ? error(403, "Forbidden: bot was blocked by the user") : null); await avisa("admin", "new_order", "Uno bueno"); await entregar();
    for (let i = 0; i < 3; i++) { await pasan(1); await avisa("preprensa"); await avisa("karla"); await avisa("secretaria"); await entregar(); } await hora("2027-01-20 10:35"); await revisar(); await entregar(); const a1 = await sinLeer();
    malas = ["karla"]; await pasan(5); await avisa("preprensa"); await entregar(); await hora("2027-01-20 11:35"); const r = await revisar(), a2 = (await sinLeer()).filter(x => /^A /.test(x));
    return [a1.filter(x => /^A (Noemí|Karla) no le/.test(x)).length === 2 && r.leidas === 1 && a2.length === 1 && a2[0].startsWith("A Karla no le"), `avisó de Noemí y de Karla; Noemí lo desbloqueó: marca ${r.leidas}, sin leer queda «${a2.map(x => x.slice(0, 22)).join("», «")}…»`]; });
  await prueba("tel-66-la-que-sigue-no-se-marca", async () => { await limpio({ abierto: false }); m.env.TELEGRAM_BOT_TOKEN = ""; await avisa("admin"); await entregar(); const v = []; for (const f of ["2027-01-20 11:35", "2027-01-20 12:35", "2027-01-21 09:35", "2027-01-21 19:35"]) { await hora(f); const r = await revisar(); await entregar(); v.push(r.leidas); }
    const n = (await sinLeer()).filter(x => x.startsWith("No te están")).length; m.env.TELEGRAM_BOT_TOKEN = LLAVE; await hora("2027-01-22 09:20"); await avisa("admin"); await entregar(); await hora("2027-01-22 09:35"); const r = await revisar();
    return [J(v) === "[0,0,0,0]" && n === 2 && r.leidas === 2 && (await sinLeer()).filter(x => x.startsWith("No te están")).length === 0, `sin la llave dos días: marca ${v.join(", ")} y hay ${n} sin leer · puesta la llave: marca ${r.leidas}`]; });
  await prueba("tel-67-la-vuelta-atras-de-la-220", async () => { await limpio(); await ponerLosDeLa220(); await db.exec(conReloj(leerLF(ABIERTA_ATRAS))); const c = Object.fromEntries((await q("select key, value from public.app_config")).map(x => [x.key, x.value])), [{ p }] = await q("select prosrc as p from pg_proc where oid = 'public.telegram_revisar()'::regprocedure");
    const igual = p === conReloj(cuerpoDe(MIGRACION, "telegram_revisar")); await avisa("secretaria"); await avisa("admin"); await todo(); await db.exec(aplicable220.replace(/is distinct from '[0-9a-f]{32}'/, "is null"));
    return [c.telegram_solo_a === "admin" && c.telegram_solo_campana === undefined && igual && enviados() === "admin", `sólo a ${c.telegram_solo_a}, sin tipos apartados, la revisión ${igual ? "letra por letra la de la 218" : "DISTINTA"} · les llega a: ${enviados()}`]; });
  await prueba("tel-69-si-la-persona-ya-no-esta", async () => { await limpio(); await ajuste("telegram_alarmas", { "se-fue": "2027-01-19", noemi: "2027-01-19" }); await q("insert into public.notifications (target_role, type, message, by_user) values ('admin', 'telegram_caido', 'A Noemí no le están llegando por Telegram los avisos de PrintFlow desde el 19 de enero a las 10:00 a.m.: x. En su campana sí están.', 'sistema')"); await entregar(); await hora("2027-01-20 11:35"); const r = await revisar(), [{ v }] = await q("select value as v from public.app_config where key = 'telegram_alarmas'");
    return [r.leidas === 1 && J(v) === "{}", `una alarma de un usuario que ya no existe y la de Noemí, que ya no falla: marca ${r.leidas} y las olvida (${J(v)})`]; });

  await prueba("tel-90-un-nombre-dentro-de-otro", async () => { const v = [];   // «Ana» y «Ana Lucía»: se arregla una y la otra sigue, en los dos sentidos
    for (const seArregla of ["karla", "noemi"]) { await limpio(); await q("update public.users set display_name = case username when 'karla' then 'Ana' else 'Ana Lucía' end where username in ('karla', 'noemi')"); let malas = ["karla", "noemi"];
      m.regla = (met, a) => (malas.includes(a) ? error(403, "Forbidden: bot was blocked by the user") : null); for (let i = 0; i < 3; i++) { await avisa("preprensa"); await avisa("karla"); await avisa("secretaria"); await entregar(); await pasan(1); } await hora("2027-01-20 10:35"); await revisar(); await entregar();
      malas = malas.filter(x => x !== seArregla); await pasan(5); await avisa(seArregla === "karla" ? "karla" : "preprensa"); await entregar(); await hora("2027-01-20 11:35"); const r = await revisar(); v.push(r.leidas + " " + (await sinLeer()).filter(x => /^A Ana/.test(x)).map(x => x.slice(0, x.indexOf(" no le"))).join()); }
    await q("update public.users set display_name = case username when 'karla' then 'Karla' else 'Noemí' end where username in ('karla', 'noemi')");
    return [J(v) === '["1 A Ana Lucía","1 A Ana"]', `se arregla Ana: sigue sin leer «${v[0].slice(2)}» · se arregla Ana Lucía: sigue sin leer «${v[1].slice(2)}»`]; });
  await prueba("tel-91-nunca-otro-tipo-ni-la-campana-de-otro", async () => { await limpio(); m.funcion = "no existe"; for (const a of ["secretaria", "karla"]) await avisa(a); await entregar(); await hora("2027-01-20 11:35"); await revisar(); await entregar(); const [al] = await alarmas();
    m.funcion = null; await avisa("admin", "ctp_mantenimiento", al); await avisa("german", "telegram_caido", al); await avisa("secretaria"); await avisa("karla"); await entregar(); await hora("2027-01-20 12:35"); const r = await revisar();
    const quedan = (await q("select target_role || ' ' || type as x from public.notifications where message = $1 and read is not true order by 1", [al])).map(x => x.x);
    return [r.leidas === 1 && J(quedan) === '["admin ctp_mantenimiento","german telegram_caido"]', `con el mismo texto de la alarma, uno del CTP en la campana de Dirección y uno en la de Germán: marca ${r.leidas}; siguen sin leer: ${quedan.join(", ")}`]; });

  // ── lo demás ──
  await prueba("tel-44-quien-puede-correr-cada-cosa", async () => { const p = (await q(SQL_EXECUTE([...PARA_LA_FUNCION, ...SOLO_LA_BASE]))).filter(x => x.si), deMas = p.filter(x => x.r !== "service_role" || SOLO_LA_BASE.includes(x.f)), falta = PARA_LA_FUNCION.filter(f => !p.some(x => x.f === f && x.r === "service_role"));
    const t = await q("select r, p from unnest(array['anon','authenticated']) r, unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p where has_table_privilege(r, 'public.telegram_log', p)"); await limpio();
    await db.transaction(async tx => { await tx.query("set local role authenticated"); await tx.query("insert into public.notifications (target_role, type, message) values ('karla', 'new_order', 'Desde la app')"); }); await todo();
    return [deMas.length === 0 && falta.length === 0 && t.length === 0 && m.enviados[0]?.texto === "Desde la app", `de más: ${deMas.map(x => x.r + " " + x.f).join(", ") || "nadie"} · a service_role le falta: ${falta.join(", ") || "nada"} · la bitácora: ${t.map(x => x.r + " " + x.p).join(", ") || "cerrada"} · una persona de la app deja su aviso y sale`]; });
  await prueba("tel-45-los-ajustes-y-el-secreto-nuevo", async () => { const c = Object.fromEntries((await q("select key, value from public.app_config")).map(x => [x.key, x.value])), s = String(c.telegram_webhook_secret), fuentes = [MIGRACION, VUELTA_ATRAS, LOGICA, path.join(path.dirname(LOGICA), "index.ts")].map(leerLF).join("\n");
    return [c.telegram_webhook_url === DIRECCION && /^[0-9a-f]{64}$/.test(s) && !fuentes.includes(s) && !/\d{8,10}:[A-Za-z0-9_-]{30,}/.test(fuentes), `dirección: ${c.telegram_webhook_url === DIRECCION ? "la de la función" : "OTRA"} · secreto nuevo de ${s.length} letras · ninguna llave en los archivos`]; });
  await prueba("tel-46-el-trabajo-de-cada-hora", async () => { const [j] = await q("select schedule, command, active from cron.job where jobname = 'printflow-telegram-revisar'"); return [j?.schedule === "35 * * * *" && j?.command === "select public.telegram_revisar()" && j?.active, J(j)]; });
  await prueba("tel-47-a-nombre-de-quien-esta-cada-chat", async () => { await limpio({ abierto: false }); const [{ s }] = await q("select value #>> '{}' as s from public.app_config where key = 'telegram_webhook_secret'"); m.regla = (met, a) => (met === "getChat" && a === "karla" ? error(400, "Bad Request: chat not found") : null);
    const pide = async h => { const r = await servir(new Request(DIRECCION, { method: "POST", headers: { "X-Webhook-Secret": h }, body: J({ accion: "quienes" }) })); return [r.status, await r.text()]; }; const [e1, t1] = await pide(s), [e2] = await pide("otro"), r = JSON.parse(t1);
    return [e1 === 200 && e2 === 401 && r.bot === "@SygmaPrintFlowBot" && r.personas.length === 7 && r.personas.find(x => x.en_printflow === "Noemí")?.en_telegram === "De noemi Apellido (@noemi)" && r.personas.find(x => x.en_printflow === "Karla")?.porque === "Telegram no encuentra el chat" && !CHATS.some(c => t1.includes(c)) && !m.llamadas.some(x => x.startsWith("send")),
      `${r.bot}: ${r.personas.map(x => x.en_printflow + " = " + (x.en_telegram || x.porque)).join(" · ")} · sin chats en la respuesta y sin mandar nada`]; });
  await prueba("tel-49-la-vuelta-atras-y-volver-a-aplicarla", async () => { await limpio(); await avisa("karla"); await entregar(); await db.exec(conReloj(vueltaAtras)); const a = await md5Vivo(), [f] = await q("select (select count(*)::int from pg_proc where proname like 'telegram\\_%') as f, (select count(*)::int from cron.job) as j"), id = await avisa("karla"), cola = (await q("select count(*)::int as n from net.http_request_queue"))[0].n;
    await db.exec(aplicable); await db.exec(aplicable220.replace(/is distinct from '[0-9a-f]{32}'/, "is null")); await ajuste("telegram_enabled_globally", true); await avisa("admin", "new_order", "De regreso"); await entregar();
    return [a === MD5_DE_ANTES && f.f === 0 && f.j === 0 && !!id && cola === 0 && m.enviados.at(-1)?.texto === "De regreso", `quitada: el disparador ${a === MD5_DE_ANTES ? "letra por letra" : "DISTINTO"}, ${f.f} funciones, ${f.j} trabajos, la campana guarda y no llama a nadie (${cola}) · puesta otra vez: «${m.enviados.at(-1)?.texto}»`]; });
  await prueba("tel-50-la-campana-y-telegram-a-la-misma-persona", async () => { const app = leerLF(path.join(RAIZ, "src", "App.jsx")); return [app.includes('const notifKey=user==="vendedor"?userLogin:user;'), "la campana de la app es la del rol y, en el vendedor, la de su usuario: si cambia, cambia telegram_personas()"]; });
  await db.close();
}

// ── La parte de la base ──
async function pedirALaBase(query) {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!token) throw new Error("falta SUPABASE_ACCESS_TOKEN en el entorno (el token del CLI de Supabase)");
  const r = await fetch(`https://api.supabase.com/v1/projects/${PROYECTO}/database/query`, { method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: J({ query }), signal: AbortSignal.timeout(60000) });
  return { status: r.status, txt: await r.text() };
}
const sql = async s => { const { status, txt } = await pedirALaBase(s); if (status >= 300) throw new Error(`la API contestó ${status}: ${txt.slice(0, 200)}`); return JSON.parse(txt); };
const cuerpoDe = (archivo, funcion) => { const t = leerLF(archivo), i = t.indexOf("function public." + funcion + "("), a = t.indexOf("$function$", i); return i < 0 || a < 0 ? null : t.slice(a + 10, t.indexOf("$function$", a + 10)); };
async function enLaBase() {
  const funciones = [...[...PARA_LA_FUNCION, ...SOLO_LA_BASE].map(f => /public\.(\w+)/.exec(f)[1]), "trigger_telegram_notify"];
  await prueba("tel-60-lo-instalado-es-lo-del-archivo", async () => { const filas = await sql(`select proname, prosrc from pg_proc where pronamespace = 'public'::regnamespace and proname in (${funciones.map(f => `'${f}'`).join(",")})`);
    const malas = funciones.filter(f => (filas.find(x => x.proname === f)?.prosrc || "").replace(/\r\n/g, "\n") !== cuerpoDe(f === "telegram_revisar" ? ABIERTA : MIGRACION, f));
    return [filas.length === funciones.length && malas.length === 0, malas.length ? `NO es la del archivo: ${malas.join(", ")} (¿sin aplicar?)` : `las ${funciones.length} funciones, como en el archivo`]; });
  await prueba("tel-61-programada-y-nadie-mas-la-corre", async () => { const p = (await sql(SQL_EXECUTE([...PARA_LA_FUNCION, ...SOLO_LA_BASE]))).filter(x => x.si), deMas = p.filter(x => x.r !== "service_role" || SOLO_LA_BASE.includes(x.f));
    const [j] = await sql(`select (select json_build_object('schedule', schedule, 'command', command, 'active', active, 'username', username) from cron.job where jobname = 'printflow-telegram-revisar') as job,
      (select bool_or(has_table_privilege(r, 'public.telegram_log', p)) from unnest(array['anon','authenticated']) r, unnest(array['SELECT','INSERT','UPDATE','DELETE']) p) as toca,
      (select value #>> '{}' from public.app_config where key = 'telegram_webhook_url') as url, (select length(value #>> '{}') from public.app_config where key = 'telegram_webhook_secret') as largo`), g = j.job || {};
    return [deMas.length === 0 && p.length === PARA_LA_FUNCION.length && g.schedule === "35 * * * *" && g.command === "select public.telegram_revisar()" && g.active === true && g.username === "postgres" && j.toca === false && j.url === DIRECCION && j.largo === 64,
      `trabajo ${J(g)} · de más: ${deMas.map(x => x.r + " " + x.f).join(", ") || "nadie"} · la bitácora ${j.toca ? "ABIERTA" : "cerrada"} · la dirección ${j.url === DIRECCION ? "es la de la función" : "NO es la de la función"}, secreto de ${j.largo} letras`]; });
  // la medianoche de México: los 15 últimos que mandó n8n son del 1-oct, de 18:08 a 18:36, y con la medianoche UTC parecían atrasados que salieron (17-dic, al aplicarla)
  await prueba("tel-62-los-atrasados-siguen-sin-salir", async () => { const [v] = await sql(`select (select count(*)::int from public.telegram_log where usuario is null and status in ('queued', 'sending')) as viejos,
      (select count(*)::int from public.telegram_log where usuario is null and status = 'sent' and sent_at >= '2026-10-02 00:00:00-06') as salieron, (select count(*)::int from public.telegram_log where usuario is not null and creado_at is null) as raros`);
    return [v.salieron === 0 && v.raros === 0, `${v.viejos} de antes, en su lugar; ${v.salieron} salieron`]; });
}

// ── El ensayo contra la base viva: las migraciones y sus casos en una transacción que se deshace ──
// Nada de chats, secretos ni direcciones en lo que trae el RAISE: conteos y sí o no. is_business_hours contesta que sí (se deshace): corre a cualquier hora.
const FOTO = `(select json_build_object('avisos', (select count(*) from public.notifications), 'cola', (select count(*) from net.http_request_queue), 'bitacora', (select count(*) from public.telegram_log), 'trabajos', (select count(*) from cron.job),
    'ajustes', (select md5(string_agg(key || value::text, ',' order by key)) from public.app_config), 'disparador', (select md5(prosrc) from pg_proc where oid = 'public.trigger_telegram_notify()'::regprocedure),
    'funciones', (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname like 'telegram\\_%'), 'columnas', (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'telegram_log'),
    'horario', md5(pg_get_functiondef('public.is_business_hours'::regproc))))`;
const sqlDelEnsayo = antes => `set local lock_timeout = '3s'; set local statement_timeout = '20s';\n${antes}
create or replace function public.is_business_hours() returns boolean language sql stable as $bh$ select true $bh$;
do $e$ declare r jsonb := '{}'; s text; v jsonb; o text; i0 bigint; n0 int;
begin
  select value #>> '{}' into s from public.app_config where key = 'telegram_webhook_secret';
  select id into o from public.orders where production_number is not null order by created_at desc limit 1;
  select coalesce(max(id), 0) into i0 from public.telegram_log; select count(*) into n0 from net.http_request_queue;
  -- sólo Dirección
  insert into public.notifications (target_role, order_id, type, message, by_user) values ('admin', o, 'new_order', 'ENSAYO', 'sistema'), ('admin', o, 'validation', 'ENSAYO', 'sistema'), ('secretaria', o, 'new_order', 'ENSAYO', 'sistema');
  r := r || jsonb_build_object('piloto', (select jsonb_agg(coalesce(usuario, '-') || ':' || status order by id) from public.telegram_log where id > i0), 'llamadas', (select count(*) from net.http_request_queue) - n0);
  -- abierta a todos
  delete from public.app_config where key = 'telegram_solo_a'; delete from public.telegram_log where id > i0;
  insert into public.notifications (target_role, order_id, type, message, by_user) select x, o, 'new_order', 'ENSAYO ' || x, 'sistema' from unnest(array['admin','secretaria','produccion','preprensa','german','karla','genaro','vendedor','almacen']) x;
  r := r || jsonb_build_object('abierta', (select jsonb_agg(usuario order by usuario) from public.telegram_log where id > i0 and status = 'queued'));
  r := r || jsonb_build_object('mal_secreto', public.telegram_tomar('otro') ->> 'estado', 'pendientes', public.telegram_tomar(s, false) -> 'pendientes');
  v := public.telegram_tomar(s) -> 'avisos';
  r := r || jsonb_build_object('tomados', jsonb_array_length(v), 'con_chat_y_folio', (select bool_and(coalesce(x ->> 'chat', '') <> '' and coalesce(x ->> 'folio', '') <> '') from jsonb_array_elements(v) x), 'atrasados', (select count(*) from jsonb_array_elements(v) x where x ->> 'mensaje' not like 'ENSAYO%'),
    'otra_vez', jsonb_array_length(public.telegram_tomar(s) -> 'avisos'), 'chats', jsonb_array_length(public.telegram_chats(s) -> 'chats'));
  r := r || jsonb_build_object('anotados', public.telegram_anotar(s, jsonb_build_array(jsonb_build_object('ids', (select jsonb_agg(x -> 'id') from jsonb_array_elements(v) x), 'ok', false, 'otra_vez', true, 'porque', 'Telegram no contestó'))) -> 'anotados');
  -- una hora después, nadie recibió: la revisión lo dice una vez
  update public.telegram_log set creado_at = creado_at - interval '2 hours' where id > i0;
  r := r || jsonb_build_object('revision', public.telegram_revisar() - 'alarmas', 'otra_revision', public.telegram_revisar() -> 'avise_de');
  r := r || jsonb_build_object('alarma', (select jsonb_agg(message) from public.notifications where type = 'telegram_caido' and created_at = now()), 'viejos', (select count(*) from public.telegram_log where usuario is null and status = 'queued'),
    'trabajo', (select jsonb_build_object('s', schedule, 'c', command, 'a', active) from cron.job where jobname = 'printflow-telegram-revisar'), 'service_role_ctp', has_function_privilege('service_role', 'public.ctp_avisar_mantenimiento()', 'EXECUTE'),
    'ms', round(extract(epoch from clock_timestamp() - now()) * 1000));
  raise exception 'ENSAYO %', r;
end $e$;`;
// v10.84.220: ya está la 218 y sólo con Dirección. Abierta a todos, los dos tipos, la alarma que se marca leída, y los permisos que no cambian
const sqlDelEnsayo220 = antes => `set local lock_timeout = '3s'; set local statement_timeout = '20s';\n${antes}
create or replace function public.is_business_hours() returns boolean language sql stable as $bh$ select true $bh$;
do $e$ declare r jsonb := '{}'; o text; i0 bigint; v jsonb;
begin
  select id into o from public.orders where production_number is not null order by created_at desc limit 1; select coalesce(max(id), 0) into i0 from public.telegram_log;
  insert into public.notifications (target_role, order_id, type, message, by_user) select x, o, t, 'ENSAYO ' || t, 'sistema' from unnest(array['admin','secretaria','produccion','preprensa','german','karla','genaro','vendedor','almacen']) x, unnest(array['new_order','validation','oc_change']) t;
  r := r || jsonb_build_object('en_la_fila', (select jsonb_agg(usuario || ':' || (payload ->> 'type') order by usuario) from public.telegram_log where id > i0 and status = 'queued'), 'solo_campana', (select count(*) from public.telegram_log where id > i0 and status = 'skipped'));
  -- nadie recibe en dos horas: la alarma; luego sale a todos: se marca leída, y lo demás sin leer se queda
  update public.telegram_log set creado_at = creado_at - interval '2 hours' where id > i0 and status = 'queued'; v := public.telegram_revisar();
  r := r || jsonb_build_object('caida', v - 'alarmas' - 'tocada', 'alarma_sin_leer', (select count(*) from public.notifications where type = 'telegram_caido' and created_at = now() and read is not true));
  insert into public.notifications (target_role, type, message, by_user) select x, t, (select message from public.notifications where type = 'telegram_caido' and created_at = now() limit 1), 'sistema' from (values ('admin', 'ctp_mantenimiento'), ('german', 'telegram_caido')) v(x, t);
  insert into public.telegram_log (usuario, status, creado_at, sent_at) select distinct usuario, 'sent', now(), now() from public.telegram_log where id > i0 and usuario is not null; v := public.telegram_revisar();
  r := r || jsonb_build_object('arreglada', v - 'tocada', 'alarma_sin_leer_ya', (select count(*) from public.notifications where type = 'telegram_caido' and target_role = 'admin' and created_at = now() and read is not true),
    'ni_se_tocan', (select jsonb_agg(target_role || ' ' || type order by target_role) from public.notifications where message like 'Telegram no está%' and created_at = now() and read is not true), 'lo_demas_sin_leer', (select count(*) from public.notifications where message like 'ENSAYO%' and created_at = now() and read is not true));
  r := r || jsonb_build_object('personas', (select count(*) from public.telegram_personas()), 'chats', (select count(distinct chat) from public.telegram_personas()), 'huella', (select md5(string_agg(usuario || ':' || chat, ',' order by usuario)) from public.telegram_personas()),
    'inactivas', (select count(*) from public.telegram_personas() p join public.users u on u.username = p.usuario where u.active is not true));
  r := r || jsonb_build_object('corre', (select jsonb_agg(x) from unnest(array['anon','authenticated','service_role']) x where has_function_privilege(x, 'public.telegram_revisar()', 'EXECUTE')), 'ajustes', (select jsonb_object_agg(key, value) from public.app_config where key in ('telegram_solo_a', 'telegram_solo_campana')),
    'viejos', (select count(*) from public.telegram_log where usuario is null and status = 'queued'), 'ms', round(extract(epoch from clock_timestamp() - now()) * 1000));
  raise exception 'ENSAYO %', r;
end $e$;`;
async function ensayar220(antes, r, f0, f1) {
  const siete = ["admin", "genaro", "gerardo", "german", "karla", "noemi", "secretaria"];
  ok("tel-80-les-llega-a-los-siete-y-dos-tipos-no", J(r.en_la_fila) === J(siete.map(x => x + ":new_order")) && r.solo_campana === 18, `en la fila: ${J(r.en_la_fila)} · sólo en la campana: ${r.solo_campana} (2 tipos a 9 destinos)`);
  const [g] = await sql("select count(*)::int as n, md5(string_agg(username || ':' || telegram_chat_id, ',' order by username)) as huella from public.users where active and coalesce(telegram_enabled, true) and coalesce(telegram_chat_id, '') <> ''");
  ok("tel-84-los-mismos-siete-chats", r.personas === 7 && r.chats === 7 && g.n === 7 && r.huella === g.huella && r.inactivas === 0, `con la llave fuera: ${r.personas} personas con ${r.chats} chats distintos, ${r.huella === g.huella ? "los mismos que hoy en public.users" : "NO SON los de public.users"}; de cuentas inactivas, ${r.inactivas}`);
  ok("tel-85-ni-el-del-ctp-ni-la-campana-de-otro", J(r.ni_se_tocan) === '["admin ctp_mantenimiento","german telegram_caido"]', `con el texto de la alarma, siguen sin leer: ${J(r.ni_se_tocan)}`);
  ok("tel-81-la-alarma-y-cuando-se-arregla", J(r.caida?.avise_de) === '["todos"]' && r.alarma_sin_leer === 1 && r.arreglada?.leidas === 1 && J(r.arreglada?.alarmas) === "{}" && r.alarma_sin_leer_ya === 0 && r.lo_demas_sin_leer === 27, `caída: ${J(r.caida)}, sin leer ${r.alarma_sin_leer} · arreglada: ${J(r.arreglada)}, sin leer ${r.alarma_sin_leer_ya} · los otros avisos siguen sin leer: ${r.lo_demas_sin_leer} de 27`);
  ok("tel-82-permisos-y-ajustes", !r.corre && J(r.ajustes) === '{"telegram_solo_campana":["validation","oc_change"]}' && r.viejos === f0.viejos, `la corre además del dueño: ${J(r.corre) || "nadie"} · ajustes ${J(r.ajustes)} · los atrasados, ${r.viejos} de ${f0.viejos} · la transacción, ${r.ms} ms`);
  ok("tel-83-no-quedo-nada", J(f0.f) === J(f1.f), `antes ${J(f0.f)} · después ${J(f1.f)}`);
}
async function ensayar(archivos) {
  const la220 = archivos.length === 1 && path.basename(archivos[0]) === path.basename(ABIERTA);
  const antes = archivos.map(leerLF).join("\n");
  if (/^\s*(begin\s*;|commit\b|rollback\b|start\s+transaction\b)/im.test(antes)) return ok("tel-70-el-ensayo-no-confirma", false, "la migración trae su propio begin/commit: se confirmaría en vez de deshacerse; no se corrió");
  const [f0] = await sql(`select ${FOTO} as f, (select count(*)::int from public.telegram_log l where status = 'queued' and to_jsonb(l) ->> 'usuario' is null) as viejos`);
  const { txt } = await pedirALaBase(la220 ? sqlDelEnsayo220(antes) : sqlDelEnsayo(antes));
  const [f1] = await sql(`select ${FOTO} as f`);
  let msg = txt; try { msg = JSON.parse(txt).message || txt; } catch { /* no era JSON */ }
  const i = msg.indexOf("ENSAYO {");
  if (i < 0) return ok("tel-70-el-ensayo-llega-al-final", false, "la migración no llegó a los casos: " + msg.slice(0, 500));
  let c = msg.slice(i + 7); const k = c.indexOf("\n"); if (k >= 0) c = c.slice(0, k);
  if (la220) return ensayar220(antes, JSON.parse(c), f0, f1);
  const r = JSON.parse(c), siete = ["admin", "genaro", "gerardo", "german", "karla", "noemi", "secretaria"];
  ok("tel-70-primero-solo-direccion", J(r.piloto) === J(["admin:queued", "-:skipped"]) && r.llamadas === 1, `${J(r.piloto)}, ${r.llamadas} llamada a la función (encolada y deshecha)`);
  ok("tel-71-abierta-a-los-siete-y-a-nadie-mas", J(r.abierta) === J(siete), J(r.abierta));
  ok("tel-72-la-funcion-toma-una-vez-y-solo-lo-nuevo", r.mal_secreto === "no" && r.pendientes === 7 && r.tomados === 7 && r.con_chat_y_folio === true && r.atrasados === 0 && r.otra_vez === 0 && r.anotados === 7 && r.chats === 7, J({ mal_secreto: r.mal_secreto, pendientes: r.pendientes, tomados: r.tomados, con_chat_y_folio: r.con_chat_y_folio, atrasados: r.atrasados, otra_vez: r.otra_vez, anotados: r.anotados, chats: r.chats }));
  ok("tel-73-la-alarma-una-vez", r.revision?.vencidos === 7 && J(r.revision?.avise_de) === '["todos"]' && J(r.otra_revision) === "[]" && r.alarma?.length === 1 && /^Telegram no está mandando los avisos de PrintFlow a nadie desde el \d{1,2} de [a-z]+ a las? \d{1,2}:\d\d [ap]\.m\.: Telegram no contestó\. En la campana sí están\.$/.test(r.alarma[0]), `${J(r.revision)} · «${r.alarma?.[0]}»`);
  ok("tel-74-los-atrasados-ni-se-tocan", r.viejos === f0.viejos, `${f0.viejos} antes, ${r.viejos} después`);
  ok("tel-75-el-trabajo-y-el-permiso", r.trabajo?.s === "35 * * * *" && r.trabajo?.a === true && r.service_role_ctp === false, `${J(r.trabajo)} · service_role ${r.service_role_ctp ? "TODAVÍA corre" : "ya no corre"} el aviso del CTP · la transacción, ${r.ms} ms`);
  ok("tel-76-no-quedo-nada", J(f0.f) === J(f1.f), `antes ${J(f0.f)} · después ${J(f1.f)}`);
}

// ── Sabotajes: la migración o la función sin un candado, y las pruebas que lo cuidan tienen que caer ──
const SIN = [
  ["base", "tomando también lo que lleva horas", "(l.creado_at > now() - interval '1 hour' and public.is_business_hours())", "public.is_business_hours()", ["tel-31"]],
  ["base", "metiendo los atrasados a la fila", "create index if not exists telegram_log_fila", "update public.telegram_log set usuario = 'secretaria', creado_at = now() where status = 'queued';\ncreate index if not exists telegram_log_fila", ["tel-17"]],
  ["base", "mandando a cualquier hora", "(l.creado_at > now() - interval '1 hour' and public.is_business_hours())", "l.creado_at > now() - interval '1 hour'", ["tel-34"]],
  ["base", "sin la gracia de los 5 minutos", "l.creado_at > now() - interval '5 minutes' or ", "", ["tel-34"]],
  ["base", "sin revisar el secreto", "if coalesce(p_secreto, '') = '' or p_secreto is distinct from public.telegram_ajuste('telegram_webhook_secret') then return jsonb_build_object('estado', 'no'); end if;\n  if not coalesce", "if not coalesce", ["tel-18"]],
  ["base", "tocando la función una vez por aviso", "  if v_llamada is not null then return v_llamada; end if;\n", "", ["tel-53", "tel-54"]],
  ["base", "una sola llamada para siempre", "v_llamada::text, true);", "v_llamada::text, false);", ["tel-54"]],
  ["base", "sin marcar lo tomado", "set status = 'sending', tomado_at", "set status = 'queued', tomado_at", ["tel-15"]],
  ["base", "mandándole también a quien ya no está", "where u.active and coalesce(u.telegram_enabled, true)", "where coalesce(u.telegram_enabled, true)", ["tel-12"]],
  ["base", "sin respetar a quien lo apagó", "where u.active and coalesce(u.telegram_enabled, true) and", "where u.active and", ["tel-12"]],
  ["base", "al vendedor por su rol", "case when u.role = 'vendedor' then u.username else u.role end", "u.role", ["tel-10", "tel-11"]],
  ["base", "todo a Dirección", "(new.target_role = 'admin' and new.type <> all (c_direccion))", "(false)", ["tel-13"]],
  ["base", "sin los tipos sólo de campana", "where key = 'telegram_solo_campana'), false)", "where key = 'telegram_solo_campana'), false) and false", ["tel-14"]],
  ["base", "abierta a todos desde el principio", "and (p_todas or u.username = coalesce(public.telegram_ajuste('telegram_solo_a'), u.username))", "", ["tel-36"]],
  ["base", "sin atrapar la falla de pg_net", "  exception when others then v_detalle := sqlerrm;   -- se queda en la fila: la revisión de cada hora la vuelve a tocar\n", "", ["tel-32"]],
  ["base", "si falla la bitácora, falla la campana", "  exception when others then null;\n  end;\n  return new;", "  end;\n  return new;", ["tel-33"]],
  ["abierta", "repitiendo lo que no se supo", "update public.telegram_log set status = 'failed', error_message = 'no se supo", "update public.telegram_log set status = 'queued', error_message = 'no se supo", ["tel-28"]],
  ["abierta", "sin volver a tocar cada hora", "    begin v_tocada := public.telegram_tocar(); exception when others then v_tocada := null; end;\n", "    null;\n", ["tel-30", "tel-32"]],
  ["abierta", "la alarma a cada rato", "if (v_antes ->> r.clave) is not null and v_hoy - (v_antes ->> r.clave)::date < r.cada then", "if false then", ["tel-38", "tel-40", "tel-41"]],
  ["abierta", "la alarma sin acordarse de lo arreglado", "v_alarmas jsonb := '{}'; v_avisados", "v_alarmas jsonb := coalesce((select value from public.app_config where key = 'telegram_alarmas'), '{}'); v_avisados", ["tel-38"]],
  ["abierta", "diciendo «a nadie» cuando es una persona", "select count(*) >= 2 and not exists (select 1 from bueno where id > (select min(primero) from malo)) as es", "select count(*) >= 1 as es", ["tel-41"]],
  ["abierta", "alarma con el primer tropiezo", "having count(*) >= 3 or min(l.creado_at) < now() - interval '1 hour')", "having true)", ["tel-43"]],
  ["abierta", "contando lo que falló antes del último bueno", "and l.id > coalesce(b.id, 0)", "", ["tel-43"]],
  ["abierta", "con la fecha en UTC", "v_desde := r.desde at time zone 'America/Mexico_City';", "v_desde := r.desde at time zone 'UTC';", ["tel-38", "tel-39"]],
  ["base", "con los permisos que da Supabase", "from public, anon, authenticated, service_role;\ngrant", "from public;\ngrant", ["tel-44"]],
  ["base", "la bitácora abierta", "revoke all on public.telegram_log from anon, authenticated;", "", ["tel-44"]],
  ["base", "con el secreto de antes", "  ('telegram_webhook_secret', to_jsonb(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')), now(), 'v10.84.218'),\n", "", ["tel-45"]],
  ["base", "sin revisar el disparador vivo", "is distinct from 'b0c5362c01f937eba95068a5e41a4c3f'", "is null", ["tel-48"]],
  ["abierta", "sin abrirla a todos", "delete from public.app_config where key = 'telegram_solo_a';\n", "", ["tel-63"]],
  ["abierta", "sin apartar los dos tipos", `'["validation", "oc_change"]'::jsonb`, "'[]'::jsonb", ["tel-63"]],
  ["abierta", "sin marcar leído lo que ya se arregló", "where not v_alarmas ? k loop", "where false loop", ["tel-64", "tel-65", "tel-66"]],
  ["abierta", "marcando también la que sigue", "where not v_alarmas ? k loop", "loop", ["tel-65", "tel-66"]],
  ["abierta", "marcando las de todos al arreglarse una", "\n         and starts_with(message, case r.clave when 'todos' then c_a_nadie when 'admin' then c_a_ti else 'A ' || (select display_name from public.users where username = r.clave limit 1) || c_a_el end);", ";", ["tel-65"]],
  ["abierta", "marcando todo lo de la campana", "and type = 'telegram_caido' and read is not true\n         and starts_with(message, case r.clave when 'todos' then c_a_nadie when 'admin' then c_a_ti else 'A ' || (select display_name from public.users where username = r.clave limit 1) || c_a_el end);", "and read is not true;", ["tel-64"]],
  ["abierta", "sin mirar de qué tipo es", "where target_role = 'admin' and type = 'telegram_caido' and read is not true", "where target_role = 'admin' and read is not true", ["tel-91"]],
  ["abierta", "sin mirar de quién es la campana", "where target_role = 'admin' and type = 'telegram_caido' and read is not true", "where type = 'telegram_caido' and read is not true", ["tel-91"]],
  ["abierta", "con el puro nombre, sin lo que sigue", "where username = r.clave limit 1) || c_a_el end)", "where username = r.clave limit 1) end)", ["tel-90"]],
  ["abierta", "sin revisar la función viva", "is distinct from '5e21c730249ff21ef0e0f347fba2f66b'", "is null", ["tel-68"]],
  ["funcion", "sin esperar a la ráfaga", "await esperar(ESPERA_RAFAGA);", "", ["tel-52"]],
  ["funcion", "sin espaciar los mensajes a un chat", "if (!bot && falta > 0) await esperar(falta);", "", ["tel-51", "tel-53"]],
  ["funcion", "guardando el error de la red tal cual", `catch { return { ok: false, otra_vez: true, porque: "Telegram no contestó" }; }`, `catch (e) { return { ok: false, otra_vez: true, porque: "Telegram no contestó " + e.message }; }`, ["tel-26"]],
  ["funcion", "insistiendo con la llave mala", "if (r.bot) bot = r;", "", ["tel-24"]],
  ["funcion", "esperando lo que pida", "if (ms > ESPERA_MAX || ahora() + ms > fin) return r;", "if (ahora() + ms > fin + 1e9) return r;", ["tel-21"]],
  ["funcion", "repitiendo en la misma llamada lo que quedó en la fila", "if (pasajera) break;", "", ["tel-27"]],
  ["funcion", "un bloqueo como si fuera pasajero", `if (estado === 403) return { ok: false, otra_vez: false`, `if (estado === 403) return { ok: false, otra_vez: true`, ["tel-22"]],
  ["funcion", "la llave nueva como Bearer", `if (llave.startsWith("eyJ")) headers.Authorization`, `headers.Authorization`, ["tel-19"]],
];
const cargar = async (texto, nombre) => { if (texto === null) return import(pathToFileURL(LOGICA).href); const dir = path.join(RAIZ, "tests", "salida"); fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, `telegram-${nombre}.mjs`); fs.writeFileSync(f, texto, "utf8"); try { return await import(pathToFileURL(f).href + "?" + nombre); } finally { fs.unlinkSync(f); } };
async function sabotajes() {
  const buenas = { base: leerLF(MIGRACION), abierta: leerLF(ABIERTA), funcion: leerLF(LOGICA) }, L = await cargar(null); let mal = 0, n = 0;
  for (const [donde, que, antes, despues, deben] of SIN) {
    n++;
    if (buenas[donde].split(antes).length !== 2) { mal++; console.log(`MAL  sabotaje «${que}»: su ancla no está una vez (${buenas[donde].split(antes).length - 1})`); continue; }
    const rotoTexto = buenas[donde].replace(antes, () => despues), guardados = res; res = [];
    try { const LL = donde === "funcion" ? await cargar(rotoTexto, "sabotaje-" + n) : L; await palabras(LL); await local({ migracion: donde === "base" ? rotoTexto : buenas.base, abierta: donde === "abierta" ? rotoTexto : buenas.abierta, L: LL }); } catch (e) { res.push({ ok: false, t: "FALLA tel-00 se cayó todo: " + e.message }); }
    const rojas = res.filter(r => !r.ok).map(r => /tel-\d+/.exec(r.t)?.[0]); res = guardados;
    const faltan = deben.filter(x => !rojas.includes(x)); if (faltan.length) mal++;
    console.log(`${faltan.length ? "MAL " : "ok  "} sabotaje «${que}»: ${faltan.length ? "SIGUEN EN VERDE " + faltan.join(", ") + "; " : ""}caen ${rojas.join(", ") || "ninguna"}`);
  }
  console.log(mal ? `sabotajes: ${mal} de ${n} sin cazar` : `sabotajes: los ${n} candados que se quitan ponen en rojo su prueba`);
  return mal === 0;
}

if (SABOTAJES) process.exitCode = (await sabotajes()) ? 0 : 1;
else {
  if (iEnsayo >= 0) await ensayar(process.argv.slice(iEnsayo + 1).filter(a => !a.startsWith("--")));
  else { const L = await cargar(null); await palabras(L); await local({ L }); if (!process.argv.includes("--local")) await enLaBase(); }
  for (const r of res) console.log(r.t);
  process.exitCode = res.every(r => r.ok) ? 0 : 1;
}
