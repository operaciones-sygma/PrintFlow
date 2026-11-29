// «Contraseña al entrar» (29-nov-2026): pone LA MISMA contraseña temporal a las cuentas de la lista, cada una con su marca
// (raw_app_meta_data.contrasena_temporal = {huella, desde}), en UN UPDATE de producción por la API de administración (SUPABASE_ACCESS_TOKEN).
// Con la marca, cada una de las cinco apps le pide a esa persona escoger la suya en cuanto entra («Pon tu contraseña nueva»).
//
// 🔒 LA TEMPORAL NO SE ESCRIBE EN NINGÚN LADO (Marcelo, 29-nov). Llega en la variable TEMPORAL o por la entrada estándar, sólo se cifra aquí
// (bcrypt, costo 10, el de Auth, con otra sal en cada cuenta) y nunca se imprime. A la base sólo llegan los hashes, en un UPDATE de primer nivel:
// pg_stat_statements guarda sus constantes como $1 y log_statement=ddl no lo anota (medido el 29-nov). Un DO sí se guardaría entero: no usar DO.
//
// Antes: la base aplicada (quitar_marca_de_temporal, aplicar-contrasena.mjs) y las cinco apps en producción con la pantalla; el OK de Marcelo y
// el turno de Central. Marcelo, primero la suya: entra con la temporal, pone la suya y sólo entonces las demás.
//
//   node docs/una-sola-cuenta/poner_temporal.mjs correo1 correo2 …            cómo está cada cuenta (sólo lee; no pide la temporal)
//   TEMPORAL=… node docs/una-sola-cuenta/poner_temporal.mjs --aplicar correo1 …   la pone (o: … | node … --aplicar correo1 …)
//
// Quien está adentro no sale: la marca le llega al renovarse su sesión (cada hora) y ahí le sale la pantalla; para ponerla nueva no le pide la
// temporal. Quien no está adentro entra con la temporal. Cómo va: medir-temporal.sql. Para quitarle la marca a alguien sin cambiar su contraseña:
//   update auth.users set raw_app_meta_data = raw_app_meta_data - 'contrasena_temporal' where email = '…';   (su contraseña sigue siendo la temporal)
import fs from 'node:fs';
import { createRequire } from 'node:module';

const API = 'https://api.supabase.com/v1/projects/uvhardaeooaxjrrgdjwa/database/query';
const args = process.argv.slice(2);
const aplicar = args.includes('--aplicar');
const correos = [...new Set(args.filter((a) => !a.startsWith('--')).map((c) => c.trim().toLowerCase()))];
if (!correos.length) { console.error('falta la lista de correos (nombre@sygma.mx …)'); process.exit(1); }
const malos = correos.filter((c) => !/^[a-z0-9._-]+@sygma\.mx$/.test(c));
if (malos.length) { console.error(`sólo cuentas @sygma.mx (sin comillas ni espacios): ${malos.join(', ')}`); process.exit(1); }
if (!process.env.SUPABASE_ACCESS_TOKEN) { console.error('falta SUPABASE_ACCESS_TOKEN'); process.exit(1); }

async function consulta(sql) {
  const r = await fetch(API, { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.SUPABASE_ACCESS_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) });
  const t = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${t.slice(0, 400)}`);
  return JSON.parse(t);
}
const lista = correos.map((c) => `'${c}'`).join(', ');

// Cómo está cada cuenta (sólo lee): si existe, si ya trae la marca, cuándo entró, sus sesiones y en qué apps tiene perfil.
const como = await consulta(`select c.correo, u.id is not null as existe, u.raw_app_meta_data ? 'contrasena_temporal' as con_marca,
       to_char(u.last_sign_in_at at time zone 'America/Mexico_City', 'DD-MM HH24:MI') as entro,
       (select count(*) from auth.sessions s where s.user_id = u.id) as sesiones,
       exists (select 1 from cobranza.users x where x.id = u.id) as cobranza,
       exists (select 1 from public.users x where x.user_id = u.id) as printflow,
       exists (select 1 from public.cotz_users x where x.user_id = u.id) as cotizador
  from unnest(array[${lista}]) as c(correo)
  left join auth.users u on u.email = c.correo and u.deleted_at is null
 order by c.correo`);
for (const x of como) console.log(`${x.existe ? '  ' : '❌'} ${x.correo.padEnd(28)} ${x.existe ? `marca ${x.con_marca ? 'YA' : 'no'} · entró ${x.entro || 'nunca'} · ${x.sesiones} sesiones · ${['cobranza', 'printflow', 'cotizador'].filter((k) => x[k]).join(', ') || 'sin perfil en cobranza, printflow ni el cotizador'}` : 'NO EXISTE'}`);
if (como.some((x) => !x.existe)) { console.error('\nhay correos que no existen: no se pone nada'); process.exit(1); }
if (!aplicar) { console.log('\n(sólo leí; para ponerla: TEMPORAL=… y --aplicar)'); process.exit(0); }

let temporal = process.env.TEMPORAL;
if (!temporal && !process.stdin.isTTY) temporal = fs.readFileSync(0, 'utf8').replace(/\r?\n$/, '');
if (!temporal) { console.error('falta la temporal (TEMPORAL=… o por la entrada estándar); no se imprime ni se guarda'); process.exit(1); }
if (temporal.length < 4 || /\s/.test(temporal)) { console.error('la temporal no se ve bien (muy corta o con espacios): no se puso'); process.exit(1); }

let bcrypt;
try { bcrypt = (await import('bcryptjs')).default; } catch { bcrypt = createRequire('C:/Users/Marcelo/claude-navegador/package.json')('bcryptjs'); }
const hashes = correos.map((c) => [c, bcrypt.hashSync(temporal, 10)]);   // otra sal en cada cuenta
temporal = null;
if (!hashes.every(([, h]) => /^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/.test(h))) { console.error('el cifrado no salió como el de Auth: no se puso'); process.exit(1); }

const valores = hashes.map(([c, h]) => `('${c}', '${h}')`).join(', ');
const puestas = await consulta(`update auth.users u
   set encrypted_password = v.hash,
       raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb)
         || jsonb_build_object('contrasena_temporal', jsonb_build_object('huella', left(v.hash, 29), 'desde', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))),
       updated_at = now()
  from (values ${valores}) as v(correo, hash)
 where u.email = v.correo and u.deleted_at is null
returning u.email as correo, left(u.encrypted_password, 29) = u.raw_app_meta_data -> 'contrasena_temporal' ->> 'huella' as con_su_huella`);
for (const x of puestas) console.log(`${x.con_su_huella ? '✅' : '❌'} ${x.correo}`);
const bien = puestas.length === correos.length && puestas.every((x) => x.con_su_huella);
console.log(bien ? `\nPUESTA en ${puestas.length} cuentas, cada una con su marca.` : `\nALGO NO QUEDÓ: ${puestas.length} de ${correos.length}. Revisarlo con medir-temporal.sql.`);
process.exit(bien ? 0 : 1);
