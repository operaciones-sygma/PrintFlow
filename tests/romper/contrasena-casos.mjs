// «Contraseña al entrar» (29-nov-2026): los casos de la pantalla «Pon tu contraseña nueva», EL MISMO ARCHIVO en las cinco apps de SYGMA
// (tests/romper/contrasena-casos.mjs; en el Cotizador, app/test/romper/). Cada app pone un adaptador chico (cómo se abre por dentro y cómo se ve
// que ya está adentro) y su tanda llama a `casosDeContrasena`. Cada caso afirma lo que le DEBE pasar a la persona, decidido antes de mirar el
// código (la regla 1 de SYGMA): una FALLA es un bug.
//
// 🔒 NINGUNA CONTRASEÑA CAMBIA DE VERDAD. Auth y la base se contestan aquí (page.route, registrado DESPUÉS de lo de cada app, así que manda):
//   · GET  /auth/v1/user          la cuenta de la sesión guardada, con la marca o sin ella, según «el servidor» de la prueba;
//   · PUT  /auth/v1/user          como GoTrue v2.199.0: menos de 6 → weak_password; la misma de ahora → same_password; si no, la cambia;
//   · POST /rest/v1/rpc/quitar_marca_de_temporal   como la función: sin marca → sin_marca; con la temporal → sigue_la_temporal; si no, quitada;
//   · POST /auth/v1/token?grant_type=refresh_token  la misma sesión (los mismos tokens, que siguen sirviendo) con la cuenta como está.
// Un PUT /auth/v1/user que no contestó la prueba nunca sale: se cancela y se anota (`fugas`).
//
// El adaptador: { abrir({ viewport, movil, colorScheme }) → { page, cerrar(), salidas?: [] }, adentro(page) → bool, enEntrar(page) → bool,
//   ok(id, cond, desc, detalle), sesion?(nombre, fn) }. `abrir` deja la app ya adentro, con una cuenta que la tiene; los casos recargan para que la
//   app «abra» con la marca. `sesion`: la envoltura de la app para que cada falla diga su sesión (la segunda oportunidad repite sólo ésas).
//   `solo`: los nombres de sesión a correr (lista) o una expresión; sin él, todos.
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range' };
const JSONH = { ...CORS, 'content-type': 'application/json' };
const MARCA = { huella: '$2a$10$' + 'x'.repeat(22), desde: '2026-11-29T20:00:00Z' };
export const TEMPORAL_DE_PRUEBA = 'tmp55';   // la «temporal» de estas pruebas (5, como la de verdad; no es la de verdad)
const DEBIL = { code: 422, error_code: 'weak_password', msg: 'Password should be at least 6 characters.', weak_password: { reasons: ['length'] } };
const LA_MISMA = { code: 422, error_code: 'same_password', msg: 'New password should be different from the old password.' };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const hastaQue = async (cond, ms = 8000) => { const fin = Date.now() + ms; while (Date.now() < fin) { if (await cond().catch(() => false)) return true; await espera(150); } return false; };
// undefined: la página ya no está (se recargó a media respuesta); null: no hay sesión guardada.
const sesionGuardada = (page) => page.evaluate(() => {
  const k = Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x));
  try { return k ? JSON.parse(localStorage.getItem(k)) : null; } catch { return null; }
}).catch(() => undefined);
const conMarca = (user, marcada) => {
  const app = { ...(user?.app_metadata || {}) };
  if (marcada) app.contrasena_temporal = MARCA; else delete app.contrasena_temporal;
  return { ...user, app_metadata: app };
};

// «El servidor» de una prueba: Auth y la función de la base, con su estado. plan.cambiar / plan.marca / plan.renovar: respuestas a la fuerza, en orden
// ({ status, body }, o 'red' para cortar), y después lo normal.
// cambiada: la contraseña ya no es la temporal (la puso en otra app y allá no se alcanzó a quitar la marca).
export function nuevoServidor({ marcada = true, cambiada = false, plan = {} } = {}) {
  return { marcada, actual: cambiada ? 'la-que-puso-en-otra-app' : TEMPORAL_DE_PRUEBA, cambiada, plan: { cambiar: [], marca: [], renovar: [], ...plan }, llamadas: [], fugas: [], retrasoCambiar: 0 };
}
export async function instalar(page, srv) {
  const responde = (route, status, body) => route.fulfill({ status, headers: JSONH, body: JSON.stringify(body) }).catch(() => {});
  const seguro = (fn) => async (route) => { try { await fn(route); } catch { await route.abort('aborted').catch(() => {}); } };
  await page.route(/\/auth\/v1\/user(\?|$)/, seguro(async (route) => {
    const q = route.request();
    if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (q.method() === 'GET') {
      srv.llamadas.push(['usuario']);
      const s = await sesionGuardada(page);
      if (s === undefined) return route.abort('aborted').catch(() => {});
      if (!s?.user) return responde(route, 403, { code: 403, error_code: 'session_not_found', msg: 'Session from session_id claim in JWT does not exist' });
      return responde(route, 200, conMarca(s.user, srv.marcada));
    }
    if (q.method() === 'PUT') {
      let body = {};
      try { body = q.postDataJSON() || {}; } catch { /* sin cuerpo */ }
      srv.llamadas.push(['cambiar', body.password ?? null]);
      if (srv.retrasoCambiar) await espera(srv.retrasoCambiar);
      const forzada = srv.plan.cambiar.shift();
      if (forzada === 'red') return route.abort('failed');
      if (forzada === 'red-despues') { srv.actual = body.password; srv.cambiada = true; return route.abort('failed'); }   // llegó y se cortó de regreso
      if (forzada) return responde(route, forzada.status, forzada.body);
      if (typeof body.password !== 'string') return responde(route, 403, { code: 403, error_code: 'bloqueado', msg: 'bloqueado por las pruebas: ningún cambio de cuenta sale a Auth' });
      if (Array.from(body.password).length < 6) return responde(route, 422, DEBIL);
      if (body.password === srv.actual) return responde(route, 422, LA_MISMA);
      srv.actual = body.password; srv.cambiada = true;
      const s = await sesionGuardada(page);
      return responde(route, 200, conMarca(s?.user || {}, srv.marcada));   // Auth contesta la cuenta como la tenía en memoria: todavía con la marca
    }
    return route.continue();
  }));
  await page.route(/\/rest\/v1\/rpc\/quitar_marca_de_temporal/, seguro(async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    srv.llamadas.push(['marca']);
    const forzada = srv.plan.marca.shift();
    if (forzada === 'red') return route.abort('failed');
    if (forzada) return responde(route, forzada.status, forzada.body);
    if (!srv.marcada) return responde(route, 200, 'sin_marca');
    if (!srv.cambiada) return responde(route, 200, 'sigue_la_temporal');
    srv.marcada = false;
    return responde(route, 200, 'quitada');
  }));
  await page.route((u) => u.pathname.endsWith('/auth/v1/token') && u.searchParams.get('grant_type') === 'refresh_token', seguro(async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    srv.llamadas.push(['renovar']);
    const forzada = srv.plan.renovar.shift();
    if (forzada === 'red') return route.abort('failed');
    if (forzada) return responde(route, forzada.status, forzada.body);
    const s = await sesionGuardada(page);
    if (s === undefined) return route.abort('aborted').catch(() => {});
    if (!s?.access_token) return responde(route, 400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' });
    const exp = Math.floor(Date.now() / 1000) + 3600;
    return responde(route, 200, { access_token: s.access_token, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: s.refresh_token, user: conMarca(s.user, srv.marcada) });
  }));
  // La red de seguridad: un cambio de contraseña que llegara a Auth de verdad cambiaría la de la cuenta de pruebas. Se cancela y se anota.
  page.on('request', (q) => { if (q.method() === 'PUT' && /\/auth\/v1\/user(\?|$)/.test(q.url()) && !/simulada|127\.0\.0\.1/.test(q.url())) srv.vistos = (srv.vistos || 0) + 1; });
}
// Que la sesión venza en un minuto y la app la renueve ya (como cada hora): supabase-js lo hace al volver a la pestaña.
export async function renovarYa(page) {
  await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x)); if (!k) return;
    const v = JSON.parse(localStorage.getItem(k)); v.expires_at = Math.floor(Date.now() / 1000) + 60; localStorage.setItem(k, JSON.stringify(v));
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));   // supabase-js lo escucha en window
  });
}
// Lo que el navegador guardaría (Chrome y Edge): navigator.credentials.store, anotado en window.__guardadas.
// Y las teclas que le llegan a la app de abajo (sus atajos escuchan en window: Ctrl+K, Esc de sus ventanas): window.__teclasDeAbajo.
const GUARDAR_FALSO = `(() => {
  window.__teclasDeAbajo = 0;
  window.addEventListener('keydown', () => { window.__teclasDeAbajo++; });
  window.__guardadas = [];
  window.PasswordCredential = function PasswordCredential(d) { this.id = d.id; this.password = d.password; this.type = 'password'; };
  try { Object.defineProperty(navigator, 'credentials', { configurable: true, value: { store: async (c) => { window.__guardadas.push({ id: c.id, password: c.password }); return c; }, get: async () => null, preventSilentAccess: async () => {} } }); } catch (e) {}
})();`;

const dialogo = (page) => page.getByRole('dialog', { name: /contraseña nueva/i });
const casilla = (page, nombre) => dialogo(page).getByLabel(nombre, { exact: false });
const nueva = (page) => dialogo(page).locator('input[autocomplete="new-password"]').nth(0);
const otraVez = (page) => dialogo(page).locator('input[autocomplete="new-password"]').nth(1);
const guardar = (page) => dialogo(page).getByRole('button', { name: /^(Guardar y entrar|Guardando…|Reintentar)$/ });
const salirBoton = (page) => dialogo(page).getByRole('button', { name: /^(Salir|Volver a entrar)$/ });
const texto = async (loc) => ((await loc.innerText({ timeout: 3000 }).catch(() => '')) || '').replace(/\s+/g, ' ').trim();
const raizInerte = (page) => page.evaluate(() => !!document.getElementById('root')?.inert);
const cuenta = (srv, que) => srv.llamadas.filter((l) => l[0] === que).length;
const llenar = async (page, a, b) => { await nueva(page).fill(a); await otraVez(page).fill(b); };

// Corre todos los casos. `prefijo`: el de los ids de esta app (cn-…). `celular`: si la app se usa en el teléfono (Almacén), los casos a 390.
// `junta`: entre el prefijo y el número del caso ('-' → cfn-01; '' con prefijo 'ses-5' → ses-501, como numera PrintFlow sus partes).
export async function casosDeContrasena(ad, { prefijo = 'cn', junta = '-', celular = false, oscuro = false, solo = null } = {}) {
  const { ok } = ad;
  const P = (n) => `${prefijo}${junta}${n}`;
  const caso = async (id, desc, opciones, fn) => {
    const nombre = P(id);
    if (Array.isArray(solo) ? (solo.length && !solo.includes(nombre)) : (solo && !solo.test(nombre))) return;
    const correr = (ad.sesion || ((_n, f) => f()))(nombre, () => unCaso(nombre, desc, opciones, fn));
    await correr;
  };
  const unCaso = async (nombre, desc, opciones, fn) => {
    let s;
    const srv = nuevoServidor(opciones.servidor || {});
    try {
      s = await ad.abrir({ viewport: opciones.viewport || { width: 1366, height: 768 }, movil: !!opciones.movil, colorScheme: opciones.colorScheme || 'light', nombre });
      const page = s.page;
      await page.addInitScript(GUARDAR_FALSO);
      await instalar(page, srv);
      if (opciones.recargar !== false) {
        await page.reload({ waitUntil: 'domcontentloaded' });
        await hastaQue(() => ad.adentro(page), 20000);
      }
      await fn({ page, srv, s });
    } catch (e) {
      ok(nombre, false, `${desc} (la prueba se cayó)`, String(e?.message || e).split('\n')[0].slice(0, 300));
    } finally {
      if (srv.vistos && cuenta(srv, 'cambiar') < srv.vistos) ok(`${nombre}-fuga`, false, 'un cambio de contraseña salió sin que lo contestara la prueba', `vistos ${srv.vistos}`);
      if (s) await s.cerrar().catch(() => {});
    }
  };

  await caso('01', 'con la marca, al abrir la app sale «Pon tu contraseña nueva» y la app de abajo no se puede tocar', {}, async ({ page, srv }) => {
    const sale = await hastaQue(() => dialogo(page).isVisible(), 10000);
    const t = await texto(dialogo(page));
    ok(P('01'), sale && await raizInerte(page) && /Pon tu contraseña nueva/i.test(t), 'con la marca, al abrir la app sale «Pon tu contraseña nueva» y la app de abajo no se puede tocar',
      `sale ${sale} · inerte ${await raizInerte(page)} · «${t.slice(0, 160)}» · llamadas ${JSON.stringify(srv.llamadas)}`);
  });

  await caso('02', 'sin la marca no sale nada y la app se usa como siempre', { servidor: { marcada: false } }, async ({ page }) => {
    await espera(1500);
    ok(P('02'), !(await dialogo(page).isVisible().catch(() => false)) && !(await raizInerte(page)) && await ad.adentro(page),
      'sin la marca no sale nada y la app se usa como siempre', `diálogo ${await dialogo(page).isVisible().catch(() => false)} · inerte ${await raizInerte(page)}`);
  });

  await caso('03', 'el navegador puede guardarla: el correo en una casilla «username» (sólo para leer) y la nueva dos veces en «new-password»; dice el mínimo', {}, async ({ page }) => {
    await hastaQue(() => dialogo(page).isVisible(), 10000);
    const s = await sesionGuardada(page);
    const usuario = dialogo(page).locator('input[autocomplete="username"]');
    const valor = await usuario.inputValue().catch(() => '');
    const soloLeer = await usuario.evaluate((el) => el.readOnly).catch(() => false);
    const dos = await dialogo(page).locator('input[type="password"][autocomplete="new-password"]').count();
    const enForma = await dialogo(page).locator('form input[autocomplete="username"]').count();
    const t = await texto(dialogo(page));
    ok(P('03'), valor === s?.user?.email && soloLeer && dos === 2 && enForma === 1 && /6 caracteres/.test(t),
      'el navegador puede guardarla: el correo en una casilla «username» (sólo para leer) y la nueva dos veces en «new-password»; dice el mínimo',
      `correo «${valor}» de «${s?.user?.email}» · sólo leer ${soloLeer} · new-password ${dos} · en la forma ${enForma} · «${t.slice(0, 200)}»`);
  });

  await caso('04', 'mal escrita (5 caracteres, o las dos distintas): lo dice junto a la casilla y no le pregunta nada a Auth', {}, async ({ page, srv }) => {
    await hastaQue(() => dialogo(page).isVisible(), 10000);
    await llenar(page, 'abcde', 'abcde'); await guardar(page).click(); await espera(400);
    const t1 = await texto(dialogo(page));
    await llenar(page, 'abcdef1', 'abcdef2'); await guardar(page).click(); await espera(400);
    const t2 = await texto(dialogo(page));
    ok(P('04'), /al menos 6/.test(t1) && /no son iguales/.test(t2) && cuenta(srv, 'cambiar') === 0,
      'mal escrita (5 caracteres, o las dos distintas): lo dice junto a la casilla y no le pregunta nada a Auth', `«${t1.slice(0, 120)}» · «${t2.slice(0, 120)}» · cambios ${cuenta(srv, 'cambiar')}`);
  });

  await caso('05', 'lo normal: la cambia UNA vez, quita la marca, renueva la sesión, se va la pantalla, la app se usa y el navegador la puede guardar con su correo', {}, async ({ page, srv }) => {
    await hastaQue(() => dialogo(page).isVisible(), 10000);
    const s = await sesionGuardada(page);
    await llenar(page, 'Mi-nueva-2026', 'Mi-nueva-2026');
    await guardar(page).click();
    const seFue = await hastaQue(async () => !(await dialogo(page).isVisible()), 10000);
    const guardadas = await page.evaluate(() => window.__guardadas || []);
    const cambios = srv.llamadas.filter((l) => l[0] === 'cambiar');
    ok(P('05'), seFue && cambios.length === 1 && cambios[0][1] === 'Mi-nueva-2026' && cuenta(srv, 'marca') >= 1 && cuenta(srv, 'renovar') >= 1 && !srv.marcada
      && !(await raizInerte(page)) && await ad.adentro(page) && guardadas.length === 1 && guardadas[0].id === s?.user?.email && guardadas[0].password === 'Mi-nueva-2026',
      'lo normal: la cambia UNA vez, quita la marca, renueva la sesión, se va la pantalla, la app se usa y el navegador la puede guardar con su correo',
      `se fue ${seFue} · llamadas ${JSON.stringify(srv.llamadas)} · marcada ${srv.marcada} · inerte ${await raizInerte(page)} · guardadas ${JSON.stringify(guardadas.map((g) => g.id))}`);
  });

  await caso('06', 'doble clic en «Guardar y entrar» (y Enter encima) manda UN cambio', { servidor: {} }, async ({ page, srv }) => {
    await hastaQue(() => dialogo(page).isVisible(), 10000);
    srv.retrasoCambiar = 800;
    await llenar(page, 'Doble-clic-99', 'Doble-clic-99');
    await guardar(page).dblclick();
    await otraVez(page).press('Enter').catch(() => {});
    await hastaQue(async () => !(await dialogo(page).isVisible()), 10000);
    ok(P('06'), cuenta(srv, 'cambiar') === 1, 'doble clic en «Guardar y entrar» (y Enter encima) manda UN cambio', JSON.stringify(srv.llamadas));
  });

  await caso('07', 'Esc, clic afuera y Ctrl+K no la cierran ni borran lo escrito, y esas teclas no le llegan a la app de abajo', {}, async ({ page }) => {
    await hastaQue(() => dialogo(page).isVisible(), 10000);
    await nueva(page).fill('a-medias-1');
    await nueva(page).focus();
    const antes = await page.evaluate(() => window.__teclasDeAbajo);
    await page.keyboard.press('Escape');
    await page.mouse.click(5, 5);
    await nueva(page).focus();
    await page.keyboard.press('Control+k');
    await espera(500);
    const sigue = await dialogo(page).isVisible();
    const valor = await nueva(page).inputValue().catch(() => '');
    const llegaron = (await page.evaluate(() => window.__teclasDeAbajo)) - antes;
    ok(P('07'), sigue && valor === 'a-medias-1' && await raizInerte(page) && llegaron === 0,
      'Esc, clic afuera y Ctrl+K no la cierran ni borran lo escrito, y esas teclas no le llegan a la app de abajo', `sigue ${sigue} · «${valor}» · teclas abajo ${llegaron}`);
  });

  await caso('08', 'Auth la rechaza por débil (si mañana pide más): dice lo que pidió, sin cerrarse, y deja corregir', {
    servidor: { plan: { cambiar: [{ status: 422, body: { ...DEBIL, msg: 'Password should be at least 8 characters.' } }] } },
  }, async ({ page, srv }) => {
    await hastaQue(() => dialogo(page).isVisible(), 10000);
    await llenar(page, 'seis66', 'seis66'); await guardar(page).click();
    await hastaQue(async () => /al menos 8/.test(await texto(dialogo(page))), 6000);
    const t = await texto(dialogo(page));
    await llenar(page, 'ocho-ocho-8', 'ocho-ocho-8'); await guardar(page).click();
    const seFue = await hastaQue(async () => !(await dialogo(page).isVisible()), 10000);
    ok(P('08'), /al menos 8/.test(t) && seFue && cuenta(srv, 'cambiar') === 2, 'Auth la rechaza por débil (si mañana pide más): dice lo que pidió, sin cerrarse, y deja corregir',
      `«${t.slice(0, 160)}» · se fue ${seFue} · ${JSON.stringify(srv.llamadas)}`);
  });

  await caso('09', 'quien escribe la temporal otra vez: «Ésa es la contraseña temporal»', {
    servidor: { plan: { cambiar: [{ status: 422, body: LA_MISMA }] } },
  }, async ({ page }) => {
    await hastaQue(() => dialogo(page).isVisible(), 10000);
    await llenar(page, 'temporal-1', 'temporal-1'); await guardar(page).click();
    const dice = await hastaQue(async () => /contraseña temporal/.test(await texto(dialogo(page))), 6000);
    ok(P('09'), dice && await dialogo(page).isVisible(), 'quien escribe la temporal otra vez: «Ésa es la contraseña temporal»', (await texto(dialogo(page))).slice(0, 200));
  });

  await caso('10', 'se cae la red al guardarla: lo dice, lo escrito se queda, y al reintentar entra (sin pedírsela dos veces si sí había llegado)', {
    servidor: { plan: { cambiar: ['red-despues'] } },
  }, async ({ page, srv }) => {
    await hastaQue(() => dialogo(page).isVisible(), 10000);
    await llenar(page, 'Red-caida-77', 'Red-caida-77'); await guardar(page).click();
    const dice = await hastaQue(async () => /conexión/.test(await texto(dialogo(page))), 6000);
    const sigue = await nueva(page).inputValue().catch(() => '');
    await guardar(page).click();
    const seFue = await hastaQue(async () => !(await dialogo(page).isVisible()), 10000);
    ok(P('10'), dice && sigue === 'Red-caida-77' && seFue && !srv.marcada,
      'se cae la red al guardarla: lo dice, lo escrito se queda, y al reintentar entra (sin pedírsela dos veces si sí había llegado)',
      `dice ${dice} · queda «${sigue}» · se fue ${seFue} · ${JSON.stringify(srv.llamadas)}`);
  });

  await caso('11', 'ya cambió pero la marca no se quitó (la red): «ya quedó, falta un paso»; «Reintentar» termina sin volver a mandarla', {}, async ({ page, srv }) => {
    await hastaQue(() => dialogo(page).isVisible(), 10000);
    await hastaQue(async () => cuenta(srv, 'marca') >= 1, 5000);   // la revisión de al abrir (por si ya la cambió en otra app)
    srv.plan.marca.push('red', 'red', 'red');
    await llenar(page, 'Falta-un-paso-1', 'Falta-un-paso-1'); await guardar(page).click();
    const dice = await hastaQue(async () => /ya quedó guardada/.test(await texto(dialogo(page))), 12000);
    const bloqueada = await nueva(page).isDisabled().catch(() => false);
    const boton = await texto(guardar(page));
    await guardar(page).click();
    const seFue = await hastaQue(async () => !(await dialogo(page).isVisible()), 10000);
    ok(P('11'), dice && bloqueada && /Reintentar/.test(boton) && seFue && cuenta(srv, 'cambiar') === 1 && !srv.marcada,
      'ya cambió pero la marca no se quitó (la red): «ya quedó, falta un paso»; «Reintentar» termina sin volver a mandarla',
      `dice ${dice} · casilla bloqueada ${bloqueada} · botón «${boton}» · se fue ${seFue} · ${JSON.stringify(srv.llamadas)}`);
  });

  await caso('12', 'a quien ya está adentro le sale al renovarse la sesión, sin sacarlo: lo de abajo se queda como estaba', { servidor: { marcada: false } }, async ({ page, srv }) => {
    await espera(1000);
    const antes = await dialogo(page).isVisible().catch(() => false);
    const url = page.url();
    srv.marcada = true;
    await renovarYa(page);
    const sale = await hastaQue(() => dialogo(page).isVisible(), 12000);
    ok(P('12'), !antes && sale && page.url() === url && cuenta(srv, 'renovar') >= 1,
      'a quien ya está adentro le sale al renovarse la sesión, sin sacarlo: lo de abajo se queda como estaba', `antes ${antes} · sale ${sale} · renovaciones ${cuenta(srv, 'renovar')}`);
  });

  await caso('13', '«Salir» lleva a la pantalla de entrar, sólo de esta app (scope=local)', {}, async ({ page, s }) => {
    await hastaQue(() => dialogo(page).isVisible(), 10000);
    await salirBoton(page).click();
    const enEntrar = await hastaQue(() => ad.enEntrar(page), 10000);
    // la salida le llega a Auth después de pintar la pantalla de entrar (PrintFlow no la espera): se espera a verla, y tiene que haber una.
    // Sin `salidas` en el adaptador (su tanda no las anota), sólo se mira la pantalla.
    const salidas = s.salidas || null;
    if (salidas) await hastaQue(async () => salidas.length > 0, 5000);
    ok(P('13'), enEntrar && !(await dialogo(page).isVisible().catch(() => false)) && (!salidas || (salidas.length >= 1 && salidas.every((u) => /scope=local|^local$/.test(u)))),
      '«Salir» lleva a la pantalla de entrar, sólo de esta app (scope=local)', `en entrar ${enEntrar} · salidas ${JSON.stringify(salidas)}`);
  });

  await caso('14', 'si Auth pide volver a entrar (sesión vieja con «Secure password change»): lo dice y ofrece «Volver a entrar»', {
    servidor: { plan: { cambiar: [{ status: 400, body: { code: 400, error_code: 'reauthentication_needed', msg: 'Password update requires reauthentication' } }] } },
  }, async ({ page }) => {
    await hastaQue(() => dialogo(page).isVisible(), 10000);
    await llenar(page, 'Reauth-123', 'Reauth-123'); await guardar(page).click();
    const dice = await hastaQue(async () => /vuelvas a entrar/.test(await texto(dialogo(page))), 6000);
    const boton = await dialogo(page).getByRole('button', { name: 'Volver a entrar' }).isVisible().catch(() => false);
    ok(P('14'), dice && boton, 'si Auth pide volver a entrar (sesión vieja con «Secure password change»): lo dice y ofrece «Volver a entrar»', (await texto(dialogo(page))).slice(0, 200));
  });

  await caso('15', 'si ya la había cambiado en otra app (la marca quedó): al abrir se quita sola y no le pide nada', { servidor: { cambiada: true } }, async ({ page, srv }) => {
    // la contraseña ya no es la temporal, pero la marca sigue (allá no se alcanzó a quitar): desde antes de abrir
    const sale = await hastaQue(() => dialogo(page).isVisible(), 4000);
    const seFue = await hastaQue(async () => !(await dialogo(page).isVisible()), 10000);
    ok(P('15'), seFue && !srv.marcada && cuenta(srv, 'cambiar') === 0 && !(await raizInerte(page)),
      'si ya la había cambiado en otra app (la marca quedó): al abrir se quita sola y no le pide nada', `salió ${sale} · se fue ${seFue} · ${JSON.stringify(srv.llamadas)}`);
  });

  await caso('16', 'el foco empieza en «Contraseña nueva» y el Tab da vuelta adentro (no se va a la app de abajo)', {}, async ({ page }) => {
    await hastaQue(() => dialogo(page).isVisible(), 10000);
    await espera(300);
    const enNueva = await nueva(page).evaluate((el) => el === document.activeElement).catch(() => false);
    let fuera = 0;
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      if (!(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')))) fuera++;
    }
    ok(P('16'), enNueva && fuera === 0, 'el foco empieza en «Contraseña nueva» y el Tab da vuelta adentro (no se va a la app de abajo)', `en nueva ${enNueva} · fuera ${fuera}`);
  });

  for (const [n, vp] of [['17', { width: 1366, height: 768 }], ['18', { width: 1920, height: 1080 }]]) {
    await caso(n, `a ${vp.width}: cabe sin desplazarse (el botón a la vista) y nada se sale de la ventana`, { viewport: vp }, async ({ page }) => {
      await hastaQue(() => dialogo(page).isVisible(), 10000);
      const m = await page.evaluate(() => {
        const d = document.querySelector('[role="dialog"]'); const r = d.getBoundingClientRect();
        const b = [...d.querySelectorAll('button')].find((x) => /Guardar/.test(x.textContent)); const rb = b?.getBoundingClientRect();
        const anchoDe = [...d.querySelectorAll('*')].some((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'auto' && el.tagName !== 'INPUT');
        return { dentro: r.left >= 0 && r.right <= innerWidth && r.top >= 0, boton: !!rb && rb.bottom <= innerHeight && rb.top >= 0, anchoDe };
      });
      ok(P(n), m.dentro && m.boton && !m.anchoDe, `a ${vp.width}: cabe sin desplazarse (el botón a la vista) y nada se sale de la ventana`, JSON.stringify(m));
    });
  }

  await caso('19', 'un correo largo sin cortes no rompe la pantalla', {}, async ({ page }) => {
    await page.evaluate(() => {
      const k = Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x)); const v = JSON.parse(localStorage.getItem(k));
      v.user.email = 'maria.de.los.angeles.guadalupe.hernandez-villasenor.contabilidad@sygma.mx'; localStorage.setItem(k, JSON.stringify(v));
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await hastaQue(() => dialogo(page).isVisible(), 15000);
    const m = await page.evaluate(() => { const d = document.querySelector('[role="dialog"]'); const r = d.getBoundingClientRect(); return { r: r.right, w: innerWidth, sobra: document.documentElement.scrollWidth - innerWidth }; });
    ok(P('19'), m.r <= m.w && m.sobra <= 0, 'un correo largo sin cortes no rompe la pantalla', JSON.stringify(m));
  });

  await caso('20', 'si la sesión se cierra en otro lado mientras está la pantalla, se va y queda la de entrar', {}, async ({ page }) => {
    await hastaQue(() => dialogo(page).isVisible(), 10000);
    await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x)); if (k) localStorage.removeItem(k); window.dispatchEvent(new StorageEvent('storage', { key: k, newValue: null })); });
    await page.reload({ waitUntil: 'domcontentloaded' });
    const enEntrar = await hastaQue(() => ad.enEntrar(page), 15000);
    ok(P('20'), enEntrar && !(await dialogo(page).isVisible().catch(() => false)) && !(await raizInerte(page)),
      'si la sesión se cierra en otro lado mientras está la pantalla, se va y queda la de entrar', `en entrar ${enEntrar}`);
  });

  if (celular) {
    await caso('21', 'en el teléfono (390): cabe a lo ancho, se desplaza si no cabe a lo alto, y las casillas no hacen zoom (16 px)', { viewport: { width: 390, height: 664 }, movil: true }, async ({ page }) => {
      await hastaQue(() => dialogo(page).isVisible(), 10000);
      const m = await page.evaluate(() => {
        const d = document.querySelector('[role="dialog"]');
        // las de texto (una palomita no hace zoom en el iPhone)
        const chicas = [...d.querySelectorAll('input:not([type="checkbox"]):not([type="radio"])')].filter((i) => parseFloat(getComputedStyle(i).fontSize) < 16).length;
        return { sobra: document.documentElement.scrollWidth - innerWidth, chicas, ancho: d.getBoundingClientRect().width, w: innerWidth };
      });
      ok(P('21'), m.sobra <= 0 && m.chicas === 0 && m.ancho <= m.w, 'en el teléfono (390): cabe a lo ancho, se desplaza si no cabe a lo alto, y las casillas no hacen zoom (16 px)', JSON.stringify(m));
    });
  }
  if (oscuro) {
    await caso('22', 'en modo oscuro se lee (el texto contra su fondo, 4.5 a 1 o más)', { colorScheme: 'dark' }, async ({ page }) => {
      await hastaQue(() => dialogo(page).isVisible(), 10000);
      const m = await page.evaluate(() => {
        const lum = (c) => { const m = c.match(/\d+(\.\d+)?/g); if (!m) return 1; const [r, g, b] = m.slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const fondo = (el) => { while (el) { const b = getComputedStyle(el).backgroundColor; if (b && !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(b)) return b; el = el.parentElement; } return 'rgb(255,255,255)'; };
        const t = document.querySelector('[role="dialog"] h1, [role="dialog"] h2');
        const a = lum(getComputedStyle(t).color), b = lum(fondo(t));
        return { contraste: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), fondoOscuro: b < 0.2 };
      });
      // de verdad en oscuro (el fondo oscuro): cada app prende el suyo con su botón, y medir en claro pasaría sin probar nada
      ok(P('22'), m.fondoOscuro && m.contraste >= 4.5, 'en modo oscuro (de verdad: el fondo oscuro) se lee: el texto contra su fondo, 4.5 a 1 o más', JSON.stringify(m));
    });
  }
}
