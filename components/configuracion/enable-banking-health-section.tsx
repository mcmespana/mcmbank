"use client"

import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ChevronRight, CheckCircle2, XCircle, Loader2, Wifi } from "lucide-react"
import { cn } from "@/lib/utils"
import { describirError } from "@/lib/utils/describir-error"

type HealthResult = {
  appIdConfigured: boolean
  privateKeyConfigured: boolean
  redirectUrlConfigured: boolean
  cronSecretConfigured: boolean
  jwtSigning: "ok" | "failed"
  jwtError?: string
  privateKeyFingerprint?: string
}

const FIELD_LABELS: Record<keyof HealthResult, string> = {
  appIdConfigured: "ENABLE_BANKING_APP_ID configurado",
  privateKeyConfigured: "ENABLE_BANKING_PRIVATE_KEY configurado",
  redirectUrlConfigured: "ENABLE_BANKING_REDIRECT_URL configurado",
  cronSecretConfigured: "CRON_SECRET configurado",
  jwtSigning: "Firma de JWT (clave privada válida)",
  jwtError: "Detalle del error",
  privateKeyFingerprint: "Fingerprint de la clave privada",
}

/**
 * Diagnóstico de configuración de Enable Banking (docs/ENABLE_BANKING.md).
 * Solo booleanos y un fingerprint — nunca secretos reales.
 */
export function EnableBankingHealthSection() {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<HealthResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const runCheck = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch("/api/bank-sync/health")
      // Un 502/504 trae HTML, no JSON: sin esto el error era un "Unexpected token <".
      const body = await res.json().catch(() => null)
      if (!res.ok || !body) {
        setError(`No se ha podido comprobar la configuración: ${body?.error || `HTTP ${res.status}`}`)
        return
      }
      setResult(body as HealthResult)
    } catch (err) {
      setError(describirError(err, "No se ha podido comprobar la configuración"))
    } finally {
      setLoading(false)
    }
  }

  const handleToggle = () => {
    const next = !open
    setOpen(next)
    if (next && !result) {
      runCheck()
    }
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={open}
          className="-m-1 flex w-[calc(100%+0.5rem)] items-center justify-between rounded-md p-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CardTitle className="flex items-center gap-2 text-base">
            <Wifi className="h-4 w-4" aria-hidden />
            Diagnóstico Enable Banking
          </CardTitle>
          {/* Un solo chevron que gira, en vez de cambiar de icono de golpe. */}
          <ChevronRight
            aria-hidden
            className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-panel", open && "rotate-90")}
          />
        </button>
      </CardHeader>
      {open && (
        <CardContent className="space-y-3">
          {loading && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Comprobando configuración…
            </p>
          )}
          {error && <p role="alert" className="select-text text-sm text-destructive">{error}</p>}
          {result && !loading && (
            <div className="space-y-1.5 text-sm">
              {(Object.keys(FIELD_LABELS) as (keyof HealthResult)[]).map((key) => {
                const value = result[key]
                if (value === undefined) return null
                const isBooleanField = typeof value === "boolean"
                const ok = isBooleanField ? value : value === "ok"
                return (
                  <div key={key} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                    {isBooleanField || key === "jwtSigning" ? (
                      ok ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[oklch(var(--ok))]" aria-label="Correcto" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 shrink-0 text-destructive" aria-label="Falla" />
                      )
                    ) : null}
                    <span className="text-muted-foreground">{FIELD_LABELS[key]}:</span>
                    <span className="min-w-0 font-mono text-xs [overflow-wrap:anywhere]">{String(value)}</span>
                  </div>
                )
              })}
            </div>
          )}
          <Button type="button" variant="outline" size="sm" onClick={runCheck} disabled={loading} aria-busy={loading}>
            Volver a comprobar
          </Button>
        </CardContent>
      )}
    </Card>
  )
}
