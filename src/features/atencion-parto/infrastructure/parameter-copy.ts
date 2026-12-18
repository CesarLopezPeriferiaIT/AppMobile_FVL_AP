/**
 * Activation and local copy of the verified clinical parameters.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { VisitResources } from '../application/ports';
import { parseClinicalParameters, type ClinicalParameters } from '../domain/clinical-parameters';
import {
  activateParameters,
  PARAMETERS_NOT_DOWNLOADED,
  resetParameters,
} from './active-parameters';

const parseCopy = (stored: string | null): ClinicalParameters | null => {
  if (!stored) return null;
  try {
    return parseClinicalParameters(JSON.parse(stored));
  } catch {
    return null;
  }
};

/**
 * HU-34: activa los parámetros verificados del paquete vigente y reemplaza la copia local; si el
 * paquete no los trae válidos, usa la última copia válida de la sede (también descargada de la BD).
 * Sin ninguna, AP queda bloqueada: la app no trae parámetros propios.
 */
export async function settleParameters(
  repository: {
    readParameterCopy(siteId: string): Promise<string | null>;
    replaceParameterCopy(siteId: string, body: string): Promise<void>;
  },
  siteId: string,
  resources: VisitResources,
) {
  if (resources.parameters && resources.parametersSource) {
    await repository.replaceParameterCopy(siteId, JSON.stringify(resources.parametersSource));
    activateParameters(resources.parameters);
    return;
  }
  const copy = parseCopy(await repository.readParameterCopy(siteId).catch(() => null));
  if (!copy) {
    resetParameters();
    throw new Error(PARAMETERS_NOT_DOWNLOADED);
  }
  activateParameters(copy);
}
