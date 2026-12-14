// ============================================================
// evidencia-publica — la ÚNICA puerta de las páginas públicas de PrintFlow (v10.84.204; Deno / Supabase Edge Function)
//   produccion.sygma.mx/autoriza/#t=…  el cliente ve su prueba y decide (abrir | decidir)
//   produccion.sygma.mx/foto/#c=…      el celular de Pre-prensa manda fotos de la evidencia (codigo | foto, ésta en multipart)
// ============================================================
// Lo que se decidió: docs/autorizacion-por-enlace.md. La lógica que se prueba con node vive en logica.js (scripts/probar-funcion-publica.mjs).
//
// ⚠ SE DESPLIEGA CON verify_jwt = FALSE, a propósito (Central, 13-dic): las páginas no tienen sesión ni llave. La autorización aquí es el TOKEN del enlace o
//   del código (24 bytes al azar, en el fragmento de la dirección: no llega a los registros de Vercel ni al Referer), que la base busca por su SHA-256. Con
//   verify_jwt = true la plataforma contestaría 401 antes de este código y las páginas morirían en silencio.
// ⚠ Su despliegue es producción: va con el OK de Marcelo.
//
// Usa la llave de servicio (SUPABASE_SERVICE_ROLE_KEY, la pone la plataforma) y llama SÓLO funciones de la base que sólo service_role puede ejecutar
// (publico_enlace_abrir, publico_enlace_decidir, publico_codigo_abrir, publico_foto_registrar): ellas validan todo, frenan a quien prueba enlaces al azar
// (20 intentos fallidos en 10 minutos por IP) y escriben. Aquí sólo se revisan tamaños y tipos (por los primeros bytes), se suben los archivos a sus
// depósitos (la firma a evidencias-autorizacion, las fotos a fotos-celular) y se firman ligas de 30 minutos. CORS: sólo https://produccion.sygma.mx.
// En los registros: la acción, el estado y el tiempo. NUNCA el token, la IP, el navegador ni un nombre.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import * as L from "./logica.js";

const LIGA_SEGUNDOS = 1800;
const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false, autoRefreshToken: false },
});

const json = (body: unknown, status: number, h: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...h, "Content-Type": "application/json; charset=utf-8" } });

// un error de la base con su código: 22023 es «lo que mandaste no se puede guardar» (con su mensaje para el cliente)
const invalido = (e: any) => e?.code === "22023";

async function firmar(deposito: string, ruta: string | null | undefined) {
  if (!ruta) return null;
  const { data, error } = await db.storage.from(deposito).createSignedUrl(ruta, LIGA_SEGUNDOS);
  if (error) throw error;
  return data?.signedUrl ?? null;
}
// la respuesta para el cliente, con las ligas firmadas de la prueba y de su firma (sólo si está vigente o ya decidió)
async function conLigas(r: any) {
  const ve = r?.estado === "vigente" || r?.estado === "decidido";
  const prueba = ve ? await firmar("pruebas-cliente", r?.prueba?.ruta) : null;
  const firma = r?.estado === "decidido" ? await firmar("evidencias-autorizacion", r?.decision?.firma_ruta) : null;
  return L.paraElCliente(r, { prueba, firma });
}

async function abrir(body: any, ip: string | null, h: Record<string, string>) {
  const { data, error } = await db.rpc("publico_enlace_abrir", { p_token_huella: await L.huellaDelToken(body?.t), p_ip: ip, p_contar: body?.recargar !== true });
  if (error) throw error;
  return { r: json(await conLigas(data), 200, h), estado: data?.estado };
}

async function decidir(body: any, ip: string | null, nav: string | null, h: Record<string, string>) {
  const v = L.validarDecision(body);
  if (!v.ok) return { r: json({ estado: "invalido", mensaje: v.mensaje }, 400, h), estado: "invalido" };
  const huella = await L.huellaDelToken(body?.t);
  // 1. ¿sigue vigente?, y de qué orden (sin contar otra apertura)
  const { data: a, error: ea } = await db.rpc("publico_enlace_abrir", { p_token_huella: huella, p_ip: ip, p_contar: false });
  if (ea) throw ea;
  if (a?.estado !== "vigente") return { r: json(await conLigas(a), 200, h), estado: a?.estado };   // «decidido»: su constancia
  // 2. la firma, al depósito de la evidencia (la imagen del trazo; su nombre es su huella)
  let firma: { huella: string; bytes: number } | null = null;
  if (v.datos.decision !== "no_autorizo") {
    const png = L.firmaDe(body?.firma);
    if (!png) return { r: json({ estado: "invalido", mensaje: "La firma no llegó bien: vuelve a firmar." }, 400, h), estado: "invalido" };
    const hf = await L.huellaHex(png);
    const { error: es } = await db.storage.from("evidencias-autorizacion").upload(`${a.order_id}/${hf}.png`, png, { contentType: "image/png", upsert: false });
    if (es && !L.esDuplicado(es)) throw es;
    firma = { huella: hf, bytes: png.length };
  }
  // 3. la decisión (la base vuelve a revisar todo, la guarda una vez, deja el renglón «📝» y avisa)
  const { data: d, error: ed } = await db.rpc("publico_enlace_decidir", {
    p_token_huella: huella, p_decision: v.datos.decision, p_revisado: v.datos.revisado, p_pdf_revisado: v.datos.pdf_revisado, p_cambios: v.datos.cambios,
    p_nombre: v.datos.nombre, p_puesto: v.datos.puesto, p_firma_huella: firma?.huella ?? null, p_firma_bytes: firma?.bytes ?? null,
    p_prueba_huella: v.datos.prueba_huella, p_ip: ip, p_navegador: nav,
  });
  if (ed) {
    if (invalido(ed)) return { r: json({ estado: "invalido", mensaje: ed.message }, 400, h), estado: "invalido" };
    throw ed;
  }
  return { r: json(await conLigas(d), 200, h), estado: d?.estado };
}

async function codigo(body: any, ip: string | null, h: Record<string, string>) {
  const { data, error } = await db.rpc("publico_codigo_abrir", { p_codigo_huella: await L.huellaDelToken(body?.c), p_ip: ip });
  if (error) throw error;
  return { r: json(L.codigoParaElCelular(data), 200, h), estado: data?.estado };
}

async function foto(req: Request, ip: string | null, nav: string | null, h: Record<string, string>) {
  // (lo que se rechaza sin leer se lee y se tira primero: si no, la plataforma no entrega la respuesta y el celular se queda «subiendo»; logica.js)
  if (Number(req.headers.get("content-length") || 0) > L.TOPE_FOTO + 64 * 1024) { await L.descartarCuerpo(req); return { r: json({ estado: "invalido", mensaje: "La foto pesa demasiado." }, 413, h), estado: "invalido" }; }
  const form = await req.formData();
  const archivo = form.get("archivo");
  if (!(archivo instanceof File)) return { r: json({ estado: "invalido", mensaje: "No llegó la foto." }, 400, h), estado: "invalido" };
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  if (bytes.length === 0 || bytes.length > L.TOPE_FOTO) return { r: json({ estado: "invalido", mensaje: "La foto pesa demasiado." }, 413, h), estado: "invalido" };
  const tipo = L.tipoPorBytes(bytes);
  if (!tipo || !(tipo in L.EXT)) return { r: json({ estado: "invalido", mensaje: "La foto va en JPG, PNG o WEBP." }, 400, h), estado: "invalido" };
  const huellaC = await L.huellaDelToken(form.get("c"));
  // ¿sigue vigente?, y de qué orden (si ya van las 5, ni se sube)
  const { data: a, error: ea } = await db.rpc("publico_codigo_abrir", { p_codigo_huella: huellaC, p_ip: ip });
  if (ea) throw ea;
  if (a?.estado !== "vigente") return { r: json(L.codigoParaElCelular(a), 200, h), estado: a?.estado };
  const hf = await L.huellaHex(bytes);
  const { error: es } = await db.storage.from("fotos-celular").upload(`${a.order_id}/${hf}.${(L.EXT as any)[tipo]}`, bytes, { contentType: tipo, upsert: false });
  if (es && !L.esDuplicado(es)) throw es;
  const { data: r, error: er } = await db.rpc("publico_foto_registrar", { p_codigo_huella: huellaC, p_huella: hf, p_tipo: tipo, p_bytes: bytes.length, p_ip: ip, p_navegador: nav });
  if (er) {
    if (invalido(er)) return { r: json({ estado: "invalido", mensaje: er.message }, 400, h), estado: "invalido" };
    throw er;
  }
  return { r: json({ estado: r?.estado, fotos: r?.fotos ?? null, max: r?.max ?? null, repetida: !!r?.repetida, vence_en: a?.vence_en ?? null }, 200, h), estado: r?.estado };
}

Deno.serve(async (req: Request) => {
  const h = L.cors(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method !== "POST") { await L.descartarCuerpo(req); return json({ estado: "invalido" }, 405, h); }
  const t0 = Date.now();
  let accion = "?", estado: string | undefined = "?";
  try {
    const ip = L.ipDe(req.headers), nav = L.navegadorDe(req.headers);
    if (String(req.headers.get("content-type") || "").startsWith("multipart/form-data")) {
      accion = "foto";
      const x = await foto(req, ip, nav, h);
      estado = x.estado;
      return x.r;
    }
    if (Number(req.headers.get("content-length") || 0) > L.TOPE_JSON) { estado = "invalido"; await L.descartarCuerpo(req); return json({ estado: "invalido", mensaje: "Lo que mandaste pesa demasiado." }, 413, h); }
    const texto = await req.text();
    if (texto.length > L.TOPE_JSON) { estado = "invalido"; return json({ estado: "invalido", mensaje: "Lo que mandaste pesa demasiado." }, 413, h); }
    let body: any = null;
    try { body = JSON.parse(texto); } catch { /* abajo: inválido */ }
    accion = typeof body?.accion === "string" ? body.accion.slice(0, 12) : "?";
    const x = accion === "abrir" ? await abrir(body, ip, h)
      : accion === "decidir" ? await decidir(body, ip, nav, h)
      : accion === "codigo" ? await codigo(body, ip, h)
      : { r: json({ estado: "invalido" }, 400, h), estado: "invalido" };
    estado = x.estado;
    return x.r;
  } catch (e: any) {
    estado = "error:" + String(e?.code || e?.name || "?").slice(0, 20);
    return json({ estado: "error" }, 500, h);
  } finally {
    console.log(JSON.stringify({ accion, estado, ms: Date.now() - t0 }));   // sin token, IP, navegador ni nombres
  }
});
