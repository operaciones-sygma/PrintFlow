// Tanda «aviso-ctp» (v10.84.217): PrintFlow avisa solo cuando el CTP llega a 300 m² de placa desde su último mantenimiento. Marcelo, 16-dic, en Central:
// «sí, que PrintFlow nos avise al llegar a 300 m²» (él y Germán). Lo que no puede pasar: que avise dos veces del mismo ciclo, que se pierda (fuera de
// horario, si se anula un mantenimiento, si las placas entran tarde), que cuente distinto que la tarjeta «Mantenimiento CTP», o que lo pueda correr
// cualquiera. Y el ciclo de hoy (desde el 25-ago, más de 480 m²) no avisa: la visita ya se agenda para enero.
//
// Dos partes:
//   · local: la migración REAL (docs/migrations/v10.84.217_aviso_a_los_300_m2.sql) en un Postgres de verdad (PGlite, el de Almacén), con lo que usa tal
//     cual está en la base: is_business_hours y los festivos (la v10.84.189, con un reloj de prueba en vez de NOW()), v_ctp_placas (la v10.84.216) y el
//     disparador que descarta los avisos fuera de horario (copiado de la base el 16-dic: la parte de la base revisa que siga igual). cron, de mentira.
//   · la base (sólo lectura, con SUPABASE_ACCESS_TOKEN; sin él, FALLA): lo instalado es lo del archivo, el trabajo está programado y activo, nadie más
//     puede correr la función, y su cuenta es la de la tarjeta.
// Uso: node tests/romper/aviso-ctp.mjs                                    (lo corre scripts/probar.mjs)
//      node tests/romper/aviso-ctp.mjs --sabotajes   le quita a la migración un candado a la vez (local) y revisa que su prueba se ponga roja
//      node tests/romper/aviso-ctp.mjs --ensayar docs/migrations/<archivo>.sql   esa migración y sus casos contra la base viva, en una transacción que
//        termina en RAISE: se deshace todo (Telegram va por pg_net, que encola en la transacción: no sale nada)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PROYECTO = "uvhardaeooaxjrrgdjwa";
const MIGRACION = path.join(RAIZ, "docs", "migrations", "v10.84.217_aviso_a_los_300_m2.sql");
const VUELTA_ATRAS = path.join(RAIZ, "docs", "migrations", "v10.84.217_aviso_a_los_300_m2_vuelta_atras.sql");
const iEnsayo = process.argv.indexOf("--ensayar"), SABOTAJES = process.argv.includes("--sabotajes");
const leerLF = f => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
let res = [];
const ok = (n, c, x = "") => { res.push({ ok: !!c, t: (c ? "PASA  " : "FALLA ") + n + (x ? "  · " + x : "") }); };
const prueba = async (n, fn) => { try { const [c, x] = await fn(); ok(n, c, x); } catch (e) { ok(n, false, "se cayó: " + String(e.message).split("\n")[0]); } };

// El disparador de public.notifications que descarta los avisos fuera de horario, como está en la base (16-dic, 21:09). La parte de la base compara.
const SILENCIO = `
BEGIN
  IF NOT public.is_business_hours() THEN
    RETURN NULL;  -- aborta INSERT silenciosamente
  END IF;
  RETURN NEW;
END;
`;
const TEXTO = dia => `El CTP llegó a 300 m² de placa desde el mantenimiento del ${dia}. Toca llamar a Scan Pro para la visita de la póliza.`;
const MX = f => f.replace(" ", "T") + "-06:00";   // hora de México, sin horario de verano desde 2022

// ── La parte local ──
async function local(migracion = leerLF(MIGRACION)) {
  const pgl = path.join(RAIZ, "..", "sygma-almacen", "node_modules", "@electric-sql", "pglite", "dist", "index.js");
  if (!fs.existsSync(pgl)) return ok("avi-00-sin-pglite", true, "no se corrió lo local: esta copia no tiene ../sygma-almacen con PGlite");
  const { PGlite } = await import(pathToFileURL(pgl).href);
  const db = new PGlite();
  const q = async (s, p) => (await db.query(s, p)).rows;
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema almacen; create schema cron;
    create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean not null default true);
    create function cron.schedule(n text, c text, q text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values (n, c, q)
      on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
    create function cron.unschedule(n text) returns boolean language sql as $$ delete from cron.job where jobname = n returning true $$;
    create table public.notifications (id uuid primary key default gen_random_uuid(), target_role text not null, order_id text, type text not null, message text not null,
      reason text, by_user text, read boolean default false, created_at timestamptz default now(), by_uid uuid);
    create table public.ctp_maintenance (id uuid primary key default gen_random_uuid(), performed_at timestamptz not null, notes text, registered_by text,
      registered_by_uid uuid, voided_at timestamptz, voided_by text, created_at timestamptz not null default now());
    create table almacen.ctp_placas (id bigint generated always as identity primary key, hostname text not null default 'DELL', job_raw text, folio text, separacion text,
      expuesta_at timestamptz, estado text, linea_hash text not null default gen_random_uuid()::text, recibido_at timestamptz not null default now(), tamano text,
      m2 numeric, cliente text, jid text);
    create table public.reloj_de_la_prueba (ahora timestamptz not null); insert into public.reloj_de_la_prueba values (now());
    create function public.reloj() returns timestamptz language sql stable as $$ select ahora from public.reloj_de_la_prueba $$;`);
  // lo de la base, tal cual: la 189 (con el reloj de la prueba) y la 216
  await db.exec(leerLF(path.join(RAIZ, "docs", "migrations", "v10.84.189_avisos_respetan_festivos.sql")).replace(/NOW\(\) AT TIME ZONE/g, "public.reloj() AT TIME ZONE"));
  await db.exec(`create function public.skip_silent_window_notifications() returns trigger language plpgsql as $f$${SILENCIO}$f$;
    create trigger trg_skip_silent_window before insert on public.notifications for each row execute function public.skip_silent_window_notifications();`);
  await db.exec(leerLF(path.join(RAIZ, "docs", "migrations", "v10.84.216_cada_exposicion_es_placa.sql")));
  const vueltaAtras = leerLF(VUELTA_ATRAS);

  const reloj = f => q("update public.reloj_de_la_prueba set ahora = $1::timestamptz", [MX(f)]);
  const mant = async f => (await q("insert into public.ctp_maintenance (performed_at, registered_by) values ($1::timestamptz, 'german') returning id", [MX(f)]))[0].id;
  const anular = id => q("update public.ctp_maintenance set voided_at = now(), voided_by = 'admin' where id = $1", [id]);
  const placa = (f, m2, estado = "done") => q("insert into almacen.ctp_placas (expuesta_at, m2, estado, tamano) values ($1::timestamptz, $2, $3, 'grande')", [MX(f), m2, estado]);
  const corre = async () => (await q("select public.ctp_avisar_mantenimiento() as r"))[0].r;
  const avisos = () => q("select target_role, order_id, type, message, by_user from public.notifications order by target_role");
  const registro = () => q("select maintenance_id, tipo, m2::float as m2 from public.ctp_avisos_mantenimiento");
  const limpio = () => db.exec("delete from public.ctp_avisos_mantenimiento; delete from public.notifications; delete from public.ctp_maintenance; delete from almacen.ctp_placas;");
  const enHora = "2027-01-20 10:25";   // un miércoles, en horario
  const dice = r => JSON.stringify(r);

  // la base como hoy: el ciclo del 25-ago con más de 480 m²; luego, la migración
  await mant("2026-08-25 09:30"); await placa("2026-08-01 12:00", 999); await placa("2026-10-01 12:00", 200.4); await placa("2026-12-15 12:00", 285);
  await db.exec(migracion);
  await reloj(enHora);
  await prueba("avi-01-el-ciclo-de-hoy-no-avisa", async () => { const r = await corre(), a = await avisos(), g = await registro();
    return [a.length === 0 && g.length === 1 && g[0].tipo === "sin_aviso" && Math.abs(g[0].m2 - 485.4) < 0.001 && /se decidió no avisar/.test(r.porque), `${a.length} avisos · ${dice(r)} · registro ${dice(g)}`]; });
  await prueba("avi-02-el-primero-es-el-de-la-visita-de-enero", async () => { const m = await mant("2027-01-15 11:00"); await placa("2027-01-18 12:00", 250); const r1 = await corre();
    await placa("2027-01-19 12:00", 60); const r2 = await corre(), a = await avisos();
    return [r1.hizo === "nada" && r2.hizo === "aviso" && a.length === 2 && a.every(x => x.message === TEXTO("15 de enero")), `a los 250: ${dice(r1)} · a los 310: ${dice(r2)} · ${a.map(x => x.target_role).join(" y ")}`]; });

  await prueba("avi-03-justo-300-avisa-y-299-99-no", async () => { await limpio(); await mant("2027-01-15 11:00"); await placa("2027-01-18 12:00", 299.99); const r1 = await corre();
    await placa("2027-01-18 13:00", 0.01); const r2 = await corre(), a = await avisos(), g = await registro();
    return [r1.hizo === "nada" && /todavía no llega/.test(r1.porque) && r2.hizo === "aviso" && a.length === 2 && g.length === 1 && g[0].tipo === "aviso" && g[0].m2 === 300,
      `299.99: ${dice(r1)} · 300: ${dice(r2)} · registro ${dice(g)}`]; });
  await prueba("avi-04-a-los-dos-y-con-su-texto", async () => { const a = await avisos();
    return [a.map(x => x.target_role).join(",") === "admin,german" && a.every(x => x.message === TEXTO("15 de enero") && x.order_id === null && x.by_user === "sistema" && x.type === "ctp_mantenimiento"), dice(a)]; });
  await prueba("avi-05-otra-corrida-no-repite", async () => { await placa("2027-01-19 12:00", 80); const r = [await corre(), await corre()], a = await avisos();
    return [a.length === 2 && r.every(x => x.hizo === "nada" && /ya se avisó/.test(x.porque)), `${a.length} avisos después de dos corridas más con 380 m²: ${dice(r)}`]; });

  // fuera de horario el aviso no se guardaría: espera y no lo da por hecho
  for (const [id, cuando, luego, que] of [["avi-06-viernes-19-16-espera-al-lunes", "2027-01-22 19:25", "2027-01-25 09:25", "el viernes a las 19:25"],
    ["avi-07-en-festivo-espera-al-dia-habil", "2027-02-01 11:25", "2027-02-02 09:25", "el lunes festivo (1-feb) a las 11:25"],
    ["avi-08-antes-de-las-nueve-espera", "2027-01-20 08:25", "2027-01-20 09:25", "a las 8:25"]]) await prueba(id, async () => {
    await limpio(); await mant("2027-01-15 11:00"); await placa("2027-01-18 12:00", 310); await reloj(cuando); const r1 = await corre(), a1 = await avisos(), g1 = await registro();
    await reloj(luego); const r2 = await corre(), a2 = await avisos(); await reloj(enHora);
    return [r1.hizo === "nada" && /fuera de horario/.test(r1.porque) && a1.length === 0 && g1.length === 0 && r2.hizo === "aviso" && a2.length === 2,
      `${que}: ${dice(r1)}, ${a1.length} avisos, ${g1.length} dados por hechos · después, en horario: ${a2.length} avisos`]; });
  // (Central, 16-dic) el mantenimiento registrado en fin de semana y los 300 m² un viernes en la noche: el aviso sale el lunes a la primera corrida en horario
  await prueba("avi-23-registrado-en-sabado-y-los-300-en-viernes-en-la-noche", async () => { await limpio(); await mant("2027-01-16 20:00"); await placa("2027-01-22 18:50", 310);
    const pasos = []; for (const c of ["2027-01-22 19:25", "2027-01-23 10:25", "2027-01-24 12:25", "2027-01-25 08:25"]) { await reloj(c); pasos.push([c.slice(8), (await corre()).hizo, (await avisos()).length]); }
    await reloj("2027-01-25 09:25"); const r = await corre(), a = await avisos(); await reloj(enHora);
    return [pasos.every(x => x[1] === "nada" && x[2] === 0) && r.hizo === "aviso" && a.length === 2 && a.every(x => x.message === TEXTO("16 de enero")), `${pasos.map(x => x.join(" ")).join(" · ")} · lunes 9:25: ${dice(r)}`]; });
  await prueba("avi-09-si-la-base-descarta-uno-no-se-da-por-hecho", async () => { await limpio(); await mant("2027-01-15 11:00"); await placa("2027-01-18 12:00", 310);
    await db.exec("create or replace function public.skip_silent_window_notifications() returns trigger language plpgsql as $f$ begin if new.target_role = 'german' then return null; end if; return new; end $f$;");
    let tronó = ""; try { await corre(); } catch (e) { tronó = e.message; }
    const a1 = await avisos(), g1 = await registro();
    await db.exec(`create or replace function public.skip_silent_window_notifications() returns trigger language plpgsql as $f$${SILENCIO}$f$;`);
    const r2 = await corre(), a2 = await avisos();
    return [/no se guardó completo \(1 de 2\)/.test(tronó) && a1.length === 0 && g1.length === 0 && r2.hizo === "aviso" && a2.length === 2, `el de Germán descartado: «${tronó.split("\n")[0]}», ${a1.length} guardados, ${g1.length} dados por hechos · la siguiente corrida: ${a2.length} avisos`]; });

  // anular y corregir: ni se repite ni se pierde
  await prueba("avi-10-anular-el-nuevo-vuelve-el-avisado-y-no-repite", async () => { await limpio(); const a1 = await mant("2026-08-25 09:30"); await placa("2026-10-01 12:00", 310); await corre();
    const b = await mant("2027-01-15 11:00"); await placa("2027-01-18 12:00", 20); await anular(b); const r = await corre(), a = await avisos();
    return [a.length === 2 && /ya se avisó/.test(r.porque), `${a.length} avisos; con el del 15-ene anulado, vuelve el del 25-ago: ${dice(r)}`]; });
  await prueba("avi-11-anular-el-avisado-no-repite-con-el-anterior", async () => { await limpio(); await mant("2026-08-01 09:30"); await placa("2026-08-20 12:00", 250); const b = await mant("2026-09-01 09:30");
    await placa("2026-10-10 12:00", 310); await corre(); const a1 = await avisos(); await anular(b); const r = await corre(), a2 = await avisos();
    return [a1.length === 2 && a1[0].message === TEXTO("1 de septiembre") && a2.length === 2 && /ya se avisó/.test(r.porque), `avisado el del 1-sep; anulado, vuelve el del 1-ago con 560 m²: ${dice(r)}, ${a2.length} avisos`]; });
  await prueba("avi-12-anular-uno-sin-aviso-no-lo-pierde", async () => { await limpio(); await mant("2026-08-01 09:30"); await placa("2026-08-20 12:00", 280); const b = await mant("2026-09-01 09:30");
    await placa("2026-09-10 12:00", 40); const r1 = await corre(); await anular(b); const r2 = await corre(), a = await avisos();
    return [r1.hizo === "nada" && r2.hizo === "aviso" && a.length === 2 && a[0].message === TEXTO("1 de agosto"), `con el del 1-sep (por error) lleva 40 m²: ${dice(r1)} · anulado, el del 1-ago ya lleva 320: ${dice(r2)} · «${a[0]?.message || "sin aviso"}»`]; });
  await prueba("avi-13-corregir-la-fecha-no-repite", async () => { await limpio(); const a1 = await mant("2027-01-15 11:00"); await placa("2027-01-18 12:00", 310); await corre(); await anular(a1);
    await mant("2027-01-17 11:00"); await placa("2027-01-19 12:00", 50); const r = await corre(), a = await avisos();
    return [a.length === 2 && /ya se avisó/.test(r.porque), `anulado el del 15-ene (avisado) y registrado otra vez el 17-ene: ${dice(r)}, ${a.length} avisos`]; });
  await prueba("avi-14-otro-mantenimiento-26-dias-despues-es-otro-ciclo", async () => { await limpio(); const a1 = await mant("2027-01-15 11:00"); await placa("2027-01-18 12:00", 310); await corre(); await anular(a1);
    await mant("2027-02-10 11:00"); await placa("2027-02-12 12:00", 305); const r = await corre(), a = await avisos();
    return [r.hizo === "aviso" && a.length === 4 && a.filter(x => x.message === TEXTO("10 de febrero")).length === 2, `${dice(r)} · ${a.length} avisos`]; });
  await prueba("avi-15-registrado-tarde-no-se-pierde", async () => { await limpio(); await mant("2027-01-15 11:00"); await placa("2027-01-18 12:00", 280); await placa("2027-03-08 12:00", 25); await corre();
    await mant("2027-03-05 11:00"); const r1 = await corre(); await placa("2027-04-20 12:00", 280); const r2 = await corre(), a = await avisos();
    return [r1.hizo === "nada" && /todavía no llega/.test(r1.porque) && r2.hizo === "aviso" && a.length === 4 && a.some(x => x.message === TEXTO("5 de marzo")),
      `avisado el del 15-ene y registrado después uno con fecha 5-mar: a los 25 m² ${dice(r1)} · a los 305 ${dice(r2)} · ${a.length} avisos`]; });
  await prueba("avi-16-las-placas-que-entran-tarde", async () => { await limpio(); await mant("2027-01-15 11:00"); await placa("2027-01-18 12:00", 298); await placa("2027-01-10 12:00", 50); const r1 = await corre();
    await placa("2027-01-16 08:00", 5); const r2 = await corre(), a = await avisos(); await placa("2027-01-16 09:00", 5); const r3 = await corre();
    return [r1.hizo === "nada" && r2.hizo === "aviso" && a.length === 2 && r3.hizo === "nada", `298 más una de antes del ciclo: ${dice(r1)} · entra tarde una del ciclo: ${dice(r2)} · otra después: ${dice(r3)}`]; });
  await prueba("avi-17-sin-mantenimiento-no-avisa", async () => { await limpio(); await placa("2027-01-18 12:00", 900); const r1 = await corre(); const m = await mant("2027-01-15 11:00"); await anular(m); const r2 = await corre();
    return [r1.hizo === "nada" && r2.hizo === "nada" && (await avisos()).length === 0, `sin ninguno: ${dice(r1)} · sólo uno anulado: ${dice(r2)}`]; });

  // la cuenta de la tarjeta (CTPMaintenanceCounter: la suma de m2 de v_ctp_placas desde el último sin anular), y sólo las hechas
  await prueba("avi-18-cuenta-como-la-tarjeta", async () => { await limpio(); const viejo = await mant("2027-01-10 11:00"); await placa("2027-01-12 12:00", 100.25); await placa("2027-01-18 12:00", 150.5);
    await placa("2027-01-18 12:01", 70, "queued"); await placa("2027-01-18 12:02", null); await placa("2027-01-18 12:03", 120.3); await mant("2027-01-15 11:00"); await anular(viejo);
    const [f] = await q("select m2::float as m2, placas::int as placas from public.ctp_m2_desde_mantenimiento()");
    const [t] = await q(`select coalesce(sum(m2), 0)::float as m2, count(*)::int as placas from almacen.v_ctp_placas where expuesta_at >= (select performed_at from public.ctp_maintenance where voided_at is null order by performed_at desc limit 1)`);
    return [f.m2 === t.m2 && f.placas === t.placas && Math.abs(f.m2 - 270.8) < 1e-9 && f.placas === 3, `la función ${f.m2} m² y ${f.placas} placas; la tarjeta ${t.m2} y ${t.placas} (270.8 y 3: la que está en cola no cuenta)`]; });
  await prueba("avi-19-la-fecha-es-la-de-mexico-y-cada-mes-dice-su-nombre", async () => { const meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"], malos = [];
    for (let m = 0; m < 12; m++) { await limpio(); const f = `2026-${String(m + 1).padStart(2, "0")}-15 21:00`; await mant(f); await placa(`2026-${String(m + 1).padStart(2, "0")}-16 12:00`, 400); await corre();
      const a = await avisos(); if (a[0]?.message !== TEXTO("15 de " + meses[m])) malos.push(`${f}: «${(a[0]?.message || "sin aviso").slice(30, 75)}»`); }
    return [malos.length === 0, malos.join("; ") || "los 12 meses, con el mantenimiento a las 9 de la noche (en UTC ya es el 16)"]; });

  await prueba("avi-20-nadie-mas-la-corre", async () => { const p = await q(`select r, has_function_privilege(r, 'public.ctp_avisar_mantenimiento()', 'EXECUTE') as a, has_function_privilege(r, 'public.ctp_m2_desde_mantenimiento()', 'EXECUTE') as m,
      has_table_privilege(r, 'public.ctp_avisos_mantenimiento', 'SELECT') or has_table_privilege(r, 'public.ctp_avisos_mantenimiento', 'INSERT') or has_table_privilege(r, 'public.ctp_avisos_mantenimiento', 'UPDATE') or has_table_privilege(r, 'public.ctp_avisos_mantenimiento', 'DELETE') as t
      from unnest(array['anon','authenticated']) r`); const [{ rls }] = await q("select relrowsecurity as rls from pg_class where oid = 'public.ctp_avisos_mantenimiento'::regclass");
    return [p.every(x => !x.a && !x.m && !x.t) && rls, dice(p) + " · RLS " + rls]; });
  await prueba("avi-21-el-trabajo-cada-hora-al-25", async () => { const [j] = await q("select schedule, command, active from cron.job where jobname = 'printflow-ctp-aviso'");
    return [j?.schedule === "25 * * * *" && /^select public\.ctp_avisar_mantenimiento\(\)$/.test(j?.command) && j?.active, dice(j)]; });
  await prueba("avi-22-la-vuelta-atras-y-volver-a-aplicarla", async () => { await limpio(); await mant("2027-01-15 11:00"); await placa("2027-01-18 12:00", 120);
    await db.exec(vueltaAtras);
    const [f] = await q("select to_regprocedure('public.ctp_avisar_mantenimiento()') is null and to_regprocedure('public.ctp_m2_desde_mantenimiento()') is null and to_regclass('public.ctp_avisos_mantenimiento') is null as sin, (select count(*)::int from cron.job) as trabajos");
    await db.exec(migracion); const g = await registro(); await placa("2027-01-19 12:00", 190); const r = await corre(), a = await avisos();
    return [f.sin && f.trabajos === 0 && g.length === 0 && r.hizo === "aviso" && a.length === 2, `quitada: ${f.sin ? "sin funciones ni tabla" : "QUEDÓ ALGO"}, ${f.trabajos} trabajos · puesta otra vez con 120 m²: ${g.length} marcados, y a los 310 ${dice(r)}`]; });
  // el ensayo de la base (--ensayar), tal cual, contra esta misma base de mentira: un error suyo sale aquí y no en producción. Como la viva antes de aplicarla
  await limpio(); await mant("2026-08-25 09:30"); await placa("2026-10-01 12:00", 200.4); await placa("2026-12-15 12:00", 285); await db.exec(vueltaAtras);
  await db.exec(`create schema net; create table net.http_request_queue (id bigserial primary key);
    create table public.telegram_log (notification_id uuid, status text);
    create function public.trigger_telegram_notify() returns trigger language plpgsql as $f$ begin
      if new.target_role = 'admin' and new.type not in ('new_order', 'stale_alert', 'order_edit') then insert into public.telegram_log values (new.id, 'skipped'); return new; end if;
      insert into net.http_request_queue default values; insert into public.telegram_log values (new.id, 'queued'); return new; end $f$;
    create trigger trg_telegram_notify after insert on public.notifications for each row execute function public.trigger_telegram_notify();`);
  const [{ f: f0 }] = await q(`select ${FOTO} as f`); let msg = "";
  try { await db.exec(sqlDelEnsayo(migracion)); msg = "no terminó en RAISE"; } catch (e) { msg = e.message; }
  const [{ f: f1 }] = await q(`select ${FOTO} as f`);
  revisarEnsayo(msg, f0, f1, "avi-5");
  await db.close();
}

// ── La parte de la base ──
async function pedir(query) {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!token) throw new Error("falta SUPABASE_ACCESS_TOKEN en el entorno (el token del CLI de Supabase)");
  const r = await fetch(`https://api.supabase.com/v1/projects/${PROYECTO}/database/query`, { method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ query }), signal: AbortSignal.timeout(60000) });
  return { status: r.status, txt: await r.text() };
}
const sql = async s => { const { status, txt } = await pedir(s); if (status >= 300) throw new Error(`la API contestó ${status}: ${txt.slice(0, 200)}`); return JSON.parse(txt); };
// el cuerpo de cada función, del archivo (lo que guarda Postgres en prosrc es ese texto, tal cual)
const cuerpoDe = (archivo, funcion) => { const t = leerLF(archivo), i = t.indexOf("function public." + funcion + "("), a = t.indexOf("$function$", i); return i < 0 || a < 0 ? null : t.slice(a + 10, t.indexOf("$function$", a + 10)); };
async function enLaBase() {
  const funciones = ["ctp_m2_desde_mantenimiento", "ctp_avisar_mantenimiento"];
  await prueba("avi-30-lo-instalado-es-lo-del-archivo", async () => { const filas = await sql(`select proname, prosrc from pg_proc where pronamespace = 'public'::regnamespace and proname in (${funciones.map(f => `'${f}'`).join(",")}, 'skip_silent_window_notifications')`);
    const malas = funciones.filter(f => (filas.find(x => x.proname === f)?.prosrc || "").replace(/\r\n/g, "\n") !== cuerpoDe(MIGRACION, f));
    const silencio = (filas.find(x => x.proname === "skip_silent_window_notifications")?.prosrc || "").replace(/\r\n/g, "\n") === SILENCIO;
    return [filas.length === 3 && malas.length === 0 && silencio, malas.length ? `NO es la del archivo: ${malas.join(", ")} (¿sin aplicar?)` : `las dos funciones, como en el archivo; el disparador de silencio, ${silencio ? "como lo copia esta prueba" : "CAMBIÓ: actualizar SILENCIO"}`]; });
  await prueba("avi-31-programado-y-nadie-mas-la-corre", async () => { const [j] = await sql(`select (select json_build_object('schedule', schedule, 'command', command, 'active', active, 'username', username) from cron.job where jobname = 'printflow-ctp-aviso') as job,
      (select bool_or(has_function_privilege(r, f, 'EXECUTE')) from unnest(array['anon','authenticated','service_role']) r, unnest(array['public.ctp_avisar_mantenimiento()','public.ctp_m2_desde_mantenimiento()']) f) as corre,
      (select bool_or(has_table_privilege(r, 'public.ctp_avisos_mantenimiento', p)) from unnest(array['anon','authenticated']) r, unnest(array['SELECT','INSERT','UPDATE','DELETE']) p) as toca,
      (select relrowsecurity from pg_class where oid = to_regclass('public.ctp_avisos_mantenimiento')) as rls`);
    const g = j.job || {};
    return [g.schedule === "25 * * * *" && g.command === "select public.ctp_avisar_mantenimiento()" && g.active === true && g.username === "postgres" && j.corre === false && j.toca === false && j.rls === true,
      `trabajo ${JSON.stringify(g)}; la corre otro: ${j.corre}; tocan ctp_avisos_mantenimiento: ${j.toca}; RLS ${j.rls}`]; });
  await prueba("avi-32-la-cuenta-es-la-de-la-tarjeta", async () => { const [f] = await sql(`with t as (select coalesce(sum(p.m2), 0) as m2, count(*) as n from almacen.v_ctp_placas p
        where p.expuesta_at >= (select performed_at from public.ctp_maintenance where voided_at is null order by performed_at desc limit 1))
      select t.m2 = c.m2 and t.n = c.placas as igual, round(c.m2, 1) as m2, c.placas, c.desde, (select tipo from public.ctp_avisos_mantenimiento a where a.maintenance_id = c.maintenance_id and a.umbral = 300) as tipo
        from t, public.ctp_m2_desde_mantenimiento() c`);
    return [f?.igual === true, `desde ${f?.desde}: ${f?.m2} m² y ${f?.placas} placas, ${f?.igual ? "como la tarjeta" : "DISTINTO de la tarjeta"}; este ciclo: ${f?.tipo || "sin avisar todavía"}`]; });
}

// ── El ensayo contra la base viva: la migración y sus casos en una transacción que se deshace ──
// is_business_hours contesta lo que diga el ensayo (se deshace): así corre a cualquier hora. Los avisos se buscan en OTRA instrucción que la que los crea:
//   una consulta no ve lo que insertó una función que ella misma llamó (así salió en rojo el segundo ensayo del 16-dic, con los avisos bien puestos).
const FOTO = `(select json_build_object('avisos', (select count(*) from public.notifications), 'cola', (select count(*) from net.http_request_queue), 'ctp_avisos_mantenimiento', to_regclass('public.ctp_avisos_mantenimiento') is not null,
    'trabajo', (select count(*) from cron.job where jobname = 'printflow-ctp-aviso'), 'mant', (select count(*) from public.ctp_maintenance),
    'horario', md5(pg_get_functiondef('public.is_business_hours'::regproc))))`;
const sqlDelEnsayo = antes => {
  const enHorario = v => `create or replace function public.is_business_hours() returns boolean language sql stable as $bh$ select ${v} $bh$;`;
  return `set local lock_timeout = '3s'; set local statement_timeout = '20s';\n${antes}\n${enHorario("false")}
do $e$ declare r jsonb := '{}'; v_t timestamptz; v_m uuid; v_n0 int;
begin
  select count(*) into v_n0 from public.notifications;
  r := r || jsonb_build_object('semilla', (select jsonb_agg(jsonb_build_object('tipo', tipo, 'm2', round(m2, 1))) from public.ctp_avisos_mantenimiento), 'hoy', public.ctp_avisar_mantenimiento());
  -- un mantenimiento en la fecha desde la que las placas de verdad suman 300 (o un poco más): primero fuera de horario, luego en horario. La más
  --   reciente en la que, contando hacia atrás, se juntan 300 (con min() salía la placa más vieja de todas, y el ciclo actual seguía siendo el del 25-ago)
  select max(expuesta_at) into v_t from (select expuesta_at, sum(m2) over (order by expuesta_at desc, id desc) acc from almacen.v_ctp_placas) x where acc >= 300;
  insert into public.ctp_maintenance (performed_at, registered_by) values (v_t, 'prueba') returning id into v_m;
  r := r || jsonb_build_object('fuera_de_horario', public.ctp_avisar_mantenimiento(), 'dado_por_hecho', (select count(*) from public.ctp_avisos_mantenimiento where maintenance_id = v_m));
  ${enHorario("true").replace(/\$bh\$/g, "$bh2$")}
  r := r || jsonb_build_object('nuevo', public.ctp_avisar_mantenimiento());
  r := r || jsonb_build_object('otra_vez', public.ctp_avisar_mantenimiento());
  r := r || jsonb_build_object('avisos', (select jsonb_agg(jsonb_build_object('a', target_role, 'msg', message, 'por', by_user) order by target_role) from public.notifications where created_at = now() and type = 'ctp_mantenimiento'),
    'telegram', (select jsonb_agg(jsonb_build_object('status', l.status, 'a', n.target_role) order by n.target_role) from public.telegram_log l join public.notifications n on n.id = l.notification_id where n.created_at = now() and n.type = 'ctp_mantenimiento'));
  update public.ctp_maintenance set voided_at = now() where id = v_m;
  r := r || jsonb_build_object('anulado', public.ctp_avisar_mantenimiento(),
    'nuevos', (select count(*) from public.notifications) - v_n0, 'trabajo', (select jsonb_build_object('s', schedule, 'c', command, 'a', active) from cron.job where jobname = 'printflow-ctp-aviso'),
    'ms', round(extract(epoch from clock_timestamp() - now()) * 1000));
  raise exception 'ENSAYO %', r;
end $e$;`;
};
async function ensayar(archivos) {
  const antes = archivos.map(leerLF).join("\n");
  if (/^\s*(begin\s*;|commit\b|rollback\b|start\s+transaction\b)/im.test(antes)) return ok("avi-40-el-ensayo-no-confirma", false, "la migración trae su propio begin/commit: se confirmaría en vez de deshacerse; no se corrió");
  const [a0] = await sql(`select ${FOTO} as f`);
  const { txt } = await pedir(sqlDelEnsayo(antes));
  const [a1] = await sql(`select ${FOTO} as f`);
  let msg = txt; try { msg = JSON.parse(txt).message || txt; } catch { /* no era JSON */ }
  revisarEnsayo(msg, a0.f, a1.f, "avi-4");
}
// las revisiones del ensayo, sobre lo que trae su RAISE y las fotos de antes y después; `avi`: el principio de sus ids (avi-4x en la base, avi-5x en PGlite: un id repetido esconde el resultado)
function revisarEnsayo(msg, f0, f1, avi) {
  const i = msg.indexOf("ENSAYO {");
  if (i < 0) return ok(avi + "0-el-ensayo-llega-al-final", false, "la migración no llegó a los casos: " + msg.slice(0, 500));
  let c = msg.slice(i + 7); const k = c.indexOf("\n"); if (k >= 0) c = c.slice(0, k);
  const r = JSON.parse(c);
  ok(avi + "0-el-ciclo-de-hoy-no-avisa", r.semilla?.length === 1 && r.semilla[0].tipo === "sin_aviso" && /se decidió no avisar/.test(r.hoy?.porque || ""), JSON.stringify({ semilla: r.semilla, hoy: r.hoy }));
  ok(avi + "1-un-ciclo-nuevo-a-los-300-avisa-a-los-dos", r.nuevo?.hizo === "aviso" && r.avisos?.length === 2 && r.avisos.map(x => x.a).join() === "admin,german" && r.avisos.every(x => /^El CTP llegó a 300 m² de placa desde el mantenimiento del \d{1,2} de [a-z]+\. Toca llamar a Scan Pro para la visita de la póliza\.$/.test(x.msg) && x.por === "sistema"), JSON.stringify({ nuevo: r.nuevo, avisos: r.avisos }));
  ok(avi + "2-otra-corrida-y-anularlo-no-repiten", /ya se avisó/.test(r.otra_vez?.porque || "") && r.anulado?.hizo === "nada" && /se decidió no avisar/.test(r.anulado?.porque || "") && r.nuevos === 2, JSON.stringify({ otra: r.otra_vez, anulado: r.anulado, nuevos: r.nuevos }));
  ok(avi + "3-fuera-de-horario-no-lo-da-por-hecho", /fuera de horario/.test(r.fuera_de_horario?.porque || "") && r.dado_por_hecho === 0, JSON.stringify(r.fuera_de_horario));
  ok(avi + "4-telegram-a-german-y-a-direccion-solo-la-campana", r.telegram?.find(x => x.a === "german")?.status === "queued" && r.telegram?.find(x => x.a === "admin")?.status === "skipped", JSON.stringify(r.telegram));
  ok(avi + "5-el-trabajo-programado", r.trabajo?.s === "25 * * * *" && r.trabajo?.a === true, JSON.stringify(r.trabajo) + ` · la transacción, ${r.ms} ms`);
  ok(avi + "6-no-quedo-nada", JSON.stringify(f0) === JSON.stringify(f1), `antes ${JSON.stringify(f0)} · después ${JSON.stringify(f1)}`);
}

// ── Sabotajes: la migración sin un candado, y las pruebas que lo cuidan tienen que caer ──
const SIN = [
  ["sin la memoria de lo avisado", "  if found then\n    return jsonb_build_object('hizo', 'nada', 'porque', case a.tipo", "  if false then\n    return jsonb_build_object('hizo', 'nada', 'porque', case a.tipo", ["avi-01", "avi-05", "avi-10"]],
  ["sin reconocer el ciclo anulado o corregido", "          or (n.voided_at is not null and (c.desde <= x.performed_at or c.desde - x.performed_at <= c_corrige)))", "          )", ["avi-11", "avi-13"]],
  ["sin preguntar el horario", "  if not public.is_business_hours() then", "  if false then", ["avi-06", "avi-07", "avi-08"]],
  ["sin revisar que quedaron los dos", "  if v_n <> 2 then raise exception", "  if false then raise exception", ["avi-09"]],
  ["a más de 300, no desde 300", "  if c.m2 < c_umbral then", "  if c.m2 <= c_umbral then", ["avi-03"]],
  ["contando los mantenimientos anulados", "from public.ctp_maintenance where voided_at is null order by performed_at desc, id desc limit 1) m", "from public.ctp_maintenance order by performed_at desc, id desc limit 1) m", ["avi-10", "avi-12", "avi-17"]],
  ["contando desde la tabla cruda y no desde la vista", "left join almacen.v_ctp_placas p on", "left join almacen.ctp_placas p on", ["avi-18"]],
  ["con la fecha en UTC", "  v_dia := c.desde at time zone 'America/Mexico_City';", "  v_dia := c.desde at time zone 'UTC';", ["avi-19"]],
  ["marcando el ciclo de hoy aunque no llegue", " where maintenance_id is not null and m2 >= 300;", " where maintenance_id is not null;", ["avi-22"]],
  ["abierta a cualquiera con sesión", "revoke all on function public.ctp_avisar_mantenimiento() from public, anon, authenticated;", "revoke all on function public.ctp_avisar_mantenimiento() from public, anon;\ngrant execute on function public.ctp_avisar_mantenimiento() to authenticated;", ["avi-20"]],
  ["cada noche y no cada hora", "select cron.schedule('printflow-ctp-aviso', '25 * * * *',", "select cron.schedule('printflow-ctp-aviso', '25 6 * * *',", ["avi-21"]],
];
async function sabotajes() {
  const buena = leerLF(MIGRACION); let mal = 0;
  for (const [que, antes, despues, deben] of SIN) {
    if (buena.split(antes).length !== 2) { mal++; console.log(`MAL  sabotaje «${que}»: su ancla no está una vez en la migración`); continue; }
    const guardados = res; res = []; await local(buena.replace(antes, () => despues)); const rojas = res.filter(r => !r.ok).map(r => /avi-\d+/.exec(r.t)?.[0]); res = guardados;
    const faltan = deben.filter(x => !rojas.includes(x)); if (faltan.length) mal++;
    console.log(`${faltan.length ? "MAL " : "ok  "} sabotaje «${que}»: ${faltan.length ? "SIGUEN EN VERDE " + faltan.join(", ") + "; " : ""}caen ${rojas.join(", ") || "ninguna"}`);
  }
  console.log(mal ? `sabotajes: ${mal} sin cazar` : "sabotajes: cada candado que se quita pone en rojo su prueba");
  return mal === 0;
}

if (SABOTAJES) process.exitCode = (await sabotajes()) ? 0 : 1;
else {
  if (iEnsayo >= 0) await ensayar(process.argv.slice(iEnsayo + 1).filter(a => !a.startsWith("--")));
  else { await local(); await enLaBase(); }
  for (const r of res) console.log(r.t);
  process.exitCode = res.every(r => r.ok) ? 0 : 1;
}
