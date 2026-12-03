import { NextResponse } from "next/server";
import { revisarTelefono } from "@/integrations/contacto";
import { supabaseConfigurado } from "@/db/supabase/config";
import { requerirPermiso } from "@/modules/auth/auth.guard";

/** Estados de línea que significan que el número no está en uso. */
const LINEA_INACTIVA = ["disconnected", "inactive", "invalid", "unassigned", "not_in_service"];

/**
 * GET /api/validar-telefono?telefono=987654321
 * 1) Revisión local: formato peruano y números inventados (gratis).
 * 2) Abstract Phone Intelligence: si el número es marcable y si la línea está activa.
 *    Solo se bloquea cuando Abstract lo dice claramente; si no responde, se acepta.
 */
export async function GET(request: Request) {
    if (supabaseConfigurado) {
        const auth = await requerirPermiso("proveedores:gestionar");
        if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const telefono = (new URL(request.url).searchParams.get("telefono") ?? "").trim();

    const errorLocal = revisarTelefono(telefono);
    if (errorLocal) return NextResponse.json({ valido: false, motivo: errorLocal });

    let digitos = telefono.replace(/\D/g, "");
    if (digitos.length === 11 && digitos.startsWith("51")) digitos = digitos.slice(2);

    const clave = process.env.ABSTRACT_PHONE_KEY;
    if (!clave) return NextResponse.json({ valido: true, detalle: "sin ABSTRACT_PHONE_KEY" });

    try {
        const url = `https://phoneintelligence.abstractapi.com/v1/?api_key=${clave}&phone=${encodeURIComponent("+51" + digitos)}`;
        const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
        if (!res.ok) {
            // 401: clave incorrecta · 422/403: se acabó la cuota · 429: demasiadas consultas por segundo
            return NextResponse.json({ valido: true, detalle: `Abstract respondió ${res.status}` });
        }
        const d = await res.json();
        const validacion = d.phone_validation ?? {};
        const estadoLinea = String(validacion.line_status ?? "").toLowerCase();
        const operador = d.phone_carrier?.name ?? "";
        const tipo = d.phone_carrier?.line_type ?? "";

        if (validacion.is_valid === false) {
            return NextResponse.json({ valido: false, motivo: "Ese número no existe o no se puede marcar", detalle: d });
        }
        if (LINEA_INACTIVA.includes(estadoLinea)) {
            return NextResponse.json({ valido: false, motivo: "Ese número está desconectado o no está en uso", detalle: estadoLinea });
        }
        if (d.phone_risk?.is_disposable === true) {
            return NextResponse.json({ valido: false, motivo: "No se aceptan números temporales o desechables" });
        }
        return NextResponse.json({ valido: true, operador, tipo, linea: estadoLinea || "desconocido" });
    } catch {
        return NextResponse.json({ valido: true, detalle: "Abstract no respondió" });
    }
}
