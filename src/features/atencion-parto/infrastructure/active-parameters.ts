/**
 * Holder of the clinical parameters active in the current session.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { BUNDLED_PARAMETERS, type ClinicalParameters } from '../domain/clinical-parameters';

// Versión activa en el proceso: la empaquetada hasta que se active una publicada y verificada.
let active: ClinicalParameters = BUNDLED_PARAMETERS;

export const activeParameters = (): ClinicalParameters => active;
export function activateParameters(next: ClinicalParameters) {
  active = next;
}
export function resetParameters() {
  active = BUNDLED_PARAMETERS;
}
