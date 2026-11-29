// «Contraseña al entrar» (29-nov-2026): el ensayo de contrasena_al_entrar_base.sql CONTRA PRODUCCIÓN, dentro de un DO que siempre truena: nada se
// queda (ni la función ni las dos cuentas de mentira que arma). Por la API de administración (SUPABASE_ACCESS_TOKEN), como q.mjs.
//
//   node docs/una-sola-cuenta/ensayar-contrasena.mjs            el ensayo: tiene que decir «ENSAYO OK»
//   node docs/una-sola-cuenta/ensayar-contrasena.mjs --sabotajes  cada sabotaje de la función tiene que hacerlo caer (si uno pasa, la prueba no ve)
//
// Las cuentas de mentira (ensayo-a@ y ensayo-b@contrasena.invalid) nacen y mueren en el DO, con una contraseña de 5 (como la temporal) puesta con
// crypt, y su marca como la pone poner_temporal.mjs. Se simula a cada una con request.jwt.claims y el rol authenticated (regla 22 de PrintFlow).
// Topes de la API: statement_timeout 15 s y lock_timeout 2 s; al final se revisa que no quedó nada.
import fs from 'node:fs';

const aqui = new URL('.', import.meta.url);
// sin los \r: en una copia con core.autocrlf el archivo llega con CRLF y las anclas de los sabotajes no se encontrarían
const base = fs.readFileSync(new URL('contrasena_al_entrar_base.sql', aqui), 'utf8').replace(/\r\n/g, '\n');

const SABOTAJES = {
  'sin la huella (quita la marca aunque siga la temporal)': [
    "if coalesce(v_marca ->> 'huella', '') <> '' and left(coalesce(v_hash, ''), 29) = v_marca ->> 'huella' then", 'if false then'],
  'quita la marca de todos': ['   where id = v_uid;\n\n  return \'quitada\';', '   where raw_app_meta_data ? \'contrasena_temporal\';\n\n  return \'quitada\';'],
  'abierta a anon': ['grant execute on function public.quitar_marca_de_temporal() to authenticated;', 'grant execute on function public.quitar_marca_de_temporal() to authenticated, anon;'],
  'sin security definer': ['language plpgsql\nsecurity definer\n', 'language plpgsql\n'],
  'borra todo el app_metadata': ["set raw_app_meta_data = raw_app_meta_data - 'contrasena_temporal',", "set raw_app_meta_data = '{}'::jsonb,"],
  'sin revisar que haya sesión': ["  if v_uid is null then\n    raise exception", "  if false then\n    raise exception"],
  'sin quitar a public': ['revoke all on function public.quitar_marca_de_temporal() from public, anon;', 'revoke all on function public.quitar_marca_de_temporal() from anon;'],
  'contesta quitada sin quitar': ["  update auth.users\n     set raw_app_meta_data = raw_app_meta_data - 'contrasena_temporal',", "  update auth.users\n     set raw_app_meta_data = raw_app_meta_data,"],
};

const pruebas = String.raw`
declare
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_r text;
  v_ok boolean;
  v_n int := 0;
  v_huella_b text;
  v_meta jsonb;
  claims_de constant text := '{"sub":"%s","role":"authenticated"}';
begin
  -- Dos cuentas de mentira, con una contraseña de 5 y la marca como la deja poner_temporal.mjs.
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', v_a, 'authenticated', 'authenticated', 'ensayo-a@contrasena.invalid', extensions.crypt('abcde', extensions.gen_salt('bf', 10)), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
         ('00000000-0000-0000-0000-000000000000', v_b, 'authenticated', 'authenticated', 'ensayo-b@contrasena.invalid', extensions.crypt('abcde', extensions.gen_salt('bf', 10)), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now());
  update auth.users
     set raw_app_meta_data = raw_app_meta_data || jsonb_build_object('contrasena_temporal', jsonb_build_object('huella', left(encrypted_password, 29), 'desde', now()))
   where id in (v_a, v_b);
  select raw_app_meta_data -> 'contrasena_temporal' ->> 'huella' into v_huella_b from auth.users where id = v_b;
  if v_huella_b !~ '^\$2[ab]\$10\$.{22}$' then raise exception 'ENSAYO FALLA 0: la huella no es costo y sal (%)', length(v_huella_b); end if;

  -- 1. A todavía con su temporal: no se quita.
  perform set_config('request.jwt.claims', format(claims_de, v_a), true);
  execute 'set local role authenticated';
  v_r := public.quitar_marca_de_temporal();
  execute 'reset role';
  if v_r is distinct from 'sigue_la_temporal' then raise exception 'ENSAYO FALLA 1: con la temporal contestó %', v_r; end if;
  if not exists (select 1 from auth.users where id = v_a and raw_app_meta_data ? 'contrasena_temporal') then raise exception 'ENSAYO FALLA 1b: se quitó la marca de quien sigue con la temporal'; end if;
  v_n := v_n + 1;

  -- 2. A pone la suya (como Auth: otro hash, otra sal) y la quita.
  update auth.users set encrypted_password = extensions.crypt('la-mia-nueva', extensions.gen_salt('bf', 10)) where id = v_a;
  perform set_config('request.jwt.claims', format(claims_de, v_a), true);
  execute 'set local role authenticated';
  v_r := public.quitar_marca_de_temporal();
  execute 'reset role';
  if v_r is distinct from 'quitada' then raise exception 'ENSAYO FALLA 2: después de cambiarla contestó %', v_r; end if;
  select raw_app_meta_data into v_meta from auth.users where id = v_a;
  if v_meta ? 'contrasena_temporal' then raise exception 'ENSAYO FALLA 2b: contestó quitada y la marca sigue'; end if;
  if v_meta ->> 'provider' is distinct from 'email' or v_meta -> 'providers' is distinct from '["email"]'::jsonb then raise exception 'ENSAYO FALLA 2c: se llevó el resto del app_metadata: %', v_meta; end if;
  v_n := v_n + 1;

  -- 3. Otra vez A: ya no hay marca.
  perform set_config('request.jwt.claims', format(claims_de, v_a), true);
  execute 'set local role authenticated';
  v_r := public.quitar_marca_de_temporal();
  execute 'reset role';
  if v_r is distinct from 'sin_marca' then raise exception 'ENSAYO FALLA 3: sin marca contestó %', v_r; end if;
  v_n := v_n + 1;

  -- 4. B no se tocó: la marca de B sigue, con su misma huella.
  if (select raw_app_meta_data -> 'contrasena_temporal' ->> 'huella' from auth.users where id = v_b) is distinct from v_huella_b then
    raise exception 'ENSAYO FALLA 4: la marca de B cambió o se quitó con lo de A';
  end if;
  perform set_config('request.jwt.claims', format(claims_de, v_b), true);
  execute 'set local role authenticated';
  v_r := public.quitar_marca_de_temporal();
  execute 'reset role';
  if v_r is distinct from 'sigue_la_temporal' then raise exception 'ENSAYO FALLA 4b: B con su temporal contestó %', v_r; end if;
  v_n := v_n + 1;

  -- 5. anon no la puede llamar.
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  v_ok := false;
  begin
    execute 'set local role anon';
    v_r := public.quitar_marca_de_temporal();
  exception when insufficient_privilege then v_ok := true;
  end;
  execute 'reset role';
  if not v_ok then raise exception 'ENSAYO FALLA 5: anon la pudo llamar (contestó %)', v_r; end if;
  v_n := v_n + 1;

  -- 6. Con el rol authenticated pero sin cuenta (sin sub): se niega.
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  v_ok := false;
  begin
    execute 'set local role authenticated';
    v_r := public.quitar_marca_de_temporal();
  exception when insufficient_privilege then v_ok := true;
  end;
  execute 'reset role';
  if not v_ok then raise exception 'ENSAYO FALLA 6: sin cuenta contestó %', v_r; end if;
  v_n := v_n + 1;

  -- 7. Una marca sin huella se quita (nadie se queda atorado).
  update auth.users set raw_app_meta_data = raw_app_meta_data || '{"contrasena_temporal":{"desde":"2026-11-29"}}'::jsonb where id = v_b;
  perform set_config('request.jwt.claims', format(claims_de, v_b), true);
  execute 'set local role authenticated';
  v_r := public.quitar_marca_de_temporal();
  execute 'reset role';
  if v_r is distinct from 'quitada' then raise exception 'ENSAYO FALLA 7: la marca sin huella contestó %', v_r; end if;
  v_n := v_n + 1;

  -- 8. Los permisos, como se quieren: authenticated sí; anon y public no; security definer con search_path vacío.
  if not has_function_privilege('authenticated', 'public.quitar_marca_de_temporal()', 'EXECUTE') then raise exception 'ENSAYO FALLA 8: authenticated no la puede llamar'; end if;
  if has_function_privilege('anon', 'public.quitar_marca_de_temporal()', 'EXECUTE') then raise exception 'ENSAYO FALLA 8b: anon la puede llamar'; end if;
  if exists (select 1 from pg_proc p, aclexplode(p.proacl) a where p.oid = 'public.quitar_marca_de_temporal()'::regprocedure and a.grantee = 0) then raise exception 'ENSAYO FALLA 8c: public la puede llamar'; end if;
  if not (select prosecdef from pg_proc where oid = 'public.quitar_marca_de_temporal()'::regprocedure) then raise exception 'ENSAYO FALLA 8d: no es security definer'; end if;
  if not (select coalesce('search_path=""' = any(proconfig), false) from pg_proc where oid = 'public.quitar_marca_de_temporal()'::regprocedure) then raise exception 'ENSAYO FALLA 8e: sin search_path vacío'; end if;
  v_n := v_n + 1;

  raise exception 'ENSAYO OK: % de 8 (las cuentas de mentira y la función se deshacen)', v_n;
end`;

const armar = (sql) => `set statement_timeout = '15s'; set lock_timeout = '2s';\ndo $ensayo$\n${pruebas.replace('begin\n', 'begin\n' + sql.replace(/^--.*$/gm, '') + '\n')}\n$ensayo$;`;

async function correr(sql) {
  const r = await fetch('https://api.supabase.com/v1/projects/uvhardaeooaxjrrgdjwa/database/query', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.SUPABASE_ACCESS_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const t = await r.text();
  const m = /ENSAYO (OK|FALLA)[^"\\]*/.exec(t);
  return { status: r.status, dijo: m ? m[0] : t.slice(0, 400) };
}

async function quedoAlgo() {
  const r = await fetch('https://api.supabase.com/v1/projects/uvhardaeooaxjrrgdjwa/database/query', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.SUPABASE_ACCESS_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: "select (select count(*) from auth.users where email like '%@contrasena.invalid') as cuentas, (select count(*) from pg_stat_activity where state like 'idle in transaction%') as transacciones_abiertas" }),
  });
  return r.text();
}

const contar = (s, a) => s.split(a).length - 1;
if (process.argv.includes('--sabotajes')) {
  let bien = 0;
  for (const [nombre, [ancla, cambio]] of Object.entries(SABOTAJES)) {
    if (contar(base, ancla) !== 1) { console.log(`ANCLA ${nombre}: aparece ${contar(base, ancla)} veces`); process.exitCode = 1; continue; }
    const { dijo } = await correr(armar(base.replace(ancla, cambio)));
    const cayo = !/^ENSAYO OK/.test(dijo);
    if (cayo) bien++;
    console.log(`${cayo ? 'cae ' : 'PASA'} | ${nombre} | ${dijo.slice(0, 160)}`);
  }
  console.log(`sabotajes: ${bien} de ${Object.keys(SABOTAJES).length} caen`);
  if (bien !== Object.keys(SABOTAJES).length) process.exitCode = 1;
} else {
  const { status, dijo } = await correr(armar(base));
  console.log(status, dijo);
  if (!/^ENSAYO OK/.test(dijo)) process.exitCode = 1;
}
console.log('después:', await quedoAlgo());
