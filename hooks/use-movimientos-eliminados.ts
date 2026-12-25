"use client"

import { useCallback } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  listarMovimientosEliminados,
  restaurarMovimientos,
  type MovimientoEliminadoConAutor,
} from "@/lib/services/movimientos-eliminados"

// Referencia estable para "sin datos" (ver hooks/use-cuentas.ts).
const SIN_ELIMINADOS: MovimientoEliminadoConAutor[] = []

/** Movimientos borrados de una delegación que todavía se pueden recuperar. */
export function useMovimientosEliminados(delegacionId: string | null | undefined) {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: ["movimientos-eliminados", delegacionId],
    queryFn: () => listarMovimientosEliminados(delegacionId as string),
    enabled: Boolean(delegacionId),
  })

  const restaurar = useCallback(
    async (movimientoIds: string[]) => {
      const cuantos = await restaurarMovimientos(movimientoIds)
      // Todo, no solo esta lista: el movimiento vuelve a contar en saldos,
      // facturas y pagos.
      await queryClient.invalidateQueries()
      return cuantos
    },
    [queryClient],
  )

  return {
    eliminados: query.data ?? SIN_ELIMINADOS,
    loading: query.isPending,
    error: query.error,
    refetch: query.refetch,
    restaurar,
  }
}
