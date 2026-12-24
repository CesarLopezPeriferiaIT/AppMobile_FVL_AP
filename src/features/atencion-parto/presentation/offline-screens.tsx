/**
 * Delivery status and offline modules screens.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { useEffect, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Button } from '../../../shared/components/app-button';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, designTokens } from '../../../core/theme';
import type { OfflineModuleBundle } from '../domain/offline-module';
import type { VisitDelivery } from '../domain/sync-contract';
import { getVisitServices, type VisitServices } from '../infrastructure/visit-services';
import { visitAccessMessage } from './visit-access-message';
import { formatDateTimeForDisplay } from './date-only';

type Delivery = VisitDelivery & { readonly inProgress: boolean };

export function deliveryLabel(row: Delivery) {
  if (row.state === 'conflict') return 'Conflicto';
  if (row.state === 'rejected') return 'Rechazado';
  if (row.inProgress) return 'Enviando';
  if (row.state === 'failed') return 'Falló';
  if (row.state === 'sent') return 'Enviado';
  return 'Pendiente';
}

function useVisitService() {
  const [service, setService] = useState<VisitServices | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let open: VisitServices | undefined;
    void getVisitServices()
      .then((value) => {
        if (!active) return value.close();
        open = value;
        setService(value);
      })
      .catch((error: unknown) => {
        if (active) setError(visitAccessMessage(error));
      });
    return () => {
      active = false;
      void open?.close();
    };
  }, []);
  return { service, error };
}

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      contentContainerStyle={[
        styles.screen,
        {
          paddingTop: insets.top + designTokens.space.md,
          paddingBottom: insets.bottom + designTokens.space.md,
        },
      ]}
    >
      <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {children}
      <Button
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/atencion-parto'))}
      >
        Volver
      </Button>
      <Button icon="home-outline" onPress={() => router.replace('/dashboard')}>
        Inicio
      </Button>
    </ScrollView>
  );
}

export function VisitDeliveryScreen() {
  const { service, error } = useVisitService();
  const [rows, setRows] = useState<Delivery[]>([]);
  const [message, setMessage] = useState('Consultando operaciones…');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!service) return;
    let active = true;
    let revision = 0;
    const refresh = () => {
      const current = ++revision;
      void service
        .delivery()
        .then((entries) => {
          if (active && revision === current) {
            setRows(entries);
            setMessage(entries.length ? '' : 'Todavía no hay operaciones guardadas.');
          }
        })
        .catch(() => {
          if (active && revision === current)
            setMessage('No se pudo consultar el estado de envío.');
        });
    };
    refresh();
    const unsubscribe = service.observeDelivery(refresh);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [service]);
  return (
    <Frame title="Estado de envío">
      {error || message ? <Text accessibilityLiveRegion="polite">{error || message}</Text> : null}
      {rows.map((row) => (
        <View key={row.visitId} style={styles.card}>
          <Text variant="titleMedium">{deliveryLabel(row)}</Text>
          <Text>{formatDateTimeForDisplay(row.updatedAt) ?? 'Sin fecha'}</Text>
          <Text>
            {row.closed ? 'Visita cerrada en este dispositivo' : 'Visita activa'} · {row.remaining}{' '}
            por enviar
          </Text>
          {row.state === 'conflict' && (
            <Text>Hay cambios que requieren revisión. La atención permanece guardada.</Text>
          )}
          {row.state === 'rejected' && (
            <Text>
              El servidor no admitió estos cambios. La atención permanece guardada. Reintente el
              envío o contacte con soporte.
            </Text>
          )}
          {!row.inProgress && row.state === 'failed' && (
            <Text>El envío sigue pendiente. La atención permanece guardada.</Text>
          )}
          {!row.inProgress && row.state === 'pending' && (
            <Text>Atención guardada en el dispositivo. Envío pendiente.</Text>
          )}
          {!row.closed && (
            <Button onPress={() => router.push(`/atencion-parto/${row.visitId}`)}>
              Abrir visita
            </Button>
          )}
        </View>
      ))}
      {service?.syncPending && (
        <Button
          loading={busy}
          disabled={busy}
          onPress={async () => {
            setBusy(true);
            try {
              await service.retryRejected();
              await service.syncPending?.();
            } catch {
              setMessage('El envío sigue pendiente. La atención permanece guardada.');
            } finally {
              setBusy(false);
            }
          }}
        >
          Reintentar envío
        </Button>
      )}
    </Frame>
  );
}

export function OfflineModulesScreen() {
  const { service, error } = useVisitService();
  const [bundle, setBundle] = useState<OfflineModuleBundle | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [message, setMessage] = useState('Consultando módulos…');
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  const refreshing = useRef(false);
  useEffect(() => {
    if (!service) return;
    let active = true;
    const refresh = () => {
      if (refreshing.current) return;
      const current = ++sequence.current;
      void service
        .offlineModules()
        .then((value) => {
          if (active && current === sequence.current) {
            setBundle(value);
            setMessage(value ? '' : 'Conéctese para sincronizar este módulo.');
          }
        })
        .catch(() => {
          if (active && current === sequence.current) {
            setBundle(null);
            setMessage('No se pudo verificar la copia local.');
          }
        });
    };
    refresh();
    const timer = setInterval(refresh, 15_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [service]);
  const openModule = async (id: string) => {
    if (!service) return;
    try {
      const value = await service.offlineModules();
      setBundle(value);
      const available = value?.modules.some((module) => module.id === id);
      setSelected(available ? id : null);
      setMessage(available ? '' : 'Conéctese para sincronizar este módulo.');
    } catch {
      setBundle(null);
      setSelected(null);
      setMessage('No se pudo verificar la copia local.');
    }
  };
  const module = bundle?.modules.find((item) => item.id === selected);
  return (
    <Frame title="Módulos clínicos">
      {error || message ? <Text accessibilityLiveRegion="polite">{error || message}</Text> : null}
      {module ? (
        <View style={styles.card}>
          <Text variant="titleMedium">{module.title}</Text>
          <Text>Disponible sin conexión · Versión {module.version}</Text>
          {module.blocks.map((block, index) => {
            const key = `${module.id}-${index}`;
            if (block.kind === 'text') return <Text key={key}>{block.text}</Text>;
            if (block.kind === 'module')
              return (
                <Button key={key} onPress={() => void openModule(block.moduleId)}>
                  {block.label}
                </Button>
              );
            const image = bundle?.images.find((item) => item.contentId === block.contentId);
            return image ? (
              <Image
                key={key}
                source={{ uri: image.uri }}
                accessible
                accessibilityLabel={block.alt}
                style={styles.image}
                resizeMode="contain"
              />
            ) : null;
          })}
          <Button onPress={() => setSelected(null)}>Ver módulos</Button>
        </View>
      ) : (
        bundle?.modules.map((item) => (
          <Button key={item.id} mode="outlined" onPress={() => void openModule(item.id)}>
            {item.title}
          </Button>
        ))
      )}
      {service && (
        <Button
          loading={busy}
          disabled={busy}
          onPress={async () => {
            refreshing.current = true;
            setBusy(true);
            const current = ++sequence.current;
            try {
              const next = await service.downloadModules();
              if (current === sequence.current) {
                setBundle(next);
                setMessage('Módulos guardados en el dispositivo.');
              }
            } catch {
              const previous = await service.offlineModules().catch(() => null);
              if (current === sequence.current) {
                setBundle(previous);
                setMessage(
                  previous
                    ? 'No se completó la actualización. La copia anterior sigue disponible.'
                    : 'No se pudo sincronizar este módulo.',
                );
              }
            } finally {
              refreshing.current = false;
              setBusy(false);
            }
          }}
        >
          Sincronizar módulos
        </Button>
      )}
    </Frame>
  );
}

const styles = StyleSheet.create({
  screen: {
    gap: designTokens.space.md,
    paddingHorizontal: designTokens.space.screen,
    backgroundColor: colors.background,
    flexGrow: 1,
  },
  title: { color: colors.primary },
  card: {
    gap: designTokens.space.xs,
    padding: designTokens.space.md,
    backgroundColor: colors.surface,
    borderRadius: designTokens.radius.card,
    borderWidth: designTokens.border.thin,
    borderColor: colors.border,
  },
  image: { width: '100%', height: designTokens.control.moduleImage },
});
