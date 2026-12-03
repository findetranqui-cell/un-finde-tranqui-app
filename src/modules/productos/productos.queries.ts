/**
 * Consultas de lectura — productos. Antes estaban en lib/data.ts.
 * Si .env.local no tiene Supabase, usan los datos de prueba de db/mock-data.ts.
 */
import "server-only";
import { check, type RelacionSimple, type Respuesta, unico } from "@/db/consultas";
import * as mock from "@/db/mock-data";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";
import type { ProductoConCategoria } from "@/modules/productos/productos.types";

type FilaProducto = Omit<ProductoConCategoria, "categoria" | "precio_venta"> & {
  precio_venta: number | string; // numeric llega como string desde PostgREST en algunos casos
  isc_pct?: number | string;
  categoria: RelacionSimple<{ nombre: string }>;
  producto_proveedor?: Array<{
    proveedor: RelacionSimple<{ nombre: string }>;
  }>;
};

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
  incluirProveedores?: boolean;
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
  incluirProveedores = true,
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
  const columnas = incluirProveedores ? COLUMNAS_PRODUCTO_LISTA : COLUMNAS_PRODUCTO;
  const columnasBase = incluirProveedores ? COLUMNAS_PRODUCTO_LISTA_BASE : COLUMNAS_PRODUCTO_BASE;

  let consulta = supabase
    .from("producto")
    .select(columnas, { count: "exact" })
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
      .select(columnasBase, { count: "exact" })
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
    data: check<FilaProducto[]>(res as unknown as Respuesta<FilaProducto[]>, "producto").map((p) =>
      normalizarProducto(p),
    ),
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
