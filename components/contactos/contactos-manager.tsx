"use client"

import { useMemo, useState } from "react"
import {
  Archive,
  ArchiveRestore,
  Check,
  Coins,
  Copy,
  Edit3,
  Globe,
  Loader2,
  Plus,
  Search,
  Trash2,
  TriangleAlert,
  Users,
} from "lucide-react"
import { toast } from "sonner"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { EmptyState } from "@/components/ui/empty-state"
import { FilterTabs } from "@/components/ui/filter-tabs"
import { PageHeader } from "@/components/ui/page-header"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"
import { useDelegationContext } from "@/contexts/delegation-context"
import { useCategorias } from "@/hooks/use-categorias"
import { useContactos } from "@/hooks/use-contactos"
import { DatabaseService } from "@/lib/services/database"
import { useDelegationRole } from "@/hooks/use-delegation-role"
import useIsAdmin from "@/hooks/use-is-admin"
import { useAuth } from "@/contexts/auth-context"
import { useClipboard } from "@/hooks/use-clipboard"
import { useDebouncedState } from "@/hooks/use-debounced-state"
import { EntityAvatar } from "@/components/ui/entity-avatar"
import { CONTACTO_TIPO_DEFAULT_EMOJIS, CONTACTO_TIPO_INFO, CONTACTO_TIPO_ORDER } from "@/lib/utils/contacto-tipos"
import { formatearIban } from "@/lib/utils/iban"
import type { Contacto, ContactoConCategoriaPredeterminada, ContactoTipo } from "@/lib/types/database"
import { archivadoEfectivoContacto, nombreEfectivoContacto } from "@/lib/types/database"
import { ContactoForm, type ContactoFormSubmitPayload } from "./contacto-form"
import { ContactoDetailSheet } from "./contacto-detail-sheet"
import { ContactoTipoBadge } from "./contacto-tipo-badge"
import { DeleteContactoDialog } from "./delete-contacto-dialog"
import { ProveedoresSaldos } from "./proveedores-saldos"

type TabValue = "todos" | ContactoTipo

export function ContactosManager() {
  const { selectedDelegation } = useDelegationContext()
  const { user } = useAuth()
  const isAdmin = useIsAdmin()
  const { role } = useDelegationRole(selectedDelegation)
  // Un tesorero de delegación da de alta contactos: es quien lleva las cuentas
  // del día a día, y la propia RLS (scripts/061) ya se lo permite —el gate de
  // aquí lo dejaba fuera, y encima por un rol, "administrador", que no existe
  // en `rol_usuario`. Hacer global una persona o un destinatario sigue siendo
  // de gestor central (canManageGlobal): ahí hay datos personales.
  const canEdit = isAdmin || role === "gestor_central" || role === "tesorero"
  const canManageGlobal = isAdmin

  const [tab, setTab] = useState<TabValue>("todos")
  // Dos formas de mirar los mismos proveedores: la agenda (quién es quién) y
  // los saldos (a quién le pagamos). No son dos pantallas, es la misma pregunta.
  const [vista, setVista] = useState<"tarjetas" | "saldos">("tarjetas")
  const [incluirArchivados, setIncluirArchivados] = useState(false)
  const { value: busquedaDebounced, immediateValue: busqueda, setValue: setBusqueda } = useDebouncedState("", 250)

  const {
    contactos,
    loading,
    error,
    counts,
    createContacto,
    updateContacto,
    deleteContacto,
    archiveContacto,
    adoptarContacto,
    refetch,
  } = useContactos(selectedDelegation, {
    busqueda: busquedaDebounced || undefined,
    incluirArchivados,
    // El catálogo de MCM solo asoma al buscar: así la lista de siempre no se
    // ensucia con proveedores de otras delegaciones, pero quien va a crear un
    // "Mercadona" que ya existe lo encuentra justo antes de duplicarlo.
    incluirCatalogo: busquedaDebounced.trim().length >= 2,
  })

  const { categorias } = useCategorias(selectedDelegation, { includeGlobal: true, includeInactive: false })

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ContactoConCategoriaPredeterminada | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [deleting, setDeleting] = useState<ContactoConCategoriaPredeterminada | null>(null)

  const filtered = useMemo(() => {
    if (tab === "todos") return contactos
    return contactos.filter((c) => c.tipo === tab)
  }, [contactos, tab])

  const handleSubmitForm = async (payload: ContactoFormSubmitPayload) => {
    if (editing) {
      if (!payload.update) return
      await updateContacto(editing.id, payload.update)
      // La categoría sugerida y las notas de un proveedor compartido son de esta
      // delegación, así que van a su adopción y no a la ficha de todo MCM.
      if (payload.porDelegacion && selectedDelegation) {
        await DatabaseService.actualizarAdopcion(editing.id, selectedDelegation, payload.porDelegacion)
      }
      // El logo se guarda por su ruta de API, fuera del update optimista del
      // hook, así que hay que releer para que la tarjeta lo muestre.
      await refetch()
      return undefined
    }
    if (!payload.insert) return

    const insert = payload.insert
    let creado: Contacto | void
    try {
      creado = await createContacto({ ...insert, creado_por: user?.id ?? null })
    } catch (err) {
      // El índice único de proveedores globales ha dicho que ese proveedor ya
      // existe en MCM. En vez de dejar un error de base de datos en pantalla, se
      // adopta el que hay: es lo que la persona quería conseguir.
      const yaExiste =
        insert.tipo === "proveedor" &&
        selectedDelegation &&
        (err as { code?: string })?.code === "23505"

      if (!yaExiste) throw err

      const existente = await DatabaseService.buscarProveedorGlobalPorNombre(insert.nombre)
      if (!existente) throw err

      await DatabaseService.adoptarContacto(existente.id, selectedDelegation, payload.porDelegacion ?? {})
      await refetch()
      toast.info(`"${existente.nombre}" ya existía en MCM. Lo hemos añadido a tu delegación en vez de duplicarlo.`)
      return existente
    }

    // Un proveedor nuevo es una ficha de todo MCM sin dueño: si no se adopta,
    // quien lo acaba de crear no lo vería en su propia lista.
    if (creado?.id && insert.tipo === "proveedor" && selectedDelegation) {
      await DatabaseService.adoptarContacto(creado.id, selectedDelegation, payload.porDelegacion ?? {})
      await refetch()
    }

    // Aquí está lo de "que fuera automático": un proveedor recién creado busca
    // su logo él solo. No se espera al resultado ni se avisa si falla —el alta
    // ya ha ido bien y el logo es un extra— pero al terminar se relee la lista.
    if (creado?.id && insert.tipo === "proveedor") {
      void fetch(`/api/contactos/${creado.id}/logo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dominio: insert.dominio ?? null }),
      })
        .then(async (respuesta) => {
          if (respuesta.ok) await refetch()
        })
        .catch(() => undefined)
    }

    return creado
  }

  const openCreate = (tipo?: ContactoTipo) => {
    setEditing(null)
    setFormOpen(true)
    if (tipo) setTab(tipo)
  }
  const openEdit = (c: ContactoConCategoriaPredeterminada) => {
    setEditing(c)
    setFormOpen(true)
    setDetailOpen(false)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Contactos"
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIncluirArchivados((v) => !v)}
              aria-pressed={incluirArchivados}
              className={cn(incluirArchivados && "bg-amber-100/40 dark:bg-amber-950/30")}
            >
              <Archive className="mr-1.5 h-3.5 w-3.5" />
              {incluirArchivados ? "Ocultar archivados" : "Ver archivados"}
            </Button>
            {canEdit && (
              <Button onClick={() => openCreate()}>
                <Plus className="mr-1.5 h-4 w-4" /> Nuevo contacto
              </Button>
            )}
          </>
        }
      />

      {/* Tipo tabs */}
      <FilterTabs
        value={tab}
        onValueChange={(v) => setTab(v as TabValue)}
        items={[
          { value: "todos", label: "Todos", count: counts.total },
          ...CONTACTO_TIPO_ORDER.map((t) => ({
            value: t,
            label: CONTACTO_TIPO_INFO[t].label,
            dotClass: CONTACTO_TIPO_INFO[t].dotClass,
            count: counts[t],
          })),
        ]}
      />

      {tab === "proveedor" && (
        <div role="group" aria-label="Vista de proveedores" className="inline-flex rounded-lg border border-border/60 bg-muted/40 p-0.5">
          {(
            [
              { valor: "tarjetas", etiqueta: "Agenda", icono: Users },
              { valor: "saldos", etiqueta: "Saldos", icono: Coins },
            ] as const
          ).map(({ valor, etiqueta, icono: Icono }) => (
            <button
              key={valor}
              type="button"
              onClick={() => setVista(valor)}
              aria-pressed={vista === valor}
              className={cn(
                "toque inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                vista === valor
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icono className="h-3.5 w-3.5" aria-hidden />
              {etiqueta}
            </button>
          ))}
        </div>
      )}

      {tab === "proveedor" && vista === "saldos" ? (
        <ProveedoresSaldos
          delegacionId={selectedDelegation}
          contactos={contactos}
          categorias={categorias}
        />
      ) : (
        <>
      {/* Buscador */}
      <div className="relative max-w-xl">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por nombre, email, teléfono, CIF/NIF o IBAN…"
          aria-label="Buscar contactos"
          className="pl-9"
        />
      </div>

      {/* Lista */}
      {loading && contactos.length === 0 ? (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Cargando contactos…
        </div>
      ) : error ? (
        <EmptyState title="No se pudieron cargar los contactos" description={error} />
      ) : filtered.length === 0 && busqueda.trim() ? (
        <EmptyState
          icon={<Search className="h-6 w-6" aria-hidden />}
          title={`Ningún contacto coincide con «${busqueda.trim()}»`}
          className="[overflow-wrap:anywhere]"
        >
          <Button variant="outline" onClick={() => setBusqueda("")}>
            Quitar búsqueda
          </Button>
        </EmptyState>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title={tab === "todos" ? "Aún no hay contactos" : "Sin contactos de este tipo"}
          description={
            tab === "todos"
              ? "Vincúlalos a los movimientos y ten su IBAN y datos a mano."
              : `Crea el primer contacto de tipo "${CONTACTO_TIPO_INFO[tab as ContactoTipo].label}".`
          }
        >
          {canEdit && (
            <Button onClick={() => openCreate(tab === "todos" ? undefined : (tab as ContactoTipo))}>
              <Plus className="mr-1.5 h-4 w-4" /> Crear contacto
            </Button>
          )}
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((c) => (
            <ContactoCard
              key={c.id}
              contacto={c}
              canEdit={canEdit && (!c.es_global || canManageGlobal)}
              onOpen={() => {
                setDetailId(c.id)
                setDetailOpen(true)
              }}
              onEdit={() => openEdit(c)}
              onDelete={() => setDeleting(c)}
              onArchive={() => archiveContacto(c.id, !archivadoEfectivoContacto(c))}
              onAdopt={() =>
                adoptarContacto(c.id).then(() =>
                  toast.success(`${c.nombre} ya está disponible en tu delegación`),
                )
              }
            />
          ))}
        </div>
      )}

        </>
      )}

      {/* Form sheet */}
      <Sheet open={formOpen} onOpenChange={setFormOpen}>
        <SheetContent side="right" className="w-full sm:max-w-xl overflow-y-auto">
          <SheetHeader className="mb-2">
            <SheetTitle>{editing ? "Editar contacto" : "Nuevo contacto"}</SheetTitle>
          </SheetHeader>
          <ContactoForm
            delegacionId={selectedDelegation}
            contacto={editing}
            categorias={categorias}
            canManageGlobal={canManageGlobal}
            defaultTipo={tab === "todos" ? "proveedor" : (tab as ContactoTipo)}
            onSubmit={handleSubmitForm}
            onCancel={() => setFormOpen(false)}
            onSaved={() => setFormOpen(false)}
          />
        </SheetContent>
      </Sheet>

      {/* Detail */}
      <ContactoDetailSheet
        contactoId={detailId}
        delegacionId={selectedDelegation}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        canEdit={canEdit}
        onEdit={(c) => openEdit(c)}
        onArchive={(c) =>
          archiveContacto(c.id, !archivadoEfectivoContacto(c)).then(() =>
            toast.success(archivadoEfectivoContacto(c) ? "Desarchivado" : "Archivado"),
          )
        }
        onDelete={(c) => {
          setDetailOpen(false)
          setDeleting(c)
        }}
      />

      {/* Delete dialog */}
      <DeleteContactoDialog
        contacto={deleting}
        delegacionId={selectedDelegation}
        onUnlinked={refetch}
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        onDelete={async (id) => {
          await deleteContacto(id)
          setDeleting(null)
        }}
        onArchive={async (id) => {
          await archiveContacto(id, true)
          setDeleting(null)
        }}
      />
    </div>
  )
}

function ContactoCard({
  contacto,
  canEdit,
  onOpen,
  onEdit,
  onDelete,
  onArchive,
  onAdopt,
}: {
  contacto: ContactoConCategoriaPredeterminada
  canEdit: boolean
  onOpen: () => void
  onEdit: () => void
  onDelete: () => void
  onArchive: () => void
  onAdopt: () => void
}) {
  const { copy, isCopied } = useClipboard()

  const handleCopy = async (e: React.MouseEvent, value: string | null | undefined, label: string) => {
    e.stopPropagation()
    if (!value) return
    const ok = await copy(value)
    if (ok) toast.success(`${label} copiado`)
  }

  return (
    // La tarjeta entera abre la ficha, pero no es un `div` con onClick (no se
    // alcanzaba con teclado): el nombre es el botón y su ::after cubre la
    // tarjeta; los controles van encima con `relative z-10`.
    <Card
      className={cn(
        "group relative cursor-pointer transition-colors hover:border-foreground/25 focus-within:border-foreground/25",
        archivadoEfectivoContacto(contacto) && "opacity-60",
        contacto.en_catalogo && "border-dashed bg-muted/20",
      )}
    >
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start gap-3">
          <EntityAvatar
            name={contacto.nombre}
            emoji={contacto.emoji}
            defaultEmojis={CONTACTO_TIPO_DEFAULT_EMOJIS}
            colorHex={contacto.color}
            logoUrl={contacto.logo_url}
            size="lg"
            seed={`contacto:${contacto.id}`}
          />
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={onOpen}
              title={nombreEfectivoContacto(contacto)}
              className="block w-full truncate rounded-sm text-left font-semibold tracking-tight after:absolute after:inset-0 after:rounded-[inherit] after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {nombreEfectivoContacto(contacto)}
            </button>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              <ContactoTipoBadge tipo={contacto.tipo} size="sm" short />
              {contacto.en_catalogo ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                  <Globe className="h-3 w-3" aria-hidden />
                  {contacto.usos_delegaciones && contacto.usos_delegaciones > 0
                    ? `En MCM · lo usan ${contacto.usos_delegaciones} ${contacto.usos_delegaciones === 1 ? "delegación" : "delegaciones"}`
                    : "En el catálogo de MCM"}
                </span>
              ) : (
                contacto.es_global && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/60 px-2 py-0.5 text-xs text-muted-foreground">
                    <Globe className="h-3 w-3" aria-hidden /> Compartido
                  </span>
                )
              )}
              {archivadoEfectivoContacto(contacto) && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200/70 bg-amber-50 px-2 py-0.5 text-xs text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
                  <Archive className="h-3 w-3" aria-hidden /> Archivado
                </span>
              )}
            </div>
            {contacto.identificador_fiscal ? (
              <div className="mt-1 truncate font-mono text-[11px] text-muted-foreground">{contacto.identificador_fiscal}</div>
            ) : (
              contacto.tipo === "proveedor" &&
              !archivadoEfectivoContacto(contacto) && (
                <div
                  className="mt-1 flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400"
                  title="Falta el NIF/CIF de este proveedor"
                >
                  <TriangleAlert className="h-3 w-3 shrink-0" />
                  <span>Sin NIF/CIF</span>
                </div>
              )
            )}
          </div>
        </div>

        <div className="relative z-10 space-y-1 text-xs">
          {contacto.iban && (
            <CopyChip
              label="IBAN"
              value={formatearIban(contacto.iban)}
              copied={isCopied(contacto.iban)}
              onCopy={(e) => handleCopy(e, contacto.iban, "IBAN")}
              mono
            />
          )}
          {contacto.email && (
            <CopyChip
              label="Email"
              value={contacto.email}
              copied={isCopied(contacto.email)}
              onCopy={(e) => handleCopy(e, contacto.email, "Email")}
            />
          )}
          {contacto.telefono && (
            <CopyChip
              label="Tel"
              value={contacto.telefono}
              copied={isCopied(contacto.telefono)}
              onCopy={(e) => handleCopy(e, contacto.telefono, "Teléfono")}
            />
          )}
        </div>

        {contacto.en_catalogo ? (
          canEdit && (
            <div className="relative z-10 pt-1">
              <Button
                variant="secondary"
                size="sm"
                className="h-7 w-full text-xs"
                onClick={(e) => {
                  e.stopPropagation()
                  onAdopt()
                }}
              >
                <Plus className="mr-1 h-3.5 w-3.5" /> Usar en mi delegación
              </Button>
            </div>
          )
        ) : canEdit ? (
          <div className="relative z-10 ml-auto flex w-fit justify-end gap-1 pt-1">
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2"
              onClick={(e) => {
                e.stopPropagation()
                onEdit()
              }}
              title="Editar"
              aria-label={`Editar ${nombreEfectivoContacto(contacto)}`}
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2"
              onClick={(e) => {
                e.stopPropagation()
                onArchive()
              }}
              title={archivadoEfectivoContacto(contacto) ? "Desarchivar" : "Archivar"}
              aria-label={`${archivadoEfectivoContacto(contacto) ? "Desarchivar" : "Archivar"} ${nombreEfectivoContacto(contacto)}`}
            >
              {archivadoEfectivoContacto(contacto) ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-destructive hover:text-destructive"
              onClick={(e) => {
                e.stopPropagation()
                onDelete()
              }}
              title="Eliminar"
              aria-label={`Eliminar ${nombreEfectivoContacto(contacto)}`}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

function CopyChip({
  label,
  value,
  copied,
  onCopy,
  mono,
}: {
  label: string
  value: string
  copied: boolean
  onCopy: (e: React.MouseEvent) => void
  mono?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onCopy}
      aria-label={copied ? `${label} copiado` : `Copiar ${label}: ${value}`}
      className={cn(
        "flex w-full items-center gap-2 rounded-md border border-transparent bg-muted/40 px-2 py-1 text-left transition-colors hover:border-border/40 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        copied && "bg-green-50 border-green-200 dark:bg-green-950/30 dark:border-green-900",
      )}
    >
      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
      <span className={cn("flex-1 truncate", mono && "font-mono")}>{value}</span>
      {copied ? (
        <Check className="h-3 w-3 shrink-0 text-green-600 dark:text-green-400" aria-hidden />
      ) : (
        <Copy className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
      )}
    </button>
  )
}
