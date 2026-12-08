import type { LucideIcon } from "lucide-react"
import {
  Sparkles,
  Search,
  CalendarCheck,
  Hammer,
  Trophy,
  Bug,
  Wrench,
  ShieldCheck,
} from "lucide-react"
import type {
  ImprovementProposalStatus,
  ImprovementProposalType,
} from "@/lib/types/improvement-proposals"

export interface ImprovementProposalStatusVisualConfig {
  label: string
  description: string
  badgeClassName: string
  icon: LucideIcon
}

export const IMPROVEMENT_PROPOSAL_STATUS_CONFIG: Record<
  ImprovementProposalStatus,
  ImprovementProposalStatusVisualConfig
> = {
  nueva_idea: {
    label: "Nueva idea",
    description: "Chispazos creativos recién llegados",
    badgeClassName:
      "bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-500/20 dark:text-rose-100 dark:border-rose-500/40",
    icon: Sparkles,
  },
  en_estudio: {
    label: "En estudio",
    description: "Analizando viabilidad y alcance",
    badgeClassName:
      "bg-indigo-100 text-indigo-700 border-indigo-200 dark:bg-indigo-500/20 dark:text-indigo-100 dark:border-indigo-500/40",
    icon: Search,
  },
  lo_haremos: {
    label: "Lo haremos",
    description: "Priorizadas y listas para planificarse",
    badgeClassName:
      "bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-500/20 dark:text-amber-100 dark:border-amber-500/40",
    icon: CalendarCheck,
  },
  en_desarrollo: {
    label: "En desarrollo",
    description: "El equipo está construyendo la mejora",
    badgeClassName:
      "bg-teal-100 text-teal-700 border-teal-200 dark:bg-teal-500/20 dark:text-teal-100 dark:border-teal-500/40",
    icon: Hammer,
  },
  hechisimo: {
    label: "Hechísimo",
    description: "Ya están en la app",
    badgeClassName:
      "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-100 dark:border-emerald-500/40",
    icon: Trophy,
  },
  error_detectado: {
    label: "Error detectado",
    description: "Lo tenemos localizado y necesitamos más detalles",
    badgeClassName:
      "bg-red-100 text-red-700 border-red-200 dark:bg-red-500/20 dark:text-red-100 dark:border-red-500/40",
    icon: Bug,
  },
  resolviendo: {
    label: "Resolviendo",
    description: "Estamos trabajando para arreglarlo",
    badgeClassName:
      "bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-500/20 dark:text-amber-100 dark:border-amber-500/40",
    icon: Wrench,
  },
  resuelto: {
    label: "Resuelto",
    description: "Arreglado y verificado",
    badgeClassName:
      "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-100 dark:border-emerald-500/40",
    icon: ShieldCheck,
  },
}

export const IMPROVEMENT_PROPOSAL_BOARD_COPY: Record<
  ImprovementProposalType,
  {
    loading: string
    emptyTitle: string
    emptyDescription: string
  }
> = {
  idea: {
    loading: "Cargando ideas…",
    emptyTitle: "Aún no hay ideas",
    emptyDescription: "Si algo te haría ir más rápido, compártelo con «Compartir idea».",
  },
  error: {
    loading: "Cargando errores…",
    emptyTitle: "Sin errores registrados",
    emptyDescription: "Si algo falla, avisa con «Reportar error».",
  },
}
