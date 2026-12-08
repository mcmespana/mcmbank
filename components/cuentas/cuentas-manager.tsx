"use client"

import { useState, useEffect, useMemo, useCallback } from "react"
import { Plus, Search, Building2, PiggyBank, Copy, Info, Edit, Trash2, Check, User, Link2, RefreshCw, Unlink, Power, PowerOff, AlertTriangle } from "lucide-react"
import { BankAvatar } from "@/components/bank-avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { EmptyState } from "@/components/ui/empty-state"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { CuentaEditForm } from "./cuenta-edit-form"
import { DeleteAccountDialog } from "./delete-account-dialog"
import { CuentaSyncDialog } from "./cuenta-sync-dialog"
import { CuentaConnectDialog } from "./cuenta-connect-dialog"
import { CuentaConfirmDialog } from "./cuenta-confirm-dialog"
import { CuentaAccountPickerDialog } from "./cuenta-account-picker-dialog"
import { RelatedMovementsSheet } from "@/components/transactions/related-movements-sheet"
import type { Cuenta } from "@/lib/types/database"
import { useCuentas } from "@/hooks/use-cuentas"
import { useDelegationContext } from "@/contexts/delegation-context"
import { supabase } from "@/lib/supabase/client"
import { DatabaseService } from "@/lib/services/database"
import { formatCurrency } from "@/lib/utils/format"
import { formatearIban } from "@/lib/utils/iban"
import { getConsentStatus, textoConsentimiento } from "@/lib/utils/consent-status"
import { toast } from "sonner"

export function CuentasManager() {
  const { selectedDelegation } = useDelegationContext()
  const {
    cuentas: cuentasWithDelegacion,
    loading,
    error,
    forceRefresh,
    addCuenta,
    updateCuenta,
    removeCuenta,
  } = useCuentas(selectedDelegation, { includeInactive: true })
  const cuentas = useMemo(
    () => cuentasWithDelegacion.map((item) => {
      const { delegacion, ...cuenta } = item
      return cuenta
    }),
    [cuentasWithDelegacion],
  )
  const [searchTerm, setSearchTerm] = useState("")
  const [searchOpen, setSearchOpen] = useState(false)
  const [isCreateSheetOpen, setIsCreateSheetOpen] = useState(false)
  const [editingCuenta, setEditingCuenta] = useState<Cuenta | null>(null)
  const [deletingCuenta, setDeletingCuenta] = useState<Cuenta | null>(null)
  const [copiedIban, setCopiedIban] = useState<string | null>(null)
  const [balances, setBalances] = useState<Record<string, number>>({})
  const [operationStates, setOperationStates] = useState<Record<string, 'creating' | 'updating' | 'deleting'>>({})
  const [viewingAccount, setViewingAccount] = useState<Cuenta | null>(null)
  const [connectingCuenta, setConnectingCuenta] = useState<Cuenta | null>(null)
  const [syncingCuenta, setSyncingCuenta] = useState<Cuenta | null>(null)
  const [disconnectingCuenta, setDisconnectingCuenta] = useState<Cuenta | null>(null)
  const [deactivatingCuenta, setDeactivatingCuenta] = useState<Cuenta | null>(null)
  const [accountPicker, setAccountPicker] = useState<{ bancoConexionId: string; cuentaId: string } | null>(null)

  // Función para actualizar el estado de una operación
  const setOperationState = useCallback((cuentaId: string, state: 'creating' | 'updating' | 'deleting' | null) => {
    setOperationStates(prev => {
      if (state === null) {
        const newStates = { ...prev }
        delete newStates[cuentaId]
        return newStates
      }
      return { ...prev, [cuentaId]: state }
    })
  }, [])

  // Función para limpiar automáticamente el estado de una operación
  const clearOperationStateAfterDelay = useCallback((cuentaId: string, delay: number = 1500) => {
    setTimeout(() => {
      setOperationState(cuentaId, null)
    }, delay)
  }, [setOperationState])

  // Los saldos se agregan en Postgres (RPC get_saldos_por_cuenta). Antes se
  // hacía una query por cuenta sumando en cliente, lo que además truncaba la
  // suma al superar el límite de filas de PostgREST.
  useEffect(() => {
    if (!selectedDelegation || !cuentas.length) {
      setBalances({})
      return
    }

    let cancelled = false

    DatabaseService.getSaldosPorCuenta(selectedDelegation)
      .then((saldos) => {
        if (!cancelled) setBalances(saldos)
      })
      .catch((err) => {
        if (cancelled) return
        console.error("Error fetching balances:", err)
        setBalances({})
        toast.error("No se han podido calcular los saldos de las cuentas")
      })

    return () => {
      cancelled = true
    }
    // `cuentas` (memoizado) cambia de identidad tras cada forceRefresh, así que
    // los saldos se recalculan al crear/borrar cuentas o movimientos.
  }, [selectedDelegation, cuentas])

  // Limpiar estados de operación cuando cambie la delegación
  useEffect(() => {
    setOperationStates({})
  }, [selectedDelegation])

  // Limpiar estados de operación al desmontar el componente
  useEffect(() => {
    return () => {
      setOperationStates({})
    }
  }, [])

  // Mostrar feedback de callback de Enable Banking
  useEffect(() => {
    if (typeof window === "undefined") return
    const params = new URLSearchParams(window.location.search)
    const ok = params.get("bank_sync_ok")
    const err = params.get("bank_sync_error")
    if (ok) {
      toast.success("Cuenta conectada con el banco correctamente")
      forceRefresh()
      const url = new URL(window.location.href)
      url.search = ""
      window.history.replaceState({}, "", url.toString())
    } else if (err === "multiple_accounts") {
      const bancoConexionId = params.get("banco_conexion_id")
      const cuentaId = params.get("cuenta_id")
      const message = params.get("bank_sync_message")
      if (bancoConexionId && cuentaId) {
        setAccountPicker({ bancoConexionId, cuentaId })
      }
      if (message) toast.warning(message)
      const url = new URL(window.location.href)
      url.search = ""
      window.history.replaceState({}, "", url.toString())
    } else if (err) {
      toast.error("Error al conectar con el banco: " + err)
      const url = new URL(window.location.href)
      url.search = ""
      window.history.replaceState({}, "", url.toString())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleDisconnect = (cuenta: Cuenta) => {
    setDisconnectingCuenta(cuenta)
  }

  const confirmDisconnect = async () => {
    if (!disconnectingCuenta) return
    const cuenta = disconnectingCuenta
    try {
      const res = await fetch("/api/bank-sync/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cuenta_id: cuenta.id, revoke_consent: true }),
      })
      const body = await res.json()
      if (!res.ok) {
        toast.error("Error al desconectar: " + (body.error || body.detalle || res.status))
        return
      }
      toast.success("Cuenta desconectada")
      if (body.revocation_error) {
        toast.warning("El consentimiento puede no haberse revocado en el banco: " + body.revocation_error)
      }
      forceRefresh()
    } catch (e) {
      toast.error("Error al desconectar: " + (e instanceof Error ? e.message : String(e)))
    }
  }

  // Renovar un consentimiento caducado/por caducar es, por debajo, desconectar
  // y volver a conectar (PSD2 no tiene "extender", solo re-autorizar desde
  // cero). Aquí saltamos la confirmación de "Desconectar" porque el usuario
  // ya está pulsando un botón que dice explícitamente "Renovar": pedirle que
  // confirme un desconectar intermedio solo añade un paso que no entiende.
  const handleRenew = async (cuenta: Cuenta) => {
    setOperationState(cuenta.id, 'updating')
    try {
      const res = await fetch("/api/bank-sync/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cuenta_id: cuenta.id, revoke_consent: true }),
      })
      const body = await res.json()
      if (!res.ok) {
        toast.error("Error al preparar la renovación: " + (body.error || body.detalle || res.status))
        return
      }
      await forceRefresh()
      setConnectingCuenta(cuenta)
    } catch (e) {
      toast.error("Error al preparar la renovación: " + (e instanceof Error ? e.message : String(e)))
    } finally {
      setOperationState(cuenta.id, null)
    }
  }

  const applyToggleActiva = async (cuenta: Cuenta, activar: boolean) => {
    try {
      const { error } = await (supabase as any)
        .from("cuenta")
        .update({ activa: activar })
        .eq("id", cuenta.id)
      if (error) {
        toast.error("Error al actualizar la cuenta: " + error.message)
        return
      }
      toast.success(activar ? "Cuenta reactivada" : "Cuenta desactivada")
      forceRefresh()
    } catch (e) {
      toast.error("Error: " + (e instanceof Error ? e.message : String(e)))
    }
  }

  const handleToggleActiva = (cuenta: Cuenta) => {
    const activar = (cuenta as any).activa === false
    if (!activar) {
      // Desactivar requiere confirmación explícita; reactivar no.
      setDeactivatingCuenta(cuenta)
      return
    }
    applyToggleActiva(cuenta, true)
  }

  const confirmDeactivate = async () => {
    if (!deactivatingCuenta) return
    await applyToggleActiva(deactivatingCuenta, false)
  }

  const handleCreateCuenta = async (cuentaData: Partial<Cuenta>) => {
    if (!selectedDelegation) return


    try {
      const { data, error } = await (supabase as any).from("cuenta").insert({
        delegacion_id: selectedDelegation,
        nombre: cuentaData.nombre || "",
        tipo: cuentaData.tipo,
        origen: cuentaData.origen,
        banco_nombre: cuentaData.banco_nombre || null,
        iban: cuentaData.iban || null,
        color: cuentaData.color || "#4ECDC4",
        personas_autorizadas: cuentaData.personas_autorizadas || null,
        descripcion: cuentaData.descripcion || null,
      }).select()

      if (error) {
        console.error("handleCreateCuenta: Error creating account", error)
        throw error
      }

      // Aplicar actualización optimista inmediatamente
      if (data && data[0]) {
        const newCuenta = {
          ...data[0],
          delegacion: {
            id: selectedDelegation,
            organizacion_id: "", // Se llenará con el refresh
            codigo: null,
            nombre: "", // Se llenará con el refresh
            creado_en: new Date().toISOString()
          }
        }
        addCuenta(newCuenta)

        // Marcar como en proceso de creación
        setOperationState(newCuenta.id, 'creating')

        // Limpiar el estado después de 1.5 segundos
        clearOperationStateAfterDelay(newCuenta.id, 1500)
      }

      setIsCreateSheetOpen(false)
    } catch (error) {
      console.error("handleCreateCuenta: Error in try-catch", error)
      throw error
    }
  }

  const handleUpdateCuenta = async (cuentaData: Partial<Cuenta>) => {
    if (!editingCuenta) return


    // Marcar como en proceso de actualización
    setOperationState(editingCuenta.id, 'updating')

    // Aplicar actualización optimista inmediatamente
    updateCuenta(editingCuenta.id, cuentaData)

    try {
      const { error } = await (supabase as any)
        .from("cuenta")
        .update(cuentaData)
        .eq("id", editingCuenta.id)

      if (error) {
        console.error("handleUpdateCuenta: Error updating account", error)
        // Revertir actualización optimista en caso de error
        await forceRefresh()
        throw error
      }

      // Limpiar estado inmediatamente después de éxito
      setOperationState(editingCuenta.id, null)
      setEditingCuenta(null)
    } catch (error) {
      console.error("handleUpdateCuenta: Error in try-catch", error)
      // Limpiar estado en caso de error
      setOperationState(editingCuenta.id, null)
      throw error
    }
  }

  const handleDeleteCuenta = async (cuentaId: string, opts: { migrateToCuentaId?: string } = {}) => {

    // Marcar como en proceso de eliminación
    setOperationState(cuentaId, 'deleting')

    try {
      // 1. Si se pide migrar, reasignar primero los movimientos a la cuenta destino.
      //    Los movimientos manuales tienen external_id NULL, así que no colisionan con
      //    el índice único (cuenta_id, external_id). Si la cuenta destino tuviera el
      //    mismo movimiento bancario, el UPDATE fallaría y avisamos sin borrar nada.
      if (opts.migrateToCuentaId) {
        const { error: migrateError } = await (supabase as any)
          .from("movimiento")
          .update({ cuenta_id: opts.migrateToCuentaId })
          .eq("cuenta_id", cuentaId)

        if (migrateError) {
          console.error("handleDeleteCuenta: Error migrating movements", migrateError)
          setOperationState(cuentaId, null)
          toast.error("No se pudieron migrar los movimientos", {
            description:
              "Puede que la cuenta destino ya tenga algún movimiento idéntico. No se ha eliminado nada.",
          })
          return
        }
      }

      // 2. Eliminación optimista de la cuenta en la UI.
      removeCuenta(cuentaId)

      const { error } = await (supabase as any).from("cuenta").delete().eq("id", cuentaId)
      if (error) {
        console.error("handleDeleteCuenta: Error deleting account", error)
        // Revertir eliminación optimista en caso de error
        await forceRefresh()
        throw error
      }
      // No necesitamos limpiar el estado aquí porque la cuenta ya no existe
      setDeletingCuenta(null)
      if (opts.migrateToCuentaId) {
        await forceRefresh() // refrescar saldos de la cuenta destino
        toast.success("Movimientos migrados y cuenta eliminada")
      }
    } catch (error) {
      console.error("handleDeleteCuenta: Error in try-catch", error)
      // Limpiar estado en caso de error
      setOperationState(cuentaId, null)
      throw error
    }
  }

  const getConnectionStatus = (cuenta: Cuenta) => {
    if (cuenta.tipo === "caja") return null
    if (cuenta.origen === "conectada") return "connected"
    return "disconnected"
  }

  const getConnectionBadgeColor = (status: string | null) => {
    if (!status) return "bg-gray-200"
    switch (status) {
      case "connected":
        return "bg-emerald-500"
      case "disconnected":
        return "bg-slate-300 dark:bg-slate-500"
      default:
        return "bg-gray-200"
    }
  }

  const getBankColor = (cuenta: Cuenta) => {
    // Usar el color de la base de datos o un color por defecto
    return cuenta.color || "#4ECDC4"
  }

  const copyToClipboard = async (text: string) => {
    try {
      // Verificar si navigator.clipboard está disponible
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text)
      } else {
        // Fallback para navegadores que no soportan la API moderna
        const textArea = document.createElement('textarea')
        textArea.value = text
        textArea.style.position = 'fixed'
        textArea.style.left = '-999999px'
        textArea.style.top = '-999999px'
        document.body.appendChild(textArea)
        textArea.focus()
        textArea.select()
        document.execCommand('copy')
        document.body.removeChild(textArea)
      }

      setCopiedIban(text)
      setTimeout(() => setCopiedIban(null), 2000)
    } catch (err) {
      console.error("Error copying to clipboard:", err)
      // Mostrar un mensaje al usuario o usar un fallback
      toast.error("No se ha podido copiar al portapapeles. Selecciona y copia el texto a mano.")
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <p className="text-muted-foreground">Cargando cuentas…</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-center justify-center py-12">
        <p className="text-destructive [overflow-wrap:anywhere]">No se han podido cargar las cuentas: {error}</p>
      </div>
    )
  }

  const filteredCuentas = cuentas
    .filter(
      (cuenta) =>
        cuenta.nombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
        cuenta.banco_nombre?.toLowerCase().includes(searchTerm.toLowerCase()),
    )
    .sort((a, b) => {
      // Desactivadas al final
      const aInactive = (a as any).activa === false
      const bInactive = (b as any).activa === false
      if (aInactive !== bInactive) {
        return aInactive ? 1 : -1
      }
      // Primero bancos, luego cajas
      if (a.tipo !== b.tipo) {
        return a.tipo === "banco" ? -1 : 1
      }
      // Luego por nombre de banco
      if (a.banco_nombre && b.banco_nombre) {
        return a.banco_nombre.localeCompare(b.banco_nombre)
      }
      // Finalmente por nombre de cuenta
      return a.nombre.localeCompare(b.nombre)
    })

  const bancosCount = cuentas.filter((c) => c.tipo === "banco").length

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:gap-6">
        {searchOpen ? (
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
              <Input
                type="text"
                placeholder="Buscar cuentas…"
                aria-label="Buscar cuentas"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 h-10"
                autoFocus
              />
            </div>
            <Button
              variant="outline"
              onClick={() => {
                setSearchOpen(false)
                setSearchTerm("")
              }}
            >
              Cerrar
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2 justify-end">
            <Button
              variant="outline"
              onClick={() => setSearchOpen(true)}
            >
              <Search className="h-4 w-4 mr-2" />
              Buscar
            </Button>
            <Button
              onClick={() => setIsCreateSheetOpen(true)}
              size="default"
              disabled={Object.values(operationStates).some(state => state === 'creating')}
            >
              <Plus className="h-4 w-4 mr-2" />
              Nueva cuenta
            </Button>
          </div>
        )}

        {/* Resumen. Tarjetas sobrias (borde y superficie, sin degradado ni
            sombra al pasar): no son botones y no deben parecerlo. */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          {[
            { label: "Cuentas", value: String(cuentas.length), icon: Building2 },
            {
              label: "Saldo total",
              // whitespace-nowrap + text-3xl solo desde lg: a sm (3 columnas)
              // un saldo largo como "-11.982,51 €" partía en dos líneas.
              value: formatCurrency(Object.values(balances).reduce((sum, balance) => sum + balance, 0)),
              icon: PiggyBank,
            },
            { label: "Bancos", value: String(bancosCount), icon: Building2 },
          ].map(({ label, value, icon: Icon }) => (
            <div key={label} className="flex items-center justify-between gap-3 rounded-lg border bg-card p-4">
              <div className="min-w-0">
                <div className="mb-1 text-sm font-medium text-muted-foreground">{label}</div>
                <div className="whitespace-nowrap text-2xl font-semibold tabular-nums text-foreground lg:text-3xl">
                  {value}
                </div>
              </div>
              <Icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        {filteredCuentas.length === 0 ? (
          <EmptyState
            icon={<Building2 className="h-6 w-6" aria-hidden />}
            title={searchTerm ? `Ninguna cuenta coincide con «${searchTerm}»` : "Aún no hay cuentas"}
            className="[overflow-wrap:anywhere]"
          >
            {searchTerm ? (
              <Button variant="outline" onClick={() => setSearchTerm("")}>
                Quitar búsqueda
              </Button>
            ) : (
              <Button onClick={() => setIsCreateSheetOpen(true)}>
                <Plus className="h-4 w-4 mr-2" />
                Crear cuenta
              </Button>
            )}
          </EmptyState>
        ) : (
          // grid-cols-1, no un `grid` a secas: sin columnas explícitas el track
          // implícito de CSS Grid usa min-width:auto, así que si CUALQUIER
          // tarjeta tiene contenido que no puede envolver (el IBAN, un badge),
          // el track entero —y con él, TODAS las tarjetas, incluso las de
          // nombre corto— se ensancha más allá del viewport y la página entera
          // queda con scroll horizontal en móvil. grid-cols-1 usa
          // minmax(0,1fr), que sí permite encoger.
          <div className="grid grid-cols-1 gap-4">
            {filteredCuentas.map((cuenta) => {
              const connectionStatus = getConnectionStatus(cuenta)
              const bankColor = getBankColor(cuenta)
              const balance = balances[cuenta.id] || 0
              const isCreating = operationStates[cuenta.id] === 'creating'
              const isUpdating = operationStates[cuenta.id] === 'updating'
              const isDeleting = operationStates[cuenta.id] === 'deleting'
              const isInactive = (cuenta as any).activa === false
              const isBusy = isCreating || isUpdating || isDeleting
              const consentStatus = cuenta.sync_enabled
                ? getConsentStatus(cuenta.banco_conexion?.estado, cuenta.banco_conexion?.consent_valid_until)
                : null

              return (
                <Card
                  key={cuenta.id}
                  aria-busy={isBusy || undefined}
                  // Fila ocupada (design.md §3.5): la tarjeta entera al 60 % con
                  // pulso, en vez de anillos de color y puntos que laten.
                  className={`min-w-0 border-border bg-card transition-opacity duration-200 ${isBusy ? "opacity-60 animate-pulse motion-reduce:animate-none" : ""} ${isInactive ? "opacity-50 grayscale" : ""}`}
                >
                  <CardContent className="p-4 sm:p-6">
                    <div className="flex flex-col gap-4">
                      {/* Primera fila: Icono + Info básica + Saldo */}
                      <div className="flex items-center gap-4">
                        {/* Account Icon */}
                        <div className="relative flex-shrink-0">
                          <div
                            className="h-12 w-12 sm:h-16 sm:w-16 rounded-full flex items-center justify-center overflow-hidden"
                            style={{ backgroundColor: bankColor }}
                          >
                            <BankAvatar
                              account={cuenta}
                              size="lg"
                              accountColor={bankColor}
                            />
                          </div>

                          {/* Conexión con el banco: punto fijo (sin latido ni halo)
                              y con nombre, porque el color no puede ser la única señal. */}
                          {connectionStatus && (
                            <span
                              role="img"
                              aria-label={connectionStatus === "connected" ? "Conectada al banco" : "Sin conexión con el banco"}
                              title={connectionStatus === "connected" ? "Conectada al banco" : "Sin conexión con el banco"}
                              className={`absolute -top-0.5 -right-0.5 h-3.5 w-3.5 sm:h-4 sm:w-4 rounded-full border-2 border-card ${getConnectionBadgeColor(connectionStatus)}`}
                            />
                          )}
                        </div>

                        {/* Account Details */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 mb-1">
                                {/* min-w-0: sin él, `truncate` no hace nada (como flex
                                    item, el h3 tiene min-width:auto y nunca se encoge
                                    por debajo de su contenido). Con un nombre largo
                                    desbordaba la tarjeta y la página entera quedaba con
                                    scroll horizontal en móvil. El title deja leerlo entero. */}
                                <h3
                                  className="min-w-0 text-lg sm:text-xl font-semibold text-foreground truncate leading-tight"
                                  title={cuenta.nombre}
                                >
                                  {cuenta.nombre}
                                </h3>
                                {isBusy && (
                                  <span className="flex-shrink-0 text-xs sm:text-sm text-muted-foreground">
                                    {isCreating ? "Creando…" : isUpdating ? "Guardando…" : "Eliminando…"}
                                  </span>
                                )}
                                {isInactive && (
                                  <Badge variant="outline" className="text-xs text-muted-foreground border-dashed flex-shrink-0">
                                    Desactivada
                                  </Badge>
                                )}
                                {consentStatus?.requiereAviso && (
                                  <Badge
                                    className={`text-xs flex-shrink-0 gap-1 ${consentStatus.expirado
                                      ? "bg-red-100 text-red-800 hover:bg-red-100 dark:bg-red-900 dark:text-red-100"
                                      : "bg-amber-100 text-amber-800 hover:bg-amber-100 dark:bg-amber-900 dark:text-amber-100"
                                      }`}
                                  >
                                    <AlertTriangle className="h-3 w-3" />
                                    {textoConsentimiento(consentStatus)}
                                  </Badge>
                                )}
                                {cuenta.descripcion && (
                                  <Popover>
                                    <PopoverTrigger asChild>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-5 w-5 sm:h-6 sm:w-6 p-0 text-muted-foreground hover:text-foreground flex-shrink-0"
                                        aria-label={`Descripción de ${cuenta.nombre}`}
                                      >
                                        <Info className="h-3 w-3 sm:h-4 sm:w-4" />
                                      </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-[calc(100vw-2rem)] sm:w-80 p-3">
                                      <div className="space-y-2">
                                        <h4 className="font-medium text-sm">Descripción</h4>
                                        <p className="text-sm text-muted-foreground">{cuenta.descripcion}</p>
                                      </div>
                                    </PopoverContent>
                                  </Popover>
                                )}
                              </div>
                              <p className="text-sm sm:text-base text-muted-foreground font-medium">
                                {cuenta.tipo === "banco" ? cuenta.banco_nombre : "Caja de efectivo"}
                              </p>
                            </div>

                            {/* Balance - Always visible on the right */}
                            <div className="flex-shrink-0">
                              <Popover>
                                <PopoverTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    className="h-auto p-0 hover:bg-transparent"
                                    aria-label={`Saldo de ${cuenta.nombre}: ${formatCurrency(balance)}. Cómo se calcula`}
                                  >
                                    <Badge
                                      variant="secondary"
                                      className={`text-sm sm:text-lg font-semibold tabular-nums px-2 sm:px-4 py-1 sm:py-2 cursor-pointer hover:opacity-80 transition-opacity ${balance >= 0
                                        ? "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100"
                                        : "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100"
                                        }`}
                                    >
                                      {balance >= 0 ? "+" : ""}
                                      {formatCurrency(balance).replace("€", "").trim()}
                                    </Badge>
                                  </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-[calc(100vw-2rem)] sm:w-80 p-3">
                                  <div className="space-y-2">
                                    <h4 className="font-medium text-sm">Saldo calculado</h4>
                                    <p className="text-sm text-muted-foreground">
                                      Sale de los movimientos registrados en la app. No tiene por qué coincidir con el del
                                      banco si la cuenta no está bien sincronizada.
                                    </p>
                                  </div>
                                </PopoverContent>
                              </Popover>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Segunda fila: IBAN y personas autorizadas */}
                      <div className="space-y-3">
                        {/* IBAN */}
                        {cuenta.tipo === "banco" && cuenta.iban && (
                          <div className="flex items-center gap-2 flex-wrap">
                            <code className="text-xs sm:text-sm text-muted-foreground font-mono bg-muted px-2 sm:px-3 py-1 sm:py-1.5 rounded-md border break-all inline-block">
                              {formatearIban(cuenta.iban)}
                            </code>
                            <Popover>
                              <PopoverTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => copyToClipboard(cuenta.iban!)}
                                  aria-label={copiedIban === cuenta.iban ? "IBAN copiado" : `Copiar IBAN de ${cuenta.nombre}`}
                                  className={`relative h-7 w-7 sm:h-8 sm:w-8 p-0 hover:bg-muted flex-shrink-0 transition-colors duration-200 after:absolute after:-inset-1.5 after:content-[''] ${copiedIban === cuenta.iban
                                    ? "bg-green-100 hover:bg-green-100 text-green-600 dark:bg-green-900 dark:text-green-400"
                                    : "hover:bg-muted"
                                    }`}
                                >
                                  {copiedIban === cuenta.iban ? (
                                    <Check className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                                  ) : (
                                    <Copy className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                                  )}
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent className="w-auto p-2">
                                <p className="text-sm">{copiedIban === cuenta.iban ? "Copiado" : "Copiar IBAN"}</p>
                              </PopoverContent>
                            </Popover>
                          </div>
                        )}

                        {/* Personas autorizadas y botones de acción */}
                        <div className="flex items-center justify-between gap-2">
                          {/* `min-w-0`: sin él esta columna se niega a encoger y
                              empuja los botones de la derecha fuera de la
                              tarjeta — que es lo que pasaba en una cuenta
                              conectada, donde hay dos botones más. El texto
                              largo solo aparece a partir de sm; en móvil basta
                              el número y "autorizadas". */}
                          <div className="min-w-0 flex-1">
                            {cuenta.personas_autorizadas && (
                              <Popover>
                                <PopoverTrigger asChild>
                                  <Button variant="ghost" className="h-auto max-w-full p-0 hover:bg-transparent">
                                    <div className="flex min-w-0 items-center gap-1 text-muted-foreground hover:text-foreground transition-colors">
                                      <div className="h-4 w-4 shrink-0 rounded-full bg-muted flex items-center justify-center">
                                        <span className="text-[10px] font-medium">
                                          {cuenta.personas_autorizadas.split(",").length}
                                        </span>
                                      </div>
                                      <span className="truncate text-xs">
                                        {cuenta.personas_autorizadas.split(",").length === 1 ? (
                                          <>
                                            <span className="sr-only sm:not-sr-only">persona </span>autorizada
                                          </>
                                        ) : (
                                          <>
                                            <span className="sr-only sm:not-sr-only">personas </span>autorizadas
                                          </>
                                        )}
                                      </span>
                                    </div>
                                  </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-[calc(100vw-2rem)] sm:w-80 p-3">
                                  <div className="space-y-2">
                                    <h4 className="font-medium text-sm">Personas autorizadas</h4>
                                    <div className="space-y-1">
                                      {cuenta.personas_autorizadas.split(",").map((persona, index) => (
                                        <div
                                          key={`${persona.trim()}-${index}`}
                                          className="text-sm text-muted-foreground flex items-center gap-2"
                                        >
                                          <User className="h-3 w-3 shrink-0" aria-hidden />
                                          {persona.trim()}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                </PopoverContent>
                              </Popover>
                            )}
                          </div>

                          {/* Action Buttons */}
                          <div className="flex gap-2 flex-shrink-0 flex-wrap">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setViewingAccount(cuenta)}
                              disabled={isCreating || isUpdating || isDeleting}
                              className="h-8 w-8 sm:h-9 sm:w-9 p-0 text-blue-600 hover:text-blue-700 hover:bg-blue-50 hover:border-blue-200 dark:hover:bg-blue-950 disabled:opacity-50 disabled:cursor-not-allowed"
                              title="Ver movimientos"
                              aria-label={`Ver movimientos de ${cuenta.nombre}`}
                            >
                              <Search className="h-3 w-3 sm:h-4 sm:w-4" />
                            </Button>

                            {/* Enable Banking: Conectar (si origen=conectada y aún no está sync) */}
                            {cuenta.tipo === "banco" && cuenta.origen === "conectada" && !cuenta.sync_enabled && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setConnectingCuenta(cuenta)}
                                disabled={isCreating || isUpdating || isDeleting}
                                className="h-8 w-8 sm:h-9 sm:w-9 p-0 text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 hover:border-indigo-200 dark:hover:bg-indigo-950"
                                title="Conectar con el banco"
                                aria-label={`Conectar ${cuenta.nombre} con el banco`}
                              >
                                <Link2 className="h-3 w-3 sm:h-4 sm:w-4" />
                              </Button>
                            )}

                            {/* Enable Banking: Renovar (consentimiento caducado o a punto de caducar).
                                Antes de esto, para renovar había que caer en la cuenta de pulsar
                                Desconectar y luego Conectar por separado: nada en pantalla lo decía. */}
                            {consentStatus?.requiereAviso && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleRenew(cuenta)}
                                disabled={isCreating || isUpdating || isDeleting}
                                className={`h-8 sm:h-9 px-2 sm:px-3 gap-1.5 ${consentStatus.expirado
                                  ? "text-red-600 hover:text-red-700 hover:bg-red-50 hover:border-red-200 dark:hover:bg-red-950"
                                  : "text-amber-600 hover:text-amber-700 hover:bg-amber-50 hover:border-amber-200 dark:hover:bg-amber-950"
                                  }`}
                                title="Renovar la conexión con el banco (Enable Banking)"
                              >
                                <Link2 className="h-3 w-3 sm:h-4 sm:w-4" />
                                <span className="text-xs sm:text-sm">Renovar conexión</span>
                              </Button>
                            )}

                            {/* Enable Banking: Forzar sincronización (si ya conectada) */}
                            {cuenta.sync_enabled && (
                              <>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setSyncingCuenta(cuenta)}
                                  disabled={isCreating || isUpdating || isDeleting}
                                  className="h-8 w-8 sm:h-9 sm:w-9 p-0 text-green-600 hover:text-green-700 hover:bg-green-50 hover:border-green-200 dark:hover:bg-green-950"
                                  title={
                                    cuenta.last_sync_at
                                      ? `Sincronizar (última: ${new Date(cuenta.last_sync_at).toLocaleString("es-ES")})`
                                      : "Sincronizar ahora"
                                  }
                                  aria-label={`Sincronizar ${cuenta.nombre}`}
                                >
                                  <RefreshCw className="h-3 w-3 sm:h-4 sm:w-4" />
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleDisconnect(cuenta)}
                                  disabled={isCreating || isUpdating || isDeleting}
                                  className="h-8 w-8 sm:h-9 sm:w-9 p-0 text-orange-600 hover:text-orange-700 hover:bg-orange-50 hover:border-orange-200 dark:hover:bg-orange-950"
                                  title="Desconectar del banco"
                                  aria-label={`Desconectar ${cuenta.nombre} del banco`}
                                >
                                  <Unlink className="h-3 w-3 sm:h-4 sm:w-4" />
                                </Button>
                              </>
                            )}

                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleToggleActiva(cuenta)}
                              disabled={isCreating || isUpdating || isDeleting}
                              className={`h-8 w-8 sm:h-9 sm:w-9 p-0 disabled:opacity-50 disabled:cursor-not-allowed ${isInactive
                                ? "text-green-600 hover:text-green-700 hover:bg-green-50 hover:border-green-200 dark:hover:bg-green-950"
                                : "text-gray-500 hover:text-gray-700 hover:bg-gray-50 hover:border-gray-300 dark:hover:bg-gray-900"
                                }`}
                              title={isInactive ? "Reactivar cuenta" : "Desactivar cuenta (se conserva como copia, fuera de estadísticas)"}
                              aria-label={isInactive ? `Reactivar ${cuenta.nombre}` : `Desactivar ${cuenta.nombre}`}
                            >
                              {isInactive ? <Power className="h-3 w-3 sm:h-4 sm:w-4" /> : <PowerOff className="h-3 w-3 sm:h-4 sm:w-4" />}
                            </Button>

                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setEditingCuenta(cuenta)}
                              disabled={isCreating || isUpdating || isDeleting}
                              className="h-8 w-8 sm:h-9 sm:w-9 p-0 hover:bg-blue-50 hover:border-blue-200 dark:hover:bg-blue-950 disabled:opacity-50 disabled:cursor-not-allowed"
                              title="Editar cuenta"
                              aria-label={`Editar ${cuenta.nombre}`}
                            >
                              <Edit className="h-3 w-3 sm:h-4 sm:w-4" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setDeletingCuenta(cuenta)}
                              disabled={isCreating || isUpdating || isDeleting}
                              className="h-8 w-8 sm:h-9 sm:w-9 p-0 text-red-600 hover:text-red-700 hover:bg-red-50 hover:border-red-200 dark:hover:bg-red-950 disabled:opacity-50 disabled:cursor-not-allowed"
                              title="Eliminar cuenta"
                              aria-label={`Eliminar ${cuenta.nombre}`}
                            >
                              <Trash2 className="h-3 w-3 sm:h-4 sm:w-4" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
      </div>

      {/* Create/Edit Sheet - Right Side */}
      <Sheet
        open={isCreateSheetOpen || !!editingCuenta}
        onOpenChange={(open) => {
          if (!open) {
            setIsCreateSheetOpen(false)
            setEditingCuenta(null)
          }
        }}
      >
        <SheetContent side="right" className="w-full sm:w-[540px] overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{editingCuenta ? "Editar cuenta" : "Nueva cuenta"}</SheetTitle>
          </SheetHeader>
          <div className="py-6">
            <CuentaEditForm
              cuenta={
                editingCuenta || {
                  id: "",
                  delegacion_id: selectedDelegation || "",
                  nombre: "",
                  tipo: "banco",
                  origen: "manual",
                  activa: true,
                  informacion: null,
                  banco_nombre: "",
                  iban: "",
                  color: "#4ECDC4",
                  personas_autorizadas: null,
                  descripcion: null,
                  creado_en: "",
                  banco_conexion_id: null,
                  external_account_uid: null,
                  external_account_hash: null,
                  sync_enabled: false,
                  last_sync_at: null,
                  last_sync_status: null,
                  last_sync_error: null,
                  sync_desde_fecha: null,
                }
              }
              onSave={editingCuenta ? handleUpdateCuenta : handleCreateCuenta}
              onCancel={() => {
                setIsCreateSheetOpen(false)
                setEditingCuenta(null)
              }}
            />
          </div>
        </SheetContent>
      </Sheet>

      {/* Delete Confirmation Dialog */}
      {deletingCuenta && (
        <DeleteAccountDialog
          cuenta={deletingCuenta}
          otherCuentas={cuentas.filter((c) => c.id !== deletingCuenta.id)}
          onConfirm={(opts) => handleDeleteCuenta(deletingCuenta.id, opts)}
          onCancel={() => setDeletingCuenta(null)}
        />
      )}

      {/* Connect to bank dialog */}
      {connectingCuenta && (
        <CuentaConnectDialog
          open={!!connectingCuenta}
          onOpenChange={(o) => !o && setConnectingCuenta(null)}
          cuentaId={connectingCuenta.id}
          cuentaNombre={connectingCuenta.nombre}
        />
      )}

      {/* Force-sync dialog with debug log */}
      {syncingCuenta && (
        <CuentaSyncDialog
          open={!!syncingCuenta}
          onOpenChange={(o) => !o && setSyncingCuenta(null)}
          cuentaId={syncingCuenta.id}
          cuentaNombre={syncingCuenta.nombre}
          onCompleted={() => forceRefresh()}
        />
      )}

      <RelatedMovementsSheet
        account={viewingAccount}
        open={!!viewingAccount}
        onOpenChange={(open) => {
          if (!open) setViewingAccount(null)
        }}
      />

      {/* Disconnect from bank confirmation */}
      {disconnectingCuenta && (
        <CuentaConfirmDialog
          open={!!disconnectingCuenta}
          onOpenChange={(o) => !o && setDisconnectingCuenta(null)}
          title="Desconectar del banco"
          description={`¿Desconectar "${disconnectingCuenta.nombre}" del banco? Los movimientos ya importados se mantienen.`}
          confirmLabel="Desconectar"
          confirmingLabel="Desconectando…"
          onConfirm={confirmDisconnect}
        />
      )}

      {/* Deactivate account confirmation */}
      {deactivatingCuenta && (
        <CuentaConfirmDialog
          open={!!deactivatingCuenta}
          onOpenChange={(o) => !o && setDeactivatingCuenta(null)}
          title="Desactivar cuenta"
          description={`¿Desactivar "${deactivatingCuenta.nombre}"? La cuenta y sus movimientos dejarán de aparecer en transacciones y estadísticas, pero se conservan como copia. Puedes reactivarla cuando quieras.`}
          confirmLabel="Desactivar"
          confirmingLabel="Desactivando…"
          onConfirm={confirmDeactivate}
        />
      )}

      {/* Manual account picker cuando el callback de EB no pudo casar por IBAN */}
      {accountPicker && (
        <CuentaAccountPickerDialog
          open={!!accountPicker}
          onOpenChange={(o) => !o && setAccountPicker(null)}
          bancoConexionId={accountPicker.bancoConexionId}
          cuentaId={accountPicker.cuentaId}
          cuentaNombre={cuentas.find((c) => c.id === accountPicker.cuentaId)?.nombre || "esta cuenta"}
          onLinked={() => {
            toast.success("Cuenta enlazada correctamente")
            forceRefresh()
          }}
        />
      )}
    </div>
  )
}
