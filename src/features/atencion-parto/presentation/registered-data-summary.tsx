/**
 * Registered data of the visit grouped by step: key clinical highlights, expandable
 * sections with labelled values and units, and the remaining data in plain language.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */

import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState, type ComponentProps, type ReactElement } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { colors, designTokens } from '../../../core/theme';
import { INTAKE_FLOW } from '../domain/intake-flow';
import type { Capture } from '../domain/visit';
import { formDefinitionsFor, type FieldDefinition } from '../infrastructure/rules-adapter';
import { formatDateOnlyForDisplay, formatDateTimeForDisplay } from './date-only';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
type Value = Capture[string];

// Orden clínico de las etapas (Variables clínicas v3): el ingreso de este bloque, tamizaje (HU-06),
// evaluación ginecológica (HU-07), clasificación, emergencias, trabajo de parto, nacimiento,
// posparto y egreso. Las pantallas del motor que no estén en la lista van al final.
const CLINICAL_ORDER: readonly string[] = [
  ...INTAKE_FLOW,
  'P-06',
  'P-04',
  'P-07',
  'P-09',
  'P-22',
  'P-14',
  'P-15',
  'P-16',
  'P-17',
  'P-18',
  'P-19',
  'P-20',
  'P-21',
  'P-23',
  'P-24',
  'P-25',
];

const SECTION_ICON: Readonly<Record<string, IconName>> = {
  'P-01': 'clipboard-check-outline',
  'P-02': 'account-details-outline',
  'P-03': 'heart-pulse',
  'P-04': 'human-pregnant',
  'P-05': 'baby-face-outline',
  'P-06': 'alert-octagon-outline',
  'P-07': 'traffic-light',
  'P-09': 'water-alert',
  'P-14': 'check-decagram-outline',
  'P-15': 'timer-sand',
  'P-16': 'calculator-variant-outline',
  'P-17': 'needle',
  'P-18': 'chart-timeline-variant',
  'P-19': 'trending-up',
  'P-20': 'baby-carriage',
  'P-21': 'heart-flash',
  'P-22': 'alert-circle-outline',
  'P-23': 'mother-nurse',
  'P-24': 'pill',
  'P-25': 'exit-run',
};

// Datos que la app guarda en una etapa y el motor no declara en su formulario.
const STEP_EXTRA: Readonly<Record<string, string>> = {
  dilatacion_no_evaluada_por_sangrado: 'P-04',
  fecha_inicio_emergencia: 'P-06',
  velocidad_oxitocina_registrada: 'P-17',
  fecha_hora_nacimiento: 'P-20',
  hora_codigo_prolapso: 'P-22',
  uterotonico_alumbramiento: 'P-23',
  hora_alumbramiento: 'P-23',
  categoria_metodo: 'P-24',
  categoria_diu: 'P-24',
  tipo_resolucion: 'P-25',
  fecha_hora_cesarea: 'P-25',
  fecha_hora_remision: 'P-25',
  destino_motivo: 'P-25',
  educacion_entregada: 'P-25',
};

// Etiquetas de datos calculados o guardados por la app sin etiqueta en el motor.
const EXTRA_LABEL: Readonly<Record<string, string>> = {
  edad_anios: 'Edad',
  paridad: 'Paridad',
  tipo_paciente: 'Tipo de paciente',
  imc: 'IMC',
  elegibilidad: 'Elegibilidad',
  acceso_partograma: 'Acceso al partograma',
  desenlace: 'Desenlace',
  fase: 'Fase del trabajo de parto',
  clasificacion: 'Clasificación obstétrica',
  tamizaje: 'Resultado del tamizaje',
  fecha_valoracion_parto: 'Fecha de valoración del trabajo de parto',
  paciente_sigue_en_atencion: 'Continuidad confirmada',
  fecha_confirmacion_continuidad: 'Fecha de confirmación de la continuidad',
  dilatacion_no_evaluada_por_sangrado: 'Dilatación no evaluada por sangrado',
  fecha_inicio_emergencia: 'Inicio de la emergencia',
  velocidad_oxitocina_registrada: 'Velocidad de oxitocina registrada',
  fecha_hora_nacimiento: 'Fecha y hora del nacimiento',
  hora_codigo_prolapso: 'Hora de activación del código de prolapso',
  uterotonico_alumbramiento: 'Uterotónico en el alumbramiento',
  hora_alumbramiento: 'Hora del alumbramiento',
  categoria_metodo: 'Categoría del método',
  categoria_diu: 'Categoría del DIU',
  tipo_resolucion: 'Tipo de resolución',
  fecha_hora_cesarea: 'Fecha y hora de la cesárea',
  fecha_hora_remision: 'Fecha y hora de la remisión',
  destino_motivo: 'Destino o motivo',
  educacion_entregada: 'Educación entregada',
};

// Fechas con hora guardadas por la app fuera de los formularios del motor.
const EXTRA_DATETIME = new Set([
  'fecha_inicio_emergencia',
  'fecha_hora_nacimiento',
  'hora_codigo_prolapso',
  'hora_alumbramiento',
  'fecha_hora_cesarea',
  'fecha_hora_remision',
  'fecha_valoracion_parto',
  'fecha_confirmacion_continuidad',
]);

// Campos técnicos o de navegación que no aportan al profesional.
const HIDDEN = new Set([
  'eg_dias_total',
  'horas_inactividad',
  'fecha_evaluacion',
  'emergencia_abierta',
  'origen_prolapso',
  'origen_remision',
  'origen_egreso',
  'desenlace_preparado',
  'hecho_id',
  'hecho_tipo',
  'parametros_version',
  'cierre_pendiente',
  'fecha_pregunta_cierre',
  'visita_cerrada',
  'visita_activa',
  'evaluacion_ginecologica_guardada',
  'partograma',
  'confirmar_cierre',
]);

type SummaryDefinitions = {
  readonly fields: Readonly<Record<string, FieldDefinition>>;
  readonly screens: Readonly<
    Record<string, { readonly titulo: string; readonly campos: readonly string[] }>
  >;
  readonly sectionOrder: readonly string[];
};

const summaryCache = new WeakMap<object, SummaryDefinitions>();

/** Etiquetas y etapas del paquete de reglas vigente, descargado de la BD (no hay uno empaquetado). */
function summaryDefinitions(): SummaryDefinitions {
  const definitions = formDefinitionsFor();
  const cached = summaryCache.get(definitions);
  if (cached) return cached;
  const screens = definitions.pantallas as SummaryDefinitions['screens'];
  const model: SummaryDefinitions = {
    fields: definitions.campos as SummaryDefinitions['fields'],
    screens,
    // Etapas con datos de formulario (P-08 es la lista de visitas, no una etapa clínica).
    sectionOrder: [...new Set([...CLINICAL_ORDER, ...Object.keys(screens)])].filter(
      (screen) => screen !== 'P-08' && Boolean(screens[screen]),
    ),
  };
  summaryCache.set(definitions, model);
  return model;
}

/** Ubica un dato: su etapa, «Resultados y cierre» o no se muestra. */
export function classifyField(field: string): string | 'resultados' | 'oculto' {
  if (HIDDEN.has(field)) return 'oculto';
  if (STEP_EXTRA[field]) return STEP_EXTRA[field];
  const { sectionOrder, screens } = summaryDefinitions();
  const owner = sectionOrder.find((screen) => screens[screen]?.campos.includes(field));
  return owner ?? 'resultados';
}

/** Indica si el dato tiene una etiqueta legible (del motor o de la app). */
export const hasReadableLabel = (field: string): boolean =>
  Boolean(summaryDefinitions().fields[field]?.etiqueta ?? EXTRA_LABEL[field]);

const present = (value: Value | undefined): boolean =>
  value !== null && value !== undefined && value !== '';

const unitOf = (field: string): string => {
  const unit = summaryDefinitions().fields[field]?.unidad;
  return unit && unit !== 'semanas' && unit !== 'días' ? ` ${unit}` : '';
};

/** Formats a stored value for reading: dates, units, decimals and yes/no. */
export function displayValue(field: string, value: Value | undefined): string {
  if (!present(value)) return 'Sin dato';
  const definition = summaryDefinitions().fields[field];
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (definition?.tipo === 'fecha') return formatDateOnlyForDisplay(String(value)) ?? String(value);
  if (definition?.tipo === 'fechaHora' || EXTRA_DATETIME.has(field))
    return formatDateTimeForDisplay(String(value)) ?? String(value);
  if (field === 'velocidad_oxitocina_registrada' && typeof value === 'number')
    return `${String(value)} cc/h (${String(value / 6).replace('.', ',')} mUI/min)`;
  if (field === 'imc' && typeof value === 'number') return value.toFixed(1);
  if (typeof value === 'number' && definition?.tipo === 'decimal')
    return `${value.toFixed(definition.precision ?? 1)}${unitOf(field)}`;
  if (field === 'edad_anios') return `${String(value)} años`;
  return `${String(value)}${unitOf(field)}`;
}

const labelOf = (field: string): string =>
  summaryDefinitions().fields[field]?.etiqueta ??
  EXTRA_LABEL[field] ??
  field.charAt(0).toUpperCase() + field.slice(1).replaceAll('_', ' ');

type Tone = 'positive' | 'negative' | 'neutral';
interface Highlight {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly tone: Tone;
}

/** Key clinical data shown first, only when registered. */
export function highlightsOf(values: Capture): readonly Highlight[] {
  const items: Highlight[] = [];
  const add = (key: string, label: string, value: string, tone: Tone = 'neutral') =>
    items.push({ key, label, value, tone });
  if (present(values.eg_semanas))
    add(
      'eg',
      'Edad gestacional',
      `${String(values.eg_semanas)}+${String(values.eg_dias ?? 0)} sem`,
    );
  if (present(values.edad_anios)) add('edad', 'Edad', `${String(values.edad_anios)} años`);
  if (present(values.partos))
    add(
      'paridad',
      'Paridad',
      `G${String(values.gestaciones ?? '—')} P${String(values.partos)} C${String(values.cesareas ?? '—')} A${String(values.abortos ?? '—')}`,
    );
  if (present(values.tas) && present(values.tad))
    add('ta', 'Presión arterial', `${String(values.tas)}/${String(values.tad)} mmHg`);
  if (present(values.fcf)) add('fcf', 'FCF', `${String(values.fcf)} lpm`);
  if (present(values.dilatacion))
    add('dilatacion', 'Dilatación', `${String(values.dilatacion)} cm`);
  if (typeof values.elegibilidad === 'string')
    add(
      'elegibilidad',
      'Elegibilidad',
      values.elegibilidad,
      values.elegibilidad === 'Elegible' ? 'positive' : 'negative',
    );
  return items;
}

interface Section {
  readonly screen: string;
  readonly title: string;
  readonly icon: IconName;
  readonly expected: number;
  readonly rows: readonly { readonly field: string; readonly value: Value }[];
  readonly marked: readonly string[];
}

/** Groups registered values by the step where they are captured. */
export function sectionsOf(values: Capture): readonly Section[] {
  const placed = new Set<string>(HIDDEN);
  const sections: Section[] = [];
  // Las casillas de criterios se muestran como etiquetas marcadas, no como «No» repetidos.
  const isCheckbox = (field: string) =>
    summaryDefinitions().fields[field]?.tipo === 'booleano' && /^remision_/.test(field);
  const { sectionOrder, screens } = summaryDefinitions();
  for (const screen of sectionOrder) {
    const definition = screens[screen]!;
    const own = definition.campos.filter((field) => !placed.has(field));
    own.forEach((field) => placed.add(field));
    const extras = Object.keys(STEP_EXTRA).filter(
      (field) => STEP_EXTRA[field] === screen && !placed.has(field) && present(values[field]),
    );
    extras.forEach((field) => placed.add(field));
    const registered = [...own.filter((field) => present(values[field])), ...extras];
    if (!registered.length) continue;
    sections.push({
      screen,
      title: definition.titulo,
      icon: SECTION_ICON[screen] ?? 'file-document-outline',
      expected: own.filter((field) => !isCheckbox(field)).length + extras.length,
      rows: registered
        .filter((field) => !isCheckbox(field))
        .map((field) => ({ field, value: values[field] })),
      marked: registered
        .filter((field) => isCheckbox(field) && values[field] === true && !/_ninguno$/.test(field))
        .map(labelOf),
    });
  }
  const rest = Object.keys(values).filter((field) => !placed.has(field) && present(values[field]));
  if (rest.length)
    sections.push({
      screen: 'resultados',
      title: 'Resultados y cierre',
      icon: 'clipboard-pulse-outline',
      expected: rest.length,
      rows: rest.map((field) => ({ field, value: values[field] })),
      marked: [],
    });
  return sections;
}

const TONE_STYLE = {
  positive: { backgroundColor: colors.successBackground, color: colors.success },
  negative: { backgroundColor: colors.criticalBackground, color: colors.critical },
  neutral: { backgroundColor: colors.background, color: colors.primary },
} as const;

function SectionCard({ section }: { readonly section: Section }): ReactElement {
  const [open, setOpen] = useState(false);
  const count = section.rows.length;
  const summary =
    section.screen === 'resultados' ? `${count} datos` : `${count} de ${section.expected} datos`;
  return (
    <View style={styles.section}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${section.title}, ${summary}`}
        accessibilityHint={open ? 'Oculta los datos' : 'Muestra los datos'}
        testID={`ap-summary-section-${section.screen}`}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => [styles.sectionHeader, pressed && styles.pressed]}
      >
        <View style={styles.iconBadge}>
          <MaterialCommunityIcons name={section.icon} size={20} color={colors.primary} />
        </View>
        <View style={styles.sectionCopy}>
          <Text style={styles.sectionTitle}>{section.title}</Text>
          <Text style={styles.sectionCount}>{summary}</Text>
        </View>
        <MaterialCommunityIcons
          name={open ? 'chevron-up' : 'chevron-down'}
          size={24}
          color={colors.muted}
        />
      </Pressable>
      {open ? (
        <View style={styles.rows} testID={`ap-summary-rows-${section.screen}`}>
          {section.rows.map(({ field, value }, index) => (
            <View
              key={field}
              style={[styles.row, index > 0 && styles.rowDivider]}
              accessible
              accessibilityLabel={`${labelOf(field)}: ${displayValue(field, value)}`}
            >
              <Text style={styles.rowLabel}>{labelOf(field)}</Text>
              <Text
                style={[
                  styles.rowValue,
                  value === true && styles.valueYes,
                  value === false && styles.valueNo,
                ]}
              >
                {displayValue(field, value)}
              </Text>
            </View>
          ))}
          {section.marked.length ? (
            <View style={styles.markedBlock}>
              <Text style={styles.rowLabel}>Criterios marcados</Text>
              <View style={styles.chips}>
                {section.marked.map((label) => (
                  <Text key={label} style={styles.markedChip}>
                    {label}
                  </Text>
                ))}
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Registro clínico que vive fuera de los campos de la visita (partograma, hechos, protocolos). */
export interface RecordLine {
  readonly key: string;
  readonly title: string;
  readonly detail: string;
  readonly icon: IconName;
  /** Texto de la acción; se muestra solo si el resumen recibe `onRecordAction`. */
  readonly actionLabel?: string;
}

/** «Datos registrados» de la visita: resumen clave, registros clínicos y secciones por paso. */
export function RegisteredDataSummary({
  values,
  records = [],
  onRecordAction,
}: {
  readonly values: Capture;
  readonly records?: readonly RecordLine[];
  readonly onRecordAction?: (key: string) => void;
}): ReactElement | null {
  const sections = sectionsOf(values);
  if (!sections.length && !records.length) return null;
  const highlights = highlightsOf(values);
  const steps = sections.filter((section) => section.screen !== 'resultados').length;
  return (
    <View style={styles.card} testID="ap-registered-data">
      <View style={styles.header}>
        <MaterialCommunityIcons name="clipboard-text-outline" size={22} color={colors.primary} />
        <Text style={styles.title} accessibilityRole="header">
          Datos registrados
        </Text>
        <Text style={styles.stepsBadge}>
          {steps} {steps === 1 ? 'paso' : 'pasos'}
        </Text>
      </View>
      {highlights.length ? (
        <View style={styles.highlights} testID="ap-summary-highlights">
          {highlights.map((item) => (
            <View
              key={item.key}
              style={[styles.highlight, { backgroundColor: TONE_STYLE[item.tone].backgroundColor }]}
              accessible
              accessibilityLabel={`${item.label}: ${item.value}`}
            >
              <Text style={styles.highlightLabel}>{item.label}</Text>
              <Text style={[styles.highlightValue, { color: TONE_STYLE[item.tone].color }]}>
                {item.value}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {records.length ? (
        <View style={styles.records} testID="ap-summary-records">
          {records.map((record) => (
            <View key={record.key} style={styles.record} testID={`ap-summary-record-${record.key}`}>
              <View style={styles.iconBadge}>
                <MaterialCommunityIcons name={record.icon} size={20} color={colors.primary} />
              </View>
              <View
                style={styles.sectionCopy}
                accessible
                accessibilityLabel={`${record.title}: ${record.detail}`}
              >
                <Text style={styles.sectionTitle}>{record.title}</Text>
                <Text style={styles.sectionCount}>{record.detail}</Text>
              </View>
              {record.actionLabel && onRecordAction ? (
                <Pressable
                  accessibilityRole="button"
                  testID={`ap-summary-record-action-${record.key}`}
                  onPress={() => onRecordAction(record.key)}
                  style={({ pressed }) => [styles.recordAction, pressed && styles.pressed]}
                >
                  <Text style={styles.recordActionText}>{record.actionLabel}</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
      {sections.map((section) => (
        <SectionCard key={section.screen} section={section} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  records: { gap: designTokens.space.xs },
  record: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: designTokens.space.sm,
    padding: designTokens.space.sm,
    borderRadius: designTokens.radius.inner,
    backgroundColor: colors.selectedSurface,
  },
  recordAction: {
    minHeight: designTokens.control.minHeight,
    justifyContent: 'center',
    paddingHorizontal: designTokens.space.sm,
    borderRadius: designTokens.radius.button,
  },
  recordActionText: { color: colors.primary, fontFamily: designTokens.typography.bodyBold },
  card: {
    gap: designTokens.space.sm,
    padding: designTokens.space.md,
    borderRadius: designTokens.radius.card,
    backgroundColor: colors.surface,
    borderWidth: designTokens.border.thin,
    borderColor: colors.border,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: designTokens.space.xs },
  title: {
    flex: 1,
    color: colors.primary,
    fontSize: designTokens.typography.bodySize,
    fontFamily: designTokens.typography.bodyBold,
  },
  stepsBadge: {
    overflow: 'hidden',
    paddingHorizontal: designTokens.space.xs,
    paddingVertical: designTokens.space.xxs,
    borderRadius: designTokens.radius.inner,
    backgroundColor: colors.selectedSurface,
    color: colors.primary,
    fontSize: designTokens.typography.secondarySize,
    fontFamily: designTokens.typography.bodyBold,
  },
  highlights: { flexDirection: 'row', flexWrap: 'wrap', gap: designTokens.space.xs },
  highlight: {
    borderWidth: designTokens.border.thin,
    borderColor: colors.border,
    minWidth: '47%',
    flexGrow: 1,
    gap: designTokens.space.hairline,
    paddingHorizontal: designTokens.space.sm,
    paddingVertical: designTokens.space.xs,
    borderRadius: designTokens.radius.inner,
  },
  highlightLabel: { color: colors.muted, fontSize: designTokens.typography.secondarySize },
  highlightValue: {
    fontSize: designTokens.typography.bodySize,
    fontFamily: designTokens.typography.bodyBold,
  },
  section: {
    borderRadius: designTokens.radius.inner,
    borderWidth: designTokens.border.thin,
    borderColor: colors.border,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  sectionHeader: {
    minHeight: designTokens.control.minHeight + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: designTokens.space.sm,
    paddingHorizontal: designTokens.space.sm,
    paddingVertical: designTokens.space.xs,
  },
  pressed: { opacity: designTokens.opacity.pressed },
  iconBadge: {
    width: designTokens.control.iconBadge,
    height: designTokens.control.iconBadge,
    borderRadius: designTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.selectedSurface,
  },
  sectionCopy: { flex: 1, gap: designTokens.space.hairline },
  sectionTitle: {
    color: colors.text,
    fontSize: designTokens.typography.labelSize,
    fontFamily: designTokens.typography.bodyBold,
  },
  sectionCount: { color: colors.muted, fontSize: designTokens.typography.secondarySize },
  rows: {
    paddingHorizontal: designTokens.space.sm,
    paddingBottom: designTokens.space.sm,
    backgroundColor: colors.surface,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: designTokens.space.sm,
    paddingVertical: designTokens.space.xs,
  },
  rowDivider: { borderTopWidth: designTokens.border.thin, borderTopColor: colors.border },
  rowLabel: {
    flex: 1,
    color: colors.muted,
    fontSize: designTokens.typography.secondarySize,
    lineHeight: designTokens.typography.secondaryLine,
  },
  rowValue: {
    flexShrink: 1,
    maxWidth: '55%',
    textAlign: 'right',
    color: colors.text,
    fontSize: designTokens.typography.labelSize,
    fontFamily: designTokens.typography.bodyBold,
  },
  valueYes: { color: colors.primary },
  valueNo: { color: colors.muted, fontFamily: designTokens.typography.body },
  markedBlock: {
    gap: designTokens.space.xs,
    paddingTop: designTokens.space.xs,
    borderTopWidth: designTokens.border.thin,
    borderTopColor: colors.border,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: designTokens.space.xxs },
  markedChip: {
    overflow: 'hidden',
    paddingHorizontal: designTokens.space.xs,
    paddingVertical: designTokens.space.xxs,
    borderRadius: designTokens.radius.inner,
    backgroundColor: colors.warningBackground,
    color: colors.warning,
    fontSize: designTokens.typography.secondarySize,
    fontFamily: designTokens.typography.bodyBold,
  },
});
