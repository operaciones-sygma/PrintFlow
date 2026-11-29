-- «Contraseña al entrar» (29-nov-2026): la vuelta atrás de contrasena_al_entrar_base.sql. Con el OK de Marcelo, por la API o en el editor.
--
-- PRIMERO las pantallas (cada app con su vuelta atrás, en su CHANGELOG): con la base de antes, una app con la pantalla nueva que ve una marca no la
-- puede quitar, y la persona se queda en «Pon tu contraseña nueva» aunque ya haya puesto la suya.
--
-- Quita también las marcas que queden: sin la función, nadie se podría quitar la suya. Las contraseñas no se tocan: quien ya puso la suya se queda
-- con ella; quien todavía tiene la temporal, la sigue teniendo (y ya no se le pide cambiarla).

begin;

update auth.users
   set raw_app_meta_data = raw_app_meta_data - 'contrasena_temporal',
       updated_at = now()
 where raw_app_meta_data ? 'contrasena_temporal';

drop function if exists public.quitar_marca_de_temporal();

delete from supabase_migrations.schema_migrations where name = 'una_sola_cuenta_contrasena_al_entrar';

select
  (select count(*) from auth.users where raw_app_meta_data ? 'contrasena_temporal') as marcas_que_quedan,
  to_regprocedure('public.quitar_marca_de_temporal()') is null as funcion_quitada;

commit;
