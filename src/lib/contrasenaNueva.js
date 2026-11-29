// «Contraseña al entrar» (29-nov-2026): pon tu contraseña nueva. ESTE ARCHIVO ES EL MISMO en CobranzaFlow, PrintFlow, Almacén, Contabilidad y el
// Cotizador (src/lib/contrasenaNueva.js; en el Cotizador, app/src/lib/): su prueba compara la huella, así que si se cambia, se cambia en las cinco.
// Cada app pone su pantalla con sus colores; lo que decide qué pasa está aquí.
//
// Marcelo, 27-nov: la misma contraseña temporal para todos y que, la primera vez que entren, cada app les pida escoger la suya; que la compu la
// recuerde y que las veces siguientes sea una entrada normal. Lo de la base y el porqué, en PrintFlow/docs/una-sola-cuenta/LEEME.md, «Contraseñas».
//
// · LA MARCA: raw_app_meta_data.contrasena_temporal ({ huella, desde }) de la cuenta. La pone el mismo UPDATE que pone la temporal y llega en la
//   sesión (session.user.app_metadata): nadie le pregunta a la base para saber si la trae. La persona no la puede tocar.
// · A quien ya está adentro le sale al abrir la app (getUser, que trae lo de la base) o al renovarse la sesión (cada hora): no se saca a nadie.
// · Lo que Auth hace al cambiarla (GoTrue v2.199.0, leído en su código el 29-nov): pide mínimo 6 caracteres y hasta 72 bytes, no deja la misma, no
//   pide la de ahora, y CIERRA LAS OTRAS SESIONES de esa cuenta (otras apps, otros equipos): ahí se vuelve a entrar con la nueva. La de aquí sigue.
// · Después de cambiarla: public.quitar_marca_de_temporal() (sólo la quita si la contraseña ya no es la temporal) y refreshSession, para que la
//   marca deje de llegar. Si algo de eso falla, la contraseña ya quedó: «Reintentar» repite sólo lo que falta, no la vuelve a cambiar.
// · El correo va en una casilla autocomplete="username" y la nueva en new-password: el navegador ofrece guardarla. Además se le pide con
//   navigator.credentials.store, donde existe (Chrome y Edge).
import { useCallback, useEffect, useRef, useState } from 'react';

export const MARCA = 'contrasena_temporal';
export const MINIMO = 6;          // el de Auth, medido el 29-nov-2026: «Password should be at least 6 characters.»
export const MAXIMO_BYTES = 72;   // Auth no acepta más (bcrypt); cuenta bytes: una letra con acento son 2

export const traeLaMarca = (user) => {
  const m = user?.app_metadata?.[MARCA];
  return m != null && m !== false;
};

const caracteres = (s) => Array.from(String(s)).length;              // como Auth cuenta el mínimo (runas)
const bytesDe = (s) => new TextEncoder().encode(String(s)).length;   // como Auth cuenta el máximo

// Lo que se revisa antes de mandarla. null: está bien. Si no, { campo: 'nueva' | 'otraVez', texto }.
export function revisar(nueva, otraVez) {
  const n = String(nueva ?? '');
  if (!n) return { campo: 'nueva', texto: 'Escribe tu contraseña nueva.' };
  if (/^\s|\s$/.test(n)) return { campo: 'nueva', texto: 'Que no empiece ni termine con un espacio: no se ve, y otro día no te dejaría entrar.' };
  const largo = caracteres(n);
  if (largo < MINIMO) return { campo: 'nueva', texto: `Tiene que tener al menos ${MINIMO} caracteres (lleva ${largo}).` };
  if (bytesDe(n) > MAXIMO_BYTES) return { campo: 'nueva', texto: `Es demasiado larga: hasta ${MAXIMO_BYTES} letras sin acento (una con acento o un emoji cuenta por dos o más).` };
  const o = String(otraVez ?? '');
  if (!o) return { campo: 'otraVez', texto: 'Escríbela otra vez, para confirmarla.' };
  if (o !== n) return { campo: 'otraVez', texto: 'Las dos no son iguales. Escríbela otra vez.' };
  return null;
}

export const esDeRed = (e) => !!e && (e.name === 'AuthRetryableFetchError' || e.status === 0 || (e.status >= 500 && e.status < 600)
  || /failed to fetch|fetch failed|networkerror|network request failed|load failed/i.test(String(e.message || '')));
const esSesionCerrada = (e) => !!e && (e.name === 'AuthSessionMissingError' || e.code === 'session_not_found' || e.code === 'refresh_token_not_found'
  || e.code === 'refresh_token_already_used' || e.status === 401 || e.status === 403);

export const FALTA_UN_PASO = 'Tu contraseña nueva ya quedó guardada. Falta un paso para entrar: dale «Reintentar».';
export const FALTA_UN_PASO_AVISA = 'Tu contraseña nueva ya quedó guardada, pero el sistema no dejó terminar el último paso. Dale «Reintentar»; si sigue, avísale a Marcelo.';
export const YA_QUEDO_VUELVE_A_ENTRAR = 'Tu contraseña nueva ya quedó guardada, pero tu sesión se cerró. Vuelve a entrar con la nueva.';

// Lo que contestó Auth al cambiarla, dicho para quien la escribe. { campo?, tipo?, texto }.
export function queDijoAuth(error) {
  if (!error) return null;
  const code = error.code || error.error_code || '';
  const msg = String(error.message || error.msg || '');
  if (code === 'weak_password' || error.name === 'AuthWeakPasswordError') {
    const razones = error.reasons || error.weak_password?.reasons || [];
    if (razones.includes('pwned')) return { campo: 'nueva', texto: 'Esa contraseña es de las más conocidas y fáciles de adivinar. Escoge otra.' };
    const m = /at least (\d+) characters/i.exec(msg);
    if (razones.includes('length') || m) return { campo: 'nueva', texto: `Tiene que tener al menos ${m ? m[1] : MINIMO} caracteres.` };
    if (razones.includes('characters')) return { campo: 'nueva', texto: 'Le falta algún tipo de letra que pide el sistema (mayúsculas, minúsculas, números o signos). Escoge otra.' };
    return { campo: 'nueva', texto: 'El sistema no la aceptó por débil. Escoge otra, más larga.' };
  }
  if (code === 'same_password') return { campo: 'nueva', texto: 'Ésa es la contraseña temporal. Escoge otra que sólo sepas tú.' };
  if (code === 'reauthentication_needed') return { tipo: 'volver-a-entrar', texto: 'Para cambiarla, el sistema pide que vuelvas a entrar. Sal, entra otra vez con la contraseña que te dio Marcelo y aquí te la vuelve a pedir.' };
  if (code === 'validation_failed' && /longer than/i.test(msg)) return { campo: 'nueva', texto: `Es demasiado larga: hasta ${MAXIMO_BYTES} letras sin acento.` };
  if (error.status === 429 || code === 'over_request_rate_limit') return { tipo: 'espera', texto: 'Demasiados intentos seguidos. Espera un minuto y vuelve a intentar.' };
  if (esSesionCerrada(error)) return { tipo: 'sesion-cerrada', texto: 'Tu sesión se cerró antes de guardarla. Vuelve a entrar: con tu contraseña nueva si ya la pusiste en otra app; si no, con la que te dio Marcelo.' };
  if (esDeRed(error)) return { tipo: 'red', texto: 'No hay conexión con el servidor. Revisa el internet y vuelve a darle «Guardar»: lo que escribiste se queda.' };
  return { tipo: 'otro', texto: 'No se pudo guardar. Vuelve a intentar en un momento; si sigue, avísale a Marcelo.' };
}

const dormir = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
// La respuesta de PostgREST ({ data, error, status }) que es de la red o del servidor caído: se vale repetir.
const esDeRedPostgrest = (r) => !!r?.error && (r.status === 0 || r.status >= 500
  || (!r.error.code && /fetch|network|load failed|conexi/i.test(String(r.error.message || '') + String(r.error.details || ''))));

// Quita la marca en la base. Hasta 3 intentos si es la red (a 1 s y a 2 s); lo demás, a la primera.
export async function quitarMarca(sb, { intentos = 3, esperar = dormir } = {}) {
  let ultimo = { data: null, error: null };
  for (let i = 0; i < intentos; i++) {
    try { ultimo = await sb.schema('public').rpc('quitar_marca_de_temporal'); } catch (e) { ultimo = { data: null, error: e, status: 0 }; }
    if (!ultimo?.error || !esDeRedPostgrest(ultimo)) return ultimo;
    if (i < intentos - 1) await esperar(1000 * (i + 1));
  }
  return ultimo;
}

// Un paso completo: cambiarla en Auth, quitar la marca, renovar la sesión. Sin React, para probarlo con Node.
//   p = { nueva, otraVez, yaCambio, deRedCon, esperar }
//   yaCambio: la contraseña ya cambió en un intento anterior (sólo falta la marca o renovar): no se vuelve a mandar.
//   deRedCon: la que se mandó cuando se cortó la red. Si al repetirla Auth dice «la misma», es que sí había llegado.
// Contesta { ok, paso, falla, yaCambio, deRedCon, user }.
export async function ponerLaMia(sb, p) {
  let { yaCambio = false, deRedCon = null } = p;
  if (!yaCambio) {
    const mal = revisar(p.nueva, p.otraVez);
    if (mal) return { ok: false, paso: 'revisar', falla: mal, yaCambio: false, deRedCon };
    let r;
    try { r = await sb.auth.updateUser({ password: p.nueva }); } catch (e) { r = { error: e }; }
    if (r?.error) {
      const yaHabiaLlegado = r.error.code === 'same_password' && deRedCon != null && deRedCon === p.nueva;
      if (!yaHabiaLlegado) {
        const falla = queDijoAuth(r.error);
        return { ok: false, paso: 'cambiar', falla, yaCambio: false, deRedCon: falla.tipo === 'red' ? p.nueva : null };
      }
    }
    yaCambio = true;
    deRedCon = null;
  }
  const q = await quitarMarca(sb, { esperar: p.esperar });
  if (q?.error) return { ok: false, paso: 'marca', falla: { tipo: 'falta-un-paso', texto: esDeRedPostgrest(q) ? FALTA_UN_PASO : FALTA_UN_PASO_AVISA }, yaCambio, deRedCon };
  if (q.data === 'sigue_la_temporal') {
    // No debería pasar después de un cambio bueno: la base dice que todavía es la temporal. Se vuelve a escribir.
    return { ok: false, paso: 'marca', falla: { campo: 'nueva', texto: 'No se pudo comprobar que cambió. Escríbela otra vez y dale «Guardar».' }, yaCambio: false, deRedCon: null };
  }
  let s;
  try { s = await sb.auth.refreshSession(); } catch (e) { s = { error: e }; }
  if (s?.error) {
    if (esSesionCerrada(s.error)) return { ok: false, paso: 'renovar', falla: { tipo: 'sesion-cerrada', texto: YA_QUEDO_VUELVE_A_ENTRAR }, yaCambio, deRedCon };
    return { ok: false, paso: 'renovar', falla: { tipo: 'falta-un-paso', texto: esDeRed(s.error) ? FALTA_UN_PASO : FALTA_UN_PASO_AVISA }, yaCambio, deRedCon };
  }
  return { ok: true, paso: 'lista', falla: null, yaCambio, deRedCon: null, user: s?.data?.user ?? s?.data?.session?.user ?? null };
}

// Que el navegador ofrezca guardarla (Chrome y Edge; en los demás, la forma con autocomplete basta). No espera más de 1.5 s ni truena.
export async function guardarEnElNavegador(correo, password) {
  try {
    if (typeof window === 'undefined' || typeof window.PasswordCredential !== 'function' || !navigator.credentials?.store) return false;
    const c = new window.PasswordCredential({ id: correo, password });
    await Promise.race([navigator.credentials.store(c), dormir(1500)]);
    return true;
  } catch { return false; }
}

// El estado de la pantalla. `adentro`: la app ya dejó entrar a esta cuenta (tiene su perfil). Sin eso no sale: quien no tiene la app ve lo de siempre.
export function usePonLaTuya(sb, { adentro = false, onListo } = {}) {
  const [usuario, setUsuario] = useState(null);
  const [estado, setEstado] = useState('quieta');   // quieta | guardando | lista
  const [falla, setFalla] = useState(null);
  const pasoRef = useRef({ yaCambio: false, deRedCon: null, nueva: null });
  const ocupadoRef = useRef(false);
  const onListoRef = useRef(onListo);
  onListoRef.current = onListo;

  // Cada aviso de Auth trae la cuenta como quedó: al entrar, al renovarse (cada hora) y al cerrarse. El aviso no llama a Supabase adentro.
  useEffect(() => {
    const { data } = sb.auth.onAuthStateChange((_evento, session) => { setUsuario(session?.user ?? null); });
    return () => data?.subscription?.unsubscribe();
  }, [sb]);

  // Al entrar, se le pregunta a Auth (getUser trae lo de la base): la sesión guardada pudo nacer antes de la marca.
  useEffect(() => {
    if (!adentro) return undefined;
    let vivo = true;
    sb.auth.getUser().then(({ data, error }) => { if (vivo && !error && data?.user) setUsuario(data.user); }, () => {});
    return () => { vivo = false; };
  }, [sb, adentro]);

  const visible = !!adentro && traeLaMarca(usuario);
  const correo = usuario?.email || '';

  // Al salir la pantalla: si ya la había puesto en otra app y allá no se alcanzó a quitar la marca, se quita sola (un intento, sin esperar).
  useEffect(() => {
    if (!visible) return undefined;
    pasoRef.current = { yaCambio: false, deRedCon: null, nueva: null };
    setEstado('quieta');
    setFalla(null);
    let vivo = true;
    quitarMarca(sb, { intentos: 1 }).then(async (q) => {
      if (!vivo || q.error || q.data !== 'quitada' || ocupadoRef.current) return;
      let s;
      try { s = await sb.auth.refreshSession(); } catch (e) { s = { error: e }; }
      const u = s?.data?.user ?? s?.data?.session?.user;
      if (vivo && !s?.error && u) setUsuario(u);
    });
    return () => { vivo = false; };
  }, [sb, visible, usuario?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const enviar = useCallback(async (nueva, otraVez) => {
    if (ocupadoRef.current) return;   // doble clic o doble Enter: una sola vez
    ocupadoRef.current = true;
    setEstado('guardando');
    setFalla(null);
    const p = pasoRef.current;
    const laNueva = p.yaCambio ? p.nueva : nueva;
    try {
      const r = await ponerLaMia(sb, { nueva: laNueva, otraVez: p.yaCambio ? p.nueva : otraVez, yaCambio: p.yaCambio, deRedCon: p.deRedCon });
      pasoRef.current = { yaCambio: r.yaCambio, deRedCon: r.deRedCon ?? null, nueva: r.yaCambio ? laNueva : null };
      if (!r.ok) {
        setFalla(r.falla);
        setEstado('quieta');
        return;
      }
      guardarEnElNavegador(correo, laNueva);
      pasoRef.current = { yaCambio: false, deRedCon: null, nueva: null };
      setEstado('lista');
      if (r.user) setUsuario(r.user);
      onListoRef.current?.();
    } finally {
      ocupadoRef.current = false;
    }
  }, [sb, correo]);

  // falla.tipo === 'falta-un-paso': la contraseña ya cambió; la pantalla deja sólo «Reintentar» (y «Salir»).
  return { visible, correo, estado, falla, enviar, limpiarFalla: () => setFalla(null) };
}

// Lo de la capa encima de la app: la app de abajo no se toca ni se lee (inert en #root), no se desplaza, y al cerrarse el foco vuelve a donde estaba.
// Va en un portal fuera de #root. El Tab se queda adentro (atraparTab en el onKeyDown del diálogo).
export function useCapa(visible, primeroRef) {
  useEffect(() => {
    if (!visible) return undefined;
    const raiz = document.getElementById('root');
    const antes = { inert: raiz ? raiz.inert : false, overflow: document.body.style.overflow };
    const previo = document.activeElement;
    if (raiz) raiz.inert = true;
    document.body.style.overflow = 'hidden';
    const t = setTimeout(() => { try { primeroRef?.current?.focus({ preventScroll: true }); } catch { /* sin foco */ } }, 0);
    return () => {
      clearTimeout(t);
      if (raiz) raiz.inert = !!antes.inert;
      document.body.style.overflow = antes.overflow;
      try { if (previo && document.contains(previo)) previo.focus({ preventScroll: true }); } catch { /* sin foco */ }
    };
  }, [visible]);   // eslint-disable-line react-hooks/exhaustive-deps
}

// En el onKeyDown del diálogo: el Tab da vuelta adentro, y ninguna tecla llega a los atajos de la app de abajo (Esc, Ctrl+K…).
export function atraparTab(e, dialogo) {
  if (e.key === 'Tab' && dialogo) {
    const f = [...dialogo.querySelectorAll('input:not([disabled]):not([type="hidden"]), button:not([disabled]), a[href]')];
    if (f.length) {
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  }
  if (e.key === 'Escape') e.preventDefault();
  e.stopPropagation();
  e.nativeEvent?.stopPropagation?.();
}
