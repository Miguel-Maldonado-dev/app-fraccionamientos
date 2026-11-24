import { z } from 'zod'
import { todayISO } from '@/lib/dates'

const id = z.number().int().positive()
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida')

export const generarCuotasSchema = z.object({
  anio: z.number({ error: 'Año inválido' }).int().min(2000, 'Año inválido').max(2100, 'Año inválido'),
  mes: z.number({ error: 'Mes inválido' }).int().min(1, 'Mes inválido').max(12, 'Mes inválido'),
})

/** El importe siempre es la mensualidad del fraccionamiento (lo pone la base). */
export const crearCuotaSchema = generarCuotasSchema.extend({ fraccionamientoId: id })

export type CrearCuotaInput = z.input<typeof crearCuotaSchema>

export const registrarPagoSchema = z.object({
  cuotaId: id,
  fechaPago: fecha.refine((f) => f <= todayISO(), 'La fecha de pago no puede ser futura'),
  metodoPagoId: z.number({ error: 'Selecciona un método de pago' }).int().positive('Selecciona un método de pago'),
  referencia: z.string().trim().max(200, 'Máximo 200 caracteres').optional(),
})

export const cancelarCuotaSchema = z.object({
  cuotaId: id,
  motivo: z.string().trim().min(3, 'El motivo debe tener al menos 3 caracteres').max(500, 'Máximo 500 caracteres'),
})

export const mensualidadSchema = z.object({
  fraccionamientoId: id,
  diaVencimiento: z
    .number({ error: 'El día de vencimiento debe estar entre 1 y 28' })
    .int('El día de vencimiento debe estar entre 1 y 28')
    .min(1, 'El día de vencimiento debe estar entre 1 y 28')
    .max(28, 'El día de vencimiento debe estar entre 1 y 28'),
  mensualidad: z
    .number({ error: 'Importe inválido' })
    .min(0, 'La mensualidad no puede ser negativa')
    .max(9_999_999_999, 'Importe demasiado grande')
    // numeric(12,2): se redondea a centavos.
    .transform((n) => Math.round(n * 100) / 100),
})

export const pagoExtraSchema = z.object({
  fraccionamientoId: id,
  concepto: z.string().trim().min(3, 'El concepto debe tener entre 3 y 200 caracteres').max(200, 'El concepto debe tener entre 3 y 200 caracteres'),
  importe: z
    .number({ error: 'Importe inválido' })
    .positive('El importe debe ser mayor a cero')
    .max(9_999_999_999, 'Importe demasiado grande')
    .transform((n) => Math.round(n * 100) / 100),
  fechaPago: fecha.refine((f) => f <= todayISO(), 'La fecha de pago no puede ser futura'),
  metodoPagoId: z.number({ error: 'Selecciona un método de pago' }).int().positive('Selecciona un método de pago'),
  referencia: z.string().trim().max(200, 'Máximo 200 caracteres').optional(),
})

export type PagoExtraInput = z.input<typeof pagoExtraSchema>

export type RegistrarPagoInput = z.input<typeof registrarPagoSchema>
