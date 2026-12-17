-- v10.84.217b (dic-2026) — El aviso del CTP lo corre sólo la base. Complemento de v10.84.217_aviso_a_los_300_m2.sql.
--
-- Supabase le da EXECUTE a anon, a authenticated y también a service_role en toda función nueva. La 217 se lo quitó a los dos primeros; a service_role (la llave
-- interna de las funciones) le quedó. No hace daño (sólo avisa cuando toca), pero no lo necesita: la corre el trabajo programado, que es del dueño. La prueba de la
-- base lo destapó al aplicarla (avi-31); la local no podía verlo porque no imitaba lo que Supabase da de más.
--
-- Vuelta atrás: grant execute on function public.ctp_avisar_mantenimiento(), public.ctp_m2_desde_mantenimiento() to service_role;
revoke execute on function public.ctp_avisar_mantenimiento(), public.ctp_m2_desde_mantenimiento() from service_role;
