"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowLeft, RotateCcw, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/ui/empty-state"
import { ErrorMessage } from "@/components/ui/error-message"
import { ListRow } from "@/components/ui/list-row"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { PageHeader } from "@/components/ui/page-header"
import { Skeleton } from "@/components/ui/skeleton"
import { useDelegationContext } from "@/contexts/delegation-context"
import { useDelegationRole } from "@/hooks/use-delegation-role"
import { useIsAdmin } from "@/hooks/use-is-admin"
import { useMovimientosEliminados } from "@/hooks/use-movimientos-eliminados"
import { MAX_ELIMINADOS, type MovimientoEliminadoConAutor } from "@/lib/services/movimientos-eliminados"
import { describirError } from "@/lib/utils/describir-error"
import { formatCurrency, formatDate } from "@/lib/utils/format"

const fechaYHora = new Intl.DateTimeFormat("es-ES", { dateStyle: "short", timeStyle: "short" })

/**
 * Lo que se ha borrado de Movimientos, para saber qué falta y devolverlo.
 * Nada de lo que sale aquí cuenta en ningún saldo.
 */
export function MovimientosEliminados() {
  const { selectedDelegation } = useDelegationContext()
  const { role } = useDelegationRole(selectedDelegation)
  const isAdmin = useIsAdmin()
  const { eliminados, loading, error, restaurar } = useMovimientosEliminados(selectedDelegation)
  const [recuperando, setRecuperando] = useState<string | null>(null)

  // La base de datos lo comprueba igual; esto evita ofrecer un botón que falla.
  const puedeRecuperar = isAdmin || role === "tesorero" || role === "gestor_central"

  const recuperar = async (movimiento: MovimientoEliminadoConAutor) => {
    setRecuperando(movimiento.movimiento_id)
    try {
      const cuantos = await restaurar([movimiento.movimiento_id])
      if (cuantos > 0) toast.success("Movimiento recuperado")
      else toast.info("Ese movimiento ya estaba recuperado")
    } catch (err) {
      toast.error(describirError(err, "No se ha podido recuperar el movimiento"))
    } finally {
      setRecuperando(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Movimientos eliminados"
        description="No cuentan en ningún saldo. Al recuperar uno, vuelve a su cuenta como estaba."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/transacciones">
              <ArrowLeft className="h-4 w-4" aria-hidden />
              Movimientos
            </Link>
          </Button>
        }
      />

      {error ? (
        <ErrorMessage message={describirError(error, "No se han podido cargar los movimientos eliminados")} />
      ) : loading ? (
        <div className="space-y-2" aria-busy>
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-[4.5rem] w-full rounded-lg" />
          ))}
        </div>
      ) : eliminados.length === 0 ? (
        <EmptyState
          icon={<Trash2 className="h-6 w-6" aria-hidden />}
          title="No hay movimientos eliminados"
          description="Cuando alguien borre un movimiento de esta delegación, aparecerá aquí."
        />
      ) : (
        <>
          <ul className="space-y-2">
            {eliminados.map((m) => (
              <li key={m.id}>
                <ListRow>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="break-words text-sm font-medium">{m.concepto || "Sin concepto"}</p>
                      <p className="text-xs text-muted-foreground">
                        {[formatDate(m.fecha), m.cuenta_nombre].filter(Boolean).join(", ")}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Eliminado {m.autor ? `por ${m.autor} ` : ""}el {fechaYHora.format(new Date(m.eliminado_en))}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                      <span className="whitespace-nowrap text-sm font-semibold tabular-nums">
                        {formatCurrency(m.importe)}
                      </span>
                      {puedeRecuperar && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="min-w-[7.5rem]"
                          onClick={() => recuperar(m)}
                          disabled={recuperando !== null}
                          aria-label={`Recuperar ${m.concepto || "movimiento"} de ${formatCurrency(m.importe)}`}
                        >
                          {recuperando === m.movimiento_id ? (
                            <LoadingSpinner size="sm" />
                          ) : (
                            <>
                              <RotateCcw className="h-4 w-4" aria-hidden />
                              Recuperar
                            </>
                          )}
                        </Button>
                      )}
                    </div>
                  </div>
                </ListRow>
              </li>
            ))}
          </ul>
          {eliminados.length === MAX_ELIMINADOS && (
            <p className="text-sm text-muted-foreground">
              Se enseñan los {MAX_ELIMINADOS} más recientes. Los anteriores siguen guardados.
            </p>
          )}
        </>
      )}
    </div>
  )
}
