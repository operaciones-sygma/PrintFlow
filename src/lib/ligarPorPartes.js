// v10.84.209 — LAS FACTURAS SIN ORDEN QUE JUNTAS DAN EL TOTAL, Y «FACTURAR POR PARTES» QUE LLEGA LLENA (P-0908 de BRANDING, 15-dic).
//
// Karla abrió «Asignar folio y entregar» de P-0908 ($5,400 + IVA = $6,264.00, 20,000 pzas). F-386 ($5,467.08) y F-420 ($796.92), hechas sin orden,
// juntas dan el total; la ventana comparaba cada una sola y decía «No son del importe de esta orden». «Facturar por partes y ligar F-386» abría la
// ventana de partes vacía, y ahí el importe de una parte ligada salía de las piezas (17,456 × $0.27 = $4,713.12, no los $4,713.00 de F-386): el
// semáforo en verde y la base lo rechazaba hasta el final («no coincide»). Aquí, una vez para las tres puertas («Asignar folio y entregar», el folio
// anticipado y la pregunta de App al confirmarlo) y para «Facturar por partes»:
//   · facturasQueSuman: las combinaciones de 2 o más facturas sin orden del MISMO tipo que dan el total de la orden (con IVA la factura, sin IVA la
//     remisión), con la tolerancia de la base al ligar;
//   · planParaLigar: las partes para ligarlas, una por factura, con el subtotal de SU factura (a lo más un centavo movido por factura, el redondeo de
//     su CFDI, para que sumen lo de la orden sin salirse de lo que la base acepta) y las piezas en proporción (sumando las de la orden, cada parte con
//     al menos una); si no cubren el total, lo demás va en «Después (el resto)»;
//   · queLigar: lo que cada puerta ofrece (las que juntas dan el total, y la primera que cabe sola como parte);
//   · subtotalDeFactura / cabeEnLaFactura: el subtotal de una factura y si la base liga una parte de ese subtotal a esa factura.
// La regla de la base (assign_invoice_splits con p_allow_link, medida el 15-dic): la factura existe, es del mismo cliente, no está ligada y su importe
// es el de la parte con IVA, ±$0.02 (ABS(importe − ROUND(parte × 1.16, 2)) ≤ 0.02; sin IVA la remisión); y las partes suman lo de la orden (±$0.01).
// Vive fuera de App.jsx para probarse con Node (tests/romper/ligar-partes.mjs): la aritmética de dinero se prueba, no se confía.

const cts = n => Math.round((Number(n) || 0) * 100);
const TIPOS = new Set(["factura", "remision"]);
export const TOLERANCIA_CTS = 2;   // la de la base al ligar, en centavos del importe (con IVA la factura)

/** el subtotal (sin IVA) de una factura o remisión hecha sin orden; en centavos enteros (sin el flotante de amount / 1.16) */
export const subtotalDeFactura = c => (c?.doc_type === "factura" ? Math.round(cts(c?.amount) * 100 / 116) : cts(c?.amount)) / 100;

/** el importe con el que la base compara una parte de ese subtotal, en centavos (con IVA la factura: ROUND(parte × 1.16, 2)) */
const importeDeParte = (subtotal, docType) => docType === "factura" ? Math.round(cts(subtotal) * 116 / 100) : cts(subtotal);

/** true si la base liga una parte de ese subtotal (sin IVA) a esa factura */
export const cabeEnLaFactura = (subtotal, c) => !!c && TIPOS.has(c.doc_type) && cts(subtotal) > 0
  && Math.abs(importeDeParte(subtotal, c.doc_type) - cts(c.amount)) <= TOLERANCIA_CTS;

/** «F-386», «F-386 y F-420», «F-501, F-502 y F-503»; con más de tres, «4 facturas» */
export const listaDeFolios = fs => {
  const xs = (fs || []).map(c => typeof c === "string" ? c : c?.doc_number).filter(Boolean);
  if (xs.length > 3) return xs.length + (xs.every(x => /^(RS|R)-/i.test(x)) ? " remisiones" : " facturas");
  return xs.length <= 1 ? (xs[0] || "") : xs.slice(0, -1).join(", ") + " y " + xs[xs.length - 1];
};

/**
 * Los subtotales de las partes ligadas: el de cada factura y, si no suman EXACTO el subtotal de la orden, a lo más UN centavo por factura (de la
 * mayor a la menor) sin salirse de lo que la base acepta en cada una. Es la regla del redondeo del CFDI de «Facturar por partes» (v10.84.66, HAKUNA:
 * precio unitario de 6 decimales × cantidad; más de un centavo por factura no es redondeo: spl-31 y spl-36). null si no son el total de la orden.
 */
export function subtotalesQueCuadran(facturas, subtotalOrden) {
  const fs = facturas || [];
  if (fs.length === 0 || fs.some(c => !c || !TIPOS.has(c.doc_type) || !(cts(c.amount) > 0))) return null;
  const subs = fs.map(c => cts(subtotalDeFactura(c)));
  let falta = cts(subtotalOrden) - subs.reduce((a, x) => a + x, 0);
  if (Math.abs(falta) > fs.length) return null;
  const porImporte = fs.map((_, i) => i).sort((a, b) => cts(fs[b].amount) - cts(fs[a].amount) || a - b);
  for (const i of porImporte) {
    if (falta === 0) break;
    const paso = falta > 0 ? 1 : -1;
    if (cabeEnLaFactura((subs[i] + paso) / 100, fs[i])) { subs[i] += paso; falta -= paso; }
  }
  if (falta !== 0 || subs.some((x, i) => !cabeEnLaFactura(x / 100, fs[i]))) return null;
  return subs.map(x => x / 100);
}

/** las piezas en proporción a los subtotales, sumando las de la orden y cada parte con al menos una; null si no alcanzan (menos piezas que partes) */
export function piezasEnProporcion(subtotales, totalQty) {
  const Q = Math.floor(Number(totalQty) || 0), n = (subtotales || []).length;
  const ss = (subtotales || []).map(cts), S = ss.reduce((a, x) => a + x, 0);
  if (n === 0 || Q < n || !(S > 0) || ss.some(x => !(x > 0))) return null;
  const crudas = ss.map(x => Q * x / S), q = crudas.map(Math.floor);
  let faltan = Q - q.reduce((a, x) => a + x, 0);
  const porFraccion = crudas.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; faltan > 0; k = (k + 1) % n) { q[porFraccion[k][1]]++; faltan--; }
  // la parte que quedó en 0 (una factura muy chica en una orden de pocas piezas) toma una de la mayor
  for (let i = 0; i < n; i++) while (q[i] < 1) { const m = q.indexOf(Math.max(...q)); if (q[m] <= 1) return null; q[m]--; q[i]++; }
  return q;
}

/**
 * Las partes de «Facturar por partes» para ligar esas facturas a la orden ({ subtotal, piezas }: el precio sin IVA y la cantidad de la orden).
 * → { partes: [{ qty, subtotal, doc_type, folio, factura }], resto: { qty, subtotal } | null } · o { error } en palabras.
 * Si juntas dan el total, una parte por factura; si les falta, lo demás va en el resto; si se pasan, no se puede.
 */
export function planParaLigar({ subtotal, piezas } = {}, facturas) {
  const fs = facturas || [];
  if (fs.length === 0) return { error: "No hay facturas que ligar." };
  if (fs.some(c => !c || !TIPOS.has(c.doc_type) || !(cts(c.amount) > 0))) return { error: "Una de las facturas no trae su tipo o su importe." };
  if (new Set(fs.map(c => c.doc_number)).size !== fs.length) return { error: "Una factura viene dos veces." };
  const S = cts(subtotal), Q = Math.floor(Number(piezas) || 0);
  if (!(S > 0)) return { error: "La orden no tiene precio: no hay qué repartir." };
  const parte = (c, i, sub, q) => ({ qty: q[i], subtotal: sub, doc_type: c.doc_type, folio: c.doc_number, factura: c });
  const exactos = subtotalesQueCuadran(fs, subtotal);
  if (exactos) {
    const q = piezasEnProporcion(exactos, Q);
    if (!q) return { error: "La orden es de " + Q.toLocaleString("es-MX") + (Q === 1 ? " pieza" : " piezas") + " y cada parte lleva al menos una: no se parte en " + fs.length + " partes." };
    return { partes: fs.map((c, i) => parte(c, i, exactos[i], q)), resto: null };
  }
  const subs = fs.map(subtotalDeFactura), suma = subs.reduce((a, x) => a + cts(x), 0);
  if (suma >= S) return { error: listaDeFolios(fs) + (fs.length === 1 ? " pasa" : " pasan") + " del total de la orden: no " + (fs.length === 1 ? "es una parte" : "son partes") + " de ella." };
  const resto = (S - suma) / 100, q = piezasEnProporcion([...subs, resto], Q);
  if (!q) return { error: "La orden es de " + Q.toLocaleString("es-MX") + (Q === 1 ? " pieza" : " piezas") + " y cada parte lleva al menos una: no alcanza para " + listaDeFolios(fs) + " y el resto." };
  return { partes: fs.map((c, i) => parte(c, i, subs[i], q)), resto: { qty: q[fs.length], subtotal: resto } };
}

/**
 * Las combinaciones de 2 o más facturas del MISMO tipo que dan el total de la orden (las que planParaLigar cuadra sin resto). Cada una, en el orden
 * en que llegaron (la base las da con la más vieja primero). Busca con tope (las que se pasan no se siguen) y regresa a lo más `maximo`.
 */
export function facturasQueSuman(cands, subtotalOrden, { maximo = 4, tope = 20000 } = {}) {
  const S = cts(subtotalOrden), res = [];
  if (!(S > 0)) return res;
  for (const tipo of ["factura", "remision"]) {
    const xs = (cands || []).map((c, i) => ({ c, i })).filter(({ c }) => c && c.doc_type === tipo && cts(c.amount) > 0 && !c.monto_cuadra)
      .sort((a, b) => cts(b.c.amount) - cts(a.c.amount) || a.i - b.i);
    if (xs.length < 2) continue;
    const objetivo = tipo === "factura" ? Math.round(S * 116 / 100) : S;
    const holgura = k => TOLERANCIA_CTS * k + 1;   // (un primer filtro, holgado: la regla la pone subtotalesQueCuadran)
    const suf = []; for (let j = xs.length - 1, acc = 0; j >= 0; j--) { acc += cts(xs[j].c.amount); suf[j] = acc; }
    const pila = []; let nodos = 0;
    const ir = (desde, suma) => {
      if (res.length >= maximo || ++nodos > tope) return;
      if (pila.length >= 2 && Math.abs(suma - objetivo) <= holgura(pila.length)) {
        const fs = pila.slice().sort((a, b) => a.i - b.i).map(x => x.c);
        if (subtotalesQueCuadran(fs, subtotalOrden)) res.push(fs);
        return;   // (una que ya da el total no se sigue: agregarle otra se pasa)
      }
      for (let j = desde; j < xs.length; j++) {
        const s2 = suma + cts(xs[j].c.amount);
        if (s2 > objetivo + holgura(pila.length + 1)) continue;
        if (s2 + (suf[j + 1] || 0) < objetivo - holgura(xs.length)) break;
        pila.push(xs[j]); ir(j + 1, s2); pila.pop();
        if (res.length >= maximo || nodos > tope) return;
      }
    };
    ir(0, 0);
  }
  return res;
}

/**
 * «F-386 y F-420 suman $6,264.00, el total de esta orden» (x: una de queLigar().juntas; subtotal: el de la orden). Si la suma no es al centavo el
 * total de la orden (el redondeo de cada CFDI), lo dice.
 */
export function sumanElTotal(x, subtotal) {
  const fs = x?.facturas || [], suma = Number(x?.suma) || 0;
  const total = fs[0]?.doc_type === "factura" ? Math.round(cts(subtotal) * 116 / 100) : cts(subtotal);
  return listaDeFolios(fs) + " suman $" + suma.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ", el total de esta orden"
    + (cts(suma) === total ? "" : " con el redondeo de su CFDI");
}

/**
 * Lo que una puerta ofrece con las facturas sin orden del cliente (`cands`, como las da list_linkable_invoices_for_order) para una orden
 * ({ subtotal, piezas }), sólo de `tipo` si se da:
 *   · juntas: [{ facturas, suma, plan }] las que juntas dan el total (suma: lo que dicen las facturas, con IVA la factura); `plan` con su error si
 *     no se pueden partir (menos piezas que facturas);
 *   · una: la primera que cabe sola como parte (con el resto después), o null.
 */
export function queLigar(cands, { subtotal, piezas } = {}, tipo = null) {
  const validas = (cands || []).filter(c => c && TIPOS.has(c.doc_type) && cts(c.amount) > 0 && !c.monto_cuadra && (!tipo || c.doc_type === tipo));
  const juntas = facturasQueSuman(validas, subtotal).map(fs => ({ facturas: fs, suma: fs.reduce((a, c) => a + cts(c.amount), 0) / 100, plan: planParaLigar({ subtotal, piezas }, fs) }));
  const una = validas.find(c => { const p = planParaLigar({ subtotal, piezas }, [c]); return !p.error && !!p.resto; }) || null;
  return { juntas, una };
}
