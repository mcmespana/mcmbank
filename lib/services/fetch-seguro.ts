import { lookup as dnsLookup } from "node:dns/promises"
import { isIP } from "node:net"

/**
 * `fetch` hacia webs que elige el usuario (el dominio de un proveedor), sin que sirva para llegar a la red interna
 * (SSRF): solo https, cada salto de una redirección se vuelve a comprobar, el host tiene que resolver a IPs públicas
 * y el cuerpo se corta en `maxBytes` mientras llega, no después de descargarlo entero.
 *
 * Queda el «DNS rebinding» (que el nombre cambie de IP entre la comprobación y la conexión): para eso haría falta
 * fijar la IP en la conexión, y el riesgo que queda es pequeño porque solo se guarda una imagen válida.
 */

export type Resolver = (host: string) => Promise<string[]>

const resolverDeSerie: Resolver = async (host) => (await dnsLookup(host, { all: true, verbatim: true })).map((r) => r.address)

const MAX_SALTOS = 3

export function ipPrivada(ip: string): boolean {
  const v = isIP(ip)
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number) as [number, number]
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || // CGNAT
      (a === 169 && b === 254) || // enlace local y metadatos de la nube
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19))
    )
  }
  if (v === 6) {
    const x = ip.toLowerCase().replace(/^\[|\]$/g, "")
    if (x === "::" || x === "::1") return true
    const mapeada = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    if (mapeada) return ipPrivada(mapeada[1]!)
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(x)
  }
  return true // lo que no es una IP no se da por bueno
}

async function hostPublico(host: string, resolver: Resolver): Promise<boolean> {
  const limpio = host.replace(/^\[|\]$/g, "")
  if (isIP(limpio)) return !ipPrivada(limpio)
  let ips: string[]
  try {
    ips = await resolver(limpio)
  } catch {
    return false
  }
  return ips.length > 0 && ips.every((ip) => !ipPrivada(ip))
}

async function leerConTope(respuesta: Response, maxBytes: number): Promise<Uint8Array | null> {
  const declarado = Number(respuesta.headers.get("content-length"))
  if (declarado > maxBytes) return null
  if (!respuesta.body) return new Uint8Array(await respuesta.arrayBuffer())
  const lector = respuesta.body.getReader()
  const trozos: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await lector.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await lector.cancel().catch(() => undefined)
      return null
    }
    trozos.push(value)
  }
  const out = new Uint8Array(total)
  let i = 0
  for (const t of trozos) {
    out.set(t, i)
    i += t.byteLength
  }
  return out
}

/** Devuelve los bytes si todo fue bien (2xx, https, IPs públicas, dentro del tope); si no, `null`. */
export async function descargarSeguro(
  url: string,
  opciones: { maxBytes: number; timeoutMs: number; headers?: Record<string, string>; resolver?: Resolver; fetchFn?: typeof fetch },
): Promise<Uint8Array | null> {
  const resolver = opciones.resolver ?? resolverDeSerie
  const fetchFn = opciones.fetchFn ?? fetch
  const senal = AbortSignal.timeout(opciones.timeoutMs)
  let actual = url
  for (let salto = 0; salto <= MAX_SALTOS; salto++) {
    let destino: URL
    try {
      destino = new URL(actual)
    } catch {
      return null
    }
    if (destino.protocol !== "https:" || destino.username || destino.password) return null
    if (!(await hostPublico(destino.hostname, resolver))) return null

    const respuesta = await fetchFn(destino.toString(), { signal: senal, redirect: "manual", headers: opciones.headers })
    if (respuesta.status >= 300 && respuesta.status < 400) {
      const siguiente = respuesta.headers.get("location")
      if (!siguiente) return null
      actual = new URL(siguiente, destino).toString()
      continue
    }
    if (!respuesta.ok) return null
    return leerConTope(respuesta, opciones.maxBytes)
  }
  return null
}
