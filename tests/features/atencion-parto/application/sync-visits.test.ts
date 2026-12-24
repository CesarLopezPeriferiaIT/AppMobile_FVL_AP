import type { VisitRepository } from '../../../../src/features/atencion-parto/application/ports';
import { createVisitSync } from '../../../../src/features/atencion-parto/application/sync-visits';
import {
  visitBlockedError,
  type VisitOperation,
} from '../../../../src/features/atencion-parto/domain/sync-contract';

it('stops instead of looping when a held visit is offered again', async () => {
  const operation = { opId: 'op', visitId: 'visit' } as VisitOperation;
  const repository = { nextOperation: async () => operation } as unknown as VisitRepository;
  const send = jest.fn(async () => {
    throw visitBlockedError('rejected');
  });
  await expect(createVisitSync(repository, send, () => true)()).rejects.toThrow('AP_SYNC_REJECTED');
  expect(send).toHaveBeenCalledTimes(1);
});
