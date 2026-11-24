import { describe, expect, test } from 'vitest'
import { generarTicketPdf } from '@/features/pagos/recibo/pdf'
import { estatusVisible } from './estatus'
import { ticketPlataforma } from './recibo'

const recibo = {
  fraccionamiento: 'Lago Amadeo',
  anio: 2026,
  mes: 11,
  fechaVencimiento: '2026-11-10',
  fechaPago: '2026-11-05',
  metodo: 'Transferencia',
  referencia: 'SPEI 123',
  folio: '11111111-2222-3333-4444-555555555555',
  importe: 1500,
}

describe('recibo de la plataforma', () => {
  test('arma el ticket con periodo, método, referencia y total', () => {
    const t = ticketPlataforma(recibo)
    expect(t.subtitulo).toBe('Póliza de soporte y uso de la plataforma')
    expect(t.campos).toContainEqual(['Fraccionamiento:', 'Lago Amadeo'])
    expect(t.campos).toContainEqual(['Periodo:', 'Noviembre 2026'])
    expect(t.campos).toContainEqual(['Método:', 'Transferencia'])
    expect(t.campos).toContainEqual(['Referencia:', 'SPEI 123'])
    expect(t.total).toBe(1500)
    expect(t.etiquetaCodigo).toBe('Folio')
  })

  test('sin referencia no muestra el campo', () => {
    expect(ticketPlataforma({ ...recibo, referencia: null }).campos.map(([e]) => e)).not.toContain('Referencia:')
  })

  test('genera un PDF', async () => {
    const bytes = await generarTicketPdf(ticketPlataforma(recibo), recibo.folio, null, { comprimir: false })
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
  })
})

describe('estatusVisible', () => {
  test('pendiente vencida = Vencido; pagado y cancelada se respetan', () => {
    expect(estatusVisible('pendiente', '2026-11-10', '2026-11-11')).toBe('Vencido')
    expect(estatusVisible('pendiente', '2026-11-10', '2026-11-10')).toBe('Pendiente')
    expect(estatusVisible('pagado', '2020-01-10', '2026-11-11')).toBe('Pagado')
    expect(estatusVisible('cancelada', '2020-01-10', '2026-11-11')).toBe('Cancelada')
  })
})

describe('recibo de pago extra', () => {
  test('el concepto es la partida y el subtítulo', async () => {
    const { ticketExtraPlataforma } = await import('./recibo')
    const t = ticketExtraPlataforma({
      fraccionamiento: 'Lago',
      concepto: 'Implementación',
      fechaPago: '2026-11-01',
      metodo: 'Efectivo',
      referencia: null,
      folio: 'f',
      importe: 5000,
    })
    expect(t.subtitulo).toBe('Implementación')
    expect(t.importes).toEqual([{ etiqueta: 'Implementación', valor: 5000 }])
    expect(t.total).toBe(5000)
  })
})
