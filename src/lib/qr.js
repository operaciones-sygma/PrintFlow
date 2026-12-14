// v10.84.204 — un código QR sin librerías, para la liga del celular («Con el celular»: el código de 10 minutos para que el celular de Pre-prensa mande las
//   fotos de la evidencia). La de npm (uqr 0.1.3, que Central había revisado) no se instaló: el modo automático frenó el `npm install`. Esto no trae nada de
//   fuera. Modo byte, corrección M, versiones 1 a 10 (la liga mide ~70 bytes: versión 5, 37 × 37 módulos). Sigue el algoritmo de la «QR Code generator library»
//   de Project Nayuki (MIT) paso por paso: los datos con su relleno, Reed-Solomon por bloques, intercalar, los patrones fijos, el zigzag, las 8 máscaras con su
//   castigo (las corridas, los cuadros de 2 × 2 y el balance) y la información de formato. Lo prueba scripts/probar-qr.mjs (el vector de Reed-Solomon de
//   thonky.com, la tabla de formato y una vuelta completa: lo que se dibuja se vuelve a leer).
const NIVEL = { L: { bits: 1, i: 0 }, M: { bits: 0, i: 1 }, Q: { bits: 3, i: 2 }, H: { bits: 2, i: 3 } };
const ECC_POR_BLOQUE = [[7, 10, 15, 20, 26, 18, 20, 24, 30, 18], [10, 16, 26, 18, 24, 16, 18, 22, 22, 26], [13, 22, 18, 26, 18, 24, 18, 22, 20, 24], [17, 28, 22, 16, 22, 28, 26, 26, 24, 28]];
const BLOQUES = [[1, 1, 1, 1, 1, 2, 2, 2, 2, 4], [1, 1, 1, 2, 2, 4, 4, 4, 5, 5], [1, 1, 2, 2, 4, 4, 6, 6, 8, 8], [1, 1, 2, 4, 4, 4, 5, 6, 8, 8]];
export const VERSION_MAXIMA = 10;

export function modulosDeDatos(v) {
  let r = (16 * v + 128) * v + 64;
  if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }
  return r;
}
export const eccPorBloque = (v, nivel) => ECC_POR_BLOQUE[NIVEL[nivel].i][v - 1];
export const bloques = (v, nivel) => BLOQUES[NIVEL[nivel].i][v - 1];
export const palabrasDeDatos = (v, nivel) => Math.floor(modulosDeDatos(v) / 8) - eccPorBloque(v, nivel) * bloques(v, nivel);

// Reed-Solomon sobre GF(2^8) con el polinomio 0x11D
export function multiplicar(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; }
  return z & 0xff;
}
export function divisor(grado) {
  const r = new Array(grado).fill(0); r[grado - 1] = 1;
  let raiz = 1;
  for (let i = 0; i < grado; i++) {
    for (let j = 0; j < r.length; j++) { r[j] = multiplicar(r[j], raiz); if (j + 1 < r.length) r[j] ^= r[j + 1]; }
    raiz = multiplicar(raiz, 0x02);
  }
  return r;
}
export function residuo(datos, div) {
  const r = new Array(div.length).fill(0);
  for (const b of datos) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= multiplicar(c, f); }); }
  return r;
}
// la información de formato: el nivel y la máscara, con su BCH(15,5) y la máscara 0x5412
export function bitsDeFormato(nivel, mascara) {
  const d = (NIVEL[nivel].bits << 3) | mascara;
  let r = d;
  for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
  return ((d << 10) | (r & 0x3ff)) ^ 0x5412;
}
export function bitsDeVersion(v) {
  let r = v;
  for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
  return (v << 12) | (r & 0xfff);
}
export function posicionesDeAlineacion(v) {
  if (v === 1) return [];
  const n = Math.floor(v / 7) + 2, tam = v * 4 + 17, paso = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, r = [6];
  for (let p = tam - 7; r.length < n; p -= paso) r.splice(1, 0, p);
  return r;
}
export const enmascara = (mascara, x, y) => [
  (x + y) % 2 === 0, y % 2 === 0, x % 3 === 0, (x + y) % 3 === 0,
  (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x * y) % 2 + (x * y) % 3 === 0, ((x * y) % 2 + (x * y) % 3) % 2 === 0, ((x + y) % 2 + (x * y) % 3) % 2 === 0,
][mascara];

// los módulos fijos de una versión (buscadores, separadores, temporización, alineación, formato, versión y el módulo oscuro): {m, fija}
export function patronesFijos(v) {
  const tam = v * 4 + 17, m = [...Array(tam)].map(() => new Array(tam).fill(false)), fija = [...Array(tam)].map(() => new Array(tam).fill(false));
  const fijar = (x, y, oscuro) => { m[y][x] = oscuro; fija[y][x] = true; };
  for (let i = 0; i < tam; i++) { fijar(6, i, i % 2 === 0); fijar(i, 6, i % 2 === 0); }
  const buscador = (x, y) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)), xx = x + dx, yy = y + dy; if (xx >= 0 && xx < tam && yy >= 0 && yy < tam) fijar(xx, yy, d !== 2 && d !== 4); } };
  buscador(3, 3); buscador(tam - 4, 3); buscador(3, tam - 4);
  const al = posicionesDeAlineacion(v), na = al.length;
  for (let i = 0; i < na; i++) for (let j = 0; j < na; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) fijar(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  ponerFormato(m, fija, "M", 0);   // reserva sus lugares (se vuelve a escribir con la máscara que se escoja)
  if (v >= 7) { const b = bitsDeVersion(v); for (let i = 0; i < 18; i++) { const o = ((b >>> i) & 1) !== 0, a = tam - 11 + (i % 3), c = Math.floor(i / 3); fijar(a, c, o); fijar(c, a, o); } }
  return { m, fija };
}
export function ponerFormato(m, fija, nivel, mascara) {
  const tam = m.length, b = bitsDeFormato(nivel, mascara), bit = i => ((b >>> i) & 1) !== 0;
  const fijar = (x, y, o) => { m[y][x] = o; fija[y][x] = true; };
  for (let i = 0; i <= 5; i++) fijar(8, i, bit(i));
  fijar(8, 7, bit(6)); fijar(8, 8, bit(7)); fijar(7, 8, bit(8));
  for (let i = 9; i < 15; i++) fijar(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) fijar(tam - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) fijar(8, tam - 15 + i, bit(i));
  fijar(8, tam - 8, true);   // el módulo oscuro
}
// el orden en que van los bits de datos: de dos en dos columnas, de derecha a izquierda, subiendo y bajando (sin la columna 6 de la temporización)
export function recorrido(tam, fija) {
  const r = [];
  for (let der = tam - 1; der >= 1; der -= 2) {
    if (der === 6) der = 5;
    for (let vert = 0; vert < tam; vert++) for (let j = 0; j < 2; j++) {
      const x = der - j, arriba = ((der + 1) & 2) === 0, y = arriba ? tam - 1 - vert : vert;
      if (!fija[y][x]) r.push([x, y]);
    }
  }
  return r;
}
// el castigo de una matriz (para escoger la máscara): corridas de 5 o más, cuadros de 2 × 2 y el balance de oscuros
function castigo(m) {
  const n = m.length; let p = 0, oscuros = 0;
  for (let y = 0; y < n; y++) {
    let cx = 1, cy = 1;
    for (let x = 0; x < n; x++) {
      if (m[y][x]) oscuros++;
      if (x > 0) { if (m[y][x] === m[y][x - 1]) cx++; else { if (cx >= 5) p += 3 + cx - 5; cx = 1; } }
      if (x > 0) { if (m[x][y] === m[x - 1][y]) cy++; else { if (cy >= 5) p += 3 + cy - 5; cy = 1; } }
      if (x > 0 && y > 0 && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x] && m[y][x] === m[y - 1][x - 1]) p += 3;
    }
    if (cx >= 5) p += 3 + cx - 5;
    if (cy >= 5) p += 3 + cy - 5;
  }
  const total = n * n, k = Math.ceil(Math.abs(oscuros * 20 - total * 10) / total) - 1;
  return p + Math.max(0, k) * 10;
}

// el QR de un texto: la matriz (true = oscuro), su versión, su nivel y su máscara
export function codigoQR(texto, { nivel = "M" } = {}) {
  const bytes = Array.from(new TextEncoder().encode(String(texto)));
  let v = 1;
  for (; v <= VERSION_MAXIMA; v++) if (4 + (v <= 9 ? 8 : 16) + bytes.length * 8 <= palabrasDeDatos(v, nivel) * 8) break;
  if (v > VERSION_MAXIMA) throw new Error("el texto no cabe en un QR de versión " + VERSION_MAXIMA);
  const cap = palabrasDeDatos(v, nivel) * 8, bits = [];
  const pon = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  pon(0b0100, 4); pon(bytes.length, v <= 9 ? 8 : 16); for (const b of bytes) pon(b, 8);
  pon(0, Math.min(4, cap - bits.length));
  pon(0, (8 - (bits.length % 8)) % 8);
  for (let relleno = 0xec; bits.length < cap; relleno ^= 0xec ^ 0x11) pon(relleno, 8);
  const datos = [];
  for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; datos.push(b); }
  // los bloques con su Reed-Solomon, intercalados
  const nb = bloques(v, nivel), eccLen = eccPorBloque(v, nivel), crudas = Math.floor(modulosDeDatos(v) / 8), cortos = nb - (crudas % nb), largoCorto = Math.floor(crudas / nb);
  const div = divisor(eccLen), bl = [];
  for (let i = 0, k = 0; i < nb; i++) {
    const dat = datos.slice(k, k + largoCorto - eccLen + (i < cortos ? 0 : 1)); k += dat.length;
    const ec = residuo(dat, div); if (i < cortos) dat.push(0); bl.push(dat.concat(ec));
  }
  const palabras = [];
  for (let i = 0; i < bl[0].length; i++) bl.forEach((b, j) => { if (i !== largoCorto - eccLen || j >= cortos) palabras.push(b[i]); });
  // la matriz: los fijos, los datos en zigzag y la máscara con menos castigo
  const { m, fija } = patronesFijos(v), tam = m.length, orden = recorrido(tam, fija);
  orden.forEach(([x, y], i) => { m[y][x] = i < palabras.length * 8 ? ((palabras[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0 : false; });
  let mejor = null;
  for (let mascara = 0; mascara < 8; mascara++) {
    const c = m.map(f => f.slice()), cf = fija.map(f => f.slice());
    for (let y = 0; y < tam; y++) for (let x = 0; x < tam; x++) if (!fija[y][x] && enmascara(mascara, x, y)) c[y][x] = !c[y][x];
    ponerFormato(c, cf, nivel, mascara);
    const p = castigo(c);
    if (!mejor || p < mejor.p) mejor = { p, m: c, mascara };
  }
  return { modulos: mejor.m, version: v, nivel, mascara: mejor.mascara, tam };
}
// el QR como SVG (un cuadro blanco con su margen y un solo trazo para los oscuros): se pinta igual a cualquier tamaño
export function qrSvg(texto, { borde = 2, nivel = "M" } = {}) {
  const { modulos } = codigoQR(texto, { nivel }), n = modulos.length, t = n + 2 * borde;
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (modulos[y][x]) d += "M" + (x + borde) + "," + (y + borde) + "h1v1h-1z";
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + t + " " + t + '" width="100%" height="100%" shape-rendering="crispEdges"><rect width="' + t + '" height="' + t + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
}
