import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, IconButton, Text, TextInput } from 'react-native-paper';
import { useLocalSearchParams, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, designTokens } from '../../../core/theme';
import type { Capture, Visit } from '../domain/visit';
import { laborPhase } from '../domain/visit';
import type { VisitClosure } from '../application/visit-lifecycle';
import { getVisitServices, type VisitServices } from '../infrastructure/visit-services';
import { formDefinitions } from '../infrastructure/rules-adapter';
import { VisitStepForm } from './visit-step-form';
import { visitAccessMessage } from './visit-access-message';

function visitHeading(visit: Visit): string {
  const age =
    typeof visit.fields.edad_anios === 'number'
      ? `${visit.fields.edad_anios} años`
      : 'Edad sin dato';
  return `${age} · EG ${String(visit.fields.eg_semanas ?? '—')}+${String(visit.fields.eg_dias ?? '—')} · ${laborPhase(visit.fields.dilatacion, visit.fields.fecha_hora_nacimiento)}`;
}

const INTAKE_FLOW = ['P-01', 'P-02', 'P-03', 'P-05', 'P-06', 'P-04'] as const;

export function VisitScreen({
  open = getVisitServices,
}: {
  readonly open?: () => Promise<VisitServices>;
}) {
  const insets = useSafeAreaInsets();
  const { visitId } = useLocalSearchParams<{ visitId: string }>();
  const [visit, setVisit] = useState<Visit | null>(null);
  const [message, setMessage] = useState('Preparando la visita…');
  const [busy, setBusy] = useState(false);
  const [closureAt, setClosureAt] = useState('');
  const services = useRef<VisitServices | null>(null);
  const saving = useRef(false);

  useEffect(() => {
    let active = true;
    let current: VisitServices | null = null;
    void open()
      .then(async (value) => {
        current = value;
        const restored = visitId === 'new' ? value.create() : await value.get(visitId);
        if (!active) {
          await value.close();
          return;
        }
        services.current = value;
        setVisit(restored);
        setClosureAt(
          typeof restored?.fields.hora_salida_traslado === 'string'
            ? restored.fields.hora_salida_traslado
            : '',
        );
        setMessage(restored ? '' : 'La visita no está disponible para esta cuenta.');
      })
      .catch((error: unknown) => {
        if (active) setMessage(visitAccessMessage(error));
      });
    return () => {
      active = false;
      services.current = null;
      void current?.close();
    };
  }, [open, visitId]);

  async function saveStep(fields: Capture) {
    if (!visit || saving.current || !services.current) return;
    saving.current = true;
    setBusy(true);
    const owner = services.current;
    try {
      const result = await owner.save(visit, fields);
      if (services.current !== owner) return;
      if (result.kind === 'invalid') setMessage(result.evaluation.errors.join('\n'));
      else {
        setVisit(result.visit);
        if (typeof result.visit.fields.hora_salida_traslado === 'string') {
          setClosureAt(result.visit.fields.hora_salida_traslado);
        }
        setMessage(
          [
            'Guardado en este dispositivo. Pendiente de sincronizar.',
            ...result.evaluation.alerts,
          ].join('\n'),
        );
      }
    } catch {
      if (services.current === owner)
        setMessage('No se pudo guardar. Conserve los datos y reintente.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function closeCurrent(closure: VisitClosure) {
    if (!visit || !services.current || busy) return;
    setBusy(true);
    try {
      const updated = await services.current.closeVisit(visit, closure);
      setVisit(updated);
      setMessage('Cierre guardado en este dispositivo. Pendiente de sincronizar.');
    } catch (error) {
      setMessage(
        error instanceof Error && error.message === 'INVALID_CLOSURE_DATETIME'
          ? 'Registre una fecha y hora válida, no futura, para confirmar la remisión.'
          : 'No se pudo guardar el cierre. La visita conserva sus datos para reintentar.',
      );
    } finally {
      setBusy(false);
    }
  }

  const bothEmergenciesPositive =
    visit?.screen === 'P-06' &&
    visit.fields.sangrado_tamizaje === true &&
    visit.fields.prolapso_tamizaje === true;
  const emergencyScreen = visit?.screen === 'P-09' || visit?.screen === 'P-22';
  const noEligible =
    visit?.eligible === false &&
    visit.completed &&
    visit.closed === false &&
    visit.fields.emergencia_abierta !== true;
  const screenNote = visit ? formDefinitions.pantallas[visit.screen]?.nota : undefined;
  const transferAt =
    closureAt ||
    (typeof visit?.fields.hora_salida_traslado === 'string'
      ? visit.fields.hora_salida_traslado
      : '');
  const stepIndex = visit ? INTAKE_FLOW.indexOf(visit.screen as (typeof INTAKE_FLOW)[number]) : -1;

  return (
    <ScrollView
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: insets.top + designTokens.space.sm,
          paddingBottom: insets.bottom + designTokens.space.xl,
        },
      ]}
    >
      <View style={styles.topBar}>
        <IconButton
          icon="arrow-left"
          onPress={() => router.back()}
          accessibilityLabel="Volver"
          style={styles.backButton}
        />
        <Text style={styles.topBarTitle}>Atención al parto</Text>
      </View>
      {visit ? (
        <View style={styles.contextCard}>
          <Text style={styles.contextLabel}>CONTEXTO DE LA ATENCIÓN</Text>
          <Text variant="titleMedium" style={styles.contextTitle} accessibilityRole="header">
            {visitHeading(visit)}
          </Text>
          {visit.fields.fecha_ingreso ? (
            <Text style={styles.contextDetail}>Ingreso: {String(visit.fields.fecha_ingreso)}</Text>
          ) : null}
        </View>
      ) : null}
      {stepIndex >= 0 ? (
        <View
          style={styles.progressCard}
          accessibilityLabel={`Paso ${stepIndex + 1} de ${INTAKE_FLOW.length}`}
        >
          <View style={styles.progressHeader}>
            <Text style={styles.progressTitle}>Ingreso</Text>
            <Text style={styles.progressDetail}>
              Paso {stepIndex + 1} de {INTAKE_FLOW.length}
            </Text>
          </View>
          <View style={styles.progressTrack}>
            {INTAKE_FLOW.map((step, index) => (
              <View
                key={step}
                style={[styles.progressSegment, index <= stepIndex && styles.progressSegmentDone]}
              />
            ))}
          </View>
        </View>
      ) : null}
      <Text style={styles.statusText} accessibilityLiveRegion="polite">
        {message}
      </Text>
      {bothEmergenciesPositive ? (
        <Text style={styles.criticalNotice} accessibilityRole="alert">
          Los dos tamizajes son positivos. Se guardaron ambas alertas. La priorización y navegación
          simultáneas requieren una instrucción clínica aprobada; la app conserva este paso sin
          alterar las respuestas.
        </Text>
      ) : null}
      {visit && !visit.completed && !bothEmergenciesPositive && (
        <VisitStepForm
          key={`${visit.id}-${visit.revision}`}
          screen={visit.screen}
          initial={visit.fields}
          busy={busy}
          onSave={(fields) => saveStep(fields)}
        />
      )}
      {visit?.completed && noEligible ? (
        <View style={styles.resultCard}>
          <Text style={styles.resultText}>
            Resultado: No elegible. Al tocar «Entendido», el registro se cierra y sale de la lista
            de visitas activas.
          </Text>
          <Button
            mode="contained"
            buttonColor={colors.primary}
            textColor={colors.surface}
            disabled={busy}
            testID="ap-no-eligible-understood"
            style={styles.primaryButton}
            contentStyle={styles.controlContent}
            onPress={() => {
              void closeCurrent({ kind: 'not-eligible' });
            }}
          >
            Entendido
          </Button>
        </View>
      ) : null}
      {visit?.completed && emergencyScreen ? (
        <View style={styles.resultCard}>
          {screenNote ? <Text style={styles.contextDetail}>{screenNote}</Text> : null}
          <Text style={styles.resultText}>
            La emergencia queda abierta y la visita permanece activa hasta registrar la remisión.
          </Text>
          <TextInput
            mode="outlined"
            label="Hora de salida del traslado"
            placeholder="AAAA-MM-DDTHH:mm:ssZ"
            value={closureAt}
            disabled={busy}
            testID="ap-emergency-referral-time"
            outlineColor={colors.border}
            activeOutlineColor={colors.primary}
            outlineStyle={styles.inputOutline}
            textColor={colors.text}
            style={styles.input}
            onChangeText={setClosureAt}
          />
          <Button
            mode="contained"
            buttonColor={colors.primary}
            textColor={colors.surface}
            disabled={busy || !transferAt}
            testID="ap-emergency-close-referral"
            style={styles.primaryButton}
            contentStyle={styles.controlContent}
            onPress={() => {
              void closeCurrent({ kind: 'referral', at: transferAt });
            }}
          >
            Registrar remisión y cerrar
          </Button>
          <Text style={styles.contextDetail}>
            Contacto de Hospital Padrino: consulte el directorio institucional vigente. El contacto
            telefónico aún no viene en los recursos verificados de esta build.
          </Text>
        </View>
      ) : null}
      {visit?.closed ? (
        <Text style={styles.statusCard}>
          Cierre guardado en este dispositivo. Pendiente de sincronizar.
        </Text>
      ) : visit?.completed && !noEligible && !emergencyScreen ? (
        <Text style={styles.statusCard}>
          Ingreso inicial guardado. La visita permanece activa para consulta y cierre posterior.
        </Text>
      ) : null}
      {visit && !visit.closed && Object.entries(visit.fields).length ? (
        <View style={styles.summaryCard}>
          <Text style={styles.progressTitle}>Datos registrados</Text>
          {Object.entries(visit.fields).map(([field, value]) => (
            <Text key={field} style={styles.summaryItem}>
              {field}: {String(value ?? 'Sin dato')}
            </Text>
          ))}
        </View>
      ) : null}
      <Button disabled={busy} onPress={() => router.back()}>
        Volver
      </Button>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    paddingHorizontal: designTokens.space.lg,
    gap: designTokens.space.md,
    backgroundColor: colors.background,
  },
  topBar: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: designTokens.space.xs,
  },
  backButton: {
    width: designTokens.control.minHeight,
    height: designTokens.control.minHeight,
    margin: 0,
    borderRadius: designTokens.radius.button,
  },
  topBarTitle: {
    color: colors.primary,
    fontSize: designTokens.typography.labelSize,
    fontWeight: '700',
  },
  contextCard: {
    gap: designTokens.space.xxs,
    padding: designTokens.space.md,
    borderRadius: 12,
    backgroundColor: colors.selectedSurface,
  },
  contextLabel: {
    color: colors.muted,
    fontSize: designTokens.typography.secondarySize,
    letterSpacing: 0.8,
  },
  contextTitle: { color: colors.primary, fontSize: designTokens.typography.labelSize },
  contextDetail: {
    color: colors.muted,
    fontSize: designTokens.typography.secondarySize,
    lineHeight: 18,
  },
  progressCard: {
    gap: designTokens.space.xs,
    padding: designTokens.space.md,
    borderRadius: designTokens.radius.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressTitle: {
    color: colors.text,
    fontSize: designTokens.typography.labelSize,
    fontWeight: '700',
  },
  progressDetail: { color: colors.muted, fontSize: designTokens.typography.secondarySize },
  progressTrack: { flexDirection: 'row', gap: designTokens.space.xxs },
  progressSegment: { height: 4, flex: 1, borderRadius: 4, backgroundColor: colors.border },
  progressSegmentDone: { backgroundColor: colors.primary },
  statusText: { color: colors.muted, fontSize: designTokens.typography.bodySize, lineHeight: 22 },
  criticalNotice: {
    padding: designTokens.space.md,
    borderRadius: 13,
    backgroundColor: colors.criticalBackground,
    color: colors.critical,
    fontSize: designTokens.typography.bodySize,
    lineHeight: 22,
  },
  resultCard: {
    gap: designTokens.space.sm,
    padding: designTokens.space.md,
    borderRadius: designTokens.radius.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  resultText: { color: colors.text, fontSize: designTokens.typography.bodySize, lineHeight: 22 },
  primaryButton: { borderRadius: designTokens.radius.button, margin: 0 },
  controlContent: { minHeight: designTokens.control.minHeight },
  input: { minHeight: designTokens.control.minHeight, backgroundColor: colors.surface },
  inputOutline: { borderRadius: designTokens.radius.input },
  statusCard: {
    padding: designTokens.space.md,
    borderRadius: 13,
    backgroundColor: colors.successBackground,
    color: colors.success,
  },
  summaryCard: {
    gap: designTokens.space.xs,
    padding: designTokens.space.md,
    borderRadius: designTokens.radius.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryItem: {
    color: colors.text,
    fontSize: designTokens.typography.secondarySize,
    lineHeight: 18,
  },
});
