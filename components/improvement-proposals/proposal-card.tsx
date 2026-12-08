"use client"

import { useMemo, useState } from "react"
import { StatusPill } from "@/components/ui/status-pill"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import {
  type ImprovementProposalStatus,
  IMPROVEMENT_PROPOSAL_STATUS_LABELS,
  type ImprovementProposalWithAuthor,
  IMPROVEMENT_PROPOSAL_STATUS_FLOW,
} from "@/lib/types/improvement-proposals"
import type { ImprovementProposalStatusVisualConfig } from "./status-config"
import { MessageCircle, ThumbsUp } from "lucide-react"
import { ProposalCommentsDialog } from "./proposal-comments-dialog"
import { formatRelativeDate } from "./utils"

interface ProposalCardProps {
  proposal: ImprovementProposalWithAuthor
  statusConfig: ImprovementProposalStatusVisualConfig
  onStatusChange?: (status: ImprovementProposalStatus) => void
  onToggleVote?: (proposalId: string) => Promise<void>
  onCommentAdded?: (proposalId: string) => void
  isAdmin?: boolean
  disabled?: boolean
  voting?: boolean
  /** Oculta el badge de estado (cuando la card ya está bajo una cabecera de grupo) */
  hideStatusBadge?: boolean
}

export function ProposalCard({
  proposal,
  statusConfig,
  onStatusChange,
  onToggleVote,
  onCommentAdded,
  isAdmin = false,
  disabled = false,
  voting = false,
  hideStatusBadge = false,
}: ProposalCardProps) {
  const createdAgo = useMemo(() => formatRelativeDate(proposal.creado_en), [proposal.creado_en])
  const statusOptions = useMemo(
    () => IMPROVEMENT_PROPOSAL_STATUS_FLOW[proposal.tipo],
    [proposal.tipo],
  )
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const isIdea = proposal.tipo === "idea"
  const isLongText = !!proposal.descripcion && proposal.descripcion.length > 160

  const voteTitle = isIdea
    ? proposal.userHasVoted
      ? "La apoyas. Pulsa para retirar tu apoyo"
      : "Apoyar idea"
    : proposal.userHasVoted
      ? "Te pasa también. Pulsa para retirarlo"
      : "También me pasa"
  const votos = proposal.votesCount
  const comentarios = proposal.commentsCount

  return (
    <div className="rounded-lg border bg-card px-4 py-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="min-w-0 break-words text-sm font-semibold leading-tight text-foreground">{proposal.titulo}</h3>
            {!hideStatusBadge && (
              <StatusPill label={statusConfig.label} icon={statusConfig.icon} className={statusConfig.badgeClassName} />
            )}
          </div>

          {proposal.descripcion && (
            <p
              className={cn(
                "whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground",
                !expanded && isLongText && "line-clamp-2",
              )}
            >
              {proposal.descripcion}
            </p>
          )}
          {isLongText && (
            <button
              type="button"
              onClick={() => setExpanded(!expanded)}
              aria-expanded={expanded}
              className="rounded-sm text-xs font-medium text-primary hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {expanded ? "Ver menos" : "Ver más"}
            </button>
          )}

          <p className="text-xs text-muted-foreground">
            {proposal.authorName}
            {createdAgo && <> · {createdAgo}</>}
          </p>
        </div>

        <div className="flex flex-shrink-0 flex-col items-end gap-2">
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant={proposal.userHasVoted ? "default" : "outline"}
              size="sm"
              disabled={disabled || voting || !onToggleVote}
              onClick={() => void onToggleVote?.(proposal.id)}
              aria-pressed={proposal.userHasVoted}
              aria-label={`${voteTitle}: ${proposal.titulo} (${votos} ${votos === 1 ? "apoyo" : "apoyos"})`}
              title={voteTitle}
              className="gap-1 tabular-nums"
            >
              <ThumbsUp className="h-3.5 w-3.5" aria-hidden />
              {votos}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCommentsOpen(true)}
              aria-label={`Comentarios de ${proposal.titulo} (${comentarios})`}
              title="Comentarios"
              className="gap-1 tabular-nums text-muted-foreground"
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden />
              {comentarios}
            </Button>
          </div>

          {isAdmin && onStatusChange && (
            <Select
              value={proposal.estado}
              onValueChange={(value) => onStatusChange(value as ImprovementProposalStatus)}
              disabled={disabled}
            >
              <SelectTrigger className="h-8 w-[150px] text-xs md:h-7" aria-label={`Estado de ${proposal.titulo}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {statusOptions.map((status) => (
                  <SelectItem key={status} value={status} className="text-sm">
                    {IMPROVEMENT_PROPOSAL_STATUS_LABELS[status]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      <ProposalCommentsDialog
        open={commentsOpen}
        onOpenChange={setCommentsOpen}
        proposal={proposal}
        onCommentAdded={() => onCommentAdded?.(proposal.id)}
      />
    </div>
  )
}
