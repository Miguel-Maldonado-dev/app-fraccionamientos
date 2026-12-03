"use client";

import { useId, useState } from "react";
import { useController, type Control } from "react-hook-form";
import { CopyButton } from "@/components/copy-button";
import { Label } from "@/components/ui/label";
import {
  componerCodigoTarjeta,
  desglosarCodigoTarjeta,
} from "../codigo-tarjeta";
import type { TarjetaInput } from "../schemas";

const campo =
  "flex h-10 items-center rounded-md border bg-background pl-3 has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-ring has-[input:focus-visible]:ring-offset-2 has-[input:focus-visible]:ring-offset-background";

function CampoNumerico({
  id,
  label,
  value,
  maxLength,
  invalido,
  onChange,
  requerido,
  copiable = true,
}: {
  id: string;
  label: string;
  value: string;
  maxLength: number;
  invalido?: boolean;
  requerido?: boolean;
  copiable?: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs font-medium">
        {label}{" "}
        {requerido ? <span className="text-danger-foreground">*</span> : null}
      </Label>
      <div
        className={`${campo} ${copiable ? "pr-0.5" : "pr-3"} ${invalido ? "border-danger-foreground" : "border-border"}`}
      >
        <input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          maxLength={maxLength}
          value={value}
          aria-invalid={invalido || undefined}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
          className="min-w-0 flex-1 bg-transparent text-sm tabular-nums outline-none"
        />
        {copiable ? (
          <CopyButton
            value={value}
            label={`Copiar ${label}`}
            disabled={!value}
          />
        ) : null}
      </div>
    </div>
  );
}

/**
 * Captura del número de tarjeta con sus dos formas vinculadas: el código que entrega el lector
 * y, si no hay lector, Facility y Card ID. Editar cualquiera actualiza la otra; se guarda el código.
 */
export function CodigoTarjetaCaptura({
  control,
}: {
  control: Control<TarjetaInput>;
}) {
  const base = useId();
  const { field, fieldState } = useController({ control, name: "numero" });
  // Facility y Card ID escritos a mano; null cuando mandan los valores derivados del código.
  const [partes, setPartes] = useState<{
    facility: string;
    cardId: string;
  } | null>(null);

  const numero = field.value ?? "";
  const desglose = desglosarCodigoTarjeta(numero);
  const facility =
    partes?.facility ?? (desglose.ok ? String(desglose.facility) : "");
  const cardId = partes?.cardId ?? (desglose.ok ? String(desglose.cardId) : "");
  const composicion = partes
    ? componerCodigoTarjeta(partes.facility, partes.cardId)
    : null;
  const parteExcedida =
    composicion && !composicion.ok && composicion.motivo === "excede-16-bits";

  function editarCodigo(v: string) {
    setPartes(null);
    field.onChange(v);
  }

  function editarPartes(f: string, c: string) {
    setPartes({ facility: f, cardId: c });
    const r = componerCodigoTarjeta(f, c);
    field.onChange(r.ok ? r.codigo : "");
  }

  const errorCodigo =
    !partes && numero && !desglose.ok && desglose.motivo === "excede-32-bits"
      ? "El código excede 32 bits (máximo 4294967295)"
      : fieldState.error && !partes
        ? fieldState.error.message
        : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <CampoNumerico
          id={`${base}-numero`}
          label="Número de tarjeta"
          requerido
          copiable={false}
          maxLength={10}
          value={numero}
          invalido={Boolean(errorCodigo)}
          onChange={editarCodigo}
        />
        <p
          className={`text-xs ${errorCodigo ? "text-danger-foreground" : "text-muted-foreground"}`}
        >
          {errorCodigo ?? "Escanéalo con el lector o escríbelo."}
        </p>
      </div>

      <div className="rounded-md bg-muted/60 p-3">
        <p className="mb-2 text-xs text-muted-foreground">
          ¿Sin lector? Escribe Facility y Card ID y el número se calcula solo.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <CampoNumerico
            id={`${base}-facility`}
            label="Facility"
            maxLength={5}
            value={facility}
            invalido={Boolean(
              parteExcedida && Number(partes?.facility) > 65535,
            )}
            onChange={(v) => editarPartes(v, cardId)}
          />
          <CampoNumerico
            id={`${base}-card`}
            label="Card ID"
            maxLength={5}
            value={cardId}
            invalido={Boolean(parteExcedida && Number(partes?.cardId) > 65535)}
            onChange={(v) => editarPartes(facility, v)}
          />
        </div>
        {parteExcedida ? (
          <p className="mt-2 text-xs text-danger-foreground">
            Facility y Card ID van de 0 a 65535.
          </p>
        ) : null}
      </div>
    </div>
  );
}
