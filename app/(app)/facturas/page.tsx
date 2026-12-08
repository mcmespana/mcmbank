import { Suspense } from "react"
import { FacturasManager } from "@/components/facturas/facturas-manager"
import { PageSkeleton } from "@/components/ui/page-skeleton"

export default function FacturasPage() {
  // `FacturasManager` lee `?factura=<id>` con `useSearchParams()` para abrir esa
  // factura directamente (es a donde apunta el botón "Ver" de un movimiento
  // conciliado), y eso obliga a un límite de Suspense: sin él, Next renderiza
  // toda la página en el cliente. El fallback es el mismo esqueleto que
  // `loading.tsx`: pasar de esqueleto a spinner y de spinner a la lista eran
  // dos saltos donde basta uno.
  return (
    <Suspense fallback={<PageSkeleton rows={8} tabs={4} />}>
      <FacturasManager />
    </Suspense>
  )
}
