-- Retira únicamente el dato de prueba que no debe formar parte de la demo.
-- No tiene movimientos, compras, ventas ni proveedores asociados.
delete from public.producto
 where nombre = 'UT357 Producto Prueba 05'
   and marca = 'UT357 QA';

notify pgrst, 'reload schema';
