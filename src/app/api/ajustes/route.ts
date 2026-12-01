/**
 * UT-35 · Registrar un ajuste especial multiproducto.
 *
 *   POST /api/ajustes
 *     body: { items: [{ id_producto, stock_fisico, motivo }], observacion? }
 *     → 201 { data: { id_documento, lineas, impacto }, mensaje }
 *
 * Flujo:
 *   1) Valida el body con el schema compartido (Zod).
 *   2) Modo datos de prueba: sin Supabase solo se valida (201).
 *   3) Exige sesión y usa `clienteSesionBackend()` porque la RPC
 *      `registrar_ajuste_especial` es SECURITY DEFINER y lee `auth.uid()`
 *      al inicio. Es el mismo patrón que /api/entradas y /api/ventas; con
 *      `clienteBackend()` (admin client) el `auth.uid()` llegaría null y la
 *      RPC respondería "Solo un administrador activo…".
 *   4) Captura x-forwarded-for y x-estacion (CA 11).
 *   5) Llama a la RPC transaccional.
 *   6) Revalida las rutas afectadas y devuelve el resumen del documento.
 *
 * Los errores de dominio de la RPC (P0001: motivo inválido, salida > stock,
 * sin diferencias, etc.) llegan con HTTP 400 y el mensaje tal cual, porque
 * están redactados para el usuario final.
 *
 * No hay GET en la colección: el historial de ajustes se sirve como Server
 * Component en `/ajustes` (ver `getAjustes()` en `src/modules/inventario/ajustes.service.ts`).
 * Cualquier método distinto de POST recibe 405 por el propio router de Next.
 */
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseConfigurado } from "@/db/supabase/config";
import { clienteSesionBackend } from "@/db/supabase/backend";
import {
  crearAjusteEspecial,
  validarAjusteEspecial,
} from "@/modules/inventario/ajustes.service";

export async function POST(request: NextRequest) {
  // 1) El cuerpo debe ser JSON parseable
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "El cuerpo debe ser JSON" },
      { status: 400 },
    );
  }

  // 2) Validación compartida con el formulario (CA 3, CA 4)
  const validado = validarAjusteEspecial(body);
  if (!validado.ok) {
    return NextResponse.json(
      { error: validado.error, detalles: validado.detalles },
      { status: validado.status },
    );
  }

  // 3) Modo datos de prueba: sin Supabase solo se valida
  if (!supabaseConfigurado) {
    return NextResponse.json(
      {
        data: null,
        mensaje: "Ajuste validado (modo prueba, no se guardó)",
      },
      { status: 201 },
    );
  }

  // 4) La petición debe venir de una sesión válida. La RPC necesita el JWT
  //    para resolver auth.uid(). `clienteBackend()` devolvería el admin
  //    client (service role) y la RPC respondería "Solo un administrador…".
  const cliente = await clienteSesionBackend();
  if (!cliente.ok) {
    return NextResponse.json(
      { error: cliente.error },
      { status: cliente.status },
    );
  }

  // 5) Contexto de auditoría (CA 11)
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const estacion = request.headers.get("x-estacion") ?? "POS-CAJA-01";

  // 6) RPC transaccional (cabecera + líneas + Kardex + auditoría)
  const res = await crearAjusteEspecial(cliente.data, validado.data, {
    ip,
    estacion,
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }

  // 7) Invalidar caché de las rutas afectadas:
  //    - /ajustes      → historial con la nueva fila
  //    - /productos    → stock_actual de los productos afectados
  //    - /movimientos  → líneas de Kardex recién creadas
  //    - /dashboard    → KPIs y gráficos dependen de stock y movimientos
  revalidatePath("/ajustes");
  revalidatePath("/productos");
  revalidatePath("/movimientos");
  revalidatePath("/dashboard");

  // 8) Respuesta consistente con el resto de escrituras
  return NextResponse.json(
    {
      data: res.data,
      mensaje: `Ajuste especial aplicado (${res.data.lineas} ${
        res.data.lineas === 1 ? "línea" : "líneas"
      })`,
    },
    { status: 201 },
  );
}