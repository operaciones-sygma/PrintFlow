-- Vuelta atrás de v10.84.217: quita el trabajo programado, las dos funciones y la tabla de qué ciclos se avisaron. Los avisos que ya salieron se quedan
-- en la campana. La app no cambia con esto (no lee nada de aquí). Sólo con el OK de Marcelo. Si se vuelve a aplicar la 217, su semilla marca el ciclo en
-- curso como «no avisar» sólo si ya pasó de 300 m²: uno que no llega todavía avisa a su hora. Sin begin ni commit (el ensayo la corre y la deshace).

select cron.unschedule('printflow-ctp-aviso');
drop function public.ctp_avisar_mantenimiento();
drop function public.ctp_m2_desde_mantenimiento();
drop table public.ctp_avisos_mantenimiento;
