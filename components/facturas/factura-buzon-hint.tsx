"use client"

import { useEffect, useState } from "react"
import { Check, Copy, Mail } from "lucide-react"
import { direccionBuzonFacturas } from "@/lib/utils/buzon-facturas"

interface FacturaBuzonHintProps {
  aliasEmail: string | null | undefined
  delegacionNombre?: string | null
}

/**
 * "Manda las facturas a esta dirección y aparecen aquí solas."
 *
 * Es la única pista de que el buzón existe, así que va donde se mira cuando se
 * está subiendo facturas a mano: justo debajo de la bandeja.
 */
export function FacturaBuzonHint({ aliasEmail, delegacionNombre }: FacturaBuzonHintProps) {
  const [copiado, setCopiado] = useState(false)
  const direccion = direccionBuzonFacturas(aliasEmail)

  useEffect(() => {
    if (!copiado) return
    const t = setTimeout(() => setCopiado(false), 2000)
    return () => clearTimeout(t)
  }, [copiado])

  if (!direccion) return null

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(direccion)
      setCopiado(true)
    } catch {
      // Sin portapapeles (contexto no seguro): la dirección está a la vista.
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden />
        También puedes reenviar las facturas
        {delegacionNombre ? ` de ${delegacionNombre}` : ""} a
      </span>
      <button
        type="button"
        onClick={copiar}
        title="Copiar la dirección"
        aria-label={copiado ? `Dirección copiada: ${direccion}` : `Copiar la dirección ${direccion}`}
        // Una dirección con alias largo no cabe a 320 px y no trae espacios por
        // donde partirse: sin `overflow-wrap` se salía de la pantalla.
        className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border/60 bg-muted/40 px-2 py-0.5 text-left font-mono text-[11px] text-foreground transition-colors hover:border-border hover:bg-muted"
      >
        <span className="min-w-0 [overflow-wrap:anywhere]">{direccion}</span>
        {copiado ? (
          <Check className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
        ) : (
          <Copy className="h-3 w-3 shrink-0 opacity-60" aria-hidden />
        )}
      </button>
    </div>
  )
}
