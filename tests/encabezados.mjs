// Los encabezados de seguridad que PrintFlow tiene que mandar en TODA respuesta (v10.84.200, 3-dic-2026; Marcelo: «sí, agrega los encabezados de
// seguridad»). Son los mismos cinco, con los mismos valores, que mandan Central y Personal desde su vercel.json (CobranzaFlow manda éstos y más). Los
// vio Central el 3-dic revisando la v10.84.199 sin escribir: PrintFlow sólo mandaba el de HTTPS que pone Vercel.
//   Strict-Transport-Security  el navegador sólo entra por HTTPS (Vercel ya mandaba uno; ahora es el mismo de las otras apps)
//   X-Content-Type-Options     el navegador no adivina qué es un archivo: un JS que llegara como texto no corre
//   X-Frame-Options            ningún otro sitio puede meter PrintFlow en un marco para que alguien le dé clic sin saberlo
//   X-Robots-Tag               los buscadores no la ponen en sus resultados
//   Referrer-Policy            a otro sitio sólo le llega el dominio, no la ruta (es lo que el navegador ya hacía; queda escrito)
// Lo usan las pruebas (middleware: lo que dice vercel.json; candado: los bancos; sesion: la app real) y scripts/revisar-produccion.mjs (lo que contesta
// Vercel). Aquí está lo que se PIDE, no lo que se lee de vercel.json: si alguien cambia vercel.json, las pruebas lo ven.
export const ENCABEZADOS = [
  ["strict-transport-security", "max-age=63072000; includeSubDomains"],
  ["x-content-type-options", "nosniff"],
  ["x-frame-options", "DENY"],
  ["x-robots-tag", "noindex, nofollow"],
  ["referrer-policy", "strict-origin-when-cross-origin"],
];

// Lo que falta o viene distinto, en palabras. `leer(nombre)` da el valor de un encabezado por su nombre en minúsculas (o vacío).
export const faltan = leer => ENCABEZADOS
  .filter(([k, v]) => String(leer(k) ?? "").trim() !== v)
  .map(([k, v]) => `${k} «${leer(k) || "(nada)"}» en vez de «${v}»`);
