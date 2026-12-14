/**
 * Emergency protocol entities and their lifecycle.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
// Protocolos de emergencia activos (HU-27 reanimación fetal, HU-28 prolapso de cordón).
// No bloquean otras capturas; cerrar la visita exige registrar cómo terminó cada uno.
export type ProtocolType = 'reanimacion_fetal' | 'prolapso';
export type ProtocolEndReason =
  'fallo_no' | 'descarte' | 'traslado' | 'nacimiento' | 'parto_inmediato';

export interface Protocol {
  readonly id: string;
  readonly type: ProtocolType;
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly endReason: ProtocolEndReason | null;
}

export const PROTOCOL_LABEL: Readonly<Record<ProtocolType, string>> = {
  reanimacion_fetal: 'Reanimación fetal intrauterina',
  prolapso: 'Prolapso de cordón',
};

export function activeProtocols(protocols: readonly Protocol[] | undefined): Protocol[] {
  return (protocols ?? [])
    .filter((protocol) => protocol.endedAt === null)
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
}

export function activeProtocol(
  protocols: readonly Protocol[] | undefined,
  type: ProtocolType,
): Protocol | null {
  return activeProtocols(protocols).find((protocol) => protocol.type === type) ?? null;
}

/** Minutos completos transcurridos entre dos instantes ISO. */
export function elapsedMinutes(from: string, now: string): number {
  return Math.floor((Date.parse(now) - Date.parse(from)) / 60_000);
}
