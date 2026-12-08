"use client"

import { useMemo, useState } from "react"
import { Lightbulb, EyeOff, Eye, RefreshCw, Bug } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/ui/page-header"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { ProposalsBoard } from "./proposals-board"
import { CreateProposalDialog } from "./create-proposal-dialog"
import { useImprovementProposals } from "@/hooks/use-improvement-proposals"
import useIsAdmin from "@/hooks/use-is-admin"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { describirError } from "@/lib/utils/describir-error"
import type {
  ImprovementProposalStatus,
  ImprovementProposalType,
} from "@/lib/types/improvement-proposals"

export function ImprovementProposalsPanel() {
  const {
    proposals,
    loading,
    refreshing,
    error,
    createProposal,
    updateProposalStatus,
    toggleVote,
    votingId,
    registerComment,
    refetch,
    statusLabels,
  } = useImprovementProposals()
  const isAdmin = useIsAdmin()

  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogType, setDialogType] = useState<ImprovementProposalType>("idea")
  const [showCompleted, setShowCompleted] = useState(false)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [manualRefresh, setManualRefresh] = useState(false)
  const ideaProposals = useMemo(
    () => proposals.filter((proposal) => proposal.tipo === "idea"),
    [proposals],
  )
  const errorProposals = useMemo(
    () => proposals.filter((proposal) => proposal.tipo === "error"),
    [proposals],
  )

  const handleCreateProposal = async ({
    title,
    description,
    type,
  }: {
    title: string
    description: string
    type: ImprovementProposalType
  }) => {
    try {
      await createProposal({ title, description, type })
      toast.success(type === "idea" ? "Idea publicada. Gracias por compartirla" : "Error reportado. Gracias por avisar")
    } catch (err) {
      toast.error(
        describirError(err, type === "idea" ? "No se ha podido guardar la idea" : "No se ha podido guardar el error"),
      )
      throw err
    }
  }

  const handleStatusChange = async (proposalId: string, status: ImprovementProposalStatus) => {
    try {
      setUpdatingId(proposalId)
      await updateProposalStatus(proposalId, status)
      toast.success(`Estado cambiado a ${statusLabels[status]}`)
    } catch (err) {
      toast.error(describirError(err, "No se ha podido cambiar el estado"))
      throw err
    } finally {
      setUpdatingId(null)
    }
  }

  const handleRefresh = async () => {
    try {
      setManualRefresh(true)
      await refetch()
    } catch (err) {
      toast.error(describirError(err, "No se ha podido actualizar la lista"))
    } finally {
      setManualRefresh(false)
    }
  }

  const showCelebratedToggle = ideaProposals.some((proposal) => proposal.estado === "hechisimo")

  const handleOpenDialog = (type: ImprovementProposalType) => {
    setDialogType(type)
    setDialogOpen(true)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Propuestas"
        description={
          <span className="tabular-nums">
            {ideaProposals.length} {ideaProposals.length === 1 ? "idea" : "ideas"} · {errorProposals.length}{" "}
            {errorProposals.length === 1 ? "error" : "errores"}
          </span>
        }
        actions={
          <>
            <Button type="button" onClick={() => handleOpenDialog("idea")}>
              <Lightbulb className="h-4 w-4" />
              Compartir idea
            </Button>
            <Button type="button" variant="outline" onClick={() => handleOpenDialog("error")}>
              <Bug className="h-4 w-4" />
              Reportar error
            </Button>
            {showCelebratedToggle && (
              <Button
                type="button"
                variant="ghost"
                aria-pressed={showCompleted}
                onClick={() => setShowCompleted((prev) => !prev)}
              >
                {showCompleted ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                {showCompleted ? "Ocultar hechísimos" : "Ver hechísimos"}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleRefresh}
              disabled={manualRefresh || loading}
              aria-busy={manualRefresh}
              aria-label="Actualizar la lista"
              title="Actualizar la lista"
            >
              <RefreshCw className={cn("h-4 w-4", manualRefresh && "animate-spin motion-reduce:animate-none")} />
            </Button>
          </>
        }
      />

      {error && (
        <Alert variant="destructive">
          <AlertTitle>No se han podido cargar las propuestas</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Errores primero */}
      <section className="space-y-3" aria-labelledby="propuestas-errores">
        <h2 id="propuestas-errores" className="flex items-center gap-2 text-lg font-semibold">
          <Bug className="h-5 w-5 text-destructive" aria-hidden />
          Errores reportados
        </h2>

        <ProposalsBoard
          type="error"
          proposals={errorProposals}
          loading={loading}
          refreshing={refreshing || manualRefresh}
          isAdmin={isAdmin}
          updatingId={updatingId}
          onStatusChange={isAdmin ? handleStatusChange : undefined}
          onToggleVote={toggleVote}
          votingId={votingId}
          onCommentAdded={registerComment}
        />
      </section>

      {/* Ideas después */}
      <section className="space-y-3" aria-labelledby="propuestas-ideas">
        <h2 id="propuestas-ideas" className="flex items-center gap-2 text-lg font-semibold">
          <Lightbulb className="h-5 w-5 text-primary" aria-hidden />
          Ideas de mejora
        </h2>

        <ProposalsBoard
          type="idea"
          proposals={ideaProposals}
          loading={loading}
          refreshing={refreshing || manualRefresh}
          showCompleted={showCompleted}
          isAdmin={isAdmin}
          updatingId={updatingId}
          onStatusChange={isAdmin ? handleStatusChange : undefined}
          onToggleVote={toggleVote}
          votingId={votingId}
          onCommentAdded={registerComment}
        />
      </section>

      <CreateProposalDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        type={dialogType}
        onTypeChange={setDialogType}
        onSubmit={handleCreateProposal}
      />
    </div>
  )
}
