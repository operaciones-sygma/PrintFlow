# CLAUDE.md — Contexto para Claude Code en PrintFlow

> Léelo al inicio de cada sesión. **Se actualiza cuando cambia la arquitectura o una regla**, no por
> sesión (para eso está `CHANGELOG.md`). Última actualización: **18-dic-2026** (v10.84.222). La versión
> anterior era del 5-may-2026 y afirmaba cosas que ya no eran ciertas (RLS `allow_all`, 14 tablas,
> folios D-/R-, «CobranzaFlow app futura»): **un CLAUDE.md viejo estorba más que ayuda.**

---

## 🏗️ Qué es esto

**PrintFlow** es el sistema de producción de Padilla Hnos. Impresora (SYGMA, León, Gto.). Es una de
las apps del **SYGMA ERP** que comparten la **misma base Supabase** (`uvhardaeooaxjrrgdjwa`):

| app | repo | qué hace | schema |
|---|---|---|---|
| **PrintFlow** | `operaciones-sygma/PrintFlow` (éste) | órdenes de producción, tablero, CTP, maquila, folios fiscales | `public` |
| **CobranzaFlow** | `../cobranzaflow` | cobranza, conciliación bancaria, CFDI (emisión propia desde 1-sep-2026), comisiones, anticipos | `cobranza` (+ RPC en `public`) |
| SygmaAlmacen · SygmaContabilidad · cotizador · sygma-web | otros repos | almacén, contabilidad, cotizador, tienda web | `almacen`, … |

**Las dos apps se hablan por triggers de base («el puente»)**: foliar una orden en PrintFlow crea la
factura en `cobranza.invoices` (`sync_invoice_from_split`, `deliver_with_invoice`…); cancelar un
CFDI en CobranzaFlow cierra la parte en PrintFlow (`split_sigue_a_su_cfdi`). **Un cambio de base afecta
a las dos apps**: `grep` en los dos repos antes de tocar una RPC compartida.

- **Frontend:** React 18 + Vite, **un solo archivo** `src/App.jsx` (~20,000 líneas). Estilos inline con
  el objeto `C`; sin CSS externo ni Tailwind. Módulos aparte sólo cuando hay que probarlos con Node
  (`src/lib/cuadrarPartes.js`; desde v10.84.189 `src/lib/fechaEstandar.js`, la fecha de entrega estándar; desde v10.84.91 `src/lib/categorias.js`: la lista de categorías y sus reglas, una sola vez para la
  forma y para la base, que las recibe por `scripts/categorias-sql.mjs`; 🔑 desde v10.84.222 `src/lib/datosSat.js`: los datos del SAT de un producto del catálogo
  (`client_products.specs.cfdi`, la forma que fijó CobranzaFlow), con la MISMA regla que la siembra de CobranzaFlow, `datosCfdiDelProducto`: la tanda `datos-sat-regla` las
  compara, y si un día cambia la de allá, frena; el carrito no vende como factura un producto sin ellos). 🔑 **Una pantalla grande que sólo usan uno o dos roles va en su
  módulo DIFERIDO** (desde v10.84.119, `src/plano/`: «Planta», `React.lazy` con su guarda de carga `CargaDelPlano` en App; su geometría en
  `src/lib/plano.js`; `hooks.mjs` y `probar-alcance.sh` también revisan `src/plano/`). Lo fijo de la planta (`src/plano/plantaBaja.js`) lo
  generan `scripts/plano/*.py` desde el PDF del levantamiento: no se edita a mano.
- **Hosting:** Vercel auto-deploy desde `main` → `print-flow-eosin.vercel.app` y `produccion.sygma.mx` (proyecto `print-flow`). 🔑 **La planta entra por `print-flow-eosin.vercel.app`** (`edge_logs`, 24 h al 7-nov, por Central: 16 llamadas de 7 personas; en `produccion.` sólo las pruebas): una revisión en producción mira los dos dominios, que son el mismo despliegue y cada uno guarda su sesión. 🔑 **Desde v10.84.162
  pide la contraseña de sitio** (`middleware.js`, Basic Auth, como CobranzaFlow, Almacén, Contabilidad, Central y el Cotizador; Marcelo, 19-oct: la
  misma en todas, variables `BASIC_AUTH_USER`/`BASIC_AUTH_PASSWORD` en Vercel). Sin ellas la puerta se queda cerrada (503): **una variable nueva sólo
  entra con un despliegue nuevo**, y regresar a un despliegue de antes de ponerla trae la de antes. Los recorridos contra la app publicada la mandan
  (`tests/recorrido/sitio.mjs`, credencial en `claude-navegador\credencial-sitio.json`); la tanda `middleware` lo vigila. 🔑 **Desde v10.84.200 manda los
  encabezados de seguridad de Central y Personal** (Marcelo, 3-dic: «sí, agrega los encabezados de seguridad»): `vercel.json`, sólo con ellos (HSTS, `nosniff`,
  `X-Frame-Options: DENY`, `X-Robots-Tag: noindex` y `Referrer-Policy`), en todas las rutas; el armado sigue siendo el preset de Vite del proyecto. **Ningún marco
  puede cargar una dirección de PrintFlow, ni desde la misma app:** las hojas impresas (el vale de caja, la hoja del plano) van en un marco EN BLANCO al que se
  le escribe la hoja (mw-13). Lo que se pide vive en `tests/encabezados.mjs`; los bancos y la app de la tanda de la sesión mandan los de `vercel.json`
  (`scripts/encabezados-vercel.mjs`), así que el candado corre como producción; y después de subir, `npm run revisar-produccion` (sólo lee) revisa lo que
  contesta Vercel en los dos dominios.
  🔑 **Desde v10.84.204, dos páginas públicas SIN la contraseña de sitio** (la parte 2 de la evidencia ISO; `docs/autorizacion-por-enlace.md`):
  `/autoriza/` (el cliente autoriza su prueba desde el celular, con el token en el fragmento `#t=`) y `/foto/` (el celular de Pre-prensa manda fotos con
  un código de 10 minutos, `#c=`), con lo suyo en `/publico/*`. Son HTML y JS sueltos en `public/`, sin React ni nada de la app ni de terceros. El
  middleware las deja pasar a ellas y a nada más (`RUTA_PUBLICA`, `esRutaPublica`; `/autorizacion` sigue pidiendo la contraseña), y `vercel.json` les
  pone `no-store` y `Referrer-Policy: no-referrer` (tanda `middleware`, mw-14 a mw-18). `vite.config.js` escribe `publico/config.js` con la dirección de la
  función. Hablan sólo con la función de Supabase **`evidencia-publica`** (`supabase/functions/evidencia-publica/`, la lógica en `logica.js`, tanda
  `funcion-publica`): `verify_jwt` apagado a propósito (con él, la plataforma contestaría 401 antes del código), CORS sólo para produccion.sygma.mx, y
  llama sólo funciones de la base que nada más `service_role` ejecuta (`publico_*`). 🔥 **Desplegarla es producción**: con el OK de Marcelo, por la API de
  administración desde los archivos del commit (no copiados a mano), y después revisarla sin escribir (`npm run revisar-produccion`, parte 7). Lo que la
  función rechaza antes de leer el cuerpo lo lee y lo tira primero: la plataforma no entrega la respuesta mientras el cuerpo siga sin leer (13-dic: el 413
  se quedaba colgado). El candado cuenta `supabase/` como código.
- **Auth:** Supabase Auth (identidades **separadas** de CobranzaFlow; `public.users.user_id` = uid de
  Auth, `public.users.id` NO; 🔑 **desde v10.84.190 el perfil es el de la cuenta de la sesión** (`get_my_session`, `auth.uid()`), nunca el de un nombre; desde v10.84.191 se entra también con el correo completo; 🔑 **desde el 27-nov (una sola cuenta, v10.84.196) cada quien entra con `nombre@sygma.mx`**: la casilla dice «Correo», el nombre a secas sigue llevando a `@padillahnos.local` (la cuenta de pruebas, y quien todavía no se liga) y, si Auth lo rechaza, dice cómo se entra; `docs/una-sola-cuenta/LEEME.md`; desde v10.84.169b ya no tiene `password_hash` ni existe `verify_user_password`, el login de antes de Auth).
  Rol en `public.users.role`; en base `pf_uid_role()`,
  `verify_actor_role(p_actor, roles[])` (JWT-first: la identidad la da `auth.uid()`, `p_actor` es
  etiqueta). 🔥 **Toda salida es `signOut({scope:"local"})`**: un `signOut()` a secas es GLOBAL y cierra esa cuenta en todas las
  estaciones (las cuentas son por área) y en Almacén, que usa las mismas (`grep -n "signOut("` antes de subir). Desde v10.84.71 la
  sesión se porta como la de CobranzaFlow (v3.7.999f/o): la que se cierra sola (`SIGNED_OUT`) lleva a entrar diciendo por qué; al
  abrir, la sesión guardada se le confirma a Auth y la entrada la vuelve a mirar antes de abrir (si se cerró a media entrada, la app
  abría como anónima); una falla al comprobar (red, 503) **no saca a nadie**: «Reintentar». 🔑 **Desde v10.84.213 la comprobación tiene tope**: a los 10 s sin respuesta (el candado de Auth del navegador, `lock:sb-…-auth-token`, tomado por otra pestaña: antes, «Cargando...» sin salida) la pantalla de entrar dice qué hacer y «Reintentar» recarga; lo que conteste tarde, de un intento vencido, ya no cambia nada. Tanda `tests/romper/sesion.mjs`.
  🔑 **La llave pública de Supabase va en el código** (`LLAVE_PUBLICA`, v10.84.221): la nueva (publishable), la misma de CobranzaFlow. No es un JWT: va en el
  encabezado `apikey` y nunca como `Authorization: Bearer`, que es para la sesión de la persona. Tanda `llave`.
- **Marcelo** es dueño y único desarrollador; **Karla** factura (y desde v10.84.112 corrige el precio de lo que todavía no se factura; desde v10.84.118 también de lo ya foliado sin timbrar, por la puerta de la base de
  CobranzaFlow v3.7.1010: `corregir_precio_revisar`/`_orden`, que también avisan; el precio de lo facturado, POR FUERA, sólo lo cambia Dirección: desde v10.84.174, lo que falta de una orden por partes, con «Corregir precio»); **Lupita** captura; **Gerardo/Noemí/
  Germán** producción/pre-prensa/CTP (desde v10.84.119 **Gerardo acomoda la planta en «Planta»**: el plano de la planta baja con las máquinas,
  versiones en `public.plano_versiones` y la hoja a 1:100; también Dirección); **Genaro** vende (ve sólo lo suyo); rol `visor` sólo lectura.
  Desde v10.84.67 **Karla también pasa a Salidas** lo que ya está listo y Gerardo no ha pasado, **sólo desde Empaque o una
  máquina** (su «Pendientes» → «En la planta», la OC y el detalle; `jalar_a_salidas` en `ACTION_ROLES`, por `doAdv` con aviso a Gerardo).
  Desde v10.84.116 también **recibe la maquila completa que ya llegó** (enviada o con el proveedor, y desde v10.84.117 también la que no se
  marcó como enviada; con su precio al cliente y su costo; `recibeDeMaquila`, a «Recibida de maquila», con aviso a Lupita o al vendedor que la
  lleva). Desde Listas, CTP o diseño, no; ni la maquila de una orden de la planta (decisión por defecto; Marcelo puede cambiarla).

---

## ⚠️ Reglas que NO se rompen

### Base y permisos
1. `supabase.update()` **nunca** incluye `id` (PostgREST lo rechaza en silencio).
2. **supabase-js no lanza**: siempre `{data, error}` y mirar `error`. Ignorarlo deja `data=null` y la
   app sigue (fail-open) — v10.80.13 lo pagó con las 4 patas fiscales apagadas.
3. `orders.id` es **TEXT** (`OP-…`), no UUID. Toda RPC con orden usa `text`.
4. **RLS es por rol**, no `allow_all`: `orders_select_role` es **cross-app** (CobranzaFlow la usa con
   `pf_uid_role()=NULL`) — **no endurecerla**. Escribir en `cobranza.*` desde PrintFlow = RPC
   `SECURITY DEFINER`.
5. **Toda RPC nueva nace con EXECUTE para `anon`, `authenticated` y `service_role`** (ACL por defecto de Supabase). `REVOKE … FROM PUBLIC, anon` por
   nombre y `GRANT … TO authenticated, service_role`; si sólo la corre la base (un trabajo, un disparador), se le quita a los tres (v10.84.217b). La **invariante 9**
   vigila a `anon`.
6. **Cambiar la firma de una función CREA otra** (sobrecarga abierta a PUBLIC). `DROP FUNCTION` la
   vieja primero. Invariante 16.
7. Los **parches de texto** a funciones vivas (`pg_get_functiondef` + `replace` con ancla contada) se
   registran después en `supabase_migrations.schema_migrations` como `*_definiciones_vivas` — si no,
   un re-apply resucita la versión mala.
8. **Candados ORDEN → PARTE** en toda RPC/trigger que toque `orders` y `order_invoice_splits`.
9. `UPDATE OF col` en un trigger mira las columnas **listadas**, no las que cambian.
10. **Agregar una FK** a una tabla con otra FK al mismo destino rompe los embeds de PostgREST
    (PGRST201 → pantalla en blanco). Correr `cobranzaflow/scripts/probar-embeds.sh` en el mismo commit.
11. 🔥 **PostgREST contesta como máximo 1,000 renglones por consulta, AUNQUE se le pida `.limit(5000)`**, y en silencio
    (el «max rows» del proyecto manda; medido el 7-oct: `order_timeline` «0-999/9053»). Toda consulta que pueda pasar de 1,000
    va por **`todasLasFilas(() => consulta.order(col).order("id"))`** (páginas con `.range()`, hasta una vacía; si una falla,
    error y ninguna fila). Hasta v10.84.60 la bitácora se cortaba con el archivo completo cargado y las órdenes recientes salían
    «estancadas» (P-0540); y las órdenes (951) iban a cortarse al pasar de 1,000. `tests/romper/carga.mjs` lo vigila, y desde v10.84.215 la simulada de la tanda `sesion` corta igual (el medidor del CTP se quedaba en 1,000 con `.limit(20000)` y ninguna prueba podía verlo).
12. 🔥 **Un error de lectura no es «vacío»** (v10.84.65). `db.loadOrders` **lanza** si falla la lectura de las órdenes o de
    cualquiera de sus tablas (antes devolvía `[]`, y la recarga dejaba el tablero vacío y verde; el archivo completo que fallaba
    dejaba toda la app en 0). `reloadCore` conserva lo último bueno y marca `lectura.fallo`: arriba de cualquier vista sale «No se
    pudo leer de la base. Lo que ves es de las HH:MM · Reintentar» y el punto de conexión deja de decir «En tiempo real». El
    `Kanban` no dice «vacío» sin `leido` (una lectura buena). El cliente de Supabase ya reintenta solo un GET con 503/520 tres
    veces (1, 2 y 4 s): el aviso llega a los ~7 s. Toda lectura nueva que alimente una pantalla sigue esta regla.
    `tests/recorrido/lectura-falla.mjs` lo vigila con la app real (la primera lectura lenta o caída, la bitácora caída y el
    archivo completo caído). 🔑 **Y tampoco es permiso** (v10.84.96): una lectura que decide si se puede emitir (las facturas que el
    cliente ya tiene hechas sin orden) sin respuesta FRENA la emisión: «Reintentar», o la persona marca que revisó (`SinRevisionSinOrden`).
    Nunca `null → []` en esas lecturas. 🔑 **Lo relacionado de una orden terminada (bitácora, notas, merma, máquina) no viene en `reload`** (`ETAPAS_SIN_RELACION`: 1,092 de 1,127 órdenes): se lee al abrir su detalle
    (`db.loadRelacionadoDe`, `leerRelacionDe`, v10.84.179), y `SinBitacora` dice si está leyendo, si falló o si no tiene. `o.timeline` vacío no quiere decir «sin bitácora»: otra pantalla que lo use tiene que pedirla («Tiempos» de Analytics la trae con «Cargar datos completos» y espera `archivoLeido`, que se enciende cuando ya llegó, v10.84.184).

### React / App.jsx
11. **Orden de declaración** (TDZ): `viewOrders → searchFilter → filteredOrders → myTasks → staleTasks`.
12. `.slice().sort()` en arrays memoizados; nunca mutar.
13. `showToast` es de `App`: los modales definidos a nivel módulo **no lo ven** — avisos locales
    (`err`, `avisoResto`). `scripts/probar-alcance.sh` caza helpers usados fuera de su componente.
14. **Modal reusado sin `key`** muestra el estado del anterior. Un modal que trabaja sobre datos que el
    realtime puede mover se monta sobre el dato **vivo** con `key` (v10.84.6).
15. Un botón **antes** del primer input de un Modal roba el foco; un input **nuevo** bajo un
    `onKeyDown(Enter)` dispara la acción del contenedor, no la suya.
16. `has_splits`, `has_matrix_lines`, `splits`, `fiscal_desconocido` **no son columnas**: las calcula
    `reload()` cruzando `order_invoice_splits`. No van en `.or()` de PostgREST.
17. **Las 4 patas fiscales**: «ya está facturada» = `invoice_folio || grouped_invoice_folio ||
    has_splits || has_matrix_lines` (helper `fiscalOk`). Todo predicado de foliar/entregar/snooze las usa.
    🔑 Y «nada facturado» = ninguna de las cuatro (helper `sinFacturar`, v10.84.172): cierra en la duda (con `fiscal_desconocido` las banderas de
    partes y plan llegan en true), así que es el que abre foliar y «El cliente no pide factura»; `!fiscalOk` abriría en la duda. Una sola pata o
    tres atoraron a Hotsson (OC-0966, 3-nov): «Marcar como Entregada» decía «no tiene folio fiscal» a lo facturado en el plan de su OC.
    🔑 **Y `reload` lee `order_invoice_splits`, `oc_invoice_split_groups` y `oc_invoice_split_lines` con columnas explícitas**: la columna que use una pantalla se agrega ahí, o en
    producción no llega y el banco no lo ve, porque sus datos entran por props. `ligada` (v10.84.89) nunca se pidió hasta v10.84.173: la tanda `sesion`, con la app real, contesta sólo lo pedido.
18. `isSec(role)` / `secOwns` / `vOwns` / `userLogin` / `notifKey` — gates de siempre; `created_by`
    guarda username, no rol.
19. Prefijo `// vX.Y.Z — ` en cada cambio, con el **porqué** (los comentarios son el historial que sí
    se lee).
19b. 🔥 **Los hooks de un componente van ANTES de cualquier `return` temprano** (en App: `if(!authChecked)` y `if(!user)`). En v10.84.80
    tres hooks de App después de ellos tumbaban la app entera al entrar («React error #310») y ningún banco lo veía (montan sin esos
    `return`). La tanda `hooks` (`tests/romper/hooks.mjs`) lo vigila en todos los componentes, y sólo la app real lo enseña.
19c. 🔥 **La app tiene `html{scroll-behavior:smooth}`**: todo `scrollTo`/`scrollIntoView`/`focus()` sin `behavior` se ANIMA, y una animación
    se puede cortar (v10.84.81: «P-… creada» quedó fuera de la pantalla con la forma ya vacía). Lo que confirma algo o restaura una posición va
    con `behavior:"instant"` y luego `focus({preventScroll:true})`, en `useLayoutEffect`. Un banco que mida posiciones COPIA el estilo global
    de App (`gen-orden.mjs`; sin él daba 0 de 8 lo que en la app salía), y la prueba mide donde QUEDA (espera a que la página se quede quieta).

### Proceso
20. **Edits quirúrgicos** (`str_replace` con anclas únicas; en Python `assert s.count(a)==1`). Nunca
    rewrites de `App.jsx`. Y el ancla llega al FIN de su renglón (con el salto) cuando se agrega algo después: una que es prefijo cuenta 1
    y empalma a media línea (v10.84.81: un comentario perdió su «s» y quedó una `s` suelta después de un efecto; otro cambió de renglón).
21. Antes de dar algo por listo: `npx vite build` + `bash scripts/probar-alcance.sh` (+
    `node scripts/probar-cuadrar-partes.mjs` si tocaste el reparto). Y las **invariantes**
    (`cobranzaflow/supabase/invariantes.sql`, 34, corren en segundos) si tocaste la base.
    🔒 **Y `npm run probar`: TODAS las tandas «tratando de romperlo»** (`tests/romper/`, hoy 4365 pruebas, ~25 min de a 4 tandas en la PC de casa (`PROBAR_PARALELO=4`; de a 2, ~27, y con Parsec conectado ~41); ver
    `tests/LEEME.md`). Compara cada prueba con la última corrida en verde y marca **REGRESIÓN** lo que pasaba y ahora falla.
    El **candado de git** (`.githooks/pre-push`) corre build + `probar` antes de cada subida y **no deja subir** si algo
    falla; un push de puros documentos pasa directo. Las tandas con banco van de a 7 a la vez (`PROBAR_PARALELO`; con 11 juntas,
    `net::ERR_NO_BUFFER_SPACE` frenaba el candado sin que la app fallara, v10.84.81); en la PC de casa, desde el 15-oct, `PROBAR_PARALELO=4`
    (era 2): 🔑 **los bancos se ARMAN de antemano y traen sus letras** (`scripts/servir-banco.mjs`, `tests/banco/fuentes.mjs`): cada página pide 5
    archivos y deja menos de 1 conexión (con el servidor de desarrollo, 19 y 6, más las de Google Fonts), que es lo que saturaba la red de Windows.
    `PROBAR_BANCO=dev` los sirve como antes. Un banco nuevo liga `${LIGA_FUENTES}` y llama `copiarFuentes(outDir)` (can-g09 lo vigila). 🔑 **La app de la tanda `sesion` se compila una vez para sus 9 partes** (v10.84.212, `tests/sesion-compilada.mjs`): `probar.mjs` la compila antes de arrancarlas y cada una la sirve si está completa y de hoy (su marca y su huella); si no, o corrida sola, compila la suya. 🔥 **Y desde el 15-oct el
    candado prueba lo que se sube, no la carpeta** (como CobranzaFlow v3.7.1009): no arranca con cambios sin commit en `src scripts tests
    index.html package.json package-lock.json vite.config.js .githooks` (también `tests/LEEME.md`) ni si lo que se sube no es HEAD, y
    `probar.mjs --base` frena si la carpeta cambia durante la corrida: commit de todo ANTES de subir y nada se edita ahí mientras corre (tanda
    `candado`). Se activa una vez por copia: `git config core.hooksPath .githooks`.
    **Nunca `--no-verify`.** Cada bug que se encuentra deja su prueba en `tests/romper/` (Marcelo, 5-oct-2026).
    🔑 **La segunda oportunidad** (8-oct, la misma de CobranzaFlow, el Cotizador y Almacén; Marcelo: «sí es una mejora, aplica la
    misma metodología para todos los proyectos»): lo que falla se repite UNA vez (sólo sus casos, con `SOLO`); lo que vuelve a fallar
    frena; lo que pasa a la segunda sale **INESTABLE**: se sube, queda anotado y se revisa, y **no se sube otra vez con una sin
    revisar** (`node scripts/inestables.mjs`; se marca con `revisada <id> "qué era"`). Más de 3 a la vez frenan; sin segunda
    oportunidad las tandas de dinero (`TANDAS_DE_DINERO` de `scripts/probar.mjs`) y lo de doble acción, 🔑 salvo el caso que ni empezó (27-nov, sólo
    pruebas; Marcelo: *«sí, da una segunda oportunidad»*): el `caso` de una tanda de dinero con navegador prende `page.empezo` justo antes de
    `fn(page)`, y lo que se cayó antes lleva `NO_EMPEZO` y se repite una vez (tanda `no-empezo`); la misma otra vez en 14 días frena.
    🔎 **Y `npm run recorrido`** (v10.84.36) después de un cambio grande y después de subir: abre TODA la app como cada rol con
    la cuenta de pruebas `visor` y las escrituras cortadas en el navegador (~4 min, cero agentes; `tests/LEEME.md`). Contra la app publicada
    también manda la contraseña de sitio (desde v10.84.162; sin `credencial-sitio.json` se detiene diciendo qué falta).
22. **Un cambio de base se ensaya contra producción con rollback** (`DO $$ … RAISE EXCEPTION 'ENSAYO'
    $$`, sesión simulada con `set_config('request.jwt.claims', …)`) **antes** de tocar el front.
23. **Push a `main` de PrintFlow está autorizado de forma permanente** (Marcelo, sep-2026).
    **CobranzaFlow requiere confirmación** explícita. Commits: un tema por commit, mensaje que explique
    el porqué, `Co-Authored-By` al final.
24. **Scans/workflows de agentes: decir agentes + orden de magnitud en tokens y esperar OK**; tope
    duro en el script. Dos scans de 170 agentes agotaron la semana de Marcelo en agosto; el 10-sep un
    «25-40» fueron 187.
25. Los skills de diseño (`impeccable` y los de Taste) corren con el sí de Marcelo: Claude los propone con su costo. Entran
    solos los técnicos (`mobile-native`, `animation-performance`, `diagnosing-bugs`, `flujo-sygma`…). La UI es de otra sesión.
    Las pasadas de impeccable siguen paradas desde el 19-oct ~09:22 hasta que Marcelo las pida (el 4-nov las pidió sólo para «Tiempo por etapa», hasta 35/40 sin P1 o 3 pasadas: acabó en el tope, 5-nov). 🔑 **Ya no hay más críticas de PrintFlow** (Marcelo, 5-nov: «ya que sea el último critique de printflow»): no se proponen críticas ni pasadas de esta app.

---

## 🗄️ La base, lo que importa

- **Órdenes:** `public.orders` (stage, `production_number` **P-XXXX** nuevo consecutivo desde el corte;
  las viejas se renumeraron **H-XXXX**), `order_timeline`, `order_comments`, `order_notes`,
  `order_waste`, `order_machine_log`, `purchase_orders` (OC), `production_plans`.
- 🔑 **Las máquinas viven en dos lugares** (v10.84.201). La pantalla usa la lista fija de la app (`MACHINES`, `src/App.jsx`); `public.machines` es la de las
  llaves (`orders.current_machine`, `order_machine_log.machine_id` y `almacen.activos.machine_id`; `maintenance_log` y `production_plans` la guardan sin llave).
  - **Un alta o una baja va primero en la base**, con el OK de Marcelo, y luego en el código. Si la app ofrece una máquina que la base no tiene, mandarle una
    orden truena.
  - **Una inactiva se queda en la lista**, para que su historia diga su nombre. No sale en el tablero, ni su paro.
  - `tests/romper/maquinas.mjs` compara las dos listas.
  - Desde la v10.84.201: la Foil Vektor (`ac_foil`), y la Horizon inactiva como BQ-460, con su paro abierto a propósito (sigue sin piezas ni operador).
- **Facturación desde PrintFlow:** `invoice_counters` (F-/RS-/P-…; con **emisor propio ON** desde
  1-sep-2026 los folios nacen del counter — las series **D-/R- eran de Alpha y están retiradas**);
  `order_invoice_splits` (partes de una orden: `factura | remision | corona_saldo | por_facturar`);
  `oc_invoice_split_groups/lines` (plan matriz de una OC); `order_payment_refs`.
- **Cobranza (schema `cobranza`):** `invoices` (`source_order_id` ↔ orden), `payments`,
  `bank_movements`, `cash_vouchers`, `client_credit_ledger`, `cfdi_documents`, `audit_log`,
  `audit_discrepancies`, `app_config` (`folio_emitter_enabled`, `corona_credit_bridge_enabled`).
- **CTP:** `ctp_placas` (cada renglón hecho es una placa: la «1a» de Marcelo, v10.84.216; se cuenta por `v_ctp_placas`, que da uno por exposición hecha, y por páginas: con la 1a pasan de 1,000 por ciclo de mantenimiento; a los 300 m² avisa `ctp_avisar_mantenimiento`, cada hora al :25, v10.84.217; hasta la 216 la regla decía «cruda cuenta ~2×», validada contra las horas de encendido, no contra las placas), `ctp_maintenance`, `chemical_log`,
  `plate_log`, `maintenance_log`.
- **Realtime:** canal `orders-realtime` (orders, timeline, comments, waste, machine_log,
  notifications, notes, purchase_orders, **order_invoice_splits**, desde v10.84.203 **evidencias_autorizacion** y desde v10.84.204 **decisiones_cliente**:
  la orden se entera en cuanto el cliente decide por el enlace). Una tabla nueva debe entrar a la
  publicación `supabase_realtime`.
- **Storage:** bucket `order-files` **privado** desde 18-ago (lectura firmada). 🔑 **Desde v10.84.203, `evidencias-autorizacion`**: la evidencia de cada autorización del cliente (la foto de la prueba firmada, el PDF o la captura del correo o del WhatsApp). Privado, **sólo se agrega** (sin política para cambiar ni borrar; un archivo equivocado se marca «No es de esta orden»), el nombre de cada archivo es su huella SHA-256 y lo registra `evidencia_agregar` en `public.evidencias_autorizacion` (un disparador la cuida también por fuera). **Nunca en order-files** (ahí las imágenes se achican a los 30 días y el archivo se va con la orden). La lista de las que faltan es `evidencias_que_faltan` (desde `evidencia_desde()`, el 14-dic-2026). 🔑 **Desde v10.84.204, `pruebas-cliente`** (cada versión que se le manda al cliente por el enlace; sólo se agrega) **y `fotos-celular`** (lo que manda el celular de Pre-prensa con el código, de paso: la app lo baja y lo guarda tal cual como evidencia, origen «celular»; lo que nunca se registró se queda, y borrarlo pide el OK de Marcelo). Los dos privados, de 10 MB y sin políticas para cambiar ni borrar; a `fotos-celular` sólo sube la función pública. La firma del cliente va a `evidencias-autorizacion` (origen «enlace»). Sus tablas (`pruebas_cliente`, `enlaces_cliente` con sólo la huella del enlace, `decisiones_cliente` que sólo se agrega, `codigos_foto`, `fotos_celular` e `intentos_publicos`) no se escriben con sesión: todo pasa por sus funciones. 🗓️ **Lo que el cliente deja se guarda cinco años** (la opción a de Marcelo, 13-dic): después se borran la imagen de la firma, la IP y el navegador, y el registro de que se autorizó se queda. Ese borrado es un trabajo programado que todavía no existe (dic-2031, con su propio OK).
- 🔑 **Lo que Almacén lee o liga de PrintFlow** (medido en la base el 31-oct; si cambia, avisar ANTES a la conversación de Almacén): las listas de
  Almacén se quedan cortas sin avisar.
  - `public.maquinas_fichas`: la leen `almacen.fichas_de_planta()` y `almacen._pieza_planta_que_frena` (el equipo con la ficha de «Planta»).
  - `public.orders(id)`: `almacen.vales`, `almacen.movimientos` y `almacen.requisiciones` la ligan `on delete set null` (y `almacen.activos.machine_id`
    a `public.machines(id)`, igual). Almacén no frena borrar un pedido: sus vales se quedan con el folio escrito y pierden la liga.
  - `public.orders` y `public.order_timeline`: `almacen._impresos` (los impresos sin vale, A9), `pedidos_para_vale`, `pedidos_para_requisicion`,
    `_pedido_de`, `carrito_mandar`, `impreso_no_lleva_vale` e `impreso_quitar_marca` leen id, production_number, client, product, paper_type,
    paper_grammage, paper_size, quantity, notes, created_at, delivered_at, order_type ('interna'), source ('stock') y stage ('cancelled',
    'maq_cancelled', 'delivered', 'maq_delivered', 'web_pending', 'web_rejected'). De la bitácora, `to_stage` ('in_production', 'packaging', 'salidas'):
    si un pedido se mueve sin escribirla, A9 no lo ve. La app de Almacén busca en las notas «EL CLIENTE TRAE EL PAPEL».
- 🔑 **Telegram, sin n8n** (desde v10.84.218; guía: `docs/telegram.md`). El disparador de `public.notifications` (`trigger_telegram_notify`) anota en
  `telegram_log`, que es la fila, y toca la función de Supabase `telegram-avisos` (`verify_jwt` apagado; pide los avisos con su secreto, los junta por
  persona y los manda). `telegram_revisar()`, cada hora al :35, vuelve a tocar lo que se quedó y avisa a Dirección si a alguien no le llegan. Quién recibe está
  en un solo lugar, `telegram_personas()`; la campana nunca depende de esto. Desde la v10.84.220 les llega a los siete, menos «ya validó la orden» y «cambió
  de OC», que se quedan en la campana (`telegram_solo_campana`).
  - La llave del bot (`TELEGRAM_BOT_TOKEN`) la escribe Marcelo en los secretos de las funciones. 🔥 Desplegar la función o cambiar un ajuste de `app_config` es
    producción: con su OK. Nunca un mensaje de prueba sin que él lo pida.
  - **Un tipo de aviso nuevo** para Dirección se queda en su campana (que casi no abre) hasta que se agrega a `c_direccion` del disparador (su teléfono) o a
    `AVISOS_AL_DESPERTADOR` en App.jsx (su Despertador, v10.84.219).
- **Migraciones:** se aplican con `apply_migration` del MCP y viven en
  `supabase_migrations.schema_migrations`; copia legible de las de facturación en
  `docs/migrations/v10.84.*.sql`. Ver `cobranzaflow/supabase/migrations/LEEME-*.md`.

---

## 📚 Dónde está el contexto (léelo antes de tocar el tema)

| tema | documento |
|---|---|
| Historial de cambios (entrada nueva al inicio, cada sesión) | `CHANGELOG.md` |
| **Facturar por partes en el tiempo** (resto, siguiente parte, cuadrar, ligar, cancelaciones, 46 hallazgos de 3 scans) | `../cobranzaflow/docs/SPEC-facturar-por-partes.md` |
| Re-facturar / convertir remisiones / nota de crédito | `../cobranzaflow/docs/SPEC-refacturacion-y-conversion.md` |
| Cancelación de CFDI, traslados, comisiones, importaciones bancarias, vale multi-doc, lista negra SAT | `../cobranzaflow/docs/SPEC-*.md` |
| Lo pendiente (decisiones de personas, no código) | `../cobranzaflow/docs/PENDIENTES.md` |
| Invariantes de clase (34) | `../cobranzaflow/supabase/invariantes.sql` |
| Memoria de Claude (minas, decisiones del dueño, preferencias) | `~/.claude/projects/c--Users-padil-Projects-cobranzaflow/memory/MEMORY.md` |
| Diseño / tokens / DESIGN.md | `../cobranzaflow/DESIGN.md` (convergencia CBF↔PF) |

Los docs base de mayo (`PrintFlow-Contexto.md`, `Roadmap.md`, `Documentacion.md`) **viven en el project
knowledge del chat web**, no en el repo: no cuentes con ellos desde aquí.

---

## 🎯 Estado (5-oct-2026)

- **LIVE:** v10.84.222 (18-dic, READY 16:15:28 `dpl_HMMYgfApaSCatB9T6ub4yvVGBY6c`, ba20ceb con 4a26c9c y 6d47212; con ella subieron el recorrido de mover etapas, 8da87d8, y la prueba del arrastre a la franja). 🔑 **Los datos del SAT de cada producto: el carrito no vende como factura un producto sin ellos** (el camino del carrito, parte 3; Marcelo, 18-dic: «sí, pásale la parte 1 a CobranzaFlow y empieza con la 3»). El renglón lo dice, y en el pie fijo «Ponerle sus datos» abre la ventana encima del carrito, con «Copiar de otro producto». «Precio y nombre» y el alta también los tienen, y la tarjeta los dice. La regla vive en `src/lib/datosSat.js`, igual a la de la siembra de CobranzaFlow (la tanda `datos-sat-regla` las compara). La remisión y lo que se liga a una factura hecha por adelantado no los piden. La base no cambió. Vuelta atrás: promover `dpl_6a3aCJ8Mbz9rX5SpLohHkvMSx5aP` (a60218d, la app de la 221), o `git revert --no-edit 6d47212 4a26c9c` y subir (ensayada en una copia aparte: deja `src` como a60218d). Candado 4365 de 4365 (72 nuevas), de a 2, 2532 s; ses-433 pasó a la segunda por `ERR_NO_BUFFER_SPACE` (la red de Windows), revisada. El primero, de a 4, frenó por spl-18 (la misma red; sola, 3 de 3) y tab-85, que era la prueba (ba20ceb). `revisar-produccion` 157 de 157, los dos dominios con `index-DK1HKMLG.js`.
  v10.84.221 (17-dic, READY 15:29:47 `dpl_GPjyGm1NDBDRU9hrmXoFe83g8NMK`, fe07186; con ella subieron las pruebas, la guía y las copias legibles de la 220). 🔑 **PrintFlow entra a Supabase con la llave nueva (publishable)** (Central, 17-dic, con el «sí, súbelo» de Marcelo de las 14:41): `LLAVE_PUBLICA` en `src/App.jsx`, la misma de CobranzaFlow, ya no en la variable de Vercel. Las viejas sirven hasta fin de 2026, sin día exacto. Nadie vuelve a entrar; una pestaña abierta desde antes sigue con la vieja hasta que se recarga. Y el archivo de impresión ya no se manda sin sesión: dice que se cerró, o que no hay conexión. Vuelta atrás: promover `dpl_3M1s2PFxmGET2DCammAaii1KEiMP` (390b3c9, la app de la 219), o `git revert --no-edit fe07186` y subir (ensayada en una copia aparte, sin conflictos); sirve mientras la vieja exista. La base no cambió con ella. Candado 4293 de 4293 a la primera (19 nuevas), de a 2 con Parsec, 2513 s, sin inestables; `revisar-produccion` 157 de 157, los dos dominios con `index-BMbhDwS4.js`. Y los datos **v10.84.221b** (18-dic 10:18:22, con su OK de las 10:02; la app no cambia): el Flexrider («ETIQUETA COLGANTE FLEXRIDER AZUL») con los datos del SAT de «Etiqueta colgante» en `client_products.specs.cfdi` (55121600 · H87 · PIEZA · 1), para que la siembra de CobranzaFlow no le ponga la clave genérica (la F-437). 🔑 Una venta de inventario cuya factura se canceló ante el SAT y se rehízo con otra venta del carrito deja la OC vieja con sus órdenes vivas (OC-1029, OC-1174 y, cuando el SAT acepte, la OC-1314): `folios_locked` ya impide volver a facturarla (ni «Liberar folio» ni «Re-facturar» pasan, ensayado el 18-dic), y deshacerla es «Cancelar con su folio» en cada orden, que regresa el inventario sola; mientras la factura siga timbrada, la base no deja. Y los datos **v10.84.221c** (18-dic 10:28:11, con su OK de las 10:24): las 11 órdenes repetidas de la OC-1029 (F-215 → OC-1030) y la OC-1174 (F-321 → OC-1176 y OC-1177), canceladas con su folio; el ingreso entregado baja $78,720 en octubre y $92,630 en noviembre. La OC-1314 (F-437 → OC-1353), igual cuando el SAT acepte (Central avisa).
  v10.84.220 (17-dic 14:40:23, la base, `20261217204023`, por la API, con el OK escrito de Marcelo de las 14:39, «sí, es el de Lupita, ábrelo a todos», y el ENTRA de Central). 🔑 **Telegram, abierto a los siete**: se fue `telegram_solo_a`; `validation` y `oc_change`, sólo en la campana (`telegram_solo_campana`); y la falla que ya se arregló se marca leída sola en la campana de Dirección (`telegram_revisar`). Vuelta atrás: `docs/migrations/v10.84.220_telegram_a_todos_vuelta_atras.sql`, con su OK.
  v10.84.219 (17-dic, READY 10:54:33 `dpl_cmjNq6HtfUvqJCKnWs5mfSiaXRkw`, 74ba27a; con ella subieron las pruebas y las copias legibles de la 217 y la 218). 🔑 **La falla de Telegram y los 300 m² del CTP, también en el Despertador de Dirección** (Marcelo, 17-dic: «sí a las tres»; `AVISOS_AL_DESPERTADOR` y `avisosDelDespertador`): van arriba de las órdenes, con su propia lectura (la campana sólo trae los 50 últimos), y al escribir SI ENTIENDO se marcan leídos sólo los que enseñó. Vuelta atrás: promover `dpl_4ZRo47oYJ3MSu8ZJKgxr8PGjX1xH` (f5952d6, la app de la 215), o `git revert --no-edit 74ba27a` y subir. La base no cambió con ella. Candado 4274 de 4274 (129 nuevas), de a 2 con Parsec, 2529 s; una pasó a la segunda, cancelar/can-07 (la red de Windows: `ERR_NO_BUFFER_SPACE` al abrir, ni empezó; sola, 3 de 3); `revisar-produccion` 155 de 155, los dos dominios con `index-BYDWqo84.js`.
  v10.84.218 (17-dic 09:47:15, la base, junto con la 217b: `20261217154715` y `20261217154714`, por la API, con el OK escrito de Marcelo de las 09:42:08, «sí a las tres, ponlo en marcha primero sólo conmigo», y el ENTRA de Central; la función `telegram-avisos`, versión 1, a las 09:45:08). 🔑 **Telegram sin n8n** (ver «La base, lo que importa» y `docs/telegram.md`). Empezó sólo con Marcelo; la 220 lo abrió a todos. Vuelta atrás: `telegram_enabled_globally = false` lo apaga; la completa es `docs/migrations/v10.84.218_telegram_sin_n8n_vuelta_atras.sql`. Las dos, con su OK.
  v10.84.217 (16-dic 21:24:40, la base, `20261217032439`, con el OK escrito de Marcelo de las 21:23:39). 🔑 **PrintFlow avisa cuando el CTP llega a 300 m²** desde su último mantenimiento, a él y a Germán, una vez por ciclo (el de hoy no avisa: la visita de Scan Pro es en enero). Vuelta atrás: `docs/migrations/v10.84.217_aviso_a_los_300_m2_vuelta_atras.sql`, con su OK.
  v10.84.216 (16-dic, la base; la app es la de la 215. La migración, aplicada a las 11:19:06 por la API, `20261216171906`, con el OK escrito de Marcelo («sí, aplica la 216; fue limpieza de rutina», 11:18:01) y el ENTRA de Central; sus pruebas y comentarios: READY 11:45:27 `dpl_BtiTF41TwWvbfZGnpjB8xswmKQVt`, 93d545b). 🔑 **Cada exposición del CTP es una placa** (la «1a» de Marcelo, 15-dic; Almacén midió que la tabla cruda cuadra con el contador de ciclos de la máquina y el REC_LOG): `almacen.v_ctp_placas` da un renglón por cada renglón hecho de `ctp_placas` (8,810 de 8,810; antes, una fila por jid+tinta: 5,888), con las mismas 13 columnas, `security_invoker` y permisos. El medidor de Germán pasa a 1,385 placas (y 3 sin clasificar) y 484.3 m², «Mantenimiento vencido» (real: el 11-nov y el 15-dic fueron limpieza de rutina). `ctp.mjs` lo vigila (`ctp-db-placas-cada-exposicion`, `ctp-db-placas-columnas`) y ensaya con `--ensayar`. Vuelta atrás: `docs/migrations/v10.84.216_cada_exposicion_es_placa_vuelta_atras.sql` con su OK (ensayada ida y vuelta); regresar la pantalla a la 213 obliga a regresar también la 216. Candado 4145 de 4145, de a 4, 1456 s, a la primera y sin inestables; `revisar-produccion` 152 de 152. Y los datos **v10.84.216b** (16-dic 12:05:36, con su OK «sí, aplica GAS NOEL»; la app no cambia): GAS NOEL, las 12 facturas de los calendarios ligadas (11 en el plan de la OC-1307, F-248 a **P-0936**, la orden nueva de GAS DE LAGOS), P-0712 en 42,400 y P-0713 en 6,700 con 400 de merma, entregadas con la fecha de Salidas; P-0936 y P-0921 como venta de inventario; P-0921 en espera hasta el 3-ene (se folia el 4).
  v10.84.215 (16-dic, READY 10:45:51 `dpl_7JhUSZLbu65uLitSD7eqzBgZXbGp`, c696db8; Central, 16-dic, al pasar la «1a» de Marcelo). 🔑 **El medidor del CTP pide por páginas** (`todasLasFilas` en `CTPMaintenanceCounter`, la regla 11): las placas desde el mantenimiento y las fallas. Con `.limit(20000)` se quedaba en 1,000; con la 1a son 1,388 desde el 25-ago, y el medidor de antes decía «se acerca» en vez de «vencido». Una página que no llega dice «No se pudo cargar», sin cifras a medias, y «Reintentar» dice «Cargando». La simulada de la tanda `sesion` corta en 1,000 como PostgREST. Vuelta atrás: promover `dpl_6fdmm9RguFhouZsk9qyHQHcB4Kdu` (cff1fc3, la app de la 213), o `git revert --no-edit c696db8` y subir (ensayada en una copia aparte: deja todo lo que prueba el candado como f1dc419); con la 216 aplicada, se regresa también la 216. La base no cambió. Candado 4144 de 4144 (11 nuevas), de a 4, 1437 s, a la primera y sin inestables; `revisar-produccion` 152 de 152, los dos dominios con `index-9M3XyMeT.js`.
  v10.84.214 (15-dic, sólo la base; la app es la de la 213. Sus pruebas y documentos: READY 17:46:57 `dpl_6fdmm9RguFhouZsk9qyHQHcB4Kdu`, cff1fc3; candado 4133 de 4133 con ses-211 a la segunda —la red, revisada—; `revisar-produccion` 152 de 152). 🔑 **Al ligar, la factura toma el vendedor de su orden**: «Facturar por partes» (`assign_invoice_splits` con `p_allow_link`, la 214, aplicada a las 16:18:12, `20261215221813`) y «Folio de Alpha» (`assign_historic_folio`, la de Alpha que ya existía, la 214b, 16:21:36, `20261215222137`), cada una con su `_definiciones_vivas`; por la API, con el OK escrito de Marcelo («sí, aplica la 214 y arregla también Folio de Alpha») y el ENTRA de Central. Sólo a la que no trae vendedor propio, por `set_invoice_seller`; un error suyo sube (el ligado no se hace). Sin agente, o con uno que no es vendedor, liga sin vendedor. F-420 (P-0908) se ligó sin vendedor el 15-dic (la invariante 50): su vendedor lo pone CobranzaFlow. Tanda `vendedor-al-ligar` (10, contra la base, se deshace). Vuelta atrás: `docs/migrations/v10.84.214b_…_vuelta_atras.sql` y luego `v10.84.214_…_vuelta_atras.sql`, cada una con su OK (quitan el bloque exacto; lo ligado conserva su vendedor).
  v10.84.213 (15-dic, READY 16:45:45 `dpl_D9YE4WRgeVSz2fSv4EjdqrBfW1pV`, 9edda9d, con la 211 y la 212, que son sólo pruebas). 🔑 **La comprobación de la sesión tiene tope** (lo destapó ses-812): si otra pestaña de PrintFlow tiene tomado el candado de Auth del navegador (`lock:sb-…-auth-token`), a los 10 s la pantalla de entrar dice qué hacer y «Reintentar» recarga (antes, «⏳ Cargando...» sin salida); lo que conteste tarde, de un intento vencido, no cambia nada. Las pruebas, cuando la app no enseña la pantalla de entrar, dicen qué había (`queHabia`), y la app de la tanda `sesion` se compila una vez para sus 9 partes (la 212). La «cargando» de las pruebas era la red de Windows: un pedazo del JS de la app que no baja (`net::ERR_NO_BUFFER_SPACE`), lo dijo el diagnóstico en el candado de la 214 (ses-211); el tope es para otro caso, el candado de Auth tomado (ses-812). Vuelta atrás: promover `dpl_LtbMdh7ALT6K5VV1vQFNXmyAQBT7` (05c7ae4, la app de la 210), o `git revert --no-edit 5265d94`, luego `git checkout 47f5041 -- tests/LEEME.md` con su commit, y subir (ensayada en una copia aparte, sin conflictos: deja todo lo que prueba el candado como 47f5041). La base no cambió con ella. Candado 4123 de 4123 (9 nuevas), de a 2, 2489 s, a la primera y sin inestables (el de las 14:36 frenó por folio/inv-140: `ERR_NO_BUFFER_SPACE` en un recurso del banco, sola 3 de 3); `revisar-produccion` 152 de 152, los dos dominios con `index-CgQO17pK.js`, el del candado.)
  v10.84.210 (15-dic, READY 12:55:10 `dpl_LtbMdh7ALT6K5VV1vQFNXmyAQBT7`, 05c7ae4; lo destapó el candado de la 209 y Central pidió la 210 completa). 🔑 **El foco después de «Pasar a Salidas»** (`preguntaJalar`, «En la planta» de Karla): se decide cuando la pregunta ya se fue (se va en el mismo render que el renglón), no en el primer cuadro, y con el último renglón pasado va al aviso de la lista vacía (`data-en-la-planta`); antes, a veces se perdía al `<body>`. pla-19 era de la prueba: la endurece la v10.84.211. Vuelta atrás: promover `dpl_DvrvrTSDRzE4VGrX3rWxCySC5ga6` (13f34fe, la app de la 209), o `git revert --no-edit 2018429`, luego `git checkout 13f34fe -- tests/LEEME.md` con su commit, y subir (ensayada en una copia aparte, sin conflictos: deja todo lo que prueba el candado como 13f34fe). La base no cambió. Candado 4114 de 4114 (6 nuevas), de a 2 con Parsec, 2516 s; una pasó a la segunda, sesion-2/ses-189 («al abrir no salió la pantalla de entrar»): la carga del candado, sola 4 de 4; es la tercera de la tanda sesion en dos días (ver la 211); `revisar-produccion` 152 de 152.)
  v10.84.209 (15-dic, READY 11:47:04 `dpl_DvrvrTSDRzE4VGrX3rWxCySC5ga6`, 13f34fe; Marcelo, 15-dic 09:44, por CobranzaFlow y con el aviso a Central: P-0908 de BRANDING con F-386 y F-420). 🔑 **Las facturas sin orden que JUNTAS dan el total se dicen y se ligan de un clic** («F-386 y F-420 suman $6,264.00, el total de esta orden» y «Ligar F-386 y F-420»): en «Asignar folio y entregar», su pregunta de «Continuar», el folio anticipado y la pregunta de App al confirmarlo. 🔑 **«Facturar por partes» llega llena** (`ligarDe`, por `handleAction(id,"split_invoice",{ligar})`): una parte por factura con lo de SU factura y las piezas en proporción; con una sola, lo demás en el resto. Una parte ligada lleva lo de su factura (la ventana lee `list_linkable_invoices_for_order`) y, si no, frena antes de crear con la cifra; el botón dice «Ligar F-…». La cuenta vive en `src/lib/ligarPorPartes.js` (tanda `ligar-partes`; el redondeo del CFDI, a lo más un centavo por factura, el de v10.84.66). Vuelta atrás: promover `dpl_9ETxoFfagAEkGTMwxWLLeCV34nz7` (37f12bd, la app de la 208) desde la lista de despliegues de Vercel, o `git revert --no-edit 37ecb3d cbf6bf4 09b21ef`, luego `git checkout 37f12bd -- tests/LEEME.md` con su commit, y subir (ensayada en una copia aparte, sin conflictos: deja todo lo que prueba el candado como 37f12bd; sólo cambian los documentos). La base no cambió. Candado 4108 de 4108 (75 nuevas), de a 2 con Parsec, 2502 s; una pasó a la segunda, planta/pla-18 (el teclado en «En la planta»): era la app, una carrera del foco al pasar a Salidas que viene desde la 116 (el cuadro que decide el foco llegaba antes que el render que quita el renglón); se arregló en la v10.84.210, que sube junto con estos documentos; `revisar-produccion` 152 de 152.)
  v10.84.208 (14-dic, READY 13:07:35 `dpl_45T54FhJfM97j9Pwm8AmqxRPF5CM`, 6b81932; Central lo pasó con el sí de Marcelo. Hay tres cambios. «No es de esta orden» va en la letra de la app: la letra va también en `<body>` (`index.html`), porque lo que sale a `<body>` salía en Times. Con el porqué escrito, un Esc o un clic afuera preguntan antes de salir, y soltar afuera al escoger lo escrito ya no la cierra. Y las teclas de esa ventana ya no las toma el detalle de atrás: el Tab se le iba y Ctrl+Enter apretaba su botón principal. Con eso, el `onKeyDown` del detalle y `atraparTab` dejan pasar lo que no viene de adentro. Vuelta atrás: promover `dpl_BfjdshoHK72maauwA8h2tqTvuXfW` (f126a81, la app de la 207), o `git revert --no-edit 6d40643 e1ed2e7` y subir (ensayada en una copia aparte: deja todo lo que prueba el candado como f126a81; sólo cambian los documentos). El primer candado frenó por folio/inv-82: `ERR_NO_BUFFER_SPACE` en su consola, y sola pasó 3 de 3. El segundo pasó 4033 de 4033 (17 nuevas), de a 2 con Parsec, en 2456 s; `revisar-produccion` 152 de 152.)
  v10.84.207 (14-dic, READY 06:46:35 `dpl_JctfYvW1qZLqY6TduMgfvTanxG88`, 527b06a; la ronda de cierre de `/impeccable critique` de la noche, con la calificación propia: /autoriza/ 34/40 (cerrada por el tope de tres pasadas), /foto/ 33, las piezas de la app 32 y la evidencia de la 203 32, sin P1 ni P2. El punto final, una vez: `conPunto` (junto a `fDT`) cierra las frases que acaban con una hora o con el porqué de la base (`motivoDeLaBase`): el enlace apagado y «Agregar evidencia» decían «03:37 a.m..», y once frases de cancelar, ligar, el folio y la forma de la orden, «no se desliga..»; ses-748 lee el código para que nadie vuelva a pegar el punto. El primer candado frenó por el banco de «partes», que copia a mano un rango que ya usa `conPunto` (527b06a; se generaron los 34 bancos antes del segundo). Vuelta atrás: promover `dpl_DQ1KhxHVuAqW6aur1MsrS2puVegv` (la 206), o `git revert --no-edit 527b06a c9b5f9e 8706a77` y subir. Segundo candado 4016 de 4016 (8 nuevas), de a 2 con Parsec, en 2460 s; dos pasaron a la segunda por la red de Windows y se revisaron (tab-130 y tab-93: un recurso del banco del tablero no cargó con net::ERR_NO_BUFFER_SPACE; solas, 3 de 3 cada una); ningún Tcpip 4231/4266; `revisar-produccion` 152 de 152.)
  v10.84.206 (14-dic, READY 04:31:28 `dpl_DQ1KhxHVuAqW6aur1MsrS2puVegv`, db3a5cd; la segunda pasada de `/impeccable critique` de la noche, con la calificación propia: /autoriza/ 31/40 al empezar y las piezas de la app del enlace 28/40. «Ver en grande» llena lo alto con una prueba horizontal, las decisiones son un grupo de radio, «Ver la prueba» en el renglón de la ayuda; en la app, mandar el enlace es lo lleno, sólo «N de 5 fotos» en aria-live y «Apagar el enlace» pregunta. Toca `src/App.jsx` (MandarEnlaceVentana, CelularParaFotos, EnlaceDelCliente) y `public/publico/`. Vuelta atrás: promover `dpl_6GWZPEGeK7fNEUDkesATc95LymQ4` (la 205), o `git revert --no-edit 9ffaeb1 134135f` y subir. Candado 4008 de 4008 (11 nuevas) a la primera y sin inestables, de a 2 con Parsec, 2449 s; `revisar-produccion` 152 de 152, los dos dominios con `index-D5xYHruL.js`.)
  v10.84.205 (14-dic, READY 03:16:11 `dpl_6GWZPEGeK7fNEUDkesATc95LymQ4`, e28a35c; la primera pasada de `/impeccable critique` de la noche sobre las páginas públicas, con la calificación propia (28/40 la del cliente, 30/40 la de las fotos): «Ver la prueba» junto a la lista, el botón con faltantes legible, la constancia y «no se puede» con la marca y el folio, íconos dibujados, el «listo» de las fotos. Sólo `public/publico/` y pruebas. Vuelta atrás: promover `dpl_52Lz3WmnJJ1yHq95WiRDGe4PdWvG` (la 204b). Candado 3997 de 3997 (22 nuevas), de a 2 con Parsec, 2459 s, con tres inestables revisadas en la 206; `revisar-produccion` 152 de 152. La segunda pasada es la 206; el detalle de las dos, en el CHANGELOG.)
  v10.84.204b (14-dic, READY 02:00:31 `dpl_52Lz3WmnJJ1yHq95WiRDGe4PdWvG`, fd5a5d2; los dos dominios sirven `index-DXkwt_Jc.js`, el de la compilación del candado). La pastilla «desde ayer» de una máquina en mantenimiento ya pasa AA (`LiveTimer` con `desde`, `tintaAA(C.wnInk,7)`; tab-161 la prueba a cualquier hora), el recorrido sabe que «Indicadores del mes» le contesta 403 a la cuenta visor y ses-14 dice el estado de la página. Vuelta atrás: promover `dpl_Gn1j9t6qAsQMqpniS6Yy5U8eU3Tg` (9246fd7, la app de la 204; deja de ser de un clic con el despliegue de los docs que anotaron este renglón) o `git revert --no-edit fd5a5d2 8a540e2` y subir (ensayada en una copia aparte: sin conflictos, deja lo que prueba el candado como 9246fd7 salvo el ajuste del recorrido, que se queda). La base no cambió. Candado 3975 de 3975 (1 nueva), de a 2 con Parsec, 2449 s, a la primera y sin inestables, ningún Tcpip 4231/4266. El de las 00:06 frenó por tab-153 (lo que destapó la hora) con dos inestables revisadas: pl-21, la red de Windows (NO_EMPEZO), y ses-14, la carga al arrancar (sola, 6 de 6). Revisado en producción sin escribir: `npm run revisar-produccion` 152 de 152 en los dos dominios.
  v10.84.204 (13-dic, READY 23:52:31 `dpl_Gn1j9t6qAsQMqpniS6Yy5U8eU3Tg`, 9246fd7: las páginas y la función en be0f540, la app en c4f0d05, el arreglo de la función en 53f0f65, las pruebas en 8f12f1d, fd82a73 y a46fef4, la base en f4bfa61 y los docs en 9246fd7; después, el recorrido (bfabf68) y estos docs. La base `v10_84_204_enlace_y_codigo`, aplicada a las 22:54:08 por la API con el OK escrito de Marcelo de las 22:49:51 y el YA de Central, versión `20261214045408`. La función `evidencia-publica`, versión 2 a las 23:00:48 (la 1, de las 22:55:27, tenía el 413 que no se entregaba), con `verify_jwt` apagado. Vuelta atrás: la pantalla promoviendo `dpl_ARVX92wMGirugw44fqCduY4f8y3r` (185a02e, la app de la 203; con el despliegue del commit de docs que anotó este renglón ya no es de un clic: «Redeploy» de ese despliegue), o `git revert --no-edit bfabf68 a46fef4 53f0f65 c4f0d05 fd82a73 be0f540 8f12f1d` (ensayada en una copia aparte el 14-dic: se detiene en be0f540 porque los docs tocaron después dos de sus archivos; `git add docs/autorizacion-por-enlace.md && git rm public/publico/privacidad.html && git revert --continue`, y luego `git checkout 185a02e -- tests/LEEME.md` con su commit: deja todo lo que prueba el candado como 185a02e, la 203) y subir. La app de la 203 funciona con la base de la 204: no lee lo nuevo, y `evidencia_agregar` le acepta sus tres orígenes. La base, aparte y sólo si hace falta: `docs/migrations/v10.84.204_enlace_y_codigo_vuelta_atras.sql` (lo guardado se queda). La función: sin las páginas nadie la llama. Candado 3974 de 3974 (157 nuevas), de a 2 con Parsec, 2447 s, a la primera y sin inestables; ningún Tcpip 4231/4266 durante la corrida (Central lo pidió vigilar). Revisado en producción sin escribir: `npm run revisar-produccion` 152 de 152 en los dos dominios (la parte 7: las páginas públicas sin la contraseña, sin caché ni Referer, y la función, también con lo que pesa de más), y el recorrido de los 8 roles contra eosin: 112 pasos, nada truena, después de que el recorrido supiera que «Indicadores del mes» le contesta 403 a la cuenta visor (bfabf68; la pantalla lo dice en palabras, regla 12). 🔑 **El cliente autoriza su prueba desde el celular y Pre-prensa manda las fotos con el suyo** (ISO 9001 8.2.3 y 8.6; la parte 2 de la evidencia; `docs/autorizacion-por-enlace.md`): «Mandar enlace al cliente» en el detalle (Pre-prensa, Secretaría, Dirección y el vendedor con lo suyo); la página `/autoriza/` sin contraseña (la estructura C, «primero la decisión»); la decisión NO mueve la orden («📝» en la bitácora, «por registrar» en la ficha y la ventana de registrar que viene llena, con la firma como evidencia); y «Con el celular» (un código de 10 minutos con su QR y hasta 5 fotos que llegan solas). Lo que deja el cliente se guarda cinco años; borrar después la imagen de la firma, la IP y el navegador es un trabajo programado para dic-2031, con su propio OK.
  v10.84.203 (13-dic, READY 19:30:13 `dpl_J3tFYxFG2rEYF5bTkcXiUomTnC5i`; la pantalla, 9d025b1, con las pruebas 9ca1f01, 460fd8c y a096f39 y los docs 8e7c2de; la base `v10_84_203_evidencia_de_autorizacion` aplicada a las 18:27:28 por la API con el OK escrito de Marcelo de las 18:25:36, versión `20261214002728`. Vuelta atrás: la pantalla promoviendo `dpl_CZFxQNQ5y15fJ4RLyrEvvWLs2wfr` (a52db59, el código de la 201; con el commit de docs que anotó este renglón ya no es de un clic: «Redeploy» de ese despliegue en Vercel), o `git revert --no-edit 8e7c2de a096f39 460fd8c 9d025b1 611f567 9ca1f01` y subir (ensayada en una copia aparte, sin conflictos: deja todo como a52db59; con el commit de docs encima se detiene en `CHANGELOG.md` y este CLAUDE.md: `git checkout --ours` y `git revert --continue`). La pantalla de la 201 funciona con la base de la 203 (no lee lo nuevo; «Indicadores del mes» pinta por llaves conocidas). La base, aparte y sólo si hace falta: `docs/migrations/v10.84.203_evidencia_de_autorizacion_vuelta_atras.sql` quita las funciones y regresa `indicadores_calcular`; **la evidencia se queda** (la tabla, sus renglones y el depósito). Candado 3817 de 3817 (55 nuevas), de a 2 con Parsec conectado (Marcelo: «Sigue así, debo usarlo para ver cuando termines»), 2438 s, a la primera y sin inestables. Revisado en producción sin escribir: `npm run revisar-produccion` 72 de 72 en los dos dominios, y el recorrido de los 8 roles contra eosin (la cuenta visor, las escrituras cortadas): 112 pasos en 212 s, nada truena, y ya pasa por «No conformidades», «Indicadores del mes» y «Evidencias». Salieron como «ESCRIBE al abrir» tres RPC que van por POST y que el recorrido corta, y ninguna escribió: `evidencias_que_faltan` e `indicadores_del_mes_en_curso` sólo leen (STABLE, medido el 13-dic) y `nc_detectar` escribe a propósito (VOLATILE: detecta las no conformidades al abrir su lista, desde la 194). El ajuste del recorrido (las dos a LECTURAS y nc_detectar a las escrituras conocidas) va con la parte 2). 🔑 **La evidencia de cada autorización del cliente** (ISO 9001 8.2.3 y 8.6; Marcelo, 13-dic): al registrar la autorización («Directo a CTP», «Sin CTP, Lista» y ahora también «Cliente Aprobó») se pone la foto de la prueba firmada, el PDF o la captura del correo o del WhatsApp («Tomar foto», «Subir archivo» o Ctrl+V; la foto se achica a 2000 px, el PDF va tal cual hasta 10 MB), o «La subo después» y la orden queda «Falta la evidencia» (su detalle y «Evidencias»; desde el 14-dic). Su depósito, `evidencias-autorizacion` (ver «Storage»). «Firmó la prueba en papel» (quién firmó y quién la llevó); «Enviar Prueba al Cliente» pregunta con quién va y también es de Pre-prensa; «Teléfono» ya no se ofrece. El doble clic al registrar tiene cuatro candados y ninguno sobra (el de la ventana, `escudoDeClics`, el botón apagado y la etapa que App vuelve a mirar). La parte 2 (el enlace del cliente y el código para la foto) está decidida y espera: la memoria `printflow-203-evidencia-13dic`.
  v10.84.201 (9-dic, READY 20:11:00 `dpl_DTXtoNXfQk9sB9eFih8XMyA9RfMu`, 3aa0a68, 30338e6 y f2b283b; vuelta atrás: promover `dpl_32CrfVnGdowMyRL6xnH8dJavEeSE` (dabdfba, el código de la 200) desde la lista de despliegues de Vercel (ya no es de un clic: con el despliegue del commit de docs que anotó este renglón, el de un clic es el de la 201, la misma app), o `git revert --no-edit 30338e6 3aa0a68` y subir (ensayada en una copia aparte: deja `src`, `scripts`, `tests`, `.githooks`, `docs/migrations` y este CLAUDE.md como dabdfba; regresa el hueco del candado y se van las copias legibles de la base). La 200 funciona con la base de hoy (no lee `public.machines`); la base no regresa con la pantalla: cada cambio tiene su `docs/migrations/v10.84.201_*_vuelta_atras.sql`. Candado 3764 de 3764 (12 nuevas), de a 4, 1514 s, con una inestable de la red de Windows revisada (tie-170: `ERR_NO_BUFFER_SPACE` en el mismo segundo de un 4231 de Tcpip, sin Parsec ni Steam; sola, 3 de 3). Revisado en producción sin escribir: `npm run revisar-produccion` 72 de 72 en los dos dominios, que sirven `index-DQ5A6CwS.js`, el del candado; y el recorrido de los 8 roles en eosin: nada truena, y el tablero ya enseña la Foil entre las libres y no la Horizon). 🔑 **La Foil Vektor de alta y la Horizon inactiva como BQ-460** (Marcelo, 4-dic: «4 Si porfavor»; Gerardo, 1-dic: «No, piezas, no se usa»): `MACHINES` y `public.machines` dicen lo mismo (tanda `maquinas`; la DocuColor 252, en `POR_DECIDIR` hasta que Marcelo diga). La base, por la API con el OK de Marcelo para cada operación: la Foil el 7-dic; el 9-dic las 15 no conformidades del 7-dic (3 «no era» y 12 «falta ver», con la acción DIR-F-09), la NC-0018 cerrada sin acción correctiva y la Horizon. Noviembre NO se volvió a guardar. El candado cuenta `docs/migrations` y `.githooks` como código.
  v10.84.200 (3-dic, READY 22:24:28 `dpl_58Jq7MtFkHE1vaoz7iVujjnCKNo6`, d45a205 y eb2e787; vuelta atrás: promover `dpl_5pKNZEJQoiMDrA6TbB86uiazjJKK` (472c54a, la 199 sin `vercel.json`; deja de ser de un clic con el despliegue del commit de docs que anotó este renglón) o `git revert --no-edit d45a205` (ensayada en una copia aparte: deja el código como 472c54a); la base no cambió. Candado 3752 de 3752 (9 nuevas), de a 4, 1424 s, sin inestables, en la segunda subida: la primera también pasó 3752 de 3752, con dos inestables de la red (revisadas), y GitHub la rechazó con un error suyo («fatal error in commit_refs_rules»). Revisado en producción sin escribir: `npm run revisar-produccion` 72 de 72 en los dos dominios, y el recorrido de los 8 roles en eosin: nada truena). 🔑 **Los encabezados de seguridad de Central y Personal** (Marcelo, 3-dic: «sí, agrega los encabezados de seguridad»): `vercel.json` sólo con ellos; ningún marco con dirección (las hojas impresas van en blanco); las pruebas corren con ellos; el candado ya no deja `vercel.json`, `middleware.js` ni `public/` sin commit.
  v10.84.199 (3-dic, la pantalla 19:22:53, READY `dpl_BHZbXBhQe5WAmipQF8iqKE7K1Km6`, 428a6f5; la base `v10_84_199_entrega_tarde_primera_llegada` a las 18:11:17 por la API, versión `20261204001117`, con el OK de Marcelo de las 18:09:33; vuelta atrás, cada una por su lado (no dependen una de otra): la pantalla promoviendo `dpl_9nVaWAGTpfRxUzW6Xv6s8PZeDEMP` (c74884d, la 198; deja de ser de un clic con el despliegue del commit de docs que anotó este renglón) o con `git revert --no-edit 7042e1b` (ensayada en una copia aparte: deja `src` como c74884d); la base con `docs/migrations/v10.84.199_entrega_tarde_primera_llegada_vuelta_atras.sql` (la función de la 195b, letra por letra). Candado 3743 de 3743 (21 nuevas), de a 4, 1013 s, al segundo intento y sin inestables: el primero frenó porque el banco del detalle (`gen-detalle.mjs`, que copia a mano) no traía `ETAPAS_A_TIEMPO` (428a6f5). Revisado en producción sin escribir: los dos dominios sirven el mismo index y los mismos 6 archivos, y el JS es el que compiló el candado, byte a byte; el recorrido de los 8 roles en eosin: nada truena). 🔑 **«A tiempo» es la PRIMERA vez que llegó a Empaque o a Salidas (la maquila completa, a «Recibida de maquila»)** (Marcelo, 3-dic, «La primera»): una sola regla en la app (`ETAPAS_A_TIEMPO`, `listaEn`, `listaATiempo`, `entregadaATiempo`; el día llega a las 23:59:59.999 porque la base compara por fecha), en el detector de «No conformidades» (`nc_detectar`) y en el indicador del 9.1.3 (`indicadores_calcular`). `ETAPAS_LISTA` se queda para lo que espera foliarse. NC-0003 y NC-0007 quedaron «no era» y noviembre se volvió a guardar (11 abiertas, 2 no eran).
  v10.84.198 (2-dic, la pantalla 21:55:58, READY `dpl_8XPz6J6M4Q5z5sSHihqXV2ZrXWi2`, a8719f9; la base `v10_84_198_metas_del_6_2` a las 22:01:38 por la API, versión `20261203040139`, con el OK de Marcelo de las 21:13:19; vuelta atrás: la base con `docs/migrations/v10.84.198_metas_del_6_2_vuelta_atras.sql`; la pantalla promoviendo `dpl_DQFmJLhvqpocuSYCZCQyQMg1Y7R4` (ba1f140, la 197) o con `git revert --no-edit 301dbf2 a949b63` (ensayada). La pantalla de la 198 lee las dos formas; la de la 197 con la base nueva diría «Sin entregas con fecha». Candado 3724 de 3724 (16 nuevas), de a 4, 1011 s, con dos inestables de la red de Windows revisadas (det-118 y aud-12). Revisado en producción sin escribir, en los dos dominios, con el recorrido de los 8 roles; Indicadores, por SQL). 🔑 **«Indicadores del mes» con las metas del 6.2 y la entrega del 9.1.3** (Marcelo, 2-dic, para la auditoría del jueves 10-dic):
  - `metas_calidad` trae las 5 del 6.2, y `fuente` dice lo que se mide fuera de PrintFlow (la encuesta, la capacitación).
  - La entrega cuenta las órdenes que VENCEN en el mes. Es a tiempo la que llegó por primera vez a Empaque o Salidas (la maquila, a «Recibida de maquila») a más tardar su fecha, en hora de México. Octubre da 31 de 40 y noviembre 44 de 59.
  - Quejas atendidas: en 10 días hábiles, atendida al anotar qué se hizo.
  - Los renglones de la pantalla salen de las metas guardadas con cada mes (`MEDIDORES`). Lo demás va como «Datos del mes, sin meta».
  v10.84.197 (29-nov, 22:25, READY `dpl_BvyPw5mBpj9cFJ4VcLuBiLVSwb5A`, dcfa900; vuelta atrás: primero la pantalla, promover `dpl_AQtoBJKNATriqf4t9pzN9vrsaodG` (a4d6f77, la app de la 196; deja de ser de un clic con el despliegue del commit de docs que anotó este renglón) o `git checkout a4d6f77 -- src scripts && git rm -q src/lib/contrasenaNueva.js scripts/probar-contrasena-nueva.mjs`, commit y subir (ensayada en una copia aparte: deja `src` y `scripts` como a4d6f77 y `tests` como la 197); después la base, `docs/una-sola-cuenta/contrasena_al_entrar_vuelta_atras.sql`; la base es `public.quitar_marca_de_temporal()` (`20261130025506`, 29-nov 20:55, por la API con el OK de Marcelo); candado 3708 de 3708 (65 nuevas), de a 4, 1421 s, al segundo intento y sin inestables: el primero frenó porque `<PonLaTuya>` iba entre `<link href={FNT}>` y el estilo global, que los bancos de `orden`, `orden-2` y `plano` copian buscando el `<style>` justo debajo; revisado en producción sin escribir, los dos dominios: los archivos son la compilación del candado y el recorrido de sesión de A a E). 🔑 **«Pon tu contraseña nueva»**: con la marca de la contraseña temporal (`app_metadata.contrasena_temporal`, la pone `docs/una-sola-cuenta/poner_temporal.mjs`), antes de todo la app pide escoger la suya, en un portal encima de la app (`PonLaTuya`); la lógica es `src/lib/contrasenaNueva.js`, el mismo archivo en las cinco apps (su prueba compara la huella), y los casos, `tests/romper/contrasena-casos.mjs` (tanda `sesion-6`). Una sola cuenta y una sola contraseña para las cinco: al cambiarla, Auth cierra las otras sesiones de la cuenta.
  v10.84.196 (27-nov, 20:54, READY `dpl_8Be4u6EJJ5z8LZLfQV436ZwYBgum`, e442ec2; vuelta atrás: promover `dpl_Fo64T7Sff7HRXFEFUPmxfsLqu66i` (8050090, el código de la 195; deja de ser de un clic con el despliegue del commit de docs que anotó este renglón) o `git revert --no-edit 65b063f b042396 523bcc2 06408bb` y subir (ensayada en una copia aparte: deja `src` y `scripts` como 8050090 y conserva el arreglo de pruebas e442ec2); la base es el paso 4 de una sola cuenta (`20261128015630`, 27-nov 19:56, por la API con el OK de Marcelo; su vuelta atrás, en `docs/una-sola-cuenta/`); candado 3643 de 3643 (16 nuevas), de a 4, 1410 s, al segundo intento y sin inestables: el primero frenó por tres pruebas de la base que simulaban a «admin» con el id de su cuenta vieja (e442ec2) y por un `ERR_NO_BUFFER_SPACE`; revisado en producción sin escribir, los dos dominios: el recorrido de sesión de A a E y «gerardo» con contraseña mala). 🔑 **Una sola cuenta, pasos 4 y 5** (Marcelo los adelantó del domingo 29 al viernes 27-nov):
  - la pantalla de entrar dice «Correo», y el nombre a secas que Auth rechaza dice cómo se entra: «Ahora se entra con tu correo completo: gerardo@sygma.mx» (`secretaria` → lupita@, `admin` → marcelo@);
  - la cuenta de antes, ya ligada, lee `avisoCuentaDeAntes`;
  - desde las 19:57 Arturo, Gerardo, Germán y Noemí son `nombre@sygma.mx` (la misma cuenta) y «admin» es marcelo@sygma.mx;
  - Karla, Genaro, Dulce y Lupita: **ligados el 30-nov a las 00:59**, con la contraseña temporal (la traen, con su marca, las 9 cuentas de la gente desde las 00:58; Víctor y Manuel no; `docs/una-sola-cuenta/LEEME.md`, «Cómo va»). Sus cuentas viejas, sin perfil, esperan su `apagar_vieja`.
  - 🔑 **Las tandas que corren contra la base buscan a la persona por su usuario** (`permisos`, `archivos`), nunca por un id escrito: con una cuenta ya ligada, una prueba que espera 42501 pasaría sin probar nada.
  - ✅ **Arreglado el 29-nov (CobranzaFlow v3.7.1061, la base a las 11:58, `20261129175841`):** `public._precio_al_final_quien` le decía «printflow» a una cuenta que está en las dos tablas, y `corregir_precio_orden` le rechazaba los renglones de Conceptos de CobranzaFlow. Ahora, con renglones (sólo los manda CobranzaFlow), cuenta la cuenta de CobranzaFlow. PrintFlow no cambia, y lo de la base ya no frena el `ligar` de Karla.
  v10.84.195 (27-nov, 13:00, READY `dpl_EnA9mtYHp8GRvKi2M6xecYJrpy58`, 3c0c58f; vuelta atrás: promover `dpl_9v48cqs5YiEvzCdbvtjq3sZdsxaz` (56cba5d, la 194) o `git revert --no-edit 2287250 5943e38 0b8400e 61297bf` y subir (ensayada en una copia aparte: deja `src`, `scripts` y `tests` como 56cba5d, salvo `tests/LEEME.md`); la base no cambió con ella; candado 3627 de 3627 (25 nuevas), de a 4, 1411 s, a la primera y sin inestables ni regresiones; revisado en producción sin escribir, los dos dominios). 🔑 **«Indicadores del mes»** (ISO 9001 6.2, 9.1.3 y 9.3; sólo Dirección, `IndicadoresDelMesVista`): cada mes guardado contra las metas guardadas con él (no las de hoy), el mes en curso «hasta hoy» y la revisión de Dirección (la base sella quién y cuándo; lo medido no cambia). Sin lectura no dice nada falso; un mes sin una cifra dice «Sin dato»; el mes que el trabajo de la noche no guardó se dice (`mesesQueFaltan`, en hora de México); salir con la revisión escrita pregunta (`FORMA_ABIERTA`). Con esto quedan las tres partes de la evidencia ISO del 27-nov (193, 194 y 195).
  v10.84.194 (27-nov, 12:12, READY `dpl_7DGWa8c8MWekFFjiq3uCRr1RhH96`, e3b7f7b; vuelta atrás: promover `dpl_B3vNuNf3QxM1fLz8vhe9stELDRjL` (e5fd197, la 193) o `git revert` de 0fdb4f6 y 053b2e6; candado 3602 de 3602 (36 nuevas), de a 4, 1414 s, con una inestable de la PC revisada (det-98, 4231); revisado en producción sin escribir, los dos dominios). 🔑 **«No conformidades»** (ISO 9001 8.7 y 10.2; menú para los de PrintFlow, `NoConformidadesVista`): la lista, atenderla (¿es no conformidad?, causa, qué se hizo, ¿funcionó?; guarda sólo lo que cambió y no pisa a otro con `cambiada_en`) y anotar una queja de WhatsApp. 🔑 **La base, por la API de administración con el OK escrito de Marcelo para cada una** (el conector contesta `declined` al DDL): `v10_84_194_no_conformidades` (`public.no_conformidades`, folio NC sin huecos con contador, historial por disparador; `nc_detectar()` cada noche 00:15 y al abrir la lista: devoluciones, regresos y entregas tarde desde el 1-nov), `v10_84_195_indicadores_del_mes` (`metas_calidad`, `indicadores_mes`, el mes cerrado se guarda solo cada noche 00:20: el primero, el 1-dic) y `v10_84_195b_permisos_de_mas`. 🔥 **Supabase le da EXECUTE a `authenticated` en toda función nueva aunque se revoque de public y anon**: revisar con `has_function_privilege('authenticated', …)`; `tests/romper/permisos.mjs` amarra las de la ISO.
  v10.84.193 (27-nov, 09:41, READY `dpl_HFvb694gw4ygj8VXQ1QqcTweCuBi`, commits `343a228`, `8d1dfe4`, `dad924a`, `2d0bd85` y `0668025`; vuelta atrás: `git revert --no-edit 0668025 2d0bd85 dad924a 8d1dfe4 343a228` y subir (ensayada en un worktree: deja `src`, `scripts` y `tests` como 048c42b, el código de la 192), o promover `dpl_Ajm374a5oStxxaaS3iiPUiGpsAzw` (el código de la 192); la base no cambió; candado 3544 de 3544 (43 nuevas), de a 4, 1399 s, a la primera y sin inestables; revisado en producción sin escribir: los dos dominios sirven el mismo JS con lo nuevo, y el recorrido de los 8 roles: nada truena). 🔑 **Salir de Diseño pregunta cómo autorizó el cliente** (ISO 9001, Marcelo 27-nov; la evidencia 1 de 3: de ~603 salidas de Diseño desde junio, 8 tenían registro): «Directo a CTP» y «Sin CTP, Lista» abren `ComoAutorizoVentana` (acción `salir_de_diseno`; `advance` de Diseño a CTP o a Lista también la abre): aprobó la prueba o autorizó sin verla (quién del cliente y por dónde) o reimpresión sin cambios de P-… (las del mismo cliente; o el número). El renglón «✅ …» de la bitácora y `proof_approved`, en el mismo UPDATE que la etapa (como la 189). Se fue el botón suelto «Cliente autorizó sin prueba». 🔑 `autorizacionDelCliente` y sus constantes van en UN renglón cada una: el banco del detalle las copia renglón por renglón. Siguen «No conformidades» (tabla nueva, con su OK) y el reporte mensual de indicadores (metas de Marcelo: entrega a tiempo 85%).
  v10.84.192 (26-nov, 14:18, READY `dpl_95TA4dZvVLdShuAAHfo9SBEJgqeD`, commits `0f2e892`, `9732322` y `3b288fe`; vuelta atrás: `git revert --no-edit 9732322 0f2e892` y subir (ensayada en un worktree: deja `src`, `scripts` y `tests` como efbdb77, el código de la 191, salvo `tests/LEEME.md`), o promover `dpl_7GycwaJSVZKQ7HFCE2BffBB9Uhqm` (el código de la 191); la base no cambió; candado 3509 de 3509 (50 nuevas), de a 4, 985 s, a la primera y sin inestables; revisado en producción sin escribir, en los dos dominios, y el recorrido de los 8 roles: nada truena). 🔑 **La fecha estándar, segunda vuelta** (Marcelo, 26-nov, con lo medido en 620 órdenes; su crítica, 26/40): +3 a libros, libretas y calendarios; 🔑 **el 5.º producto de una OC recorre la estándar de los cuatro anteriores** (`queSeRecorre` en `create`: sólo las que siguen en su estándar y no han entrado a máquina, con un UPDATE condicionado a la que se leyó y su renglón en la bitácora); nada más por tiraje ni por acabados (8% → 6% tarde). La forma dice la fecha en palabras y el festivo que no cuenta, deja la estándar a la vista («Usar la estándar», al editar calculada en el clic) y la fecha más corta que la estándar avisa con lo medido y ofrece «Marcar urgente». Volver a medir: `node scripts/medir-fecha-estandar.mjs` (sólo lee).
  v10.84.191 (7-nov, ~02:56, READY `dpl_UJ2KkdqWabw9v9Zrz5172E4KCZBb`, commits `7000b65` y `d487f2c`; vuelta atrás: `git revert --no-edit 7000b65` y subir (ensayada en un worktree: deja `src`, `scripts` y `tests` como 7a4fa92, el código de la 190), o promover `dpl_B2ficfXrJSCjZeaagfR648cBPn1x` (el código de la 190); la base no cambió; candado 3459 de 3459 (33 nuevas), de a 4, 983 s, a la primera y sin inestables; revisado en producción sin escribir, en los dos dominios y contra Auth de verdad). 🔑 **Se entra con el usuario de siempre o con el correo completo** (una sola cuenta, paso 3; `correoDeEntrada`): con `@` es el correo; sin ella, `nombre@padillahnos.local` hasta el cambio de cuentas del **domingo 29-nov** (`docs/una-sola-cuenta/LEEME.md`, sin aplicar). Quien entra con su correo y no tiene renglón lee `AVISO_SIN_LIGAR`.
  v10.84.190 (7-nov, ~02:35, READY `dpl_B2ficfXrJSCjZeaagfR648cBPn1x`, commits `3a49fb3` a `7a4fa92`; vuelta atrás: `git revert --no-edit 34abbab 3a49fb3` y subir (ensayada en un worktree: deja `src`, `scripts` y `tests` como 7eed755, el código de la 189), o promover `dpl_3Qq5W8R8oCJTtT9Ws7tRPajLGjFE` (el código de la 189); la base, `get_my_session`, aplicada a las 02:15:37 con el OK de Marcelo, se puede quedar: su vuelta atrás, en el CHANGELOG; candado 3426 de 3426 (17 nuevas), de a 4, 981 s, a la primera y sin inestables; revisado en producción sin escribir, en los dos dominios, y el recorrido de 8 roles: nada truena). 🔑 **El perfil por la cuenta, no por el nombre** (una sola cuenta, paso 2; `docs/una-sola-cuenta/LEEME.md`): `db.login` y `restaurarSesion` piden `get_my_session` (`auth.uid()`). `get_user_session` se queda hasta el cambio de cuentas.
  v10.84.189 (6-nov, ~21:23, READY `dpl_5aXTZpZPTY8gEd7u8RMJkL9EwiCK`, commits `4a9e8b2` a `9d0c460`; vuelta atrás: `git revert --no-edit 9d0c460 f8c32ef d6b88c3 8730bf2 cdf2f4e 4a9e8b2` (con el commit de docs encima se detiene en `CHANGELOG.md`: `git checkout --ours CHANGELOG.md && git add CHANGELOG.md && git revert --continue`) y subir (ensayada en un worktree: deja `src`, `scripts`, `tests`, `DESIGN.md` y `docs/migrations` como dad2ba5, el código de la 186), o promover `dpl_GDswcn78J8hThCA3tgaMNfmQYT23` (el código de la 186); los avisos, aparte: `docs/migrations/v10.84.189_avisos_respetan_festivos_vuelta_atras.sql`; candado 3409 de 3409 (124 nuevas), de a 4, 1389 s, a la primera y sin inestables; revisado en producción sin escribir, como Pre-prensa, Dirección, Lupita y Producción). 🔑 **Para la auditoría interna de ISO 9001 del 12-nov** (Marcelo, 6-nov): **toda orden nueva nace con fecha de entrega** (`src/lib/fechaEstandar.js`: 8 días hábiles, +2 si pasa de 10,000 piezas, +3 desde el 5.º producto de la OC; sin los 3 de acabados; números medidos el 6-nov), obligatoria al dar de alta y sin trabar lo que ya existe; `delivery_calculated_at` dice que es la estándar («· estándar»), y duplicar y devolución también la llevan. La venta de inventario (nace entregada) y el pedido web (la calcula Pre-prensa al validar) no la piden. 🔑 **«Cliente autorizó sin prueba»** en Diseño (`autorizacionDelCliente`, `doAdv` con `autorizoSinPrueba`): guarda lo mismo que «Cliente Aprobó», `proof_approved` y su renglón en la bitácora, y pasa a CTP o sin CTP a Lista. 🔑 **Los avisos respetan los festivos** (`public.es_festivo_de_ley`, en `is_business_hours`; en `schema_migrations` se llama `v10_84_187_…`): en festivo el aviso se descarta, como en domingo. La tanda de la app real va en tres (`sesion-3`, desde ses-200).
  v10.84.186 (5-nov, ~22:31, READY `dpl_BC1RyqpNYNqrDLhhig33ge9ckeDq`, commits `48bead0` a `45f4a44`; vuelta atrás: `git revert --no-edit 45f4a44 e6a49d6 5c77d7f 9e1412a 48bead0` (se detiene en `CHANGELOG.md`: `git checkout --ours CHANGELOG.md && git add CHANGELOG.md && git revert --continue`) y subir (ensayada en un worktree: deja `src`, `scripts`, `tests` y `DESIGN.md` como 0819225, el código de la 185), o promover `dpl_5n62c51yQ97wPYfxeUQkzg72Yr3s` (el código de la 185); la base no cambió; candado 3285 de 3285 (99 nuevas), de a 4, 1454 s, con una inestable de la red (tie-224, revisada); revisado en producción sin escribir, como Dirección, Producción, Karla y Lupita, a 1366 y 1920). 🔑 **Festivos en «estancada» y en las entregas; el rojo, sólo Dirección y no en lo entregado a tiempo** (Marcelo, 5-nov, por Central): `esFestivo` en `bizHoursAgo`, `bizDaysSince`, `bizDaysUntil`, `bizDaysBefore` y `calcDeliveryDate`; `tiempoPorEtapa` con `marcas` («sinRojo», «ninguna»; `nivelDe`) y `conMarcas={role==="admin"}` en sus tres montajes. Las marcas son pintura: no cambian ni una cifra, y la tabla «Tiempos» cuenta lo mismo. Los avisos los respetan desde la 189 (`public.is_business_hours`).
  v10.84.185 (5-nov, ~18:55, READY `dpl_Ssc9YojiVZqVv5s6FKg7ojrkpXeX`, commit `501ccb9`; vuelta atrás: `git revert --no-edit 501ccb9` (se detiene en `CHANGELOG.md`: `git checkout --ours CHANGELOG.md && git add CHANGELOG.md && git revert --continue`) y subir (ensayada en un worktree: deja `src`, `scripts`, `tests` y `DESIGN.md` como d218162, el código de la 184), o promover `dpl_BBEKkdwwnsyuUmWVi4GZJs2W1kKp` (el código de la 184); la base no cambió; candado 3186 de 3186 (5 nuevas), de a 4, 1371 s, a la primera y sin inestables; revisado en producción sin escribir, a 1366 y 1920). 🔑 **«Tiempos», lo que enseñó producción**: en las puntas, «<1%» y «>99%», nunca «0%» ni «100%» si no lo son, y la nota dice que «9 de cada 10» cuenta las de paso. Y los datos **v10.84.185b** (5-nov 19:14, con su OK; la app no cambia): P-0736 de 20 a 40 piezas, como dice F-268.
  v10.84.184 (5-nov, ~18:22, READY `dpl_7TASHBcXgWp3v9KPZKo9t5z7kubJ`, commits `790bd72` (183) y `5f450dc` (184), subidas juntas; vuelta atrás: `git revert --no-edit 5f450dc 790bd72` (en cada una se detiene en `CHANGELOG.md`: `git checkout --ours CHANGELOG.md && git add CHANGELOG.md && git revert --continue`) y subir (ensayada en un worktree: deja `src`, `scripts`, `tests` y `DESIGN.md` como bc0bf65, el código de la 182), o promover `dpl_E37QgK5vuLU9ngSGsLxVbzcoSEud` (el código de la 182); la base no cambió; candado 3181 de 3181 (122 nuevas), de a 4, 1375 s, al cuarto intento: los tres primeros frenaron por `ERR_NO_BUFFER_SPACE` en una prueba de dinero distinta cada vez, también de a 2, y pasó después de reiniciar la PC; revisado en producción sin escribir, a 1366 y 1920). 🔑 **v10.84.184: «Tiempos» en Analytics** (Marcelo, 4-nov: «no sé quién tardó»; 5-nov: «te doy el sí»): por responsable y etapa (`tiempoPorPersona`, tanda `personas`), con la misma cuenta del panel; primero la respuesta («En Validar, Noemí tarda más que Gerardo»), «de paso» (hasta 5 minutos dentro del horario) fuera de la mediana, y sin cifras a medias mientras llega la bitácora de lo terminado (`archivoLeido`). 🔑 **v10.84.183: los festivos de ley completos** (`esFestivo`, art. 74 de la LFT, también en los días hábiles de Analytics); «estancada» y las fechas de entrega los descuentan desde la 186.
  v10.84.182 (5-nov, ~05:04, READY `dpl_9PuxfkeRmTQPiwWR75jmRsPdM97q`, commit `8ad6e47`; vuelta atrás: `git revert --no-edit 8ad6e47` (se detiene en `CHANGELOG.md`: `git checkout --ours CHANGELOG.md && git add CHANGELOG.md && git revert --continue`) y subir (ensayada en un worktree: deja `src`, `scripts`, `tests` y `DESIGN.md` como 9b02d2b, el código de la 181), o promover `dpl_CEDxe3oLmxcahJCQTGEcRjcG7qjX` (el código de la 181); la base no cambió; candado 3059 de 3059 (22 nuevas), de a 4, 1367 s, a la primera y sin inestables; revisado en producción sin escribir: 8 paneles). 🔑 **«Tiempo por etapa», lo último de su crítica**: el cliente recibe un solo trato (toda pausa suya no acusa a nadie), lo que ya pasó dice el hecho sin el nombre de la tabla («Empaque tardó 72h»), el botón se queda pegado arriba, un mismo hecho con una sola cifra, y la regla de «lo normal» siempre a la vista. Las decisiones de Marcelo («lo normal» o una meta, rojo si llegó a tiempo, sábados), en el CHANGELOG; las contestó el 5-nov (v10.84.186).
  v10.84.181 (5-nov, ~03:46, READY `dpl_87p254XTKmVB8pv8Qsh37xpgEgY9`, commit `0dda4b5`; vuelta atrás: `git revert --no-edit 0dda4b5` (se detiene en `CHANGELOG.md`: `git checkout --ours CHANGELOG.md && git add CHANGELOG.md && git revert --continue`) y subir (ensayada en un worktree: deja `src`, `scripts`, `tests` y `DESIGN.md` como 965823f, el código de la 180), o promover `dpl_DZdcLd2T1H6QYJZT33cFkkKonMHB` (el código de la 180); la base no cambió; candado 3039 de 3039 (32 nuevas), de a 4, 1373 s, a la primera y sin inestables; revisado en producción sin escribir: 24 paneles). 🔑 **«Tiempo por etapa» ya no acusa con lo que no sabe** (su tercera crítica independiente): lo que espera al cliente no acusa a nadie (`esperaAlCliente`), sólo el veredicto señala y con su cifra, una sola cifra por tiempo («Máquina 31h (15h en fila)», «Validar (Gerardo 2h 19m, Noemí 1h 17m)»), «le tocó» marcado al final no es fila, las fechas se piden («Ver fechas»).
  v10.84.180 (5-nov, ~02:23, READY `dpl_2rGaBHkXcC5UD3fdsPELiXqaYEFC`, commits `6a991c9` (179) y `ed6304a` (180), subidas juntas; vuelta atrás: `git revert --no-edit ed6304a 6a991c9` (en cada una se detiene en `CHANGELOG.md`: `git checkout --ours CHANGELOG.md && git add CHANGELOG.md && git revert --continue`) y subir (ensayada en un worktree: deja `src`, `scripts`, `tests` y `DESIGN.md` como 39c1d45, el código de la 178), o promover `dpl_FXp2ujaRqVFwc7tcd18jb4rw2pLw` (el código de la 178); la base no cambió; candado 3009 de 3009 (51 nuevas), de a 4, 1372 s, a la primera y sin inestables; revisado en producción sin escribir: 26 paneles). 🔑 **v10.84.180: «Tiempo por etapa» dice qué se pasó y contra qué** (su segunda crítica independiente): un veredicto en el botón, lo normal a la vista (`loNormalDe`), «hasta la pausa», CTP marcado de golpe es un solo tiempo (en el reloj), «Fila de máquina» aparte, minutos en gris (`duracionFina`), un renglón de aviso. 🔑 **v10.84.179: la orden terminada abre con su bitácora, sus notas y su merma** (regla 12).
  v10.84.178 (4-nov, ~22:15, READY `dpl_5Yr87N12GBxKygSSeTWAmoxbFneA`, commit `39c1d45`; vuelta atrás: `git revert --no-edit 39c1d45` (se detiene en `CHANGELOG.md`: `git checkout --ours CHANGELOG.md && git add CHANGELOG.md && git revert --continue`) y subir (ensayada en un worktree: deja `src`, `scripts`, `tests` y `DESIGN.md` como 3de884e), o promover `dpl_BRftuhkLhn5n341tUKzyF55bSRtA` (el código de la 177); la base no cambió; candado 2958 de 2958 (29 nuevas), de a 4, 1370 s, a la primera y sin inestables; revisado en producción sin escribir: 13 paneles). 🔑 **«Tiempo por etapa», lo que su crítica ya había dicho**: una orden sana casi monocroma (rojo y ámbar sólo para tiempo; regresar lleva su ícono y su palabra), todo en horas (`duracion`), los festivos de ley no cuentan (`esFestivo`), el resumen dentro del botón, una región con su teclado.
  v10.84.177 (4-nov, ~19:17, READY `dpl_DLMDk7BB5A4ozG7Dv95AVELiC4FL`, commit `4148a53`; vuelta atrás: `git revert --no-edit 4148a53` y subir (ensayada en un worktree: deja todo como 59a1975, el código de la 176), o promover
  `dpl_573TB8EtHMC5TBa7HTgcPng1w9MP` (el código de la 176); la base no cambió; candado 2929 de 2929 (34 nuevas), de a 4, 1376 s, a la primera y sin inestables; revisado en producción sin escribir: el panel y el encabezado con 6 órdenes vivas). 🔑 **«Tiempo por etapa» contesta quién la detuvo** (su crítica independiente, 22/40, snapshot
  `.impeccable/critique/2026-11-05T00-00-17Z__src-app-jsx-stageflowhistory.md`; decisiones de Marcelo): un resumen que se ve sin abrir; lo de fuera no se le cuenta a nadie (`ESPERA_DE_FUERA`); lo lento contra lo normal de cada etapa (`LO_NORMAL`, números medidos el 4-nov: si la planta cambia, se vuelven a medir); la pausa con su renglón; a Dirección el panel arriba y abierto se recuerda (`TIEMPOS_ABIERTO`). Sin decimales. El P2 del color y lo menor, hechos en la 178.
  v10.84.176 (4-nov, ~16:54, READY `dpl_2XmLaLtyRTNVJjKQAdh3YZeSqQib`, commit `e9fe843`; vuelta atrás: `git revert --no-edit e9fe843` y subir (ensayada en un worktree: deja todo como e5eb151, el código de la 175), o promover
  `dpl_At55dWMHayc8SJ3XsK6kgXfJo6i2` (el código de la 175); la base no cambió; candado 2895 de 2895 (7 nuevas), de a 4, 1366 s, a la primera y sin inestables; revisado en producción sin escribir: el panel con 3 órdenes vivas). 🔑 **«Tiempo por etapa» sólo cuenta el horario de trabajo** (Marcelo, 4-nov: «de 9 a 2, 1 hora de
  descanso y de 3 a 7»; `JORNADA_TRAMOS`) y lo dice arriba de los tiempos, con el horario sacado de los tramos (`HORARIO_EN_PALABRAS`). Los festivos contaban como día normal (desde la 178, los de ley no cuentan). Al abrirlo se ve, y las maquilas no enseñan validaciones.
  v10.84.175 (4-nov, ~15:18, READY `dpl_F8suowzZRQunY3k5WsKLkzS9bYHd`, commit `66d726d`; vuelta atrás: `git revert --no-edit 66d726d` y subir (ensayada en un worktree: deja todo como 999b973, el código de la 174), o promover
  `dpl_JBHLcBRmy9ETCNwKCeWKmEjPwofJ` (el código de la 174); la base no cambió; candado 2888 de 2888 (68 nuevas), de a 4, 1379 s, sin regresiones, con una inestable de la red (tab-40, revisada); revisado en producción sin escribir: recorrido de 8 roles, nada truena, y el panel con 5 órdenes vivas). 🔑 **«Tiempo por etapa» dice
  quién tardó** (Marcelo, 4-nov: «no sé quién tardó, Gerardo o Noemí» y «diseño o CTP aparece varias veces»): la cuenta en `src/lib/tiempoPorEtapa.js`, en **horas de jornada** (`JORNADA_TRAMOS`; sólo este panel: «estancada» y lo demás siguen con 24 h de lunes a viernes); Noemí y Gerardo en Validar, cada etapa con
  sus pasos (cada máquina, «En fila», CTP y Procesadora) y con quien responde, la razón de lo que regresó, lo terminado cerrado. 🔑 **Validar es UNA vez**: el UPDATE lleva sus condiciones (una recarga vieja regresaba el botón y el segundo clic escribía «Ambos validaron» otra vez: 41 órdenes). Tanda `tiempos`.
  v10.84.174 (3-nov, ~19:27, READY `dpl_4QaTmy1oT6jPRNWkoVFaoPctMAbj`, commit `8cd9c95`; vuelta atrás: `git revert --no-edit 8cd9c95` (se detiene en `CHANGELOG.md`: `git checkout --ours CHANGELOG.md && git add CHANGELOG.md && git revert --continue`) y subir (ensayada en un
  worktree: deja `src`, `scripts` y `tests` como 681f0f6, el código de la 173); la base no cambió. 🔥 Subió SIN el candado, a pedido de Marcelo («hagámoslo y después corremos el candado, es que urge»): antes, build, alcance, bancos, 810 de 810 en las tandas de
  lo tocado y la app real; la suite completa, justo después: 2820 de 2820 (64 nuevas), de a 4, 1372 s, sin regresiones, con una inestable revisada (fic-03); revisado en producción sin escribir: `corregir-foliada` E a H, 12
  de 12). 🔑 **Dirección corrige lo que falta de una orden por partes** (Marcelo, 3-nov, P-0430: «en printflow en el archivo no me deja editar el precio»; entregada y partida no tenía salida): «Corregir precio» en
  «Más» del detalle (`restoParaCorregir`, sólo admin: por tabla, a Karla la base se lo rechaza) captura lo que falta, y el precio de la orden sale de ahí (`corregirRestoEnLaBase`; `sync_post_invoice_edit` mueve el
  resto). Y «Facturar siguiente parte» también en «Más»: el Archivo abre el detalle, sin ficha. Y los datos **v10.84.172b** (3-nov 18:14, con su OK): P-0430 de $24,000 a $22,600, restan $12,600.
  v10.84.173 (3-nov, ~19:01, READY `dpl_BgN6VjyyQ1oPWbYvcmXr3LsUfQAd`, commit `875128c`; vuelta atrás: `git revert 875128c` y subir (ensayada en
  un worktree: deja `src`, `scripts` y `tests` como 256b343, el código de la 172), o promover `dpl_7sKLnMXz9jJJhTUG9dwTJk6S1Uzc` (el código de la 172); la base no
  cambió; candado 2756 de 2756 (20 nuevas), de a 4, 1375 s, a la primera y sin inestables; revisado en producción sin escribir). 🔑 **La factura ligada del plan se ve
  ligada, y se desliga** (en las capturas de Karla del 3-nov, las 11 de Hotsson sin su etiqueta): `reload` no pedía `ligada` ni `bill_to_name`, y a Dirección le ofrecía
  «Cancelar factura», «se cancela en CobranzaFlow», cuando la base sólo la desliga (13 ligadas, todas vivas). La ventana usa esa palabra de principio a fin, la desligada
  dice DESLIGADA y se cuenta aparte; sin leer las facturas del plan se avisa y se cierran folio y entrega. La simulada de `sesion` contesta sólo las columnas pedidas, y
  la tanda va en dos (`sesion` + `sesion-2`, `SESION_PARTE`): pasó del tope de 12 minutos. ses-140 a ses-158.
  v10.84.172 (3-nov, ~11:57, READY `dpl_6mbpJSvGTiyGvuFB5Mb6yGTmzLhw`, commit `8960930`; vuelta atrás: `git revert 8960930` y subir (ensayada en
  un worktree: deja `src` y `tests` como f5303b0, el código de la 171), o promover `dpl_NnkYvdMpycAPebSfk1wbKAqwML8k` (el código de la 171); la base no
  cambió; candado 2736 de 2736 (21 nuevas), de a 4, 1363 s, a la primera y sin inestables; revisado en producción sin escribir). 🔑 **Lo facturado en el
  plan de su OC se entrega** (Karla, 3-nov: P-0621 y P-0623 de Hotsson, OC-0966, con sus 11 facturas ligadas en el plan por adelantado, llegaron a Salidas
  y «Marcar como Entregada» decía «no tiene folio fiscal»): el guardia de `deliver_only` con las cuatro patas (`fiscalOk`), y `sinFacturar` (nada
  facturado, cerrando en la duda) en cada puerta de foliar y de «El cliente no pide factura» (regla 17): la ficha, el «Más» del detalle, la cola de Karla,
  el encabezado y la ventana «Asignar folio» de la OC, el chip «OC pendiente folio» y el aviso al pasar a Salidas. La ventana de entrega dice con qué
  facturas va (`facturacionDeLaEntrega`); la bitácora y los avisos ya no dicen «folio null» ni «undefined» (lo de partes y agrupada). Tandas `sesion`
  (ses-120 a ses-139, con los datos de producción de la OC-0966) y `chips` (ch-15).
  v10.84.171 (2-nov, ~12:34, READY `dpl_Aug5R2YXh2TVDH2nxXb9wKH5qDD7`, commit `e1132da`; vuelta atrás: `git revert e1132da` y subir (ensayada:
  deja `src` y `tests` como 076627b); la base no cambió; candado 2715 de 2715 (11 nuevas), de a 4, 1361 s, a la primera y sin inestables; revisado en
  producción sin escribir). 🔑 **La orden cuya factura se canceló dice dónde se libera el folio** (F-236 de PORTLAND, 2-nov: Karla canceló la factura de la
  OC-1060 y «las órdenes no se liberaron»). Junto al folio, el detalle lo dice. La de una OC con folio compartido se libera desde la OC (`order_folio_is_cancelled`
  la deja a su OC): «Abrir la OC-…» la abre, aun en «Histórico», y en «Más» va «Liberar folio desde la OC-…». La sola, con «Liberar folio cancelado».
  Lo decide `oc_shared_folio_is_cancelled`, sólo para Dirección y Karla. Tanda `detalle`. Y los datos **v10.84.170 (datos)** (2-nov 10:58, con su OK):
  la OC-1060 pasó de F-236 (cancelada) a F-253 por `release_cancelled_oc_shared_folio` + `link_invoice_to_oc`, conservando la entrega del 29-oct.
  🔑 Cancelar una factura nunca suelta sus órdenes; la que la reemplaza las adopta. Con una orden sola se usa «Ligar a P-…» de CobranzaFlow. Con
  una OC, por ahora, se libera desde la OC y se liga; CobranzaFlow propone «Ligar a OC-…».
  v10.84.170 (31-oct, ~14:58, READY `dpl_3YHkdSS1DVPQ6aqb169gv4M5627e`, commit `fc7780a`; la base, por la API con el OK escrito de Marcelo:
  `v10_84_170a_vender_aunque_haya` a las 14:34 y `v10_84_170b_freno_folio_nuevo` (+ `_definiciones_vivas`) a las 14:59, ensayadas 15 de 15, invariantes
  91 de 91; vuelta atrás: PRIMERO la pantalla, `git revert fc7780a` y subir (ensayada: deja `src` y `tests` como 18db43e), y luego
  `docs/migrations/v10.84.170_vuelta_atras.sql` en el editor (ensayada: la huella de `bulk_sell_from_stock` regresa a la de la 168); candado 2704 de 2704
  (17 nuevas), de a 4, 1342 s, a la primera y sin inestables; revisado en producción sin escribir: los JS de los dos dominios traen lo nuevo y, con la
  función viva, tres ventas que se deshacen). 🔑 **El freno del folio nuevo, en la base** (Marcelo, 31-oct: «Sí, aplícalo tú»). `bulk_sell_from_stock` ya
  no acuña otra factura si el cliente tiene una hecha por adelantado viva, sin ligar, del mismo tipo e importe (±2 centavos): `PFADL`, con las que frenan
  en el detalle. Pasa sólo con «No es de esta venta» y las que Karla vio (`vender_de_inventario_aunque_haya`, queda en la bitácora), y una que llega
  después de leer sigue frenando: la misma regla de `assign_invoice`, ahora también en el carrito. El carrito dice el freno en la ventana y vuelve a
  leer para ofrecer ligarla. También la base **v10.84.169b** (31-oct 13:09, con su OK): fuera `public.users.password_hash` (contraseñas legibles) y
  `verify_user_password`. Tanda `venta-inventario`.
  v10.84.169 (31-oct, ~12:26, READY `dpl_6n5gZNf8vo1xawpVXZbasx2kZHfY`, commit `40a88c0`; vuelta atrás: `git revert 40a88c0` y subir (ensayada
  en un worktree: deja `src` y `tests` como e31de36; la base no cambió, así que la pantalla de la 168 funciona igual); a la 167, `git revert 40a88c0 6595110`
  en ese orden (ensayada: deja `src` y `tests` como 535827d, sin conflictos) y la base de la 168 después, con su archivo; candado 2687 de 2687 (30 nuevas),
  de a 4, 1283 s, a la primera y sin inestables; revisado en producción sin escribir: los JS de los dos dominios traen lo nuevo y ya no el texto que se
  quitó). 🔑 **El carrito con ligar, después de su crítica** (Marcelo, 31-oct: «hagamos una pasada de /impeccable critique a lo que hiciste»; 24/40, dos P1
  y tres P2): el rechazo del ligado se queda dentro de la ventana, con lo que dijo la relectura (sin conexión, «No se sabe si se registró»), y no ofrece
  emitir otra hasta saber cómo quedó; el pie fijo con el total, la comparación con la factura, el botón y su porqué; la lectura con tope de 8 s; los pagos
  capturados con su monto, anotados en la OC; «de otro importe» con su causa («Cambiar a Remisión», sin IVA, la diferencia). Tanda `venta-inventario`.
  v10.84.168 (31-oct, ~07:53, READY `dpl_FURbHuNRmehb5dVgVhiyKMDCuTiR`, commits `02705d8` (base), `494133e` (datos) y `6595110` (la app);
  vuelta atrás: `git revert 6595110` y subir (ensayada en un worktree: deja `src` y `tests` como 535827d) —el clic a `dpl_7J555Zq8z9B42cb3EYw6PSBruDYv`
  (el código de v10.84.167) ya no es de un paso: el commit de docs que anotó este renglón puso otro despliegue encima—; la base, DESPUÉS de la pantalla,
  con `docs/migrations/v10.84.168_venta_liga_factura_por_adelantado_vuelta_atras.sql` (editor SQL; con la base de antes «Vender y ligar» falla y vender
  como siempre no); candado 2657 de 2657 (26 nuevas), de a 4, 1158 s, a la primera y sin inestables; la base, con el OK escrito de Marcelo:
  `v10_84_168_venta_liga_factura_por_adelantado` (+ `_definiciones_vivas`) el 30-oct ~18:54 por la API, ensayada 13 de 13, invariantes 91 de 91; revisado
  en producción sin escribir: los JS publicados traen el carrito nuevo y `facturas_por_adelantado_para_venta` le contesta a Karla). 🔑 **El carrito de
  inventario liga la factura hecha por adelantado** (Marcelo, 30-oct: F-234 de MANUFACTURERA DE BOTAS CUADRA, hecha en CobranzaFlow antes de entregar, no
  salía en Traslados —busca órdenes con OC— y el carrito sólo sabía acuñar otra): al elegir el cliente, `BulkSellModal` lee sus facturas hechas por
  adelantado y las de su apartado; la del mismo tipo e importe se ofrece («Vender y ligar F-…»: `vender_de_inventario_ligando`, la venta de siempre con
  ese folio, sin folio nuevo ni pagos), las de otro importe y la de otro cliente del apartado se avisan, y sin la lectura no vende (regla 12). Las órdenes
  nacen como siempre (`source 'stock'`, `order_type 'interna'`, `stage 'delivered'`). F-234 → OC-1074 (datos, firmada como Marcelo). Tanda `venta-inventario`.
  v10.84.167 (22-oct, ~13:12, READY `dpl_3X47vLKZ3uS4VBaCapJpepSayHgV`, commits `b723f67`, `093748b` y `d179f6c`; vuelta atrás: PRIMERO
  `docs/migrations/v10.84.167_precio_por_renglon_vuelta_atras.sql` y luego promover `dpl_4jyCrywYxZymjNrUstiEgRatzugv` (la app de v10.84.166): con la base
  nueva la pantalla de antes no puede vender (pide actualizar); los datos tienen la suya, `v10.84.167_datos_vuelta_atras.sql`; candado 2631 de 2631 (62
  nuevas), de a 4, 1091 s, con una inestable de la red de Windows (pln-66, revisada); la base, con el OK escrito de Marcelo: `v10_84_167_datos` ~12:36 y
  `v10_84_167_precio_por_renglon` (+ `_definiciones_vivas`) ~13:13, invariantes 87 de 87; revisado en producción sin escribir). 🔑 **La venta de inventario
  lleva el precio de cada producto** (Marcelo, 22-oct: «me llamó la atención que PrintFlow infle el precio por dividirlos… podemos asustar al cliente»): el
  carrito (`BulkSellModal`) manda el importe de cada renglón (`p_items[].amount`, kilos o piezas × su precio de lista editable) y `bulk_sell_from_stock`
  ya no reparte el total por piezas (revisa el total contra los renglones, con el IVA de cada renglón como el CFDI; sin importe, no vende). El catálogo
  guarda el precio de lista y el **nombre en la factura** (general y por cliente, `client_products.specs.nombre_factura[_cliente]`; «Precio y nombre»,
  Dirección y Karla) y `auto_description` lo da en las ventas de inventario: CobranzaFlow siembra el CFDI con ese nombre y ese precio. El historial de
  2026 se corrigió (176 órdenes de 41 OC, de sus CFDI o de los de lista; la suma de cada OC igual). Tanda `venta-inventario`.
  v10.84.166 (21-oct, ~14:25, READY `dpl_DSxPrzJV14CNXr2MMumSjo9wTj3C`, commit `527c183`; vuelta atrás: promover
  `dpl_5JmJDTacqkRnnnC2mdmF1k7xuFrW` (la app de v10.84.165) o `git revert 527c183`; la base no cambió; candado 2569 de 2569 (35 nuevas), de a 4, 1004 s,
  a la primera y sin inestables; revisado en producción sin escribir: los dos dominios con la contraseña de sitio sirven la ventana nueva, y a Karla y a
  Lupita la base les contesta «Pepe Chuy» para MONICA e ISABEL). 🔑 **«Nueva Orden de Compra» propone el vendedor de la ficha del cliente** (Marcelo,
  21-oct: «que en PrintFlow esos clientes tengan la ficha de Pepe Chuy encendida por default»; con CobranzaFlow v3.7.1031b, que pasó sus seis facturas a
  Pepe Chuy): arrancaba en «— Sin asignar —» y lo que se agrega a una OC toma su vendedor. Con las reglas de la forma de la orden: lo elegido a mano
  manda, cambiar de cliente lo quita y lo dice, la respuesta tarde no pisa, y al crear sin elegir va el de la ficha (tanda `nueva-oc`).
  v10.84.165 (20-oct, ~20:37, READY `dpl_AwFndMj37i8xoDQ7QgB9zLfRMc8S`, commit `abba08b`; vuelta atrás: promover
  `dpl_BWVZ4t8tLPiyiCxAHaLbjMowQXmL` (la app de v10.84.164) o `git revert abba08b`; la base no cambió; candado 2534 de 2534 (5 nuevas), de a 4, 978 s,
  con una inestable de la red de Windows (esp-14, revisada); revisado en producción sin escribir: 4 de 4 y el recorrido de sesión de A a E). 🔑 **El emisor
  de folios se pregunta con sesión, en cuanto se entra** (lo destapó ses-07, inestable en el candado de la 164): App lo leía al montar, en la pantalla de
  entrar, como anónima; la base se lo niega (401) y quien entraba desde cero se quedaba sin «Folio de Alpha» ni «Aplicar folio» hasta 5 min. Una relectura
  que falla ya no lo apaga (regla 12). La pantalla de entrar no le pide nada a la base (ses-115; el recorrido de sesión, caso E, lo mide con la de verdad).
  v10.84.164 (20-oct, ~19:46, READY `dpl_BWVZ4t8tLPiyiCxAHaLbjMowQXmL`, commits `f25a6f0` y `5621595`; vuelta atrás: promover
  `dpl_GgWvkeQFZaHrAyhmRPkEd6FiY9Sr` (la app de v10.84.163) o `git revert 5621595 f25a6f0`; la base no cambió con el código (la versión «Con nueva torre» y
  las fichas fueron por el editor); candado 2529 de 2529 (4 nuevas), de a 4, 983 s, al segundo intento (el primero frenó por ses-91, un 14 escrito a mano, y
  dos `ERR_NO_BUFFER_SPACE`), con una inestable (ses-07, revisada: v10.84.165); revisado en producción sin escribir: 6 de 6). 🔑 **«Planta» con las dos
  manuales junto a la Foil** (Marcelo, 20-oct: 1.15 × 1.15 m, a la derecha de la Foil): las pone el generador (`scripts/plano/armar-modulo.py`), no se
  escriben a mano en `plantaBaja.js`; el plano original pasa de 14 a 16 máquinas (las pruebas cuentan contra `MAQUINAS`, no contra un número escrito) y los
  letreros que chocan se parten en dos renglones (`partirNombre`, en la pantalla y en la hoja).
  v10.84.163 (20-oct, ~16:30, READY `dpl_GsFbomennBNUJqEQ3Nw5hNHvRDop`, commit `13d639a`; vuelta atrás: promover
  `dpl_137ufB5opoaRXMgYcGnPyaTTE1GM` (la app de v10.84.162) o `git revert 13d639a`; la app y la base no cambiaron; candado 2525 de 2525 (1 nueva), de a 4,
  978 s, a la primera y sin inestables; revisado en producción sin escribir: 4 de 4). 🔑 **La prueba del candado ya no hereda las variables de git**
  (can-g11): subir desde un worktree le pasaba el `GIT_DIR` del repo de verdad, y la de antes decía «10 pasan» mientras lo dejaba inservible (en Almacén
  pasó el 20-oct; el mismo arreglo en CobranzaFlow v3.7.1031). Igual se sube desde la copia principal.
  v10.84.162 (19-oct, ~20:00, READY `dpl_23H5jdkJPWqRYk2VwZmDBANhdfVP`, commits `ea9bb4b` y `fad8848`; vuelta atrás: promover
  `dpl_9bybosuq38YZogmjoYLE6vGerc9o` (el código de v10.84.161 con las variables ya puestas) o `git revert fad8848 ea9bb4b`; la base no cambió; candado 2524
  de 2524 (10 nuevas), de a 4, 980 s, a la primera y sin inestables; recorrido de producción con la contraseña de sitio: nada truena). 🔑 **La contraseña de
  sitio, como CobranzaFlow** (Marcelo, 19-oct: el acceso igual en todas las apps, la misma contraseña en todas): `middleware.js`, los recorridos la mandan
  (`credencial-sitio.json`) y el candado prueba un cambio en `middleware.js`. 🔑 **El fin de semana del 24-25 oct, una sola cuenta `nombre@sygma.mx`** en
  todas (Marcelo): PrintFlow buscará el perfil por la cuenta, no por el nombre (`get_user_session`); se prepara entre semana sin cambiar nada para nadie.
  v10.84.161 (19-oct, ~09:38, READY `dpl_2JrJMx4AMmXPwkphT72mbCejf4fJ`, commit `9ae9d86`; vuelta atrás: promover
  `dpl_5qRH2qo93YKcqYjeroUu1DNQoYap` (el código de v10.84.160) o `git revert 9ae9d86`; la base no cambió; candado 2514 de 2514 (11 nuevas), de a 4, 16 min,
  a la primera y sin inestables). **El detalle de la orden, hoja de trabajo para el piso** (su critique como Producción, 27/40): 🔑 a quien corre el
  trabajo (`hp`: Producción, Pre-prensa, Germán) las especificaciones y las notas primero; la oficina y Dirección conservan su orden; el cuerpo no repite
  el tipo, la cantidad ni la descripción del encabezado. 🔑 Marcelo, 19-oct ~09:22: **se paran las pasadas de /impeccable** (terminar lo planeado).
  v10.84.160 (19-oct, ~08:57, READY `dpl_Gr9E37eDo5bxRrMwrpuKTCFV5itD`, commit `c6c86fe`; vuelta atrás: promover
  `dpl_6UEDFLta1MV5Vp1vQFM51W9CjPEK` (el código de v10.84.159) o `git revert c6c86fe`; la base no cambió; candado 2503 de 2503 (11 nuevas), de a 4, 16 min,
  a la primera y sin inestables). **El tablero se lee de un vistazo** (su critique como Producción, 27/40): contadores, títulos y alarmas en su tinta
  (`tintaAA`), lo que se lee a 10 px (a 9 sólo el folio y el turno, que son chips), sin `opacity` en lo que se lee, y 🔑 la ficha de Listas como la de
  una máquina (`DragCard`): el nombre junto a la foto y lo que es la orden a todo lo ancho (de 5 renglones a 2). También el tablero del CTP de Germán.
  `tablero` mide TODO el texto a la vista (`textosALaVista`, tab-147 a 156).
  v10.84.159 (19-oct, ~06:20, READY `dpl_HyxtZvrEahzZyS25bdTcBXPMbVNS`, commit `d9c9f74`; vuelta atrás: promover
  `dpl_A1PD9SGfcJLNhqvNvK2KpCfbq8Un` (el código de v10.84.158) o `git revert d9c9f74`; la base no cambió; candado 2492 de 2492 (7 nuevas), de a 4, 16.1 min,
  a la primera y sin inestables; recorrido de producción: nada truena). **«Mis Pendientes» de Producción** (su critique, 27/40): 🔑 el reloj de la
  máquina dice DESDE CUÁNDO en toda pantalla (`LiveTimer` con `desde` también en la ficha, el detalle y la «Activa» del CTP: decían «66h 50m» y «308h 38m»
  de lo que el tablero ya decía «desde el vie 10:49»); a Producción el precio se le marca sólo cuando falta («Sin precio»). Caso `lunes` del banco del tablero.
  v10.84.158 (19-oct, ~04:34, READY `dpl_Fo7YxapPHp1Tqm2QfQhhpiYFNCCC`, commit `fb06eb5`; vuelta atrás: promover
  `dpl_5vMaLpj4k9GXpEthgA6khZsDfnqE` (el código de v10.84.157) o `git revert fb06eb5`; la base no cambió; candado 2485 de 2485 (9 nuevas), de a 4, 15.9 min,
  a la primera y sin inestables; recorrido de producción: nada truena). **El marco** (la barra de arriba y el menú, su critique 25/40): Inventario Cuadra,
  Apartado Corona y Exportar CSV teñidos como la campana (ya no llenos de color) y, desde 1200 px, con su palabra; «Ir a…» con su atajo; el sol «17 hoy»;
  el menú se pliega sin animar su ancho.
  v10.84.157 (19-oct, ~02:55, READY `dpl_4GdDem6DrVQ9zhq7aRrbMGc2t2XS`, commit `9077e8d`; vuelta atrás: promover
  `dpl_CEVvzzpAatkAQuyQNCoxPFsRjwSr` (el código de v10.84.156) o `git revert 9077e8d`; la base no cambió; candado 2476 de 2476 (36 nuevas), de a 4,
  15.9 min, a la primera y sin inestables; recorrido de producción: nada truena). **La ficha de la orden** (`OCard`, su critique 23/40): 🔑 la ficha que
  no es tuya lleva UN renglón al pie («Le toca a … · etapa», «Recordar», «Imprimir», «Historial», «⋯» con la merma, cambiar de OC y cancelar; sin «solo
  lectura»); «Enviar a maquila» y «Registrar merma» en el «⋯» de la ficha como en el tablero; la guía de la etapa en el title de la fila; la pausada no
  ofrece avanzar; el «clic afuera» del «⋯» en captura. Tanda nueva `ficha`. 🔑 Las pasadas de /impeccable volvieron (Marcelo, 19-oct ~1:30: «Sigue con
  pasadas para mejorar la ui de printflow y CobranzaFlow lo que mas lo necesiten… Te doy autonomia»), con las reglas de «listo» de SYGMA.
  v10.84.156 (17-oct, ~11:58, READY `dpl_89b1jFb8nRAS1zLrqRKdm2Z4u51K`, commits adaf229 da6d7a2 bac2dba fb7d2b3 4492caa 6cf8fda fb3f7e9; vuelta atrás: promover `dpl_86uHod2eQLEWYLj8Y1ogQuEWQ68W` (el código
  de v10.84.149) o `git revert fb3f7e9 6cf8fda 4492caa fb7d2b3 bac2dba da6d7a2 adaf229`; la base no cambió; candado 2440 de 2440 (33 nuevas), de a 4, 15.9 min, a la primera y sin inestables). Las respuestas de Marcelo del 17-oct («escojo tus
  recomendaciones», «si hazlo»), una versión cada una: 150 «Ya pidió factura · Asignar folio» de Karla abre «Asignar folio y entregar» (`seFoliaConAsignar`,
  `etiquetaYaPidio`; las cinco puertas por la misma acción; `unsnoozeOrder` devuelve la orden y no reactiva dos veces); 151 «Auditoría» con las series de hoy
  (`SERIES_DE_HOY`: F-, RS-) y Alpha aparte; 152 el Archivo del vendedor, sólo lo suyo (`esDelVendedor`); 153 Cancelaciones, primero las activas; 154 el
  pulso de «Datos Pendientes» en renglones con sus estancadas; 155 «También le falta» en «Datos incompletos»; 156 lo que se llevó cada cliente del apartado
  compartido (`db.loadSalidasDelApartado`, sólo lee) y el recorrido abre el Inventario Cuadra. 🔑 Marcelo, 17-oct ~11:00: **ya no más pasadas de
  /impeccable**; terminar lo pendiente.
  v10.84.149 (17-oct, READY `dpl_8grLbR2htd6RaTb7n97fikvuW8Af`, commit `c862bbc`; vuelta atrás: promover `dpl_GfuaE3A4KaAkRo3qozFYNWY6MiK1` (el código de
  v10.84.148) o `git revert c862bbc`; la base no cambió; candado 2408 de 2408 (24 nuevas), de a 4, 15.8 min, a la primera y sin inestables). 🔑 **«A tiempo» es
  haber quedado LISTA a tiempo, con o sin la pausa** (Marcelo, 17-oct, sobre las 45 entregas sin la pausa: «sí, cuentan como a tiempo»): `entregadaATiempo`
  sin la pausa, y lo de hoy dice lo mismo (`listaATiempo` en `vencidaAhora` y en `diagnoseOrder`: calendario «Lista a tiempo», Torre, Despertador, Datos
  Pendientes, fichas); el «A tiempo» de la semana del Dashboard con la misma regla. Toda pantalla que diga «vencida» o «a tiempo» usa esas dos.
  v10.84.148 (17-oct, READY `dpl_2VXpTmUZiEChyigKSh4ZgUJvus9E`, commit `d8f4bde`; vuelta atrás: promover `dpl_7gAwrH1VEjLWheU4cLxBmMzQhyfo` (el código de
  v10.84.147) o `git revert d8f4bde`; la base no cambió; candado 2388 de 2388 (12 nuevas), de a 4, 15.8 min, a la primera y sin inestables). El historial del cliente (22/40): 🔑 para el vendedor, lo suyo es lo que
  capturó o lo que lleva como vendedor (`esDelVendedor`, la regla de la ficha), también en la puerta (`veHistorialDelCliente`); un diálogo con foco. Banco
  `gen-historial.mjs`, tanda `historial`.
  v10.84.147 (17-oct, READY `dpl_CxXSht7pLhZvrNnpywGfnBf412hR`, commit `66a4337`; vuelta atrás: promover `dpl_2Viv9drb6BxzwZmwCjzhJ6S4ZyKN` (el código de
  v10.84.146) o `git revert 66a4337`; la base no cambió; candado 2376 de 2376 (19 nuevas), de a 4, 15.7 min, a la primera y sin inestables). «Poner en espera» (21/40): Esc y el fondo con algo escrito preguntan, los
  días enteros de 1 a 365 o vacío, dice cuándo vuelve sola, un diálogo que se lleva el foco. Banco `gen-poner-espera.mjs`, tanda `poner-espera`.
  v10.84.146 (17-oct, READY `dpl_3yLSEbQhUqxJ8A7gJhoY57tMtyag`, commit `f85bc5b`; vuelta atrás: promover `dpl_9ZNiNgiiUZDsK4AoAf38x43v7DvL` (el código de
  v10.84.145) o `git revert f85bc5b`; la base no cambió; candado 2357 de 2357 (22 nuevas), de a 4, 15.7 min, a la segunda: el primero (01:57) frenó por oc-21, que cayó al abrir la página con net::ERR_NETWORK_CHANGED (Windows desconectó y reconectó la red entre las 01:48:30 y las 01:49:47, registro NetworkProfile) y es de dinero (sin segunda oportunidad); la tanda oc completa, 3 de 3 con 126 de 126). «Auditoría» (22/40): los folios P- y H- con sus ceros y buscarlos como
  se escriben (buscar «P-0601» no encontraba nada), duplicados por serie, la clave con las series de hoy (F-/RS- no se buscan en Alpha), las cifras en un
  renglón, teclado y diálogos que se llevan el foco. Banco `gen-auditoria.mjs`, tanda `auditoria`.
  v10.84.145 (17-oct, READY `dpl_445aGqwRikj44oNGJSDGSCrh6t1A`, commit `c4748d8`; vuelta atrás: promover `dpl_5MWG7tYG5Rhhsv6EnwBAypAjp79c` (el código de
  v10.84.144) o `git revert c4748d8`; la base no cambió; candado 2335 de 2335 (17 nuevas), de a 4, 15.6 min, a la primera y sin inestables). El «Archivo» (22/40): «Ingreso, lo entregado sin IVA» (decía
  «Facturado total»), el vendedor cuenta lo que lleva como vendedor (`isVendedorOwnerByAgent`), la cancelada por su fecha de cancelación, las semanas con sus
  días, las fichas con el teclado. Banco `gen-archivo.mjs`, tanda `archivo` (no confundir con `archivos`).
  v10.84.144 (17-oct, READY `dpl_7RKf9QXdjgGEgUqJ6mK2Rbas9hmp`, commit `0d859ae`; vuelta atrás: promover `dpl_FPnNs2rmC66xzqgVGHQfN8W6xfQ8` (el código de
  v10.84.143) o `git revert 0d859ae`; la base no cambió; candado 2318 de 2318 (25 nuevas), de a 4, 15.7 min; una inestable (ses-47, net::ERR_NO_BUFFER_SPACE de Windows al abrir la app: sola 3 de 3, revisada)). «Cancelaciones» (22/40): el lote ya no cancela con el primer clic:
  «Revisar y cancelar» dice qué cae con cada orden (las piezas de «Cancelar orden» del detalle) y pide «Sí, cancelar las N»; lo cancelado en otra sesión no se
  manda; mientras se lee el saldo no deja confirmar (tope de 8 s). Banco `gen-cancelaciones-vista.mjs`, tanda `cancelaciones-vista`.
  v10.84.143 (17-oct, READY `dpl_GybptQzVnx98kbQu8DwFMUnRfeAu`, commit `ecad72d`; vuelta atrás: promover `dpl_E3SMuBwWT8HY4SpUy54okgf9RE9N` (el código de
  v10.84.142) o `git revert ecad72d`; la base no cambió; candado 2293 de 2293 (25 nuevas), de a 4, 14.9 min, a la primera y sin inestables). «En espera» (20/40): sin «Reactivar las N» para las listas que
  esperan la factura del cliente (cada cliente pide la suya), el lote del taller fuera del `<summary>`, la más vieja primero, la ficha que espera al cliente
  con su agente, su WhatsApp y su importe; la franja de la pausa con tintas en todas las vistas. Banco `gen-espera.mjs` (copia el bloque de App), tanda
  `espera`.
  v10.84.142 (16-oct, READY `dpl_3NsBE5PgVM8bEsnjnNa8zEpg8mqF`, commit `efa2a44`; vuelta atrás: promover `dpl_91tDTAaLRo9vZVyLx9hUbuKgERLS` (el código de
  v10.84.141) o `git revert efa2a44`; la base no cambió; candado 2268 de 2268 (32 nuevas), de a 4, 14.8 min, a la primera y sin inestables). «Dinero en Proceso» (`WIPDashboard`, 17/40): lo listo que espera al
  cliente va aparte de lo que está en proceso (`esperaAlCliente`), sin lectura no dice «$0», días en la etapa, teclado, AA; «En Stock» y lo cancelado ya no
  suman. Banco `gen-wip.mjs`, tanda `wip`.
  v10.84.141 (16-oct, ~21:42; READY `dpl_GkN7WBuX8PwaUZZQPFMAzP82yDrd`, commits `fe3ed20` (140), `ca13734` (141) y `3435867`; vuelta atrás: promover
  `dpl_ECBRhjRons3AWv25hxdHnhmtCx1Q` (el código de v10.84.139) o `git revert 3435867 ca13734 fe3ed20`; la base no cambió; candado 2236 de 2236, de a 4).
  🔑 **Lo atrasado** (v10.84.140, Marcelo 16-oct): la orden LISTA (Salidas o recibida de maquila) «En espera: el cliente no ha pedido factura» no está
  vencida: `vencidaAhora` (lo de hoy: calendario «Espera al cliente», «Con retraso hoy», «Vencidas», fichas, filtro «Retrasos») y `entregadaATiempo`
  (Analytics: a tiempo si quedó lista a tiempo y esperó la factura; la pausa se lee de la bitácora). Toda pantalla nueva que diga «vencida» o «a tiempo»
  usa esas dos. v10.84.141: «Aplicar saldo» (Corona) ya no promete descubierto (la base no lo deja). Pendiente de Marcelo: las 45 entregas listas a
  tiempo sin la pausa (¿cuentan a tiempo?).
  v10.84.139 (16-oct, ~19:51; READY `dpl_Gqc4jUaXVsSsoz8ARuBYEUk1hFY7`, commits `1a5da83` (136), `48d5ad3` (137), `3b5ef93` (138) y `1c04b4e`
  (139), subidas juntas; vuelta atrás: promover `dpl_7VmAzMK28kCahmAvT9q4iv7YgGzo` (el código de v10.84.135) o `git revert 1c04b4e 3b5ef93 48d5ad3 1a5da83`;
  candado 2203 de 2203, de a 4). Decisiones de Marcelo del 16-oct: «Datos Pendientes (N)» con lo urgente (`datosUrgentes`) y sin dinero en «Cómo va la
  planta» para Lupita y Karla; la Torre pide la fecha sólo de lo que ya corre en la planta (`YA_EN_LA_PLANTA`); la hoja impresa en dos hojas legibles
  cuando en una la letra bajaría de 7 pt; Corona dice la factura y la orden de cada movimiento; y 🔑 «Planta» con la ficha de cada máquina, que lee
  `public.maquinas_fichas` (`docs/migrations/v10.84.139_maquinas_fichas.sql`, aplicada por Marcelo en el editor el 16-oct ~20:05 y verificada: 7 fichas, sólo
  produccion y admin, sin borrar).
  v10.84.135 (16-oct, ~18:30; READY `dpl_Gh8azoGrkECu1Z2YbhG769eygKKk`, commits `e178ca4` (v10.84.134) y `47b0f16` (v10.84.135), subidas
  juntas; vuelta atrás: promover `dpl_3cmfMaXxW515Zm77roTB6JMxHhnq` (el código de v10.84.133) o `git revert 47b0f16 e178ca4`; la base no cambió; candado 2161
  de 2161, de a 4). Dos de las decisiones de Marcelo del 16-oct: el Despertador se vuelve a abrir en el día («Tus pendientes de hoy», el sol junto a la
  campana: `WakeupModal` con `repaso`, sin SI ENTIENDO ni registro) y los avisos de una misma orden van juntos (`NotificationTray`, `grupos`). Siguen, en ese
  orden: Datos Pendientes, Torre, hoja en dos hojas, negativos, Corona, «Planta» con fichas de máquina.
  v10.84.133 (16-oct, ~17:44; READY `dpl_yxVxYtzVYXcD9ymDguw7qmtE2grV`, commit `33cf302`; vuelta atrás: promover
  `dpl_cbHFNwGP7HBTy1LCozYjCwaPQrMH` (el código de v10.84.132) o `git revert 33cf302`; la base no cambió; candado 2151 de 2151, de a 4). La lista de Órdenes
  de Compra (`OrdenesCompraView`, 24/40): sin lectura no dice «no hay» (`leido`), cada OC se abre con el teclado, pestañas, tintas; banco `gen-oc-lista.mjs`
  (la tanda `oc` es otra: el folio de la OC). 🔑 **Decisiones de Marcelo del 16-oct** (las «Para Marcelo» de la 123 a la 131): en el CHANGELOG, entrada de
  v10.84.133; lo que falta hacer de ellas va en ese orden (Despertador reabrible, avisos por orden, Datos Pendientes, Torre, hoja en dos hojas, negativos,
  Corona, «Planta» con fichas de máquina).
  v10.84.132 (16-oct, ~16:55; READY `dpl_DBaaQWCCTjH67p3QTyXJvm3CSFTP`, commit `31db72a`; vuelta atrás: promover
  `dpl_ARh2xzQvA6XdwqVDz8ocWyBJjaru` (el código de v10.84.131) o `git revert 31db72a`; la base no cambió; candado 2141 de 2141, de a 4). «En espera» sin una
  lectura buena (`lectura.ok`) ya no dice «Nada en espera» con su palomita (la regla 12); probado con la app real en `tests/recorrido/lectura-falla.mjs` (B).
  v10.84.131 (16-oct, ~15:21; READY `dpl_3KEURpCVd7j5SnJLuhBum8F2PpNp`, commit `d3550f9`; vuelta atrás: promover
  `dpl_HunvwAhy2NtmwFKPEqvqeFjgH35o` (el código de v10.84.130) o `git revert d3550f9`; la base no cambió; candado 2141 de 2141, de a 4). La undécima pasada
  de `/impeccable critique`: **el Apartado Corona** (`CoronaModal`, 21/40): 🔑 una lectura fallida de los saldos o del historial ya no dice «nadie tiene
  saldo» (`lecturaClientes`, `lecturaLedger`, `FallaDeCorona`; es dinero de los clientes); el historial por un camino (`leerLedger`: leyendo no es vacío, la
  respuesta vieja no pisa); en palabras (`MODO_DE_COBRO`, `TIPO_CORONA`) y el dinero «−$1,200.00» (`pesosCorona`); sin raya lateral. Banco `gen-corona.mjs`.
  v10.84.130 (16-oct, ~14:16; READY `dpl_3eHinTFmGrgCXxCkSGNqs6We5hvL`, commit `94d4e8c`; vuelta atrás: promover
  `dpl_GFDumMRnxdLdYUBX2VMkzrADKoRp` (el código de v10.84.129) o `git revert 94d4e8c`; la base no cambió; candado 2125 de 2125, de a 4). La décima pasada
  de `/impeccable critique`: **el Inventario Cuadra** (`InventoryModal`, 22/40): 🔑 cada lectura por su lado (`Promise.allSettled`, `lectura`): la que falla
  lo dice en su pestaña con «Reintentar» (`FallaDelInventario`; antes «Sin productos en stock · Da de alta tu primer producto»); los movimientos en español
  (`TIPO_DE_MOVIMIENTO`); quitar del catálogo pregunta en la tarjeta (sin `confirm()`); diálogo con pestañas; tintas. Banco `gen-inventario.mjs`.
  v10.84.129 (16-oct, ~13:17; READY `dpl_7SQWYZ5j7RpEjv95iko3qvQRooaa`, commit `2c43a07`; vuelta atrás: promover
  `dpl_4DXgvwAVWVw6j5dKV5CuHZ8pJMnE` (el código de v10.84.128) o `git revert 2c43a07`; la base no cambió; candado 2104 de 2104, de a 4). La novena pasada de
  `/impeccable critique`: **la hoja impresa de la orden** (`PrintOrder`, 25/40): 🔑 se mide COMO SE IMPRIME (tanda `hoja`: el CSS de impresión, el ajuste a
  una hoja y el PDF Carta; letra efectiva = tamaño × zoom): nada de menos de 10 px, grises de `#444` para arriba (aguanta la fotocopia), lo elegido en
  negritas (`.opt`), la entrega de 15 px; compacta (Pantones en un renglón, la distribución de dos en dos, el vendedor con el cliente) y el ajuste a una
  hoja (`pfFit`) primero achica las fotos y sólo después la letra; la ventana para elegir la copia es un diálogo. Banco `gen-hoja.mjs`.
  v10.84.128 (16-oct, ~12:10; READY `dpl_5JPGWF76ebTQnhSnmEEmZb2gzvrT`, commit `769517b`; vuelta atrás: promover
  `dpl_87DHmFiSNUbUS3dmjZdHGwW2WKU2` (el código de v10.84.127) o `git revert 769517b`; la base no cambió; candado 2080 de 2080, de a 4). La octava pasada de
  `/impeccable critique` de la mañana: **el Despertador** (17/40): 🔑 cada pendiente es un botón y el que se toca se abre al escribir SI ENTIENDO (la regla de
  Marcelo se queda: sólo se cierra escribiendo la frase y queda el registro); la frase sin signos, acentos ni espacios, y si se desvía lo dice; App lo arma
  con una lectura BUENA (`lectura.ok`: si la primera fallaba, ese día no salía); `role=dialog`, el Tab no se sale; Dirección por persona («Con Gerardo · 3»);
  `log_wakeup_ack` revisa su error. Banco `gen-despertador.mjs` (con las líneas de App que lo arman) y tanda `despertador`.
  v10.84.127 (16-oct, ~10:59; READY `dpl_E88PBu4bW5MkwcqpRWERKNaj82Cu`, commits `2b2e585` (v10.84.126) y `89a9ff9` (v10.84.127), subidas juntas;
  vuelta atrás: promover `dpl_JA4QxAWrv6Ej2A1yU3rcB5fjnbKR` (el código de v10.84.125) o `git revert 89a9ff9 2b2e585`; la base no cambió; candado 2053 de 2053,
  de a 4). La sexta y la séptima pasadas de `/impeccable critique` de la mañana: v10.84.127 **los avisos** (19/40): tocar un aviso abre su orden, «Borrar
  todas» pregunta, la base de los avisos revisa su `error` y App sabe si los leyó (`avisosLeidos`; sin lectura, «No se pudieron leer los avisos ·
  Reintentar»), y la bandeja es una ventana con teclado. v10.84.126 **la Torre de Control** (23/40): «detenidas» es trabajo parado; los datos por capturar
  (`no_date`, `no_price`) van aparte y sin alarma; sin lectura, sin cifras. Bancos `gen-torre.mjs` y `gen-avisos.mjs`, tandas `torre` y `avisos`. 🔑 El
  Despertador NO pide fechas ni precios por capturar: los salta desde v10.58.63 (`SKIP_KEYS`).
  v10.84.125 (16-oct, ~09:58; READY `dpl_JA4QxAWrv6Ej2A1yU3rcB5fjnbKR`, commit `cf3fc8a`; vuelta atrás: promover
  `dpl_4Hp8e88VBWFBsd1wbdQbNQdx2mAA` (el código de v10.84.124) o `git revert cf3fc8a`; la base no cambió; candado 2021 de 2021, de a 4). La quinta pasada
  de `/impeccable critique` (Marcelo, 16-oct por la mañana: «sigamos con más»): **«Todas»** (22/40): 🔑 `VistaTodas` pinta de 40 en 40 (antes las 1002 de
  golpe: 1.1 s y 137,000 px), las activas primero (`ordenDeTodas`; antes las urgentes de hace meses arriba), el filtro por estado con su cuenta y sin
  lectura, sin cifras. Compartido: en la ficha (`OCard`, `ProgressBar`, `StageFlowButtons`) la etapa, el teléfono, el avance y «Prod · Pre-p» en tinta.
  Banco `gen-todas.mjs` (1002 órdenes) y tanda `todas`.
  v10.84.124 (16-oct, ~06:01; READY `dpl_4sTqCaJTnzWsJq5P22ZpMT7Ca9SX`, commit `c8a9b57`; vuelta atrás: promover
  `dpl_BXpWxSZYYhLFsCqqU1TAhDG4biY4` (el código de v10.84.123) o `git revert c8a9b57`; la base no cambió; candado 2005 de 2005, de a 4). La cuarta
  pasada de `/impeccable critique` de la noche: **el «Dashboard»** (con el que abren casi todos; 20/40, snapshot
  `.impeccable/critique/2026-10-16T11-42-47Z__src-app-jsx-dashboard.md`): 🔑 las etapas vacías son rieles de 36 px y las que tienen órdenes ocupan el ancho
  (a 1366 la primera pantalla eran cinco columnas vacías; `EtapasDelFlujo`); el resumen dice «Últimos 7 días · Ingreso (lo entregado) · Con retraso hoy»
  (decía «Facturado» a lo entregado); sin lectura, sin cifras; el aviso de las quietas dice cuáles. Compartido: en `OCard` el nombre del cliente ya no se
  traga el clic (era zona muerta en la compacta), la compacta sin su etiqueta de etapa y la fecha vencida en tinta; `FirstTimeHint` con AA. Banco
  `gen-dashboard.mjs` y tanda `dashboard`.
  v10.84.123 (16-oct, ~04:45; READY `dpl_JE8bsZnjQXvzHuLJe2xgUox71L9R`, commit `359227b`; vuelta atrás: promover
  `dpl_6kQMnCSqhA5tG3rTvuXAHxiKx4ht` (el código de v10.84.122) o `git revert 359227b`; la base no cambió; candado 1985 de 1985, de a 4). La tercera
  pasada de `/impeccable critique` de la noche: **«Datos Pendientes»** (Lupita y Karla; «Salud Operativa» para Dirección, la misma vista,
  `OperationalHealthView`; 20/40, snapshot `.impeccable/critique/2026-10-16T10-29-04Z__src-app-jsx-datos-pendientes.md`): 🔑 para Lupita y Karla, primero
  lo que pueden completar (sin precio, datos incompletos) y luego «Cómo va la planta»; Dirección conserva su orden; la prioridad del día sólo entre
  vencidas, urgentes o estancadas; **sin una lectura buena no dice que todo está bien** (App le pasa `leido`; antes, sin órdenes leídas, también le
  ofrecía a Dirección cancelar como huérfanas todas las OC); teclado, AA, «Ver las N». Banco `gen-salud.mjs` y tanda `salud`. Las decisiones de fondo
  (si ven la planta, el pulso, «Datos incompletos» por orden), en su entrada del CHANGELOG.
  v10.84.122 (16-oct, ~03:47; READY `dpl_3h5YP5eAnR7UKabuMrF4VDrLEpuT`, commits `9014986` (v10.84.120), `98e5cc4` (v10.84.121) y
  `47a996f` (v10.84.122), subidas juntas; vuelta atrás: promover `dpl_oT8axpPAFH6arZzU3gxMWKYozZwJ` (el código de v10.84.119) o
  `git revert 47a996f 98e5cc4 9014986`; la base no cambió con estas tres; candado 1954 de 1954, de a 4). Las dos pasadas de `/impeccable critique`
  de la noche del 16-oct (encargo de Marcelo antes de dormir). v10.84.122: **«Entregas»** (24/40, snapshot
  `.impeccable/critique/2026-10-16T09-29-58Z__src-app-jsx-entregas.md`): las fichas son botones (se llega con el teclado), cambiar la fecha es una
  ventana de la app (`CambiarFechaVentana`: sin `alert()`, Esc y el fondo no tiran el motivo escrito, la misma fecha lo dice, sobre la orden viva), se
  lee (12 px) y retrasada y urgente van con su palabra; banco `gen-entregas.mjs` y tanda `entregas`. v10.84.121: **«Planta»** (30/40, snapshot
  `.impeccable/critique/2026-10-16T08-42-02Z__src-plano-planoplanta-jsx.md`): las cotas (cuánto queda libre a cada lado de la pieza elegida,
  `holguras` en `src/lib/plano.js`), la elegida encima, un solo primario y «Cómo se usa». v10.84.120: los letreros del plano se leen (como en un
  mapa; el nombre de un área tapado no se dibuja).
  v10.84.119 (16-oct, ~02:15; READY `dpl_oT8axpPAFH6arZzU3gxMWKYozZwJ`, commit `37f01e6`; vuelta atrás: promover
  `dpl_DaGvSb4ssFZDN459JGAfm4tA4joA` (el código de v10.84.118) o `git revert 37f01e6`; candado 1926 de 1926). v10.84.119: 🔑 **«Planta»**, el plano
  de la planta baja para que Gerardo acomode las máquinas (mover, girar, agregar con medidas, versiones en `public.plano_versiones` —aplicada el 16-oct
  ~02:45 por Marcelo en el editor SQL—, la hoja a 1:100); módulo diferido en `src/plano/`, tanda `plano`.
  v10.84.118 (15-oct, ~20:16; READY `dpl_AegbgGoZJFC644qgesucgTJBSgF2`, commit `f1c96ea`; vuelta atrás: promover
  `dpl_2vfdJjkfGcuq8yfdUarzku2hJE9k` (el código de v10.84.117) o `git revert f1c96ea`; la base, de CobranzaFlow, se queda; candado 1842 de 1842).
  v10.84.118: 🔑 **«Corregir precio» también de lo ya foliado sin timbrar, por la puerta de la base** (la entrega 2 de CobranzaFlow, v3.7.1010:
  `corregir_precio_revisar` al abrir y con cada precio, `corregir_precio_orden` al guardar, con lo que se vio; en ese camino la app no anota ni
  avisa: lo hace la base). A Karla la forma le cierra también la foliada sin precio. Prueba con la app real: `tests/recorrido/corregir-foliada.mjs`.
  v10.84.117 (15-oct, ~19:06; READY `dpl_AziX4VJjjW7USVsT9stuDnGs9DfN`, commits `bb242f8` y `99af6ad`; vuelta atrás: promover
  `dpl_HbuMvovfykKPDvW4yoYUNsazLXDm` (el código de v10.84.116) o `git revert 99af6ad bb242f8`; la base no cambió; candado 1813 de 1813, de a 2).
  v10.84.117: **Karla recibe también la maquila que Lupita no marcó como enviada** (Marcelo, «punto 4, sí»). 🔑 `tests/consola.mjs` (`deVite`): el
  canal de recarga en caliente de Vite no es un error de la app (frenó el primer candado de la 117 por can-13, que sí pasaba).
  v10.84.116 (15-oct, ~17:36; READY `dpl_8MVqWgXSAvfQaHcLPXkLV31RoNgy`, commit `9990d27`; vuelta atrás: promover
  `dpl_D4PcRr8hrVZfqmee7FVQfWbyMcBW` (el código de v10.84.115) o `git revert 9990d27`; la base no cambió; candado 1808 de 1808, de a 2).
  v10.84.116: **Karla recibe la maquila completa que ya llegó** («En la planta» → «Con el maquilador» → «Recibir de maquila», «Más» del detalle y
  la OC; con su precio al cliente y su costo; aviso a Lupita o al vendedor que la lleva). 🔥 El recorrido `karla-planta` estaba roto desde v10.84.93
  (buscaba «Folios»): corregido.
  v10.84.115 (15-oct, ~16:22; READY `dpl_BNKmkeUxLJe4x8j7iWQPRowd1tk7`, commits `0ce952e` y `6756c4e`; vuelta atrás: promover
  `dpl_BDNShWcGEerrtF9Q9ZqyHRUyuNQv` (el código de v10.84.114) o `git revert 6756c4e 0ce952e`; la base no cambió; candado 1789 de 1789, de a 2).
  v10.84.115: **«Corregir precio» avisa a Dirección y a quien capturó la orden** (con el antes, el después sin IVA y el porqué; fuera de horario
  se dice), **a Karla la forma le cierra un precio ya capturado** (`precioBloqueadoParaKarla`), **la forma no regresa una corrección**
  (`_precioAlAbrir`), el UPDATE con sus condiciones, «¿tecleaste el total con IVA?» y «Capturar precio» con quién. 🔥 Los candados de esa
  tarde se caían por la PC (MSI Center acaparaba los puntos UDP; ver la memoria `msi-center-desactivado`): se desactivó y se reinició.
  v10.84.114 (15-oct, ~14:00; READY `dpl_Gaucvk5B38HLxSNajfGfmjyxnXqN`, commit `4082c86`; vuelta atrás: promover
  `dpl_6QVwFYsHtuwtsrzsXDERuNE3A1iE` (el código de v10.84.113) o `git revert 4082c86`; la base no cambió; candado 1761 de 1761, de a 2 tandas).
  v10.84.114: 🔑 **«Facturar por partes» antes de Salidas, a la vista** («Más» del detalle, el «⋯» de la ficha y una liga fija en el folio
  anticipado; la base lo acepta desde v10.84.89, cada parte como folio anticipado). Uno u otro con el folio anticipado.
  v10.84.113 (15-oct, ~13:26; READY `dpl_6QVwFYsHtuwtsrzsXDERuNE3A1iE`, commit `3168cb2`; vuelta atrás: promover
  `dpl_w2NYecCBegzE5bdmt7GmYmmi5ZnD` (el código de v10.84.112) o `git revert 3168cb2`; la base no cambió; candado 1749 de 1749, de a 2 tandas).
  v10.84.113: 🔑 **Lupita cancela una orden en cualquier etapa si no tiene nada facturado** (`cancelaLaSecretaria`, el detalle y su ficha; lo
  facturado sigue siendo de Dirección: la base lo frena) y **«Cancelaciones» cancela completo, como el detalle** (`src/lib/cancelarEnLote.js`,
  tanda `cancelaciones`: la fila de la máquina antes de la RPC, el historial, el comentario y los avisos; P-0629 se había cancelado sin avisarle a Gerardo).
  v10.84.112 (15-oct, ~12:40; READY `dpl_G3tGyjWBhkdq2mBPuR5V2CY6AvS5`, commits `13be798` y `4efe555`; vuelta atrás: promover
  `dpl_FYfMwjktK433SkhqwSwjpJL3Jmaa` (el código de v10.84.111 con el candado nuevo) o `git revert 4efe555 13be798`; la base no cambió; candado 1726 de 1726, de a 2 tandas).
  v10.84.112: 🔑 **Karla corrige el precio de una orden antes de facturarla** («Corregir precio» junto al subtotal de «Asignar folio y entregar» y en
  «Más» del detalle; `puedeCorregirPrecio`: Dirección y Karla, sólo lo que todavía no se factura). La parte de la base va en `src/lib/corregirPrecio.js`
  (relee la orden, cuenta partes y plan matriz, guarda en su columna CON QUIÉN, `last_edited_*`, y confirma que se guardó; tanda `corregir`). El caso:
  P-0600 de PRIME PET ($40,000 → $60,500) para ligar F-180 ($70,180, timbrada sin orden). Lo ya facturado no se corrige aquí: CobranzaFlow revisa el
  diseño (su parte es de base). 🔑 **«REIMPRIMIR» es para producción** (`pideReimprimir`): en Salidas y en la maquila recibida ya no se le pide a
  Gerardo (la base marca `needs_reprint` con cualquier cambio de precio tras imprimir; la marca se queda como dato).
  v10.84.111 (14-oct, ~16:38; READY `dpl_34uiRk7jQcV31LH2MUvEK31fioBV`, commits `79138a3` y `56edbf9`; vuelta atrás: promover
  `dpl_44WaAaTqwZC6tuSfyBRqgjHbjAZq` (el código de v10.84.110) o `git revert 56edbf9 79138a3`; la base no cambió; candado 1676 de 1676, de a 2 tandas en 25 min).
  v10.84.111: **el redondeo hacia arriba de una orden repartida en muchas facturas lo absorbe una factura** (una nueva o una ligada que siga cuadrando;
  si ninguna puede, frena como la base); un solo cálculo (`montos`) para el cuadre, el tope, la vista previa y lo que se manda. Hotsson quedó ligado
  por Karla a las 15:26 (OC-0966, las 11). `npm run recorrido` ya conoce las lecturas del plan matriz.
  v10.84.110 (14-oct, ~15:15; READY `dpl_FXahvNDBa46jhhNYPVuEBPxU1wbo`, commit `e3c6ccb`; vuelta atrás: promover
  `dpl_6EPzTnsoKZtykcRu9CQeCgNAXyeZ` (el código de v10.84.109) o `git revert e3c6ccb`; la base no cambió; candado 1670 de 1670). v10.84.110: **el plan
  matriz ya no dice «pasa del total de la orden» por centavos de redondeo** (Karla no podía ligar las 11 de Hotsson: «P-0621: $80,370.04»): el tope por
  orden, el «Asignado» y el «Por asignar» suman lo mismo que se manda a la base (`lineaSinIva`, exacto por piezas), y con todas las piezas asignadas los
  centavos de redondeo son «completo». 🔑 **Un banco con precios de centavos exactos no ve el redondeo**: el del plan tiene ahora `hotsson=1` (OC-0966
  como en producción, $80,370 / 658 la pieza).
  v10.84.109 (14-oct, ~13:35; READY `dpl_Hd4jAUTKWjKy7ReWat5WuqMCaZbf`, commit `b08afa1`; vuelta atrás: promover
  `dpl_7XtVjxsbUqi84mKCzkf5noTPk6Bh` (el código de v10.84.108) o `git revert b08afa1`; la base no cambió; candado 1666 de 1666). v10.84.109: **«Traer sus
  piezas de su CFDI» casa también el singular con el plural y por el tipo de la orden** (`src/lib/proponerPiezas.js`, `descripcionDeOrden`: Hotsson, las
  11 facturas de OC-0966 sin teclear piezas). 🔥 **La fuga de memoria de la PC** (13 y 14-oct: los candados fallaban al azar) **era el controlador de la
  gráfica integrada AMD**: cada navegador de Playwright le dejaba memoria retenida; CobranzaFlow la desactivó en Windows el 14-oct (la NVIDIA no se tocó)
  y se reinició. Si vuelve a crecer el comprometido sin dueño, revisar que la AMD siga desactivada.
  v10.84.108 (14-oct, ~12:03; READY `dpl_7XtVjxsbUqi84mKCzkf5noTPk6Bh`, commit `29c1318`; vuelta atrás: promover
  `dpl_9GiYdKA4zD4kSRi773ZM6GWAkRbK` (el código de v10.84.107) o `git revert 29c1318`; candado 1655 de 1655). v10.84.108: **el plan matriz dice a nombre
  de quién salió cada factura y quién la paga** (`public.a_nombre_de_quien`: sólo admin, karla y secretaria; el vendedor ni la pide). Hotsson: CobranzaFlow
  ya pasó a Hotsson el saldo de las 6 (con el OK de Marcelo) y el plan de OC-0966 ofrece las 11 ($132,355.87); v10.84.109 hace que «Traer sus piezas
  de su CFDI» case sus conceptos (el singular y el plural, y el tipo de la orden).
  v10.84.107 (14-oct, ~10:57; READY `dpl_9GiYdKA4zD4kSRi773ZM6GWAkRbK`, commit `1219672`; vuelta atrás: promover
  `dpl_9W5pBYqdSSmpZM89qCSkvzYkEPN5` (el código de v10.84.106) o `git revert 1219672`; la base no cambió con ella; candado 1647 de 1647). v10.84.107:
  **el plan matriz deja hasta 30 facturas por OC** (eran 10, sólo en la pantalla: Hotsson pide 11 en OC-0966). 🔑 **La base:** `public.a_nombre_de_quien`
  (14-oct ~10:40, OK de Marcelo, revisada por CobranzaFlow, ensayada; sólo lee; `docs/migrations/v10.84.108_a_nombre_de_quien.sql`): a nombre de quién
  salió cada factura (su receptor timbrado, o el «CFDI a nombre de» antes de timbrar) y quién la paga; la pantalla va en v10.84.108. Hotsson (Marcelo,
  14-oct, opción 1): CobranzaFlow pasa a Hotsson la deuda de las 6 facturas de OC-0966 hechas a otras razones sociales, y el detalle dice a nombre de
  quién salió cada una.
  v10.84.106 (14-oct, ~09:57; READY `dpl_9W5pBYqdSSmpZM89qCSkvzYkEPN5`, commit `2e0623b`; vuelta atrás: promover
  `dpl_CM9wLhaU6QuNLXEFNoNDabb7txxm` (el código de v10.84.105) o `git revert 2e0623b`; la base no cambió; candado 1642 de 1642). v10.84.106, la pasada 3 de
  la critique (23/40): 🔑 **crear con facturas sin orden pregunta por ellas en las tres puertas** («Asignar folio» de la OC con «Ligarlas en el plan
  matriz» de principal; la vista previa del plan «… de todos modos»); Esc en casillas y celdas; el lector de pantalla con la orden en cada botón y
  celda; «sin IVA». Esa mañana Karla ya ligó F-143 y F-155 en el plan de OC-0960 (completa, sin folios nuevos) y juntó Hotsson en OC-0966.
  v10.84.105 (14-oct, ~07:58; READY `dpl_Gz888dBAaQyYizDymG3xpsocf2MT`, commit `6a046ca`; vuelta atrás: promover
  `dpl_8XXWMSznHyYZkxSnNFXvZuE5Eoxu` (el código de v10.84.104) o `git revert 6a046ca`; la base no cambió; candado 1624 de 1624). v10.84.105: **el plan
  matriz a 1366 deja ver lo que se captura** (3 de 4 órdenes en el banco con dos facturas, con las piezas traídas, con 6 y antes de Salidas; la nota
  de quién paga y lo que falta en un renglón; con 4 facturas o más, columnas de 230 px que se deslizan con la columna de órdenes fija).
  v10.84.104 (14-oct, ~06:40; READY `dpl_88e1G9r3R9HYxW7QYrzWianDA9sv`, commits `08870ae` y `9352ab7`; vuelta atrás: promover
  `dpl_UGenBSHaDaaThiDUfwzwCuaR1e8p` (el código de v10.84.103) o `git revert 9352ab7 08870ae`; la base no cambió; candado 1614 de 1614). v10.84.104,
  la pasada 2 de la critique del flujo de facturas de Karla (25/40): 🔑 **lo que mueve dinero pregunta igual en las dos puertas** («Continuar» de
  «Asignar folio y entregar» pregunta por las facturas sin orden de otro importe, como el folio anticipado; una orden de OC lleva a su OC) y
  **«Facturar a un tercero» dice quién paga** y el otro camino («CFDI a nombre de» en Por Timbrar → Datos → Cambiar, sin escribir en «Razón
  social»). 🔑 **`tests/consola.mjs`**: un recurso de fuera que no cargó (la letra de Google Fonts cuando la red parpadea) no es error de la app.
  v10.84.103 (14-oct, ~04:08; READY `dpl_Er87TotGp5y5MHNX3UqJhHyXnd3u`, commit `e1ebb36`; vuelta atrás: promover
  `dpl_HiRTHUZuE6Fb5xaxcWhLfHPSf4Mm` (el código de v10.84.102) o `git revert e1ebb36`; la base no cambió; candado 1596 de 1596 a la cuarta vuelta: las
  tres primeras frenaron por la máquina, ver `ERR_NETWORK_CHANGED` en el CHANGELOG). v10.84.103: lo menor de la pasada 1 (Karla entra a su cola,
  «Ver también las de un solo producto», «Nueva OC» no se pierde, «Emitir factura por $…») y 🔑 **mover órdenes a una OC con la regla de la base**
  (`puedeMoverAOC`: admin, secretaria y karla, nunca a OC web ni de un solo producto; el vendedor ya no ve «Agregar Producto Existente»).
  v10.84.102 (14-oct, ~01:15; READY `dpl_HiRTHUZuE6Fb5xaxcWhLfHPSf4Mm`, commit `a6284e1`; vuelta atrás: promover
  `dpl_Cy1z8WBt5ggSVLCuaz1Z54iA3rgK` (el código de v10.84.101) o `git revert a6284e1`; candado 1587 de 1587). v10.84.102: 🔑 **«Traer sus piezas
  de su CFDI»** en la columna del plan que liga una factura (`public.conceptos_para_ligar_en_oc` + `src/lib/proponerPiezas.js`, tanda `proponer`):
  PORTLAND de punta a punta sin teclear un número; y el dinero en verde en su tinta en toda la app (`C.okInk`; `C.ok` sobre blanco da 3.05:1).
  v10.84.101 (14-oct, ~00:43; READY `dpl_5J3zDzEbZ9v9uu9nBT8gLyHV4hqS`, commits `f603594` a `d6ad8e0` (v10.84.97 a v10.84.101, subidas
  juntas); vuelta atrás: promover `dpl_G4eTF6PyA96RngFwLwvKxV37Fnr5` (el código de v10.84.96) o `git revert`; la base no cambió con estas cinco; candado
  1562 de 1562). Lo que dejó la pasada 1 de la critique del flujo de facturas de Karla: v10.84.97 **las puertas saben de su OC** (la ficha «OC-0960 ·
  4 órdenes», la OC dice qué facturas sin orden la suman, la orden de una OC lleva a la OC); v10.84.98 🔑 **el plan matriz, una ventana de la app**
  (sin `confirm()`/`alert()`, Esc por el escStack, Tab adentro, el borrador se ofrece dentro); v10.84.99 **el dinero con AA** en la cola y la barra
  de la OC (una acción rellena, `tenueAA` el resto) y `medidaCm` (sin «3×nullcm»); v10.84.100 **el plan se deja ver y confirmar** (todo el alto y
  ancho, vista previa antes de crear, el rechazo de la base dentro, «Nueva / Ya existe», Ctrl+Enter); v10.84.101 **el plan antes de Salidas** (la
  factura nueva que lleva órdenes que no han llegado va anticipada a fuerza; el encabezado de cada columna compacto). 🔥 Un `bs()` mide 40 px de alto
  (táctil): en una tabla densa se le pone `minHeight:28`. **La base:** `public.conceptos_para_ligar_en_oc` (14-oct ~00:45, OK de Marcelo, revisada
  por CobranzaFlow, ensayada 10 de 10; sólo lee; `docs/migrations/v10.84.102_conceptos_para_ligar_en_oc.sql`) para proponer las piezas de una
  factura sin orden desde su CFDI: la pantalla va en v10.84.102.
  v10.84.96 (13-oct, ~23:02; READY `dpl_D8Tv1KgD2HhKhkbhfb3RJqWgjyvC`, commit `60bb12b`; vuelta atrás: promover
  `dpl_9yBjkbL2cYCnpnneFFAhUmWEnpva` (el código de v10.84.95) o `git revert 60bb12b`; la base no cambió; candado 1505 de 1505, de a 2 tandas).
  v10.84.96: 🔑 **un error de lectura no es permiso** (la pasada 1 de la critique del flujo de facturas de Karla, revisor independiente
  21/40, snapshot `.impeccable/critique/2026-10-14T03-21-10Z__…`): sin la lectura de las facturas que el cliente tiene hechas sin orden
  (`list_linkable_invoices_for_order` / `_for_oc`), ninguna de las cinco puertas que emiten un CFDI deja seguir (`SinRevisionSinOrden`:
  «Reintentar» o «Ya revisé en CobranzaFlow»); el folio anticipado lee al abrir y ofrece «Facturar por partes y ligar F-…». Revisado en
  producción sin escribir, 11 de 11. Sigue (aprobado por Marcelo, 13-oct): v10.84.97 (las puertas saben de su OC), v10.84.98 (el plan
  matriz, una ventana de la app) y lo demás de la pasada 1; luego las pasadas 2 y 3 y la guía de Karla con capturas.
  v10.84.95 (13-oct; READY `dpl_BfyAARdigKWyq5YqH5n5ASsb8vMP`, commits `060a402` (v10.84.94) y `9fc2387` (v10.84.95), subidas juntas; vuelta atrás:
  promover `dpl_FsUkjTVAarn83rJVkBf7gdETkvMt` (el código de v10.84.93) o `git revert 9fc2387` y/o `060a402`; la base no cambió; candado 1493 de 1493 (48 nuevas), de a 2 tandas, 23 min, al segundo intento: el primero frenó por `ERR_NO_BUFFER_SPACE` (Windows sin puertos: ~580 conexiones en TIME_WAIT tras los candados seguidos de tres sesiones) en spl-32 y pla-13, que no tienen segunda oportunidad; solas pasaban; se repitió con TIME_WAIT en 68).
  v10.84.95: 🔑 **«Mis Pendientes» dice qué te toca** (`queTeToca`, la regla una vez: «toca» si la ficha le da al rol, ahí, una acción que
  avanza; la tanda del tablero la compara con los botones de cada ficha, rol por rol): fichas sólo para lo que te toca, «Espera a otro»
  plegado (con quién y desde cuándo, «Recordar»), «En el Tablero» y lo pausado en una línea; el menú cuenta lo que te toca; el vendedor ve
  todo lo suyo en curso; sin lectura, el renglón de arriba sin cifras. v10.84.94: **Germán sin arrastrar** («A CTP», «A Procesadora»,
  «Placas Listas» en su tablero y su ficha; la app frena el mantenimiento de preprensa) y **la ficha con una acción rellena** (AA; «Regresar»
  al «⋯»; la merma con nombre). Con esto quedan hechas las recomendaciones de la critique de «Mis Pendientes» (la 5, preguntar antes de
  «Cliente Aprobó», se decidió que no).
  v10.84.93 (13-oct, ~18:37; READY `dpl_3fJVLxRoRBjRwQj8GDzPTCAGor7W`, commit `0abb40a`; vuelta atrás: promover
  `dpl_J5c6ANdo1AuerwYsheg15csjZh6C` (el código de v10.84.91) o `git revert 0abb40a`; la base no cambió; 1447 pruebas, de a 2 tandas).
  v10.84.93: **Karla con UNA cola** (su «Pendientes» abre Folios y cuenta lo que tiene por foliar; ya no hay «Folios» aparte; Folios sin
  lectura buena no presume cero) y **descargar el archivo ya no propone borrarlo** (se fue el borrado desde el detalle y su permiso
  `delete_file`; borrar a propósito, en «Archivos»). La tanda `sesion` (la app real) ahora puede traer filas o fallar al leer una tabla
  (`s.filas`) y prueba el menú de cada rol.
  v10.84.91 (13-oct, ~17:57; READY `dpl_H9dAw2HPjr6KagmQQzAVyGUFmVMY`, commit `5c5df72`, la pantalla en `6bf0057` y `03ebdf1`;
  vuelta atrás: promover `dpl_DvkAFCUkdVXHDPbhvy3KgQdaJB4g` (el código de v10.84.92, que funciona con la base migrada) o `git revert 03ebdf1
  6bf0057`; 1442 pruebas, de a 2 tandas). v10.84.91: 🔑 **la CATEGORÍA del trabajo** (`orders.categoria`, lista cerrada de 12 + «Otro» en
  `src/lib/categorias.js`): la forma la sugiere por el nombre y la pide (obligatoria), Analytics da el ingreso por categoría (antes, 596
  barras de nombres escritos a mano). La base (aplicada el 13-oct ~17:27 con el OK de Marcelo, ensayada: la transacción entera en menos de un
  segundo): la columna con su CHECK, el disparador que la pone si llega vacía, 786 órdenes clasificadas, la venta de inventario sin categoría
  (es un canal), y sin «🔴 ATRASADA · » en las 37 importadas; 🔥 `orders` da permiso de UPDATE por columna: una columna nueva que la app
  escribe necesita su `GRANT UPDATE (columna) ON public.orders TO authenticated` (sin él, guardar y crear fallan). Tanda `categorias`.
  v10.84.92 (13-oct, ~16:55; READY `dpl_FryCgzsXKSbpuDa3YS2MZUGR3Jbt`, commit `778865d`; vuelta atrás: promover
  `dpl_E7BfWiHuCgx57rkPTjo5bCScABjq` (el código de v10.84.90) o `git revert 778865d`; la base no cambió; 1407 pruebas, de a 2 tandas). v10.84.92:
  🔑 **quién paga, a la vista en el plan matriz** (el caso Hotsson de Karla y Genaro: una OC en 7 facturas a 7 razones sociales). Regla de
  Marcelo (13-oct): **el saldo se queda con el cliente que pidió el producto**; el CFDI a otra razón social del mismo cliente se elige en
  CobranzaFlow (Por Timbrar → Datos → «CFDI a nombre de», `set_invoice_facturado_a`, la regla 23 de CobranzaFlow; Karla es CxC). «Facturar
  a tercero» es lo único que cambia quién paga (la factura y su saldo nacen a cargo del tercero): el plan lo dice arriba, cada factura dice
  «Saldo: …» y el botón «Paga: …». Ensayado contra producción con las órdenes de Hotsson: juntarlas en una OC NUEVA (a una OC «simple» no se
  le mete otra orden), plan de 7 facturas a cargo del cliente, «CFDI a nombre de» y la factura urgente hecha antes ligada después: todo
  funciona con la base de hoy. Sigue: v10.84.91 (la categoría; su base, de noche; rama `v10.84.91-categorias`).
  v10.84.90 (13-oct, ~14:35; READY `dpl_qUGQFZxZo3yBzHstXydm1kPKyyTh`, commits `5976ef4` y `334abfc` (+ pruebas `826b08c`, `5301453`); vuelta atrás: promover
  `dpl_7y59AYsgagrsSG1gHa2c7oPrXYcn` (el código de v10.84.89) o `git revert 334abfc 5976ef4`; 1403 pruebas; el candado, de a 2 tandas si la PC va justa de memoria). v10.84.90: el folio anticipado y «Facturar por
  partes», una u otra por orden (la que ya va por partes, en el plan o agrupada no ofrece «Asignar folio anticipado»); 🔑 **«ocupado»
  desde el clic** en cinco diálogos de dinero (`InvoiceModal`, `PreInvoiceModal`, `DeliverOnlyModal`, `PriceCaptureModal`, `BulkSellModal`):
  la ref la ponía un efecto después de pintar y dos clics en el mismo instante mandaban DOS asignaciones (lo vio el candado: inv-29 con la
  máquina cargada). El candado del anticipo en «Dividir» (migración `v10.84.90_candado_del_anticipo_en_dividir.sql`, ensayada en 9 casos)
  APLICADO el 13-oct ~15:52 con el OK de Marcelo (vuelta atrás: `docs/migrations/v10.84.90_vuelta_atras.sql`). Sigue: v10.84.91 (la categoría; su base, de noche).
  v10.84.89 (13-oct, ~12:05; READY `dpl_8JSJ1qNU1wUetDLuhkocx5NeHfwP`, commit `3c0fd92`; vuelta atrás: promover
  `dpl_FxRPNKyZQ4eKceZQhkMzpcMsagj6` (el código de v10.84.88) o `git revert 3c0fd92`; 1390 pruebas). v10.84.89: 🔑 **ligar una PARTE a una
  factura que ya existe** (Karla: F-143 y F-155 de PORTLAND cubren, cada una, un pedazo de los 4 stickers de OC-0960): el plan matriz de la
  OC liga por columna («Ya tiene factura: ligarla», «Lo que falta»; la base: `oc_invoice_split_groups.ligada`, migración
  `v10_84_89_ligar_en_el_plan_de_la_oc`, revisada por CobranzaFlow y ensayada); 🔒 el candado del anticipo también en el plan; cancelar un
  grupo ligado lo DESLIGA; «Asignar folio» de la OC avisa de las facturas sin orden; «Facturar por partes» abre antes de Salidas (folios
  anticipados a fuerza) y la pregunta de anticipos del folio anticipado lleva ahí. Tanda nueva `plan`. Sigue: v10.84.90 (el candado del
  anticipo en «Dividir»), v10.84.91 (la categoría del trabajo, aprobada; su base en la noche).
  v10.84.88 (13-oct, ~07:26; READY `dpl_2DcHS8KJ5WjPTDLFRiDp8P2Zv8dF`, commit `d685294`; vuelta atrás: promover
  `dpl_Bdbt2wszqR2STA9tSGpNdxoVqBiX` (el código de v10.84.87) o `git revert d685294`; la base no cambió; 1345 pruebas). v10.84.88: sin chips
  que nunca cuentan en «Mis Pendientes» y las guías de Gerardo con sus botones (tanda nueva `chips`, sin navegador).
  v10.84.87 (13-oct, ~06:47; READY `dpl_4JxCji5vx6dnqnw8cWYfuihB4fWh`, commits `cc7baf0` (v10.84.86) y `8426846`; vuelta atrás:
  promover `dpl_utDqiGqNHEeHLXoFLzx484DTxwBf` (el código de v10.84.85) o `git revert 8426846 cc7baf0`; la base no cambió; 1339 pruebas).
  v10.84.87: **«Mis Pendientes»** (su critique, revisor independiente **17/40**, snapshot `.impeccable/critique/2026-10-13T12-33-38Z__…`):
  🔑 `StageFlowButtons` pone `escudoDeClics` antes de cada acción (en vivo, un doble clic en «Validar Producción» de P-0633 validó también
  P-0632); sin lectura buena no dice «Sin pendientes»; el menú cuenta las activas; guías falsas corregidas. Lo de diseño quedó para Marcelo
  en el CHANGELOG («Te toca / Espera a otro», las dos colas de Karla, «A CTP» para Germán, los colores de la ficha). v10.84.86: la venta de
  inventario por su folio fiscal y OC (no su uuid). v10.84.85: cada barra de Analytics despliega sus órdenes.
  v10.84.84 (13-oct, ~05:30; READY `dpl_CvSY87pmA6izxSqEhXvu4c8HfZeR`, commit `bd60203`; vuelta atrás: promover
  `dpl_9JWkMHdRsad5UCkdjcAVyxdM19sv` (el código de v10.84.83) o `git revert bd60203`; la base no cambió; 1326 pruebas). v10.84.84: **Analytics
  dice qué cuenta y de qué periodo** (los P1 de su critique): UN ingreso (lo entregado por su fecha de entrega, día de México,
  `precioVenta`), un periodo para todas las pestañas con la comparación contra uno del mismo largo, cada cifra con su base, la utilización
  contra los días hábiles del periodo y sin Empaque. Tanda nueva `analytics` (34, el reloj del navegador fijo). Lo hice en la noche del
  13-oct (Marcelo: «sigue mejorando el app toda la noche con /impeccable critique»).
  v10.84.83 (13-oct, ~00:23; READY `dpl_2pvXX3Joymffkm5WeRA9qhcZSw8S`, commits `06e9183` y `80a53a2` (dos pruebas de reloj); vuelta
  atrás: promover `dpl_fQFgBhcsCyvVMPfEB74b3DF7xGof` (el código de v10.84.82) o `git revert 06e9183`; la base no cambió; 1292 pruebas).
  v10.84.83: **«Archivos» sin borrado en masa** (el P1 de la critique de Analytics, revisor independiente 14/40; snapshot
  `.impeccable/critique/2026-10-13T05-07-59Z__src-app-jsx-analytics-productos-por-ingreso.md`): el archivo de impresión es el historial
  (decisión del 12-oct), así que borrar UNO abre la ventana de la app que dice cuál (orden, cliente, etapa, archivo, peso) y lo que pasa se
  dice con el `Toast` (🔑 un componente de módulo monta el suyo; nunca `confirm()`/`alert()`). `StorageTab` lo ven Dirección (Analytics) y
  Pre-prensa y Germán («Archivos»). **Sigue: los tipos de producto** (Marcelo, 12-oct: una categoría nueva aparte, de lista cerrada, que
  alimenta Analytics; «Venta de inventario» como canal; quitar «🔴 ATRASADA · » de las 37 importadas; cambio de base, se ensaya primero).
  Pendiente de Marcelo: ¿quitar también la pregunta del detalle de borrar el archivo después de descargarlo?
  v10.84.82 (12-oct, ~22:22; READY `dpl_6nNC2NSqt5b2Zus8USkVbBNYzSdK`, commit `68a6d85`; vuelta atrás: promover
  `dpl_13xeMsi8WqBMdZvVY3bKR1LNcuiF` (el código de v10.84.81) o `git revert 68a6d85`; la base no cambió; 1265 pruebas). v10.84.82: **la forma
  de la orden en UNA sola forma** (Marcelo, 12-oct, la «A» de un análisis de 90 días: sin «Sencillo / Avanzado»; una descripción que crece; el
  orden de la hoja impresa con la imagen arriba de las especificaciones, que se pliegan con su resumen y empiezan abiertas) y **Replicar sin
  el precio de otra cantidad**. 🔑 Plegar recorre la página: el segundo clic de un doble clic (`detail ≥ 2`) no cuenta 350 ms. `ClientInput`
  ya no cierra su lista al volver al campo en menos de 200 ms.
  v10.84.81 (12-oct, ~20:10; READY `dpl_6eqAswERNucuxWEVXCn5tSJoqqvE`, commits `e472807` y `f6fb96d` (el candado); vuelta atrás: promover
  `dpl_CyKMYt7Y56LrpyYWc7RpT5dZRhBp` (el código de v10.84.80) o `git revert e472807`; la base no cambió; 1231 pruebas). v10.84.81: **la
  TERCERA revisión independiente de OrderForm (29/40): la forma queda CERRADA por las 3 pasadas (22 → 28 → 29)**. Su P1: «P-… creada» quedaba
  fuera de la pantalla porque el foco la traía con el desplazamiento suave de la app (regla 19c: lo que confirma va con `behavior:"instant"`).
  El cliente con su identidad (el RFC del elegido con candado en las dos puertas, el nombre que ya existe con otro RFC no se liga callado, el
  cliente de la OC), el teclado (`useDevolverFoco`) y los menores. La tanda `orden` va en dos (`orden` + `orden-2`) y su banco copia el
  estilo global de App. Pendientes de Marcelo: los modos Sencillo/Avanzado y el orden, y el precio de Replicar con otra cantidad (hechos en v10.84.82).
  v10.84.80 (12-oct, ~17:30; READY `dpl_GdFpLzQB6rdB8LQvMoJrLQaiKt4W`, commit `b2f826b`; vuelta atrás: promover
  `dpl_6JsC58NzJ3dxqno6vVAcSPuN8zn7` (el código de v10.84.79) o `git revert b2f826b`; la base no cambió; 1179 pruebas). v10.84.80: **la
  segunda revisión independiente de OrderForm (28/40, un P1 y cuatro P2)**: el cliente no se mezcla (🔑 en «¿ya existe?» elegir pone al
  cliente COMPLETO en la forma y no crea, en las dos puertas: `resolverClienteNuevo` devuelve `cliente`; cambiar el nombre suelta lo del
  anterior), Replicar sin notas ni distribución, 🔑 al crear la forma se queda («P-… creada · Ver · Imprimir · Capturar otra») y editar o
  Cancelar regresan a donde se abrió (`volverDeLaForma`), vendedor (lista) y precio junto a tipo/cantidad/entrega, y el teclado. 🔥 La app
  real encontró hooks de App después de sus `return` tempranos (React #310 al entrar): regla 19b y la tanda `hooks`. Sigue la tercera
  revisión independiente (hecha: 29/40, ver v10.84.81).
  v10.84.79 (12-oct, ~14:28; READY `dpl_Gq5TmDVv3Gm1SYxonyd7MyKdXiVU`, commit `11c0140`; vuelta atrás: promover
  `dpl_4dmg5XSrao5DAovfBgzv1GskQwrT` (el código de v10.84.78) o `git revert 11c0140`; la base no cambió; 1135 pruebas). v10.84.79: **el
  reacomodo de OrderForm**: lo esencial en la primera pantalla de la laptop, dos columnas desde 1150 px de forma (1040 en «Specs»; 🔑 un
  solo árbol para los dos acomodos, sólo cambia el CSS), «Más de esta orden» para lo que se usa poco, `VIEW_MAXW.form` 1212 (con 820 las
  dos columnas nunca salían) y el menú lateral que se pliega solo abajo de 900 px. 🔑 **El banco de la forma copia de App el contenedor y
  el menú lateral** (`gen-orden.mjs`): con uno propio medía otra pantalla. Sigue la segunda revisión independiente de la forma.
  v10.84.78 (12-oct, ~12:55; READY `dpl_4mBCBWBsDXFUYJwXXJx4D4AMQ8us`, commit `d08a1f1`; vuelta atrás: promover
  `dpl_3RM7998GgLVsCFmrMJgCtn1qQGWr` (el código de v10.84.77) o `git revert d08a1f1`; la base no cambió; 1111 pruebas). v10.84.78: **los P2
  de la critique de OrderForm**: salir con algo capturado pregunta (decisión de Marcelo; 🔑 una forma larga se registra en `FORMA_ABIERTA` y
  todo lo que la cambia pasa por `salirDeLaForma`), Replicar sólo llena lo vacío, los números se ven como se escribieron, teclado
  (`ClientInput` es combobox: cinco pantallas), y AA medido texto por texto (🔑 `wnTx`/`okTx` para texto sobre el gris `C.sf`).
  v10.84.77 (12-oct, 11:11; READY `dpl_BdXffMrLRY1xHDnwdxCmS2r2JdNJ`, commit `c65326d`; vuelta atrás: promover
  `dpl_E3uK64f6DW85YVkUQS2m3RJzfwZv` (el código de v10.84.76) o `git revert c65326d`; la base no cambió; 1063 pruebas). **La forma de la
  orden (OrderForm) en `/impeccable critique`: revisor independiente 22/40, 3 P1, los tres hechos en v10.84.77** (snapshot
  `.impeccable/critique/2026-10-12T16-15-36Z__src-app-jsx-orderform-formulario-orden-nueva.md`): guardar con la base que falla ya no
  vacía la forma ni duplica la orden (el rechazo se dice en el pie, en palabras); la × y «Quitar» quitan sin borrar del servidor, con
  «Deshacer»; la orden facturada y el vendedor tienen candados con su porqué, y cambiar precio o cantidad de una facturada pregunta con las
  cifras de su factura. 🔑 **El banco `tests/banco/gen-orden.mjs` COPIA `create` y `update` de App.jsx**: un cambio ahí se prueba solo con
  la tanda `orden`. Decisiones de Marcelo (12-oct): los P1, los P2 y el reacomodo; facturada = «candados con su porqué»; salir con algo
  capturado = preguntar. Siguen v10.84.78 (los P2) y v10.84.79 (el reacomodo), luego la segunda revisión independiente.
  v10.84.76 (12-oct, 08:45; READY `dpl_B6BQ1X73ZZtfy3iMqjNN5uqhnnD7`, commit `04066e6`; vuelta atrás: promover
  `dpl_Cy75fdkUcn6WxypyzzyPEAvsZvAJ` (el código de v10.84.75) o `git revert 04066e6`; la base no cambió; 1021 pruebas). v10.84.76, decisiones
  de Marcelo: 🔑 **el archivo de impresión (`file_url`) ya no se borra** al cancelar ni a los 30 días («así queda un historial»; el
  archivado diario sólo comprime imágenes), y **a Karla se le avisa** cuando una parte vuelve a quedar por facturar.
  v10.84.75 (12-oct, 06:04; READY `dpl_3oPAzD7tBdsGuCULYCZdWGiRztYK`, commit `f8dc11b`; vuelta atrás: promover
  `dpl_AomL8ZDsFoVpH6QNA5gxYW8QNu5U` (el código de v10.84.74) o `git revert f8dc11b`; la base no cambió; 1017 pruebas). **Las puertas de
  cancelar quedan CERRADAS por las tres revisiones independientes: 18 → 27 → 28/40** (snapshots `.impeccable/critique/2026-10-12T*__src-app-jsx-cancelar.md`).
  v10.84.75: los dos P1 de la tercera (el foco en el motivo desplazaba la ventana a 683×384 y escondía lo que cae, mío de v10.84.74; el
  botón de la orden con la factura de su OC decía lo contrario que el cuerpo) y lo barato de sus P2. Lo que queda, en el CHANGELOG.
  **Siguiente de la lista: OrderForm**, luego el plan matriz.
  v10.84.74 (12-oct, 05:21; READY `dpl_FiXNpaiGEN5F7ZpAqabxEyaq5Mk9`, commit `7255dd8`; vuelta atrás: promover
  `dpl_DhXYRqH7TstLZyUk7ryKwqs9i1oZ` (el código de v10.84.73) o `git revert 7255dd8`; la base no cambió; 1006 pruebas). v10.84.74: **lo que
  dejó la segunda revisión de las puertas de cancelar (27/40, un P1)**: la orden facturada con cada factura en cifras y la de toda su OC
  leída al abrir (timbrada no deja), el teclado que no se sale mientras cancela, el saldo que llega tarde, la orden con folio anticipado
  que corría ya sale de la fila de su máquina, y «Cancelar con su folio» con el motivo escrito. Para Marcelo: una lectura de «¿timbrado?»
  por folio en la base (partes, agrupada, plan matriz). Revisado en producción sin escribir: `ventanas-encima`, 3 de 3.
  v10.84.73 (12-oct, madrugada, segunda noche de `/impeccable`, paso 1; READY `dpl_5uPUiEAGp2oA6zNHFbPZkKUxx4or`, commits
  `ebca474` + `877b20c`; vuelta atrás: promover `dpl_5PkzTT5y9ZRAvsoZQbuiTaTRenns` (el código de v10.84.72) o `git revert 877b20c ebca474`;
  la base no cambió; 990 pruebas). v10.84.73: **las puertas de cancelar** (la orden, la orden con folio, la parte, la línea o factura del
  plan matriz), revisión independiente **18/40** con 3 P1: un solo marco (`VentanaDeCancelar`: diálogo, Esc y el fondo preguntan, el
  rechazo adentro, 5 letras), la del folio lee al abrir lo que la base sabe y dice UN caso con cifras (timbrada no deja; sin «nota de
  crédito» en el nombre: PrintFlow no emite ninguna), la de la orden dice lo que hace además (facturas que caen, inventario, fila,
  archivo, avisos, saldo) y va sobre la orden viva, la del plan matriz dice en cuánto queda la factura. 🔑 **Una ventana nueva que
  cancele algo va en `VentanaDeCancelar`.** Tanda `tests/romper/cancelar.mjs` (155). Revisado en producción sin escribir:
  `tests/recorrido/ventanas-encima.mjs` con P-0619/P-0622, 3 de 3. Decisiones de Marcelo en el CHANGELOG («Para Marcelo»).
  v10.84.72 (12-oct, madrugada, primera noche de `/impeccable` en la PC de casa; READY `dpl_3nUz9Q9Hh9ywsVttkHwjgsXSYi8Y`, commit
  `8501145`; vuelta atrás: `git revert 8501145`, porque el commit de docs ocupa el rollback de un clic; el código de v10.84.71 está en
  `dpl_AtcLJFbJe8EpTMjfUaaPWCSdvQdq`; la base no cambió; 835 pruebas). v10.84.72: **«Asignar folio», lo que dejó su tercera revisión**: la
  ventana anclada arriba y de un solo ancho, el encabezado de ligar, el saldo a favor junto al pago con «Cobrar sólo $…», sin precio
  una nota, lo que llega tarde se dice, el folio que salta pregunta. Revisado en producción sin escribir: `ligar-anticipo` y `sesion`.
  Sigue en PENDIENTES (decisión de Marcelo, base): ligar con el efectivo capturado y crear el vale en un paso.
  v10.84.71 (9-oct, madrugada, desde la PC de casa; READY `dpl_DdYjM6UaGc3xQnyPw3KT6gM8NqkR`, commit `d224ae3`; vuelta atrás:
  `git revert 6d919c5`; el código de v10.84.70 está en `dpl_9RPTiW319tgajwUxxKS8DvQfBexA`; la base no cambió; 803 pruebas).
  v10.84.71: **la sesión, como la de CobranzaFlow (v3.7.999f/o)**: el arranque ya no cierra la sesión de forma GLOBAL (con la red caída
  tumbaba esa cuenta en todas las estaciones y en Almacén); una falla al comprobar no saca a nadie («Reintentar»); la sesión que se
  cierra sola lleva a entrar diciendo por qué; la que se cierra a media entrada ya no deja la app abierta como anónima; al abrir se le
  pregunta a Auth y se aplica la lista blanca de roles; y la pantalla de entrar distingue la red, la cuenta desactivada y la de otra
  app de la contraseña mala. Tanda `tests/romper/sesion.mjs` (36; contra v10.84.70 fallaban 16 de 21) y `tests/recorrido/sesion.mjs`
  contra produccion.sygma.mx, 4 de 4.
  v10.84.70 (8-oct, noche; READY `dpl_BwWmZyWgvTSUywcdkgyiNZXjydtM`; vuelta atrás: `git revert c188ddf 7b66fd1 9153986`; 767 pruebas):
  **«Asignar folio y entregar», tres revisiones independientes (23 → 28 → 30/40), CERRADA por las 3 pasadas**: las facturas
  hechas por adelantado se leen al abrir (con la del mismo importe la acción es ligarla, comparando la orden con la factura), los
  errores de la base vuelven al diálogo, Enter-Enter ya no emite sin leer, el selector de pagos (cuatro ventanas) con el monto lleno y a
  prueba de dedazos, el efectivo que ligar no cobra se dice y se reconoce, y el escudo contra el doble clic en lo que cambia el acomodo.
  Lo que queda (ahora v10.84.72, y una decisión de base de Marcelo: ligar con efectivo y crear el vale), en la entrada del CHANGELOG. Revisado
  en producción sin escribir: el código servido y `tests/recorrido/ligar-anticipo.mjs` contra produccion.sygma.mx, 15 de 15.
  v10.84.69 (8-oct, noche; READY `dpl_4DjFqtsmFmvYybBJmz4Dqva3eT6n`; vuelta atrás: `git revert b8172af`, porque el rollback de
  un clic de Vercel sólo va al despliegue anterior y el commit de docs ya lo ocupa; la pantalla de antes funciona con la base nueva; 698
  pruebas). v10.84.69: **«¿ya existe este cliente?»** al capturar la orden o la OC (con CobranzaFlow v3.7.999m y su migración): lo que
  casi seguro ya existe se elige y no se crea, con su porqué; una sola lógica para las dos puertas (`resolverClienteNuevo`); Escape ya
  no cierra la forma de la OC de atrás; «Crear cliente nuevo» enseña el RFC capturado. 🔑 **Crear un cliente desde PrintFlow pasa por
  `resolverClienteNuevo`** y la base lo vuelve a frenar (`create_client_from_printflow`): una puerta nueva que cree clientes, por ahí.
  Revisado en producción sin escribir (el código servido y la búsqueda como la cuenta de pruebas).
  v10.84.68 (`dpl_E2rFvWFq2iuMRufsC4q3kwugeg6A`, `git revert fa21a9f`; 675 pruebas, con la segunda
  oportunidad y sus candados desde `742d0da`): **la factura por adelantado del mismo importe se ofrece de una vez** (Karla,
  F-135 de Castores: ya no se pregunta primero por la de otro importe) y **con efectivo se dice qué hacer** (la base ya lo frenaba:
  `assign_invoice_cash` folia llamando a `assign_invoice`, que tiene el candado, ensayado el 8-oct; pero con un aviso que se borraba y
  sin ofrecer ligar). Revisado en
  producción sin escribir con `tests/recorrido/ligar-anticipo.mjs` (9 de 9).
  v10.84.67 (`dpl_EUYNdKRXxpwHKwC2PLDkrcig9iKp`, `git revert 60807ad`): **Karla pasa a Salidas lo que ya está listo** y Gerardo no ha pasado
  («Folios» → «En la planta», la OC que no se puede foliar entera dice cuáles faltan, «Más» del detalle; sólo desde Empaque o máquina,
  con aviso a Gerardo; sin cambios en la base). Revisado en producción sin escribir con `tests/recorrido/karla-planta.mjs` (21 de 21).
  v10.84.66: ligar una
  factura por adelantado ya no se atora por el centavo de su CFDI (HAKUNA, P-0571: precio unitario de 6 decimales × cantidad; la regla,
  en `../cobranzaflow/docs/SPEC-facturar-por-partes.md` §6). **El tablero queda
  CERRADO**: tres revisiones independientes, 20 → 25 → **24/40** (snapshot `.impeccable/critique/2026-10-08T00-12-28Z__…`). El
  P1 de la tercera, «el tablero dice vacío cuando no sabe», es v10.84.65 (regla 12: un error de lectura no es «vacío»); sus P2 y
  P3 quedan en el snapshot. **Siguiente de la lista del 6-oct: las puertas de cancelar**, luego OrderForm y el plan matriz.
  **El tablero** (el `Kanban` de Producción): la primera revisión independiente dio 20/40 (las
  de julio, 27 y 25, eran propias) y sus cuatro partes se hicieron en v10.84.56-59 (mover con red y «Deshacer», se lee qué corre,
  se ve lo atrasado, los avisos de error con la orden y en palabras). La **segunda, 25/40**, con dos P1, los dos hechos: v10.84.60
  (soltar en Empaque espera con «Deshacer», como el botón) y v10.84.62 («Así va la planta» arriba, las libres miden lo suyo,
  Listas plegada a 4). Y sus P2: v10.84.63 (las acciones de Empaque dentro de la ficha y con palabras; maquila y merma en «⋯»)
  y v10.84.64 (el tablero sano en calma, todo con AA, también los avisos de toda la app; la fila sin partirse a 1920; 40 px
  táctil). v10.84.61 es lo que Marcelo vio en P-0540 («10d estancada» en Salidas con la entrega el 15-oct): con el archivo
  completo cargado la bitácora se cortaba en 1,000 renglones (regla 11), y esperar la fecha de entrega en Salidas ya no cuenta
  como estancada. `tests/recorrido/tablero-errores.mjs`, `carga-completa.mjs` y `lectura-falla.mjs` prueban con la app REAL
  (esperan el «Despertador» del día hasta 8 s: sale tarde y tapa los clics). Snapshots de las tres revisiones:
  `.impeccable/critique/2026-10-07T16-33-31Z__…`, `…T19-33-15Z__…` y `…2026-10-08T00-12-28Z__src-app-jsx-kanban-tablero-de-produccion.md`; banco `tests/banco/gen-tablero.mjs`
  sobre `tests/banco/extraer.mjs` (junta solo las dependencias con `@babel/parser`). **El detalle de la orden quedó cerrado** en
  v10.84.55 (tres revisiones independientes: 23 → 24 → 27/40); lo que queda, en la entrada v10.84.55 del CHANGELOG.
  El contador del CTP, por depurar con calma: `../cobranzaflow/docs/PENDIENTES.md`. Corte del 1-sep hecho: SYGMA emite sus
  propios CFDI (F-/RS-), Alpha ya no. Hasta el 7-oct este renglón arrastraba la historia desde
  v10.84.36; ahora es sólo lo de hoy. Cada versión, con su porqué, en `CHANGELOG.md`; lo grande desde el 18-sep:
  - **«Asignar folio» pasó por `/impeccable critique`** (v10.84.34, 24/40) y por la prueba tratando de romperlo (44 casos,
    `romper-folio.mjs`): el total a la vista, los pagos capturados ya no se pierden (Corona y Cuadra los borraban sin
    preguntar), botones legibles, y `getFolioEmitterEnabled` devuelve `null` en un error (antes «apagado», que abría el modo
    manual con la serie de Alpha). El folio por OC (`AssignOCFolioModal`) la siguió en v10.84.42-45 (40/40, 112 casos, `tests/romper/oc.mjs`).
    El detalle de la orden (DetailModal) en v10.84.46-55 (revisor independiente 23 → 24 → 27/40, cerrado por las 3 pasadas;
    177 casos, `tests/romper/detalle.mjs`, y
    `StageFlowButtons` con su `variante="detalle"`: sin ella, el tablero da exactamente lo mismo).
    Siguen en la lista: el Kanban, las puertas de cancelar, OrderForm y el plan matriz.
  - **Todo lo que se implementa se prueba como usuario tratando de romperlo** (Marcelo, 5-oct), con pruebas escritas que
    afirman lo que debería pasar. PrintFlow no tiene cuenta de pruebas: el **banco** extrae los modales de `App.jsx` con la
    base simulada (`claude-navegador/banco-printflow/`: `gen-banco.mjs`, `romper-partes.mjs`, `LEEME.md`). La primera
    vuelta (v10.84.33) encontró 8 fallas en «Facturar por partes» y quedó en 50 de 50. Los diálogos atrapan el Tab con
    `atraparTab` en el `onKeyDown` del panel.
    Una ventana en un portal (`createPortal` a `<body>`) le pasa sus teclas a sus padres de React, aunque en la página esté
    fuera de ellos. Por eso, un `onKeyDown` que actúa sobre teclas deja pasar lo que no viene de adentro
    (`!e.currentTarget.contains(e.target)`); así lo hacen `atraparTab` y el detalle desde la v10.84.208. Y la letra de la
    app va también en `<body>` (`index.html`).
  - **«Facturar por partes» pasó por `/impeccable critique`** (v10.84.32, 25/40): un Esc sobre «Folio ya existe en
    cobranza» cerraba también el plan (listener propio en `window`; ahora todo por el escStack), el dinero en tinta
    (`C.wnInk`, `C.dnInk`, `C.okInk`, `C.emrInk`), sin «Factura D-» ni jerga, el pie fijo y «Cancelar la parte y la
    orden». `PRODUCT.md` y `DESIGN.md` (copia del de CobranzaFlow + las notas de PrintFlow) son el contexto de
    `/impeccable`. Siguen en la lista: asignar folio, las puertas de cancelar, Kanban, DetailModal, OrderForm, el plan
    matriz (que también dice «Factura D-» y «N facturas»).
  - **Un anticipo de otro importe también se pregunta** (v10.84.31): el candado de `assign_invoice` sólo frena con una
    factura sin orden del MISMO importe; el 2-oct P-0544 recibió folio anticipado por el trabajo completo (F-136) con su
    50% ya facturado en F-90. Ahora, antes de asignar folio (al entregar o por anticipado), si el cliente tiene facturas
    sin orden de otro importe (`list_linkable_invoices_for_order`, `monto_cuadra = false`), se pregunta y se dice el
    camino: «Facturar por partes» → «Ya tiene factura: ligarla» (así se llama desde v10.84.32). Sólo front.
  - **Un nombre por dato** (v10.84.30, pedido de Marcelo): `orders.client_agent` es el **«Agente de compras»** del
    cliente (quien pide, como Eva de Modelo) y `orders.agent` es **«Vendedor» / «Nuestro vendedor»** (el nuestro, el que
    cobra la comisión). Ningún texto nuevo llama «agente» a secas a ninguno de los dos: compartir la palabra hizo que
    40 órdenes traigan al vendedor escrito en el agente del cliente.
  - **Ligar una factura que ya existe en cobranza, por cuatro puertas**: como siguiente parte (v10.84.12), por
    anticipado con la orden todavía en producción (v10.84.13 y 15: queda pre-asignada y se entrega en Salidas), la
    orden sola al foliar (el candado «emitida por adelantado» de `assign_invoice`, con «Sí, ligar» desde v10.80.21) y,
    desde **v10.84.29, la OC entera** (`link_invoice_to_oc`, CobranzaFlow v3.7.931).
  - **Cancelar una parte pregunta qué pasa con su dinero** (v10.84.27-28): vuelve a quedar por facturar o se da por
    perdido; sin elegir no se cancela. La parte cancelada sin timbrar queda con saldo 0 (v10.84.14).
  - **Rendimiento** (v10.84.24-25): la firma de cada foto se guarda y se reusa (antes se pedía cada vez que la tarjeta
    se pintaba), y cada navegador hace una recarga a la vez; una pestaña abierta desde antes necesita F5.
  - «Liberar folio de la OC» y «Deshacer cancelación» (v10.84.11, admin); `precioVenta(o)`: maquila → `maq_price`, lo
    demás → `price`, la misma regla que la base (v10.84.10); el carrito de Cuadra pregunta si el importe es subtotal o
    total (v10.84.26); y los P3 del scan 5 (v10.84.18-23: los diálogos de cancelar y ligar dicen lo que de verdad pasa, y
    la bolsa de Corona ya no se llama «saldo a favor»).
- **Lo último (30-sep):** F-111 (Gobierno del Estado) se emitió sin orden y su trabajo, P-0557 + P-0558, se folió como
  OC-0877 y acuñó **F-115** por el mismo importe. 🔥 **Dos puertas al mismo cuarto**: foliar una orden sola revisaba las
  facturas por adelantado del cliente; foliar una OC (`assign_folio_to_oc`) no, y no había con qué ligar la OC entera.
  Ahora frena (la OC entera y cada orden por su lado) y el modal ofrece «Sí, ligar F-xxx»; si la que coincide es una sola
  orden de la OC, el aviso manda a ligarla desde esa orden. F-111 ya tiene su OC y F-115 se canceló sin timbrar.
  OC-0870/F-105 (CABLESERV) y OC-0872/F-108 (Castores) son el mismo caso, todavía en producción: se ofrecerá ligarlas.
- **Backlog conocido:** Tablero activa fantasma (`delivered` en pos 0 bloquea auto-promoción);
  validaciones pendientes del roadmap de estabilización; decisiones de Marcelo en PENDIENTES. (Los encabezados de seguridad que estaban aquí se hicieron en la
  v10.84.200: ver «Hosting».)

---

## 💬 Comunicación con Marcelo

- **Ejecución sobre análisis**: haz la tarea y para; respuestas cortas, en español mexicano, liderando
  con el resultado. Nada de «opciones» cuando hay una obvia.
- Si algo huele mal, decirlo en una línea y seguir; parar sólo si seguir sería inseguro.
- **Reportar lo que pasó de verdad**: si una prueba falló, decirlo con la salida; si algo se saltó,
  decirlo.
