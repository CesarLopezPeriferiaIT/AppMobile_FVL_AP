/**
 * Discharge outcomes, education options, suggested controls and validation.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { BUNDLED_PARAMETERS, type ClinicalParameters } from './clinical-parameters';

/** Egreso (HU-32). Fechas en días calendario sobre la fecha local de la sede (Colombia, UTC−5). */
export const OUTCOMES = [
  'Parto y puerperio inmediato',
  'Remisión',
  'Observación o alta con signos de alarma',
  'Se desconoce',
] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const EDUCATION_OPTIONS = [
  'Educación',
  'Signos de alarma',
  'Controles',
  'Lactancia materna',
  'Planificación postevento',
] as const;

const SITE_OFFSET_MINUTES = -300;

function localDate(iso: string) {
  return new Date(Date.parse(iso) + SITE_OFFSET_MINUTES * 60_000);
}
function addDays(date: Date, days: number) {
  const next = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days),
  );
  return next.toISOString().slice(0, 10);
}

export function suggestedControls(
  birthAt: string,
  params: ClinicalParameters = BUNDLED_PARAMETERS,
) {
  const birth = localDate(birthAt);
  const { first, second } = params.dischargeControlDays;
  return {
    firstFrom: addDays(birth, first[0]),
    firstTo: addDays(birth, first[1]),
    second: addDays(birth, second),
  };
}

export type DischargeProblem = 'outcome' | 'destination' | 'destination-too-long' | null;

export function validateDischarge(value: {
  readonly outcome?: unknown;
  readonly destination?: unknown;
}): DischargeProblem {
  if (!OUTCOMES.includes(value.outcome as Outcome)) return 'outcome';
  if (value.outcome !== 'Remisión') return null;
  const destination = typeof value.destination === 'string' ? value.destination.trim() : '';
  if (!destination) return 'destination';
  return destination.length > 200 ? 'destination-too-long' : null;
}

export const msg33 = (outcome: string) => `¿Cerrar la visita con desenlace ${outcome}?`;
