/**
 * Holder of the clinical parameters active in the current session.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { ClinicalParameters } from '../domain/clinical-parameters';

/** Ningún juego de parámetros clínicos válido descargado de la BD en este equipo. */
export const PARAMETERS_NOT_DOWNLOADED = 'AP_PARAMETERS_NOT_DOWNLOADED';

// Versión activa en el proceso: solo la descargada de la BD y validada. La app no trae valores propios.
let active: ClinicalParameters | null = null;

export function activeParameters(): ClinicalParameters {
  if (!active) throw new Error(PARAMETERS_NOT_DOWNLOADED);
  return active;
}
export const hasActiveParameters = (): boolean => active !== null;
export function activateParameters(next: ClinicalParameters) {
  active = next;
}
export function resetParameters() {
  active = null;
}
