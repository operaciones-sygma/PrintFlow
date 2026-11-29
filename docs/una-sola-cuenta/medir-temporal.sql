-- «Contraseña al entrar» (29-nov-2026): cómo va la contraseña temporal, sólo leyendo (editor SQL del panel, o por la API).
-- Una cuenta con la marca y «sigue_la_temporal» todavía no pone la suya; sin la marca, ya la puso (o nunca se la pusieron: comparar con la lista
-- de poner_temporal.mjs). «sin_huella» no lo deja ningún camino de hoy: la app la quita al abrir.
select u.email,
       u.raw_app_meta_data -> 'contrasena_temporal' ->> 'desde' as marcada_desde,
       case when coalesce(u.raw_app_meta_data -> 'contrasena_temporal' ->> 'huella', '') = '' then 'sin_huella'
            when left(u.encrypted_password, 29) = u.raw_app_meta_data -> 'contrasena_temporal' ->> 'huella' then 'sigue_la_temporal'
            else 'ya_la_cambio' end as como_va,
       to_char(u.last_sign_in_at at time zone 'America/Mexico_City', 'DD-MM HH24:MI') as entro,
       (select count(*) from auth.sessions s where s.user_id = u.id) as sesiones
  from auth.users u
 where u.raw_app_meta_data ? 'contrasena_temporal'
   and u.deleted_at is null
 order by como_va desc, u.email;
