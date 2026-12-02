/**
 * Timing of the launch screen. useMinimumDelay tells whether a minimum time
 * has passed since mounting; it only uses a timer, so it works without
 * connection. useLaunchScreen keeps the launch screen to the cold start: once
 * the first session status has resolved after the minimum, a flag that lives
 * as long as the app process stops it from showing again.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { useEffect, useState } from 'react';

// Vive mientras viva el proceso: solo un arranque en frío vuelve a empezar en false.
let hasLaunchFinished = false;

export const useMinimumDelay = (durationMs: number): boolean => {
  const [hasElapsed, setHasElapsed] = useState(durationMs <= 0);

  useEffect(() => {
    if (durationMs <= 0) {
      return undefined;
    }
    const timer = setTimeout(() => setHasElapsed(true), durationMs);
    return () => clearTimeout(timer);
  }, [durationMs]);

  return hasElapsed;
};

// La ruta index se vuelve a montar en cada cambio de estado de sesión; sin la bandera, cada montaje
// repetiría la pantalla inicial con su espera mínima.
export const useLaunchScreen = (isResolved: boolean, minimumMs: number): boolean => {
  const isLaunching = !hasLaunchFinished;
  const hasMinimumElapsed = useMinimumDelay(isLaunching ? minimumMs : 0);
  const isDone = isResolved && hasMinimumElapsed;

  useEffect(() => {
    if (isDone) {
      hasLaunchFinished = true;
    }
  }, [isDone]);

  return isLaunching && !isDone;
};

/** Starts over as a new process would; only tests call it. */
export const resetLaunchScreen = (): void => {
  hasLaunchFinished = false;
};
