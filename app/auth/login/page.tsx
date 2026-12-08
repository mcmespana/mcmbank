import { Suspense } from "react"
import { createClient } from "@/lib/supabase/server"
import { redirect } from "next/navigation"
import LoginForm from "@/components/auth/login-form"
import { Skeleton } from "@/components/ui/skeleton"

export const dynamic = "force-dynamic"

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>
}) {
  const supabase = createClient()
  const {
    data: { session },
  } = await supabase.auth.getSession()

  // Si ya hay sesión, se va directo al destino. `next` solo admite rutas
  // internas: con una URL absoluta esto sería un redirector abierto.
  if (session) {
    const { next } = await searchParams
    redirect(next && next.startsWith("/") && !next.startsWith("//") ? next : "/")
  }

  return (
    // Fondo sólido. Había un lienzo de partículas animado sin fin (60 fps en
    // el móvil, sin respetar el movimiento reducido, en negro sobre el modo
    // oscuro), degradados y dos manchas en las esquinas: adorno de la
    // estética anterior (design.md §3.4 y §5.2).
    <div className="flex min-h-svh items-center justify-center bg-background px-4 py-12 sm:px-6 lg:px-8">
        {/* LoginForm lee `useSearchParams()` (mensajes de `?error=`): con la
            barrera, el fondo y la caja de la tarjeta se pintan sin esperarlo. */}
      <Suspense fallback={<Skeleton className="h-[30rem] w-full max-w-md rounded-xl" />}>
        <LoginForm />
      </Suspense>
    </div>
  )
}
