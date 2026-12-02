/**
 * Tests for delivering outbox requests over HTTP and classifying the answers.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { create } from 'axios';

import { createHttpOutboxTransport } from '../../../../src/features/offline/infrastructure/http-outbox-transport';
import { createRecordingAdapter, type Responder } from '../../../support/fakes';

const transportFor = (respond: Responder) => {
  const { adapter, requests } = createRecordingAdapter(respond);
  const client = create({ adapter, baseURL: 'https://api.test' });
  return { transport: createHttpOutboxTransport(() => client), requests };
};

const REQUEST = { method: 'POST', path: '/notes', body: { text: 'hola' } } as const;

describe('createHttpOutboxTransport', () => {
  it('sends method, path, body and the idempotency key', async () => {
    const s = transportFor(async () => ({ status: 201, data: { id: 9 } }));
    expect(await s.transport.send(REQUEST, 'key-1')).toEqual({ kind: 'sent', body: { id: 9 } });
    expect(s.requests[0]).toMatchObject({
      method: 'post',
      url: '/notes',
      data: { text: 'hola' },
      headers: expect.objectContaining({ 'Idempotency-Key': 'key-1' }),
    });
  });

  it.each([
    ['no response', 0, null, { kind: 'network' }],
    ['401', 401, null, { kind: 'unauthorized' }],
    ['409', 409, { version: 3 }, { kind: 'conflict', server: { version: 3 } }],
    [
      '422 with message',
      422,
      { message: 'documento inválido' },
      { kind: 'rejected', reason: 'HTTP 422: documento inválido' },
    ],
    ['400 without message', 400, { error: 1 }, { kind: 'rejected', reason: 'HTTP 400' }],
    ['400 with text body', 400, 'bad', { kind: 'rejected', reason: 'HTTP 400' }],
    ['503', 503, { message: 'down' }, { kind: 'transient', reason: 'HTTP 503' }],
  ] as const)('classifies %s', async (_label, status, data, expected) => {
    const s = transportFor(async () => ({ status, data }));
    expect(await s.transport.send(REQUEST, 'key')).toEqual(expected);
  });

  // El texto del servidor solo se guarda como diagnóstico: nunca cambia la decisión.
  it.each([
    [400, 'rejected'],
    [401, 'unauthorized'],
    [409, 'conflict'],
    [503, 'transient'],
  ] as const)('decides %i only by status, whatever the message says', async (status, kind) => {
    const s = transportFor(async () => ({
      status,
      data: { message: 'conflict: retry later, session expired', error: { codigo: 'X' } },
    }));
    expect((await s.transport.send(REQUEST, 'key')).kind).toBe(kind);
  });

  it('treats a non-HTTP failure as temporary', async () => {
    const transport = createHttpOutboxTransport(() => {
      throw new Error('client not ready');
    });
    expect(await transport.send(REQUEST, 'key')).toEqual({
      kind: 'transient',
      reason: 'unexpected-error',
    });
  });
});
