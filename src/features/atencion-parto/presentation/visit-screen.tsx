import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  Linking,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { IconButton, Text } from 'react-native-paper';
import { Button } from '../../../shared/components/app-button';
import { useLocalSearchParams, usePreventRemove, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, designTokens } from '../../../core/theme';
import type { Capture, ScreenId, Visit } from '../domain/visit';
import { INTAKE_FLOW, isIntakeScreen } from '../domain/intake-flow';
import { laborPhase } from '../domain/visit';
import { HOSPITAL_PADRINO } from '../domain/hospital-padrino';
import type { VisitClosure } from '../application/visit-lifecycle';
import { getVisitServices, type VisitServices } from '../infrastructure/visit-services';
import { formDefinitionsFor } from '../infrastructure/rules-adapter';
import { VisitStepForm } from './visit-step-form';
import { visitAccessMessage } from './visit-access-message';
import { formatDateTimeForDisplay } from './date-only';
import { deliveryLabel } from './offline-screens';
import { RegisteredDataSummary } from './registered-data-summary';

function visitHeading(visit: Visit): string {
  const age =
    typeof visit.fields.edad_anios === 'number'
      ? `${visit.fields.edad_anios} años`
      : 'Edad sin dato';
  return `${age} · EG ${String(visit.fields.eg_semanas ?? '—')}+${String(visit.fields.eg_dias ?? '—')} · ${laborPhase(visit.fields.dilatacion, visit.fields.fecha_hora_nacimiento)}`;
}

export function VisitScreen({
  open = getVisitServices,
}: {
  readonly open?: () => Promise<VisitServices>;
}) {
  const insets = useSafeAreaInsets();
  const { visitId } = useLocalSearchParams<{ visitId: string }>();
  const [visit, setVisit] = useState<Visit | null>(null);
  const [reviewScreen, setReviewScreen] = useState<ScreenId | null>(null);
  const [allowExit, setAllowExit] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const [message, setMessage] = useState('Preparando la visita…');
  const [busy, setBusy] = useState(false);
  const [delivery, setDelivery] = useState<{ id: string; label: string }>();
  const [drafts, setDrafts] = useState<Partial<Record<ScreenId, Capture>>>({});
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
        setDrafts({});
        setVisit(restored);
        setReviewScreen(null);
        setAllowExit(false);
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

  const storedVisitId = visit?.revision ? visit.id : undefined;
  useEffect(() => {
    const service = services.current;
    if (!storedVisitId || !service?.delivery) return;
    let active = true;
    const refresh = () => {
      void service
        .delivery()
        .then((rows) => {
          if (!active) return;
          const row = rows.find((entry) => entry.visitId === storedVisitId);
          setDelivery(row ? { id: storedVisitId, label: deliveryLabel(row) } : undefined);
        })
        .catch(() => {
          if (active) setDelivery({ id: storedVisitId, label: 'No disponible' });
        });
    };
    refresh();
    const unsubscribe = service.observeDelivery?.(refresh);
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [storedVisitId]);

  function keepDraft(screen: ScreenId, fields: Capture) {
    const draft = Object.fromEntries(
      formDefinitionsFor(visit?.ruleSetId).pantallas[screen].campos.map((name) => [
        name,
        fields[name] ?? null,
      ]),
    );
    setDrafts((previous) => ({ ...previous, [screen]: draft }));
  }

  function initialFor(screen: ScreenId): Capture {
    return { ...visit?.fields, ...drafts[screen] };
  }

  async function saveStep(fields: Capture, targetScreen?: ScreenId) {
    if (!visit || saving.current || !services.current) return;
    const screen = targetScreen ?? visit.screen;
    saving.current = true;
    setBusy(true);
    const owner = services.current;
    try {
      const input = Object.fromEntries(
        formDefinitionsFor(visit?.ruleSetId).pantallas[screen].campos.map((name) => [
          name,
          fields[name] ?? null,
        ]),
      );
      const result = await owner.save(visit, input, screen);
      if (services.current !== owner) return;
      if (result.kind === 'invalid') setMessage(result.evaluation.errors.join('\n'));
      else {
        setDrafts((previous) => {
          const remaining = { ...previous };
          delete remaining[screen];
          return remaining;
        });
        setVisit(result.visit);
        setReviewScreen(null);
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

  /** Solo abre el marcador con el número listo: no llama por su cuenta ni cierra la visita. */
  async function callHospitalPadrino() {
    try {
      await Linking.openURL(HOSPITAL_PADRINO.dialUrl);
    } catch {
      setMessage(`No se pudo abrir el teléfono. Marque ${HOSPITAL_PADRINO.phone} manualmente.`);
    }
  }

  async function closeCurrent(closure: VisitClosure) {
    if (!visit || !services.current || busy) return;
    setBusy(true);
    try {
      const updated = await services.current.closeVisit(visit, closure);
      setVisit(updated);
      setMessage('Cierre guardado en este dispositivo. Pendiente de sincronizar.');
    } catch {
      setMessage('No se pudo guardar el cierre. La visita conserva sus datos para reintentar.');
    } finally {
      setBusy(false);
    }
  }

  // Una visita guardada antes de la renumeración más allá de P-05 se presenta como ingreso
  // completo en modo consulta: conserva sus datos y no se edita en este bloque.
  const beyondScope = Boolean(visit && !isIntakeScreen(visit.screen));
  const intakeDone = Boolean(visit && (visit.completed || beyondScope));
  const currentScreen: ScreenId | undefined = visit
    ? beyondScope
      ? INTAKE_FLOW[INTAKE_FLOW.length - 1]
      : visit.screen
    : undefined;
  const noEligible =
    visit?.eligible === false && visit.completed && visit.closed === false && !beyondScope;
  const displayedScreen = reviewScreen ?? currentScreen;
  const stepIndex = INTAKE_FLOW.findIndex((step) => step === displayedScreen);
  const reviewing = Boolean(reviewScreen);
  const editingPrevious = Boolean(reviewing && visit && !visit.closed && !intakeDone);
  const previousScreen: ScreenId | null =
    visit && !visit.closed && stepIndex > 0 ? INTAKE_FLOW[stepIndex - 1] : null;

  function showStep(screen: ScreenId | null) {
    Keyboard.dismiss();
    setReviewScreen(screen === currentScreen ? null : screen);
    scroll.current?.scrollTo({ y: 0, animated: true });
  }
  function goBack() {
    if (busy || saving.current) return;
    if (previousScreen) showStep(previousScreen);
    else if (router.canGoBack()) router.back();
    else router.replace('/atencion-parto');
  }
  function goHome() {
    if (busy || saving.current) return;
    const leave = () => {
      Keyboard.dismiss();
      setAllowExit(true);
      router.replace('/dashboard');
    };
    const hasDraft = Object.keys(drafts).length > 0;
    if (hasDraft) {
      Alert.alert(
        '¿Volver al inicio?',
        'Los datos ya guardados se conservarán. Los cambios sin guardar de esta pantalla se perderán. Puedes cancelar y guardarlos antes de salir.',
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Salir sin guardar cambios', onPress: leave },
        ],
      );
      return;
    }
    leave();
  }
  function reviewNext() {
    if (!visit || busy) return;
    showStep(INTAKE_FLOW[stepIndex + 1] ?? null);
  }
  usePreventRemove(!allowExit && (busy || previousScreen !== null), ({ data, repeat }) => {
    if (data.action.type !== 'GO_BACK' && data.action.type !== 'POP') {
      setAllowExit(true);
      repeat();
      return;
    }
    goBack();
  });

  return (
    <ScrollView
      ref={scroll}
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
          icon="chevron-left"
          iconColor={colors.text}
          onPress={goBack}
          disabled={busy}
          testID="ap-previous-step"
          accessibilityLabel="Atrás"
          style={styles.backButton}
        />
        <Text style={styles.topBarTitle}>Atención al parto</Text>
        <Button icon="home-outline" testID="ap-go-home" disabled={busy} onPress={goHome}>
          Inicio
        </Button>
      </View>
      {delivery && delivery.id === storedVisitId ? (
        <Text style={styles.statusText} accessibilityLiveRegion="polite">
          Estado de envío: {delivery.label}
        </Text>
      ) : null}
      {/* HU-PROP-006 · «Módulos clínicos» oculto temporalmente por solicitud del usuario (2026-12-15).
          La ruta /atencion-parto/modulos y la sincronización se conservan. Para reactivar, quite este comentario.
          <Button onPress={() => router.push('/atencion-parto/modulos')} disabled={busy}>
            Módulos clínicos
          </Button> */}
      {visit ? (
        <View style={styles.contextCard}>
          <Text style={styles.contextLabel}>CONTEXTO DE LA ATENCIÓN</Text>
          <Text variant="titleMedium" style={styles.contextTitle} accessibilityRole="header">
            {visitHeading(visit)}
          </Text>
          {visit.fields.fecha_ingreso ? (
            <Text style={styles.contextDetail}>
              Ingreso: {formatDateTimeForDisplay(String(visit.fields.fecha_ingreso)) ?? 'Sin dato'}
            </Text>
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
      <Text
        style={[
          styles.statusText,
          message && !(reviewing && !editingPrevious) ? styles.statusBox : styles.statusEmpty,
        ]}
        accessibilityLiveRegion="polite"
      >
        {reviewing && !editingPrevious ? '' : message}
      </Text>
      {visit && !intakeDone && (
        <View
          style={reviewing ? styles.hidden : undefined}
          accessibilityElementsHidden={reviewing}
          importantForAccessibility={reviewing ? 'no-hide-descendants' : 'auto'}
        >
          <VisitStepForm
            ruleSetId={visit.ruleSetId}
            key={`${visit.id}-${visit.revision}`}
            screen={visit.screen}
            initial={initialFor(visit.screen)}
            busy={busy}
            onDraftChange={(fields) => keepDraft(visit.screen, fields)}
            onSave={(fields) => saveStep(fields)}
          />
        </View>
      )}
      {visit && displayedScreen && (reviewing || (intakeDone && !visit.closed && !noEligible)) ? (
        <View style={styles.reviewGroup}>
          <Text style={styles.contextDetail}>
            {editingPrevious ? 'Editar datos' : 'Consulta de datos guardados'}:{' '}
            {formDefinitionsFor(visit.ruleSetId).pantallas[displayedScreen].titulo}.
          </Text>
          <VisitStepForm
            ruleSetId={visit.ruleSetId}
            key={`review-${visit.id}-${displayedScreen}-${visit.revision}`}
            screen={displayedScreen}
            initial={initialFor(displayedScreen)}
            busy={busy}
            readOnly={!editingPrevious}
            onDraftChange={(fields) => keepDraft(displayedScreen, fields)}
            onSave={(fields) => saveStep(fields, displayedScreen)}
          />
          {reviewing && !editingPrevious ? (
            <>
              <Button testID="ap-review-next" disabled={busy} onPress={reviewNext}>
                Siguiente
              </Button>
            </>
          ) : null}
        </View>
      ) : null}
      {visit?.completed && noEligible && !reviewing ? (
        <View style={styles.resultCard}>
          <Text style={styles.resultText}>
            Resultado: No elegible. Al tocar «Entendido», el registro se cierra y sale de la lista
            de visitas activas.
          </Text>
          <Button
            variant="emergency"
            icon="phone"
            testID="ap-no-eligible-call"
            onPress={() => {
              void callHospitalPadrino();
            }}
          >
            Llamar a Hospital Padrino
          </Button>
          <Text style={styles.contactNumber} selectable testID="ap-no-eligible-phone">
            {HOSPITAL_PADRINO.phone}
          </Text>
          <Button
            mode="contained"
            disabled={busy}
            testID="ap-no-eligible-understood"
            onPress={() => {
              void closeCurrent({ kind: 'not-eligible' });
            }}
          >
            Entendido
          </Button>
        </View>
      ) : null}
      {visit?.closed ? (
        <Text style={styles.statusCard}>
          Cierre guardado en este dispositivo. Pendiente de sincronizar.
        </Text>
      ) : intakeDone && !noEligible ? (
        <Text style={styles.statusCard}>
          Ingreso inicial guardado. La visita permanece activa para consulta y cierre posterior.
        </Text>
      ) : null}
      {visit && !visit.closed ? <RegisteredDataSummary values={visit.fields} /> : null}
      <Button testID="ap-previous-step-footer" disabled={busy} onPress={goBack}>
        Atrás
      </Button>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  hidden: { display: 'none' },
  content: {
    flexGrow: 1,
    paddingHorizontal: designTokens.space.screen,
    gap: designTokens.space.md,
    backgroundColor: colors.background,
  },
  topBar: {
    minHeight: designTokens.control.minHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: designTokens.space.xs,
  },
  backButton: {
    width: designTokens.control.minHeight,
    height: designTokens.control.minHeight,
    margin: designTokens.space.none,
    borderRadius: designTokens.radius.button,
  },
  topBarTitle: { flex: 1, color: colors.text, fontSize: designTokens.typography.bodySize },
  contextCard: {
    gap: designTokens.space.xxs,
    paddingHorizontal: designTokens.space.lg,
    paddingVertical: designTokens.space.md,
    borderRadius: designTokens.radius.card,
    borderWidth: designTokens.border.thin,
    borderColor: colors.successBorder,
    backgroundColor: colors.successBackground,
  },
  contextLabel: {
    color: colors.success,
    fontFamily: designTokens.typography.bodyBold,
    fontSize: designTokens.typography.bodySize,
    lineHeight: designTokens.typography.bodyLine,
  },
  contextTitle: {
    color: colors.muted,
    fontFamily: designTokens.typography.body,
    fontSize: designTokens.typography.labelSize,
    lineHeight: designTokens.typography.noticeLine,
  },
  contextDetail: {
    color: colors.muted,
    fontSize: designTokens.typography.labelSize,
    lineHeight: designTokens.typography.noticeLine,
  },
  progressCard: {
    gap: designTokens.space.xs,
    padding: designTokens.space.md,
    borderRadius: designTokens.radius.card,
    backgroundColor: colors.surface,
    borderWidth: designTokens.border.thin,
    borderColor: colors.border,
  },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressTitle: {
    color: colors.text,
    fontFamily: designTokens.typography.bodyBold,
    fontSize: designTokens.typography.bodySize,
  },
  progressDetail: { color: colors.muted, fontSize: designTokens.typography.secondarySize },
  progressTrack: { flexDirection: 'row', gap: designTokens.space.tight },
  progressSegment: {
    height: designTokens.control.progress,
    flex: 1,
    borderRadius: designTokens.radius.bar,
    backgroundColor: colors.border,
  },
  progressSegmentDone: { backgroundColor: colors.primary },
  statusText: { color: colors.muted, fontSize: designTokens.typography.labelSize },
  statusEmpty: { position: 'absolute' },
  statusBox: {
    padding: designTokens.space.md,
    borderRadius: designTokens.radius.card,
    borderWidth: designTokens.border.thin,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    lineHeight: designTokens.typography.labelLine,
  },
  reviewGroup: { gap: designTokens.space.sm },
  resultCard: {
    gap: designTokens.space.sm,
    padding: designTokens.space.md,
    borderRadius: designTokens.radius.card,
    backgroundColor: colors.surface,
    borderWidth: designTokens.border.thin,
    borderColor: colors.border,
  },
  contactNumber: {
    color: colors.text,
    fontFamily: designTokens.typography.bodyBold,
    fontSize: designTokens.typography.bodySize,
    lineHeight: designTokens.typography.bodyLine,
    textAlign: 'center',
  },
  resultText: {
    color: colors.text,
    fontSize: designTokens.typography.bodySize,
    lineHeight: designTokens.typography.bodyLine,
  },
  statusCard: {
    padding: designTokens.space.lg,
    borderRadius: designTokens.radius.card,
    borderWidth: designTokens.border.thin,
    borderColor: colors.successBorder,
    backgroundColor: colors.successBackground,
    color: colors.success,
    lineHeight: designTokens.typography.noticeLine,
  },
});
