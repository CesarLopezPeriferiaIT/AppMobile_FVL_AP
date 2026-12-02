/**
 * Wraps an async task so concurrent callers share the same in-flight run
 * instead of starting it again.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export const singleFlight = <T>(task: () => Promise<T>): (() => Promise<T>) => {
  let inFlight: Promise<T> | null = null;
  return () => {
    inFlight ??= task().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };
};
