/** Número que recibe las solicitudes de demo (formato internacional, sin "+"). Por ahora es personal; cambiar aquí. */
export const WHATSAPP_NUMERO = '526141370316'

export const MENSAJE_DEMO = 'Hola, me interesa una demo de WEADMI para mi fraccionamiento.'

/** Enlace que abre WhatsApp con el mensaje ya escrito. */
export function enlaceWhatsApp(mensaje: string = MENSAJE_DEMO): string {
  return `https://wa.me/${WHATSAPP_NUMERO}?text=${encodeURIComponent(mensaje)}`
}
