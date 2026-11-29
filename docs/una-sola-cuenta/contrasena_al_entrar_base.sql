-- «Contraseña al entrar» (29-nov-2026), la base: quién quita la marca de la contraseña temporal.
--
-- Marcelo, 27-nov (por Central): la misma contraseña temporal para todos y que, la primera vez que entren, cada una de las cinco apps les pida
-- escoger la suya; que la compu la recuerde y que las veces siguientes sea una entrada normal. 29-nov: «pon la misma contraseña temporal a todos…».
--
-- LA MARCA vive en auth.users.raw_app_meta_data.contrasena_temporal = {"huella": left(encrypted_password, 29), "desde": "<cuándo>"}:
--   · la persona no la puede tocar: updateUser sólo cambia user_metadata, y app_metadata pide la llave de servicio (GoTrue v2.199.0, UserUpdate);
--   · llega en la sesión (session.user.app_metadata, y en el JWT): las cinco apps la ven sin preguntarle a la base;
--   · la pone el mismo UPDATE que pone la temporal (poner_temporal.mjs, que cifra aquí y sólo manda el hash), nunca una función de la base: la temporal
--     no se escribe en ningún lado.
-- La huella son los 29 primeros caracteres del hash bcrypt de la temporal: el costo y la sal ($2a$10$ y 22 más). Cada cuenta tiene la suya (otra sal)
-- y cambia en cuanto Auth guarda otra contraseña: la nueva lleva otra sal. Con costo 10, entrar NO reescribe el hash (GoTrue v2.199.0, Authenticate:
-- sólo lo rehace si el costo es mayor a 10 o es 4, y aun así no lo guarda), así que la huella sigue igual hasta que la persona pone la suya.
--
-- public.quitar_marca_de_temporal(): la llama la app de quien acaba de poner la suya (o al abrir, por si ya la había puesto en otra app y ahí no se
-- quitó). Sólo toca la cuenta de auth.uid(), sólo quita esa llave, y sólo si el hash ya no es el de la temporal. Contesta:
--   'quitada'            la contraseña ya no es la temporal: la marca se quitó (la app renueva la sesión para que deje de llegar);
--   'sin_marca'          no había marca;
--   'sigue_la_temporal'  todavía es la temporal: no se quitó nada.
-- Una marca sin huella (no la deja ningún camino de hoy) se quita: así nadie se queda atorado en la pantalla.
--
-- Ensayo contra producción, que se deshace: node docs/una-sola-cuenta/ensayar-contrasena.mjs (con sus sabotajes). Vuelta atrás:
-- contrasena_al_entrar_vuelta_atras.sql. Lo aplica aplicar-contrasena.mjs por la API, en una sola transacción, con su renglón en
-- supabase_migrations.schema_migrations («una_sola_cuenta_contrasena_al_entrar»).

create or replace function public.quitar_marca_de_temporal()
returns text
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_uid uuid := auth.uid();
  v_marca jsonb;
  v_hash text;
begin
  if v_uid is null then
    raise exception 'Sin sesión: sólo quien entró puede quitar la marca de su contraseña temporal.' using errcode = '42501';
  end if;

  select u.raw_app_meta_data -> 'contrasena_temporal', u.encrypted_password
    into v_marca, v_hash
    from auth.users u
   where u.id = v_uid
     for update;

  if not found or v_marca is null or jsonb_typeof(v_marca) = 'null' then
    return 'sin_marca';
  end if;

  if coalesce(v_marca ->> 'huella', '') <> '' and left(coalesce(v_hash, ''), 29) = v_marca ->> 'huella' then
    return 'sigue_la_temporal';
  end if;

  update auth.users
     set raw_app_meta_data = raw_app_meta_data - 'contrasena_temporal',
         updated_at = now()
   where id = v_uid;

  return 'quitada';
end
$fn$;

comment on function public.quitar_marca_de_temporal() is
  'Contraseña al entrar (29-nov-2026): quita la marca contrasena_temporal de la cuenta de auth.uid() sólo si su contraseña ya no es la temporal (la huella: los 29 primeros caracteres del hash). Contesta quitada, sin_marca o sigue_la_temporal. PrintFlow/docs/una-sola-cuenta/LEEME.md, «Contraseñas».';

-- La llama la app de la persona (authenticated); nadie más. Supabase le da EXECUTE a authenticated por su cuenta: aquí se le da a propósito.
revoke all on function public.quitar_marca_de_temporal() from public, anon;
grant execute on function public.quitar_marca_de_temporal() to authenticated;
