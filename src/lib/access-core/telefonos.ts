import 'server-only'
import { llamar } from './http'
import type { Telefono, TelefonoCrear, TelefonoEditar } from './tipos'

const base = (instalacionId: string) => `/installations/${instalacionId}/phones`

/** Lista los teléfonos de la instalación; con `numbers` (1 a 200 de 10 dígitos) solo los de esos números. */
export const listarTelefonos = (instalacionId: string, numbers?: string[]) =>
  llamar<Telefono[]>('GET', numbers?.length ? `${base(instalacionId)}?numbers=${numbers.join(',')}` : base(instalacionId))

export const crearTelefono = (instalacionId: string, cuerpo: TelefonoCrear, idempotencyKey: string) =>
  llamar<{ id: string }>('POST', base(instalacionId), { cuerpo, idempotencyKey })

export const editarTelefono = (instalacionId: string, id: string, cuerpo: TelefonoEditar, idempotencyKey: string) =>
  llamar<{ id: string }>('PATCH', `${base(instalacionId)}/${id}`, { cuerpo, idempotencyKey })

export const borrarTelefono = (instalacionId: string, id: string, idempotencyKey: string) =>
  llamar<{ id: string }>('DELETE', `${base(instalacionId)}/${id}`, { idempotencyKey })
