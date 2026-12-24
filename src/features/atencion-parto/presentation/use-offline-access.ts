/**
 * Mantiene listo el trabajo sin conexión de AP y envía lo pendiente desde cualquier pantalla.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { useEffect } from 'react';

import { subscribeOfflineAccess } from '../infrastructure/visit-services';

export function useOfflineAccess(): void {
  useEffect(() => subscribeOfflineAccess(), []);
}
