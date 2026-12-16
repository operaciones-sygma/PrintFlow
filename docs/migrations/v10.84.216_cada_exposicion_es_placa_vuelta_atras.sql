-- Vuelta atrás de v10.84.216: almacen.v_ctp_placas vuelve a dejar UNA fila por jid+tinta (la definición viva del 16-dic a las 09:59, letra por letra
-- de pg_get_viewdef; su huella md5 era a51890ffe6937cf311e36ec9a8734e04) y se le quita el comentario. Las mismas 13 columnas: lo que lee de ella no
-- cambia. Sólo con el OK de Marcelo. Sin begin ni commit (el ensayo la corre con la migración y la deshace).

create or replace view almacen.v_ctp_placas with (security_invoker = true) as
 SELECT DISTINCT ON ((COALESCE(jid, (COALESCE(job_raw, '?'::text) || '::'::text) || (expuesta_at AT TIME ZONE 'America/Mexico_City'::text)::date::text)), (COALESCE(separacion, '?'::text))) id,
    hostname,
    job_raw,
    folio,
    separacion,
    expuesta_at,
    estado,
    linea_hash,
    recibido_at,
    tamano,
    m2,
    cliente,
    jid
   FROM almacen.ctp_placas p
  WHERE estado = 'done'::text
  ORDER BY (COALESCE(jid, (COALESCE(job_raw, '?'::text) || '::'::text) || (expuesta_at AT TIME ZONE 'America/Mexico_City'::text)::date::text)), (COALESCE(separacion, '?'::text)), expuesta_at;

comment on view almacen.v_ctp_placas is null;
