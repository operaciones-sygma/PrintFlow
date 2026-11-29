# Los textos del paso 5

Sin mandar. Cada uno, cuando el `LEEME.md` lo diga; los de la gente, por WhatsApp desde el teléfono de Marcelo. Ninguno lleva contraseñas: la de quien cambia se entrega en persona. Ninguno manda a otra dirección de PrintFlow: la planta entra por `print-flow-eosin.vercel.app` y ahí sigue (`LEEME.md`, punto 8).

## Del 26 al 28-nov: la prueba de antes (Karla, Genaro, Dulce, Lupita)

> Hola [nombre]. El lunes 30 vamos a entrar a todas las apps con una sola cuenta. Para que ese día no te atores: ¿me ayudas a entrar hoy a CobranzaFlow (cobranza.sygma.mx) con tu correo [nombre]@sygma.mx y tu contraseña de siempre de CobranzaFlow? Con que entres una vez basta. Si no te acuerdas de la contraseña, dime y te doy una nueva. No cambia nada más por ahora: PrintFlow sigue igual hasta el lunes.

**Gerardo, Germán y Noemí, esos mismos días:** sin mensaje. Marcelo les cambia la contraseña en persona (`cambiar_contrasena.sql`; en `LEEME.md`, «Contraseñas»), se la dice ahí mismo y cada quien entra una vez con su nombre y la nueva. A Arturo no se le cambia. Si a alguno no se le pudo cambiar, su mensaje del lunes dice «La contraseña te la doy en persona» en vez de «no cambia».

## Domingo 29 en la noche o lunes 30 a primera hora

**Arturo, Gerardo, Germán y Noemí:**

> Hola [nombre]. Desde hoy se entra a PrintFlow y a Almacén con tu correo: **[nombre]@sygma.mx** (sin acentos), ya no sólo con tu nombre. La contraseña no cambia: es la misma con la que entras hoy. Si tu pantalla ya estaba abierta, sigue abierta: no tienes que hacer nada hasta que te vuelva a pedir entrar. Si no te deja, avísame y lo vemos en un minuto.

**Karla, Genaro, Dulce:**

> Hola [nombre]. Desde hoy se entra a PrintFlow y a Almacén con la misma cuenta de CobranzaFlow: **[nombre]@sygma.mx** y tu contraseña de CobranzaFlow. Cuando PrintFlow te pida entrar de nuevo, ya no escribas tu nombre: escribe tu correo completo. Lo que tenías sigue igual: tus órdenes, tus avisos y tus permisos. Si no te deja, avísame.

**Lupita:**

> Hola Lupita. Desde hoy se entra a PrintFlow y a Almacén con la misma cuenta de CobranzaFlow: **lupita@sygma.mx** y tu contraseña de CobranzaFlow (ya no «secretaria»). Lo que tenías sigue igual: tus órdenes, tus avisos y tus permisos. Si no te deja, avísame.

**Lucero y Manuel:** nada. Ya entran así.

## La contraseña temporal (29-nov; cuando las cinco apps ya tengan «Pon tu contraseña nueva» y Marcelo ya haya puesto la suya)

La temporal se da en persona o por llamada: **ningún texto la lleva**. Quien está adentro no necesita saberla: en menos de una hora le sale la pantalla.

**A quien ya entraba con su correo (Arturo, Gerardo, Germán, Noemí, Lucero, Manuel, Víctor):**

> Hola [nombre]. Hoy te toca poner tu contraseña. Es una sola para todas las apps de SYGMA, con tu misma cuenta: **[nombre]@sygma.mx**. Si ya estabas adentro, en menos de una hora la app te pide escoger la tuya: escríbela dos veces y dale «Guardar y entrar». Si no estabas adentro, entra con la contraseña temporal que te di y ahí te la pide. Cuando el navegador te ofrezca guardarla, dale «Guardar»: así la próxima vez entras como siempre. Si no te deja, avísame.

**Karla, Genaro, Dulce y Lupita (se ligan el mismo día):**

> Hola [nombre]. Desde hoy entras a todas las apps de SYGMA (CobranzaFlow, PrintFlow, Almacén…) con la misma cuenta: **[nombre]@sygma.mx**, ya no con tu nombre a secas. Entra con la contraseña temporal que te di: la primera vez, la app te pide escoger la tuya. Escríbela dos veces y dale «Guardar y entrar»; cuando el navegador te ofrezca guardarla, dale «Guardar». Es la misma para todas las apps. Lo que tenías sigue igual: tus órdenes, tus avisos y tus permisos. Si no te deja, avísame.

**Sygma Central (cuando las cinco estén arriba):**

> «Pon tu contraseña nueva», en producción en las cinco apps: CobranzaFlow v3.7.1062, PrintFlow v10.84.197, Almacén, Contabilidad y el Cotizador ([fechas y horas de cada una]). Es una sola cuenta y una sola contraseña por persona en las cinco (Supabase Auth). Cuando una cuenta trae la marca de la contraseña temporal (`app_metadata.contrasena_temporal`, la pone `poner_temporal.mjs`), la app saca antes que nada «Pon tu contraseña nueva»: «Tu cuenta tiene una contraseña temporal. Escoge una que sólo sepas tú: es la misma para todas las apps de SYGMA. Cuando el navegador te ofrezca guardarla, dale «Guardar».» Casillas «Tu cuenta», «Contraseña nueva» («Mínimo 6 caracteres.») y «Escríbela otra vez», «Ver lo que escribo», y los botones «Guardar y entrar» y «Salir». Al terminar: «Listo: ya quedó tu contraseña nueva.» Si la red se cae a medio camino: «Tu contraseña nueva ya quedó guardada. Falta un paso para entrar: dale «Reintentar».» La base, `public.quitar_marca_de_temporal()` (versión [la de schema_migrations]). Los demás textos, en `src/lib/contrasenaNueva.js` (el mismo en las cinco). Lee `PrintFlow/docs/una-sola-cuenta/LEEME.md`, «La contraseña temporal».

## Para las conversaciones

**Sygma Central (cuando Almacén y PrintFlow ya estén arriba; el mapa cambia, y se sube en seguida):**

> Una sola cuenta: ya pasó el paso 4 en producción. Cambia lo que dice tu mapa: «cómo se entra» de PrintFlow y de Almacén (M35): ahora, en las dos, el correo completo `nombre@sygma.mx`; ya no hay «usuario de PrintFlow» ni dos familias de cuentas. La liga «Las mismas cuentas y puestos» (PrintFlow–Almacén) y la que dice que PrintFlow y CobranzaFlow no comparten cuentas también cambian: todas comparten una. Sigue sin haber cuenta de Cobranza para Arturo, Gerardo, Germán y Noemí: tienen correo, no entrada a CobranzaFlow. Lee `PrintFlow/docs/una-sola-cuenta/LEEME.md`; lo demás, en los CHANGELOG de PrintFlow y Almacén.

**Central (la del seguimiento):**

> Una sola cuenta: paso 4 aplicado a [las nueve personas o las que sean]. Quedan por apagar las cuentas viejas de [quienes no hayan entrado]. Vuelta atrás de cada quien: `select cuentas_29nov.regresar('nombre');`. El ensayo de Almacén puede arrancar.

**La conversación de Almacén (antes de tocar su `Login.jsx`):** `tests/romper/base-real.mjs` lee las cuentas de la base por nombre, y su candado corre contra lo de verdad: con los cambios de correo y de renglón hay que volver a correrlo. Lo que cambia en su pantalla, en `paso5_pantallas.md`.
