/**
 * Decides what happens when the server reports that a local change conflicts
 * with its version. The default implementation lets the server win.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { OutboxEntry } from '../domain/outbox-entry';

export type ConflictResolution = 'server-wins' | 'manual';

export type ConflictResolver = {
  readonly resolve: (conflict: {
    readonly entry: OutboxEntry;
    readonly server: unknown;
  }) => Promise<ConflictResolution>;
};

// PENDIENTE (FVL): política de conflictos. Descartar el cambio local es lo más simple, pero puede perder trabajo de campo.
export const serverWinsResolver: ConflictResolver = {
  resolve: async () => 'server-wins',
};
