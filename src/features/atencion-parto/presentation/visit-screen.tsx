/**
 * Main visit screen that routes each step of the care flow.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { LaborReview } from './labor-review';
import { PartogramScreen } from './partogram-screen';
import {
  ExpulsiveScreen,
  MonitoringScreen,
  ProgressPanel,
  ProlapseScreen,
  ProtocolBanner,
  useClinicalNow,
} from './intrapartum-screens';
import type { IntrapartumAction } from '../application/intrapartum';
import type { LaborAction } from '../application/partogram';
import { laborDestination } from '../domain/partogram';
import { useCallback, useEffect, useRef, useState } from 'react';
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
import { INTAKE_FLOW } from '../domain/intake-flow';
import { isVisitLocked, laborPhase } from '../domain/visit';
import { HOSPITAL_PADRINO } from '../domain/hospital-padrino';
import { activeParameters } from '../infrastructure/active-parameters';
import {
  ContraceptionScreen,
  DischargeScreen,
  PadrinoPanel,
  PlacentaScreen,
  postpartumErrorMessage,
} from './postpartum-screens';
import type { VisitClosure } from '../application/visit-lifecycle';
import { getVisitServices, type VisitServices } from '../infrastructure/visit-services';
import { formDefinitionsFor } from '../infrastructure/rules-adapter';
import { VisitStepForm } from './visit-step-form';
import { visitAccessMessage } from './visit-access-message';
import { deliveryLabel } from './offline-screens';
import { formatDateTimeForDisplay } from './date-only';
import { DateOnlyField } from './date-only-field';
import { RegisteredDataSummary } from './registered-data-summary';
import { intrapartumRecordsOf } from './intrapartum-records';

function visitHeading(visit: Visit): string {
  const age =
    typeof visit.fields.edad_anios === 'number'
      ? `${visit.fields.edad_anios} años`
      : 'Edad sin dato';
  return `${age} · EG ${String(visit.fields.eg_semanas ?? '—')}+${String(visit.fields.eg_dias ?? '—')} · ${laborPhase(visit.fields.dilatacion, visit.fields.fecha_hora_nacimiento)}`;
}

// Source: Variables clínicas v3, section A. Instructions are displayed, not recorded as performed.
const HEMORRHAGE_GUIDANCE = [
  {
    title: 'Evaluación primaria',
    text: 'Vía aérea libre; respiración y saturación de oxígeno; dos accesos venosos calibre 16 a 18; signos vitales y estado de conciencia. Valore signos de choque: pulso rápido, presión baja, palidez, llenado capilar lento y confusión.',
  },
  {
    title: 'Precaución antes del examen',
    text: 'Ante sospecha de placenta previa, no realice tacto vaginal ni espéculo antes de ubicar la placenta por ecografía abdominal. En abruptio, el equipo tratante puede considerar el tacto.',
  },
  {
    title: 'Evaluación y causas posibles',
    text: 'Indague cantidad, color e inicio del sangrado, dolor abdominal y antecedentes. Examine sin tacto; ausculte al bebé con frecuencia. Causas posibles: placenta previa, desprendimiento de placenta, ruptura del útero y causas locales del cuello uterino.',
  },
  {
    title: 'Estabilización y traslado',
    text: 'Líquidos por la vena según el estado; oxígeno a alto flujo si hay choque o compromiso del bebé; posición sobre el lado izquierdo y muestras según disponibilidad. Con trauma abdominal, sospeche desprendimiento aunque sangre poco. Documente Rh negativo para el hospital receptor sin retrasar el traslado urgente a mayor nivel.',
  },
] as const;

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
  const clinicalNow = useClinicalNow();
  const scroll = useRef<ScrollViewInstance>(null);
  const partogramY = useRef(0);
  const [message, setMessage] = useState('Preparando la visita…');
  const [busy, setBusy] = useState(false);
  const [padrinoOpen, setPadrinoOpen] = useState(false);
  // HU-33: el contacto sale de la copia local de Contenidos de la sede.
  const loadDirectory = useCallback(
    async () => (await services.current?.offlineModules())?.directory ?? null,
    [],
  );
  const [partogramDirty, setPartogramDirty] = useState(false);
  const [delivery, setDelivery] = useState<{ id: string; label: string }>();
  const [closureAt, setClosureAt] = useState('');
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
        setClosureAt(
          typeof restored?.fields.hora_salida_traslado === 'string'
            ? restored.fields.hora_salida_traslado
            : '',
        );
        setMessage(
          restored
            ? (restored.alerts?.join('\n') ?? '')
            : 'La visita no está disponible para esta cuenta.',
        );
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

  async function saveStep(fields: Capture, targetScreen?: ScreenId, prepareReferral?: boolean) {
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
      const result = prepareReferral
        ? await owner.save(visit, input, screen, true)
        : await owner.save(visit, input, screen);
      if (services.current !== owner) return;
      if (result.kind === 'invalid') {
        setMessage(result.evaluation.errors.join('\n'));
        return false;
      } else {
        setDrafts((previous) => {
          const remaining = { ...previous };
          delete remaining[screen];
          return remaining;
        });
        setVisit(result.visit);
        setReviewScreen(null);
        if (typeof result.visit.fields.hora_salida_traslado === 'string') {
          setClosureAt(result.visit.fields.hora_salida_traslado);
        }
        setMessage(
          [
            'Guardado en este dispositivo. Pendiente de sincronizar.',
            ...result.evaluation.alerts,
          ].join('\n'),
        );
        return true;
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
    if (!visit || isVisitLocked(visit) || !services.current || busy || saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const updated = await services.current.closeVisit(visit, closure);
      setVisit(updated);
      setMessage('Cierre guardado en este dispositivo. Pendiente de confirmación del servidor.');
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      setMessage(
        postpartumErrorMessage(code) ??
          (code === 'INVALID_CLOSURE_DATETIME'
            ? 'Registre una fecha y hora válida, no futura, para confirmar la remisión.'
            : 'No se pudo guardar el cierre. La visita conserva sus datos para reintentar.'),
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function runLabor(action: LaborAction): Promise<boolean> {
    const owner = services.current;
    if (!visit || !owner || saving.current) return false;
    saving.current = true;
    setBusy(true);
    try {
      const next = await owner.labor(visit, action);
      if (services.current !== owner) return false;
      setVisit(next);
      setPartogramDirty(false);
      setReviewScreen(null);
      if (visit.screen !== next.screen) scroll.current?.scrollTo({ y: 0, animated: true });
      setMessage('Guardado en este dispositivo. Pendiente de sincronizar.');
      return true;
    } catch (error) {
      setMessage(
        error instanceof Error && error.message === 'INVALID_TAKE_TIME'
          ? 'Registre una fecha y hora válida, no futura, para la toma.'
          : 'No se pudo guardar el cambio. Conserva los datos y reintenta.',
      );
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function runIntrapartum(action: IntrapartumAction): Promise<boolean> {
    const owner = services.current;
    if (!visit || !owner || saving.current) return false;
    saving.current = true;
    setBusy(true);
    try {
      const next = await owner.intrapartum(visit, action);
      if (services.current !== owner) return false;
      setVisit(next);
      setReviewScreen(null);
      if (visit.screen !== next.screen) scroll.current?.scrollTo({ y: 0, animated: true });
      setMessage('Guardado en este dispositivo. Pendiente de sincronizar.');
      return true;
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      setMessage(
        postpartumErrorMessage(code) ??
          (code === 'BIRTH_TIME_REQUIRED'
            ? 'Complete este campo para continuar.'
            : code === 'INVALID_FACT_TIME' || code === 'INVALID_BIRTH_TIME'
              ? 'La fecha no puede ser posterior a hoy.'
              : 'No se pudo guardar el cambio. Conserva los datos y reintenta.'),
      );
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function prepareTransfer() {
    if (!visit || busy || reviewScreen) return;
    await saveStep(initialFor('P-09'), 'P-09', true);
  }

  const transferPreparation = visit?.screen === 'P-25' && !isVisitLocked(visit);
  const bothEmergenciesPositive =
    visit?.screen === 'P-06' &&
    visit.fields.sangrado_tamizaje === true &&
    visit.fields.prolapso_tamizaje === true;
  const extendedLabor =
    visit &&
    ['P-14', 'P-15', 'P-16', 'P-17', 'P-18', 'P-20', 'P-21', 'P-23', 'P-24'].includes(visit.screen);
  const emergencyScreen =
    visit?.screen === 'P-09' || visit?.screen === 'P-22' || visit?.screen === 'P-25';
  const noEligible =
    visit?.eligible === false &&
    visit.completed &&
    !isVisitLocked(visit) &&
    visit.fields.emergencia_abierta !== true;
  const screenNote = visit
    ? formDefinitionsFor(visit.ruleSetId).pantallas[visit.screen]?.nota
    : undefined;
  const transferAt =
    closureAt ||
    (typeof visit?.fields.hora_salida_traslado === 'string'
      ? visit.fields.hora_salida_traslado
      : '');
  const displayedScreen = reviewScreen ?? visit?.screen;
  const stepIndex = displayedScreen
    ? INTAKE_FLOW.indexOf(displayedScreen as (typeof INTAKE_FLOW)[number])
    : -1;
  const reviewing = Boolean(reviewScreen);
  const showNoEligible = Boolean(visit?.completed && noEligible && !reviewing);
  const editingPrevious = Boolean(
    reviewing &&
    visit &&
    !isVisitLocked(visit) &&
    !visit.completed &&
    INTAKE_FLOW.some((step) => step === visit.screen),
  );
  const previousScreen: ScreenId | null =
    visit && !isVisitLocked(visit)
      ? stepIndex > 0
        ? INTAKE_FLOW[stepIndex - 1]
        : displayedScreen === 'P-09' || displayedScreen === 'P-22'
          ? 'P-06'
          : null
      : null;

  function showStep(screen: ScreenId | null) {
    Keyboard.dismiss();
    setReviewScreen(screen === visit?.screen ? null : screen);
    scroll.current?.scrollTo({ y: 0, animated: true });
  }
  function goBack() {
    if (busy || saving.current) return;
    if (transferPreparation) {
      void returnToProtocol();
      return;
    }
    if (previousScreen) showStep(previousScreen);
    else if (router.canGoBack()) router.back();
    else router.replace('/atencion-parto');
  }

  async function returnToProtocol() {
    const owner = services.current;
    if (!visit || !owner || saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const updated =
        visit.fields.origen_egreso === 'P-23' || visit.fields.origen_egreso === 'P-24'
          ? await owner.intrapartum(visit, { kind: 'back-to-postpartum' })
          : typeof visit.fields.origen_remision === 'string'
            ? await owner.intrapartum(visit, { kind: 'return-from-referral' })
            : await owner.returnToHemorrhage(visit);
      if (services.current === owner) setVisit(updated);
    } catch {
      if (services.current === owner) setMessage('No se pudo volver al protocolo. Reintente.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  function viewRecord(key: string) {
    if (key === 'partograma') scroll.current?.scrollTo({ y: partogramY.current, animated: true });
  }
  function goHome() {
    if (busy || saving.current) return;
    const leave = () => {
      Keyboard.dismiss();
      setAllowExit(true);
      router.replace('/dashboard');
    };
    const hasDraft =
      partogramDirty ||
      Object.keys(drafts).length > 0 ||
      Boolean(
        closureAt &&
        closureAt !== visit?.fields.hora_salida_traslado &&
        !(visit && isVisitLocked(visit)),
      );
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
    const next =
      displayedScreen === 'P-06' && emergencyScreen ? visit.screen : INTAKE_FLOW[stepIndex + 1];
    showStep(next ?? null);
  }
  usePreventRemove(
    !allowExit && (busy || transferPreparation || previousScreen !== null),
    ({ data, repeat }) => {
      if (data.action.type !== 'GO_BACK' && data.action.type !== 'POP') {
        setAllowExit(true);
        repeat();
        return;
      }
      goBack();
    },
  );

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
      {showNoEligible ? null : (
        <Button
          icon="phone"
          textColor={colors.critical}
          disabled={busy}
          testID="ap-open-padrino"
          onPress={() => setPadrinoOpen(true)}
        >
          Llamar a Hospital Padrino
        </Button>
      )}
      {padrinoOpen ? (
        <PadrinoPanel
          visit={visit}
          loadDirectory={loadDirectory}
          record={async (reason, number) =>
            runIntrapartum({ kind: 'call-attempt', reason, number })
          }
          onClose={() => setPadrinoOpen(false)}
        />
      ) : null}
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
      {bothEmergenciesPositive && !reviewing ? (
        <Text style={styles.criticalNotice} accessibilityRole="alert">
          Los dos tamizajes son positivos. Se guardaron ambas alertas. La priorización y navegación
          simultáneas requieren una instrucción clínica aprobada; la app conserva este paso sin
          alterar las respuestas.
        </Text>
      ) : null}
      {visit && !reviewing && !transferPreparation ? (
        <ProtocolBanner
          visit={visit}
          now={clinicalNow}
          busy={busy}
          onOpen={(type) => {
            if (type === 'reanimacion_fetal' && visit.screen !== 'P-21')
              void runIntrapartum({ kind: 'open', screen: 'P-21' });
            else scroll.current?.scrollTo({ y: 0, animated: true });
          }}
          onTransfer={() => void runIntrapartum({ kind: 'referral', origin: 'protocolo' })}
        />
      ) : null}
      {visit?.screen === 'P-22' && !isVisitLocked(visit) && !reviewing && !transferPreparation ? (
        <ProlapseScreen visit={visit} busy={busy} now={clinicalNow} run={runIntrapartum} />
      ) : null}
      {visit?.screen === 'P-09' && !isVisitLocked(visit) && !reviewing && !transferPreparation ? (
        <View style={styles.resultCard} accessibilityLabel="Protocolo de hemorragia anteparto">
          <Text style={styles.progressTitle} accessibilityRole="header">
            Hemorragia anteparto
          </Text>
          {typeof visit.fields.fecha_inicio_emergencia === 'string' ? (
            <Text style={styles.contextDetail}>
              Apertura del protocolo:{' '}
              {formatDateTimeForDisplay(visit.fields.fecha_inicio_emergencia)}
            </Text>
          ) : null}
          <Text style={styles.criticalNotice}>
            Solicite ayuda e inicie el traslado urgente sin esperar diagnóstico. Consulte el
            directorio institucional vigente para contactar a Hospital Padrino.
          </Text>
          {HEMORRHAGE_GUIDANCE.map((section) => (
            <View key={section.title} style={styles.protocolSection}>
              <Text style={styles.progressTitle}>{section.title}</Text>
              <Text style={styles.resultText}>{section.text}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {visit &&
        !extendedLabor &&
        !transferPreparation &&
        !visit.completed &&
        !(visit.screen === 'P-22' && !reviewing) &&
        !bothEmergenciesPositive && (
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
              onSave={async (fields) => {
                await saveStep(fields);
              }}
            />
          </View>
        )}
      {visit &&
      displayedScreen &&
      !transferPreparation &&
      (reviewing ||
        (visit.completed && !isVisitLocked(visit) && !noEligible && !emergencyScreen)) ? (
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
            onSave={async (fields) => {
              await saveStep(fields, displayedScreen);
            }}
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
      {visit?.screen === 'P-07' && !reviewing && !transferPreparation ? (
        <View
          style={[
            styles.resultCard,
            visit.fields.clasificacion === 'Rojo'
              ? styles.classificationRed
              : visit.fields.clasificacion === 'Amarillo'
                ? styles.classificationYellow
                : visit.fields.clasificacion === 'Verde'
                  ? styles.classificationGreen
                  : undefined,
          ]}
          accessibilityLabel="Resultado de clasificación obstétrica"
        >
          <Text style={styles.progressTitle} accessibilityRole="header">
            Clasificación de ingreso
          </Text>
          <Text style={styles.resultText}>
            {typeof visit.fields.clasificacion === 'string'
              ? visit.fields.clasificacion
              : 'Complete los datos de clasificación.'}
          </Text>
          {visit.guidance?.map((guidance, index) => (
            <Text key={`${index}-${guidance}`} style={styles.resultText}>
              {guidance}
            </Text>
          ))}
        </View>
      ) : null}
      {visit?.screen === 'P-09' && !reviewing && !isVisitLocked(visit) && !transferPreparation ? (
        <Button
          mode="contained"
          testID="ap-open-transfer-preparation"
          disabled={busy}
          onPress={() => {
            void prepareTransfer();
          }}
        >
          Registrar traslado
        </Button>
      ) : null}
      {transferPreparation && visit ? (
        <DischargeScreen
          key={`discharge-${visit.id}-${visit.revision}`}
          visit={visit}
          busy={busy}
          now={clinicalNow}
          params={activeParameters()}
          close={closeCurrent}
          back={goBack}
        />
      ) : null}
      {visit?.screen === 'P-07' &&
        visit.completed &&
        !reviewing &&
        !isVisitLocked(visit) &&
        laborDestination(visit) !== 'blocked' && (
          <Button
            testID="ap-continue-labor"
            mode="contained"
            disabled={busy}
            onPress={() => void runLabor({ kind: 'review' })}
          >
            Continuar
          </Button>
        )}
      {visit &&
        extendedLabor &&
        !isVisitLocked(visit) &&
        (visit.screen === 'P-18' ? (
          <>
            <View
              onLayout={(event) => {
                partogramY.current = event.nativeEvent.layout.y;
              }}
            >
              <PartogramScreen
                visit={visit}
                busy={busy}
                run={runLabor}
                onDirty={setPartogramDirty}
              />
            </View>
            <ProgressPanel visit={visit} busy={busy} now={clinicalNow} run={runIntrapartum} />
          </>
        ) : visit.screen === 'P-20' ? (
          <ExpulsiveScreen visit={visit} busy={busy} now={clinicalNow} run={runIntrapartum} />
        ) : visit.screen === 'P-21' ? (
          <MonitoringScreen visit={visit} busy={busy} now={clinicalNow} run={runIntrapartum} />
        ) : visit.screen === 'P-23' ? (
          <PlacentaScreen
            visit={visit}
            busy={busy}
            now={clinicalNow}
            run={runIntrapartum}
            params={activeParameters()}
          />
        ) : visit.screen === 'P-24' ? (
          <ContraceptionScreen
            visit={visit}
            busy={busy}
            now={clinicalNow}
            run={runIntrapartum}
            params={activeParameters()}
          />
        ) : (
          <LaborReview
            key={visit.screen}
            visit={visit}
            busy={busy}
            run={runLabor}
            onDirty={setPartogramDirty}
            closeObservation={() => void closeCurrent({ kind: 'observation' })}
          />
        ))}
      {showNoEligible ? (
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
      {visit?.completed &&
      !isVisitLocked(visit) &&
      emergencyScreen &&
      !reviewing &&
      !transferPreparation ? (
        <View style={styles.resultCard}>
          {screenNote ? <Text style={styles.contextDetail}>{screenNote}</Text> : null}
          <Text style={styles.resultText}>
            La emergencia queda abierta y la visita permanece activa hasta registrar la remisión.
          </Text>
          <DateOnlyField
            label="Fecha y hora de salida del traslado"
            value={transferAt || null}
            disabled={busy}
            includeTime
            testID="ap-emergency-referral-time"
            pickerTitle="Seleccione fecha y hora del traslado"
            onChange={setClosureAt}
          />
          <Button
            mode="contained"
            disabled={busy || !transferAt}
            testID="ap-emergency-close-referral"
            onPress={() => {
              void closeCurrent({ kind: 'referral', at: transferAt });
            }}
          >
            Registrar remisión y cerrar
          </Button>
          <Text style={styles.contextDetail}>
            Consulte el directorio institucional vigente para contactar a Hospital Padrino.
          </Text>
        </View>
      ) : null}
      {visit?.closed ? (
        <Text style={styles.statusCard}>Cierre confirmado por el servidor.</Text>
      ) : visit?.closeConfirmation === 'pending' ? (
        <Text style={styles.statusCard} testID="ap-close-pending-confirmation">
          Cierre pendiente de confirmación. La visita sigue en la lista hasta recibir el acuse del
          servidor; no admite cambios.
        </Text>
      ) : visit?.completed && !noEligible && !emergencyScreen ? (
        <Text style={styles.statusCard}>
          Ingreso inicial guardado. La visita permanece activa para consulta y cierre posterior.
        </Text>
      ) : null}
      {visit && !isVisitLocked(visit) && !transferPreparation ? (
        <RegisteredDataSummary
          values={visit.fields}
          records={intrapartumRecordsOf(visit, Boolean(extendedLabor) && visit.screen === 'P-18')}
          onRecordAction={viewRecord}
        />
      ) : null}
      <Button testID="ap-previous-step-footer" disabled={busy} onPress={goBack}>
        Atrás
      </Button>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  protocolSection: { gap: designTokens.space.xs },
  classificationRed: { borderColor: colors.critical, backgroundColor: colors.criticalBackground },
  classificationYellow: { borderColor: colors.warning, backgroundColor: colors.warningBackground },
  classificationGreen: { borderColor: colors.success, backgroundColor: colors.successBackground },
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
  criticalNotice: {
    padding: designTokens.space.md,
    borderRadius: designTokens.radius.card,
    borderWidth: designTokens.border.thin,
    borderColor: colors.critical,
    backgroundColor: colors.criticalBackground,
    color: colors.critical,
    fontSize: designTokens.typography.bodySize,
    lineHeight: designTokens.typography.bodyLine,
  },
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
