import { beforeEach, describe, expect, it, vi } from "vitest"
import { crearFakeAdmin } from "@/lib/test-utils/fake-admin"

const estado = vi.hoisted(() => ({ cliente: null as any }))
vi.mock("@/lib/supabase/client", () => ({
  supabase: {
    from: (tabla: string) => estado.cliente.from(tabla),
    rpc: (...args: any[]) => estado.cliente.rpc(...args),
  },
}))

import { listarMovimientosEliminados, restaurarMovimientos } from "@/lib/services/movimientos-eliminados"

function eliminado(over: Record<string, any> = {}) {
  return {
    id: "e1",
    movimiento_id: "m1",
    delegacion_id: "castellon",
    importe: "1670.30",
    fecha: "2026-10-16",
    eliminado_en: "2026-10-30T10:00:00Z",
    eliminado_por: null,
    restaurado_en: null,
    ...over,
  }
}

describe("movimientos eliminados", () => {
  beforeEach(() => {
    estado.cliente = null
  })

  it("lista solo los vigentes de la delegación, con el nombre de quien los borró", async () => {
    estado.cliente = crearFakeAdmin({
      movimiento_eliminado: [
        eliminado({ eliminado_por: "u1" }),
        eliminado({ id: "e2", movimiento_id: "m2", eliminado_en: "2026-11-01T10:00:00Z" }),
        eliminado({ id: "e3", movimiento_id: "m3", restaurado_en: "2026-11-02T10:00:00Z" }),
        eliminado({ id: "e4", movimiento_id: "m4", delegacion_id: "onda" }),
      ],
      perfil: [{ usuario_id: "u1", nombre_completo: "Ana" }],
    })

    const filas = await listarMovimientosEliminados("castellon")

    expect(filas.map((f) => [f.movimiento_id, f.autor])).toEqual([
      ["m2", null],
      ["m1", "Ana"],
    ])
    expect(filas[1].importe).toBe(1670.3)
  })

  it("recupera por la función de la base de datos y propaga su error", async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: 2, error: null })
    estado.cliente = { rpc }
    expect(await restaurarMovimientos(["m1", "m2"])).toBe(2)
    expect(rpc).toHaveBeenCalledWith("mcm_restaurar_movimientos", { p_movimiento_ids: ["m1", "m2"] })

    rpc.mockResolvedValueOnce({ data: null, error: { message: "ya hay un movimiento igual" } })
    await expect(restaurarMovimientos(["m1"])).rejects.toMatchObject({ message: "ya hay un movimiento igual" })
  })

  it("sin ids no llama a nada", async () => {
    const rpc = vi.fn()
    estado.cliente = { rpc }
    expect(await restaurarMovimientos([])).toBe(0)
    expect(rpc).not.toHaveBeenCalled()
  })
})
