/**
 * Registros intraparto que viajan fuera de los campos de la visita, resumidos para
 * «Datos registrados»: el partograma (tomas y última hora), los hechos clínicos
 * (cantidad y el más reciente) y los protocolos de emergencia (activos o cerrados).
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */

import { currentFacts } from '../domain/clinical-fact';
import { currentEntries } from '../domain/partogram';
import { PROTOCOL_LABEL } from '../domain/protocol';
import type { Visit } from '../domain/visit';
import { formatDateTimeForDisplay } from './date-only';
import type { RecordLine } from './registered-data-summary';

/** Nombre legible de cada tipo de hecho clínico (incluye los de posparto y egreso). */
const FACT_LABEL: Readonly<Record<string, string>> = {
  amniotomia: 'Amniotomía',
  analgesia: 'Analgesia',
  dinamica_adecuada: 'Dinámica uterina adecuada',
  inicio_expulsivo: 'Inicio del expulsivo',
  medida_expulsivo: 'Medida en el expulsivo',
  nacimiento: 'Nacimiento',
  decision_remision: 'Decisión de remisión',
  medida_reanimacion: 'Medida de reanimación fetal',
  reevaluacion_reanimacion: 'Reevaluación de la reanimación',
  decision_fallo: 'Decisión ante falla de la reanimación',
  confirmacion_prolapso: 'Confirmación del prolapso',
  medida_prolapso: 'Medida ante el prolapso',
  uterotonico_alumbramiento: 'Uterotónico en el alumbramiento',
  hora_alumbramiento: 'Hora del alumbramiento',
  control_posparto: 'Control posparto',
  evaluacion_anticoncepcion: 'Evaluación de anticoncepción',
  egreso: 'Egreso',
  intento_llamada: 'Intento de llamada',
};

const timeOf = (value: string): string => formatDateTimeForDisplay(value) ?? value;

/** Resume los registros intraparto; ofrece «Ver partograma» solo si el partograma está en pantalla. */
export function intrapartumRecordsOf(
  visit: Visit,
  partogramOnScreen = false,
): readonly RecordLine[] {
  return [
    ...partogramRecord(visit, partogramOnScreen),
    ...factsRecord(visit),
    ...protocolsRecord(visit),
  ];
}

function partogramRecord(visit: Visit, partogramOnScreen: boolean): readonly RecordLine[] {
  if (!visit.partogram) return [];
  const entries = currentEntries(visit.partogram);
  const last = entries.at(-1);
  const detail = last
    ? `${entries.length} ${entries.length === 1 ? 'toma' : 'tomas'} · última ${timeOf(last.capturedAt)}`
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

function factsRecord(visit: Visit): readonly RecordLine[] {
  const facts = currentFacts(visit.clinicalFacts);
  const last = facts.at(-1);
  if (!last) return [];
  const label = FACT_LABEL[last.type] ?? last.type.replaceAll('_', ' ');
  return [
    {
      key: 'hechos',
      title: 'Hechos clínicos',
      detail: `${facts.length} ${facts.length === 1 ? 'registro' : 'registros'} · último: ${label}, ${timeOf(last.clinicalAt)}`,
      icon: 'clipboard-text-clock-outline',
    },
  ];
}

function protocolsRecord(visit: Visit): readonly RecordLine[] {
  const protocols = visit.protocols ?? [];
  if (!protocols.length) return [];
  const active = protocols.filter((protocol) => protocol.endedAt === null);
  const closed = protocols.length - active.length;
  const parts = active.map(
    (protocol) => `${PROTOCOL_LABEL[protocol.type]} · activo desde ${timeOf(protocol.startedAt)}`,
  );
  if (closed) parts.push(`${closed} ${closed === 1 ? 'cerrado' : 'cerrados'}`);
  return [
    {
      key: 'protocolos',
      title: active.length ? 'Protocolos activos' : 'Protocolos',
      detail: parts.join(' · '),
      icon: active.length ? 'alert-octagon' : 'shield-check-outline',
    },
  ];
}
