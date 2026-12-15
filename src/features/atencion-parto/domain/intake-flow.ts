/**
 * Flujo de ingreso del bloque HU-01 a HU-05 (Variables clínicas v3, renumeración 2026-12-15):
 * elegibilidad, admisión, signos vitales y bienestar fetal. El tamizaje (P-06, HU-06) y la
 * evaluación ginecológica (P-04, HU-07) se incorporan desde el bloque HU-06 a HU-11.
 */
export const INTAKE_FLOW = ['P-01', 'P-02', 'P-03', 'P-05'] as const;

export type IntakeScreen = (typeof INTAKE_FLOW)[number];

/** Indica si la pantalla pertenece al ingreso de este bloque. */
export function isIntakeScreen(screen: string | null | undefined): screen is IntakeScreen {
  return INTAKE_FLOW.some((step) => step === screen);
}
