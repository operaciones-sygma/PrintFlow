-- v10.84.216 (16-dic-2026) — Cada exposición del CTP es una placa: almacen.v_ctp_placas deja de quitar las «repetidas».
--
-- La decisión: Marcelo, 15-dic ~17:19, en la conversación de Almacén, la «1a» (verificada por Central en su transcripción). Lo que midió Almacén
-- el 15-dic: la tabla cruda almacen.ctp_placas cuadra con el contador de ciclos de la máquina y con el REC_LOG del Suprasetter (del 26-ago al 14-dic,
-- 70 de 74 días exactos; la máquina cuenta 1,331 placas, las crudas son 1,356 y las únicas 961), y las «repetidas» que quitaba la vista son copias de
-- la misma tinta: placas de verdad. Desde v10.81.4 (sep-2026) la vista dejaba UNA fila por jid+tinta (DISTINCT ON) creyendo que el log de Prinect
-- escribía la misma placa una vez por etapa del flujo; esa regla se había validado contra las horas de encendido, no contra las placas.
--
-- Desde aquí, un renglón por cada renglón de almacen.ctp_placas en estado 'done' (el 16-dic, 8,810 de 8,810; la parte c de Almacén descuenta también
-- sólo las hechas). Lo que NO cambia: las 13 columnas, en su orden y con sus tipos (CREATE OR REPLACE: v_ctp_placas_dia, v_ctp_placas_mes y
-- v_ctp_resumen, que leen de ella, ni cambian ni se rehacen); security_invoker (se repite el WITH: sin él, CREATE OR REPLACE lo quitaría, la regla 6
-- de CobranzaFlow); sus permisos (sólo authenticated lee: CREATE OR REPLACE los conserva). Sin ORDER BY: el de antes lo pedía el DISTINCT ON, y
-- quien necesita un orden lo pide (el medidor de Germán: expuesta_at, id, por páginas desde v10.84.215).
--
-- Medido el 16-dic a las 09:59, sólo leyendo: desde el último mantenimiento anotado (public.ctp_maintenance, 25-ago 09:30, Germán), la vista de
-- antes da 981 placas y 309.5 m²; ésta, 1,388 renglones y 484.3 m² (567 chicas, 818 grandes y 3 sin tamaño). El medidor del tablero de Germán pasa
-- de «Se acerca el mantenimiento» (300 a 350 m²) a «Mantenimiento vencido» en cuanto se aplique: con la cuenta cruda pasó los 300 m² el 10-nov y los
-- 350 el 23-nov a las 15:30 (Central). La pantalla CTP y «Consumo» de Almacén (v_ctp_placas_dia y _mes) y el resumen de Salud suben igual.
--
-- Lo vigila tests/romper/ctp.mjs (ctp-db-placas-cada-exposicion y ctp-db-placas-columnas). Sin begin ni commit: el ensayo
-- (`node tests/romper/ctp.mjs --ensayar <este archivo>`) lo corre antes de las revisiones en la misma transacción y lo deshace.
-- Vuelta atrás: v10.84.216_cada_exposicion_es_placa_vuelta_atras.sql (la definición de antes, letra por letra).

create or replace view almacen.v_ctp_placas with (security_invoker = true) as
select p.id, p.hostname, p.job_raw, p.folio, p.separacion, p.expuesta_at, p.estado, p.linea_hash, p.recibido_at, p.tamano, p.m2, p.cliente, p.jid
  from almacen.ctp_placas p
 where p.estado = 'done';

comment on view almacen.v_ctp_placas is
  'Un renglón por cada exposición del CTP en estado done: cada una es una placa (Marcelo, 15-dic-2026, la «1a»). Contar placas desde aquí, nunca desde almacen.ctp_placas. v10.84.216';
