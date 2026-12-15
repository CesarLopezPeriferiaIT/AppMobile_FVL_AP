/**
 * Registros intraparto que viajan fuera de los campos de la visita, resumidos para
 * «Datos registrados»: el partograma con su número de tomas y la hora de la última.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */

import { currentEntries } from '../domain/partogram';
import type { Visit } from '../domain/visit';
import { formatDateTimeForDisplay } from './date-only';
import type { RecordLine } from './registered-data-summary';

/** Resume los registros intraparto; ofrece «Ver partograma» solo si el partograma está en pantalla. */
export function intrapartumRecordsOf(
  visit: Visit,
  partogramOnScreen = false,
): readonly RecordLine[] {
  if (!visit.partogram) return [];
  const entries = currentEntries(visit.partogram);
  const last = entries.at(-1);
  const detail = last
    ? `${entries.length} ${entries.length === 1 ? 'toma' : 'tomas'} · última ${
        formatDateTimeForDisplay(last.capturedAt) ?? last.capturedAt
      }`
    : 'Sin tomas registradas';
  return [
    {
      key: 'partograma',
      title: 'Partograma',
      detail,
      icon: 'chart-timeline-variant',
      ...(partogramOnScreen ? { actionLabel: 'Ver partograma' } : {}),
    },
  ];
}
