// v10.84.222 — LOS DATOS DEL SAT DE CADA PRODUCTO DEL CATÁLOGO (el camino del carrito, parte 3; Marcelo, 18-dic-2026: «sí, pásale la parte 1 a
// CobranzaFlow y empieza con la 3», y con el producto sin clave, que el carrito no lo venda como factura).
//
// El caso: el Flexrider («ETIQUETA COLGANTE FLEXRIDER AZUL») nació el 23-nov sin sus datos del SAT. La siembra de CobranzaFlow (v3.7.1035) le puso la
// clave genérica 82121500, la F-437 salió con ella, y para corregirla Karla volvió a vender (OC-1314 → OC-1353): el ingreso dos veces.
// Los datos viven en client_products.specs.cfdi = { clave_prod_serv, clave_unidad, unidad, piezas_por_unidad } (la forma la fijó CobranzaFlow) y la
// siembra los lee con `datosCfdiDelProducto` (cobranzaflow/src/lib/conceptosCfdi.js). `datosSatDe` es esa MISMA regla, letra por letra: lo que aquí
// «tiene sus datos» es lo que allá sale con su clave, y lo que aquí no, allá sale con la genérica. tests/romper/datos-sat-regla.mjs las compara.
// Vive fuera de App.jsx para probarse con Node.

export const CLAVE_GENERICA = "82121500";

const objeto = x => !!x && typeof x === "object" && !Array.isArray(x);

/** Los datos del SAT que sirven para la factura, o null (la factura saldría con la clave genérica). La regla de CobranzaFlow (datosCfdiDelProducto):
 *  la clave del producto, 8 números; la de unidad, de 1 a 3 letras o números; las piezas por unidad, un número mayor que 0 (sin el dato, 1). */
export function datosSatDe(specs) {
  const c = objeto(specs) ? specs.cfdi : null;
  if (!objeto(c)) return null;
  const clave = String(c.clave_prod_serv ?? "").trim();
  const claveUnidad = String(c.clave_unidad ?? "").trim().toUpperCase();
  if (!/^\d{8}$/.test(clave) || !/^[A-Z0-9]{1,3}$/.test(claveUnidad)) return null;
  const crudo = c.piezas_por_unidad;
  const piezas = crudo == null || crudo === "" ? 1 : Number(crudo);
  if (!Number.isFinite(piezas) || piezas <= 0) return null;
  return { clave_prod_serv: clave, clave_unidad: claveUnidad, unidad: String(c.unidad ?? "").trim(), piezas_por_unidad: piezas };
}

/** Los campos de la forma (texto, como se escriben), desde unos datos ya revisados; null da los campos vacíos. */
export const camposDeDatos = d => d ? { clave: d.clave_prod_serv, claveUnidad: d.clave_unidad, unidad: d.unidad || "", piezas: String(d.piezas_por_unidad) }
  : { clave: "", claveUnidad: "", unidad: "", piezas: "" };

/** Los campos de la forma desde lo guardado en specs, aunque no sirva (así se ve qué está mal y se corrige). */
export function camposSatDe(specs) {
  const c = objeto(specs) && objeto(specs.cfdi) ? specs.cfdi : {};
  const t = v => v == null ? "" : String(v).trim();
  return { clave: t(c.clave_prod_serv), claveUnidad: t(c.clave_unidad).toUpperCase(), unidad: t(c.unidad), piezas: t(c.piezas_por_unidad) };
}

/** true si los campos dicen lo mismo (lo que se guardaría): "" y "1" en piezas son lo mismo, «h87» y «H87» también. */
export function mismosCampos(a, b) {
  const n = c => { const r = revisarCamposSat(c); return r.vacio ? "" : r.datos ? JSON.stringify(r.datos) : JSON.stringify(camposNormales(c)); };
  return n(a) === n(b);
}
const camposNormales = c => ({ clave: String(c?.clave ?? "").trim(), claveUnidad: String(c?.claveUnidad ?? "").trim().toUpperCase(),
  unidad: String(c?.unidad ?? "").trim(), piezas: String(c?.piezas ?? "").trim() });

/** Revisa lo escrito. { vacio } = los cuatro vacíos (sin datos del SAT: la factura sale con la genérica). Si no, { errores } por campo, en palabras, y
 *  { datos } lo que se guardaría (null si hay errores); { avisos } lo que no frena pero conviene ver. `unidadesPorKilo`: las hojas por kilo con las
 *  que el carrito vende el producto (specs.units_per_kg), si se vende por kilo. */
export function revisarCamposSat(campos, { unidadesPorKilo = null } = {}) {
  const { clave, claveUnidad, unidad, piezas: piezasTxt } = camposNormales(campos);
  if (!clave && !claveUnidad && !unidad && !piezasTxt) return { vacio: true, errores: {}, datos: null, avisos: [] };
  const errores = {};
  if (!clave) errores.clave = "Falta la clave del producto";
  else if (!/^\d{8}$/.test(clave)) errores.clave = "La clave del producto son 8 números, como 55121600";
  if (!claveUnidad) errores.claveUnidad = "Falta la clave de unidad";
  else if (!/^[A-Z0-9]{1,3}$/.test(claveUnidad)) errores.claveUnidad = "La clave de unidad son de 1 a 3 letras o números, como H87 o KGM";
  let piezas = 1;
  if (piezasTxt !== "") {
    if (/^-/.test(piezasTxt)) errores.piezas = "No puede ser negativo";
    else if (/,/.test(piezasTxt)) errores.piezas = "Sin comas: 1000, no 1,000";
    else if (!/^\d{1,6}(\.\d{1,6})?$/.test(piezasTxt)) errores.piezas = "Con números: cuántas piezas lleva una unidad (1, 80, 1000)";
    else {
      piezas = Number(piezasTxt);
      if (!Number.isFinite(piezas) || piezas <= 0) errores.piezas = "Tiene que ser más de 0";
    }
  }
  const datos = Object.keys(errores).length ? null : { clave_prod_serv: clave, clave_unidad: claveUnidad, unidad, piezas_por_unidad: piezas };
  const avisos = [];
  if (datos && datos.clave_prod_serv === CLAVE_GENERICA) avisos.push("Es la clave genérica (" + CLAVE_GENERICA + "): la factura sale igual que sin datos. Si el producto tiene la suya, ponla.");
  const upk = Number(unidadesPorKilo);
  if (datos && datos.clave_unidad === "KGM" && Number.isFinite(upk) && upk > 0 && datos.piezas_por_unidad !== upk)
    avisos.push("El carrito lo vende a " + fmt(upk) + " piezas por kilo; con KGM y " + fmt(datos.piezas_por_unidad) + " piezas por unidad, la factura diría otros kilos. Lo normal es " + fmt(upk) + ".");
  return { vacio: false, errores, datos, avisos };
}

const fmt = n => Number(n).toLocaleString("es-MX", { maximumFractionDigits: 6 });

/** specs con los datos del SAT puestos (o quitados, con datos = null). Lo demás de specs (los kilos, el nombre en la factura) se queda, y también lo que
 *  traiga specs.cfdi además de los cuatro (si un día CobranzaFlow le agrega algo, guardar aquí no se lo borra). */
export function specsConDatosSat(specs, datos) {
  const s = objeto(specs) ? { ...specs } : {};
  if (!datos) { delete s.cfdi; return s; }
  s.cfdi = { ...(objeto(s.cfdi) ? s.cfdi : {}), clave_prod_serv: datos.clave_prod_serv, clave_unidad: datos.clave_unidad, unidad: datos.unidad,
    piezas_por_unidad: datos.piezas_por_unidad };
  return s;
}

/** «55121600 · H87 (PIEZA)» y, si una unidad lleva más de una pieza, «· 80 piezas por unidad». */
export function textoDatosSat(d) {
  if (!d) return "";
  return d.clave_prod_serv + " · " + d.clave_unidad + (d.unidad ? " (" + d.unidad + ")" : "")
    + (d.piezas_por_unidad !== 1 ? " · " + fmt(d.piezas_por_unidad) + " piezas por unidad" : "");
}

/** De qué productos se pueden copiar: los del catálogo con datos que sirven, sin el mismo, por nombre. */
export function paraCopiarDatosSat(catalogo, idPropio) {
  return (Array.isArray(catalogo) ? catalogo : [])
    .filter(p => p && p.id !== idPropio && datosSatDe(p.specs))
    .map(p => ({ id: p.id, nombre: String(p.name ?? "").trim() || "(sin nombre)", datos: datosSatDe(p.specs) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}
