"use client"

import { useEffect, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { supabase } from "@/lib/supabase/client"
import { toast } from "sonner"
import { describirError } from "@/lib/utils/describir-error"
import { FileSpreadsheet, Loader2 } from "lucide-react"

const DEFAULT_TEMPLATE_ID = "1GfIWcOiJEj90Y7r_6CK8qmMrcq1lPyDi5kG0sjSWDnA"

/** Extrae el ID de una hoja de un enlace de Google Sheets, o devuelve el texto tal cual. */
function parseSheetId(input: string): string {
  const match = input.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/)
  return match ? match[1] : input.trim()
}

export function PlantillaMemoriaSection() {
  const [orgId, setOrgId] = useState<string | null>(null)
  const [value, setValue] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)

  useEffect(() => {
    let mounted = true
    const load = async () => {
      const { data, error } = await (supabase as any)
        .from("organizacion")
        .select("id, plantilla_memoria_sheet_id")
        .limit(1)
        .maybeSingle()
      if (!mounted) return
      if (error) {
        console.error("Error cargando organización:", error)
        // Sin esto el campo salía vacío y "Guardar" no hacía nada (no hay
        // orgId): parecía que no había plantilla y que el botón estaba roto.
        setErrorCarga(describirError(error, "No se ha podido leer la plantilla actual"))
      } else if (data) {
        setOrgId(data.id)
        setValue(data.plantilla_memoria_sheet_id ?? "")
      }
      setLoading(false)
    }
    load()
    return () => {
      mounted = false
    }
  }, [])

  const handleSave = async () => {
    if (!orgId) return
    setSaving(true)
    try {
      const sheetId = value.trim() ? parseSheetId(value) : null
      const { error } = await (supabase as any)
        .from("organizacion")
        .update({ plantilla_memoria_sheet_id: sheetId })
        .eq("id", orgId)
      if (error) throw error
      setValue(sheetId ?? "")
      toast.success("Plantilla guardada")
    } catch (err) {
      console.error(err)
      toast.error(describirError(err, "No se ha podido guardar la plantilla"))
    } finally {
      setSaving(false)
    }
  }

  const effectiveId = value.trim() ? parseSheetId(value) : DEFAULT_TEMPLATE_ID

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileSpreadsheet className="h-5 w-5 text-muted-foreground" aria-hidden />
          Plantilla memoria económica
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="max-w-prose text-pretty text-sm text-muted-foreground">
          Hoja de Google Sheets que se copia al generar cada memoria económica anual. Vacío: se usa la
          plantilla por defecto.
        </p>
        <div className="space-y-1.5">
          <Label htmlFor="plantilla-memoria" className="text-xs">Enlace o ID de la plantilla</Label>
          {/* El campo está desde el principio (desactivado mientras carga):
              cambiarlo por un "Cargando…" de otra altura movía la tarjeta. */}
          <Input
            id="plantilla-memoria"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={loading ? "Cargando…" : DEFAULT_TEMPLATE_ID}
            disabled={loading}
            autoComplete="off"
            spellCheck={false}
          />
          {errorCarga && (
            <p role="alert" className="select-text text-xs text-destructive">
              {errorCarga}
            </p>
          )}
          <p className="break-all text-xs text-muted-foreground">
            ID efectivo: <span className="font-mono">{effectiveId}</span>
          </p>
        </div>
        <div className="flex justify-end">
          <Button onClick={handleSave} disabled={saving || loading || !orgId} aria-busy={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            {saving ? "Guardando…" : "Guardar plantilla"}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
