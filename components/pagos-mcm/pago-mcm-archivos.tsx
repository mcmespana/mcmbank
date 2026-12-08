"use client"

import { useState } from "react"
import { useDropzone } from "react-dropzone"
import { Download, FileImage, FileText, Loader2, Trash2, Upload } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { FileService } from "@/lib/services/file-service"
import { getSignedFileUrl } from "@/lib/utils/signed-file-url"
import { useDelegationContext } from "@/contexts/delegation-context"
import { usePagoMcmArchivos } from "@/hooks/use-pago-mcm-archivos"
import type { ArchivoAdjunto } from "@/lib/types/database"
import { describirError } from "@/lib/utils/describir-error"

interface PagoMcmArchivosProps {
  pagoId: string
  delegacionId: string
}

export function PagoMcmArchivos({ pagoId, delegacionId }: PagoMcmArchivosProps) {
  const { getCurrentDelegation } = useDelegationContext()
  const delegacionCodigo = getCurrentDelegation()?.codigo ?? undefined
  const { archivos, uploading, loading, error, uploadFile, deleteFile } = usePagoMcmArchivos(
    pagoId,
    delegacionId,
    delegacionCodigo,
  )
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [armadoId, setArmadoId] = useState<string | null>(null)

  const onDrop = async (accepted: File[]) => {
    if (accepted.length === 0) return
    try {
      for (const file of accepted) {
        await uploadFile(file, "documentos")
      }
      toast.success(accepted.length === 1 ? "Archivo subido" : `${accepted.length} archivos subidos`)
    } catch (err) {
      toast.error(describirError(err, "No se ha podido subir el archivo"))
    }
  }

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    multiple: true,
    disabled: uploading || !delegacionCodigo,
    maxSize: 20 * 1024 * 1024,
  })

  const handleDelete = async (archivo: ArchivoAdjunto) => {
    setDeletingId(archivo.id)
    try {
      await deleteFile(archivo)
      toast.success("Archivo eliminado")
    } catch (err) {
      toast.error(describirError(err, "No se ha podido eliminar el archivo"))
    } finally {
      setDeletingId(null)
      setArmadoId(null)
    }
  }

  const handleOpen = async (archivo: ArchivoAdjunto) => {
    try {
      const url = await getSignedFileUrl(archivo.path_storage, archivo.bucket as "facturas" | "documentos")
      window.open(url, "_blank", "noopener,noreferrer")
    } catch (err) {
      toast.error(describirError(err, "No se ha podido abrir el archivo"))
    }
  }

  return (
    <div className="space-y-2">
      <div
        {...getRootProps()}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-border bg-muted/20 px-3 py-4 text-xs text-muted-foreground transition-colors",
          isDragActive && "border-primary bg-primary/5",
          (uploading || !delegacionCodigo) && "cursor-not-allowed opacity-60",
        )}
      >
        <input {...getInputProps()} />
        {uploading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Subiendo…</span>
          </>
        ) : (
          <>
            <Upload className="h-4 w-4" />
            <span>
              {isDragActive ? "Suelta aquí" : "Arrastra o pulsa para subir uno o varios archivos"}
            </span>
            <span className="text-[10px]">Máximo 20 MB</span>
          </>
        )}
      </div>

      {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

      {loading && archivos.length === 0 && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" /> Cargando archivos…
        </p>
      )}

      {archivos.map((a) => (
        <div
          key={a.id}
          className="flex items-center gap-2 rounded-lg border border-border/60 bg-background px-2.5 py-1.5"
        >
          {a.tipo_mime?.startsWith("image/") ? (
            <FileImage className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          ) : (
            <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-medium" title={a.nombre_original}>
              {a.nombre_original}
            </div>
            <div className="text-[10px] text-muted-foreground">
              {FileService.formatFileSize(a.tamano_bytes)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleOpen(a)}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            title="Abrir"
            aria-label={`Abrir ${a.nombre_original}`}
          >
            <Download className="h-3.5 w-3.5" aria-hidden />
          </button>
          {/* Dos toques, como en los archivos de una factura: el borrado no
              tiene deshacer y la papelera está pegada al botón de abrir. */}
          {armadoId === a.id ? (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="h-7 px-2 text-[11px]"
              disabled={deletingId === a.id}
              onClick={() => handleDelete(a)}
              onMouseLeave={() => setArmadoId(null)}
              onBlur={() => setArmadoId(null)}
            >
              {deletingId === a.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : "¿Seguro?"}
            </Button>
          ) : (
            <button
              type="button"
              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:hover:bg-rose-950/30"
              disabled={deletingId === a.id}
              onClick={() => setArmadoId(a.id)}
              title="Eliminar"
              aria-label={`Eliminar ${a.nombre_original}`}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
