/**
 * Ports between the visit use cases and their repository and rule evaluator.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { ClinicalParameters } from '../domain/clinical-parameters';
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

export interface AlertRecord {
  readonly code: string;
  readonly level: string;
}

export interface CaptureEvaluation {
  readonly errors: readonly string[];
  readonly alerts: readonly string[];
  readonly guidance?: readonly string[];
  /**
   * Alertas del motor con su código y nivel, para que el servidor las guarde en `mat_alerta`
   * (persistencia HU-06 a HU-11). Sin código en el motor, se usa el de la regla con un ordinal.
   */
  readonly alertRecords?: readonly AlertRecord[];
  readonly eligible: boolean | null;
  readonly nextScreen: ScreenId;
  readonly complete: boolean;
  readonly derivedFields?: Capture;
  readonly provenance?: {
    readonly evaluatedAt: string;
    readonly ruleIds: readonly string[];
    readonly engineVersion?: string;
    readonly parametersVersion?: string;
  };
}

export interface VisitResources {
  readonly ruleSetId: string;
  /** HU-34: parámetros clínicos verificados del juego de reglas vigente. */
  readonly parameters?: ClinicalParameters;
  /** Sección publicada de la que salen `parameters`, para guardar la copia local. */
  readonly parametersSource?: Record<string, unknown>;
  evaluate(screen: ScreenId, fields: Capture): CaptureEvaluation;
}
