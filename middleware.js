// middleware.js — Vercel Edge Middleware (v10.84.162).
// Protege PrintFlow con HTTP Basic Auth a nivel sitio: la contraseña de sitio del navegador ANTES de la pantalla de entrar, la misma
// capa que CobranzaFlow, Almacén, Contabilidad, Central y el Cotizador. Marcelo, 19-oct-2026: «quiero que el acceso a todas las apps sea
// igual como en cobranzaflow», con la MISMA contraseña en todas: por eso lee las mismas variables de Vercel (BASIC_AUTH_USER y
// BASIC_AUTH_PASSWORD) que las demás. Hasta v10.84.161 produccion.sygma.mx abría directo en su pantalla de entrar.
//
// PrintFlow no tiene páginas públicas (nada con token, como el portal de CobranzaFlow), así que se protege TODO el HTML y TODO el JS:
// la app entera va dentro del bundle. El matcher deja fuera sólo lo que el navegador pide sin la contraseña y no dice nada: los íconos,
// el logo (las hojas impresas lo cargan desde una ventana en blanco con window.location.origin + "/sygma-logo.png"), el CSS y la letra.
// Sin las variables, la puerta se queda CERRADA (503), no abierta.
//
// Capas de protección:  1) Basic Auth de sitio  2) login Supabase (el usuario del área)  3) RLS por rol.
// Runtime: edge (no Node): se usa atob, NO Buffer. Lo vigila tests/romper/middleware.mjs.
//
// v10.84.204 — LAS PÁGINAS PÚBLICAS pasan SIN la contraseña de sitio: /autoriza/ (el cliente autoriza su prueba desde el celular), /foto/ (el celular de
// Pre-prensa manda las fotos de la evidencia) y lo suyo en /publico/ (su JS, su CSS, su letra, el aviso de privacidad). Son HTML y JS sueltos (public/) que no
// traen nada de la app (ni un archivo de /assets/: lo revisa tests/romper/publico.mjs) y no sirven sin su token, que va en el FRAGMENTO de la dirección (#t=…,
// #c=…): el navegador no lo manda, así que aquí ni se ve, y lo valida la función pública de Supabase (evidencia-publica). Por eso aquí no se mira el token:
// sólo esas rutas, con nombres de archivo simples. Todo lo demás sigue pidiendo la contraseña. Pasan aunque falten las variables (no las usan).
const RUTA_PUBLICA = /^\/(?:autoriza|foto)(?:\/(?:index\.html)?)?$|^\/publico\/[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.(?:js|css|html|woff2|txt)$/
export const esRutaPublica = (ruta) => typeof ruta === 'string' && RUTA_PUBLICA.test(ruta)

export const config = {
  matcher: [
    '/((?!_vercel/|favicon\\.ico|robots\\.txt|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico|css|woff|woff2|ttf|otf|eot|webmanifest)).*)',
  ],
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function unauthorized() {
  return new Response('Auth required', {
    status: 401,
    headers: {
      'WWW-Authenticate': 'Basic realm="SYGMA PrintFlow", charset="UTF-8"',
      'Cache-Control': 'no-store',
      'Vary': 'Authorization',
    },
  })
}

function misconfigured() {
  return new Response('Server misconfigured', { status: 503, headers: { 'Cache-Control': 'no-store' } })
}

export default function middleware(request) {
  // v10.84.204 — las páginas públicas, antes que nada (ver arriba)
  let ruta = ''
  try { ruta = new URL(request.url).pathname } catch { ruta = '' }
  if (esRutaPublica(ruta)) return

  // Credenciales desde env. Si faltan, FAIL CLOSED (503).
  const expectedUser = process.env.BASIC_AUTH_USER
  const expectedPass = process.env.BASIC_AUTH_PASSWORD
  if (!expectedUser || !expectedPass) return misconfigured()

  const authHeader = request.headers.get('authorization')
  if (!authHeader || !authHeader.toLowerCase().startsWith('basic ')) return unauthorized()

  const b64 = authHeader.slice(6).trim()
  if (b64.length > 1024) return unauthorized()
  let decoded
  try { decoded = atob(b64) } catch { return unauthorized() }

  const sep = decoded.indexOf(':')
  if (sep === -1) return unauthorized()
  const user = decoded.slice(0, sep)
  const pass = decoded.slice(sep + 1)
  if (!user || !pass) return unauthorized()

  const userOk = timingSafeEqual(user, expectedUser)
  const passOk = timingSafeEqual(pass, expectedPass)
  if (!(userOk && passOk)) return unauthorized()

  return // OK
}
