import { z } from 'zod'
import { ROLES_PLATAFORMA } from '@/lib/constants'
import { toTitleCase } from '@/lib/text'

export const PASSWORD_MIN_CONSOLA = 8

const password = z.string().min(PASSWORD_MIN_CONSOLA, `Mínimo ${PASSWORD_MIN_CONSOLA} caracteres`)

export const nuevoUsuarioConsolaSchema = z.object({
  nombre: z.string().trim().min(1, 'El nombre es obligatorio').transform(toTitleCase),
  email: z.string().trim().toLowerCase().pipe(z.email('Email inválido')),
  password,
  rol: z.enum(ROLES_PLATAFORMA, { error: 'Selecciona un rol' }),
})

export const passwordConsolaSchema = password

export const editarUsuarioConsolaSchema = z.object({
  nombre: z.string().trim().min(1, 'El nombre es obligatorio').transform(toTitleCase),
  rol: z.enum(ROLES_PLATAFORMA, { error: 'Selecciona un rol' }),
})

export type EditarUsuarioConsolaInput = z.input<typeof editarUsuarioConsolaSchema>
export type NuevoUsuarioConsolaInput = z.input<typeof nuevoUsuarioConsolaSchema>
