// Los encabezados que Vercel pone en producción desde vercel.json (v10.84.200), para que los servidores de las pruebas manden los mismos: los bancos
// (scripts/servir-banco.mjs, armados y con el servidor de desarrollo) y la app real de la tanda de la sesión (tests/romper/sesion.mjs). Así el candado
// entero corre como en producción (X-Frame-Options, nosniff…), y si un día se agrega uno que rompe algo (una CSP, por ejemplo) lo ve el candado y no la
// gente. Sólo las reglas de todas las rutas ("/(.*)" sin `has` ni `missing`): las de algunas rutas no se pueden copiar a un servidor que no sabe de rutas.
// Sin vercel.json, o si no se puede leer, ninguno: lo que se pide lo revisan mw-11 (vercel.json), can-g14 (los bancos) y ses-540 (la app real).
import fs from "node:fs";
import path from "node:path";

export function encabezadosDeVercel(raiz) {
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(path.join(raiz, "vercel.json"), "utf8")); } catch { return {}; }
  const h = {};
  for (const regla of Array.isArray(cfg?.headers) ? cfg.headers : [])
    if (regla && regla.source === "/(.*)" && !regla.has && !regla.missing)
      for (const x of regla.headers || []) if (x && typeof x.key === "string" && typeof x.value === "string") h[x.key] = x.value;
  return h;
}
