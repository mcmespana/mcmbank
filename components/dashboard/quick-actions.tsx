"use client"

import { memo } from "react"
import Link from "next/link"
import { Plus, Upload, List, Tag, ArrowRight } from "lucide-react"

// La descripción solo donde añade algo: "Listado completo y filtros" u
// "Organizar y personalizar" repetían el título con otras palabras.
const ACTIONS: { title: string; description?: string; icon: typeof List; href: string }[] = [
  {
    title: "Ver movimientos",
    icon: List,
    href: "/transacciones",
  },
  {
    title: "Nuevo movimiento",
    description: "Registrar ingreso o gasto",
    icon: Plus,
    href: "/transacciones?panel=create",
  },
  {
    title: "Importar datos",
    description: "CSV, Excel o conexión bancaria",
    icon: Upload,
    href: "/transacciones?panel=import",
  },
  {
    title: "Gestionar categorías",
    icon: Tag,
    href: "/categorias?panel=create",
  },
]

/**
 * Atajos a las cuatro tareas de siempre.
 *
 * Son enlaces, no tarjetas con onClick: antes no se alcanzaban con el teclado
 * ni se podían abrir en otra pestaña. Y sin el degradado de cuatro colores, la
 * sombra de color ni el borde de 2 px que se teñía al pasar el ratón: eran
 * restos de la estética Liquid Glass (design.md §5.2, §5.4, §7). Superficie
 * sólida, el icono con el acento de la app y el hover como cambio de fondo.
 */
export const QuickActions = memo(function QuickActions() {
  return (
    <ul className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 sm:gap-4">
      {ACTIONS.map((action) => (
        <li key={action.title}>
          <Link prefetch={false}
            href={action.href}
            className="group flex h-full items-center gap-3 rounded-lg border bg-card p-4 text-card-foreground transition-colors duration-150 hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:bg-muted/60"
          >
            <span className="shrink-0 rounded-md bg-primary/10 p-2 text-primary">
              <action.icon className="h-5 w-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{action.title}</span>
              {action.description && (
                <span className="block text-sm text-muted-foreground">{action.description}</span>
              )}
            </span>
            <ArrowRight
              className="h-4 w-4 shrink-0 text-muted-foreground transition-colors duration-150 group-hover:text-foreground"
              aria-hidden
            />
          </Link>
        </li>
      ))}
    </ul>
  )
})
