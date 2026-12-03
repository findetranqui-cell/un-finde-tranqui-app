"use server";

/**
 * Server Actions para movimientos, mermas, ajustes y cierre de sesión.
 * (El registro/edición de productos va por la API: src/app/api/productos.)
 *
 * Cada acción: 1) valida con el mismo schema de Zod del formulario,
 * 2) verifica la sesión y permiso `inventario:gestionar`,
 * 3) ejecuta la operación en Supabase, 4) revalida las rutas afectadas.
 *
 * Los movimientos, mermas y ajustes llaman a funciones RPC de PostgreSQL
 * (supabase/rpc_inventario.sql) para que el registro y la actualización del
 * stock ocurran en una sola transacción (DT-04).
 *
 * Sin credenciales de Supabase, solo validan y responden OK (modo prueba).
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { ajusteSchema, movimientoSchema } from "@/modules/inventario/inventario.schema";
import { mermaSchema } from "@/modules/mermas/mermas.schema";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";
import { requerirPermiso } from "@/modules/auth/auth.guard";

export type ActionResult = { ok: true; mensaje: string } | { ok: false; error: string };

function primerError(issues: { message: string }[]) {
  return issues[0]?.message ?? "Datos inválidos";
}

/** Traduce errores de PostgreSQL/Supabase a algo entendible. */
function errorBD(e: { message: string; code?: string }): { ok: false; error: string } {
  if (e.code === "42883" || e.message.includes("Could not find the function")) {
    return { ok: false, error: "Falta crear las funciones RPC en Supabase (ver supabase/rpc_inventario.sql)." };
  }
  if (e.code === "42501" || e.message.includes("row-level security")) {
    return { ok: false, error: "No tienes permiso para esta operación (políticas RLS)." };
  }
  return { ok: false, error: e.message };
}

async function verificarPermisoInventario() {
  const auth = await requerirPermiso("inventario:gestionar");
  if (!auth.ok) {
    return {
      ok: false as const,
      error:
        auth.status === 401
          ? "Tu sesión expiró. Vuelve a ingresar."
          : auth.error,
    };
  }
  return { ok: true as const, supabase: auth.data.supabase };
}

function revalidarInventario(...extra: string[]) {
  ["/productos", "/dashboard", ...extra].forEach((p) => revalidatePath(p));
}

// ---------------------------------------------------------------------------

export async function registrarMovimiento(input: unknown): Promise<ActionResult> {
  const parsed = movimientoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: primerError(parsed.error.issues) };
  const v = parsed.data;

  if (supabaseConfigurado) {
    const auth = await verificarPermisoInventario();
    if (!auth.ok) return auth;
    const { error } = await auth.supabase.rpc("registrar_movimiento", {
      p_id_producto: v.id_producto,
      p_tipo: v.tipo,
      p_cantidad: v.cantidad,
      p_fecha: new Date(v.fecha).toISOString(),
      p_motivo: v.motivo,
      p_observaciones: v.observaciones || null,
    });
    if (error) return errorBD(error);
  }

  revalidarInventario("/movimientos");
  return { ok: true, mensaje: `Movimiento de ${v.tipo} registrado` };
}

/** IP del dispositivo que envía la petición (detrás de proxy, la primera de la lista). */
async function ipCliente() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || null;
}

export type MermaRegistrada = {
  id_documento_merma: number;
  codigo: string;
  total_unidades: number;
  total_perdida: number;
};

/**
 * Registrar Merma: un documento con varios productos.
 * La RPC descuenta el stock, genera una salida en el Kardex por producto con el
 * ID del documento y deja la auditoría con fecha del servidor, IP y usuario.
 */
export async function registrarMerma(
  input: unknown,
): Promise<{ ok: true; mensaje: string; data: MermaRegistrada } | { ok: false; error: string }> {
  const parsed = mermaSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: primerError(parsed.error.issues) };
  const v = parsed.data;

  if (!supabaseConfigurado) {
    const total_unidades = v.items.reduce((s, i) => s + i.cantidad, 0);
    return {
      ok: true,
      mensaje: "Merma validada (modo prueba, no se guardó)",
      data: { id_documento_merma: 0, codigo: "MER-PRUEBA", total_unidades, total_perdida: 0 },
    };
  }

  const auth = await verificarPermisoInventario();
  if (!auth.ok) return auth;
  const { data, error } = await auth.supabase.rpc("registrar_documento_merma", {
    p_items: v.items,
    p_observaciones: v.observaciones || null,
    p_ip: await ipCliente(),
  });
  if (error) return errorBD(error);

  const doc = data as MermaRegistrada;
  revalidarInventario("/mermas", "/movimientos");
  return {
    ok: true,
    mensaje: `Merma ${doc.codigo} aplicada al Kardex`,
    data: { ...doc, total_perdida: Number(doc.total_perdida) },
  };
}

export async function registrarAjuste(input: unknown): Promise<ActionResult> {
  const parsed = ajusteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: primerError(parsed.error.issues) };
  const v = parsed.data;

  if (supabaseConfigurado) {
    const auth = await verificarPermisoInventario();
    if (!auth.ok) return auth;
    const { error } = await auth.supabase.rpc("registrar_ajuste", {
      p_id_producto: v.id_producto,
      p_stock_fisico: v.stock_fisico,
      p_fecha: new Date(v.fecha).toISOString(),
      p_motivo: v.motivo,
      p_observaciones: v.observaciones || null,
    });
    if (error) return errorBD(error);
  }

  revalidarInventario("/ajustes");
  return { ok: true, mensaje: "Ajuste de inventario confirmado" };
}

export async function cerrarSesion() {
  if (supabaseConfigurado) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/login");
}
