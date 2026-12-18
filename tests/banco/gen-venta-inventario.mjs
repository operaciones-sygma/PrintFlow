// Banco de la «VENTA DESDE INVENTARIO» (el carrito de `InventoryModal` → `BulkSellModal`) y del precio de cada producto del catálogo, EXTRAÍDO de App.jsx
// por extraer.mjs con lo que usa. v10.84.167 (Marcelo, 22-oct-2026: «me llamó la atención que PrintFlow infle el precio por dividirlos… podemos asustar al
// cliente»): el carrito pedía UN total y la base lo repartía por piezas; ahora cada producto lleva su precio. La base va simulada.
// Se anota en #log: «db <función> <json>», «aviso <texto>» (el showToast de App), «cerrar».
// Uso: node gen-venta-inventario.mjs <App.jsx> <dirSalida>
// Variantes por URL: rol=admin|karla|secretaria|produccion (karla) · falla=vender (la base rechaza la venta) · falla=precio (la base no guarda el
// precio) · falla=cambiado (alguien más cambió el producto mientras se editaba) · emisor=0 (el folio se teclea, como antes del 1-sep) · lento=1 (la
// venta y guardar el precio tardan 1.5 s: para el doble clic y Esc mientras trabaja) · nombres=raros (vuelta 2: nombres larguísimos, sin espacios, de una
// letra, con acentos, emoji y de derecha a izquierda, del catálogo de break-ui) · muchos=1000 (mil productos más en el catálogo)
// v10.84.168 (F-234 de Cuadra, 30-oct: la factura hecha por adelantado que el carrito no sabía ligar): adelantadas=igual (F-234 de MANUFACTURERA por
// $47,560.00, lo que suma la «venta típica» de las pruebas) · otro-importe (F-234 por $50,000.00) · igual-sin-iva (F-234 por $41,000.00, lo de la venta
// típica sin IVA) · remision (RS-41, remisión por adelantado de $41,000.00) · otro-cliente (F-234 de TIENDAS, del mismo apartado y
// el mismo importe) · dos-iguales (F-234 y F-240, las dos por $47,560.00) · muchas (doce de MANUFACTURERA, ninguna del importe) · raras (F-234 con un
// motivo larguísimo, comillas, «&» y emoji) · falla=adelantadas (la lectura falla) · falla=adelantadas1 (sólo la primera lectura falla: «Reintentar»)
// · falla=ligar (la base rechaza el ligado) · falla=ya-ligada (otra persona la ligó con el carrito abierto: la base lo rechaza y la lectura ya no la
// trae) · falla=red-ligar (sin conexión, pero la base sí la ligó) · falla=red-ligar-sin (sin conexión y no la ligó) · falla=ligar-y-lectura (sin conexión,
// y la relectura también falla) · lentoAd=10 (la lectura tarda 10 s: pasa el tope de 8 s) · lentoAd=1 (la lectura tarda 1.5 s) · lentoAd=c-man (sólo la de MANUFACTURERA: su respuesta llega después
// de la de otro cliente elegido luego)
// v10.84.170 (el freno de la base, 170b): la base simulada FRENA como la de verdad el folio nuevo si el cliente tiene una hecha por adelantado del mismo
// tipo e importe (±2 centavos) sin ligar, salvo las que nombra «No es de esta venta» (venderDeInventarioAunqueHaya) · falla=frena (la que llegó después
// de leer: al vender aparece F-234 y la base frena; la relectura ya la trae) · falla=frena-y-lectura (igual, y la relectura falla) · falla=frena-otra
// (con «No es de esta venta» llega F-241, que no se vio: la base frena por ella) · falla=frena-sin-leer (la primera lectura falla, «Ya revisé», y al
// vender la base frena por F-234; la relectura ya la trae)
// v10.84.222 (el camino del carrito, parte 3: los datos del SAT de cada producto): los productos traen specs.cfdi como en producción el 18-dic (la lectura de
// las 13:23 con el ENTRA de Central). sat=… (separadas por coma): flexrider (agrega «ETIQUETA COLGANTE FLEXRIDER AZUL» como nació el 23-nov, sin datos
// del SAT) · sin-<id> (ese producto sin datos: sin-pe, sin-pb…) · mala-<id> (con datos que no sirven: la clave de 7 números) · ninguno (nadie tiene) ·
// kgm100 (China blanco en KGM con 100 piezas por unidad, y el carrito lo vende a 80 por kilo). falla=cambiado-una (la primera vez que se guarda el
// producto, otra persona ya le había puesto los datos de «Etiqueta colgante»: la base dice que cambió; volver a leer los trae y lo demás se guarda) ·
// falla=cambiado-y-lectura (igual, y la primera relectura del catálogo falla) · falla=cambiado-sin-cambio (la base no lo guarda y nadie lo cambió: lo que haría
// un permiso que falta). Guardar el producto devuelve el renglón como lo deja la base.
import fs from "node:fs";
import path from "node:path";
import { LIGA_FUENTES, copiarFuentes } from "./fuentes.mjs";
import { extraer, importacionesDeLib } from "./extraer.mjs";
const [, , srcPath, outDir] = process.argv;
const fuente = fs.readFileSync(srcPath, "utf8");
const L = fuente.replace(/\r\n/g, "\n").split("\n");
const iconos = L.find(l => /^import \{ Broadcast as BroadcastIcon/.test(l));
if (!iconos) throw new Error("no encuentro la importación de los íconos");
const { codigo } = extraer(fuente, ["InventoryModal"], { simulados: ["supabase", "db"] });
const partes = [
  `import React, { useState, useEffect, useCallback, useMemo, useRef, useLayoutEffect } from "react";`,
  `import { createRoot } from "react-dom/client";`,
  iconos,
  ...importacionesDeLib(fuente),
  `const registro = [];
const anota = t => { registro.push(t); const el = document.getElementById("log"); if (el) el.textContent = registro.join("\\n"); };
window.alert = m => anota("alert: " + String(m).split("\\n")[0]);
window.confirm = m => { anota("confirm: " + String(m).split("\\n")[0]); return true; };
const Q = new URLSearchParams(location.search);
const ROL = Q.get("rol") || "karla", FALLA = Q.get("falla") || "", EMISOR = Q.get("emisor") !== "0", LENTO = Q.get("lento") === "1";
const RAROS = Q.get("nombres") === "raros", MUCHOS = Number(Q.get("muchos") || 0);
const ADEL = Q.get("adelantadas") || "", LENTO_AD = Q.get("lentoAd") || "";
let lecturasAd = 0, yaLigada = false;   // falla=ya-ligada: otra persona ligó F-234 con el carrito abierto (la base lo rechaza y ya no sale en la lectura)
let lecturaRota = false;                 // falla=ligar-y-lectura: el ligado falla por red y la relectura también
const espera = ms => new Promise(r => setTimeout(r, ms));
const T = s => new Date(s).toISOString();
const POOL = "pool-cuadra";
// Como en producción (22-oct-2026): el apartado de Cuadra con sus tres razones sociales, el papel de china sin impresión por kilo (80 hojas/kg), el
// impreso, la etiqueta y el soporte con su precio de lista, y el cordón todavía sin precio.
// v10.84.222 — cada uno con sus datos del SAT de producción (specs.cfdi, 18-dic)
const SAT_PIEZA = clave => ({ unidad: "PIEZA", clave_unidad: "H87", clave_prod_serv: clave, piezas_por_unidad: 1 });
let PRODUCTOS = [
  { id: "pb", name: "China blanco (relleno)", sku: "CHIN-BLA", stock_pool_id: POOL, client_id: null, unit_price: 40, stock_actual: 400000, active: true,
    specs: { sell_unit: "kg", units_per_kg: 80, nombre_factura: "PAPEL KRAFT PARA RELLENAR 25", nombre_factura_cliente: { "c-fac": "PAPEL KRAFT BLANCO PARA RELLENO" },
      cfdi: { unidad: "KILOGRAMOS", clave_unidad: "KGM", clave_prod_serv: "60121117", piezas_por_unidad: 80 } }, updated_at: T("2026-10-20T10:00:00-06:00") },
  { id: "pi", name: "China impreso", sku: "CHIN-IMP", stock_pool_id: POOL, client_id: null, unit_price: 0.62, stock_actual: 20000, active: true,
    specs: { nombre_factura: "PAPEL ESTAMPADO CUADRA CHINA", cfdi: { unidad: "MILLAR", clave_unidad: "T3", clave_prod_serv: "60121117", piezas_por_unidad: 1000 } }, updated_at: T("2026-10-20T10:00:00-06:00") },
  { id: "pe", name: "Etiqueta colgante", sku: "ETIQ-COLG", stock_pool_id: POOL, client_id: null, unit_price: 2.1, stock_actual: 50000, active: true,
    specs: { nombre_factura: "ETIQUETA CUADRA COLGANTE 25 CR", cfdi: SAT_PIEZA("55121600") }, updated_at: T("2026-10-20T10:00:00-06:00") },
  { id: "ps", name: "Soporte 3-25 (grande)", sku: "SOP-3-25", stock_pool_id: POOL, client_id: null, unit_price: 3.41, stock_actual: 20000, active: true,
    specs: { cfdi: SAT_PIEZA("24141508") }, updated_at: T("2026-10-20T10:00:00-06:00") },
  { id: "pc", name: "Cordón para Etiqueta", sku: "CORD-ETIQ", stock_pool_id: POOL, client_id: null, unit_price: null, stock_actual: 4000, active: true,
    specs: { cfdi: SAT_PIEZA("55121505") }, updated_at: null },
];
if (RAROS) PRODUCTOS.push(
  { id: "pl", name: "Etiqueta colgante «Edición Navidad» — Niño & Señora 🎄 con cordón dorado extra largo para botas de piel", sku: "ETIQ-NAV-2026-ÑÑ", stock_pool_id: POOL, client_id: null, unit_price: 2.75, stock_actual: 3000, active: true,
    specs: { nombre_factura: "ETIQUETA COLGANTE EDICIÓN NAVIDAD NIÑO Y SEÑORA CON CORDÓN DORADO EXTRA LARGO PARA BOTAS DE PIEL MODELO 2026 TEMPORADA OTOÑO-INVIERNO 🎄" }, updated_at: T("2026-10-20T10:00:00-06:00") },
  { id: "pn", name: "ETIQUETAPARABOTASSINESPACIOSNINGUNOPARAPARTIRLAPALABRAENRENGLONESDELCATALOGO", sku: "SIN-ESP", stock_pool_id: POOL, client_id: null, unit_price: 1, stock_actual: 900, active: true,
    specs: { nombre_factura: "NOMBREENLAFACTURASINESPACIOSQUENOSEPUEDEPARTIRENNINGUNLADOPARAVERSIROMPELATARJETA" }, updated_at: T("2026-10-20T10:00:00-06:00") },
  { id: "px", name: "X", sku: null, stock_pool_id: POOL, client_id: null, unit_price: 0.5, stock_actual: 10, active: true, specs: {}, updated_at: T("2026-10-20T10:00:00-06:00") },
  { id: "pa", name: "ملصق عربي للأحذية", sku: "RTL-01", stock_pool_id: POOL, client_id: null, unit_price: 1.5, stock_actual: 500, active: true,
    specs: { nombre_factura: "ملصق عربي" }, updated_at: T("2026-10-20T10:00:00-06:00") });
for (let i = 1; i <= MUCHOS; i++) PRODUCTOS.push({ id: "m" + i, name: "Producto " + String(i).padStart(4, "0"), sku: "M-" + i, stock_pool_id: POOL, client_id: null,
  unit_price: Math.round(i * 37) / 100, stock_actual: 100 + i, active: true, specs: {}, updated_at: T("2026-10-20T10:00:00-06:00") });
// v10.84.222 — los raros y los mil también con sus datos del SAT (como todo el catálogo de producción): las pruebas de antes venden igual
for (const prod of PRODUCTOS) if (!prod.specs.cfdi) prod.specs.cfdi = SAT_PIEZA("55121600");
const SAT = (Q.get("sat") || "").split(",").map(s => s.trim()).filter(Boolean);
if (SAT.includes("flexrider")) PRODUCTOS.push({ id: "pf", name: "ETIQUETA COLGANTE FLEXRIDER AZUL", sku: "ETIQ- FLEX", stock_pool_id: POOL, client_id: null, unit_price: 7.51,
  stock_actual: 3000, active: true, specs: { nombre_factura: "ETIQUETA COLGANTE FLEXRIDER AZUL" }, updated_at: T("2026-11-23T10:24:22-06:00") });
for (const s of SAT) {
  const m = /^(sin|mala)-(.+)$/.exec(s); if (!m) continue;
  const prod = PRODUCTOS.find(x => x.id === m[2]); if (!prod) continue;
  if (m[1] === "sin") delete prod.specs.cfdi; else prod.specs.cfdi = { ...SAT_PIEZA("5512160") };
}
if (SAT.includes("ninguno")) for (const prod of PRODUCTOS) delete prod.specs.cfdi;
if (SAT.includes("kgm100")) PRODUCTOS[0].specs.cfdi.piezas_por_unidad = 100;
let lecturasCatalogo = 0, yaCambiado = false;   // falla=cambiado-una / cambiado-y-lectura
const CLIENTES = [
  { id: "c-man", name: "MANUFACTURERA DE BOTAS CUADRA", stock_pool_id: POOL, pool_name: "Cuadra" },
  { id: "c-tie", name: "TIENDAS CUADRA", stock_pool_id: POOL, pool_name: "Cuadra" },
  { id: "c-fac", name: "FABRICA DE ALTA CALIDAD", stock_pool_id: POOL, pool_name: "Cuadra" },
];
// v10.84.168 — las facturas hechas por adelantado, como las contesta public.facturas_por_adelantado_para_venta: las del cliente y las de su apartado,
//   cada una con es_de_otro_cliente según a quién se le pregunta
const NOTA_ADELANTADA = "FACTURA POR ADELANTADO, sin orden de producción. Motivo: El cliente solicita la factura antes de entregar el pedido. Se liga en PrintFlow: si es todo el trabajo, al asignarle folio a su orden o a su OC.";
const adelantada = (doc, cliente, amount, extra = {}) => ({ doc_number: doc, doc_type: "factura", amount, balance: amount, status: "pendiente", cfdi_status: "stamped",
  issued_date: "2026-10-28", dias_sin_orden: 2, notas: NOTA_ADELANTADA, client_id: cliente.id, cliente: cliente.name, ...extra });
const ADELANTADAS = (() => {
  const [man, tie] = CLIENTES;
  if (ADEL === "igual") return [adelantada("F-234", man, 47560)];
  if (ADEL === "otro-importe") return [adelantada("F-234", man, 50000)];
  // lo que suma la venta típica SIN IVA ($41,000.00): una factura así no es de una venta con remisión; una remisión así, sí
  if (ADEL === "igual-sin-iva") return [adelantada("F-234", man, 41000)];
  if (ADEL === "remision") return [adelantada("RS-41", man, 41000, { doc_type: "remision", cfdi_status: "none" })];
  if (ADEL === "otro-cliente") return [adelantada("F-234", tie, 47560)];
  if (ADEL === "dos-iguales") return [adelantada("F-234", man, 47560), adelantada("F-240", man, 47560, { issued_date: "2026-10-30", dias_sin_orden: 0 })];
  if (ADEL === "muchas") return Array.from({ length: 12 }, (_, i) => adelantada("F-3" + String(i + 10), man, 1000 + i * 111.11));
  if (ADEL === "raras") return [adelantada("F-234", man, 47560, { notas: "FACTURA POR ADELANTADO. Motivo: " +
    "El cliente «Botas & Más 🎄» pide la factura YA porque su contador cierra el mes y no acepta remisiones ni facturas sin orden de compra firmada ".repeat(3) + ". Se liga en PrintFlow." })];
  return [];
})();
// v10.84.170 — lo que la base sabe además de lo leído (las que llegaron después de leer) y su freno, con la regla de bulk_sell_from_stock (170b)
let aparecio = [];
const adelantadasVivas = () => yaLigada ? [] : [...ADELANTADAS, ...aparecio];
const queFrenan = args => adelantadasVivas().filter(f => f.client_id === args.dest_client_id && f.doc_type === args.invoice_type
  && Math.abs(Math.round(Number(f.amount) * 100) - Math.round(Number(args.total_amount) * 100)) <= 2);
const freno = (lista, args) => Object.assign(new Error((CLIENTES.find(c => c.id === args.dest_client_id)?.name || "El cliente") + " ya tiene "
  + lista.map(f => f.doc_number).join(" y ") + " hecha por adelantado y sin ligar, por $" + Number(lista[0].amount).toLocaleString("en-US", { minimumFractionDigits: 2 })
  + ", el importe de esta venta: véndela ligándola («Vender y ligar») o, si de verdad es otra venta, elige «No es de esta venta» (si no lo ves,"
  + " actualiza la página). Si no, se le cobraría dos veces."), { code: "PFADL", details: lista.map(f => f.doc_number).join(",") });
const db = {
  loadClientProducts: async () => {
    await espera(40); anota("db loadClientProducts"); lecturasCatalogo++;
    // falla=cambiado-y-lectura: la primera relectura después de que la base dijo «cambió» falla (la de al abrir, no)
    if (FALLA === "cambiado-y-lectura" && yaCambiado && lecturasCatalogo === 2) throw new Error("loadClientProducts: Failed to fetch");
    return PRODUCTOS.map(x => ({ ...x, specs: x.specs ? JSON.parse(JSON.stringify(x.specs)) : x.specs }));
  },
  loadStockMovements: async () => { await espera(40); return []; },
  loadSalidasDelApartado: async () => { await espera(40); return []; },
  loadCuadraOrdersHistory: async () => { await espera(40); return []; },
  deleteClientProduct: async id => { await espera(60); anota("db deleteClientProduct " + id); },
  saveClientProduct: async row => { await espera(60); anota("db saveClientProduct " + JSON.stringify(row)); PRODUCTOS.push({ id: "nuevo", stock_actual: 0, active: true, ...row }); },
  recordStockMovement: async m => { await espera(60); anota("db recordStockMovement " + m.kind + " " + m.qty); },
  getNextFolioSuggestion: async t => { await espera(30); return t === "factura" ? "F-300" : "RS-40"; },
  getFolioEmitterEnabled: async () => { await espera(30); return EMISOR; },
  bulkSellFromStock: async args => {
    await espera(LENTO ? 1500 : 150);
    anota("db bulkSellFromStock " + JSON.stringify({ items: args.items, total_amount: args.total_amount, invoice_type: args.invoice_type, dest_client_id: args.dest_client_id, folio: args.folio,
      payment_status: args.payment_status, pagos: (args.payment_refs || []).map(r => Number(r.amount)) }));
    if (FALLA === "vender") throw new Error("Stock insuficiente para Etiqueta colgante: 50 disponible vs 10000 requerido");
    if ((FALLA === "frena" || FALLA === "frena-y-lectura" || FALLA === "frena-sin-leer") && !aparecio.length) {
      aparecio = [adelantada("F-234", CLIENTES[0], 47560, { issued_date: "2026-10-31", dias_sin_orden: 0 })];
      if (FALLA === "frena-y-lectura") lecturaRota = true;
    }
    const frenan = queFrenan(args); if (frenan.length) throw freno(frenan, args);
    return { oc_id: "OC-1234", folio: EMISOR ? (args.invoice_type === "factura" ? "F-300" : "RS-40") : args.folio, invoice_type: args.invoice_type, items_count: args.items.length, total_amount: args.total_amount };
  },
  // v10.84.170 — «No es de esta venta»: la venta con folio nuevo nombrando las que se vieron (vender_de_inventario_aunque_haya)
  venderDeInventarioAunqueHaya: async args => {
    await espera(LENTO ? 1500 : 150);
    anota("db venderAunqueHaya " + JSON.stringify({ vistas: args.vistas, items: args.items, total_amount: args.total_amount, invoice_type: args.invoice_type,
      dest_client_id: args.dest_client_id, folio: args.folio, payment_status: args.payment_status, pagos: (args.payment_refs || []).map(r => Number(r.amount)) }));
    const vistas = (args.vistas || []).map(s => String(s).trim().toUpperCase()).filter(Boolean);
    if (!vistas.length) throw new Error("«No es de esta venta» necesita las facturas hechas por adelantado que viste: vuelve a abrir el carrito.");
    if (FALLA === "frena-otra" && !aparecio.length) aparecio = [adelantada("F-241", CLIENTES[0], 47560, { issued_date: "2026-10-31", dias_sin_orden: 0 })];
    const frenan = queFrenan(args).filter(f => !vistas.includes(f.doc_number)); if (frenan.length) throw freno(frenan, args);
    return { oc_id: "OC-1234", folio: EMISOR ? (args.invoice_type === "factura" ? "F-300" : "RS-40") : args.folio, invoice_type: args.invoice_type, items_count: args.items.length, total_amount: args.total_amount };
  },
  // v10.84.168 — lo que el carrito revisa antes de vender, y la venta que se liga a la factura que ya existe
  facturasPorAdelantadoParaVenta: async clientId => {
    lecturasAd++;
    const n = lecturasAd;
    // lentoAd=10: tarda 10 s (pasa el tope de 8 s del carrito: «está tardando» y luego «Llegó la revisión que tardaba»)
    await espera(LENTO_AD === "10" ? 10000 : LENTO_AD === "1" || LENTO_AD === clientId ? 1500 : 60);
    anota("db facturasPorAdelantado " + clientId);
    if (FALLA === "adelantadas" || ((FALLA === "adelantadas1" || FALLA === "frena-sin-leer") && n === 1) || lecturaRota) throw new Error("Failed to fetch");
    const c = CLIENTES.find(x => x.id === clientId);
    return adelantadasVivas().filter(f => f.client_id === clientId || (c && c.stock_pool_id === POOL)).map(f => ({ ...f, es_de_otro_cliente: f.client_id !== clientId }));
  },
  venderDeInventarioLigando: async args => {
    await espera(LENTO ? 1500 : 150);
    anota("db venderLigando " + JSON.stringify({ folio: args.folio, items: args.items, total_amount: args.total_amount, dest_client_id: args.dest_client_id,
      agent: args.agent, pagos: args.payment_refs || null, notas: args.notes || null }));
    if (FALLA === "ligar") throw new Error("F-234 ya está ligada a OC-1080: no se liga dos veces.");
    if (FALLA === "ya-ligada") { yaLigada = true; throw new Error("F-234 ya está ligada a OC-1080: no se liga dos veces."); }
    // sin conexión: la base SÍ la ligó y la respuesta se perdió (red-ligar), no la ligó (red-ligar-sin), o tampoco se puede volver a leer (ligar-y-lectura)
    if (FALLA === "red-ligar") { yaLigada = true; throw new TypeError("Failed to fetch"); }
    if (FALLA === "red-ligar-sin") throw new TypeError("Failed to fetch");
    if (FALLA === "ligar-y-lectura") { lecturaRota = true; throw new TypeError("Failed to fetch"); }
    return { oc_id: "OC-1234", folio: args.folio, ligada: true, invoice_type: "factura", items_count: args.items.length, total_amount: args.total_amount };
  },
  guardarPrecioDeProducto: async (producto, cambios) => {
    await espera(LENTO ? 1500 : 80);
    anota("db guardarPrecioDeProducto " + producto.id + " " + JSON.stringify(cambios));
    if (FALLA === "precio") throw new Error("la base no contestó");
    // lo que dice db.guardarPrecioDeProducto cuando el updated_at ya no es el que se leyó (v10.84.222: con su código, para ofrecer «Volver a leer»)
    const cambio = () => Object.assign(new Error("Alguien más cambió este producto mientras lo editabas"), { code: "PF_CAMBIADO" });
    if (FALLA === "cambiado") throw cambio();
    // falla=cambiado-sin-cambio: la base no devuelve el renglón y nadie lo cambió (lo que haría un permiso que falta): volver a leer trae la misma hora
    if (FALLA === "cambiado-sin-cambio") throw cambio();
    // falla=cambiado-una / cambiado-y-lectura: otra persona ya le había puesto los datos de «Etiqueta colgante» (y otra hora): la primera vez dice «cambió»
    const actual = PRODUCTOS.find(p => p.id === producto.id);
    if ((FALLA === "cambiado-una" || FALLA === "cambiado-y-lectura") && !yaCambiado) {
      yaCambiado = true;
      PRODUCTOS = PRODUCTOS.map(p => p.id === producto.id ? { ...p, specs: { ...p.specs, cfdi: SAT_PIEZA("55121600") }, updated_at: T("2026-12-18T13:40:00-06:00") } : p);
      throw cambio();
    }
    if (actual && actual.updated_at !== producto.updated_at) throw cambio();   // como la base: sólo si nadie lo cambió desde que se leyó
    const nuevo = { unit_price: cambios.unit_price, specs: cambios.specs, updated_at: new Date(Date.now() + 1000 * (lecturasCatalogo + 1)).toISOString() };
    PRODUCTOS = PRODUCTOS.map(p => p.id === producto.id ? { ...p, ...nuevo } : p);
    return { id: producto.id, ...JSON.parse(JSON.stringify(nuevo)) };   // el renglón como lo deja la base (id, unit_price, specs, updated_at)
  },
};
const supabase = { rpc: async (fn, a) => {
  await espera(30);
  if (fn === "list_stock_clients") return { data: CLIENTES, error: null };
  if (fn === "list_client_agents") return { data: [], error: null };
  if (fn === "get_client_seller_label") return { data: [{ username: "pepechuy", display_name: "Pepe Chuy" }], error: null };
  return { data: null, error: null };
} };`,
  `// ── extraído de App.jsx por extraer.mjs ──\n` + codigo,
  `function Banco() {
  const [abierto, setAbierto] = useState(true);
  const user = ROL, userLogin = ({ admin: "marcelo", karla: "karla", secretaria: "lupita", produccion: "gerardo" })[ROL] || ROL;
  const showToast = (t, tipo) => anota("aviso " + (tipo ? "(" + tipo + ") " : "") + t);
  return <div style={{ background: C.canvas, minHeight: "100vh", fontFamily: "'Geist',sans-serif" }}>
    <div id="barra" style={{ height: 57, display: "flex", alignItems: "center", gap: 8, padding: "0 16px", borderBottom: "0.5px solid #ddd", background: C.bg }}>
      <button id="atras-abrir" onClick={() => setAbierto(true)}>Abrir el inventario</button>
      <input id="atras-buscar" placeholder="Buscar orden..." />
    </div>
    {abierto && <InventoryModal user={user} userLogin={userLogin} clients={[]} showToast={showToast} onOpenInvoice={o => anota("factura " + (o?.id || ""))} onClose={() => { anota("cerrar"); setAbierto(false); }} />}
    <pre id="log" style={{ fontSize: 10, color: "#666", marginTop: 40 }}></pre>
  </div>;
}
createRoot(document.getElementById("root")).render(<Banco />);`,
];
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "banco.jsx"), partes.join("\n\n"), "utf8");
copiarFuentes(outDir);
fs.writeFileSync(path.join(outDir, "index.html"), `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>banco venta de inventario</title>
<link rel="icon" href="data:,">
${LIGA_FUENTES}
<style>body{margin:0;font-family:'Geist',sans-serif}*{box-sizing:border-box}</style></head><body><div id="root"></div><script type="module" src="./banco.jsx"></script></body></html>`, "utf8");
fs.writeFileSync(path.join(outDir, "vite.config.mjs"), `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import path from "node:path";
export default defineConfig({ root: path.dirname(fileURLToPath(import.meta.url)), plugins: [react()], server: { port: Number(process.env.BANCO_PORT || 5492), strictPort: true } });
`, "utf8");
console.log("banco de la venta de inventario listo en " + outDir);
