import type { VisitRepository } from './ports';
import { validPastDateTime } from './visit-lifecycle';
import { currentFacts, type ClinicalFact, type ClinicalFactType } from '../domain/clinical-fact';
import {
  activeProtocol,
  activeProtocols,
  type Protocol,
  type ProtocolEndReason,
  type ProtocolType,
} from '../domain/protocol';
import type { Capture, ScreenId, Visit } from '../domain/visit';

/**
 * Casos de uso de HU-23 a HU-28. Cada acción guarda la visita y su operación pendiente en una
 * transacción (repositorio). Ninguna acción navega por una regla pendiente de validación.
 */
export type IntrapartumAction =
  | {
      readonly kind: 'fact';
      readonly type: ClinicalFactType;
      readonly at: string;
      readonly value: Capture;
      readonly factId?: string;
    }
  | { readonly kind: 'open'; readonly screen: 'P-18' | 'P-20' | 'P-21' }
  | { readonly kind: 'start-protocol'; readonly type: ProtocolType }
  | { readonly kind: 'reassess'; readonly failed: boolean }
  | { readonly kind: 'after-failure'; readonly decision: 'parto_inmediato' | 'traslado' }
  | { readonly kind: 'birth'; readonly achieved: boolean; readonly at: string | null }
  | { readonly kind: 'open-prolapse' }
  | { readonly kind: 'prolapse'; readonly confirmed: boolean }
  | {
      readonly kind: 'referral';
      readonly origin: 'detencion' | 'expulsivo' | 'prolapso' | 'protocolo';
    }
  | { readonly kind: 'return-from-referral' };

const LABOR_SCREENS: readonly ScreenId[] = ['P-18', 'P-20', 'P-21'];

function persist(
  repository: VisitRepository,
  visit: Visit,
  patch: Partial<Visit>,
  fields: Capture,
  id: () => string,
  at: string,
  eventType: string,
) {
  const updated: Visit = {
    ...visit,
    ...patch,
    fields: { ...visit.fields, ...(patch.fields ?? {}) },
    revision: visit.revision + 1,
    updatedAt: at,
  };
  return repository
    .save(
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
    )
    .then(() => updated);
}

function newFact(
  visit: Visit,
  type: ClinicalFactType,
  clinicalAt: string,
  value: Capture,
  recordedAt: string,
  id: () => string,
  factId?: string,
): ClinicalFact {
  const prior = factId ? currentFacts(visit.clinicalFacts).find((f) => f.id === factId) : null;
  if (factId && (!prior || prior.type !== type)) throw new Error('FACT_NOT_FOUND');
  return {
    id: prior ? prior.id : id(),
    type,
    clinicalAt,
    recordedAt,
    revision: prior ? prior.revision + 1 : 1,
    value,
  };
}

const endProtocols = (
  protocols: readonly Protocol[] | undefined,
  at: string,
  reason: ProtocolEndReason,
  only?: ProtocolType,
) =>
  (protocols ?? []).map((protocol) =>
    protocol.endedAt === null && (!only || protocol.type === only)
      ? { ...protocol, endedAt: at, endReason: reason }
      : protocol,
  );

export async function advanceIntrapartum(
  repository: VisitRepository,
  visit: Visit,
  action: IntrapartumAction,
  id: () => string,
  now: () => string,
): Promise<Visit> {
  if (visit.closed || visit.eligible !== true) throw new Error('INTRAPARTUM_NOT_AVAILABLE');
  const at = now();
  const inLabor = LABOR_SCREENS.includes(visit.screen) && Boolean(visit.partogram);
  const withFact = (fact: ClinicalFact, patch: Partial<Visit> = {}) =>
    persist(
      repository,
      visit,
      { ...patch, clinicalFacts: [...(visit.clinicalFacts ?? []), fact] },
      {
        hecho_id: fact.id,
        hecho_tipo: fact.type,
        hora_clinica: fact.clinicalAt,
        revision_hecho: fact.revision,
        ...fact.value,
      },
      id,
      at,
      fact.revision > 1 ? 'AP_FACT_RECTIFIED' : 'AP_FACT_RECORDED',
    );

  switch (action.kind) {
    case 'fact': {
      if (!inLabor && visit.screen !== 'P-22') break;
      if (!validPastDateTime(action.at, at)) throw new Error('INVALID_FACT_TIME');
      return withFact(newFact(visit, action.type, action.at, action.value, at, id, action.factId));
    }
    case 'open':
      if (!inLabor) break;
      return persist(repository, visit, { screen: action.screen }, {}, id, at, 'AP_LABOR_STEP');
    case 'start-protocol': {
      if (!inLabor || activeProtocol(visit.protocols, action.type)) break;
      const protocol: Protocol = {
        id: id(),
        type: action.type,
        startedAt: at,
        endedAt: null,
        endReason: null,
      };
      return persist(
        repository,
        visit,
        {
          protocols: [...(visit.protocols ?? []), protocol],
          ...(action.type === 'reanimacion_fetal' ? { screen: 'P-21' } : {}),
        },
        { protocolo_id: protocol.id, protocolo_tipo: protocol.type, protocolo_inicio: at },
        id,
        at,
        'AP_PROTOCOL_STARTED',
      );
    }
    case 'reassess': {
      const protocol = activeProtocol(visit.protocols, 'reanimacion_fetal');
      if (!protocol || visit.screen !== 'P-21') break;
      const fact = newFact(visit, 'reevaluacion_reanimacion', at, { fallo: action.failed }, at, id);
      return withFact(
        fact,
        action.failed
          ? {}
          : { protocols: endProtocols(visit.protocols, at, 'fallo_no', 'reanimacion_fetal') },
      );
    }
    case 'after-failure': {
      const protocol = activeProtocol(visit.protocols, 'reanimacion_fetal');
      const failed = currentFacts(visit.clinicalFacts)
        .filter((f) => f.type === 'reevaluacion_reanimacion')
        .at(-1)?.value.fallo;
      if (!protocol || failed !== true) break;
      const fact = newFact(visit, 'decision_fallo', at, { decision: action.decision }, at, id);
      const protocols = endProtocols(
        visit.protocols,
        at,
        action.decision === 'traslado' ? 'traslado' : 'parto_inmediato',
        'reanimacion_fetal',
      );
      return withFact(fact, {
        protocols,
        screen: action.decision === 'traslado' ? 'P-25' : 'P-20',
        ...(action.decision === 'traslado'
          ? { fields: { origen_remision: 'P-21', desenlace_preparado: 'Remisión' } }
          : {}),
      });
    }
    case 'birth': {
      if (visit.screen !== 'P-20') break;
      if (action.achieved && (!action.at || !validPastDateTime(action.at, at)))
        throw new Error(action.at ? 'INVALID_BIRTH_TIME' : 'BIRTH_TIME_REQUIRED');
      const fact = newFact(
        visit,
        'nacimiento',
        action.at ?? at,
        { logrado: action.achieved, hora: action.at },
        at,
        id,
      );
      return withFact(
        fact,
        action.achieved
          ? {
              protocols: endProtocols(visit.protocols, at, 'nacimiento'),
              fields: { tipo_paciente: 'Puérpera', fecha_hora_nacimiento: action.at },
            }
          : {},
      );
    }
    case 'open-prolapse':
      if (!inLabor) break;
      return persist(
        repository,
        visit,
        { screen: 'P-22', fields: { origen_prolapso: visit.screen } },
        { origen_prolapso: visit.screen },
        id,
        at,
        'AP_LABOR_STEP',
      );
    case 'prolapse': {
      if (visit.screen !== 'P-22') break;
      const fact = newFact(
        visit,
        'confirmacion_prolapso',
        at,
        { confirmado: action.confirmed },
        at,
        id,
      );
      if (action.confirmed) {
        if (activeProtocol(visit.protocols, 'prolapso')) break;
        const protocol: Protocol = {
          id: id(),
          type: 'prolapso',
          startedAt: at,
          endedAt: null,
          endReason: null,
        };
        return withFact(fact, {
          protocols: [...(visit.protocols ?? []), protocol],
          fields: { prolapso_confirmado: true, hora_codigo_prolapso: at },
        });
      }
      // Decisión 5A: desde el ingreso vuelve al tamizaje; desde otro punto, a la pantalla de origen.
      const origin = visit.fields.origen_prolapso;
      const target: ScreenId =
        origin === 'P-18' || origin === 'P-20' || origin === 'P-21' ? origin : 'P-06';
      return withFact(fact, {
        screen: target,
        protocols: endProtocols(visit.protocols, at, 'descarte', 'prolapso'),
        fields: {
          prolapso_confirmado: false,
          origen_prolapso: null,
          // Igual que AP-051: el tamizaje queda negativo y la emergencia se cierra si no hay sangrado.
          ...(target === 'P-06'
            ? {
                prolapso_tamizaje: false,
                ...(visit.fields.sangrado_tamizaje !== true ? { emergencia_abierta: false } : {}),
              }
            : {}),
        },
      });
    }
    case 'referral': {
      const allowed =
        (action.origin === 'prolapso' && visit.screen === 'P-22') ||
        (action.origin === 'protocolo' &&
          (inLabor || visit.screen === 'P-22') &&
          activeProtocols(visit.protocols).length > 0) ||
        ((action.origin === 'detencion' || action.origin === 'expulsivo') && inLabor);
      if (!allowed) break;
      const fact = newFact(visit, 'decision_remision', at, { origen: action.origin }, at, id);
      return withFact(fact, {
        screen: 'P-25',
        fields: { origen_remision: visit.screen, desenlace_preparado: 'Remisión' },
      });
    }
    case 'return-from-referral': {
      const origin = visit.fields.origen_remision;
      if (visit.screen !== 'P-25' || typeof origin !== 'string') break;
      return persist(
        repository,
        visit,
        {
          screen: origin as ScreenId,
          fields: { origen_remision: null, desenlace_preparado: null },
        },
        {},
        id,
        at,
        'AP_LABOR_STEP',
      );
    }
  }
  throw new Error('INTRAPARTUM_ACTION_NOT_AVAILABLE');
}
