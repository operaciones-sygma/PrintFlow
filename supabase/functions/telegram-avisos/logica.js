// v10.84.218 — la lógica de telegram-avisos, sin Deno ni Node: sólo lo que traen los dos (fetch, Request, Response, AbortSignal). La usan index.ts y la
// prueba tests/romper/telegram.mjs, que la corre completa contra un Telegram de mentira y la base en PGlite. Cómo funciona todo: docs/telegram.md.
//
// Lo que NO debe salir nunca de aquí (ni en la respuesta, ni en los registros, ni en la base): la llave del bot, el secreto, los chats y los textos. Ojo con
// los errores de fetch: traen la dirección completa, y la de Telegram lleva la llave adentro. Por eso nunca se guarda ni se imprime su mensaje.

export const TOPE = 4000;               // Telegram acepta hasta 4096 por mensaje
export const ESPERA_RAFAGA = 3000;      // se esperan 3 s para juntar en un mensaje los avisos que llegan juntos (hasta 14 en un minuto a la misma persona)
export const ENTRE_MENSAJES = 1100;     // a un mismo chat, no más de uno por segundo (la regla de Telegram)
export const LIMITE = 100000;           // a los 100 s se deja de mandar: lo que falte se queda en la fila (la plataforma corta a los 150)
export const TARDE = 10 * 60 * 1000;    // un aviso que sale más de 10 minutos después dice de qué hora es
const ESPERA_MAX = 30000;               // si Telegram pide esperar más que esto, se deja para la siguiente llamada

// ── Las palabras ──
const sinBordes = s => (typeof s === "string" ? s.replace(/[ \t]+$/gm, "").trim() : "");
// corta sin partir un emoji a la mitad
export function recortar(t, n = TOPE) {
  if (t.length <= n) return t;
  let c = t.slice(0, n - 1);
  if (/[\uD800-\uDBFF]$/.test(c)) c = c.slice(0, -1);
  return c.trimEnd() + "…";
}
// la hora de México (UTC-6 todo el año desde 2022): «las 10:05 a.m.», «la 1:05 p.m.»
export function horaMX(fecha) {
  const d = new Date(new Date(fecha).getTime() - 6 * 3600 * 1000);
  const h = d.getUTCHours(), h12 = h % 12 || 12;
  return `${h12 === 1 ? "la" : "las"} ${h12}:${String(d.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "a.m." : "p.m."}`;
}
// el texto de un aviso: lo que dice la campana, con el folio de la orden (en la app se toca y se abre; en el teléfono no) y el motivo, si no venían ya en él
export function textoDe(a, ahora) {
  let t = sinBordes(a.mensaje);
  const folio = sinBordes(a.folio), motivo = sinBordes(a.motivo);
  if (!t) t = folio || "Aviso de PrintFlow";   // Telegram no acepta un mensaje vacío
  if (folio && !t.includes(folio)) {
    const [primero, ...resto] = t.split("\n");
    t = [primero + " · " + folio, ...resto].join("\n");
  }
  if (motivo && !t.includes(motivo)) t += "\nMotivo: " + motivo;
  if (ahora - new Date(a.creado).getTime() > TARDE) t += "\n(aviso de " + horaMX(a.creado) + ")";
  return recortar(t);
}
// los avisos de una persona, en los menos mensajes posibles: uno solo va tal cual; varios, juntos y contados. Ninguno se parte entre dos mensajes.
export function juntar(avisos, ahora) {
  const paquetes = [];
  let p = null;
  for (const a of avisos) {
    const t = textoDe(a, ahora);
    if (!p || p.largo + t.length + 2 > TOPE - 60) { p = { ids: [], partes: [], largo: 0 }; paquetes.push(p); }
    p.ids.push(a.id); p.partes.push(t); p.largo += t.length + 2;
  }
  return paquetes.map(x => ({ ids: x.ids, texto: x.partes.length === 1 ? x.partes[0] : `${x.partes.length} avisos de PrintFlow\n\n${x.partes.join("\n\n")}` }));
}

// ── Lo que contesta Telegram ──
// ok: salió. otra_vez: no salió, pero puede salir después (se queda en la fila). bot: el problema es del bot, no de ese chat (no tiene caso seguir con los demás).
// porque: se lee en la alarma de la campana, después de «No te están llegando…» o de «A Noemí no le están llegando…: »; por eso no habla de «tú» ni de «su»
export function clasificar(estado, cuerpo) {
  if (estado === 200 && cuerpo?.ok === true) return { ok: true };
  const dice = String(cuerpo?.description || "").toLowerCase();
  if (estado === 429) return { ok: false, otra_vez: true, espera: Math.max(Number(cuerpo?.parameters?.retry_after) || 1, 1) * 1000, porque: "Telegram pidió esperar: demasiados mensajes seguidos" };
  if (estado === 401 || estado === 404) return { ok: false, otra_vez: true, bot: true, porque: "la llave del bot no sirve: hay que ponerla otra vez en Supabase" };
  if (estado === 403) return { ok: false, otra_vez: false, porque: dice.includes("deactivated") ? "esa cuenta de Telegram ya no existe" : "el bot está bloqueado o el chat se borró" };
  if (estado === 400 && dice.includes("chat not found")) return { ok: false, otra_vez: false, porque: "Telegram no encuentra el chat" };
  if (estado >= 400 && estado < 500) return { ok: false, otra_vez: false, porque: `Telegram no aceptó el mensaje (${estado})` };
  return { ok: false, otra_vez: true, porque: "Telegram no contestó bien" };
}

// lo que se rechaza sin leer se lee y se tira primero: la plataforma no entrega la respuesta mientras el cuerpo siga sin leer (v10.84.204)
export async function leerCuerpo(req, tope = 2048) {
  let t = "", n = 0;
  try {
    const r = req?.body?.getReader?.();
    if (!r) return "";
    const d = new TextDecoder();
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      n += value?.length || 0;
      if (n <= tope) t += d.decode(value, { stream: true });
    }
  } catch { /* se cortó: ya no hay nada que esperar */ }
  return n > tope ? "" : t;
}

const json = (cuerpo, status) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

// ── La función ──
// leer(nombre): una variable del entorno (se lee en cada llamada: la llave del bot se puede poner después de desplegar)
// esperar(ms) y despues(promesa): para probarla sin esperar de verdad; en producción, setTimeout y EdgeRuntime.waitUntil
export function servidor({ leer, pedir = fetch, esperar, despues, ahora = () => Date.now(), anotarRegistro = () => {} }) {
  // las llaves de la base: la nueva (sb_secret_…) y, de respaldo, la vieja (service_role), que Supabase va a apagar. La nueva va sólo en «apikey».
  const llaves = () => {
    let nueva = "";
    try { const j = JSON.parse(leer("SUPABASE_SECRET_KEYS") || "{}"); nueva = j.default || Object.values(j)[0] || ""; } catch { /* no es JSON: la de respaldo */ }
    return [nueva, leer("SUPABASE_SERVICE_ROLE_KEY")].filter(Boolean);
  };
  async function rpc(nombre, datos) {
    let estado = 0;
    for (const llave of llaves()) {
      const headers = { "Content-Type": "application/json", apikey: llave };
      if (llave.startsWith("eyJ")) headers.Authorization = "Bearer " + llave;
      const r = await pedir(`${leer("SUPABASE_URL")}/rest/v1/rpc/${nombre}`, { method: "POST", headers, body: JSON.stringify(datos), signal: AbortSignal.timeout(15000) });
      const texto = await r.text();
      estado = r.status;
      if (r.ok) return texto ? JSON.parse(texto) : null;
      if (estado !== 401) break;
    }
    throw Object.assign(new Error("la base no contestó"), { code: "base_" + estado });
  }
  async function telegram(metodo, datos) {
    const llave = (leer("TELEGRAM_BOT_TOKEN") || "").trim();
    if (!llave) return { ok: false, otra_vez: true, bot: true, porque: "falta la llave del bot en Supabase" };
    let r, cuerpo = null;
    try {
      r = await pedir(`https://api.telegram.org/bot${llave}/${metodo}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos), signal: AbortSignal.timeout(10000) });
      const texto = await r.text();
      try { cuerpo = JSON.parse(texto); } catch { /* no era JSON (una página de error): lo dice su estado */ }
    } catch { return { ok: false, otra_vez: true, porque: "Telegram no contestó" }; }   // sin el mensaje del error: trae la dirección, con la llave
    return { ...clasificar(r.status, cuerpo), datos: cuerpo?.result };
  }
  // un mensaje, con hasta dos intentos más si el problema es pasajero
  async function mandarUno(chat, texto, fin) {
    for (let i = 0; ; i++) {
      const r = await telegram("sendMessage", { chat_id: chat, text: texto, link_preview_options: { is_disabled: true } });
      if (r.ok || !r.otra_vez || r.bot || i >= 2) return r;
      const ms = r.espera ?? (i + 1) * 1500;
      if (ms > ESPERA_MAX || ahora() + ms > fin) return r;
      await esperar(ms);
    }
  }
  const anotar = async (secreto, resultados) => {
    for (let i = 0; ; i++) {
      try { return await rpc("telegram_anotar", { p_secreto: secreto, p_resultados: resultados }); }
      catch (e) { if (i >= 2) throw e; await esperar(1000 * (i + 1)); }
    }
  };
  // toma lo que está en la fila, lo junta por persona, lo manda y anota cómo le fue a cada aviso
  async function mandarLaFila(secreto) {
    const fin = ahora() + LIMITE, cuenta = { salieron: 0, no_salieron: 0 }, ultimo = new Map();   // ultimo: cuándo salió el último mensaje a cada chat
    await esperar(ESPERA_RAFAGA);
    for (let vuelta = 0; vuelta < 5; vuelta++) {
      const { avisos } = (await rpc("telegram_tomar", { p_secreto: secreto })) || {};
      if (!avisos?.length) break;
      const personas = new Map();
      for (const a of avisos) personas.set(a.chat, [...(personas.get(a.chat) || []), a]);
      let bot = null, pasajera = false;
      for (const [chat, suyos] of personas) {
        for (const m of juntar(suyos, ahora())) {
          const falta = ENTRE_MENSAJES - (ahora() - (ultimo.get(chat) ?? -ENTRE_MENSAJES));
          if (!bot && falta > 0) await esperar(falta);
          const r = bot || (ahora() > fin ? { ok: false, otra_vez: true, porque: "no alcanzó el tiempo" } : await mandarUno(chat, m.texto, fin));
          ultimo.set(chat, ahora());
          if (r.bot) bot = r;
          if (!r.ok && r.otra_vez) pasajera = true;
          cuenta[r.ok ? "salieron" : "no_salieron"] += m.ids.length;
          await anotar(secreto, [{ ids: m.ids, ok: !!r.ok, otra_vez: !!r.otra_vez, porque: r.porque || null }]);
        }
      }
      if (pasajera) break;   // lo que se quedó en la fila lo intenta la siguiente llamada (otro aviso, o la revisión de cada hora), no ésta
    }
    return cuenta;
  }
  // a nombre de quién está cada chat ligado, para revisarlo antes de prender. No manda nada: getMe y getChat sólo preguntan.
  async function quienes(secreto) {
    const r = await rpc("telegram_chats", { p_secreto: secreto });
    if (r?.estado !== "si") return null;
    const yo = await telegram("getMe", {});
    if (!yo.ok) return { bot: null, porque: yo.porque, personas: [] };
    const personas = [];
    for (const p of r.chats || []) {
      const c = await telegram("getChat", { chat_id: p.chat });
      personas.push({ en_printflow: p.nombre, en_telegram: c.ok ? [c.datos?.first_name, c.datos?.last_name].filter(Boolean).join(" ") + (c.datos?.username ? ` (@${c.datos.username})` : "") : null, porque: c.ok ? null : c.porque });
    }
    return { bot: yo.datos?.username ? "@" + yo.datos.username : "?", personas };
  }

  return async req => {
    const t0 = ahora();
    let accion = "fila", estado = "?";
    try {
      const texto = await leerCuerpo(req);
      if (req.method !== "POST") { estado = "invalido"; return json({ estado }, 405); }
      const secreto = req.headers.get("x-webhook-secret") || "";
      if (!secreto) { estado = "no"; return json({ estado }, 401); }
      let cuerpo = null;
      try { cuerpo = JSON.parse(texto); } catch { /* sin cuerpo: la fila */ }
      if (cuerpo?.accion === "quienes") {
        accion = "quienes";
        const r = await quienes(secreto);
        estado = r ? "si" : "no";
        return r ? json({ estado, ...r }, 200) : json({ estado }, 401);
      }
      const v = await rpc("telegram_tomar", { p_secreto: secreto, p_tomar: false });
      if (v?.estado === "no") { estado = "no"; return json({ estado }, 401); }
      if (v?.estado !== "si" || !v.pendientes) { estado = v?.estado === "si" ? "nada" : "apagado"; return json({ estado }, 200); }
      // se contesta de una vez y se manda después: la base no espera a Telegram
      despues(mandarLaFila(secreto).then(
        c => anotarRegistro({ accion: "mandar", ...c, ms: ahora() - t0 }),
        e => anotarRegistro({ accion: "mandar", estado: "error:" + String(e?.code || e?.name || "?").slice(0, 20), ms: ahora() - t0 })));
      estado = "recibido";
      return json({ estado }, 202);
    } catch (e) {
      estado = "error:" + String(e?.code || e?.name || "?").slice(0, 20);
      return json({ estado: "error" }, 500);
    } finally {
      anotarRegistro({ accion, estado, ms: ahora() - t0 });   // sin secreto, chats, textos ni nombres
    }
  };
}
