/**
 * DANE geographic catalog with local cache.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { CatalogRepository } from '../application/ports';
import type { Department, Municipality } from '../domain/registration';

export type DaneCatalog = {
  readonly departments: readonly Department[];
  readonly municipalities: readonly Municipality[];
};
export type DaneCatalogStore = {
  readonly load: () => Promise<DaneCatalog | null>;
  readonly save: (catalog: DaneCatalog) => Promise<void>;
};

// A complete snapshot is shared by registration and AP. Failed loads can be retried.
export function createCachedDaneCatalog(
  remote: CatalogRepository,
  store: DaneCatalogStore,
): CatalogRepository {
  let pending: Promise<DaneCatalog> | null = null;
  function load(): Promise<DaneCatalog> {
    if (!pending) {
      pending = (async () => {
        const saved = await store.load();
        if (saved) return saved;
        const [departments, municipalities] = await Promise.all([
          remote.departments(),
          remote.municipalities(),
        ]);
        if (departments.length === 0 || municipalities.length === 0) {
          throw new Error('DANE_CATALOG_EMPTY');
        }
        const catalog = { departments, municipalities };
        await store.save(catalog);
        return catalog;
      })().catch((error: unknown) => {
        pending = null;
        throw error;
      });
    }
    return pending;
  }
  return {
    roles: () => remote.roles(),
    departments: async () => (await load()).departments,
    municipalities: async (departmentCode) => {
      if (departmentCode !== undefined && !/^\d{2}$/.test(departmentCode)) return [];
      const catalog = await load();
      return departmentCode === undefined
        ? catalog.municipalities
        : catalog.municipalities.filter((item) => item.departmentCode === departmentCode);
    },
  };
}
