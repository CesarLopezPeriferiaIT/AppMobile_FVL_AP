import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button, Text, TextInput } from 'react-native-paper';
import { useLocalSearchParams, router } from 'expo-router';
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

export function VisitScreen({
  open = getVisitServices,
}: {
  readonly open?: () => Promise<VisitServices>;
}) {
  const { visitId } = useLocalSearchParams<{ visitId: string }>();
  const [visit, setVisit] = useState<Visit | null>(null);
  const [message, setMessage] = useState('Preparando la visita…');
  const [busy, setBusy] = useState(false);
  const [transferPreparation, setTransferPreparation] = useState(false);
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
        setTransferPreparation(false);
        setVisit(restored);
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

  return (
    <ScrollView contentContainerStyle={{ padding: 24, gap: 16 }}>
      {visit ? (
        <View style={{ gap: 4 }}>
          <Text variant="titleMedium" accessibilityRole="header">
            {visitHeading(visit)}
          </Text>
          {visit.fields.fecha_ingreso ? (
            <Text>Ingreso: {String(visit.fields.fecha_ingreso)}</Text>
          ) : null}
        </View>
      ) : null}
      <Text accessibilityLiveRegion="polite">{message}</Text>
      {bothEmergenciesPositive ? (
        <Text accessibilityRole="alert">
          Los dos tamizajes son positivos. Se guardaron ambas alertas. La priorización y navegación
          simultáneas requieren una instrucción clínica aprobada; la app conserva este paso sin
          alterar las respuestas.
        </Text>
      ) : null}
      {visit && !transferPreparation && !visit.completed && !bothEmergenciesPositive && (
        <VisitStepForm
          key={`${visit.id}-${visit.revision}`}
          screen={visit.screen}
          initial={visit.fields}
          busy={busy}
          onSave={(fields) => saveStep(fields)}
        />
      )}
      {visit?.screen === 'P-07' && !transferPreparation ? (
        <View style={{ gap: 8 }} accessibilityLabel="Resultado de clasificación obstétrica">
          <Text variant="titleMedium" accessibilityRole="header">
            Clasificación de ingreso
          </Text>
          <Text>
            {typeof visit.fields.clasificacion === 'string'
              ? visit.fields.clasificacion
              : 'Sin clasificación calculada con los datos y reglas disponibles.'}
          </Text>
          {visit.guidance?.map((guidance, index) => (
            <Text key={`${index}-${guidance}`}>{guidance}</Text>
          ))}
        </View>
      ) : null}
      {transferPreparation && visit?.screen === 'P-09' && !visit.closed ? (
        <View testID="ap-transfer-preparation-screen" style={{ gap: 12 }}>
          <Text variant="headlineSmall" accessibilityRole="header">
            P-25 · Preparación de remisión
          </Text>
          <Text>Desenlace: Remisión (precargado; pendiente de confirmación).</Text>
          <Text>
            Esta pantalla prepara el registro. No confirma que el traslado se realizó ni cierra la
            visita.
          </Text>
          <Text>
            Las consideraciones y referencias institucionales aprobadas no están disponibles en esta
            sesión. No se muestra un contacto sin verificar.
          </Text>
          <Button
            mode="outlined"
            testID="ap-return-to-hemorrhage-protocol"
            onPress={() => setTransferPreparation(false)}
          >
            Volver al protocolo de hemorragia
          </Button>
        </View>
      ) : null}
      {visit?.screen === 'P-09' && !visit.closed && !transferPreparation ? (
        <Button
          mode="outlined"
          disabled={busy}
          testID="ap-open-transfer-preparation"
          onPress={() => setTransferPreparation(true)}
        >
          Registrar traslado
        </Button>
      ) : null}
      {visit?.completed && noEligible ? (
        <View style={{ gap: 12 }}>
          <Text>
            Resultado: No elegible. Al tocar «Entendido», el registro se cierra y sale de la lista
            de visitas activas.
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
      {visit?.completed && emergencyScreen && !transferPreparation ? (
        <View style={{ gap: 12 }}>
          {screenNote ? <Text>{screenNote}</Text> : null}
          <Text>
            La emergencia queda abierta y la visita permanece activa hasta registrar la remisión.
          </Text>
          <TextInput
            label="Hora de salida del traslado"
            placeholder="AAAA-MM-DDTHH:mm:ssZ"
            value={closureAt}
            disabled={busy}
            testID="ap-emergency-referral-time"
            onChangeText={setClosureAt}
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
          <Text>
            Directorio institucional vigente no disponible en esta sesión. No se muestra un contacto
            sin verificar.
          </Text>
        </View>
      ) : null}
      {visit?.closed ? (
        <Text>Cierre guardado en este dispositivo. Pendiente de sincronizar.</Text>
      ) : visit?.completed && !noEligible && !emergencyScreen && !transferPreparation ? (
        <Text>
          Ingreso inicial guardado. La visita permanece activa para consulta y cierre posterior.
        </Text>
      ) : null}
      {visit &&
        !visit.closed &&
        !transferPreparation &&
        Object.entries(visit.fields).map(([field, value]) => (
          <Text key={field}>
            {field}: {String(value ?? 'Sin dato')}
          </Text>
        ))}
      <Button disabled={busy} onPress={() => router.back()}>
        Volver
      </Button>
    </ScrollView>
  );
}
