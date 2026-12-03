import { describe, expect, it } from "vitest";
import {
  componerCodigoTarjeta,
  desglosarCodigoTarjeta,
} from "./codigo-tarjeta";

describe("desglosarCodigoTarjeta", () => {
  it("separa Facility (16 bits altos) y Card ID (16 bits bajos)", () => {
    expect(desglosarCodigoTarjeta("8518512")).toEqual({
      ok: true,
      facility: 129,
      cardId: 64368,
    });
  });

  it("ignora los ceros a la izquierda", () => {
    expect(desglosarCodigoTarjeta("0008517721")).toEqual({
      ok: true,
      facility: 129,
      cardId: 63577,
    });
  });

  it("cubre los extremos de 32 bits", () => {
    expect(desglosarCodigoTarjeta("0")).toEqual({
      ok: true,
      facility: 0,
      cardId: 0,
    });
    expect(desglosarCodigoTarjeta("65535")).toEqual({
      ok: true,
      facility: 0,
      cardId: 65535,
    });
    expect(desglosarCodigoTarjeta("65536")).toEqual({
      ok: true,
      facility: 1,
      cardId: 0,
    });
    expect(desglosarCodigoTarjeta("4294967295")).toEqual({
      ok: true,
      facility: 65535,
      cardId: 65535,
    });
  });

  it("rechaza códigos mayores a 32 bits", () => {
    expect(desglosarCodigoTarjeta("4294967296")).toEqual({
      ok: false,
      motivo: "excede-32-bits",
    });
    expect(desglosarCodigoTarjeta("9999999999")).toEqual({
      ok: false,
      motivo: "excede-32-bits",
    });
  });

  it("sin código o con caracteres no numéricos no hay desglose", () => {
    expect(desglosarCodigoTarjeta("")).toEqual({
      ok: false,
      motivo: "invalido",
    });
    expect(desglosarCodigoTarjeta("12a")).toEqual({
      ok: false,
      motivo: "invalido",
    });
    expect(desglosarCodigoTarjeta(" 12")).toEqual({
      ok: false,
      motivo: "invalido",
    });
  });
});

describe("componerCodigoTarjeta", () => {
  it("une Facility y Card ID en el código combinado", () => {
    expect(componerCodigoTarjeta("129", "64368")).toEqual({
      ok: true,
      codigo: "8518512",
    });
    expect(componerCodigoTarjeta("65535", "65535")).toEqual({
      ok: true,
      codigo: "4294967295",
    });
    expect(componerCodigoTarjeta("0", "0")).toEqual({ ok: true, codigo: "0" });
  });

  it("es el inverso del desglose", () => {
    for (const v of ["8518512", "8517721", "65536", "4294967295"]) {
      const d = desglosarCodigoTarjeta(v);
      if (!d.ok) throw new Error("desglose inválido");
      expect(
        componerCodigoTarjeta(String(d.facility), String(d.cardId)),
      ).toEqual({ ok: true, codigo: v });
    }
  });

  it("rechaza valores vacíos, no numéricos o mayores a 65535", () => {
    expect(componerCodigoTarjeta("", "1")).toEqual({
      ok: false,
      motivo: "incompleto",
    });
    expect(componerCodigoTarjeta("1a", "1")).toEqual({
      ok: false,
      motivo: "invalido",
    });
    expect(componerCodigoTarjeta("65536", "1")).toEqual({
      ok: false,
      motivo: "excede-16-bits",
    });
    expect(componerCodigoTarjeta("1", "70000")).toEqual({
      ok: false,
      motivo: "excede-16-bits",
    });
  });
});
