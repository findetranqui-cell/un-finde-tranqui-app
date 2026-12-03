-- =============================================================================
-- Se conservan:
--   * 'administrador'         → desarrollo y pruebas técnicas
--   * 'administrador_general' → usuario final con acceso total
--   * 'vendedor'              → ventas y anulación de sus propias ventas
--   * 'almacenero'            → compras, catálogo, inventario, mermas, ajustes y Kardex
-- =============================================================================

alter type public.rol_usuario add value if not exists 'administrador_general';
alter type public.rol_usuario add value if not exists 'vendedor';
alter type public.rol_usuario add value if not exists 'almacenero';