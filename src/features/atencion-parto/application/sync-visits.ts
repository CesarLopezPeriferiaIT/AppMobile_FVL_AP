/**
 * Sync loop that sends pending visit operations and applies receipts.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { VisitRepository } from './ports';
import type { VisitOperation, VisitReceipt } from '../domain/sync-contract';

export function createVisitSync(
  repository: VisitRepository,
  send: (operation: VisitOperation) => Promise<VisitReceipt>,
  authorized: () => boolean,
) {
  let running: Promise<void> | null = null;
  const execute = async () => {
    while (authorized()) {
      const operation = await repository.nextOperation();
      if (!operation || !authorized()) return;
      const receipt = await send(operation);
      if (!authorized()) return;
      if (receipt.opId !== operation.opId || receipt.visitId !== operation.visitId)
        throw new Error('INVALID_RECEIPT');
      await repository.applyReceipt(receipt);
    }
  };
  return () => {
    running ??= execute().finally(() => {
      running = null;
    });
    return running;
  };
}
