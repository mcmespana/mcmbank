/**
 * "De dónde vengo" cuando una pantalla abre algo de otra por URL.
 *
 * Una factura se abre desde un movimiento (`/facturas?factura=<id>`), pero
 * cerrarla dejaba al usuario en la lista de Facturas, no donde estaba. El
 * origen viaja en un parámetro `volver` con una ruta interna de la app.
 *
 * Solo se acepta una ruta interna (`/algo`), nunca una URL completa ni `//host`:
 * el parámetro lo puede escribir cualquiera y navegar a él sin mirar sería una
 * redirección abierta.
 */
export function rutaVolverSegura(raw: string | null | undefined): string | null {
  if (!raw) return null
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return null
  // Un salto de línea o un carácter de control no es una ruta.
  for (let i = 0; i < raw.length; i++) if (raw.charCodeAt(i) < 32) return null
  return raw
}

/** Texto del botón de volver según la pantalla de origen. */
export function etiquetaVolver(href: string): string {
  if (href.startsWith("/transacciones")) return "Volver al movimiento"
  if (href.startsWith("/pagos-mcm")) return "Volver al pago"
  if (href.startsWith("/facturas")) return "Volver a la factura"
  return "Volver"
}

/** `ruta` ya codificada para ir como valor de `?volver=`. */
export function paramVolver(ruta: string): string {
  return `volver=${encodeURIComponent(ruta)}`
}
