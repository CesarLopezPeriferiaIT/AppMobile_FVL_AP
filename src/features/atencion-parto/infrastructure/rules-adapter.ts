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
    options: { ahora: string; camposNoExigibles?: readonly string[] },
  ): {
    estado: string;
    reglasDisparadas: string[];
    errores?: { campo?: string; mensaje: string }[];
    alertas: { codigo?: string; mensaje: string }[];
    conductas: { mensaje: string }[];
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

const fetalCategoryMessage =
  'La categoría fetal se mostrará cuando exista una regla clínica aprobada que pueda calcularla.';
const bleedingThresholdValidated = false;
const messageText: Readonly<Record<string, string>> = {
  'MSG-10': 'Posible prolapso de cordón: se abre el protocolo. Confirme por tacto vaginal.',
  'MSG-11':
    'No realice tacto vaginal ni espéculo antes de ubicar la placenta por ecografía abdominal. En abruptio, el equipo tratante puede considerar el tacto.',
};

export function isFieldVisible(name: string, fields: Capture): boolean {
  const hiddenWhen = formDefinitions.campos[name]?.ocultoSi;
  return !hiddenWhen || engine.evaluarCondicion(hiddenWhen, fields) !== true;
}

export function isFieldRequired(name: string, screen: ScreenId, fields: Capture): boolean {
  const field = formDefinitions.campos[name];
  const singlePositiveTamizaje =
    screen === 'P-06' &&
    ((fields.sangrado_tamizaje === true &&
      fields.prolapso_tamizaje !== true &&
      name === 'prolapso_tamizaje') ||
      (fields.prolapso_tamizaje === true &&
        fields.sangrado_tamizaje !== true &&
        name === 'sangrado_tamizaje'));
  if (singlePositiveTamizaje) return false;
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
      const fetalCategoryPending =
        screen === 'P-05' &&
        typeof fields.fcf === 'number' &&
        (fields.categoria_fetal === null ||
          fields.categoria_fetal === undefined ||
          fields.categoria_fetal === '');
      const bleedingGatePending =
        screen === 'P-06' &&
        fields.sangrado_tamizaje === true &&
        !bleedingThresholdValidated &&
        fields.prolapso_tamizaje !== true;
      const bleedingPositiveWithoutThreshold = bleedingGatePending;
      const prolapsePositiveWithoutBleeding =
        screen === 'P-06' && fields.prolapso_tamizaje === true && fields.sangrado_tamizaje !== true;
      const hasAnyPositive =
        screen === 'P-06' &&
        (fields.sangrado_tamizaje === true || fields.prolapso_tamizaje === true);
      const fieldsNotRequired = [
        ...(fetalCategoryPending ? ['categoria_fetal'] : []),
        ...(hasAnyPositive && fields.prolapso_tamizaje === true && fields.sangrado_tamizaje !== true
          ? ['sangrado_tamizaje']
          : []),
        ...(hasAnyPositive && fields.sangrado_tamizaje === true && fields.prolapso_tamizaje !== true
          ? ['prolapso_tamizaje']
          : []),
      ];
      const decision = engine.evaluar(engine.crearEstado(screen, previous), screen, input, {
        ahora: evaluatedAt,
        camposNoExigibles: fieldsNotRequired,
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
        : prolapsePositiveWithoutBleeding
          ? 'P-22'
          : screen === 'P-22' && fields.prolapso_confirmado === false
            ? 'P-22'
            : allowedVisitScreens.includes(destination as ScreenId)
              ? (destination as ScreenId)
              : screen;
      const derivedFields = Object.fromEntries(
        decision.resultados.map((result) => [result.campo, result.valor as Capture[string]]),
      );
      const alerts = decision.alertas
        .filter((alert) => !(bleedingPositiveWithoutThreshold && alert.codigo === 'MSG-09'))
        .map((alert) => {
          if (alert.codigo === 'MSG-10' && prolapsePositiveWithoutBleeding)
            return messageText['MSG-10'];
          if (alert.codigo === 'MSG-11' && screen === 'P-09') return messageText['MSG-11'];
          return alert.mensaje;
        });
      if (bleedingPositiveWithoutThreshold) {
        alerts.push(
          'El umbral gestacional para activar el protocolo de hemorragia sigue pendiente de validación. Se conserva la respuesta y se mantiene este paso.',
        );
      }
      if (fetalCategoryPending) alerts.push(fetalCategoryMessage);
      if (screen === 'P-22' && fields.prolapso_confirmado === false) {
        alerts.push('El regreso tras descartar el prolapso está pendiente de validación.');
      }
      if (
        prolapsePositiveWithoutBleeding &&
        fields.sangrado_tamizaje !== false &&
        !decision.alertas.some((alert) => alert.codigo === 'MSG-10')
      ) {
        alerts.push(messageText['MSG-10']);
      }
      return {
        errors:
          decision.estado === 'invalido'
            ? (decision.errores ?? []).map((error) => {
                const label = error.campo && formDefinitions.campos[error.campo]?.etiqueta;
                return label ? `${label}: ${error.mensaje}` : error.mensaje;
              })
            : [],
        alerts: [
          ...alerts,
          ...(decision.estado === 'pendiente' &&
          !bleedingPositiveWithoutThreshold &&
          !prolapsePositiveWithoutBleeding
            ? [decision.explicacion.motivo]
            : []),
        ],
        guidance: decision.conductas.map((conducta) => conducta.mensaje),
        eligible,
        nextScreen,
        complete:
          screen === 'P-04' ||
          screen === 'P-09' ||
          (screen === 'P-22' && fields.prolapso_confirmado === true) ||
          (screen === 'P-01' && eligible === false),
        derivedFields: {
          ...derivedFields,
          ...(anyEmergencyPositive
            ? {
                emergencia_abierta: true,
                fecha_inicio_emergencia: fields.fecha_inicio_emergencia ?? evaluatedAt,
              }
            : {}),
          ...(screen === 'P-06' && fields.sangrado_tamizaje === true && bleedingThresholdValidated
            ? { dilatacion_no_evaluada_por_sangrado: true }
            : {}),
        },
        provenance: { evaluatedAt, ruleIds: decision.reglasDisparadas },
      };
    },
  };
}
