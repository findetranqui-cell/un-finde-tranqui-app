import "server-only";

import { getMovimientos } from "@/modules/inventario/inventario.queries";
import { getProducto } from "@/modules/productos/productos.queries";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";
import type { FilaKardex, KardexProducto } from "@/modules/kardex/kardex.types";
import type { MovimientoInventario } from "@/modules/inventario/inventario.types";

type FilaRpc = Omit<FilaKardex, "entrada" | "salida" | "saldo_fisico" | "costo_unitario" | "saldo_valorizado"> & {
  entrada: number | string;
  salida: number | string;
  saldo_fisico: number | string;
  costo_unitario: number | string | null;
  saldo_valorizado: number | string;
};

function numero(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function costoActual(producto: NonNullable<Awaited<ReturnType<typeof getProducto>>>) {
  const costos = producto.proveedores.map((proveedor) => Number(proveedor.precio_compra)).filter((costo) => Number.isFinite(costo) && costo > 0);
  return costos.length > 0 ? Math.min(...costos) : numero(producto.precio_venta);
}

function documentoMovimiento(movimiento: MovimientoInventario) {
  if (movimiento.id_entrada) return `Compra #${movimiento.id_entrada}`;
  if (movimiento.id_venta) return `Venta #${movimiento.id_venta}`;
  return `MOV-${String(movimiento.id_movimiento).padStart(6, "0")}`;
}

function dentroDelPeriodo(fecha: string, desde?: string, hasta?: string) {
  const instante = new Date(fecha).getTime();
  if (!Number.isFinite(instante)) return true;
  if (desde && instante < new Date(`${desde}T00:00:00-05:00`).getTime()) return false;
  if (hasta && instante >= new Date(`${hasta}T23:59:59.999-05:00`).getTime()) return false;
  return true;
}

async function fallbackKardex(idProducto: number, costo: number, desde?: string, hasta?: string) {
  const { filas } = await getMovimientos(1000);
  const movimientos = filas.filter((movimiento) => movimiento.id_producto === idProducto).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id_movimiento - b.id_movimiento);
  let saldoFisico = 0;
  let saldoValorizado = 0;
  const filasPeriodo: FilaKardex[] = [];
  for (const movimiento of movimientos) {
    const cantidad = numero(movimiento.cantidad);
    const entrada = movimiento.tipo === "entrada" ? cantidad : 0;
    const salida = movimiento.tipo === "salida" ? cantidad : 0;
    const costoMovimiento = numero(movimiento.costo_unitario) || costo;
    saldoFisico += entrada - salida;
    saldoValorizado += (entrada - salida) * costoMovimiento;
    if (!dentroDelPeriodo(movimiento.fecha, desde, hasta)) continue;
    filasPeriodo.push({ id_movimiento: movimiento.id_movimiento, fecha: movimiento.fecha, numero_documento: documentoMovimiento(movimiento), detalle_motivo: movimiento.motivo || (entrada ? "Compra" : "Venta comercial"), entrada, salida, saldo_fisico: saldoFisico, costo_unitario: costoMovimiento, saldo_valorizado: Number(saldoValorizado.toFixed(2)) });
  }
  return filasPeriodo;
}

/** Consulta el Kardex valorizado; usa la RPC y conserva un fallback legible si el entorno aún no aplicó la migración. */
export async function getKardexProducto(idProducto: number, desde?: string, hasta?: string): Promise<KardexProducto | null> {
  const producto = await getProducto(idProducto);
  if (!producto) return null;
  const costo = costoActual(producto);
  let filas: FilaKardex[] = [];
  if (supabaseConfigurado) {
    const supabase = await createClient();
    const res = await supabase.rpc("consultar_kardex_producto", { p_id_producto: idProducto, p_desde: desde || null, p_hasta: hasta || null });
    if (!res.error) {
      filas = ((res.data ?? []) as FilaRpc[]).map((fila) => ({ id_movimiento: Number(fila.id_movimiento), fecha: fila.fecha, numero_documento: fila.numero_documento, detalle_motivo: fila.detalle_motivo, entrada: numero(fila.entrada), salida: numero(fila.salida), saldo_fisico: numero(fila.saldo_fisico), costo_unitario: numero(fila.costo_unitario), saldo_valorizado: Number(numero(fila.saldo_valorizado).toFixed(2)) }));
    } else {
      console.warn("No se pudo consultar la RPC del Kardex; se usará el historial disponible.", res.error.message);
    }
  }
  if (filas.length === 0) filas = await fallbackKardex(idProducto, costo, desde, hasta);
  const ultimoSaldoValorizado = filas.length > 0 ? filas[filas.length - 1].saldo_valorizado : 0;
  const valorInventario = Math.max(0, Number(ultimoSaldoValorizado.toFixed(2)));
  return { producto, costo_actual: costo, valor_inventario: valorInventario, filas, total_entrada: filas.reduce((total, fila) => total + fila.entrada, 0), total_salida: filas.reduce((total, fila) => total + fila.salida, 0) };
}
