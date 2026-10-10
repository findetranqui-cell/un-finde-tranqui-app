/**
 * Capa de acceso a datos: el ÚNICO lugar donde las páginas obtienen datos.
 * Nombres en SINGULAR, alineados con el esquema de migraciones.
 */
import "server-only";
import * as mock from "./mock-data";
import { supabaseConfigurado } from "./supabase/config";
import { createClient } from "./supabase/server";
import type {
  Categoria,
  MovimientoInventario,
  ProductoConCategoria,
  Proveedor,
  RolUsuario,
  Venta,
  VentaConDetalle,
} from "./types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function check<T>(
  res: { data: T | null; error: { message: string; code?: string; hint?: string | null } | null },
  que: string,
): T {
  if (res.error && (res.error.code === "PGRST205" || res.error.code === "42P01")) {
    console.warn(`⚠ La tabla "${que}" no existe en Supabase todavía`);
    return [] as T;
  }
  if (res.error) {
    throw new Error(`Supabase (${que}): ${res.error.message}${res.error.hint ? ` — ${res.error.hint}` : ""}`);
  }
  return (res.data ?? []) as T;
}

type RelacionSimple<T> = T | T[] | null;

function unico<T>(rel: RelacionSimple<T> | undefined): T | null {
  if (!rel) return null;
  return Array.isArray(rel) ? (rel[0] ?? null) : rel;
}

type FilaProductoCruda = {
  id_producto: number;
  id_categoria: number;
  nombre: string;
  marca: string;
  capacidad: string;
  anada: number;
  descripcion: string | null;
  isc_pct: number | string;
  precio_venta: number | string;
  stock_minimo: number;
  estado: boolean;
  categoria: RelacionSimple<{ nombre: string }>;
  stock_actual: RelacionSimple<{ cantidad: number }>;
};

function normalizarProducto(p: FilaProductoCruda): ProductoConCategoria {
  return {
    id_producto: p.id_producto,
    id_categoria: p.id_categoria,
    nombre: p.nombre,
    marca: p.marca,
    capacidad: p.capacidad,
    anada: p.anada,
    descripcion: p.descripcion,
    isc_pct: Number(p.isc_pct ?? 0),
    precio_venta: Number(p.precio_venta),
    stock_minimo: p.stock_minimo,
    estado: p.estado,
    categoria: unico(p.categoria)?.nombre ?? "—",
    stock_actual: unico(p.stock_actual)?.cantidad ?? 0,
  };
}

function mockConCategoria(): ProductoConCategoria[] {
  return mock.productos.map((p) => ({
    ...p,
    categoria: mock.categorias.find((c) => c.id_categoria === p.id_categoria)?.nombre ?? "—",
    stock_actual: mock.stockMock[p.id_producto] ?? 0,
  }));
}

const COLUMNAS_PRODUCTO =
  "id_producto, id_categoria, nombre, marca, capacidad, anada, descripcion, isc_pct, precio_venta, stock_minimo, estado, categoria(nombre), stock_actual(cantidad)";

// ---------------------------------------------------------------------------
// Productos, categorías, proveedores
// ---------------------------------------------------------------------------

export async function getProductos(): Promise<ProductoConCategoria[]> {
  if (!supabaseConfigurado) return mockConCategoria();
  const supabase = await createClient();
  const res = await supabase.from("producto").select(COLUMNAS_PRODUCTO).order("id_producto");
  return check(res, "producto").map((p) => normalizarProducto(p as unknown as FilaProductoCruda));
}

export interface ConsultaProductos {
  pagina: number;
  limite: number;
  busqueda?: string;
  idCategoria?: number;
  estado?: "activo" | "inactivo";
}

export interface PaginaProductos {
  data: ProductoConCategoria[];
  total: number;
}

export async function getProductosPaginados({
  pagina,
  limite,
  busqueda,
  idCategoria,
  estado,
}: ConsultaProductos): Promise<PaginaProductos> {
  const termino = busqueda?.trim();
  const filtrar = (productos: ProductoConCategoria[]) =>
    productos.filter((p) => {
      const texto = `${p.nombre} ${p.marca}`.toLocaleLowerCase("es");
      const coincideTexto = !termino || texto.includes(termino.toLocaleLowerCase("es"));
      return coincideTexto && (!idCategoria || p.id_categoria === idCategoria) && (!estado || p.estado === estado);
    });

  if (!supabaseConfigurado) {
    const filtrados = filtrar(mockConCategoria());
    const inicio = (pagina - 1) * limite;
    return { data: filtrados.slice(inicio, inicio + limite), total: filtrados.length };
  }

  const supabase = await createClient();
  let consulta = supabase.from("producto").select(COLUMNAS_PRODUCTO, { count: "exact" });
  if (termino) {
    const patron = termino.replace(/[\\%_(),.]/g, "\\$&");
    consulta = consulta.or(`nombre.ilike.%${patron}%,marca.ilike.%${patron}%`);
  }
  if (idCategoria) consulta = consulta.eq("id_categoria", idCategoria);
  if (estado) consulta = consulta.eq("estado", estado);

  const inicio = (pagina - 1) * limite;
  const res = await consulta.order("id_producto").range(inicio, inicio + limite - 1);
  return {
    data: check(res, "producto").map((p) => normalizarProducto(p as unknown as FilaProductoCruda)),
    total: res.count ?? 0,
  };
}

export async function getProductosActivos(): Promise<ProductoConCategoria[]> {
  return (await getProductos()).filter((p) => p.estado);
}

export async function getProducto(id: number) {
  if (!supabaseConfigurado) {
    const p = mockConCategoria().find((x) => x.id_producto === id);
    return p ? { ...p, proveedores: [] as { id_proveedor: number; precio_compra: number; nombre?: string }[] } : null;
  }
  const supabase = await createClient();
  const res = await supabase
    .from("producto")
    .select(COLUMNAS_PRODUCTO)
    .eq("id_producto", id)
    .maybeSingle();
  if (res.error) check(res, "producto");
  if (!res.data) return null;
  return {
    ...normalizarProducto(res.data as unknown as FilaProductoCruda),
    proveedores: [] as { id_proveedor: number; precio_compra: number; nombre?: string }[],
  };
}

export async function getCategorias(): Promise<Categoria[]> {
  if (!supabaseConfigurado) return mock.categorias;
  const supabase = await createClient();
  const res = await supabase
    .from("categoria")
    .select("id_categoria, nombre, descripcion, estado")
    .order("nombre");
  return check(res, "categoria") as Categoria[];
}

export async function getProveedores(): Promise<Proveedor[]> {
  if (!supabaseConfigurado) return mock.proveedores.filter((p) => p.estado);
  const supabase = await createClient();
  const res = await supabase
    .from("proveedor")
    .select("id_proveedor, nombre, ruc, telefono, email, direccion, estado")
    .eq("estado", true)
    .order("nombre");
  return check(res, "proveedor") as Proveedor[];
}

// ---------------------------------------------------------------------------
// Movimientos
// ---------------------------------------------------------------------------

export async function getMovimientos(limite = 25): Promise<{ total: number; filas: MovimientoInventario[] }> {
  if (!supabaseConfigurado) {
    const filas = [...mock.movimientos].sort((a, b) => b.fecha.localeCompare(a.fecha));
    return { total: filas.length, filas: filas.slice(0, limite) };
  }
  const supabase = await createClient();
  const res = await supabase
    .from("movimiento_inventario")
    .select("id_movimiento, id_producto, id_usuario, tipo, cantidad, fecha, motivo, observaciones", {
      count: "exact",
    })
    .order("fecha", { ascending: false })
    .limit(limite);
  return { total: res.count ?? 0, filas: check(res, "movimiento_inventario") as MovimientoInventario[] };
}

// ---------------------------------------------------------------------------
// Ventas
// ---------------------------------------------------------------------------

export interface ConsultaVentas {
  pagina: number;
  limite: number;
  desde?: string;
  hasta?: string;
  estado?: "activo" | "anulado";
  qSerie?: string;
  qCliente?: string;
}

export interface PaginaVentas {
  data: Venta[];
  total: number;
}

const COLUMNAS_VENTA =
  "id_venta, id_usuario, fecha, serie, correlativo, serie_correlativo, " +
  "tipo_doc_cliente, cliente_documento, cliente_nombre, forma_pago, " +
  "subtotal, igv, isc, total, observacion, estado, motivo_anulacion, fecha_anulacion, " +
  "id_usuario_anulacion, ip_registro, estacion";

function normalizarVenta(fila: Record<string, unknown>): Venta {
  return {
    ...fila,
    subtotal: Number(fila.subtotal),
    igv: Number(fila.igv),
    isc: Number(fila.isc),
    total: Number(fila.total),
  } as unknown as Venta;
}

export async function getVentas({
  pagina,
  limite,
  desde,
  hasta,
  estado,
  qSerie,
  qCliente,
}: ConsultaVentas): Promise<PaginaVentas> {
  if (!supabaseConfigurado) {
    const filtradas = mock.ventas
      .filter((v) => !desde || v.fecha >= desde)
      .filter((v) => !hasta || v.fecha <= hasta + "T23:59:59")
      .filter((v) => !estado || v.estado === estado)
      .filter((v) => {
        if (qSerie) {
          const txt = `${v.serie ?? ""}-${v.correlativo ?? ""}`.toLowerCase();
          if (!txt.includes(qSerie.toLowerCase())) return false;
        }
        if (qCliente) {
          const txt = `${v.cliente_documento ?? ""} ${v.cliente_nombre ?? ""}`.toLowerCase();
          if (!txt.includes(qCliente.toLowerCase())) return false;
        }
        return true;
      })
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
    const inicio = (pagina - 1) * limite;
    return { data: filtradas.slice(inicio, inicio + limite), total: filtradas.length };
  }

  const supabase = await createClient();
  let q = supabase.from("venta").select(COLUMNAS_VENTA, { count: "exact" });

  if (desde) q = q.gte("fecha", desde);
  if (hasta) q = q.lte("fecha", hasta + "T23:59:59");
  if (estado) q = q.eq("estado", estado);

  if (qSerie) {
    const patron = qSerie.replace(/[\\%_(),.]/g, "\\$&");
    q = q.ilike("serie_correlativo", `%${patron}%`);
  }
  if (qCliente) {
    const patron = qCliente.replace(/[\\%_(),.]/g, "\\$&");
    q = q.or(`cliente_documento.ilike.%${patron}%,cliente_nombre.ilike.%${patron}%`);
  }

  const inicio = (pagina - 1) * limite;
  const res = await q.order("fecha", { ascending: false }).range(inicio, inicio + limite - 1);
  const filas = check(res, "venta").map((v) => normalizarVenta(v as unknown as Record<string, unknown>));
  return { data: filas, total: res.count ?? 0 };
}

/**
 * Detalle completo de una venta (cabecera + líneas).
 *
 * Sobre las líneas:
 *   * Venta ACTIVA → solo se devuelven las líneas con estado='activo'.
 *     Las líneas con estado='anulado' son versiones previas de ediciones
 *     anteriores y no representan lo que se vendió realmente.
 *   * Venta ANULADA → se devuelven TODAS las líneas (el RPC anular_venta
 *     marca todo como anulado; queremos preservar el historial completo).
 */
export async function getVenta(id: number): Promise<VentaConDetalle | null> {
  if (!supabaseConfigurado) {
    const v = mock.ventas.find((x) => x.id_venta === id);
    if (!v) return null;
    const items = v.estado === "activo"
      ? mock.ventaDetalle.filter((d) => d.id_venta === id && d.estado === "activo")
      : mock.ventaDetalle.filter((d) => d.id_venta === id);
    return { ...v, items };
  }

  const supabase = await createClient();
  const { data: cabecera, error: errCab } = await supabase
    .from("venta")
    .select("*")
    .eq("id_venta", id)
    .maybeSingle();
  if (errCab) throw new Error(errCab.message);
  if (!cabecera) return null;

  let q = supabase
    .from("detalle_venta")
    .select("id_detalle_venta, id_venta, id_producto, cantidad, precio_unitario, descuento_pct, subtotal, estado, producto(nombre, marca, capacidad)")
    .eq("id_venta", id)
    .order("id_detalle_venta");

  if ((cabecera as { estado?: string }).estado === "activo") {
    q = q.eq("estado", "activo");
  }

  const { data: detalles, error: errDet } = await q;
  if (errDet) throw new Error(errDet.message);

  const items = (detalles ?? []).map((d) => {
    const prod = unico(
      (d as unknown as { producto: RelacionSimple<{ nombre: string }> }).producto,
    );
    const resto = { ...d } as Record<string, unknown>;
    delete resto.producto;
    return {
      ...resto,
      cantidad: Number(d.cantidad),
      precio_unitario: Number(d.precio_unitario),
      descuento_pct: Number(d.descuento_pct),
      subtotal: Number(d.subtotal),
      nombre_producto: prod?.nombre ?? "—",
    } as never;
  });

  return {
    ...(cabecera as Record<string, unknown>),
    subtotal: Number(cabecera.subtotal),
    igv: Number(cabecera.igv),
    isc: Number(cabecera.isc),
    total: Number(cabecera.total),
    items,
  } as unknown as VentaConDetalle;
}

// ---------------------------------------------------------------------------
// Usuario actual
// ---------------------------------------------------------------------------

export interface UsuarioActual {
  id_usuario: number | null;
  nombre: string;
  email: string;
  rol: RolUsuario | string;
}

export async function getUsuarioActual(): Promise<UsuarioActual> {
  if (!supabaseConfigurado) {
    const u = mock.usuarios[0];
    return { id_usuario: u.id_usuario, nombre: u.nombre, email: u.email, rol: u.rol };
  }
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const email = (data?.claims?.email as string | undefined) ?? "";
  if (!email) return { id_usuario: null, nombre: "Invitado", email: "", rol: "—" };

  const res = await supabase
    .from("usuario")
    .select("id_usuario, nombre, email, rol")
    .eq("email", email)
    .maybeSingle();
  if (res.data) return res.data as UsuarioActual;
  return { id_usuario: null, nombre: email, email, rol: "sin rol" };
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export interface ResumenDashboard {
  stockTotal: number;
  productosBajoMinimo: number;
  movimientos30Dias: number;
  alertasActivas: number;
  movimientosPorDia: { dia: string; entradas: number; salidas: number }[];
  productosReposicion: ProductoConCategoria[];
}

function agruparPorDia(movs: { tipo: string; fecha: string }[]) {
  const dias = new Map<string, { entradas: number; salidas: number }>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    dias.set(d.toISOString().slice(0, 10), { entradas: 0, salidas: 0 });
  }
  for (const m of movs) {
    const dia = dias.get(new Date(m.fecha).toISOString().slice(0, 10));
    if (!dia) continue;
    if (m.tipo === "entrada") dia.entradas++;
    else dia.salidas++;
  }
  return [...dias.entries()].map(([dia, v]) => ({
    dia: new Date(dia + "T12:00:00").toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit" }),
    ...v,
  }));
}

export async function getResumenDashboard(): Promise<ResumenDashboard> {
  const productos = await getProductosActivos();
  const bajoMinimo = productos
    .filter((p) => p.stock_actual <= p.stock_minimo)
    .sort((a, b) => a.stock_actual / (a.stock_minimo || 1) - b.stock_actual / (b.stock_minimo || 1));

  const hace30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const hace14 = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();

  let movimientos30Dias: number;
  let movs14: { tipo: string; fecha: string }[];
  let alertasActivas: number;

  if (!supabaseConfigurado) {
    movimientos30Dias = mock.movimientos.filter((m) => m.fecha >= hace30).length;
    movs14 = mock.movimientos;
    alertasActivas = bajoMinimo.length;
  } else {
    const supabase = await createClient();
    const [c30, m14, alertas] = await Promise.all([
      supabase.from("movimiento_inventario").select("id_movimiento", { count: "exact", head: true }).gte("fecha", hace30),
      supabase.from("movimiento_inventario").select("tipo, fecha").gte("fecha", hace14),
      supabase.from("alerta_stock").select("id_alerta", { count: "exact", head: true }).eq("estado", "activa"),
    ]);
    check(c30, "movimiento_inventario");
    movimientos30Dias = c30.count ?? 0;
    movs14 = check(m14, "movimiento_inventario") as { tipo: string; fecha: string }[];
    alertasActivas = alertas.error ? bajoMinimo.length : alertas.count ?? 0;
  }

  return {
    stockTotal: productos.reduce((acc, p) => acc + p.stock_actual, 0),
    productosBajoMinimo: bajoMinimo.length,
    movimientos30Dias,
    alertasActivas,
    movimientosPorDia: agruparPorDia(movs14),
    productosReposicion: bajoMinimo,
  };
}
