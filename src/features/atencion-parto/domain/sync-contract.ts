/**
 * Visit operation, receipt and delivery contracts for sync.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { Capture, ScreenId, Visit } from './visit';

export interface VisitOperation {
  readonly schemaVersion: 1;
  readonly opId: string;
  readonly visitId: string;
  readonly type: 'CREATE_VISIT' | 'RECORD_EVENTS';
  readonly baseVersion: string | null;
  readonly snapshot?: Visit;
  readonly payload: {
    readonly episodeId: string;
    readonly openedAt: string;
    readonly screenId: ScreenId;
    readonly fields: Capture;
    readonly ruleSetId: string;
    readonly eventType?: string;
    readonly provenance?: {
      readonly evaluatedAt: string;
      readonly ruleIds: readonly string[];
      readonly engineVersion?: string;
      readonly parametersVersion?: string;
    };
    /** Conducta del motor para el paso (mat_ap_clasificacion.conducta). */
    readonly guidance?: readonly string[];
    /** Alertas del motor con código y nivel (mat_alerta). */
    readonly alerts?: readonly { readonly code: string; readonly level: string }[];
  };
}

export interface VisitReceipt {
  readonly opId: string;
  readonly visitId: string;
  readonly state: 'APLICADA';
  readonly resultVersion: string;
  readonly receiptId?: string;
  readonly acknowledgedAt?: string;
}

export interface VisitDelivery {
  readonly visitId: string;
  readonly closed: boolean;
  readonly remaining: number;
  readonly updatedAt: string;
  readonly state: 'pending' | 'sent' | 'failed' | 'conflict' | 'rejected';
}

/**
 * Motivo por el que una visita no se puede enviar hasta que alguien la revise: el servidor tiene otra
 * versión (`conflict`) o no admite el cambio (`rejected`). Repetir el envío no lo resuelve.
 */
export type VisitBlock = 'conflict' | 'rejected';

/** El servidor respondió sobre esta visita y la dejó retenida; las demás pueden seguir enviándose. */
export type VisitBlockedError = Error & { readonly visitBlock: VisitBlock };

export const visitBlockedError = (visitBlock: VisitBlock, cause?: unknown): VisitBlockedError =>
  Object.assign(
    new Error(visitBlock === 'conflict' ? 'AP_SYNC_CONFLICT' : 'AP_SYNC_REJECTED', { cause }),
    { visitBlock },
  );

export const isVisitBlockedError = (error: unknown): error is VisitBlockedError =>
  error instanceof Error && 'visitBlock' in error;
