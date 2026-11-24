'use client'

import { ThemeProvider as NextThemesProvider } from 'next-themes'

/** Tema claro/oscuro/sistema (claro por defecto): clase `dark` en <html>, preferencia guardada en el navegador. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
      {children}
    </NextThemesProvider>
  )
}
