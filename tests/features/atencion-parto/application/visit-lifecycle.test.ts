import type { VisitRepository } from '../../../../src/features/atencion-parto/application/ports';
import {
  closeVisitLocally,
  confirmVisitContinues,
  markVisitClosePending,
} from '../../../../src/features/atencion-parto/application/visit-lifecycle';
import type { Visit } from '../../../../src/features/atencion-parto/domain/visit';
import type { VisitOperation } from '../../../../src/features/atencion-parto/domain/sync-contract';

const now = '2026-12-03T12:00:00Z';
const visit: Visit = {
  id: 'visit', episodeId: 'episode', subject: 'user', siteId: 'site', ruleSetId: 'rules',
  openedAt: '2026-12-03T08:00:00Z', updatedAt: '2026-12-03T08:00:00Z', screen: 'P-04',
  revision: 2, fields: { eg_semanas: 38, eg_dias: 2 }, eligible: true,
  completed: true, closed: false, serverVersion: null,
};

function repository() {
  const save = jest.fn(async (_visit: Visit, _operation: VisitOperation, _expectedRevision: number) => undefined);
  return { value: { save } as unknown as VisitRepository, save };
}

it('persists continuity and a pending closure as separate local events', async () => {
  const repo = repository();
  const continued = await confirmVisitContinues(repo.value, visit, () => 'continue-op', () => now);
  const pending = await markVisitClosePending(repo.value, continued, () => 'pending-op', () => now);

  expect(continued.fields).toMatchObject({ paciente_sigue_en_atencion: true, cierre_pendiente: false });
  expect(pending).toMatchObject({ closePending: true, revision: 4 });
  expect(pending.fields).toMatchObject({ paciente_sigue_en_atencion: false, cierre_pendiente: true });
  expect(repo.save.mock.calls.map((call) => call[1].payload.eventType)).toEqual([
    'CONTINUITY_CONFIRMED', 'VISIT_CLOSURE_PENDING',
  ]);
});

it('records known birth, cesarean and referral times and closes with a pending sync event', async () => {
  const repo = repository();
  const closed = await closeVisitLocally(
    repo.value,
    visit,
    { kind: 'cesarean', at: '2026-12-03T06:30:00-05:00' },
    () => 'close-op',
    () => now,
  );

  expect(closed).toMatchObject({
    closed: false,
    closeConfirmation: 'pending',
    completed: true,
    closePending: false,
    revision: 3,
  });
  expect(closed.fields).toMatchObject({
    desenlace: 'Parto y puerperio inmediato',
    tipo_resolucion: 'Cesárea',
    fecha_hora_nacimiento: '2026-12-03T06:30:00-05:00',
    fecha_hora_cesarea: '2026-12-03T06:30:00-05:00',
    tipo_paciente: 'Puérpera',
    visita_cerrada: true,
  });
  expect(repo.save.mock.calls[0]?.[1].payload.eventType).toBe('VISIT_CLOSED');
  expect(repo.save.mock.calls[0]?.[1].payload.fields.desenlace).toBe('Parto y puerperio inmediato');

  for (const closure of [
    { kind: 'vaginal-birth' as const, at: '2026-12-03T11:45:00Z' },
    { kind: 'referral' as const, at: '2026-12-03T11:50:00Z' },
  ]) {
    const next = repository();
    const result = await closeVisitLocally(next.value, visit, closure, () => 'next-op', () => now);
    expect(result).toMatchObject({ closed: false, closeConfirmation: 'pending' });
    if (closure.kind === 'vaginal-birth') {
      expect(result.fields).toMatchObject({ tipo_paciente: 'Puérpera', fecha_hora_nacimiento: closure.at });
    }
  }
});

it('closes a noneligible visit only when there is no open emergency', async () => {
  const repo = repository();
  const notEligible = await closeVisitLocally(
    repo.value,
    { ...visit, eligible: false },
    { kind: 'not-eligible' },
    () => 'not-eligible-op',
    () => now,
  );
  expect(notEligible).toMatchObject({
    closeConfirmation: 'pending',
    fields: { desenlace: 'No elegible' },
  });
  expect(repo.save.mock.calls[0]?.[1].payload.eventType).toBe('VISIT_CLOSED');

  await expect(markVisitClosePending(
    repo.value, { ...visit, closed: true }, () => 'closed-op', () => now,
  )).rejects.toThrow('VISIT_ALREADY_CLOSED');
});

it('rejects future or impossible clinical timestamps and unauthorized No elegible closure', async () => {
  const repo = repository();
  for (const at of [
    '2026-12-03T12:01:00Z', '2026-02-31T10:00:00Z', '2026-12-03T25:00:00Z',
    '0000-01-01T00:00:00Z', '2026-13-01T00:00:00Z', '2026-12-00T00:00:00Z', 'invalid',
  ]) {
    await expect(closeVisitLocally(
      repo.value, visit, { kind: 'referral', at }, () => 'bad-op', () => now,
    )).rejects.toThrow('INVALID_CLOSURE_DATETIME');
  }
  await expect(closeVisitLocally(
    repo.value, visit, { kind: 'referral', at: '2026-12-03T12:00:00Z' }, () => 'bad-op', () => 'invalid-now',
  )).rejects.toThrow('INVALID_CLOSURE_DATETIME');
  await expect(closeVisitLocally(
    repo.value, visit, { kind: 'not-eligible' }, () => 'bad-op', () => now,
  )).rejects.toThrow('INVALID_NOT_ELIGIBLE_CLOSURE');
  await expect(closeVisitLocally(
    repo.value,
    { ...visit, eligible: false, fields: { emergencia_abierta: true } },
    { kind: 'not-eligible' }, () => 'bad-op', () => now,
  )).rejects.toThrow('INVALID_NOT_ELIGIBLE_CLOSURE');
  expect(repo.save).not.toHaveBeenCalled();
});
