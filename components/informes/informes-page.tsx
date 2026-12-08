"use client"

import { useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import { toast } from "sonner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { EmptyState } from "@/components/ui/empty-state"
import { PageHeader } from "@/components/ui/page-header"
import { Skeleton } from "@/components/ui/skeleton"
import { useDelegationContext } from "@/contexts/delegation-context"
import { useDelegationRole } from "@/hooks/use-delegation-role"
import { useIsAdmin } from "@/hooks/use-is-admin"
import { useInformes } from "@/hooks/use-informes"
import { InformeCard } from "./informe-card"
import { SubirInformeSheet } from "./subir-informe-sheet"
import { PdfViewerDialog } from "./pdf-viewer-dialog"
import { GenerarInformeDialog } from "./generar/generar-informe-dialog"
import type { InformeArchivo, InformeConArchivos } from "@/lib/types/database"
import type { InformeEstado } from "@/lib/types/informes"
import { Upload, Sparkles, FileBarChart, AlertCircle, Loader2 } from "lucide-react"
import { describirError } from "@/lib/utils/describir-error"

export function InformesPage() {
  const { selectedDelegation, getCurrentDelegation } = useDelegationContext()
  const delegacion = getCurrentDelegation()
  const { role } = useDelegationRole(selectedDelegation)
  const isAdmin = useIsAdmin()
  const canWrite = isAdmin || role === "tesorero" || role === "gestor_central"

  const { informes, loading, error, refetch, updateInforme, deleteInforme } =
    useInformes(selectedDelegation)

  const [subirOpen, setSubirOpen] = useState(false)
  const [editing, setEditing] = useState<InformeConArchivos | null>(null)
  const [viewing, setViewing] = useState<InformeArchivo | null>(null)
  const [deleting, setDeleting] = useState<InformeConArchivos | null>(null)
  const [deletingBusy, setDeletingBusy] = useState(false)
  const [generarOpen, setGenerarOpen] = useState(false)
  const [generarDraft, setGenerarDraft] = useState<InformeConArchivos | null>(null)

  const searchParams = useSearchParams()
  useEffect(() => {
    const g = searchParams.get("google")
    if (!g) return
    if (g === "ok") toast.success("Google conectado correctamente")
    else if (g === "state") toast.error("La conexión con Google caducó. Inténtalo de nuevo.")
    else toast.error("No se pudo conectar con Google")
    // limpiar el parámetro de la URL
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", "/informes")
    }
  }, [searchParams])

  const anuales = useMemo(
    () => informes.filter((i) => i.tipo === "anual"),
    [informes],
  )

  const handleChangeEstado = async (informe: InformeConArchivos, estado: InformeEstado) => {
    try {
      await updateInforme(informe.id, { estado })
      toast.success("Estado actualizado")
    } catch (err) {
      console.error(err)
      // El detalle de verdad, que se pueda copiar (design.md §3.5).
      toast.error("No se pudo actualizar el estado", { description: describirError(err) })
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleting) return
    setDeletingBusy(true)
    try {
      await deleteInforme(deleting)
      toast.success("Informe eliminado")
      setDeleting(null)
    } catch (err) {
      console.error(err)
      toast.error("No se pudo eliminar el informe", { description: describirError(err) })
    } finally {
      setDeletingBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* PageHeader, el dueño único de la cabecera (design.md §4): esta
          pantalla llevaba la suya a mano, con otro tamaño de h1 y un icono. */}
      <PageHeader
        title="Informes"
        description={delegacion ? delegacion.nombre : "Selecciona una delegación"}
        actions={
          canWrite && (
            // grid-cols-2 en móvil: en fila y sin envolver, "Generar informe"
            // se salía de la pantalla.
            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
              <Button variant="outline" className="w-full sm:w-auto" onClick={() => setSubirOpen(true)} disabled={!selectedDelegation}>
                <Upload className="h-4 w-4 shrink-0" aria-hidden /> Subir informe
              </Button>
              <Button
                className="w-full sm:w-auto"
                onClick={() => {
                  setGenerarDraft(null)
                  setGenerarOpen(true)
                }}
                disabled={!selectedDelegation}
              >
                <Sparkles className="h-4 w-4 shrink-0" aria-hidden /> Generar informe
              </Button>
            </div>
          )
        }
      />

      <Tabs defaultValue="anuales">
        <TabsList>
          <TabsTrigger value="anuales">Anuales</TabsTrigger>
          <TabsTrigger value="actividad" disabled>
            Por actividad
            <Badge variant="secondary" className="ml-2 px-1.5 py-0 text-xs font-normal">
              Próximamente
            </Badge>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="anuales" className="mt-4">
          {loading ? (
            // Skeleton (y no una Card con animate-pulse): respeta el movimiento
            // reducido y no trae el hover de sombra de la tarjeta.
            <div className="space-y-3" aria-busy="true">
              <span className="sr-only">Cargando informes…</span>
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-28 w-full rounded-xl" aria-hidden />
              ))}
            </div>
          ) : error ? (
            <EmptyState
              icon={<AlertCircle className="h-6 w-6 text-destructive" />}
              title="No hemos podido cargar los informes"
              description={error}
            >
              <Button variant="outline" onClick={refetch}>
                Reintentar
              </Button>
            </EmptyState>
          ) : anuales.length === 0 ? (
            <EmptyState
              icon={<FileBarChart className="h-6 w-6" />}
              title="Aún no hay informes"
              description={
                canWrite
                  ? "Sube un informe existente o genera la memoria económica anual."
                  : "Todavía no se ha publicado ningún informe en esta delegación."
              }
            >
              {canWrite && (
                <Button onClick={() => setSubirOpen(true)} disabled={!selectedDelegation}>
                  <Upload className="h-4 w-4" aria-hidden /> Subir informe
                </Button>
              )}
            </EmptyState>
          ) : (
            <div className="space-y-3">
              {anuales.map((informe) => (
                <InformeCard
                  key={informe.id}
                  informe={informe}
                  canWrite={canWrite}
                  onView={setViewing}
                  onEdit={(i) => {
                    if (i.origen === "generado" && i.es_borrador) {
                      setGenerarDraft(i)
                      setGenerarOpen(true)
                    } else {
                      setEditing(i)
                      setSubirOpen(true)
                    }
                  }}
                  onDelete={setDeleting}
                  onChangeEstado={handleChangeEstado}
                />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="actividad" className="mt-4">
          <EmptyState
            icon={<Sparkles className="h-6 w-6" />}
            title="Informes por actividad"
            description="Esta sección estará disponible próximamente."
          />
        </TabsContent>
      </Tabs>

      {/* Subir / Editar */}
      {delegacion && (
        <SubirInformeSheet
          open={subirOpen}
          onOpenChange={(o) => {
            setSubirOpen(o)
            if (!o) setEditing(null)
          }}
          delegacionId={delegacion.id}
          delegacionNombre={delegacion.nombre}
          informe={editing}
          onSaved={refetch}
        />
      )}

      {/* Visor */}
      <PdfViewerDialog archivo={viewing} onClose={() => setViewing(null)} />

      {/* Confirmar borrado */}
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent>
          {/* El título dice qué se borra y va en rojo; el botón dice el verbo
              (design.md §3.6). */}
          <DialogHeader>
            <DialogTitle className="text-destructive [overflow-wrap:anywhere]">
              Eliminar «{deleting?.titulo}»
            </DialogTitle>
            <DialogDescription>Se borran también sus archivos. No se puede deshacer.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)} disabled={deletingBusy}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={deletingBusy}
              aria-busy={deletingBusy}
            >
              {deletingBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {deletingBusy ? "Eliminando…" : "Eliminar informe"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Generar memoria económica */}
      {delegacion && (
        <GenerarInformeDialog
          open={generarOpen}
          onOpenChange={(o) => {
            setGenerarOpen(o)
            if (!o) setGenerarDraft(null)
          }}
          delegacionId={delegacion.id}
          delegacionNombre={delegacion.nombre}
          initialInforme={generarDraft}
          onSaved={refetch}
        />
      )}
    </div>
  )
}
