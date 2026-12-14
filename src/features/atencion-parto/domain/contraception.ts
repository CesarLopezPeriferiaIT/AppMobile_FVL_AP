/**
 * Postpartum contraception categories by method, interval and risk factors.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import {
  BUNDLED_PARAMETERS,
  HORMONAL_METHODS,
  rowFor,
  type CellValue,
  type ClinicalParameters,
  type HormonalMethod,
} from './clinical-parameters';
import { elapsedMinutes } from './protocol';

/**
 * Anticoncepción postevento (HU-31). DIU en minutos desde el alumbramiento; demás métodos en
 * días completos desde el nacimiento (decisión Q5A). Bordes sin fila y celdas no especificadas
 * devuelven «pendiente» (decisión 3A, V-27).
 */
export const METHOD_LABEL: Readonly<Record<HormonalMethod | 'diu', string>> = {
  diu: 'DIU de cobre o DIU-LNG',
  implante: 'Implante',
  solo_progestina: 'Píldora de solo progestina',
  medroxiprogesterona: 'Acetato de medroxiprogesterona',
  orales_combinados: 'Anticonceptivos orales combinados',
};
export const CHOSEN_METHODS = [
  'DIU cobre',
  'DIU levonorgestrel',
  'Implante',
  'Píldora de solo progestina',
  'Medroxiprogesterona',
  'Anticonceptivos orales combinados',
  'Ninguno',
] as const;

export type HormonalCell = CellValue | 'necesita-tev';
export type ContraceptionResult =
  | { readonly kind: 'needs-sepsis' }
  | { readonly kind: 'sepsis'; readonly iud: 4 }
  | {
      readonly kind: 'table';
      readonly iud: CellValue;
      readonly iudMinutes: number | null;
      readonly days: number;
      readonly hormonal: Readonly<Record<HormonalMethod, HormonalCell>> | 'necesita-lactancia';
    };

export function contraceptionCategories(
  input: {
    readonly sepsis?: unknown;
    readonly lactancia?: unknown;
    readonly tev?: unknown;
    readonly birthAt: string;
    readonly placentaAt: string | null;
  },
  now: string,
  params: ClinicalParameters = BUNDLED_PARAMETERS,
): ContraceptionResult {
  if (input.sepsis === true) return { kind: 'sepsis', iud: 4 };
  if (input.sepsis !== false) return { kind: 'needs-sepsis' };
  const iudMinutes = input.placentaAt ? elapsedMinutes(input.placentaAt, now) : null;
  const iud: CellValue =
    iudMinutes === null
      ? 'pendiente'
      : (rowFor(params.iudMinutes, iudMinutes)?.valor ?? 'pendiente');
  const days = Math.floor((Date.parse(now) - Date.parse(input.birthAt)) / 86_400_000);
  if (input.lactancia !== 'Con lactancia' && input.lactancia !== 'Sin lactancia')
    return { kind: 'table', iud, iudMinutes, days, hormonal: 'necesita-lactancia' };
  const table =
    input.lactancia === 'Con lactancia' ? params.hormonalDays.con : params.hormonalDays.sin;
  const row = rowFor(table, days);
  const hormonal = Object.fromEntries(
    HORMONAL_METHODS.map((method) => {
      const cell = row?.valor[method];
      if (cell === undefined) return [method, 'pendiente'];
      if (typeof cell === 'object') {
        if (input.tev !== true && input.tev !== false) return [method, 'necesita-tev'];
        return [method, input.tev ? cell.con_tev : cell.sin_tev];
      }
      return [method, cell];
    }),
  ) as Record<HormonalMethod, HormonalCell>;
  return { kind: 'table', iud, iudMinutes, days, hormonal };
}

/** Categoría del método elegido según el resultado; null si no aplica o no está definida. */
export function chosenCategory(result: ContraceptionResult, chosen: string): number | null {
  if (result.kind === 'needs-sepsis') return null;
  if (chosen === 'DIU cobre' || chosen === 'DIU levonorgestrel')
    return typeof result.iud === 'number' ? result.iud : null;
  if (result.kind === 'sepsis' || result.hormonal === 'necesita-lactancia') return null;
  const key: Partial<Record<string, HormonalMethod>> = {
    Implante: 'implante',
    'Píldora de solo progestina': 'solo_progestina',
    Medroxiprogesterona: 'medroxiprogesterona',
    'Anticonceptivos orales combinados': 'orales_combinados',
  };
  const method = key[chosen];
  const cell = method ? result.hormonal[method] : undefined;
  return typeof cell === 'number' ? cell : null;
}

export const MSG_31 =
  'Sepsis puerperal: DIU (cobre o LNG) es categoría 4, contraindicado hasta la resolución.';
export const msg32 = (category: number) =>
  `El método elegido es categoría ${category} para esta paciente.`;
