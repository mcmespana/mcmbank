"use client"

import { useEffect, useState, type FormEvent } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { Lightbulb, Bug } from "lucide-react"
import { cn } from "@/lib/utils"
import { describirError } from "@/lib/utils/describir-error"
import type { ImprovementProposalType } from "@/lib/types/improvement-proposals"

interface CreateProposalDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  type: ImprovementProposalType
  onTypeChange?: (type: ImprovementProposalType) => void
  onSubmit: (values: {
    title: string
    description: string
    type: ImprovementProposalType
  }) => Promise<void>
}

const TYPE_COPY: Record<
  ImprovementProposalType,
  {
    title: string
    description: string
    titlePlaceholder: string
    descriptionPlaceholder: string
    submitLabel: string
    submittingLabel: string
    helperText: string
  }
> = {
  idea: {
    title: "Compartir una idea",
    description: "Qué cambiarías y qué te ahorraría.",
    titlePlaceholder: "Cambiar este filtro, añadir un botón para…",
    descriptionPlaceholder: "Cuéntala con algo más de detalle",
    submitLabel: "Publicar idea",
    submittingLabel: "Publicando…",
    helperText: "",
  },
  error: {
    title: "Reportar un error",
    description: "Qué pasa, cómo llegar a ello y qué esperabas.",
    titlePlaceholder: "Error al descargar el extracto…",
    descriptionPlaceholder: "Qué sucede, cómo reproducirlo y qué esperabas que pasara",
    submitLabel: "Reportar error",
    submittingLabel: "Enviando…",
    helperText: "Si hay un mensaje de error, cópialo tal cual.",
  },
}

export function CreateProposalDialog({
  open,
  onOpenChange,
  onSubmit,
  type,
  onTypeChange,
}: CreateProposalDialogProps) {
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [selectedType, setSelectedType] = useState<ImprovementProposalType>(type)

  useEffect(() => {
    if (!open) {
      setFormError(null)
      setSubmitting(false)
    }
  }, [open])

  useEffect(() => {
    setSelectedType(type)
  }, [type])

  const copy = TYPE_COPY[selectedType]

  const handleTypeSelection = (value: ImprovementProposalType) => {
    setSelectedType(value)
    onTypeChange?.(value)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)

    try {
      setSubmitting(true)
      await onSubmit({ title, description, type: selectedType })
      setTitle("")
      setDescription("")
      onOpenChange(false)
    } catch (error) {
      setFormError(describirError(error, "No se ha podido guardar"))
    } finally {
      setSubmitting(false)
    }
  }

  const disableSubmit = submitting || !title.trim() || !description.trim()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl gap-0 overflow-hidden p-0">
        <DialogHeader className="space-y-1.5 border-b p-6 pb-4 text-left">
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5 bg-background p-6">
          <div role="group" aria-label="Qué quieres enviar" className="inline-flex gap-1 rounded-lg bg-muted p-1">
            {(
              [
                { value: "idea", label: "Idea", icon: Lightbulb },
                { value: "error", label: "Error", icon: Bug },
              ] as const
            ).map((opcion) => (
              <button
                key={opcion.value}
                type="button"
                aria-pressed={selectedType === opcion.value}
                onClick={() => handleTypeSelection(opcion.value)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-sm px-3 py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selectedType === opcion.value
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <opcion.icon className="h-4 w-4" aria-hidden />
                {opcion.label}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <label htmlFor="proposal-title" className="text-sm font-medium text-foreground">
              Título
            </label>
            <Input
              id="proposal-title"
              placeholder={copy.titlePlaceholder}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="proposal-description" className="text-sm font-medium text-foreground">
              Detalles
            </label>
            <Textarea
              id="proposal-description"
              placeholder={copy.descriptionPlaceholder}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={5}
            />
          </div>

          {formError && (
            <Alert variant="destructive">
              <AlertTitle>No se ha podido enviar</AlertTitle>
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            {copy.helperText && <p className="text-sm text-muted-foreground">{copy.helperText}</p>}
            <Button type="submit" disabled={disableSubmit} aria-busy={submitting} className="sm:ml-auto">
              {submitting && <LoadingSpinner size="sm" />}
              {submitting ? copy.submittingLabel : copy.submitLabel}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
