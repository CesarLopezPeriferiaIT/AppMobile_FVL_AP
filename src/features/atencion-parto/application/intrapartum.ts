/**
 * Intrapartum and postpartum use cases: clinical facts, protocols, birth, placenta, controls, contraception and call attempts.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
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
import { isVisitLocked, type Capture, type ScreenId, type Visit } from '../domain/visit';
import { BUNDLED_PARAMETERS, type ClinicalParameters } from '../domain/clinical-parameters';
import { birthRecorded } from '../domain/expulsive';
import {
  UTEROTONIC_OPTIONS,
  placentaRecorded,
  validatePostpartumControl,
} from '../domain/postpartum';
import { CHOSEN_METHODS, chosenCategory, contraceptionCategories } from '../domain/contraception';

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
  | { readonly kind: 'return-from-referral' }
  // HU-29 a HU-33
  | { readonly kind: 'open-placenta' }
  | { readonly kind: 'placenta'; readonly uterotonic: string | null; readonly at: string | null }
  | { readonly kind: 'postpartum-control'; readonly at: string; readonly value: Capture }
  | { readonly kind: 'open-contraception' }
  | {
      readonly kind: 'contraception';
      readonly sepsis: boolean | null;
      readonly lactancia: string | null;
      readonly tev: boolean | null;
      readonly chosen: string | null;
    }
  | { readonly kind: 'open-discharge' }
  | { readonly kind: 'back-to-postpartum' }
  | { readonly kind: 'call-attempt'; readonly reason: string; readonly number: string };

const POSTPARTUM_SCREENS: readonly ScreenId[] = ['P-23', 'P-24'];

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
  parametersVersion?: string,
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
    ...(parametersVersion ? { parametersVersion } : {}),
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
  params: ClinicalParameters = BUNDLED_PARAMETERS,
): Promise<Visit> {
  if (isVisitLocked(visit)) throw new Error('INTRAPARTUM_NOT_AVAILABLE');
  const at = now();
  const record = (type: ClinicalFactType, clinicalAt: string, value: Capture, factId?: string) =>
    newFact(visit, type, clinicalAt, value, at, id, factId, params.version);
  // HU-34 (RF-34.1): cada hecho guarda la versión de parámetros con que se registró.
  const factFields = (item: ClinicalFact) => ({
    hecho_id: item.id,
    hecho_tipo: item.type,
    hora_clinica: item.clinicalAt,
    revision_hecho: item.revision,
    parametros_version: params.version,
    ...item.value,
  });
  const withFacts = (facts: readonly ClinicalFact[], patch: Partial<Visit> = {}) =>
    persist(
      repository,
      visit,
      { ...patch, clinicalFacts: [...(visit.clinicalFacts ?? []), ...facts] },
      Object.assign({}, ...facts.map(factFields)) as Capture,
      id,
      at,
      facts.some((item) => item.revision > 1) ? 'AP_FACT_RECTIFIED' : 'AP_FACT_RECORDED',
    );
  const withFact = (item: ClinicalFact, patch: Partial<Visit> = {}) => withFacts([item], patch);

  // HU-33: el intento de llamada se registra en cualquier visita abierta (no acredita contacto).
  if (action.kind === 'call-attempt') {
    const reason = action.reason.trim();
    if (!reason || !/^\+?[0-9 ()-]{3,20}$/.test(action.number))
      throw new Error('CALL_ATTEMPT_INVALID');
    return withFact(
      record('intento_llamada', at, {
        motivo: reason.slice(0, 200),
        numero: action.number,
        no_confirmatorio: true,
      }),
    );
  }
  if (visit.eligible !== true) throw new Error('INTRAPARTUM_NOT_AVAILABLE');
  const inLabor = LABOR_SCREENS.includes(visit.screen) && Boolean(visit.partogram);
  const inPostpartum = POSTPARTUM_SCREENS.includes(visit.screen);
  const birthAt = birthRecorded(visit.clinicalFacts);
  const placenta = placentaRecorded(visit.clinicalFacts);

  switch (action.kind) {
    case 'fact': {
      if (!inLabor && visit.screen !== 'P-22') break;
      if (!validPastDateTime(action.at, at)) throw new Error('INVALID_FACT_TIME');
      return withFact(record(action.type, action.at, action.value, action.factId));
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
      const fact = record('reevaluacion_reanimacion', at, { fallo: action.failed });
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
      const fact = record('decision_fallo', at, { decision: action.decision });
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
      const fact = record('nacimiento', action.at ?? at, {
        logrado: action.achieved,
        hora: action.at,
      });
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
      const fact = record('confirmacion_prolapso', at, { confirmado: action.confirmed });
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
      const fact = record('decision_remision', at, { origen: action.origin });
      return withFact(fact, {
        screen: 'P-25',
        fields: { origen_remision: visit.screen, desenlace_preparado: 'Remisión' },
      });
    }
    case 'open-placenta':
      if (visit.screen !== 'P-20' || !birthAt) break;
      return persist(
        repository,
        visit,
        { screen: 'P-23', fields: { fase: 'Posparto' } },
        { fase: 'Posparto' },
        id,
        at,
        'AP_LABOR_STEP',
      );
    case 'placenta': {
      if (visit.screen !== 'P-23' || !birthAt) break;
      // RF-29.1: uterotónico obligatorio (MSG-01); hora opcional, no futura (MSG-04) ni previa al nacimiento.
      if (!UTEROTONIC_OPTIONS.includes(action.uterotonic as (typeof UTEROTONIC_OPTIONS)[number]))
        throw new Error('UTEROTONIC_REQUIRED');
      if (
        action.at !== null &&
        (!validPastDateTime(action.at, at) || Date.parse(action.at) < Date.parse(birthAt))
      )
        throw new Error('INVALID_PLACENTA_TIME');
      const facts = [record('uterotonico_alumbramiento', at, { uterotonico: action.uterotonic })];
      if (action.at !== null)
        facts.push(record('hora_alumbramiento', action.at, { hora: action.at }));
      return withFacts(facts, {
        fields: {
          uterotonico_alumbramiento: action.uterotonic,
          ...(action.at !== null ? { hora_alumbramiento: action.at } : {}),
        },
      });
    }
    case 'postpartum-control': {
      if (visit.screen !== 'P-23' || !birthAt || !placenta.uterotonic) break;
      if (!validPastDateTime(action.at, at) || Date.parse(action.at) < Date.parse(birthAt))
        throw new Error('INVALID_FACT_TIME');
      const problem = validatePostpartumControl(action.value);
      if (problem)
        throw new Error(problem === 'MSG-01' ? 'TONE_REQUIRED' : 'BLOOD_PRESSURE_INVALID');
      const { tono, tas, tad, dolor, sangrado_aumentado, lactancia } = action.value;
      if (
        dolor !== undefined &&
        dolor !== null &&
        (typeof dolor !== 'number' || dolor < 0 || dolor > 10)
      )
        throw new Error('PAIN_OUT_OF_RANGE');
      return withFact(
        record('control_posparto', action.at, {
          tono: tono ?? null,
          tas: tas ?? null,
          tad: tad ?? null,
          dolor: dolor ?? null,
          sangrado_aumentado: sangrado_aumentado === true,
          lactancia: lactancia ?? null,
        }),
      );
    }
    case 'open-contraception':
      if (visit.screen !== 'P-23' || !placenta.uterotonic) break;
      return persist(repository, visit, { screen: 'P-24' }, {}, id, at, 'AP_LABOR_STEP');
    case 'contraception': {
      if (visit.screen !== 'P-24' || !birthAt) break;
      if (action.sepsis === null) throw new Error('SEPSIS_REQUIRED');
      if (action.chosen !== null && !CHOSEN_METHODS.includes(action.chosen as never))
        throw new Error('METHOD_INVALID');
      const result = contraceptionCategories(
        {
          sepsis: action.sepsis,
          lactancia: action.lactancia,
          tev: action.tev,
          birthAt,
          placentaAt: placenta.at,
        },
        at,
        params,
      );
      const categories: Record<string, string | number> = {};
      if (result.kind !== 'needs-sepsis') {
        categories.categoria_diu = result.iud;
        if (result.kind === 'table' && typeof result.hormonal === 'object')
          for (const [method, cell] of Object.entries(result.hormonal))
            categories[`categoria_${method}`] = cell;
      }
      const category = action.chosen ? chosenCategory(result, action.chosen) : null;
      return withFact(
        record('evaluacion_anticoncepcion', at, {
          sepsis: action.sepsis,
          lactancia: action.sepsis ? null : action.lactancia,
          tev: action.sepsis ? null : action.tev,
          metodo_elegido: action.chosen,
          categoria_metodo: category,
          ...categories,
        }),
      );
    }
    case 'open-discharge':
      if (!inPostpartum || !placenta.uterotonic) break;
      return persist(
        repository,
        visit,
        {
          screen: 'P-25',
          fields: {
            origen_egreso: visit.screen,
            desenlace_preparado: 'Parto y puerperio inmediato',
          },
        },
        {},
        id,
        at,
        'AP_LABOR_STEP',
      );
    case 'back-to-postpartum': {
      const origin = visit.fields.origen_egreso;
      const target: ScreenId | null =
        visit.screen === 'P-24'
          ? 'P-23'
          : visit.screen === 'P-25' && (origin === 'P-23' || origin === 'P-24')
            ? origin
            : null;
      if (!target) break;
      return persist(
        repository,
        visit,
        {
          screen: target,
          fields: visit.screen === 'P-25' ? { origen_egreso: null, desenlace_preparado: null } : {},
        },
        {},
        id,
        at,
        'AP_LABOR_STEP',
      );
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
