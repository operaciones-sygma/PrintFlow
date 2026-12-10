-- v10.84.201 (datos) — las 15 no conformidades por revisar de PrintFlow y la NC-0018 cerrada sin acción correctiva (9-dic-2026).
-- Es lo que se aplicó, por la API de administración de Supabase (el conector contestó «declined» al ensayo de las 11:46: ya no deja pasar un DO que escribe; la ruta, con el OK
--   de Marcelo para ella (9-dic 15:29:26: «Sí, por la API, y cierra la NC-0018 así»)), con el OK escrito de Marcelo en la conversación de PrintFlow (9-dic 11:37:57: «Decirle a la sesión de PrintFlow que registre las no conformidades que
--   decidiste el 7-dic y que ponga la Horizon como inactiva. Necesita tu OK allá. te doy mi OK»), a las 15:32:00. Un solo DO: si algo no cuadra, aborta y no queda nada.
-- Lo decidió Marcelo en la conversación de la ISO (7-dic 18:37:02, «sí a todo», sobre su propuesta del 3-dic, «No conformidades de PrintFlow - propuesta
--   (3-dic).pdf»): se firma como él.
-- Ensayado con rollback el 7-dic a las 18:51:21 (con noviembre y la Horizon) y otra vez el 9-dic a las 15:31:31 (las 15, la NC-0018 y la
--   Horizon), las dos con el aviso a Central: no quedó nada.
-- Noviembre NO se volvió a guardar en «Indicadores del mes»: el OK no lo nombra. Lo guardado el 3-dic sigue contando sus no conformidades como estaban ese
--   día (en el ensayo del 7-dic, guardarlo otra vez cambiaba sólo eso: de 11 abiertas y 2 no eran a 8 abiertas y 5 no eran, y los 3 regresos de «por
--   revisar» a «no eran»). Si Marcelo lo pide, va aparte, como el 3-dic (v10.84.199).

-- Las 15, con la sesión de Marcelo (marcelo@sygma.mx, usuario «admin»). RLS y el disparador no_conformidades_sellos firman «admin», y cada una lleva su
--    renglón de historial con lo que cambió. Es el mismo UPDATE que guarda la ventana «Atender» de la app: sólo lo que cambia, y sólo si nadie la cambió
--    desde que se leyó (cambiada_en is null); además, que siga por revisar. Una que no cambie exactamente un renglón aborta las 15.
--    Quedan: NC-0001, NC-0002 y NC-0012 «No era no conformidad»; las otras 12, «Falta ver si funcionó» («¿Funcionó?» se contesta después).
--    NC-0003 y NC-0007 ya estaban revisadas: no se tocan.
do $ap$
declare k integer;
begin
  perform set_config('lock_timeout', '3s', true);
  perform set_config('request.jwt.claims', '{"sub":"6f68a403-e726-453a-a1ad-599734a56728","role":"authenticated"}', true);
  execute 'set local role authenticated';
  update public.no_conformidades set es_no_conformidad = false, por_que_no = $q$Regresó de CTP a Aprobación: «es impresión digital». No se registró ninguna placa: se corrigió la ruta antes de producir.$q$ where folio = 'NC-0001' and cambiada_en is null and es_no_conformidad is null;
  get diagnostics k = row_count; if k <> 1 then raise exception 'NC-0001: % renglones (esperaba 1)', k; end if;
  update public.no_conformidades set es_no_conformidad = false, por_que_no = $q$Regresó de CTP a Aprobación (razón anotada: «Maquila»): faltaba que el cliente aprobara antes de placas, como pide DIS-F-02. Aprobó el 25-nov; sin placas registradas; se entregó el 1-dic, antes de su fecha (3-dic).$q$ where folio = 'NC-0002' and cambiada_en is null and es_no_conformidad is null;
  get diagnostics k = row_count; if k <> 1 then raise exception 'NC-0002: % renglones (esperaba 1)', k; end if;
  update public.no_conformidades set es_no_conformidad = false, por_que_no = $q$Regresó de Diseño a Validar el mismo día del alta (razón: «no requio»): corrección del alta, sin placas. Se entregó el 2-dic, antes de su fecha (10-dic).$q$ where folio = 'NC-0012' and cambiada_en is null and es_no_conformidad is null;
  get diagnostics k = row_count; if k <> 1 then raise exception 'NC-0012: % renglones (esperaba 1)', k; end if;
  update public.no_conformidades set es_no_conformidad = true, causa = $q$La fecha se prometió sin la del maquilador por escrito; el maquilador entregó tarde.$q$, que_se_hizo = $q$Acción correctiva única (DIR-F-09, decidida por Dirección el 7-dic-2026): usar la fecha estándar que propone PrintFlow y que Producción confirme las de menos de 5 días hábiles o de más de 5,000 piezas; en maquila, la fecha del maquilador por escrito y 2 días de margen. Se revisa con el indicador de enero.$q$ where folio = 'NC-0013' and cambiada_en is null and es_no_conformidad is null;
  get diagnostics k = row_count; if k <> 1 then raise exception 'NC-0013: % renglones (esperaba 1)', k; end if;
  update public.no_conformidades set es_no_conformidad = true, causa = $q$La fecha se prometió sin la del maquilador por escrito; el maquilador entregó tarde.$q$, que_se_hizo = $q$Acción correctiva única (DIR-F-09, decidida por Dirección el 7-dic-2026): usar la fecha estándar que propone PrintFlow y que Producción confirme las de menos de 5 días hábiles o de más de 5,000 piezas; en maquila, la fecha del maquilador por escrito y 2 días de margen. Se revisa con el indicador de enero.$q$ where folio = 'NC-0014' and cambiada_en is null and es_no_conformidad is null;
  get diagnostics k = row_count; if k <> 1 then raise exception 'NC-0014: % renglones (esperaba 1)', k; end if;
  update public.no_conformidades set es_no_conformidad = true, causa = $q$La fecha se prometió sin la del maquilador por escrito; el maquilador entregó tarde.$q$, que_se_hizo = $q$Acción correctiva única (DIR-F-09, decidida por Dirección el 7-dic-2026): usar la fecha estándar que propone PrintFlow y que Producción confirme las de menos de 5 días hábiles o de más de 5,000 piezas; en maquila, la fecha del maquilador por escrito y 2 días de margen. Se revisa con el indicador de enero.$q$ where folio = 'NC-0015' and cambiada_en is null and es_no_conformidad is null;
  get diagnostics k = row_count; if k <> 1 then raise exception 'NC-0015: % renglones (esperaba 1)', k; end if;
  update public.no_conformidades set es_no_conformidad = true, causa = $q$La fecha se prometió sin ver la carga de Producción: compromisos de 1 a 3 días, fines de semana y días de descanso sin contar, u órdenes grandes con la fecha de una chica (riesgo 2 del 6.1).$q$, que_se_hizo = $q$Acción correctiva única (DIR-F-09, decidida por Dirección el 7-dic-2026): usar la fecha estándar que propone PrintFlow y que Producción confirme las de menos de 5 días hábiles o de más de 5,000 piezas; en maquila, la fecha del maquilador por escrito y 2 días de margen. Se revisa con el indicador de enero.$q$ where folio = 'NC-0004' and cambiada_en is null and es_no_conformidad is null;
  get diagnostics k = row_count; if k <> 1 then raise exception 'NC-0004: % renglones (esperaba 1)', k; end if;
  update public.no_conformidades set es_no_conformidad = true, causa = $q$La fecha se prometió sin ver la carga de Producción: compromisos de 1 a 3 días, fines de semana y días de descanso sin contar, u órdenes grandes con la fecha de una chica (riesgo 2 del 6.1).$q$, que_se_hizo = $q$Acción correctiva única (DIR-F-09, decidida por Dirección el 7-dic-2026): usar la fecha estándar que propone PrintFlow y que Producción confirme las de menos de 5 días hábiles o de más de 5,000 piezas; en maquila, la fecha del maquilador por escrito y 2 días de margen. Se revisa con el indicador de enero.$q$ where folio = 'NC-0005' and cambiada_en is null and es_no_conformidad is null;
  get diagnostics k = row_count; if k <> 1 then raise exception 'NC-0005: % renglones (esperaba 1)', k; end if;
  update public.no_conformidades set es_no_conformidad = true, causa = $q$La fecha se prometió sin ver la carga de Producción: compromisos de 1 a 3 días, fines de semana y días de descanso sin contar, u órdenes grandes con la fecha de una chica (riesgo 2 del 6.1).$q$, que_se_hizo = $q$Acción correctiva única (DIR-F-09, decidida por Dirección el 7-dic-2026): usar la fecha estándar que propone PrintFlow y que Producción confirme las de menos de 5 días hábiles o de más de 5,000 piezas; en maquila, la fecha del maquilador por escrito y 2 días de margen. Se revisa con el indicador de enero.$q$ where folio = 'NC-0006' and cambiada_en is null and es_no_conformidad is null;
  get diagnostics k = row_count; if k <> 1 then raise exception 'NC-0006: % renglones (esperaba 1)', k; end if;
  update public.no_conformidades set es_no_conformidad = true, causa = $q$La fecha se prometió sin ver la carga de Producción: compromisos de 1 a 3 días, fines de semana y días de descanso sin contar, u órdenes grandes con la fecha de una chica (riesgo 2 del 6.1).$q$, que_se_hizo = $q$Acción correctiva única (DIR-F-09, decidida por Dirección el 7-dic-2026): usar la fecha estándar que propone PrintFlow y que Producción confirme las de menos de 5 días hábiles o de más de 5,000 piezas; en maquila, la fecha del maquilador por escrito y 2 días de margen. Se revisa con el indicador de enero.$q$ where folio = 'NC-0008' and cambiada_en is null and es_no_conformidad is null;
  get diagnostics k = row_count; if k <> 1 then raise exception 'NC-0008: % renglones (esperaba 1)', k; end if;
  update public.no_conformidades set es_no_conformidad = true, causa = $q$La fecha se prometió sin ver la carga de Producción: compromisos de 1 a 3 días, fines de semana y días de descanso sin contar, u órdenes grandes con la fecha de una chica (riesgo 2 del 6.1).$q$, que_se_hizo = $q$Acción correctiva única (DIR-F-09, decidida por Dirección el 7-dic-2026): usar la fecha estándar que propone PrintFlow y que Producción confirme las de menos de 5 días hábiles o de más de 5,000 piezas; en maquila, la fecha del maquilador por escrito y 2 días de margen. Se revisa con el indicador de enero.$q$ where folio = 'NC-0009' and cambiada_en is null and es_no_conformidad is null;
  get diagnostics k = row_count; if k <> 1 then raise exception 'NC-0009: % renglones (esperaba 1)', k; end if;
  update public.no_conformidades set es_no_conformidad = true, causa = $q$La fecha se prometió sin ver la carga de Producción: compromisos de 1 a 3 días, fines de semana y días de descanso sin contar, u órdenes grandes con la fecha de una chica (riesgo 2 del 6.1).$q$, que_se_hizo = $q$Acción correctiva única (DIR-F-09, decidida por Dirección el 7-dic-2026): usar la fecha estándar que propone PrintFlow y que Producción confirme las de menos de 5 días hábiles o de más de 5,000 piezas; en maquila, la fecha del maquilador por escrito y 2 días de margen. Se revisa con el indicador de enero.$q$ where folio = 'NC-0010' and cambiada_en is null and es_no_conformidad is null;
  get diagnostics k = row_count; if k <> 1 then raise exception 'NC-0010: % renglones (esperaba 1)', k; end if;
  update public.no_conformidades set es_no_conformidad = true, causa = $q$La fecha se prometió sin ver la carga de Producción: compromisos de 1 a 3 días, fines de semana y días de descanso sin contar, u órdenes grandes con la fecha de una chica (riesgo 2 del 6.1).$q$, que_se_hizo = $q$Acción correctiva única (DIR-F-09, decidida por Dirección el 7-dic-2026): usar la fecha estándar que propone PrintFlow y que Producción confirme las de menos de 5 días hábiles o de más de 5,000 piezas; en maquila, la fecha del maquilador por escrito y 2 días de margen. Se revisa con el indicador de enero.$q$ where folio = 'NC-0011' and cambiada_en is null and es_no_conformidad is null;
  get diagnostics k = row_count; if k <> 1 then raise exception 'NC-0011: % renglones (esperaba 1)', k; end if;
  update public.no_conformidades set es_no_conformidad = true, causa = $q$La fecha se prometió sin ver la carga de Producción: compromisos de 1 a 3 días, fines de semana y días de descanso sin contar, u órdenes grandes con la fecha de una chica (riesgo 2 del 6.1).$q$, que_se_hizo = $q$Acción correctiva única (DIR-F-09, decidida por Dirección el 7-dic-2026): usar la fecha estándar que propone PrintFlow y que Producción confirme las de menos de 5 días hábiles o de más de 5,000 piezas; en maquila, la fecha del maquilador por escrito y 2 días de margen. Se revisa con el indicador de enero.$q$ where folio = 'NC-0016' and cambiada_en is null and es_no_conformidad is null;
  get diagnostics k = row_count; if k <> 1 then raise exception 'NC-0016: % renglones (esperaba 1)', k; end if;
  update public.no_conformidades set es_no_conformidad = true, causa = $q$La fecha se prometió sin ver la carga de Producción: compromisos de 1 a 3 días, fines de semana y días de descanso sin contar, u órdenes grandes con la fecha de una chica (riesgo 2 del 6.1).$q$, que_se_hizo = $q$Acción correctiva única (DIR-F-09, decidida por Dirección el 7-dic-2026): usar la fecha estándar que propone PrintFlow y que Producción confirme las de menos de 5 días hábiles o de más de 5,000 piezas; en maquila, la fecha del maquilador por escrito y 2 días de margen. Se revisa con el indicador de enero.$q$ where folio = 'NC-0017' and cambiada_en is null and es_no_conformidad is null;
  get diagnostics k = row_count; if k <> 1 then raise exception 'NC-0017: % renglones (esperaba 1)', k; end if;
  execute 'reset role';
end $ap$;

-- La NC-0018 (la queja de Calzados Finos), con el OK escrito de Marcelo en la conversación de PrintFlow (9-dic 15:29:26: «Sí, por la API, y cierra la NC-0018 así»), a las 15:32:31.
--    Marcelo la cerró sin acción correctiva en la conversación de la ISO (9-dic 13:35:49: «…ellos son de grupo cuadra, el Director del grupo dio
--    instrucciones de que nos compren a nosotros. Calzados son los únicos del grupo con descontento, realmente no hay nada que podamos hacer, ni
--    seguimiento…»). En PrintFlow «Cerrada» es «¿Funcionó?» en «Sí» (no hay «cerrada sin acción correctiva»): la nota de «Qué se hizo» dice qué quiere
--    decir ese «Sí», después de lo del 2-dic, que se queda. Con su sesión, como las 15: firma «admin» y deja su renglón de historial. Cuenta como cerrada
--    en el indicador de diciembre (se guarda el 1-ene; cuenta cerradas, no eficaces); las quejas atendidas a tiempo no cambian (cuentan la primera vez que
--    se escribió «Qué se hizo», el 2-dic).
do $ap$
declare k integer;
begin
  perform set_config('lock_timeout', '3s', true);
  perform set_config('request.jwt.claims', '{"sub":"6f68a403-e726-453a-a1ad-599734a56728","role":"authenticated"}', true);
  execute 'set local role authenticated';
  update public.no_conformidades set funciono = true, que_se_hizo = $q$Se le llamó al cliente y se le dio seguimiento. Se cerró sin acción correctiva (Marcelo, 9-dic-2026): Calzados Finos es del grupo Cuadra y el Director del grupo dio instrucciones de que nos compren a nosotros; Calzados es el único del grupo con descontento y no hay nada más que podamos hacer, ni seguimiento. «¿Funcionó?» dice «Sí» porque ya no hace falta otra acción, no porque se haya comprobado que la llamada lo resolvió.$q$
    where folio = 'NC-0018' and origen = 'queja' and cliente = 'CALZADOS FINOS ITALIANOS' and es_no_conformidad = true and funciono is null
      and que_se_hizo = $q$Se le llamó al cliente y se le dio seguimiento.$q$ and cambiada_en < '2026-12-04 00:00:00+00';
  get diagnostics k = row_count; if k <> 1 then raise exception 'NC-0018: % renglones (esperaba 1)', k; end if;
  execute 'reset role';
end $ap$;
