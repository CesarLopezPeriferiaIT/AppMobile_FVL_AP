import {
  createCachedDaneCatalog,
  type DaneCatalog,
} from '../../../../src/features/authentication/infrastructure/cached-dane-catalog';

const snapshot: DaneCatalog = {
  departments: [{ code: '76', name: 'Valle del Cauca' }],
  municipalities: [
    { code: '76001', name: 'Cali', departmentCode: '76' },
    { code: '11001', name: 'Bogotá', departmentCode: '11' },
  ],
};
function build() {
  let saved: DaneCatalog | null = null;
  const store = {
    load: jest.fn(async () => saved),
    save: jest.fn(async (value: DaneCatalog) => {
      saved = value;
    }),
  };
  const remote = {
    roles: jest.fn(async () => []),
    departments: jest.fn(async () => snapshot.departments),
    municipalities: jest.fn(async () => snapshot.municipalities),
  };
  return { remote, store };
}

it('downloads once for concurrent admission calls and filters locally for registration', async () => {
  const { remote, store } = build();
  const catalog = createCachedDaneCatalog(remote, store);
  await Promise.all([catalog.departments(), catalog.municipalities()]);
  expect(await catalog.municipalities('76')).toEqual([snapshot.municipalities[0]]);
  await catalog.departments();
  expect(remote.departments).toHaveBeenCalledTimes(1);
  expect(remote.municipalities).toHaveBeenCalledTimes(1);
  expect(remote.municipalities).toHaveBeenCalledWith();
  expect(store.save).toHaveBeenCalledWith(snapshot);
});

it('reuses the persisted snapshot in a new instance without network access', async () => {
  const { remote, store } = build();
  await createCachedDaneCatalog(remote, store).departments();
  remote.departments.mockRejectedValue(new Error('offline'));
  remote.municipalities.mockRejectedValue(new Error('offline'));
  const restarted = createCachedDaneCatalog(remote, store);
  expect(await restarted.municipalities()).toEqual(snapshot.municipalities);
  expect(await restarted.departments()).toEqual(snapshot.departments);
  expect(remote.municipalities).toHaveBeenCalledTimes(1);
});

it('retries a failed first download and never persists an incomplete snapshot', async () => {
  const { remote, store } = build();
  remote.municipalities.mockRejectedValueOnce(new Error('network'));
  const catalog = createCachedDaneCatalog(remote, store);
  await expect(catalog.municipalities()).rejects.toThrow('network');
  expect(store.save).not.toHaveBeenCalled();
  expect(await catalog.municipalities()).toEqual(snapshot.municipalities);
  expect(store.save).toHaveBeenCalledTimes(1);
});

it('retries persistence failures instead of pretending the download is durable', async () => {
  const { remote, store } = build();
  store.save.mockRejectedValueOnce(new Error('disk full'));
  const catalog = createCachedDaneCatalog(remote, store);
  await expect(catalog.departments()).rejects.toThrow('disk full');
  expect(await catalog.departments()).toEqual(snapshot.departments);
  expect(store.save).toHaveBeenCalledTimes(2);
});
