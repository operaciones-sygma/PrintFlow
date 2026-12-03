// Ensayo local (PGlite) de v10.84.199_entrega_tarde_primera_llegada.sql, encima de la 194 y la 195b: las entregas tarde con la regla del 9.1.3 (la PRIMERA
// llegada a Empaque o a Salidas; la maquila completa, a Recibida de maquila; tarde sólo si ese día, en hora de México, pasó de su fecha), lo ya registrado que
// no se toca, quién la puede llamar y su vuelta atrás. Las órdenes copian la forma de P-0735 y P-0760 (NC-0003 y NC-0007) y los bordes.
// Uso: node docs/migrations/v10.84.199_ensayo_local.mjs → ENSAYO OK o las fallas.   SIN199=1: lo mismo con la función de hoy (la vuelta 1: tiene que fallar).
// (Los topes «set local …_timeout» se quitan: PGlite no los tiene.)
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const ALMACEN = process.env.REPO_ALMACEN || path.resolve(AQUI, "..", "..", "..", "sygma-almacen");   // PGlite viene de ../sygma-almacen/node_modules
const { PGlite } = await import(pathToFileURL(path.join(ALMACEN, "node_modules", "@electric-sql", "pglite", "dist", "index.js")).href);
const leer = f => fs.readFileSync(path.join(AQUI, f), "utf8").replace(/\r\n/g, "\n").replace(/^set local (statement|lock)_timeout.*$/gm, "");
const M194 = leer("v10.84.194_no_conformidades.sql"), M195B = leer("v10.84.195b_permisos_de_mas.sql");
const M199 = leer("v10.84.199_entrega_tarde_primera_llegada.sql"), V199 = leer("v10.84.199_entrega_tarde_primera_llegada_vuelta_atras.sql");
const cuerpo = sql => ((/create or replace function public\.nc_detectar\(\)[\s\S]*?as \$function\$([\s\S]*?)\$function\$;/.exec(sql) || [])[1] || "").trim();
const CUERPO_195B = cuerpo(M195B);
if (!CUERPO_195B) throw new Error("no encuentro nc_detectar en la 195b");
const SIN199 = !!process.env.SIN199;

const ESQUEMA = String.raw`
create role anon; create role authenticated; create role service_role;
create schema auth; create schema cobranza; create schema cron; create schema supabase_migrations;
create table supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
create table public.users (id uuid primary key default gen_random_uuid(), username text unique not null, role text not null, active boolean default true, user_id uuid);
create table cobranza.users (id uuid primary key, username text not null, role text not null, active boolean not null default true);
create function cobranza.is_internal_employee() returns boolean language sql stable security definer set search_path to 'cobranza', 'public', 'pg_temp' as $f$
  SELECT auth.uid() IS NOT NULL AND (EXISTS (SELECT 1 FROM cobranza.users u WHERE u.id = auth.uid() AND u.active) OR EXISTS (SELECT 1 FROM public.users pu WHERE pu.user_id = auth.uid() AND pu.active));
$f$;
create function public.pf_uid_role() returns text language sql stable security definer set search_path to 'public', 'cobranza', 'pg_temp' as $f$
  SELECT COALESCE((SELECT role FROM public.users WHERE user_id = auth.uid() AND active = true LIMIT 1), (SELECT 'vendedor' FROM cobranza.users WHERE id = auth.uid() AND active = true AND role = 'vendedor' LIMIT 1))
$f$;
create function public.pf_uid_username() returns text language sql stable security definer set search_path to 'public', 'cobranza', 'pg_temp' as $f$
  SELECT COALESCE((SELECT username FROM public.users WHERE user_id = auth.uid() AND active = true LIMIT 1), (SELECT username FROM cobranza.users WHERE id = auth.uid() AND active = true LIMIT 1))
$f$;
create function public.indicadores_calcular(p_mes date) returns jsonb language sql as $$ select '{}'::jsonb $$;   -- la 195b le quita el permiso a las sesiones
create table public.orders (id text primary key, production_number text, client text, client_company text, stage text, source text, order_type text, due_date date,
  delivered_at timestamptz, returned_at timestamptz, return_reason text);
create table public.order_timeline (id bigserial primary key, order_id text, action text, created_at timestamptz default now(), to_stage text);
create table cron.job (jobid bigserial, jobname text, schedule text, command text);   -- como el de pg_cron
create function cron.schedule(n text, c text, q text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values (n, c, q) returning jobid $$;
grant usage on schema public, cobranza to authenticated, anon;
insert into public.users (username, role, user_id) values ('preprensa', 'preprensa', '00000000-0000-4000-8000-000000000001'), ('admin', 'admin', '00000000-0000-4000-8000-000000000002'),
  ('bodega', 'almacen', '00000000-0000-4000-8000-000000000004');
`;
// una orden entregada y su bitácora: [hora, etapa]
const orden = (id, x) => ({ id, pn: id.replace("OP-", "P-"), cliente: "CLIENTE " + id, stage: "delivered", source: null, tipo: "interna", due: "2026-11-12", entregada: "2026-11-15 12:00-06", pasos: [], ...x });
// (las bitácoras de P-0735 y P-0760, leídas de producción el 3-dic a las 15:54: Empaque 11-nov 12:25, Salidas 13-nov 15:11, entregada 13-nov 16:47, su día el 12; y
//  Empaque 20-nov 18:34, sin Salidas, entregada 24-nov 10:05, su día el 20)
const ORDENES_DE_ANTES = [orden("OP-Z", { pasos: [["2026-11-11 12:25-06", "packaging"], ["2026-11-13 15:11-06", "salidas"]], entregada: "2026-11-13 16:47-06" })];   // como P-0735, ya registrada (NC-0003)
const ORDENES = [
  orden("OP-A", { pasos: [["2026-11-11 12:25-06", "packaging"], ["2026-11-13 15:11-06", "salidas"]], entregada: "2026-11-13 16:47-06" }),            // como P-0735: a tiempo
  orden("OP-B", { due: "2026-11-20", pasos: [["2026-11-20 18:34-06", "packaging"]], entregada: "2026-11-24 10:05-06" }),                              // como P-0760: a tiempo
  orden("OP-C", { tipo: "maquila", stage: "maq_delivered", due: "2026-11-10", pasos: [["2026-11-10 09:00-06", "maq_received"]], entregada: "2026-11-13 12:00-06" }),   // maquila recibida su día
  orden("OP-C2", { tipo: "maquila", stage: "maq_delivered", due: "2026-11-10", pasos: [["2026-11-11 09:00-06", "maq_received"]], entregada: "2026-11-13 12:00-06" }),  // maquila recibida tarde
  orden("OP-D", { pasos: [["2026-11-13 10:00-06", "packaging"], ["2026-11-14 10:00-06", "salidas"]] }),                                               // Empaque tarde
  orden("OP-E", { pasos: [["2026-11-10 10:00-06", "salidas"], ["2026-11-10 15:00-06", "in_production"], ["2026-11-14 10:00-06", "salidas"]] }),       // la primera a tiempo, la última no
  orden("OP-F", {}),                                                                                                                                 // sin bitácora: tarde
  orden("OP-G1", { pasos: [["2026-11-12 23:30-06", "packaging"], ["2026-11-13 12:00-06", "salidas"]] }),                                              // Empaque a las 23:30 de su día
  orden("OP-G2", { pasos: [["2026-11-13 00:30-06", "packaging"], ["2026-11-13 12:00-06", "salidas"]] }),                                              // y a las 00:30 del siguiente
  orden("OP-H", { pasos: [["2026-11-16 09:00-06", "packaging"]] }),                                                                                  // sólo después de entregarse
  orden("OP-I", { source: "stock", due: "2026-11-01", entregada: "2026-11-12 12:00-06" }),                                                            // venta de inventario: no
  orden("OP-J", { due: "2026-11-20", pasos: [["2026-11-18 10:00-06", "packaging"], ["2026-11-19 10:00-06", "salidas"]], entregada: "2026-11-19 12:00-06" }),   // a tiempo de todos modos
  orden("OP-K", { due: null }),                                                                                                                      // sin fecha: no
  orden("OP-L", { tipo: "maquila", stage: "maq_delivered", pasos: [["2026-11-12 09:00-06", "maq_received"], ["2026-11-14 09:00-06", "salidas"]] }),   // recibida su día y luego Salidas
  orden("OP-M", { entregada: "2026-11-12 23:30-06" }),                                                                                               // entregada a las 23:30 de su día, sin bitácora
  orden("OP-N", { stage: "salidas", entregada: null, pasos: [["2026-11-14 10:00-06", "salidas"]] }),                                                 // tarde pero sin entregar: todavía no
  orden("OP-O", { due: "2026-10-20", entregada: "2026-10-31 12:00-06" }),                                                                            // antes del 1-nov: no
];
const TARDE = ["tarde:OP-C2", "tarde:OP-D", "tarde:OP-F", "tarde:OP-G2", "tarde:OP-H"];

const db = new PGlite();
const fallas = [];
const ok = (n, c, x = "") => { if (!c) fallas.push(n); console.log((c ? "PASA  " : "FALLA ") + n + (x ? "  · " + x : "")); };
const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const intenta = async f => { try { await f(); return null; } catch (e) { return e.message; } };
const como = async (uid, fn) => { await db.exec("begin"); await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid })]); await db.exec("set local role authenticated");
  try { return await fn(); } finally { await db.exec("rollback"); } };
const meter = async lista => { for (const o of lista) {
  await db.query("insert into public.orders (id, production_number, client, client_company, stage, source, order_type, due_date, delivered_at) values ($1, $2, $3, $3, $4, $5, $6, $7, $8)",
    [o.id, o.pn, o.cliente, o.stage, o.source, o.tipo, o.due, o.entregada]);
  for (const [cuando, etapa] of o.pasos) await db.query("insert into public.order_timeline (order_id, action, created_at, to_stage) values ($1, $2, $3, $4)", [o.id, "→ " + etapa, cuando, etapa]);
} };
const NOEMI = "00000000-0000-4000-8000-000000000001", BODEGA = "00000000-0000-4000-8000-000000000004";

await db.exec(ESQUEMA);
await db.exec(M194);
await db.exec(M195B);
// lo de antes: como en producción, la de la forma de P-0735 ya quedó registrada con la regla vieja
await meter(ORDENES_DE_ANTES);
await q("select public.nc_detectar()");
// (aquí las migraciones corren en el mismo segundo y su versión es la hora: se renombran las de antes para que la siguiente pueda registrarse)
const liberarVersiones = () => db.exec("update supabase_migrations.schema_migrations set version = 'ya-' || name where version not like 'ya-%'");
await liberarVersiones();
const deAntes = (await q("select folio, clave, es_no_conformidad, historial from public.no_conformidades"))[0];
ok("e-00 con la regla de hoy, la forma de P-0735 sale tarde (así nació NC-0003)", deAntes?.clave === "tarde:OP-Z", JSON.stringify(deAntes));
if (!SIN199) await db.exec(M199);
await meter(ORDENES);
const n = (await q("select public.nc_detectar() n"))[0].n;
const nuevas = (await q("select clave, que_paso from public.no_conformidades where clave <> 'tarde:OP-Z' order by clave"));
const claves = nuevas.map(r => r.clave);
ok("e-01 sólo es tarde lo que llegó a Empaque, Salidas o Recibida DESPUÉS de su día (o sin registro)", claves.join() === TARDE.join() && n === TARDE.length,
  `detectó ${claves.join(", ")} (debe: ${TARDE.join(", ")}; ni P-0735 ni P-0760, ni la que llegó primero a tiempo y regresó, ni la maquila recibida su día)`);
const dice = c => nuevas.find(r => r.clave === c)?.que_paso || "";
ok("e-02 dice la primera llegada y la entrega", /P-D se entregó tarde: su día era el 12-11-2026, quedó lista el 13-11-2026 y se entregó el 15-11-2026/.test(dice("tarde:OP-D"))
  && /quedó lista el \(sin registro\)/.test(dice("tarde:OP-F")) && /quedó lista el \(sin registro\)/.test(dice("tarde:OP-H")) && /quedó lista el 11-11-2026/.test(dice("tarde:OP-C2")),
  JSON.stringify([dice("tarde:OP-D"), dice("tarde:OP-F"), dice("tarde:OP-H"), dice("tarde:OP-C2")]));
const z = (await q("select folio, clave, es_no_conformidad, historial from public.no_conformidades where clave = 'tarde:OP-Z'"))[0];
ok("e-03 lo ya registrado no se toca (NC-0003 se marca «no era» aparte, con su porqué)", JSON.stringify(z) === JSON.stringify(deAntes), JSON.stringify(z));
ok("e-04 otra vez no repite ni gasta folio", (await q("select public.nc_detectar() n"))[0].n === 0
  && (await q("select (select n from public.no_conformidades_contador) c, (select count(*)::int from public.no_conformidades) r"))[0].c === TARDE.length + 1);
// quién la llama (lo de la 195b se queda)
ok("e-05 anon no la puede llamar", has(await q("select has_function_privilege('anon', 'public.nc_detectar()', 'execute') x"), false));
ok("e-06 la bodega (Almacén) no: 42501", /sólo los de PrintFlow/.test(await como(BODEGA, () => intenta(() => db.query("select public.nc_detectar()"))) || ""));
ok("e-07 Noemí sí (la app, al abrir la lista)", (await como(NOEMI, () => intenta(() => db.query("select public.nc_detectar()")))) === null);
function has(rows, v) { return rows[0]?.x === v; }
ok("e-08 registrada como v10_84_199_entrega_tarde_primera_llegada", (await q("select count(*)::int n from supabase_migrations.schema_migrations where name = 'v10_84_199_entrega_tarde_primera_llegada'"))[0].n === 1);

// la vuelta atrás: la función de la 195b tal cual, y con ella la forma de P-0735 vuelve a salir tarde
await liberarVersiones();
await db.exec(V199);
ok("e-09 la vuelta atrás queda registrada", (await q("select count(*)::int n from supabase_migrations.schema_migrations where name = 'v10_84_199_entrega_tarde_primera_llegada_vuelta_atras'"))[0].n === 1);
const viva = ((await q("select prosrc from pg_proc where oid = 'public.nc_detectar()'::regprocedure"))[0]?.prosrc || "").trim();
ok("e-10 la vuelta atrás deja la función de la 195b, letra por letra", viva === CUERPO_195B, viva === CUERPO_195B ? "" : "distinta");
await meter([orden("OP-Y", { pasos: [["2026-11-11 12:25-06", "packaging"], ["2026-11-13 15:11-06", "salidas"]], entregada: "2026-11-13 16:47-06" })]);
await q("select public.nc_detectar()");
ok("e-11 y con ella la forma de P-0735 vuelve a ser tarde", (await q("select count(*)::int n from public.no_conformidades where clave = 'tarde:OP-Y'"))[0].n === 1);
ok("e-12 la vuelta atrás conserva los permisos", has(await q("select has_function_privilege('anon', 'public.nc_detectar()', 'execute') x"), false)
  && has(await q("select has_function_privilege('authenticated', 'public.nc_detectar()', 'execute') x"), true));
console.log(fallas.length ? `ENSAYO CON ${fallas.length} FALLAS${SIN199 ? " (SIN199: la función de hoy)" : ""}` : "ENSAYO OK");
console.log("TERMINO-ENSAYO");
