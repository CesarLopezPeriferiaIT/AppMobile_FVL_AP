/**
 * Use case that validates and saves a visit step with its sync operation.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { VisitRepository, VisitResources } from './ports';
import { INTAKE_FLOW } from '../domain/intake-flow';
import { isVisitLocked, type Capture, type ScreenId, type Visit } from '../domain/visit';

export async function saveVisitStep(
  repository: VisitRepository,
  resources: VisitResources,
  visit: Visit,
  input: Capture,
  newId: () => string,
  now: () => string,
  screen: ScreenId = visit.screen,
  prepareReferral = false,
) {
  if (prepareReferral && (screen !== 'P-09' || visit.screen !== 'P-09'))
    throw new Error('VISIT_STEP_NOT_EDITABLE');
  if (isVisitLocked(visit) || (visit.completed && !prepareReferral))
    throw new Error('VISIT_NOT_EDITABLE');
  if (screen !== visit.screen) {
    if (visit.fields.emergencia_abierta === true) throw new Error('VISIT_STEP_NOT_EDITABLE');
    const current = INTAKE_FLOW.findIndex((step) => step === visit.screen);
    const target = INTAKE_FLOW.findIndex((step) => step === screen);
    if (target < 0 || current < 0 || target >= current) throw new Error('VISIT_STEP_NOT_EDITABLE');
  }
  if (resources.ruleSetId !== visit.ruleSetId) throw new Error('RULE_VERSION_MISMATCH');
  const capturedFields = { ...visit.fields, ...input };
  const evaluation = resources.evaluate(screen, capturedFields);
  if (evaluation.errors.length) return { kind: 'invalid' as const, evaluation };
  const capturedAt = now();
  const fields = {
    ...capturedFields,
    ...evaluation.derivedFields,
    ...(screen === 'P-04' && typeof capturedFields.trabajo_parto_confirmado === 'boolean'
      ? { fecha_valoracion_parto: capturedAt }
      : {}),
  };
  const updated: Visit = {
    ...visit,
    fields,
    revision: visit.revision + 1,
    updatedAt: capturedAt,
    screen: prepareReferral ? 'P-25' : evaluation.nextScreen,
    completed: evaluation.complete,
    eligible: evaluation.eligible ?? visit.eligible,
    alerts: evaluation.alerts,
    guidance: evaluation.guidance ?? [],
  };
  await repository.save(
    updated,
    {
      schemaVersion: 1,
      opId: newId(),
      visitId: visit.id,
      type: visit.revision === 0 ? 'CREATE_VISIT' : 'RECORD_EVENTS',
      baseVersion: null,
      ...(updated.partogram ? { snapshot: updated } : {}),
      payload: {
        episodeId: visit.episodeId,
        openedAt: visit.openedAt,
        screenId: screen,
        fields: {
          ...input,
          ...evaluation.derivedFields,
          ...(screen === 'P-04' && fields.fecha_valoracion_parto
            ? { fecha_valoracion_parto: fields.fecha_valoracion_parto }
            : {}),
        },
        ruleSetId: visit.ruleSetId,
        eventType: 'AP_STEP_SAVED',
        provenance: evaluation.provenance,
        // Conducta y alertas del motor: el servidor las guarda en mat_ap_clasificacion y mat_alerta.
        guidance: evaluation.guidance ?? [],
        alerts: evaluation.alertRecords ?? [],
      },
    },
    visit.revision,
  );
  return { kind: 'saved' as const, visit: updated, evaluation };
}
