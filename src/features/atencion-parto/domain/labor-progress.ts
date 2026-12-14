/**
 * Labor progress per centimeter and arrest of the active phase.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { latestFact, type ClinicalFact } from './clinical-fact';
import { BUNDLED_PARAMETERS, type ClinicalParameters } from './clinical-parameters';
import type { PartogramEntry } from './partogram';
import { elapsedMinutes } from './protocol';

/**
 * Progreso (HU-23) y detención (HU-24) de la fase activa. Funciones puras sobre las tomas
 * vigentes (`currentEntries`), los hechos vigentes y el instante actual.
 * Los tiempos se cuentan en minutos completos desde la hora clínica (decisión Q1A).
 */

/** Máximo por centímetro en minutos (FL-FA02, V-19), desde los parámetros versionados (HU-34). */
export const MAX_MINUTES_BY_CM = BUNDLED_PARAMETERS.progressMaxMinutesByCm;

const dilationOf = (entry: PartogramEntry): number | null => {
  const value = entry.fields.dilatacion;
  return entry.fields.tacto !== false && typeof value === 'number' && Number.isInteger(value)
    ? value
    : null;
};

export interface DilationAnchor {
  readonly dilation: number;
  readonly anchorAt: string;
  readonly minutes: number;
}

/**
 * Dilatación actual y ancla: primera toma del tramo final con la misma dilatación.
 * Las tomas sin tacto o sin dilatación no cambian el ancla; un retroceso abre un tramo nuevo.
 */
export function dilationAnchor(
  entries: readonly PartogramEntry[],
  now: string,
): DilationAnchor | null {
  const useful = entries.filter((entry) => dilationOf(entry) !== null);
  const last = useful.at(-1);
  if (!last) return null;
  const dilation = dilationOf(last)!;
  let anchor = last;
  for (let i = useful.length - 2; i >= 0 && dilationOf(useful[i]!) === dilation; i--)
    anchor = useful[i]!;
  return { dilation, anchorAt: anchor.capturedAt, minutes: elapsedMinutes(anchor.capturedAt, now) };
}

export type ProgressStatus =
  | { readonly kind: 'not-applicable'; readonly dilation: number | null }
  | {
      readonly kind: 'on-time' | 'exceeded';
      readonly dilation: number;
      readonly anchorAt: string;
      readonly minutes: number;
      readonly maxMinutes: number;
    };

export function laborProgress(
  entries: readonly PartogramEntry[],
  now: string,
  params: ClinicalParameters = BUNDLED_PARAMETERS,
): ProgressStatus {
  const anchor = dilationAnchor(entries, now);
  const maxMinutes = anchor ? params.progressMaxMinutesByCm[anchor.dilation] : undefined;
  if (!anchor || maxMinutes === undefined)
    return { kind: 'not-applicable', dilation: anchor?.dilation ?? null };
  return {
    kind: anchor.minutes > maxMinutes ? 'exceeded' : 'on-time',
    dilation: anchor.dilation,
    anchorAt: anchor.anchorAt,
    minutes: anchor.minutes,
    maxMinutes,
  };
}

/** Texto de MSG-26 con horas sin ceros sobrantes («2,5 h»). */
export function progressMessage(status: ProgressStatus): string | null {
  if (status.kind !== 'exceeded') return null;
  const hours = String(status.maxMinutes / 60).replace('.', ',');
  return `${status.dilation} cm por más de ${hours} h: considere titular oxitocina o amniotomía.`;
}

function latestValue(entries: readonly PartogramEntry[], name: string) {
  for (let i = entries.length - 1; i >= 0; i--) {
    const value = entries[i]!.fields[name];
    if (value !== null && value !== undefined && value !== '') return value;
  }
  return null;
}

export type ArrestResult =
  | { readonly kind: 'yes'; readonly branch: 'dinamica' | 'oxitocina'; readonly minutes: number }
  | { readonly kind: 'no' }
  | { readonly kind: 'pending'; readonly reason: 'oxitocina-6h-exactas' }
  | { readonly kind: 'insufficient-data' };

/**
 * RF-24.1: ≥6 cm, membranas «Rotas» y (≥4 h sin progreso con dinámica adecuada, o más de 6 h
 * sin progreso con oxitocina activa). 6 h exactas con oxitocina quedan pendientes (V-18).
 */
export function arrestOfActivePhase(
  entries: readonly PartogramEntry[],
  facts: readonly ClinicalFact[] | undefined,
  now: string,
  membranesAtOpening?: unknown,
  params: ClinicalParameters = BUNDLED_PARAMETERS,
): ArrestResult {
  const { dinamica, oxitocina } = params.arrestMinutes;
  const anchor = dilationAnchor(entries, now);
  const membranes = latestValue(entries, 'membranas') ?? membranesAtOpening ?? null;
  if (!anchor || anchor.dilation < 6 || anchor.dilation === 10) return { kind: 'no' };
  if (membranes === 'Íntegras') return { kind: 'no' };
  if (membranes !== 'Rotas') return { kind: 'insufficient-data' };
  const adequate = latestFact(facts, 'dinamica_adecuada')?.value.adecuada;
  if (adequate === true && anchor.minutes >= dinamica)
    return { kind: 'yes', branch: 'dinamica', minutes: anchor.minutes };
  const oxytocin = latestValue(entries, 'infusion_uterotonica_activa') === true;
  if (oxytocin && anchor.minutes > oxitocina)
    return { kind: 'yes', branch: 'oxitocina', minutes: anchor.minutes };
  if (oxytocin && anchor.minutes === oxitocina)
    return { kind: 'pending', reason: 'oxitocina-6h-exactas' };
  if (adequate !== true && adequate !== false && !oxytocin) return { kind: 'insufficient-data' };
  return { kind: 'no' };
}

export const MSG_27 = 'Detención de la fase activa: evalúe distocias. Cesárea o referencia.';
