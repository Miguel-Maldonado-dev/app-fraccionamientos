import { z } from 'zod'
import { isoDateSchema } from '@/lib/zod'

export const domicilioSchema = z.object({
  direccion: z
    .string()
    .trim()
    .min(1, 'La dirección es obligatoria')
    .transform((s) => s.toUpperCase()),
  fechaAlta: isoDateSchema,
  conceptoId: z.coerce.number().int().positive().optional(),
  observaciones: z.string().trim().optional(),
})

export type DomicilioInput = z.input<typeof domicilioSchema>

/** Datos editables desde la consola del super admin: el tipo de cuota solo se elige al crear. */
export const domicilioDatosSchema = domicilioSchema.omit({ conceptoId: true })

export type DomicilioDatosInput = z.input<typeof domicilioDatosSchema>

/** Cuenta de servicio (basura, gas, personal de WEADMI): sin cuota, con el perfil de acceso de su panel. */
export const cuentaServicioSchema = z.object({
  nombre: z.string().trim().min(1, 'El nombre es obligatorio').max(120, 'El nombre es demasiado largo'),
  perfilId: z.string().uuid('Elige un perfil de acceso'),
  perfilNombre: z.string().trim().min(1, 'Elige un perfil de acceso').max(120),
})

export type CuentaServicioInput = z.input<typeof cuentaServicioSchema>

/** Cambio del perfil de acceso de una cuenta de servicio. */
export const perfilServicioSchema = cuentaServicioSchema.pick({ perfilId: true, perfilNombre: true })
