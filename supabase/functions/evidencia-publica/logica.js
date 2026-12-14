// v10.84.204 — la lógica de la función pública evidencia-publica, sin Deno ni Node: sólo lo que traen los dos (Web Crypto, atob, TextEncoder). La usa
// index.ts y la prueba scripts/probar-funcion-publica.mjs con node. Lo que decide qué ve el cliente y qué se le cree está aquí, para probarlo sin desplegar.
//
// Lo que NO debe salir nunca hacia el navegador: la ruta de un archivo, el id de la orden, el id del enlace o del código. Lo que se escribe en los registros
// de la función: la acción, el estado y el tiempo; nunca el token, la IP ni un nombre (Central, 13-dic).

export const ORIGEN = "https://produccion.sygma.mx";
export const TOPE_FIRMA = 300 * 1024;              // la imagen de la firma (PNG): ~20-80 KB de un trazo; con margen
export const TOPE_JSON = 600 * 1024;               // el cuerpo de «decidir» con la firma en base64
export const TOPE_FOTO = 8 * 1024 * 1024;          // la foto del celular, ya achicada a 2000 px (~0.3-1.5 MB)
export const RE_TOKEN = /^[A-Za-z0-9_-]{32}$/;     // 24 bytes al azar en base64 para direcciones (lo crea la base)
export const PUNTOS = ["textos", "datos", "medidas", "colores", "logos", "acabados", "frente_vuelta", "cantidad"];
export const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

// CORS: sólo la página de producción. La función no tiene sesión: quien valida es el token del enlace o del código.
export function cors(origen) {
  const h = {
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Max-Age": "600",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };
  if (origen === ORIGEN) h["Access-Control-Allow-Origin"] = ORIGEN;
  return h;
}

// la IP del cliente: la primera de x-forwarded-for (la pone la plataforma). Sólo caracteres de una IP; si no, null.
export function ipDe(headers) {
  const crudo = String(headers.get("x-forwarded-for") || headers.get("x-real-ip") || "").split(",")[0].trim();
  return /^[0-9A-Fa-f:.]{3,45}$/.test(crudo) ? crudo : null;
}
export const navegadorDe = headers => (String(headers.get("user-agent") || "").slice(0, 400) || null);

// SHA-256 en hexadecimal de un texto (el token) o de unos bytes (un archivo)
export async function huellaHex(x) {
  const datos = typeof x === "string" ? new TextEncoder().encode(x) : x;
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", datos));
  let s = "";
  for (const b of d) s += b.toString(16).padStart(2, "0");
  return s;
}
// la huella que se le pasa a la base: la del token, o una que no es huella (la base la cuenta como intento fallido y contesta «no_existe»)
export const huellaDelToken = async t => (typeof t === "string" && RE_TOKEN.test(t) ? huellaHex(t) : "no-es-token");

// qué es un archivo, por sus primeros bytes (no por lo que dice el navegador)
export function tipoPorBytes(b) {
  if (!b || b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "image/png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return "application/pdf";
  return null;
}

// la firma llega como data URL de un PNG (canvas.toDataURL): sus bytes, o null si no es un PNG o pesa demasiado
export function firmaDe(dataUrl) {
  const prefijo = "data:image/png;base64,";
  if (typeof dataUrl !== "string" || !dataUrl.startsWith(prefijo)) return null;
  const b64 = dataUrl.slice(prefijo.length);
  if (!b64 || b64.length > Math.ceil(TOPE_FIRMA / 3) * 4 + 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
  let bin;
  try { bin = atob(b64); } catch { return null; }
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.length > 0 && u.length <= TOPE_FIRMA && tipoPorBytes(u) === "image/png" ? u : null;
}

const limpio = s => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");
// lo que pide cada decisión (las mismas reglas que la base, que las vuelve a revisar): si falta algo, el mensaje para el cliente
export function validarDecision(b) {
  const decision = b?.decision;
  if (!["autorizo", "con_cambios", "no_autorizo"].includes(decision)) return { ok: false, mensaje: "No sé qué decidiste." };
  const revisado = Array.isArray(b.revisado) ? [...new Set(b.revisado.filter(x => typeof x === "string"))] : [];
  if (revisado.some(x => !PUNTOS.includes(x))) return { ok: false, mensaje: "Lo que palomeaste no está en la lista." };
  const nombre = limpio(b.nombre), puesto = limpio(b.puesto);
  const cambios = typeof b.cambios === "string" ? b.cambios.trim() : "";
  if (decision === "autorizo" && revisado.length !== PUNTOS.length) return { ok: false, mensaje: "Para autorizar, palomea los 8 puntos." };
  if (decision !== "autorizo" && cambios.length < 3) return { ok: false, mensaje: "Escribe qué hay que cambiar." };
  if (decision !== "autorizo" && cambios.length > 2000) return { ok: false, mensaje: "Lo que hay que cambiar es muy largo: hasta 2000 letras." };
  if (nombre.length < 3 || nombre.length > 120) return { ok: false, mensaje: "Escribe tu nombre." };
  if (puesto.length < 2 || puesto.length > 80) return { ok: false, mensaje: "Escribe tu puesto." };
  if (typeof b.prueba_huella !== "string" || !/^[0-9a-f]{64}$/.test(b.prueba_huella)) return { ok: false, mensaje: "No sé qué versión viste: vuelve a abrir el enlace." };
  if (decision !== "no_autorizo" && typeof b.firma !== "string") return { ok: false, mensaje: "Falta tu firma." };
  return {
    ok: true,
    datos: {
      decision,
      revisado: decision === "no_autorizo" ? [] : revisado,
      pdf_revisado: b.pdf_revisado === true,
      cambios: decision === "autorizo" ? null : cambios,
      nombre, puesto,
      prueba_huella: b.prueba_huella,
    },
  };
}

// lo que ve el cliente de lo que contestó la base (publico_enlace_abrir / publico_enlace_decidir): sin rutas ni ids. Las ligas firmadas las pone index.ts.
export function paraElCliente(r, ligas = {}) {
  const estado = r?.estado || "error";
  const ve = estado === "vigente" || estado === "decidido";
  const o = r?.orden || {}, p = r?.prueba || {}, d = r?.decision || null;
  return {
    estado,
    motivo: r?.motivo ?? null,
    ahora: r?.ahora ?? null,
    vence_en: r?.vence_en ?? null,
    orden: {
      folio: o.folio ?? null,
      producto: ve ? o.producto ?? null : null,
      cantidad: ve ? o.cantidad ?? null : null,
      ancho_cm: ve ? o.ancho_cm ?? null : null,
      alto_cm: ve ? o.alto_cm ?? null : null,
      tamano: ve ? o.tamano ?? null : null,
      tintas: ve ? o.tintas ?? null : null,
      tinta_frente: ve ? o.tinta_frente ?? null : null,
      tinta_vuelta: ve ? o.tinta_vuelta ?? null : null,
    },
    remitente: { nombre: r?.remitente?.nombre ?? null, rol: r?.remitente?.rol ?? null },
    prueba: {
      version: p.version ?? null,
      enviada_en: p.enviada_en ?? null,
      tipo: ve ? p.tipo ?? null : null,
      nombre: ve ? p.nombre ?? null : null,
      huella: ve ? p.huella ?? null : null,
      url: ve ? ligas.prueba ?? null : null,
    },
    decision: d ? {
      decision: d.decision, revisado: Array.isArray(d.revisado) ? d.revisado : [], pdf_revisado: !!d.pdf_revisado, cambios: d.cambios ?? null,
      nombre: d.nombre, puesto: d.puesto, decidida_en: d.decidida_en, version: d.version ?? null, firma_url: ligas.firma ?? null,
    } : null,
  };
}

// lo que ve el celular del código (publico_codigo_abrir): sin el id del código ni el de la orden
export function codigoParaElCelular(r) {
  return {
    estado: r?.estado || "error",
    motivo: r?.motivo ?? null,
    ahora: r?.ahora ?? null,
    vence_en: r?.vence_en ?? null,
    fotos: r?.fotos ?? null,
    max: r?.max ?? null,
    orden: { folio: r?.orden?.folio ?? null, producto: r?.estado === "vigente" ? r?.orden?.producto ?? null : null },
  };
}

// el archivo ya estaba en el depósito (el mismo, por su huella): no es error
export const esDuplicado = e => String(e?.statusCode ?? e?.status ?? "") === "409" || /already exists|duplicate/i.test(String(e?.message || ""));

// v10.84.204 — lo que se rechaza ANTES de leer el cuerpo (por su content-length, o porque no es POST) lo lee y lo tira primero: la plataforma no entrega la
// respuesta mientras el cuerpo siga sin leer (medido en producción el 13-dic, ya desplegada: con 700 KB la función contestó el 413 en 0 ms y curl esperó 45 s
// sin respuesta). Se lee por pedazos, sin guardarlo; si la subida se corta a media lectura, se contesta igual. Devuelve cuántos bytes leyó.
export async function descartarCuerpo(req) {
  let n = 0;
  try {
    const r = req?.body?.getReader?.();
    if (!r) return 0;
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      n += value?.length || 0;
    }
  } catch { /* se cortó: ya no hay nada que esperar */ }
  return n;
}
