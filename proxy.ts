import { updateSession } from "@/lib/supabase/middleware"
import type { NextRequest } from "next/server"

export async function proxy(request: NextRequest) {
    return await updateSession(request)
}

export const config = {
    matcher: [
        /*
         * Match all request paths except for the ones starting with:
         * - _next/static (static files)
         * - _next/image (image optimization files)
         * - favicon.ico (favicon file)
         * - sw.js, site.webmanifest, offline.html, llms.txt, info/ (públicos y estáticos)
         * - /api/v1, /api/mcp, /api/oauth/{token,registro,revocar},
         *   /api/facturas/entrantes y los .well-known: se autentican con clave,
         *   token o firma, no con la cookie de Supabase. Comprobar aquí la
         *   sesión (una llamada de red a Supabase) en cada una era CPU tirada.
         * Feel free to modify this pattern to include more paths.
         */
        "/((?!_next/static|_next/image|favicon.ico|sw\\.js|site\\.webmanifest|offline\\.html|llms\\.txt|info(?:/|$)|\\.well-known/|api/(?:v1|mcp|well-known|oauth/(?:token|registro|revocar)|facturas/entrantes)(?:/|$)|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
    ],
}
