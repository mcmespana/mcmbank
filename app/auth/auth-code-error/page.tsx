import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card"

export default function AuthCodeErrorPage() {
  return (
    <div className="flex min-h-svh items-center justify-center bg-background px-4 py-12 sm:px-6 lg:px-8">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <h1 className="text-balance font-display text-2xl font-semibold tracking-tight">
            No hemos podido completar el acceso
          </h1>
          <CardDescription className="text-pretty">
            Suele pasar cuando el enlace ha caducado o ya se usó. Vuelve a iniciar sesión; si se repite,
            avisa a la oficina técnica.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-2">
            <Button asChild>
              <Link href="/auth/login">Volver a iniciar sesión</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/auth/sign-up">Solicitar acceso</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
