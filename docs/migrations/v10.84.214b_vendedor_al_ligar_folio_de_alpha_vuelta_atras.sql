-- v10.84.214b — VUELTA ATRÁS: quita de public.assign_historic_folio el bloque que le pone el vendedor de la orden a la factura de Alpha que liga, y la
-- deja como estaba el 15-dic antes de la 214b. Lo ya ligado con vendedor se queda con él (no toca datos). Si la función viva no trae el bloque exacto,
-- no hace nada y lo dice. Después, registrar la definición que quede como …_definiciones_vivas (regla 7).
do $vuelta$
declare
  v_def text := pg_get_functiondef('public.assign_historic_folio(text,text,text)'::regprocedure);
  v_bloque text := $bloque$  -- v10.84.214b — el vendedor de la orden también aquí (la de Alpha que ya existía y se liga), como assign_invoice_splits desde la 214 y las
  --   otras puertas que ligan. Sólo a la que no trae vendedor propio, por set_invoice_seller (el guard pide su GUC). Esta puerta es de admin y karla, los
  --   mismos que set_invoice_seller acepta: un error suyo sube. Sin agente, o con uno que no es vendedor, liga sin vendedor, como antes.
  IF v_result = 'linked' AND v_inv.id IS NOT NULL THEN
    DECLARE v_vend uuid;
    BEGIN
      v_vend := cobranza.resolve_seller(v_order.agent);
      IF v_vend IS NOT NULL AND EXISTS (SELECT 1 FROM cobranza.invoices i
                                        WHERE i.id = v_inv.id AND i.source_order_id = p_order_id AND i.seller IS NULL) THEN
        PERFORM cobranza.set_invoice_seller(v_inv.id, v_vend, p_user);
      END IF;
    END;
  END IF;
$bloque$;
  n int;
begin
  n := (length(v_def) - length(replace(v_def, v_bloque, ''))) / length(v_bloque);
  if n <> 1 then
    raise exception 'assign_historic_folio: el bloque de la 214b está % veces (se esperaba 1): no se toca', n;
  end if;
  execute replace(v_def, v_bloque, '');
end $vuelta$;
