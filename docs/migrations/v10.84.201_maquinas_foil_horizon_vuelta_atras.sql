-- Vuelta atrás de v10.84.201_maquinas_foil_horizon.sql: deja public.machines como estaba el 4-dic antes del alta (22 renglones; la Horizon activa como
-- «Horizon BQ-4GO»). Primero se regresa el código (git revert del commit de la v10.84.201): con la app ofreciendo la Foil, borrarla de aquí haría que
-- mandarle una orden truene.
-- La Foil sólo se borra si nadie la usó: con órdenes o bitácora suyas, la llave lo frena y esta vuelta atrás no la borra (se deja inactiva, para que
-- su historia conserve el nombre).
begin;

update public.machines set status = 'inactive'
where id = 'ac_foil' and (exists (select 1 from public.orders where current_machine = 'ac_foil')
                          or exists (select 1 from public.order_machine_log where machine_id = 'ac_foil'));
delete from public.machines
where id = 'ac_foil' and not exists (select 1 from public.orders where current_machine = 'ac_foil')
                     and not exists (select 1 from public.order_machine_log where machine_id = 'ac_foil')
                     and not exists (select 1 from almacen.activos where machine_id = 'ac_foil');

update public.machines set name = 'Horizon BQ-4GO', full_name = 'Horizon BQ-4GO', status = 'active' where id = 'ac_horizon';

commit;

select id, name, full_name, type, status from public.machines where id in ('ac_foil', 'ac_horizon') order by id;
