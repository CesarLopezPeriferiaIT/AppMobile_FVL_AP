/**
 * Envío de lo pendiente desde cualquier pantalla: SQLite real, una sola conexión por base como en
 * expo-sqlite, y un servidor simulado que cuenta lo que recibe.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */

import type {
  SqlDatabase,
  SqlDriver,
} from '../../../../src/features/offline/infrastructure/sql-database';

type AuthState = { status: string; user: { id: string } | null };

const mockVault = new Map<string, string>([['fvl.installation-api-key', 'instalacion-1']]);
const mockListeners = new Set<(current: AuthState, previous: AuthState) => void>();
let mockAuth: AuthState = { status: 'authenticated', user: { id: 'medico-1' } };
let mockTrigger: (() => Promise<unknown>) | undefined;
let mockOnline = true;
const mockPost = jest.fn();
let mockUuid = 0;

// Cada sentencia cruza el puente nativo y vuelve en otro turno, como en el equipo: sin esa espera, dos
// transacciones sobre la misma conexión nunca llegarían a mezclarse en la prueba.
function mockSlowDriver(driver: SqlDriver): SqlDriver {
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  return {
    ...driver,
    open: async (name) => {
      const database = await driver.open(name);
      const slow: SqlDatabase = {
        exec: async (sql) => (await tick(), database.exec(sql)),
        run: async (sql, params) => (await tick(), database.run(sql, params)),
        all: async (sql, params) => (await tick(), database.all(sql, params)),
        first: async (sql, params) => (await tick(), database.first(sql, params)),
        close: () => database.close(),
        transaction: async (task) => {
          await slow.exec('BEGIN');
          try {
            await task();
            await slow.exec('COMMIT');
          } catch (error) {
            await slow.exec('ROLLBACK').catch(() => undefined);
            throw error;
          }
        },
      };
      return slow;
    },
  };
}

jest.mock('expo-network', () => ({
  addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
}));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: async (_algorithm: string, value: string) =>
    jest.requireActual('node:crypto').createHash('sha256').update(value).digest('hex'),
  getRandomBytesAsync: async (size: number) => new Uint8Array(size).fill(7),
  randomUUID: () => `00000000-0000-4000-8000-${String((mockUuid += 1)).padStart(12, '0')}`,
}));
jest.mock('../../../../src/core/config/environment', () => ({
  getEnvironment: () => ({ appEnvironment: 'dev' }),
}));
jest.mock('../../../../src/core/storage/secure-storage', () => ({
  secureStorage: {
    getItem: async (key: string) => mockVault.get(key) ?? null,
    setItem: async (key: string, value: string) => void mockVault.set(key, value),
    deleteItem: async (key: string) => void mockVault.delete(key),
  },
}));
jest.mock('../../../../src/features/offline/infrastructure/expo-sqlite-driver', () => ({
  expoSqliteDriver: mockSlowDriver(
    jest.requireActual('../../../support/sqlite-double').createSqliteDouble(),
  ),
}));
jest.mock('../../../../src/features/atencion-parto/infrastructure/resource-repository', () => ({
  loadCurrentResources: async () => {
    if (!mockOnline) throw new Error('AP_CONTENTS_UNAVAILABLE');
    const { testParameters, testRulePayload } = jest.requireActual('../../../support/rule-package');
    return {
      ruleSetId: 'AP-base-1.5.0',
      parameters: { parsed: testParameters, source: testRulePayload.parametros },
      validUntil: Date.now() + 3_600_000,
    };
  },
}));
const mockLoadSession = jest.fn(async () =>
  mockOnline
    ? {
        kind: 'authorized',
        context: {
          subject: mockAuth.user?.id,
          siteId: 'fvl-dev',
          scopeHash: 'b'.repeat(64),
          capabilities: [],
          compatibility: { sessionContractVersion: 1 },
        },
      }
    : { kind: 'unavailable' },
);
jest.mock('../../../../src/features/authentication/infrastructure/auth-services', () => ({
  getAuthServices: () => ({
    loadApSession: () => mockLoadSession(),
    httpClient: { post: (...args: unknown[]) => mockPost(...args) },
    onSyncTrigger: (run: () => Promise<unknown>) => {
      mockTrigger = run;
      return () => undefined;
    },
  }),
}));
jest.mock('../../../../src/features/authentication/presentation/auth-store', () => ({
  useAuthStore: {
    getState: () => mockAuth,
    subscribe: (listener: (current: AuthState, previous: AuthState) => void) => {
      mockListeners.add(listener);
      return () => mockListeners.delete(listener);
    },
  },
}));

type Services =
  typeof import('../../../../src/features/atencion-parto/infrastructure/visit-services');
// Se carga aquí: al importarse ya se suscribe a la sesión simulada.
const { subscribeOfflineAccess, getVisitServices, syncPendingVisits, countUnsentVisits } =
  jest.requireActual<Services>(
    '../../../../src/features/atencion-parto/infrastructure/visit-services',
  );

const setAuth = (next: AuthState) => {
  const previous = mockAuth;
  mockAuth = next;
  mockListeners.forEach((listener) => listener(next, previous));
};
const until = async (condition: () => boolean | Promise<boolean>) => {
  for (let i = 0; i < 200; i += 1) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('No se cumplió la condición');
};
const quiet = () => new Promise((resolve) => setTimeout(resolve, 80));

const received: string[] = [];
const accept = async (_path: string, body: string) => {
  if (!mockOnline) throw new Error('Network Error');
  const operation = JSON.parse(body) as { operationId: string; visitId: string };
  received.push(operation.operationId);
  await new Promise((resolve) => setImmediate(resolve));
  return {
    data: {
      error: false,
      code: 'OK',
      data: {
        status: 'APPLIED',
        operationId: operation.operationId,
        visitId: operation.visitId,
        serverVersion: String(received.length),
        receiptId: `r-${received.length}`,
        acknowledgedAt: new Date().toISOString(),
      },
    },
  };
};

const eligibility = {
  eg_semanas: 37,
  eg_dias: 2,
  embarazo_gemelar: false,
  cesarea_previa: false,
  presentacion: 'Cefálica',
};
/** Guarda visitas sin red con la pantalla ya abierta y sale a Inicio. */
const saveOffline = async (count: number) => {
  mockOnline = true;
  const screen = await getVisitServices();
  await quiet();
  mockOnline = false;
  for (let i = 0; i < count; i += 1) {
    const result = await screen.save(screen.create(), eligibility, 'P-01');
    expect(result.kind).toBe('saved');
  }
  await screen.close();
  await quiet();
};
const remaining = async () => {
  const services = await getVisitServices();
  const rows = await services.delivery();
  await services.close();
  return rows.reduce((total, row) => total + row.remaining, 0);
};

let stop: () => void;
beforeEach(() => {
  received.length = 0;
  mockPost.mockReset().mockImplementation(accept);
  mockAuth = { status: 'authenticated', user: { id: `medico-${(mockUuid += 1)}` } };
  mockOnline = true;
  stop = subscribeOfflineAccess();
});
afterEach(async () => {
  stop();
  await quiet();
});

it('sends what is pending from Home when the network returns, once each', async () => {
  await saveOffline(3);
  expect(received).toHaveLength(0);
  mockOnline = true;
  await mockTrigger!();
  await until(() => received.length === 3);
  await quiet();
  expect(new Set(received).size).toBe(3);
  expect(received).toHaveLength(3);
  expect(await remaining()).toBe(0);
});

it('sends what is pending after signing in again, and never while locked or signed out', async () => {
  const user = mockAuth.user;
  await saveOffline(1);
  mockOnline = true;
  for (const state of [
    { status: 'locked', user },
    { status: 'unauthenticated', user: null },
  ]) {
    setAuth(state);
    await mockTrigger!();
    await quiet();
    expect(received).toHaveLength(0);
  }
  setAuth({ status: 'authenticated', user });
  await until(() => received.length === 1);
});

it('does not send the pending visits of another account', async () => {
  await saveOffline(1);
  mockOnline = true;
  setAuth({ status: 'authenticated', user: { id: 'otra-cuenta' } });
  await mockTrigger!();
  await quiet();
  expect(received).toHaveLength(0);
});

it('does not call the server when there is nothing to send', async () => {
  mockLoadSession.mockClear();
  await mockTrigger!();
  await quiet();
  expect(mockLoadSession).not.toHaveBeenCalled();
  expect(mockPost).not.toHaveBeenCalled();
});

it('finishes the delivery when the screen that was sending is closed', async () => {
  const screen = await getVisitServices();
  await quiet();
  for (let i = 0; i < 3; i += 1) await screen.save(screen.create(), eligibility, 'P-01');
  await screen.close();
  await until(async () => new Set(received).size === 3);
  await quiet();
  expect(await remaining()).toBe(0);
});

it('keeps every step when the professional saves while the background delivery is running', async () => {
  await saveOffline(60);
  mockOnline = true;
  const background = syncPendingVisits();
  await until(() => received.length > 0);
  expect(received.length).toBeLessThan(60);
  // Otra instancia sobre la misma conexión: la que envía no es la que guarda.
  const screen = await getVisitServices();
  for (let i = 0; i < 10; i += 1) {
    await expect(screen.save(screen.create(), eligibility, 'P-01')).resolves.toMatchObject({
      kind: 'saved',
    });
  }
  await background;
  await until(() => new Set(received).size === 70);
  expect(received).toHaveLength(70);
  expect(await screen.list()).toHaveLength(70);
  await screen.close();
  await quiet();
  expect(await remaining()).toBe(0);
});

it('retries later when the server fails, without repeating what was already accepted', async () => {
  await saveOffline(3);
  mockOnline = true;
  mockPost
    .mockImplementationOnce(accept)
    .mockImplementationOnce(async () => Promise.reject(new Error('503')));
  await mockTrigger!();
  await quiet();
  expect(received).toHaveLength(1);
  await mockTrigger!();
  await until(() => received.length === 3);
  expect(new Set(received).size).toBe(3);
});

it('does not lose a network notice that arrives while a delivery is running', async () => {
  await saveOffline(1);
  mockLoadSession.mockImplementationOnce(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
    return { kind: 'unavailable' };
  });
  await mockTrigger!();
  await new Promise((resolve) => setTimeout(resolve, 10));
  mockOnline = true;
  await mockTrigger!();
  await until(() => received.length === 1);
});

const answer = (status: number, data: unknown) =>
  Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });
const fromService = (status: number, code: string) =>
  answer(status, { error: true, code, message: 'No', data: null });
const states = async () => {
  const services = await getVisitServices();
  await quiet();
  const rows = await services.delivery();
  await services.close();
  return rows.map(({ visitId, state, remaining: left }) => ({ visitId, state, left }));
};
/** El servidor responde siempre lo mismo para la primera visita que reciba y acepta las demás. */
const holdFirstVisit = (error: unknown) => {
  let held: string | undefined;
  mockPost.mockImplementation(async (path: string, body: string) => {
    const { visitId } = JSON.parse(body) as { visitId: string };
    held ??= visitId;
    if (visitId === held) throw error;
    return accept(path, body);
  });
  return () => held;
};

it.each([
  ['rejected', 422, 'OPERATION_NOT_ADMITTED'],
  ['rejected', 400, 'INVALID_ENVELOPE'],
  ['rejected', 400, 'INVALID_PROTECTED_PAYLOAD'],
  ['rejected', 404, 'RESOURCE_NOT_FOUND'],
  ['conflict', 409, 'VERSION_CONFLICT'],
  ['conflict', 409, 'OPERATION_ID_REUSED'],
])('BUG-01: a %s visit (%i %s) does not hold back the others', async (state, status, code) => {
  await saveOffline(4);
  const held = holdFirstVisit(fromService(status, code));
  mockOnline = true;
  await mockTrigger!();
  await until(() => received.length === 3);
  await quiet();
  const rows = await states();
  expect(rows.find(({ visitId }) => visitId === held())).toMatchObject({ state, left: 1 });
  expect(rows.filter((row) => row.state === 'sent')).toHaveLength(3);
  // Retenida y sin más pendientes: no se insiste en cada aviso de red.
  mockPost.mockClear();
  mockLoadSession.mockClear();
  await mockTrigger!();
  await quiet();
  expect(mockPost).not.toHaveBeenCalled();
  expect(mockLoadSession).not.toHaveBeenCalled();
});

it('BUG-01: holds the later steps of the affected visit, in order, and sends them once admitted', async () => {
  const screen = await getVisitServices();
  await quiet();
  mockOnline = false;
  const first = await screen.save(screen.create(), eligibility, 'P-01');
  if (first.kind !== 'saved') throw new Error('No se guardó');
  await screen.save(first.visit, { ...eligibility, eg_dias: 3 }, 'P-01');
  await screen.save(screen.create(), eligibility, 'P-01');
  await screen.close();
  await quiet();
  holdFirstVisit(fromService(422, 'OPERATION_NOT_ADMITTED'));
  mockOnline = true;
  await mockTrigger!();
  await until(() => received.length === 1);
  await quiet();
  expect(await states()).toEqual(
    expect.arrayContaining([
      { visitId: first.visit.id, state: 'rejected', left: 2 },
      expect.objectContaining({ state: 'sent', left: 0 }),
    ]),
  );
  // Corregido el servidor, «Reintentar envío» manda los dos pasos en su orden.
  const order: string[] = [];
  mockPost.mockImplementation(async (path: string, body: string) => {
    order.push((JSON.parse(body) as { visitId: string }).visitId);
    return accept(path, body);
  });
  const services = await getVisitServices();
  await quiet();
  expect(order).toHaveLength(0);
  await services.retryRejected();
  await services.syncPending!();
  await services.close();
  expect(order).toEqual([first.visit.id, first.visit.id]);
  expect(await remaining()).toBe(0);
});

it.each([
  ['gateway 403', answer(403, { message: 'Forbidden' })],
  ['gateway 404', answer(404, { message: 'Not Found' })],
  ['gateway 413', answer(413, 'Request Too Long')],
  ['expired session', fromService(401, 'AUTH_REQUIRED')],
  ['access denied', fromService(403, 'FORBIDDEN')],
  ['too many requests', fromService(429, 'RATE_LIMITED')],
  ['service down', fromService(503, 'PERSISTENCE_UNAVAILABLE')],
])('BUG-01: a %s stops the delivery without blaming the visit', async (_name, error) => {
  await saveOffline(2);
  mockOnline = true;
  mockPost.mockImplementation(async () => Promise.reject(error));
  await mockTrigger!();
  await until(() => mockPost.mock.calls.length > 0);
  await quiet();
  expect(received).toHaveLength(0);
  mockPost.mockImplementation(accept);
  await mockTrigger!();
  await until(() => received.length === 2);
  await quiet();
  expect(await remaining()).toBe(0);
});

it('counts the unsent visits of the signed-in account offline, including held ones', async () => {
  expect(await countUnsentVisits()).toBe(0);
  await saveOffline(3);
  expect(await countUnsentVisits()).toBe(3);
  holdFirstVisit(fromService(422, 'OPERATION_NOT_ADMITTED'));
  mockOnline = true;
  await mockTrigger!();
  await until(() => received.length === 2);
  await quiet();
  expect(await countUnsentVisits()).toBe(1);
  mockOnline = false;
  const user = mockAuth.user;
  setAuth({ status: 'authenticated', user: { id: 'otra-cuenta' } });
  expect(await countUnsentVisits()).toBe(0);
  setAuth({ status: 'unauthenticated', user: null });
  expect(await countUnsentVisits()).toBe(0);
  // La misma cuenta las encuentra al volver a ingresar.
  setAuth({ status: 'authenticated', user });
  await quiet();
  expect(await countUnsentVisits()).toBe(1);
});
