// La base local de las pruebas de los avisos (v10.84.218; antes estaba dentro de aviso-ctp.mjs): un Postgres de verdad (PGlite, el de Almacén) con lo que los
// avisos usan tal cual está en la base: is_business_hours y los festivos (la v10.84.189, con un reloj de prueba en vez de NOW()) y el disparador que descarta
// los avisos fuera de horario. cron, de mentira. La usan las tandas aviso-ctp y telegram.
//
// 🔑 Y los permisos que Supabase da de más: toda tabla y toda función nueva de public nace abierta para anon, authenticated y service_role. Sin imitarlos, una
//   migración que se olvida de quitarlos pasa aquí en verde y sale en rojo en producción (la 217, 16-dic: service_role se quedó con el aviso del CTP).
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const leerLF = f => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
export const MX = f => f.replace(" ", "T") + "-06:00";   // hora de México, sin horario de verano desde 2022

// El disparador de public.notifications que descarta los avisos fuera de horario, como está en la base (16-dic, 21:09). La tanda aviso-ctp lo compara (avi-30).
export const SILENCIO = `
BEGIN
  IF NOT public.is_business_hours() THEN
    RETURN NULL;  -- aborta INSERT silenciosamente
  END IF;
  RETURN NEW;
END;
`;

// null si esta copia no tiene ../sygma-almacen con PGlite
export async function abrirBaseDeAvisos(raiz) {
  const pgl = path.join(raiz, "..", "sygma-almacen", "node_modules", "@electric-sql", "pglite", "dist", "index.js");
  if (!fs.existsSync(pgl)) return null;
  const { PGlite } = await import(pathToFileURL(pgl).href);
  const db = new PGlite();
  const q = async (s, p) => (await db.query(s, p)).rows;
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    create schema cron;
    create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean not null default true);
    create function cron.schedule(n text, c text, q text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values (n, c, q)
      on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
    create function cron.unschedule(n text) returns boolean language sql as $$ delete from cron.job where jobname = n returning true $$;
    create table public.notifications (id uuid primary key default gen_random_uuid(), target_role text not null, order_id text, type text not null, message text not null,
      reason text, by_user text, read boolean default false, created_at timestamptz default now(), by_uid uuid);
    create table public.reloj_de_la_prueba (ahora timestamptz not null); insert into public.reloj_de_la_prueba values (now());
    create function public.reloj() returns timestamptz language sql stable security definer as $$ select ahora from public.reloj_de_la_prueba $$;`);
  await db.exec(leerLF(path.join(raiz, "docs", "migrations", "v10.84.189_avisos_respetan_festivos.sql")).replace(/NOW\(\) AT TIME ZONE/g, "public.reloj() AT TIME ZONE"));
  await db.exec(`create function public.skip_silent_window_notifications() returns trigger language plpgsql as $f$${SILENCIO}$f$;
    create trigger trg_skip_silent_window before insert on public.notifications for each row execute function public.skip_silent_window_notifications();`);
  return { db, q, reloj: f => q("update public.reloj_de_la_prueba set ahora = $1::timestamptz", [f.includes("T") ? f : MX(f)]) };
}

// los privilegios de EXECUTE de cada función (firma completa) para anon, authenticated y service_role: [{ f, r, si }]
export const SQL_EXECUTE = firmas => `select f, r, has_function_privilege(r, f, 'EXECUTE') as si from unnest(array[${firmas.map(x => `'${x}'`).join(",")}]) f, unnest(array['anon','authenticated','service_role']) r`;
