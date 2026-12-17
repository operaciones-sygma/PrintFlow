-- Vuelta atrás de v10.84.218_telegram_sin_n8n.sql, con el OK de Marcelo. Deja Telegram APAGADO (el n8n de antes ya no existe: no hay a qué regresar) y el
-- disparador letra por letra como estaba. La campana no cambia. La bitácora se queda, con sus columnas nuevas. La función telegram-avisos, sin quien la toque,
-- no hace nada; quitarla de Supabase es aparte.
select cron.unschedule('printflow-telegram-revisar');

update public.app_config set value = 'false'::jsonb, updated_at = now(), updated_by = 'vuelta atrás de v10.84.218' where key = 'telegram_enabled_globally';
delete from public.app_config where key in ('telegram_solo_a', 'telegram_solo_campana', 'telegram_alarmas');

CREATE OR REPLACE FUNCTION public.trigger_telegram_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'net', 'pg_temp'
AS $function$
DECLARE
  v_webhook_url text;
  v_webhook_secret text;
  v_globally_enabled boolean;
  v_request_id bigint;
  v_payload jsonb;
BEGIN
  SELECT value #>> '{}' INTO v_webhook_url FROM public.app_config WHERE key = 'telegram_webhook_url';
  SELECT value #>> '{}' INTO v_webhook_secret FROM public.app_config WHERE key = 'telegram_webhook_secret';
  SELECT (value #>> '{}')::boolean INTO v_globally_enabled FROM public.app_config WHERE key = 'telegram_enabled_globally';

  IF NOT COALESCE(v_globally_enabled, false) OR COALESCE(v_webhook_url, '') = '' THEN
    RETURN NEW;
  END IF;

  -- DECISION 2B (v10.58.41): admin recibe Telegram para new_order, stale_alert Y order_edit.
  -- (Marcelo quiere ver cada edición de órdenes por Telegram.) El resto de tipos sigue solo in-app.
  IF NEW.target_role = 'admin' AND NEW.type NOT IN ('new_order', 'stale_alert', 'order_edit') THEN
    INSERT INTO public.telegram_log (notification_id, status, payload)
    VALUES (NEW.id, 'skipped', jsonb_build_object('reason', 'admin_non_critical_type', 'type', NEW.type));
    RETURN NEW;
  END IF;

  v_payload := jsonb_build_object(
    'notification_id', NEW.id, 'target_role', NEW.target_role, 'order_id', NEW.order_id,
    'type', NEW.type, 'message', NEW.message, 'reason', NEW.reason,
    'by_user', NEW.by_user, 'created_at', NEW.created_at
  );

  SELECT net.http_post(
    url := v_webhook_url, body := v_payload,
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Webhook-Secret', v_webhook_secret)
  ) INTO v_request_id;

  INSERT INTO public.telegram_log (notification_id, request_id, status, payload)
  VALUES (NEW.id, v_request_id, 'queued', v_payload);

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  INSERT INTO public.telegram_log (notification_id, status, error_message)
  VALUES (NEW.id, 'trigger_error', SQLERRM);
  RETURN NEW;
END$function$;

drop function public.telegram_revisar();
drop function public.telegram_tomar(text, boolean);
drop function public.telegram_anotar(text, jsonb);
drop function public.telegram_chats(text);
drop function public.telegram_tocar();
drop function public.telegram_personas(boolean);
drop function public.telegram_ajuste(text);
drop index if exists public.telegram_log_fila;
drop index if exists public.telegram_log_persona;
