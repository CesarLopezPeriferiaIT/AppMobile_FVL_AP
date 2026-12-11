import { prepareOfflineModules } from '../../../../src/features/atencion-parto/application/sync-offline-modules';
import { usableModuleBundle } from '../../../../src/features/atencion-parto/domain/offline-module';

const items = [
  { contentId: 'index', version: '1', mediaType: 'application/json' },
  { contentId: 'detail', version: '2', mediaType: 'application/json' },
  { contentId: 'diagram', version: '1', mediaType: 'image/png' },
];

function load(item: (typeof items)[number]) {
  if (item.contentId === 'diagram') return Promise.resolve(Uint8Array.of(1, 2, 3, 4));
  const blocks =
    item.contentId === 'index'
      ? [{ kind: 'module', moduleId: 'detail', label: 'Ver detalle' }]
      : [{ kind: 'image', contentId: 'diagram', alt: 'Diagrama' }];
  const data = {
    resourceType: 'ap-offline-module',
    schemaVersion: '1.0',
    title: 'Admisión',
    blocks,
  };
  return Promise.resolve(Uint8Array.from(Buffer.from(JSON.stringify(data))));
}

function prepare(entries: typeof items) {
  return prepareOfflineModules(
    { items: entries, version: '3', validUntil: '2026-12-11T00:00:00Z' },
    load,
    'scope',
    'policy',
    () => Date.parse('2026-12-10T00:00:00Z'),
  );
}

it('includes the linked revision and local image in the same offline copy', async () => {
  const bundle = await prepare(items);
  expect(bundle.modules[0]?.blocks[0]).toMatchObject({ kind: 'module', moduleId: 'detail' });
  expect(bundle.modules[1]).toMatchObject({ id: 'detail', version: '2', title: 'Admisión' });
  expect(bundle.images).toEqual([{ contentId: 'diagram', uri: 'data:image/png;base64,AQIDBA==' }]);
});

it.each(['diagram', 'detail'])('rejects the whole revision if %s is missing', async (id) => {
  await expect(prepare(items.filter((item) => item.contentId !== id))).rejects.toThrow(
    'AP_MODULE_INVALID',
  );
});

it('rejects duplicate IDs and malformed or oversized artifacts before activation', async () => {
  await expect(prepare([...items, ...items])).rejects.toThrow('AP_MODULE_INVALID');
  const manifest = { items, version: '1', validUntil: '2027-01-01' };
  for (const bytes of [
    new Uint8Array(262145),
    Uint8Array.of(255),
    Buffer.from('{}'),
    Buffer.from('{"resourceType":"ap-offline-module"}'),
  ]) {
    await expect(
      prepareOfflineModules(manifest, async () => bytes, 's', 'p', Date.now),
    ).rejects.toThrow(/AP_MODULE/);
  }
  expect(usableModuleBundle('{', 's', 'p', 0)).toBeNull();
  const bundle = await prepare(items);
  expect(
    usableModuleBundle(JSON.stringify(bundle), 'scope', 'policy', bundle.verifiedAt - 1),
  ).toBeNull();
  await expect(
    prepareOfflineModules(manifest, load, 's', 'p', () => Date.parse('2027-01-01')),
  ).rejects.toThrow('AP_CONTENTS_OUTSIDE_VALIDITY');
});
