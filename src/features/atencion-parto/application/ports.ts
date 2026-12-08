import type { Capture, ScreenId, Visit } from '../domain/visit';
import type { VisitOperation, VisitReceipt } from '../domain/sync-contract';

export interface VisitRepository {
  list(): Promise<Visit[]>;
  get(id: string): Promise<Visit | null>;
  save(visit: Visit, operation: VisitOperation, expectedRevision: number): Promise<void>;
  nextOperation(): Promise<VisitOperation | null>;
  applyReceipt(receipt: VisitReceipt): Promise<void>;
  close(): Promise<void>;
}

export interface CaptureEvaluation {
  readonly errors: readonly string[];
  readonly alerts: readonly string[];
  readonly guidance?: readonly string[];
  readonly eligible: boolean | null;
  readonly nextScreen: ScreenId;
  readonly complete: boolean;
  readonly derivedFields?: Capture;
  readonly provenance?: { readonly evaluatedAt: string; readonly ruleIds: readonly string[] };
}

export interface VisitResources {
  readonly ruleSetId: string;
  evaluate(screen: ScreenId, fields: Capture): CaptureEvaluation;
}
