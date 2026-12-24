/**
 * Cola en memoria para que las operaciones sobre un mismo recurso no se mezclen.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */

export type SerialQueue = <T>(work: () => Promise<T>) => Promise<T>;

/** Ejecuta los trabajos de uno en uno, en orden de llegada; un fallo no detiene a los siguientes. */
export function createSerialQueue(): SerialQueue {
  let tail: Promise<unknown> = Promise.resolve();
  return (work) => {
    const result = tail.then(work);
    tail = result.catch(() => undefined);
    return result;
  };
}
