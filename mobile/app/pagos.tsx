import { useRouter } from 'expo-router'
import { useEffect } from 'react'

/**
 * Destino del deep link `weadmi://pagos` (páginas de retorno de Stripe). Vuelve a "Pagar en línea"
 * (o la abre) con un parámetro nuevo para que recargue y confirme el pago.
 */
export default function RetornoPagos() {
  const router = useRouter()
  useEffect(() => {
    router.dismissTo({ pathname: '/pagar', params: { retorno: String(Date.now()) } })
  }, [router])
  return null
}
