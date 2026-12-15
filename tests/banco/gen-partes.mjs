// Genera un banco de prueba con los modales de «Facturar por partes» EXTRAÍDOS de un App.jsx (actual o de HEAD),
// con sus dependencias reales (tokens, estilos, escStack, ConfirmModal) y la base simulada.
// Uso: node gen-banco.mjs <App.jsx> <dirSalida>
// Variantes por URL (?a=1&b=2): emisor=off · historica=1 · corona=1 · saldo=1 · unapieza=1 · candidatas=0 ·
//   falla=1 (la base responde con error) · guarda=lento («Facturar siguiente parte» tarda 3 s) · folioexiste=0 (el split crea sin preguntar por folios en cobranza)
//   hakuna=1|resto|restoviejo (v10.84.66): P-0571 de RESTAURANTES HAKUNA, 35,000 piezas por $27,560, con las facturas por
//   adelantado F-130 ($18,268.35, 20,000 pzas) y F-131 ($13,701.27, 15,000 pzas), cada una UN centavo arriba de la orden porque
//   el CFDI calcula precio unitario (6 decimales) × cantidad. «1»: todo por facturar; «resto»: F-130 ya ligada con el dinero de
//   la orden (quedan $11,811.43); «restoviejo»: F-130 ligada con el de su CFDI, como antes (quedan $11,811.42).
//   etapa=in_production (v10.84.89): la orden todavía no llega a Salidas (F-90 de P-0544: se liga el anticipo como primera parte)
import fs from "node:fs";
import path from "node:path";
import { LIGA_FUENTES, copiarFuentes } from "./fuentes.mjs";   // (15-oct) las letras, del propio banco: ninguna página sale a Google Fonts
const [, , srcPath, outDir] = process.argv;
const L = fs.readFileSync(srcPath, "utf8").replace(/\r\n/g, "\n").split("\n");
const find = (pred, desc) => { const i = L.findIndex(pred); if (i < 0) throw new Error("no encuentro " + desc); return i; };
const line = (re, desc) => L[find(l => re.test(l), desc)];
const fnBlock = name => { const s = find(l => l.startsWith("function " + name + "("), name); let e = s; while (L[++e] !== "}") { if (e > s + 2000) throw new Error("sin cierre " + name); } return L.slice(s, e + 1).join("\n"); };
const partes = [
  `import React, { useState, useEffect, useCallback, useMemo, useRef, useLayoutEffect } from "react";`,
  `import { createRoot } from "react-dom/client";`,
  `import { cuadrarPartes } from "../src/lib/cuadrarPartes.js";`,
  // v10.84.209 — las facturas que juntas dan el total (src/lib/ligarPorPartes.js), si el App.jsx la usa (el de antes no: la corrida doble)
  ...L.filter(l => /^import \{[^}]*\} from "\.\/lib\/ligarPorPartes\.js";/.test(l)).map(l => l.replace(/;.*$/, ";").replace('"./lib/', '"../src/lib/')),
  line(/^import \{ Broadcast as BroadcastIcon/, "íconos"),
  line(/^const C=\{/, "C"), line(/^const F=\{/, "F"),
  line(/^const inp=/, "inp"), line(/^const lbl=/, "lbl"), line(/^const bt=/, "bt"), line(/^const bs=/, "bs"),
  line(/^const escStack=/, "escStack"), line(/^if\(typeof document!=="undefined"&&!escStack\._bound\)/, "escStack bind"),
  fnBlock("useEscClose"),
  // v10.84.81 — ConfirmModal regresa el foco a donde estaba al cerrarse (useDevolverFoco); el código anterior no lo tiene
  ...(L.some(l => l.startsWith("function useDevolverFoco(")) ? [fnBlock("useDevolverFoco")] : []),
  // desde v10.84.33: la trampa del Tab (no existe en versiones anteriores: se omite si no está)
  ...(L.some(l => l.startsWith("const FOCOS_DIALOGO=")) ? [line(/^const FOCOS_DIALOGO=/, "FOCOS_DIALOGO"), fnBlock("atraparTab")] : []),
  `const Q = new URLSearchParams(location.search);
const EMISOR = Q.get("emisor") !== "off", HIST = Q.get("historica") === "1", CORONA = Q.get("corona") === "1";
const SALDO = Q.get("saldo") === "1", UNAPIEZA = Q.get("unapieza") === "1", SINCAND = Q.get("candidatas") === "0";
const FALLA = Q.get("falla") === "1", FOLIOEXISTE = Q.get("folioexiste") !== "0";
// v10.84.90 — guarda=lento: «Facturar siguiente parte» tarda 3 s en guardar (no 150 ms): «mientras guarda» es mientras guarda aunque la
//   máquina vaya lenta (lo mismo que inv-29: con el candado cargado el Esc llegaba ya terminado y aquí el diálogo sigue abierto)
const GUARDA_LENTO = Q.get("guarda") === "lento";
const HAKUNA = Q.get("hakuna") || "";
const db = {
  getFolioEmitterEnabled: async () => EMISOR,
  listLinkableInvoicesForSplit: async () => { if (Q.get("candidatas") === "falla") throw new Error("falla de prueba");   // v10.84.96
    return SINCAND ? [] : HAKUNA ? [
    ...(HAKUNA === "1" ? [{ doc_number: "F-130", doc_type: "factura", amount: 18268.35, issued_date: "2026-10-01", cfdi_status: "stamped", cabe: true, qty_cfdi: 20000 },
      // y una con piezas pero LEJOS de lo que la orden da por ellas (no es redondeo: un precio distinto)
      { doc_number: "F-133", doc_type: "factura", amount: 9999.99, issued_date: "2026-10-02", cfdi_status: "stamped", cabe: true, qty_cfdi: 20000 }] : []),
    { doc_number: "F-131", doc_type: "factura", amount: 13701.27, issued_date: "2026-10-01", cfdi_status: "stamped", cabe: true, qty_cfdi: 15000 },
  ] : [
    { doc_number: "F-90", doc_type: "factura", amount: 6887.5, issued_date: "2026-09-23", cfdi_status: "stamped", cabe: true, qty_cfdi: 0 },
    { doc_number: "F-77", doc_type: "factura", amount: 39602.4, issued_date: "2026-09-20", cfdi_status: "stamped", cabe: true, qty_cfdi: 0 },
    { doc_number: "F-131", doc_type: "factura", amount: 99000, issued_date: "2026-09-29", cfdi_status: "stamped", cabe: false },
  ]; },
  getClientBillingInfo: async () => CORONA ? { billing_mode: "anticipo", current_balance: 30000 } : { billing_mode: "normal", current_balance: SALDO ? 5000 : 0 },
  getNextFolioSuggestion: async t => t === "factura" ? "D-6001" : "R-900",
};`,
  fnBlock("ConfirmModal"), fnBlock("FolioAutoNote"), fnBlock("SaldoFavorAmarreBanner"),
  // v10.84.89: antes de Salidas la ventana dice dónde va la orden (el App.jsx de antes no la usa aquí, pero ya existía)
  ...(L.some(l => l.startsWith("const LUGAR_DE_ETAPA=")) ? [line(/^const LUGAR_DE_ETAPA=/, "LUGAR_DE_ETAPA")] : []),
  // v10.84.73: la ventana de la parte va en el marco común de las puertas de cancelar (con su escudo y el error en palabras); en las
  //   versiones de antes no existe y se omite (la corrida contra HEAD sigue armando el banco)
  ...(L.some(l => l.startsWith("function VentanaDeCancelar(")) ? [
    line(/^const escudoDeClics=/, "escudoDeClics"), line(/^const errorEnPalabras=/, "errorEnPalabras"), line(/^const motivoDeLaBase=/, "motivoDeLaBase"),
    // v10.84.207 — useEnvioDeCancelar (en el rango que se copia abajo) cierra el porqué de la base con conPunto; el App.jsx de antes no la tiene
    ...(L.some(l => l.startsWith("const conPunto=")) ? [line(/^const conPunto=/, "conPunto")] : []),
    L.slice(find(l => l.startsWith("// ─── v10.84.73 — LAS PUERTAS DE CANCELAR"), "el marco de cancelar"), find(l => l.startsWith("function CancelOrderModal("), "CancelOrderModal")).join("\n"),
  ] : []),
  L.slice(find(l => l.startsWith("function FacturarSiguienteParteModal("), "FSP"), find(l => l.startsWith("// ─── MATRIX CANCEL CONFIRM MODAL"), "MCC")).join("\n"),
  `const RESTO = UNAPIEZA ? { id: "s2", position: 2, doc_type: "por_facturar", invoice_folio: null, qty_portion: 1, amount_portion: 11.38, cancelled_at: null }
  : { id: "s2", position: 2, doc_type: "por_facturar", invoice_folio: null, qty_portion: 3000, amount_portion: 34140, cancelled_at: null };
const ORDER = { id: "o1", production_number: "P-0531", client: "PORTLAND STUDIO", product: "Etiquetas colgantes", quantity: 5000, price: 56900,
  order_type: "normal", created_by: HIST ? "import-historico" : "secretaria", client_id: "c1", stage: Q.get("etapa") || "salidas",
  splits: [{ id: "s1", position: 1, doc_type: "factura", invoice_folio: "F-44", qty_portion: 2000, amount_portion: 22760, cancelled_at: null }, RESTO] };
const ORDER_ULTIMA = { ...ORDER, splits: [{ id: "s9", position: 1, doc_type: "factura", invoice_folio: "F-120", qty_portion: 5000, amount_portion: 56900, cancelled_at: null }] };
const RESTO_H = HAKUNA === "1" ? { id: "h2", position: 1, doc_type: "por_facturar", invoice_folio: null, qty_portion: 35000, amount_portion: 27560, cancelled_at: null }
  : { id: "h2", position: 2, doc_type: "por_facturar", invoice_folio: null, qty_portion: 15000, amount_portion: HAKUNA === "restoviejo" ? 11811.42 : 11811.43, cancelled_at: null };
const ORDER_H = { id: "o2", production_number: "P-0571", client: "RESTAURANTES HAKUNA", product: "Cuponera", quantity: 35000, price: 27560,
  order_type: "normal", created_by: "secretaria", client_id: "c2", stage: "salidas", splits: [RESTO_H] };
const O = HAKUNA ? ORDER_H : ORDER, R = HAKUNA ? RESTO_H : RESTO;
// v10.84.209 — P-0908 de BRANDING RETAIL MEXICO (20,000 pzas, $5,400 + IVA = $6,264.00) con F-386 ($5,467.08, pagada) y F-420 ($796.92), hechas sin
//   orden: juntas dan el total. #abrir-split-ligar: «Facturar por partes» llega con las dos ligadas (lo que manda «Ligar F-386 y F-420» de «Asignar
//   folio»). #abrir-split-ligar1: P-0531 con F-90 ($6,887.50, un anticipo): llega con F-90 en la parte 1 y lo demás en «El resto, después».
//   #abrir-split-cands: P-0908 sin nada lleno (como la abre el detalle), con las facturas sin orden del cliente a la mano (cargarCandidatas).
//   candidatas=falla: no se pudieron leer · piezas=N: la P-0908 con N piezas · etapa=in_production: antes de Salidas (anticipadas)
const ORDER_B = { id: "o3", production_number: "P-0908", client: "BRANDING RETAIL MEXICO", product: "Etiquetas", quantity: Number(Q.get("piezas") || 20000), price: 5400,
  order_type: "normal", created_by: "secretaria", client_id: "c9", stage: Q.get("etapa") || "salidas", splits: [] };
const CAND_B = [{ doc_number: "F-386", doc_type: "factura", amount: 5467.08, balance: 0, status: "pagada", issued_date: "2026-12-04", dias_sin_orden: 11, monto_cuadra: false },
  { doc_number: "F-420", doc_type: "factura", amount: 796.92, balance: 796.92, status: "pendiente", issued_date: "2026-12-10", dias_sin_orden: 5, monto_cuadra: false }];
const CAND_F90 = [{ doc_number: "F-90", doc_type: "factura", amount: 6887.5, balance: 0, status: "pagada", issued_date: "2026-09-23", dias_sin_orden: 83, monto_cuadra: false }];
const cargarSplit = async id => { await new Promise(r => setTimeout(r, 120)); if (Q.get("candidatas") === "falla") return null; return id === "o3" ? CAND_B : CAND_F90; };
// (vuelta 2) ligar=grande: lo que se pide ligar se pasa del total (F-386 y F-440 por $9,999.99): llega vacía y lo dice
const LIGAR_B = Q.get("ligar") === "grande" ? [CAND_B[0], { ...CAND_B[1], doc_number: "F-440", amount: 9999.99, balance: 9999.99 }] : CAND_B;
const falla = () => { if (FALLA) throw new Error("La base rechazó la operación (prueba)"); };
function Banco() {
  const [m, setM] = useState(null);
  const [conf, setConf] = useState(null);
  const [log, setLog] = useState([]);
  const L = t => setLog(l => [...l, t]);
  return <div style={{ padding: 20, fontFamily: "'Geist',sans-serif", background: C.canvas, minHeight: "100vh" }}>
    <button id="abrir-sig" onClick={() => setM("sig")}>sig</button>
    <button id="abrir-split" onClick={() => setM("split")}>split</button>
    <button id="abrir-split-ligar" onClick={() => setM("splitLigar")}>splitLigar</button>
    <button id="abrir-split-ligar1" onClick={() => setM("splitLigar1")}>splitLigar1</button>
    <button id="abrir-split-cands" onClick={() => setM("splitCands")}>splitCands</button>
    <button id="abrir-cancel" onClick={() => setM("cancel")}>cancel</button>
    <button id="abrir-cancel-ultima" onClick={() => setM("cancelUltima")}>cancelUltima</button>
    {/* v10.84.89 — la ventana de confirmar con su tercera salida (la pregunta de anticipos lleva a «Facturar por partes») */}
    <button id="abrir-conf-extra" onClick={() => setConf({ zIndex: 1100, title: "Este cliente tiene una factura por adelantado sin ligar", message: "Ya tiene F-90 por $6,887.50.",
      confirmLabel: "Asignar el folio de todos modos", confirmColor: C.wn, onConfirm: async () => { setConf(null); L("conf:asignar"); },
      extra: { label: "Facturar por partes y ligar F-90", onClick: () => { setConf(null); L("conf:extra"); } } })}>confExtra</button>
    <pre id="log">{log.join("\\n")}</pre>
    {m === "sig" && <FacturarSiguienteParteModal order={O} resto={R} onClose={() => { L("sig:cerrado"); setM(null); }} onConfirm={async p => { L("sig:confirm " + JSON.stringify(p)); await new Promise(r => setTimeout(r, GUARDA_LENTO ? 3000 : 150)); falla(); }} />}
    {m === "split" && <SplitInvoiceModal order={{ ...O, splits: [] }} user="karla" userLogin="karla" onClose={() => { L("split:cerrado"); setM(null); }}
      onConfirm={async (payload, opts) => { L("split:intento " + JSON.stringify({ payload, opts })); await new Promise(r => setTimeout(r, 150)); if (FALLA) { L("toast:error"); return; }
        if (FOLIOEXISTE) setConf({ zIndex: 1100, title: "Folio ya existe en cobranza", message: "Uno o más de estos folios ya están registrados en cobranza.", confirmLabel: "Sí, ligar los que ya existen", confirmColor: C.fac, onConfirm: async () => { setConf(null); L("split:ligar"); } });
        else L("split:creado"); }} />}
    {(m === "splitLigar" || m === "splitLigar1" || m === "splitCands") && <SplitInvoiceModal order={m === "splitLigar1" ? { ...ORDER, splits: [] } : ORDER_B} user="karla" userLogin="karla"
      ligarDe={m === "splitLigar" ? LIGAR_B : m === "splitLigar1" ? CAND_F90 : null} cargarCandidatas={cargarSplit}
      onClose={() => { L("split:cerrado"); setM(null); }}
      onConfirm={async (payload, opts) => { L("split:intento " + JSON.stringify({ payload, opts })); await new Promise(r => setTimeout(r, 150)); if (FALLA) { L("toast:error"); return; } L("split:creado"); }} />}
    {(m === "cancel" || m === "cancelUltima") && <CancelarParteModal order={m === "cancel" ? ORDER : ORDER_ULTIMA} parte={m === "cancel" ? ORDER.splits[0] : ORDER_ULTIMA.splits[0]} onClose={() => { L("cancel:cerrado"); setM(null); }} onConfirm={async x => { L("cancel:confirm " + JSON.stringify(x)); await new Promise(r => setTimeout(r, 150)); falla(); }} />}
    {conf && <ConfirmModal {...conf} onClose={() => { setConf(null); L("conf:cerrado"); }} />}
  </div>;
}
createRoot(document.getElementById("root")).render(<Banco />);`,
];
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "banco.jsx"), partes.join("\n\n"), "utf8");
copiarFuentes(outDir);
fs.writeFileSync(path.join(outDir, "index.html"), `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>banco</title>
<link rel="icon" href="data:,">
${LIGA_FUENTES}
<style>body{margin:0;font-family:'Geist',sans-serif}*{box-sizing:border-box}</style></head><body><div id="root"></div><script type="module" src="./banco.jsx"></script></body></html>`, "utf8");
fs.writeFileSync(path.join(outDir, "vite.config.mjs"), `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import path from "node:path";
export default defineConfig({ root: path.dirname(fileURLToPath(import.meta.url)), plugins: [react()], server: { port: Number(process.env.BANCO_PORT || 5199), strictPort: true } });
`, "utf8");
console.log("banco listo en " + outDir);
