/**
 * Second stage of labor rules: parity, proposed start and time limit.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { latestFact, type ClinicalFact } from './clinical-fact';
import { BUNDLED_PARAMETERS, type ClinicalParameters } from './clinical-parameters';
import type { PartogramEntry } from './partogram';
import { elapsedMinutes } from './protocol';
import type { Capture } from './visit';

/** Expulsivo y nacimiento (HU-25). Límites: nulípara más de 3 h, multípara más de 2 h. */
export type Parity = 'Nulípara' | 'Multípara';

export function parityOf(fields: Capture): Parity | null {
  const births = fields.partos;
  if (typeof births === 'number' && Number.isInteger(births) && births >= 0)
    return births === 0 ? 'Nulípara' : 'Multípara';
  return fields.paridad === 'Nulípara' || fields.paridad === 'Multípara' ? fields.paridad : null;
}

export const EXPULSIVE_LIMIT_MINUTES: Readonly<Record<Parity, number>> =
  BUNDLED_PARAMETERS.expulsiveLimitMinutes;

/** Hora propuesta: primera toma vigente con 10 cm (con tacto o de la apertura). */
export function proposedExpulsiveStart(entries: readonly PartogramEntry[]): string | null {
  return (
    entries.find((entry) => entry.fields.tacto !== false && entry.fields.dilatacion === 10)
      ?.capturedAt ?? null
  );
}

export function expulsiveStart(
  entries: readonly PartogramEntry[],
  facts: readonly ClinicalFact[] | undefined,
): string | null {
  const recorded = latestFact(facts, 'inicio_expulsivo')?.value.hora;
  return typeof recorded === 'string' ? recorded : proposedExpulsiveStart(entries);
}

export type ExpulsiveStatus =
  | { readonly kind: 'no-start' }
  | { readonly kind: 'no-parity'; readonly startAt: string; readonly minutes: number }
  | {
      readonly kind: 'on-time' | 'exceeded';
      readonly parity: Parity;
      readonly startAt: string;
      readonly minutes: number;
      readonly limitMinutes: number;
    };

export function expulsiveStatus(
  entries: readonly PartogramEntry[],
  facts: readonly ClinicalFact[] | undefined,
  fields: Capture,
  now: string,
  params: ClinicalParameters = BUNDLED_PARAMETERS,
): ExpulsiveStatus {
  const startAt = expulsiveStart(entries, facts);
  if (!startAt) return { kind: 'no-start' };
  const minutes = elapsedMinutes(startAt, now);
  const parity = parityOf(fields);
  if (!parity) return { kind: 'no-parity', startAt, minutes };
  const limitMinutes = params.expulsiveLimitMinutes[parity];
  return {
    kind: minutes > limitMinutes ? 'exceeded' : 'on-time',
    parity,
    startAt,
    minutes,
    limitMinutes,
  };
}

/** Nacimiento registrado (hecho «nacimiento» con parto logrado y hora). */
export function birthRecorded(facts: readonly ClinicalFact[] | undefined): string | null {
  const birth = latestFact(facts, 'nacimiento');
  return birth?.value.logrado === true && typeof birth.value.hora === 'string'
    ? birth.value.hora
    : null;
}

export const MSG_23 = 'El flujograma indica remitir.';
