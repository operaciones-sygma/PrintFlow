// «Contraseña al entrar» (29-nov-2026): la prueba de src/lib/contrasenaNueva.js, IGUAL en las cinco apps de SYGMA (CobranzaFlow, PrintFlow,
// Almacén, Contabilidad y el Cotizador). Cada caso afirma lo que le debe pasar a quien pone su contraseña nueva, con un Auth y una base de
// mentira que contestan como GoTrue v2.199.0 y PostgREST (los errores, como los arma supabase-js 2.10x).
// Uso: node scripts/probar-contrasena-nueva.mjs   (una línea PASA/FALLA por caso; sale con 1 si alguno falla)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as m from '../src/lib/contrasenaNueva.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
// La huella del módulo (sin finales de línea): la misma en las cinco. Si lo cambias, cópialo a las cinco y pon aquí la huella nueva en las cinco
// (cn-99 dice cuál salió).
const HUELLA = 'da39602615fc1d20';   // 29-nov-2026: la primera (v3.7.1062 de CobranzaFlow)
const res = [];
const ok = (id, cond, desc, detalle = '') => res.push(`${cond ? 'PASA ' : 'FALLA'} ${id} ${desc}${cond ? '' : '  · ' + detalle}`);
const J = (x) => JSON.stringify(x);

// Los errores, como los entrega supabase-js
const DEBIL = { name: 'AuthWeakPasswordError', code: 'weak_password', status: 422, message: 'Password should be at least 6 characters.', reasons: ['length'] };
const LA_MISMA = { name: 'AuthApiError', code: 'same_password', status: 422, message: 'New password should be different from the old password.' };
const SIN_RED = { name: 'AuthRetryableFetchError', status: 0, message: 'Failed to fetch' };
const RPC_SIN_RED = { data: null, error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' }, status: 0 };
const RPC_NO_DEJA = { data: null, error: { code: '42501', message: 'permission denied for function quitar_marca_de_temporal', details: null, hint: null }, status: 403 };
const RPC = (data) => ({ data, error: null, status: 200 });
const SIN_MARCA = { id: 'u1', email: 'karla@sygma.mx', app_metadata: { provider: 'email' } };
const CON_MARCA = { id: 'u1', email: 'karla@sygma.mx', app_metadata: { provider: 'email', contrasena_temporal: { huella: '$2a$10$xxxxxxxxxxxxxxxxxxxxxx', desde: '2026-11-29T20:00:00Z' } } };
const RENOVADA = { data: { session: { user: SIN_MARCA }, user: SIN_MARCA }, error: null };

// Un sb de mentira: cada llamada toma la siguiente respuesta de su lista (una función: la llama, y si truena, truena) y se anota.
function mentira(plan) {
  const llamadas = [];
  const sig = (lista, que) => {
    const r = (plan[lista] || []).shift();
    if (r === undefined) throw new Error(`${que}: no estaba en el plan`);
    return typeof r === 'function' ? r() : r;
  };
  const sb = {
    auth: {
      updateUser: async (a) => { llamadas.push(['updateUser', a?.password]); return sig('cambiar', 'updateUser'); },
      refreshSession: async () => { llamadas.push(['refresh']); return sig('renovar', 'refreshSession'); },
    },
    schema: (s) => ({ rpc: async (f, args) => { llamadas.push(['rpc', s, f, args ?? null]); return sig('marca', 'rpc'); } }),
  };
  return { sb, llamadas, nombres: () => llamadas.map((l) => l[0]).join(',') };
}
const sinEsperar = () => Promise.resolve();

// ── la marca ──
ok('cn-01', m.MARCA === 'contrasena_temporal' && m.traeLaMarca(CON_MARCA) && !m.traeLaMarca(SIN_MARCA) && !m.traeLaMarca(null) && !m.traeLaMarca({})
  && !m.traeLaMarca({ app_metadata: { contrasena_temporal: null } }) && !m.traeLaMarca({ app_metadata: { contrasena_temporal: false } }),
  'la marca es app_metadata.contrasena_temporal: con ella sale la pantalla; sin cuenta, sin app_metadata o en null, no');

// ── lo que se revisa antes de mandarla ──
const r = m.revisar;
ok('cn-02', r('', '')?.campo === 'nueva' && r(null, null)?.campo === 'nueva', 'vacía: se pide en «Contraseña nueva»', J(r('', '')));
ok('cn-03', r('abcde', 'abcde')?.campo === 'nueva' && /al menos 6/.test(r('abcde', 'abcde').texto) && /lleva 5/.test(r('abcde', 'abcde').texto),
  'con 5 (como la temporal) no: dice el mínimo de Auth y cuántas lleva', J(r('abcde', 'abcde')));
ok('cn-04', r('abcdef', 'abcdef') === null, 'con 6 y las dos iguales, pasa', J(r('abcdef', 'abcdef')));
ok('cn-05', r('abcdef', 'abcdeg')?.campo === 'otraVez' && r('abcdef', '')?.campo === 'otraVez', 'distintas, o sin la segunda: se marca «Escríbela otra vez»');
ok('cn-06', r(' abcdef', ' abcdef')?.campo === 'nueva' && r('abcdef ', 'abcdef ')?.campo === 'nueva' && r('mi clave', 'mi clave') === null,
  'un espacio al principio o al final no (no se ve); en medio, sí');
ok('cn-07', r('ñandú1', 'ñandú1') === null && r('ñandú', 'ñandú')?.campo === 'nueva',
  'las letras con acento cuentan como una para el mínimo, como en Auth (ñandú = 5)');
ok('cn-08', r('😀😀😀😀😀😀', '😀😀😀😀😀😀') === null && r('😀😀😀😀😀', '😀😀😀😀😀')?.campo === 'nueva', 'un emoji cuenta como uno para el mínimo');
ok('cn-09', r('a'.repeat(72), 'a'.repeat(72)) === null && /demasiado larga/.test(r('a'.repeat(73), 'a'.repeat(73))?.texto || '')
  && r('á'.repeat(36), 'á'.repeat(36)) === null && /demasiado larga/.test(r('á'.repeat(37), 'á'.repeat(37))?.texto || ''),
  'el máximo son 72 bytes, como Auth: 72 letras sin acento sí, 73 no; 36 con acento sí, 37 no');
ok('cn-10', r('كلمة سر قوية', 'كلمة سر قوية') === null && r('pass\tword', 'pass\tword') === null, 'texto de derecha a izquierda y un tabulador en medio, pasan (Auth los acepta)');

// ── lo que contestó Auth, en palabras ──
const q = m.queDijoAuth;
ok('cn-11', q(DEBIL).campo === 'nueva' && /al menos 6/.test(q(DEBIL).texto)
  && /al menos 8/.test(q({ ...DEBIL, message: 'Password should be at least 8 characters.' }).texto),
  'débil por largo: dice el mínimo que diga Auth (si mañana sube, la pantalla lo dice igual)', J(q(DEBIL)));
ok('cn-12', /conocidas/.test(q({ ...DEBIL, reasons: ['pwned'], message: 'Password is known to be weak and easy to guess, please choose a different one.' }).texto)
  && /tipo de letra/.test(q({ ...DEBIL, reasons: ['characters'], message: 'Password should contain at least one character of each: abc.' }).texto),
  'débil por conocida o por tipos de letra: cada una con lo suyo');
ok('cn-13', q(LA_MISMA).campo === 'nueva' && /temporal/.test(q(LA_MISMA).texto), 'la misma: es la temporal, que escoja otra');
ok('cn-14', q({ name: 'AuthApiError', code: 'reauthentication_needed', status: 400, message: 'Password update requires reauthentication' }).tipo === 'volver-a-entrar',
  'si Auth pide volver a entrar (sesión de más de 24 h con «Secure password change»), lo dice y ofrece salir');
ok('cn-15', q(SIN_RED).tipo === 'red' && /se queda/.test(q(SIN_RED).texto) && q({ name: 'AuthRetryableFetchError', status: 503, message: '' }).tipo === 'red',
  'sin red o el servidor caído: no es «contraseña mala»; lo escrito se queda');
ok('cn-16', q({ name: 'AuthApiError', code: 'over_request_rate_limit', status: 429, message: 'x' }).tipo === 'espera'
  && q({ name: 'AuthSessionMissingError', status: 400, message: 'Auth session missing!' }).tipo === 'sesion-cerrada'
  && q({ name: 'AuthApiError', code: 'session_not_found', status: 403, message: 'x' }).tipo === 'sesion-cerrada',
  'demasiados intentos, y la sesión que se cerró, cada uno con su texto');
ok('cn-17', q({ name: 'AuthApiError', code: 'validation_failed', status: 400, message: 'Password cannot be longer than 72 characters' }).campo === 'nueva'
  && q({ name: 'Error', message: 'algo raro' }).tipo === 'otro' && q(null) === null, 'la de más de 72 y una desconocida tampoco truenan');

// ── un paso completo ──
const pasa = async (id, desc, plan, p, revisarFn) => {
  const t = mentira(plan);
  let salida, error;
  try { salida = await m.ponerLaMia(t.sb, { esperar: sinEsperar, ...p }); } catch (e) { error = e; }
  const bien = !error && revisarFn(salida, t);
  ok(id, bien, desc, error ? 'tronó: ' + error.message : J({ salida, llamadas: t.llamadas }));
  return salida;
};
await pasa('cn-20', 'lo normal: cambia la contraseña, quita la marca y renueva la sesión, en ese orden y una vez cada una',
  { cambiar: [{ data: { user: CON_MARCA }, error: null }], marca: [RPC('quitada')], renovar: [RENOVADA] },
  { nueva: 'mi-nueva-1', otraVez: 'mi-nueva-1' },
  (s, t) => s.ok && t.nombres() === 'updateUser,rpc,refresh' && t.llamadas[0][1] === 'mi-nueva-1' && t.llamadas[1][1] === 'public'
    && t.llamadas[1][2] === 'quitar_marca_de_temporal' && t.llamadas[1][3] === null && s.user?.email === 'karla@sygma.mx' && !m.traeLaMarca(s.user));
await pasa('cn-21', 'mal escrita (5 o distintas): no le pregunta nada a nadie', {}, { nueva: 'abcde', otraVez: 'abcde' },
  (s, t) => !s.ok && s.paso === 'revisar' && t.llamadas.length === 0);
await pasa('cn-22', 'Auth la rechaza por débil: no se quita la marca ni se renueva',
  { cambiar: [{ data: null, error: DEBIL }] }, { nueva: 'abcdef', otraVez: 'abcdef' },
  (s, t) => !s.ok && s.paso === 'cambiar' && s.falla.campo === 'nueva' && !s.yaCambio && t.nombres() === 'updateUser');
await pasa('cn-23', '«la misma» sin un corte de red antes: es la temporal (o la de siempre), no se toma por buena',
  { cambiar: [{ data: null, error: LA_MISMA }] }, { nueva: 'abcdefg', otraVez: 'abcdefg' },
  (s, t) => !s.ok && /temporal/.test(s.falla.texto) && t.nombres() === 'updateUser');
const cortada = await pasa('cn-24', 'se corta la red al mandarla: lo dice, y se acuerda de cuál mandó',
  { cambiar: [{ data: null, error: SIN_RED }] }, { nueva: 'la-que-mande', otraVez: 'la-que-mande' },
  (s) => !s.ok && s.falla.tipo === 'red' && s.deRedCon === 'la-que-mande' && !s.yaCambio);
await pasa('cn-25', 'la repite y Auth dice «la misma»: sí había llegado; sigue con la marca y la sesión, sin pedirla otra vez',
  { cambiar: [{ data: null, error: LA_MISMA }], marca: [RPC('quitada')], renovar: [RENOVADA] },
  { nueva: 'la-que-mande', otraVez: 'la-que-mande', deRedCon: cortada?.deRedCon },
  (s, t) => s.ok && t.nombres() === 'updateUser,rpc,refresh');
await pasa('cn-26', 'tras el corte escribe OTRA y Auth dice «la misma»: ésa es la temporal, no se toma por buena',
  { cambiar: [{ data: null, error: LA_MISMA }] }, { nueva: 'otra-distinta', otraVez: 'otra-distinta', deRedCon: 'la-que-mande' },
  (s, t) => !s.ok && s.falla.campo === 'nueva' && t.nombres() === 'updateUser');
const marcaSinRed = await pasa('cn-27', 'la marca no se quita por la red: 3 intentos y «ya quedó, falta un paso»; la contraseña no se vuelve a mandar',
  { cambiar: [{ data: {}, error: null }], marca: [RPC_SIN_RED, RPC_SIN_RED, RPC_SIN_RED] }, { nueva: 'mi-nueva-1', otraVez: 'mi-nueva-1' },
  (s, t) => !s.ok && s.paso === 'marca' && s.yaCambio && s.falla.tipo === 'falta-un-paso' && /ya quedó/.test(s.falla.texto) && t.nombres() === 'updateUser,rpc,rpc,rpc');
await pasa('cn-28', '«Reintentar» después de eso: sólo la marca y la sesión, sin updateUser',
  { marca: [RPC('quitada')], renovar: [RENOVADA] }, { nueva: 'mi-nueva-1', otraVez: 'mi-nueva-1', yaCambio: marcaSinRed?.yaCambio },
  (s, t) => s.ok && t.nombres() === 'rpc,refresh');
await pasa('cn-29', 'la red vuelve al segundo intento de la marca: entra sin que la persona haga nada',
  { cambiar: [{ data: {}, error: null }], marca: [RPC_SIN_RED, RPC('quitada')], renovar: [RENOVADA] }, { nueva: 'mi-nueva-1', otraVez: 'mi-nueva-1' },
  (s, t) => s.ok && t.nombres() === 'updateUser,rpc,rpc,refresh');
await pasa('cn-30', 'la base no deja quitar la marca (42501, o la función que no está): «ya quedó» y que le avise a Marcelo; no lo repite tres veces',
  { cambiar: [{ data: {}, error: null }], marca: [RPC_NO_DEJA] }, { nueva: 'mi-nueva-1', otraVez: 'mi-nueva-1' },
  (s, t) => !s.ok && s.yaCambio && s.falla.tipo === 'falta-un-paso' && /Marcelo/.test(s.falla.texto) && t.nombres() === 'updateUser,rpc');
await pasa('cn-31', 'la base dice que sigue la temporal: que la escriba otra vez (no se queda en «ya quedó»)',
  { cambiar: [{ data: {}, error: null }], marca: [RPC('sigue_la_temporal')] }, { nueva: 'mi-nueva-1', otraVez: 'mi-nueva-1' },
  (s) => !s.ok && !s.yaCambio && s.falla.campo === 'nueva');
await pasa('cn-32', 'ya no había marca (la quitó otra app): está bien, renueva y entra',
  { cambiar: [{ data: {}, error: null }], marca: [RPC('sin_marca')], renovar: [RENOVADA] }, { nueva: 'mi-nueva-1', otraVez: 'mi-nueva-1' },
  (s) => s.ok);
await pasa('cn-33', 'no se pudo renovar por la red: «ya quedó, falta un paso»; al reintentar, sólo marca y sesión',
  { cambiar: [{ data: {}, error: null }], marca: [RPC('quitada')], renovar: [{ data: { session: null }, error: SIN_RED }] }, { nueva: 'mi-nueva-1', otraVez: 'mi-nueva-1' },
  (s) => !s.ok && s.paso === 'renovar' && s.yaCambio && s.falla.tipo === 'falta-un-paso');
await pasa('cn-34', 'al renovar, la sesión ya no existe: «ya quedó; vuelve a entrar con la nueva»',
  { cambiar: [{ data: {}, error: null }], marca: [RPC('quitada')], renovar: [{ data: { session: null }, error: { name: 'AuthApiError', code: 'refresh_token_not_found', status: 400, message: 'Invalid Refresh Token: Refresh Token Not Found' } }] },
  { nueva: 'mi-nueva-1', otraVez: 'mi-nueva-1' },
  (s) => !s.ok && s.falla.tipo === 'sesion-cerrada' && /ya quedó/.test(s.falla.texto));
await pasa('cn-35', 'si updateUser TRUENA (no contesta con error) tampoco se cae la pantalla',
  { cambiar: [() => { throw new TypeError('Failed to fetch'); }] }, { nueva: 'mi-nueva-1', otraVez: 'mi-nueva-1' },
  (s) => !s.ok && s.falla.tipo === 'red');
await pasa('cn-36', 'si la llamada a la marca TRUENA, cuenta como la red: tres intentos',
  { cambiar: [{ data: {}, error: null }], marca: [() => { throw new TypeError('Failed to fetch'); }, () => { throw new TypeError('Failed to fetch'); }, () => { throw new TypeError('Failed to fetch'); }] },
  { nueva: 'mi-nueva-1', otraVez: 'mi-nueva-1' },
  (s, t) => !s.ok && s.falla.tipo === 'falta-un-paso' && t.nombres() === 'updateUser,rpc,rpc,rpc');

// ── la marca sola: quitarMarca ──
{
  const t = mentira({ marca: [RPC_SIN_RED, RPC_SIN_RED, RPC_SIN_RED] });
  const esperas = [];
  const q3 = await m.quitarMarca(t.sb, { esperar: (ms) => { esperas.push(ms); return Promise.resolve(); } });
  ok('cn-40', q3.error && t.llamadas.length === 3 && J(esperas) === J([1000, 2000]), 'tres intentos, a 1 s y a 2 s', J({ esperas, n: t.llamadas.length }));
  const t1 = mentira({ marca: [RPC_SIN_RED] });
  const q1 = await m.quitarMarca(t1.sb, { intentos: 1 });
  ok('cn-41', q1.error && t1.llamadas.length === 1, 'con un intento (lo que hace al abrir la pantalla), uno');
  const t5 = mentira({ marca: [{ data: null, error: { code: '', message: '<html>502</html>' }, status: 502 }, RPC('quitada')] });
  const q5 = await m.quitarMarca(t5.sb, { esperar: sinEsperar });
  ok('cn-42', q5.data === 'quitada' && t5.llamadas.length === 2, 'un 502 del servidor también se repite');
}

// ── guardar en el navegador, sin navegador: no truena ──
ok('cn-50', (await m.guardarEnElNavegador('karla@sygma.mx', 'x')) === false, 'sin navegador (Node), guardarEnElNavegador contesta false sin tronar');
{
  const antes = { w: globalThis.window, n: Object.getOwnPropertyDescriptor(globalThis, 'navigator') };
  const guardadas = [];
  globalThis.window = { PasswordCredential: function PasswordCredential(d) { this.id = d.id; this.password = d.password; } };
  Object.defineProperty(globalThis, 'navigator', { value: { credentials: { store: async (c) => { guardadas.push([c.id, c.password]); } } }, configurable: true });
  const g = await m.guardarEnElNavegador('karla@sygma.mx', 'mi-nueva-1');
  ok('cn-51', g === true && J(guardadas) === J([['karla@sygma.mx', 'mi-nueva-1']]), 'con Credential Management, se la ofrece al navegador con el correo como usuario', J(guardadas));
  Object.defineProperty(globalThis, 'navigator', { value: { credentials: { store: () => new Promise(() => {}) } }, configurable: true });
  const t0 = Date.now();
  const g2 = await m.guardarEnElNavegador('karla@sygma.mx', 'mi-nueva-1');
  ok('cn-52', g2 === true && Date.now() - t0 < 2500, 'si el navegador no contesta, no se queda esperando (1.5 s)', `${Date.now() - t0} ms`);
  globalThis.window = antes.w;
  if (antes.n) Object.defineProperty(globalThis, 'navigator', antes.n); else delete globalThis.navigator;
}

// ── la misma en las cinco ──
const sinCR = (f) => fs.readFileSync(path.join(AQUI, f), 'utf8').replace(/\r\n/g, '\n');
const huella = crypto.createHash('sha256').update(sinCR('../src/lib/contrasenaNueva.js')).digest('hex').slice(0, 16);
ok('cn-99', huella === HUELLA, 'src/lib/contrasenaNueva.js es el mismo que en las otras cuatro apps (su huella)', `salió ${huella}; si lo cambiaste a propósito, cópialo a las cinco y pon esa huella en las cinco`);

for (const x of res) console.log(x);
const mal = res.filter((x) => x.startsWith('FALLA')).length;
console.log(mal ? `\n${mal} de ${res.length} mal` : `\n✅ ${res.length} casos en verde`);
process.exit(mal ? 1 : 0);
