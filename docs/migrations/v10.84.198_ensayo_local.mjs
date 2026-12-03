// Ensayo local (PGlite) de v10.84.198_metas_del_6_2.sql, encima de la 194, la 195 y la 195b (y es_festivo_de_ley de la 189): las metas del 6.2, la entrega a
// tiempo como el 9.1.3, las quejas atendidas en 10 días hábiles, el mes en curso, noviembre vuelto a guardar (y que no lo haga si ya tiene revisión) y su vuelta atrás.
// Uso: node docs/migrations/v10.84.198_ensayo_local.mjs → ENSAYO OK o las fallas.   SIN198=1: lo mismo sin aplicar la 198 (la vuelta 1: tiene que fallar).
// (Los topes «set local …_timeout» se quitan: PGlite no los tiene.) El reloj es el de la máquina: lo que depende del día se calcula aquí con el mismo reloj.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const ALMACEN = process.env.REPO_ALMACEN || path.resolve(AQUI, "..", "..", "..", "sygma-almacen");   // PGlite viene de ../sygma-almacen/node_modules
const { PGlite } = await import(pathToFileURL(path.join(ALMACEN, "node_modules", "@electric-sql", "pglite", "dist", "index.js")).href);
const leer = f => fs.readFileSync(path.join(AQUI, f), "utf8").replace(/\r\n/g, "\n").replace(/^set local (statement|lock)_timeout.*$/gm, "");
const M189 = leer("v10.84.189_avisos_respetan_festivos.sql"), M194 = leer("v10.84.194_no_conformidades.sql"), M195 = leer("v10.84.195_indicadores_del_mes.sql");
const M195B = leer("v10.84.195b_permisos_de_mas.sql"), M198 = leer("v10.84.198_metas_del_6_2.sql"), V198 = leer("v10.84.198_metas_del_6_2_vuelta_atras.sql");
const FESTIVO = (/create or replace function public\.es_festivo_de_ley[\s\S]*?\n\$function\$;/.exec(M189) || [])[0];
if (!FESTIVO) throw new Error("no encuentro es_festivo_de_ley en la migración de la 189");
const SIN198 = !!process.env.SIN198;

// el día de hoy en México y fechas relativas (para el mes en curso), con el mismo reloj que usará la base
const hoyMx = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Mexico_City" }));
const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const masDias = n => { const d = new Date(hoyMx); d.setDate(d.getDate() + n); return iso(d); };
const HOY = iso(hoyMx), MES_EN_CURSO = HOY.slice(0, 8) + "01";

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
create table public.orders (id text primary key, production_number text, client text, client_company text, stage text, source text, due_date date, delivered_at timestamptz,
  returned_at timestamptz, return_reason text, order_type text default 'interna', cancelled_at timestamptz);
create table public.order_timeline (id bigserial primary key, order_id text, action text, created_at timestamptz default now(), to_stage text);
create table public.order_waste (id bigserial primary key, order_id text, pliegos integer, qty integer, note text, created_at timestamptz default now());
create table cron.job (jobid bigserial, jobname text, schedule text, command text);
create view cron.jobs as select jobname nombre, schedule cuando, command que from cron.job;
create function cron.schedule(n text, c text, q text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values (n, c, q) returning jobid $$;
grant usage on schema public, cobranza to authenticated, anon;
insert into public.users (username, role, user_id) values ('noemi', 'preprensa', '00000000-0000-4000-8000-000000000001'), ('admin', 'admin', '00000000-0000-4000-8000-000000000002');
`;
// noviembre (vencen en el mes): 7 cuentan; 4 a tiempo (una a las 23:30 de México del mismo día, una por su PRIMERA llegada, la maquila al recibirse), 2 tarde
//   (una vencía el 30 y llegó el 2-dic, como P-0846), 1 sin llegar; fuera la cancelada, la de inventario, el pedido web rechazado y las de octubre y diciembre
const ORDENES = String.raw`
insert into public.orders (id, production_number, client, stage, source, due_date, delivered_at, order_type, cancelled_at) values
  ('N1', 'P-0001', 'A', 'delivered', 'internal', '2026-11-10', '2026-11-12 12:00-06', 'interna', null),
  ('N2', 'P-0002', 'B', 'delivered', 'internal', '2026-11-10', '2026-11-12 12:00-06', 'interna', null),
  ('N3', 'P-0003', 'C', 'delivered', 'internal', '2026-11-12', '2026-11-16 12:00-06', 'interna', null),
  ('N4', 'P-0004', 'D', 'maq_delivered', 'internal', '2026-11-20', '2026-11-21 12:00-06', 'maquila', null),
  ('N5', 'P-0005', 'E', 'in_production', 'internal', '2026-11-30', null, 'interna', null),
  ('N6', 'P-0006', 'F', 'cancelled', 'internal', '2026-11-15', null, 'interna', '2026-11-14 10:00-06'),
  ('N7', 'P-0007', 'G', 'delivered', 'stock', '2026-11-05', '2026-11-05 10:00-06', 'interna', null),
  ('N8', 'P-0008', 'H', 'delivered', 'internal', '2026-11-20', '2026-11-27 12:00-06', 'interna', null),
  ('N9', 'P-0009', 'I', 'web_rejected', 'web', '2026-11-18', null, 'interna', null),
  ('N10', 'P-0010', 'J', 'delivered', 'internal', '2026-10-31', '2026-11-02 12:00-06', 'interna', null),
  ('N11', 'P-0011', 'K', 'salidas', 'internal', '2026-11-30', null, 'interna', null),
  ('N12', 'P-0012', 'L', 'delivered', 'internal', '2027-02-10', '2026-12-01 10:00-06', 'interna', null),
  ('O1', 'P-0021', 'M', 'delivered', 'internal', '2026-10-15', '2026-10-16 12:00-06', 'interna', null),
  ('O2', 'P-0022', 'N', 'delivered', 'internal', '2026-10-20', '2026-10-25 12:00-06', 'interna', null);
insert into public.order_timeline (order_id, action, created_at, to_stage) values
  ('N1', '⚙️ Máquina → 📦 Empaque', '2026-11-09 12:00-06', 'packaging'),
  ('N2', '📦 Empaque → 📤 Salidas', '2026-11-10 23:30-06', 'salidas'),
  ('N3', '⚙️ Máquina → 📦 Empaque', '2026-11-13 09:00-06', 'packaging'),
  ('N4', '⚙️ Proceso en Maquila → 📥 Recibida de Maquila', '2026-11-19 12:00-06', 'maq_received'),
  ('N8', '⚙️ Máquina → 📦 Empaque', '2026-11-18 12:00-06', 'packaging'),
  ('N8', '↩️ Regresada de 📦 Empaque → ⚙️ Máquina · Razón: falta barniz', '2026-11-19 10:00-06', 'in_production'),
  ('N8', '⚙️ Máquina → 📦 Empaque', '2026-11-25 12:00-06', 'packaging'),
  ('N6', '⚙️ Máquina → 📦 Empaque', '2026-11-20 12:00-06', 'packaging'),
  ('N10', '⚙️ Máquina → 📦 Empaque', '2026-11-01 12:00-06', 'packaging'),
  ('N11', '📦 Empaque → 📤 Salidas', '2026-12-02 19:01-06', 'salidas'),
  ('N12', '⚙️ Máquina → 📦 Empaque', '2026-11-30 12:00-06', 'packaging'),
  ('O1', '⚙️ Máquina → 📦 Empaque', '2026-10-15 18:00-06', 'packaging'),
  ('O2', '⚙️ Máquina → 📦 Empaque', '2026-10-21 18:00-06', 'packaging');
`;
// el mes en curso, contra el reloj de hoy: vencida ayer y llegada antier (a tiempo), vence hoy y llegó hoy (cuenta, a tiempo), vence hoy sin llegar y vence en 3
//   días ya llegada (todavía no cuentan: «vencen después»)
const EN_CURSO = String.raw`
insert into public.orders (id, production_number, client, stage, source, due_date, order_type) values
  ('C1', 'P-0031', 'P', 'salidas', 'internal', '${masDias(-1)}', 'interna'), ('C2', 'P-0032', 'Q', 'salidas', 'internal', '${HOY}', 'interna'),
  ('C3', 'P-0033', 'R', 'in_production', 'internal', '${HOY}', 'interna'), ('C4', 'P-0034', 'S', 'packaging', 'internal', '${masDias(3)}', 'interna');
insert into public.order_timeline (order_id, action, created_at, to_stage) values
  ('C1', '⚙️ Máquina → 📦 Empaque', '${masDias(-2)} 12:00-06', 'packaging'), ('C2', '⚙️ Máquina → 📦 Empaque', '${HOY} 00:05-06', 'packaging'),
  ('C4', '⚙️ Máquina → 📦 Empaque', '${HOY} 00:06-06', 'packaging');
`;
// las quejas de noviembre (y una «otra» y una de diciembre, que no cuentan); el historial se arma a mano con el disparador apagado, como lo dejaría la app
const h = (en, cambios) => JSON.stringify([{ en, por: "admin", cambios }]).replace(/'/g, "''");
const QUEJAS = String.raw`
alter table public.no_conformidades disable trigger no_conformidades_sellos;
insert into public.no_conformidades (folio, origen, ocurrio_en, que_paso, cliente, canal, es_no_conformidad, por_que_no, que_se_hizo, historial, creada_en) values
  ('NC-9001', 'queja', '2026-11-02 10:00-06', 'El rojo salió naranja', 'A', 'whatsapp', true, null, 'Se reimprimió con la tinta correcta', '${h("2026-11-17T18:00:00-06:00", { que_se_hizo: [null, "Se reimprimió con la tinta correcta"] })}', '2026-11-02 11:00-06'),
  ('NC-9002', 'queja', '2026-11-03 10:00-06', 'Faltaron piezas', 'B', 'telefono', true, null, 'Se mandaron las que faltaban', '${h("2026-11-19T10:00:00-06:00", { que_se_hizo: [null, "Se mandaron las que faltaban"] })}', '2026-11-03 11:00-06'),
  ('NC-9003', 'queja', '2026-11-25 10:00-06', 'Llegó tarde', 'C', 'correo', true, null, null, '[]', '2026-11-25 11:00-06'),
  ('NC-9004', 'queja', '2026-11-04 10:00-06', 'Cajas golpeadas', 'D', 'persona', true, null, null, '[]', '2026-11-04 11:00-06'),
  ('NC-9005', 'queja', '2026-11-06 10:00-06', 'No le gustó el tono', 'E', 'whatsapp', false, 'Era el tono que aprobó en la prueba', null, '${h("2026-11-10T12:00:00-06:00", { es_no_conformidad: [true, false], por_que_no: [null, "Era el tono que aprobó en la prueba"] })}', '2026-11-06 11:00-06'),
  ('NC-9006', 'queja', '2026-11-09 10:00-06', 'Corte chueco', 'F', 'telefono', true, null, 'Se recortó y se entregó el mismo día', '[]', '2026-11-09 11:00-06'),
  ('NC-9007', 'queja', '2026-11-11 10:00-06', 'Sin empaque', 'G', 'whatsapp', true, null, 'Se empacó y se volvió a entregar con caja', '${h("2026-11-30T10:00:00-06:00", { que_se_hizo: ["Se empacó", "Se empacó y se volvió a entregar con caja"] })}', '2026-11-11 11:00-06'),
  ('NC-9008', 'otra', '2026-11-12 10:00-06', 'La guillotina se atoró', null, null, true, null, null, '[]', '2026-11-12 11:00-06'),
  ('NC-9009', 'queja', '2026-12-01 10:00-06', 'Diciembre: no es de noviembre', 'H', 'correo', true, null, null, '[]', '2026-12-01 11:00-06');
alter table public.no_conformidades enable trigger no_conformidades_sellos;
`;
const armar = async ({ conRevision = false } = {}) => {
  const db = new PGlite();
  await db.exec(ESQUEMA); await db.exec(FESTIVO); await db.exec(ORDENES); await db.exec(EN_CURSO);
  await db.exec(M194); await db.exec(QUEJAS); await db.exec(M195);
  await db.exec("grant execute on function public.indicadores_calcular(date) to authenticated");   // como Supabase: toda función nueva nace con EXECUTE para authenticated
  await db.exec(M195B);
  await db.query("select public.indicadores_guardar('cada noche', '2026-12-01')");   // noviembre, como lo guardó la 195 el 1-dic
  if (conRevision) await db.exec("update public.indicadores_mes set revision = 'Noviembre: abajo de la meta' where mes = '2026-11-01'");
  return db;
};

const fallas = [];
const ok = (n, c, x = "") => { if (!c) fallas.push(n); console.log((c ? "PASA  " : "FALLA ") + n + (x ? "  · " + x : "")); };
const db = await armar();
const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const antes = (await q("select valores -> 'entrega_a_tiempo' e, guardado_por from public.indicadores_mes where mes = '2026-11-01'"))[0];
ok("e-00 noviembre ya estaba guardado con la regla de la 195 (entregadas en el mes)", antes?.e?.con_fecha != null && antes?.guardado_por === "cada noche", JSON.stringify(antes));
if (!SIN198) { try { await db.exec(M198); } catch (e) { ok("e-00b la 198 se aplica", false, e.message); await db.exec("rollback").catch(() => {}); } }

const metas = await q("select clave, umbral, sentido, orden, desde::text desde, fuente from public.metas_calidad order by orden").catch(e => [{ error: e.message }]);
ok("e-01 las 5 metas del 6.2, en su orden: entregas 80, merma (línea base), clientes 7, quejas 100, capacitación 100",
  JSON.stringify(metas.map(m => [m.clave, m.umbral == null ? null : Number(m.umbral), m.sentido])) === JSON.stringify([["entrega_a_tiempo", 80, "al_menos"], ["merma", null, null], ["satisfaccion", 7, "al_menos"], ["quejas_atendidas", 100, "al_menos"], ["capacitacion", 100, "al_menos"]]) && metas.every(m => m.desde === "2026-11-05"),
  JSON.stringify(metas.map(m => m.clave + ":" + m.umbral)));
ok("e-02 dicen dónde se miden la encuesta y la capacitación; lo demás lo mide PrintFlow", metas.filter(m => m.fuente).map(m => m.clave).join() === "satisfaccion,capacitacion" && /VEN-F-01/.test(metas.find(m => m.clave === "satisfaccion")?.fuente || "") && /ADM-F-02/.test(metas.find(m => m.clave === "capacitacion")?.fuente || ""), JSON.stringify(metas.map(m => m.fuente)));
const nov = (await q("select valores, metas, guardado_por from public.indicadores_mes where mes = '2026-11-01'"))[0] || {};
const e = nov.valores?.entrega_a_tiempo || {};
ok("e-03 noviembre, vuelto a guardar con el 6.2 y el 9.1.3", nov.guardado_por === "rehecho 2-dic: metas del 6.2, entrega del 9.1.3" && Array.isArray(nov.metas) && nov.metas.map(m => m.clave).join() === "entrega_a_tiempo,merma,satisfaccion,quejas_atendidas,capacitacion" && e.regla === "9.1.3", `${nov.guardado_por} · ${JSON.stringify(nov.metas?.map(m => m.clave))}`);
ok("e-04 la entrega de noviembre como el 9.1.3: vencían 7, a tiempo 4, tarde 2, sin llegar 1, de maquila 1, 57.1 %", e.vencen === 7 && e.a_tiempo === 4 && e.tarde === 2 && e.sin_llegar === 1 && e.de_maquila === 1 && Number(e.pct) === 57.1 && e.por_vencer === 0, JSON.stringify(e));
const oct = (await q("select public.indicadores_calcular('2026-10-01') v"))[0]?.v?.entrega_a_tiempo || {};
ok("e-05 octubre: vencían 3 (la del 31 que llegó el 1-nov, tarde), a tiempo 1", oct.vencen === 3 && oct.a_tiempo === 1 && oct.tarde === 2, JSON.stringify(oct));
const qa = nov.valores?.quejas_atendidas || {};
const plazoNC9003 = "2026-12-09";   // el 10.º día hábil después del 25-nov
const sigueEnPlazo = HOY <= plazoNC9003;
ok("e-06 quejas de noviembre: 7 recibidas (sin la «otra» ni la de diciembre); a tiempo 4 (la del 2-nov atendida el 17: el 16 es festivo; la «no era»; la que ya traía qué se hizo, también corregida después), tarde 1, sin atender 1 (+ la del 25 cuando pase el 9-dic)",
  qa.recibidas === 7 && qa.a_tiempo === 4 && qa.tarde === 1 && qa.sin_atender === (sigueEnPlazo ? 1 : 2) && qa.en_plazo === (sigueEnPlazo ? 1 : 0) && Number(qa.pct) === Number((100 * 4 / (sigueEnPlazo ? 6 : 7)).toFixed(1)), JSON.stringify(qa));
ok("e-07 lo demás se queda como dato del mes (regresos, devoluciones, quejas recibidas, merma, no conformidades, diseño)", ["regresos_por_falla", "devoluciones", "quejas", "merma", "no_conformidades", "diseno"].every(k => nov.valores && k in nov.valores) && nov.valores.quejas?.n === 7, Object.keys(nov.valores || {}).join());
const cur = (await q("select public.indicadores_calcular($1::date) v", [MES_EN_CURSO]))[0]?.v?.entrega_a_tiempo || {};
if (masDias(-1).slice(0, 7) === HOY.slice(0, 7) && masDias(3).slice(0, 7) === HOY.slice(0, 7))
  ok("e-08 el mes en curso: cuentan la vencida ayer y la de hoy que ya llegó (2 de 2); la de hoy sin llegar y la de dentro de 3 días, «vencen después» (2)", cur.vencen === 2 && cur.a_tiempo === 2 && cur.por_vencer === 2 && cur.sin_llegar === 0, JSON.stringify(cur));
else console.log("(e-08 se salta: hoy, " + HOY + ", ayer o dentro de 3 días caen en otro mes)");
ok("e-09 nadie de la app calcula un mes por su cuenta (authenticated ni anon)", (await q("select has_function_privilege('authenticated', 'public.indicadores_calcular(date)', 'execute') a, has_function_privilege('anon', 'public.indicadores_calcular(date)', 'execute') b"))[0].a === false);
// vuelta 2, por donde no se diseñó: la queja de un sábado (el plazo empieza el lunes), la atendida el mismo día, la orden que vence en festivo y llega al día
//   siguiente (tarde: el 9.1.3 no recorre la fecha), la que llegó el mes anterior (a tiempo), un mes sin nada que venciera y uno sin quejas (sin porcentaje)
if (!SIN198) {
  await db.exec(String.raw`
    insert into public.orders (id, production_number, client, stage, source, due_date, delivered_at, order_type) values
      ('S1', 'P-0041', 'T', 'delivered', 'internal', '2026-09-16', '2026-09-18 12:00-06', 'interna'),
      ('S2', 'P-0042', 'U', 'delivered', 'internal', '2026-09-30', '2026-09-02 12:00-06', 'interna');
    insert into public.order_timeline (order_id, action, created_at, to_stage) values
      ('S1', '⚙️ Máquina → 📦 Empaque', '2026-09-17 10:00-06', 'packaging'), ('S2', '⚙️ Máquina → 📦 Empaque', '2026-08-28 10:00-06', 'packaging');
    alter table public.no_conformidades disable trigger no_conformidades_sellos;
    insert into public.no_conformidades (folio, origen, ocurrio_en, que_paso, cliente, canal, es_no_conformidad, que_se_hizo, historial, creada_en) values
      ('NC-9101', 'queja', '2026-10-03 10:00-06', 'Un sábado', 'V', 'whatsapp', true, 'Se repuso', '${h("2026-10-16T19:00:00-06:00", { que_se_hizo: [null, "Se repuso"] })}', '2026-10-03 11:00-06'),
      ('NC-9102', 'queja', '2026-10-20 09:00-06', 'El mismo día', 'W', 'telefono', true, 'Se corrigió', '${h("2026-10-20T17:00:00-06:00", { que_se_hizo: [null, "Se corrigió"] })}', '2026-10-20 09:30-06');
    alter table public.no_conformidades enable trigger no_conformidades_sellos;
  `);
  const sep = (await q("select public.indicadores_calcular('2026-09-01') v"))[0]?.v?.entrega_a_tiempo || {};
  ok("e-13 vence en festivo (16-sep) y llega el 17: tarde; la que llegó en agosto y vence el 30-sep: a tiempo", sep.vencen === 2 && sep.a_tiempo === 1 && sep.tarde === 1, JSON.stringify(sep));
  const ago = (await q("select public.indicadores_calcular('2026-08-01') v"))[0]?.v?.entrega_a_tiempo || {};
  ok("e-14 un mes sin nada que venciera: 0 que vencían y sin porcentaje (ni 0 ni 100)", ago.vencen === 0 && ago.pct === null, JSON.stringify(ago));
  const qo = (await q("select public.indicadores_calcular('2026-10-01') v"))[0]?.v?.quejas_atendidas || {};
  ok("e-15 la queja del sábado 3-oct atendida el viernes 16 (su 10.º día hábil) y la atendida el mismo día: las dos a tiempo, 100 %", qo.recibidas === 2 && qo.a_tiempo === 2 && Number(qo.pct) === 100, JSON.stringify(qo));
  const qs = (await q("select public.indicadores_calcular('2026-09-01') v"))[0]?.v?.quejas_atendidas || {};
  ok("e-16 un mes sin quejas: 0 recibidas y sin porcentaje", qs.recibidas === 0 && qs.pct === null, JSON.stringify(qs));
}
// con revisión escrita, la 198 no toca nada
const db2 = await armar({ conRevision: true });
let msj = null; if (!SIN198) { try { await db2.exec(M198); } catch (x) { msj = x.message; await db2.exec("rollback").catch(() => {}); } }
const metas2 = (await db2.query("select string_agg(clave, ',' order by orden) c from public.metas_calidad")).rows[0].c;
ok("e-10 si noviembre ya tiene revisión, la 198 se detiene y no cambia nada", /ya tiene revisión/.test(msj || "") && metas2 === "entrega_a_tiempo,regresos_por_falla,devoluciones,quejas,merma", `${msj} · ${metas2}`);
// la vuelta atrás
if (!SIN198) {
  try { await db.exec(V198); } catch (x) { ok("e-11 la vuelta atrás se aplica", false, x.message); }
  const va = (await q("select (select string_agg(clave, ',' order by orden) from public.metas_calidad) c, (select count(*)::int from information_schema.columns where table_name = 'metas_calidad' and column_name = 'fuente') f, (select valores -> 'entrega_a_tiempo' from public.indicadores_mes where mes = '2026-11-01') e, (select guardado_por from public.indicadores_mes where mes = '2026-11-01') p"))[0];
  ok("e-11 la vuelta atrás regresa las metas y la cuenta de la 195, sin «fuente», y noviembre otra vez", va.c === "entrega_a_tiempo,regresos_por_falla,devoluciones,quejas,merma" && va.f === 0 && va.e?.con_fecha != null && va.p === "vuelta atrás de la 198", JSON.stringify(va));
  try { await db.exec(M198); ok("e-12 y la 198 se vuelve a aplicar encima", (await q("select count(*)::int n from public.metas_calidad where fuente is not null"))[0].n === 2); } catch (x) { ok("e-12 y la 198 se vuelve a aplicar encima", false, x.message); }
}
console.log(fallas.length ? `ENSAYO CON ${fallas.length} FALLAS` : "ENSAYO OK");
console.log("TERMINO-ENSAYO");
