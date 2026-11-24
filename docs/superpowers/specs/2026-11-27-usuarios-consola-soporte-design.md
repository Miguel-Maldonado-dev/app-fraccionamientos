# Usuarios de consola y rol Soporte — Diseño corto

Estado: aprobado (2026-11-27).

- **Intención:** el super admin da de alta a quienes usan la consola; un rol **Soporte** con los mismos
  privilegios que el super admin, excepto administrar a los usuarios de la consola.
- **Enfoque:** `es_super_admin()` pasa a significar "usuario de plataforma" (super_admin o soporte), así
  todas las políticas existentes incluyen a soporte; `es_super_admin_estricto()` (solo super_admin) para los
  perfiles de consola (`fraccionamiento_id` nulo). Igual en el servidor: `requireSuperAdmin` (plataforma) y
  `requireSuperAdminEstricto`. Descartado: duplicar condiciones en cada política.
- **Pantalla `/admin/usuarios` (solo super admin; soporte ⇒ 404, sin ítem en el menú):** lista (nombre,
  email, rol, estado), crear (nombre, email, rol Super admin/Soporte, contraseña ≥ 8), activar/desactivar,
  restablecer contraseña. Sin borrar. Nadie se desactiva a sí mismo (servidor y RLS).
- **Pruebas:** pgTAP (soporte edita datos y usuarios de fraccionamiento, no perfiles de consola; super admin
  no se desactiva), vitest (acciones, guardas, menú).
