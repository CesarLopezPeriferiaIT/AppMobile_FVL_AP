/**
 * Adapter between the clinical rules engine and the visit use cases.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { ClinicalParameters } from '../domain/clinical-parameters';
import { activeParameters } from './active-parameters';
import type { VisitResources } from '../application/ports';
import type { Capture, ScreenId } from '../domain/visit';
import { REFERRAL_FIELD_NAMES, referralCapture } from '../domain/referral-criteria';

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
    errores?: { campo?: string; codigo?: string; mensaje: string }[];
    alertas: { codigo?: string; nivel?: string; mensaje: string }[];
    conductas: { mensaje: string }[];
    resultados: { campo: string; valor: unknown }[];
    siguientePantalla: string | null;
    explicacion: { motivo: string };
  };
  evaluarCondicion(condition: unknown, data: Capture): boolean | null;
  estadoValidacion(key: string): 'aprobada' | 'pendiente';
}

interface BundledMotor extends Engine {
  readonly VERSION_EVALUADOR: string;
  crearMotor(configuracion: unknown): Engine;
}

// Metro watches only this existing motor directory outside the mobile project.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const bundled = require('../../../../../motor_reglas_ap/src/motor.js') as BundledMotor;
// Formularios del módulo sobre la configuración de cada paquete de reglas.
const withModuleForms = (configuration: Engine['configuracion']) => ({
  ...configuration,
  pantallas: {
    ...configuration.pantallas,
    'P-04': {
      ...configuration.pantallas['P-04'],
      campos: [...new Set([...configuration.pantallas['P-04'].campos, 'trabajo_parto_confirmado'])],
    },
  },
});
/** Formularios del paquete empaquetado; para una visita use `formDefinitionsFor(visit.ruleSetId)`. */
export const formDefinitions = withModuleForms(bundled.configuracion);
/** JSON del motor tal como viene en la app: versión de trabajo si aún no hay ninguna descargada. */
export const bundledRulePayload = bundled.configuracion as unknown as Record<string, unknown>;
/** Versión del evaluador que se compara con `evaluatorCompatibility` de los paquetes publicados. */
export const EVALUATOR_VERSION = bundled.VERSION_EVALUADOR;

// Paquetes verificados (descargados o leídos de SQLite) por ruleSetId. Un id sin paquete registrado
// corresponde a las visitas evaluadas con el JSON empaquetado, que sigue siendo el respaldo.
const registered = new Map<string, Engine>();
const formsByEngine = new WeakMap<Engine, typeof formDefinitions>([[bundled, formDefinitions]]);

/** Registra el motor de un paquete ya verificado. Idempotente: un ruleSetId no cambia de contenido. */
export function registerRulePackage(ruleSetId: string, payload: Record<string, unknown>): void {
  if (!registered.has(ruleSetId)) registered.set(ruleSetId, bundled.crearMotor(payload));
}

export const isRulePackageRegistered = (ruleSetId: string): boolean => registered.has(ruleSetId);

/** Solo pruebas: vuelve al estado inicial del registro. */
export function resetRegisteredRulePackages(): void {
  registered.clear();
}

const engineFor = (ruleSetId?: string): Engine =>
  (ruleSetId !== undefined && registered.get(ruleSetId)) || bundled;

/** Formularios con los que se captura una visita: los de su paquete de reglas fijado. */
export function formDefinitionsFor(ruleSetId?: string): typeof formDefinitions {
  const engine = engineFor(ruleSetId);
  let forms = formsByEngine.get(engine);
  if (!forms) {
    forms = withModuleForms(engine.configuracion);
    formsByEngine.set(engine, forms);
  }
  return forms;
}
const allowedVisitScreens: readonly ScreenId[] = [
  'P-01',
  'P-02',
  'P-03',
  'P-04',
  'P-05',
  'P-06',
  'P-07',
  'P-09',
  'P-22',
];
// V3 capture is manual. The bleeding route is scoped to a previously eligible AP intake.
function eligibleBleedingScope(fields: Capture): boolean {
  return (
    fields.elegibilidad === 'Elegible' &&
    typeof fields.eg_semanas === 'number' &&
    fields.eg_semanas >= 37 &&
    fields.embarazo_gemelar === false &&
    fields.cesarea_previa === false &&
    fields.presentacion === 'Cefálica'
  );
}
const messageText: Readonly<Record<string, string>> = {
  'MSG-10': 'Posible prolapso de cordón: se abre el protocolo. Confirme por tacto vaginal.',
  'MSG-11':
    'No realice tacto vaginal ni espéculo antes de ubicar la placenta por ecografía abdominal. En abruptio, el equipo tratante puede considerar el tacto.',
};

/** Estado publicado de una capacidad clínica; lo pendiente nunca dispara conducta (NFR-2328-06). */
export function validationStatus(key: string, ruleSetId?: string): 'aprobada' | 'pendiente' {
  return engineFor(ruleSetId).estadoValidacion(key);
}

export function isFieldVisible(name: string, fields: Capture, ruleSetId?: string): boolean {
  const engine = engineFor(ruleSetId);
  const hiddenWhen = formDefinitionsFor(ruleSetId).campos[name]?.ocultoSi;
  return !hiddenWhen || engine.evaluarCondicion(hiddenWhen, fields) !== true;
}

export function isFieldRequired(
  name: string,
  screen: ScreenId,
  fields: Capture,
  ruleSetId?: string,
): boolean {
  const engine = engineFor(ruleSetId);
  if (screen === 'P-04' && name === 'trabajo_parto_confirmado') return true;
  const field = formDefinitionsFor(ruleSetId).campos[name];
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

/** Código y nivel de cada alerta del motor; sin código propio, el de la regla con un ordinal. */
export function alertRecordsOf(
  alerts: readonly { readonly codigo?: string | null; readonly nivel?: string | null }[],
  ruleIds: readonly string[],
): { code: string; level: string }[] {
  const rule = ruleIds[0] ?? 'AP';
  const seen = new Set<string>();
  return alerts.flatMap((alert, index) => {
    const code =
      typeof alert.codigo === 'string' && alert.codigo ? alert.codigo : `${rule}-A${index + 1}`;
    if (seen.has(code)) return [];
    seen.add(code);
    return [
      { code, level: typeof alert.nivel === 'string' && alert.nivel ? alert.nivel : 'informativa' },
    ];
  });
}

/** Evaluador fijado a un paquete: las visitas se evalúan siempre con su ruleSetId original. */
export function createRulesAdapter(
  ruleSetId: string,
  now: () => string,
  parameters?: { readonly parsed: ClinicalParameters; readonly source: Record<string, unknown> },
): VisitResources {
  const engine = engineFor(ruleSetId);
  const definitions = formDefinitionsFor(ruleSetId);
  return {
    ruleSetId,
    ...(parameters ? { parameters: parameters.parsed, parametersSource: parameters.source } : {}),
    evaluate(screen, fields) {
      if (
        screen === 'P-07' &&
        (REFERRAL_FIELD_NAMES.some((key) => Object.hasOwn(fields, key)) ||
          typeof fields.criterio_remision !== 'boolean')
      ) {
        const referral = referralCapture(fields);
        if (referral.errors.length)
          return {
            errors: referral.errors,
            alerts: [],
            guidance: [],
            eligible: null,
            nextScreen: screen,
            complete: false,
            derivedFields: { clasificacion: null },
          };
        fields = referral.fields;
      }
      const names = engine.configuracion.pantallas[screen].campos;
      const input = Object.fromEntries(
        Object.entries(fields).filter(([key]) => names.includes(key)),
      );
      const previous = Object.fromEntries(
        Object.entries(fields).filter(([key]) => !names.includes(key)),
      );
      const evaluatedAt = now();
      const bleedingThresholdValidated = eligibleBleedingScope(fields);
      const bleedingGatePending =
        screen === 'P-06' &&
        fields.sangrado_tamizaje === true &&
        !bleedingThresholdValidated &&
        fields.prolapso_tamizaje !== true;
      const prolapsePositiveWithoutBleeding =
        screen === 'P-06' && fields.prolapso_tamizaje === true && fields.sangrado_tamizaje !== true;
      const hasAnyPositive =
        screen === 'P-06' &&
        (fields.sangrado_tamizaje === true || fields.prolapso_tamizaje === true);
      const fieldsNotRequired = [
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
      const errors = [...(decision.errores ?? [])];
      if (
        screen === 'P-04' &&
        Object.hasOwn(fields, 'trabajo_parto_confirmado') &&
        typeof fields.trabajo_parto_confirmado !== 'boolean'
      ) {
        errors.push({
          campo: 'trabajo_parto_confirmado',
          mensaje: 'Complete este campo para continuar.',
        });
      }
      const eligibility =
        decision.resultados.find((result) => result.campo === 'elegibilidad')?.valor ??
        fields.elegibilidad;
      const classification = decision.resultados.find(
        (result) => result.campo === 'clasificacion',
      )?.valor;
      const eligible =
        eligibility === 'Elegible' ? true : eligibility === 'No elegible' ? false : null;
      const destination = decision.siguientePantalla;
      const bothEmergenciesNegative =
        screen === 'P-06' &&
        fields.sangrado_tamizaje === false &&
        fields.prolapso_tamizaje === false;
      const bleedingPositiveWithoutThreshold = bleedingGatePending;
      const emergencyActivated =
        screen === 'P-06' &&
        (fields.prolapso_tamizaje === true ||
          (fields.sangrado_tamizaje === true && bleedingThresholdValidated));
      const nextScreen = bleedingPositiveWithoutThreshold
        ? 'P-06'
        : bothEmergenciesNegative
          ? 'P-04'
          : screen === 'P-22' && fields.prolapso_confirmado === false
            ? 'P-06'
            : screen === 'P-04'
              ? 'P-07'
              : prolapsePositiveWithoutBleeding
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

      if (
        prolapsePositiveWithoutBleeding &&
        fields.sangrado_tamizaje !== false &&
        !decision.alertas.some((alert) => alert.codigo === 'MSG-10')
      ) {
        alerts.push(messageText['MSG-10']);
      }
      return {
        errors: errors.map((error) => {
          const label = error.campo && definitions.campos[error.campo]?.etiqueta;
          return label ? `${label}: ${error.mensaje}` : error.mensaje;
        }),
        alerts: [
          ...alerts,
          ...(decision.estado === 'pendiente' &&
          !bleedingPositiveWithoutThreshold &&
          !prolapsePositiveWithoutBleeding
            ? [decision.explicacion.motivo]
            : []),
        ],
        guidance: decision.conductas.map((conducta) => conducta.mensaje),
        alertRecords: alertRecordsOf(decision.alertas, decision.reglasDisparadas),
        eligible,
        nextScreen,
        complete:
          screen === 'P-09' ||
          (screen === 'P-07' && typeof classification === 'string') ||
          (screen === 'P-22' && fields.prolapso_confirmado === true) ||
          (screen === 'P-01' && eligible === false),
        derivedFields: {
          ...derivedFields,
          ...(screen === 'P-07'
            ? { clasificacion: typeof classification === 'string' ? classification : null }
            : {}),
          ...(emergencyActivated
            ? {
                emergencia_abierta: true,
                fecha_inicio_emergencia: fields.fecha_inicio_emergencia ?? evaluatedAt,
              }
            : {}),
          ...(screen === 'P-06' && fields.sangrado_tamizaje === true && bleedingThresholdValidated
            ? { dilatacion_no_evaluada_por_sangrado: true }
            : {}),
        },
        // HU-34: cada decisión guarda la versión del motor y de los parámetros activos.
        provenance: {
          evaluatedAt,
          ruleIds: decision.reglasDisparadas,
          engineVersion: engine.configuracion.version,
          parametersVersion: activeParameters().version,
        },
      };
    },
  };
}
