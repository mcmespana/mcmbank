import { Suspense } from "react"
import { createClient } from "@/lib/supabase/server"
import { redirect } from "next/navigation"
import LoginForm from "@/components/auth/login-form"
import { Skeleton } from "@/components/ui/skeleton"
import RedDelegaciones from "@/components/auth/red-delegaciones"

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
    // Detrás, la red de las delegaciones (`RedDelegaciones`): sustituye al
    // lienzo de partículas de antes, que corría sin pausa a 60 fps, ignoraba el
    // movimiento reducido y pintaba en negro sobre el modo oscuro.
    <div className="relative flex min-h-svh items-center justify-center overflow-hidden bg-background px-4 py-12 sm:px-6 lg:px-8">
      <RedDelegaciones />
      <div className="relative z-10 flex w-full justify-center">
        {/* LoginForm lee `useSearchParams()` (mensajes de `?error=`): con la
            barrera, el fondo y la caja de la tarjeta se pintan sin esperarlo. */}
        <Suspense fallback={<Skeleton className="h-[30rem] w-full max-w-md rounded-xl" />}>
          <LoginForm />
        </Suspense>
      </div>
    </div>
  )
}
