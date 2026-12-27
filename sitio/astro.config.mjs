import { defineConfig } from 'astro/config'
import sitemap from '@astrojs/sitemap'

export default defineConfig({
  site: 'https://weadmi.com',
  trailingSlash: 'ignore',
  integrations: [
    sitemap({
      // Igual que la URL canónica de cada página: sin barra final (salvo la raíz).
      serialize: (item) => ({ ...item, url: item.url.replace(/(.)\/$/, '$1') }),
    }),
  ],
})
