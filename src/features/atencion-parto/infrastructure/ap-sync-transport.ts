/**
 * HTTP transport that sends protected visit operations to the attention service.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { isAxiosError, type AxiosInstance } from 'axios';
import { isNonBlankString, isRecord } from '../../../core/network/api-envelope';
import { createVisitSync } from '../application/sync-visits';
import {
  visitBlockedError,
  type VisitBlock,
  type VisitOperation,
  type VisitReceipt,
} from '../domain/sync-contract';
import type { createVisitRepository } from './sqlite-visit-repository';

// U-04 must map local capture payloads to the approved event DTOs and D-02 envelope.
export interface ApSyncTransport {
  send(operation: VisitOperation): Promise<VisitReceipt>;
}

export const pendingInstitutionalTransport: ApSyncTransport = {
  send: async () => {
    throw new Error('AP_SYNC_CONTRACT_PENDING');
  },
};

export type VisitSyncBinding = {
  readonly requiresSnapshot?: boolean;
  // Debe usar credenciales ligadas a la cuenta e instalación que abrieron la base.
  readonly client: Pick<AxiosInstance, 'post'>;
  // Entrega el JSON protegido de U-04 con el perfil aprobado, listo para guardar y enviar.
  readonly protectOperation: (operation: VisitOperation) => Promise<string>;
};

type ProtectedSyncDeps = VisitSyncBinding & {
  readonly repository: ReturnType<typeof createVisitRepository>;
  readonly authorized: () => boolean;
  readonly onDeliveryProblem?: (opId: string, kind: 'failed' | VisitBlock) => Promise<void>;
  readonly isConflicted?: (visitId: string) => Promise<boolean>;
  readonly onAttempt?: (visitId: string | null) => void;
};

const maxServerVersion = '9223372036854775807';
const isServerVersion = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[1-9]\d{0,18}$/.test(value) &&
  (value.length < maxServerVersion.length || value <= maxServerVersion);

// Respuestas de Atenciones sobre el contenido de la operación: repetir los mismos bytes da lo mismo.
const REJECTION_CODES: readonly unknown[] = [
  'INVALID_ENVELOPE',
  'INVALID_PROTECTED_PAYLOAD',
  'OPERATION_NOT_ADMITTED',
  'RESOURCE_NOT_FOUND',
];

/**
 * Distingue lo que retiene solo a esta visita de lo que impide enviar cualquiera. Un rechazo se reconoce
 * por el código de Atenciones y no por el estado HTTP: un 403 o un 404 del gateway, un servicio caído o una
 * sesión vencida no dicen nada de la visita y se reintentan.
 */
function blockOf(error: unknown): VisitBlock | null {
  if (!isAxiosError(error) || !error.response) return null;
  const { status } = error.response;
  const data: unknown = error.response.data;
  if (status === 409) return 'conflict';
  return status >= 400 &&
    status < 500 &&
    isRecord(data) &&
    data.error === true &&
    REJECTION_CODES.includes(data.code)
    ? 'rejected'
    : null;
}

function readReceipt(body: unknown, operation: VisitOperation): VisitReceipt {
  if (!isRecord(body) || body.error !== false || body.code !== 'OK')
    throw new Error('INVALID_RECEIPT');
  const data = body.data;
  if (
    !isRecord(data) ||
    data.status !== 'APPLIED' ||
    data.operationId !== operation.opId ||
    data.visitId !== operation.visitId ||
    !isServerVersion(data.serverVersion) ||
    !isNonBlankString(data.receiptId) ||
    typeof data.acknowledgedAt !== 'string' ||
    !Number.isFinite(Date.parse(data.acknowledgedAt))
  )
    throw new Error('INVALID_RECEIPT');

  return {
    opId: operation.opId,
    visitId: operation.visitId,
    state: 'APLICADA',
    resultVersion: data.serverVersion,
    receiptId: data.receiptId,
    acknowledgedAt: data.acknowledgedAt,
  };
}

export function createProtectedVisitSync({
  repository,
  client,
  protectOperation,
  authorized,
  onDeliveryProblem,
  isConflicted,
  onAttempt,
}: ProtectedSyncDeps) {
  return createVisitSync(
    repository,
    async (operation) => {
      if (await isConflicted?.(operation.visitId)) throw new Error('AP_SYNC_CONFLICT');
      onAttempt?.(operation.visitId);
      try {
        const body = await repository.prepareRequest(operation.opId, () =>
          protectOperation(operation),
        );
        if (!authorized()) throw new Error('AUTH_REQUIRED');
        // U-04 calcula la huella con los bytes recibidos. Axios no debe volver a serializarlos.
        const response = await client.post<unknown>('/ap/sync/operations', body, {
          headers: { 'Content-Type': 'application/json' },
          transformRequest: [(data) => data],
        });
        return readReceipt(response.data, operation);
      } catch (error) {
        if (authorized() && onDeliveryProblem) {
          const block = blockOf(error);
          await onDeliveryProblem(operation.opId, block ?? 'failed');
          if (block) throw visitBlockedError(block, error);
        }
        throw error;
      } finally {
        onAttempt?.(null);
      }
    },
    authorized,
  );
}
