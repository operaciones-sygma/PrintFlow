# Telegram: los avisos de PrintFlow en el teléfono

Desde la v10.84.218 (diciembre de 2026) PrintFlow le habla directo a Telegram. Antes pasaba por un flujo de n8n que dejó de existir el 2 de octubre de 2026: 4,270
avisos se quedaron sin salir y nadie se enteró en dos meses y medio. Marcelo, 16-dic: «si ya no usamos n8n… hagamoslo sin n8n».

## Cómo va un aviso

1. La app o la base guardan el aviso en `public.notifications`. Eso es la campana, y **nunca depende de Telegram**: si algo de aquí falla, el aviso se guarda igual.
2. El disparador `trigger_telegram_notify` ve si esa persona recibe por Telegram. Si sí, deja un renglón en `public.telegram_log` (la fila) y toca la función.
3. La función de Supabase `telegram-avisos` espera 3 segundos, toma lo que haya en la fila, junta los de cada persona en un mensaje y los manda.
4. La función anota en la fila cómo le fue a cada uno. Si Telegram no contestó, el aviso se queda en la fila para la siguiente.
5. Cada hora, al minuto 35, `telegram_revisar()` vuelve a tocar la función si algo se quedó, y avisa si a alguien no le están llegando: en la campana de
   Dirección y, desde la v10.84.219, en su Despertador. Cuando ya se arregló, ese aviso se marca leído solo (v10.84.220).

Un aviso que lleva más de una hora sin salir ya no se manda: en el teléfono ya no sirve, y en la campana sigue.

## A quién le llega

A la misma persona que ve el aviso en su campana: por su rol y, si es vendedor, por su usuario. Además tiene que estar activa, con su chat ligado
(`public.users.telegram_chat_id`) y sin apagarlo (`telegram_enabled`). La regla está en un solo lugar, `telegram_personas()`.

- **A Marcelo** sólo le llegan al teléfono las órdenes nuevas y sus pasos (`new_order`), las estancadas, las ediciones, el aviso del CTP a los 300 m² y la falla de
  Telegram. Lo demás se queda en su campana.
- **De lunes a viernes, de 9:00 a 18:59 y sin festivos**: fuera de ahí los avisos ni se guardan (v10.84.189).
- El mensaje es el texto de la campana con el folio de la orden, porque en el teléfono no se puede tocar para abrirla.

## Los ajustes (`public.app_config`)

| Llave | Qué hace |
|---|---|
| `telegram_enabled_globally` | `false` lo apaga todo. La campana sigue igual. |
| `telegram_solo_a` | Si está, sólo le llega a ese usuario. Así empezó el 17-dic-2026 (`"admin"`); la v10.84.220 la borró para abrirlo a todos. |
| `telegram_solo_campana` | Lista de tipos que se quedan sólo en la campana, para todos. Desde la v10.84.220, `["validation", "oc_change"]`: «ya validó la orden» y «cambió de OC» nada más informan, y eran 1 de cada 5 mensajes. |
| `telegram_webhook_url` | La dirección de la función. |
| `telegram_webhook_secret` | Lo que demuestra que la llamada viene de la base. Se genera en la migración; nadie lo necesita ver. |
| `telegram_alarmas` | De quién ya se avisó que no le llegan, y qué día. La escribe `telegram_revisar()`. |

Cambiar un ajuste es tocar producción: con el OK de Marcelo.

## La llave del bot

El bot es `@SygmaPrintFlowBot`. Su llave es el secreto `TELEGRAM_BOT_TOKEN` de las funciones de Supabase. **La escribe Marcelo**, nunca Claude, y no está en el
código, en la base ni en los registros. Para cambiarla:

1. En Telegram, con `@BotFather`: `/revoke` y escoger el bot. La llave anterior deja de servir. Los chats ligados siguen igual: nadie tiene que hacer nada.
2. En Supabase, Edge Functions → Secrets: `TELEGRAM_BOT_TOKEN`, con la llave nueva. No hace falta volver a desplegar.

## Si la campana o el Despertador dicen que Telegram no está saliendo

El aviso dice desde cuándo y por qué. Sale una vez al día si es a todos o a Marcelo, y una vez por semana si es una persona. En el Despertador de Marcelo sale el
último sin leer, arriba de las órdenes; al escribir SI ENTIENDO se marca leído, y si la falla sigue, al otro día hay uno nuevo.

| Lo que dice | Qué hacer |
|---|---|
| falta la llave del bot en Supabase / la llave del bot no sirve | Ponerla otra vez, con los pasos de arriba. |
| el bot está bloqueado o el chat se borró | Esa persona abre `@SygmaPrintFlowBot` en su Telegram y le da «Iniciar». |
| Telegram no encuentra el chat, o esa cuenta ya no existe | Cambió de cuenta: hay que ligar el chat nuevo. |
| la función que los manda no contestó, o contestó 500 | Ver los registros de `telegram-avisos` en Supabase. |
| Telegram no contestó | Suele arreglarse solo; si sigue al otro día, ver los registros. |

## Ligar, cambiar o quitar a alguien

- **Ligar:** la persona abre `@SygmaPrintFlowBot` y le da «Iniciar» (Telegram no deja que un bot escriba primero). Su número de chat se guarda en
  `public.users.telegram_chat_id`. Con el OK de Marcelo.
- **Quitar:** `telegram_enabled = false`, o desactivar al usuario. Alguien que sale de la empresa deja de recibir en cuanto su usuario queda inactivo.
- **Saber de quién es cada chat:** la función contesta a `{"accion":"quienes"}`, con el secreto, el nombre que tiene cada chat en Telegram. No manda nada.

## Para revisarlo

- `node tests/romper/telegram.mjs`: la función completa contra un Telegram de mentira y la base local, y lo instalado en la base (sólo lectura). Con `--sabotajes`
  quita un candado a la vez y revisa que su prueba caiga; con `--ensayar` corre las migraciones contra la base viva y las deshace.
- Cómo va, sin chats ni textos: `select status, count(*), max(sent_at) from public.telegram_log where usuario is not null group by 1;`

Los renglones de `telegram_log` sin `usuario` son de antes: los 4,270 que n8n no mandó siguen ahí como `queued`, y no pueden salir.

## Cómo se quita

Para apagarlo basta `telegram_enabled_globally = false`. Para regresarlo a sólo Dirección, `docs/migrations/v10.84.220_telegram_a_todos_vuelta_atras.sql`. La vuelta atrás completa es `docs/migrations/v10.84.218_telegram_sin_n8n_vuelta_atras.sql`: deja el
disparador como estaba y Telegram apagado, porque el n8n de antes ya no existe. Todas, con el OK de Marcelo.
