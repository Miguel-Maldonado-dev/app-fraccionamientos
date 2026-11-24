import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'
import { PRODUCTO } from '@/lib/constants'
import './globals.css'

// Inter va incluida en el proyecto (subconjunto latin, fuente variable 100–900): con
// next/font/google la compilación descarga la fuente y falla si no hay red (p. ej. en Vercel).
const inter = localFont({
  src: './fonts/inter-latin-wght-normal.woff2',
  variable: '--font-sans',
  weight: '100 900',
  display: 'swap',
})

// Sora (títulos): fuente variable local, subconjunto latin, pesos 600–800.
const sora = localFont({
  src: './fonts/sora-latin-wght-normal.woff2',
  variable: '--font-heading',
  weight: '600 800',
  display: 'swap',
})

export const metadata: Metadata = {
  title: PRODUCTO,
  description: 'WEADMI · Gestión residencial',
  // iPhone: "Agregar a pantalla de inicio" abre a pantalla completa con este nombre.
  appleWebApp: { capable: true, title: 'WEADMI', statusBarStyle: 'default' },
  // iPhone/Chrome iOS no convierten teléfonos en enlaces (cambian el HTML antes de hidratar).
  formatDetection: { telephone: false },
}

export const viewport: Viewport = {
  themeColor: '#071F49',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="es"
      className={`${inter.variable} ${sora.variable} h-full antialiased`}
      // next-themes pone la clase del tema antes de hidratar.
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider>
          {children}
          <Toaster richColors closeButton position="top-right" />
        </ThemeProvider>
      </body>
    </html>
  )
}
