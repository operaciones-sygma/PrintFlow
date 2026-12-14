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
- 🔒 **El aviso de privacidad frena la subida a producción.** Van dos: el simplificado, arriba del botón, y el integral, en
  `/publico/privacidad.html`, adaptado del de CobranzaFlow con esta finalidad. Marcelo aprueba el texto de los dos antes de subir. El
  documento de la ISO lo alinea Central con la conversación de la ISO.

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
   - Sale un QR: el celular abre `produccion.sygma.mx/foto/#c=…` y toma hasta 5 fotos.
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
   - **Palomea lo que revisaste**: textos, datos, medidas, colores, logos, cortes y acabados, frente y vuelta, cantidad.
     «Autorizo» pide los 8. Con cambios se palomea lo que se revisó. «No autorizo» no lo enseña.
   - **¿Qué cambios? / ¿Qué hay que corregir?**: obligatorio con cambios y en «No autorizo»; de 3 a 2000 letras.
   - **Quién decide**: nombre (de 3 a 120) y puesto (de 2 a 80), siempre; la firma, para autorizar.
4. **El aviso de privacidad simplificado** y el botón: «Autorizar la prueba», «Autorizar con estos cambios» o «Mandar: no autorizo».
   Debajo, «Falta: …». Tocar el botón con algo pendiente lleva a lo que falta.
5. **La constancia**: qué decidió, quién, cuándo (la hora de la base), qué revisó, los cambios y la firma. El enlace ya no deja cambiar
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

## Cómo se prueba

- `sesion-8`: la app real, con la base simulada.
- `publico`: las dos páginas servidas desde el build, con la función simulada, a 360, 390, 1366 y 1920.
- El middleware, los encabezados y el chequeo del build.
- El ensayo de la base con rollback, contra producción.
- La lógica de la función, con node.
