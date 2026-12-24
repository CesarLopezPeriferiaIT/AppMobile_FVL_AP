/**
 * Intrapartum screens: progress, second stage, fetal monitoring and protocols.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Button } from '../../../shared/components/app-button';
import { colors, designTokens } from '../../../core/theme';
import type { IntrapartumAction } from '../application/intrapartum';
import {
  ANALGESIA_OPTIONS,
  EXPULSIVE_MEASURES,
  PROLAPSE_MEASURES,
  RESUSCITATION_MEASURES,
  currentFacts,
  latestFact,
  type ClinicalFactType,
} from '../domain/clinical-fact';
import { MSG_23, birthRecorded, expulsiveStatus } from '../domain/expulsive';
import {
  CATEGORY_CONDUCT,
  MSG_28,
  MSG_35,
  msg29,
  persistentHypotension,
  provisionalCategory,
  reassessmentWindow,
} from '../domain/fetal-monitoring';
import {
  MSG_27,
  arrestOfActivePhase,
  laborProgress,
  progressMessage,
} from '../domain/labor-progress';
import { currentEntries } from '../domain/partogram';
import {
  PROTOCOL_LABEL,
  activeProtocol,
  activeProtocols,
  elapsedMinutes,
} from '../domain/protocol';
import type { Visit } from '../domain/visit';
import { activeParameters } from '../infrastructure/active-parameters';
import { validationStatus } from '../infrastructure/rules-adapter';
import { ClinicalCheckbox, ClinicalCheckboxGroup } from './clinical-checkbox';
import { DateOnlyField } from './date-only-field';
import { formatDateTimeForDisplay } from './date-only';

export const PENDING_LABEL = 'Pendiente de validación clínica';

type Run = (action: IntrapartumAction) => Promise<boolean>;
type Props = {
  readonly visit: Visit;
  readonly busy: boolean;
  readonly now: string;
  readonly run: Run;
};

const systemClock = () => new Date().toISOString();

/** Reloj de pantalla: vuelve a leer la hora cada 30 s y al volver a primer plano (NFR P3). */
export function useClinicalNow(clock: () => string = systemClock) {
  const [now, setNow] = useState(clock);
  useEffect(() => {
    const refresh = () => setNow(clock());
    const timer = setInterval(refresh, 30_000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [clock]);
  return now;
}

const time = (value: string) => formatDateTimeForDisplay(value) ?? value;
const hours = (minutes: number) =>
  `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;

function Pending({ children }: { readonly children?: string }) {
  return (
    <Text style={styles.pending} testID="ap-pending-validation">
      {PENDING_LABEL}
      {children ? ` · ${children}` : ''}
    </Text>
  );
}

function Measures({
  visit,
  type,
  options,
  busy,
  now,
  run,
  label,
  since,
}: Props & {
  readonly type: ClinicalFactType;
  readonly options: readonly string[];
  readonly label: string;
  readonly since?: string;
}) {
  const done = currentFacts(visit.clinicalFacts).filter(
    (fact) => fact.type === type && (!since || Date.parse(fact.clinicalAt) >= Date.parse(since)),
  );
  return (
    <ClinicalCheckboxGroup label={label}>
      {options.map((option) => {
        const fact = done.find((item) => item.value.medida === option);
        return (
          <ClinicalCheckbox
            key={option}
            label={fact ? `${option} · ${time(fact.clinicalAt)}` : option}
            checked={Boolean(fact)}
            disabled={busy || Boolean(fact)}
            testID={`ap-measure-${type}-${option}`}
            onPress={() => void run({ kind: 'fact', type, at: now, value: { medida: option } })}
          />
        );
      })}
    </ClinicalCheckboxGroup>
  );
}

/** Banner de protocolos activos (P-00 y visita): a un toque del protocolo y del traslado. */
export function ProtocolBanner({
  visit,
  now,
  busy,
  onOpen,
  onTransfer,
}: {
  readonly visit: Visit;
  readonly now: string;
  readonly busy: boolean;
  readonly onOpen: (type: 'reanimacion_fetal' | 'prolapso') => void;
  readonly onTransfer: () => void;
}) {
  const active = activeProtocols(visit.protocols);
  if (!active.length || visit.closed) return null;
  return (
    <View style={styles.banner} accessibilityRole="alert" testID="ap-protocol-banner">
      {active.map((protocol) => (
        <Text key={protocol.id} style={styles.bannerText}>
          Protocolo activo: {PROTOCOL_LABEL[protocol.type]} · desde {time(protocol.startedAt)} (
          {elapsedMinutes(protocol.startedAt, now)} min)
        </Text>
      ))}
      <View style={styles.row}>
        {active.map((protocol) => (
          <Button
            key={protocol.id}
            mode="outlined"
            buttonColor={colors.transparent}
            textColor={colors.surface}
            style={styles.bannerButton}
            disabled={busy}
            testID={`ap-banner-open-${protocol.type}`}
            onPress={() => onOpen(protocol.type)}
          >
            Ver protocolo
          </Button>
        ))}
        <Button
          mode="contained"
          buttonColor={colors.surface}
          textColor={colors.critical}
          disabled={busy}
          testID="ap-banner-transfer"
          onPress={onTransfer}
        >
          Traslado y contacto
        </Button>
      </View>
      <Text style={styles.bannerText}>
        Contacto: directorio institucional vigente de Hospital Padrino (disponible sin conexión).
      </Text>
    </View>
  );
}

/** P-19 · Progreso y detención, dentro del partograma (HU-23, HU-24). */
export function ProgressPanel({ visit, busy, now, run }: Props) {
  if (!visit.partogram) return null;
  const entries = currentEntries(visit.partogram);
  // HU-34: umbrales de los parámetros clínicos descargados de la BD.
  const params = activeParameters();
  const progress = laborProgress(entries, now, params);
  const arrest = arrestOfActivePhase(
    entries,
    visit.clinicalFacts,
    now,
    visit.fields.membranas,
    params,
  );
  const amniotomy = latestFact(visit.clinicalFacts, 'amniotomia');
  const analgesia = latestFact(visit.clinicalFacts, 'analgesia');
  const dynamics = latestFact(visit.clinicalFacts, 'dinamica_adecuada');
  const message = progressMessage(progress);
  return (
    <View style={styles.card} testID="ap-progress-panel">
      <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">
        Progreso y detención
      </Text>
      {progress.kind === 'not-applicable' ? (
        <Text testID="ap-progress-status">
          {progress.dilation === 10
            ? '10 cm: continúe en el expulsivo.'
            : 'El tiempo por centímetro aplica de 5 a 9 cm.'}
        </Text>
      ) : (
        <Text
          testID="ap-progress-status"
          style={progress.kind === 'exceeded' ? styles.alert : undefined}
        >
          {progress.dilation} cm desde {time(progress.anchorAt)}: {hours(progress.minutes)} de{' '}
          {hours(progress.maxMinutes)} · {progress.kind === 'exceeded' ? 'EXCEDIDO' : 'En tiempo'}
        </Text>
      )}
      {message ? (
        <Text style={styles.alert} accessibilityRole="alert" testID="ap-msg-26">
          {message}
        </Text>
      ) : null}
      <Text>Detención de la fase activa:</Text>
      {arrest.kind === 'yes' ? (
        <>
          <Text style={styles.alert} accessibilityRole="alert" testID="ap-msg-27">
            {MSG_27}
          </Text>
          <Text>Tabla de distocias: consulte la tabla de distocias de presentación.</Text>
          <Button
            variant="emergency"
            disabled={busy}
            testID="ap-arrest-referral"
            onPress={() => void run({ kind: 'referral', origin: 'detencion' })}
          >
            Registrar referencia
          </Button>
        </>
      ) : arrest.kind === 'pending' ? (
        <Pending>6 h exactas con oxitocina (V-18)</Pending>
      ) : arrest.kind === 'insufficient-data' ? (
        <Text testID="ap-arrest-status">Sin datos suficientes para evaluar.</Text>
      ) : (
        <Text testID="ap-arrest-status">No. Siguiente hito: nacimiento (no se registra aquí).</Text>
      )}
      <Text>
        ¿Dinámica uterina adecuada? {dynamics ? (dynamics.value.adecuada ? 'Sí' : 'No') : ''}
      </Text>
      <View style={styles.row}>
        {[true, false].map((value) => (
          <Button
            key={String(value)}
            mode="outlined"
            disabled={busy}
            testID={`ap-dynamics-${value ? 'yes' : 'no'}`}
            onPress={() =>
              void run({
                kind: 'fact',
                type: 'dinamica_adecuada',
                at: now,
                value: { adecuada: value },
              })
            }
          >
            {value ? 'Sí' : 'No'}
          </Button>
        ))}
      </View>
      <Text>Amniotomía: {amniotomy ? `Sí · ${time(amniotomy.clinicalAt)}` : 'Sin registro'}</Text>
      {!amniotomy ? (
        <Button
          mode="outlined"
          disabled={busy}
          testID="ap-amniotomy"
          onPress={() =>
            void run({ kind: 'fact', type: 'amniotomia', at: now, value: { realizada: true } })
          }
        >
          Registrar amniotomía ahora
        </Button>
      ) : null}
      <Text>Analgesia obstétrica: {analgesia ? String(analgesia.value.tipo) : 'Sin registro'}</Text>
      <View style={styles.row}>
        {ANALGESIA_OPTIONS.map((option) => (
          <Button
            key={option}
            mode={analgesia?.value.tipo === option ? 'contained' : 'outlined'}
            disabled={busy}
            testID={`ap-analgesia-${option}`}
            onPress={() =>
              void run({ kind: 'fact', type: 'analgesia', at: now, value: { tipo: option } })
            }
          >
            {option}
          </Button>
        ))}
      </View>
      <View style={styles.row}>
        <Button
          disabled={busy}
          testID="ap-open-expulsive"
          onPress={() => void run({ kind: 'open', screen: 'P-20' })}
        >
          Expulsivo
        </Button>
        <Button
          disabled={busy}
          testID="ap-open-monitoring"
          onPress={() => void run({ kind: 'open', screen: 'P-21' })}
        >
          Monitoría fetal
        </Button>
        <Button
          textColor={colors.critical}
          disabled={busy}
          testID="ap-open-prolapse"
          onPress={() => void run({ kind: 'open-prolapse' })}
        >
          Sospecha de prolapso
        </Button>
      </View>
    </View>
  );
}

/** P-20 · Expulsivo y nacimiento (HU-25). */
export function ExpulsiveScreen({ visit, busy, now, run }: Props) {
  const [achieved, setAchieved] = useState<boolean | null>(null);
  const [birthAt, setBirthAt] = useState<string | null>(null);
  const [error, setError] = useState('');
  const entries = visit.partogram ? currentEntries(visit.partogram) : [];
  const status = expulsiveStatus(
    entries,
    visit.clinicalFacts,
    visit.fields,
    now,
    activeParameters(),
  );
  const birth = birthRecorded(visit.clinicalFacts);
  const amniotomy = latestFact(visit.clinicalFacts, 'amniotomia');
  async function saveBirth() {
    if (achieved === null) return setError('Complete este campo para continuar.');
    if (achieved && !birthAt) return setError('Complete este campo para continuar.');
    setError('');
    await run({ kind: 'birth', achieved, at: achieved ? birthAt : null });
  }
  return (
    <View style={styles.card} testID="ap-expulsive-screen">
      <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">
        Expulsivo y nacimiento
      </Text>
      {status.kind === 'no-start' ? (
        <Text>Sin toma de 10 cm registrada.</Text>
      ) : status.kind === 'no-parity' ? (
        <Text>
          Desde {time(status.startAt)}. Complete la paridad (G/P/C/A) para evaluar el límite.
        </Text>
      ) : (
        <Text
          testID="ap-expulsive-status"
          style={status.kind === 'exceeded' ? styles.alert : undefined}
        >
          {status.parity} · desde {time(status.startAt)}: {hours(status.minutes)} de{' '}
          {hours(status.limitMinutes)} · {status.kind === 'exceeded' ? 'EXCEDIDO' : 'En tiempo'}
        </Text>
      )}
      {status.kind === 'exceeded' ? (
        <Text style={styles.alert} accessibilityRole="alert">
          Expulsivo prolongado.{' '}
          {amniotomy ? 'Ya tiene amniotomía.' : '¿Ya tiene amniotomía? Si no, realícela.'}
        </Text>
      ) : null}
      <Measures
        visit={visit}
        busy={busy}
        now={now}
        run={run}
        type="medida_expulsivo"
        options={EXPULSIVE_MEASURES}
        label="Medidas en expulsivo"
      />
      <Pending>salida «Sí» o «No» tras las medidas (V-22)</Pending>
      {birth ? (
        <>
          <Text testID="ap-birth-recorded">
            Nacimiento registrado: {time(birth)} · Paciente: Puérpera
          </Text>
          <Button
            mode="contained"
            disabled={busy}
            testID="ap-go-third-stage"
            onPress={() => void run({ kind: 'open-placenta' })}
          >
            Ir a alumbramiento
          </Button>
        </>
      ) : (
        <>
          <ClinicalCheckboxGroup label="¿Se logró el parto?">
            {[true, false].map((value) => (
              <ClinicalCheckbox
                key={String(value)}
                label={value ? 'Sí' : 'No'}
                checked={achieved === value}
                disabled={busy}
                testID={`ap-birth-${value ? 'yes' : 'no'}`}
                onPress={() => setAchieved(value)}
              />
            ))}
          </ClinicalCheckboxGroup>
          {achieved ? (
            <DateOnlyField
              label="Fecha y hora del nacimiento"
              includeTime
              value={birthAt}
              disabled={busy}
              testID="ap-birth-time"
              onChange={setBirthAt}
            />
          ) : null}
          {error ? (
            <Text style={styles.alert} testID="ap-birth-error">
              {error}
            </Text>
          ) : null}
          <Button
            mode="contained"
            disabled={busy}
            testID="ap-save-birth"
            onPress={() => void saveBirth()}
          >
            Guardar
          </Button>
        </>
      )}
      <Button
        textColor={colors.critical}
        disabled={busy}
        testID="ap-expulsive-referral"
        onPress={() => void run({ kind: 'referral', origin: 'expulsivo' })}
      >
        Remitir · {MSG_23}
      </Button>
      <Button
        disabled={busy}
        testID="ap-back-partogram"
        onPress={() => void run({ kind: 'open', screen: 'P-18' })}
      >
        Volver al partograma
      </Button>
    </View>
  );
}

const CRITERIA = [
  'Categoría I: FCF 110–160 lpm, variabilidad moderada (6 a 25 lpm), sin desaceleraciones tardías ni variables; tempranas pueden estar presentes.',
  'Categoría II: taquicardia o bradicardia con variabilidad conservada, variabilidad mínima, ausente sin desaceleraciones recurrentes o marcada, ausencia de aceleraciones, desaceleraciones variables o tardías recurrentes con variabilidad moderada o mínima, desaceleración prolongada.',
  'Categoría III: desaceleraciones tardías o variables recurrentes, bradicardia sostenida <110 lpm con pérdida de variabilidad, o patrón sinusoidal.',
];

/** P-21 · Monitoría fetal y reanimación (HU-26, HU-27). */
export function MonitoringScreen({ visit, busy, now, run }: Props) {
  const entries = visit.partogram ? currentEntries(visit.partogram) : [];
  const category = provisionalCategory(entries);
  const approved = validationStatus('categoria_trazado_calculada') === 'aprobada';
  const hypotensionApproved = validationStatus('hipotension_reanimacion') === 'aprobada';
  const protocol = activeProtocol(visit.protocols, 'reanimacion_fetal');
  const reassessment = currentFacts(visit.clinicalFacts)
    .filter((fact) => fact.type === 'reevaluacion_reanimacion')
    .at(-1);
  const failedPending = Boolean(
    protocol &&
    reassessment &&
    reassessment.value.fallo === true &&
    Date.parse(reassessment.clinicalAt) >= Date.parse(protocol.startedAt),
  );
  const window = protocol ? reassessmentWindow(protocol.startedAt, now, activeParameters()) : null;
  const hypotension = protocol ? persistentHypotension(entries, protocol.startedAt) : false;
  return (
    <View style={styles.card} testID="ap-monitoring-screen">
      <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">
        Monitoría fetal y reanimación
      </Text>
      {category.kind === 'category' ? (
        <>
          <Text testID="ap-fetal-category">
            Categoría del trazado {approved ? '' : '(provisional)'}: {category.category} · toma de{' '}
            {time(category.entryAt)}
          </Text>
          {approved ? null : (
            <Pending>la categoría calculada no dispara conducta (V-15/V-17)</Pending>
          )}
          {approved && category.category !== 'I' ? (
            <Text style={styles.alert} accessibilityRole="alert" testID="ap-msg-29">
              {msg29(category.category)}
            </Text>
          ) : null}
        </>
      ) : (
        <Text testID="ap-fetal-category">
          Datos insuficientes: registre FCF, variabilidad y desaceleraciones.
        </Text>
      )}
      <Text>Conducta por categoría (consulta):</Text>
      {(['I', 'II', 'III'] as const).map((key) => (
        <Text key={key}>
          {key}: {CATEGORY_CONDUCT[key]}
        </Text>
      ))}
      <Text variant="titleSmall" style={styles.subtitle}>
        Criterios (flujograma)
      </Text>
      {CRITERIA.map((line) => (
        <Text key={line} style={styles.small}>
          {line}
        </Text>
      ))}
      <Pending>valoración profesional del trazado (V-15)</Pending>
      {!protocol ? (
        <Button
          variant="emergency"
          disabled={busy}
          testID="ap-start-resuscitation"
          onPress={() => void run({ kind: 'start-protocol', type: 'reanimacion_fetal' })}
        >
          Iniciar reanimación
        </Button>
      ) : (
        <>
          <Text testID="ap-resuscitation-start">
            Reanimación iniciada: {time(protocol.startedAt)} ·{' '}
            {elapsedMinutes(protocol.startedAt, now)} min
          </Text>
          <Text
            testID="ap-reassessment-window"
            style={window === 'overdue' ? styles.alert : undefined}
          >
            Reevaluación a los 15–30 min:{' '}
            {window === 'before'
              ? 'aún no'
              : window === 'open'
                ? 'reevalúe ahora'
                : 'fuera de la ventana: reevalúe de inmediato'}
          </Text>
          <Measures
            visit={visit}
            busy={busy}
            now={now}
            run={run}
            type="medida_reanimacion"
            options={RESUSCITATION_MEASURES}
            label="Medidas de reanimación"
            since={protocol.startedAt}
          />
          {hypotension ? (
            hypotensionApproved ? (
              <Text style={styles.alert} accessibilityRole="alert" testID="ap-msg-35">
                {MSG_35}
              </Text>
            ) : (
              <Pending>{MSG_35}</Pending>
            )
          ) : null}
          {failedPending ? (
            <>
              <Text style={styles.alert} accessibilityRole="alert" testID="ap-msg-28">
                {MSG_28}
              </Text>
              <Button
                variant="emergency"
                disabled={busy}
                testID="ap-immediate-birth"
                onPress={() => void run({ kind: 'after-failure', decision: 'parto_inmediato' })}
              >
                Parto inmediato
              </Button>
              <Button
                variant="emergency"
                disabled={busy}
                testID="ap-urgent-transfer"
                onPress={() => void run({ kind: 'after-failure', decision: 'traslado' })}
              >
                Traslado urgente
              </Button>
            </>
          ) : (
            <>
              <Text>¿Fallo de la reanimación (persiste categoría III)?</Text>
              <View style={styles.row}>
                <Button
                  mode="outlined"
                  disabled={busy || window === 'before'}
                  testID="ap-reassess-failed"
                  onPress={() => void run({ kind: 'reassess', failed: true })}
                >
                  Sí
                </Button>
                <Button
                  mode="outlined"
                  disabled={busy || window === 'before'}
                  testID="ap-reassess-ok"
                  onPress={() => void run({ kind: 'reassess', failed: false })}
                >
                  No
                </Button>
              </View>
            </>
          )}
        </>
      )}
      <Button
        disabled={busy}
        testID="ap-back-partogram"
        onPress={() => void run({ kind: 'open', screen: 'P-18' })}
      >
        Volver al partograma
      </Button>
    </View>
  );
}

const PROLAPSE_GUIDANCE = [
  'NO RETIRAR la mano: eleve la presentación para aliviar la compresión del cordón.',
  'Active el código de emergencia y contacte a Hospital Padrino.',
  'Posición genupectoral o Trendelenburg; llenado vesical si está indicado.',
  'La útero-inhibición no debe retrasar el traslado urgente.',
];

/** P-22 · Prolapso de cordón (HU-28). */
export function ProlapseScreen({ visit, busy, now, run }: Props) {
  const protocol = activeProtocol(visit.protocols, 'prolapso');
  return (
    <View style={styles.card} testID="ap-prolapse-screen">
      <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">
        Prolapso de cordón
      </Text>
      <Text style={styles.alert} testID="ap-no-retirar">
        {PROLAPSE_GUIDANCE[0]}
      </Text>
      {PROLAPSE_GUIDANCE.slice(1).map((line) => (
        <Text key={line}>{line}</Text>
      ))}
      {protocol ? (
        <>
          <Text testID="ap-prolapse-code-time">Código activado: {time(protocol.startedAt)}</Text>
          <Measures
            visit={visit}
            busy={busy}
            now={now}
            run={run}
            type="medida_prolapso"
            options={PROLAPSE_MEASURES}
            label="Medidas realizadas"
            since={protocol.startedAt}
          />
          <Button
            variant="emergency"
            disabled={busy}
            testID="ap-prolapse-transfer"
            onPress={() => void run({ kind: 'referral', origin: 'prolapso' })}
          >
            Registrar traslado urgente
          </Button>
        </>
      ) : (
        <>
          <Text>¿El tacto confirma el prolapso?</Text>
          <View style={styles.row}>
            <Button
              variant="emergency"
              disabled={busy}
              testID="ap-prolapse-confirm"
              onPress={() => void run({ kind: 'prolapse', confirmed: true })}
            >
              Sí
            </Button>
            <Button
              mode="outlined"
              disabled={busy}
              testID="ap-prolapse-discard"
              onPress={() => void run({ kind: 'prolapse', confirmed: false })}
            >
              No
            </Button>
          </View>
        </>
      )}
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
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: designTokens.space.sm },
  alert: { color: colors.critical, fontFamily: designTokens.typography.bodyBold },
  pending: { color: colors.muted, fontStyle: 'italic' },
  small: {
    fontSize: designTokens.typography.labelSize,
    lineHeight: designTokens.typography.labelLine,
  },
  banner: {
    gap: designTokens.space.sm,
    padding: designTokens.space.md,
    borderRadius: designTokens.radius.card,
    backgroundColor: colors.critical,
  },
  bannerButton: { borderColor: colors.surface },
  bannerText: { color: colors.surface, fontFamily: designTokens.typography.bodyBold },
});
