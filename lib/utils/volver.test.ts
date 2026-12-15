import { describe, expect, it } from "vitest"
import { etiquetaVolver, paramVolver, rutaVolverSegura } from "@/lib/utils/volver"

describe("rutaVolverSegura", () => {
  it("acepta rutas internas con su query", () => {
    expect(rutaVolverSegura("/pagos-mcm?pago=abc")).toBe("/pagos-mcm?pago=abc")
    expect(rutaVolverSegura("/transacciones?mov=1")).toBe("/transacciones?mov=1")
  })

  it("rechaza lo que no es una ruta interna", () => {
    expect(rutaVolverSegura(null)).toBeNull()
    expect(rutaVolverSegura("")).toBeNull()
    expect(rutaVolverSegura("https://evil.example")).toBeNull()
    expect(rutaVolverSegura("//evil.example")).toBeNull()
    expect(rutaVolverSegura("/\\evil.example")).toBeNull()
    expect(rutaVolverSegura("javascript:alert(1)")).toBeNull()
    expect(rutaVolverSegura("/a\nb")).toBeNull()
  })
})

describe("etiquetaVolver", () => {
  it("nombra el destino", () => {
    expect(etiquetaVolver("/transacciones?mov=1")).toBe("Volver al movimiento")
    expect(etiquetaVolver("/pagos-mcm?pago=1")).toBe("Volver al pago")
    expect(etiquetaVolver("/facturas?factura=1")).toBe("Volver a la factura")
    expect(etiquetaVolver("/cuentas")).toBe("Volver")
  })
})

describe("paramVolver", () => {
  it("codifica la ruta entera para que su query no se mezcle con la de fuera", () => {
    const qs = paramVolver("/pagos-mcm?pago=a&b=c")
    expect(new URLSearchParams(qs).get("volver")).toBe("/pagos-mcm?pago=a&b=c")
  })
})
