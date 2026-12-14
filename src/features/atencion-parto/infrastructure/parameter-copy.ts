/**
 * Activation and local copy of the verified clinical parameters.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { VisitResources } from '../application/ports';
import { BUNDLED_PARAMETERS, parseClinicalParameters } from '../domain/clinical-parameters';
import { activateParameters } from './active-parameters';

/**
 * HU-34: activa los parámetros verificados y reemplaza la copia local; sin parámetros publicados
 * usa la última copia válida de la sede y, si no hay o no valida, los empaquetados.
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
  try {
    const stored = await repository.readParameterCopy(siteId);
    activateParameters(stored ? parseClinicalParameters(JSON.parse(stored)) : BUNDLED_PARAMETERS);
  } catch {
    activateParameters(BUNDLED_PARAMETERS);
  }
}
