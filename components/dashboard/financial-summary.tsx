"use client"

import { memo, useState, type ReactNode } from "react"
import Link from "next/link"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorMessage } from "@/components/ui/error-message"
import { TrendingUp, TrendingDown, Scale, Wallet, Tag, CheckCircle2 } from "lucide-react"
import { useFinancialSummary } from "@/hooks/use-financial-summary"
import { formatCurrency, toLocalDateString } from "@/lib/utils/format"
import { cn } from "@/lib/utils"

interface Props {
  from: string
  to: string
}

/**
 * Una tarjeta de KPI. El icono va en la línea de la etiqueta y no al lado del
 * importe: a su lado le robaba ~50 px a la cifra, y con cinco columnas en
 * escritorio o dos en un móvil de 320 px un importe de siete cifras se salía
 * de la tarjeta.
 */
function Kpi({
  icon,
  label,
  loading,
  children,
  foot,
}: {
  icon: ReactNode
  label: string
  loading: boolean
  children: ReactNode
  foot: ReactNode
}) {
  return (
    <CardContent className="space-y-1 p-4">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon}
        <span className="min-w-0">{label}</span>
      </p>
      {/* Mientras carga, un hueco del alto de la cifra: enseñar "0,00 €" o
          "todo al día" antes de tener el dato es afirmar algo que no se sabe. */}
      {loading ? (
        <Skeleton className="h-7 w-24" aria-hidden />
      ) : (
        <p className="text-lg font-bold leading-7 tabular-nums sm:text-xl">{children}</p>
      )}
      <p className="text-xs text-muted-foreground">{foot}</p>
    </CardContent>
  )
}

// from/to son primitivos: memo evita recalcular las 5 tarjetas cuando el
// dashboard padre re-renderiza por otro motivo (cambio de pestaña, resetToken...).
export const FinancialSummary = memo(function FinancialSummary({ from, to }: Props) {
  const { summary, loading, error } = useFinancialSummary(from, to)
  // Saldo real: balance de TODA la historia (cuentas activas, sin ignorados).
  // No depende del periodo seleccionado — es el dinero que hay ahora. Fecha
  // local, no `toISOString()`: entre las 00:00 y las 02:00 en España esa da
  // el día de ayer y deja fuera los movimientos de hoy.
  const [today] = useState(() => toLocalDateString(new Date()))
  const { summary: allTime, loading: loadingAllTime, error: errorAllTime } = useFinancialSummary("1970-01-01", today)

  const pendientes = summary.sin_categoria
  const fallo = error ?? errorAllTime

  return (
    <div className="space-y-3">
      {fallo && <ErrorMessage message={`No hemos podido cargar el resumen: ${fallo}`} />}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
        {/* Saldo actual en cuentas — independiente del periodo */}
        <Card className="border-primary/30">
          <Kpi
            icon={<Wallet className="h-4 w-4 shrink-0 text-primary" aria-hidden />}
            label="Saldo en cuentas"
            loading={loadingAllTime}
            foot="total actual"
          >
            {formatCurrency(allTime.balance)}
          </Kpi>
        </Card>

        <Card>
          <Kpi
            icon={<TrendingUp className="h-4 w-4 shrink-0 text-green-600 dark:text-green-400" aria-hidden />}
            label="Ingresos"
            loading={loading}
            foot="en el periodo"
          >
            <span className="text-green-600 dark:text-green-400">{formatCurrency(summary.ingresos)}</span>
          </Kpi>
        </Card>

        <Card>
          <Kpi
            icon={<TrendingDown className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden />}
            label="Gastos"
            loading={loading}
            foot="en el periodo"
          >
            <span className="text-red-600 dark:text-red-400">{formatCurrency(summary.gastos)}</span>
          </Kpi>
        </Card>

        <Card>
          <Kpi
            icon={<Scale className="h-4 w-4 shrink-0 text-foreground" aria-hidden />}
            label="Balance"
            loading={loading}
            foot={`${summary.total_movimientos.toLocaleString("es-ES")} ${
              summary.total_movimientos === 1 ? "transacción" : "transacciones"
            }`}
          >
            <span
              className={summary.balance >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}
            >
              {summary.balance > 0 ? "+" : ""}
              {formatCurrency(summary.balance)}
            </span>
          </Kpi>
        </Card>

        {/* Pendientes de categorizar — accionable. Es un enlace de verdad (antes
            un div con onClick y role="button": no se alcanzaba con el teclado ni
            se podía abrir en otra pestaña). Ocupa las dos columnas en móvil para
            no quedarse huérfana en la última fila. */}
        <Link
          href="/transacciones?uncategorized=1"
          className="col-span-2 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:col-span-1"
        >
          <Card
            className={cn(
              "h-full transition-colors duration-150",
              !loading && pendientes > 0
                ? "border-amber-300 bg-amber-50/50 hover:bg-amber-50 dark:border-amber-800 dark:bg-amber-950/20 dark:hover:bg-amber-950/30"
                : "hover:bg-muted/40",
            )}
          >
            <Kpi
              icon={
                pendientes > 0 || loading ? (
                  <Tag className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600 dark:text-green-400" aria-hidden />
                )
              }
              label="Sin categorizar"
              loading={loading}
              foot={loading ? " " : pendientes > 0 ? "pulsa para etiquetarlas" : "todo al día"}
            >
              {pendientes.toLocaleString("es-ES")}
            </Kpi>
          </Card>
        </Link>
      </div>
    </div>
  )
})
