/**
 * Pruebas del resumen de registros intraparto para «Datos registrados».
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { Visit } from '../../../../src/features/atencion-parto/domain/visit';
import { intrapartumRecordsOf } from '../../../../src/features/atencion-parto/presentation/intrapartum-records';

const base: Visit = {
  id: 'v',
  episodeId: 'e',
  subject: 's',
  siteId: 'c',
  ruleSetId: 'AP-base-1.3.0',
  openedAt: '2026-12-15T13:00:00Z',
  updatedAt: '2026-12-15T13:00:00Z',
  screen: 'P-18',
  revision: 5,
  fields: {},
  eligible: true,
  completed: false,
  closed: false,
  serverVersion: null,
};
const entry = (id: string, capturedAt: string, revision = 1) => ({
  id,
  capturedAt,
  recordedAt: capturedAt,
  revision,
  fields: { dilatacion: 5 },
});

it('omits the partogram line while the partogram has not been opened', () => {
  expect(intrapartumRecordsOf(base)).toEqual([]);
});

it('reports an opened partogram without takes', () => {
  expect(intrapartumRecordsOf({ ...base, partogram: { id: 'p', entries: [] } })).toEqual([
    {
      key: 'partograma',
      title: 'Partograma',
      detail: 'Sin tomas registradas',
      icon: 'chart-timeline-variant',
    },
  ]);
});

it('counts current takes once, shows the latest time and offers access only on screen', () => {
  const visit: Visit = {
    ...base,
    partogram: {
      id: 'p',
      entries: [
        entry('t1', '2026-12-15T09:00:00-05:00'),
        entry('t2', '2026-12-15T10:40:00-05:00'),
        entry('t1', '2026-12-15T09:00:00-05:00', 2),
      ],
    },
  };
  const [line] = intrapartumRecordsOf(visit);
  expect(line?.detail).toBe('2 tomas · última 15/12/2026 10:40');
  expect(line?.actionLabel).toBeUndefined();
  expect(intrapartumRecordsOf(visit, true)[0]?.actionLabel).toBe('Ver partograma');
  const single = intrapartumRecordsOf({
    ...base,
    partogram: { id: 'p', entries: [entry('t1', '2026-12-15T09:00:00-05:00')] },
  });
  expect(single[0]?.detail).toBe('1 toma · última 15/12/2026 09:00');
});
