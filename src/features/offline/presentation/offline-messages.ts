/**
 * User-facing texts of the sync indicator.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

const changes = (count: number): string => (count === 1 ? '1 cambio' : `${count} cambios`);

export const pendingChangesMessage = (count: number): string =>
  `Tienes ${count === 1 ? '1 cambio pendiente' : `${count} cambios pendientes`} por sincronizar.`;

export const syncingChangesMessage = (count: number): string => `Sincronizando ${changes(count)}…`;

export const failedChangesMessage = (count: number): string =>
  `${count === 1 ? '1 cambio no se pudo' : `${count} cambios no se pudieron`} enviar.`;
