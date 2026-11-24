import type { MetadataRoute } from 'next'

/** Instalación como PWA (panel de administración y consola). Requiere HTTPS en producción. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'WEADMI · Gestión residencial',
    short_name: 'WEADMI',
    description: 'Administración de fraccionamientos: domicilios, cuotas, pagos y accesos.',
    lang: 'es',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#F5F8FC',
    theme_color: '#071F49',
    icons: [
      { src: '/pwa/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
