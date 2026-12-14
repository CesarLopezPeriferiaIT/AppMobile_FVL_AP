/**
 * Visit entity, screens, captures and lock state.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { ClinicalFact } from './clinical-fact';
import type { Partogram } from './partogram';
import type { Protocol } from './protocol';

export type ScreenId =
  | 'P-01'
  | 'P-02'
  | 'P-03'
  | 'P-04'
  | 'P-05'
  | 'P-06'
  | 'P-07'
  | 'P-09'
  | 'P-14'
  | 'P-15'
  | 'P-16'
  | 'P-17'
  | 'P-18'
  | 'P-20'
  | 'P-21'
  | 'P-22'
  | 'P-23'
  | 'P-24'
  | 'P-25';
export type Capture = Readonly<Record<string, string | number | boolean | null>>;
export interface Visit {
  readonly id: string;
  readonly episodeId: string;
  readonly subject: string;
  readonly siteId: string;
  readonly ruleSetId: string;
  readonly openedAt: string;
  readonly updatedAt: string;
  readonly screen: ScreenId;
  readonly revision: number;
  readonly fields: Capture;
  readonly eligible: boolean | null;
  readonly completed: boolean;
  readonly closed: boolean;
  readonly serverVersion: string | null;
  readonly alerts?: readonly string[];
  readonly guidance?: readonly string[];
  readonly closePending?: boolean;
  /** HU-32: cierre confirmado localmente, a la espera del acuse del servidor (D-05). */
  readonly closeConfirmation?: 'pending';
  readonly observationPrepared?: boolean;
  readonly partogram?: Partogram;
  readonly clinicalFacts?: readonly ClinicalFact[];
  readonly protocols?: readonly Protocol[];
}

export function laborPhase(dilatacion: unknown, birthAt?: unknown): string {
  if (typeof birthAt === 'string' && birthAt.trim().length > 0) return 'Posparto';
  if (typeof dilatacion !== 'number' || !Number.isInteger(dilatacion)) return 'Fase por definir';
  if (dilatacion >= 1 && dilatacion <= 4) return 'Fase latente';
  if (dilatacion >= 5 && dilatacion <= 9) return 'Fase activa';
  if (dilatacion === 10) return 'Expulsivo';
  return 'Fase por definir';
}

/** Una visita cerrada o con cierre pendiente de confirmación no admite capturas. */
export const isVisitLocked = (visit: Pick<Visit, 'closed' | 'closeConfirmation'>) =>
  visit.closed || visit.closeConfirmation === 'pending';
