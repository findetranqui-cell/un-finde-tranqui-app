import { NextResponse } from "next/server";
import { supabaseConfigurado } from "@/db/supabase/config";
import { requerirPermiso } from "@/modules/auth/auth.guard";
import { verificarCorreo } from "@/integrations/email";

/**
 * GET /api/validar-email?email=ventas@empresa.com
 * Revisa el dominio (MX) y, si hay clave de Abstract, que la casilla exista.
 * La lógica vive en src/integrations/email.ts (también la usa el alta de usuarios).
 */
export async function GET(request: Request) {
    if (supabaseConfigurado) {
        const auth = await requerirPermiso("proveedores:gestionar");
        if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const email = new URL(request.url).searchParams.get("email") ?? "";
    return NextResponse.json(await verificarCorreo(email));
}
