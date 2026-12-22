import { supabase } from "@/lib/supabase/client"
import type { MovimientoEliminado } from "@/lib/types/database"

/**
 * Movimientos borrados (scripts/079). Los archiva un trigger al borrar de
 * `movimiento`, venga de donde venga el borrado; aquí solo se leen y se
 * recuperan. No cuentan en ningún saldo porque están en otra tabla.
 */

const db = supabase as any

/** Los más recientes. Quien busque algo más viejo lo tiene en la base de datos. */
export const MAX_ELIMINADOS = 500

export type MovimientoEliminadoConAutor = MovimientoEliminado & {
  /** Nombre de quien lo borró. `null` si no lo borró nadie con sesión. */
  autor: string | null
}

export async function listarMovimientosEliminados(delegacionId: string): Promise<MovimientoEliminadoConAutor[]> {
  const { data, error } = await db
    .from("movimiento_eliminado")
    .select("*")
    .eq("delegacion_id", delegacionId)
    .is("restaurado_en", null)
    .order("eliminado_en", { ascending: false })
    .order("fecha", { ascending: false })
    .order("id")
    .limit(MAX_ELIMINADOS)
  if (error) throw error

  const filas = (data ?? []) as MovimientoEliminado[]
  const autores = [...new Set(filas.map((f) => f.eliminado_por).filter(Boolean))]
  const nombres = new Map<string, string>()
  if (autores.length > 0) {
    // Sin el nombre la lista sigue sirviendo, así que un fallo aquí no la tumba.
    const { data: perfiles } = await db
      .from("perfil")
      .select("usuario_id, nombre_completo")
      .in("usuario_id", autores)
    for (const p of perfiles ?? []) if (p.nombre_completo) nombres.set(p.usuario_id, p.nombre_completo)
  }

  return filas.map((f) => ({
    ...f,
    importe: Number(f.importe),
    autor: (f.eliminado_por && nombres.get(f.eliminado_por)) || null,
  }))
}

/**
 * Devuelve los movimientos a su cuenta con su id, sus adjuntos y su pago MCM.
 *
 * Lo hace la base de datos y no un `insert` desde aquí: `concepto_hash` es una
 * columna calculada y Postgres rechaza la fila entera si se le manda.
 */
export async function restaurarMovimientos(movimientoIds: string[]): Promise<number> {
  if (movimientoIds.length === 0) return 0
  const { data, error } = await db.rpc("mcm_restaurar_movimientos", { p_movimiento_ids: movimientoIds })
  if (error) throw error
  return Number(data ?? 0)
}
