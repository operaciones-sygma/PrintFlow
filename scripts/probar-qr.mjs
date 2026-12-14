// v10.84.204 — el código QR sin librerías (src/lib/qr.js), probado con node: lo que tiene que cumplir para que la cámara de un celular lo lea.
//   · Reed-Solomon: el vector de thonky.com («HELLO WORLD», versión 1-M: sus 16 palabras de datos dan estas 10 de corrección), y el divisor de grado 7;
//   · la información de formato: la tabla de la norma (nivel y máscara → sus 15 bits);
//   · la información de versión de la 7 (la norma: 000111110010010100);
//   · las posiciones de los patrones de alineación (la tabla de la norma, versiones 2 a 10);
//   · y una VUELTA COMPLETA: el QR de la liga del celular se vuelve a leer con un lector aparte (escrito aquí, no el del módulo): el formato en las dos copias,
//     quitar la máscara, juntar las palabras, separar los bloques, revisar la corrección de cada uno y leer el texto. También con textos de otros tamaños.
// Uso: node scripts/probar-qr.mjs   (una línea PASA/FALLA por caso; sale con 1 si alguno falla)
import * as Q from "../src/lib/qr.js";

const res = [];
const ok = (id, cond, desc, detalle = "") => res.push(`${cond ? "PASA " : "FALLA"} ${id} ${desc}${cond ? "" : "  · " + detalle}`);
const J = x => JSON.stringify(x);

// ── Reed-Solomon ──
const HELLO = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17], HELLO_ECC = [196, 35, 39, 119, 235, 215, 231, 226, 93, 23];
ok("qr-01", J(Q.residuo(HELLO, Q.divisor(10))) === J(HELLO_ECC), "Reed-Solomon da las 10 palabras de corrección de «HELLO WORLD» 1-M (thonky.com)", J(Q.residuo(HELLO, Q.divisor(10))));
ok("qr-02", Q.multiplicar(2, 0x80) === 0x1d && Q.multiplicar(3, 7) === 9 && Q.multiplicar(0, 0x37) === 0 && Q.multiplicar(1, 0x37) === 0x37, "la multiplicación en GF(256) con 0x11D (2 · 0x80 = 0x1D, 3 · 7 = 9)");
// ── el formato (la tabla de la norma) ──
const FORMATO = { "L0": "111011111000100", "L4": "110011000101111", "M0": "101010000010010", "M5": "100000011001110", "Q0": "011010101011111", "H0": "001011010001001", "H7": "000100000111011" };
const malos = Object.entries(FORMATO).filter(([k, v]) => Q.bitsDeFormato(k[0], Number(k[1])).toString(2).padStart(15, "0") !== v);
ok("qr-03", malos.length === 0, "los 15 bits de formato son los de la tabla", malos.map(([k, v]) => `${k}: ${Q.bitsDeFormato(k[0], Number(k[1])).toString(2).padStart(15, "0")} en vez de ${v}`).join("; "));
ok("qr-04", Q.bitsDeVersion(7).toString(2).padStart(18, "0") === "000111110010010100", "la información de versión de la 7", Q.bitsDeVersion(7).toString(2));
// ── la alineación (la tabla de la norma) ──
const ALINEA = { 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };
const alMal = Object.entries(ALINEA).filter(([v, p]) => J(Q.posicionesDeAlineacion(Number(v))) !== J(p));
ok("qr-05", alMal.length === 0, "las posiciones de alineación de las versiones 2 a 10", alMal.map(([v]) => `v${v}: ${J(Q.posicionesDeAlineacion(Number(v)))}`).join("; "));
ok("qr-06", Q.palabrasDeDatos(1, "M") === 16 && Q.palabrasDeDatos(5, "M") === 86 && Q.palabrasDeDatos(4, "L") === 80 && Q.palabrasDeDatos(10, "H") === 122, "cuántas palabras de datos caben (1-M 16, 5-M 86, 4-L 80, 10-H 122)");

// ── el lector aparte: lee lo que el módulo dibujó ──
function leer(mod) {
  const tam = mod.length, v = (tam - 17) / 4;
  if (!Number.isInteger(v) || v < 1) return { error: "tamaño " + tam };
  // el formato, en sus dos copias (las 32 combinaciones; la que coincide exacto)
  const copia1 = [...[0, 1, 2, 3, 4, 5].map(i => mod[i][8]), mod[7][8], mod[8][8], mod[8][7], ...[9, 10, 11, 12, 13, 14].map(i => mod[8][14 - i])];
  const copia2 = [...[0, 1, 2, 3, 4, 5, 6, 7].map(i => mod[8][tam - 1 - i]), ...[8, 9, 10, 11, 12, 13, 14].map(i => mod[tam - 15 + i][8])];
  const comoNumero = bits => bits.reduce((a, b, i) => a | ((b ? 1 : 0) << i), 0);
  let nivel = null, mascara = null;
  for (const n of ["L", "M", "Q", "H"]) for (let k = 0; k < 8; k++) if (Q.bitsDeFormato(n, k) === comoNumero(copia1) && Q.bitsDeFormato(n, k) === comoNumero(copia2)) { nivel = n; mascara = k; }
  if (nivel === null) return { error: "el formato no coincide en las dos copias" };
  if (!mod[tam - 8][8]) return { error: "falta el módulo oscuro" };
  const { fija } = Q.patronesFijos(v);
  // las palabras, sin la máscara
  const bits = Q.recorrido(tam, fija).map(([x, y]) => mod[y][x] !== Q.enmascara(mascara, x, y));
  const total = Math.floor(Q.modulosDeDatos(v) / 8), palabras = [];
  for (let i = 0; i < total; i++) { let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | (bits[i * 8 + j] ? 1 : 0); palabras.push(b); }
  // separar los bloques (los cortos llevan una palabra de datos menos) y revisar la corrección de cada uno
  const nb = Q.bloques(v, nivel), eccLen = Q.eccPorBloque(v, nivel), cortos = nb - (total % nb), largoCorto = Math.floor(total / nb);
  const bl = [...Array(nb)].map(() => []);
  let k = 0;
  for (let i = 0; i < largoCorto + 1; i++) for (let j = 0; j < nb; j++) { if (i === largoCorto - eccLen && j < cortos) continue; bl[j].push(palabras[k++]); }
  const datos = [];
  for (let j = 0; j < nb; j++) {
    const nd = (j < cortos ? largoCorto : largoCorto + 1) - eccLen, d = bl[j].slice(0, nd), e = bl[j].slice(nd);
    if (J(Q.residuo(d, Q.divisor(eccLen))) !== J(e)) return { error: "el bloque " + (j + 1) + " no cuadra con su corrección" };
    datos.push(...d);
  }
  // el texto: modo byte, su cuenta y sus bytes
  const lector = { i: 0, leer(n) { let r = 0; for (let q = 0; q < n; q++) { const b = datos[this.i >>> 3]; r = (r << 1) | ((b >>> (7 - (this.i & 7))) & 1); this.i++; } return r; } };
  const modo = lector.leer(4);
  if (modo !== 0b0100) return { error: "modo " + modo.toString(2) };
  const n = lector.leer(v <= 9 ? 8 : 16), out = [];
  for (let i = 0; i < n; i++) out.push(lector.leer(8));
  return { texto: new TextDecoder().decode(new Uint8Array(out)), version: v, nivel, mascara };
}
const LIGA = "https://produccion.sygma.mx/foto/#c=Cd1g_de-prueba-0123456789abcdefg";
const q = Q.codigoQR(LIGA), r = leer(q.modulos);
ok("qr-07", r.texto === LIGA && r.nivel === "M" && r.version === 5 && q.tam === 37, "la liga del celular se vuelve a leer igual (versión 5-M, 37 × 37)", J({ ...r, tam: q.tam }));
const buscadorEn = (m, x0, y0) => { for (let dy = 0; dy < 7; dy++) for (let dx = 0; dx < 7; dx++) { const d = Math.max(Math.abs(dx - 3), Math.abs(dy - 3)); if (m[y0 + dy][x0 + dx] !== (d !== 2)) return false; } return true; };
ok("qr-08", buscadorEn(q.modulos, 0, 0) && buscadorEn(q.modulos, q.tam - 7, 0) && buscadorEn(q.modulos, 0, q.tam - 7), "los tres cuadros de las esquinas, donde la cámara los busca");
let temporizacion = true;
for (let i = 8; i < q.tam - 8; i++) if (q.modulos[6][i] !== (i % 2 === 0) || q.modulos[i][6] !== (i % 2 === 0)) temporizacion = false;
ok("qr-09", temporizacion, "la temporización alterna en la fila y la columna 6");
const otros = ["A", "https://produccion.sygma.mx/autoriza/#t=Tk3n_de-prueba-0123456789abcdefg", "Ñandú y acentos: áéíóú — 🌮", "x".repeat(180)];
const fallas = otros.map(t => { try { const x = Q.codigoQR(t), y = leer(x.modulos); return y.texto === t ? null : `«${t.slice(0, 20)}»: ${J(y).slice(0, 80)}`; } catch (e) { return `«${t.slice(0, 20)}»: ${e.message}`; } }).filter(Boolean);
ok("qr-10", fallas.length === 0, "otros textos (uno corto, la liga del cliente, acentos y emoji, 180 letras) también se leen igual", fallas.join("; "));
let demasiado = "";
try { Q.codigoQR("x".repeat(400)); } catch (e) { demasiado = e.message; }
ok("qr-11", /no cabe/.test(demasiado), "un texto que no cabe en la versión 10 lo dice (no dibuja algo que no se lee)", demasiado || "dibujó algo");
const svg = Q.qrSvg(LIGA);
ok("qr-12", svg.startsWith("<svg") && svg.includes('viewBox="0 0 41 41"') && /<path d="M\d/.test(svg) && !/<script|on\w+=/i.test(svg), "el SVG: su caja con margen y un solo trazo, sin nada que corra");

for (const x of res) console.log(x);
const mal = res.filter(x => x.startsWith("FALLA")).length;
console.log(mal ? `${mal} de ${res.length} FALLAN` : `${res.length} de ${res.length} pasan`);
process.exitCode = mal ? 1 : 0;
