/**
 * Paquete de reglas para las pruebas: copia del AP-base-1.5.0 publicado en la BD (Reglas Clínicas).
 * La app no trae reglas empaquetadas; las pruebas lo registran como vigente, igual que la descarga
 * que hace la app tras el login.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import {
  activateRulePackage,
  registerRulePackage,
} from '../../src/features/atencion-parto/infrastructure/rules-adapter';
import publishedPackage from './fixtures/reglas_ap.AP-base-1.5.0.json';

export const TEST_RULE_SET_ID = 'AP-base-1.5.0';
export const testRulePayload = publishedPackage as unknown as Record<string, unknown>;

/** Registra y deja vigente el paquete de prueba. */
export function installTestRulePackage(): void {
  registerRulePackage(TEST_RULE_SET_ID, testRulePayload);
  activateRulePackage(TEST_RULE_SET_ID);
}
