import type { VisitRepository, VisitResources } from './ports';
import { INTAKE_FLOW, isIntakeScreen } from '../domain/intake-flow';
import type { Capture, ScreenId, Visit } from '../domain/visit';

export async function saveVisitStep(
  repository: VisitRepository,
  resources: VisitResources,
  visit: Visit,
  input: Capture,
  newId: () => string,
  now: () => string,
  screen: ScreenId = visit.screen,
) {
  if (visit.closed || visit.completed) throw new Error('VISIT_NOT_EDITABLE');
  // Visitas guardadas fuera del ingreso de este bloque (P-06/P-04/P-09/P-22) quedan en consulta.
  if (!isIntakeScreen(visit.screen) || !isIntakeScreen(screen))
    throw new Error('VISIT_STEP_NOT_EDITABLE');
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
  const fields = { ...capturedFields, ...evaluation.derivedFields };
  const updated: Visit = {
    ...visit,
    fields,
    revision: visit.revision + 1,
    updatedAt: now(),
    screen: evaluation.nextScreen,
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
      payload: {
        episodeId: visit.episodeId,
        openedAt: visit.openedAt,
        screenId: screen,
        fields: { ...input, ...evaluation.derivedFields },
        ruleSetId: visit.ruleSetId,
        eventType: 'AP_STEP_SAVED',
        provenance: evaluation.provenance,
      },
    },
    visit.revision,
  );
  return { kind: 'saved' as const, visit: updated, evaluation };
}
