import { createHmac, timingSafeEqual } from "node:crypto"
import type { createAdminClient } from "@/lib/supabase/admin"
import { ApiError, unwrap } from "@/lib/api/errors"
import { subirArchivoAFactura } from "@/lib/api/archivos"

type AdminClient = ReturnType<typeof createAdminClient>

/**
 * Buzón de facturas por delegación.
 *
 * Cada delegación tiene una dirección —`facturas+castellon@dominio`— a la que
 * reenviar las facturas que le llegan de sus proveedores. Resend recibe el
 * correo, lo trocea y avisa por webhook; aquí se convierte cada adjunto en una
 * factura de la bandeja de esa delegación.
 *
 * Lo que entra por aquí **no está autenticado**: a esa dirección puede escribir
 * cualquiera. Por eso todo lo que llega aterriza en `bandeja` (que en esta app
 * ya significa "pendiente de que alguien lo mire"), nada se concilia solo, y
 * cada correo queda registrado en `factura_email` con su remitente.
 *
 * Ver `plans/022-facturas-por-email-y-lectura-con-ia.md` y
 * `docs/FACTURAS_EMAIL_IA.md`.
 */

const RESEND_API = "https://api.resend.com"

/** Tope por adjunto. Más generoso que el de la API porque aquí no viaja en base64. */
export const MAX_BYTES_ADJUNTO_EMAIL = 10 * 1024 * 1024
export const MAX_ADJUNTOS_POR_CORREO = 10
const MAX_CUERPO_GUARDADO = 4000

/** Tipos que se aceptan como documento de una factura. */
const MIME_ACEPTADOS = [
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]

/**
 * Imágenes diminutas incrustadas: logotipos de la firma del remitente, píxeles
 * de seguimiento, iconos de redes sociales. Crear una factura por cada una
 * llenaría la bandeja de basura.
 */
const MIN_BYTES_IMAGEN = 20 * 1024

// ---------------------------------------------------------------------------
// Verificación de la firma del webhook
// ---------------------------------------------------------------------------

export interface CabecerasFirma {
  id: string | null
  timestamp: string | null
  signature: string | null
}

/**
 * Comprueba la firma svix con la que Resend firma sus webhooks.
 *
 * El esquema es HMAC-SHA256 sobre `id.timestamp.cuerpo` con el secreto
 * (`whsec_…`, en base64 tras el prefijo). La cabecera `svix-signature` puede
 * traer varias firmas separadas por espacios (`v1,xxx v1,yyy`) durante una
 * rotación de secreto, así que vale con que **una** encaje.
 *
 * Se implementa a mano en vez de traer el SDK de Resend o `svix` por lo mismo
 * que el resto del módulo habla por `fetch`: son veinte líneas y una
 * dependencia menos en la ruta más expuesta de la app.
 */
export function verificarFirmaResend(
  cuerpoCrudo: string,
  cabeceras: CabecerasFirma,
  secreto: string,
  ahora: Date = new Date(),
): { ok: true } | { ok: false; motivo: string } {
  if (!cabeceras.id || !cabeceras.timestamp || !cabeceras.signature) {
    return { ok: false, motivo: "faltan las cabeceras svix-id/svix-timestamp/svix-signature" }
  }

  const marca = Number(cabeceras.timestamp)
  if (!Number.isFinite(marca)) return { ok: false, motivo: "svix-timestamp no es un número" }
  const desfaseSegundos = Math.abs(ahora.getTime() / 1000 - marca)
  if (desfaseSegundos > 300) {
    return { ok: false, motivo: "la firma tiene más de 5 minutos (posible reenvío)" }
  }

  const secretoLimpio = secreto.startsWith("whsec_") ? secreto.slice(6) : secreto
  let clave: Buffer
  try {
    clave = Buffer.from(secretoLimpio, "base64")
  } catch {
    return { ok: false, motivo: "el secreto configurado no es base64 válido" }
  }
  if (clave.length === 0) return { ok: false, motivo: "el secreto configurado está vacío" }

  const esperada = createHmac("sha256", clave)
    .update(`${cabeceras.id}.${cabeceras.timestamp}.${cuerpoCrudo}`)
    .digest("base64")
  const esperadaBuf = Buffer.from(esperada)

  const firmas = cabeceras.signature
    .split(" ")
    .map((parte) => parte.split(",").slice(1).join(","))
    .filter(Boolean)

  for (const firma of firmas) {
    const candidata = Buffer.from(firma)
    if (candidata.length === esperadaBuf.length && timingSafeEqual(candidata, esperadaBuf)) {
      return { ok: true }
    }
  }

  return { ok: false, motivo: "la firma no coincide" }
}

// ---------------------------------------------------------------------------
// De la dirección a la delegación
// ---------------------------------------------------------------------------

/** Nombre del buzón: la parte antes del `+`. */
export function buzonFacturas(): string {
  return (process.env.FACTURAS_EMAIL_LOCAL?.trim() || "facturas").toLowerCase()
}

/** Deja `Nombre Apellido <a@b.com>` en `a@b.com`. */
function soloDireccion(valor: string): string {
  const conAngulos = valor.match(/<([^>]+)>/)
  return (conAngulos ? conAngulos[1] : valor).trim().toLowerCase()
}

/**
 * Etiquetas de delegación que aparecen entre los destinatarios de un correo.
 *
 * Se aceptan las tres formas que pueden llegar según cómo se monte el buzón
 * (ver la tabla de opciones en `plans/022`):
 *
 *   facturas+castellon@dominio     → castellon   (sub-direccionamiento)
 *   facturas-castellon@dominio     → castellon   (proveedores que no admiten '+')
 *   castellon@facturas.dominio     → castellon   (MX en un subdominio)
 *
 * Se miran **todos** los destinatarios conocidos, incluidas las cabeceras de
 * reenvío: cuando Workspace reenvía a Resend, la dirección original solo
 * sobrevive en `To:`/`Delivered-To:`.
 */
export function aliasesDeDestinatarios(direcciones: (string | null | undefined)[]): string[] {
  const buzon = buzonFacturas()
  const encontrados: string[] = []

  for (const bruta of direcciones) {
    if (!bruta) continue
    const direccion = soloDireccion(String(bruta))
    const arroba = direccion.lastIndexOf("@")
    if (arroba <= 0) continue

    const local = direccion.slice(0, arroba)
    const dominio = direccion.slice(arroba + 1)

    let etiqueta: string | null = null
    if (local.startsWith(`${buzon}+`)) etiqueta = local.slice(buzon.length + 1)
    else if (local.startsWith(`${buzon}-`)) etiqueta = local.slice(buzon.length + 1)
    else if (dominio.startsWith(`${buzon}.`) && local !== buzon) etiqueta = local

    const limpia = (etiqueta ?? "").replace(/[^a-z0-9-]/g, "")
    if (limpia && !encontrados.includes(limpia)) encontrados.push(limpia)
  }

  return encontrados
}

/**
 * Otros buzones que reciben por la misma cuenta de Resend y no son de facturas
 * (`cantoral@` es el del cantoral, que lo lee su propio editor). Resend manda
 * todos los correos recibidos a todos los webhooks, así que sin esto cada
 * canción que alguien envía llegaría aquí como «factura sin delegación».
 *
 * Se nombran uno a uno en `FACTURAS_OTROS_BUZONES`, separados por comas: una
 * dirección que no se reconoce sigue avisando a la oficina técnica.
 */
const OTROS_BUZONES_POR_DEFECTO = "cantoral"

/** `true` si el correo va solo a buzones que no son de facturas. */
export function esDeOtroBuzon(destinatarios: string[]): boolean {
  const otros = (process.env.FACTURAS_OTROS_BUZONES ?? OTROS_BUZONES_POR_DEFECTO)
    .split(",")
    .map((b) => b.trim().toLowerCase())
    .filter(Boolean)
  const locales = destinatarios.map((d) => soloDireccion(d).split("@")[0]).filter(Boolean)
  return locales.length > 0 && locales.every((local) => otros.includes(local))
}

export interface DelegacionBuzon {
  id: string
  nombre: string
  codigo: string | null
  alias_email: string | null
}

/**
 * Busca la delegación de una etiqueta. Primero por `alias_email`, que es lo
 * que la gente escribe; después por `codigo`, para que
 * `facturas+mcm-cs@` también funcione sin haber configurado nada.
 */
export async function resolverDelegacionPorAlias(
  admin: AdminClient,
  alias: string[],
): Promise<{ delegacion: DelegacionBuzon; alias: string } | null> {
  if (alias.length === 0) return null

  const delegaciones = (unwrap(
    await (admin as any).from("delegacion").select("id, nombre, codigo, alias_email"),
  ) ?? []) as DelegacionBuzon[]

  for (const etiqueta of alias) {
    const porAlias = delegaciones.find((d) => (d.alias_email ?? "").toLowerCase() === etiqueta)
    if (porAlias) return { delegacion: porAlias, alias: etiqueta }
  }
  for (const etiqueta of alias) {
    const porCodigo = delegaciones.find(
      (d) => (d.codigo ?? "").toLowerCase().replace(/[^a-z0-9-]/g, "") === etiqueta,
    )
    if (porCodigo) return { delegacion: porCodigo, alias: etiqueta }
  }
  return null
}

// ---------------------------------------------------------------------------
// Etiquetas que no son una delegación: se reenvían a otro buzón
// ---------------------------------------------------------------------------

/**
 * Etiquetas cuyo destino no es la bandeja de una delegación sino otro buzón de
 * correo. La de la AJ (`facturas+aj@`) va a la bandeja de Holded, donde la
 * contabilidad de la AJ se sigue llevando fuera de esta app.
 *
 * Formato de `FACTURAS_REENVIO`: `etiqueta=correo` separados por comas
 * (`aj=facturasaj@holdedbox.com,otra=otra@ejemplo.com`). Si la variable no está
 * definida se usa el valor por defecto; si está definida pero vacía, no hay
 * ningún reenvío.
 */
const REENVIOS_POR_DEFECTO = "aj=facturasaj@holdedbox.com"

export function reenviosConfigurados(): Record<string, string> {
  const crudo = process.env.FACTURAS_REENVIO ?? REENVIOS_POR_DEFECTO
  const reenvios: Record<string, string> = {}
  for (const par of crudo.split(",")) {
    const igual = par.indexOf("=")
    if (igual <= 0) continue
    const etiqueta = par.slice(0, igual).trim().toLowerCase().replace(/[^a-z0-9-]/g, "")
    const destino = par.slice(igual + 1).trim().toLowerCase()
    if (etiqueta && /^[^\s@<>,]+@[^\s@<>,]+\.[^\s@<>,]+$/.test(destino)) reenvios[etiqueta] = destino
  }
  return reenvios
}

/** La primera etiqueta del correo que tiene un reenvío configurado. */
export function buscarReenvio(alias: string[]): { alias: string; destino: string } | null {
  const reenvios = reenviosConfigurados()
  for (const etiqueta of alias) {
    if (reenvios[etiqueta]) return { alias: etiqueta, destino: reenvios[etiqueta] }
  }
  return null
}

// ---------------------------------------------------------------------------
// El evento de Resend
// ---------------------------------------------------------------------------

export interface EventoEmailRecibido {
  emailId: string
  messageId: string | null
  remitente: string | null
  destinatarios: string[]
  asunto: string | null
  recibidoEn: string | null
}

/** Lee el `email.received` de Resend. Devuelve `null` si es otro evento. */
export function parsearEventoResend(payload: any): EventoEmailRecibido | null {
  if (payload?.type !== "email.received") return null
  const data = payload?.data
  if (!data?.email_id) return null

  const destinatarios = [
    ...(Array.isArray(data.to) ? data.to : []),
    ...(Array.isArray(data.cc) ? data.cc : []),
    ...(Array.isArray(data.bcc) ? data.bcc : []),
    ...(Array.isArray(data.received_for) ? data.received_for : []),
  ].map((d: unknown) => String(d))

  return {
    emailId: String(data.email_id),
    messageId: data.message_id ? String(data.message_id) : null,
    remitente: data.from ? String(data.from) : null,
    destinatarios,
    asunto: data.subject ? String(data.subject) : null,
    recibidoEn: data.created_at ? String(data.created_at) : payload.created_at ?? null,
  }
}

interface EmailCompleto {
  texto: string | null
  html: string | null
  cabeceras: Record<string, unknown>
}

interface AdjuntoResend {
  id: string
  filename: string
  content_type: string
  size?: number
  download_url?: string
}

async function resendGet<T>(ruta: string): Promise<T> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    throw new ApiError(503, "Falta RESEND_API_KEY: no se puede descargar el correo recibido.")
  }
  const respuesta = await fetch(`${RESEND_API}${ruta}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  })
  if (!respuesta.ok) {
    const detalle = (await respuesta.text().catch(() => "")).slice(0, 300)
    throw new ApiError(502, `Resend respondió ${respuesta.status} al pedir ${ruta}: ${detalle}`)
  }
  return (await respuesta.json()) as T
}

async function descargarEmail(emailId: string): Promise<EmailCompleto> {
  const json = await resendGet<any>(`/emails/receiving/${emailId}`)
  return {
    texto: typeof json?.text === "string" ? json.text : null,
    html: typeof json?.html === "string" ? json.html : null,
    cabeceras: (json?.headers ?? {}) as Record<string, unknown>,
  }
}

async function listarAdjuntos(emailId: string): Promise<AdjuntoResend[]> {
  const json = await resendGet<any>(`/emails/receiving/${emailId}/attachments`)
  const lista = Array.isArray(json) ? json : (json?.data ?? [])
  return (lista as AdjuntoResend[]).filter((a) => a && a.id)
}

async function descargarAdjunto(emailId: string, adjunto: AdjuntoResend): Promise<Buffer> {
  let url = adjunto.download_url
  if (!url) {
    const fresco = await resendGet<any>(`/emails/receiving/${emailId}/attachments/${adjunto.id}`)
    url = fresco?.download_url
  }
  if (!url) throw new ApiError(502, `Resend no dio enlace de descarga para '${adjunto.filename}'.`)

  const respuesta = await fetch(url)
  if (!respuesta.ok) {
    throw new ApiError(502, `No se pudo descargar '${adjunto.filename}' (${respuesta.status}).`)
  }
  return Buffer.from(await respuesta.arrayBuffer())
}

/** Cabeceras que conservan el destinatario original cuando el correo viene reenviado. */
function destinatariosDeCabeceras(cabeceras: Record<string, unknown>): string[] {
  const interesantes = ["to", "cc", "delivered-to", "x-forwarded-to", "x-original-to", "envelope-to"]
  const salida: string[] = []
  for (const [clave, valor] of Object.entries(cabeceras ?? {})) {
    if (!interesantes.includes(clave.toLowerCase())) continue
    const textos = Array.isArray(valor) ? valor : [valor]
    for (const texto of textos) {
      // Una cabecera puede llevar varias direcciones separadas por comas.
      for (const parte of String(texto ?? "").split(",")) {
        if (parte.trim()) salida.push(parte.trim())
      }
    }
  }
  return salida
}

function textoPlano(email: EmailCompleto): string | null {
  if (email.texto?.trim()) return email.texto.trim()
  if (!email.html) return null
  return (
    email.html
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/\s+/g, " ")
      .trim() || null
  )
}

/** Adjuntos que vale la pena descargar: MIME en la lista blanca, no una imagen diminuta, no demasiado grandes. */
function adjuntosDescargables(adjuntos: AdjuntoResend[]): AdjuntoResend[] {
  return adjuntos
    .filter((a) => MIME_ACEPTADOS.includes(String(a.content_type).toLowerCase()))
    .filter(
      (a) =>
        !String(a.content_type).toLowerCase().startsWith("image/") ||
        (a.size ?? MIN_BYTES_IMAGEN) >= MIN_BYTES_IMAGEN,
    )
    .filter((a) => (a.size ?? 0) <= MAX_BYTES_ADJUNTO_EMAIL)
    .slice(0, MAX_ADJUNTOS_POR_CORREO)
}

// ---------------------------------------------------------------------------
// Aviso a la oficina técnica cuando no se sabe la delegación
// ---------------------------------------------------------------------------

/** A quién se avisa. Configurable porque el destino puede cambiar; con un valor por defecto para que funcione sin tocar nada. */
const EMAIL_SIN_DELEGACION_POR_DEFECTO = "ajmcm@movimientoconsolacion.com"
const REMITENTE_NOTIFICACION = "MCM Bank <no-reply@movimientoconsolacion.com>"

function escapeHtml(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

/**
 * El HTML del aviso. Es una función pura (sin red) a propósito, para poder
 * comprobar en un test que lleva el remitente y la guía de alias, sin tener
 * que simular una llamada a Resend.
 */
export function renderNotificacionSinDelegacion(datos: {
  remitente: string | null
  asunto: string | null
  buzon: string
  /** Si viene, el aviso no es de "sin delegación" sino de un reenvío que ha fallado. */
  fallo?: string
}): string {
  const remitente = escapeHtml(datos.remitente || "un remitente desconocido")
  const asunto = datos.asunto ? escapeHtml(datos.asunto) : null

  return `<!doctype html>
<html lang="es">
  <body style="margin:0;padding:32px 16px;background:#f6f7f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#111827;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;">
      <tr>
        <td style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:28px;">
          <p style="margin:0 0 18px;font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#b45309;">
            ${datos.fallo ? "Reenvío fallido" : "Factura sin delegación"}
          </p>
          <p style="margin:0 0 16px;font-size:17px;line-height:1.6;color:#111827;">
            ${
              datos.fallo
                ? `No se ha podido reenviar una factura recibida en <strong>${datos.buzon}</strong>: ${escapeHtml(datos.fallo)}`
                : `Alguien ha enviado una factura a <strong>${datos.buzon}</strong> sin indicar la delegación.`
            }
          </p>
          <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#374151;">
            El parguelilla en cuestión es: <strong>${remitente}</strong>${
              asunto ? `<br />Asunto: <em>${asunto}</em>` : ""
            }
          </p>
          <p style="margin:0 0 4px;font-size:15px;line-height:1.65;color:#111827;">
            Por favor, estimado, queridísimo y tremendamente bello equipo técnico: reenviadla a la
            delegación que corresponda —
            <code style="background:#f3f4f6;border-radius:4px;padding:1px 5px;">facturas+castellon@</code>,
            <code style="background:#f3f4f6;border-radius:4px;padding:1px 5px;">facturas+villacanas@</code>…
            o <code style="background:#f3f4f6;border-radius:4px;padding:1px 5px;">facturas+aj@</code> si es
            de Holded — para que no se quede huérfana.
          </p>
          <p style="margin:20px 0 0;font-size:13px;color:#6b7280;">
            Adjunto va lo que mandó, por si ayuda a identificar de qué delegación es.
          </p>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 4px 0;text-align:center;font-size:12px;color:#9ca3af;">
          Buzón de facturas de MCM Bank · no respondas a este correo
        </td>
      </tr>
    </table>
  </body>
</html>`
}

/**
 * Avisa a la oficina técnica de que ha llegado una factura sin delegación
 * reconocible, con el documento adjunto para que puedan identificarla sin
 * tener que ir a rebuscar en el buzón.
 *
 * Best-effort a propósito: si Resend no está configurado o falla, se registra
 * un aviso en consola y se sigue — no tiene sentido que la fila quede como
 * `error` (lo importante, que es dejar constancia del correo, ya se ha hecho)
 * solo porque no se pudo avisar por email.
 */
async function notificarSinDelegacion(
  evento: EventoEmailRecibido,
  adjuntos: { filename: string; contenido: Buffer; mime: string }[],
  fallo?: string,
): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    console.warn("No se pudo avisar de la factura sin delegación: falta RESEND_API_KEY.")
    return
  }
  const destino = process.env.FACTURAS_SIN_DELEGACION_EMAIL?.trim() || EMAIL_SIN_DELEGACION_POR_DEFECTO
  const buzon = process.env.NEXT_PUBLIC_FACTURAS_EMAIL?.trim() || "facturas@movimientoconsolacion.com"

  try {
    const respuesta = await fetch(`${RESEND_API}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: REMITENTE_NOTIFICACION,
        to: [destino],
        subject: fallo
          ? "[MCM Bank] No se ha podido reenviar una factura"
          : "[MCM Bank] Factura sin delegación detectada",
        html: renderNotificacionSinDelegacion({
          remitente: evento.remitente,
          asunto: evento.asunto,
          buzon,
          fallo,
        }),
        attachments: adjuntos.map((a) => ({
          filename: a.filename,
          content: a.contenido.toString("base64"),
          content_type: a.mime,
        })),
      }),
    })
    if (!respuesta.ok) {
      console.warn("Resend rechazó la notificación de factura sin delegación:", await respuesta.text())
    }
  } catch (err) {
    console.warn("No se pudo enviar la notificación de factura sin delegación:", (err as any)?.message ?? err)
  }
}

// ---------------------------------------------------------------------------
// Procesado
// ---------------------------------------------------------------------------

export interface ResultadoCorreo {
  estado: "procesado" | "reenviado" | "sin_delegacion" | "sin_adjuntos" | "duplicado" | "error"
  delegacionId: string | null
  facturasCreadas: string[]
  mensaje: string
}

/**
 * Convierte un correo recibido en facturas de la bandeja.
 *
 * Devuelve siempre un resultado (no lanza salvo error de programación): al
 * webhook hay que contestarle 200 aunque el correo no se haya podido encaminar,
 * porque un 500 solo consigue que Resend lo reintente cinco veces con el mismo
 * resultado. Lo que no se ha podido hacer queda en `factura_email` con su
 * motivo.
 */
export async function procesarCorreoEntrante(
  admin: AdminClient,
  evento: EventoEmailRecibido,
  options: { actorId: string },
): Promise<ResultadoCorreo> {
  // 1) Idempotencia: la fila con `proveedor_email_id` único hace de cerrojo.
  //    Si ya existe, este webhook es un reintento y no hay nada que hacer.
  const { data: registro, error: errorRegistro } = await (admin as any)
    .from("factura_email")
    .insert({
      proveedor_email_id: evento.emailId,
      message_id: evento.messageId,
      remitente: evento.remitente,
      destinatarios: evento.destinatarios,
      asunto: evento.asunto,
      recibido_en: evento.recibidoEn,
      estado: "procesado",
    })
    .select("id")
    .single()

  if (errorRegistro) {
    const codigo = (errorRegistro as any)?.code
    if (codigo === "23505") {
      return {
        estado: "duplicado",
        delegacionId: null,
        facturasCreadas: [],
        mensaje: "Este correo ya se había procesado.",
      }
    }
    throw new ApiError(500, `No se pudo registrar el correo entrante: ${errorRegistro.message}`)
  }

  const registroId = registro.id

  try {
    // 2) El cuerpo del correo hace falta en dos casos: para sacar el
    //    destinatario original de las cabeceras si el correo viene reenviado, y
    //    para no perder el contenido cuando no hay adjuntos.
    const email = await descargarEmail(evento.emailId).catch((err) => {
      console.warn("No se pudo descargar el cuerpo del correo:", err?.message ?? err)
      return { texto: null, html: null, cabeceras: {} } as EmailCompleto
    })

    const alias = aliasesDeDestinatarios([
      ...evento.destinatarios,
      ...destinatariosDeCabeceras(email.cabeceras),
    ])
    const cuerpo = textoPlano(email)
    const extracto = cuerpo ? cuerpo.slice(0, MAX_CUERPO_GUARDADO) : null

    // Una etiqueta con reenvío configurado (la de Holded) no cuelga nada de esta
    // app: el correo sale tal cual hacia el otro buzón y aquí solo queda el
    // registro. Se mira antes que las delegaciones a propósito: es una decisión
    // explícita, y que una delegación se llamara igual no debe saltársela.
    const reenvio = buscarReenvio(alias)
    if (reenvio) {
      return await reenviarCorreo(admin, registroId, evento, reenvio, { cuerpo, extracto })
    }

    const encontrada = await resolverDelegacionPorAlias(admin, alias)

    if (!encontrada) {
      await actualizarRegistro(admin, registroId, {
        estado: "sin_delegacion",
        error: `No se ha podido saber a qué delegación va dirigido. Destinatarios: ${
          evento.destinatarios.join(", ") || "(ninguno)"
        }`,
        cuerpo_extracto: extracto,
      })

      // Aquí no hay factura ni delegación a la que colgar el archivo, así que
      // se descarga solo para adjuntarlo al aviso: es la única copia que va a
      // quedar de lo que mandaron.
      const adjuntosCrudos = await listarAdjuntos(evento.emailId).catch(() => [] as AdjuntoResend[])
      const adjuntosParaAvisar: { filename: string; contenido: Buffer; mime: string }[] = []
      for (const adjunto of adjuntosDescargables(adjuntosCrudos)) {
        try {
          const contenido = await descargarAdjunto(evento.emailId, adjunto)
          adjuntosParaAvisar.push({
            filename: adjunto.filename || "adjunto",
            contenido,
            mime: adjunto.content_type,
          })
        } catch (err) {
          console.warn(`No se pudo descargar '${adjunto.filename}' para el aviso:`, (err as any)?.message ?? err)
        }
      }
      await notificarSinDelegacion(evento, adjuntosParaAvisar)

      return {
        estado: "sin_delegacion",
        delegacionId: null,
        facturasCreadas: [],
        mensaje: "Ninguna delegación coincide con la dirección de destino.",
      }
    }

    const { delegacion, alias: aliasUsado } = encontrada

    // 3) Adjuntos: uno por factura.
    const adjuntos = await listarAdjuntos(evento.emailId).catch((err) => {
      console.warn("No se pudieron listar los adjuntos:", err?.message ?? err)
      return [] as AdjuntoResend[]
    })

    const utiles = adjuntosDescargables(adjuntos)

    const creadas: string[] = []
    const problemas: string[] = []

    for (const adjunto of utiles) {
      try {
        const contenido = await descargarAdjunto(evento.emailId, adjunto)
        if (contenido.length > MAX_BYTES_ADJUNTO_EMAIL) {
          problemas.push(`'${adjunto.filename}' pesa más de ${MAX_BYTES_ADJUNTO_EMAIL / 1024 / 1024} MB`)
          continue
        }

        const facturaId = await crearFacturaDeCorreo(admin, {
          delegacionId: delegacion.id,
          concepto: evento.asunto,
          remitente: evento.remitente,
          notas: notaDeOrigen(evento, aliasUsado, extracto),
          actorId: options.actorId,
        })

        await subirArchivoAFactura(admin, {
          facturaId,
          archivo: {
            nombre: adjunto.filename || "factura.pdf",
            contenido_base64: contenido.toString("base64"),
            tipo_mime: adjunto.content_type,
            descripcion: `Recibido por correo de ${evento.remitente ?? "un remitente desconocido"}`,
            bucket: "facturas",
          },
          actorId: options.actorId,
          limiteBytes: MAX_BYTES_ADJUNTO_EMAIL,
        })

        creadas.push(facturaId)
      } catch (err) {
        const mensaje = err instanceof Error ? err.message : String(err)
        console.warn(`Adjunto '${adjunto.filename}' descartado:`, mensaje)
        problemas.push(`'${adjunto.filename}': ${mensaje}`)
      }
    }

    // 4) Correo sin ningún adjunto aprovechable: se registra igualmente una
    //    factura con el asunto y el cuerpo. Es preferible una fila que alguien
    //    borra a un correo que se pierde en silencio.
    if (creadas.length === 0) {
      const facturaId = await crearFacturaDeCorreo(admin, {
        delegacionId: delegacion.id,
        concepto: evento.asunto,
        remitente: evento.remitente,
        notas: notaDeOrigen(evento, aliasUsado, extracto, true),
        actorId: options.actorId,
      })
      creadas.push(facturaId)

      await actualizarRegistro(admin, registroId, {
        delegacion_id: delegacion.id,
        alias_detectado: aliasUsado,
        estado: "sin_adjuntos",
        error: problemas.join(" · ") || null,
        facturas_creadas: 1,
        cuerpo_extracto: extracto,
      })
      return {
        estado: "sin_adjuntos",
        delegacionId: delegacion.id,
        facturasCreadas: creadas,
        mensaje: "El correo no traía adjuntos legibles; se ha guardado su contenido.",
      }
    }

    await actualizarRegistro(admin, registroId, {
      delegacion_id: delegacion.id,
      alias_detectado: aliasUsado,
      estado: "procesado",
      error: problemas.join(" · ") || null,
      facturas_creadas: creadas.length,
      cuerpo_extracto: extracto,
    })

    return {
      estado: "procesado",
      delegacionId: delegacion.id,
      facturasCreadas: creadas,
      mensaje: `${creadas.length} factura(s) en la bandeja de ${delegacion.nombre}.`,
    }
  } catch (err) {
    const mensaje = err instanceof Error ? err.message : String(err)
    console.error("Error procesando un correo entrante:", mensaje)
    await actualizarRegistro(admin, registroId, {
      estado: "error",
      error: mensaje.slice(0, 500),
    }).catch(() => undefined)
    return { estado: "error", delegacionId: null, facturasCreadas: [], mensaje }
  }
}

const MAX_CUERPO_REENVIADO = 20000

/**
 * Reenvía un correo recibido a otro buzón (Holded) con sus adjuntos. No crea
 * facturas ni guarda archivos: en MCM Bank solo queda la fila de
 * `factura_email` con el estado `reenviado`.
 *
 * Si el envío falla no se pierde en silencio: la fila queda como `error` y se
 * avisa a la oficina técnica con el documento adjunto, que es la única copia.
 */
async function reenviarCorreo(
  admin: AdminClient,
  registroId: string,
  evento: EventoEmailRecibido,
  reenvio: { alias: string; destino: string },
  contenido: { cuerpo: string | null; extracto: string | null },
): Promise<ResultadoCorreo> {
  const adjuntosCrudos = await listarAdjuntos(evento.emailId).catch((err) => {
    console.warn("No se pudieron listar los adjuntos a reenviar:", err?.message ?? err)
    return [] as AdjuntoResend[]
  })

  const adjuntos: { filename: string; contenido: Buffer; mime: string }[] = []
  const problemas: string[] = []
  for (const adjunto of adjuntosDescargables(adjuntosCrudos)) {
    try {
      adjuntos.push({
        filename: adjunto.filename || "adjunto",
        contenido: await descargarAdjunto(evento.emailId, adjunto),
        mime: adjunto.content_type,
      })
    } catch (err) {
      problemas.push(`'${adjunto.filename}': ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const apiKey = process.env.RESEND_API_KEY
  try {
    if (!apiKey) throw new ApiError(503, "falta RESEND_API_KEY")

    const respuesta = await fetch(`${RESEND_API}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: REMITENTE_NOTIFICACION,
        to: [reenvio.destino],
        ...(evento.remitente ? { reply_to: soloDireccion(evento.remitente) } : {}),
        subject: evento.asunto || "(sin asunto)",
        text: [
          `Correo reenviado automáticamente por MCM Bank (${buzonFacturas()}+${reenvio.alias}@).`,
          `Remitente original: ${evento.remitente ?? "desconocido"}`,
          "",
          (contenido.cuerpo ?? "").slice(0, MAX_CUERPO_REENVIADO),
        ].join("\n"),
        attachments: adjuntos.map((a) => ({
          filename: a.filename,
          content: a.contenido.toString("base64"),
          content_type: a.mime,
        })),
      }),
    })
    if (!respuesta.ok) {
      const detalle = (await respuesta.text().catch(() => "")).slice(0, 300)
      throw new ApiError(502, `Resend respondió ${respuesta.status}: ${detalle}`)
    }
  } catch (err) {
    const mensaje = err instanceof Error ? err.message : String(err)
    console.error(`No se pudo reenviar el correo a ${reenvio.destino}:`, mensaje)
    await actualizarRegistro(admin, registroId, {
      alias_detectado: reenvio.alias,
      estado: "error",
      error: `No se pudo reenviar a ${reenvio.destino}: ${mensaje}`.slice(0, 500),
      cuerpo_extracto: contenido.extracto,
    })
    await notificarSinDelegacion(evento, adjuntos, `no se pudo reenviar a ${reenvio.destino} (${mensaje})`)
    return {
      estado: "error",
      delegacionId: null,
      facturasCreadas: [],
      mensaje: `No se pudo reenviar a ${reenvio.destino}: ${mensaje}`,
    }
  }

  await actualizarRegistro(admin, registroId, {
    alias_detectado: reenvio.alias,
    estado: "reenviado",
    error: problemas.join(" · ") || null,
    cuerpo_extracto: contenido.extracto,
  })
  return {
    estado: "reenviado",
    delegacionId: null,
    facturasCreadas: [],
    mensaje: `Reenviado a ${reenvio.destino} con ${adjuntos.length} adjunto(s).`,
  }
}

function notaDeOrigen(
  evento: EventoEmailRecibido,
  alias: string,
  extracto: string | null,
  incluirCuerpo = false,
): string {
  const lineas = [
    `Recibida por correo en ${buzonFacturas()}+${alias}@`,
    `De: ${evento.remitente ?? "desconocido"}`,
    evento.asunto ? `Asunto: ${evento.asunto}` : null,
  ].filter(Boolean) as string[]

  if (incluirCuerpo && extracto) {
    lineas.push("", "Contenido del correo:", extracto.slice(0, 2000))
  }
  return lineas.join("\n")
}

async function crearFacturaDeCorreo(
  admin: AdminClient,
  params: {
    delegacionId: string
    concepto: string | null
    remitente: string | null
    notas: string
    actorId: string
  },
): Promise<string> {
  const fila = unwrap(
    await (admin as any)
      .from("factura")
      .insert({
        delegacion_id: params.delegacionId,
        concepto: params.concepto?.trim().slice(0, 160) || null,
        estado: "bandeja",
        origen: "email",
        email_remitente: params.remitente?.slice(0, 200) ?? null,
        notas: params.notas,
        creado_por: params.actorId,
      })
      .select("id")
      .single(),
  ) as any
  return fila.id
}

async function actualizarRegistro(
  admin: AdminClient,
  id: string,
  cambios: Record<string, unknown>,
): Promise<void> {
  const { error } = await (admin as any).from("factura_email").update(cambios).eq("id", id)
  if (error) console.warn("No se pudo actualizar el registro del correo:", error.message)
}
