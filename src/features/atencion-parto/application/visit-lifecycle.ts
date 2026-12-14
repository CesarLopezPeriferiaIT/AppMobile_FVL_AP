/**
 * Visit lifecycle use cases: continuity, pending close and local closure.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { VisitRepository } from './ports';
import { isVisitLocked, type Visit } from '../domain/visit';
import { laborDestination } from '../domain/partogram';
import { activeProtocols, type ProtocolEndReason } from '../domain/protocol';
import type { ClinicalFact } from '../domain/clinical-fact';
import { validateDischarge } from '../domain/discharge';

export type VisitClosure =
  | { readonly kind: 'not-eligible' }
  | { readonly kind: 'unknown' }
  | { readonly kind: 'observation' }
  | { readonly kind: 'vaginal-birth'; readonly at: string }
  | { readonly kind: 'cesarean'; readonly at: string }
  | { readonly kind: 'referral'; readonly at: string }
  /** HU-32: egreso desde P-25 con desenlace, destino y educación; registra el hecho `egreso`. */
  | {
      readonly kind: 'discharge';
      readonly outcome: string;
      readonly at: string | null;
      readonly destination: string | null;
      readonly education: readonly string[];
    };

export function validPastDateTime(value: string, now: string): boolean {
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(
      value,
    );
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const monthDays = daysInMonth[month - 1];
  const capturedAt = Date.parse(value);
  const currentTime = Date.parse(now);
  return (
    year > 0 &&
    monthDays !== undefined &&
    day >= 1 &&
    day <= monthDays &&
    Number.isFinite(capturedAt) &&
    Number.isFinite(currentTime) &&
    capturedAt <= currentTime
  );
}

async function persistLifecycleEvent(
  repository: VisitRepository,
  visit: Visit,
  fields: Visit['fields'],
  newId: () => string,
  now: () => string,
  eventType: string,
  patch: Partial<Visit>,
) {
  if (isVisitLocked(visit)) throw new Error('VISIT_ALREADY_CLOSED');
  const capturedAt = now();
  const updated: Visit = {
    ...visit,
    ...patch,
    fields: { ...visit.fields, ...fields },
    revision: visit.revision + 1,
    updatedAt: capturedAt,
  };
  await repository.save(
    updated,
    {
      schemaVersion: 1,
      opId: newId(),
      visitId: visit.id,
      type: 'RECORD_EVENTS',
      baseVersion: null,
      ...(updated.partogram ? { snapshot: updated } : {}),
      payload: {
        episodeId: visit.episodeId,
        openedAt: visit.openedAt,
        screenId: visit.screen,
        fields,
        ruleSetId: visit.ruleSetId,
        eventType,
        provenance: { evaluatedAt: capturedAt, ruleIds: [] },
      },
    },
    visit.revision,
  );
  return updated;
}

export async function confirmVisitContinues(
  repository: VisitRepository,
  visit: Visit,
  newId: () => string,
  now: () => string,
) {
  const at = now();
  return persistLifecycleEvent(
    repository,
    visit,
    {
      paciente_sigue_en_atencion: true,
      fecha_confirmacion_continuidad: at,
      cierre_pendiente: false,
    },
    newId,
    () => at,
    'CONTINUITY_CONFIRMED',
    { closePending: false },
  );
}

export async function markVisitClosePending(
  repository: VisitRepository,
  visit: Visit,
  newId: () => string,
  now: () => string,
) {
  const at = now();
  return persistLifecycleEvent(
    repository,
    visit,
    { paciente_sigue_en_atencion: false, fecha_pregunta_cierre: at, cierre_pendiente: true },
    newId,
    () => at,
    'VISIT_CLOSURE_PENDING',
    { closePending: true },
  );
}

export async function returnToHemorrhageProtocol(
  repository: VisitRepository,
  visit: Visit,
  newId: () => string,
  now: () => string,
) {
  if (visit.screen !== 'P-25') throw new Error('VISIT_STEP_NOT_EDITABLE');
  return persistLifecycleEvent(repository, visit, {}, newId, now, 'AP_STEP_SAVED', {
    screen: 'P-09',
  });
}

export async function closeVisitLocally(
  repository: VisitRepository,
  visit: Visit,
  closure: VisitClosure,
  newId: () => string,
  now: () => string,
  parametersVersion?: string,
) {
  const capturedAt = now();
  const at = 'at' in closure && closure.at !== null ? closure.at : undefined;
  if (at !== undefined && !validPastDateTime(at, capturedAt))
    throw new Error('INVALID_CLOSURE_DATETIME');
  if (closure.kind === 'discharge') {
    if (visit.screen !== 'P-25') throw new Error('INVALID_DISCHARGE');
    const problem = validateDischarge({
      outcome: closure.outcome,
      destination: closure.destination,
    });
    if (problem) throw new Error(`DISCHARGE_${problem.toUpperCase().replaceAll('-', '_')}`);
    if (closure.outcome === 'Remisión' && !at) throw new Error('TRANSFER_TIME_REQUIRED');
  }
  if (
    closure.kind === 'not-eligible' &&
    (visit.eligible !== false || visit.fields.emergencia_abierta === true)
  ) {
    throw new Error('INVALID_NOT_ELIGIBLE_CLOSURE');
  }
  // RF-PR.1: un protocolo activo debe terminar antes del cierre, salvo que el cierre lo termine.
  const outcome = closure.kind === 'discharge' ? closure.outcome : null;
  const endReason: ProtocolEndReason | null =
    closure.kind === 'referral' || outcome === 'Remisión'
      ? 'traslado'
      : closure.kind === 'vaginal-birth' ||
          closure.kind === 'cesarean' ||
          outcome === 'Parto y puerperio inmediato'
        ? 'nacimiento'
        : null;
  if (activeProtocols(visit.protocols).length && !endReason)
    throw new Error('ACTIVE_PROTOCOL_UNRESOLVED');
  const protocols = visit.protocols?.map((protocol) =>
    protocol.endedAt === null ? { ...protocol, endedAt: capturedAt, endReason } : protocol,
  );
  const fields: Record<string, string | boolean | null> = {
    visita_cerrada: true,
    fecha_cierre: capturedAt,
    cierre_pendiente: false,
  };
  switch (closure.kind) {
    case 'not-eligible':
      fields.desenlace = 'No elegible';
      break;
    case 'observation':
      if (visit.screen !== 'P-14' || laborDestination(visit) !== 'observation')
        throw new Error('INVALID_OBSERVATION_CLOSURE');
      fields.desenlace = 'Observación o alta con signos de alarma';
      break;
    case 'unknown':
      fields.desenlace = 'Se desconoce';
      break;
    case 'vaginal-birth':
      fields.desenlace = 'Parto y puerperio inmediato';
      fields.tipo_resolucion = 'Parto vaginal';
      fields.fecha_hora_nacimiento = closure.at;
      fields.tipo_paciente = 'Puérpera';
      break;
    case 'cesarean':
      fields.desenlace = 'Parto y puerperio inmediato';
      fields.tipo_resolucion = 'Cesárea';
      fields.fecha_hora_nacimiento = closure.at;
      fields.fecha_hora_cesarea = closure.at;
      fields.tipo_paciente = 'Puérpera';
      break;
    case 'referral':
      fields.desenlace = 'Remisión';
      fields.fecha_hora_remision = closure.at;
      fields.hora_salida_traslado = closure.at;
      break;
    case 'discharge':
      fields.desenlace = closure.outcome;
      fields.destino_motivo =
        closure.outcome === 'Remisión' ? (closure.destination ?? '').trim() : null;
      fields.educacion_entregada = closure.education.join('; ');
      if (closure.outcome === 'Remisión' && closure.at) {
        fields.fecha_hora_remision = closure.at;
        fields.hora_salida_traslado = closure.at;
      }
      break;
  }
  const discharge: ClinicalFact | null =
    closure.kind === 'discharge'
      ? {
          id: newId(),
          type: 'egreso',
          clinicalAt: at ?? capturedAt,
          recordedAt: capturedAt,
          revision: 1,
          value: {
            desenlace: closure.outcome,
            destino_motivo: fields.destino_motivo ?? null,
            educacion: fields.educacion_entregada ?? '',
          },
          ...(parametersVersion ? { parametersVersion } : {}),
        }
      : null;
  if (discharge) {
    fields.hecho_id = discharge.id;
    fields.hecho_tipo = 'egreso';
    if (parametersVersion) fields.parametros_version = parametersVersion;
  }
  // HU-32 (decisión 2A): la visita queda cerrada solo al aplicar el acuse de esta operación.
  return persistLifecycleEvent(repository, visit, fields, newId, () => capturedAt, 'VISIT_CLOSED', {
    closeConfirmation: 'pending',
    completed: true,
    closePending: false,
    ...(protocols ? { protocols } : {}),
    ...(visit.observationPrepared ? { observationPrepared: false } : {}),
    ...(discharge ? { clinicalFacts: [...(visit.clinicalFacts ?? []), discharge] } : {}),
  });
}
