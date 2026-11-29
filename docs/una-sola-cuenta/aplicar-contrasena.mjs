// «Contraseña al entrar» (29-nov-2026): aplica contrasena_al_entrar_base.sql EN PRODUCCIÓN, por la API de administración (SUPABASE_ACCESS_TOKEN, como
// ensayar-contrasena.mjs), en UNA transacción con su renglón en supabase_migrations.schema_migrations, y después revisa lo que quedó.
// Sólo con el OK de Marcelo y el turno de Central; antes, el ensayo del día (ensayar-contrasena.mjs, con --sabotajes) tiene que decir «ENSAYO OK».
//
//   node docs/una-sola-cuenta/aplicar-contrasena.mjs            dice lo que haría; no toca nada
//   node docs/una-sola-cuenta/aplicar-contrasena.mjs --aplicar  la aplica (si ya estaba, se detiene sin cambiar nada)
//
// Vuelta atrás: contrasena_al_entrar_vuelta_atras.sql (primero las pantallas: sin la función, «Guardar y entrar» se queda en «falta un paso»).
import fs from 'node:fs';

const NOMBRE = 'una_sola_cuenta_contrasena_al_entrar';
const FUNCION = 'public.quitar_marca_de_temporal()';
const aqui = new URL('.', import.meta.url);
const base = fs.readFileSync(new URL('contrasena_al_entrar_base.sql', aqui), 'utf8').replace(/\r\n/g, '\n');
if (base.includes('$mig$')) throw new Error('la base trae «$mig$»: cambia el delimitador de abajo');
// la versión, como las otras: la hora UTC (20261128015630 fue el 27-nov 19:56 de León)
const VERSION = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);

const sql = `begin;
set local lock_timeout = '2s';
set local statement_timeout = '15s';
do $$ begin
  if exists (select 1 from supabase_migrations.schema_migrations where name = '${NOMBRE}') then
    raise exception 'YA APLICADA: % ya está en schema_migrations; no se cambió nada', '${NOMBRE}';
  end if;
end $$;
${base}
insert into supabase_migrations.schema_migrations (version, name, statements) values ('${VERSION}', '${NOMBRE}', array[$mig$${base}$mig$]);
commit;
select json_build_object(
  'version', (select version from supabase_migrations.schema_migrations where name = '${NOMBRE}'),
  'existe', to_regprocedure('${FUNCION}') is not null,
  'security_definer', (select prosecdef from pg_proc where oid = to_regprocedure('${FUNCION}')),
  'search_path', (select array_to_string(proconfig, ',') from pg_proc where oid = to_regprocedure('${FUNCION}')),
  'anon', has_function_privilege('anon', '${FUNCION}', 'execute'),
  'authenticated', has_function_privilege('authenticated', '${FUNCION}', 'execute'),
  'public', exists (select 1 from pg_proc p, aclexplode(p.proacl) a where p.oid = to_regprocedure('${FUNCION}') and a.grantee = 0),
  'marcas', (select count(*) from auth.users where raw_app_meta_data ? 'contrasena_temporal')
) as resultado;`;

if (!process.argv.includes('--aplicar')) {
  console.log(`Haría, en una transacción: la base (${base.split('\n').length} renglones: ${FUNCION}, sus permisos y su comentario) y su renglón en`);
  console.log(`schema_migrations (versión ${VERSION}, «${NOMBRE}»). Después revisa: que exista, security definer, search_path vacío,`);
  console.log('anon sin EXECUTE, authenticated con EXECUTE, public sin EXECUTE y cero marcas. Para aplicarla: --aplicar');
  process.exit(0);
}
if (!process.env.SUPABASE_ACCESS_TOKEN) { console.error('falta SUPABASE_ACCESS_TOKEN'); process.exit(1); }
const r = await fetch('https://api.supabase.com/v1/projects/uvhardaeooaxjrrgdjwa/database/query', {
  method: 'POST',
  headers: { Authorization: 'Bearer ' + process.env.SUPABASE_ACCESS_TOKEN, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: sql }),
});
const t = await r.text();
let res = null;
try { res = JSON.parse(t)?.[0]?.resultado ?? null; } catch { /* no es JSON: lo dice abajo */ }
if (!r.ok || !res) { console.log(`NO SE APLICÓ (HTTP ${r.status}): ${t.slice(0, 600)}`); process.exit(1); }
const bien = res.existe && res.security_definer && /search_path=("")?$/.test(res.search_path || '') && !res.anon && res.authenticated && !res.public && res.marcas === 0;
console.log(JSON.stringify(res, null, 1));
console.log(bien ? `APLICADA: versión ${res.version}, con los permisos que debe tener.` : 'APLICADA, PERO ALGO NO ESTÁ COMO DEBE (arriba): revisarlo antes de seguir.');
process.exit(bien ? 0 : 1);
