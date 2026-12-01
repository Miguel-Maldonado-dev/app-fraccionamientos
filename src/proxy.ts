import type { NextRequest } from 'next/server'
import { conCors, esRutaApp, respuestaPreflight } from '@/lib/cors-app'
import { updateSession } from '@/lib/supabase/proxy'

export async function proxy(request: NextRequest) {
  if (esRutaApp(request.nextUrl.pathname)) {
    // La PWA llama desde otro origen: el preflight se responde aquí y las demás respuestas llevan CORS.
    if (request.method === 'OPTIONS') return respuestaPreflight(request)
    return conCors(request, await updateSession(request))
  }
  return updateSession(request)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
