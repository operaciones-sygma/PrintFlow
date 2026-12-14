# La autorización del cliente por enlace y las fotos con el celular (v10.84.204)

> Parte 2 de la evidencia de cada autorización del cliente (ISO 9001 8.2.3 y 8.6). La parte 1 (v10.84.203, 13-dic-2026) guarda la evidencia
> que se sube desde PrintFlow; ésta deja que **el cliente autorice desde su celular** y que **Pre-prensa mande las fotos con el suyo**.
> Aquí va lo que se decidió y cómo funciona. Lo que cambie se corrige aquí mismo.

## Lo que se decidió

**Marcelo, 13-dic (por Central, 18:08): «sí, van todas las recomendadas».**
1. «Autorizo» **no mueve la orden**: se guarda, avisa a Pre-prensa y la ventana de registrar la autorización viene llena.
2. «Autorizo con estos cambios» cuenta como autorizada, con los cambios a la vista de Pre-prensa.
3. La firma con el dedo es obligatoria para autorizar, no para «No autorizo». Nombre y puesto, siempre.
4. El enlace vale 7 días, o hasta que el cliente decida, o hasta que haya otra versión.
5. Lo mandan Pre-prensa, Secretaría (Lupita), Dirección y el vendedor de la orden (sólo las suyas).
6. Se guardan la IP y el navegador como evidencia, y la página lo dice junto al aviso de privacidad.
7. El código de la foto vale 10 minutos, una orden y hasta 5 fotos; se acaba al cerrar la ventana o al registrar.
8. La página del cliente pasó por `impeccable shape`. Marcelo escogió:
   - el encabezado con folio, producto y contacto (sin precio ni fecha);
   - la constancia en pantalla;
   - la imagen en la página y el PDF aparte;
   - y, de las demos A, B y C, **la C: «primero la decisión»**.

**Supuestos que se quedaron:**
- la página vive en produccion.sygma.mx, sin la contraseña de sitio;
- un enlace vivo por orden;
- la versión la sube Pre-prensa (imagen o PDF de hasta 10 MB);
- se manda con Copiar, WhatsApp o correo.

El aviso del color va debajo de la prueba, donde lo puso la demo C que se escogió.

**Central, 13-dic (aceptado):**
- el token va en el fragmento (`#t=`, `#c=`): no llega al servidor, a los registros de Vercel, al Referer ni a la vista previa de WhatsApp;
- las páginas mandan `no-store`, `no-referrer` y `noindex`, y no cargan nada de terceros;
- las fotos de paso que nunca se registraron **se quedan** (borrarlas a los N días sería un trabajo programado, con el OK de Marcelo);
- la función pública lleva `verify_jwt` apagado a propósito, CORS sólo para produccion.sygma.mx, y nada de la persona en sus registros;
- «Dudas» dice que conteste el mensaje donde le llegó el enlace, hasta que Marcelo decida un número (`public.users` no guarda teléfonos).
- El aviso de privacidad frenaba la subida a producción hasta que Marcelo aprobara el texto. Van dos: el simplificado, arriba del botón, y el
  integral, en `/publico/privacidad.html`, adaptado del de CobranzaFlow con esta finalidad. El documento de la ISO lo alinea Central con la
  conversación de la ISO.

**Marcelo, 13-dic en la noche (22:49:51, en esta conversación): «Sí aplica la v10.84.204, despliega la función, la a y padhnos».** Cuatro
cosas, cada una por separado:
- el OK para aplicar la migración v10.84.204 (aplicada a las 22:54:08);
- el OK para desplegar la función pública `evidencia-publica`;
- **cuánto se guarda, la opción a**: cinco años desde que el cliente decidió; después se borran la imagen de la firma, la IP y el navegador, y
  el registro de que se autorizó (quién, cuándo y qué versión) se queda con el expediente. El borrado es un trabajo programado que todavía no
  existe: va en «Lo que falta» y pide su propio OK;
- el contacto del aviso, **padhnos@hotmail.com**.

Con esas respuestas los dos avisos quedaron aprobados como se le enseñaron: el simplificado, tal cual, y el integral, con la a y padhnos.

## El recorrido

1. **Mandar.** En el detalle de una orden en Diseño o en «Esperando al cliente», «Mandar enlace al cliente».
   - Se sube la versión, o se usa la última. La imagen se achica a 3000 px; el PDF va tal cual, hasta 10 MB.
   - «Crear el enlace» y luego Copiar, WhatsApp (al teléfono de la orden) o Correo (al de la orden).
   - **El enlace se enseña una sola vez**: la base guarda sólo su huella. Mandarlo otra vez crea otro y apaga el anterior.
2. **Decidir.** El cliente abre `produccion.sygma.mx/autoriza/#t=…`, ve la prueba, escoge, palomea, escribe su nombre y su puesto,
   firma y manda. Le queda la constancia en pantalla.
3. **Avisar.** PrintFlow avisa a Pre-prensa y a quien lo mandó, y la bitácora lleva un renglón «📝 El cliente respondió por el enlace…».
   No es «✅»: ése es el de la autorización registrada. El detalle de la orden enseña la decisión.
4. **Registrar.** Pre-prensa registra la autorización como siempre («Directo a CTP», «Sin CTP, Lista», «Cliente Aprobó»).
   - La ventana viene llena: «Autorizó por el enlace», nombre, puesto y los cambios, si los pidió.
   - La firma entra como evidencia (origen «enlace»).
   - El renglón dice «✅ Cliente aprobó la prueba por el enlace…», que la base ya reconoce como autorización (`es_renglon_de_autorizacion`).
5. **Fotos con el celular.** En la evidencia de la ventana (al registrar o al agregar después), «Con el celular».
   - Sale un QR: el celular abre `produccion.sygma.mx/foto/#c=…` y toma hasta 5 fotos. El QR lo dibuja `src/lib/qr.js`, sin librerías
     (se carga sólo al abrir «Con el celular»; tanda `qr`); Marcelo lo leyó con su celular el 13-dic.
   - Las fotos llegan solas a la lista (la ventana pregunta cada 3 s) y se guardan como cualquier otra evidencia (origen «celular»).
   - El código se cierra al cerrar la ventana o al registrar.
   - Las que llegaron y no se registraron se ofrecen la siguiente vez que se abra la evidencia de esa orden.

## La página del cliente (la estructura C)

Una sola columna para el celular. Orden de arriba abajo:

1. **Encabezado**: SYGMA, «Autorización de prueba», el producto, el folio P-, la versión, la cantidad y las medidas.
   - «Te la manda Noemí, Pre-prensa de SYGMA» y «¿Dudas? Contesta el mensaje donde te llegó este enlace».
   - Sin precio ni fecha de entrega.
2. **La prueba**.
   - Si es imagen: la imagen en la página y «Ver en grande», con zoom de dos dedos.
   - Si es PDF: «Abrir el PDF», que abre el visor del celular, y luego la casilla «Ya revisé el PDF completo», que se pide para autorizar.
   - Debajo, el aviso del color.
3. **¿Qué decides?**: tres tarjetas, «Autorizo», «Autorizo con estos cambios» y «No autorizo». Al escoger aparece lo que esa decisión pide.
   - **Palomea lo que revisaste**: textos, datos, medidas, colores, logos, cortes y acabados, frente y vuelta, cantidad. Es una sola lista con sus
     renglones y dice cuántos faltan; a su lado, «Ver la prueba» (o «Abrir el PDF») la abre en grande sin subir a buscarla (v10.84.205).
     «Autorizo» pide los 8. Con cambios se palomea lo que se revisó. «No autorizo» no lo enseña.
   - **¿Qué cambios? / ¿Qué hay que corregir?**: obligatorio con cambios y en «No autorizo»; de 3 a 2000 letras.
   - **Quién decide**: nombre (de 3 a 120) y puesto (de 2 a 80), siempre; la firma, para autorizar.
4. **El aviso de privacidad simplificado** y el botón: «Autorizar la prueba», «Autorizar con estos cambios» o «No autorizar y pedir otra versión» (v10.84.205; era «Mandar: no autorizo»).
   Con algo pendiente, el botón va en su gris y se lee; al completar, toma su color.
   Debajo, «Falta: …». Tocar el botón con algo pendiente lleva a lo que falta.
5. **La constancia**: arriba la marca de SYGMA y el folio (v10.84.205: se invita a guardarla como captura), y un sello teñido con su ícono; qué decidió, quién, cuándo (la hora de la base), qué revisó, los cambios y la firma. El enlace ya no deja cambiar
   nada. Abrirlo después enseña la misma constancia.

**Lo que dice cuando no se puede:**

| caso | texto |
|---|---|
| enlace incompleto o que no existe | «Este enlace no es válido. Revisa que esté completo, o pide otro a quien te lo mandó.» |
| vencido | «Este enlace venció el …» |
| otra versión | «Hay una versión más nueva de esta prueba.» |
| otro enlace | «Este enlace ya no vale: te mandaron uno más nuevo.» |
| la orden ya no espera | «Esta prueba ya no está esperando tu decisión.» |
| demasiados intentos | «Espera unos minutos.» |
| sin señal | «No se pudo …; lo que escribiste sigue aquí» y «Intentar otra vez». |

**El doble toque** manda una sola decisión. Y si la respuesta se pierde y el cliente vuelve a mandar, la base contesta «ya decidido» y
la página enseña la constancia.

## La página de las fotos

- El folio y el producto de la orden.
- «Tomar foto» (la cámara) y «Elegir de la galería».
- Cada foto, con su estado: subiendo, lista o «No se subió · Reintentar».
- «2 de 5» y cuánto le queda al código.
- El celular achica cada foto a 2000 px antes de subirla. Así una foto HEIC del iPhone llega como JPG, y la app la guarda tal cual (no
  la vuelve a comprimir), con la misma huella.
- Cuando no se puede: el código venció, la ventana de la computadora se cerró o ya van las 5. En los tres casos, «pide otro código en
  la computadora».

## Cómo se cuida

- **El enlace y el código**: 24 bytes al azar (32 letras), en el fragmento. La base guarda sólo su SHA-256.
- **Una sola puerta**: la función de Supabase `evidencia-publica`.
  - Usa la service role y llama funciones de la base que sólo `service_role` puede ejecutar (ni `anon` ni `authenticated`).
  - Revisa tamaños y el tipo de cada archivo por sus primeros bytes.
  - Frena por IP: 20 intentos fallidos en 10 minutos. La IP de esa cuenta se guarda con huella y se borra al día.
  - Lo que rechaza antes de leer el cuerpo (lo que pesa de más y otro método) lo lee y lo tira primero: la plataforma no entrega la respuesta
    mientras el cuerpo siga sin leer. Lo encontró la revisión de la función ya desplegada (13-dic, 22:56): el 413 se quedaba colgado.
  - Su código vive en `supabase/functions/evidencia-publica/` (la lógica que se prueba con node, en `logica.js`). **Desplegarla es
    producción**: con el OK de Marcelo, por la API de administración desde los archivos del commit, con `verify_jwt` apagado (con él
    encendido la plataforma contestaría 401 antes del código y las páginas morirían en silencio).
- **Las páginas** son HTML y JS sueltos en `public/`, sin React ni nada de la app.
  - El middleware deja pasar sin la contraseña de sitio sólo `/autoriza/`, `/foto/` y `/publico/*`.
  - Mandan `no-store`, `no-referrer` y `noindex`.
  - Nada de terceros: la Geist va desde `/publico/` (licencia OFL).
  - Un chequeo después de cada build revisa que no pidan nada de `/assets/` y que el middleware deje pasar sólo eso.
- **La decisión sólo se agrega**: un disparador la cuida. La hora es la de la base.
- **La firma** es una imagen del trazo: no guarda la velocidad ni la presión, así que no es biométrica.

## Lo que se guarda

- **Depósitos privados:**
  - `pruebas-cliente`: las versiones; sólo se agrega.
  - `fotos-celular`: lo que llega del celular, de paso.
  - La firma va al de la parte 1, `evidencias-autorizacion`.
- **Tablas:**
  - `pruebas_cliente`, `enlaces_cliente`, `decisiones_cliente`, `codigos_foto`, `fotos_celular` y `intentos_publicos`;
  - `evidencias_autorizacion` acepta además los orígenes «enlace» (la huella tiene que ser la firma de una decisión de esa orden) y
    «celular» (la de una foto que llegó para esa orden).
- **La migración**: `docs/migrations/v10.84.204_enlace_y_codigo.sql`, con su ensayo y su vuelta atrás.

## En producción

- **La base**: aplicada el 13-dic a las 22:54:08 por la API, versión `20261214045408`, con el OK de Marcelo y el YA de Central. Verificada
  sólo leyendo: los dos depósitos privados, las tres políticas (ninguna para cambiar ni borrar), RLS en las seis tablas, las `publico_*`
  sólo para `service_role`, los ocho disparadores, la restricción con los cinco orígenes y `decisiones_cliente` en el tiempo real. Central
  la revisó por su lado.
- **La función** `evidencia-publica`: versión 2, desplegada a las 23:00:48 (la 1, de las 22:55:27, tenía el 413 que se quedaba colgado),
  `verify_jwt` apagado. Revisada sin escribir: 22 de 22 (CORS, métodos, las validaciones de «decidir», la foto que no es imagen, lo que pesa
  de más). Sus registros sólo traen la acción, el estado y el tiempo.
- **Las páginas y la app**: la v10.84.204 de PrintFlow, READY el 13-dic a las 23:52:31 (`dpl_Gn1j9t6qAsQMqpniS6Yy5U8eU3Tg`), en produccion.sygma.mx y eosin. Revisadas sin escribir: `revisar-produccion` 152 de 152 y el recorrido de los 8 roles, nada truena. Desde ahí cualquiera abre `/autoriza/` y `/foto/` sin la contraseña (sin un enlace o un código vivos, dicen que no es válido).

## Lo que falta

- 🗓️ **El borrado de la opción a, en diciembre de 2031** (los enlaces empiezan con la subida del 14-dic-2026: la primera decisión cumple
  cinco años desde el 14-dic-2031): un trabajo programado que
  borre la imagen de la firma, la IP y el navegador de las decisiones de más de cinco años y deje el registro de que se autorizó. Hoy no
  existe; se construye antes de esa fecha y se prende con su propio OK de Marcelo. Para la ISO va también en la lista maestra (Central).
- **Las fotos de paso que nunca se registraron** (`fotos-celular`) se quedan: borrarlas pide el OK de Marcelo.
- **«Dudas»** dice que conteste el mensaje donde le llegó el enlace, hasta que Marcelo decida un número.

## Cómo se prueba

- `sesion-8` (33): la app real, con la base simulada.
- `publico` (66): las dos páginas servidas desde el build, con la función simulada, a 360, 390, 1366 y 1920.
- `funcion-publica` (41): la lógica de la función, con node, y que `index.ts` lea lo que rechaza antes de contestar.
- `qr` (12): el QR sin librerías, con un lector escrito aparte.
- `middleware` (mw-14 a mw-18), los encabezados y el chequeo del build.
- El ensayo de la base con rollback, contra producción, antes de aplicarla (49 de 49, 16 sabotajes).
- Después de subir, `npm run revisar-produccion`, parte 7 (sólo lee): las páginas sin la contraseña y la función, también con lo que pesa
  de más.
