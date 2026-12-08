"use client"

import { useCallback, useEffect, useState } from "react"
import { Plug, RefreshCw, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { describirError } from "@/lib/utils/describir-error"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { EmptyState } from "@/components/ui/empty-state"
import { LoadingSpinner } from "@/components/ui/loading-spinner"

interface ConexionMcp {
  client_id: string
  usuario_id: string
  aplicacion: string
  usuario: string
  scope: string
  conectado_en: string
  ultimo_uso_en: string | null
}

/**
 * Aplicaciones conectadas al servidor MCP por OAuth (el conector de claude.ai,
 * normalmente), con la opción de retirarles el acceso.
 *
 * La pantalla de consentimiento promete que se puede revocar cuando se quiera;
 * esta sección es donde se cumple.
 */
export function ConexionesMcpSection() {
  const [conexiones, setConexiones] = useState<ConexionMcp[]>([])
  const [cargando, setCargando] = useState(true)
  const [revocando, setRevocando] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    setCargando(true)
    try {
      const res = await fetch("/api/admin/conexiones-mcp")
      const datos = await res.json().catch(() => null)
      if (!res.ok || !datos) throw new Error(datos?.error || `HTTP ${res.status}`)
      setConexiones(datos.conexiones ?? [])
    } catch (err) {
      toast.error(describirError(err, "No se han podido cargar las conexiones"))
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => {
    cargar()
  }, [cargar])

  const revocar = async (conexion: ConexionMcp) => {
    const clave = `${conexion.client_id}::${conexion.usuario_id}`
    setRevocando(clave)
    try {
      const res = await fetch(
        `/api/admin/conexiones-mcp?client_id=${encodeURIComponent(conexion.client_id)}&usuario_id=${encodeURIComponent(conexion.usuario_id)}`,
        { method: "DELETE" },
      )
      const datos = await res.json().catch(() => null)
      if (!res.ok) throw new Error(datos?.error || `HTTP ${res.status}`)
      toast.success(`${conexion.aplicacion} ya no tiene acceso`)
      await cargar()
    } catch (err) {
      toast.error(describirError(err, `No se ha podido retirar el acceso a ${conexion.aplicacion}`))
    } finally {
      setRevocando(null)
    }
  }

  const formatear = (fecha: string | null) =>
    fecha
      ? new Date(fecha).toLocaleString("es-ES", {
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "todavía ninguno"

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Plug className="h-4 w-4" aria-hidden />
              Conexiones con asistentes (MCP)
            </CardTitle>
            <CardDescription className="text-pretty">
              Aplicaciones que actúan en la tesorería en nombre de alguien de la oficina técnica.
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="icon-sm"
            onClick={cargar}
            disabled={cargando}
            aria-busy={cargando}
            aria-label="Actualizar conexiones"
            title="Actualizar"
            className="shrink-0"
          >
            <RefreshCw className={`h-4 w-4 ${cargando ? "animate-spin" : ""}`} aria-hidden />
          </Button>
        </div>
      </CardHeader>

      <CardContent>
        {/* El spinner solo en la primera carga: al actualizar, la lista se
            queda y el giro del botón ya dice que está trabajando. */}
        {cargando && conexiones.length === 0 ? (
          <div className="flex justify-center py-6">
            <LoadingSpinner />
          </div>
        ) : conexiones.length === 0 ? (
          <EmptyState
            icon={<Plug className="h-5 w-5" aria-hidden />}
            title="Ninguna aplicación conectada"
            description="Cuando alguien añada MCM Bank como conector en Claude, aparecerá aquí."
          />
        ) : (
          <ul className="divide-y">
            {conexiones.map((conexion) => {
              const clave = `${conexion.client_id}::${conexion.usuario_id}`
              return (
                <li key={clave} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                      <span className="truncate font-medium" title={conexion.aplicacion}>{conexion.aplicacion}</span>
                      <span className="text-xs text-muted-foreground">
                        {conexion.scope.includes("mcm:write") ? "Puede modificar" : "Solo lectura"}
                      </span>
                    </p>
                    <p className="truncate text-sm text-muted-foreground" title={conexion.usuario}>
                      Autorizada por {conexion.usuario}
                    </p>
                    <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                      Conectada el {formatear(conexion.conectado_en)}. Último uso: {formatear(conexion.ultimo_uso_en)}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => revocar(conexion)}
                    disabled={revocando === clave}
                    aria-busy={revocando === clave}
                    aria-label={`Retirar acceso a ${conexion.aplicacion} (${conexion.usuario})`}
                  >
                    <Trash2 className="mr-2 h-4 w-4" aria-hidden />
                    {revocando === clave ? "Retirando…" : "Retirar acceso"}
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
