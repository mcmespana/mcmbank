"use client"

import { useFormStatus } from "react-dom"
import { useActionState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card"
import { Loader2 } from "lucide-react"
import Link from "next/link"
import { signUp } from "@/lib/actions/auth"

function SubmitButton() {
  const { pending } = useFormStatus()

  return (
    <Button type="submit" disabled={pending} aria-busy={pending} className="w-full">
      {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
      {pending ? "Enviando…" : "Pedir acceso"}
    </Button>
  )
}

export default function SignUpForm() {
  const [state, formAction] = useActionState(signUp, null)

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="space-y-1">
        <h1 className="text-balance text-center font-display text-2xl font-semibold tracking-tight">Solicitar acceso</h1>
        <CardDescription className="text-pretty text-center">
          Cuéntanos qué delegación necesitas y te avisaremos cuando esté listo.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="space-y-4">
          {state?.error && (
            <div role="alert" className="select-text rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {state.error}
            </div>
          )}

          {state?.success && (
            <div
              role="status"
              className="rounded-lg border border-[oklch(var(--ok)/0.5)] bg-[oklch(var(--ok-fill)/0.1)] px-4 py-3 text-sm text-[oklch(var(--ok))]"
            >
              {state.success}
            </div>
          )}

          <div className="space-y-2">
            <label htmlFor="delegation" className="block text-sm font-medium">
              Delegación a la que quieres acceder
            </label>
            <Input
              id="delegation"
              name="delegation"
              placeholder="Ej. Madrid Centro, Valencia…"
              autoComplete="off"
              required
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="email" className="block text-sm font-medium">
              Correo de contacto
            </label>
            <Input
              id="email"
              name="email"
              type="email"
              placeholder="tu@email.com"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
            />
          </div>

          <SubmitButton />

          <div className="text-center text-sm text-muted-foreground">
            ¿Ya tienes cuenta?{" "}
            <Link
              href="/auth/login"
              className="rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Inicia sesión
            </Link>
          </div>

          <p className="text-pretty text-center text-xs text-muted-foreground">
            Respondemos cuando podemos, así que paciencia y mantén el ojo en tu bandeja de entrada.
          </p>
        </form>
      </CardContent>
    </Card>
  )
}
