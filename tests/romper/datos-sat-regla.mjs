// Tratar de ROMPER la regla de los datos del SAT de un producto (v10.84.222, el camino del carrito, parte 3): src/lib/datosSat.js con Node, sin banco.
// Lo que DEBE pasar: lo que PrintFlow da por «tiene sus datos» es exactamente lo que la siembra de CobranzaFlow usa (datosCfdiDelProducto, v3.7.1035):
// si aquí sirve y allá no, el carrito dejaría vender como factura algo que saldría con la clave genérica 82121500 (la F-437 del Flexrider). Y lo que la
// forma deja guardar, CobranzaFlow lo lee igual. La pantalla la prueba la tanda datos-sat.
// Uso: node tests/romper/datos-sat-regla.mjs   ·   SOLO=<regex> corre sólo los casos que coinciden   ·   COBRANZAFLOW_DIR=<carpeta> (si no, ../cobranzaflow)
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CLAVE_GENERICA, datosSatDe, camposDeDatos, camposSatDe, mismosCampos, revisarCamposSat, specsConDatosSat, textoDatosSat, paraCopiarDatosSat }
  from "../../src/lib/datosSat.js";
const res = [];
const ok = (id, cond, desc, detalle = "") => { if (process.env.SOLO && !new RegExp(process.env.SOLO).test(id)) return; res.push(`${cond ? "PASA " : "FALLA"} ${id} ${desc}${cond ? "" : "  · " + detalle}`); };
const j = x => JSON.stringify(x);

// Los 10 del catálogo como estaban en producción el 18-dic a las 13:23 (la lectura con el ENTRA de Central): sus specs.cfdi tal cual
const CATALOGO = [
  { id: "4b03", name: "China blanco (relleno)", specs: { sell_unit: "kg", units_per_kg: 80, nombre_factura: "PAPEL KRAFT PARA RELLENAR 25", cfdi: { unidad: "KILOGRAMOS", clave_unidad: "KGM", clave_prod_serv: "60121117", piezas_por_unidad: 80 } } },
  { id: "cb65", name: "China impreso", specs: { nombre_factura: "PAPEL ESTAMPADO CUADRA CHINA", cfdi: { unidad: "MILLAR", clave_unidad: "T3", clave_prod_serv: "60121117", piezas_por_unidad: 1000 } } },
  { id: "572e", name: "Cordón para Etiqueta", specs: { cfdi: { unidad: "PIEZA", clave_unidad: "H87", clave_prod_serv: "55121505", piezas_por_unidad: 1 } } },
  { id: "ceea", name: "Etiqueta colgante", specs: { cfdi: { unidad: "PIEZA", clave_unidad: "H87", clave_prod_serv: "55121600", piezas_por_unidad: 1 } } },
  { id: "9758", name: "ETIQUETA COLGANTE FLEXRIDER AZUL", specs: { cfdi: { unidad: "PIEZA", clave_unidad: "H87", clave_prod_serv: "55121600", piezas_por_unidad: 1 } } },
  { id: "8f2e", name: "Etiqueta negra colgante interna", specs: { cfdi: { unidad: "PIEZA", clave_unidad: "H87", clave_prod_serv: "55121600", piezas_por_unidad: 1 } } },
  { id: "388c", name: "Soporte 3-25 (grande)", specs: { cfdi: { unidad: "PIEZA", clave_unidad: "H87", clave_prod_serv: "24141508", piezas_por_unidad: 1 } } },
  { id: "da1d", name: "Soporte CH-25 (mediano)", specs: { cfdi: { unidad: "PIEZA", clave_unidad: "H87", clave_prod_serv: "24141508", piezas_por_unidad: 1 } } },
  { id: "579e", name: "Soporte No 2 (chico)", specs: { cfdi: { unidad: "PIEZA", clave_unidad: "H87", clave_prod_serv: "24141508", piezas_por_unidad: 1 } } },
  { id: "5548", name: "Tarjeta de billetera", specs: { cfdi: { unidad: "PIEZA", clave_unidad: "H87", clave_prod_serv: "55121600", piezas_por_unidad: 1 } } },
];

// ── el catálogo de hoy
const hoy = CATALOGO.map(p => datosSatDe(p.specs));
ok("dr-01", hoy.every(Boolean), "los 10 productos de hoy tienen datos que sirven", j(CATALOGO.filter((p, i) => !hoy[i]).map(p => p.name)));
ok("dr-02", textoDatosSat(hoy[3]) === "55121600 · H87 (PIEZA)" && textoDatosSat(hoy[0]) === "60121117 · KGM (KILOGRAMOS) · 80 piezas por unidad"
  && textoDatosSat(hoy[1]) === "60121117 · T3 (MILLAR) · 1,000 piezas por unidad",
  "se dicen en un renglón: la etiqueta, el papel por kilo y el impreso por millar", [3, 0, 1].map(i => textoDatosSat(hoy[i])).join(" | "));
ok("dr-03", datosSatDe({}) === null && datosSatDe({ nombre_factura: "X" }) === null && textoDatosSat(null) === "",
  "un producto sin specs.cfdi no tiene datos (así nació el Flexrider el 23-nov)", "");

// ── la MISMA regla que CobranzaFlow (cobranzaflow/src/lib/conceptosCfdi.js, datosCfdiDelProducto)
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const archivoCbf = path.resolve(process.env.COBRANZAFLOW_DIR || path.join(raiz, "../cobranzaflow"), "src/lib/conceptosCfdi.js");
let cbf = null;
if (fs.existsSync(archivoCbf)) { try { cbf = (await import(pathToFileURL(archivoCbf).href)).datosCfdiDelProducto || null; } catch (e) { cbf = null; } }
ok("dr-04", typeof cbf === "function", "se encuentra la regla de CobranzaFlow para compararla", "no está " + archivoCbf + " (o no exporta datosCfdiDelProducto): sin ella no se sabe si las dos apps dicen lo mismo");
const RAROS = [null, undefined, "x", 7, [], [{ cfdi: {} }], {}, { cfdi: null }, { cfdi: [] }, { cfdi: "55121600" }, { cfdi: {} },
  { cfdi: { clave_prod_serv: "55121600", clave_unidad: "H87" } },
  { cfdi: { clave_prod_serv: 55121600, clave_unidad: "H87", piezas_por_unidad: 1 } },
  { cfdi: { clave_prod_serv: " 55121600 ", clave_unidad: " h87 ", unidad: "  PIEZA  ", piezas_por_unidad: "1" } },
  { cfdi: { clave_prod_serv: "5512160", clave_unidad: "H87" } }, { cfdi: { clave_prod_serv: "551216000", clave_unidad: "H87" } },
  { cfdi: { clave_prod_serv: "5512160O", clave_unidad: "H87" } }, { cfdi: { clave_prod_serv: "55 121600", clave_unidad: "H87" } },
  { cfdi: { clave_prod_serv: "５５１２１６００", clave_unidad: "H87" } },
  { cfdi: { clave_prod_serv: "55121600", clave_unidad: "" } }, { cfdi: { clave_prod_serv: "55121600", clave_unidad: "H8 7" } },
  { cfdi: { clave_prod_serv: "55121600", clave_unidad: "KGMS" } }, { cfdi: { clave_prod_serv: "55121600", clave_unidad: "Ñ" } },
  { cfdi: { clave_prod_serv: "55121600", clave_unidad: "T3" } }, { cfdi: { clave_prod_serv: "55121600", clave_unidad: 3 } },
  ...[null, "", 0, -1, "0", "-5", "80", 80, 0.5, "12.5", "1e3", "abc", "1,000", true, false, [], [80], {}, Infinity, NaN, " 80 "]
    .map(v => ({ cfdi: { clave_prod_serv: "60121117", clave_unidad: "KGM", unidad: "KILOGRAMOS", piezas_por_unidad: v } })),
  { cfdi: { clave_prod_serv: "55121600", clave_unidad: "H87", unidad: null } }, { cfdi: { clave_prod_serv: "55121600", clave_unidad: "H87", unidad: 7 } },
  { cfdi: { clave_prod_serv: "55121600", clave_unidad: "H87", unidad: "PIEZA 🎄 ملصق" } },
  ...CATALOGO.map(p => p.specs)];
const igualQueCbf = s => {
  const a = datosSatDe(s), b = cbf(s);
  if (!a || !b) return !a === !b;
  return a.clave_prod_serv === b.clave_prod_serv && a.clave_unidad === b.clave_unidad && a.unidad === b.unidad && a.piezas_por_unidad === b.piezasPorUnidad;
};
const distintos = cbf ? RAROS.filter(s => !igualQueCbf(s)) : RAROS;
ok("dr-05", !!cbf && distintos.length === 0, "con " + RAROS.length + " specs (raros y los de hoy), PrintFlow y CobranzaFlow dicen lo mismo: si sirven y qué datos", j(distintos.slice(0, 4)));

// ── lo que deja guardar la forma, CobranzaFlow lo lee igual (cada combinación de campos, sus datos guardados y releídos)
const CLAVES = ["", "55121600", " 55121600 ", "5512160", "55121600a", "82121500"], UNIDADES = ["", "H87", "h87", "KGM", "T3", "H 87", "KGMS", "ñ1"],
  NOMBRES = ["", "PIEZA", "  Kilogramos ", "🎄"], PIEZAS = ["", "1", "80", "1000", "1,000", "-1", "0", "0.5", "12.5", "1e3", "abc", "1234567", "80.1234567", " 80 ", "999999.999999"];
let combinaciones = 0; const fallan = [];
for (const clave of CLAVES) for (const claveUnidad of UNIDADES) for (const unidad of NOMBRES) for (const piezas of PIEZAS) {
  combinaciones++;
  const r = revisarCamposSat({ clave, claveUnidad, unidad, piezas });
  if (r.vacio) { if (clave || claveUnidad || unidad || piezas) fallan.push(["vacío con algo escrito", clave, claveUnidad, unidad, piezas]); continue; }
  if (!r.datos) { if (!Object.keys(r.errores).length) fallan.push(["sin datos y sin decir por qué", clave, claveUnidad, unidad, piezas]); continue; }
  const s = specsConDatosSat({ sell_unit: "kg" }, r.datos), leido = datosSatDe(JSON.parse(JSON.stringify(s)));
  const otra = cbf ? cbf(JSON.parse(JSON.stringify(s))) : null;
  if (!leido || j(leido) !== j(r.datos) || (cbf && (!otra || otra.clave_prod_serv !== r.datos.clave_prod_serv || otra.piezasPorUnidad !== r.datos.piezas_por_unidad)))
    fallan.push(["guardado no se lee igual", clave, claveUnidad, unidad, piezas, j(r.datos)]);
}
ok("dr-06", fallan.length === 0, combinaciones + " combinaciones de lo que se puede escribir: lo que la forma acepta, guardado y releído, sirve igual aquí y en CobranzaFlow; lo que no, dice por qué", j(fallan.slice(0, 4)));

// ── la forma, campo por campo
const r = c => revisarCamposSat({ clave: "55121600", claveUnidad: "H87", unidad: "PIEZA", piezas: "1", ...c });
ok("dr-07", revisarCamposSat({ clave: "", claveUnidad: "", unidad: "", piezas: "" }).vacio && revisarCamposSat({ clave: "  ", claveUnidad: " ", unidad: "", piezas: "  " }).vacio,
  "los cuatro vacíos (o con espacios) es «sin datos del SAT»", "");
ok("dr-08", /8 números/.test(r({ clave: "5512160" }).errores.clave || "") && /8 números/.test(r({ clave: "5512160O" }).errores.clave || "") && /Falta la clave del producto/.test(r({ clave: "" }).errores.clave || ""),
  "la clave del producto: 8 números, y lo dice", j([r({ clave: "5512160" }).errores, r({ clave: "" }).errores]));
ok("dr-09", r({ claveUnidad: "h87" }).datos?.clave_unidad === "H87" && /H87 o KGM/.test(r({ claveUnidad: "KGMS" }).errores.claveUnidad || "") && /Falta la clave de unidad/.test(r({ claveUnidad: "" }).errores.claveUnidad || ""),
  "la clave de unidad: en mayúsculas, de 1 a 3, y lo dice", j([r({ claveUnidad: "h87" }).datos, r({ claveUnidad: "KGMS" }).errores]));
const p = v => r({ piezas: v });
ok("dr-10", p("").datos?.piezas_por_unidad === 1 && p("80").datos?.piezas_por_unidad === 80 && p("0.5").datos?.piezas_por_unidad === 0.5 && p(" 1000 ").datos?.piezas_por_unidad === 1000,
  "piezas por unidad: vacío es 1; 80, 0.5 y 1000 (con espacios) sirven", j(["", "80", "0.5", " 1000 "].map(v => p(v).datos)));
ok("dr-11", /comas/.test(p("1,000").errores.piezas || "") && /negativo/.test(p("-1").errores.piezas || "") && /más de 0/.test(p("0").errores.piezas || "")
  && !!p("1e3").errores.piezas && !!p("abc").errores.piezas && !!p("1234567").errores.piezas && !!p("80.1234567").errores.piezas,
  "piezas por unidad: 1,000, -1, 0, 1e3, abc, 7 cifras y 7 decimales no se guardan, con su porqué", j(["1,000", "-1", "0", "1e3", "abc", "1234567", "80.1234567"].map(v => p(v).errores.piezas)));
ok("dr-12", r({ unidad: "" }).datos?.unidad === "" && r({ unidad: "  Kilogramos " }).datos?.unidad === "Kilogramos",
  "la unidad (el nombre) es opcional y se guarda sin espacios de más", j(r({ unidad: "  Kilogramos " }).datos));
const kgm = (piezas, upk) => revisarCamposSat({ clave: "60121117", claveUnidad: "KGM", unidad: "KILOGRAMOS", piezas }, { unidadesPorKilo: upk });
ok("dr-13", kgm("80", 80).avisos.length === 0 && /80 piezas por kilo/.test(kgm("100", 80).avisos.join(" ")) && kgm("100", null).avisos.length === 0
  && kgm("100", 0).avisos.length === 0 && !!kgm("100", 80).datos,
  "KGM con otras piezas que las del carrito avisa (no frena); sin venta por kilo, no", j([kgm("100", 80).avisos, kgm("80", 80).avisos]));
ok("dr-14", /clave genérica/.test(r({ clave: CLAVE_GENERICA }).avisos.join(" ")) && !!r({ clave: CLAVE_GENERICA }).datos,
  "la clave genérica escrita a propósito se guarda, con su aviso", j(r({ clave: CLAVE_GENERICA })));

// ── guardar en specs: lo demás se queda
const antes = { sell_unit: "kg", units_per_kg: 80, nombre_factura: "PAPEL", nombre_factura_cliente: { "c-1": "OTRO" }, cfdi: { clave_prod_serv: "1", clave_unidad: "X", algo_mas: "se queda" } };
const despues = specsConDatosSat(antes, r({}).datos);
ok("dr-15", despues.sell_unit === "kg" && despues.units_per_kg === 80 && despues.nombre_factura === "PAPEL" && j(despues.nombre_factura_cliente) === j({ "c-1": "OTRO" })
  && despues.cfdi.algo_mas === "se queda" && j(datosSatDe(despues)) === j(r({}).datos) && antes.cfdi.clave_prod_serv === "1",
  "guardar los datos conserva los kilos, los nombres en la factura y lo demás de cfdi, sin cambiar el objeto de antes", j(despues));
const sin = specsConDatosSat(antes, null);
ok("dr-16", !("cfdi" in sin) && sin.nombre_factura === "PAPEL" && "cfdi" in antes && j(specsConDatosSat(null, null)) === "{}" && j(specsConDatosSat([1], r({}).datos).cfdi) === j({ clave_prod_serv: "55121600", clave_unidad: "H87", unidad: "PIEZA", piezas_por_unidad: 1 }),
  "quitarlos borra sólo cfdi; specs vacío o raro no truena", j(sin));

// ── la forma desde lo guardado y de regreso
ok("dr-17", j(camposSatDe(CATALOGO[0].specs)) === j({ clave: "60121117", claveUnidad: "KGM", unidad: "KILOGRAMOS", piezas: "80" })
  && j(camposSatDe({ cfdi: { clave_prod_serv: 5512160, clave_unidad: null } })) === j({ clave: "5512160", claveUnidad: "", unidad: "", piezas: "" })
  && j(camposSatDe(null)) === j({ clave: "", claveUnidad: "", unidad: "", piezas: "" }) && j(camposSatDe({ cfdi: [] })) === j(camposSatDe(null)),
  "lo guardado llega a la forma como texto, aunque no sirva (así se ve qué corregir)", j(camposSatDe({ cfdi: { clave_prod_serv: 5512160 } })));
ok("dr-18", j(camposDeDatos(hoy[1])) === j({ clave: "60121117", claveUnidad: "T3", unidad: "MILLAR", piezas: "1000" }) && j(camposDeDatos(null)) === j({ clave: "", claveUnidad: "", unidad: "", piezas: "" }),
  "copiar de otro producto llena los cuatro campos", j(camposDeDatos(hoy[1])));
ok("dr-19", mismosCampos({ clave: "55121600", claveUnidad: "h87", unidad: "PIEZA", piezas: "" }, { clave: " 55121600", claveUnidad: "H87", unidad: "PIEZA ", piezas: "1" })
  && !mismosCampos(camposDeDatos(hoy[3]), camposDeDatos(hoy[6])) && mismosCampos(camposDeDatos(null), { clave: " ", claveUnidad: "", unidad: "", piezas: "" })
  && !mismosCampos({ clave: "5512160", claveUnidad: "", unidad: "", piezas: "" }, camposDeDatos(null)),
  "«cambió» compara lo que se guardaría: «h87» es «H87» y piezas vacío es 1", "");

// ── de qué productos se copia
const lista = paraCopiarDatosSat([...CATALOGO, { id: "nuevo", name: "Producto nuevo", specs: {} }, { id: "malo", name: "Ábaco", specs: { cfdi: { clave_prod_serv: "123" } } }, null], "ceea");
ok("dr-20", lista.length === 9 && !lista.some(x => x.id === "ceea" || x.id === "nuevo" || x.id === "malo") && lista[0].nombre === "China blanco (relleno)"
  && lista.every((x, i) => i === 0 || lista[i - 1].nombre.localeCompare(x.nombre, "es") <= 0) && lista.every(x => !!x.datos),
  "se copia de los que tienen datos que sirven, sin el mismo, por nombre", j(lista.map(x => x.nombre)));
ok("dr-21", paraCopiarDatosSat(null, "x").length === 0 && paraCopiarDatosSat([{ id: "a", name: "  ", specs: CATALOGO[3].specs }], "x")[0].nombre === "(sin nombre)",
  "sin catálogo, nada; sin nombre, se dice", "");

for (const x of res) console.log(x);
const nFallan = res.filter(x => x.startsWith("FALLA")).length;
console.log(`\ndatos-sat-regla: ${res.length - nFallan} pasan, ${nFallan} fallan`);
process.exitCode = nFallan ? 1 : 0;
