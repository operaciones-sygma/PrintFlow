// Banco del DETALLE DE LA ORDEN: DetailModal EXTRAÍDO de un App.jsx, con su lógica real (etapas, permisos, quién puede qué,
// los botones de flujo, los nombres internos, y desde v10.84.49 los pantones, el tiempo por etapa y el historial de cambios) y
// lo que lee o escribe la base SIMULADO: la imagen (SignedImg), Storage y la tabla al borrar el archivo, las RPC de los
// nombres internos y de los pantones (get_pantone_by_code, upsert_pantone) y el historial (db.getOrderChangeLog).
// Más variantes: caso=pantone (un Pantone sin color en el catálogo) · falla=pantone (la base rechaza fijar el color) ·
//   falla=historial (el historial no carga) · falla=historial1 (no carga la primera vez; «Reintentar» sí).
// Uso: node gen-detalle.mjs <App.jsx> <dirSalida>
// Variantes por URL: etapa=… · cliente=… · sinentrega=1 (sin fecha de entrega) ·caso=factura|partes|resto|espera|maquila|cancelada|borrador|salidas|remision|sinempaque|archivo (por defecto factura) ·
//   rol=karla|admin|produccion|preprensa|german|secretaria|vendedor|visor (por defecto karla) · falla=storage|tabla (borrar el
//   archivo: la base contesta con error) · falla=alias (la base rechaza agregar un nombre interno) · flujos=1 (los botones de flujo de todas las etapas y roles, como en el tablero) · login=… (otro usuario, p. ej. un vendedor que no es dueño) · abrir=1 (abre el detalle al cargar, para el detector)
// v10.84.171: caso=ocfoliocancelado (P-0685 en la OC-1060, cuyo folio compartido F-236 se canceló ante el SAT) · ocfolio=… (el folio compartido de la OC, si
//   no es el de la orden) · falla=oc (truena la lectura de oc_shared_folio_is_cancelled) · caso=foliocancelado (una orden sola con su folio cancelado)
import fs from "node:fs";
import path from "node:path";
import { LIGA_FUENTES, copiarFuentes } from "./fuentes.mjs";   // (15-oct) las letras, del propio banco: ninguna página sale a Google Fonts
import { importacionesDeLib } from "./extraer.mjs";
const [, , srcPath, outDir] = process.argv;
const L = fs.readFileSync(srcPath, "utf8").replace(/\r\n/g, "\n").split("\n");
const find = (pred, desc) => { const i = L.findIndex(pred); if (i < 0) throw new Error("no encuentro " + desc); return i; };
const line = (re, desc) => L[find(l => re.test(l), desc)];
const fnBlock = name => { const s = find(l => l.startsWith("function " + name + "("), name); let e = s; while (L[++e] !== "}") { if (e > s + 2000) throw new Error("sin cierre " + name); } return L.slice(s, e + 1).join("\n"); };
// un `const X = …` de varios renglones que cierra con «};» o «));» en la columna 0
const multi = (re, desc, fin = /^(\}|\)\)|\]);?\s*$/) => { const s = find(l => re.test(l), desc); if (/;\s*$/.test(L[s])) return L[s]; let e = s; while (!fin.test(L[++e])) { if (e > s + 400) throw new Error("sin cierre " + desc); } return L.slice(s, e + 1).join("\n"); };
const opcional = (cond, f) => cond ? [f()] : [];
// desde el renglón que empieza con `re` hasta el primero que cumple `fin` (inclusive), aunque el primero termine en «;»
// (getStale empieza con un `if(...)return null;` y `multi` lo tomaba como de un solo renglón)
const hasta = (re, fin, desc) => { const s = find(l => re.test(l), desc); let e = s; while (!fin.test(L[e])) { if (++e > s + 400) throw new Error("sin cierre " + desc); } return L.slice(s, e + 1).join("\n"); };
const partes = [
  `import React, { useState, useEffect, useCallback, useMemo, useRef, useLayoutEffect } from "react";`,
  `import { createRoot } from "react-dom/client";`,
  `import { createPortal } from "react-dom";`,   // v10.84.203 — «No es de esta orden» va en un portal
  line(/^import \{ Broadcast as BroadcastIcon/, "íconos"),
  ...importacionesDeLib(L.join("\n")),   // v10.84.91 — lo que App importa de ./lib/ (las categorías)
  `import * as CATS from "../src/lib/categorias.js";`,
  line(/^const C=\{/, "C"), line(/^const F=\{/, "F"),
  line(/^const inp=/, "inp"), line(/^const lbl=/, "lbl"), line(/^const bt=/, "bt"), line(/^const bs=/, "bs"),
  ...["lumHex", "tintaAA", "tenueAA"].flatMap(n => opcional(L.some(l => l.startsWith("const " + n + "=")), () => line(new RegExp("^const " + n + "="), n))),
  line(/^const fmt=/, "fmt"), line(/^const fD=/, "fD"), line(/^const fDT=/, "fDT"), line(/^const parseDate=/, "parseDate"),
  line(/^const escStack=/, "escStack"), line(/^if\(typeof document!=="undefined"&&!escStack\._bound\)/, "escStack bind"),
  fnBlock("useEscClose"),
  // v10.84.81 — ConfirmModal regresa el foco a donde estaba al cerrarse (useDevolverFoco); el código anterior no lo tiene
  ...(L.some(l => l.startsWith("function useDevolverFoco(")) ? [fnBlock("useDevolverFoco")] : []),
  ...opcional(L.some(l => l.startsWith("const FOCOS_DIALOGO=")), () => line(/^const FOCOS_DIALOGO=/, "FOCOS_DIALOGO")),
  ...opcional(L.some(l => l.startsWith("function atraparTab(")), () => fnBlock("atraparTab")),
  ...opcional(L.some(l => l.startsWith("function ConfirmModal(")), () => fnBlock("ConfirmModal")),
  multi(/^const STANDARD_SIZES=/, "STANDARD_SIZES"), line(/^const SS_BY_ID=/, "SS_BY_ID"), line(/^const ssLabel=/, "ssLabel"),
  ...(L.some(l => l.startsWith("const medidaCm=")) ? [line(/^const medidaCm=/, "medidaCm")] : []),   // v10.84.99
  multi(/^const PRIOS=/, "PRIOS"), line(/^const PM=/, "PM"),
  multi(/^const INT_FLOW=/, "INT_FLOW"), multi(/^const MAQ_FLOW=/, "MAQ_FLOW"), multi(/^const ALL_S=/, "ALL_S"), line(/^const SM=/, "SM"),
  multi(/^const ROLE_PEOPLE=/, "ROLE_PEOPLE"), line(/^const AUTHOR_NAME=\{\},AUTHOR_COLOR=\{\};/, "AUTHOR"),
  line(/^Object\.entries\(ROLE_PEOPLE\)/, "ROLE_PEOPLE forEach"), line(/^const USER_LOGIN_NAMES=/, "USER_LOGIN_NAMES"),
  line(/^Object\.entries\(USER_LOGIN_NAMES\)/, "USER_LOGIN_NAMES forEach"),
  line(/^const StageLbl=/, "StageLbl"), line(/^const PrioLbl=/, "PrioLbl"),
  line(/^const BADGE_TONES=/, "BADGE_TONES"), fnBlock("Badge"),
  line(/^const isSec=/, "isSec"), multi(/^const canEditWebOrder=/, "canEditWebOrder"),
  multi(/^const ACTION_ROLES = \{/, "ACTION_ROLES"), fnBlock("isVendedorOwnerByAgent"),
  line(/^const PRE_PROD_STAGES = /, "PRE_PROD_STAGES"), fnBlock("canVendedorEditPreProd"), fnBlock("canExecuteAction"),
  fnBlock("snoozeActive"),
  // v10.84.140 — lo atrasado: la ficha pregunta `vencidaAhora` (la lista que espera la factura del cliente no es «RETRASO»). Si el App.jsx la trae: el de
  //   antes no (la corrida doble). Sin esto el banco se quedaba en blanco y cada caso esperaba su tope (el candado de la 140 frenó por eso: «detalle» pasó de 12 min)
  //   v10.84.149 — y `vencidaAhora` pregunta `listaATiempo` (con `listaEn` y `finDeLaEntrega`): si el App.jsx las trae
  // v10.84.189; v10.84.193 — y lo que el detalle usa para decir cómo autorizó el cliente (las tres respuestas de la pregunta al salir de Diseño)
  ...["TEXTO_SIN_PRUEBA", "TEXTO_APROBO_PRUEBA", "TEXTO_SIN_VER_PRUEBA", "TEXTO_REIMPRESION", "TEXTO_PRUEBA_APROBADA", "TEXTO_FIRMO_PRUEBA", "RE_QUIEN_Y_POR_DONDE", "RE_REIMPRESION", "RE_FIRMO", "RE_PRUEBA_APROBADA", "TEXTO_ENVIO_PRUEBA", "RE_ENVIO", "TEXTO_POR_EL_ENLACE", "RE_POR_EL_ENLACE", "comoVaLaPrueba", "autorizacionDelCliente", "comoAutorizo"].flatMap(n => opcional(L.some(l => l.startsWith("const " + n + "=")), () => line(new RegExp("^const " + n + "="), n))),
  ...opcional(L.some(l => l.startsWith("const vencidaAhora=")), () => [line(/^const ETAPAS_LISTA=/, "ETAPAS_LISTA"), line(/^const esperaAlCliente=/, "esperaAlCliente"),
    //   v10.84.199 — y `listaEn` y `listaATiempo` cuentan con `ETAPAS_A_TIEMPO` (Empaque, Salidas y Recibida): si el App.jsx la trae. Sin ella el banco truena
    //   y «detalle» pasó de 12 minutos en el candado de la 199 (18:29-18:46), como en la 140
    ...(L.some(l => l.startsWith("const listaATiempo=")) ? [...(L.some(l => l.startsWith("const ETAPAS_A_TIEMPO=")) ? [line(/^const ETAPAS_A_TIEMPO=/, "ETAPAS_A_TIEMPO")] : []),
      line(/^const listaEn=/, "listaEn"), line(/^const finDeLaEntrega=/, "finDeLaEntrega"), line(/^const listaATiempo=/, "listaATiempo")] : []),
    // v10.84.186 — la cuenta del panel pregunta si se entregó a tiempo: lo entregado a tiempo no llega a rojo
    ...(L.some(l => l.startsWith("const entregadaATiempo=")) ? [hasta(/^const entregadaATiempo=/, /^};\s*$/, "entregadaATiempo")] : []),
    line(/^const vencidaAhora=/, "vencidaAhora")].join("\n")),
  // v10.84.150 — la franja de la pausa del detalle dice «Ya pidió factura · Asignar folio» a Karla (`etiquetaYaPidio`, con `seFoliaConAsignar`): si el App.jsx las trae
  ...opcional(L.some(l => l.startsWith("const etiquetaYaPidio=")), () => [line(/^const seFoliaConAsignar=/, "seFoliaConAsignar"), line(/^const etiquetaYaPidio=/, "etiquetaYaPidio")].join("\n")),
  multi(/^const ETAPA_NOMBRE = \{/, "ETAPA_NOMBRE"), multi(/^const etapaPreviaDeshacer = /, "etapaPreviaDeshacer"),
  multi(/^const vuelveAlDeshacer = /, "vuelveAlDeshacer"), multi(/^const liquidadaConSaldoAFavor = /, "liquidadaConSaldoAFavor", /\)\);\s*$/),
  // v10.84.112 — quién corrige el precio y de qué orden (si el App.jsx lo trae)
  ...(L.some(l => /^const foliadaParaCorregir = /.test(l)) ? [multi(/^const foliadaParaCorregir = /, "foliadaParaCorregir")] : []),   // v10.84.118
  // v10.84.174 — lo que falta de una orden por partes: sólo Dirección (si el App.jsx lo trae)
  ...(L.some(l => /^const restoParaCorregir = /.test(l)) ? [line(/^const restoPorFacturar = /, "restoPorFacturar"), multi(/^const restoParaCorregir = /, "restoParaCorregir")] : []),
  ...(L.some(l => /^const puedeCorregirPrecio = /.test(l)) ? [multi(/^const puedeCorregirPrecio = /, "puedeCorregirPrecio")] : []),
  // v10.84.113 — lo que Lupita puede cancelar (si el App.jsx lo trae)
  ...(L.some(l => /^const cancelaLaSecretaria = /.test(l)) ? [multi(/^const cancelaLaSecretaria = /, "cancelaLaSecretaria")] : []),
  // v10.84.172 — lo que no tiene nada facturado (las cuatro patas): «El cliente no pide factura» de la ficha y del «Más» (si el App.jsx lo trae)
  ...(L.some(l => /^const sinFacturar = /.test(l)) ? [multi(/^const sinFacturar = /, "sinFacturar")] : []),
  // v10.84.112 — «Reimprimir» es para producción: la regla de la ficha y del botón (si el App.jsx la trae)
  ...(L.some(l => /^const pideReimprimir = /.test(l)) ? [multi(/^const pideReimprimir = /, "pideReimprimir")] : []),
  line(/^const recProof=/, "recProof"), multi(/^const STAGE_SEQUENCE/, "STAGE_SEQUENCE"), multi(/^const ROLE_AREAS=\{/, "ROLE_AREAS"), fnBlock("getRevertOptions"), fnBlock("StageFlowButtons"),
  // el tiempo por etapa, el historial de cambios y los pantones REALES (v10.84.49): la base que leen y escriben va simulada abajo
  // v10.84.175 — la cuenta se fue a src/lib/tiempoPorEtapa.js (entra con importacionesDeLib); las de antes, sólo si el App.jsx las trae (la corrida doble)
  ...["bizMsBetween", "bizHoursBetween"].flatMap(n => opcional(L.some(l => l.startsWith("function " + n + "(")), () => line(new RegExp("^function " + n + "\\("), n))), line(/^function bizDaysBefore\(/, "bizDaysBefore"),
  // v10.84.177 — la cuenta del panel y del encabezado, y lo que recuerda si va abierto (si el App.jsx los trae: la corrida doble)
  ...opcional(L.some(l => l.startsWith("let TIEMPOS_ABIERTO")), () => line(/^let TIEMPOS_ABIERTO/, "TIEMPOS_ABIERTO")),
  ...["nombreDeFirma", "fDia"].flatMap(n => opcional(L.some(l => l.startsWith("const " + n + "=")), () => line(new RegExp("^const " + n + "="), n))),   // v10.84.178
  ...["useMinuto", "tiemposDeLaOrden", "TiempoEnLaEtapa", "SinBitacora"].flatMap(n => opcional(L.some(l => l.startsWith("function " + n + "(")), () => fnBlock(n))),
  fnBlock("StageFlowHistory"), fnBlock("OrderChangeHistory"),
  ...["HexDelPantone"].flatMap(n => opcional(L.some(l => l.startsWith("function " + n + "(")), () => fnBlock(n))), fnBlock("PantoneChips"),
  fnBlock("PantoneInput"),   // el mismo campo del HEX en la forma de la orden (pantoneinput=1)
  // las alertas de la ficha (v10.84.50): RETRASO, estancada, la máquina con su reloj y a quién le toca
  line(/^const MACHINES=/, "MACHINES"), line(/^const DUE_MIN=/, "DUE_MIN"), line(/^const duePlausible=/, "duePlausible"), line(/^const isOverdue=/, "isOverdue"),
  line(/^const WAIT_STAGES=/, "WAIT_STAGES"), line(/^let MAINT_DOWN=/, "MAINT_DOWN"), line(/^const machineDown=/, "machineDown"),
  line(/^const bizHoursAgo=/, "bizHoursAgo"), line(/^function bizDaysUntil\(/, "bizDaysUntil"), hasta(/^const getStale=/, /return null\};\s*$/, "getStale"),
  multi(/^const STAGE_RESPONSIBLE = \{/, "STAGE_RESPONSIBLE"), line(/^const VENDEDORES_CON_USUARIO = /, "VENDEDORES_CON_USUARIO"),
  fnBlock("vendorDisplayName"), fnBlock("orderResponsible"), line(/^const fmtM=/, "fmtM"), fnBlock("LiveTimer"),
  // v10.84.204 — la marca «El cliente autorizó · por registrar» (alertasDeLaOrden la pide; el App.jsx de antes no la tiene): en el banco, ninguna decisión
  ...opcional(L.some(l => l.startsWith("function decisionDelClientePorRegistrar(")), () => [line(/^let CLIENTE_DECIDIO=/, "CLIENTE_DECIDIO"), line(/^const ETAPAS_DEL_ENLACE=/, "ETAPAS_DEL_ENLACE"),
    line(/^function decisionDelClientePorRegistrar\(/, "decisionDelClientePorRegistrar")].join("\n")),
  ...["alertasDeLaOrden", "banderasDeLaOrden", "accionesDelDetalle", "accionesDeLaFicha", "AgregarNota"].flatMap(n => opcional(L.some(l => l.startsWith("function " + n + "(")), () => fnBlock(n))),
  `const Q = new URLSearchParams(location.search);
const CASO = Q.get("caso") || "factura", ROL = Q.get("rol") || "karla", FALLA = Q.get("falla") || "";
const LOGIN = Q.get("login") || { karla: "karla", admin: "admin", produccion: "gerardo", preprensa: "noemi", german: "german", secretaria: "secretaria", vendedor: "manuel", visor: "dulce" }[ROL] || ROL;
let EMISOR_ON = true;
const bitacora = [];   // lo que el detalle le pide a la base y a la app (lo pinta el banco)
const anotar = t => { bitacora.push(t); window.dispatchEvent(new Event("bitacora")); };
// la base simulada: Storage y la tabla de órdenes contestan {error} como supabase-js (que NO lanza)
const supabase = {
  storage: { from: b => ({ createSignedUrls: async rutas => { anotar("storage:firmar " + b + " " + rutas.length); return { data: rutas.map(path => ({ path, signedUrl: IMG, error: null })), error: null }; }, remove: async rutas => { anotar("storage:remove " + b + " " + rutas.join(",")); return FALLA === "storage" ? { data: null, error: { message: "Storage no contestó" } } : { data: rutas, error: null }; } }) },
  // los nombres internos del cliente (ClientAliasManager real): falla=alias rechaza agregar uno
  rpc: async (n, a) => {
    // los pantones: el catálogo conoce dos; upsert_pantone escribe en el catálogo de TODOS (falla=pantone lo rechaza)
    if (n === "get_pantone_by_code") { const hex = { "SELECCION DE COLOR": "#3d3d3d", "PANTONE 185 C": "#e4002b" }[a.p_code]; return { data: hex ? [{ code: a.p_code, hex }] : [], error: null }; }
    if (n === "upsert_pantone") { anotar("rpc:upsert_pantone " + a.p_code + " " + a.p_hex); return FALLA === "pantone" ? { data: null, error: { message: "permiso denegado" } } : { data: null, error: null }; }
    anotar("rpc:" + n); if (n === "get_client_aliases") return { data: [], error: null };
    if (FALLA === "alias") return { data: null, error: { message: "permiso denegado" } }; return { data: [a.p_alias], error: null }; },
  // v10.84.203 — la evidencia de la orden (EvidenciaDeLaOrden): por omisión ninguna; Q evidencia=falla, la lectura truena
  from: t => ({ select: () => { const q = { eq: () => q, order: () => q, then: (ok, mal) => Promise.resolve(Q.get("evidencia") === "falla" ? { data: null, error: { message: "503" } } : { data: [], error: null }).then(ok, mal) }; return q; }, update: campos => ({ eq: async (c, v) => { anotar("tabla:update " + t + " " + JSON.stringify(campos)); return FALLA === "tabla" ? { error: { message: "permiso denegado" } } : { error: null }; } }) }),
};
// el historial de cambios: getOrderChangeLog LANZA si la base falla (falla=historial siempre; historial1, sólo la primera vez)
let vecesHistorial = 0;
// v10.84.171 — la OC con folio compartido cancelado (F-236 de PORTLAND, OC-1060, 2-nov): la base lo confirma sólo mientras el folio de la OC sea F-236
//   (window.__folioOC lo cambia con el detalle abierto); falla=oc, la lectura truena
const db = { orderFolioIsCancelled: async () => CASO === "foliocancelado",
  ocSharedFolioIsCancelled: async ocId => { anotar("db:ocSharedFolioIsCancelled " + ocId); if (FALLA === "oc") throw new Error("oc_shared_folio_is_cancelled: 503");
    return CASO === "ocfoliocancelado" && (window.__folioOC || Q.get("ocfolio") || "F-236") === "F-236"; },
  getOrderChangeLog: async () => { vecesHistorial++; anotar("db:getOrderChangeLog");
    if (FALLA === "historial" || (FALLA === "historial1" && vecesHistorial === 1)) throw new Error("getOrderChangeLog: 503 Service Unavailable");
    return [{ field: "price", field_label: "Precio", value_before: 5200, value_after: 5649, stage_at_change: "salidas", changed_by: "karla", changed_at: "2026-09-30T18:00:00Z" },
            { field: "due_date", field_label: "Fecha de entrega", value_before: "2026-09-27", value_after: "2026-09-29", stage_at_change: "draft", changed_by: "secretaria", changed_at: "2026-09-25T17:00:00Z" },
            // v10.84.91 — historial=cat: un cambio de categoría, como lo anota la base (el código, no el nombre)
            ...(Q.get("historial") === "cat" ? [{ field: "categoria", field_label: "Categoría", value_before: "otro", value_after: "formas", stage_at_change: "design", changed_by: "secretaria", changed_at: "2026-09-26T10:00:00Z" }] : [])]; } };
const propsArchivoFirmado = () => ({});
const firmarOrderFile = async src => src;
const IMG = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#dfe6ee"/><text x="300" y="400" font-size="48" text-anchor="middle" fill="#4a6572">ARTE</text></svg>');
function SignedImg({ src, alt, style, onClick, title, fallback }) { return <img src={IMG} alt={alt} style={style} onClick={onClick} title={title} />; }`,
  fnBlock("ClientAliasManager"),
  ...["escudoDeClics", "FilaDelDetalle", "SeccionDelDetalle"].flatMap(n => opcional(L.some(l => l.startsWith("const " + n + "=")), () => line(new RegExp("^const " + n + "="), n))),
  // v10.84.67 — «Ya está lista: pasar a Salidas» en «Más» (Karla) usa lo de «En la planta»
  ...["ETAPAS_JALABLES", "ETAPAS_JALABLES_MAQUILA", "recibeDeMaquila", "faltaParaRecibir", "destinoAlJalar", "sePuedeJalar", "LUGAR_DE_ETAPA"].flatMap(n => opcional(L.some(l => l.startsWith("const " + n + "=")), () => line(new RegExp("^const " + n + "="), n))),
  ...opcional(L.some(l => l.startsWith("function dondeVa(")), () => fnBlock("dondeVa")),
  // v10.84.203 — la evidencia de la autorización en el detalle (opcionales: el App.jsx de antes no los tiene)
  ...["EV_DEPOSITO", "pesoEnPalabras", "errorEnPalabras", "porQueNoSeSubio"].flatMap(n => opcional(L.some(l => l.startsWith("const " + n + "=")), () => line(new RegExp("^const " + n + "="), n))),
  ...opcional(L.some(l => l.startsWith("function EvidenciaDeLaOrden(")), () => "let AUTH_UID = null;"),
  ...["userDisplayName", "MarcarNoEsDeEstaOrden", "EvidenciaDeLaOrden"].flatMap(n => opcional(L.some(l => l.startsWith("function " + n + "(")) && L.some(l => l.startsWith("function EvidenciaDeLaOrden(")), () => fnBlock(n))),
  // v10.84.204 — el enlace al cliente en el detalle (opcional: el App.jsx de antes no lo tiene). En el banco la base no tiene enlaces: no dice nada, o «Sin enlace»
  ...["PRUEBAS_DEPOSITO", "motivoDelApagado", "conPunto"].flatMap(n => opcional(L.some(l => l.startsWith("const " + n + "=")), () => line(new RegExp("^const " + n + "="), n))),
  ...opcional(L.some(l => l.startsWith("function EnlaceDelCliente(")), () => fnBlock("EnlaceDelCliente")),
  fnBlock("DetailModal"),
  ...["MasDelDetalle", "MenuMasDelDetalle"].flatMap(n => opcional(L.some(l => l.startsWith("function " + n + "(")), () => fnBlock(n))),
  `const BASE = { id: "OP-MUH77BVYVQW", client: "SILVIA MARGARITA MARTINEZ HERNANDEZ", client_id: "c1", client_agent: "ALEJANDRA DELGADO",
  client_email: "erigrafia@hotmail.com", client_phone: "4731296625", client_lada: "+52", client_rfc: "MAHS680416LEA",
  product: "FORMATO 5 PUNTOS DE SEGURIDAD", product_type: "Formatos", quantity: 5000, created_at: "2026-09-25T16:20:00Z", created_by: "secretaria",
  due_date: "2026-09-29", paper_type: "BRISTOL", paper_grammage: 180, standard_size: "media_carta", ink_front: "4", ink_back: "4",
  pantone_front: ["SELECCION DE COLOR"], finishes: "Forma Suelta", agent: "Manuel", price: 5649, order_type: "interna",
  image_url: "img1", image_url_2: "img2", plate_status: "new", delivery_calculated_at: "2026-09-25T16:20:00Z", timeline: [{ stage: "draft" }, { stage: "design" }], notes_log: [], priority: "normal" };
const CASOS = {
  factura: { ...BASE, production_number: "P-0554", stage: "delivered", invoice_folio: "F-117", invoice_type: "factura", payment_status: "paid",
    payment_method: "transferencia", invoiced_by: "karla", invoiced_at: "2026-09-30T22:23:00Z", delivered_at: "2026-09-30T22:23:00Z" },
  partes: { ...BASE, production_number: "P-0571", client: "RESTAURANTES HAKUNA", stage: "delivered", quantity: 35000, price: 27560, has_splits: true,
    splits: [{ id: "s1", position: 1, doc_type: "factura", invoice_folio: "F-144", qty_portion: 20000, amount_portion: 15748.57 },
             { id: "s2", position: 2, doc_type: "factura", invoice_folio: "F-145", qty_portion: 15000, amount_portion: 11811.43 }] },
  resto: { ...BASE, production_number: "P-0571", client: "RESTAURANTES HAKUNA", stage: "delivered", quantity: 35000, price: 27560, has_splits: true,
    splits: [{ id: "s1", position: 1, doc_type: "factura", invoice_folio: "F-144", qty_portion: 20000, amount_portion: 15748.57 },
             { id: "s3", position: 2, doc_type: "por_facturar", qty_portion: 15000, amount_portion: 11811.43 }] },
  maquila: { ...BASE, production_number: "P-0598", client: "LIC. ORLANDO CASAS", stage: "maq_in_progress", order_type: "maquila", maq_provider: "MAKILA",
    maq_cost: 450, maq_price: null, price: null, quantity: 1, product: "MEDIDA 2.95X2.23 CON VELCRO", product_type: "LONA", image_url: null, image_url_2: null },
  cancelada: { ...BASE, production_number: "P-0405", client: "GOBIERNO DEL ESTADO DE GUANAJUATO", stage: "maq_cancelled", order_type: "maquila",
    maq_provider: "TRODAT", maq_cost: 646, maq_price: 972, cancellation_reason: "Orden repetida, la original y la que se queda es la P-0397",
    cancelled_by: "admin", cancelled_at: "2026-09-01T00:24:00Z", nc_emitted: false },
  borrador: { ...BASE, production_number: "P-0607", client: "LIC. ORLANDO CASAS", stage: "draft", quantity: 17, product: "IMPRESION DIGITAL",
    product_type: "GAFETTES", notes: "1ER. CORREO", validated_by_production: false, validated_by_preprensa: false, image_url_2: null, created_by: "secretaria" },
  salidas: { ...BASE, production_number: "P-0580", client: "LIC. ORLANDO CASAS", stage: "salidas", quantity: 100, price: 1450, image_url_2: null },
  remision: { ...BASE, production_number: "P-0577", client: "IMPRENTA LEON", stage: "delivered", invoice_folio: "RS-34", invoice_type: "remision",
    invoiced_by: "karla", invoiced_at: "2026-10-01T18:00:00Z", delivered_at: "2026-10-01T18:00:00Z" },
  sinempaque: { ...BASE, production_number: "P-0568", stage: "delivered", sin_empaque_sygma: true, invoice_folio: "RS-35", invoice_type: "remision" },
  espera: { ...BASE, production_number: "P-0590", stage: "salidas", image_url_2: null, snooze_reason: "El cliente aún no ha pedido factura/remisión",
    snooze_stage: "salidas", snoozed_by: "karla", snooze_until: null },
  archivo: { ...BASE, production_number: "P-0612", stage: "design", file_url: "https://x.supabase.co/storage/v1/object/public/order-files/P-0612/arte%20final.pdf",
    file_name: "arte final.pdf", image_url: null, image_url_2: null },
  // un Pantone que el catálogo no tiene (se le puede fijar el color) y uno que sí
  pantone: { ...BASE, production_number: "P-0599", stage: "ctp", pantone_front: ["PANTONE 7621 C"], pantone_back: ["PANTONE 185 C"], image_url_2: null },
  // lo que la ficha avisa: retrasada, urgente, la copia impresa obsoleta, montada en una prensa (con su reloj)
  alertas: { ...BASE, production_number: "P-0591", stage: "in_production", priority: "urgente", needs_reprint: true, print_version: 1,
    current_machine: "off_pm74", machine_queue_position: 0, machine_log: [{ machine: "off_pm74", started: "2026-10-06T15:00:00Z" }], image_url_2: null },
  // un pedido web sin archivo, sin validar (preprensa avisa a Lupita que falta)
  web: { ...BASE, production_number: "P-0613", stage: "draft", source: "web", web_order_ref: "W-1001", file_url: null, validated_by_preprensa: false, image_url_2: null },
  // en Empaque, montada en la máquina que también se llama «Empaque» (vm_manual)
  empaque: { ...BASE, production_number: "P-0585", stage: "packaging", current_machine: "vm_manual", machine_queue_position: 0,
    machine_log: [{ machine: "vm_manual", started: "2026-10-06T15:00:00Z" }], image_url_2: null },
  // TODAS las alertas y banderas a la vez (para ver que el encabezado no se coma el diálogo)
  todas: { ...BASE, production_number: "P-0592", client: "GOBIERNO DEL ESTADO DE GUANAJUATO, SECRETARÍA DE EDUCACIÓN", stage: "in_production", priority: "urgente",
    needs_reprint: true, print_version: 3, returned_at: "2026-10-02T12:00:00Z", return_reason: "Color fuera de tono", has_post_invoice_edits: true,
    returned_from_order_id: "OP-X", return_covered_by_folio: "F-101", bill_to_client_id: "c9", bill_to_name: "PREMIUM RESTAURANT BRANDS", bill_to_rfc: "PRB0101011A1",
    sin_empaque_sygma: true, current_machine: "off_pm74", machine_queue_position: 0, machine_log: [{ machine: "off_pm74", started: "2026-10-06T15:00:00Z" }] },
};
// v10.84.91 — la categoría de cada caso como la deja la base (la sugerida; «otro» si ninguna regla la reconoce; sin ella el inventario) y
//   dos casos: inventario (tipo «stock», sin categoría: es un canal) y sinclasificar (un nombre nuevo que ninguna regla reconoce: la base
//   la deja vacía)
CASOS.inventario = { ...BASE, production_number: "P-0656", client: "CUADRA BOOTS", stage: "delivered", product_type: "stock", product: "Caja bota alta", categoria: null,
  invoice_folio: "F-153", invoice_type: "factura", delivered_at: "2026-10-09T18:00:00Z" };
CASOS.sinclasificar = { ...BASE, production_number: "P-0655", stage: "design", product_type: "SELLOS DE GOMA", categoria: null };
// v10.84.171 — P-0685 de PORTLAND LEATHER, en la OC-1060 con folio compartido F-236, que se canceló ante el SAT (2-nov: «las órdenes no se liberaron»)
CASOS.ocfoliocancelado = { ...BASE, production_number: "P-0685", client: "PORTLAND LEATHER", stage: "delivered", invoice_folio: "F-236", invoice_type: "factura",
  purchase_order_id: "OC-1060", invoiced_by: "karla", invoiced_at: "2026-10-29T19:46:01Z", delivered_at: "2026-10-29T19:46:01Z", price: 11500, payment_status: "unpaid" };
// v10.84.175 — «Tiempo por etapa» con una bitácora de verdad (P-0609, con lo que regresó, tres máquinas y la entrega), dentro del detalle real
CASOS.tiempos = { ...BASE, production_number: "P-0609", stage: "delivered", delivered_at: "2026-10-29T22:52:03Z", created_at: "2026-10-07T23:05:58Z", invoice_folio: "F-240", invoice_type: "factura", timeline: [
  ["2026-10-07T23:05:59Z", "draft", "secretaria", "📋 Orden creada"], ["2026-10-07T23:21:30Z", null, "preprensa", "✅ Validada por Pre-prensa"], ["2026-10-07T23:38:09Z", null, "produccion", "✅ Validada por Producción"],
  ["2026-10-07T23:38:09Z", "design", "produccion", "📝 → 🎨 Ambos validaron → Diseño"], ["2026-10-08T00:03:44Z", "draft", "preprensa", "↩️ Regresada de 🎨 Diseño → 📝 Validar · Razón: cambio de medida"],
  ["2026-10-08T00:20:17Z", null, "preprensa", "✅ Validada por Pre-prensa"], ["2026-10-08T00:43:29Z", null, "produccion", "✅ Validada por Producción"], ["2026-10-08T00:43:29Z", "design", "produccion", "📝 → 🎨 Ambos validaron → Diseño"],
  ["2026-10-08T15:08:13Z", "ctp", "preprensa", "🎨 Diseño → 💿 CTP"], ["2026-10-08T15:57:57Z", "ctp", "german", "🏭 CTP"], ["2026-10-08T15:58:01Z", "ctp", "german", "🏭 Procesadora"], ["2026-10-08T15:58:03Z", "placas_listas", "german", "💿 CTP → 📋 Placas Listas"],
  ["2026-10-08T17:16:37Z", "ready", "produccion", "📋 Placas Listas → ✅ Lista para imprimir"], ["2026-10-08T17:16:50Z", "in_production", "produccion", "🏭 Printmaster 74 (turno 3)"], ["2026-10-09T00:46:00Z", "in_production", "produccion", "🏭 Cilíndrica (turno 2)"],
  ["2026-10-09T16:13:41Z", "in_production", "produccion", "🏭 Polar 115"], ["2026-10-09T19:57:48Z", "packaging", "produccion", "⚙️ Máquina → 📦 Empaque"], ["2026-10-09T22:16:22Z", "salidas", "produccion", "📦 Empaque → 📤 Salidas"],
  ["2026-10-14T15:33:51Z", null, "karla", "🧾 En espera: el cliente no ha pedido factura"], ["2026-10-29T22:51:59Z", null, "karla", "🔔 Reactivada"],
  ["2026-10-29T22:52:03Z", null, "karla", "📄 Asignado folio F-240 (Factura) · ✅ Entregada · ⏳ Pendiente cobro"]].map(([date, to, by, action]) => ({ date, by, action, ...(to ? { to } : {}) })) };
// v10.84.177 — viva en una máquina, y con el maquilador: el encabezado dice cuánto lleva
const bitacora2 = filas => filas.map(([date, to, by, action]) => ({ date, by, action, ...(to ? { to } : {}) }));
CASOS.tiemposviva = { ...BASE, production_number: "P-0705", stage: "in_production", created_at: "2026-10-28T18:05:26Z", image_url_2: null, current_machine: "off_pm74", machine_queue_position: 0, timeline: bitacora2([
  ["2026-10-28T18:05:26Z", "draft", "vendedor", "📋 Orden creada"], ["2026-10-28T18:16:00Z", null, "preprensa", "✅ Validada por Pre-prensa"], ["2026-10-28T21:54:27Z", null, "produccion", "✅ Validada por Producción"],
  ["2026-10-28T21:54:28Z", "design", "produccion", "📝 → 🎨 Ambos validaron → Diseño"], ["2026-10-30T01:25:34Z", "ready", "preprensa", "🎨 Diseño → ✅ Lista para imprimir"], ["2026-10-30T16:20:06Z", "in_production", "produccion", "🏭 Printmaster 74 (turno 3)"]]) };
CASOS.tiemposmaquila = { ...BASE, production_number: "P-0702", stage: "maq_in_progress", order_type: "maquila", maq_provider: "MAKILA", created_at: "2026-10-28T00:20:44Z", image_url: null, image_url_2: null, timeline: bitacora2([
  ["2026-10-28T00:20:45Z", "maq_created", "secretaria", "📋 Orden creada"], ["2026-10-28T00:20:56Z", "maq_sent", "secretaria", "📋 Creada (Maquila) → 🚚 Enviada a Maquila"], ["2026-10-28T00:20:57Z", "maq_in_progress", "secretaria", "🚚 Enviada a Maquila → ⚙️ Proceso en Maquila"]]) };
// v10.84.186 — lleva semanas en CTP (lo normal, 8 h): Dirección ve que se pasó; los demás, sólo el tiempo
CASOS.tiemposrojo = { ...BASE, production_number: "P-0707", stage: "ctp", created_at: "2026-10-01T15:00:00Z", image_url_2: null, delivered_at: null, timeline: bitacora2([
  ["2026-10-01T15:00:00Z", "draft", "secretaria", "📋 Orden creada"], ["2026-10-01T15:10:00Z", null, "preprensa", "✅ Validada por Pre-prensa"], ["2026-10-01T15:20:00Z", null, "produccion", "✅ Validada por Producción"],
  ["2026-10-01T15:20:00Z", "design", "produccion", "📝 → 🎨 Ambos validaron → Diseño"], ["2026-10-01T16:00:00Z", "ctp", "preprensa", "🎨 Diseño → 💿 CTP"]]) };
const categoriaDe = t => CATS.categoriaSugerida(t) ?? (String(t || "").trim() && !CATS.esVentaDeInventario(t) ? "otro" : null);
Object.values(CASOS).forEach(o => { if (!("categoria" in o)) o.categoria = categoriaDe(o.product_type); });
// etapa=… cambia la etapa del caso (para barrer etapas y roles); cliente=… cambia el nombre del cliente
const ORDEN = { ...(CASOS[CASO] || CASOS.factura), ...(Q.get("etapa") ? { stage: Q.get("etapa"), order_type: Q.get("etapa").startsWith("maq_") ? "maquila" : (CASOS[CASO] || CASOS.factura).order_type } : {}),
  ...(Q.get("cliente") ? { client: Q.get("cliente") } : {}), ...(Q.get("sinentrega") ? { due_date: null } : {}),
  ...(Q.get("agente") ? { agent: Q.get("agente") } : {}) };   // agente=Genaro: la maquila de un vendedor con usuario
// v10.84.53 — la ventana que abre la app para una acción (folio, cancelar, regresar…), como las de verdad: encima del detalle
//   (zIndex 999), Esc por la pila (useEscClose), el foco en su panel; «Hecho» la termina (a la orden le ponen folio y se
//   entrega). ventana=sinrol: sin role="dialog", como seis de las ventanas de la app.
const ENCIMA_BANCO = new Set(["corregir_precio", "facturar_siguiente_parte", "deliver_with_invoice", "deliver_covered", "deliver_only", "split_invoice", "pre_invoice", "apply_historic_folio", "refacturar",
  "deshacer_saldo", "deshacer_cancelacion", "cancel_with_nc", "cancel_order", "revert", "snooze", "waste", "send_maquila", "delete",
  "jalar_a_salidas"]);   // v10.84.67 — la pregunta de «pasar a Salidas» (App) sale encima del detalle
function VentanaDeAccion({ nombre, onClose, onHecho }) {
  useEscClose(onClose);
  const ref = useRef(null);
  // ventana=sinfoco: sin role="dialog" y SIN tomar el foco, como «Cancelar orden» y «Poner en espera» de la app (v10.84.53:
  //   el foco se perdía al cerrarlas; lo encontró la prueba con las ventanas reales)
  useEffect(() => { if (Q.get("ventana") !== "sinfoco") ref.current?.focus(); }, []);
  const rol = ["sinrol", "sinfoco"].includes(Q.get("ventana")) ? {} : { role: "dialog", "aria-modal": "true", "aria-label": "Ventana de " + nombre };
  return <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.3)", zIndex: 999, display: "flex", alignItems: "center", justifyContent: "center" }} onClick={onClose}>
    <div ref={ref} tabIndex={-1} {...rol} data-ventana={nombre} onClick={e => e.stopPropagation()} style={{ background: "#fff", padding: 20, borderRadius: 12, outline: "none" }}>
      <div>Ventana de la acción: {nombre}</div>
      <button onClick={onClose}>Cancelar</button> <button onClick={onHecho}>Hecho</button>
    </div></div>;
}
function Banco() {
  const [abierto, setAbierto] = useState(Q.get("abrir") === "1");
  const [ventana, setVentana] = useState(null);
  const [, refresca] = useState(0);
  // el dato que cambia con el detalle abierto (como lo haría el tiempo real): window.__cambiar({ invoice_folio: "F-200" })
  const [orden, setOrden] = useState(ORDEN);
  useEffect(() => { window.__cambiar = p => { if (p.invoice_folio) window.__folioOC = p.invoice_folio; setOrden(o => ({ ...o, ...p })); }; }, []);
  useEffect(() => { const f = () => refresca(n => n + 1); window.addEventListener("bitacora", f); return () => window.removeEventListener("bitacora", f); }, []);
  // pantoneinput=1: el campo de Pantones de la FORMA de la orden (PantoneInput), con el mismo «#HEX» que el detalle
  if (Q.get("pantoneinput") === "1") return <div style={{ padding: 20, background: C.canvas, minHeight: "100vh" }}>
    <button id="abrir-detalle">(la forma de la orden)</button>
    <PantoneInput label="Pantones frente" value={["PANTONE 7621 C", "PANTONE 185 C"]} onChange={v => anotar("onChange " + v.join(","))} />
    <pre id="log">{bitacora.join("\\n")}</pre></div>;
  // flujos=1: los botones de flujo de TODAS las etapas con todos los roles, como en el tablero (sin variante): para comparar
  //   versiones y comprobar que el tablero no cambió
  if (Q.get("flujos") === "1") return <div><button id="abrir-detalle">(los botones de flujo)</button>{ALL_S.flatMap(s => ["admin", "karla", "produccion", "preprensa", "german", "secretaria", "vendedor"].map(r =>
    <div key={s.id + r} data-k={s.id + "|" + r}><StageFlowButtons o={{ ...BASE, production_number: "P-1", stage: s.id, order_type: s.id.startsWith("maq_") ? "maquila" : "interna" }} role={r} onAction={() => {}} /></div>))}<pre id="log" /></div>;
  return <div style={{ padding: 20, fontFamily: "'Geist',sans-serif", background: C.canvas, minHeight: "100vh" }}>
    {/* el tablero de atrás (v10.84.54): un clic que le llega se anota, como el que abría otra orden tras un doble clic */}
    <div id="tablero" style={{ position: "fixed", inset: 0, zIndex: 0 }} onClick={() => anotar("clic en el tablero")} />
    <div style={{ position: "relative", zIndex: 1 }}>
    <button id="abrir-detalle" onClick={() => setAbierto(true)}>abrir el detalle</button>
    <button id="fondo-1">botón del tablero 1</button> <button id="fondo-2">botón del tablero 2</button>
    <pre id="log">{bitacora.join("\\n")}</pre>
    </div>
    {abierto && <DetailModal order={orden} role={ROL} userLogin={LOGIN}
      oc={orden.purchase_order_id ? { id: orden.purchase_order_id, shared_invoice_folio: Q.get("ocfolio") || orden.invoice_folio, status: "completed" } : null}
      onClose={() => { anotar("cerrado"); setAbierto(false); }} onPrint={() => anotar("imprimir")}
      onAction={(id, accion, arg) => { anotar("accion:" + accion + (arg ? " " + arg : "")); if (ENCIMA_BANCO.has(accion) && Q.get("ventana") !== "nunca") setVentana(accion);
        // la nota rápida como la hace App: aparece al instante; si la base la rechaza (falla=nota), la recarga la quita
        if (accion === "quick_note") { setOrden(o => ({ ...o, notes_log: [...(o.notes_log || []), { text: arg, by: ROL, date: new Date().toISOString() }] }));
          if (FALLA === "nota") setTimeout(() => { anotar("la base rechazó la nota"); setOrden(o => ({ ...o, notes_log: (o.notes_log || []).slice(0, -1) })); }, 500); } }} />}
    {/* ventana=nunca: la app sólo enseña un aviso (p. ej. «ya tiene folio») y no abre ventana */}
    {ventana && <VentanaDeAccion nombre={ventana} onClose={() => { anotar("ventana cerrada"); setVentana(null); }}
      onHecho={() => { anotar("ventana hecha"); setVentana(null); setOrden(o => ({ ...o, invoice_folio: "F-300", invoice_type: "factura", stage: "delivered" })); }} />}
  </div>;
}
createRoot(document.getElementById("root")).render(<Banco />);`,
];
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "banco.jsx"), partes.join("\n\n"), "utf8");
copiarFuentes(outDir);
fs.writeFileSync(path.join(outDir, "index.html"), `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>banco detalle de la orden</title>
<link rel="icon" href="data:,">
${LIGA_FUENTES}
<style>body{margin:0;font-family:'Geist',sans-serif}*{box-sizing:border-box}</style></head><body><div id="root"></div><script type="module" src="./banco.jsx"></script></body></html>`, "utf8");
fs.writeFileSync(path.join(outDir, "vite.config.mjs"), `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import path from "node:path";
export default defineConfig({ root: path.dirname(fileURLToPath(import.meta.url)), plugins: [react()], server: { port: Number(process.env.BANCO_PORT || 5196), strictPort: true } });
`, "utf8");
console.log("banco del detalle listo en " + outDir);
