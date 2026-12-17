/**
 * Encoding of visit operations into the protected sync envelope.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { VisitOperation } from '../domain/sync-contract';

export type ProtectedPart = {
  profile: string;
  mediaType: string;
  encoding: 'base64';
  keyId: string | null;
  value: string;
};

export async function encodeOperation(
  operation: VisitOperation,
  owner: string,
  protect: (value: unknown) => Promise<ProtectedPart>,
) {
  const { snapshot, payload, visitId } = operation;
  if (!snapshot) throw new Error('AP_SNAPSHOT_MISSING');
  if (
    snapshot.subject !== owner ||
    snapshot.id !== visitId ||
    snapshot.episodeId !== payload.episodeId ||
    snapshot.ruleSetId !== payload.ruleSetId
  )
    throw new Error('AP_SNAPSHOT_MISMATCH');

  return JSON.stringify({
    schemaVersion: '1.0',
    operationId: operation.opId,
    visitId,
    episodeId: payload.episodeId,
    eventType: payload.eventType ?? operation.type,
    capturedAt: snapshot.updatedAt,
    baseServerVersion: operation.baseVersion,
    resourceVersions: { ruleSetId: payload.ruleSetId },
    protectedPayload: await protect(payload),
    protectedSnapshot: await protect(snapshot),
    protectedSummary: await protect({
      visitId,
      screen: snapshot.screen,
      updatedAt: snapshot.updatedAt,
      closed: snapshot.closed,
      completed: snapshot.completed,
    }),
  });
}
