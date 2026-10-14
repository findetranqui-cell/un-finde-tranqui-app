import { parsePhoneNumberFromString } from "libphonenumber-js/max";

/** Detecta secuencias tipo 123456789 o 987654321. */
function esSecuencia(s: string): boolean {
    if (s.length < 6) return false;
    return "01234567890123456789".includes(s) || "98765432109876543210".includes(s);
}

/**
 * Revisa que el teléfono sea un número peruano real (plan de numeración de Perú)
 * y no un número inventado. Devuelve el mensaje de error o null si está bien.
 */
export function revisarTelefono(telefono: string): string | null {
    let digitos = telefono.replace(/\D/g, "");
    if (!digitos) return null; // vacío: lo maneja el "Obligatorio" del formulario
    if (digitos.length === 11 && digitos.startsWith("51")) digitos = digitos.slice(2); // quita +51

    if (/^(\d)\1+$/.test(digitos)) return "El teléfono parece inventado (dígitos repetidos)";
    if (esSecuencia(digitos) || esSecuencia(digitos.slice(1))) return "El teléfono parece inventado (números seguidos)";

    const numero = parsePhoneNumberFromString(digitos, "PE");
    if (!numero || !numero.isValid() || numero.country !== "PE") {
        return "No es un teléfono peruano válido: celular de 9 dígitos que empiece en 9, o fijo con código de ciudad";
    }
    return null;
}