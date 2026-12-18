import { createHash } from 'node:crypto';
import type { AxiosInstance } from 'axios';
import type { SQLiteDatabase } from 'expo-sqlite';
import { canonicalJson } from '../../../../src/features/atencion-parto/infrastructure/resource-verification';
import {
  loadCurrentResources,
  refreshRulePackage,
} from '../../../../src/features/atencion-parto/infrastructure/resource-repository';
import { createSqliteRulePackageStore } from '../../../../src/features/atencion-parto/infrastructure/rule-package-store';

jest.mock('expo-crypto', () => {
  const crypto = jest.requireActual<typeof import('node:crypto')>('node:crypto');
  return {
    CryptoDigestAlgorithm: { SHA256: 'sha256' },
    CryptoEncoding: { HEX: 'hex' },
    digestStringAsync: async (_: string, text: string) =>
      crypto.createHash('sha256').update(text).digest('hex'),
    digest: async (_: string, bytes: ArrayBuffer) =>
      Uint8Array.from(crypto.createHash('sha256').update(new Uint8Array(bytes)).digest()).buffer,
  };
});

const now = Date.parse('2026-12-16T12:00:00Z');
const hash = (text: string) => ({
  algorithm: 'sha-256',
  value: createHash('sha256').update(text).digest('hex'),
});
const compatibility = {
  engineId: 'motor_reglas_ap',
  minimumVersion: '1.0.0',
  maximumVersion: '1.999.999',
};

/** Paquete publicado desde la BD: global, sin firma (política pending) y con huella. */
function rulePackage(
  id: string,
  version: string,
  validFrom = '2026-12-01T00:00:00Z',
  validUntil = '2031-12-01T00:00:00Z',
) {
  const payload = { version: `AP-base-${version}`, umbral: id };
  return {
    schemaVersion: '1.0',
    resourceType: 'clinical-rule-set',
    ruleSetId: id,
    version,
    siteId: '*',
    publishedAt: validFrom,
    validFrom,
    validUntil,
    minimumAppVersion: '1.0.0',
    evaluatorCompatibility: compatibility,
    digest: hash(canonicalJson(payload)),
    payload,
  };
}
const referenceOf = (pack: ReturnType<typeof rulePackage>) => {
  const { ruleSetId, version, siteId, validFrom, validUntil, evaluatorCompatibility } = pack;
  return { ruleSetId, version, siteId, validFrom, validUntil, evaluatorCompatibility };
};
const contents = {
  schemaVersion: '1.0',
  siteId: 'sede',
  bundleId: 'b',
  version: '1',
  publishedAt: '2026-12-01',
  validFrom: '2026-12-01',
  validUntil: '2027-12-01',
  minimumAppVersion: '1.0.0',
  items: [],
  digest: hash(canonicalJson([])),
};

function http(...responses: unknown[]) {
  const get = jest.fn(async (path: string) => {
    const data = responses.shift();
    if (data instanceof Error) throw data;
    if (data === undefined) throw new Error('respuesta inesperada para ' + path);
    return { data: { error: false, code: 'OK', data } };
  });
  return { client: { get } as unknown as Pick<AxiosInstance, 'get'>, get };
}

function packages(initial: Record<string, unknown> = {}, activeId: string | null = null) {
  const saved = new Map<string, unknown>(Object.entries(initial));
  const register = jest.fn();
  const activate = jest.fn();
  let active = activeId;
  return {
    saved,
    register,
    activate,
    active: () => active,
    deps: {
      store: {
        get: async (id: string) => saved.get(id) ?? null,
        all: async () => [...saved.values()].reverse(),
        save: async (id: string, _from: string, body: unknown) => {
          saved.set(id, body);
        },
        getActiveId: async () => active,
        setActiveId: async (id: string) => {
          active = id;
        },
      },
      evaluatorVersion: '1.0.0',
      register,
      activate,
    },
  };
}

type Deps = ReturnType<typeof packages>['deps'];
const refresh = (client: Pick<AxiosInstance, 'get'>, deps: Deps) =>
  refreshRulePackage(client, 'sede', 'pending', undefined, '1.0.0', deps, now);
const load = (client: Pick<AxiosInstance, 'get'>, deps: Deps) =>
  loadCurrentResources(client, 'sede', 'pending', undefined, '1.0.0', deps, now);

describe('tras el login: consulta del motor', () => {
  it('descarga el paquete global vigente sin firma, lo guarda, lo registra y lo deja activo', async () => {
    const pack = rulePackage('v1', '1.5.0');
    const { client, get } = http(referenceOf(pack), pack);
    const store = packages();
    await expect(refresh(client, store.deps)).resolves.toEqual({
      ruleSetId: 'v1',
      ruleSetVersion: 'AP-base-1.5.0',
    });
    expect(get).toHaveBeenNthCalledWith(1, '/ap/rule-sets/current', {
      params: { siteId: 'sede' },
    });
    expect(get).toHaveBeenNthCalledWith(2, '/ap/rule-sets/v1', { params: { siteId: 'sede' } });
    expect(store.saved.get('v1')).toEqual(pack);
    expect(store.register).toHaveBeenCalledWith('v1', pack.payload);
    expect(store.active()).toBe('v1');
    expect(store.activate).toHaveBeenCalledWith('v1');
  });

  it('no vuelve a descargar un paquete que ya está guardado', async () => {
    const pack = rulePackage('v1', '1.5.0');
    const { client, get } = http(referenceOf(pack));
    const store = packages({ v1: pack }, 'v0');
    await expect(refresh(client, store.deps)).resolves.toMatchObject({ ruleSetId: 'v1' });
    expect(get).toHaveBeenCalledTimes(1);
    expect(store.active()).toBe('v1');
  });

  it('vuelve a descargar si la copia guardada está dañada', async () => {
    const pack = rulePackage('v1', '1.5.0');
    const damaged = { ...pack, payload: { ...pack.payload, umbral: 'alterado' } };
    const { client, get } = http(referenceOf(pack), pack);
    const store = packages({ v1: damaged });
    await expect(refresh(client, store.deps)).resolves.toMatchObject({ ruleSetId: 'v1' });
    expect(get).toHaveBeenCalledTimes(2);
    expect(store.saved.get('v1')).toEqual(pack);
  });

  it('si el paquete nuevo no verifica, deja intacta la versión activa', async () => {
    const previous = rulePackage('v1', '1.5.0');
    const next = rulePackage('v2', '1.5.1');
    const tampered = { ...next, payload: { ...next.payload, umbral: 'alterado' } };
    const store = packages({ v1: previous }, 'v1');
    const { client } = http(referenceOf(next), tampered);
    await expect(refresh(client, store.deps)).rejects.toThrow('AP_RESOURCE_INTEGRITY_INVALID');
    expect(store.saved.has('v2')).toBe(false);
    expect(store.active()).toBe('v1');
  });

  it('propaga sesión vencida, acceso denegado o falta de conexión sin tocar la versión activa', async () => {
    const next = rulePackage('v2', '1.5.1');
    for (const [failure, code] of [
      [
        Object.assign(new Error('http'), { isAxiosError: true, response: { status: 401 } }),
        'AP_REAUTH_REQUIRED',
      ],
      [
        Object.assign(new Error('http'), { isAxiosError: true, response: { status: 403 } }),
        'AP_ACCESS_DENIED',
      ],
    ] as const) {
      const store = packages({}, 'v1');
      const { client } = http(referenceOf(next), failure);
      await expect(refresh(client, store.deps)).rejects.toThrow(code);
      expect(store.active()).toBe('v1');
    }
    const store = packages({}, 'v1');
    await expect(refresh(http(new Error('offline')).client, store.deps)).rejects.toThrow(
      /AP_RULES/,
    );
    expect(store.active()).toBe('v1');
  });

  it('rechaza referencias sin compatibilidad, paquetes de otra sede o incompatibles', async () => {
    const { evaluatorCompatibility: _omit, ...noCompat } = referenceOf(rulePackage('v1', '1.5.0'));
    await expect(refresh(http(noCompat).client, packages().deps)).rejects.toThrow(
      'AP_RULES_INVALID',
    );
    const other = { ...rulePackage('v1', '1.5.0'), siteId: 'otra' };
    const { client } = http(referenceOf(rulePackage('v1', '1.5.0')), other);
    await expect(refresh(client, packages().deps)).rejects.toThrow('AP_RULES_INVALID');
    const future = {
      ...rulePackage('v3', '2.0.0'),
      evaluatorCompatibility: {
        ...compatibility,
        minimumVersion: '2.0.0',
        maximumVersion: '2.999.999',
      },
    };
    const incompatible = http(referenceOf(future), future);
    await expect(refresh(incompatible.client, packages().deps)).rejects.toThrow(
      'AP_RESOURCE_VERSION_INCOMPATIBLE',
    );
  });
});

describe('al abrir AP: versión local, sin consultar el motor', () => {
  it('trabaja con la versión activa y registra todas las guardadas para sus visitas', async () => {
    const old = rulePackage('v0', '1.4.0', '2026-01-01T00:00:00Z', '2026-06-01T00:00:00Z');
    const pack = rulePackage('v1', '1.5.0');
    const { client, get } = http(contents);
    // v0 es la activa aunque ya venció: la app sigue con la versión que tiene.
    const store = packages({ v0: old, v1: pack, roto: { basura: true }, nulo: null }, 'v0');
    await expect(load(client, store.deps)).resolves.toMatchObject({
      ruleSetId: 'v0',
      ruleSetVersion: 'AP-base-1.4.0',
    });
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith('/ap/content-bundles/current', { params: { siteId: 'sede' } });
    expect(store.register).toHaveBeenCalledWith('v0', old.payload);
    expect(store.register).toHaveBeenCalledWith('v1', pack.payload);
    expect(store.activate).toHaveBeenCalledTimes(1);
    expect(store.activate).toHaveBeenCalledWith('v0');
  });

  it('si la activa falta o está dañada, usa la guardada más reciente que verifique', async () => {
    const pack = rulePackage('v1', '1.5.0');
    const damaged = { ...rulePackage('v2', '1.5.1'), digest: hash('otro') };
    const store = packages({ v1: pack, v2: damaged }, 'v2');
    await expect(load(http(contents).client, store.deps)).resolves.toMatchObject({
      ruleSetId: 'v1',
    });
    const missing = packages({ v1: pack }, 'v9');
    await expect(load(http(contents).client, missing.deps)).resolves.toMatchObject({
      ruleSetId: 'v1',
    });
  });

  it('sin ninguna guardada la descarga de la BD antes de abrir AP (no hay reglas empaquetadas)', async () => {
    const pack = rulePackage('v1', '1.5.0');
    const { client, get } = http(contents, referenceOf(pack), pack);
    const store = packages();
    await expect(load(client, store.deps)).resolves.toMatchObject({
      ruleSetId: 'v1',
      ruleSetVersion: 'AP-base-1.5.0',
    });
    expect(get).toHaveBeenNthCalledWith(2, '/ap/rule-sets/current', {
      params: { siteId: 'sede' },
    });
    expect(get).toHaveBeenNthCalledWith(3, '/ap/rule-sets/v1', { params: { siteId: 'sede' } });
    expect(store.saved.get('v1')).toEqual(pack);
    expect(store.register).toHaveBeenCalledWith('v1', pack.payload);
    expect(store.active()).toBe('v1');
    expect(store.activate).toHaveBeenCalledWith('v1');
  });

  it('sin ninguna guardada y sin poder descargarla, AP queda bloqueada', async () => {
    const broken = packages();
    broken.deps.store.all = async () => {
      throw new Error('sqlite');
    };
    broken.deps.store.getActiveId = async () => {
      throw new Error('sqlite');
    };
    await expect(load(http(contents, new Error('offline')).client, broken.deps)).rejects.toThrow(
      /AP_RULES/,
    );
    expect(broken.register).not.toHaveBeenCalled();
    expect(broken.activate).not.toHaveBeenCalled();
  });

  it('rechaza contenidos vencidos', async () => {
    const expired = { ...contents, validUntil: '2026-12-10' };
    await expect(load(http(expired).client, packages().deps)).rejects.toThrow();
  });
});

describe('almacén SQLite de paquetes', () => {
  function fakeDatabase() {
    const rows = new Map<string, { valid_from: string; body: string }>();
    const state = new Map<string, string>();
    const db = {
      execAsync: jest.fn(async () => undefined),
      getFirstAsync: jest.fn(async (sql: string, id?: string) => {
        if (sql.includes('ap_rule_set_state_v1')) {
          const value = state.get('active');
          return value === undefined ? null : { value };
        }
        const row = rows.get(id ?? '');
        return row ? { body: row.body } : null;
      }),
      getAllAsync: jest.fn(async () =>
        [...rows.values()]
          .sort((a, b) => b.valid_from.localeCompare(a.valid_from))
          .map(({ body }) => ({ body })),
      ),
      runAsync: jest.fn(async (sql: string, id: string, validFrom?: string, body?: string) => {
        if (sql.includes('ap_rule_set_state_v1')) state.set('active', id);
        else rows.set(id, { valid_from: validFrom ?? '', body: body ?? '' });
      }),
    };
    return { rows, db: db as unknown as SQLiteDatabase };
  }

  it('guarda, lee y lista los paquetes; ignora filas dañadas', async () => {
    const { rows, db } = fakeDatabase();
    const open = jest.fn(async () => db);
    const store = createSqliteRulePackageStore('prueba.db', open);
    expect(await store.get('v1')).toBeNull();
    await store.save('v1', '2026-12-01T00:00:00Z', { id: 'v1' });
    await store.save('v2', '2026-12-10T00:00:00Z', { id: 'v2' });
    rows.set('roto', { valid_from: '2026-12-20', body: '{' });
    expect(await store.get('v1')).toEqual({ id: 'v1' });
    expect(await store.get('roto')).toBeNull();
    expect(await store.all()).toEqual([{ id: 'v2' }, { id: 'v1' }]);
    expect(await store.getActiveId()).toBeNull();
    await store.setActiveId('v2');
    expect(await store.getActiveId()).toBe('v2');
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith('prueba.db');
  });

  it('reintenta abrir la base si el primer intento falla', async () => {
    const { db } = fakeDatabase();
    const open = jest.fn().mockRejectedValueOnce(new Error('bloqueada')).mockResolvedValue(db);
    const store = createSqliteRulePackageStore('prueba.db', open);
    await expect(store.all()).rejects.toThrow('bloqueada');
    await expect(store.all()).resolves.toEqual([]);
  });
});
