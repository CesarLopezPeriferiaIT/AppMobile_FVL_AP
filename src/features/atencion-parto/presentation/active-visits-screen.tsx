import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { router } from 'expo-router';
import type { Visit } from '../domain/visit';
import { laborPhase } from '../domain/visit';
import { getVisitServices, type VisitServices } from '../infrastructure/visit-services';
import { visitAccessMessage } from './visit-access-message';
import { VisitClosureControls } from './visit-closure-controls';

function displayArrival(value: unknown): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return 'Sin dato';
  return new Date(value).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' });
}

function summarize(visit: Visit, now: number): string {
  const gestationalAge = `${String(visit.fields.eg_semanas ?? '—')}+${String(visit.fields.eg_dias ?? '—')}`;
  const age = typeof visit.fields.edad_anios === 'number' ? `${visit.fields.edad_anios} años` : 'Edad sin dato';
  const arrival = displayArrival(visit.fields.fecha_ingreso ?? visit.openedAt);
  const minutes = Math.max(0, Math.floor((now - Date.parse(visit.fields.fecha_ingreso as string ?? visit.openedAt)) / 60000));
  return `${arrival} · ${age} · EG ${gestationalAge} · ${laborPhase(visit.fields.dilatacion, visit.fields.fecha_hora_nacimiento)} · ${minutes} min · ${visit.alerts?.length ?? 0} avisos`;
}

export function ActiveVisitsScreen({
  open = getVisitServices,
}: {
  readonly open?: () => Promise<VisitServices>;
}) {
  const [visits, setVisits] = useState<Visit[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [message, setMessage] = useState('Preparando la visita…');
  const [services, setServices] = useState<VisitServices | null>(null);
  const [syncPending, setSyncPending] = useState<VisitServices['syncPending']>();
  const [busyVisit, setBusyVisit] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);

  async function refresh(owner: VisitServices) {
    const list = await owner.list();
    setVisits(list);
    setMessage(list.length ? '' : 'Aún no hay visitas activas guardadas.');
  }

  useEffect(() => {
    let active = true;
    setSyncPending(undefined);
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
        setSyncPending(() => value.syncPending);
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
      setMessage(stillInCare
        ? 'Continuidad registrada en este dispositivo.'
        : 'Cierre pendiente. La visita sigue en la lista hasta registrar el desenlace.');
    } catch {
      setMessage('No se pudo guardar la respuesta. La visita conserva su último estado confirmado.');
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
      setMessage(error instanceof Error && error.message === 'INVALID_CLOSURE_DATETIME'
        ? 'Registre una fecha y hora válida, no futura, para cerrar con un desenlace conocido.'
        : 'No se pudo cerrar la visita. Los datos siguen disponibles para corregir o reintentar.');
    } finally {
      setBusyVisit(null);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 24, gap: 16 }}>
      <Text variant="headlineSmall" accessibilityRole="header">
        Visitas activas
      </Text>
      <Text accessibilityLiveRegion="polite">{message}</Text>
      {visits.map((visit) => {
        const idleFor = now - Date.parse(visit.updatedAt);
        const needsContinuity = idleFor >= 12 * 60 * 60 * 1000;
        return (
          <View key={visit.id} style={{ gap: 8, paddingVertical: 8 }}>
            <Button
              testID={`ap-visit-${visit.id}`}
              onPress={() => router.push(`/atencion-parto/${visit.id}`)}
            >
              {summarize(visit, now)}
            </Button>
            {visit.closePending ? (
              <>
                <Text accessibilityRole="alert">Pendiente de cierre</Text>
                <VisitClosureControls
                  busy={busyVisit === visit.id}
                  onClose={(closure) => closeVisit(visit, closure)}
                />
              </>
            ) : needsContinuity ? (
              <>
                <Text>¿La paciente sigue en atención?</Text>
                <Button
                  disabled={busyVisit === visit.id}
                  testID={`ap-continuity-yes-${visit.id}`}
                  onPress={() => { void continuity(visit, true); }}
                >
                  Sí, sigue en atención
                </Button>
                <Button
                  disabled={busyVisit === visit.id}
                  testID={`ap-continuity-no-${visit.id}`}
                  onPress={() => { void continuity(visit, false); }}
                >
                  No, registrar desenlace
                </Button>
              </>
            ) : null}
          </View>
        );
      })}
      <Button
        mode="contained"
        testID="ap-new-visit"
        onPress={() => router.push('/atencion-parto/new')}
      >
        Nueva visita
      </Button>
      {syncPending && (
        <Button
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
      <Button onPress={() => router.back()}>Volver</Button>
    </ScrollView>
  );
}
