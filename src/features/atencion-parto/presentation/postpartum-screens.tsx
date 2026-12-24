/**
 * Postpartum screens: placenta, contraception, discharge and sponsor hospital call.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Button } from '../../../shared/components/app-button';
import { LabeledTextInput } from '../../../shared/components/labeled-text-input';
import { colors, designTokens } from '../../../core/theme';
import type { IntrapartumAction } from '../application/intrapartum';
import type { VisitClosure } from '../application/visit-lifecycle';
import { currentFacts } from '../domain/clinical-fact';
import type { ClinicalParameters } from '../domain/clinical-parameters';
import {
  CHOSEN_METHODS,
  METHOD_LABEL,
  MSG_31,
  chosenCategory,
  contraceptionCategories,
  msg32,
  type HormonalCell,
} from '../domain/contraception';
import { EDUCATION_OPTIONS, OUTCOMES, msg33, suggestedControls } from '../domain/discharge';
import { birthRecorded } from '../domain/expulsive';
import type { PadrinoDirectory } from '../domain/offline-module';
import { currentEntries } from '../domain/partogram';
import {
  LACTATION_OPTIONS,
  MSG_05,
  MSG_30,
  TONE_OPTIONS,
  UTEROTONIC_OPTIONS,
  placentaRecorded,
  postpartumSchedule,
  softToneAlert,
} from '../domain/postpartum';
import { PROTOCOL_LABEL, elapsedMinutes } from '../domain/protocol';
import { isVisitLocked, type Capture, type Visit } from '../domain/visit';
import { validationStatus } from '../infrastructure/rules-adapter';
import { ClinicalCheckbox, ClinicalCheckboxGroup } from './clinical-checkbox';
import { parseClinicalNumber } from './clinical-number';
import { DateOnlyField } from './date-only-field';
import { formatDateOnlyForDisplay, formatDateTimeForDisplay } from './date-only';
import { PENDING_LABEL } from './intrapartum-screens';

/** Pantallas de HU-29 a HU-33: P-23, P-24, P-25 ampliada y P-26. */
type Run = (action: IntrapartumAction) => Promise<boolean>;
type Props = {
  readonly visit: Visit;
  readonly busy: boolean;
  readonly now: string;
  readonly run: Run;
  readonly params: ClinicalParameters;
};

const MSG_01 = 'Complete este campo para continuar.';
const time = (value: string) => formatDateTimeForDisplay(value) ?? value;

/** Mensajes de los códigos de HU-29 a HU-33; null si el código no es de estas historias. */
export function postpartumErrorMessage(code: string): string | null {
  switch (code) {
    case 'UTEROTONIC_REQUIRED':
    case 'TONE_REQUIRED':
    case 'SEPSIS_REQUIRED':
    case 'DISCHARGE_OUTCOME':
    case 'DISCHARGE_DESTINATION':
    case 'TRANSFER_TIME_REQUIRED':
      return MSG_01;
    case 'BLOOD_PRESSURE_INVALID':
      return MSG_05;
    case 'INVALID_PLACENTA_TIME':
      return 'La hora no puede ser futura ni anterior al nacimiento.';
    case 'PAIN_OUT_OF_RANGE':
      return 'El dolor se registra de 0 a 10.';
    case 'DISCHARGE_DESTINATION_TOO_LONG':
      return 'El destino y motivo admite máximo 200 caracteres.';
    case 'CALL_ATTEMPT_INVALID':
      return 'Indique el motivo de la llamada.';
    default:
      return null;
  }
}

function Version({ params }: { readonly params: ClinicalParameters }) {
  return (
    <Text style={styles.small} testID="ap-parameters-version">
      Parámetros clínicos {params.version}
    </Text>
  );
}

function Pending({ children }: { readonly children: string }) {
  return (
    <Text style={styles.pending} testID="ap-pending-validation">
      {PENDING_LABEL} · {children}
    </Text>
  );
}

function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
  testID,
}: {
  readonly label: string;
  readonly options: readonly T[];
  readonly value: T | null;
  readonly onChange: (value: T) => void;
  readonly disabled: boolean;
  readonly testID: string;
}) {
  return (
    <ClinicalCheckboxGroup label={label}>
      {options.map((option) => (
        <ClinicalCheckbox
          key={option}
          label={option}
          checked={value === option}
          disabled={disabled}
          testID={`${testID}-${option}`}
          onPress={() => onChange(option)}
        />
      ))}
    </ClinicalCheckboxGroup>
  );
}

const YES_NO = ['Sí', 'No'] as const;
const yesNo = (value: boolean | null) => (value === null ? null : value ? 'Sí' : 'No');

/** P-23 · Alumbramiento y posparto inmediato (HU-29, HU-30). */
export function PlacentaScreen({ visit, busy, now, run, params }: Props) {
  const birthAt = birthRecorded(visit.clinicalFacts);
  const placenta = placentaRecorded(visit.clinicalFacts);
  const [uterotonic, setUterotonic] = useState<string | null>(null);
  const [placentaAt, setPlacentaAt] = useState<string | null>(null);
  const [control, setControl] = useState<Record<string, string | boolean | null>>({});
  const [controlAt, setControlAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!birthAt) return null;
  const schedule = postpartumSchedule(birthAt, visit.clinicalFacts, now, params);
  const controls = currentFacts(visit.clinicalFacts).filter((f) => f.type === 'control_posparto');
  const alert = softToneAlert(control) || softToneAlert(controls.at(-1)?.value ?? {});

  async function savePlacenta() {
    if (!uterotonic) return setError(MSG_01);
    setError(null);
    await run({ kind: 'placenta', uterotonic, at: placentaAt });
  }

  async function saveControl() {
    const numbers: Record<string, number | null> = {};
    for (const key of ['tas', 'tad', 'dolor'] as const) {
      const parsed = parseClinicalNumber(control[key] as string | null, { tipo: 'entero' });
      if ('error' in parsed && parsed.error) return setError(parsed.error);
      numbers[key] = 'value' in parsed ? (parsed.value ?? null) : null;
    }
    if (control.tono !== 'Contraído' && control.tono !== 'Blando') return setError(MSG_01);
    setError(null);
    const value: Capture = {
      tono: control.tono,
      ...numbers,
      sangrado_aumentado: control.sangrado_aumentado === true,
      lactancia: (control.lactancia as string | null) ?? null,
    };
    if (await run({ kind: 'postpartum-control', at: controlAt ?? now, value })) {
      setControl({});
      setControlAt(null);
    }
  }

  return (
    <View style={styles.card} testID="ap-placenta-screen">
      <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">
        Alumbramiento y posparto inmediato
      </Text>
      <Text>Nacimiento: {time(birthAt)} · Fase: Posparto</Text>
      <Text>Protocolo: manejo activo del alumbramiento.</Text>
      {placenta.uterotonic ? (
        <Text testID="ap-placenta-recorded">
          Uterotónico: {placenta.uterotonic} · Alumbramiento:{' '}
          {placenta.at ? time(placenta.at) : 'hora sin registrar'}
        </Text>
      ) : (
        <>
          <Choice
            label="Uterotónico administrado"
            options={UTEROTONIC_OPTIONS}
            value={uterotonic as (typeof UTEROTONIC_OPTIONS)[number] | null}
            onChange={setUterotonic}
            disabled={busy}
            testID="ap-uterotonic"
          />
          <DateOnlyField
            label="Hora del alumbramiento (opcional)"
            includeTime
            value={placentaAt}
            disabled={busy}
            testID="ap-placenta-time"
            onChange={setPlacentaAt}
          />
          <Button
            mode="contained"
            disabled={busy}
            testID="ap-save-placenta"
            onPress={() => void savePlacenta()}
          >
            Guardar alumbramiento
          </Button>
        </>
      )}
      {placenta.uterotonic ? (
        <>
          <Text variant="titleSmall" style={styles.subtitle}>
            Controles posparto
          </Text>
          <Text testID="ap-postpartum-next">
            {schedule.completed || !schedule.nextAt
              ? 'Vigilancia inmediata completada'
              : `Próximo control: ${time(schedule.nextAt)}`}{' '}
            · Controles registrados: {schedule.controls} · Cada {params.postpartum.intervalMinutes}{' '}
            min hasta {time(schedule.windowEndsAt)}
          </Text>
          {controls.map((fact) => (
            <Text key={`${fact.id}-${fact.revision}`} style={styles.small}>
              {time(fact.clinicalAt)} · Tono {String(fact.value.tono)}
              {typeof fact.value.tas === 'number'
                ? ` · TA ${fact.value.tas}/${String(fact.value.tad ?? '—')}`
                : ''}
              {typeof fact.value.dolor === 'number' ? ` · Dolor ${fact.value.dolor}` : ''}
              {fact.value.sangrado_aumentado === true ? ' · Sangrado aumentado' : ''}
            </Text>
          ))}
          <DateOnlyField
            label="Hora del control"
            includeTime
            value={controlAt ?? now}
            disabled={busy}
            testID="ap-control-time"
            onChange={setControlAt}
          />
          <Choice
            label="Tono uterino"
            options={TONE_OPTIONS}
            value={(control.tono as (typeof TONE_OPTIONS)[number]) ?? null}
            onChange={(tono) => setControl({ ...control, tono })}
            disabled={busy}
            testID="ap-control-tone"
          />
          {(
            [
              ['tas', 'TAS (mmHg)'],
              ['tad', 'TAD (mmHg)'],
              ['dolor', 'Dolor (0 a 10)'],
            ] as const
          ).map(([key, label]) => (
            <LabeledTextInput
              key={key}
              label={label}
              keyboardType="number-pad"
              value={String(control[key] ?? '')}
              disabled={busy}
              testID={`ap-control-${key}`}
              onChangeText={(value) => setControl({ ...control, [key]: value })}
            />
          ))}
          <ClinicalCheckbox
            label="Sangrado aumentado"
            checked={control.sangrado_aumentado === true}
            disabled={busy}
            testID="ap-control-bleeding"
            onPress={() =>
              setControl({ ...control, sangrado_aumentado: control.sangrado_aumentado !== true })
            }
          />
          <Choice
            label="Lactancia"
            options={LACTATION_OPTIONS}
            value={(control.lactancia as (typeof LACTATION_OPTIONS)[number]) ?? null}
            onChange={(lactancia) => setControl({ ...control, lactancia })}
            disabled={busy}
            testID="ap-control-lactation"
          />
          {alert ? (
            <View testID="ap-msg-30">
              <Text style={styles.alert}>{MSG_30}</Text>
              {validationStatus('hemorragia_posparto_aviso') === 'pendiente' ? (
                <Pending>aviso de hemorragia posparto (V-29, V-30)</Pending>
              ) : null}
            </View>
          ) : null}
          <Button
            mode="contained"
            disabled={busy}
            testID="ap-save-control"
            onPress={() => void saveControl()}
          >
            Guardar control
          </Button>
        </>
      ) : null}
      {error ? (
        <Text style={styles.alert} accessibilityRole="alert" testID="ap-postpartum-error">
          {error}
        </Text>
      ) : null}
      <View style={styles.row}>
        <Button
          mode="outlined"
          disabled={busy || !placenta.uterotonic}
          testID="ap-open-contraception"
          onPress={() => void run({ kind: 'open-contraception' })}
        >
          Anticoncepción
        </Button>
        <Button
          mode="outlined"
          disabled={busy || !placenta.uterotonic}
          testID="ap-open-discharge"
          onPress={() => void run({ kind: 'open-discharge' })}
        >
          Egreso
        </Button>
      </View>
      <Version params={params} />
    </View>
  );
}

const CATEGORY_TEXT: Readonly<Record<number, string>> = {
  1: 'Categoría 1 · Sin restricción',
  2: 'Categoría 2 · Beneficios superan riesgos',
  3: 'Categoría 3 · Riesgos superan beneficios',
  4: 'Categoría 4 · Contraindicado',
};
const CATEGORY_COLOR: Readonly<Record<number, string>> = {
  1: colors.success,
  2: colors.info,
  3: colors.warning,
  4: colors.critical,
};

function Category({ cell, testID }: { readonly cell: HormonalCell; readonly testID: string }) {
  if (typeof cell === 'number')
    return (
      <Text style={[styles.category, { color: CATEGORY_COLOR[cell] }]} testID={testID}>
        {CATEGORY_TEXT[cell]}
      </Text>
    );
  return (
    <Text style={styles.pending} testID={testID}>
      {cell === 'necesita-tev' ? 'Indique si hay TEV' : PENDING_LABEL}
    </Text>
  );
}

/** P-24 · Anticoncepción postevento (HU-31). */
export function ContraceptionScreen({ visit, busy, now, run, params }: Props) {
  const birthAt = birthRecorded(visit.clinicalFacts);
  const placenta = placentaRecorded(visit.clinicalFacts);
  const [sepsis, setSepsis] = useState<boolean | null>(null);
  const [lactancia, setLactancia] = useState<string | null>(null);
  const [tev, setTev] = useState<boolean | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  if (!birthAt) return null;
  const result = contraceptionCategories(
    { sepsis, lactancia, tev, birthAt, placentaAt: placenta.at },
    now,
    params,
  );
  const category = chosen ? chosenCategory(result, chosen) : null;
  const saved = currentFacts(visit.clinicalFacts)
    .filter((f) => f.type === 'evaluacion_anticoncepcion')
    .at(-1);
  const hormonal = result.kind === 'table' ? result.hormonal : null;

  return (
    <View style={styles.card} testID="ap-contraception-screen">
      <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">
        Anticoncepción postevento
      </Text>
      <Text testID="ap-contraception-times">
        Desde el alumbramiento:{' '}
        {placenta.at ? `${elapsedMinutes(placenta.at, now)} min` : 'hora sin registrar'} · Desde el
        nacimiento: {Math.floor((Date.parse(now) - Date.parse(birthAt)) / 86_400_000)} días
      </Text>
      <Choice
        label="¿Sepsis puerperal?"
        options={YES_NO}
        value={yesNo(sepsis)}
        onChange={(value) => setSepsis(value === 'Sí')}
        disabled={busy}
        testID="ap-sepsis"
      />
      {sepsis === false ? (
        <>
          <Choice
            label="Lactancia"
            options={['Con lactancia', 'Sin lactancia'] as const}
            value={lactancia as 'Con lactancia' | 'Sin lactancia' | null}
            onChange={setLactancia}
            disabled={busy}
            testID="ap-lactation"
          />
          <Choice
            label="¿Antecedente o riesgo de TEV?"
            options={YES_NO}
            value={yesNo(tev)}
            onChange={(value) => setTev(value === 'Sí')}
            disabled={busy}
            testID="ap-tev"
          />
        </>
      ) : null}
      {result.kind === 'sepsis' ? (
        <Text style={styles.alert} testID="ap-msg-31">
          {MSG_31}
        </Text>
      ) : null}
      {result.kind !== 'needs-sepsis' ? (
        <View style={styles.group} testID="ap-contraception-table">
          <Text>{METHOD_LABEL.diu}</Text>
          <Category cell={result.iud} testID="ap-category-diu" />
          {result.kind === 'table' && !placenta.at ? (
            <Text style={styles.small}>Sin hora del alumbramiento no se calcula el DIU.</Text>
          ) : null}
          {hormonal === 'necesita-lactancia' ? (
            <Text style={styles.small}>Indique la lactancia para los demás métodos.</Text>
          ) : hormonal ? (
            Object.entries(hormonal).map(([method, cell]) => (
              <View key={method}>
                <Text>{METHOD_LABEL[method as keyof typeof METHOD_LABEL]}</Text>
                <Category cell={cell} testID={`ap-category-${method}`} />
              </View>
            ))
          ) : null}
        </View>
      ) : null}
      <Choice
        label="Método elegido (opcional)"
        options={CHOSEN_METHODS}
        value={chosen as (typeof CHOSEN_METHODS)[number] | null}
        onChange={setChosen}
        disabled={busy}
        testID="ap-method"
      />
      {category !== null && category >= 3 ? (
        <Text style={styles.alert} accessibilityRole="alert" testID="ap-msg-32">
          {msg32(category)}
        </Text>
      ) : null}
      {saved ? (
        <Text style={styles.small} testID="ap-contraception-saved">
          Evaluación guardada {time(saved.clinicalAt)}
          {saved.value.metodo_elegido ? ` · ${String(saved.value.metodo_elegido)}` : ''}
        </Text>
      ) : null}
      <View style={styles.row}>
        <Button
          mode="contained"
          disabled={busy}
          testID="ap-save-contraception"
          onPress={() => void run({ kind: 'contraception', sepsis, lactancia, tev, chosen })}
        >
          Guardar evaluación
        </Button>
        <Button
          mode="outlined"
          disabled={busy}
          testID="ap-open-discharge"
          onPress={() => void run({ kind: 'open-discharge' })}
        >
          Egreso
        </Button>
        <Button
          disabled={busy}
          testID="ap-back-to-postpartum"
          onPress={() => void run({ kind: 'back-to-postpartum' })}
        >
          Atrás
        </Button>
      </View>
      <Version params={params} />
    </View>
  );
}

/** P-25 · Egreso ampliado (HU-32): desenlace, destino, educación, controles y resumen. */
export function DischargeScreen({
  visit,
  busy,
  now,
  params,
  close,
  back,
}: Omit<Props, 'run'> & {
  readonly close: (closure: VisitClosure) => Promise<void>;
  readonly back: () => void;
}) {
  const preset = visit.fields.desenlace_preparado;
  // Sin desenlace preparado, P-25 solo se alcanza por una ruta de remisión.
  const [outcome, setOutcome] = useState<string | null>(
    typeof preset === 'string' && OUTCOMES.includes(preset as never)
      ? preset
      : visit.fields.origen_egreso
        ? null
        : 'Remisión',
  );
  const [destination, setDestination] = useState('');
  const [transferAt, setTransferAt] = useState<string | null>(
    typeof visit.fields.hora_salida_traslado === 'string'
      ? visit.fields.hora_salida_traslado
      : null,
  );
  const [education, setEducation] = useState<readonly string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const birthAt =
    birthRecorded(visit.clinicalFacts) ??
    (visit.fields.fecha_hora_nacimiento as string | undefined) ??
    null;
  const controls =
    birthAt && outcome === 'Parto y puerperio inmediato'
      ? suggestedControls(birthAt, params)
      : null;
  const referral = outcome === 'Remisión';
  const takes = visit.partogram ? currentEntries(visit.partogram).length : 0;
  const protocols = visit.protocols ?? [];

  function requestClose() {
    if (!outcome || (referral && (!destination.trim() || !transferAt))) return setError(MSG_01);
    if (referral && destination.trim().length > 200)
      return setError(postpartumErrorMessage('DISCHARGE_DESTINATION_TOO_LONG'));
    setError(null);
    setConfirming(true);
  }

  return (
    <View style={styles.card} testID="ap-transfer-preparation-screen">
      <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">
        {referral ? 'Preparación de remisión' : 'Egreso'}
      </Text>
      <Choice
        label="Desenlace"
        options={OUTCOMES}
        value={outcome as (typeof OUTCOMES)[number] | null}
        onChange={setOutcome}
        disabled={busy || confirming}
        testID="ap-outcome"
      />
      {referral ? (
        <>
          <LabeledTextInput
            label="Destino y motivo de la remisión"
            value={destination}
            maxLength={200}
            disabled={busy || confirming}
            testID="ap-destination"
            onChangeText={setDestination}
          />
          <DateOnlyField
            label="Fecha y hora de salida del traslado"
            includeTime
            value={transferAt}
            disabled={busy || confirming}
            testID="ap-transfer-time"
            pickerTitle="Seleccione fecha y hora del traslado"
            onChange={setTransferAt}
          />
        </>
      ) : null}
      <ClinicalCheckboxGroup label="Educación entregada">
        {EDUCATION_OPTIONS.map((option) => (
          <ClinicalCheckbox
            key={option}
            label={option}
            checked={education.includes(option)}
            disabled={busy || confirming}
            testID={`ap-education-${option}`}
            onPress={() =>
              setEducation(
                education.includes(option)
                  ? education.filter((item) => item !== option)
                  : [...education, option],
              )
            }
          />
        ))}
      </ClinicalCheckboxGroup>
      {controls ? (
        <Text testID="ap-suggested-controls">
          Controles sugeridos: primer control entre {formatDateOnlyForDisplay(controls.firstFrom)} y{' '}
          {formatDateOnlyForDisplay(controls.firstTo)}; segundo control el{' '}
          {formatDateOnlyForDisplay(controls.second)}.
        </Text>
      ) : null}
      <View style={styles.group} testID="ap-discharge-summary">
        <Text variant="titleSmall" style={styles.subtitle}>
          Resumen
        </Text>
        <Text style={styles.small}>Avisos registrados: {visit.alerts?.length ?? 0}</Text>
        <Text style={styles.small}>
          Protocolos:{' '}
          {protocols.length
            ? protocols
                .map((p) => `${PROTOCOL_LABEL[p.type]} (${p.endedAt ? 'terminado' : 'activo'})`)
                .join(', ')
            : 'ninguno'}
        </Text>
        <Text style={styles.small}>Partograma: {takes} tomas</Text>
        <Text style={styles.small}>Desenlace: {outcome ?? 'sin seleccionar'}</Text>
        <Text style={styles.small}>Hora actual: {time(now)}</Text>
      </View>
      <Version params={params} />
      {error ? (
        <Text style={styles.alert} accessibilityRole="alert" testID="ap-discharge-error">
          {error}
        </Text>
      ) : null}
      {confirming && outcome ? (
        <View style={styles.group} accessibilityRole="alert" testID="ap-msg-33">
          <Text style={styles.bold}>{msg33(outcome)}</Text>
          <View style={styles.row}>
            <Button
              mode="contained"
              disabled={busy}
              testID="ap-confirm-close"
              onPress={() =>
                void close({
                  kind: 'discharge',
                  outcome,
                  at: referral ? transferAt : null,
                  destination: referral ? destination.trim() : null,
                  education,
                }).finally(() => setConfirming(false))
              }
            >
              Confirmar cierre
            </Button>
            <Button disabled={busy} testID="ap-cancel-close" onPress={() => setConfirming(false)}>
              Cancelar
            </Button>
          </View>
        </View>
      ) : (
        <Button
          mode="contained"
          disabled={busy}
          testID="ap-confirm-transfer"
          onPress={requestClose}
        >
          Cerrar visita
        </Button>
      )}
      <Button testID="ap-return-to-hemorrhage-protocol" disabled={busy} onPress={back}>
        Atrás
      </Button>
    </View>
  );
}

/** Motivo precargado por ruta (CA-HU-33-01, propuesto en V-34). */
export function padrinoReason(visit: Visit | null): string {
  if (!visit) return 'Consulta al Hospital Padrino';
  const active = (visit.protocols ?? []).filter((p) => p.endedAt === null);
  if (active.some((p) => p.type === 'prolapso')) return 'Prolapso de cordón';
  if (active.some((p) => p.type === 'reanimacion_fetal')) return 'Monitoría fetal categoría II–III';
  if (visit.screen === 'P-25' || visit.fields.desenlace_preparado === 'Remisión') return 'Remisión';
  if (visit.screen === 'P-23' || visit.screen === 'P-24') return 'Posparto inmediato';
  if (visit.screen === 'P-20') return 'Expulsivo';
  if (visit.screen === 'P-18') return 'Trabajo de parto';
  return 'Consulta al Hospital Padrino';
}

/** P-26 · Contacto con Hospital Padrino (HU-33). El intento no acredita contacto efectivo. */
export function PadrinoPanel({
  visit,
  loadDirectory,
  record,
  onClose,
  openDialer = (url) => Linking.openURL(url),
}: {
  readonly visit: Visit | null;
  readonly loadDirectory: () => Promise<PadrinoDirectory | null>;
  readonly record?: (reason: string, number: string) => Promise<boolean>;
  readonly onClose: () => void;
  readonly openDialer?: (url: string) => Promise<unknown>;
}) {
  const [directory, setDirectory] = useState<PadrinoDirectory | null | undefined>(undefined);
  const [reason, setReason] = useState(() => padrinoReason(visit));
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    loadDirectory()
      .catch(() => null)
      .then((value) => {
        if (active) setDirectory(value);
      });
    return () => {
      active = false;
    };
  }, [loadDirectory]);

  async function call(entry: PadrinoDirectory) {
    if (!reason.trim()) return setMessage(postpartumErrorMessage('CALL_ATTEMPT_INVALID'));
    setBusy(true);
    try {
      // El intento se guarda antes de abrir el marcador (RF-33.1).
      if (visit && !isVisitLocked(visit) && record && !(await record(reason, entry.phone))) return;
      await openDialer(`tel:${entry.phone.replace(/[^0-9+]/g, '')}`);
      setMessage(
        visit && !isVisitLocked(visit)
          ? `Intento de llamada registrado ${time(new Date().toISOString())}.`
          : 'Marcador abierto.',
      );
    } catch {
      setMessage('No se pudo abrir el marcador. Marque el número manualmente.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.card} testID="ap-padrino-panel">
      <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">
        Hospital Padrino
      </Text>
      {directory === undefined ? (
        <Text>Cargando contacto…</Text>
      ) : directory ? (
        <>
          <Text style={styles.bold} testID="ap-padrino-name">
            {directory.name}
          </Text>
          <Text testID="ap-padrino-phone">Teléfono: {directory.phone}</Text>
        </>
      ) : (
        <Text style={styles.alert} testID="ap-padrino-unavailable">
          Contacto no disponible en este dispositivo.
        </Text>
      )}
      <LabeledTextInput
        label="Motivo de la llamada"
        value={reason}
        maxLength={200}
        disabled={busy}
        testID="ap-padrino-reason"
        onChangeText={setReason}
      />
      <Text style={styles.small}>
        Registrar el intento no confirma que se estableció el contacto con el Hospital Padrino.
      </Text>
      {message ? (
        <Text accessibilityLiveRegion="polite" testID="ap-padrino-message">
          {message}
        </Text>
      ) : null}
      <View style={styles.row}>
        <Button
          variant="emergency"
          disabled={busy || !directory}
          testID="ap-padrino-call"
          onPress={() => directory && void call(directory)}
        >
          Llamar
        </Button>
        <Button disabled={busy} testID="ap-padrino-close" onPress={onClose}>
          Cerrar
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  subtitle: { color: colors.primary, fontFamily: designTokens.typography.bodyBold },
  title: {
    color: colors.primary,
    fontSize: designTokens.typography.headingMobile,
    lineHeight: designTokens.typography.headingLine,
  },
  card: {
    borderWidth: designTokens.border.thin,
    borderColor: colors.border,
    gap: designTokens.space.sm,
    padding: designTokens.space.md,
    borderRadius: designTokens.radius.card,
    backgroundColor: colors.surface,
  },
  group: { gap: designTokens.space.xs },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: designTokens.space.sm },
  alert: { color: colors.critical, fontFamily: designTokens.typography.bodyBold },
  bold: { fontFamily: designTokens.typography.bodyBold },
  category: { fontFamily: designTokens.typography.bodyBold },
  pending: { color: colors.muted, fontStyle: 'italic' },
  small: {
    fontSize: designTokens.typography.labelSize,
    lineHeight: designTokens.typography.labelLine,
  },
});
