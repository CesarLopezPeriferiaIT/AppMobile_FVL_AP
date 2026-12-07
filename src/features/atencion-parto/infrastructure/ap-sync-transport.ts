import type { AxiosInstance } from 'axios';
import { isNonBlankString, isRecord } from '../../../core/network/api-envelope';
import { createVisitSync } from '../application/sync-visits';
import type { VisitOperation, VisitReceipt } from '../domain/sync-contract';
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
  // Debe usar credenciales ligadas a la cuenta e instalación que abrieron la base.
  readonly client: Pick<AxiosInstance, 'post'>;
  // Entrega el JSON protegido de U-04 con el perfil aprobado, listo para guardar y enviar.
  readonly protectOperation: (operation: VisitOperation) => Promise<string>;
};

type ProtectedSyncDeps = VisitSyncBinding & {
  readonly repository: ReturnType<typeof createVisitRepository>;
  readonly authorized: () => boolean;
};

const maxServerVersion = '9223372036854775807';
const isServerVersion = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[1-9]\d{0,18}$/.test(value) &&
  (value.length < maxServerVersion.length || value <= maxServerVersion);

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
}: ProtectedSyncDeps) {
  return createVisitSync(
    repository,
    async (operation) => {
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
    },
    authorized,
  );
}
