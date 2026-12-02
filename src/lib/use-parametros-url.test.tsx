import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

let query = 'q=hola'
const replace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => '/residentes',
  useSearchParams: () => new URLSearchParams(query),
}))

import { useBusquedaUrl } from './use-parametros-url'

describe('useBusquedaUrl', () => {
  it('toma el texto de la URL al navegar atrás/adelante', () => {
    const { result, rerender } = renderHook(() => useBusquedaUrl())
    expect(result.current.texto).toBe('hola')
    query = 'q=adios'
    rerender()
    expect(result.current.texto).toBe('adios')
    query = ''
    rerender()
    expect(result.current.texto).toBe('')
    expect(replace).not.toHaveBeenCalled()
  })

  it('no pisa lo que el usuario escribe', () => {
    query = ''
    const { result, rerender } = renderHook(() => useBusquedaUrl())
    act(() => result.current.setTexto('ju'))
    rerender()
    expect(result.current.texto).toBe('ju')
  })
})
