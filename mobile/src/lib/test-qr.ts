import type { QrCode } from './qr'

/** Domicilio fijo para pruebas de las pantallas QR (mock de `useDomicilio`). */
export const domicilioPrueba = { id: 12, direccion: 'Calle Demo 1', fraccionamiento: 'Fracc Demo', es_principal: true, nombre: 'Ana' }
export const mockSesion = {
  useDomicilio: () => ({ domicilio: domicilioPrueba, domicilios: [domicilioPrueba], seleccionar: () => {} }),
}

export function pase(p: Partial<QrCode> = {}): QrCode {
  return {
    id: 'q1',
    holder_id: 'h1',
    holder_name: 'Ana',
    code: 123456789,
    label: 'Juan',
    valid_from: '2026-11-27T10:00:00-06:00',
    valid_until: '2026-11-27T23:59:00-06:00',
    max_uses: 2,
    status: 'active',
    created_at: '2026-11-27T09:00:00-06:00',
    origin: 'app',
    ...p,
  }
}
