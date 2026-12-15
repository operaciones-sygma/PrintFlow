-- v10.84.214 — VUELTA ATRÁS: quita de public.assign_invoice_splits el bloque que le pone a la factura ligada el vendedor de su orden, y la deja como
-- estaba el 15-dic antes de la 214. Lo que ya se ligó con vendedor se queda con él (esto no toca datos). Si la función viva no trae el bloque
-- exacto de la 214, no hace nada y lo dice. Después, registrar la definición que quede como …_definiciones_vivas (regla 7).
do $vuelta$
declare
  v_def text := pg_get_functiondef('public.assign_invoice_splits(text,jsonb,text,boolean)'::regprocedure);
  v_bloque text := $bloque$    -- v10.84.214 — el vendedor de la orden, como las otras puertas que ligan (F-420, P-0908, 15-dic: se ligó por aquí sin vendedor).
    --   Sólo a la que no trae vendedor propio, por set_invoice_seller (el guard pide su GUC). Esta puerta es de admin y karla, los mismos que
    --   set_invoice_seller acepta: un error suyo sube. Sin agente, o con uno que no es vendedor, liga sin vendedor, como antes.
    DECLARE v_vend uuid; v_sin_vend uuid;
    BEGIN
      v_vend := cobranza.resolve_seller(v_order.agent);
      IF v_vend IS NOT NULL THEN
        FOR v_sin_vend IN SELECT i.id FROM cobranza.invoices i
            WHERE i.doc_number = ANY(v_link_folios) AND i.source_order_id = p_order_id AND i.status <> 'cancelada' AND i.seller IS NULL
            ORDER BY i.doc_number LOOP
          PERFORM cobranza.set_invoice_seller(v_sin_vend, v_vend, p_actor);
        END LOOP;
      END IF;
    END;
$bloque$;
  n int;
begin
  n := (length(v_def) - length(replace(v_def, v_bloque, ''))) / length(v_bloque);
  if n <> 1 then
    raise exception 'assign_invoice_splits: el bloque de la 214 está % veces (se esperaba 1): no se toca', n;
  end if;
  execute replace(v_def, v_bloque, '');
end $vuelta$;
