// Tanda «llave» (v10.84.221): la llave pública con la que PrintFlow entra a Supabase. La de antes («anon», un JWT) deja de servir a fin de 2026, sin día exacto, y PrintFlow
// era la última app que la usaba (75,614 llamadas en 24 h el 16-dic). Que no regrese por una variable de Vercel, por una copia vieja ni por algo hecho a mano; que no se use
// como si fuera la sesión de una persona; y que siga viva. Nunca imprime una llave.
// Uso: node tests/romper/llave.mjs     (sin banco ni navegador; lla-05 le pregunta a Supabase por sus ajustes públicos: no lee ni escribe datos)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const leer = f => fs.readFileSync(path.join(RAIZ, f), "utf8").replace(/\r\n/g, "\n"), App = leer("src/App.jsx");
const res = [], ok = (n, c, x = "") => res.push((c ? "PASA  " : "FALLA ") + n + (x ? "  · " + x : ""));
const LLAVE = /const LLAVE_PUBLICA=import\.meta\.env\.VITE_SUPABASE_LLAVE\|\|"([^"]+)";/.exec(App)?.[1] || "";
// el papel de cada JWT de Supabase que venga en un texto («anon», «service_role»…)
const papeles = t => [...t.matchAll(/eyJ[\w-]{10,}\.(eyJ[\w-]{10,})\.[\w-]{10,}/g)].map(m => { try { return JSON.parse(Buffer.from(m[1], "base64url")).role || null; } catch { return null; } }).filter(Boolean);
const archivos = dir => fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true }).flatMap(e => e.isDirectory() ? archivos(dir + "/" + e.name) : /\.(jsx?|mjs|ts|html|json|css)$/.test(e.name) ? [dir + "/" + e.name] : []);

ok("lla-01-la-app-entra-con-la-nueva", /^sb_publishable_[\w-]{20,}$/.test(LLAVE) && (App.match(/createClient\(/g) || []).length === 1 && App.includes("createClient(import.meta.env.VITE_SUPABASE_URL, LLAVE_PUBLICA)"),
  LLAVE ? (LLAVE.startsWith("sb_publishable_") ? "la llave pública nueva, en el único createClient" : "NO es una publishable") : "App.jsx no trae LLAVE_PUBLICA");
{ const con = [...archivos("src"), ...archivos("public"), ...archivos("scripts"), ...archivos("supabase"), "index.html", "vite.config.js", "middleware.js"].map(f => [f, papeles(leer(f)), /sb_secret_[\w-]{10,}/.test(leer(f))]).filter(([, p, s]) => p.length || s);
  ok("lla-02-ninguna-llave-vieja-ni-secreta-en-el-codigo", con.length === 0, con.length ? con.map(([f, p, s]) => f + ": " + [...new Set(p), ...(s ? ["sb_secret"] : [])].join("/")).join(" · ") : "ni un JWT de Supabase ni una sb_secret en src, public, scripts, supabase y la raíz"); }
{ const usos = App.split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => /LLAVE_PUBLICA|VITE_SUPABASE_ANON_KEY/.test(l) && !/^\s*\/\//.test(l)), malos = usos.filter(([, l]) => /VITE_SUPABASE_ANON_KEY|[Aa]uthorization|Bearer/.test(l));
  ok("lla-03-nunca-como-la-sesion-de-una-persona", usos.length === 3 && malos.length === 0, `${usos.length} usos (la constante, createClient y el apikey de la subida)` + (malos.length ? "; MAL en " + malos.map(([n]) => "App.jsx:" + n).join(", ") : "; ninguno en Authorization, y la variable de antes ya no se lee")); }
{ const otra = path.join(RAIZ, "..", "cobranzaflow", "src", "App.jsx"), suya = fs.existsSync(otra) ? /const SUPABASE_ANON = ['"]([^'"]+)['"]/.exec(fs.readFileSync(otra, "utf8"))?.[1] : null;
  ok("lla-04-la-misma-de-cobranzaflow", !suya || suya === LLAVE, suya ? (suya === LLAVE ? "las dos apps entran con la misma" : "NO es la de CobranzaFlow: ¿cambió una y la otra no?") : "esta copia no tiene ../cobranzaflow: no se compara"); }
{ let dice = "", bien = false; const ref = /https:\/\/([a-z]{20})\.supabase\.co/.exec(App)?.[1] || "uvhardaeooaxjrrgdjwa";
  try { const r = await fetch(`https://${ref}.supabase.co/auth/v1/settings`, { headers: { apikey: LLAVE || "ninguna" }, signal: AbortSignal.timeout(20000) }); await r.text(); bien = r.status === 200; dice = "Supabase contesta " + r.status + (bien ? ": sigue viva" : ": la llave NO sirve"); }
  catch (e) { dice = "no se pudo preguntar (" + e.name + "): sin red no se sabe"; }
  ok("lla-05-la-llave-sigue-viva", bien, dice); }
for (const r of res) console.log(r);
process.exitCode = res.some(r => r.startsWith("FALLA")) ? 1 : 0;
