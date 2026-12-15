-- v10.84.214 — «Facturar por partes» le pone a la factura que LIGA el vendedor de su orden (public.assign_invoice_splits con p_allow_link).
--
-- Lo pidió Marcelo el 15-dic (~14:14, por CobranzaFlow Impeccable). F-420 (P-0908 de BRANDING) se ligó por aquí a las 09:52:44 y quedó sin
-- vendedor, con la orden diciendo «Manuel»: la invariante 50 de CobranzaFlow la enseñaba sola. Las otras puertas que ligan ya lo hacen (leído en la
-- base viva el 15-dic): link_invoice_to_order, link_invoice_to_oc, facturar_siguiente_parte, assign_oc_invoice_split_plan y bulk_sell_from_stock.
--
-- Qué hace: a cada factura recién ligada que no trae vendedor propio le pone el de resolve_seller(orders.agent), por cobranza.set_invoice_seller (el
-- guard del vendedor pide su GUC). Esta puerta es sólo de admin y karla, los mismos que set_invoice_seller acepta: un error suyo SÍ sube, como en
-- facturar_siguiente_parte (así no queda una ligada sin vendedor a escondidas). Una orden sin agente, o con uno que no es vendedor, liga sin vendedor,
-- como antes. No toca datos: el vendedor de F-420 lo pone Karla en CobranzaFlow.
--
-- Es un parche de texto a la función viva (regla 7 de PrintFlow: pg_get_functiondef y replace con el ancla contada), no una copia de sus 400 renglones;
-- si la función viva ya no es la que se leyó el 15-dic, no hace nada y lo dice. Después de aplicarla se registra su definición en
-- supabase_migrations.schema_migrations (…_definiciones_vivas), para que un re-apply no resucite la de antes.
-- Sin begin/commit a propósito: así el ensayo (tests/romper/vendedor-al-ligar.mjs --ensayar este archivo) la corre en su transacción y la deshace.
-- Vuelta atrás: v10.84.214_vendedor_al_ligar_por_partes_vuelta_atras.sql (quita el mismo bloque).
do $migracion$
declare
  v_def text := pg_get_functiondef('public.assign_invoice_splits(text,jsonb,text,boolean)'::regprocedure);
  v_ancla text := $ancla$    IF v_cnt <> array_length(v_link_folios, 1) THEN
      RAISE EXCEPTION 'Una factura fue ligada por otra operación en paralelo — reintenta.' USING ERRCODE='40001';
    END IF;
$ancla$;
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
  if position('v10.84.214' in v_def) > 0 then
    raise exception 'assign_invoice_splits ya trae la v10.84.214: no se aplica dos veces';
  end if;
  n := (length(v_def) - length(replace(v_def, v_ancla, ''))) / length(v_ancla);
  if n <> 1 then
    raise exception 'assign_invoice_splits: el ancla está % veces (se esperaba 1): la función viva no es la que se leyó el 15-dic', n;
  end if;
  execute replace(v_def, v_ancla, v_ancla || v_bloque);
end $migracion$;
