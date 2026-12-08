"use client"

import { memo, useState } from "react"
import Link from "next/link"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorMessage } from "@/components/ui/error-message"
import { useDelegationContext } from "@/contexts/delegation-context"
import { useMovimientos } from "@/hooks/use-movimientos"
import { format, parseISO } from "date-fns"
import { es } from "date-fns/locale"
import { ArrowUpRight, ArrowDownRight, Calendar, Tag } from "lucide-react"
import { formatCurrency } from "@/lib/utils/format"

interface Props {
  limit?: number
}

// `limit` es primitivo: memo evita re-renderizar solo porque el dashboard
// padre re-renderiza por otro motivo (el propio hook useMovimientos ya
// controla cuándo cambian sus datos).
export const RecentTransactions = memo(function RecentTransactions({ limit = 5 }: Props) {
  const { selectedDelegation } = useDelegationContext()
  // Solo se piden los que se enseñan: sin pageSize traía cien para pintar cinco.
  const { movimientos, loading, error } = useMovimientos(selectedDelegation, undefined, { pageSize: limit })

  // `loading` empieza en false y la petición sale en un efecto, así que el
  // primer render decía "Sin movimientos recientes" antes de haber preguntado.
  // Se recuerda que ha habido una carga (estado derivado en render, sin efecto).
  const [haCargado, setHaCargado] = useState(false)
  if (loading && !haCargado) setHaCargado(true)
  const esperando = Boolean(selectedDelegation) && !error && (loading || !haCargado)

  const latest = movimientos.slice(0, limit)

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
        <CardTitle className="text-xl font-semibold flex items-center gap-2">
          <Calendar className="h-5 w-5" aria-hidden />
          Últimas transacciones
        </CardTitle>
        <Button variant="ghost" asChild size="sm" className="h-auto p-2 hover:bg-primary/10">
          <Link href="/transacciones" className="flex items-center gap-1">
            Ver todas
            <ArrowUpRight className="h-3 w-3" aria-hidden />
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        {error ? (
          <ErrorMessage message={`No hemos podido cargar los movimientos: ${error}`} />
        ) : esperando && latest.length === 0 ? (
          <div className="space-y-3" aria-busy="true">
            <span className="sr-only">Cargando movimientos…</span>
            {Array.from({ length: limit }, (_, i) => (
              <Skeleton key={i} className="h-[62px] w-full rounded-lg" aria-hidden />
            ))}
          </div>
        ) : latest.length === 0 ? (
          <div className="text-center py-8">
            <Calendar className="h-8 w-8 mx-auto text-muted-foreground mb-2" aria-hidden />
            <p className="text-sm text-muted-foreground">Sin movimientos recientes</p>
            <Button variant="outline" size="sm" asChild className="mt-3">
              <Link href="/transacciones?panel=import">Importar movimientos</Link>
            </Button>
          </div>
        ) : (
          <ul className="space-y-3">
            {latest.map((mov) => (
              <li key={mov.id}>
                {/* La fila ya cambiaba de fondo al pasar el ratón pero no hacía
                    nada: ahora abre ese movimiento en Transacciones (`?mov=`). */}
                <Link
                  href={`/transacciones?mov=${mov.id}`}
                  className="flex items-center justify-between gap-3 p-3 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`p-2 rounded-full shrink-0 ${
                        mov.importe >= 0 ? "bg-green-100 dark:bg-green-900/20" : "bg-red-100 dark:bg-red-900/20"
                      }`}
                    >
                      {mov.importe >= 0 ? (
                        <ArrowUpRight className="h-4 w-4 text-green-600 dark:text-green-400" aria-hidden />
                      ) : (
                        <ArrowDownRight className="h-4 w-4 text-red-600 dark:text-red-400" aria-hidden />
                      )}
                    </div>
                    {/* min-w-0 + truncate: sin esto, un concepto largo empujaba el
                        importe fuera de la tarjeta (y en móvil, fuera de la pantalla). */}
                    <div className="flex flex-col min-w-0">
                      <span className="font-medium text-sm truncate" title={mov.concepto || undefined}>
                        {mov.concepto || "Sin concepto"}
                      </span>
                      <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                        {/* parseISO, no `new Date("yyyy-MM-dd")`: este último parsea
                            como UTC medianoche y en husos horarios por delante de
                            UTC (España) la fecha se muestra un día antes. */}
                        <span className="shrink-0 tabular-nums">{format(parseISO(mov.fecha), "d MMM", { locale: es })}</span>
                        {mov.categoria && (
                          <>
                            <span aria-hidden>•</span>
                            <div className="flex min-w-0 items-center gap-1">
                              {mov.categoria.emoji && <span className="shrink-0">{mov.categoria.emoji}</span>}
                              <span className="truncate" title={mov.categoria.nombre}>
                                {mov.categoria.nombre}
                              </span>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`font-semibold tabular-nums ${
                        mov.importe >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"
                      }`}
                    >
                      {/* formatCurrency, no un `€${...toFixed(2)}` a mano: ese
                          formato ("€54.06") no coincidía con el resto de la app
                          (formato es-ES, "54,06 €") y el símbolo antes del signo
                          quedaba raro ("-€54.06"). */}
                      {mov.importe > 0 ? "+" : ""}
                      {formatCurrency(mov.importe)}
                    </div>
                    {!mov.categoria && (
                      <Badge variant="outline" className="text-xs mt-1">
                        <Tag className="h-3 w-3 mr-1" aria-hidden />
                        Sin categoría
                      </Badge>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
})
