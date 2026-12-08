import { LoadingSpinner } from "@/components/ui/loading-spinner"

export default function Loading() {
  return (
    <div className="flex min-h-svh items-center justify-center bg-background" role="status" aria-label="Cargando">
      <LoadingSpinner size="lg" />
    </div>
  )
}
