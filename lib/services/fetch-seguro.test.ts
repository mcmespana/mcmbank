import { describe, it, expect, vi } from "vitest"
import { descargarSeguro, ipPrivada, type Resolver } from "@/lib/services/fetch-seguro"

/**
 * El dominio de un proveedor lo escribe cualquiera con permiso de editar contactos, y el servidor lo descarga: no
 * puede servir para mirar dentro de la red de Vercel ni los metadatos de la nube (SSRF).
 */

const PUBLICA: Resolver = async () => ["93.184.216.34"]
const opts = (fetchFn: typeof fetch, resolver: Resolver = PUBLICA) => ({ maxBytes: 1000, timeoutMs: 2000, resolver, fetchFn })

describe("ipPrivada", () => {
  it("reconoce las internas, de bucle, de enlace local (metadatos) y las IPv6 equivalentes", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) {
      expect(ipPrivada(ip), ip).toBe(true)
    }
    for (const ip of ["93.184.216.34", "8.8.8.8", "2606:4700::1111"]) expect(ipPrivada(ip), ip).toBe(false)
  })
})

describe("descargarSeguro", () => {
  it("descarga de una web pública", async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(new Uint8Array([1, 2, 3]), { status: 200 }))
    expect(await descargarSeguro("https://proveedor.example/logo.png", opts(fetchFn))).toEqual(new Uint8Array([1, 2, 3]))
  })

  it("no conecta si el dominio resuelve a una IP interna, ni a una IP interna escrita a mano, ni por http", async () => {
    const fetchFn = vi.fn()
    expect(await descargarSeguro("https://trampa.example/x", opts(fetchFn, async () => ["10.0.0.5"]))).toBeNull()
    expect(await descargarSeguro("https://169.254.169.254/latest/meta-data", opts(fetchFn))).toBeNull()
    expect(await descargarSeguro("http://proveedor.example/x", opts(fetchFn))).toBeNull()
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it("una redirección hacia la red interna se corta (y no se siguen más de 3)", async () => {
    const resolver: Resolver = async (host) => (host === "interno.example" ? ["192.168.0.10"] : ["93.184.216.34"])
    const fetchFn = vi.fn().mockResolvedValue(new Response(null, { status: 302, headers: { location: "https://interno.example/secreto" } }))
    expect(await descargarSeguro("https://proveedor.example/x", opts(fetchFn, resolver))).toBeNull()
    expect(fetchFn).toHaveBeenCalledTimes(1)

    const bucle = vi.fn().mockImplementation(async () => new Response(null, { status: 301, headers: { location: "/otra" } }))
    expect(await descargarSeguro("https://proveedor.example/x", opts(bucle))).toBeNull()
    expect(bucle).toHaveBeenCalledTimes(4)
  })

  it("corta la descarga en cuanto pasa del tope, aunque no lo diga la cabecera", async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(new Uint8Array(5000), { status: 200 }))
    expect(await descargarSeguro("https://proveedor.example/enorme", opts(fetchFn))).toBeNull()
  })
})
