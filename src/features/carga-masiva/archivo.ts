import ExcelJS from 'exceljs'
import {
  ENCABEZADOS,
  ENCABEZADOS_OBLIGATORIOS,
  MAX_BYTES_ARCHIVO,
  MAX_FILAS,
  normalizarClave,
  type ResultadoLectura,
  type TipoCarga,
} from './tipos'

/**
 * Parser CSV (RFC 4180): comillas dobles al inicio del campo, `""` escapado, saltos de línea dentro de
 * comillas, CRLF. Comillas sin cerrar al final ⇒ `null`.
 */
export function parsearCsv(texto: string): string[][] | null {
  if (texto.charCodeAt(0) === 0xfeff) texto = texto.slice(1)
  const sep = detectarSeparador(texto)
  const filas: string[][] = []
  let fila: string[] = []
  let celda = ''
  let comillas = false
  let inicioCampo = true
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]
    if (comillas) {
      if (c === '"') {
        if (texto[i + 1] === '"') {
          celda += '"'
          i++
        } else comillas = false
      } else celda += c
      continue
    }
    if (c === '"' && inicioCampo) {
      comillas = true
      inicioCampo = false
    } else if (c === sep) {
      fila.push(celda)
      celda = ''
      inicioCampo = true
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++
      fila.push(celda)
      filas.push(fila)
      fila = []
      celda = ''
      inicioCampo = true
    } else {
      celda += c
      inicioCampo = false
    }
  }
  if (comillas) return null
  if (celda !== '' || fila.length > 0) {
    fila.push(celda)
    filas.push(fila)
  }
  return filas
}

/** `;` o `,`: el que más aparece fuera de comillas en la primera línea. */
function detectarSeparador(texto: string): ',' | ';' {
  let comas = 0
  let puntoComa = 0
  let comillas = false
  for (const c of texto) {
    if (c === '"') comillas = !comillas
    else if (!comillas && (c === '\n' || c === '\r')) break
    else if (!comillas && c === ',') comas++
    else if (!comillas && c === ';') puntoComa++
  }
  return puntoComa > comas ? ';' : ','
}

function decodificar(datos: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(datos)
  } catch {
    // Excel en Windows guarda CSV en ANSI.
    return new TextDecoder('windows-1252').decode(datos)
  }
}

const dosDigitos = (n: number) => String(n).padStart(2, '0')

/** Número sin decimales ni notación científica cuando es entero (teléfonos, tarjetas). */
export function numeroATexto(n: number): string {
  if (Number.isInteger(n)) return BigInt(n).toString()
  return String(n)
}

function celdaATexto(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return numeroATexto(v)
  if (typeof v === 'string') return v
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'
  if (v instanceof Date) {
    // exceljs entrega las fechas como UTC a medianoche.
    return `${v.getUTCFullYear()}-${dosDigitos(v.getUTCMonth() + 1)}-${dosDigitos(v.getUTCDate())}`
  }
  if ('richText' in v) return v.richText.map((t) => t.text).join('')
  if ('formula' in v || 'sharedFormula' in v) {
    const r = (v as { result?: unknown }).result
    if (r === undefined || r === null || (typeof r === 'object' && !(r instanceof Date))) return ''
    return celdaATexto(r as ExcelJS.CellValue)
  }
  if ('text' in v) {
    const t: unknown = v.text
    if (typeof t === 'string') return t
    if (t && typeof t === 'object' && 'richText' in t) {
      return (t as ExcelJS.CellRichTextValue).richText.map((x) => x.text).join('')
    }
    return ''
  }
  if ('error' in v) return ''
  return String(v)
}

async function leerExcel(datos: ArrayBuffer): Promise<string[][] | null> {
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(datos)
  } catch {
    return null
  }
  const hoja = wb.worksheets[0]
  if (!hoja) return []
  const filas: string[][] = []
  hoja.eachRow({ includeEmpty: true }, (row, n) => {
    const valores: string[] = []
    for (let c = 1; c <= row.cellCount; c++) valores.push(celdaATexto(row.getCell(c).value))
    filas[n - 1] = valores
  })
  for (let i = 0; i < filas.length; i++) filas[i] ??= []
  return filas
}

/** Nombre del encabezado para buscar: sin acentos, minúsculas, espacios/guiones como `_`. */
const claveEncabezado = (s: string) => normalizarClave(s).replace(/[\s-]+/g, '_')

/**
 * Lee la primera hoja de un `.xlsx` o un `.csv` y devuelve una fila por renglón con los encabezados
 * canónicos del tipo (columnas ausentes = ''). Valores recortados; renglones vacíos se omiten. Cada fila
 * trae además `__fila` con su número de renglón en el archivo (lo usa `validar`).
 */
export async function leerArchivo(nombre: string, datos: ArrayBuffer, tipo: TipoCarga): Promise<ResultadoLectura> {
  if (datos.byteLength > MAX_BYTES_ARCHIVO) return { ok: false, error: 'El archivo excede 5 MB' }
  const ext = nombre.toLowerCase().split('.').pop()
  let tabla: string[][] | null
  if (ext === 'csv') {
    tabla = parsearCsv(decodificar(datos))
    if (tabla === null) return { ok: false, error: 'CSV inválido: comillas sin cerrar' }
  } else if (ext === 'xlsx') tabla = await leerExcel(datos)
  else return { ok: false, error: 'Formato no soportado: usa un archivo .xlsx o .csv' }
  if (tabla === null) return { ok: false, error: 'No se pudo leer el archivo de Excel' }

  const inicio = tabla.findIndex((f) => f.some((c) => c.trim() !== ''))
  if (inicio === -1) return { ok: false, error: 'El archivo está vacío' }

  const canonicos = ENCABEZADOS[tipo]
  const columnas: (string | null)[] = []
  const desconocidos: string[] = []
  for (const h of tabla[inicio]) {
    const texto = h.trim()
    if (texto === '') {
      columnas.push(null)
      continue
    }
    const clave = claveEncabezado(texto)
    const canon = canonicos.find((c) => c === clave)
    if (!canon) desconocidos.push(texto)
    else if (columnas.includes(canon)) return { ok: false, error: `Columna repetida: ${texto}` }
    columnas.push(canon ?? null)
  }
  if (desconocidos.length > 0) {
    return {
      ok: false,
      error: `Columnas no reconocidas: ${desconocidos.join(', ')}. Columnas válidas: ${canonicos.join(', ')}`,
    }
  }
  const faltantes = ENCABEZADOS_OBLIGATORIOS[tipo].filter((c) => !columnas.includes(c))
  if (faltantes.length > 0) return { ok: false, error: `Falta la columna obligatoria: ${faltantes.join(', ')}` }

  const filas: Record<string, string>[] = []
  for (let i = inicio + 1; i < tabla.length; i++) {
    const valores = tabla[i]
    if (!valores.some((v) => v.trim() !== '')) continue
    const fila: Record<string, string> = { __fila: String(i + 1) }
    for (const c of canonicos) fila[c] = ''
    columnas.forEach((c, j) => {
      if (c) fila[c] = (valores[j] ?? '').trim()
    })
    filas.push(fila)
    if (filas.length > MAX_FILAS) return { ok: false, error: 'El archivo excede 5,000 filas' }
  }
  if (filas.length === 0) return { ok: false, error: 'El archivo no tiene filas de datos' }
  return { ok: true, filas }
}
