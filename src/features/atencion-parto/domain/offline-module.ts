/**
 * Offline clinical module and sponsor hospital directory parsing.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export type ModuleBlock =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'image'; readonly contentId: string; readonly alt: string }
  | { readonly kind: 'module'; readonly moduleId: string; readonly label: string };

export interface OfflineModule {
  readonly id: string;
  readonly version: string;
  readonly title: string;
  readonly blocks: readonly ModuleBlock[];
}

/** HU-33: elemento «Directorio de Hospital Padrino» del paquete de Contenidos de la sede. */
export interface PadrinoDirectory {
  readonly contentId: string;
  readonly version: string;
  readonly name: string;
  readonly phone: string;
}

export const PADRINO_DIRECTORY_TYPE = 'ap-hospital-padrino-directory';

export function parsePadrinoDirectory(
  value: unknown,
  contentId: string,
  version: string,
): PadrinoDirectory | null {
  if (!isRecord(value) || value.resourceType !== PADRINO_DIRECTORY_TYPE) return null;
  if (
    value.schemaVersion !== '1.0' ||
    !text(value.name) ||
    value.name.length > 120 ||
    typeof value.phone !== 'string' ||
    !/^\+?[0-9 ()-]{3,20}$/.test(value.phone)
  )
    throw new Error('AP_MODULE_INVALID');
  return { contentId, version, name: value.name.trim(), phone: value.phone };
}

export interface OfflineModuleBundle {
  readonly scope: string;
  readonly policy: string;
  readonly version: string;
  readonly verifiedAt: number;
  readonly validUntil: number;
  readonly modules: readonly OfflineModule[];
  readonly images: readonly { readonly contentId: string; readonly uri: string }[];
  readonly directory?: PadrinoDirectory;
}

const text = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

export function parseOfflineModule(
  value: unknown,
  id: string,
  version: string,
): OfflineModule | null {
  if (!isRecord(value) || value.resourceType !== 'ap-offline-module') return null;
  if (
    value.schemaVersion !== '1.0' ||
    !text(value.title) ||
    !Array.isArray(value.blocks) ||
    value.blocks.length === 0 ||
    value.blocks.length > 100
  )
    throw new Error('AP_MODULE_INVALID');

  const blocks = value.blocks.map((block: unknown): ModuleBlock => {
    if (isRecord(block)) {
      if (block.kind === 'text' && text(block.text)) return { kind: 'text', text: block.text };
      if (block.kind === 'image' && text(block.contentId) && text(block.alt))
        return { kind: 'image', contentId: block.contentId, alt: block.alt };
      if (block.kind === 'module' && text(block.moduleId) && text(block.label))
        return { kind: 'module', moduleId: block.moduleId, label: block.label };
    }
    throw new Error('AP_MODULE_INVALID');
  });
  return { id, version, title: value.title, blocks };
}

export function usableModuleBundle(
  body: string | null,
  scope: string,
  policy: string,
  now: number,
): OfflineModuleBundle | null {
  if (!body) return null;
  try {
    const value = JSON.parse(body) as OfflineModuleBundle;
    return value.scope === scope &&
      value.policy === policy &&
      Number.isFinite(value.verifiedAt) &&
      Number.isFinite(value.validUntil) &&
      now >= value.verifiedAt &&
      now < value.validUntil &&
      Array.isArray(value.modules) &&
      Array.isArray(value.images)
      ? value
      : null;
  } catch {
    return null;
  }
}
