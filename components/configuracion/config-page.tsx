"use client"

import { type ReactNode, useEffect, useMemo, useState } from "react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { supabase } from "@/lib/supabase/client"
import { toast } from "sonner"
import { describirError } from "@/lib/utils/describir-error"
import { cn } from "@/lib/utils"
import type { Delegacion } from "@/lib/types/database"
import { useIsAdminState } from "@/hooks/use-is-admin"
import { PlantillaMemoriaSection } from "@/components/configuracion/plantilla-memoria-section"
import { EnableBankingHealthSection } from "@/components/configuracion/enable-banking-health-section"
import { ConexionesMcpSection } from "@/components/configuracion/conexiones-mcp-section"
import { PageSkeleton } from "@/components/ui/page-skeleton"
import { ConfirmButton } from "@/components/ui/confirm-button"
import { PageHeader } from "@/components/ui/page-header"
import { Loader2, Pencil } from "lucide-react"
import { useSubmitGuard } from "@/hooks/use-submit-guard"

/** Lee el cuerpo de una respuesta sin reventar si no es JSON (un 502 de Vercel trae HTML). */
async function leerRespuesta(res: Response): Promise<{ json: any; texto: string }> {
  const texto = await res.text()
  try {
    return { json: texto ? JSON.parse(texto) : {}, texto }
  } catch {
    return { json: {}, texto }
  }
}

/** El error que trae una respuesta fallida, o el código HTTP si no trae nada legible. */
function errorDeRespuesta(json: any, texto: string, res: Response): string {
  if (typeof json?.error === "string" && json.error.trim()) return json.error
  const plano = texto.trim()
  if (plano && !plano.startsWith("<")) return plano.slice(0, 200)
  return `HTTP ${res.status}`
}

const formatoEntero = new Intl.NumberFormat("es-ES")

type Membresia = { delegacion_id: string; rol: string }

/**
 * Lista de delegaciones con su rol, compartida por "Nuevo usuario" y "Editar
 * usuario" (antes era el mismo bloque copiado dos veces).
 */
function MembresiasEditor({
  delegaciones,
  roles,
  memberships,
  onChange,
}: {
  delegaciones: DelegacionWithCount[]
  roles: { value: string; label: string }[]
  memberships: Membresia[]
  onChange: (actualizar: (prev: Membresia[]) => Membresia[]) => void
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Delegaciones</legend>
      <div className="max-h-64 overflow-y-auto overscroll-contain divide-y divide-border rounded-md border">
        {delegaciones.length === 0 ? (
          <p className="px-3 py-3 text-sm text-muted-foreground">No hay delegaciones cargadas.</p>
        ) : (
          delegaciones.map((d) => {
            const current = memberships.find((m) => m.delegacion_id === d.id)
            const checked = !!current
            const idRol = `rol-${d.id}`
            return (
              <div key={d.id} className="flex min-h-11 items-center justify-between gap-3 px-3 py-1.5">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0 accent-primary"
                    checked={checked}
                    onChange={(e) => {
                      const marcar = e.target.checked
                      onChange((prev) => {
                        const exists = prev.some((m) => m.delegacion_id === d.id)
                        if (marcar) return exists ? prev : [...prev, { delegacion_id: d.id, rol: "tesorero" }]
                        return prev.filter((m) => m.delegacion_id !== d.id)
                      })
                    }}
                  />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{d.nombre}</span>
                </label>
                {checked && (
                  <select
                    id={idRol}
                    aria-label={`Rol en ${d.nombre}`}
                    // 16 px en móvil para que iOS no haga zoom al tocarlo.
                    className="h-8 shrink-0 rounded-md border border-input bg-background px-2 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-7 md:text-sm"
                    value={current?.rol || "tesorero"}
                    onChange={(e) => {
                      const value = e.target.value
                      onChange((prev) => prev.map((m) => (m.delegacion_id === d.id ? { ...m, rol: value } : m)))
                    }}
                  >
                    {roles.map((r) => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                )}
              </div>
            )
          })
        )}
      </div>
    </fieldset>
  )
}

interface DelegacionWithCount extends Delegacion {
  movimientos?: number
}

interface UserMembresia {
  usuario_id: string
  rol: string
  delegacion: { id: string; nombre: string } | null
}

interface UserData {
  id: string
  email: string | undefined
  createdAt?: string
  membresias: UserMembresia[]
}

export function ConfigPage() {
  const { isAdmin, loading: adminLoading } = useIsAdminState()
  // Los cuatro formularios de esta pantalla (crear/editar delegación y
  // usuario) no tenían ninguna protección: pulsar "Crear" dos veces creaba dos
  // delegaciones. El cerrojo es síncrono, así que el segundo envío se descarta
  // aunque llegue antes del re-render.
  const { enviando, guard: guardarEnvio } = useSubmitGuard()
  const [delegaciones, setDelegaciones] = useState<DelegacionWithCount[]>([])
  const [users, setUsers] = useState<UserData[]>([])
  const [editingDelegacion, setEditingDelegacion] = useState<DelegacionWithCount | null>(null)
  const [editingUser, setEditingUser] = useState<UserData | null>(null)
  const [creatingUserOpen, setCreatingUserOpen] = useState(false)
  const [creatingDelegacionOpen, setCreatingDelegacionOpen] = useState(false)
  // Sin estos dos, la tabla vacía de la primera carga se leía como "no hay
  // ninguno" y un fallo de la API de usuarios no se veía nunca (se tragaba y
  // dejaba la lista en blanco).
  const [cargandoDatos, setCargandoDatos] = useState(true)
  const [errorUsuarios, setErrorUsuarios] = useState<string | null>(null)
  const [errorDelegaciones, setErrorDelegaciones] = useState<string | null>(null)
  const [userForm, setUserForm] = useState({
    email: "",
    name: "",
    password: "",
    memberships: [] as { delegacion_id: string; rol: string }[],
  })

  // La pantalla de configuración no depende de la delegación seleccionada.
  // Evitamos forzar un cambio aquí para no crear bucles con el proveedor.

  // Helpers to load data
  const loadDelegaciones = async () => {
    const { data, error } = await (supabase as any).from("delegacion").select("id,codigo,nombre,organizacion_id")
    if (error) {
      setErrorDelegaciones(describirError(error, "No se han podido cargar las delegaciones"))
      return
    }
    setErrorDelegaciones(null)
    const withCounts: DelegacionWithCount[] = await Promise.all(
      (data || []).map(async (d: any) => {
        const { count } = await (supabase as any)
          .from("movimiento")
          .select("id", { count: "exact", head: true })
          .eq("delegacion_id", d.id)
        return { ...(d as Delegacion), movimientos: count || 0 }
      })
    )
    const sorted = [...withCounts].sort((a, b) =>
      (a?.nombre || "").localeCompare(b?.nombre || "", "es", { sensitivity: "base" }),
    )
    setDelegaciones(sorted)
  }

  const loadUsers = async () => {
    try {
      const res = await fetch("/api/admin/users")
      const { json, texto } = await leerRespuesta(res)
      if (!res.ok) {
        console.error("/api/admin/users error:", json?.error || texto)
        setErrorUsuarios(`No se han podido cargar los usuarios: ${errorDeRespuesta(json, texto, res)}`)
        return
      }
      setErrorUsuarios(null)
      const users = Array.isArray(json.users) ? json.users : []
      const normalizedUsers: UserData[] = users.map((user: any) => ({
        id: user.id,
        email: user.email,
        createdAt: user.createdAt ?? user.created_at,
        membresias: Array.isArray(user.membresias) ? user.membresias : [],
      }))
      const sortedUsers = [...normalizedUsers].sort((a, b) => {
        const aDate = new Date(a.createdAt ?? 0).getTime()
        const bDate = new Date(b.createdAt ?? 0).getTime()
        return bDate - aDate
      })
      setUsers(sortedUsers)
    } catch (err) {
      console.error("Error cargando usuarios:", err)
      setErrorUsuarios(describirError(err, "No se han podido cargar los usuarios"))
    }
  }

  // Carga inicial de datos de administración. El setState ocurre tras await
  // (no en cascada); la regla del compiler marca este patrón "fetch al montar"
  // de forma conservadora.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (isAdmin) {
      Promise.all([loadDelegaciones(), loadUsers()]).finally(() => setCargandoDatos(false))
    }
  }, [isAdmin])
  /* eslint-enable react-hooks/set-state-in-effect */

  const roles = useMemo(
    () => [
      { value: "gestor_central", label: "Gestor central" },
      { value: "tesorero", label: "Tesorería" },
      { value: "solo_lectura", label: "Solo lectura" },
    ],
    [],
  )

  // Mientras se comprueba el rol no se sabe nada todavía: decir "Acceso
  // restringido" ahí le dice a un gestor central que no tiene permiso justo
  // antes de dejarle pasar (que es lo que se veía al entrar en /configuracion).
  if (adminLoading) {
    return <PageSkeleton />
  }

  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <PageHeader title="Configuración" />
        <p className="text-sm text-muted-foreground">Solo la oficina técnica puede ver esta pantalla.</p>
      </div>
    )
  }

  // Fila de estado dentro de una tabla: carga, error con reintento o vacío.
  const filaEstado = (columnas: number, contenido: ReactNode) => (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={columnas} className="py-6 text-center text-sm text-muted-foreground">
        {contenido}
      </TableCell>
    </TableRow>
  )
  const cargandoFila = (
    <span role="status" className="inline-flex items-center gap-2">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      Cargando…
    </span>
  )

  return (
    <div className="space-y-10">
      <PageHeader title="Configuración" />
      <PlantillaMemoriaSection />
      <EnableBankingHealthSection />
      <ConexionesMcpSection />

      {/* Delegaciones Section */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Delegaciones</h2>
          <Button size="sm" onClick={() => setCreatingDelegacionOpen(true)}>Nueva delegación</Button>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead>Código</TableHead>
              {/* Oculto en móvil: un UUID completo no cabe junto al resto de
                  columnas y es el dato menos útil de la fila para uso diario;
                  sigue disponible en desktop. */}
              <TableHead className="hidden md:table-cell">UUID</TableHead>
              <TableHead className="text-right">Movimientos</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {errorDelegaciones
              ? filaEstado(
                  5,
                  <span role="alert" className="select-text text-destructive">
                    {errorDelegaciones}{" "}
                    <Button variant="link" size="sm" className="h-auto p-0" onClick={() => void loadDelegaciones()}>
                      Reintentar
                    </Button>
                  </span>,
                )
              : cargandoDatos && delegaciones.length === 0
                ? filaEstado(5, cargandoFila)
                : delegaciones.length === 0
                  ? filaEstado(5, "Todavía no hay delegaciones.")
                  : null}
            {delegaciones.map((d) => (
              <TableRow key={d.id}>
                <TableCell className="[overflow-wrap:anywhere]">{d.nombre}</TableCell>
                <TableCell className={cn("font-mono text-xs", !d.codigo && "text-muted-foreground")}>
                  {d.codigo || "Sin código"}
                </TableCell>
                <TableCell className="hidden md:table-cell font-mono text-xs">{d.id}</TableCell>
                <TableCell className="text-right tabular-nums">{formatoEntero.format(d.movimientos || 0)}</TableCell>
                <TableCell className="text-right">
                  {/* En móvil solo el icono: con el texto, la columna de
                      acciones no cabía en la vista inicial de la tabla y no
                      había ninguna pista de que hubiera que desplazarla. */}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setEditingDelegacion(d)}
                    aria-label={`Editar ${d.nombre}`}
                    className="px-2 sm:px-3"
                  >
                    <Pencil className="h-4 w-4 sm:hidden" aria-hidden />
                    <span className="sr-only sm:not-sr-only">Editar</span>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      {/* Usuarios Section */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Usuarios</h2>
          <Button size="sm" onClick={() => {
            setCreatingUserOpen(true)
            setUserForm({ email: "", name: "", password: "", memberships: [] })
          }}>
            Nuevo usuario
          </Button>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Correo</TableHead>
              <TableHead>Rol</TableHead>
              <TableHead>Delegaciones</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {errorUsuarios
              ? filaEstado(
                  4,
                  <span role="alert" className="select-text text-destructive">
                    {errorUsuarios}{" "}
                    <Button variant="link" size="sm" className="h-auto p-0" onClick={() => void loadUsers()}>
                      Reintentar
                    </Button>
                  </span>,
                )
              : cargandoDatos && users.length === 0
                ? filaEstado(4, cargandoFila)
                : users.length === 0
                  ? filaEstado(4, "Todavía no hay usuarios.")
                  : null}
            {users.map((u) => {
              const uniqueRoles = new Set(u.membresias.map((m) => m.rol))
              const baseRole = uniqueRoles.size === 1 ? (u.membresias[0]?.rol || "-") : "múltiples"
              const roleLabel =
                uniqueRoles.size === 1
                  ? roles.find((r) => r.value === baseRole)?.label || baseRole
                  : "múltiples"
              const delegs = u.membresias.map((m) => m.delegacion?.nombre).filter(Boolean).join(", ")
              return (
                <TableRow key={u.id}>
                  <TableCell className="max-w-[140px] truncate sm:max-w-none" title={u.email}>{u.email}</TableCell>
                  <TableCell>{roleLabel}</TableCell>
                  {/* max-w + truncate, no un string sin límite: con varias
                      delegaciones la lista de nombres se volvía tan larga que
                      forzaba scroll horizontal en móvil. title conserva la
                      lista completa al mantener pulsado/hacer hover. */}
                  <TableCell className="hidden sm:table-cell max-w-[160px] truncate" title={delegs}>{delegs}</TableCell>
                  <TableCell className="text-right whitespace-nowrap space-x-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditingUser(u)
                        setUserForm({
                          email: u.email || "",
                          name: "",
                          password: "",
                          memberships: u.membresias
                            .filter((m) => !!m.delegacion?.id)
                            .map((m) => ({
                              delegacion_id: m.delegacion!.id,
                              rol: m.rol || "tesorero",
                            })),
                        })
                      }}
                      aria-label={`Editar ${u.email ?? "usuario"}`}
                      className="px-2 sm:px-3"
                    >
                      <Pencil className="h-4 w-4 sm:hidden" aria-hidden />
                      <span className="sr-only sm:not-sr-only">Editar</span>
                    </Button>
                    {/* Borrar un usuario era un solo clic, sin confirmación —
                        en móvil, a un dedo de distancia del botón de editar. */}
                    <ConfirmButton
                      variant="destructiveGhost"
                      label="Eliminar"
                      busyLabel="Eliminando…"
                      className="px-2 sm:px-3"
                      onConfirm={async () => {
                        try {
                          const res = await fetch(`/api/admin/users/${u.id}`, { method: "DELETE" })
                          if (!res.ok) {
                            const { json, texto } = await leerRespuesta(res)
                            toast.error(`No se ha podido eliminar el usuario: ${errorDeRespuesta(json, texto, res)}`)
                            return
                          }
                        } catch (err) {
                          toast.error(describirError(err, "No se ha podido eliminar el usuario"))
                          return
                        }
                        setUsers((prev) => prev.filter((x) => x.id !== u.id))
                        toast.success("Usuario eliminado")
                      }}
                    />
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </section>

      {/* Delegacion Edit Sheet */}
      <Sheet open={!!editingDelegacion} onOpenChange={() => setEditingDelegacion(null)}>
        <SheetContent className="w-full sm:w-[400px] sm:max-w-[540px] overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Editar delegación</SheetTitle>
          </SheetHeader>
          {editingDelegacion && (
            <form
              className="space-y-4 py-4"
              onSubmit={guardarEnvio(async (e) => {
                e.preventDefault()
                const formData = new FormData(e.currentTarget)
                const nombre = formData.get("nombre") as string
                const codigo = formData.get("codigo") as string
                // Antes no se miraba el error: si la base de datos lo
                // rechazaba, la tabla enseñaba el cambio como guardado.
                const { error } = await (supabase as any)
                  .from("delegacion")
                  .update({ nombre, codigo })
                  .eq("id", editingDelegacion.id)
                if (error) {
                  toast.error(describirError(error, "No se ha podido guardar la delegación"))
                  return
                }
                toast.success("Delegación guardada")
                setDelegaciones((prev) =>
                  prev.map((d) =>
                    d.id === editingDelegacion.id ? { ...d, nombre, codigo } : d
                  )
                )
                setEditingDelegacion(null)
              })}
            >
              <div className="space-y-2">
                <label htmlFor="deleg-editar-uuid" className="text-sm font-medium">UUID</label>
                <Input id="deleg-editar-uuid" value={editingDelegacion.id} readOnly className="font-mono text-xs text-muted-foreground" />
              </div>
              <div className="space-y-2">
                <label htmlFor="deleg-editar-nombre" className="text-sm font-medium">Nombre</label>
                <Input id="deleg-editar-nombre" name="nombre" defaultValue={editingDelegacion.nombre} required />
              </div>
              <div className="space-y-2">
                <label htmlFor="deleg-editar-codigo" className="text-sm font-medium">Código</label>
                <Input id="deleg-editar-codigo" name="codigo" defaultValue={editingDelegacion.codigo || ""} />
              </div>
              <div className="pt-4 flex justify-end">
                <Button type="submit" disabled={enviando} aria-busy={enviando}>
                  {enviando && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}
                  {enviando ? "Guardando…" : "Guardar cambios"}
                </Button>
              </div>
            </form>
          )}
        </SheetContent>
      </Sheet>

      {/* Delegacion Create Sheet */}
      <Sheet open={creatingDelegacionOpen} onOpenChange={setCreatingDelegacionOpen}>
        <SheetContent className="w-full sm:w-[400px] sm:max-w-[540px] overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Nueva delegación</SheetTitle>
          </SheetHeader>
          <form
            className="space-y-4 py-4"
            onSubmit={guardarEnvio(async (e) => {
              e.preventDefault()
              const formData = new FormData(e.currentTarget)
              const nombre = formData.get("nombre") as string
              const codigo = (formData.get("codigo") as string) || null
              const orgId = delegaciones[0]?.organizacion_id
              if (!orgId) {
                toast.error("No se puede crear: falta organizacion_id")
                return
              }
              const { error } = await (supabase as any)
                .from("delegacion")
                .insert({ nombre, codigo, organizacion_id: orgId } as any)
              if (error) {
                toast.error(describirError(error, "No se ha podido crear la delegación"))
                return
              }
              toast.success("Delegación creada")
              await loadDelegaciones()
              setCreatingDelegacionOpen(false)
            })}
          >
            <div className="space-y-2">
              <label htmlFor="deleg-nueva-nombre" className="text-sm font-medium">Nombre</label>
              <Input id="deleg-nueva-nombre" name="nombre" required />
            </div>
            <div className="space-y-2">
              <label htmlFor="deleg-nueva-codigo" className="text-sm font-medium">Código</label>
              <Input id="deleg-nueva-codigo" name="codigo" />
            </div>
            <div className="pt-4 flex justify-end">
              <Button type="submit" disabled={enviando} aria-busy={enviando}>
                {enviando && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}
                {enviando ? "Creando…" : "Crear delegación"}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      {/* User Edit Sheet */}
      <Sheet open={!!editingUser} onOpenChange={() => setEditingUser(null)}>
        <SheetContent className="w-full sm:w-[400px] sm:max-w-[540px] overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Editar usuario</SheetTitle>
          </SheetHeader>
          {editingUser && (
            <form
              className="space-y-4 py-4"
              onSubmit={guardarEnvio(async (e) => {
                e.preventDefault()
                try {
                  const res = await fetch(`/api/admin/users/${editingUser.id}`, {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      password: userForm.password || undefined,
                      name: userForm.name || undefined,
                      memberships: userForm.memberships,
                    }),
                  })
                  const { json, texto } = await leerRespuesta(res)
                  if (!res.ok) {
                    console.error("PUT /api/admin/users/:id error:", json?.error || texto)
                    toast.error(`No se ha podido guardar el usuario: ${errorDeRespuesta(json, texto, res)}`)
                    return
                  }
                  toast.success("Usuario actualizado")
                  await loadUsers()
                  setEditingUser(null)
                } catch (err) {
                  toast.error(describirError(err, "No se ha podido guardar el usuario"))
                }
              })}
            >
              <div className="space-y-2">
                <label htmlFor="usuario-editar-correo" className="text-sm font-medium">Correo</label>
                <Input id="usuario-editar-correo" value={editingUser.email ?? ""} readOnly className="text-muted-foreground" />
              </div>
              <div className="space-y-2">
                <label htmlFor="usuario-editar-nombre" className="text-sm font-medium">Nombre</label>
                <Input
                  id="usuario-editar-nombre"
                  autoComplete="off"
                  value={userForm.name}
                  onChange={(e) => setUserForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Nombre completo"
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="usuario-editar-clave" className="text-sm font-medium">Contraseña nueva (opcional)</label>
                <Input
                  id="usuario-editar-clave"
                  type="password"
                  autoComplete="new-password"
                  value={userForm.password}
                  onChange={(e) => setUserForm((f) => ({ ...f, password: e.target.value }))}
                />
              </div>
              <MembresiasEditor
                delegaciones={delegaciones}
                roles={roles}
                memberships={userForm.memberships}
                onChange={(actualizar) => setUserForm((f) => ({ ...f, memberships: actualizar(f.memberships) }))}
              />
              <div className="pt-4 flex justify-end">
                <Button type="submit" disabled={enviando} aria-busy={enviando}>
                  {enviando && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}
                  {enviando ? "Guardando…" : "Guardar cambios"}
                </Button>
              </div>
            </form>
          )}
        </SheetContent>
      </Sheet>

      {/* User Create Sheet */}
      <Sheet open={creatingUserOpen} onOpenChange={setCreatingUserOpen}>
        <SheetContent className="w-full sm:w-[400px] sm:max-w-[540px] overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Nuevo usuario</SheetTitle>
          </SheetHeader>
          <form
            className="space-y-4 py-4"
            onSubmit={guardarEnvio(async (e) => {
              e.preventDefault()
              if (!userForm.email || !userForm.password) return
              try {
                const res = await fetch(`/api/admin/users`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    email: userForm.email,
                    password: userForm.password,
                    name: userForm.name || undefined,
                    memberships: userForm.memberships,
                  }),
                })
                const { json, texto } = await leerRespuesta(res)
                if (!res.ok) {
                  console.error("POST /api/admin/users error:", json?.error || texto)
                  toast.error(`No se ha podido crear el usuario: ${errorDeRespuesta(json, texto, res)}`)
                  return
                }
                toast.success("Usuario creado")
                await loadUsers()
                setCreatingUserOpen(false)
                setUserForm({ email: "", name: "", password: "", memberships: [] })
              } catch (err) {
                toast.error(describirError(err, "No se ha podido crear el usuario"))
              }
            })}
          >
            <div className="space-y-2">
              <label htmlFor="usuario-nuevo-correo" className="text-sm font-medium">Correo</label>
              <Input
                id="usuario-nuevo-correo"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={userForm.email}
                onChange={(e) => setUserForm((f) => ({ ...f, email: e.target.value }))}
                type="email"
                required
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="usuario-nuevo-nombre" className="text-sm font-medium">Nombre</label>
              <Input
                id="usuario-nuevo-nombre"
                autoComplete="off"
                value={userForm.name}
                onChange={(e) => setUserForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Nombre completo"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="usuario-nuevo-clave" className="text-sm font-medium">Contraseña</label>
              <Input
                id="usuario-nuevo-clave"
                type="password"
                autoComplete="new-password"
                value={userForm.password}
                onChange={(e) => setUserForm((f) => ({ ...f, password: e.target.value }))}
                required
              />
            </div>
            <MembresiasEditor
              delegaciones={delegaciones}
              roles={roles}
              memberships={userForm.memberships}
              onChange={(actualizar) => setUserForm((f) => ({ ...f, memberships: actualizar(f.memberships) }))}
            />
            <div className="pt-4 flex justify-end">
              <Button type="submit" disabled={enviando} aria-busy={enviando}>
                {enviando && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}
                {enviando ? "Creando…" : "Crear usuario"}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  )
}
