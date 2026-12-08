# DSB · repaso completo de MCM Bank

Modo `todas`, flujo **completo** en cada pantalla: `dsb-repaso-pulido-emil` → `dsb-repaso-antislop` → `dsb-repaso-detalles`.
Manda `design.md` (raíz). Plataforma: web (Next.js). Rama: `claudito/beautiful-tesla-ysja61`.
Base: typecheck OK · oxlint sin errores · 1040 tests OK.

`components/ui/` es compartido: cada pantalla solo lo **avisa**; se toca al final en su propio paso.

| # | Pantalla | Ámbito | Estado | Commits |
|---|---|---|---|---|
| 1 | Marco (sidebar, topbar, selector de delegación, avisos) | `components/app-layout.tsx`, `sidebar.tsx`, `topbar.tsx`, `delegation-selector.tsx`, `components/avisos/` | [x] | |
| 2 | Inicio | `app/(app)/page.tsx`, `components/dashboard/` | [x] | |
| 3 | Movimientos | `app/(app)/transacciones/`, `components/transactions/` | [x] | |
| 4 | Facturas | `app/(app)/facturas/`, `components/facturas/` | [x] | |
| 5 | Cuentas | `app/(app)/cuentas/`, `components/cuentas/`, `bank-avatar.tsx` | [x] | |
| 6 | Categorías | `app/(app)/categorias/`, `components/categories/` | [x] | |
| 7 | Contactos | `app/(app)/contactos/`, `components/contactos/` | [x] | |
| 8 | Pagos MCM | `app/(app)/pagos-mcm/`, `components/pagos-mcm/` | [x] | |
| 9 | Subvenciones | `app/(app)/subvenciones/`, `components/subvenciones/` | [x] | |
| 10 | Informes, Resumen, Balance, Análisis | `app/(app)/{informes,resumen,balance,analisis}/`, `components/informes/` | [x] | |
| 11 | Propuestas | `app/(app)/propuestas/`, `components/improvement-proposals/` | [x] | |
| 12 | Configuración | `app/(app)/configuracion/`, `components/configuracion/` | [x] | |
| 13 | Acceso (login, alta, error, OAuth) | `app/auth/`, `app/oauth/`, `components/auth/` | [x] | |
| 14 | Primitivas compartidas | `components/ui/`, `amount-display.tsx`, `app-toaster.tsx` | [x] | |

## Resultado

Las 14 filas hechas. Typecheck OK · oxlint sin errores · 1040 tests OK · `next build` OK.
Commits por pantalla: `ef09a8d` movimientos, `8d8e836` acceso, el de subvenciones/propuestas,
facturas/pagos, inicio/informes y el de primitivas; lo demás fue entrando en los `wip(dsb)`.

## Pendiente (decisión de producto o fuera del repaso)

- Colores con nombre en fondos y bordes (`bg-red-50`, `border-amber-200`…): el texto ya va con
  `text-ok`/`text-warn`/`text-bad`; los fondos se migran cuando se toque cada pantalla.
- Borrados con confirmación en vez de deshacer: avisos, informes, archivos de informe.
- `FacturaInboxCard` es `role="button"` con botones dentro → patrón `::after` de Subvenciones.
- Zonas táctiles pequeñas que no caben a 44 px sin solaparse (paleta, facetas, indicadores de fila).
- Código muerto: `transaction-table.tsx`, `transaction-form.tsx`, `ListRow.accentClass`, `accentClass` de `lib/types/informes.ts`.
- `keepPreviousData` en los hooks del dashboard para no volver al esqueleto al cambiar filtro.

## Decidido con el usuario

- Ficha de proveedor: se queda leyendo la ficha global (los proveedores son interdelegacionales).
- Textos de 10–11 px en insignias y tarjetas densas: se quedan.
- En la interfaz se dice siempre «movimiento», nunca «transacción».
