"use client"

import { useMemo, useState } from "react"
import { Check, ChevronsUpDown, Building2, Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useDelegationContext } from "@/contexts/delegation-context"

interface DelegationSelectorProps {
  value?: string | null
  onValueChange?: (value: string) => void
}

export function DelegationSelector({ value, onValueChange }: DelegationSelectorProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const { delegations, loading } = useDelegationContext()

  const selectedDelegation = delegations.find((delegation) => delegation.id === value)

  const normalizeForSearch = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]/g, "")
      .toLowerCase()

  const searchQuery = search.trim().toLowerCase()
  const normalizedQuery = normalizeForSearch(searchQuery)

  const filteredDelegations = useMemo(() => {
    if (!searchQuery) {
      return delegations
    }

    const isCodeSearch = searchQuery.startsWith("mcm-")

    const ranked = delegations
      .map((delegation) => {
        const name = delegation.nombre || ""
        const code = delegation.codigo || ""
        const normalizedName = normalizeForSearch(name)
        const normalizedCode = normalizeForSearch(code)

        let score = 0

        if (isCodeSearch) {
          if (normalizedCode.startsWith(normalizedQuery)) {
            score += 120
          } else if (normalizedCode.includes(normalizedQuery)) {
            score += 90
          } else {
            return null
          }
        }

        if (!isCodeSearch) {
          if (normalizedName.startsWith(normalizedQuery)) score += 80
          if (normalizedName.includes(normalizedQuery)) score += 60
          if (normalizedCode.startsWith(normalizedQuery)) score += 55
          if (normalizedCode.includes(normalizedQuery)) score += 40

          if (normalizedQuery.length >= 3 && normalizedName.includes(normalizedQuery.slice(0, 3))) {
            score += 20
          }

          if (score === 0) return null
        }

        return { delegation, score }
      })
      .filter((entry): entry is { delegation: (typeof delegations)[number]; score: number } => entry !== null)
      .sort((a, b) => b.score - a.score || a.delegation.nombre.localeCompare(b.delegation.nombre, "es"))

    return ranked.map((entry) => entry.delegation)
  }, [delegations, normalizedQuery, searchQuery])

  // Mientras carga se pinta el mismo botón, desactivado: con una caja de otra
  // altura y otro radio la cabecera daba un salto al llegar las delegaciones.
  if (loading) {
    return (
      <Button
        variant="outline"
        disabled
        aria-busy
        className="w-full justify-between bg-transparent disabled:opacity-100"
        data-testid="delegation-selector"
      >
        <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin" aria-hidden />
          <span className="truncate">Cargando delegaciones…</span>
        </span>
        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" aria-hidden />
      </Button>
    )
  }

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (!nextOpen) {
          setSearch("")
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={
            selectedDelegation ? `Delegación: ${selectedDelegation.nombre}. Cambiar delegación` : "Seleccionar delegación"
          }
          title={selectedDelegation?.nombre}
          className="w-full justify-between bg-transparent"
          data-testid="delegation-selector"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Building2 className="h-4 w-4 text-muted-foreground flex-shrink-0" aria-hidden />
            <span className="truncate">
              {selectedDelegation ? selectedDelegation.nombre : "Seleccionar delegación"}
            </span>
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      {/* Tan ancho como el botón (en móvil ocupa casi toda la cabecera) y nunca
          menos de 250 px, para que un nombre largo no se parta en tres líneas. */}
      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] min-w-[250px] max-w-[calc(100vw-1rem)] p-0"
      >
        <Command shouldFilter={false}>
          <CommandInput value={search} onValueChange={setSearch} placeholder="Buscar delegación..." />
          <CommandList>
            <CommandEmpty>No se encontraron delegaciones.</CommandEmpty>
            <CommandGroup>
              {filteredDelegations.map((delegation) => (
                <CommandItem
                  key={delegation.id}
                  value={delegation.id}
                  onSelect={() => {
                    // Always set the selected delegation; avoid toggling to empty string
                    onValueChange?.(delegation.id)
                    setOpen(false)
                    setSearch("")
                  }}
                >
                  <Check
                    aria-hidden
                    className={cn("mr-2 h-4 w-4 shrink-0", value === delegation.id ? "opacity-100" : "opacity-0")}
                  />
                  <div className="flex min-w-0 flex-col">
                    <span className="font-medium [overflow-wrap:anywhere]">{delegation.nombre}</span>
                    {delegation.codigo && <span className="text-xs text-muted-foreground">{delegation.codigo}</span>}
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
