"use client"

import { memo, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { DashboardFilters } from "@/components/dashboard/dashboard-filters"
import { useDelegationContext } from "@/contexts/delegation-context"
import { useCategorias } from "@/hooks/use-categorias"
import { useContactos } from "@/hooks/use-contactos"
import { useMovimientos } from "@/hooks/use-movimientos"
import { useDebouncedCategoryFilter } from "@/hooks/use-debounced-state"
import {
  TrendingUp,
  TrendingDown,
  Scale,
  SearchX,
  LineChart as LineChartIcon,
  ListOrdered,
  ArrowUpRight,
} from "lucide-react"
import { FlujoChart, type PuntoFlujo } from "@/components/dashboard/flujo-chart"
import { EmptyState } from "@/components/ui/empty-state"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorMessage } from "@/components/ui/error-message"
import {
  format,
  eachWeekOfInterval,
  eachMonthOfInterval,
  eachYearOfInterval,
  parseISO,
  differenceInMonths,
  differenceInYears,
  subDays,
} from "date-fns"
import { es } from "date-fns/locale"
import { formatCurrency, toLocalDateString } from "@/lib/utils/format"
import { Table, TableHeader, TableHead, TableRow, TableCell, TableBody } from "@/components/ui/table"
import { buildExpandedCategoryIds } from "@/lib/utils/category-utils"
import { cn } from "@/lib/utils"

interface Props {
  from: string
  to: string
  resetToken?: number
}

const MOVEMENTS_PREVIEW_LIMIT = 30

// from/to/resetToken son primitivos: memo evita recalcular esta vista pesada
// cuando el dashboard padre re-renderiza por otro motivo.
export const ActivityBalanceDashboard = memo(function ActivityBalanceDashboard({
  from,
  to,
  resetToken,
}: Props) {
  const { selectedDelegation } = useDelegationContext()
  const [isLoaded, setIsLoaded] = useState(false)

  const { categoryIds, selectedCategories, setCategoryIds, isPending } = useDebouncedCategoryFilter([])
  const [contactoId, setContactoId] = useState<string | null>(null)

  const { categorias } = useCategorias(selectedDelegation)
  const { contactos } = useContactos(selectedDelegation)
  const expandedCategoryIds = useMemo(
    () => buildExpandedCategoryIds(categoryIds, categorias),
    [categoryIds, categorias],
  )

  // Todos los movimientos del periodo (con filtro de categorías a nivel de DB)
  const { movimientos, loading, error } = useMovimientos(
    selectedDelegation,
    {
      fechaDesde: from,
      fechaHasta: to,
      categoriaIds: expandedCategoryIds.length > 0 ? expandedCategoryIds : undefined,
      contactoIds: contactoId ? [contactoId] : undefined,
    },
    { pageSize: 0 },
  )

  // `loading` empieza en false y la petición sale en un efecto: sin esto, el
  // primer render enseñaba "No se han encontrado movimientos" antes de haber
  // preguntado. Estado derivado en render, sin efecto.
  const [haCargado, setHaCargado] = useState(false)
  if (loading && !haCargado) setHaCargado(true)
  const primeraCarga = Boolean(selectedDelegation) && !error && !haCargado

  // Persistencia del filtro
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("mcmbank-dashboard-balance-categories")
      if (stored) {
        const parsed = JSON.parse(stored)
        if (Array.isArray(parsed) && parsed.length > 0) {
          setCategoryIds(parsed)
        }
      }
    } catch (error) {
      console.warn("Error loading categories from local storage", error)
    } finally {
      setIsLoaded(true)
    }
  }, [setCategoryIds])

  useEffect(() => {
    if (!isLoaded) return
    try {
      window.localStorage.setItem("mcmbank-dashboard-balance-categories", JSON.stringify(selectedCategories))
    } catch (error) {
      console.warn("Error saving categories to local storage", error)
    }
  }, [selectedCategories, isLoaded])

  useEffect(() => {
    if (!resetToken) return
    setCategoryIds([])
    setContactoId(null)
  }, [resetToken, setCategoryIds])

  const summary = useMemo(() => {
    let ingresos = 0
    let gastos = 0
    for (const m of movimientos) {
      if (m.importe > 0) ingresos += m.importe
      else gastos += Math.abs(m.importe)
    }
    return { ingresos, gastos, balance: ingresos - gastos }
  }, [movimientos])

  // Evolución temporal con saldo acumulado de la selección
  const timelineData = useMemo<PuntoFlujo[]>(() => {
    if (movimientos.length === 0) return []

    const firstTransaction = movimientos.reduce((earliest, current) =>
      current.fecha < earliest.fecha ? current : earliest,
    )
    const lastTransaction = movimientos.reduce((latest, current) =>
      current.fecha > latest.fecha ? current : latest,
    )

    const startDate = parseISO(firstTransaction.fecha)
    const endDate = parseISO(lastTransaction.fecha)

    const monthsDiff = differenceInMonths(endDate, startDate)
    const yearsDiff = differenceInYears(endDate, startDate)

    let intervals: Date[]
    let formatPattern: string
    let unidad: "anio" | "mes" | "semanas"

    if (yearsDiff > 5) {
      intervals = eachYearOfInterval({ start: startDate, end: endDate })
      formatPattern = "yyyy"
      unidad = "anio"
    } else if (monthsDiff > 6) {
      intervals = eachMonthOfInterval({ start: startDate, end: endDate })
      formatPattern = yearsDiff >= 1 || startDate.getFullYear() !== endDate.getFullYear() ? "MMM yy" : "MMM"
      unidad = "mes"
    } else if (monthsDiff > 2) {
      intervals = eachWeekOfInterval({ start: startDate, end: endDate }, { step: 2, weekStartsOn: 1 })
      formatPattern = "d MMM"
      unidad = "semanas"
    } else {
      intervals = eachWeekOfInterval({ start: startDate, end: endDate }, { weekStartsOn: 1 })
      formatPattern = "d MMM"
      unidad = "semanas"
    }

    let acumulado = 0
    return intervals.map((interval, index) => {
      const intervalStart = toLocalDateString(interval)
      const nextInterval = intervals[index + 1]
      // El último intervalo incluye hasta el final (<=), los demás hasta el siguiente (<)
      const intervalMovimientos = movimientos.filter((m) =>
        nextInterval
          ? m.fecha >= intervalStart && m.fecha < toLocalDateString(nextInterval)
          : m.fecha >= intervalStart,
      )

      let ingresos = 0
      let gastos = 0
      intervalMovimientos.forEach((m) => {
        if (m.importe > 0) ingresos += m.importe
        else gastos += Math.abs(m.importe)
      })
      acumulado += ingresos - gastos

      // En el tooltip, el tramo entero: "13 oct – 19 oct 2026", no solo el día en que empieza.
      const fin = nextInterval ? subDays(nextInterval, 1) : endDate
      const etiquetaLarga =
        unidad === "anio"
          ? format(interval, "yyyy")
          : unidad === "mes"
            ? format(interval, "MMMM yyyy", { locale: es })
            : `${format(interval, "d MMM", { locale: es })} – ${format(fin, "d MMM yyyy", { locale: es })}`

      return {
        etiqueta: format(interval, formatPattern, { locale: es }),
        etiquetaLarga,
        ingresos,
        gastos,
        linea: acumulado,
      }
    })
  }, [movimientos])


  const clearFilters = () => {
    setCategoryIds([])
    setContactoId(null)
  }

  const latestMovements = useMemo(
    () => [...movimientos].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, MOVEMENTS_PREVIEW_LIMIT),
    [movimientos],
  )

  const hasFilteredMovements = movimientos.length > 0
  const hasFilter = selectedCategories.length > 0 || Boolean(contactoId)

  // "Ver en transacciones" lleva lo mismo que se está mirando aquí: periodo,
  // actividades y contacto. Sin el periodo, la lista de allí no cuadraba con
  // el recuento de aquí.
  const hrefTransacciones = (() => {
    const params = new URLSearchParams({ desde: from, hasta: to })
    if (selectedCategories.length > 0) params.set("categorias", selectedCategories.join(","))
    if (contactoId) params.set("contacto", contactoId)
    return `/transacciones?${params.toString()}`
  })()

  return (
    <div className="space-y-6">
      <DashboardFilters
        categorias={categorias}
        selectedCategories={selectedCategories}
        onCategoriesChange={setCategoryIds}
        contactos={contactos}
        selectedContacto={contactoId}
        onContactoChange={setContactoId}
        isPending={isPending}
        hint="Sin filtro se muestra todo el periodo. Elige una actividad o un contacto para cuadrarlo."
      />

      {error ? (
        <ErrorMessage message={`No hemos podido cargar los movimientos: ${error}`} />
      ) : primeraCarga || (loading && !hasFilteredMovements) ? (
        <div className="space-y-6" aria-busy="true">
          <span className="sr-only">Cargando movimientos…</span>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Skeleton className="h-[76px] w-full rounded-xl" aria-hidden />
            <Skeleton className="h-[76px] w-full rounded-xl" aria-hidden />
            <Skeleton className="h-[76px] w-full rounded-xl" aria-hidden />
          </div>
          <Skeleton className="h-[380px] w-full rounded-xl" aria-hidden />
        </div>
      ) : !hasFilteredMovements ? (
        <EmptyState
          title="No se han encontrado movimientos"
          description={
            hasFilter
              ? "Con estos filtros no sale nada en el periodo. Quítalos o prueba con otro periodo."
              : "No hay movimientos en este periodo. Prueba con otro periodo arriba."
          }
          icon={<SearchX className="h-6 w-6" />}
        >
          {/* "Limpiar filtros" sin filtros puestos era un botón que no hacía nada. */}
          {hasFilter && (
            <Button variant="outline" onClick={clearFilters}>
              Limpiar filtros
            </Button>
          )}
        </EmptyState>
      ) : (
        <>
          {/* KPIs de la selección */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card>
              <CardContent className="flex items-center gap-3 p-4">
                <div className="shrink-0 rounded-full bg-green-100 p-2 dark:bg-green-900/40">
                  <TrendingUp className="h-5 w-5 text-green-600 dark:text-green-400" aria-hidden />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Ingresos</p>
                  <p className="text-lg font-bold tabular-nums lg:text-xl text-green-600 dark:text-green-400">
                    {formatCurrency(summary.ingresos)}
                  </p>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex items-center gap-3 p-4">
                <div className="shrink-0 rounded-full bg-red-100 p-2 dark:bg-red-900/40">
                  <TrendingDown className="h-5 w-5 text-red-600 dark:text-red-400" aria-hidden />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Gastos</p>
                  <p className="text-lg font-bold tabular-nums lg:text-xl text-red-600 dark:text-red-400">
                    {formatCurrency(summary.gastos)}
                  </p>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex items-center gap-3 p-4">
                <div className="shrink-0 rounded-full bg-muted p-2">
                  <Scale className="h-5 w-5 text-foreground" aria-hidden />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">
                    {hasFilter ? "Balance de la selección" : "Balance"}
                  </p>
                  <p
                    className={cn(
                      "text-lg font-bold tabular-nums lg:text-xl",
                      summary.balance >= 0
                        ? "text-green-600 dark:text-green-400"
                        : "text-red-600 dark:text-red-400",
                    )}
                  >
                    {summary.balance > 0 ? "+" : ""}
                    {formatCurrency(summary.balance)}
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Evolución con saldo acumulado */}
          {timelineData.length > 1 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <LineChartIcon className="h-4 w-4" aria-hidden />
                  Evolución{hasFilter ? " de la selección" : ""}
                  <span className="ml-1 text-sm font-normal text-muted-foreground">
                    con saldo acumulado
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <FlujoChart datos={timelineData} lineaLabel="Saldo acumulado" />
              </CardContent>
            </Card>
          )}

          {/* Movimientos que componen la selección */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <ListOrdered className="h-4 w-4" aria-hidden />
                  Movimientos{hasFilter ? " de la selección" : ""}
                  <span className="ml-1 text-sm font-normal text-muted-foreground">
                    ({movimientos.length.toLocaleString("es-ES")})
                  </span>
                </CardTitle>
                <Button variant="ghost" size="sm" asChild className="gap-1 text-muted-foreground">
                  <Link href={hrefTransacciones}>
                    Ver en transacciones
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                  </Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[64px] sm:w-[90px]">Fecha</TableHead>
                    <TableHead>Concepto</TableHead>
                    <TableHead className="hidden sm:table-cell">Categoría</TableHead>
                    <TableHead className="text-right">Importe</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {latestMovements.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                        {/* Sin año en móvil: "dd MMM yy" no cabía junto al importe y
                            empujaba "Importe" fuera de la vista, sin ninguna pista
                            visual de que la tabla se podía desplazar. */}
                        <span className="sm:hidden">{format(parseISO(m.fecha), "dd MMM", { locale: es })}</span>
                        <span className="hidden sm:inline">{format(parseISO(m.fecha), "dd MMM yy", { locale: es })}</span>
                      </TableCell>
                      {/* max-w más ajustado en móvil (antes 320px fijo, más que el
                          ancho total disponible): dejaba "Importe" fuera de pantalla. */}
                      <TableCell className="max-w-[110px] sm:max-w-[320px]">
                        <span className="block truncate font-medium" title={m.concepto}>
                          {m.concepto}
                        </span>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        {m.categoria ? (
                          <span className="inline-flex max-w-[14rem] items-center gap-1 text-xs text-muted-foreground">
                            {m.categoria.emoji && <span className="shrink-0">{m.categoria.emoji}</span>}
                            <span className="truncate" title={m.categoria.nombre}>
                              {m.categoria.nombre}
                            </span>
                          </span>
                        ) : (
                          <Badge variant="outline" className="whitespace-nowrap border-amber-300 text-xs text-amber-700 dark:border-amber-800 dark:text-amber-400">
                            Sin categoría
                          </Badge>
                        )}
                      </TableCell>
                      {/* whitespace-nowrap: sin ella, en tablet (con Categoría ya
                          visible compitiendo por espacio) el importe partía en dos
                          líneas ("-16.200,00" / "€"). Concepto ya trunca con "…", así
                          que es la columna correcta a la que quitarle espacio, no Importe. */}
                      <TableCell
                        className={cn(
                          "whitespace-nowrap text-right font-semibold tabular-nums",
                          m.importe >= 0
                            ? "text-green-600 dark:text-green-400"
                            : "text-red-600 dark:text-red-400",
                        )}
                      >
                        {m.importe > 0 ? "+" : ""}
                        {formatCurrency(m.importe)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {movimientos.length > MOVEMENTS_PREVIEW_LIMIT && (
                <p className="mt-3 text-center text-xs text-muted-foreground">
                  Mostrando los {MOVEMENTS_PREVIEW_LIMIT} más recientes de {movimientos.length.toLocaleString("es-ES")}. Usa &quot;Ver en
                  transacciones&quot; para el listado completo.
                </p>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
})
