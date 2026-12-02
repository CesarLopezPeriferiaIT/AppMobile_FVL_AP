/**
 * Tests for enqueueing local changes.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { enqueueOutbox } from '../../../../src/features/offline/application/enqueue-outbox';
import type { OutboxStore } from '../../../../src/features/offline/application/outbox-store';
import type { OutboxEntry } from '../../../../src/features/offline/domain/outbox-entry';
import { sequentialIds } from '../../../support/offline-fakes';

const setup = () => {
  const saved: OutboxEntry[] = [];
  const store: Pick<OutboxStore, 'enqueue'> = {
    enqueue: async (entry) => {
      saved.push(entry);
    },
  };
  const run = enqueueOutbox({
    store: store as OutboxStore,
    newId: sequentialIds(),
    now: () => 5_000,
  });
  return { run, saved };
};

describe('enqueueOutbox', () => {
  it('stores a pending entry due now with its own id and idempotency key', async () => {
    const s = setup();
    const entry = await s.run({ entity: ' note ', operation: 'create', payload: { text: 'hola' } });
    expect(entry).toEqual({
      id: 'uuid-1',
      entity: 'note',
      operation: 'create',
      payload: { text: 'hola' },
      idempotencyKey: 'uuid-2',
      status: 'pending',
      attempts: 0,
      lastError: null,
      createdAt: 5_000,
      nextAttemptAt: 5_000,
    });
    expect(s.saved).toEqual([entry]);
  });

  it('gives every entry a different idempotency key', async () => {
    const s = setup();
    const first = await s.run({ entity: 'note', operation: 'create', payload: 1 });
    const second = await s.run({ entity: 'note', operation: 'create', payload: 1 });
    expect(first.idempotencyKey).not.toBe(second.idempotencyKey);
  });

  const circular: { self?: unknown } = {};
  circular.self = circular;

  it.each([
    ['an empty entity', { entity: '  ', operation: 'create', payload: {} }],
    ['an unknown operation', { entity: 'note', operation: 'upsert', payload: {} }],
    ['an undefined payload', { entity: 'note', operation: 'create', payload: undefined }],
    ['a circular payload', { entity: 'note', operation: 'create', payload: circular }],
  ] as const)('rejects %s without storing anything', async (_label, input) => {
    const s = setup();
    // @ts-expect-error las entradas inválidas son justamente lo que se prueba.
    await expect(s.run(input)).rejects.toMatchObject({ code: 'invalid-input' });
    expect(s.saved).toEqual([]);
  });
});
