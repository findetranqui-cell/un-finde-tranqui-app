"use server";

/**
 * Server Actions para movimientos, mermas, ajustes y cierre de sesión.
 * (El registro/edición de productos va por la API: src/app/api/productos.)
 *
 * Cada acción: 1) valida con el mismo schema de Zod del formulario,
 * 2) verifica la sesión, 3) ejecuta la operación en Supabase,
 * 4) revalida las rutas afectadas.
 *
 * Los movimientos, mermas y ajustes llaman a funciones RPC de PostgreSQL
 * (supabase/rpc_inventario.sql) para que el registro y la actualización del
 * stock ocurran en una sola transacción (DT-04).
 *
 * Sin credenciales de Supabase, solo validan y responden OK (modo prueba).
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  ajusteSchema,
  mermaSchema,
  movimientoSchema,
} from "@/lib/validations";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export type ActionResult = { ok: true; mensaje: string } | { ok: false; error: string };

function primerError(issues: { message: string }[]) {
  return issues[0]?.message ?? "Datos inválidos";
}

/** Traduce errores de PostgreSQL/Supabase a algo entendible. */
function errorBD(e: { message: string; code?: string }): ActionResult {
  if (e.code === "42883" || e.message.includes("Could not find the function")) {
    return { ok: false, error: "Falta crear las funciones RPC en Supabase (ver supabase/rpc_inventario.sql)." };
  }
  if (e.code === "42501" || e.message.includes("row-level security")) {
    return { ok: false, error: "No tienes permiso para esta operación (políticas RLS)." };
  }
  return { ok: false, error: e.message };
}

async function clienteAutenticado() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return null;
  return supabase;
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
    const supabase = await clienteAutenticado();
    if (!supabase) return { ok: false, error: "Tu sesión expiró. Vuelve a ingresar." };
    const { error } = await supabase.rpc("registrar_movimiento", {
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

export async function registrarMerma(input: unknown): Promise<ActionResult> {
  const parsed = mermaSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: primerError(parsed.error.issues) };
  const v = parsed.data;

  if (supabaseConfigurado) {
    const supabase = await clienteAutenticado();
    if (!supabase) return { ok: false, error: "Tu sesión expiró. Vuelve a ingresar." };
    const { error } = await supabase.rpc("registrar_merma", {
      p_id_producto: v.id_producto,
      p_cantidad: v.cantidad,
      p_fecha: new Date(v.fecha).toISOString(),
      p_motivo: v.motivo,
      p_costo_unitario: v.costo_unitario,
      p_observaciones: v.observaciones || null,
    });
    if (error) return errorBD(error);
  }

  revalidarInventario("/mermas");
  return { ok: true, mensaje: "Merma registrada correctamente" };
}

export async function registrarAjuste(input: unknown): Promise<ActionResult> {
  const parsed = ajusteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: primerError(parsed.error.issues) };
  const v = parsed.data;

  if (supabaseConfigurado) {
    const supabase = await clienteAutenticado();
    if (!supabase) return { ok: false, error: "Tu sesión expiró. Vuelve a ingresar." };
    const { error } = await supabase.rpc("registrar_ajuste", {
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
  redirect("/login?motivo=sesion-cerrada");
}
