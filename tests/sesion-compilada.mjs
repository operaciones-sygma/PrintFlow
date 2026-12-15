// v10.84.212 — LA APP DE LA TANDA `sesion`, COMPILADA UNA VEZ PARA SUS 9 PARTES (Central, 15-dic: «tres en dos días es un patrón»). ses-123 y ses-312
//   (14-dic) y ses-189 (15-dic) salieron inestables con lo mismo, «al abrir no salió la pantalla de entrar (cargando)»: la app no pintó en 30 s. Las 9 partes
//   de `sesion` no tienen banco, así que probar.mjs las arranca a la vez con las demás tandas sin banco, y cada una compilaba su propia copia de la MISMA app
//   (vite build): nueve compilaciones juntas al empezar el candado. Ahora probar.mjs la compila una vez, en un proceso aparte, antes de arrancarlas
//   (SESION_DIST_COMUN), y cada parte la sirve. Una parte corrida sola, o con la carpeta compartida sin estar lista, compila la suya como antes.
// «Lista» quiere decir completa (la marca se escribe AL FINAL: sin ella, la compilación quedó a medias) y de hoy (la huella de lo que entra a la compilación
//   —src, public, index.html, vite.config.js, package.json y package-lock.json— y de la base simulada es la misma): una carpeta vieja no se usa.
// Uso suelto: node tests/sesion-compilada.mjs <carpeta>   (la compila ahí; sale con 1 si no pudo)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const SIMULADA = "https://simulada.supabase.co";
export const ANON = "llave-anon-simulada";
export const MARCA = ".sesion-lista.json";
const ENTRADAS = ["src", "public", "index.html", "vite.config.js", "package.json", "package-lock.json"];

/** la huella de lo que entra a la compilación de la app (y de la base simulada con la que se compila) */
export function huellaDeLaApp(raiz) {
  const h = crypto.createHash("sha256");
  h.update("base " + SIMULADA + " " + ANON + "\n");
  const andar = rel => {
    const p = path.join(raiz, rel);
    let st;
    try { st = fs.statSync(p); } catch { h.update("falta " + rel + "\n"); return; }
    if (st.isDirectory()) { for (const f of fs.readdirSync(p).sort()) andar(path.join(rel, f)); return; }
    h.update("archivo " + rel.split(path.sep).join("/") + " " + st.size + "\n");
    h.update(fs.readFileSync(p));
  };
  for (const e of ENTRADAS) andar(e);
  return h.digest("hex");
}

/** ¿esa carpeta trae la app de hoy, completa? (sin la marca quedó a medias; con otra huella, es de otra versión) */
export function carpetaLista(dir, raiz) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, MARCA), "utf8"));
    return !!m && m.huella === huellaDeLaApp(raiz) && fs.existsSync(path.join(dir, "index.html"));
  } catch { return false; }
}

/** compila la app contra la base simulada en `outDir` y, sólo si terminó, escribe la marca */
export async function compilarSesion(raiz, outDir) {
  // Vite deja ganar a las variables del proceso sobre .env.local: el compilado habla con la simulada, no con producción
  process.env.VITE_SUPABASE_URL = SIMULADA;
  process.env.VITE_SUPABASE_ANON_KEY = ANON;
  const huella = huellaDeLaApp(raiz);
  fs.rmSync(path.join(outDir, MARCA), { force: true });
  const { build } = await import("vite");
  await build({ root: raiz, logLevel: "error", build: { outDir, emptyOutDir: true } });
  fs.writeFileSync(path.join(outDir, MARCA), JSON.stringify({ huella, cuando: new Date().toISOString() }));
}

// suelto (lo corre probar.mjs en un proceso aparte, para que las variables de la base simulada no lleguen a las demás tandas)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const out = process.argv[2];
  if (!out) { console.error("uso: node tests/sesion-compilada.mjs <carpeta>"); process.exitCode = 1; }
  else {
    try { await compilarSesion(RAIZ, path.resolve(out)); console.log("sesion-compilada: lista en " + out); }
    catch (e) { console.error("sesion-compilada: no se pudo compilar: " + String(e?.message || e).split("\n")[0]); process.exitCode = 1; }
  }
}
