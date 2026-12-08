import { Suspense } from "react"
import { PagosMcmManager } from "@/components/pagos-mcm/pagos-mcm-manager"
import { PageSkeleton } from "@/components/ui/page-skeleton"

export default function PagosMcmPage() {
  // `PagosMcmManager` lee `?pago=<id>` con `useSearchParams()` para abrir ese
  // pago directamente (es a donde apunta la línea "lo adelantó X" de una
  // factura), y eso obliga a un límite de Suspense: sin él, Next renderiza toda
  // la página en el cliente. El fallback es el mismo esqueleto que
  // `loading.tsx`, para que la carga sea un solo salto y no dos.
  return (
    <Suspense fallback={<PageSkeleton rows={8} tabs={4} />}>
      <PagosMcmManager />
    </Suspense>
  )
}
