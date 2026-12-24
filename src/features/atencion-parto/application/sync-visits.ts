/**
 * Sync loop that sends pending visit operations and applies receipts.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { VisitRepository } from './ports';
import {
  isVisitBlockedError,
  type VisitBlockedError,
  type VisitOperation,
  type VisitReceipt,
} from '../domain/sync-contract';

export function createVisitSync(
  repository: VisitRepository,
  send: (operation: VisitOperation) => Promise<VisitReceipt>,
  authorized: () => boolean,
) {
  let running: Promise<void> | null = null;
  const execute = async () => {
    let blocked: VisitBlockedError | null = null;
    let blockedOperation: string | null = null;
    while (authorized()) {
      const operation = await repository.nextOperation();
      if (!operation || !authorized()) break;
      // El repositorio debe apartar la visita retenida; si no lo hizo, se detiene en lugar de repetirla.
      if (blocked && operation.opId === blockedOperation) throw blocked;
      let receipt: VisitReceipt;
      try {
        receipt = await send(operation);
      } catch (error) {
        // Red, sesión o servidor caído afectan a todas: se detiene y se reintenta después.
        if (!isVisitBlockedError(error)) throw error;
        blocked = error;
        blockedOperation = operation.opId;
        continue;
      }
      if (!authorized()) return;
      if (receipt.opId !== operation.opId || receipt.visitId !== operation.visitId)
        throw new Error('INVALID_RECEIPT');
      await repository.applyReceipt(receipt);
    }
    // Las demás visitas ya se enviaron; se informa que alguna quedó retenida.
    if (blocked) throw blocked;
  };
  return () => {
    running ??= execute().finally(() => {
      running = null;
    });
    return running;
  };
}
