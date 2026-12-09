"use client"

import { useFormStatus } from "react-dom"
import { useActionState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card"
import { Loader2, Building2 } from "lucide-react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useEffect, useState } from "react"
import { signIn } from "@/lib/actions/auth"
import { createClient } from "@/lib/supabase/client"
import { getAuthCallbackUrl, getDebugAuthConfig } from "@/lib/supabase/redirect"
import { describirError } from "@/lib/utils/describir-error"

// Avisa al fondo (`RedDelegaciones`) para que los pulsos vayan a la tarjeta.
function avisarFondo(pendiente: boolean) {
  window.dispatchEvent(new CustomEvent("mcm-login-pendiente", { detail: pendiente }))
}

function SubmitButton() {
  const { pending } = useFormStatus()
  useEffect(() => avisarFondo(pending), [pending])

  return (
    <Button type="submit" disabled={pending} aria-busy={pending} className="w-full">
      {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
      {pending ? "Iniciando sesión…" : "Iniciar sesión"}
    </Button>
  )
}

export default function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [state, formAction] = useActionState(signIn, null)

  const supabase = createClient()
  const debugAuthConfig = getDebugAuthConfig({ fallbackToWindow: true })
  const shouldShowDebug = searchParams.get("debug") === "1"

  // El salto a Google tarda un momento y, si fallaba, solo se enteraba la
  // consola: el botón parecía no hacer nada. Ahora se ve que va y, si falla, por qué.
  const [googleCargando, setGoogleCargando] = useState(false)
  const [googleError, setGoogleError] = useState<string | null>(null)
  useEffect(() => avisarFondo(googleCargando), [googleCargando])

  async function handleGoogleLogin() {
    setGoogleError(null)
    setGoogleCargando(true)
    try {
      const redirectTo = getAuthCallbackUrl({ fallbackToWindow: true })
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo },
      })
      if (error) {
        console.error("OAuth error", error)
        setGoogleError(describirError(error, "No se ha podido abrir el acceso con Google"))
        setGoogleCargando(false)
      }
    } catch (err) {
      setGoogleError(describirError(err, "No se ha podido abrir el acceso con Google"))
      setGoogleCargando(false)
    }
  }

  const mensajeError = state?.error || searchParams.get("error") || googleError

  // Handle successful login by redirecting
  // `next` permite volver a donde se venía (p. ej. la pantalla de
  // autorización de un conector MCP). Solo se aceptan rutas internas: un
  // destino absoluto convertiría el login en un redirector abierto.
  const destino = (() => {
    const pedido = searchParams.get("next")
    return pedido && pedido.startsWith("/") && !pedido.startsWith("//") ? pedido : "/"
  })()

  useEffect(() => {
    if (state?.success) {
      router.push(destino)
    }
  }, [state, router, destino])

  return (
    <div className="w-full max-w-md">
      <Card className="shadow-sm dark:shadow-none">
        <CardHeader className="space-y-2 text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-lg bg-primary">
            <Building2 className="h-6 w-6 text-primary-foreground" aria-hidden />
          </div>
          <h1 className="text-balance font-display text-3xl font-semibold tracking-tight">MCM Bank</h1>
          <CardDescription className="text-pretty text-base">
            La tesorería del Movimiento Consolación para el Mundo
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {mensajeError && (
            <div
              role="alert"
              className="select-text rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive"
            >
              {mensajeError}
            </div>
          )}

          <Button
            type="button"
            onClick={handleGoogleLogin}
            disabled={googleCargando}
            aria-busy={googleCargando}
            variant="outline"
            className="w-full"
          >
            {/* Logo de Google con sus colores de marca: es un activo de marca,
                la única excepción a "cero hex" (design.md §3.1). */}
            {googleCargando ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
            ) : (
            <svg
              className="mr-2 h-4 w-4"
              viewBox="0 0 488 512"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden
            >
              <path
                fill="#EA4335"
                d="M488 261.8c0-17.2-1.5-34-4.3-50.2H249v95.1h134.4a115 115 0 0 1-50 75.6l81.1 62.9c47.3-43.6 74.5-108 74.5-183.4z"
              />
              <path
                fill="#34A853"
                d="M249 492c67.6 0 124-22.4 165.3-60.9l-81.1-62.9c-22.4 15-51 23.8-84.2 23.8-64.7 0-119.6-43.7-139.2-102.6l-84.9 65.5C56 424.8 146.5 492 249 492z"
              />
              <path
                fill="#FBBC05"
                d="M109.8 289.4c-4.8-14.3-7.5-29.6-7.5-45.4s2.7-31.1 7.5-45.4l-84.9-65.5C9.2 165.3 0 206 0 252s9.2 86.7 24.9 123.7l84.9-65.5z"
              />
              <path
                fill="#4285F4"
                d="M249 97.3c35.3 0 67 12.1 91.9 35.9l68.9-68.9C373 26 318.5 0 249 0 146.5 0 56 67.2 24.9 168.3l84.9 65.5C129.4 141 184.3 97.3 249 97.3z"
              />
            </svg>
            )}
            {googleCargando ? "Abriendo Google…" : "Entrar con Google"}
          </Button>
          {shouldShowDebug && (
            <div className="select-text rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground [overflow-wrap:anywhere]">
              <p className="font-semibold text-foreground">Depuración OAuth</p>
              <ul className="mt-2 space-y-1">
                <li>Base normalizada: {debugAuthConfig.normalizedBaseUrl || "No disponible"}</li>
                <li>Callback OAuth: {debugAuthConfig.oauthCallbackUrl || "No disponible"}</li>
                <li>NEXT_PUBLIC_SITE_URL: {debugAuthConfig.siteUrl || "No definida"}</li>
                <li>NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL: {debugAuthConfig.devRedirectUrl || "No definida"}</li>
                <li>Origin actual: {debugAuthConfig.origin || "No disponible"}</li>
                <li>
                  {debugAuthConfig.hasProtocol
                    ? "Correcto: NEXT_PUBLIC_SITE_URL incluye protocolo."
                    : "Falta el protocolo en NEXT_PUBLIC_SITE_URL. Usa https://…"}
                </li>
              </ul>
            </div>
          )}

          <div className="relative" aria-hidden>
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-card px-2 text-muted-foreground">o con tu correo</span>
            </div>
          </div>

          <form action={formAction} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="email" className="block text-sm font-medium">
                Correo MCM de tu delegación
              </label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="tu@movimientoconsolacion.com"
                required
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="password" className="block text-sm font-medium">
                Código de acceso
              </label>
              <Input id="password" name="password" type="password" autoComplete="current-password" required />
            </div>

            <SubmitButton />

            <div className="text-center text-sm text-muted-foreground">
              ¿No tienes cuenta?{" "}
              <Link
                href="/auth/sign-up"
                className="rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Solicita acceso
              </Link>
            </div>
          </form>

        </CardContent>
      </Card>
    </div>
  )
}
