# Una sola cuenta `nombre@sygma.mx` en todas las apps

Marcelo, 19-oct-2026: *«en todos se entrara con usuarios como marcelo@sygma.mx»*, y al proponerle que también se pudiera escribir sólo el nombre: *«nooo debe
ser nombre@sygma.mx»*. 6-nov: los pasos 1 a 3, ya, sin que nadie pierda acceso; el 4 y el 5 **no se hacen mientras viaja (9 al 25-nov)**: quedan listos para el
**domingo 29-nov**, el día antes del ensayo de Almacén (propuesto para el lunes 30-nov; **su fecha la confirma Marcelo**). **Marcelo los adelantó al viernes
27-nov** (por Central, 15:06). Lo que pasó esa noche está en «El 27-nov, lo que se hizo», abajo.

| Paso | Qué | Estado |
|---|---|---|
| 1 | «Salir» de Contabilidad y del Cotizador, sólo de esa app | ver el CHANGELOG de cada una |
| 2 | PrintFlow busca el perfil por la cuenta (`get_my_session`, v10.84.190) | **en producción**, 7-nov ~02:35 |
| 3 | PrintFlow acepta también el correo completo, y sigue aceptando el nombre (v10.84.191) | **en producción**, 7-nov ~02:56 |
| 4 | Cada quien a su `@sygma.mx`; apagar las cuentas viejas | **27-nov, en producción**: la base (19:56), los cuatro correos y Marcelo ligado (19:57). **Karla, Genaro, Dulce y Lupita, ligados el 30-nov a las 00:59**, con la contraseña temporal. `apagar_vieja`, de nadie todavía: va cuando cada uno entre con la nueva |
| 5 | Central y avisarle a la gente | **27-nov**: las pantallas de PrintFlow (v10.84.196), Almacén y Contabilidad. El aviso a la gente va después, con la contraseña temporal |

## Quién cambia y cómo (medido el 6-nov, `medir.sql` lo vuelve a medir)

| Persona | Hoy | El cambio | Contraseña después | Vuelta atrás |
|---|---|---|---|---|
| Arturo, Gerardo, Germán, Noemí | sólo `nombre@padillahnos.local` | `pasar_correo`: la misma cuenta cambia de correo. El mismo id, la misma contraseña; quien ya estaba adentro no se entera. **No hay cuenta vieja que apagar** | la misma; a Gerardo, Germán y Noemí Marcelo se las cambia antes, del 26 al 28 («Contraseñas», abajo) | `regresar` |
| Karla, Genaro, Dulce, Lupita, Marcelo | dos cuentas: la de PrintFlow (Lupita, `secretaria`; Marcelo, `admin`) y `nombre@sygma.mx` | `ligar`: su renglón de PrintFlow pasa a `nombre@sygma.mx`; `apagar_vieja` después, sólo cuando ya entró con la nueva. No se borra ninguna | **la de CobranzaFlow** | `regresar` |
| Lucero, Manuel, Víctor | sólo `@sygma.mx` | nada | | |
| Christian, Jaime, Pepe Chuy | sólo `@sygma.mx`, apagadas (`banned_until`), nunca han entrado | nada | | |

**No se tocan:** `claude-pruebas@…` (las dos: las usan las pruebas), `claude-contabilidad@sygma.mx`, `marcelopadilla@sygma.mx` y `padillamarcelo20@gmail.com` (no están en ninguna tabla de personal; la última, las finanzas personales).

## Lo que se encontró al medir, que el plan del 19-oct no veía

1. **Dulce, dos trampas.** Al ligarla, `public.users` manda sobre lo demás, y ahí es `visor`:
   - en Almacén pasaría de `contabilidad` a `visor` y **dejaría de ver «Corte del mes»**: lo arreglan `mi_perfil`, `_rol_efectivo` y `quien` con `cuentas_externas` primero;
   - en CobranzaFlow **perdería 10 funciones** que pasan por `verify_actor_role` con `contabilidad` (pagar comisiones, adelantos, los REP y timbres atorados, completar datos fiscales…): lo arregla `verify_actor_role` pasando con cualquiera de sus dos roles.
2. **Marcelo.** Sin lo mismo, en Almacén pasaría de `marcelo` a `admin` (su carrito, `almacen.carrito.dueno`, se quedaría sin dueño) y firmaría «Administrador». En PrintFlow sigue siendo «Administrador»; si quiere que diga Marcelo es una línea en `public.users.display_name`, y él lo decide.
3. **Lupita y Genaro (la trampa de la nota).** En CobranzaFlow son `vendedor`. Medido: `cobranza.users` no cambia, así que sus cobros, sus comisiones y lo que ven en CobranzaFlow siguen igual. En la base compartida, `pf_uid_role()` de Lupita pasa de `vendedor` a `secretaria`: en Almacén deja de ser «Ventas» y regresa a «Oficina», como con su cuenta de hoy, y lee todas las órdenes y OC en CobranzaFlow, las que ya ve en PrintFlow. Genaro sigue viendo sólo lo suyo: sus 52 órdenes con `created_by_uid` viejo también traen su nombre (0 sólo por uid).
4. **La cuenta vieja deja de servir en PrintFlow desde que se liga, no desde que se apaga.** `public.users` tiene `username` único y un renglón por persona: no se puede dejar a las dos cuentas con perfil sin tocar decenas de funciones. Por eso la regla de Marcelo («se apagan sólo después de que cada quien entró con la nueva») se cumple así: **antes de ligar se comprueba que la nueva entra** (`ligar` lo revisa contra `last_sign_in_at`), se liga en domingo, sin nadie trabajando, y `apagar_vieja` se niega hasta que la persona haya entrado después. Si algo sale mal, `regresar` la deja como estaba en un segundo.
5. **`lupita@sygma.mx` no tiene renglón en `auth.identities`** (las demás sí) y sí entra: entró el 2-oct y su sesión se usó el 6-nov. Se comprueba el 26-28 nov, como todas.
6. **Lo que mandó cada quien.** `cobranza.preguntas.creada_por` y `respondida_por` y `almacen.requisiciones.solicitante_uid` van por uid: `ligar` los pasa y lo anota para poder regresarlos. Hoy son 0 de las cinco cuentas viejas; `medir.sql` lo dice ese día. Lo demás con `*_uid` (`orders`, `order_timeline`, `notifications`…; miles de renglones) se queda: son historia, y la cuenta sigue existiendo.
7. **Lo de abrir la app del celular o la de otra área:** con el paso 1 ya no le cierra sus otras apps a nadie.
8. **La planta entra a PrintFlow por `print-flow-eosin.vercel.app`, no por `produccion.sygma.mx`** (`edge_logs`, 24 h al 7-nov, medido por Central: 16 llamadas de 7 personas, todas por ese dominio; en `produccion.` sólo las pruebas). Son el mismo despliegue y cada dominio guarda su sesión. Los avisos no mandan a nadie a otra dirección: que sigan entrando por donde entran. La revisión de ese día mira los dos.

## Los archivos

- `medir.sql`: cómo está cada persona, sólo leyendo.
- `paso4_base.sql`: lo que se aplica una vez, antes de tocar a nadie: las cuatro funciones de arriba y el esquema `cuentas_29nov` (una línea por persona, con su bitácora). Se detiene si alguna de las cuatro cambió desde el 6-nov (la huella); **Almacén trae trabajo en camino (su bitácora) y puede cambiar `quien`**: si frena, se vuelve a comparar y se ajusta aquí.
- `paso4_base_vuelta_atras.sql`: lo regresa todo; se detiene si queda alguien sin regresar.
- `paso4_ensayo.sql`: lo anterior más las nueve personas, dentro de un DO que siempre truena: nada se queda. Se corre con `execute_sql`; el resultado es el mensaje de error («ENSAYO OK…»). **Corrido contra la base de verdad el 6-nov-2026, 14:35: 0 fallas, con las 14 cuentas** (Genaro, 81 órdenes; Lupita, `secretaria` en PrintFlow y Almacén y `vendedor` en CobranzaFlow; Dulce, `visor`, `contabilidad`, con «Corte del mes»; Marcelo, «Marcelo» en Almacén), y revisado después que no quedó nada. **Otra vez el 7-nov, 02:21**, con `get_my_session` ya aplicada: 0 fallas, las mismas huellas, y no quedó nada.
- `ensayar-local.mjs`: el mismo ensayo en PGlite, con las cuentas y las funciones copiadas de producción: segundos y sin tocar nada. **9 sabotajes, todos caen** (`armar_paso4.py <sabotaje>`): sin cada una de las cuatro funciones, `verify_actor_role` abierto, ligar sin pasar lo que mandó, apagar sin revisar, regresar sin encender y cambiar el correo sin la identidad.
- `armar_paso4.py`: de donde salen `paso4_base.sql`, su vuelta atrás y el ensayo. Se cambia aquí, no en los `.sql`.
- `mensajes.md`: los textos para la gente, para Central y para Sygma Central.
- `cambiar_contrasena.sql`: una contraseña nueva para Arturo, Gerardo, Germán o Noemí, en el editor del panel («Contraseñas», abajo).
- La contraseña temporal («La contraseña temporal y "Pon tu contraseña nueva"», abajo):
  - `contrasena_al_entrar_base.sql`: la función `public.quitar_marca_de_temporal()`. `contrasena_al_entrar_vuelta_atras.sql`, su vuelta atrás.
  - `ensayar-contrasena.mjs`: el ensayo de la base contra producción, dentro de un DO que siempre truena (con `--sabotajes`).
  - `aplicar-contrasena.mjs`: la aplica por la API, con su renglón en `schema_migrations`, y revisa los permisos. Sin `--aplicar`, sólo dice qué haría.
  - `poner_temporal.mjs`: pone la temporal y su marca a una lista de cuentas. Sin `--aplicar`, sólo lee cómo está cada una.
  - `medir-temporal.sql`: quién tiene la marca y quién ya puso la suya, sólo leyendo.

## Contraseñas (Marcelo, 8-nov)

*«solo yo cambio una contraseña vieja. la contraseñas débiles se cambian hasta que regrese de china el 25»*

- **Una olvidada, sólo la cambia Marcelo**, también mientras viaja, si desde allá puede entrar al panel; si no, esa persona espera a que regrese. No se construye nada: era la otra opción a ampliar «Nueva contraseña» para que también la diera Manuel.
  - A quien está en CobranzaFlow (`cobranza.users`: Karla, Genaro, Dulce, Lupita, Lucero, Manuel, Víctor): «Nueva contraseña» de CobranzaFlow. Manuel también la tiene, porque es Dirección; no se le quitó: lo decidido es quién lo hace.
  - A Arturo, Gerardo, Germán y Noemí, que no están en CobranzaFlow: `cambiar_contrasena.sql` en el editor SQL del panel de Supabase. Se cambia NOMBRE por el de la persona, y el resultado da su correo y una contraseña de 12 letras y números al azar, como las de «Nueva contraseña». Si no sale ningún renglón, no cambió nada. Sirve antes y después del 29-nov y sólo toca a esos cuatro.
  - Por el editor no se cierra ninguna sesión: lo abierto sigue abierto y la nueva se pide la próxima vez que entre. Por la API de Auth, la de «Nueva contraseña», cambiar la contraseña termina sus sesiones (según la documentación de Supabase), y Gerardo tiene 21 abiertas.
  - La nueva se entrega en persona. No va en un mensaje ni en una conversación con Claude.
- **Las seis débiles, después del 25-nov.**
  - Gerardo, Germán y Noemí, del 26 al 28, en persona, con `cambiar_contrasena.sql`: el domingo `pasar_correo` les deja la misma contraseña, así que el lunes sólo les cambia el correo. Arturo no está entre las débiles.
  - Las de Karla, Genaro y Lupita (`secretaria`) se van con su cuenta vieja: desde que se ligan, el domingo, ya no abren PrintFlow ni Almacén, y el lunes `apagar_vieja` las apaga.
- **Medido el 8-nov, sólo leyendo:**
  - 16 cuentas tienen la huella que deja `crypt` (`$2a$06$`, la de una contraseña puesta por SQL), y 6 de ellas entraron en los últimos 30 días: Auth la acepta. `cambiar_contrasena.sql` deja `$2a$10$`, la misma que pone Auth.
  - Con el nombre, cada uno de los cuatro da un renglón, también con mayúsculas, acento o espacio. Karla, secretaria, admin, lupita, vacío o NOMBRE dan cero.
  - En 200 corridas separadas, las 200 contraseñas salieron distintas y de 12 letras permitidas.
  - `auth.users` no tiene disparadores. El `EXPLAIN` del archivo tal cual pasa sin ejecutarlo.
- **27-nov ~18:20, Marcelo cambió lo de las contraseñas** (por Central). Habrá una contraseña temporal, la misma para todos, y una pantalla en las
  cinco apps que, la primera vez que entran, pide poner la suya.
  - Va en otra conversación. La temporal no se escribe en archivos ni en mensajes.
  - Las de Gerardo, Germán y Noemí no se cambiaron del 26 al 28: esperan a esa pantalla.

## La contraseña temporal y «Pon tu contraseña nueva» (29-nov)

Marcelo, 29-nov: *«Pon la misma contraseña temporal a todos y haz que, la primera vez que entren, cada una de las cinco apps les pida escoger su
contraseña nueva; que la compu la recuerde y que las veces siguientes sea una entrada normal. Después liga a Karla, Genaro, Dulce y Lupita a su
cuenta nombre@sygma.mx.»* Y: *«es una misma contraseña para todas las app, es un mismo usuario para todas las apps»*. Así es: las cinco entran con
la misma cuenta de Supabase Auth, así que hay **una sola contraseña por persona**. La que se pone en una app sirve en las cinco, y no hay manera de
tener otra en otra app.

**Cómo va (30-nov, 01:05).** Con el OK de Marcelo de las 20:49 («sí, OK base y subir CobranzaFlow, sigue tus recomendaciones») y los turnos de
Central:
- **La base**, aplicada a las 20:55:06 (`20261130025506`): su ensayo 8 de 8 y sus 8 sabotajes cayeron; invariantes 94 de 94 y 34 de 34.
- **Las cinco apps en producción**, cada una con su candado, su revisión sin escribir y su vuelta atrás ensayada (en su CHANGELOG): CobranzaFlow
  v3.7.1062 a las 21:20, PrintFlow v10.84.197 a las 22:25, Contabilidad a las 22:56, el Cotizador a las 23:21 y Almacén a las 23:45. Dos candados
  frenaron y se repitieron: el primero de PrintFlow (el montaje de la pantalla antes del estilo global que copian sus bancos) y el primero de
  Almacén (la API de administración de Supabase contestaba 502 y 504, y `base-real` no pudo correr).
- **La temporal, 30-nov** (Marcelo, 00:17 y 00:55: la misma para todos, «ellos mañana la cambiarán»; la temporal no se escribe en ningún lado: un
  script la tomó de su mensaje y se la pasó a `poner_temporal.mjs` por la variable):
  - **Marcelo primero:** puesta a las 00:20; entró con ella a las 00:40:23 y puso la suya a las 00:40:46. La marca se quitó y Auth le cerró las otras
    6 sesiones (le quedó 1), como dice GoTrue. «perfecto funcionó».
  - **00:58:52, a nueve:** Karla, Genaro, Dulce, Lupita, Arturo, Gerardo, Germán, Noemí y Lucero (`medir-temporal`: las 9, «sigue_la_temporal»).
    Víctor y Manuel se quedan fuera (lo recomendó Central: Víctor nunca ha entrado y Manuel no entra desde el 1-oct; con la misma temporal, el
    primero que la supiera les escogería la contraseña). Quien tenía sesión abierta no salió: la pantalla le sale al recargar o en menos de una hora.
  - **00:59, ligados** Karla, Genaro, Dulce y Lupita (`cuentas_29nov.ligar(…, p_sin_comprobar => true)`, `diferencias {}` en los cuatro; Lupita era
    «secretaria»). Las pruebas de después de ligar, en verde: PrintFlow `permisos` 20/20 y `archivos` 12/12; CobranzaFlow `probar-corregir-precio-base`
    111/111 y `probar-grupos-base` 53/53.
  - **Falta:** `medir-temporal.sql` en el día (quién ya puso la suya y quién entró con la temporal: si alguien entró antes que su dueño, se ve aquí y
    en `auth.sessions`); `apagar_vieja` de cada uno de los cuatro (y de `admin@padillahnos.local`) cuando ya haya entrado con la nueva; los avisos
    de `mensajes.md`, por WhatsApp desde el teléfono de Marcelo, sin la temporal.
  - **Si a alguien se le olvida la suya** (desde el 30-nov a las 03:17, CobranzaFlow v3.7.1063): Marcelo entra a CobranzaFlow → Usuarios →
    «Nueva contraseña». Le pone otra temporal con su marca, y al entrar a cualquiera de las cinco apps le pide escoger la suya. Arturo, Gerardo,
    Germán y Noemí, que no tienen CobranzaFlow, salen abajo, en «Sólo en las otras apps». El mismo panel dice quién sigue con la temporal, cuándo
    entró cada quien y cuántas sesiones tiene, y tiene «Cerrar sesiones» (se nota al recargar o en menos de una hora). La contraseña que escoge cada
    quien no se ve en ningún lado: Auth sólo guarda su huella.

**Cómo funciona.**
- **La marca.** La temporal se pone con su marca, `auth.users.raw_app_meta_data.contrasena_temporal = {huella, desde}`. La huella son los 29
  primeros caracteres de su hash (el costo y la sal). La persona no la puede tocar: `app_metadata` sólo lo cambia la llave de servicio.
- **La pantalla.** Con la marca, cada app, en cuanto se entra, saca «Pon tu contraseña nueva» encima de todo. Lo que decide es
  `src/lib/contrasenaNueva.js`, el mismo archivo en las cinco (en el Cotizador, `app/src/lib/`), y su prueba compara la huella. Pide la nueva dos
  veces; Auth la cambia (`updateUser`), la base quita la marca y la sesión se renueva.
- **Que la compu la recuerde.** La cuenta va en una casilla `username` y la nueva en dos `new-password`; al terminar se le ofrece al navegador
  (`navigator.credentials.store`), y la entrada de cada app dice `username` y `current-password`, así que las veces siguientes la llena.
- **La base** (`contrasena_al_entrar_base.sql`): `public.quitar_marca_de_temporal()`, `security definer`, sólo para `authenticated`. Quita la
  marca sólo de quien la llama y sólo si su contraseña ya no es la temporal (la huella cambió): nadie se libra de la pantalla sin poner la suya.
  - Contesta `quitada`, `sin_marca` o `sigue_la_temporal`.
  - Una marca sin huella se quita, para que nadie se quede atorado.
- **Lo que hace Auth** (medido el 29-nov; GoTrue v2.199.0, leído en su código):
  - el mínimo es 6, sin más reglas ni la lista de contraseñas filtradas;
  - no pide la contraseña de antes;
  - una de 5 o menos la rechaza (`weak_password`) y la misma de ahora también (`same_password`); con la temporal de 5, nadie se la puede «quedar»;
  - entrar con la temporal sí deja (`weak_password` sólo avisa al entrar);
  - 🔑 **al cambiarla cierra las demás sesiones de esa cuenta** (`LogoutAllExceptMe`): quien la tenía abierta en otra app o en otro equipo vuelve a
    entrar, ya con la suya;
  - el token dura una hora.
- **Quien está adentro cuando se pone la temporal** no sale. La marca le llega cuando su sesión se renueva (a más tardar en una hora) y ahí le sale
  la pantalla. Para poner la suya no necesita saber la temporal.
- **Quien ya la puso en otra app** y allá no se alcanzó a quitar la marca (se cayó la red): al abrir, la app la quita sola y no le pide nada.

**Cuidado con la temporal.**
- No se escribe en el código, en archivos, en commits ni en mensajes.
- `poner_temporal.mjs` la recibe en la variable `TEMPORAL` (o por la entrada estándar), la cifra ahí mismo (bcrypt, costo 10, otra sal en cada
  cuenta) y nunca la imprime.
- A la base sólo llegan los hashes, en un UPDATE de primer nivel. `pg_stat_statements` guarda sus constantes como `$1` y `log_statement=ddl` no lo
  anota (medido el 29-nov). **Un DO sí se guarda entero** en `pg_stat_statements`: por eso no se usa un DO.
- Un hash de una contraseña de 5 se adivina rápido: tampoco el hash se copia a ningún lado.

**El orden** (cada paso con el turno de Central; los OK, de Marcelo):
1. **La base**, con su OK: `node docs/una-sola-cuenta/ensayar-contrasena.mjs` y `--sabotajes` (tienen que decir «ENSAYO OK» y que los 8 caen),
   luego `node docs/una-sola-cuenta/aplicar-contrasena.mjs --aplicar`, y las invariantes de CobranzaFlow y de Almacén.
   - Sin la base, la pantalla nunca sale (nadie tiene marca), así que subir las apps después no rompe nada.
2. **Las cinco apps, una a la vez**, cada una con su candado: CobranzaFlow v3.7.1062 (con su OK), PrintFlow v10.84.197, Almacén, Contabilidad y el
   Cotizador. Después de cada una, su READY y una revisión en producción sin escribir.
3. **La temporal, primero a Marcelo**: `poner_temporal.mjs --aplicar marcelo@sygma.mx`. Entra con ella en una app, pone la suya, y
   `medir-temporal.sql` lo confirma. Así se ve de verdad antes de dársela a nadie.
4. **La temporal a los demás**, con la lista que confirme Marcelo. Sin `--aplicar` el script dice cómo está cada cuenta (si existe, si ya trae la
   marca, cuándo entró, sus sesiones, en qué apps tiene perfil).
5. **Ligar a Karla, Genaro, Dulce y Lupita** a su `nombre@sygma.mx`: `cuentas_29nov.ligar('karla', p_sin_comprobar => true)`, con el OK de
   Marcelo.
   - Con la temporal ya saben la contraseña de la cuenta nueva, que es lo que faltaba el 27-nov para usar `p_sin_comprobar`.
   - Conviene ligar a cada uno cuando Marcelo le da la temporal: a partir de ahí entra a las cinco con su correo.
   - Después de cada `ligar`, las pruebas que usan a las personas contra la base (en «El 27-nov, lo que se hizo», arriba).
   - `apagar_vieja`, cuando cada uno ya haya entrado con la nueva.
6. **Avisarle a la gente** (`mensajes.md`). La temporal se da en persona.
7. **Al final del día**, `medir-temporal.sql`: quién sigue con la temporal.

**Vuelta atrás.** Primero las pantallas (el CHANGELOG de cada app dice cómo), después `contrasena_al_entrar_vuelta_atras.sql`: quita todas las
marcas, la función y su renglón en `schema_migrations`. Quitar la marca no cambia contraseñas: quien todavía tenía la temporal se queda con ella.

## El 27-nov, lo que se hizo

Con el OK de Marcelo de las 19:53 (*«sí, te doy mi OK, sigo tus recomendaciones»*) y los turnos de Central. Todo por la API de administración.

- **19:56:09, el ensayo** (`paso4_ensayo.sql`): 0 fallas. Después, sólo leyendo, no quedó nada.
- **19:56:30, la base** (`paso4_base.sql`, una transacción): `schema_migrations` `20261128015630` («una_sola_cuenta_paso4_base»), 9 personas y 14 fotos.
  - Huellas md5 después: `mi_perfil` 6df8a857…, `_rol_efectivo` 4fa67516…, `quien` 7899bf81… y `verify_actor_role` 8748e8fc….
  - El esquema `cuentas_29nov` no da USAGE a nadie y sus funciones son invoker. Las 4 reemplazadas conservan sus permisos.
- **19:57, `pasar_correo`** de Arturo, Gerardo, Germán y Noemí: ya son `nombre@sygma.mx`, con `diferencias {}`. Mismo id y misma contraseña: quien
  estaba adentro siguió adentro.
- **19:57, `ligar('marcelo')`**: «admin» de PrintFlow pasó a marcelo@sygma.mx, con `diferencias {}`. Había entrado con ella a las 19:39.
  - `admin@padillahnos.local` queda sin perfil y con sus sesiones.
  - Su `apagar_vieja` necesita que Marcelo entre otra vez con la nueva, después de las 19:57.
- **Karla, Genaro, Dulce y Lupita no se ligaron.**
  - Ninguno había entrado con su correo desde el 26-nov (medido a las 18:45 y a las 19:55).
  - `p_sin_comprobar` los habría dejado sin PrintFlow ni Almacén a la siguiente vez que abrieran, con una contraseña de CobranzaFlow que no
    escriben desde agosto u octubre.
  - Se ligan con la contraseña temporal. Hasta entonces entran como siempre, con su nombre.
- **Invariantes después:** CobranzaFlow 94 de 94 y Almacén 34 de 34, como antes.
- **Las pantallas, una app a la vez y cada una con su candado:**
  - PrintFlow v10.84.196: 20:54, READY `dpl_8Be4u6EJJ5z8LZLfQV436ZwYBgum`.
  - Almacén: 21:17, READY `dpl_FwXZH5jbiLUQszj5yqYFf3kEVxqY`.
  - Contabilidad: 21:19, READY `dpl_2uc2LoF9K4RMGE7mrvpVpCEbnPmx`.
  - Las vueltas atrás de cada una, ensayadas, en su CHANGELOG.
- **Lo que el cambio rompió en las pruebas, no en las apps:**
  - Cuatro pruebas simulaban a las personas con el id escrito, y el de «admin» ya no tiene renglón:
    - PrintFlow: `permisos` y `archivos`. El primer candado de la 196 frenó por eso.
    - CobranzaFlow: `probar-corregir-precio-base` y `probar-grupos-base`.
  - Ahora buscan a cada quien por su usuario: PrintFlow e442ec2 y CobranzaFlow v3.7.1060.
  - La copia de la base de las pruebas de Almacén (`tests/invariantes/esquema.sql`) se regeneró con las 3 funciones nuevas.
  - La base no trae escrito ningún id de cuenta: lo medí sólo leyendo en funciones, RLS, vistas, valores por defecto y cron.
- ✅ **Antes de ligar a Karla: arreglado el 29-nov** en CobranzaFlow v3.7.1061. La base se aplicó a las 11:58 por la API, con el OK de Marcelo
  («OK aplicar y subir la 1061»), versión `20261129175841`. Lo había visto el ensayo de su `ligar` dentro de `probar-corregir-precio-base`, que se
  deshace: caían cp-50 y cp-52.
  - `public._precio_al_final_quien` miraba primero `public.users`. A una cuenta que está en las dos tablas le decía app «printflow», y
    `corregir_precio_orden` le rechazaba los renglones de Conceptos de CobranzaFlow. A Marcelo le pasó del 27-nov a las 19:57 al 29-nov a las 11:58.
  - Ahora la base lo saca de lo que le mandan. Los renglones sólo los manda Conceptos de CobranzaFlow, así que, si llegan, cuenta la cuenta de
    CobranzaFlow de la persona (`_precio_al_final_quien(p_canal)`). Sin renglones, como siempre: primero PrintFlow. La pantalla de PrintFlow no cambia.
  - Probado con Karla ligada dentro de la prueba y con los cuatro ligados en simulación: 111 de 111. Vuelta atrás:
    `../cobranzaflow/docs/migrations/v3.7.1061_VUELTA_ATRAS.sql`.
  - Lo de la base ya no frena el `ligar` de Karla.
  - Siguen cambiando de firma, no de permisos:
    - `audit_stamp_actor`: lo que Marcelo hace en PrintFlow se firma «marcelo», no «admin (PrintFlow)».
    - `pf_uid_username`: «admin» en las funciones compartidas.
- **Después de cada `ligar`**, correr las pruebas que usan a las personas de verdad contra la base:
  - en PrintFlow, `node tests/romper/permisos.mjs` y `archivos.mjs`;
  - en CobranzaFlow, `node scripts/probar-corregir-precio-base.mjs` y `probar-grupos-base.mjs`, y desde el 30-nov también
    `probar-bitacora-fiscal.mjs`, `probar-oc-sigue-a-su-orden-base.mjs` y `probar-clientes-parecidos.mjs`. Esas tres necesitan una sesión SÓLO de
    PrintFlow, y el `ligar` de las 00:59 se las quitó: frenaron el candado de la 1063 de CobranzaFlow (30-nov, 02:22-02:44). Ahora la arman dentro
    del caso, que se deshace, con el renglón de PrintFlow de esa persona en una cuenta de Auth sin perfil (el detalle, en su `docs/PENDIENTES.md`).

## El plan del 29-nov, en orden (se hizo el 27-nov: arriba)

**Del 26 al 28 (Marcelo ya está):**

1. Cada quien entra una vez a CobranzaFlow con `nombre@sygma.mx` (Karla, Genaro, Dulce y Lupita; el texto en `mensajes.md`). `medir.sql`, columna `entro_con_la_nueva`, tiene que decir 26-nov o después. A quien no se acuerde, Marcelo le da «Nueva contraseña» en CobranzaFlow: están en `cobranza.users`.
2. Las contraseñas débiles de Gerardo, Germán y Noemí: Marcelo se las cambia en persona con `cambiar_contrasena.sql` («Contraseñas», arriba), y cada quien entra una vez con su nombre y la nueva, como hoy. Así el lunes sólo les cambia el correo, y si algo falla se ve antes del domingo.
3. Decidir la fecha del ensayo de Almacén y el corte de Finanzas: dependen de este domingo.

**Domingo 29-nov, sin gente en la planta. Turno a Central; cada SQL con el OK de Marcelo:**

1. Revisar: `git log` de Almacén y de PrintFlow, `medir.sql` y volver a correr `paso4_ensayo.sql`, que tiene que decir `ENSAYO OK`. Si frena por una huella, comparar y ajustar. Después, sólo en una terminal con el OK: `paso4_base.sql` (reemplaza funciones: el conector de VS Code lo rechaza, va por el editor) y revisar el `select` final y las invariantes de Almacén y de CobranzaFlow.
2. Persona por persona, una línea cada una, mirando `diferencias` (tiene que salir `{}`):
   ```sql
   select cuentas_29nov.pasar_correo('arturo');   -- también 'gerardo', 'german', 'noemi'
   select cuentas_29nov.ligar('karla');           -- también 'genaro', 'lupita', 'dulce', 'marcelo'
   ```
   Si alguien no entró con la nueva, `ligar` se niega y lo dice: se decide con Marcelo (esa persona sigue con su cuenta de hoy, o `ligar('…', p_sin_comprobar => true)` con su OK). Empezar por Marcelo: si algo sale mal, él lo ve primero.
3. Las contraseñas (decidido el 8-nov, «Contraseñas», arriba): este día no se cambia ninguna. Si a Gerardo, Germán o Noemí no se les cambió del 26 al 28, se hace el lunes con la persona enfrente, y su mensaje dice «la contraseña te la doy en persona».
4. Lo que dicen las pantallas, en `paso5_pantallas.md`: **ya escrito y probado el 7-nov**, en una rama `cuenta-29nov` de PrintFlow, Almacén y Contabilidad (sólo en la PC, sin subir; los pasos, arriba de esa página). Ese día cada rama se pone encima de lo que haya en `main` (Almacén, con su conversación: cambia todos los días; la misma noche del 7-nov le subieron siete pasadas, una tocó `tests/romper/recorridos.mjs`, que la rama también toca, y aun así se mezcla sin choques; ver esa página), se corre su tanda y sube con su candado, una app a la vez. PrintFlow, ~24 min; Almacén, ~20; Contabilidad, 1. Orden: base → app → Central.
5. **Probar**: Marcelo entra con `marcelo@sygma.mx` a las seis apps, y con la cuenta de pruebas se recorre sin escribir, en los dos dominios de PrintFlow. Vuelta atrás ensayada a mano en Marcelo: `select cuentas_29nov.regresar('marcelo');` y `ligar` otra vez.

**Lunes 30-nov:**

6. Repartir los avisos (`mensajes.md`) antes de las 9:00. Marcelo en la planta: a quien se atore, una nueva («Nueva contraseña» de CobranzaFlow, o `cambiar_contrasena.sql` a Arturo, Gerardo, Germán y Noemí).
7. Cuando cada uno de los cinco ya entró con la nueva: `select cuentas_29nov.apagar_vieja('karla');` (se niega si no ha entrado). Marcelo, el último.

**Después (cuando ya nadie use lo de antes):**

- En el Cotizador, Lupita y los 4 no están en `cotz_users`: si los quiere, es otra decisión.
- Quitar `public.get_user_session`, el esquema `cuentas_29nov` (con la bitácora guardada en el CHANGELOG) y las cuentas viejas, si Marcelo algún día lo pide: «sin borrar ninguna» manda hasta entonces.
