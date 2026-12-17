// ============================================================
// telegram-avisos — manda al Telegram de cada quien los avisos de PrintFlow (v10.84.218; Deno / Supabase Edge Function)
// ============================================================
// Reemplaza al flujo de n8n, que dejó de existir el 2-oct-2026 (Marcelo, 16-dic: «hagamoslo sin n8n»). Cómo funciona y cómo se apaga: docs/telegram.md. La
// lógica que se prueba con node vive en logica.js (tanda «telegram»): aquí sólo se conecta con Deno.
//
// La toca la base (public.telegram_tocar, por pg_net) cuando hay un aviso en la fila, y cada hora si algo se quedó. La llamada no trae el aviso: los textos y
// los chats salen de la base (public.telegram_tomar), así que nadie puede usarla para mandar otra cosa.
//
// ⚠ SE DESPLIEGA CON verify_jwt = FALSE, a propósito: pg_net no manda sesión ni llave. Quien entra trae el secreto de public.app_config en la cabecera
//   X-Webhook-Secret, y la base lo compara.
// ⚠ Su despliegue es producción: va con el OK de Marcelo, por la API desde los archivos del commit.
// La llave del bot (TELEGRAM_BOT_TOKEN) la escribe Marcelo en los secretos de Supabase: no está en el código, ni en la base, ni en los registros.
import { servidor } from "./logica.js";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

Deno.serve(servidor({
  leer: (nombre: string) => Deno.env.get(nombre) ?? "",
  esperar: (ms: number) => new Promise(r => setTimeout(r, ms)),
  despues: (p: Promise<unknown>) => EdgeRuntime.waitUntil(p),
  anotarRegistro: (x: unknown) => console.log(JSON.stringify(x)),
}));
