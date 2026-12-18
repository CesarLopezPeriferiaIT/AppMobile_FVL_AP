import { PARAMETERS_NOT_DOWNLOADED } from '../../../../src/features/atencion-parto/infrastructure/active-parameters';
import { RULES_NOT_DOWNLOADED } from '../../../../src/features/atencion-parto/infrastructure/rules-adapter';
import { visitAccessMessage } from '../../../../src/features/atencion-parto/presentation/visit-access-message';

it('explica que faltan las reglas cuando el equipo aún no las descargó de la BD', () => {
  expect(visitAccessMessage(new Error(RULES_NOT_DOWNLOADED))).toBe(
    'Este equipo aún no tiene las reglas clínicas. Conéctate e inicia sesión para descargarlas.',
  );
});

it('explica que faltan parámetros clínicos válidos descargados de la BD (HU-34)', () => {
  expect(visitAccessMessage(new Error(PARAMETERS_NOT_DOWNLOADED))).toBe(
    'Este equipo no tiene parámetros clínicos válidos descargados. Conéctate e inicia sesión; si continúa, contacta con soporte.',
  );
});

it('usa el mensaje general para errores sin texto propio', () => {
  expect(visitAccessMessage(new Error('OTRO'))).toBe(
    'Se requiere conexión, identidad válida y reglas y contenidos clínicos autorizados.',
  );
  expect(visitAccessMessage('texto')).toBe(
    'Se requiere conexión, identidad válida y reglas y contenidos clínicos autorizados.',
  );
});
