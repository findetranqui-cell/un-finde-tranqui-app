import { parsePhoneNumberFromString } from "libphonenumber-js/max";

/** Detecta secuencias tipo 123456789 o 987654321. */
function esSecuencia(s: string): boolean {
    if (s.length < 6) return false;
    return "01234567890123456789".includes(s) || "98765432109876543210".includes(s);
}

/** Cuenta bloques de dígitos iguales seguidos: 999888777 → 3 bloques. */
function bloquesIguales(s: string): number {
    let bloques = 1;
    for (let i = 1; i < s.length; i++) if (s[i] !== s[i - 1]) bloques++;
    return bloques;
}

/** Detecta un patrón que se repite: 912912912, 909090909, 9 12121212. */
function esPatronRepetido(s: string): boolean {
    for (const texto of [s, s.slice(1)]) {
        for (let largo = 2; largo <= 4; largo++) {
            const patron = texto.slice(0, largo);
            if (patron.repeat(Math.ceil(texto.length / largo)).slice(0, texto.length) === texto) return true;
        }
    }
    return false;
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
    if (bloquesIguales(digitos) <= 3) return "El teléfono parece inventado (ej. 999888777)";
    if (esPatronRepetido(digitos)) return "El teléfono parece inventado (patrón repetido)";

    const numero = parsePhoneNumberFromString(digitos, "PE");
    if (!numero || !numero.isValid() || numero.country !== "PE") {
        return "No es un teléfono peruano válido: celular de 9 dígitos que empiece en 9, o fijo con código de ciudad";
    }
    return null;
}