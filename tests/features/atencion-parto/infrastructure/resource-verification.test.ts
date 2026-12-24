import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import type { AxiosInstance } from 'axios';
import {
  canonicalJson,
  parseTrustedResourceKeys,
  verifyContentArtifact,
  verifyContentBundle,
  verifyRuleSetPackage,
} from '../../../../src/features/atencion-parto/infrastructure/resource-verification';
import {
  loadCurrentResources,
  loadStoredRuleSet,
  loadModuleArtifact,
  loadModuleManifest,
  inspectResourceManifest,
  refreshRulePackage,
} from '../../../../src/features/atencion-parto/infrastructure/resource-repository';
import { testRulePayload } from '../../../support/rule-package';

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

// Sección `parametros` del paquete de prueba (el publicado en la BD).
const motorParameters = () =>
  (testRulePayload as unknown as { parametros: Record<string, unknown> }).parametros;

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const keyJson = JSON.stringify({
  test: publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex'),
});
const keys = parseTrustedResourceKeys(keyJson);
const now = Date.parse('2026-12-10T12:00:00Z');
const base = {
  schemaVersion: '1.0',
  siteId: 's',
  version: '1',
  publishedAt: '2026-12-01',
  validFrom: '2026-12-03',
  validUntil: '2027-01-01',
  minimumAppVersion: '1.0.0',
};
const hash = (bytes: string | Uint8Array) => ({
  algorithm: 'sha-256' as const,
  value: createHash('sha256').update(bytes).digest('hex'),
});
const payload = { version: 'AP-base-1.3.0', enabled: true, extra: null, fields: [2, 'a'] };
const rules = {
  ...base,
  resourceType: 'clinical-rule-set',
  ruleSetId: 'rules',
  evaluatorCompatibility: {
    engineId: 'motor_reglas_ap',
    minimumVersion: '1.2.0',
    maximumVersion: '1.3.0',
  },
  payload,
  digest: hash(canonicalJson(payload)),
};
function signedRules(
  manifest = rules,
  header: unknown = { alg: 'EdDSA', kid: 'test', typ: 'JWS' },
) {
  const message = [header, manifest]
    .map((v) => Buffer.from(canonicalJson(v)).toString('base64url'))
    .join('.');
  const proof = sign(null, Buffer.from(message), privateKey).toString('base64url');
  return {
    ...manifest,
    signature: { profile: 'jcs-jws', keyId: 'test', compactJws: message + '.' + proof },
  };
}
const bytes = Uint8Array.of(1, 2, 3);
const item = {
  contentId: 'module',
  version: '1',
  mediaType: 'application/json',
  digest: hash(bytes),
};
const items = [item];
const contents = { ...base, bundleId: 'b', items, digest: hash(canonicalJson(items)) };
const signedContents = {
  ...contents,
  signature: {
    profile: 'jcs-ed25519',
    keyId: 'test',
    value: sign(null, Buffer.from(canonicalJson(contents)), privateKey).toString('base64'),
  },
};
const pack = signedRules();
const verifyRules = (
  value: unknown,
  reference = rules,
  engine = payload.version,
  trust: typeof keys | null = keys,
) => verifyRuleSetPackage(value, reference, 's', trust, engine, '1.0.0', now);
const packages = () => {
  const saved = new Map<string, unknown>();
  let active: string | null = null;
  return {
    saved,
    active: () => active,
    deps: {
      store: {
        get: async (id: string) => saved.get(id) ?? null,
        all: async () => [...saved.values()],
        save: async (id: string, _from: string, body: unknown) => {
          saved.set(id, body);
        },
        getActiveId: async () => active,
        setActiveId: async (id: string) => {
          active = id;
        },
      },
      evaluatorVersion: payload.version,
      register: jest.fn(),
      activate: jest.fn(),
    },
  };
};
const verifyBundle = (value: unknown, trust = keys) =>
  verifyContentBundle(value, 's', trust, '1.0.0', now);
function http(...responses: unknown[]) {
  const get = jest.fn(async () => {
    const data = responses.shift();
    if (data instanceof Error) throw data;
    return {
      data:
        data instanceof Uint8Array || data instanceof ArrayBuffer
          ? data
          : { error: false, code: 'OK', data },
    };
  });
  return { get } as unknown as Pick<AxiosInstance, 'get'>;
}
it.each(['signed', 'pending'] as const)(
  'verifies artifacts via the %s repository policy',
  async (policy) => {
    const { deps, saved, active } = packages();
    // Tras el login: consulta y descarga el motor, lo guarda y lo deja activo.
    await expect(
      refreshRulePackage(http(rules, pack), 's', policy, keyJson, '1.0.0', deps, now),
    ).resolves.toEqual({ ruleSetId: 'rules', ruleSetVersion: 'AP-base-1.3.0' });
    expect(saved.get('rules')).toEqual(pack);
    expect(active()).toBe('rules');
    expect(deps.register).toHaveBeenCalledWith('rules', payload);
    expect(deps.activate).toHaveBeenCalledWith('rules');
    // Al abrir AP: no consulta reglas; solo contenidos.
    const client = http(signedContents, bytes);
    await expect(
      loadCurrentResources(client, 's', policy, keyJson, '1.0.0', deps, now),
    ).resolves.toMatchObject({
      ruleSetId: 'rules',
      ruleSetVersion: 'AP-base-1.3.0',
      contentArtifactCount: 1,
      parameters: null,
    });
    expect(jest.mocked(client.get).mock.calls.map(([path]) => path)).toEqual([
      '/ap/content-bundles/current',
      '/ap/content-items/module/versions/1',
    ]);
    await expect(
      loadModuleManifest(http(signedContents), 's', policy, keyJson, '1.0.0', now),
    ).resolves.toMatchObject({ bundleId: 'b' });
    for (const source of [bytes, bytes.buffer])
      await expect(loadModuleArtifact(http(source), 's', item)).resolves.toEqual(bytes);
  },
);
describe('HU-34: parámetros publicados', () => {
  const withParameters = (parametros: unknown) => {
    const published = { ...payload, parametros };
    return { ...rules, payload: published, digest: hash(canonicalJson(published)) };
  };
  // Tras el login se actualiza la versión activa; al abrir AP se usan sus parámetros sin consultar reglas.
  const refreshPending = (responses: unknown[], deps: ReturnType<typeof packages>['deps']) =>
    refreshRulePackage(http(rules, ...responses), 's', 'pending', keyJson, '1.0.0', deps, now);
  const openAp = (
    deps: ReturnType<typeof packages>['deps'],
    policy: 'pending' | 'signed' = 'pending',
  ) => loadCurrentResources(http(signedContents, bytes), 's', policy, keyJson, '1.0.0', deps, now);
  const section = { ...motorParameters(), version: 'AP-param-1.1.0' };

  it('con pending activa la sección verificada por huella, sin firma', async () => {
    const { deps } = packages();
    await refreshPending([withParameters(section)], deps);
    const result = await openAp(deps);
    expect(result.parameters?.parsed.version).toBe('AP-param-1.1.0');
    expect(result.parameters?.source).toEqual(section);
    expect(result).not.toHaveProperty('parametersError');
    // Sin red, el paquete guardado entrega los mismos parámetros.
    await expect(loadStoredRuleSet('s', 'pending', keyJson, '1.0.0', deps)).resolves.toEqual({
      ruleSetId: 'rules',
      parameters: result.parameters,
    });
    // Las reglas y los parámetros vienen del mismo paquete activo.
    expect(result.ruleSetVersion).toBe(payload.version);
  });

  it('si el paquete nuevo falla, conserva la versión activa con sus parámetros', async () => {
    const tampered = { ...withParameters(section), digest: hash('otro') };
    const outOfRange = withParameters({
      ...section,
      posparto: { intervalo_min: 0, ventana_min: 120 },
    });
    const previous = { ...withParameters(section), ruleSetId: 'previo' };
    const cases: [unknown, string][] = [
      [tampered, 'AP_RESOURCE_INTEGRITY_INVALID'],
      [outOfRange, 'AP_PARAMETERS_INVALID'],
      [{ ...withParameters(section), ruleSetId: 'otra' }, 'AP_RULES_INVALID'],
      [null, 'AP_RULES_INVALID'],
      [new Error('network'), 'AP_RULES_UNAVAILABLE'],
    ];
    for (const [response, code] of cases) {
      const { deps } = packages();
      await deps.store.save('previo', previous.validFrom, previous);
      await deps.store.setActiveId('previo');
      await expect(refreshPending([response], deps)).rejects.toThrow(code);
      const result = await openAp(deps);
      expect(result).toMatchObject({ ruleSetId: 'previo', contentArtifactCount: 1 });
      expect(result.parameters?.parsed.version).toBe('AP-param-1.1.0');
    }
  });

  it('con signed acepta parámetros distintos sin exigir una nueva build', async () => {
    const published = withParameters(section);
    const { deps } = packages();
    await refreshRulePackage(
      http(published, signedRules(published)),
      's',
      'signed',
      keyJson,
      '1.0.0',
      deps,
      now,
    );
    const result = await openAp(deps, 'signed');
    expect(result.parameters?.parsed.version).toBe('AP-param-1.1.0');
    await expect(
      verifyRules(signedRules(withParameters({ ...section, schema: 'otro' })), published),
    ).rejects.toThrow('AP_PARAMETERS_INVALID');
  });
});

it('checks discovery and rejects incomplete or interrupted downloads', async () => {
  await expect(inspectResourceManifest(http(rules))).resolves.toBe('rules');
  await expect(inspectResourceManifest(http(null))).rejects.toThrow('INVALID_RESOURCE_MANIFEST');
  for (const response of [null, new Error('network')])
    await expect(
      refreshRulePackage(
        http(rules, response),
        's',
        'signed',
        keyJson,
        '1.0.0',
        packages().deps,
        now,
      ),
    ).rejects.toThrow(/AP_RULES/);
  await expect(loadModuleArtifact(http(new Error('network')), 's', item)).rejects.toThrow(
    'AP_CONTENTS_UNAVAILABLE',
  );
  await expect(verifyContentArtifact({}, item.digest.value)).rejects.toThrow('AP_CONTENTS_INVALID');
  await expect(verifyContentArtifact(Uint8Array.of(3), item.digest.value)).rejects.toThrow(
    'AP_RESOURCE_INTEGRITY_INVALID',
  );
});
it.each([undefined, '', 'null', '{}', '{"!":1}', '{"id":true}', '{"id":"abc"}'])(
  'rejects malformed trust map %#',
  (value) => {
    expect(() => parseTrustedResourceKeys(value)).toThrow('AP_RESOURCE_TRUST_UNAVAILABLE');
  },
);
it.each([undefined, Infinity, NaN])('rejects non-JSON values %#', (v) =>
  expect(() => canonicalJson(v)).toThrow('AP_RESOURCE_INVALID'),
);
it('requires a valid field set for each signed document', async () => {
  for (const key of Object.keys(pack))
    await expect(verifyRules({ ...pack, [key]: null })).rejects.toThrow();
  for (const key of Object.keys(signedContents))
    await expect(verifyBundle({ ...signedContents, [key]: null })).rejects.toThrow();
  for (const key of Object.keys(item))
    await expect(
      verifyBundle({ ...signedContents, items: [{ ...item, [key]: null }] }),
    ).rejects.toThrow();
});
it('verifies every part of the reference, the evaluator and the published payload', async () => {
  for (const key of ['siteId', 'ruleSetId', 'version', 'validFrom', 'validUntil'])
    await expect(verifyRules(pack, { ...rules, [key]: 'other' })).rejects.toThrow(
      'AP_RULES_INVALID',
    );
  for (const key of Object.keys(rules.evaluatorCompatibility))
    await expect(
      verifyRules(pack, {
        ...rules,
        evaluatorCompatibility: { ...rules.evaluatorCompatibility, [key]: 'other' },
      }),
    ).rejects.toThrow('AP_RULES_INVALID');
  for (const version of ['unknown', '1.1.0', '1.4.0'])
    await expect(verifyRules(pack, rules, version)).rejects.toThrow(
      'AP_RESOURCE_VERSION_INCOMPATIBLE',
    );
  for (const change of [
    { engineId: 'other' },
    { minimumVersion: '2.0.0' },
    { maximumVersion: '1.2.1' },
  ]) {
    const manifest = {
      ...rules,
      evaluatorCompatibility: { ...rules.evaluatorCompatibility, ...change },
    };
    await expect(verifyRules(signedRules(manifest), manifest)).rejects.toThrow(
      'AP_RESOURCE_VERSION_INCOMPATIBLE',
    );
  }
  // El paquete publicado puede traer valores distintos al JSON empaquetado: se acepta si es auténtico.
  const changedPayload = { ...payload, enabled: false };
  const changed = {
    ...rules,
    payload: changedPayload,
    digest: hash(canonicalJson(changedPayload)),
  };
  await expect(verifyRules(signedRules(changed), changed)).resolves.toMatchObject({
    payload: changedPayload,
  });
  await expect(
    verifyRules(
      signedRules({ ...changed, payload: { ...changedPayload, version: 'v2' } }),
      changed,
    ),
  ).rejects.toThrow('AP_RULES_INVALID');
  const expired = { ...rules, validUntil: '2026-12-04' };
  await expect(verifyRules(signedRules(expired), expired)).rejects.toThrow(
    'AP_RESOURCE_OUTSIDE_VALIDITY',
  );
  await expect(verifyRules(signedRules({ ...rules, digest: hash('wrong') }))).rejects.toThrow(
    'AP_RESOURCE_INTEGRITY_INVALID',
  );
});
it('rejects incompatible, duplicated, expired and damaged manifest entries', async () => {
  for (const change of [
    { siteId: 'other' },
    { publishedAt: 'invalid' },
    { validUntil: '2020-01-01' },
    { items: [item, item] },
    { items: [{ ...item, digest: hash('other') }] },
    { digest: { algorithm: 'md5', value: 'abc' } },
    { minimumAppVersion: '1.0.1' },
    { minimumAppVersion: 'broken' },
  ])
    await expect(verifyBundle({ ...signedContents, ...change })).rejects.toThrow();
  await expect(
    verifyContentBundle({ ...contents, digest: hash('wrong') }, 's', keys, '1.0.0', now, false),
  ).rejects.toThrow('AP_RESOURCE_INTEGRITY_INVALID');
});
it('requires known keys and authentic signatures', async () => {
  await expect(verifyRules(pack, rules, payload.version, new Map())).rejects.toThrow(
    'AP_RESOURCE_TRUST_UNAVAILABLE',
  );
  await expect(verifyBundle(signedContents, new Map())).rejects.toThrow(
    'AP_RESOURCE_TRUST_UNAVAILABLE',
  );
  for (const value of ['#', 'a', 'AA=', 'ab', 'AAAA', Buffer.alloc(64).toString('base64')])
    await expect(
      verifyBundle({ ...signedContents, signature: { ...signedContents.signature, value } }),
    ).rejects.toThrow('AP_RESOURCE_SIGNATURE_INVALID');
  for (const header of [
    null,
    { alg: 'none' },
    { alg: 'EdDSA', kid: 'unknown' },
    { alg: 'EdDSA', kid: 'test', typ: 1 },
    { alg: 'EdDSA', kid: 'test', extra: true },
  ])
    await expect(verifyRules(signedRules(rules, header))).rejects.toThrow(
      'AP_RESOURCE_SIGNATURE_INVALID',
    );
  const [head, body] = pack.signature.compactJws.split('.');
  for (const compactJws of [
    'a',
    'a.b.c.d',
    '!.a.b',
    'a.!.b',
    'a.b.c',
    head + '.' + body + '.AA',
    head + '.' + body + '.' + Buffer.alloc(64).toString('base64url'),
  ])
    await expect(
      verifyRules({ ...pack, signature: { ...pack.signature, compactJws } }),
    ).rejects.toThrow('AP_RESOURCE_SIGNATURE_INVALID');
});
