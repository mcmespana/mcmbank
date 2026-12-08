"use client"

import type React from "react"
import { Sidebar } from "./sidebar"
import { Topbar } from "./topbar"
import { AvisosWidget } from "./avisos/avisos-widget"
import { useDelegationContext } from "@/contexts/delegation-context"
import { useAuth } from "@/contexts/auth-context"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { cn } from "@/lib/utils"

interface AppLayoutProps {
  children: React.ReactNode
}

export function AppLayout({ children }: AppLayoutProps) {
  const { selectedDelegation, setSelectedDelegation } = useDelegationContext()
  const { user, loading } = useAuth()
  const router = useRouter()
  const [isRedirecting, setIsRedirecting] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    // Load from localStorage on mount
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('mcmbank-sidebar-collapsed')
      return saved === 'true'
    }
    return false
  })

  // Persist sidebar state to localStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('mcmbank-sidebar-collapsed', sidebarCollapsed.toString())
    }
  }, [sidebarCollapsed])

  // El toaster de Sonner se portea al <body>, fuera de este árbol, así que la
  // anchura del menú lateral se publica como variable CSS para que pueda
  // apartarse de él (ver `--mcm-toaster-left` en globals.css).
  useEffect(() => {
    document.documentElement.style.setProperty(
      "--mcm-sidebar-width",
      sidebarCollapsed ? "4rem" : "18rem",
    )
  }, [sidebarCollapsed])

  useEffect(() => {
    if (!loading && !user && !isRedirecting) {
      // Sincroniza el flag de redirección con el estado de auth externo antes
      // de disparar la navegación; no es derivable en el render.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsRedirecting(true)
      router.push("/auth/login")
    }
  }, [user, loading, router, isRedirecting])

  // If a user appears (e.g., after sign-in finishes), clear redirecting state
  useEffect(() => {
    if (user && isRedirecting) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsRedirecting(false)
    }
  }, [user, isRedirecting])

  // Safety net: if stuck in redirecting state for a while, force a refresh/navigation
  useEffect(() => {
    if (!isRedirecting) return
    const t = setTimeout(() => {
      // Using a hard navigation ensures cookies/session are fully applied
      try {
        window.location.href = "/auth/login"
      } catch {
        // no-op
      }
    }, 500)
    return () => clearTimeout(t)
  }, [isRedirecting])

  // Show loading state while auth is loading or redirecting
  if (loading || (isRedirecting && !user)) {
    return (
      // Fondo sólido: los degradados y el halo de detrás del spinner eran
      // restos de la estética anterior (design.md §5.2 y §7).
      <div className="min-h-screen bg-background flex items-center justify-center" role="status" aria-live="polite">
        <div className="flex flex-col items-center gap-4 text-center">
          <div aria-hidden className="h-10 w-10 animate-spin rounded-full border-[3px] border-primary/20 border-t-primary" />
          <p className="text-sm font-medium text-muted-foreground">{isRedirecting ? "Redirigiendo…" : "Cargando…"}</p>
        </div>
      </div>
    )
  }

  // Don't render anything if no user (will redirect)
  if (!user) {
    return null
  }

  return (
    <div className="min-h-screen bg-background relative">
      {/* Saltar al contenido: la cabecera tiene más de dos controles y, sin
          esto, quien navega con teclado atraviesa todo el menú lateral en
          cada página (design.md §3.7). */}
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground focus:shadow-md focus:outline-none focus:ring-2 focus:ring-ring"
      >
        Saltar al contenido
      </a>

      {/* Desktop Sidebar */}
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
        showMobileTrigger={false}
      />

      {/* Main Content */}
      <div className={cn("transition-[padding] duration-200 ease-panel relative z-10", sidebarCollapsed ? "lg:pl-16" : "lg:pl-72")}>
        {/* Topbar */}
        <Topbar selectedDelegation={selectedDelegation} onDelegationChange={(id) => setSelectedDelegation(id)} />

        {/* Page Content */}
        <main id="contenido" tabIndex={-1} className="flex-1 p-3 sm:p-4 md:p-6 lg:p-8 focus:outline-none">
          {children}
        </main>
      </div>

      {/* Avisos y tareas: botón flotante disponible en toda la app */}
      <AvisosWidget />
    </div>
  )
}
