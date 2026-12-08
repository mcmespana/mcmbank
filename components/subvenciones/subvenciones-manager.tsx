"use client"

import { CodigoSubvencion } from "@/components/subvenciones/codigo-subvencion"
import { useCallback, useMemo, useState, type CSSProperties, type ReactNode } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { AlarmClock, CalendarClock, Check, Landmark, PieChart, Plus, Repeat, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/ui/page-header"
import { PageSkeleton } from "@/components/ui/page-skeleton"
import { FilterTabs } from "@/components/ui/filter-tabs"
import { ListHeaderRow } from "@/components/ui/list-row"
import { EmptyState } from "@/components/ui/empty-state"
import { ErrorMessage } from "@/components/ui/error-message"
import { useIsAdminState } from "@/hooks/use-is-admin"
import { useSubvenciones } from "@/hooks/use-subvenciones"
import { useGuardarSubvencion } from "@/hooks/use-guardar-subvencion"
import { SubvencionFormDialog } from "./subvencion-form-dialog"
import { SubvencionSheet } from "./subvencion-sheet"
import { SubvencionesGraficoDialog } from "./subvenciones-grafico-dialog"
import { ListaSubvencionesMini } from "./lista-subvenciones-mini"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { EstadoInline, ImporteInline } from "./campos-inline"
import {
  FINANCIADOR_AMBITO_INFO,
  PLAZO_CERCA_CLASS,
  PLAZO_CERCA_DIAS,
  SUBVENCION_ESTADO_INFO,
  agruparPorAmbito,
  claveFinanciador,
  coloresFinanciadores,
  cuandoEs,
  eurosCorto,
  diasHasta,
  importeCobrado,
  porcionesPorEstado,
  porcionesPorFinanciador,
  proximaFecha,
  totalesEjercicio,
  type PorcionResumen,
} from "@/lib/utils/subvenciones"
import { formatCurrency, formatDate, toLocalDateString } from "@/lib/utils/format"
import { describirError } from "@/lib/utils/describir-error"
import { cn } from "@/lib/utils"
import type {
  FinanciadorAmbito,
  SubvencionConResumen,
  SubvencionEstado,
  SubvencionUpdate,
} from "@/lib/types/database"

/**
 * Una pestaña por ejercicio, y "Para estudiar" (sin ejercicio) solo si hay
 * alguna. Nunca todos los años juntos: se trabaja año a año, como en el Excel,
 * y mezclarlos haría que los totales no significaran nada.
 */
const PARA_ESTUDIAR = "estudiar"

const pestanaDe = (s: SubvencionConResumen) => (s.ejercicio == null ? PARA_ESTUDIAR : String(s.ejercicio))

function alternar<T>(prev: Set<T>, v: T): Set<T> {
  const next = new Set(prev)
  if (next.has(v)) next.delete(v)
  else next.add(v)
  return next
}

function normalizar(t: string) {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
}

function coincide(s: SubvencionConResumen, q: string) {
  if (!q) return true
  return normalizar(
    [s.codigo, s.nombre, s.financiador?.nombre, s.solicitante, s.convocatoria, s.expediente, s.notas]
      .filter(Boolean)
      .join(" "),
  ).includes(q)
}

/**
 * Columnas de la fila en escritorio. Por debajo de `2xl` no cabe la de lo
 * imputado y pasa a la línea de debajo del nombre; por debajo de `lg` la fila
 * se apila (nombre y estado arriba, los tres importes debajo).
 */
const COLUMNAS =
  "lg:grid-cols-[minmax(0,1fr)_9.5rem_repeat(3,8rem)] 2xl:grid-cols-[minmax(0,1fr)_10rem_repeat(3,8rem)_7rem]"

export function SubvencionesManager() {
  const { isAdmin, loading: adminLoading } = useIsAdminState()
  const { subvenciones, loading, error, invalidar } = useSubvenciones({ enabled: isAdmin })
  const [busqueda, setBusqueda] = useState("")
  const [estados, setEstados] = useState<Set<SubvencionEstado>>(() => new Set())
  const [financiadores, setFinanciadores] = useState<Set<string>>(() => new Set())
  const [graficoOpen, setGraficoOpen] = useState(false)
  const [crearOpen, setCrearOpen] = useState(false)

  // El año y la subvención abierta viven en la URL (`?anio=2026&s=<id>`):
  // volver desde la página de una subvención deja el año donde estaba, y una
  // ficha abierta se puede pasar por enlace. Se escribe con `history`, que
  // Next sincroniza con `useSearchParams` sin navegar ni pedir nada al servidor.
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const anioUrl = searchParams.get("anio")
  const abiertaId = searchParams.get("s")
  const cambiarUrl = useCallback(
    (cambios: Record<string, string | null>) => {
      const p = new URLSearchParams(window.location.search)
      for (const [k, v] of Object.entries(cambios)) {
        if (v == null) p.delete(k)
        else p.set(k, v)
      }
      const qs = p.toString()
      window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname)
    },
    [pathname],
  )

  // Como el Excel: un bloque por año, el más reciente primero.
  const ejercicios = useMemo(
    () => [...new Set(subvenciones.map((s) => s.ejercicio).filter((e): e is number => e != null))].sort((a, b) => b - a),
    [subvenciones],
  )
  const hayParaEstudiar = subvenciones.some((s) => s.ejercicio == null)
  const anioActual = new Date().getFullYear()
  const abierta = abiertaId ? (subvenciones.find((s) => s.id === abiertaId) ?? null) : null
  const pestanaValida = (p: string | null): p is string =>
    p != null && (p === PARA_ESTUDIAR ? hayParaEstudiar : ejercicios.includes(Number(p)))
  const pestana = pestanaValida(anioUrl)
    ? anioUrl
    : abierta
      ? pestanaDe(abierta)
      : ejercicios.includes(anioActual)
        ? String(anioActual)
        : ejercicios[0]
          ? String(ejercicios[0])
          : hayParaEstudiar
            ? PARA_ESTUDIAR
            : String(anioActual)

  const cambiarPestana = (p: string) => {
    // Los estados elegidos en un año no tienen por qué existir en otro: se
    // empezaría viendo una lista vacía sin saber por qué.
    setEstados(new Set())
    setFinanciadores(new Set())
    cambiarUrl({ anio: p })
  }
  const abrir = useCallback(
    (id: string | null, anio?: string) => cambiarUrl(anio ? { s: id, anio } : { s: id }),
    [cambiarUrl],
  )

  const delAnio = useMemo(() => subvenciones.filter((s) => pestanaDe(s) === pestana), [subvenciones, pestana])
  const q = normalizar(busqueda.trim())
  const visibles = useMemo(
    () =>
      delAnio.filter(
        (s) =>
          coincide(s, q) &&
          (estados.size === 0 || estados.has(s.estado)) &&
          (financiadores.size === 0 || financiadores.has(claveFinanciador(s))),
      ),
    [delAnio, q, estados, financiadores],
  )
  const colores = useMemo(() => coloresFinanciadores(subvenciones), [subvenciones])
  // Si se busca algo que está en otro año, se dice dónde, sin mezclar años.
  const enOtrosAnios = useMemo(() => {
    if (!q) return []
    const cuenta = new Map<string, number>()
    for (const s of subvenciones) {
      const p = pestanaDe(s)
      if (p !== pestana && coincide(s, q)) cuenta.set(p, (cuenta.get(p) ?? 0) + 1)
    }
    return [...cuenta.entries()].sort((a, b) => b[0].localeCompare(a[0]))
  }, [subvenciones, pestana, q])

  const grupos = useMemo(() => agruparPorAmbito(visibles), [visibles])
  // Las visibles en el orden en que se pintan: el de la hoja (anterior/siguiente) y el de la lista del gráfico.
  const ordenadas = useMemo(() => grupos.flatMap((g) => g.subvenciones), [grupos])
  const orden = useMemo(() => ordenadas.map((s) => s.id), [ordenadas])
  const hoy = toLocalDateString(new Date())

  if (adminLoading) return <PageSkeleton />
  if (!isAdmin) {
    return (
      <EmptyState
        icon={<Landmark className="h-5 w-5" />}
        title="Solo para la oficina técnica"
        description="Las subvenciones las gestionan los gestores centrales. Si necesitas verlas, pídeselo a la oficina técnica."
      />
    )
  }

  const tabs = [
    ...ejercicios.map((e) => ({
      value: String(e),
      label: String(e),
      count: subvenciones.filter((s) => s.ejercicio === e).length,
    })),
    ...(hayParaEstudiar
      ? [{ value: PARA_ESTUDIAR, label: "Para estudiar", count: subvenciones.filter((s) => s.ejercicio == null).length }]
      : []),
  ]
  const etiquetaPestana = tabs.find((t) => t.value === pestana)?.label ?? pestana
  const esAnio = /^\d{4}$/.test(pestana)
  const facetando = estados.size > 0 || financiadores.size > 0
  const filtrando = Boolean(q) || facetando
  const confirmadoVisible = filtrando ? totalesEjercicio(visibles).confirmado : 0
  const quitarFiltros = () => {
    setBusqueda("")
    setEstados(new Set())
    setFinanciadores(new Set())
  }
  const alternarEstado = (e: SubvencionEstado) => setEstados((prev) => alternar(prev, e))
  const alternarFinanciador = (f: string) => setFinanciadores((prev) => alternar(prev, f))

  return (
    <div className="space-y-5">
      <PageHeader
        title="Subvenciones"
        actions={
          <Button onClick={() => setCrearOpen(true)}>
            <Plus className="h-4 w-4" />
            Nueva subvención
          </Button>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterTabs value={pestana} onValueChange={cambiarPestana} items={tabs} />
        <div className="relative sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar código, financiador, nombre…"
            className="pl-8"
            aria-label="Buscar subvenciones"
          />
        </div>
      </div>

      {error ? (
        <ErrorMessage message={describirError(error, "No se han podido cargar las subvenciones")} />
      ) : loading ? (
        <PageSkeleton rows={5} tabs={0} />
      ) : subvenciones.length === 0 ? (
        <EmptyState
          icon={<Landmark className="h-5 w-5" />}
          title="Aún no hay subvenciones"
          description="Crea la primera y después, desde Movimientos, selecciona los gastos de cualquier delegación e imputáselos."
        >
          <Button onClick={() => setCrearOpen(true)}>
            <Plus className="h-4 w-4" />
            Nueva subvención
          </Button>
        </EmptyState>
      ) : (
        <>
          {delAnio.length > 0 && (
            <ResumenDelAnio
              subvenciones={delAnio}
              etiqueta={etiquetaPestana}
              conDinero={pestana !== PARA_ESTUDIAR}
              colores={colores}
              estados={estados}
              financiadores={financiadores}
              onAlternarEstado={alternarEstado}
              onAlternarFinanciador={alternarFinanciador}
              onQuitarEstados={() => setEstados(new Set())}
              onQuitarFinanciadores={() => setFinanciadores(new Set())}
              onAbrirGrafico={() => setGraficoOpen(true)}
            />
          )}

          {visibles.length === 0 ? (
            <EmptyState
              title="Ninguna subvención coincide"
              description={
                busqueda
                  ? `Nada con «${busqueda}» en «${etiquetaPestana}»${facetando ? " con esos filtros" : ""}.`
                  : facetando
                    ? `Ninguna de «${etiquetaPestana}» cumple esos filtros: prueba a quitar algún estado o financiador.`
                    : `No hay ninguna en «${etiquetaPestana}».`
              }
            >
              <div className="flex flex-wrap justify-center gap-2">
                {filtrando && (
                  <Button variant="outline" onClick={quitarFiltros}>
                    Quitar los filtros
                  </Button>
                )}
                {enOtrosAnios.map(([p, n]) => (
                  <Button key={p} variant="outline" onClick={() => cambiarPestana(p)}>
                    {n} en {p === PARA_ESTUDIAR ? "Para estudiar" : p}
                  </Button>
                ))}
              </div>
            </EmptyState>
          ) : (
            <div className="space-y-2">
              {filtrando && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 pb-1 text-sm text-muted-foreground" aria-live="polite">
                  <span>
                    <span className="font-medium text-foreground tabular-nums">{visibles.length}</span> de{" "}
                    <span className="tabular-nums">{delAnio.length}</span>
                    {esAnio && confirmadoVisible > 0 && <> · {formatCurrency(confirmadoVisible)} confirmados</>}
                  </span>
                  {enOtrosAnios.length > 0 && (
                    <span className="flex flex-wrap items-center gap-1">
                      · también en
                      {enOtrosAnios.map(([p, n]) => (
                        <Button
                          key={p}
                          variant="link"
                          size="sm"
                          className="h-auto p-0 text-sm"
                          onClick={() => cambiarPestana(p)}
                        >
                          {p === PARA_ESTUDIAR ? "Para estudiar" : p} ({n})
                        </Button>
                      ))}
                    </span>
                  )}
                  <Button variant="ghost" size="sm" className="ml-auto h-7" onClick={quitarFiltros}>
                    <X className="h-3.5 w-3.5" />
                    Quitar filtros
                  </Button>
                </div>
              )}

              <ListHeaderRow className={cn("gap-x-3 border-x border-transparent", COLUMNAS)}>
                <span>Subvención</span>
                <span>Estado</span>
                <span className="pr-[1.125rem] text-right">Solicitado</span>
                <span className="pr-[1.125rem] text-right">Concedido</span>
                <span className="pr-[1.125rem] text-right">Cobrado</span>
                <span className="hidden text-right 2xl:block">Imputado</span>
              </ListHeaderRow>

              <div className="space-y-4">
                {grupos.map((g) => (
                  <section
                    key={g.ambito}
                    aria-labelledby={`grupo-${g.ambito}`}
                    className="overflow-hidden rounded-lg border bg-card"
                  >
                    <CabeceraGrupo
                      id={`grupo-${g.ambito}`}
                      ambito={g.ambito}
                      label={g.label}
                      subvenciones={g.subvenciones}
                      conDinero={esAnio}
                    />
                    <div className="divide-y">
                      {g.subvenciones.map((s) => (
                        <SubvencionRow
                          key={s.id}
                          subvencion={s}
                          hoy={hoy}
                          abierta={s.id === abierta?.id}
                          onAbrir={() => abrir(s.id)}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <SubvencionesGraficoDialog
        open={graficoOpen}
        onOpenChange={setGraficoOpen}
        etiqueta={etiquetaPestana}
        subvenciones={delAnio}
        colores={colores}
        conDinero={pestana !== PARA_ESTUDIAR}
        estados={estados}
        financiadores={financiadores}
        visibles={ordenadas}
        onAbrir={(id) => abrir(id)}
        onAlternarEstado={alternarEstado}
        onAlternarFinanciador={alternarFinanciador}
        onQuitarFiltros={() => {
          setEstados(new Set())
          setFinanciadores(new Set())
        }}
      />

      <SubvencionSheet subvencion={abierta} orden={orden} onAbrir={abrir} />

      <SubvencionFormDialog
        open={crearOpen}
        onOpenChange={setCrearOpen}
        plantilla={esAnio ? { ejercicio: Number(pestana) } : pestana === PARA_ESTUDIAR ? { ejercicio: null } : null}
        onSaved={async (s) => {
          // Se espera a la lista para abrirla ya con sus datos: abrir un id que
          // la lista aún no tiene cerraría la hoja un instante.
          await invalidar()
          abrir(s.id, s.ejercicio == null ? PARA_ESTUDIAR : String(s.ejercicio))
        }}
      />
    </div>
  )
}

// ---------------------------------------------------------------------------
// El año de un vistazo
// ---------------------------------------------------------------------------

/**
 * Arriba de la lista, lo que se preguntaría del año: cuánto dinero hay
 * confirmado y cuánto ha entrado ya, en qué punto está cada subvención y quién
 * la paga. Los estados y los financiadores son además el filtro: se pulsa una
 * pastilla o un trozo de su barra para ver solo esas, y se combinan.
 */
function ResumenDelAnio({
  subvenciones,
  etiqueta,
  conDinero,
  colores,
  estados,
  financiadores,
  onAlternarEstado,
  onAlternarFinanciador,
  onQuitarEstados,
  onQuitarFinanciadores,
  onAbrirGrafico,
}: {
  subvenciones: SubvencionConResumen[]
  etiqueta: string
  conDinero: boolean
  colores: Map<string, string>
  estados: Set<SubvencionEstado>
  financiadores: Set<string>
  onAlternarEstado: (e: SubvencionEstado) => void
  onAlternarFinanciador: (f: string) => void
  onQuitarEstados: () => void
  onQuitarFinanciadores: () => void
  onAbrirGrafico: () => void
}) {
  const totales = totalesEjercicio(subvenciones)
  const porEstado = porcionesPorEstado(subvenciones)
  const porFinanciador = porcionesPorFinanciador(subvenciones, colores)
  const tope = Math.max(totales.solicitado, totales.confirmado, 1)
  const pct = (n: number) => `${(n / tope) * 100}%`
  const cobrada = SUBVENCION_ESTADO_INFO.cobrada
  const concedida = SUBVENCION_ESTADO_INFO.concedida

  return (
    <section aria-label={`Resumen de ${etiqueta}`} className="space-y-4 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
      {conDinero && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
            <div>
              <p className="text-xs text-muted-foreground">Confirmado {etiqueta}</p>
              <p className="text-2xl font-semibold tabular-nums tracking-tight">{formatCurrency(totales.confirmado)}</p>
            </div>
            <dl className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
              <Cifra punto={cobrada.dotClass} label="Cobrado" valor={totales.cobrado} />
              <Cifra punto={concedida.dotClass} label="Por cobrar" valor={totales.porCobrar} />
              <Cifra
                punto="bg-muted ring-1 ring-inset ring-border"
                label="Máximo posible"
                valor={totales.solicitado}
                ayuda="Lo solicitado en lo que sigue vivo (sin rechazadas ni renuncias)"
              />
            </dl>
          </div>
          {/* Una barra: lo cobrado, lo que falta por cobrar de lo confirmado, y de fondo el máximo posible. */}
          <div
            className="flex h-2.5 overflow-hidden rounded-full bg-muted"
            role="img"
            aria-label={`Cobrado ${formatCurrency(totales.cobrado)}, por cobrar ${formatCurrency(totales.porCobrar)}, máximo posible ${formatCurrency(totales.solicitado)}`}
          >
            <div className={cn("h-full", cobrada.dotClass)} style={{ width: pct(totales.cobrado) }} />
            <div className={cn("h-full opacity-80", concedida.dotClass)} style={{ width: pct(totales.porCobrar) }} />
          </div>
        </div>
      )}

      {/* Las facetas van a todo lo ancho de la tarjeta: en media columna, diez
          financiadores y siete estados ocupaban tres líneas cada uno. */}
      <div className={cn("space-y-3", conDinero && "border-t pt-4")}>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            <span className="tabular-nums">{subvenciones.length}</span>{" "}
            {subvenciones.length === 1 ? "subvención" : "subvenciones"}
            {conDinero && (
              <span title="Lo concedido si ya está confirmada; si no, lo solicitado. Las rechazadas y las renuncias no cuentan.">
                {" "}
                · financiadores por importe
              </span>
            )}{" "}
            · pulsa uno para ver solo esas
          </p>
          <Button variant="outline" size="sm" className="-my-1 h-7 shrink-0 gap-1.5 px-2.5 text-xs" onClick={onAbrirGrafico}>
            <PieChart className="h-3.5 w-3.5" />
            Gráfico
          </Button>
        </div>
        <Faceta
          titulo="Estado"
          porciones={porEstado}
          activos={estados as Set<string>}
          onAlternar={(k) => onAlternarEstado(k as SubvencionEstado)}
          onQuitar={onQuitarEstados}
          estiloActivo={(p) => {
            const info = SUBVENCION_ESTADO_INFO[p.clave as SubvencionEstado]
            return { className: cn(info.bgClass, info.textClass, info.borderClass) }
          }}
        />
        <Faceta
          titulo="Financiador"
          porImporte={conDinero}
          porciones={porFinanciador}
          activos={financiadores}
          onAlternar={onAlternarFinanciador}
          onQuitar={onQuitarFinanciadores}
          estiloActivo={(p) => ({ className: "bg-muted text-foreground", style: { borderColor: p.color } })}
        />
      </div>
    </section>
  )
}

/**
 * Una barra partida en trozos y, debajo, una pastilla por trozo. Las dos cosas
 * filtran. Los trozos son para el ratón (pequeños, sin texto): el teclado y el
 * lector de pantalla van por las pastillas, que dicen lo mismo con palabras.
 *
 * Las pastillas son pequeñas y llevan el nombre corto (el código, "GVA Part",
 * no "GVA Participación") para que la leyenda quepa en una línea con los
 * financiadores de un año normal. El nombre entero sale al pasar el ratón.
 *
 * Con `porImporte` cada trozo mide lo que hay en juego (`importeEnJuego()`) y
 * no cuántas subvenciones son: un IVAJ de 67.000 € no puede pesar lo mismo
 * que una de 2.000. Los estados sí van por número: ahí se pregunta en qué
 * punto están, no cuánto dinero hay.
 */
function Faceta({
  titulo,
  porciones,
  activos,
  onAlternar,
  onQuitar,
  estiloActivo,
  porImporte = false,
}: {
  titulo: string
  porImporte?: boolean
  porciones: PorcionResumen[]
  activos: Set<string>
  onAlternar: (clave: string) => void
  onQuitar: () => void
  estiloActivo: (p: PorcionResumen) => { className?: string; style?: CSSProperties }
}) {
  const hayActivos = activos.size > 0
  const apagado = (p: PorcionResumen) => hayActivos && !activos.has(p.clave)
  const peso = (p: PorcionResumen) => (porImporte ? p.importe : p.n)
  const enBarra = porciones.filter((p) => peso(p) > 0)
  const pendiente = (p: PorcionResumen) => Math.max(p.importe - p.confirmado, 0)
  // Al pasar por encima: cuáles son, no solo cuántas. Y el dinero partido en
  // lo concedido y lo que aún no se ha resuelto, que es lo que suma la barra.
  const conDetalle = (p: PorcionResumen, disparador: ReactNode) => (
    <Tooltip key={p.clave}>
      <TooltipTrigger asChild>{disparador}</TooltipTrigger>
      <TooltipContent side="bottom" align="start" className="p-3">
        <ListaSubvencionesMini
          titulo={p.label}
          color={p.color}
          subvenciones={p.subvenciones}
          resumen={[
            `${p.n} ${p.n === 1 ? "subvención" : "subvenciones"}`,
            p.confirmado > 0 && `${formatCurrency(p.confirmado)} concedido`,
            pendiente(p) > 0 && `${formatCurrency(pendiente(p))} pendiente de resolver`,
          ]
            .filter(Boolean)
            .join(" · ")}
          pie={activos.has(p.clave) ? "Pulsa para dejar de filtrar" : "Pulsa para ver solo esas"}
        />
      </TooltipContent>
    </Tooltip>
  )

  return (
    <TooltipProvider delayDuration={250} skipDelayDuration={100}>
    <div className="grid gap-x-3 gap-y-1 sm:grid-cols-[4.75rem_minmax(0,1fr)]">
      <div className="flex items-center justify-between gap-2 sm:h-4 sm:flex-col sm:items-start sm:justify-start sm:gap-0">
        <p className="text-[11px] font-medium uppercase leading-4 tracking-wide text-muted-foreground">{titulo}</p>
        {hayActivos && (
          <button
            type="button"
            onClick={onQuitar}
            className="shrink-0 rounded text-[11px] font-medium leading-5 text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Ver todas
          </button>
        )}
      </div>
      <div className="min-w-0 space-y-1.5">
      <div className="flex gap-0.5" aria-hidden>
        {enBarra.map((p, i) => conDetalle(p,
          <button
            type="button"
            tabIndex={-1}
            onClick={() => onAlternar(p.clave)}
            className="group flex h-4 min-w-1.5 cursor-pointer items-center"
            style={{ flexGrow: peso(p), flexBasis: 0 }}
          >
            <span
              className={cn(
                // Crece con `transform`, no con `height`: el trozo no recalcula el layout en cada fotograma.
                "h-2.5 w-full transition-[transform,opacity] duration-150 ease-out group-hover:scale-y-[1.6]",
                i === 0 && "rounded-l-full",
                i === enBarra.length - 1 && "rounded-r-full",
                apagado(p) && "opacity-25 group-hover:opacity-60",
              )}
              style={{ backgroundColor: p.color }}
            />
          </button>,
        ))}
      </div>
      <div className="-mx-1 flex flex-wrap gap-y-1" role="group" aria-label={`Filtrar por ${titulo.toLowerCase()}`}>
        {porciones.map((p) => {
          const activo = activos.has(p.clave)
          const estilo = activo ? estiloActivo(p) : {}
          return conDetalle(p,
            <button
              type="button"
              aria-pressed={activo}
              onClick={() => onAlternar(p.clave)}
              style={estilo.style}
              className={cn(
                "inline-flex items-center gap-[3px] whitespace-nowrap rounded-full border px-1 py-0.5 text-[11px] font-medium leading-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                activo
                  ? cn("shadow-sm", estilo.className)
                  : cn(
                      "border-transparent hover:bg-muted hover:text-foreground",
                      apagado(p) ? "text-muted-foreground/70" : "text-muted-foreground",
                    ),
              )}
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: p.color }} aria-hidden />
              {p.corta}
              {porImporte ? (
                p.importe > 0 && <span className="tabular-nums opacity-60">{eurosCorto(p.importe)}</span>
              ) : (
                <span className="tabular-nums opacity-60">{p.n}</span>
              )}
            </button>,
          )
        })}
      </div>
      </div>
    </div>
    </TooltipProvider>
  )
}

function Cifra({ punto, label, valor, ayuda }: { punto: string; label: string; valor: number; ayuda?: string }) {
  return (
    <div className="flex items-center gap-1.5" title={ayuda}>
      <span className={cn("h-2 w-2 shrink-0 rounded-full", punto)} aria-hidden />
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular-nums">{formatCurrency(valor)}</dd>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Cabecera de cada grupo (Generalitat, Diputaciones…)
// ---------------------------------------------------------------------------

/**
 * La franja de arriba de cada grupo: su nombre y, en escritorio, los
 * subtotales debajo de cada columna de importes, como las filas de total del
 * Excel. Con una sola subvención no se ponen: repetirían la fila de debajo.
 */
function CabeceraGrupo({
  id,
  ambito,
  label,
  subvenciones,
  conDinero,
}: {
  id: string
  ambito: FinanciadorAmbito
  label: string
  subvenciones: SubvencionConResumen[]
  conDinero: boolean
}) {
  const Icono = FINANCIADOR_AMBITO_INFO[ambito].icon
  const t = totalesEjercicio(subvenciones)
  const subtotales = conDinero && subvenciones.length > 1
  const subtotal = (valor: number, ayuda: string) => (
    <span className="hidden pr-[1.125rem] text-right tabular-nums lg:block" title={ayuda}>
      {valor > 0 ? formatCurrency(valor) : ""}
    </span>
  )

  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)] items-center gap-x-3 border-b bg-muted/40 px-3 py-2 text-xs text-muted-foreground",
        COLUMNAS,
      )}
    >
      <h2 id={id} className="flex min-w-0 items-center gap-2 font-semibold uppercase tracking-wide">
        <Icono className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="truncate">{label}</span>
        <span className="font-normal normal-case tracking-normal tabular-nums">{subvenciones.length}</span>
      </h2>
      {subtotales && (
        <>
          <span className="hidden lg:block" />
          {subtotal(t.solicitado, `Solicitado en ${label}, sin rechazadas ni renuncias`)}
          {subtotal(t.confirmado, `Confirmado en ${label}`)}
          {subtotal(t.cobrado, `Cobrado en ${label}`)}
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Una fila
// ---------------------------------------------------------------------------

/**
 * Una fila de la tabla del grupo, separada de la siguiente por una línea: sin
 * tarjeta propia ni banda de color a la izquierda (un cliché que no queremos,
 * design.md §5). El color del estado va en su pastilla, con icono y texto.
 *
 * Se abre pulsando en cualquier sitio (el nombre es un botón cuyo `::after`
 * cubre la fila entera), y el estado y los importes se cambian ahí mismo, sin
 * abrir nada: van por encima de esa capa con `relative z-10`. Así no hay
 * botones metidos dentro de otro botón, que el lector de pantalla no sabría
 * anunciar.
 */
function SubvencionRow({
  subvencion: s,
  hoy,
  abierta,
  onAbrir,
}: {
  subvencion: SubvencionConResumen
  hoy: string
  abierta: boolean
  onAbrir: () => void
}) {
  const guardar = useGuardarSubvencion()
  const info = SUBVENCION_ESTADO_INFO[s.estado]
  const descartada = info.fase === "descartada"
  const fecha = proximaFecha(s, hoy)
  const cerca = fecha ? diasHasta(fecha.fecha, hoy) <= PLAZO_CERCA_DIAS : false
  const cobrado = importeCobrado(s)
  const nombreCorto = s.codigo || s.nombre
  const g = (cambios: SubvencionUpdate, aviso: string) => guardar(s, cambios, { aviso })

  const importe = (
    label: string,
    campo: "importe_solicitado" | "importe_concedido" | "importe_cobrado",
    vacio: ReactNode = "—",
  ) => (
    <Celda label={label}>
      <ImporteInline
        valor={s[campo]}
        vacio={vacio}
        className="relative z-10"
        etiqueta={`${label} de ${nombreCorto}`}
        onGuardar={(v) =>
          g({ [campo]: v } as SubvencionUpdate, `${label} de ${nombreCorto}: ${v != null ? formatCurrency(v) : "sin importe"}`)
        }
      />
    </Celda>
  )

  return (
    <div
      className={cn(
        "relative px-3 py-2.5 transition-colors duration-150",
        abierta ? "bg-primary/[0.06]" : "[@media(hover:hover)]:hover:bg-muted/40",
        descartada && !abierta && "bg-muted/20",
      )}
    >
      <div className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2.5 lg:items-center", COLUMNAS)}>
        <div className="min-w-0 space-y-0.5">
          <div className="flex min-w-0 items-center gap-2">
            {s.codigo && (
              <CodigoSubvencion codigo={s.codigo} nombre={s.nombre} color={s.color} className="py-1" />
            )}
            <button
              type="button"
              onClick={onAbrir}
              aria-haspopup="dialog"
              className={cn(
                // En móvil el nombre baja de línea en vez de cortarse: al lado está el estado y no queda sitio.
                "min-w-0 break-words text-left font-medium text-foreground after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring lg:truncate",
                descartada && "text-muted-foreground",
              )}
            >
              {s.nombre}
            </button>
            {s.recurrente && <Repeat className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Sale cada año" />}
          </div>
          <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
            <span className="truncate" title={[s.financiador?.nombre, s.solicitante].filter(Boolean).join(" · ") || undefined}>
              {[s.financiador?.nombre, s.solicitante].filter(Boolean).join(" · ")}
            </span>
            {fecha && (
              <span className={cn("inline-flex items-center gap-1 whitespace-nowrap", cerca && cn("font-medium", PLAZO_CERCA_CLASS))}>
                <span aria-hidden>·</span>
                {cerca ? <AlarmClock className="h-3.5 w-3.5" aria-hidden /> : <CalendarClock className="h-3.5 w-3.5" aria-hidden />}
                {fecha.etiqueta} {formatDate(fecha.fecha)}, {cuandoEs(fecha.fecha, hoy)}
              </span>
            )}
            {s.resumen.movimientos > 0 && (
              <span className="whitespace-nowrap 2xl:hidden">
                · {s.resumen.movimientos} mov. {s.resumen.movimientos === 1 ? "imputado" : "imputados"}{" "}
                ({formatCurrency(s.resumen.total_gastos)})
              </span>
            )}
          </p>
        </div>

        <div className="relative z-10 flex items-center gap-1 justify-self-end lg:justify-self-start">
          <EstadoInline
            estado={s.estado}
            tamano="md"
            etiqueta={`Estado de ${nombreCorto}`}
            onGuardar={(e) => g({ estado: e }, `${nombreCorto}: ${SUBVENCION_ESTADO_INFO[e].label}`)}
          />
          {s.justificacion_completa && (
            <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-label="Justificación completa" />
          )}
        </div>

        <div className="col-span-2 grid grid-cols-3 gap-x-3 lg:contents">
          {importe("Solicitado", "importe_solicitado")}
          {importe("Concedido", "importe_concedido")}
          {importe(
            "Cobrado",
            "importe_cobrado",
            // Cobrada sin cifra apuntada: cuenta lo concedido, y se ve en gris.
            cobrado > 0 ? <span title="Está cobrada y no se apuntó cuánto: cuenta lo concedido">{formatCurrency(cobrado)}</span> : "—",
          )}
          <div className="hidden text-right tabular-nums 2xl:block">
            {s.resumen.movimientos > 0 ? (
              <>
                <div className="text-sm font-medium">{formatCurrency(s.resumen.total_gastos)}</div>
                <div className="text-[11px] text-muted-foreground">{s.resumen.movimientos} mov.</div>
              </>
            ) : (
              <span className="text-sm text-muted-foreground">—</span>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * El importe va suelto dentro de la celda, sin envoltorio: el botón lleva
 * `-mx-1.5` y `max-w-full`, y metido en una caja que encoge a su contenido el
 * `max-w-full` se queda 12 px corto y recorta la cifra ("15.000,0…").
 */
function Celda({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col items-start lg:items-end">
      <div className="text-xs text-muted-foreground lg:hidden">{label}</div>
      {children}
    </div>
  )
}
