"use client"

import { useEffect, useRef, useState, memo } from "react"
import { BankAvatar } from "./bank-avatar"
import { CategoryChip } from "./category-chip"
import { AmountDisplay } from "@/components/amount-display"
import { AccountTooltip } from "./account-tooltip"
import { TransactionRowIndicators } from "./transaction-row-indicators"
import { formatDate } from "@/lib/utils/format"
import { Input } from "@/components/ui/input"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Check, Pencil } from "lucide-react"
import { CONTACTO_TIPO_DEFAULT_EMOJIS, CONTACTO_TIPO_INFO } from "@/lib/utils/contacto-tipos"
import { EntityAvatar } from "@/components/ui/entity-avatar"
import type { Movimiento, MovimientoConRelaciones, Cuenta, Categoria } from "@/lib/types/database"

interface TransactionListRowProps {
  movement: MovimientoConRelaciones
  account?: Cuenta
  category?: Categoria
  categories: Categoria[]
  onMovementUpdate: (movementId: string, patch: Partial<Movimiento>) => Promise<void>
  onClick: (movement: MovimientoConRelaciones, e: React.MouseEvent) => void
  onOpenFiles?: (movement: MovimientoConRelaciones) => void
  isSelected: boolean
  selectionActive: boolean
  onSelectionChange: (movementId: string, selected: boolean, rangeFromAnchor?: boolean) => void
  /** Abre el panel de crear categoría y asigna la recién creada a esta fila. */
  onRequestCreateCategory?: (
    assign: (categoryId: string) => void | Promise<void>,
    parent?: Categoria,
  ) => void
}

export const TransactionListRow = memo(function TransactionListRow({
  movement,
  account,
  category,
  categories,
  onMovementUpdate,
  onClick,
  onOpenFiles,
  isSelected,
  selectionActive,
  onSelectionChange,
  onRequestCreateCategory,
}: TransactionListRowProps) {
  const [isUpdating, setIsUpdating] = useState(false)
  const [editing, setEditing] = useState(false)
  const [conceptValue, setConceptValue] = useState(movement.concepto)

  // Con la lista virtualizada una fila puede desmontarse al salir del viewport
  // sin que llegue a dispararse el `onBlur` del input. Si había una edición de
  // concepto en curso se guarda igualmente, con la misma semántica que el blur.
  const pendingConceptRef = useRef<string | null>(null)
  const unmountSaveRef = useRef<{ id: string; original: string; save: TransactionListRowProps["onMovementUpdate"] }>({
    id: movement.id,
    original: movement.concepto,
    save: onMovementUpdate,
  })

  useEffect(() => {
    unmountSaveRef.current = { id: movement.id, original: movement.concepto, save: onMovementUpdate }
  }, [movement.id, movement.concepto, onMovementUpdate])

  useEffect(
    () => () => {
      const pending = pendingConceptRef.current?.trim()
      const { id, original, save } = unmountSaveRef.current
      if (!pending || pending === original) return
      void save(id, { concepto: pending }).catch((error) => {
        console.error("Error updating concept:", error)
      })
    },
    [],
  )

  const handleCategoryChange = async (categoryId: string | null) => {
    setIsUpdating(true)
    try {
      await onMovementUpdate(movement.id, { categoria_id: categoryId })
    } catch (error) {
      console.error("Error updating category:", error)
    } finally {
      setIsUpdating(false)
    }
  }

  const handleConceptClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    pendingConceptRef.current = movement.concepto
    setEditing(true)
  }

  const handleConceptChange = (value: string) => {
    pendingConceptRef.current = value
    setConceptValue(value)
  }

  const handleConceptSave = async () => {
    pendingConceptRef.current = null
    if (conceptValue.trim() !== "") {
      try {
        await onMovementUpdate(movement.id, { concepto: conceptValue.trim() })
      } catch (error) {
        console.error("Error updating concept:", error)
      }
    }
    setEditing(false)
  }

  const handleConceptCancel = () => {
    pendingConceptRef.current = null
    setConceptValue(movement.concepto)
    setEditing(false)
  }

  const handleSelectionClick = (event: React.MouseEvent | React.KeyboardEvent) => {
    event.stopPropagation()
    if ("preventDefault" in event) event.preventDefault()
    const rangeFromAnchor =
      "shiftKey" in event && (event.shiftKey || event.metaKey || event.ctrlKey)
    onSelectionChange(movement.id, !isSelected, rangeFromAnchor)
  }

  return (
    <div className="relative" data-testid="transaction-row" aria-busy={isUpdating || undefined}>
      <div
        className={cn(
          // Sin sombra: en una lista de cientos de filas el borde basta
          // (design.md §3.3, «bordes antes que sombras»).
          "bg-card rounded-lg border border-border/50 p-2 sm:p-3 hover:bg-muted/50 hover:border-border transition-[background-color,border-color] duration-150 cursor-pointer",
          // Sin categoría: tinte suave y nada más. La banda `border-l-4` que
          // llevaba era el anti-default §5.15; lo que dice «falta» es el
          // botón «Etiquetar» de la propia fila, con texto.
          !category && "bg-amber-50/30 dark:bg-amber-950/10",
          isSelected && "border-primary/60 bg-primary/5 ring-1 ring-primary/40 hover:bg-primary/10",
        )}
        onClick={(e) => onClick(movement, e)}
        data-account-id={movement.cuenta_id}
        data-delegation-id={account?.delegacion_id}
      >
        <div className="flex items-start gap-2 sm:gap-3">
          <div className="relative flex-shrink-0 group" data-testid="transaction-selection">
            <AccountTooltip account={account}>
              <div
                className={cn(
                  "relative rounded-full p-0.5 cursor-pointer transition-[transform,opacity] duration-200 shadow-sm",
                  isSelected
                    ? "scale-90 opacity-0"
                    : selectionActive
                    ? "scale-95 opacity-0"
                    // Excepción a design.md §5.3: el avatar no crece por adorno, se
                    // encoge y se va para dejar ver la casilla de selección que hay debajo.
                    : "group-hover:scale-95 group-hover:opacity-0",
                )}
                // El aro conserva el color de la cuenta también cuando manda el
                // proveedor: se sigue distinguiendo de qué cuenta sale el dinero.
                style={{ backgroundColor: account?.color || "#4ECDC4" }}
                data-testid="account-info"
                title={`Cuenta: ${account?.nombre || "Sin nombre"}`}
              >
                {/* Cuando el movimiento tiene proveedor, manda el proveedor: es
                    lo que distingue una fila de otra de un vistazo, porque la
                    cuenta suele ser siempre la misma. El banco baja a insignia,
                    y el color de la cuenta se queda en el aro. Sin proveedor,
                    todo se ve exactamente como antes. */}
                {movement.contacto ? (
                  <>
                    <EntityAvatar
                      name={movement.contacto.nombre}
                      emoji={movement.contacto.emoji}
                      defaultEmojis={CONTACTO_TIPO_DEFAULT_EMOJIS}
                      logoUrl={movement.contacto.logo_url}
                      size="md"
                      className="h-10 w-10 rounded-full bg-white dark:bg-white"
                    />
                    <span
                      className="absolute -bottom-0.5 -right-0.5 flex h-[18px] w-[18px] items-center justify-center overflow-hidden rounded-full ring-2 ring-card"
                      style={{ backgroundColor: account?.color || "#4ECDC4" }}
                      title={account?.nombre ?? "Cuenta"}
                    >
                      <BankAvatar account={account} size="sm" className="h-full w-full" />
                    </span>
                  </>
                ) : (
                  <BankAvatar account={account} />
                )}
              </div>
            </AccountTooltip>

            <button
              type="button"
              role="checkbox"
              aria-checked={isSelected}
              aria-label={
                isSelected
                  ? `Quitar de la selección: ${movement.concepto}. Mantén Shift para seleccionar un rango.`
                  : `Seleccionar: ${movement.concepto}. Mantén Shift para seleccionar un rango.`
              }
              title={
                isSelected
                  ? "Click para deseleccionar · Shift+Click para seleccionar un rango"
                  : "Click para seleccionar · Shift+Click para seleccionar un rango"
              }
              data-testid="transaction-selection-toggle"
              onClick={handleSelectionClick}
              onPointerDown={(event) => event.stopPropagation()}
              onKeyDown={(event) => {
                if (event.key === " " || event.key === "Enter") {
                  handleSelectionClick(event)
                }
              }}
              className={cn(
                "absolute -inset-2 sm:-inset-2.5 flex items-center justify-center rounded-full transition-[opacity,background-color] duration-200 cursor-pointer",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
                isSelected
                  ? "opacity-100 pointer-events-auto bg-primary/5 hover:bg-primary/10"
                  : selectionActive
                  ? "opacity-100 pointer-events-auto hover:bg-primary/10"
                  : "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-hover:bg-primary/5",
              )}
            >
              <span
                className={cn(
                  "h-9 w-9 rounded-full border-2 flex items-center justify-center transition-[background-color,border-color,color] duration-150",
                  isSelected
                    ? "bg-primary border-primary text-primary-foreground"
                    : "bg-background border-input text-transparent",
                )}
                aria-hidden="true"
              >
                <Check className="h-5 w-5" strokeWidth={3} />
              </span>
            </button>
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2 sm:gap-3">
              <div className="flex-1 min-w-0">
                {editing ? (
                  <Input
                    value={conceptValue}
                    onChange={(e) => handleConceptChange(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    onBlur={handleConceptSave}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleConceptSave()
                      else if (e.key === "Escape") handleConceptCancel()
                    }}
                    // Mismo tamaño que el texto que sustituye a partir de `sm`.
                    // En móvil va a 16 px aunque el concepto se pinte a 12: por
                    // debajo, iOS Safari hace zoom al enfocar y no lo deshace.
                    className="text-base sm:text-sm font-semibold h-7 sm:h-6 px-2"
                    aria-label="Concepto del movimiento"
                    autoFocus
                  />
                ) : (
                  <div className="flex items-center gap-1.5 sm:gap-2 mb-1">
                    {/* En móvil el concepto baja a 12px: es texto de banco en
                        mayúsculas, y cada punto que baja deja entrar varios
                        caracteres más antes del recorte.

                        `truncate` y no `line-clamp-1`: el recorte por líneas
                        parte por palabras, así que si la siguiente era larga
                        ("COMPRA TARJ. …" seguido del comercio) cortaba mucho
                        antes del borde y dejaba media fila en blanco. */}
                    <h3
                      className="font-semibold text-xs sm:text-sm leading-tight cursor-pointer hover:text-primary truncate transition-colors flex-1 min-w-0"
                      onClick={handleConceptClick}
                      title={movement.concepto}
                    >
                      {movement.concepto}
                    </h3>
                    <TransactionRowIndicators
                      description={movement.descripcion}
                      fileCount={movement.archivos?.length || 0}
                      facturaId={movement.factura_id}
                      facturaPendiente={movement.factura_pendiente}
                      onOpenFiles={() => onOpenFiles?.(movement)}
                    />
                  </div>
                )}

                <div onClick={(e) => e.stopPropagation()} className="flex items-center gap-1.5 flex-wrap">
                  {isUpdating ? (
                    <div className="flex items-center gap-2">
                      <LoadingSpinner size="sm" />
                      <span className="text-xs text-muted-foreground sr-only sm:not-sr-only">Actualizando…</span>
                    </div>
                  ) : (
                    <CategoryChip
                      category={category}
                      categories={categories}
                      movement={movement}
                      account={account}
                      onCategoryChange={(categoryId) => handleCategoryChange(categoryId)}
                      onCreateCategory={
                        onRequestCreateCategory
                          ? (parent) =>
                              onRequestCreateCategory(
                                (categoryId) => handleCategoryChange(categoryId),
                                parent,
                              )
                          : undefined
                      }
                    />
                  )}
                  {movement.contacto && (
                    <span
                      className={cn(
                        "hidden sm:inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-xs font-medium",
                        CONTACTO_TIPO_INFO[movement.contacto.tipo].bgClass,
                        CONTACTO_TIPO_INFO[movement.contacto.tipo].textClass,
                        CONTACTO_TIPO_INFO[movement.contacto.tipo].borderClass,
                      )}
                      title={`${CONTACTO_TIPO_INFO[movement.contacto.tipo].label}: ${movement.contacto.nombre}`}
                    >
                      {movement.contacto.logo_url ? (
                        <img
                          src={movement.contacto.logo_url}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="h-3 w-3 shrink-0 rounded-[2px] object-contain"
                        />
                      ) : (
                        <span aria-hidden>{movement.contacto.emoji ?? CONTACTO_TIPO_INFO[movement.contacto.tipo].emoji}</span>
                      )}
                      <span className="max-w-[120px] truncate">{movement.contacto.nombre}</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="flex-shrink-0 flex items-start gap-0.5 sm:gap-2 min-w-0">
                <div className="text-right">
                  <div className="mb-0.5">
                    <AmountDisplay amount={movement.importe} size="sm" />
                  </div>
                  <div className="text-xs text-muted-foreground tabular-nums bg-muted/30 px-1.5 sm:px-2 py-0.5 rounded-md whitespace-nowrap inline-block">
                    {formatDate(movement.fecha)}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 sm:h-8 sm:w-8"
                  onClick={(e) => {
                    e.stopPropagation()
                    onClick(movement, e)
                  }}
                  aria-label={`Editar movimiento: ${movement.concepto}`}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
})
