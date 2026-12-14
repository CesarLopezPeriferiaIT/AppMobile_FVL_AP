/**
 * Parsing and hints for clinical numeric inputs.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */

export type ClinicalNumberFormat = {
  readonly tipo: string;
  readonly precision?: number;
  readonly rango?: readonly number[];
};

export function parseClinicalNumber(
  value: string | number | null | undefined,
  field: ClinicalNumberFormat,
): { readonly value: number | null; readonly error?: undefined } | { readonly error: string } {
  const text = value === null || value === undefined ? '' : String(value).trim();
  if (!text) return { value: null };
  const integer = field.tipo === 'entero';
  const pattern = integer ? /^[+-]?\d+$/ : /^[+-]?\d+(?:[.,]\d+)?$/;
  if (!pattern.test(text))
    return {
      error: integer
        ? 'Ingrese un número entero, sin decimales.'
        : 'Ingrese un número; puede usar coma o punto decimal.',
    };
  const fraction = text.split(/[.,]/)[1];
  if (!integer && field.precision !== undefined && fraction && fraction.length > field.precision) {
    return { error: `Ingrese como máximo ${field.precision} decimal, sin redondear el dato.` };
  }
  const number = Number(text.replace(',', '.'));
  if (!Number.isFinite(number) || (integer && !Number.isSafeInteger(number)))
    return { error: 'Ingrese un número válido.' };
  return { value: number };
}

export function clinicalNumberHint(field: ClinicalNumberFormat): string {
  const type =
    field.tipo === 'entero'
      ? 'Número entero, sin decimales.'
      : `Número con hasta ${field.precision ?? 1} decimal; use coma o punto.`;
  return field.rango ? `${type} Rango de referencia: ${field.rango[0]} a ${field.rango[1]}.` : type;
}
