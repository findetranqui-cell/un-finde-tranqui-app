/**
 * DATOS DE PRUEBA — solo para desarrollo del frontend sin Supabase.
 */
import type {
  Categoria,
  DetalleVenta,
  MovimientoInventario,
  Producto,
  Proveedor,
  Usuario,
  Venta,
} from "./types";

export const usuarios: Usuario[] = [
  { id_usuario: 1, nombre: "Ana Admin",      email: "ana@unfindetranqui.pe",    rol: "administrador", estado: true },
  { id_usuario: 2, nombre: "Luis Almacén",   email: "luis@unfindetranqui.pe",   rol: "almacen",       estado: true },
  { id_usuario: 3, nombre: "María Caja",     email: "maria@unfindetranqui.pe",  rol: "caja",          estado: true },
  { id_usuario: 4, nombre: "Carlos Auditor", email: "carlos@unfindetranqui.pe", rol: "auditor",       estado: true },
];

export const categorias: Categoria[] = [
  { id_categoria: 1, nombre: "Vino",    descripcion: "Vinos tintos, blancos y rosados", estado: true },
  { id_categoria: 2, nombre: "Whisky",  descripcion: null, estado: true },
  { id_categoria: 3, nombre: "Ron",     descripcion: null, estado: true },
  { id_categoria: 4, nombre: "Vodka",   descripcion: null, estado: true },
  { id_categoria: 5, nombre: "Pisco",   descripcion: "Pisco peruano", estado: true },
  { id_categoria: 6, nombre: "Cerveza", descripcion: null, estado: true },
  { id_categoria: 7, nombre: "Gin",     descripcion: null, estado: false },
];

export const proveedores: Proveedor[] = [
  { id_proveedor: 1, nombre: "Distribuidora Santa Rita SAC", ruc: "20481234567", telefono: "987654321", email: "ventas@santarita.pe",   direccion: "Av. Los Laureles 145, Lima", estado: true },
  { id_proveedor: 2, nombre: "Licores del Sur EIRL",         ruc: "20556677889", telefono: "912345678", email: null,                    direccion: "Jr. Puno 220, Arequipa",      estado: true },
  { id_proveedor: 3, nombre: "Importaciones Andinas",        ruc: "20601122334", telefono: "956789123", email: "pedidos@andinas.pe",    direccion: "Calle Los Álamos 87, Lima",  estado: true },
];

export const productos: Producto[] = [
  { id_producto: 1,  id_categoria: 1, nombre: "Cabernet Sauvignon Reserva", marca: "Viña Santa Rita", capacidad: "750 ml",      anada: 2022, descripcion: null, isc_pct: 0,  precio_venta: 42.00,  stock_minimo: 15, estado: true },
  { id_producto: 2,  id_categoria: 1, nombre: "Malbec Clásico",             marca: "Trapiche",        capacidad: "750 ml",      anada: 2023, descripcion: null, isc_pct: 0,  precio_venta: 38.00,  stock_minimo: 12, estado: true },
  { id_producto: 3,  id_categoria: 2, nombre: "Johnnie Walker Black",       marca: "Johnnie Walker",  capacidad: "750 ml",      anada: 2020, descripcion: null, isc_pct: 10, precio_venta: 189.00, stock_minimo: 10, estado: true },
  { id_producto: 4,  id_categoria: 3, nombre: "Flor de Caña 7 años",        marca: "Flor de Caña",    capacidad: "750 ml",      anada: 2019, descripcion: null, isc_pct: 10, precio_venta: 95.00,  stock_minimo: 20, estado: true },
  { id_producto: 5,  id_categoria: 4, nombre: "Absolut Vodka Original",     marca: "Absolut",         capacidad: "750 ml",      anada: 2024, descripcion: null, isc_pct: 10, precio_venta: 70.00,  stock_minimo: 15, estado: true },
  { id_producto: 6,  id_categoria: 5, nombre: "Pisco Queirolo Acholado",    marca: "Queirolo",        capacidad: "700 ml",      anada: 2024, descripcion: null, isc_pct: 0,  precio_venta: 55.00,  stock_minimo: 20, estado: true },
  { id_producto: 7,  id_categoria: 6, nombre: "Pilsen Callao Six Pack",     marca: "Pilsen",          capacidad: "6 x 355 ml",  anada: 2026, descripcion: null, isc_pct: 0,  precio_venta: 27.90,  stock_minimo: 24, estado: true },
  { id_producto: 8,  id_categoria: 1, nombre: "Tabernero Borgoña",          marca: "Tabernero",       capacidad: "750 ml",      anada: 2025, descripcion: null, isc_pct: 0,  precio_venta: 22.50,  stock_minimo: 24, estado: true },
  { id_producto: 9,  id_categoria: 2, nombre: "Chivas Regal 12",            marca: "Chivas Regal",    capacidad: "750 ml",      anada: 2014, descripcion: null, isc_pct: 10, precio_venta: 165.00, stock_minimo: 6,  estado: true },
  { id_producto: 10, id_categoria: 5, nombre: "Pisco Portón Mosto Verde",   marca: "Portón",          capacidad: "750 ml",      anada: 2023, descripcion: null, isc_pct: 0,  precio_venta: 129.00, stock_minimo: 8,  estado: true },
];

export const stockMock: Record<number, number> = {
  1: 30, 2: 40, 3: 10, 4: 15, 5: 20, 6: 30, 7: 50, 8: 36, 9: 6, 10: 10,
};

function generateMovimientos(): MovimientoInventario[] {
  const lista: MovimientoInventario[] = [];
  const hoy = new Date();
  let id = 1;
  const cantidadesPorDia = [9, 13, 7, 17, 20, 14, 18, 11, 21, 15, 19, 12, 16, 24];
  cantidadesPorDia.forEach((n, i) => {
    const dia = new Date(hoy);
    dia.setDate(hoy.getDate() - (cantidadesPorDia.length - 1 - i));
    for (let k = 0; k < n; k++) {
      const producto = productos[(id * 7) % productos.length];
      const tipo = k % 3 === 0 ? "entrada" : "salida";
      lista.push({
        id_movimiento: id++,
        id_producto: producto.id_producto,
        tipo,
        cantidad: 1 + ((k * 5) % 6),
        id_entrada: tipo === "entrada" ? 1 : null,
        id_venta: tipo === "salida" ? 1 : null,
        id_movimiento_origen: null,
        motivo_especial: null,
        motivo: tipo === "entrada" ? "Compra a proveedor" : "Venta",
        observaciones: null,
        stock_antes: null,
        stock_despues: null,
        id_usuario: k % 2 === 0 ? 1 : 3,
        ip: "192.168.1.31",
        estacion: "POS-CAJA-01",
        fecha: new Date(dia.setHours(10 + (k % 9), (k * 13) % 60)).toISOString(),
      });
    }
  });
  return lista;
}

export const movimientos: MovimientoInventario[] = generateMovimientos();

// -------------------- Ventas (mock) --------------------
const now = Date.now();
const d = (days: number) => new Date(now - days * 86400000).toISOString();

export const ventas: Venta[] = [
  {
    id_venta: 1, id_usuario: 3, fecha: d(20), serie: "B001", correlativo: "00000001",
    serie_correlativo: "B001-00000001",
    tipo_doc_cliente: null, cliente_documento: null, cliente_nombre: null,
    forma_pago: "efectivo",
    subtotal: 90.00, igv: 16.20, isc: 0, total: 106.20,
    observacion: "Venta mostrador", estado: "activo",
    motivo_anulacion: null, fecha_anulacion: null, id_usuario_anulacion: null,
    ip_registro: "192.168.1.31", estacion: "POS-CAJA-01",
  },
  {
    id_venta: 2, id_usuario: 3, fecha: d(10), serie: "B001", correlativo: "00000002",
    serie_correlativo: "B001-00000002",
    tipo_doc_cliente: "DNI", cliente_documento: "70123456", cliente_nombre: "María López Quispe",
    forma_pago: "tarjeta",
    subtotal: 275.00, igv: 49.50, isc: 27.50, total: 352.00,
    observacion: "Venta mostrador", estado: "activo",
    motivo_anulacion: null, fecha_anulacion: null, id_usuario_anulacion: null,
    ip_registro: "192.168.1.31", estacion: "POS-CAJA-01",
  },
];

export const ventaDetalle: DetalleVenta[] = [
  { id_detalle_venta: 1, id_venta: 1, id_producto: 8, cantidad: 4, precio_unitario: 22.50, descuento_pct: 0, subtotal: 90.00,  estado: "activo", nombre_producto: "Tabernero Borgoña" },
  { id_detalle_venta: 2, id_venta: 2, id_producto: 6, cantidad: 5, precio_unitario: 55.00, descuento_pct: 0, subtotal: 275.00, estado: "activo", nombre_producto: "Pisco Queirolo Acholado" },
];
