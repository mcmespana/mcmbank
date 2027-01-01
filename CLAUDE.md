# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

MCM Bank is a Next.js 16 financial dashboard web application for managing income, expense tracking, and account balances for delegations of "Movimiento Consolación para el Mundo". The app uses Supabase for authentication and database, with React 19, TypeScript, and Tailwind CSS 3.

## Essential Commands

### Development
```bash
pnpm install          # Install dependencies (requires Node >= 22.22.1, .nvmrc targets 24)
pnpm dev              # Start dev server at http://localhost:3000
pnpm build            # Production build
pnpm start            # Serve production build
```

### Code Quality
```bash
pnpm lint             # oxlint (.oxlintrc.json; sustituye a ESLint desde el 07/12/2026)
pnpm lint:fix         # oxlint con autofix
pnpm typecheck        # tsc --noEmit
pnpm test             # Vitest (una pasada; `pnpm test:watch` en continuo)
```

### Node Version
The project requires Node.js >= 22.22.1 (`.nvmrc` specifies Node 24). Use `nvm use` to activate.

### Dependency Management
The project uses **pnpm** as its package manager. If you make dependency changes with npm, always run `npx pnpm install` afterwards to keep `pnpm-lock.yaml` in sync (Vercel uses it for deployment).

## Architecture & Data Model

### Database Schema
The app uses Supabase with a hierarchical structure:
- **organizacion** → **delegacion** → **cuenta** → **movimiento**
- **categoria**: Expense/income categories (can be global or delegation-specific)
- **categoria_orden_delegacion**: Per-delegation category ordering/visibility overrides
- **membresia**: User-delegation role assignments
- **perfil**: User profiles (auto-created on sign-in via AuthContext)
- **movimiento_archivo**: File attachments for transactions
- **movimiento_eliminado**: Archive of deleted movements, filled by a trigger (see Acciones en lote)
- **factura**: Invoices inbox per delegation (upload, email intake, AI reading, reconciliation)
- **factura_email**: Log of emails received in the per-delegation invoice mailbox
- **contacto_delegacion**: Which delegations use each shared contact, plus that delegation's overrides (see Proveedores below)
- **propuesta_mejora**: Improvement proposals (ideas and bug reports)
- **propuesta_mejora_comentario**: Comments on proposals
- **propuesta_mejora_voto**: Votes/reactions on proposals
- **aviso**: Notices and tasks per delegation (technical office ↔ treasurers)
- **aviso_lectura**: Read receipts for notices (one row per aviso/user)
- **subvencion**: Grants of the whole organization (not of a delegation); gestor_central only
- **subvencion_movimiento**: Movements imputed to a grant, each with its share (`importe_imputado`); a movement can be split across grants up to 100 % (see Subvenciones below)
- **financiador**: Who funds a grant (GVA IVAJ, Ayto CS…); repeats every year, groups and orders the list

Type definitions for all tables are in `lib/types/database.ts` (Row/Insert/Update types for each table).

### Supabase Client Patterns
The app uses three different Supabase client patterns:
1. **Client-side** (`lib/supabase/client.ts`): Browser client for client components
2. **Server-side** (`lib/supabase/server.ts`): Server client using cookies for RSC and Server Actions
3. **Admin** (`lib/supabase/admin.ts`): Admin client with service role key (use sparingly)

Always import the appropriate client based on component type (client vs server component).

### Authentication Flow
- **AuthContext** (`contexts/auth-context.tsx`): Client-side auth state management; auto-creates user profile on sign-in
- **Middleware** (`proxy.ts` → `lib/supabase/middleware.ts`): Session refresh on every request
- Protected routes (`protectedRoutes` in `lib/supabase/middleware.ts`, plus the dashboard `/`): `/transacciones`, `/categorias`, `/cuentas`, `/contactos`, `/pagos-mcm`, `/facturas`, `/configuracion`, `/propuestas`, `/informes`, `/subvenciones` — redirect to `/auth/login` if unauthenticated
- Authenticated users accessing `/auth` pages are redirected to `/`
- Server actions for auth in `lib/actions/auth.ts`
- **El proxy hace una llamada de red a Supabase por petición** (`getUser`), así que su `matcher` deja fuera lo que se autentica de otra forma: `/api/v1`, `/api/mcp`, `/api/oauth/{token,registro,revocar}`, `/api/facturas/entrantes`, `.well-known`, `sw.js`, manifest, `offline.html`, `llms.txt` y `/info`. Una ruta nueva con clave, token o firma va ahí; las de sesión de usuario, no. Los `Link` del sidebar y del dashboard llevan `prefetch={false}` por lo mismo. Funciones en `cdg1` (`vercel.json`), cerca de Supabase (eu-west-3).
- Credentials are never stored in this repo. To test a flow that needs a login, ask the user to enter it themselves.

### Delegation Context
The app uses a **DelegationContext** (`contexts/delegation-context.tsx`) that:
- Manages the currently selected delegation across the entire app
- Auto-selects the first delegation when user logs in
- Persists selection to localStorage
- Provides `selectedDelegation`, `setSelectedDelegation()`, `delegations`, `loading`, `error`
- Used by all data hooks to filter records by delegation

### Provider Hierarchy
All providers are composed in `contexts/app-providers.tsx`:
```
ThemeProvider → QueryProvider → AuthProvider → DelegationProvider
```
Also includes: `ThemeStateWatcher`, `ConnectionMonitor`, `Toaster` (Sonner).

## Key Architectural Patterns

### Data Fetching Strategy
- **Hooks** (`hooks/`): Custom hooks for data fetching with useState + useEffect patterns
- **Services** (`lib/services/`): Abstraction layer over Supabase queries
  - `database.ts`: Client-side database operations (`DatabaseService`)
  - `server-database.ts`: Server-side database operations (`ServerDatabaseService`)
  - `file-service.ts`: File upload/download via Supabase Storage
  - `improvement-proposals.ts`: Proposal CRUD, voting, and comments
- **Query utilities** (`lib/db/`): Query execution with timeout handling (`query.ts`) and telemetry (`telemetry.ts`)
- **Caching**: TTL-based caching in hooks (e.g., `useCuentas` uses 30s TTL); `useMovimientos` handles its own pagination/abort/dedupe internally
- **Performance**: Debounced state updates, revalidation when the tab regains focus (one `focusVersion` bump, at most one every `MIN_REVALIDATE_INTERVAL_MS`, in `hooks/use-app-status.ts`), pagination support (100 items default)

### Core Hooks
| Hook | Purpose |
|------|---------|
| `use-movimientos.ts` | Transactions with filters (pagination, search, date range, amounts, categories) |
| `use-cuentas.ts` | Accounts with TTL caching |
| `use-categorias.ts` | Categories with override system |
| `use-delegaciones.ts` | User's delegations |
| `use-user-delegaciones.ts` | User-specific delegation memberships |
| `use-delegation-role.ts` | Current user role in delegation |
| `use-is-admin.ts` | Admin check |
| `use-perfil.ts` | User profile |
| `use-improvement-proposals.ts` | Proposals CRUD, voting, commenting |
| `use-avisos.ts` | Notices/tasks per delegation, unread + pending counters |
| `use-subvenciones.ts` | Grants with their summary, and one grant with its imputed movements |
| `use-saldo-contactos.ts` | Per-provider balance for a period, filtered by activity (category) |
| `use-movimiento-archivos.ts` | Transaction file attachments |
| `use-movimientos-eliminados.ts` | Deleted movements of a delegation, and recovering them |
| `use-delegation-counts.ts` | Counts of items per delegation |
| `use-app-status.ts` | Online/focus status and revalidation on focus |
| `use-local-storage.ts` | Persistent localStorage state |
| `use-debounced-state.ts` | Debounced state updates |

### Category System
Categories have a sophisticated override system:
- Global categories (`es_global: true`) are shared across all delegations
- Delegation-specific categories belong to one delegation
- Per-delegation overrides stored in `categoria_orden_delegacion` for custom ordering and visibility
- Type `CategoriaConOrdenEfectivo` includes computed fields: `orden_efectivo`, `esta_activa_efectiva`, `has_override`
- Smart sorting: by effective order, then alphabetically
- Always use `DatabaseService.getCategoriasByDelegacion()` to get properly sorted/filtered categories

### Improvement Proposals System
Full feature for submitting ideas and bug reports:
- **Types**: `"idea"` and `"error"` (`lib/types/improvement-proposals.ts`)
- **Status workflows**:
  - Ideas: `nueva_idea` → `en_estudio` → `lo_haremos` → `en_desarrollo` → `hechisimo`
  - Errors: `error_detectado` → `resolviendo` → `resuelto`
- **Features**: Comments, voting/reactions, author tracking, Kanban board view
- **Components**: `components/improvement-proposals/` (7 components including board, cards, dialogs)
- **Service**: `lib/services/improvement-proposals.ts`

### Notices & Tasks (Avisos y tareas)
Short notes between the central technical office (`gestor_central`) and each delegation's treasurers:
- **Types**: `"tarea"` (has `estado` pendiente/hecha, plus optional `responsable_id`, `fecha_limite`, `urgente`) and `"nota"` (informational; `hecha` = archived)
- **Recipient** (`destinatario`): `"oficina_tecnica"` or `"delegacion"`
- **Responsable**: who a task is assigned to. Eligible people are the receiving side's members — tesoreros of the delegation if `destinatario` is `"delegacion"`, gestor_central users (global) if it's `"oficina_tecnica"` — same pool as the email recipients. Resolved via `perfil`, which any authenticated user can read (`membresia` is readable by any authenticated user too)
- **Isolation**: every aviso belongs to a delegation; RLS only grants access to `membresia` holders of that delegation, so delegation A never sees B's notes
- **Unread**: `aviso_lectura` holds one row per (aviso, user); the badge counts avisos with no receipt for the current user
- **Email**: `POST /api/avisos/notificar` sends it with Resend (needs `RESEND_API_KEY`) to the treasurers of the delegation or to all central managers, never to the author
- **Panel tabs**: filtered by the aviso's `destinatario`, not by who wrote it — "Para vosotros/nosotros" (directed to the delegation) and "Enviados"/"Pedido a la oficina" (directed to oficina técnica) are the same two buckets, worded differently depending on `miLado`; "Hechas" is the completed/archived history
- **UI**: floating 44px button bottom-right, mounted once in `components/app-layout.tsx` (`components/avisos/`), opens with ⌘/Ctrl+I. On mobile the panel becomes a full-screen overlay (not a route) so closing it returns to the exact same page
- **Types/service/hook**: `lib/types/avisos.ts`, `lib/services/avisos.ts`, `hooks/use-avisos.ts`

### Invoices by email + AI reading (Facturas)

Invoices reach the delegation's inbox in three ways — dragged into the bandeja,
attached to a movement, or **emailed** to
`facturas+<alias>@movimientoconsolacion.com` — and all three end up in the same
place, read by the same code (`plans/022`, `docs/FACTURAS_EMAIL_IA.md`).

- **Address → delegation**: `delegacion.alias_email` (`scripts/066`). The parser
  accepts `facturas+alias@`, `facturas-alias@` and `alias@facturas.…`, and also
  reads forwarding headers, because a forwarded mail only keeps the original
  recipient there. Falls back to `codigo`.
- **The webhook is the only unauthenticated entrance to the app**: svix
  HMAC-SHA256 verified by hand, 5-minute window, 503 when
  `RESEND_WEBHOOK_SECRET` is unset (fail closed). `factura_email` gives
  idempotency (Resend retries) and diagnosis.
- **Everything lands in `bandeja`** and nothing is ever auto-reconciled.
- **The AI suggests, it does not decide.** Transcription fields (número, fecha,
  importe, concepto) are written **only when empty**; the supplier is linked on
  an exact NIF/name match and otherwise created as a **global** proveedor
  (`scripts/061`), which the `factura_adoptar_contacto` trigger then adopts for
  the delegation; **the category is never applied automatically** — it waits in `datos_ia` until someone accepts it, which is
  what writes `factura.categoria_id` and propagates it to the movement.
- **La categoría que se sugiere no siempre es la de la IA.** Si la mayoría de los
  movimientos de alrededor de la fecha de la factura van a una misma actividad,
  manda esa (`useCategoriaEntorno` + `getCategoriaDominanteCerca()`) y la de la
  IA se esconde: aquí el gasto va por temporadas —todo junio es del campamento de
  julio, lo diga o no el papel—. Solo se propone con bastantes movimientos en la
  ventana y mayoría clara; una sugerencia floja es peor que ninguna porque se
  acepta sin mirar. Es la primera piedra de la autocategorización.
- **The document is untrusted input.** One `generateContent` call with a
  `responseSchema` and no tools; every field re-validated in
  `lib/utils/facturas-ia.ts`, and the category must exist in the list that was
  handed to the model. There is no schema output that can reconcile or delete
  anything.
- AI extraction runs in `after()` from the webhook so the response stays fast.
- **`generationConfig.responseSchema` is not JSON Schema.** It is the OpenAPI
  3.0 subset, where nullability is `nullable: true` and `type: ["string",
  "null"]` is a flat 400 — one that says nothing about the model, so it reads
  exactly like a wrong `GEMINI_MODEL`. Write schemas as JSON Schema and let
  `aEsquemaGemini()` translate them; it also drops the keywords the subset does
  not know (`additionalProperties`, `$schema`…), which are another 400.

### Facturas: la pantalla

Rellenar una factura es copiar de un documento a un formulario, así que se ven
los dos a la vez: `factura-workspace.tsx` pone el documento a la izquierda —el
visor **del navegador**, en un `iframe` sobre la URL firmada, que ya sabe hacer
zoom, buscar e imprimir— y `factura-panel.tsx` a la derecha. En móvil solo el
panel.

Lo que conviene no deshacer:

- **Los buckets son privados**: todo lo que pinte un archivo pasa por
  `getSignedFileUrl()` (`lib/utils/signed-file-url.ts`, con caché de 4 min).
  `archivo_adjunto.url_publica` existe por historia y **no carga**.
- Las miniaturas de PDF son la primera página rasterizada con pdf.js
  (`lib/utils/pdf-preview.ts`), cargado con `import()` dinámico solo cuando hay
  un PDF. Un `iframe` encogido no vale: enseña el visor, no el documento.
- El orden del panel es datos → vincular con el banco → notas → documento. El
  documento va al final porque ya se está viendo a la izquierda.
- **El importe de una factura se guarda siempre en positivo** (es lo que hay
  que pagar, no un apunte con signo: en negativo el pendiente se acota a 0 y la
  búsqueda de candidatos deja de funcionar) y se pinta con `FacturaImporte`,
  que colorea por estado. `AmountDisplay` colorea por signo, que es correcto
  para un movimiento y engañoso aquí: pintaba de verde una factura sin pagar.
- **Confirmar es lo que saca una factura de la bandeja** (`estado` pasa a
  `sin_pagar`). Mientras está en la bandeja es "un papel que ha llegado"; la IA
  rellena pero no da nada por bueno.
- **El panel va dentro de un contenedor con `overflow-hidden`**, así que
  cualquier hijo que no pueda encoger (una rejilla de dos inputs, una fila de
  botones) no desborda: corta el panel por la derecha, sin barra que lo delate.
  De ahí los `min-w-0` de `factura-panel.tsx` y `factura-datos-fields.tsx`, y el
  `[&>div>div]:!block` sobre el `ScrollArea` (Radix mete dentro un
  `display: table` que crece con su contenido).
- **En móvil el documento se enseña dentro de la app** (`factura-visor-dialog.tsx`,
  `z-[90]`), no en una pestaña nueva: la URL firmada tarda en llegar y para
  entonces el `window.open` ya no cuenta como gesto del usuario, así que Chrome
  lo bloquea y el botón parece roto (el de descargar funcionaba porque no abre
  ventana). El botón de pestaña nueva sigue estando, con el visor como red si
  el navegador la bloquea.
- **El foco al abrir va siempre al concepto.** Enfocar "el primer campo que
  falte" suena más listo, pero el cursor caía en un sitio distinto en cada
  factura y había que mirar dónde antes de escribir.
- **El concepto de una factura y el de su movimiento son el mismo texto.** Al
  vincular gana el que se editó más tarde (`conceptoMasReciente`, que necesita
  `movimiento.actualizado_en` de scripts/067), y después editar cualquiera de
  los dos actualiza el otro (`updateFactura` / `updateMovimiento`).
- **Los menús que se abren desde el panel necesitan `z-[80]`**: el workspace va
  en `z-[60]` y un popover con el `z-50` de serie se dibuja por debajo, lo que
  desde fuera parece que el botón no hace nada.

### Conciliar: cuándo se puede afirmar "fijo que es este"

El importe y la fecha no bastan. Mercadona y Amazon son los dos proveedores que
más apuntes generan, así que es normal que el mismo día haya un pago de uno por
el importe exacto de la factura del otro, y ahí el emparejamiento automático se
equivocaba con toda la seguridad del mundo.

`lib/utils/facturas-matching.ts` mira además el texto del movimiento, con dos
niveles de exigencia distintos y a propósito:

- **Un proveedor cualquiera**: encontrar su nombre en el concepto suma, no
  encontrarlo no resta. El extracto casi nunca trae el nombre del proveedor
  pequeño, así que del silencio no se puede concluir nada.
- **Una cadena de `CADENAS_EN_EXTRACTO`** (Mercadona, Amazon, Carrefour…): sale
  en el extracto casi siempre y casi siempre igual, así que aquí sí se concluye.
  Ver **otra** cadena en el concepto marca `otroProveedorEnConcepto` y eso
  **nunca** es match directo, por mucho que el importe cuadre al céntimo — ni en
  la web, ni en `conciliar_facturas` con `aplicar: true`.

Cuando las sugerencias no traen el bueno hay una **búsqueda a mano** en el mismo
sitio: `buscarMovimientosParaVincular()` pagina de diez en diez desde la fecha de
la factura, hacia atrás o hacia delante, con filtro de texto (y el panel se
ensancha mientras dura). Y al revés: un movimiento que cuadra clavado pero **ya
tiene factura** no se ofrece como candidato, se enseña en rojo
(`findMovimientosVinculadosSimilares()`), porque casi siempre significa que la
factura abierta es un duplicado del mismo papel.

Los patrones se comparan por palabras completas (`dia` no se cuela dentro de
"diagonal") y sobre el nombre normalizado con `normalizarClaveProveedor()`, el
mismo que impide que existan dos Mercadonas. Añadir una cadena es una línea;
añadir una que no aparezca literalmente en los extractos sí haría daño, porque
convierte el silencio en un descarte.
### Pagos MCM y facturas: el ticket que alguien adelantó

Aniceto paga un ticket del Consum de su bolsillo. Son **dos hechos distintos** y
la app guarda los dos por separado (`scripts/070`):

- el papel es una **factura del Consum** — su `contacto_id` es el proveedor, se
  lee con IA, cuenta para el saldo de Consum y se concilia como cualquier otra;
- el dinero **se le debe a Aniceto** — eso es el `pago_mcm`, con su contacto.

El puente es `factura.pago_mcm_id` (N facturas → 1 pago: un reembolso trae
varios tickets), `ON DELETE SET NULL` porque borrar el reembolso no puede
llevarse el documento. Meter a Aniceto como contacto de la factura rompería el
saldo por proveedor y el emparejamiento por nombre — no se hace.

- **La puerta es el tipo de cálculo "Tickets"**: ahí el formulario del pago
  enseña una zona de arrastre grande (`pago-mcm-tickets.tsx`), igual que la
  bandeja. En los demás tipos sigue estando la subida pequeña de
  "Justificantes", que es un adjunto suelto y no crea factura.
- Los tickets se suben **antes de que el pago exista**: nacen sin `pago_mcm_id`
  y `asignarAPago()` los engancha al guardar. Si se cancela a medias el
  documento se queda en la bandeja, que es donde tiene que estar.
- **El importe del pago se rellena con la suma de los tickets solo si está
  vacío**, y solo cuando la suma cambia: quien teclea una cifra manda.
- **Al saldar el pago con un movimiento del banco, su factura se concilia con
  ese mismo movimiento** (`conciliarFacturasDePagoConMovimiento`), y se suelta
  al desvincular. Solo con **un** ticket: `movimiento.factura_id` admite una
  factura por movimiento, y elegir una de cinco al azar sería peor que no tocar
  nada.
- En el panel de facturas esto es **una línea**, no un bloque ("Lo adelantó
  Aniceto · pago MCM de 24,30 €", con enlace a `/pagos-mcm?pago=<id>`): pasa
  pocas veces y el protagonista sigue siendo el proveedor.
- La regla de la casa, para saber por dónde entrar: **a Facturas si es un papel
  ya pagado que hay que conciliar con el banco; a Pagos MCM si es dinero que hay
  que devolverle a alguien de dentro.**

### Proveedores (interdelegacionales) y sus logos

Los **proveedores** (`contacto.tipo = 'proveedor'`) son fichas de toda la
organización: `es_global = true`, `delegacion_id = null`, una sola "Mercadona"
para las 18 delegaciones. **Personas MCM y destinatarios MCM NO**: siguen siendo
privados de su delegación porque contienen datos personales.

Qué vive dónde:

| Dato | Tabla | Por qué |
|------|-------|---------|
| nombre, CIF/NIF, IBAN, `dominio`, `logo_url`, email, teléfono, dirección | `contacto` | Son del proveedor, no de la relación. Cualquier tesorero puede corregirlos y se lo ahorra a las demás delegaciones |
| `alias`, `notas`, `categoria_id_predeterminada`, `archivado` | `contacto_delegacion` | Son de cada delegación. Una ficha global no puede apuntar a una categoría de una delegación concreta |

Se lee con los helpers de `lib/types/database.ts`: `nombreEfectivoContacto()`,
`archivadoEfectivoContacto()`, `categoriaPredeterminadaEfectiva()`,
`notasEfectivasContacto()` — mismo patrón que `CategoriaConOrdenEfectivo`.
**Nunca leas `contacto.categoria_id_predeterminada` ni `contacto.archivado`
directamente** para un proveedor: te saltarías la sobrescritura de la delegación.

Reglas que están en la base de datos (scripts `061`–`063`) y no en la app, porque
hay cuatro caminos de escritura (web, API externa, MCP e importación de Excel):

- `clave_normalizada` la calcula un trigger con `mcm_clave_proveedor()`, y un
  índice único sobre ella para proveedores globales hace **imposible** tener dos
  Mercadonas. `normalizarClaveProveedor()` en `lib/utils/proveedor-logo.ts` es su
  equivalente en TS, pero solo para buscar dominios y sugerir coincidencias: la
  autoridad es la base de datos.
- Vincular un contacto global a un movimiento o factura **lo adopta solo**
  (`contacto_adoptar_al_vincular`).
- **Borrar un proveedor que usan varias delegaciones se rechaza**: las FK son
  `ON DELETE SET NULL`, así que habría dejado sin proveedor los movimientos de
  las demás en silencio. Para dejar de verlo está archivarlo, que es por
  delegación.
- `contacto_uso_delegaciones` es una vista con `security_invoker = off` a
  propósito: expone solo un recuento por contacto, porque la RLS de
  `contacto_delegacion` haría que saliera siempre 0 ó 1.

**Visibilidad**: `getContactosByDelegacion()` devuelve los contactos propios más
los globales adoptados, y con `incluirCatalogo: true` añade los globales que la
delegación no usa, marcados `en_catalogo`. Ese catálogo es lo que evita
duplicados: aparece en el selector de contacto y al buscar en Contactos, y
elegirlo lo adopta en el mismo gesto. Consulta desde `contacto_delegacion`, no
desde `contacto` con un filtro sobre el embebido: filtrando por dentro podría
llegar la fila de adopción de otra delegación.

**Logos**: se descargan una vez en el servidor de la web del proveedor y se
guardan en el bucket `logos`; nunca se enlaza a un servicio externo desde la
interfaz. La cadena de fuentes es unavatar → DuckDuckGo → Google s2 →
`/apple-touch-icon.png` (Clearbit está cerrada; no la añadas). El dominio sale de
la ficha, del catálogo `DOMINIOS_CONOCIDOS`, o de adivinarlo por el nombre —esto
último **solo** cuando alguien pulsa el botón y ve el resultado, porque un dominio
inventado podría colarle a un proveedor el logo de otra empresa. Un logo con
`logo_fuente = 'manual'` no lo sobrescribe nunca el proceso automático.

Al pintar, basta con `EntityAvatar` y su prop `logoUrl`: los cuatro sitios que
dibujan un contacto ya pasan por él. En Movimientos el logo va como insignia
**sobre** el círculo de la cuenta, no en su lugar, porque ese círculo dice de qué
cuenta sale el dinero y además es el único sitio desde el que se selecciona.

**Saldo por proveedor**: `get_saldo_por_contacto(delegacion, desde, hasta,
categorias[])` + `components/contactos/proveedores-saldos.tsx` (conmutador
"Agenda / Saldos" en la pestaña de proveedores). Como el resto de RPC de
agregación llama a `assert_delegacion_member`, así que **no sirve desde la API
externa ni el MCP**: ahí hay que agregar en JS, como `lib/api/resumen.ts`.

### Subvenciones (solo gestores centrales)

Sustituye el Excel "Plan Subvenciones" de la oficina técnica (`scripts/071`,
`072`; la importación de ese Excel es `scripts/073`). Responde a dos preguntas:
**qué subvenciones hay cada año y en qué punto están**, y **qué gastos se han
usado en cuál, y cuánto de cada uno**.

- **Una subvención no es de una delegación**: no tiene `delegacion_id` propio
  de pertenencia. `solicitante` es quién la pide ("AJ", "Castellón", "ECE"…) y
  `delegacion_id` solo se rellena cuando el solicitante es una delegación. Los
  gastos vienen de cualquier delegación. `useSubvenciones()` no depende de la
  delegación seleccionada.
- **Un gasto se puede repartir entre subvenciones**, cada una con su
  `importe_imputado` (en positivo). La suma no puede pasar de
  `abs(movimiento.importe)`: lo impide el trigger
  `mcm_subvencion_movimiento_reparto` (072), que bloquea el movimiento con
  `FOR UPDATE` para que dos imputaciones a la vez no se pasen, y que sin
  importe imputa **todo lo que quede libre**. Es la regla de la casa y está en
  la base de datos porque web, API y MCP imputan.
- **Imputar desde Movimientos** (barra de selección, botón «Subvención», solo
  `isAdmin`): cada movimiento entra por lo que le queda libre o por un % de su
  importe, sin pasar de lo libre (`repartirAsignacion()`). Lo que ya está
  entero en otra **no se mueve**: bajarle la parte a otra subvención es un
  gesto propio. Después, cada parte se ajusta en la ficha con
  `ImputacionEditor` (€ o %).
- **Financiador** es tabla propia (`financiador`), porque se repite cada año.
  `ambito` da el grupo de la lista (Generalitat arriba, lo local y lo raro
  abajo: `FINANCIADOR_AMBITOS`) y `orden` el puesto dentro del grupo.
- **Estados**: los diez del Excel, en su orden (`SUBVENCION_ESTADO_INFO.paso`),
  con los colores de su desplegable. `ejercicio = NULL` es "Para estudiar".
  **La lista va siempre por años** (una pestaña por ejercicio, sin "Todas"):
  mezclar años hace que los totales no signifiquen nada. Buscar algo que está
  en otro año ofrece saltar a él.
  `justificacion_completa` ("J") va aparte del estado a propósito. No se bloquea
  nada por estado.
- **Lo menor se pliega** ("Más detalles"): nombre oficial de la convocatoria,
  expediente, fechas secundarias y enlaces. En el Excel iban agrupados con "+".
- **Se edita en el sitio, no en un formulario**: el estado y los tres importes
  en la fila de la lista, y todo en la ficha (`campos-inline.tsx`: Enter o
  salir guarda, Esc deja lo que había). Guarda `useGuardarSubvencion()`:
  optimista en la caché de la lista **y** en la de la ficha, vuelve atrás si
  falla, y el estado y los importes sacan un aviso con "Deshacer". El
  formulario queda para crear y para "Repetir en N+1".
- **La ficha se abre en una hoja lateral amplia** (`subvencion-sheet.tsx`), no
  en un diálogo: se cambia algo y se pasa a la siguiente sin perder el sitio.
  La página `/subvenciones/[id]` es la misma ficha a la izquierda y los
  movimientos a la derecha, que en una hoja no caben. El año y la ficha abierta
  van en la URL (`?anio=2026&s=<id>`, con `history.replaceState`).
- **La lista es una tabla por grupo**, no tarjetas: un contenedor por ámbito
  con su franja de cabecera (y subtotales bajo cada columna) y filas separadas
  por `divide-y`. **Sin banda de color a la izquierda** (design.md §5.15): el
  color del estado va en su pastilla.
- **La fila entera abre la hoja y a la vez lleva controles**: el nombre es un
  botón cuyo `::after` cubre la fila, y el estado y los importes van encima con
  `relative z-10`. Nada de `ListRow onClick` aquí: meterían botones dentro de
  un `role="button"`.
- **Lo imputado no se compara con lo concedido.** Buena parte de la
  justificación se hace fuera de la app, así que un "% de lo concedido" casi
  nunca llegaría al 100 % y asustaría sin motivo. Se enseña "Imputado en MCM
  Bank" en euros y movimientos, y nada más.
- **El código lleva el color del Excel** (`CodigoSubvencion`): por reglas de
  prefijo en `colorPorReglas()` (GVA rojo, IVAJ negro, DIP rojo relleno, Ayto
  CS verde…) salvo que se elija a mano en la ficha (paleta), que se guarda en
  `subvencion.color` (scripts/075) como **clave de la paleta**, no como hex:
  el modo oscuro lo resuelve `COLORES_SUBVENCION`.
- **El resumen del año filtra**: estado y financiador son dos facetas
  (barra partida + pastillas) que se combinan y van a todo lo ancho de la
  tarjeta, con pastillas pequeñas y el nombre corto del financiador (lo común
  de sus códigos: "GVA Part", "DIP", "Ayto CS") para que con los de un año
  normal quepan en una línea. **Los financiadores se miden en euros, los
  estados en número**: un IVAJ de 67.000 € no puede pesar en la barra lo
  mismo que una de 2.000. El importe es `importeEnJuego()` —lo concedido si
  está confirmada; si no, lo solicitado; nada si se rechazó o se renunció—,
  porque solo con lo confirmado desaparecía lo pendiente de resolver. El botón
  «Gráfico» abre un donut (`subvenciones-grafico-dialog.tsx`) por financiador
  (de entrada **concedido**; también solicitado) o por estado (de entrada
  cuántas), que filtra la misma lista. En el donut no hay "en juego": sumado
  daba una cifra que nadie sabía de dónde salía. **Pasar por encima dice
  cuáles son** (`ListaSubvencionesMini`, en pastillas, trozos de barra,
  porciones y leyenda): "1 Renunciamos" no sirve sin saber que es Ayto CS Cul.
  Debajo del donut van las que deja pasar el filtro, y cada una **se abre en la
  hoja lateral por encima del diálogo** (la hoja va en `z-[60]` y Radix deja
  que la capa de arriba mande: Esc cierra la hoja y se vuelve al gráfico). Cada financiador
  lleva el color del código de sus subvenciones (`coloresFinanciadores()`), y
  si varios comparten color —los cuatro GVA— cada uno su tono, alternando
  oscuro y claro (`TONOS_SUBVENCION`, comprobado contra daltonismo). Se calcula
  sobre todos los años para que un financiador no cambie de tono con la
  pestaña.
- **Los colores de estado viven en `SUBVENCION_ESTADO_INFO`** (punto,
  pastilla). Se generan porque `tailwind.config.ts` escanea `lib/`, `hooks/` y
  `contexts/`; antes no lo hacía y una clase que solo salía en `lib/utils`
  desaparecía sin avisar.
- **Borrar un movimiento imputado se rechaza** (trigger
  `movimiento_en_subvencion_no_se_borra`, FK `RESTRICT`) con el nombre de la
  subvención en el mensaje.
- **RLS: solo `is_gestor_central()`** en las tres tablas. La vista
  `subvencion_resumen` es `security_invoker = on` y suma **lo imputado**, no el
  importe entero de los movimientos.
- La ficha copia ids (líneas, comas o JSON) y descarga un Excel con id, importe
  e imputado. API: `GET /api/v1/subvenciones[/{id}]`, `POST`/`DELETE
  /api/v1/subvenciones/{id}/movimientos`; MCP: `listar_subvenciones`,
  `obtener_subvencion`, `imputar_movimientos_subvencion`,
  `quitar_movimientos_subvencion`. Imputar por API va de uno en uno para que el
  que no cabe vaya a `errores` y el resto entre.
- Lógica pura en `lib/utils/subvenciones.ts`; cliente en
  `lib/services/subvenciones.ts`; núcleo de API en `lib/api/subvenciones.ts`.

### File Uploads
- Files uploaded to Supabase Storage buckets
- Metadata tracked in `movimiento_archivo` table
- Use `file-service.ts` for upload/download operations
- Support for invoices (`es_factura` flag) and multiple attachments per transaction
- UI components: `file-dropzone.tsx`, `file-attachment-dropzone.tsx`, `transaction-files.tsx`

## File Structure & Aliases

The project uses `@/*` import alias mapping to root directory:
```typescript
import { supabase } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
```

Always prefer absolute imports with `@/` over relative imports (`../../`).

### Key Directories
```
app/                        # Next.js App Router pages
  auth/                     # Login, sign-up, callback, error pages
  (app)/                    # Authenticated pages (layout with sidebar/topbar): dashboard, transacciones, cuentas,
                            # categorias, contactos, facturas, pagos-mcm, informes, subvenciones, configuracion,
                            # propuestas, resumen, balance, analisis
  oauth/                    # OAuth consent screen for MCP connectors
  docs/api/                 # Human-readable API docs
  api/                      # API routes (admin, avisos, bank-sync, contactos, facturas, google, informes, mcp,
                            # oauth, v1, well-known, supabase-sanity…)
components/                 # Reusable React components
  ui/                       # 43 UI primitives (Radix UI + custom styling), incl. PageHeader,
                             # FilterTabs, ListRow (+ ListHeaderRow), ActionMenu, FileThumbnail
  auth/                     # Login/sign-up forms, animated background
  dashboard/                # Dashboard widgets (overview, charts, trends, insights)
  transactions/             # Transaction management (24 components: forms, tables, filters, import)
  cuentas/                  # Account management (manager, edit form, delete dialog)
  categories/               # Category management (list, edit form, delete dialog)
  improvement-proposals/    # Proposals system (board, cards, comments, creation)
  avisos/                   # Notices & tasks (floating widget, panel, composer, item)
  configuracion/            # Configuration page (config-page.tsx, Enable Banking health, MCP connections, memoria template)
  contactos/, facturas/, pagos-mcm/, informes/, subvenciones/   # One folder per module
lib/                        # Business logic, utilities, types
  supabase/                 # Supabase clients (client, server, admin, middleware, redirect)
  services/                 # Data service layer (database, server-database, file-service, avisos)
  api/                      # Shared core of the external API + MCP server (see below)
  mcp/                      # MCP protocol layer (protocol, args, tools, server)
  types/                    # TypeScript types (database.ts, improvement-proposals.ts)
  utils/                    # Utilities (format, category-colors, export-to-excel, date-input, etc.)
  db/                       # Query execution and telemetry (query.ts, telemetry.ts)
  actions/                  # Server actions (auth.ts)
contexts/                   # React Context providers (auth, delegation, query, app-providers)
hooks/                      # Custom React hooks (about 40: data, state, helpers)
public/                     # Static assets (logos, bank-logos/)
scripts/                    # SQL migrations and debug utilities
docs/                       # End-user documentation in Spanish
```

### App Routes
| Route | Purpose |
|-------|---------|
| `/` | Dashboard with financial overview |
| `/transacciones` | Transaction management (protected) |
| `/transacciones/eliminados` | Deleted movements, with who and when, and a button to recover them |
| `/cuentas` | Account management (protected) |
| `/categorias` | Category management (protected) |
| `/configuracion` | Settings and configuration |
| `/contactos`, `/facturas`, `/pagos-mcm`, `/informes` | Contacts, invoices, MCM payments, annual reports |
| `/resumen`, `/balance`, `/analisis` | Dashboard sub-pages |
| `/propuestas` | Improvement proposals |
| `/auth/login` | Login page |
| `/auth/sign-up` | Registration page |
| `/auth/callback` | OAuth callback |
| `/subvenciones`, `/subvenciones/[id]` | Grants and their imputed movements (gestor_central only) |
| `/info`, `/info/horizontal` | Public static infographic "Subvenciones de un vistazo" (`public/info/`: `index.html` vertical web + PDF source, `horizontal.html` 16:9 canvas; the `.md` is the editable text; PDFs + 4K PNG via `node scripts/infografia/generar-pdf.mjs`; `subir-drive.mjs` replaces them in the Drive folder with the `GOOGLE_SA_*` service account). Rewrites in `next.config.mjs` |
| `/api/avisos/notificar` | Sends a notice/task by email via Resend |
| `/api/facturas/entrantes` | Resend inbound webhook: the per-delegation invoice mailbox |
| `/api/facturas/ia` | Reads an invoice with AI / accepts its category suggestion (session-authenticated) |
| `/api/contactos/[id]/logo` | POST finds a provider's logo on its website, PUT uploads one by hand, DELETE removes it |
| `/api/admin/users` | Admin user management API |
| `/api/supabase-sanity` | Supabase health check API |
| `/api/v1/*` | External REST API (see below) |
| `/api/mcp` | MCP server (JSON-RPC over HTTP) |
| `/api/v1/openapi.json`, `/docs/api`, `/llms.txt` | Machine- and human-readable API docs |

All non-auth routes use `<AppLayout>` for consistent navigation (sidebar + topbar).

## External API and MCP server

`/api/v1/*` (REST) and `/api/mcp` (MCP) are two front doors onto the **same**
core in `lib/api/`. Anything doable through one is doable through the other, and
neither route handler contains business logic — they parse input, check the key,
and call the core. Add a capability once, in `lib/api/`, then expose it in both.

Both are aimed at central-office admins who work across **all** delegations, so
they use the **admin (service role) client** and bypass RLS. Everything is
scoped explicitly in the query instead: `resolveAmbitoDelegaciones()` returns
`null` for "all delegations" and a resolved list otherwise.

| Module | Responsibility |
|--------|----------------|
| `lib/api/external-auth.ts` | API-key check with two scopes: `MCM_API_KEY` (read+write), `MCM_API_KEY_READONLY` and `CRON_SECRET` (read only) |
| `lib/api/actor.ts` | Resolves the real user that signs each write (`usuario_email` → `x-mcm-usuario-email` → `MCM_API_USER_EMAIL`). Never picks an arbitrary user |
| `lib/api/delegaciones.ts` | Natural-language delegation lookup ("Sevilla", "MCM-SEV", UUID); ambiguity returns the candidates |
| `lib/api/catalogos.ts` | Cached cuenta/categoria/contacto maps, joined in memory instead of embedded in every query; also creates contacts (global for proveedores, delegation-scoped for personas/destinatarios) |
| `lib/api/movimientos-public.ts` | Movement search (multi-delegation, with whole-set totals), fetch and update |
| `lib/api/ficha-movimiento.ts` | One-call movement dossier (`/movimientos/{id}/ficha`): movement + linked invoice + compared amounts + files with signed URLs. Built for Apps Script / Sheets → Drive (`docs/snippets/apps-script-ficha-movimiento.gs`) |
| `lib/api/facturas.ts` | Invoice CRUD, linking, and the scoring used to reconcile invoices against movements |
| `lib/api/factura-ia.ts` | Reads an invoice document with Gemini, validates every field, fills only the empty ones |
| `lib/api/facturas-email.ts` | Per-delegation invoice mailbox: svix signature check, address→delegation, attachments → invoices |
| `lib/api/gemini.ts` | Minimal Gemini client (one REST call, structured output, no SDK) |
| `lib/api/avisos.ts` | Notices and tasks, including the email notification |
| `lib/api/pagos.ts` | MCM payments (reimbursements): read, and create/update for the `manual` calculation type only — gasoline calculations stay app-only |
| `lib/api/archivos.ts` | Base64 upload to Storage + registration, signed URLs, deletion |
| `lib/api/resumen.ts` | Per-delegation financial rollup |
| `lib/api/subvenciones.ts` | Grants, their imputed movements, and imputing/removing movements |
| `lib/api/errors.ts` | `ApiError` with HTTP status; unexpected errors are logged in full and truncated to one line in the response |
| `lib/api/route-helpers.ts` | `conApi()` wrapper: auth + query parsing + `{ ok: true, ... }` shape |
| `lib/mcp/tools.ts` | The 38 MCP tools, each a thin wrapper over `lib/api/` |
| `lib/mcp/auth.ts` | Accepts either an API key or an OAuth access token; OAuth pins the acting user |
| `lib/oauth/` | OAuth 2.1 authorization server: config, PKCE, DB-backed store, authorize-request validation |

### OAuth for claude.ai connectors

claude.ai custom connectors cannot send a static header, so `/api/mcp` is also
an OAuth 2.1 authorization server (`scripts/058_mcp_oauth.sql` adds the three
tables). The payoff is bigger than the web: each admin signs in as themselves,
so writes are attributed to the real person and `MCM_API_USER_EMAIL` becomes
unnecessary.

The discovery chain is what makes a connector self-configure: `/api/mcp` answers
401 with `WWW-Authenticate: ... resource_metadata=...` →
`/.well-known/oauth-protected-resource` → `/.well-known/oauth-authorization-server`
→ dynamic registration → consent → token. Those `.well-known` paths are
**rewrites** in `next.config.mjs`: Next's router ignores dot-prefixed folders,
so the handlers live under `app/api/well-known/`.

Rules this code keeps, and that a change must not break:

- **PKCE S256 only, no client secrets.** Clients are public apps; PKCE is the
  only thing binding a code to whoever requested it.
- **Exact `redirect_uri` match.** On a client/redirect failure the page renders
  an error instead of redirecting — redirecting to an unvalidated destination is
  the classic OAuth hole. `lib/oauth/autorizacion.ts` encodes that as
  fatal-vs-redirigible, and both the page and the POST run the same validator.
- **Only `gestor_central` may consent** — the MCP server bypasses RLS across all
  delegations.
  A token stops working as soon as its user is no longer `gestor_central`.
- **https redirect URIs only to claude.ai / claude.com** (plus `MCP_OAUTH_REDIRECT_HOSTS`),
  checked at registration and again at authorize; the consent screen shows the return host.
- **Codes are single-use; refresh tokens rotate.** Reuse of either revokes every
  token for that client+user.
- **Only SHA-256 of codes/tokens is stored.** The three tables have RLS on with
  no policies: service role only.
- With an OAuth token, `actorForzado` pins the user and tool arguments cannot
  override authorship. With an API key, `usuario_email` still applies.

Conventions worth keeping:

- **Never write through the aggregation RPCs** (`get_financial_summary`,
  `get_saldos_por_cuenta`…): they call `assert_delegacion_member`, which checks
  `auth.uid()` and therefore always fails for the service role. Aggregate in JS
  (paged, ordered by `id` so pages don't overlap) as `lib/api/resumen.ts` does.
- **Client-only modules stay out**: `lib/services/database.ts` and
  `file-service.ts` are `"use client"`. Server equivalents live in `lib/api/`.
- **Paged aggregation must order by a unique column.** Ordering by `fecha`
  makes rows repeat or vanish across pages and the totals come out wrong.
- **Error messages are read by models too.** Say what is missing and put the
  valid values or the candidates in `detalles` so the caller can self-correct.
- API-uploaded files cap at 3 MB (Vercel's ~4.5 MB request body, +33% for
  base64); the app's own limit is still 20 MB.

Docs: `docs/manual/21.-api-externa-solo-pros.md`,
`docs/manual/22.-servidor-mcp.md`, `docs/API_PRUEBA_RAPIDA.md`.

## Styling Conventions

> **Lee `design.md` (raíz del repo) antes de tocar cualquier cosa visual.** Es el sistema de
> diseño compartido por las cuatro apps MCM (`mcmbank`, `mcmrecursos`, `mcmshop`,
> `mcmvotaciones`): color, tipografía, espacio, movimiento, estados de acción, patrón de
> deshacer, accesibilidad, microcopia y la lista de anti-defaults. Su §7 describe esta app en
> concreto y su §8 apunta a `design-plans/`, donde está la deuda de diseño con planes
> ejecutables. Lo de aquí abajo es el resumen operativo; en caso de conflicto manda `design.md`.


- **Tailwind CSS 3** for all styling with class-based dark mode
- Use `cn()` utility from `@/lib/utils` to merge className strings:
  ```typescript
  import { cn } from "@/lib/utils"
  <div className={cn("base-class", condition && "conditional-class")} />
  ```
- Component library: Radix UI primitives + custom styling (shadcn/ui pattern via `components.json`)
- Dark mode support via `next-themes` with system preference detection
- Color system for accounts and categories using Tailwind color names (`lib/utils/category-colors.ts`)
- **Status colours are tokens, not Tailwind names**: `text-ok` / `text-warn` / `text-bad` for text,
  `bg-ok-fill` / `bg-warn-fill` / `bg-bad-fill` for dots and tints (`/[0.14]` for opacity). They
  already switch in dark mode, so they need no `dark:` pair
- **In the UI it is always «movimiento», never «transacción»** (the route `/transacciones` and the
  code identifiers stay as they are)
- Icon library: `lucide-react`
- Toast notifications via `sonner`
- **Un `Popover` con una lista que se desplaza lleva `modal`** si puede abrirse dentro de un
  `Dialog` o `Sheet` (`ContactoSelector`, `CategorySelector`). El bloqueo de scroll del
  diálogo cancela la rueda y el dedo en todo lo que se portalea fuera de él, y la lista se
  queda quieta. Mover `scrollTop` a mano desde `onWheel` no sirve: React escucha la rueda
  en pasivo y antes de que el bloqueo actúe, así que nunca llega a ver el evento cancelado
- No hidden or truncated navigation labels on mobile (no `hidden sm:inline`, no `.slice(0, 3)` tab
  abbreviations): use `FilterTabs` (`components/ui/filter-tabs.tsx`), which scrolls horizontally
  instead of truncating

## Skills de diseño y animación

De Emil Kowalski (<https://aiforui.dev/skills>), en `.agents/skills/` (`.claude/skills/` son
enlaces). Actualizar: `npx skills@latest update -p --prune`.

**`design.md` manda sobre cualquier skill** (duraciones, curvas, componentes, anti-defaults).

Las curvas que traen las skills (`--ease-out`, `--ease-in-out`, `--ease-drawer`) son las de
`design.md` §3.4 con otro nombre: usa `--ease-brio`, `--ease-vaiven` y `--ease-cajon`, y si el
CSS aún no las tiene, defínelas con esos nombres.

`make-interfaces-feel-better` (no es de Emil) solo si te pido pulir detalles estáticos: radios,
sombras, tipografía. Para animaciones manda `emil-design-eng`. `apple-design` es de consulta: sus
materiales translúcidos chocan con `design.md` §5.1.

### Úsalas sin preguntar

Di en una línea cuál vas a usar y por qué.

| Cuando… | Skill |
|---|---|
| vas a crear o cambiar una animación, transición o efecto al pulsar | `emil-design-eng`, **antes** de escribirlo |
| algo se arrastra o se desliza con el dedo, como una hoja que se cierra tirando | `gestures` |
| varias cosas se animan a la vez (lista escalonada, cambio de vista) | `choreograph` |
| vas a dar por terminado un cambio que toca animaciones | `improve-animations review`, solo sobre el diff. Con *Block*, arregla antes de entregar |
| una animación va a tirones, sobra o se rompe al pulsar rápido | `improve-animations` (`performance`, `remove` o `interrupt`) |
| algo salta al cargar o al actualizarse | `fix-layout-shift`, solo en ese punto |
| va bien en el ordenador y mal en el móvil | `mobile-native` |
| el trabajo es con toasts (Sonner) | `ask-sonner` |
| te describo un efecto que no sé nombrar | `animation-vocabulary` |
| pido algo **nuevo y grande**: una pantalla o un flujo sin patrón en esta app, en `design.md` §4 ni en las otras apps MCM | `ui-research`, **antes** de diseñar |

Un `hover` que solo cambia de color no cuenta como animación: no dispara `emil-design-eng` ni la revisión.
Si lo nuevo y grande no es de interfaz, investiga igual (documentación oficial y cómo está ya
resuelto en el repo) y cuéntamelo antes de construir.

### Pregunta antes

Una sola pregunta, diciendo qué harías y cuánto abarca:

- pasadas sobre varias pantallas o toda la app (`improve-animations audit` o `find`, o cualquier
  otra skill aplicada a todo);
- `break-ui` al terminar una pantalla nueva que pinta datos reales (nombres, importes, listas);
- `ui-research` para un módulo nuevo entero hecho con patrones conocidos, o si no está claro que lo
  nuevo sea tan grande;
- cualquiera que vaya a instalar dependencias o a dejar código de prueba en el repo.

Si ya lo he pedido con ese alcance, no vuelvas a preguntar.

### Solo si yo las pido

Su autor las bloquea para que no se disparen solas. Si encajan, sugiérelas en una línea; si te
digo que sí, lee su `SKILL.md` y síguelo.

- `/prototype`: no me decido y quiero ver varias versiones.
- `/pick-ui-library`: antes de meter una dependencia de interfaz.
- `/learn-taste`: al final de una sesión en la que te he corregido. Escribe en `design.md`, en
  minúsculas: no crees otro `DESIGN.md`. Si la regla va en §1–6, se cambia en los cuatro repos.
- `/find-me-a-prompt`: tengo tiempo y quiero ver qué merece la pena mejorar.
- `/ask-emil`: no sé cuál toca.

Los `/dsb-*` (repasos en masa), igual: solo si los pido.

### No uses ninguna

Para textos, bugs de lógica, datos, SQL, API o cambiar un color por su token. No las encadenes
por sistema ni repitas la misma revisión sobre el mismo diff.

## Code Style

- **TypeScript strict mode** enabled (target ES6, module ESNext)
- File naming: kebab-case (`transaction-table.tsx`)
- Components: PascalCase exports, functional components
- Variables/functions: camelCase
- 2-space indentation
- Linter: **oxlint** (`.oxlintrc.json`), traducción de la config de ESLint que había (`eslint-config-next` + reglas propias):
  - plugins `react` (incluye las reglas de hooks y del React Compiler), `nextjs`, `typescript`, `jsx-a11y`, `import`, `oxc`
  - `typescript/no-explicit-any`: off; `no-unused-vars`: warn (se ignora lo que empieza por `_`)
  - Las reglas del React Compiler (`set-state-in-effect`, `refs`, `purity`…) van en warn: oxlint las aplica más a fondo que el plugin de ESLint y saca casos que antes no salían
  - Los comentarios `eslint-disable` siguen valiendo (oxlint los entiende)
  - Ignora `.next/`, `scripts/`, `*.min.js`
- Tests: **Vitest** (`pnpm test`, `vitest.config.ts`), `*.test.ts` next to the code. Typecheck: `pnpm typecheck`. CI in `.github/workflows/ci.yml`

## Configuration Notes

- **`next.config.mjs`**: Turbopack root, images unoptimized, rewrites for `/info` and the OAuth `.well-known` documents. TypeScript errors are no longer ignored in the build
- **`components.json`**: shadcn/ui configuration with RSC enabled
- **Vercel Analytics**: Integrated via `@vercel/analytics`
- **Husky + lint-staged**: the `pre-commit` hook (`.husky/pre-commit`) runs `lint-staged`

## Environment Variables

Required in `.env.local`:
```bash
NEXT_PUBLIC_SUPABASE_URL="https://your-project.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="your-anon-key"
NEXT_PUBLIC_SITE_URL="http://localhost:3000"
NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL="http://localhost:3000/auth/callback"
```

Optional:
```bash
NEXT_PUBLIC_SKIP_PROFILE_CREATION=true  # Temporarily skip profile table creation
GEMINI_API_KEY=                         # AI reading of invoices (lib/api/factura-ia.ts)
RESEND_WEBHOOK_SECRET=                  # Invoice mailbox webhook signature
NEXT_PUBLIC_FACTURAS_EMAIL=facturas@movimientoconsolacion.com
```

**Security**: Never commit secrets. Only use `NEXT_PUBLIC_` prefix for client-safe variables. If a key is leaked, rotate it from the Supabase dashboard.

## Working with Transactions (Movimientos)

Transactions are the core data type. Key fields:
- `fecha`: Transaction date
- `concepto`: Description/concept
- `importe`: Amount (positive for income, negative for expenses)
- `categoria_id`: Category assignment
- `cuenta_id`: Account reference
- `ignorado`: Whether to exclude from reports
- `concepto_hash`: For duplicate detection during imports

Import flow uses Excel/CSV parsing (`lib/utils/export-to-excel.ts`) with guided column mapping UI (`components/transactions/transaction-import-panel.tsx`).

### Excel: `@e965/xlsx`, not `xlsx`

SheetJS stopped publishing to npm at 0.18.5, and that version carries the
prototype-pollution and ReDoS advisories fixed in 0.19.3/0.20.2. `@e965/xlsx` is
the same 0.20.3 the project used to pull from `cdn.sheetjs.com`, but from the
registry: integrity hash in the lockfile, and the build no longer depends on a
CDN being up. **Going back to plain `xlsx` is a downgrade into known CVEs.**

### Acciones en lote

Todo lo que actúa sobre la selección pasa por `ejecutarEnLote()`
(`transaction-manager.tsx`): tandas de diez con barra de progreso. No es un
detalle estético — con `Promise.all` de golpe no hay nada intermedio que contar,
y con doscientos seleccionados la barra se quedaba muda varios segundos sin que
se supiera si iba o se había colgado.

**Cambiar de filtro vacía la selección entera** y avisa. Podarla contra los
movimientos ya cargados descartaba en silencio lo seleccionado en páginas que
aún no habían llegado.

**"Falta factura" se apaga solo.** `factura_pendiente` es una marca manual, pero
en cuanto se vincula una factura deja de ser cierta. Lo apaga un trigger
(`scripts/068`), no la web, porque hay cuatro caminos que vinculan una factura:
la pantalla, la API externa, el MCP y el correo entrante. Solo apaga, nunca
enciende: que un movimiento necesite factura es un juicio de quien lleva las
cuentas.

**Un movimiento borrado no se pierde** (`scripts/079`). Un trigger lo copia a
`movimiento_eliminado` —fila, adjuntos, quién y cuándo— venga de donde venga el
borrado, y se recupera con «Deshacer» (12 s) o en `/transacciones/eliminados`.

- Es una tabla aparte y no una columna «eliminado»: los saldos, informes, API y
  MCP suman desde `movimiento` por decenas de sitios, y un filtro olvidado
  volvería a contarlo.
- Recuperar es siempre `mcm_restaurar_movimientos()`, nunca un `insert` desde el
  cliente: `concepto_hash` es calculada y Postgres rechaza la fila. Vuelve con su
  id, sus adjuntos y su pago MCM; lo que ya no exista vuelve vacío.
- La sincronización bancaria **no reimporta lo eliminado** (`syncCuenta`). Antes sí,
  si caía en la ventana de diez días.
- La app solo puede leer el archivo; nadie lo vacía desde la interfaz.

### Errores: `describirError()`

`lib/utils/describir-error.ts` enseña lo que trae el error de verdad — `message`,
`details`, `hint` y código de Postgres — asumiendo que sale feo. Un texto feo que
se puede copiar en un mensaje vale más que un "Error al guardar" que no dice
nada y deja el detalle en la consola de otra persona. Ojo: los errores de
PostgREST **no son `Error`**, son objetos planos, así que `instanceof Error` no
sirve para leerlos.

## PWA

La app es instalable: `public/site.webmanifest` (con iconos `any` **y**
`maskable` — con solo `maskable` Android no tiene icono plano que usar y lo
recorta mal), `public/sw.js` y `components/service-worker-register.tsx`, que
registra el worker tras la carga y **solo en producción** (en `dev` interfiere
con la recarga en caliente).

El service worker existe por dos motivos, y ninguno es funcionar sin conexión:
Chrome no ofrece instalar sin un `fetch` handler, y abrir la app sin cobertura
enseñaba el dinosaurio del navegador, que sin barra de direcciones parece que la
app está rota (`public/offline.html`).

**No cachea ni una sola respuesta de datos, a propósito.** Esto es tesorería: un
saldo de hace dos horas servido como si fuera de ahora es peor que un error de
red, porque nadie lo nota. Solo guarda la página de sin conexión y
`/_next/static/`, que lleva hash en la URL y por tanto no puede quedarse
obsoleto. `/sw.js` se sirve con `Cache-Control: max-age=0` desde
`next.config.mjs`: un service worker cacheado se queda para siempre y no hay
forma de desplegar un cambio.

## Common Workflows

### Adding a New Page
1. Create `app/your-page/page.tsx`
2. Wrap with `<AppLayout>` component for consistent navigation
3. Use delegation context if filtering by delegation
4. Add navigation link in `components/sidebar.tsx`

### Creating a New Database Query
1. Add method to `DatabaseService` (`lib/services/database.ts`) for client-side
2. Or `ServerDatabaseService` (`lib/services/server-database.ts`) for server-side
3. Create a custom hook in `hooks/` that uses the service
4. Handle loading, error, and empty states in UI

### Working with Categories
Always fetch categories using:
```typescript
const categorias = await DatabaseService.getCategoriasByDelegacion(delegacionId, {
  includeGlobal: true,    // Include global categories
  includeInactive: false, // Exclude inactive categories
})
```
This returns `CategoriaConOrdenEfectivo[]` with proper ordering and visibility.

### Adding a Database Migration
1. Create a new SQL file in `scripts/` with the next sequence number (e.g., `036_your_migration.sql`)
2. Update type definitions in `lib/types/database.ts` to match the new schema
3. Add corresponding service methods and hooks if needed

## Documentation

- **User manual**: `docs/manual/` (index in `docs/manual/SUMMARY.md`, which is what GitBook publishes). `docs/README.md` is the index of the whole `docs/` folder — manual on one side, technical notes on the other
- **Pending work (single backlog)**: `docs/ANALISIS_MEJORAS.md` — lo que queda por hacer, sin numerar y ordenado por prioridad. Al terminar algo se **borra** de ahí, no se marca
- **Technical docs**: listed in `docs/README.md` (`ENABLE_BANKING.md`, `FACTURAS_EMAIL_IA.md`, `NEXTJS_16_UPGRADE.md`…)
- **History (frozen, don't add to)**: `docs/ARCHIVO_MEJORAS.md` (análisis 2026 completo con su numeración original) y `docs/OPTIMIZACIONES_REALIZADAS.md` (rendimiento)
- **Design system**: `design.md` (root) — shared across the four MCM apps; §7 is Bank-specific
- **Design debt**: `design-plans/` — numbered, self-contained, executable plans with a status table
- **Agent guidelines**: `AGENTS.md` for contributor coding conventions (in Spanish)
- **README**: `README.md` for setup and quick start (in Spanish)

## Git Workflow

- Conventional commit messages preferred but not enforced: `feat(cuentas): add IBAN validation`
- Keep PRs focused; include screenshots for UI changes
- Reference issues in commits when applicable
