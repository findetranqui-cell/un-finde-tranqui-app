import type { Categoria } from "@/modules/categorias/categorias.types";
import type { MovimientoInventario } from "@/modules/inventario/inventario.types";
import type { Producto } from "@/modules/productos/productos.types";
import type { Proveedor } from "@/modules/proveedores/proveedores.types";
import type { Usuario } from "@/modules/auth/auth.types";

export const usuarios: Usuario[] = [
  {
    id_usuario: "00000000-0000-0000-0000-000000000001",
    nombre: "Barbara Martel",
    email: "barbara@unfindetranqui.pe",
    rol: "administrador",
    estado: "activo",
  },
  {
    id_usuario: "00000000-0000-0000-0000-000000000002",
    nombre: "Augusto Condorchua",
    email: "augusto@unfindetranqui.pe",
    rol: "almacenero",
    estado: "activo",
  },
  {
    id_usuario: "00000000-0000-0000-0000-000000000003",
    nombre: "Administrador General",
    email: "admingeneral@unfindetranqui.pe",
    rol: "administrador_general",
    estado: "activo",
  },
  {
    id_usuario: "00000000-0000-0000-0000-000000000004",
    nombre: "Vendedor Caja",
    email: "vendedor@unfindetranqui.pe",
    rol: "vendedor",
    estado: "activo",
  },
];

export const categorias: Categoria[] = [
  {
    id_categoria: 1,
    nombre: "Vino",
    descripcion: "Vinos tintos, blancos y rosados",
    estado: "activo",
  },
  { id_categoria: 2, nombre: "Whisky", descripcion: null, estado: "activo" },
  { id_categoria: 3, nombre: "Ron", descripcion: null, estado: "activo" },
  { id_categoria: 4, nombre: "Vodka", descripcion: null, estado: "activo" },
  {
    id_categoria: 5,
    nombre: "Pisco",
    descripcion: "Pisco peruano",
    estado: "activo",
  },
  { id_categoria: 6, nombre: "Cerveza", descripcion: null, estado: "activo" },
  { id_categoria: 7, nombre: "Gin", descripcion: null, estado: "inactivo" },
];

export const proveedores: Proveedor[] = [
  {
    id_proveedor: 1,
    nombre: "Distribuidora Santa Rita SAC",
    ruc: "20481234567",
    direccion: "Av. Los Laureles 145, Lima",
    contacto: "Carlos Ruiz",
    telefono: "987654321",
    email: "ventas@santarita.pe",
    estado: "activo",
  },
  {
    id_proveedor: 2,
    nombre: "Licores del Sur EIRL",
    ruc: "20556677889",
    direccion: "Jr. Puno 220, Arequipa",
    contacto: "María Torres",
    telefono: "912345678",
    email: null,
    estado: "activo",
  },
  {
    id_proveedor: 3,
    nombre: "Importaciones Andinas",
    ruc: "20601122334",
    direccion: "Calle Los Álamos 87, Lima",
    contacto: null,
    telefono: "956789123",
    email: "pedidos@andinas.pe",
    estado: "activo",
  },
];

export const productos: Producto[] = [
  {
    id_producto: 1,
    id_categoria: 1,
    nombre: "Cabernet Sauvignon Reserva",
    marca: "Viña Santa Rita",
    capacidad: "750 ml",
    anada: 2022,
    stock_actual: 8,
    stock_minimo: 15,
    precio_venta: 42,
    estado: "activo",
  },
  {
    id_producto: 2,
    id_categoria: 2,
    nombre: "Johnnie Walker Black",
    marca: "Johnnie Walker",
    capacidad: "750 ml",
    anada: 2020,
    stock_actual: 4,
    stock_minimo: 10,
    precio_venta: 189,
    estado: "activo",
  },
  {
    id_producto: 3,
    id_categoria: 3,
    nombre: "Flor de Caña 7 años",
    marca: "Flor de Caña",
    capacidad: "750 ml",
    anada: 2019,
    stock_actual: 12,
    stock_minimo: 20,
    precio_venta: 95,
    estado: "activo",
  },
  {
    id_producto: 4,
    id_categoria: 4,
    nombre: "Absolut Vodka Original",
    marca: "Absolut",
    capacidad: "750 ml",
    anada: 2024,
    stock_actual: 24,
    stock_minimo: 15,
    precio_venta: 70,
    estado: "activo",
  },
  {
    id_producto: 5,
    id_categoria: 5,
    nombre: "Pisco Queirolo Acholado",
    marca: "Queirolo",
    capacidad: "700 ml",
    anada: 2024,
    stock_actual: 31,
    stock_minimo: 20,
    precio_venta: 55,
    estado: "activo",
  },
  {
    id_producto: 6,
    id_categoria: 1,
    nombre: "Malbec Clásico",
    marca: "Trapiche",
    capacidad: "750 ml",
    anada: 2023,
    stock_actual: 36,
    stock_minimo: 12,
    precio_venta: 38,
    estado: "activo",
  },
  {
    id_producto: 7,
    id_categoria: 6,
    nombre: "Pilsen Callao Six Pack",
    marca: "Pilsen",
    capacidad: "6 x 355 ml",
    anada: 2026,
    stock_actual: 48,
    stock_minimo: 24,
    precio_venta: 27.9,
    estado: "activo",
  },
  {
    id_producto: 8,
    id_categoria: 2,
    nombre: "Chivas Regal 12",
    marca: "Chivas Regal",
    capacidad: "750 ml",
    anada: 2014,
    stock_actual: 9,
    stock_minimo: 6,
    precio_venta: 165,
    estado: "activo",
  },
  {
    id_producto: 9,
    id_categoria: 3,
    nombre: "Cartavio Black",
    marca: "Cartavio",
    capacidad: "750 ml",
    anada: 2023,
    stock_actual: 18,
    stock_minimo: 10,
    precio_venta: 39.9,
    estado: "activo",
  },
  {
    id_producto: 10,
    id_categoria: 5,
    nombre: "Pisco Portón Mosto Verde",
    marca: "Portón",
    capacidad: "750 ml",
    anada: 2023,
    stock_actual: 7,
    stock_minimo: 8,
    precio_venta: 129,
    estado: "activo",
  },
  {
    id_producto: 11,
    id_categoria: 4,
    nombre: "Smirnoff Red",
    marca: "Smirnoff",
    capacidad: "700 ml",
    anada: 2025,
    stock_actual: 22,
    stock_minimo: 12,
    precio_venta: 45,
    estado: "activo",
  },
  {
    id_producto: 12,
    id_categoria: 1,
    nombre: "Tabernero Borgoña",
    marca: "Tabernero",
    capacidad: "750 ml",
    anada: 2025,
    stock_actual: 60,
    stock_minimo: 24,
    precio_venta: 22.5,
    estado: "activo",
  },
  {
    id_producto: 13,
    id_categoria: 7,
    nombre: "Beefeater London Dry",
    marca: "Beefeater",
    capacidad: "700 ml",
    anada: 2022,
    stock_actual: 0,
    stock_minimo: 4,
    precio_venta: 99,
    estado: "inactivo",
  },
];

/** Genera ~14 días de movimientos de ejemplo terminando hoy. */
function generarMovimientos(): MovimientoInventario[] {
  const lista: MovimientoInventario[] = [];
  const hoy = new Date();
  let id = 1;
  const cantidadesPorDia = [
    9, 13, 7, 17, 20, 14, 18, 11, 21, 15, 19, 12, 16, 24,
  ];
  cantidadesPorDia.forEach((n, i) => {
    const dia = new Date(hoy);
    dia.setDate(hoy.getDate() - (cantidadesPorDia.length - 1 - i));
    for (let k = 0; k < n; k++) {
      const producto = productos[(id * 7) % productos.length];
      const tipo = k % 3 === 0 ? "entrada" : "salida";
      lista.push({
        id_movimiento: id++,
        id_producto: producto.id_producto,
        id_usuario:
          k % 2 === 0
            ? "00000000-0000-0000-0000-000000000001"
            : "00000000-0000-0000-0000-000000000002",
        tipo,
        cantidad: 1 + ((k * 5) % 6),
        fecha: new Date(
          dia.setHours(10 + (k % 9), (k * 13) % 60),
        ).toISOString(),
        motivo: tipo === "entrada" ? "Compra a proveedor" : "Venta",
        observaciones: null,
      });
    }
  });
  return lista;
}

export const movimientos: MovimientoInventario[] = generarMovimientos();
