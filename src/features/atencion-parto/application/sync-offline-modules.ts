/**
 * Use case that downloads and verifies the offline clinical modules.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import {
  parseOfflineModule,
  parsePadrinoDirectory,
  type PadrinoDirectory,
  type OfflineModuleBundle,
  type OfflineModule,
} from '../domain/offline-module';

interface Artifact {
  readonly contentId: string;
  readonly version: string;
  readonly mediaType: string;
}

type Manifest<T extends Artifact> = {
  readonly version: string;
  readonly validUntil: string;
  readonly items: readonly T[];
};

const maxJsonBytes = 256 * 1024;
const maxImageBytes = 2 * 1024 * 1024;
const maxTotalBytes = 8 * 1024 * 1024;

function decodeJson(bytes: Uint8Array): unknown {
  if (bytes.byteLength > maxJsonBytes) throw new Error('AP_MODULE_TOO_LARGE');
  const escaped = Array.from(bytes, (byte) => '%' + byte.toString(16).padStart(2, '0')).join('');
  try {
    return JSON.parse(decodeURIComponent(escaped)) as unknown;
  } catch {
    throw new Error('AP_MODULE_INVALID');
  }
}

function imageUri(type: string, bytes: Uint8Array): string {
  if (bytes.byteLength > maxImageBytes) throw new Error('AP_MODULE_TOO_LARGE');
  const chunkSize = 3 * 4096;
  let encoded = '';
  for (let index = 0; index < bytes.byteLength; index += chunkSize) {
    encoded += btoa(String.fromCharCode(...bytes.subarray(index, index + chunkSize)));
  }
  return `data:${type};base64,${encoded}`;
}

export async function prepareOfflineModules<T extends Artifact>(
  manifest: Manifest<T>,
  load: (item: T) => Promise<Uint8Array>,
  scope: string,
  policy: string,
  now: () => number,
): Promise<OfflineModuleBundle> {
  const modules: OfflineModule[] = [];
  const images: { contentId: string; uri: string }[] = [];
  const ids = new Set<string>();
  let directory: PadrinoDirectory | null = null;
  let total = 0;
  const loadBounded = async (item: T) => {
    const bytes = await load(item);
    total += bytes.byteLength;
    if (total > maxTotalBytes) throw new Error('AP_MODULE_TOO_LARGE');
    return bytes;
  };
  for (const item of manifest.items) {
    if (ids.has(item.contentId)) throw new Error('AP_MODULE_INVALID');
    ids.add(item.contentId);
    if (item.mediaType === 'application/json') {
      const value = decodeJson(await loadBounded(item));
      const module = parseOfflineModule(value, item.contentId, item.version);
      if (module) modules.push(module);
      const entry = parsePadrinoDirectory(value, item.contentId, item.version);
      if (entry) {
        if (directory) throw new Error('AP_MODULE_INVALID');
        directory = entry;
      }
    }
  }
  if (!modules.length) throw new Error('AP_MODULES_MISSING');
  const usedImages = new Set<string>();
  const moduleIds = new Set(modules.map((module) => module.id));
  for (const module of modules) {
    for (const block of module.blocks) {
      if (block.kind === 'image') usedImages.add(block.contentId);
      if (block.kind === 'module' && !moduleIds.has(block.moduleId))
        throw new Error('AP_MODULE_INVALID');
    }
  }
  for (const contentId of usedImages) {
    const item = manifest.items.find((entry) => entry.contentId === contentId);
    if (!item || !['image/png', 'image/jpeg'].includes(item.mediaType))
      throw new Error('AP_MODULE_INVALID');
    images.push({ contentId, uri: imageUri(item.mediaType, await loadBounded(item)) });
  }
  const validUntil = Date.parse(manifest.validUntil);
  const verifiedAt = now();
  if (!Number.isFinite(validUntil) || verifiedAt >= validUntil)
    throw new Error('AP_CONTENTS_OUTSIDE_VALIDITY');
  return {
    scope,
    policy,
    version: manifest.version,
    verifiedAt,
    validUntil,
    modules,
    images,
    ...(directory ? { directory } : {}),
  };
}
