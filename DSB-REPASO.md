# DSB · repaso completo de MCM Bank

Modo `todas`, flujo **completo** en cada pantalla: `dsb-repaso-pulido-emil` → `dsb-repaso-antislop` → `dsb-repaso-detalles`.
Manda `design.md` (raíz). Plataforma: web (Next.js). Rama: `claudito/beautiful-tesla-ysja61`.
Base: typecheck OK · oxlint sin errores · 1040 tests OK.

`components/ui/` es compartido: cada pantalla solo lo **avisa**; se toca al final en su propio paso.

| # | Pantalla | Ámbito | Estado | Commits |
|---|---|---|---|---|
| 1 | Marco (sidebar, topbar, selector de delegación, avisos) | `components/app-layout.tsx`, `sidebar.tsx`, `topbar.tsx`, `delegation-selector.tsx`, `components/avisos/` | [ ] | |
| 2 | Inicio | `app/(app)/page.tsx`, `components/dashboard/` | [ ] | |
| 3 | Movimientos | `app/(app)/transacciones/`, `components/transactions/` | [ ] | |
| 4 | Facturas | `app/(app)/facturas/`, `components/facturas/` | [ ] | |
| 5 | Cuentas | `app/(app)/cuentas/`, `components/cuentas/`, `bank-avatar.tsx` | [ ] | |
| 6 | Categorías | `app/(app)/categorias/`, `components/categories/` | [ ] | |
| 7 | Contactos | `app/(app)/contactos/`, `components/contactos/` | [ ] | |
| 8 | Pagos MCM | `app/(app)/pagos-mcm/`, `components/pagos-mcm/` | [ ] | |
| 9 | Subvenciones | `app/(app)/subvenciones/`, `components/subvenciones/` | [ ] | |
| 10 | Informes, Resumen, Balance, Análisis | `app/(app)/{informes,resumen,balance,analisis}/`, `components/informes/` | [ ] | |
| 11 | Propuestas | `app/(app)/propuestas/`, `components/improvement-proposals/` | [ ] | |
| 12 | Configuración | `app/(app)/configuracion/`, `components/configuracion/` | [ ] | |
| 13 | Acceso (login, alta, error, OAuth) | `app/auth/`, `app/oauth/`, `components/auth/` | [ ] | |
| 14 | Primitivas compartidas | `components/ui/`, `amount-display.tsx`, `app-toaster.tsx` | [ ] | |
