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
  readonly state: 'pending' | 'sent' | 'failed' | 'conflict';
}
