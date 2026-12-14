/**
 * Clinical fact entity with revisions and its option catalogs.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { Capture } from './visit';

/**
 * Hechos clínicos con hora (HU-23 a HU-28). Cada hecho tiene identidad estable y revisiones:
 * una corrección agrega una revisión y conserva la original, como las tomas del partograma.
 */
export type ClinicalFactType =
  | 'amniotomia'
  | 'analgesia'
  | 'dinamica_adecuada'
  | 'inicio_expulsivo'
  | 'medida_expulsivo'
  | 'nacimiento'
  | 'decision_remision'
  | 'medida_reanimacion'
  | 'reevaluacion_reanimacion'
  | 'decision_fallo'
  | 'confirmacion_prolapso'
  | 'medida_prolapso'
  | 'uterotonico_alumbramiento'
  | 'hora_alumbramiento'
  | 'control_posparto'
  | 'evaluacion_anticoncepcion'
  | 'egreso'
  | 'intento_llamada';

export interface ClinicalFact {
  readonly id: string;
  readonly type: ClinicalFactType;
  readonly clinicalAt: string;
  readonly recordedAt: string;
  readonly revision: number;
  readonly value: Capture;
  /** HU-34: versión de parámetros aplicada al registrar el hecho. */
  readonly parametersVersion?: string;
}

export const ANALGESIA_OPTIONS = ['Ninguna', 'Epidural', 'Otra'] as const;
export const EXPULSIVE_MEASURES = [
  'Incentivar pujo',
  'Verificar dinámica uterina',
  'Vaciar vejiga',
] as const;
export const RESUSCITATION_MEASURES = [
  'Decúbito lateral',
  'Bolo 1000 cc cristaloides',
  'Suspender oxitocina',
  'O2',
  'Nitroglicerina 400 mcg',
  'Amnioinfusión',
  'Fenilefrina',
] as const;
export const PROLAPSE_MEASURES = [
  'Elevar la presentación',
  'Llenado vesical 500-700 mL',
  'Posición genupectoral',
  'Trendelenburg',
  'Decúbito lateral izquierdo',
  'Oxígeno',
  'Vía IV',
  'Signos vitales',
  'FCF verificada',
  'Terbutalina 0,25 mg SC',
] as const;

/** Última revisión de cada hecho, ordenada por hora clínica y luego por identidad. */
export function currentFacts(facts: readonly ClinicalFact[] | undefined): ClinicalFact[] {
  const latest = new Map<string, ClinicalFact>();
  for (const fact of facts ?? []) {
    const previous = latest.get(fact.id);
    if (!previous || previous.revision < fact.revision) latest.set(fact.id, fact);
  }
  return [...latest.values()].sort(
    (a, b) => Date.parse(a.clinicalAt) - Date.parse(b.clinicalAt) || a.id.localeCompare(b.id),
  );
}

/** Hecho vigente más reciente de un tipo, o null. */
export function latestFact(
  facts: readonly ClinicalFact[] | undefined,
  type: ClinicalFactType,
): ClinicalFact | null {
  return (
    currentFacts(facts)
      .filter((fact) => fact.type === type)
      .at(-1) ?? null
  );
}
