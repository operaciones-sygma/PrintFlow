-- v10.84.214b — «Folio de Alpha» le pone a la factura de Alpha que LIGA el vendedor de su orden (public.assign_historic_folio, la rama 'linked').
--
-- Marcelo, 15-dic (~16:05): «sí, aplica la 214 y arregla también Folio de Alpha». Es el mismo hueco que la 214 cerró en assign_invoice_splits:
-- assign_historic_folio liga la factura que Alpha ya había emitido (D- o R-, o una histórica importada) con «UPDATE … SET source_order_id» y no
-- resuelve el vendedor (leído en la base viva el 15-dic). Cuando la factura NO existía, la crea el puente (sync_invoice_from_orders), que ya pone el
-- vendedor: esa rama no se toca.
--
-- Qué hace: si se ligó la que ya existía y no trae vendedor propio, le pone el de resolve_seller(orders.agent) por cobranza.set_invoice_seller (el
-- guard del vendedor pide su GUC). Esta puerta es sólo de admin y karla, los mismos que set_invoice_seller acepta: un error suyo SÍ sube. Sin agente, o
-- con uno que no es vendedor, liga sin vendedor, como antes. No toca datos.
-- Parche de texto a la función viva (regla 7), sin begin/commit (el ensayo la corre en su transacción y la deshace). Vuelta atrás: …_vuelta_atras.sql.
do $migracion$
declare
  v_def text := pg_get_functiondef('public.assign_historic_folio(text,text,text)'::regprocedure);
  v_ancla text := $ancla$  IF v_result = 'linked' AND v_inv.id IS NOT NULL THEN
    UPDATE cobranza.invoices SET source_order_id = p_order_id WHERE id = v_inv.id AND source_order_id IS NULL;
  END IF;
$ancla$;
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
  if position('v10.84.214b' in v_def) > 0 then
    raise exception 'assign_historic_folio ya trae la v10.84.214b: no se aplica dos veces';
  end if;
  n := (length(v_def) - length(replace(v_def, v_ancla, ''))) / length(v_ancla);
  if n <> 1 then
    raise exception 'assign_historic_folio: el ancla está % veces (se esperaba 1): la función viva no es la que se leyó el 15-dic', n;
  end if;
  execute replace(v_def, v_ancla, v_ancla || v_bloque);
end $migracion$;
