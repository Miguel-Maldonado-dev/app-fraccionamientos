import 'server-only'
import { llamar } from './http'
import type { QrCode, QrCodeCrear } from './tipos'

const base = (inst: string) => `/installations/${inst}/qr-codes`

/** QR no revocados del anfitrión `holderId` (incluye vencidos hasta que access-core los borra). */
export const listarQr = (inst: string, holderId: string) =>
  llamar<QrCode[]>('GET', `${base(inst)}?holder_id=${encodeURIComponent(holderId)}`)

/** QR de toda la instalación (sin `holder_id`), opcionalmente por `status`. */
export const listarQrInstalacion = (inst: string, status?: QrCode['status']) =>
  llamar<QrCode[]>('GET', status ? `${base(inst)}?status=${status}` : base(inst))

export const obtenerQr = (inst: string, id: string) => llamar<QrCode>('GET', `${base(inst)}/${id}`)

export const crearQr = (inst: string, cuerpo: QrCodeCrear, idempotencyKey: string) =>
  llamar<QrCode>('POST', base(inst), { cuerpo, idempotencyKey })

/** Revoca el QR (204 sin cuerpo). */
export const revocarQr = async (inst: string, id: string, idempotencyKey: string): Promise<void> => {
  await llamar<void>('DELETE', `${base(inst)}/${id}`, { idempotencyKey })
}
