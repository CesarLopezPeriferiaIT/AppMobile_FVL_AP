/**
 * Active visits screen with continuity, close state and sponsor hospital access.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { useCallback, useEffect, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Button } from '../../../shared/components/app-button';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, designTokens } from '../../../core/theme';
import type { Visit } from '../domain/visit';
import { laborPhase } from '../domain/visit';
import { PROTOCOL_LABEL, activeProtocols } from '../domain/protocol';
import { getVisitServices, type VisitServices } from '../infrastructure/visit-services';
import { visitAccessMessage } from './visit-access-message';
import { formatDateTimeForDisplay } from './date-only';
import { VisitClosureControls } from './visit-closure-controls';
import { PadrinoPanel } from './postpartum-screens';

function displayArrival(value: unknown): string {
  return typeof value === 'string' ? (formatDateTimeForDisplay(value) ?? 'Sin dato') : 'Sin dato';
}

function summarize(visit: Visit, now: number): string {
  const gestationalAge = `${String(visit.fields.eg_semanas ?? '—')}+${String(visit.fields.eg_dias ?? '—')}`;
  const age =
    typeof visit.fields.edad_anios === 'number'
      ? `${visit.fields.edad_anios} años`
      : 'Edad sin dato';
  const arrival = displayArrival(visit.fields.fecha_ingreso ?? visit.openedAt);
  const minutes = Math.max(
    0,
    Math.floor(
      (now - Date.parse((visit.fields.fecha_ingreso as string) ?? visit.openedAt)) / 60000,
    ),
  );
  return `${arrival} · ${age} · EG ${gestationalAge} · ${laborPhase(visit.fields.dilatacion, visit.fields.fecha_hora_nacimiento)} · ${minutes} min · ${visit.alerts?.length ?? 0} avisos`;
}

export function ActiveVisitsScreen({
  open = getVisitServices,
}: {
  readonly open?: () => Promise<VisitServices>;
}) {
  const insets = useSafeAreaInsets();
  const [visits, setVisits] = useState<Visit[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [message, setMessage] = useState('Preparando la visita…');
  const [services, setServices] = useState<VisitServices | null>(null);
  const syncPending = services?.syncPending;
  const [busyVisit, setBusyVisit] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [padrinoOpen, setPadrinoOpen] = useState(false);
  const loadDirectory = useCallback(
    async () => (await services?.offlineModules())?.directory ?? null,
    [services],
  );

  async function refresh(owner: VisitServices) {
    const list = await owner.list();
    setVisits(list);
    setMessage(list.length ? '' : 'Aún no hay visitas activas guardadas.');
  }

  useEffect(() => {
    let active = true;
    const clock = setInterval(() => setNow(Date.now()), 60_000);
    let current: VisitServices | undefined;
    void open()
      .then(async (value) => {
        current = value;
        if (!active) {
          await value.close();
          return;
        }
        setServices(value);
        await refresh(value);
      })
      .catch((error: unknown) => {
        if (active) setMessage(visitAccessMessage(error));
      });
    return () => {
      clearInterval(clock);
      active = false;
      setServices(null);
      void current?.close();
    };
  }, [open]);

  async function continuity(visit: Visit, stillInCare: boolean) {
    const owner = services;
    if (!owner || busyVisit) return;
    setBusyVisit(visit.id);
    try {
      if (stillInCare) await owner.confirmContinues(visit);
      else await owner.markClosePending(visit);
      await refresh(owner);
      setMessage(
        stillInCare
          ? 'Continuidad registrada en este dispositivo.'
          : 'Cierre pendiente. La visita sigue en la lista hasta registrar el desenlace.',
      );
    } catch {
      setMessage(
        'No se pudo guardar la respuesta. La visita conserva su último estado confirmado.',
      );
    } finally {
      setBusyVisit(null);
    }
  }

  async function closeVisit(visit: Visit, closure: Parameters<VisitServices['closeVisit']>[1]) {
    const owner = services;
    if (!owner || busyVisit) return;
    setBusyVisit(visit.id);
    try {
      await owner.closeVisit(visit, closure);
      await refresh(owner);
      setMessage('Cierre guardado en este dispositivo. Pendiente de sincronizar.');
    } catch (error) {
      setMessage(
        error instanceof Error && error.message === 'INVALID_CLOSURE_DATETIME'
          ? 'Registre una fecha y hora válida, no futura, para cerrar con un desenlace conocido.'
          : 'No se pudo cerrar la visita. Los datos siguen disponibles para corregir o reintentar.',
      );
    } finally {
      setBusyVisit(null);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: insets.top + designTokens.space.md,
          paddingBottom: insets.bottom + designTokens.space.lg,
        },
      ]}
    >
      <View style={styles.heading}>
        <Text style={styles.kicker}>ATENCIÓN AL PARTO</Text>
        <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">
          Visitas activas
        </Text>
      </View>
      <Button
        mode="contained"
        testID="ap-new-visit"
        onPress={() => router.push('/atencion-parto/new')}
      >
        Nueva visita
      </Button>
      {message ? (
        <Text style={styles.status} accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
      {visits.map((visit) => {
        const idleFor = now - Date.parse(visit.updatedAt);
        const needsContinuity = idleFor >= 12 * 60 * 60 * 1000;
        return (
          <View key={visit.id} style={styles.visitCard}>
            <Pressable
              accessibilityRole="button"
              testID={`ap-visit-${visit.id}`}
              onPress={() => router.push(`/atencion-parto/${visit.id}`)}
              style={({ pressed }) => [styles.visitButton, pressed && styles.pressed]}
            >
              <Text style={styles.visitText}>{summarize(visit, now)}</Text>
              <MaterialCommunityIcons name="chevron-right" size={24} color={colors.primary} />
            </Pressable>
            {activeProtocols(visit.protocols).map((protocol) => (
              <Text
                key={protocol.id}
                accessibilityRole="alert"
                style={styles.activeProtocol}
                testID={`ap-visit-protocol-${visit.id}`}
              >
                Protocolo activo: {PROTOCOL_LABEL[protocol.type]}
              </Text>
            ))}
            {visit.closeConfirmation === 'pending' ? (
              <Text testID={`ap-visit-close-pending-${visit.id}`} style={styles.pendingClose}>
                Cierre pendiente de confirmación
              </Text>
            ) : visit.closePending ? (
              <>
                <Text style={styles.question} accessibilityRole="alert">
                  Pendiente de cierre
                </Text>
                <VisitClosureControls
                  busy={busyVisit === visit.id}
                  onClose={(closure) => closeVisit(visit, closure)}
                />
              </>
            ) : needsContinuity ? (
              <>
                <Text style={styles.question}>¿La paciente sigue en atención?</Text>
                <Button
                  variant="primary"
                  disabled={busyVisit === visit.id}
                  testID={`ap-continuity-yes-${visit.id}`}
                  onPress={() => {
                    void continuity(visit, true);
                  }}
                >
                  Sí, sigue en atención
                </Button>
                <Button
                  variant="secondary"
                  disabled={busyVisit === visit.id}
                  testID={`ap-continuity-no-${visit.id}`}
                  onPress={() => {
                    void continuity(visit, false);
                  }}
                >
                  No, registrar desenlace
                </Button>
              </>
            ) : null}
          </View>
        );
      })}
      <Button
        icon="phone"
        mode="outlined"
        textColor={colors.critical}
        testID="ap-open-padrino"
        onPress={() => setPadrinoOpen(true)}
      >
        Llamar a Hospital Padrino
      </Button>
      {padrinoOpen ? (
        <PadrinoPanel
          visit={null}
          loadDirectory={loadDirectory}
          onClose={() => setPadrinoOpen(false)}
        />
      ) : null}
      {syncPending && (
        <Button
          mode="outlined"
          disabled={syncBusy}
          loading={syncBusy}
          onPress={async () => {
            setSyncBusy(true);
            try {
              await syncPending();
              setMessage('Sincronización completada.');
            } catch {
              setMessage('No se completó la sincronización. Los cambios pendientes se conservan.');
            } finally {
              setSyncBusy(false);
            }
          }}
        >
          Sincronizar pendientes
        </Button>
      )}
      <Button mode="outlined" onPress={() => router.push('/atencion-parto/envios')}>
        Estado de envío
      </Button>
      {/* HU-PROP-006 · «Módulos clínicos» oculto temporalmente por solicitud del usuario (2026-12-15).
          La ruta /atencion-parto/modulos y la sincronización se conservan. Para reactivar, quite este comentario.
          <Button mode="outlined" onPress={() => router.push('/atencion-parto/modulos')}>
            Módulos clínicos
          </Button> */}
      <Button onPress={() => router.back()}>Volver</Button>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  activeProtocol: { color: colors.critical, fontFamily: designTokens.typography.bodyBold },
  pendingClose: { color: colors.warning, fontFamily: designTokens.typography.bodyBold },
  content: {
    flexGrow: 1,
    paddingHorizontal: designTokens.space.screen,
    gap: designTokens.space.md,
    backgroundColor: colors.background,
  },
  heading: { gap: designTokens.space.xxs },
  kicker: {
    color: colors.muted,
    fontSize: designTokens.typography.secondarySize,
  },
  title: {
    color: colors.primary,
    fontSize: designTokens.typography.headingMobile,
    lineHeight: designTokens.typography.headingLine,
  },
  status: {
    padding: designTokens.space.lg,
    borderRadius: designTokens.radius.card,
    borderWidth: designTokens.border.thin,
    borderColor: colors.infoBorder,
    backgroundColor: colors.infoBackground,
    color: colors.info,
    lineHeight: designTokens.typography.noticeLine,
  },
  visitCard: {
    gap: designTokens.space.sm,
    padding: designTokens.space.md,
    borderRadius: designTokens.radius.card,
    backgroundColor: colors.surface,
    borderWidth: designTokens.border.thin,
    borderColor: colors.border,
  },
  visitButton: {
    minHeight: designTokens.control.button,
    flexDirection: 'row',
    alignItems: 'center',
    gap: designTokens.space.xs,
    padding: designTokens.space.sm,
    borderRadius: designTokens.radius.inner,
    backgroundColor: colors.background,
  },
  pressed: { backgroundColor: colors.selectedSurface },
  visitText: {
    flex: 1,
    color: colors.text,
    fontFamily: designTokens.typography.bodyMedium,
    fontSize: designTokens.typography.labelSize,
    lineHeight: designTokens.typography.noticeLine,
  },
  question: { color: colors.text, fontFamily: designTokens.typography.bodyBold },
});
