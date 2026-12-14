/**
 * Provisional fetal monitoring category and reassessment window.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { BUNDLED_PARAMETERS, type ClinicalParameters } from './clinical-parameters';
import type { PartogramEntry } from './partogram';
import { elapsedMinutes } from './protocol';

/**
 * Monitoría fetal intraparto (HU-26) y reanimación (HU-27).
 * La categoría es PROVISIONAL (decisión 2B): se muestra como pendiente y no dispara conducta
 * mientras la validación «categoria_trazado_calculada» no esté aprobada (V-15/V-17).
 *
 * Criterios transcritos del flujograma (figura 61, FL-MF01 a FL-MF03):
 * - I: FCF 110–160, variabilidad moderada («Normal» en la captura), sin desaceleraciones
 *   tardías ni variables (las tempranas pueden estar presentes).
 * - III: desaceleraciones tardías o variables recurrentes, bradicardia sostenida <110 con
 *   pérdida de variabilidad, o patrón sinusoidal. La toma no registra si una desaceleración es
 *   recurrente ni el patrón sinusoidal: se toman como III las desaceleraciones tardías o
 *   variables con variabilidad ausente y la FCF <110 con variabilidad ausente.
 * - II: cualquier otra combinación con datos completos.
 */
export type FetalCategory = 'I' | 'II' | 'III';
export type CategoryResult =
  | { readonly kind: 'category'; readonly category: FetalCategory; readonly entryAt: string }
  | { readonly kind: 'insufficient-data' };

export function provisionalCategory(entries: readonly PartogramEntry[]): CategoryResult {
  for (let i = entries.length - 1; i >= 0; i--) {
    const { fcf, variabilidad, desaceleraciones } = entries[i]!.fields;
    if (
      typeof fcf !== 'number' ||
      typeof variabilidad !== 'string' ||
      typeof desaceleraciones !== 'string'
    )
      continue;
    const lateOrVariable = desaceleraciones === 'Tardías' || desaceleraciones === 'Variables';
    let category: FetalCategory = 'II';
    if (
      fcf >= 110 &&
      fcf <= 160 &&
      variabilidad === 'Normal' &&
      (desaceleraciones === 'Ninguna' || desaceleraciones === 'Tempranas')
    )
      category = 'I';
    else if (variabilidad === 'Ausente' && (lateOrVariable || fcf < 110)) category = 'III';
    return { kind: 'category', category, entryAt: entries[i]!.capturedAt };
  }
  return { kind: 'insufficient-data' };
}

export const CATEGORY_CONDUCT: Readonly<Record<FetalCategory, string>> = {
  I: 'Continuar vigilancia de rutina y evaluar la detención de la fase activa.',
  II: 'Iniciar la reanimación fetal intrauterina y llamar a Hospital Padrino.',
  III: 'Iniciar la reanimación fetal intrauterina y llamar a Hospital Padrino.',
};

export const msg29 = (category: 'II' | 'III') =>
  `Trazado categoría ${category}: inicie la reanimación fetal intrauterina y llame a Hospital Padrino.`;
export const MSG_28 = 'EMERGENCIA: parto inmediato o traslado urgente a mayor complejidad.';
export const MSG_35 = 'Hipotensión materna persistente (TAS <100 mmHg): considere fenilefrina.';

/** Ventana de reevaluación 15–30 min desde el inicio de la reanimación (V-40). */
export type ReassessmentWindow = 'before' | 'open' | 'overdue';

export function reassessmentWindow(
  startedAt: string,
  now: string,
  params: ClinicalParameters = BUNDLED_PARAMETERS,
): ReassessmentWindow {
  const minutes = elapsedMinutes(startedAt, now);
  const [open, close] = params.reassessmentWindowMinutes;
  if (minutes < open) return 'before';
  return minutes <= close ? 'open' : 'overdue';
}

/** Propuesta MSG-35: dos tomas seguidas con TAS <100 desde el inicio de la reanimación. */
export function persistentHypotension(
  entries: readonly PartogramEntry[],
  startedAt: string,
): boolean {
  const since = Date.parse(startedAt);
  const tas = entries
    .filter(
      (entry) => Date.parse(entry.capturedAt) >= since && typeof entry.fields.tas === 'number',
    )
    .map((entry) => entry.fields.tas as number);
  return tas.some((value, i) => i > 0 && value < 100 && tas[i - 1]! < 100);
}
