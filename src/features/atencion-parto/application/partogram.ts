/**
 * Labor use cases: assessment, latent phase, partogram takes and conduction.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { VisitRepository } from './ports';
import { currentEntries, laborDestination, type PartogramEntry } from '../domain/partogram';
import { isVisitLocked, type Capture, type Visit } from '../domain/visit';
import { validPastDateTime } from './visit-lifecycle';

export type LaborAction =
  | { kind: 'review' | 'assess' | 'continue' | 'bishop' | 'conduction' | 'latent' }
  | { kind: 'take'; at: string; fields: Capture; entryId?: string }
  | { kind: 'observation-preparation'; prepared: boolean }
  | { kind: 'bishop-record'; score: number; conditions: boolean | null }
  | { kind: 'conduction-record'; available: boolean; rate: number | null };

async function persist(
  repository: VisitRepository,
  visit: Visit,
  patch: Partial<Visit>,
  fields: Capture,
  id: () => string,
  at: string,
  eventType: string,
) {
  const updated = { ...visit, ...patch, revision: visit.revision + 1, updatedAt: at };
  await repository.save(
    updated,
    {
      schemaVersion: 1,
      opId: id(),
      visitId: visit.id,
      type: 'RECORD_EVENTS',
      baseVersion: null,
      snapshot: updated,
      payload: {
        episodeId: visit.episodeId,
        openedAt: visit.openedAt,
        screenId: updated.screen,
        ruleSetId: visit.ruleSetId,
        fields,
        eventType,
      },
    },
    visit.revision,
  );
  return updated;
}

export async function advanceLabor(
  repository: VisitRepository,
  visit: Visit,
  action: LaborAction,
  id: () => string,
  now: () => string,
): Promise<Visit> {
  if (isVisitLocked(visit) || visit.eligible !== true || visit.fields.emergencia_abierta === true)
    throw new Error('LABOR_NOT_AVAILABLE');
  const at = now();
  const go = (screen: Visit['screen'], fields: Capture = {}) =>
    persist(
      repository,
      visit,
      {
        screen,
        completed: false,
        fields: { ...visit.fields, ...fields },
        ...(visit.observationPrepared ? { observationPrepared: false } : {}),
      },
      fields,
      id,
      at,
      'AP_LABOR_STEP',
    );
  const destination = laborDestination(visit);
  switch (action.kind) {
    case 'observation-preparation':
      if (visit.screen !== 'P-14' || destination !== 'observation') break;
      return persist(
        repository,
        visit,
        { observationPrepared: action.prepared },
        {},
        id,
        at,
        'AP_LABOR_STEP',
      );
    case 'review':
      if (visit.screen === 'P-07' && visit.completed && destination !== 'blocked')
        return go('P-14');
      break;
    case 'assess':
      if (visit.screen === 'P-14' || visit.screen === 'P-15')
        return go('P-04', { clasificacion: null, trabajo_parto_confirmado: null });
      break;
    case 'continue':
      if (visit.screen !== 'P-14') break;
      if (destination === 'latent') return go('P-15');
      if (destination === 'partogram') {
        if (visit.partogram) return go('P-18');
        const partogram = {
          id: id(),
          entries: [
            {
              id: id(),
              revision: 1,
              capturedAt:
                typeof visit.fields.fecha_valoracion_parto === 'string'
                  ? visit.fields.fecha_valoracion_parto
                  : visit.updatedAt,
              recordedAt: at,
              fields: {
                dilatacion: visit.fields.dilatacion ?? null,
                membranas: visit.fields.membranas ?? null,
              },
            },
          ],
        };
        const first = partogram.entries[0];
        return persist(
          repository,
          visit,
          { screen: 'P-18', completed: false, partogram },
          { toma_id: first.id, hora_toma: first.capturedAt, ...first.fields },
          id,
          at,
          'AP_PARTOGRAM_OPENED',
        );
      }
      break;
    case 'take': {
      if (visit.screen !== 'P-18' || !visit.partogram) break;
      if (!validPastDateTime(action.at, at)) throw new Error('INVALID_TAKE_TIME');
      const fields = { ...action.fields };
      if (
        fields.borramiento != null &&
        (typeof fields.borramiento !== 'number' ||
          !Number.isInteger(fields.borramiento) ||
          fields.borramiento < 0 ||
          fields.borramiento > 100)
      )
        throw new Error('INVALID_EFFACEMENT');
      if (fields.tacto !== true) fields.periodo = null;
      else if (fields.periodo !== 'Dilatación' && fields.periodo !== 'Expulsivo')
        throw new Error('PERIOD_REQUIRED');
      const prior =
        action.entryId &&
        currentEntries(visit.partogram).find((entry) => entry.id === action.entryId);
      if (action.entryId && !prior) throw new Error('TAKE_NOT_FOUND');
      const entry: PartogramEntry = {
        id: prior ? prior.id : id(),
        revision: prior ? prior.revision + 1 : 1,
        capturedAt: action.at,
        recordedAt: at,
        fields,
      };
      const partogram = { ...visit.partogram, entries: [...visit.partogram.entries, entry] };
      return persist(
        repository,
        visit,
        { partogram },
        {
          ...fields,
          toma_id: entry.id,
          hora_toma: entry.capturedAt,
          revision_toma: entry.revision,
        },
        id,
        at,
        prior ? 'AP_TAKE_RECTIFIED' : 'AP_TAKE_RECORDED',
      );
    }
    case 'bishop':
      if (visit.screen === 'P-15') return go('P-16');
      break;
    case 'latent':
      if (visit.screen === 'P-16' || visit.screen === 'P-17') return go('P-15');
      break;
    case 'bishop-record':
      if (
        visit.screen !== 'P-16' ||
        !Number.isInteger(action.score) ||
        action.score < 0 ||
        action.score > 13
      )
        break;
      return go('P-16', { bishop: action.score, condiciones_induccion: action.conditions });
    case 'conduction':
      if (
        visit.screen === 'P-16' &&
        typeof visit.fields.bishop === 'number' &&
        visit.fields.bishop > 6
      )
        return go('P-17');
      break;
    case 'conduction-record':
      if (
        visit.screen === 'P-17' &&
        typeof visit.fields.contracciones_10 === 'number' &&
        visit.fields.contracciones_10 <= 2 &&
        (action.rate === null || (action.available && [12, 24, 36, 48, 60].includes(action.rate)))
      )
        return go('P-17', {
          oxitocina_disponible: action.available,
          velocidad_oxitocina_registrada: action.rate,
        });
      break;
  }
  throw new Error('LABOR_ACTION_NOT_AVAILABLE');
}
