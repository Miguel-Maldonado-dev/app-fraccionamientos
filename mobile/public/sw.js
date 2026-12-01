// Service worker mínimo: solo permite instalar la PWA. No guarda nada en caché; todas las
// peticiones van a la red y, sin conexión, la app muestra su propio aviso.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (evento) => evento.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})
