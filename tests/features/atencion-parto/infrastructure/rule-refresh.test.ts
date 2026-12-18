/**
 * Motor de reglas: se consulta solo después de un login exitoso (correo y PIN, o PIN al reabrir),
 * una vez por login, y cualquier fallo (sin conexión incluido) deja la versión que ya había.
 */
import { act, renderHook } from '@testing-library/react-native';

import {
  createRuleRefreshOnLogin,
  ruleRefresh,
  rulePackageDeps,
  subscribeRuleRefreshOnLogin,
} from '../../../../src/features/atencion-parto/infrastructure/rule-refresh';
import { useRuleRefreshOnLogin } from '../../../../src/features/atencion-parto/presentation/use-rule-refresh-on-login';
import * as repository from '../../../../src/features/atencion-parto/infrastructure/resource-repository';
import { activateRulePackage } from '../../../../src/features/atencion-parto/infrastructure/rules-adapter';

const mockListeners: ((current: { status: string }, previous: { status: string }) => void)[] = [];
const mockSession = jest.fn();
jest.mock('../../../../src/features/authentication/session-state', () => ({
  authenticationSessionState: {
    subscribe: (listener: (typeof mockListeners)[number]) => {
      mockListeners.push(listener);
      return () => mockListeners.splice(mockListeners.indexOf(listener), 1);
    },
  },
}));
jest.mock('../../../../src/features/authentication/infrastructure/auth-services', () => ({
  getAuthServices: () => ({ loadApSession: mockSession, httpClient: { get: jest.fn() } }),
}));

const context = { siteId: 'sede' };
const flush = () => new Promise((resolve) => setImmediate(resolve));

function setup() {
  const loadApSession = jest.fn().mockResolvedValue({ kind: 'authorized', context });
  const refresh = jest.fn().mockResolvedValue(undefined);
  return { loadApSession, refresh, flow: createRuleRefreshOnLogin({ loadApSession, refresh }) };
}

it.each([
  ['login por correo, después de crear el PIN', 'pin-setup'],
  ['reingreso con PIN', 'locked'],
])('consulta el motor tras el %s', async (_name, previous) => {
  const { refresh, flow } = setup();
  flow.onAuthChange({ status: 'authenticated' }, { status: previous });
  await flow.settled();
  expect(refresh).toHaveBeenCalledWith('sede');
});

it('no consulta en otros cambios de sesión ni dos veces por el mismo login', async () => {
  const { refresh, flow } = setup();
  flow.onAuthChange({ status: 'authenticated' }, { status: 'authenticated' });
  flow.onAuthChange({ status: 'locked' }, { status: 'authenticated' });
  flow.onAuthChange({ status: 'pin-setup' }, { status: 'unauthenticated' });
  await flow.settled();
  expect(refresh).not.toHaveBeenCalled();
});

it('sin sesión AP autorizada no consulta; con alcance cambiado sí', async () => {
  const { loadApSession, refresh, flow } = setup();
  loadApSession.mockResolvedValueOnce({ kind: 'unavailable' });
  flow.onAuthChange({ status: 'authenticated' }, { status: 'locked' });
  await flow.settled();
  expect(refresh).not.toHaveBeenCalled();
  loadApSession.mockResolvedValueOnce({ kind: 'scope-changed', context });
  flow.onAuthChange({ status: 'authenticated' }, { status: 'locked' });
  await flow.settled();
  expect(refresh).toHaveBeenCalledWith('sede');
});

it('sin conexión o ante un error, sigue sin fallar y settled espera la consulta en curso', async () => {
  const { refresh, flow } = setup();
  let finish: (value?: unknown) => void = () => undefined;
  refresh.mockImplementationOnce(() => new Promise((_resolve, reject) => (finish = reject)));
  flow.onAuthChange({ status: 'authenticated' }, { status: 'locked' });
  let settled = false;
  const waiting = flow.settled().then(() => (settled = true));
  await flush();
  expect(settled).toBe(false);
  finish(new Error('AP_RULES_UNAVAILABLE'));
  await waiting;
  expect(settled).toBe(true);
  await expect(flow.settled()).resolves.toBeUndefined();
});

it('el hook del layout escucha la sesión y deja de escuchar al desmontarse', async () => {
  const refresh = jest.spyOn(repository, 'refreshRulePackage').mockResolvedValue({
    ruleSetId: 'v1',
    ruleSetVersion: 'AP-base-1.5.0',
  });
  mockSession.mockResolvedValue({ kind: 'authorized', context });
  const { unmount } = await renderHook(() => useRuleRefreshOnLogin());
  expect(mockListeners).toHaveLength(1);
  await act(async () => {
    mockListeners[0]({ status: 'authenticated' }, { status: 'locked' });
    await ruleRefresh.settled();
  });
  expect(refresh).toHaveBeenCalledWith(
    expect.anything(),
    'sede',
    expect.any(String),
    undefined,
    expect.any(String),
    rulePackageDeps,
  );
  await unmount();
  expect(mockListeners).toHaveLength(0);
  const stop = subscribeRuleRefreshOnLogin();
  expect(mockListeners).toHaveLength(1);
  stop();
  expect(rulePackageDeps.activate).toBe(activateRulePackage);
  expect(rulePackageDeps).not.toHaveProperty('bundledPayload');
});
