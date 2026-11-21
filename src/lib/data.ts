/**
 * Capa de acceso a datos: el ÚNICO lugar donde las páginas obtienen datos.
 *
 * - Si .env.local tiene las credenciales de Supabase → consulta la BD real.
 * - Si no → usa los datos de prueba de mock-data.ts.
 *
 * Los nombres de tablas y columnas siguen el diagrama entidad-relación del
 * informe. Si en Supabase se llaman distinto, solo hay que cambiarlos aquí.
 */
import "server-only";
import * as mock from "./mock-data";
import { supabaseConfigurado } from "./supabase/config";
import { createClient } from "./supabase/server";
import type {
  Categoria,
  DetalleEntrada,
  DetalleVenta,
  Entrada,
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

/**
 * Lanza un error legible si Supabase respondió con error.
 * Si la tabla todavía no existe, avisa en la terminal y devuelve vacío
 * para que el resto del sistema siga funcionando.
 */
type Respuesta<T> = {
  data: T | null;
  error: { message: string; code?: string; hint?: string | null } | null;
  count?: number | null;
};

function check<T>(res: Respuesta<T>, que: string): T {
  if (res.error && (res.error.code === "PGRST205" || res.error.code === "42P01")) {
    console.warn(`⚠ La tabla "${que}" no existe en Supabase todavía (ver supabase/crear_tablas_faltantes.sql)`);
    return [] as T;
  }
  if (res.error) {
    throw new Error(`Supabase (${que}): ${res.error.message}${res.error.hint ? ` — ${res.error.hint}` : ""}`);
  }
  return (res.data ?? []) as T;
}

type RelacionSimple<T> = T | T[] | null;

type FilaProducto = Omit<ProductoConCategoria, "categoria" | "precio_venta"> & {
  precio_venta: number | string; // numeric llega como string desde PostgREST en algunos casos
  isc_pct?: number | string;
  categoria: RelacionSimple<{ nombre: string }>;
  producto_proveedor?: Array<{
    proveedor: RelacionSimple<{ nombre: string }>;
  }>;
};

function unico<T>(relacion: RelacionSimple<T> | undefined): T | null {
  if (!relacion) return null;
  return Array.isArray(relacion) ? relacion[0] ?? null : relacion;
}

function normalizarProducto(p: FilaProducto): ProductoConCategoria {
  const proveedores = (p.producto_proveedor ?? [])
    .map((relacion) => unico(relacion.proveedor)?.nombre)
    .filter((nombre): nombre is string => Boolean(nombre));
  return {
    ...p,
    precio_venta: Number(p.precio_venta),
    isc_pct: Number(p.isc_pct ?? 0),
    categoria: unico(p.categoria)?.nombre ?? "—",
    proveedor: proveedores.join(", ") || "—",
  };
}

function mockConCategoria(): ProductoConCategoria[] {
  return mock.productos.map((p) => ({
    ...p,
    categoria: mock.categorias.find((c) => c.id_categoria === p.id_categoria)?.nombre ?? "—",
  }));
}

const COLUMNAS_PRODUCTO =
  "id_producto, id_categoria, nombre, marca, capacidad, anada, stock_actual, stock_minimo, precio_venta, isc_pct, estado, categoria(nombre)";
const COLUMNAS_PRODUCTO_BASE =
  "id_producto, id_categoria, nombre, marca, capacidad, anada, stock_actual, stock_minimo, precio_venta, estado, categoria(nombre)";
const COLUMNAS_PRODUCTO_LISTA =
  `${COLUMNAS_PRODUCTO}, producto_proveedor(proveedor(nombre))`;
const COLUMNAS_PRODUCTO_LISTA_BASE =
  `${COLUMNAS_PRODUCTO_BASE}, producto_proveedor(proveedor(nombre))`;

function faltaColumnaIsc(res: { error: { code?: string; message: string } | null }) {
  return Boolean(res.error && (res.error.code === "PGRST204" || res.error.message.includes("isc_pct")));
}

// ---------------------------------------------------------------------------
// Productos, categorías, proveedores
// ---------------------------------------------------------------------------

export async function getProductos(): Promise<ProductoConCategoria[]> {
  if (!supabaseConfigurado) return mockConCategoria();
  const supabase = await createClient();
  const res = await supabase
    .from("producto")
    .select(COLUMNAS_PRODUCTO_LISTA)
    .neq("estado", "fuera_de_uso")
    .order("id_producto");
  if (faltaColumnaIsc(res)) {
    const fallback = await supabase
      .from("producto")
      .select(COLUMNAS_PRODUCTO_LISTA_BASE)
      .neq("estado", "fuera_de_uso")
      .order("id_producto");
    return check<FilaProducto[]>(fallback as unknown as Respuesta<FilaProducto[]>, "producto")
      .map((p) => normalizarProducto(p));
  }
  return check<FilaProducto[]>(res, "producto").map((p) => normalizarProducto(p));
}

/** Parámetros de consulta para UT-57. */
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

/**
 * UT-57: lista productos de forma paginada y permite filtrar por texto,
 * categoría y estado. La misma consulta funciona con Supabase y con mocks.
 */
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
  const patron = termino ? termino.replace(/[\\%_(),.]/g, "\\$&") : "";
  let consulta = supabase
    .from("producto")
    .select(COLUMNAS_PRODUCTO_LISTA, { count: "exact" })
    .neq("estado", "fuera_de_uso");
  if (termino) {
    // Escapa caracteres que tienen significado en patrones PostgREST.
    consulta = consulta.or(`nombre.ilike.%${patron}%,marca.ilike.%${patron}%`);
  }
  if (idCategoria) consulta = consulta.eq("id_categoria", idCategoria);
  if (estado) consulta = consulta.eq("estado", estado);

  const inicio = (pagina - 1) * limite;
  const res = await consulta.order("id_producto").range(inicio, inicio + limite - 1);
  if (faltaColumnaIsc(res)) {
    let base = supabase
      .from("producto")
      .select(COLUMNAS_PRODUCTO_LISTA_BASE, { count: "exact" })
      .neq("estado", "fuera_de_uso");
    if (termino) base = base.or(`nombre.ilike.%${patron}%,marca.ilike.%${patron}%`);
    if (idCategoria) base = base.eq("id_categoria", idCategoria);
    if (estado) base = base.eq("estado", estado);
    const fallback = await base.order("id_producto").range(inicio, inicio + limite - 1);
    const filas = check<FilaProducto[]>(fallback as unknown as Respuesta<FilaProducto[]>, "producto")
      .map((p) => normalizarProducto(p));
    return { data: filas, total: fallback.count ?? 0 };
  }
  return {
    data: check<FilaProducto[]>(res, "producto").map((p) => normalizarProducto(p)),
    total: res.count ?? 0,
  };
}

export async function getProductosActivos(): Promise<ProductoConCategoria[]> {
  return (await getProductos()).filter((p) => p.estado === "activo");
}

export async function getProducto(id: number) {
  if (!supabaseConfigurado) {
    const p = mockConCategoria().find((x) => x.id_producto === id);
    return p ? { ...p, proveedores: [] as { id_proveedor: number; precio_compra: number; nombre?: string }[] } : null;
  }
  const supabase = await createClient();
  const res = await supabase
    .from("producto")
    .select(`${COLUMNAS_PRODUCTO}, producto_proveedor(id_proveedor, precio_compra, proveedor(nombre))`)
    .eq("id_producto", id)
    .neq("estado", "fuera_de_uso")
    .maybeSingle();
  if (faltaColumnaIsc(res)) {
    const fallback = await supabase
      .from("producto")
      .select(`${COLUMNAS_PRODUCTO_BASE}, producto_proveedor(id_proveedor, precio_compra, proveedor(nombre))`)
      .eq("id_producto", id)
      .neq("estado", "fuera_de_uso")
      .maybeSingle();
    if (fallback.error) check(fallback, "producto");
    if (!fallback.data) return null;
    const fila = fallback.data as unknown as Omit<FilaProducto, "producto_proveedor"> & {
      producto_proveedor: {
        id_proveedor: number;
        precio_compra: number | string;
        proveedor: RelacionSimple<{ nombre: string }>;
      }[];
    };
    return {
      ...normalizarProducto(fila),
      proveedores: fila.producto_proveedor.map((pp) => ({
        id_proveedor: pp.id_proveedor,
        precio_compra: Number(pp.precio_compra),
        nombre: unico(pp.proveedor)?.nombre ?? "—",
      })),
    };
  }
  if (res.error) check(res, "producto");
  if (!res.data) return null;
  const fila = res.data as unknown as Omit<FilaProducto, "producto_proveedor"> & {
    producto_proveedor: {
      id_proveedor: number;
      precio_compra: number | string;
      proveedor: RelacionSimple<{ nombre: string }>;
    }[];
  };
  return {
    ...normalizarProducto(fila),
    proveedores: fila.producto_proveedor.map((pp) => ({
      id_proveedor: pp.id_proveedor,
      precio_compra: Number(pp.precio_compra),
      nombre: unico(pp.proveedor)?.nombre ?? "—",
    })),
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
  if (!supabaseConfigurado) return mock.proveedores.filter((p) => p.estado === "activo");
  const supabase = await createClient();
  const res = await supabase
    .from("proveedor")
    .select("id_proveedor, nombre, ruc, direccion, contacto, telefono, email, estado")
    .eq("estado", "activo")
    .order("nombre");
  return check(res, "proveedor") as Proveedor[];
}

// ---------------------------------------------------------------------------
// Compras / entradas de inventario
// ---------------------------------------------------------------------------

function normalizarEntrada(fila: Record<string, unknown>): Entrada {
  const proveedor = fila.proveedor as { nombre: string } | null | undefined;
  const detalles = (fila.detalle_entrada as Record<string, unknown>[] | undefined) ?? [];
  return {
    ...(fila as unknown as Entrada),
    subtotal: Number(fila.subtotal),
    igv: Number(fila.igv),
    total: Number(fila.total),
    proveedor: proveedor ?? null,
    detalle_entrada: detalles.map((d) => ({
      ...(d as unknown as DetalleEntrada),
      cantidad: Number(d.cantidad),
      precio_compra: Number(d.precio_compra),
      subtotal: Number(d.subtotal),
    })) as DetalleEntrada[],
  };
}

export async function getEntradas(limite = 25): Promise<{ total: number; filas: Entrada[] }> {
  if (!supabaseConfigurado) return { total: 0, filas: [] };
  const supabase = await createClient();
  const res = await supabase
    .from("entrada")
    .select(
      "id_entrada, id_proveedor, id_usuario, tipo_documento, serie, numero, fecha_documento, subtotal, igv, total, estado, observacion, motivo_anulacion, created_at, proveedor(nombre)",
      { count: "exact" },
    )
    .order("fecha_documento", { ascending: false })
    .order("id_entrada", { ascending: false })
    .limit(limite);
  return { total: res.count ?? 0, filas: check(res, "entrada").map((f) => normalizarEntrada(f as Record<string, unknown>)) };
}

export async function getEntrada(id: number): Promise<Entrada | null> {
  if (!supabaseConfigurado) return null;
  const supabase = await createClient();
  const res = await supabase
    .from("entrada")
    .select(
      "id_entrada, id_proveedor, id_usuario, tipo_documento, serie, numero, fecha_documento, subtotal, igv, total, estado, observacion, motivo_anulacion, created_at, proveedor(nombre), detalle_entrada(id_detalle, id_entrada, id_producto, cantidad, precio_compra, subtotal, producto_nombre, producto_marca, producto_capacidad, producto(nombre, marca))",
    )
    .eq("id_entrada", id)
    .maybeSingle();
  if (res.error) check(res, "entrada");
  return res.data ? normalizarEntrada(res.data as Record<string, unknown>) : null;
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
  "id_venta, id_usuario, fecha, fecha_documento, serie, correlativo, serie_correlativo, " +
  "tipo_doc_cliente, cliente_documento, cliente_nombre, forma_pago, subtotal, igv, isc, total, " +
  "observacion, estado, motivo_anulacion, fecha_anulacion, id_usuario_anulacion, ip_registro, estacion";

function normalizarVenta(fila: Record<string, unknown>): Venta {
  return {
    ...(fila as unknown as Venta),
    subtotal: Number(fila.subtotal),
    igv: Number(fila.igv),
    isc: Number(fila.isc),
  };
}

export async function getVentas({ pagina, limite, desde, hasta, estado, qSerie, qCliente }: ConsultaVentas): Promise<PaginaVentas> {
  if (!supabaseConfigurado) return { data: [], total: 0 };

  const supabase = await createClient();
  let consulta = supabase.from("venta").select(COLUMNAS_VENTA, { count: "exact" });
  if (desde) consulta = consulta.gte("fecha", desde);
  if (hasta) consulta = consulta.lte("fecha", `${hasta}T23:59:59`);
  if (estado) consulta = consulta.eq("estado", estado);

  if (qSerie) {
    const patron = qSerie.replace(/[\\%_(),.]/g, "\\$&");
    consulta = consulta.ilike("serie_correlativo", `%${patron}%`);
  }
  if (qCliente) {
    const patron = qCliente.replace(/[\\%_(),.]/g, "\\$&");
    consulta = consulta.or(`cliente_documento.ilike.%${patron}%,cliente_nombre.ilike.%${patron}%`);
  }

  const inicio = (pagina - 1) * limite;
  const res = await consulta.order("fecha", { ascending: false }).range(inicio, inicio + limite - 1);
  return {
    data: check(res, "venta").map((fila) => normalizarVenta(fila as unknown as Record<string, unknown>)),
    total: res.count ?? 0,
  };
}

export async function getVenta(id: number): Promise<VentaConDetalle | null> {
  if (!supabaseConfigurado) return null;
  const supabase = await createClient();
  const cabecera = await supabase.from("venta").select("*").eq("id_venta", id).maybeSingle();
  if (cabecera.error) throw new Error(cabecera.error.message);
  if (!cabecera.data) return null;

  let consulta = supabase
    .from("detalle_venta")
    .select("id_detalle_venta, id_venta, id_producto, cantidad, precio_unitario, descuento_pct, subtotal, estado, producto_nombre, producto_marca, producto_capacidad, producto(nombre, marca, capacidad)")
    .eq("id_venta", id)
    .order("id_detalle_venta");
  if (cabecera.data.estado === "activo") consulta = consulta.eq("estado", "activo");
  const detalles = await consulta;
  if (detalles.error) throw new Error(detalles.error.message);

  const items = (detalles.data ?? []).map((fila) => {
    const producto = unico((fila as unknown as { producto?: RelacionSimple<{ nombre: string }> }).producto);
    const item = fila as unknown as Record<string, unknown>;
    return {
      id_detalle_venta: Number(item.id_detalle_venta),
      id_venta: Number(item.id_venta),
      id_producto: Number(item.id_producto),
      cantidad: Number(item.cantidad),
      precio_unitario: Number(item.precio_unitario),
      descuento_pct: Number(item.descuento_pct),
      subtotal: Number(item.subtotal),
      estado: item.estado as "activo" | "anulado",
      nombre_producto:
        (typeof item.producto_nombre === "string" && item.producto_nombre) ||
        producto?.nombre ||
        `Producto #${Number(item.id_producto)}`,
    } satisfies DetalleVenta;
  });

  return {
    ...normalizarVenta(cabecera.data as Record<string, unknown>),
    items,
  };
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
    .select("id_movimiento, id_producto, id_usuario, tipo, cantidad, fecha, motivo, observaciones, id_entrada, id_venta, costo_unitario, id_documento_ajuste, id_documento_merma", {
      count: "exact",
    })
    .order("fecha", { ascending: false })
    .limit(limite);
  if (res.error) {
    const fallback = await supabase
      .from("movimiento_inventario")
      .select("id_movimiento, id_producto, id_usuario, tipo, cantidad, fecha, motivo, observaciones", { count: "exact" })
      .order("fecha", { ascending: false })
      .limit(limite);
    return { total: fallback.count ?? 0, filas: check<MovimientoInventario[]>(fallback, "movimiento_inventario") };
  }
  return { total: res.count ?? 0, filas: check<MovimientoInventario[]>(res, "movimiento_inventario") };
}

// ---------------------------------------------------------------------------
// Usuario actual
// ---------------------------------------------------------------------------

export interface UsuarioActual {
  id_usuario: string | null;
  nombre: string;
  email: string;
  rol: RolUsuario | string;
}

/**
 * Usuario logueado en Supabase Auth, enlazado con la tabla `usuario` por email.
 * (Si la tabla `usuario` todavía no tiene a esa persona, se muestra el email.)
 */
export async function getUsuarioActual(): Promise<UsuarioActual> {
  if (!supabaseConfigurado) return mock.usuarios[0];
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

export interface MovimientoDia {
  fecha: string; // YYYY-MM-DD (día en hora de Lima)
  dia: string; // etiqueta corta "dd/mm"
  entradas: number; // unidades
  salidas: number; // unidades
  mermas: number; // unidades
}

export interface ResumenDashboard {
  stockTotal: number;
  productosBajoMinimo: number;
  movimientos30Dias: number;
  alertasActivas: number;
  movimientosPorDia: MovimientoDia[];
  productosReposicion: ProductoReposicion[];
}

export interface SugerenciaCompra {
  id_proveedor: number;
  proveedor: string;
  precio_compra: number;
}

export type ProductoReposicion = ProductoConCategoria & {
  cantidad_sugerida: number;
  sugerencia_compra: SugerenciaCompra | null;
};

type FilaSugerenciaCompra = {
  id_producto: number;
  id_proveedor: number;
  precio_compra: number | string;
  fecha_actualizacion?: string | null;
  proveedor: RelacionSimple<{ id_proveedor: number; nombre: string; estado: string }>;
};

async function getSugerenciasCompra(idsProducto: number[]): Promise<Map<number, SugerenciaCompra>> {
  const resultado = new Map<number, SugerenciaCompra>();
  if (!supabaseConfigurado || idsProducto.length === 0) return resultado;

  const supabase = await createClient();
  const res = await supabase
    .from("producto_proveedor")
    .select("id_producto, id_proveedor, precio_compra, fecha_actualizacion, proveedor(id_proveedor, nombre, estado)")
    .in("id_producto", idsProducto);
  if (res.error) {
    if (res.error.code === "PGRST205" || res.error.code === "42P01") return resultado;
    throw new Error(`Supabase (producto_proveedor): ${res.error.message}`);
  }

  const filas = (res.data ?? []) as unknown as FilaSugerenciaCompra[];
  for (const fila of filas) {
    const proveedor = unico(fila.proveedor);
    if (!proveedor || proveedor.estado !== "activo") continue;
    const actual = resultado.get(fila.id_producto);
    const candidato: SugerenciaCompra = {
      id_proveedor: fila.id_proveedor,
      proveedor: proveedor.nombre,
      precio_compra: Number(fila.precio_compra),
    };
    // Se propone el costo más bajo; en empate se conserva el primero recibido.
    if (!actual || candidato.precio_compra < actual.precio_compra) resultado.set(fila.id_producto, candidato);
  }
  return resultado;
}

const ZONA = "America/Lima";
const DIAS_GRAFICO = 30;

/**
 * Las columnas fecha son "timestamp" (sin zona) y las RPC guardan en UTC.
 * Sin la Z, new Date() las lee como hora local y los movimientos de la tarde
 * se iban al día siguiente (y desaparecían del gráfico).
 */
function aIsoUtc(fecha: string) {
  return /Z$|[+-]\d{2}:?\d{2}$/.test(fecha) ? fecha : `${fecha}Z`;
}

/** "YYYY-MM-DD" del instante dado, en hora de Lima. */
function diaLima(fecha: Date) {
  return fecha.toLocaleDateString("en-CA", { timeZone: ZONA });
}

type FilaMov = { tipo: string; fecha: string; cantidad: number };
type FilaMerma = { fecha: string; cantidad: number };

function agruparPorDia(movs: FilaMov[], mermas: FilaMerma[]): MovimientoDia[] {
  const dias = new Map<string, MovimientoDia>();
  for (let i = DIAS_GRAFICO - 1; i >= 0; i--) {
    const fecha = diaLima(new Date(Date.now() - i * 24 * 60 * 60 * 1000));
    const [, mes, dia] = fecha.split("-");
    dias.set(fecha, { fecha, dia: `${dia}/${mes}`, entradas: 0, salidas: 0, mermas: 0 });
  }
  for (const m of movs) {
    const d = dias.get(diaLima(new Date(aIsoUtc(m.fecha))));
    if (!d) continue;
    if (m.tipo === "entrada") d.entradas += Number(m.cantidad) || 0;
    else d.salidas += Number(m.cantidad) || 0;
  }
  for (const m of mermas) {
    const d = dias.get(diaLima(new Date(aIsoUtc(m.fecha))));
    if (d) d.mermas += Number(m.cantidad) || 0;
  }
  return [...dias.values()];
}

export async function getResumenDashboard(): Promise<ResumenDashboard> {
  const productos = await getProductosActivos();
  const bajoMinimo = productos
    .filter((p) => p.stock_actual <= p.stock_minimo)
    .sort((a, b) => a.stock_actual / (a.stock_minimo || 1) - b.stock_actual / (b.stock_minimo || 1));
  const sugerencias = await getSugerenciasCompra(bajoMinimo.map((p) => p.id_producto));
  const productosReposicion: ProductoReposicion[] = bajoMinimo.map((p) => ({
    ...p,
    cantidad_sugerida: Math.max(p.stock_minimo - p.stock_actual, 1),
    sugerencia_compra: sugerencias.get(p.id_producto) ?? null,
  }));

  // Un día de margen para no perder el borde por la zona horaria
  const desde = new Date(Date.now() - (DIAS_GRAFICO + 1) * 24 * 60 * 60 * 1000).toISOString();
  const hace30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  let movimientos30Dias: number;
  let movs: FilaMov[];
  let mermas: FilaMerma[];
  let alertasActivas: number;

  if (!supabaseConfigurado) {
    movimientos30Dias = mock.movimientos.filter((m) => m.fecha >= hace30).length;
    movs = mock.movimientos;
    mermas = [];
    alertasActivas = bajoMinimo.length;
  } else {
    const supabase = await createClient();
    const [c30, m30, mer, alertas] = await Promise.all([
      supabase.from("movimiento_inventario").select("id_movimiento", { count: "exact", head: true }).gte("fecha", hace30),
      supabase.from("movimiento_inventario").select("tipo, fecha, cantidad").gte("fecha", desde),
      supabase.from("merma").select("fecha, cantidad").gte("fecha", desde),
      supabase.from("alerta_stock").select("id_alerta", { count: "exact", head: true }).eq("estado", "activa"),
    ]);
    check(c30, "movimiento_inventario");
    movimientos30Dias = c30.count ?? 0;
    movs = check(m30, "movimiento_inventario") as FilaMov[];
    // Si la tabla merma da error, el gráfico sigue funcionando sin esa serie
    mermas = mer.error ? [] : ((mer.data ?? []) as FilaMerma[]);
    // Si la tabla alerta_stock aún no existe o da error, usamos los productos bajo mínimo
    alertasActivas = alertas.error ? bajoMinimo.length : alertas.count ?? 0;
  }

  return {
    stockTotal: productos.reduce((acc, p) => acc + p.stock_actual, 0),
    productosBajoMinimo: bajoMinimo.length,
    movimientos30Dias,
    alertasActivas,
    movimientosPorDia: agruparPorDia(movs, mermas),
    productosReposicion,
  };
}
