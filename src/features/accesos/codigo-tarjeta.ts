const MAX_UINT32 = 0xffffffff;
const SOLO_DIGITOS = /^\d+$/;

export type DesgloseTarjeta =
  | { ok: true; facility: number; cardId: number }
  | { ok: false; motivo: "invalido" | "excede-32-bits" };

/**
 * Separa el código combinado de la tarjeta (uint32) en Facility, los 16 bits altos
 * (`codigo >> 16`), y Card ID, los 16 bits bajos (`codigo & 0xFFFF`).
 */
export function desglosarCodigoTarjeta(valor: string): DesgloseTarjeta {
  if (!SOLO_DIGITOS.test(valor)) return { ok: false, motivo: "invalido" };
  const codigo = Number(valor);
  if (codigo > MAX_UINT32) return { ok: false, motivo: "excede-32-bits" };
  // `>>>` trabaja sin signo: con `>>` los códigos de 2^31 en adelante darían negativos.
  return { ok: true, facility: codigo >>> 16, cardId: codigo & 0xffff };
}

export const MAX_PARTE_TARJETA = 0xffff;

export type ComposicionTarjeta =
  | { ok: true; codigo: string }
  | { ok: false; motivo: "incompleto" | "invalido" | "excede-16-bits" };

/**
 * Inverso de `desglosarCodigoTarjeta`: une Facility (16 bits altos) y Card ID (16 bits bajos)
 * en el código combinado, `facility * 65536 + cardId`.
 */
export function componerCodigoTarjeta(
  facility: string,
  cardId: string,
): ComposicionTarjeta {
  const f = facility.trim();
  const c = cardId.trim();
  if (!f || !c) return { ok: false, motivo: "incompleto" };
  if (!SOLO_DIGITOS.test(f) || !SOLO_DIGITOS.test(c))
    return { ok: false, motivo: "invalido" };
  const fn = Number(f);
  const cn = Number(c);
  if (fn > MAX_PARTE_TARJETA || cn > MAX_PARTE_TARJETA)
    return { ok: false, motivo: "excede-16-bits" };
  return { ok: true, codigo: String(fn * 0x10000 + cn) };
}
