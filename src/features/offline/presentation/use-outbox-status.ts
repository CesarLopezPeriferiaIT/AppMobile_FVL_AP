/**
 * Current outbox status (pending, sending, failed) for any screen. It counts
 * once when mounted and then follows the status channel.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { useEffect, useState } from 'react';

import type { OutboxStatus } from '../domain/outbox-entry';
import { getOfflineServices } from '../infrastructure/offline-services';

export const useOutboxStatus = (): OutboxStatus => {
  const [status, setStatus] = useState(() => getOfflineServices().currentStatus());

  useEffect(() => {
    const services = getOfflineServices();
    const unsubscribe = services.subscribeStatus(setStatus);
    // Si la base no abre, el indicador simplemente no aparece; el error no es de esta pantalla.
    void services.refreshStatus().catch(() => undefined);
    return unsubscribe;
  }, []);

  return status;
};
