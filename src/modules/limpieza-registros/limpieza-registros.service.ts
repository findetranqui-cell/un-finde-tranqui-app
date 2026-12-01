import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { CandidatoLimpieza, TipoRegistroLimpieza } from "@/modules/limpieza-registros/limpieza-registros.types";
import type { Resultado } from "@/modules/productos/productos.service";

const MESES_RETENCION = 2;

/**
 * Datos de demostración únicamente para desarrollo local mientras la
 * migración de UT-357 aún no está publicada en el proyecto remoto. No se
 * insertan en Supabase ni se activan en builds de producción.
 */
const candidatosPrueba: CandidatoLimpieza[] = [
  { tipo: "producto", id_registro: 9701, nombre: "Vino Reserva de Prueba", detalle: "Bodega Demo · 750 ml", fecha_baja: "2026-07-01T10:00:00.000Z", dias_inactivo: 143, motivo: "Catálogo descontinuado" },
  { tipo: "producto", id_registro: 9702, nombre: "Whisky Roble de Prueba", detalle: "Destilería Demo · 700 ml", fecha_baja: "2026-06-15T10:00:00.000Z", dias_inactivo: 159, motivo: "Producto sin rotación" },
  { tipo: "producto", id_registro: 9703, nombre: "Gin Botánico de Prueba", detalle: "Demo Spirits · 750 ml", fecha_baja: "2026-05-20T10:00:00.000Z", dias_inactivo: 185, motivo: "Proveedor dejó de comercializarlo" },
  { tipo: "producto", id_registro: 9704, nombre: "Ron Añejo de Prueba", detalle: "Casa Demo · 1 L", fecha_baja: "2026-04-10T10:00:00.000Z", dias_inactivo: 225, motivo: "Presentación reemplazada" },
  { tipo: "producto", id_registro: 9705, nombre: "Pisco Mosto Verde de Prueba", detalle: "Quebranta Demo · 700 ml", fecha_baja: "2026-03-05T10:00:00.000Z", dias_inactivo: 261, motivo: "Registro de prueba antiguo" },
  { tipo: "producto", id_registro: 9706, nombre: "Cerveza Artesanal de Prueba", detalle: "Cervecería Demo · 355 ml", fecha_baja: "2026-02-10T10:00:00.000Z", dias_inactivo: 284, motivo: "Línea discontinuada" },
  { tipo: "proveedor", id_registro: 9801, nombre: "Distribuidora Demo Norte", detalle: "RUC 20970000001 · demo-norte@example.com", fecha_baja: "2026-07-01T10:00:00.000Z", dias_inactivo: 143, motivo: "Proveedor sin operaciones" },
  { tipo: "proveedor", id_registro: 9802, nombre: "Importaciones Demo Sur", detalle: "RUC 20970000002 · demo-sur@example.com", fecha_baja: "2026-06-15T10:00:00.000Z", dias_inactivo: 159, motivo: "Relación comercial finalizada" },
  { tipo: "proveedor", id_registro: 9803, nombre: "Bodega Demo Central", detalle: "RUC 20970000003 · demo-central@example.com", fecha_baja: "2026-05-20T10:00:00.000Z", dias_inactivo: 185, motivo: "Proveedor reemplazado" },
  { tipo: "proveedor", id_registro: 9804, nombre: "Licores Demo Andinos", detalle: "RUC 20970000004 · demo-andinos@example.com", fecha_baja: "2026-04-10T10:00:00.000Z", dias_inactivo: 225, motivo: "Sin compras registradas" },
  { tipo: "proveedor", id_registro: 9805, nombre: "Comercializadora Demo Pacífico", detalle: "RUC 20970000005 · demo-pacifico@example.com", fecha_baja: "2026-03-05T10:00:00.000Z", dias_inactivo: 261, motivo: "Registro de prueba antiguo" },
];
const depuradosPrueba = new Set<string>();

export function migracionPendiente(error: string) {
  const texto = error.toLowerCase();
  return texto.includes("schema cache") || texto.includes("could not find the function") || texto.includes("función") && texto.includes("no existe");
}

export function candidatosDePrueba(tipo?: TipoRegistroLimpieza) {
  return candidatosPrueba.filter((candidato) =>
    (!tipo || candidato.tipo === tipo) && !depuradosPrueba.has(`${candidato.tipo}:${candidato.id_registro}`),
  );
}

export function depurarCandidatoDePrueba(tipo: TipoRegistroLimpieza, id: number) {
  const existe = candidatosPrueba.some((candidato) => candidato.tipo === tipo && candidato.id_registro === id);
  if (existe) depuradosPrueba.add(`${tipo}:${id}`);
  return existe;
}

function errorBD(error: { message: string; code?: string }): Resultado<never> {
  if (error.code === "42501" || error.message.toLowerCase().includes("administrador")) {
    return { ok: false, status: 403, error: error.message };
  }
  if (error.code === "P0001") return { ok: false, status: 409, error: error.message };
  if (error.code === "PGRST202" || error.code === "42883") return { ok: false, status: 503, error: `MIGRACION_PENDIENTE: ${error.message}` };
  return { ok: false, status: 500, error: error.message };
}

export async function getCandidatosLimpieza(
  supabase: SupabaseClient,
  tipo?: TipoRegistroLimpieza,
): Promise<Resultado<CandidatoLimpieza[]>> {
  const { data, error } = await supabase.rpc("candidatos_limpieza_registros", {
    p_meses: MESES_RETENCION,
  });
  if (error) return errorBD(error);
  const filas = (Array.isArray(data) ? data : []) as CandidatoLimpieza[];
  return { ok: true, status: 200, data: tipo ? filas.filter((fila) => fila.tipo === tipo) : filas };
}

export async function depurarRegistro(
  supabase: SupabaseClient,
  tipo: TipoRegistroLimpieza,
  id: number,
  motivo: string,
): Promise<Resultado<{ id_registro: number; tipo: TipoRegistroLimpieza }>> {
  const funcion = tipo === "producto" ? "depurar_producto" : "depurar_proveedor";
  const parametros = tipo === "producto"
    ? { p_id_producto: id, p_motivo: motivo }
    : { p_id_proveedor: id, p_motivo: motivo };
  const { data, error } = await supabase.rpc(funcion, parametros);
  if (error) return errorBD(error);
  if (!data || typeof data !== "object") return { ok: false, status: 404, error: "El registro no existe" };
  const fila = data as { id_producto?: number; id_proveedor?: number; estado?: string };
  const idRegistro = tipo === "producto" ? fila.id_producto : fila.id_proveedor;
  if (!idRegistro || fila.estado !== "fuera_de_uso") {
    return { ok: false, status: 500, error: "No se pudo completar la depuración" };
  }
  return { ok: true, status: 200, data: { id_registro: idRegistro, tipo } };
}

export { MESES_RETENCION };
