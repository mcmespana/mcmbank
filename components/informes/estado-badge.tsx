"use client"

import { cn } from "@/lib/utils"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ESTADO_ORDER, ESTADOS, getEstadoConfig, type InformeEstado } from "@/lib/types/informes"
import { Check, ChevronDown } from "lucide-react"

interface EstadoBadgeProps {
  estado: string
  className?: string
  /** Si se pasa, el badge es interactivo y permite cambiar el estado. */
  onChange?: (estado: InformeEstado) => void
  disabled?: boolean
}

export function EstadoBadge({ estado, className, onChange, disabled }: EstadoBadgeProps) {
  const config = getEstadoConfig(estado)

  const badge = (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold",
        config.badgeClass,
        onChange && !disabled && "cursor-pointer transition-opacity duration-150 hover:opacity-90",
        className,
      )}
    >
      <span className={cn("h-2 w-2 shrink-0 rounded-full", config.dotClass)} aria-hidden />
      {config.label}
      {onChange && !disabled && <ChevronDown className="h-3 w-3 opacity-60" aria-hidden />}
    </span>
  )

  if (!onChange || disabled) return badge

  return (
    <Popover>
      <PopoverTrigger asChild>
        {/* La etiqueta accesible incluye el estado actual: con solo "Cambiar
            estado" un lector de pantalla no decía en qué estado está. */}
        <button
          type="button"
          aria-label={`Estado: ${config.label}. Cambiar estado`}
          className="toque rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          {badge}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-48 p-1" align="start">
        {ESTADO_ORDER.map((value) => {
          const c = ESTADOS[value]
          const isActive = value === estado
          return (
            <button
              key={value}
              type="button"
              onClick={() => onChange(value)}
              aria-pressed={isActive}
              className={cn(
                "flex w-full items-center justify-between gap-2 rounded-md px-1.5 py-1 transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive && "bg-muted/40",
              )}
            >
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold",
                  c.badgeClass,
                )}
              >
                <span className={cn("h-2 w-2 shrink-0 rounded-full", c.dotClass)} aria-hidden />
                {c.label}
              </span>
              {isActive && <Check className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />}
            </button>
          )
        })}
      </PopoverContent>
    </Popover>
  )
}
