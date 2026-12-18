/**
 * Paquete de reglas para las pruebas: copia del AP-base-1.5.0 publicado en la BD (Reglas Clínicas).
 * La app no trae reglas ni parámetros clínicos empaquetados; las pruebas los registran como vigentes,
 * igual que la descarga que hace la app tras el login.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import {
  parseClinicalParameters,
  type ClinicalParameters,
} from '../../src/features/atencion-parto/domain/clinical-parameters';
import { activateParameters } from '../../src/features/atencion-parto/infrastructure/active-parameters';
import {
  activateRulePackage,
  registerRulePackage,
} from '../../src/features/atencion-parto/infrastructure/rules-adapter';
import publishedPackage from './fixtures/reglas_ap.AP-base-1.5.0.json';

export const TEST_RULE_SET_ID = 'AP-base-1.5.0';
export const testRulePayload = publishedPackage as unknown as Record<string, unknown>;

/** Parámetros clínicos (HU-34) de la sección `parametros` del paquete de prueba. */
export const testParameters: ClinicalParameters = parseClinicalParameters(
  testRulePayload.parametros,
);

/** Registra y deja vigentes el paquete de prueba y sus parámetros clínicos. */
export function installTestRulePackage(): void {
  registerRulePackage(TEST_RULE_SET_ID, testRulePayload);
  activateRulePackage(TEST_RULE_SET_ID);
  activateParameters(testParameters);
}
