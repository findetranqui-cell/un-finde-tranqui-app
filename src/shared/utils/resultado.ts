/**
 * Tipo común de retorno para las operaciones de dominio del backend.
 *
 * Unifica la forma en que los endpoints (API Routes) y los módulos de
 * negocio (productos, categorías, ...) comunican éxito o fallo, para que
 * las respuestas HTTP sean consistentes en todo el proyecto.
 *
 * Vive aquí (y no dentro de un módulo de dominio) para que cualquier
 * recurso nuevo pueda importarlo sin acoplarse a productos o categorías.
 */
export type Resultado<T = undefined> =
  | { ok: true; data: T; status: number }
  | { ok: false; error: string; status: number; detalles?: unknown };
