/**
 * Reusable trigger for "now is a good moment to sync": the network came back
 * or the app returned to the foreground. Any feature (the session today, the
 * outbox tomorrow) subscribes a task; each event runs it at most once and
 * never more often than the minimum interval, to save battery.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export type SyncTriggerReason = 'network-restored' | 'app-foreground';

export type SyncTriggerListener = (reason: SyncTriggerReason) => void;

export type SyncTriggerSource = {
  readonly subscribe: (listener: SyncTriggerListener) => () => void;
};

// Cambiar de red o de app genera ráfagas de eventos; 30 s entre intentos evita despertar la radio en cada uno.
export const SYNC_TRIGGER_MIN_INTERVAL_MS = 30_000;

export type ThrottledSyncDeps = {
  readonly source: SyncTriggerSource;
  readonly run: (reason: SyncTriggerReason) => Promise<unknown>;
  readonly now: () => number;
  readonly minIntervalMs?: number;
};

export const startThrottledSync = ({
  source,
  run,
  now,
  minIntervalMs = SYNC_TRIGGER_MIN_INTERVAL_MS,
}: ThrottledSyncDeps): (() => void) => {
  let lastAttemptAt: number | null = null;
  let running = false;
  return source.subscribe((reason) => {
    if (running || (lastAttemptAt !== null && now() - lastAttemptAt < minIntervalMs)) {
      return;
    }
    running = true;
    lastAttemptAt = now();
    void run(reason)
      .catch(() => undefined)
      .finally(() => {
        running = false;
      });
  });
};
