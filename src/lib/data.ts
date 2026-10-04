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
  MovimientoInventario,
  ProductoConCategoria,
  Proveedor,
  RolUsuario,
} from "./types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Lanza un error legible si Supabase respondió con error.
 * Si la tabla todavía no existe, avisa en la terminal y devuelve vacío
 * para que el resto del sistema siga funcionando.
 */
function check<T>(
  res: { data: T | null; error: { message: string; code?: string; hint?: string | null } | null },
  que: string,
): T {
  if (res.error && (res.error.code === "PGRST205" || res.error.code === "42P01")) {
    console.warn(`⚠ La tabla "${que}" no existe en Supabase todavía (ver supabase/crear_tablas_faltantes.sql)`);
    return [] as T;
  }
  if (res.error) {
    throw new Error(`Supabase (${que}): ${res.error.message}${res.error.hint ? ` — ${res.error.hint}` : ""}`);
  }
  return (res.data ?? []) as T;
}

type FilaProducto = Omit<ProductoConCategoria, "categoria" | "precio_venta"> & {
  precio_venta: number | string; // numeric llega como string desde PostgREST en algunos casos
  categoria: { nombre: string } | null;
};

function normalizarProducto(p: FilaProducto): ProductoConCategoria {
  return { ...p, precio_venta: Number(p.precio_venta), categoria: p.categoria?.nombre ?? "—" };
}

function mockConCategoria(): ProductoConCategoria[] {
  return mock.productos.map((p) => ({
    ...p,
    categoria: mock.categorias.find((c) => c.id_categoria === p.id_categoria)?.nombre ?? "—",
  }));
}

const COLUMNAS_PRODUCTO =
  "id_producto, id_categoria, nombre, marca, capacidad, anada, stock_actual, stock_minimo, precio_venta, estado, categoria(nombre)";

// ---------------------------------------------------------------------------
// Productos, categorías, proveedores
// ---------------------------------------------------------------------------

export async function getProductos(): Promise<ProductoConCategoria[]> {
  if (!supabaseConfigurado) return mockConCategoria();
  const supabase = await createClient();
  const res = await supabase.from("producto").select(COLUMNAS_PRODUCTO).order("id_producto");
  return check(res, "producto").map((p) => normalizarProducto(p as unknown as FilaProducto));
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
  let consulta = supabase.from("producto").select(COLUMNAS_PRODUCTO, { count: "exact" });
  if (termino) {
    // Escapa caracteres que tienen significado en patrones PostgREST.
    const patron = termino.replace(/[\\%_(),.]/g, "\\$&");
    consulta = consulta.or(`nombre.ilike.%${patron}%,marca.ilike.%${patron}%`);
  }
  if (idCategoria) consulta = consulta.eq("id_categoria", idCategoria);
  if (estado) consulta = consulta.eq("estado", estado);

  const inicio = (pagina - 1) * limite;
  const res = await consulta.order("id_producto").range(inicio, inicio + limite - 1);
  return {
    data: check(res, "producto").map((p) => normalizarProducto(p as unknown as FilaProducto)),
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
    .maybeSingle();
  if (res.error) check(res, "producto");
  if (!res.data) return null;
  const fila = res.data as unknown as FilaProducto & {
    producto_proveedor: {
      id_proveedor: number;
      precio_compra: number | string;
      proveedor: { nombre: string } | null;
    }[];
  };
  return {
    ...normalizarProducto(fila),
    proveedores: fila.producto_proveedor.map((pp) => ({
      id_proveedor: pp.id_proveedor,
      precio_compra: Number(pp.precio_compra),
      nombre: pp.proveedor?.nombre ?? "—",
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
    .select("id_proveedor, nombre, contacto, telefono, email, estado")
    .eq("estado", "activo")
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
// Usuario actual
// ---------------------------------------------------------------------------

export interface UsuarioActual {
  id_usuario: number | null;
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
  /** Últimos 30 días, del más antiguo a hoy. El gráfico recorta 7/14/30. */
  movimientosPorDia: MovimientoDia[];
  productosReposicion: ProductoConCategoria[];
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
    productosReposicion: bajoMinimo,
  };
}
