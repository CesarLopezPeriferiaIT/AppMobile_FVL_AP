import type { VisitResources } from '../application/ports';
import type { Capture, ScreenId } from '../domain/visit';

export interface FieldDefinition {
  readonly etiqueta: string;
  readonly ayuda?: string;
  readonly unidad?: string;
  readonly tipo: string;
  readonly precision?: number;
  readonly rango?: readonly number[];
  readonly opciones?: readonly string[];
  readonly requerido?: boolean;
  readonly requeridoEn?: readonly ScreenId[];
  readonly requeridoSi?: unknown;
  readonly ocultoSi?: unknown;
}
interface Engine {
  configuracion: {
    version: string;
    campos: Record<string, FieldDefinition>;
    pantallas: Record<ScreenId, { titulo: string; campos: string[]; nota?: string }>;
  };
  crearEstado(screen: ScreenId, fields: Capture): unknown;
  evaluar(
    state: unknown,
    screen: ScreenId,
    input: Capture,
    options: { ahora: string },
  ): {
    estado: string;
    reglasDisparadas: string[];
    errores?: { campo?: string; mensaje: string }[];
    alertas: { mensaje: string }[];
    resultados: { campo: string; valor: unknown }[];
    siguientePantalla: string | null;
    explicacion: { motivo: string };
  };
  evaluarCondicion(condition: unknown, data: Capture): boolean | null;
}

// Metro watches only this existing motor directory outside the mobile project.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const engine = require('../../../../../motor_reglas_ap/src/motor.js') as Engine;
export const formDefinitions = engine.configuracion;
const allowedVisitScreens: readonly ScreenId[] = [
  'P-01',
  'P-02',
  'P-03',
  'P-04',
  'P-05',
  'P-06',
  'P-09',
  'P-22',
];

export function isFieldVisible(name: string, fields: Capture): boolean {
  const hiddenWhen = formDefinitions.campos[name]?.ocultoSi;
  return !hiddenWhen || engine.evaluarCondicion(hiddenWhen, fields) !== true;
}

export function isFieldRequired(name: string, screen: ScreenId, fields: Capture): boolean {
  const field = formDefinitions.campos[name];
  return Boolean(
    field &&
    (field.requerido ||
      field.requeridoEn?.includes(screen) ||
      (field.requeridoSi && engine.evaluarCondicion(field.requeridoSi, fields) === true)),
  );
}

export function createRulesAdapter(
  ruleSetId: string,
  now: () => string,
  verifiedEngineVersion = ruleSetId,
): VisitResources {
  if (verifiedEngineVersion !== engine.configuracion.version) {
    throw new Error('RULE_VERSION_UNAVAILABLE');
  }
  return {
    ruleSetId,
    evaluate(screen, fields) {
      const names = formDefinitions.pantallas[screen].campos;
      const input = Object.fromEntries(
        Object.entries(fields).filter(([key]) => names.includes(key)),
      );
      const previous = Object.fromEntries(
        Object.entries(fields).filter(([key]) => !names.includes(key)),
      );
      const evaluatedAt = now();
      const decision = engine.evaluar(engine.crearEstado(screen, previous), screen, input, {
        ahora: evaluatedAt,
      });
      const eligibility =
        decision.resultados.find((result) => result.campo === 'elegibilidad')?.valor ??
        fields.elegibilidad;
      const eligible =
        eligibility === 'Elegible' ? true : eligibility === 'No elegible' ? false : null;
      const destination = decision.siguientePantalla;
      const bothEmergenciesNegative =
        screen === 'P-06' &&
        fields.sangrado_tamizaje === false &&
        fields.prolapso_tamizaje === false;
      const anyEmergencyPositive =
        screen === 'P-06' &&
        (fields.sangrado_tamizaje === true || fields.prolapso_tamizaje === true);
      const nextScreen = bothEmergenciesNegative
        ? 'P-04'
        : screen === 'P-22' && fields.prolapso_confirmado === false
          ? 'P-06'
          : allowedVisitScreens.includes(destination as ScreenId)
            ? (destination as ScreenId)
            : screen;
      const derivedFields = Object.fromEntries(
        decision.resultados.map((result) => [result.campo, result.valor as Capture[string]]),
      );
      return {
        errors:
          decision.estado === 'invalido'
            ? (decision.errores ?? []).map((error) => {
                const label = error.campo && formDefinitions.campos[error.campo]?.etiqueta;
                return label ? `${label}: ${error.mensaje}` : error.mensaje;
              })
            : [],
        alerts: [
          ...decision.alertas.map((alert) => alert.mensaje),
          ...(decision.estado === 'pendiente' ? [decision.explicacion.motivo] : []),
        ],
        eligible,
        nextScreen,
        complete:
          screen === 'P-04' ||
          screen === 'P-09' ||
          (screen === 'P-22' && nextScreen !== 'P-06') ||
          (screen === 'P-01' && eligible === false),
        derivedFields: {
          ...derivedFields,
          ...(anyEmergencyPositive
            ? {
                emergencia_abierta: true,
                fecha_inicio_emergencia: fields.fecha_inicio_emergencia ?? evaluatedAt,
              }
            : {}),
          ...(screen === 'P-06' && fields.sangrado_tamizaje === true
            ? { dilatacion_no_evaluada_por_sangrado: true }
            : {}),
        },
        provenance: { evaluatedAt, ruleIds: decision.reglasDisparadas },
      };
    },
  };
}
