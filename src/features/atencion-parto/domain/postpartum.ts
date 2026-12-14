/**
 * Placenta delivery and immediate postpartum control rules.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { currentFacts, latestFact, type ClinicalFact } from './clinical-fact';
import { BUNDLED_PARAMETERS, type ClinicalParameters } from './clinical-parameters';

/** Alumbramiento y posparto inmediato (HU-29, HU-30). Funciones puras con reloj y parámetros. */
export const UTEROTONIC_OPTIONS = [
  'Oxitocina 10 UI IM',
  'Oxitocina 5 UI IV lenta',
  'No administrado',
] as const;
export const TONE_OPTIONS = ['Contraído', 'Blando'] as const;
export const LACTATION_OPTIONS = ['Sí', 'No'] as const;

/** Alumbramiento registrado (HU-29): uterotónico vigente y hora, si se registró. */
export function placentaRecorded(facts: readonly ClinicalFact[] | undefined) {
  const uterotonic = latestFact(facts, 'uterotonico_alumbramiento');
  const placenta = latestFact(facts, 'hora_alumbramiento');
  return {
    uterotonic:
      typeof uterotonic?.value.uterotonico === 'string' ? uterotonic.value.uterotonico : null,
    at: typeof placenta?.value.hora === 'string' ? placenta.value.hora : null,
  };
}

const at = (ms: number) => new Date(ms).toISOString();

export interface PostpartumSchedule {
  /** Marcas de control de tono y dolor: nacimiento + k × intervalo hasta el fin de la ventana. */
  readonly slots: readonly string[];
  readonly windowEndsAt: string;
  /** Próximo control esperado o null cuando la ventana terminó. */
  readonly nextAt: string | null;
  readonly completed: boolean;
  readonly controls: number;
}

export function postpartumSchedule(
  birthAt: string,
  facts: readonly ClinicalFact[] | undefined,
  now: string,
  params: ClinicalParameters = BUNDLED_PARAMETERS,
): PostpartumSchedule {
  const birth = Date.parse(birthAt);
  const step = params.postpartum.intervalMinutes * 60_000;
  const end = birth + params.postpartum.windowMinutes * 60_000;
  const slots: string[] = [];
  for (let t = birth + step; t <= end; t += step) slots.push(at(t));
  const controls = currentFacts(facts).filter((fact) => fact.type === 'control_posparto');
  const last = controls.at(-1);
  const next = (last ? Date.parse(last.clinicalAt) : birth) + step;
  const completed = Date.parse(now) > end;
  return {
    slots,
    windowEndsAt: at(end),
    nextAt: completed || next > end ? null : at(next),
    completed,
    controls: controls.length,
  };
}

export type ControlProblem = 'MSG-01' | 'MSG-05' | null;

/** Tono obligatorio (MSG-01); TAS mayor que TAD (MSG-05). */
export function validatePostpartumControl(value: {
  readonly tono?: unknown;
  readonly tas?: unknown;
  readonly tad?: unknown;
}): ControlProblem {
  if (value.tono !== 'Contraído' && value.tono !== 'Blando') return 'MSG-01';
  if (typeof value.tas === 'number' && typeof value.tad === 'number' && value.tas <= value.tad)
    return 'MSG-05';
  return null;
}

/** Propuesta MSG-30 (V-29/V-30): tono blando o sangrado aumentado. */
export const softToneAlert = (value: {
  readonly tono?: unknown;
  readonly sangrado_aumentado?: unknown;
}) => value.tono === 'Blando' || value.sangrado_aumentado === true;

export const MSG_05 = 'La presión sistólica debe ser mayor que la diastólica.';
export const MSG_30 =
  'Vigile hemorragia: útero blando o sangrado aumentado. Considere el protocolo de hemorragia posparto.';
