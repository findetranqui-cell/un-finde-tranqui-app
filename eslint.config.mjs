/**
 * Configuración de ESLint — Un Finde Tranqui
 *
 * Base: Next.js 16 + ESLint 9 (flat config).
 *
 * Notas sobre las reglas deshabilitadas (bloque "rules" al final):
 *
 *   react-hooks/set-state-in-effect
 *     Regla nueva de eslint-plugin-react-hooks@6 (React Compiler lint).
 *     Dispara con el patrón estándar "fetch on mount/change + AbortController"
 *     que usan todos nuestros componentes de datos (generador de compras,
 *     productos más vendidos, selector de proveedores). La regla asume el uso
 *     de `useTransition`/`Suspense`, que no aplican a refetch por cambio de
 *     filtros. Deshabilitada hasta que se decida migrar a `use()`/Server
 *     Actions. Ver ticket de deuda técnica.
 *
 *   react-hooks/refs
 *     Misma versión del plugin. Dispara con el patrón oficial de React Hook
 *     Form: `handleSubmit(onSubmit)` y `register("campo", { onChange })` pasan
 *     funciones que la librería usa con refs internamente. La regla no
 *     distingue entre "leer un ref durante render" y "pasar un handler que la
 *     librería invoca en eventos". Deshabilitada mientras se use RHF.
 *
 * Resto de reglas: se mantienen activas (incluidas las de
 * react-hooks/rules-of-hooks, exhaustive-deps, no-unused-vars, etc.).
 */
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Falsos positivos conocidos con React 19 + React Hook Form.
      // Ver comentario del encabezado para la justificación técnica.
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/refs": "off",
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);

export default eslintConfig;
