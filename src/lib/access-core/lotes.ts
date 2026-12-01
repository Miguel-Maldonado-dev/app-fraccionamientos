import 'server-only'
import { llamar } from './http'
import {
  MAX_LOTE,
  type ControlCuerpo,
  type LoteElemento,
  type LoteRespuesta,
  type TarjetaCrear,
  type TarjetaEditar,
  type TelefonoCrear,
  type TelefonoEditar,
  type TitularCrear,
  type TitularEditar,
} from './tipos'

/** access-core procesa el lote completo antes de responder: con 50 elementos ya pasa de 10 s. */
export const TIMEOUT_LOTE_MS = 60_000

function validar(items: LoteElemento<unknown>[]) {
  if (items.length === 0) throw new Error('Lote inválido: no tiene elementos')
  if (items.length > MAX_LOTE) throw new Error(`Lote inválido: tiene ${items.length} elementos y el máximo es ${MAX_LOTE}`)
  const vistos = new Set<string>()
  for (const { ref } of items) {
    if (vistos.has(ref)) throw new Error(`Lote inválido: ref repetido (${ref})`)
    vistos.add(ref)
  }
}

async function enviar<D>(instalacionId: string, recurso: string, items: LoteElemento<D>[]) {
  validar(items)
  // La respuesta trae `{revision, results}` en el nivel superior, sin sobre `data`.
  return llamar<LoteRespuesta>('POST', `/installations/${instalacionId}/${recurso}/batch`, {
    cuerpo: { items },
    completo: true,
    timeoutMs: TIMEOUT_LOTE_MS,
  })
}

export const loteTitulares = (instalacionId: string, items: LoteElemento<TitularCrear | TitularEditar>[]) =>
  enviar(instalacionId, 'holders', items)

export const loteTarjetas = (instalacionId: string, items: LoteElemento<TarjetaCrear | TarjetaEditar>[]) =>
  enviar(instalacionId, 'cards', items)

export const loteControles = (instalacionId: string, items: LoteElemento<ControlCuerpo>[]) =>
  enviar(instalacionId, 'controls', items)

export const loteTelefonos = (instalacionId: string, items: LoteElemento<TelefonoCrear | TelefonoEditar>[]) =>
  enviar(instalacionId, 'phones', items)
