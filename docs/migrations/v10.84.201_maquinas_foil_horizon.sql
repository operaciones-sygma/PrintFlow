-- v10.84.201 — las máquinas de la planta (4-dic-2026). Sólo datos de public.machines: no cambia ninguna tabla, función ni permiso.
--   · La Foil Vektor, de alta. Marcelo, 4-dic, en «Pendientes interactivos del módulo ISO»: a «¿La damos de alta en PrintFlow para asignarle órdenes de
--     foil?», «4 Si porfavor»; y «desde noviembre, Memo la opera». En Planta es la pieza m-10 (su ficha: Vektor VEKS-750FS, estampado en caliente y suaje);
--     en Almacén, ACT-0041.
--   · La Horizon, inactiva y con su nombre, BQ-460. Gerardo, 1-dic, en la toma de conciencia de la ISO: «No, piezas, no se usa»; la ISO lo tenía pendiente
--     «antes del 10». La placa dice «…460» (ficha m-7) y Almacén ya la llama así (ACT-0019): «BQ-4GO» era un error de dedo. Nunca se usó en PrintFlow (0
--     renglones en order_machine_log, 0 órdenes y 0 planes).
--   · Su paro abierto (maintenance_log 3b67303f…, «FALTAN PIEZAS Y OPERADOR», desde el 27-jul) se queda ABIERTO: sigue sin piezas ni operador, y cerrarlo
--     anotaría una reparación que no hubo. Con la máquina inactiva no sale en ninguna pantalla. Los indicadores del mes no leen paros ni máquinas.
-- Va ANTES del código: la app trae su lista fija (MACHINES, src/App.jsx), y la llave de orders.current_machine y de order_machine_log.machine_id rechaza una
-- máquina que no está aquí. tests/romper/maquinas.mjs compara las dos listas.
-- Ensayada con rollback el 4-dic a las 12:53:20, por el camino normal: P-0881 a la Foil con move_order_in_queue y su order_machine_log, con la sesión
-- de Marcelo.
-- Aplicada en dos partes, cada una con el OK escrito de Marcelo en la conversación de PrintFlow y el aviso a Central:
--   · la Foil, el 7-dic a las 13:44:20, por la API de administración de Supabase (OK de las 13:42:58: «Sí: da de alta la Foil, es la vektor»);
--   · la Horizon, el 9-dic a las 15:32:47 (la hora de la base justo después: public.machines no guarda hora), por la API de administración (OK de las
--     11:37:57: «…que ponga la Horizon como inactiva…»; la ruta, con su OK de las 15:29:26: «Sí, por la API, y cierra la NC-0018 así»), ensayada con
--     rollback a las 15:31:31 junto con las no conformidades, con un chequeo más: que no tuviera órdenes vivas. Su paro sigue abierto.
-- Vuelta atrás: v10.84.201_maquinas_foil_horizon_vuelta_atras.sql.
begin;

insert into public.machines (id, name, full_name, type, status, sub_description, sort_order)
values ('ac_foil', 'Foil Vektor', 'Vektor VEKS-750FS (foil y suaje 52×74)', 'acabados', 'active', 'Estampado y suaje', 22);

update public.machines set name = 'Horizon BQ-460', full_name = 'Horizon BQ-460', status = 'inactive'
where id = 'ac_horizon' and status = 'active' and name = 'Horizon BQ-4GO';

commit;

select id, name, full_name, type, status, sub_description, sort_order from public.machines where id in ('ac_foil', 'ac_horizon') order by id;
