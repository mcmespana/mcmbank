"use client"

import { useEffect, useRef } from "react"

/**
 * Fondo del login: la red de delegaciones.
 *
 * Dieciocho puntos, uno por delegación, unidos a sus vecinas más cercanas. Por
 * las líneas viajan pulsos de luz —movimientos de una a otra— y el punto que
 * recibe uno hace una onda. Mientras se inicia sesión los pulsos van todos
 * hacia la tarjeta (evento `mcm-login-pendiente`).
 *
 * Lo que lo hace aceptable como fondo y no como adorno caro (design.md §3.4):
 * - los puntos no vagan, orbitan despacio alrededor de su sitio, así que el
 *   dibujo es estable y se lee como un mapa;
 * - colores sacados de los tokens del tema, también al cambiarlo;
 * - con `prefers-reduced-motion` se pinta un único fotograma quieto;
 * - en una pestaña oculta no se anima;
 * - la red evita el hueco de la tarjeta, que es lo que hay que leer.
 */

const NODOS = 18
const VECINOS = 2
const CADA_MS = 1100
const VIAJE_MS = 1700
const ONDA_MS = 900

type Nodo = { hx: number; hy: number; fase: number; radio: number; vel: number; brillo: number }
type Pulso = { de: number; a: number; t0: number; haciaCentro?: boolean }
type Onda = { x: number; y: number; t0: number }

// Pseudoaleatorio con semilla: la red sale igual en cada visita y entre el
// servidor y el cliente no baila.
function aleatorio(semilla: number) {
  let s = semilla
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)

function leerColor(variable: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(variable).trim()
  return v || "0.55 0.15 255"
}

export default function RedDelegaciones() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return

    const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const conPuntero = window.matchMedia("(hover: hover) and (pointer: fine)").matches

    let ancho = 0
    let alto = 0
    let nodos: Nodo[] = []
    let aristas: [number, number][] = []
    let pulsos: Pulso[] = []
    let ondas: Onda[] = []
    let ultimoPulso = 0
    let inicio = performance.now()
    let raf = 0
    let pendiente = false
    const puntero = { x: -9999, y: -9999, px: 0, py: 0 }

    let primario = leerColor("--primary")
    let tinta = leerColor("--foreground")

    const posicion = (n: Nodo, t: number) => {
      if (reducido) return { x: n.hx, y: n.hy }
      const a = n.fase + t * 0.00018 * n.vel
      return {
        x: n.hx + Math.cos(a) * n.radio + puntero.px * (n.radio / 14),
        y: n.hy + Math.sin(a * 1.3) * n.radio * 0.7 + puntero.py * (n.radio / 14),
      }
    }

    const construir = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      ancho = window.innerWidth
      alto = window.innerHeight
      canvas.width = Math.round(ancho * dpr)
      canvas.height = Math.round(alto * dpr)
      canvas.style.width = `${ancho}px`
      canvas.style.height = `${alto}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      // Hueco de la tarjeta (max-w-md ≈ 448 px y ~520 px de alto), con aire.
      const hw = Math.min(ancho * 0.5, 270)
      const hh = Math.min(alto * 0.5, 300)
      const cx = ancho / 2
      const cy = alto / 2
      const rnd = aleatorio(7)
      const minDist = Math.sqrt((ancho * alto) / NODOS) * 0.55

      nodos = []
      let intentos = 0
      while (nodos.length < NODOS && intentos < 4000) {
        intentos++
        const x = 24 + rnd() * (ancho - 48)
        const y = 24 + rnd() * (alto - 48)
        if (Math.abs(x - cx) < hw && Math.abs(y - cy) < hh) continue
        if (nodos.some((n) => Math.hypot(n.hx - x, n.hy - y) < minDist)) continue
        nodos.push({ hx: x, hy: y, fase: rnd() * Math.PI * 2, radio: 6 + rnd() * 10, vel: 0.6 + rnd() * 0.8, brillo: 0 })
      }

      const vistas = new Set<string>()
      aristas = []
      nodos.forEach((n, i) => {
        nodos
          .map((m, j) => ({ j, d: Math.hypot(m.hx - n.hx, m.hy - n.hy) }))
          .filter(({ j }) => j !== i)
          .sort((a, b) => a.d - b.d)
          .slice(0, VECINOS)
          .forEach(({ j }) => {
            const clave = i < j ? `${i}-${j}` : `${j}-${i}`
            if (!vistas.has(clave)) {
              vistas.add(clave)
              aristas.push([i, j])
            }
          })
      })
      pulsos = []
      ondas = []
    }

    const dibujar = (t: number) => {
      ctx.clearRect(0, 0, ancho, alto)
      const desde = t - inicio
      const pos = nodos.map((n) => posicion(n, t))

      // Aristas: se trazan solas al entrar (una vez), luego quedan finas.
      ctx.lineWidth = 1
      aristas.forEach(([i, j], k) => {
        const p = reducido ? 1 : Math.min(1, Math.max(0, (desde - k * 35) / 700))
        if (p <= 0) return
        const a = pos[i]
        const b = pos[j]
        const mx = (a.x + b.x) / 2
        const my = (a.y + b.y) / 2
        const cerca = conPuntero ? Math.max(0, 1 - Math.hypot(mx - puntero.x, my - puntero.y) / 220) : 0
        ctx.strokeStyle = `oklch(${tinta} / ${0.09 + cerca * 0.12})`
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(a.x + (b.x - a.x) * easeInOut(p), a.y + (b.y - a.y) * easeInOut(p))
        ctx.stroke()
      })

      // Ondas de llegada.
      ondas = ondas.filter((o) => t - o.t0 < ONDA_MS)
      ondas.forEach((o) => {
        const p = (t - o.t0) / ONDA_MS
        ctx.strokeStyle = `oklch(${primario} / ${0.45 * (1 - p)})`
        ctx.lineWidth = 1.25
        ctx.beginPath()
        ctx.arc(o.x, o.y, 3 + p * 20, 0, Math.PI * 2)
        ctx.stroke()
      })

      // Nodos.
      nodos.forEach((n, i) => {
        const { x, y } = pos[i]
        const cerca = conPuntero ? Math.max(0, 1 - Math.hypot(x - puntero.x, y - puntero.y) / 180) : 0
        n.brillo = Math.max(0, n.brillo - 0.02)
        const luz = Math.max(cerca, n.brillo)
        const entrada = reducido ? 1 : Math.min(1, desde / 500)
        if (luz > 0.05) {
          ctx.fillStyle = `oklch(${primario} / ${0.12 * luz})`
          ctx.beginPath()
          ctx.arc(x, y, 9, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.fillStyle = luz > 0.05 ? `oklch(${primario} / ${(0.35 + 0.5 * luz) * entrada})` : `oklch(${tinta} / ${0.22 * entrada})`
        ctx.beginPath()
        ctx.arc(x, y, 2.25 + luz, 0, Math.PI * 2)
        ctx.fill()
      })

      // Pulsos: un punto con estela corta que va de un nodo a otro.
      pulsos = pulsos.filter((p) => {
        const avance = (t - p.t0) / VIAJE_MS
        if (avance >= 1) {
          if (p.haciaCentro) return false
          const llegada = pos[p.a]
          ondas.push({ x: llegada.x, y: llegada.y, t0: t })
          nodos[p.a].brillo = 1
          return false
        }
        return true
      })
      pulsos.forEach((p) => {
        const a = pos[p.de]
        const b = p.haciaCentro ? { x: ancho / 2, y: alto / 2 } : pos[p.a]
        const avance = easeInOut((t - p.t0) / VIAJE_MS)
        for (let s = 0; s < 6; s++) {
          const q = Math.max(0, avance - s * 0.025)
          const x = a.x + (b.x - a.x) * q
          const y = a.y + (b.y - a.y) * q
          // Hacia la tarjeta se apaga al acercarse: se mete debajo, no la tapa.
          const apagado = p.haciaCentro ? 1 - avance : 1
          ctx.fillStyle = `oklch(${primario} / ${(0.75 - s * 0.12) * apagado})`
          ctx.beginPath()
          ctx.arc(x, y, 2.4 - s * 0.3, 0, Math.PI * 2)
          ctx.fill()
        }
      })
    }

    const lanzar = (t: number) => {
      const cada = pendiente ? 140 : CADA_MS
      if (t - ultimoPulso < cada || aristas.length === 0) return
      ultimoPulso = t
      if (pendiente) {
        pulsos.push({ de: Math.floor(Math.random() * nodos.length), a: 0, t0: t, haciaCentro: true })
        return
      }
      const [i, j] = aristas[Math.floor(Math.random() * aristas.length)]
      pulsos.push(Math.random() < 0.5 ? { de: i, a: j, t0: t } : { de: j, a: i, t0: t })
    }

    const bucle = (t: number) => {
      // El paralaje sigue al puntero con retraso, no pegado a él.
      const objX = conPuntero && puntero.x > -9000 ? (puntero.x / ancho - 0.5) * 2 : 0
      const objY = conPuntero && puntero.y > -9000 ? (puntero.y / alto - 0.5) * 2 : 0
      puntero.px += (objX - puntero.px) * 0.05
      puntero.py += (objY - puntero.py) * 0.05
      lanzar(t)
      dibujar(t)
      raf = requestAnimationFrame(bucle)
    }

    const arrancar = () => {
      cancelAnimationFrame(raf)
      if (reducido) dibujar(performance.now())
      else if (!document.hidden) raf = requestAnimationFrame(bucle)
    }

    const alRedimensionar = () => {
      construir()
      inicio = performance.now() - 5000 // sin volver a trazar la entrada
      arrancar()
    }
    const alMover = (e: PointerEvent) => {
      puntero.x = e.clientX
      puntero.y = e.clientY
    }
    const alSalir = () => {
      puntero.x = -9999
      puntero.y = -9999
    }
    const alCambiarVisibilidad = () => (document.hidden ? cancelAnimationFrame(raf) : arrancar())
    const alPendiente = (e: Event) => {
      pendiente = Boolean((e as CustomEvent<boolean>).detail)
    }
    const tema = new MutationObserver(() => {
      primario = leerColor("--primary")
      tinta = leerColor("--foreground")
      if (reducido) dibujar(performance.now())
    })

    construir()
    inicio = performance.now()
    arrancar()

    window.addEventListener("resize", alRedimensionar)
    document.addEventListener("visibilitychange", alCambiarVisibilidad)
    window.addEventListener("mcm-login-pendiente", alPendiente)
    if (conPuntero) {
      window.addEventListener("pointermove", alMover, { passive: true })
      document.documentElement.addEventListener("pointerleave", alSalir)
    }
    tema.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] })

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener("resize", alRedimensionar)
      document.removeEventListener("visibilitychange", alCambiarVisibilidad)
      window.removeEventListener("mcm-login-pendiente", alPendiente)
      window.removeEventListener("pointermove", alMover)
      document.documentElement.removeEventListener("pointerleave", alSalir)
      tema.disconnect()
    }
  }, [])

  return (
    <>
      {/* Papel cuadriculado de puntos, desvanecido hacia los bordes. */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 [background-image:radial-gradient(oklch(var(--foreground)/0.07)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_at_center,black_35%,transparent_80%)]"
      />
      <canvas ref={canvasRef} aria-hidden className="pointer-events-none fixed inset-0" />
    </>
  )
}
