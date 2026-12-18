import type { VisitResources } from '../application/ports';
import { INTAKE_FLOW } from '../domain/intake-flow';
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
interface EngineModule {
  readonly VERSION_EVALUADOR: string;
  crearMotor(configuracion: unknown): Engine;
}

// Evaluador incorporado a la app; las reglas que ejecuta llegan siempre de la BD (Reglas Clínicas).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const engineModule = require('./rules-engine/motor.js') as EngineModule;
/** Versión del evaluador que se compara con `evaluatorCompatibility` de los paquetes publicados. */
export const EVALUATOR_VERSION = engineModule.VERSION_EVALUADOR;
const allowedVisitScreens: readonly ScreenId[] = INTAKE_FLOW;

/** Ningún paquete de reglas descargado de la BD y verificado en este equipo. */
export const RULES_NOT_DOWNLOADED = 'AP_RULES_NOT_DOWNLOADED';

// Paquetes verificados (descargados o leídos de SQLite) por ruleSetId, y el vigente del equipo.
const registered = new Map<string, Engine>();
let activeRuleSetId: string | null = null;

/** Registra el motor de un paquete ya verificado. Idempotente: un ruleSetId no cambia de contenido. */
export function registerRulePackage(ruleSetId: string, payload: Record<string, unknown>): void {
  if (!registered.has(ruleSetId)) registered.set(ruleSetId, engineModule.crearMotor(payload));
}

/** Deja como vigente un paquete ya registrado: lo usan las visitas nuevas y las vistas generales. */
export function activateRulePackage(ruleSetId: string): void {
  if (!registered.has(ruleSetId)) throw new Error(RULES_NOT_DOWNLOADED);
  activeRuleSetId = ruleSetId;
}

export const isRulePackageRegistered = (ruleSetId: string): boolean => registered.has(ruleSetId);

/** Indica si el equipo ya tiene un paquete de reglas descargado de la BD y verificado. */
export const hasActiveRulePackage = (): boolean => activeRuleSetId !== null;

/** Solo pruebas: vuelve al estado inicial del registro. */
export function resetRegisteredRulePackages(): void {
  registered.clear();
  activeRuleSetId = null;
}

// Una visita usa el paquete con que empezó; si ese no está en el equipo, el vigente. Sin ninguno
// descargado no hay respaldo empaquetado: la captura se bloquea hasta descargarlo de la BD.
const engineFor = (ruleSetId?: string): Engine => {
  const engine =
    (ruleSetId !== undefined && registered.get(ruleSetId)) ||
    (activeRuleSetId !== null && registered.get(activeRuleSetId));
  if (!engine) throw new Error(RULES_NOT_DOWNLOADED);
  return engine;
};

/** Formularios con los que se captura una visita: los de su paquete de reglas fijado. */
export const formDefinitionsFor = (ruleSetId?: string): Engine['configuracion'] =>
  engineFor(ruleSetId).configuracion;

export function isFieldVisible(name: string, fields: Capture, ruleSetId?: string): boolean {
  const engine = engineFor(ruleSetId);
  const hiddenWhen = engine.configuracion.campos[name]?.ocultoSi;
  return !hiddenWhen || engine.evaluarCondicion(hiddenWhen, fields) !== true;
}

export function isFieldRequired(
  name: string,
  screen: ScreenId,
  fields: Capture,
  ruleSetId?: string,
): boolean {
  const engine = engineFor(ruleSetId);
  const field = engine.configuracion.campos[name];
  return Boolean(
    field &&
    (field.requerido ||
      field.requeridoEn?.includes(screen) ||
      (field.requeridoSi && engine.evaluarCondicion(field.requeridoSi, fields) === true)),
  );
}

/** Evaluador fijado a un paquete: las visitas se evalúan siempre con su ruleSetId original. */
export function createRulesAdapter(ruleSetId: string, now: () => string): VisitResources {
  const engine = engineFor(ruleSetId);
  const definitions = engine.configuracion;
  return {
    ruleSetId,
    evaluate(screen, fields) {
      const names = definitions.pantallas[screen].campos;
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
      // El ingreso de este bloque termina en P-05; las pantallas siguientes no se ofrecen aquí.
      const nextScreen = allowedVisitScreens.includes(destination as ScreenId)
        ? (destination as ScreenId)
        : screen;
      const derivedFields = Object.fromEntries(
        decision.resultados.map((result) => [result.campo, result.valor as Capture[string]]),
      );
      const alerts = decision.alertas.map((alert) => alert.mensaje);
      return {
        errors:
          decision.estado === 'invalido'
            ? (decision.errores ?? []).map((error) => {
                const label = error.campo && definitions.campos[error.campo]?.etiqueta;
                return label ? `${label}: ${error.mensaje}` : error.mensaje;
              })
            : [],
        alerts: [
          ...alerts,
          ...(decision.estado === 'pendiente' ? [decision.explicacion.motivo] : []),
        ],
        guidance: decision.conductas.map((conducta) => conducta.mensaje),
        eligible,
        nextScreen,
        complete: screen === 'P-05' || (screen === 'P-01' && eligible === false),
        derivedFields,
        provenance: { evaluatedAt, ruleIds: decision.reglasDisparadas },
      };
    },
  };
}
