/**
 * Partogram entities, current takes and labor destination.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { isVisitLocked, type Capture, type Visit } from './visit';

export interface PartogramEntry {
  readonly id: string;
  readonly capturedAt: string;
  readonly recordedAt: string;
  readonly revision: number;
  readonly fields: Capture;
}

export interface Partogram {
  readonly id: string;
  readonly entries: readonly PartogramEntry[];
}

export function laborDestination(visit: Visit) {
  const f = visit.fields;
  if (
    isVisitLocked(visit) ||
    visit.eligible !== true ||
    f.emergencia_abierta === true ||
    f.sangrado_tamizaje !== false ||
    f.prolapso_tamizaje !== false ||
    f.clasificacion === 'Rojo' ||
    f.categoria_fetal === 'II' ||
    (f.clasificacion !== 'Verde' && f.clasificacion !== 'Amarillo')
  )
    return 'blocked';
  if (typeof f.trabajo_parto_confirmado !== 'boolean') return 'assessment';
  if (!f.trabajo_parto_confirmado) return 'observation';
  const d = f.dilatacion;
  if (typeof d !== 'number' || !Number.isFinite(d) || d < 0 || d > 10) return 'assessment';
  if (d < 5) return 'latent';
  if (d === 10) return 'expulsive';
  if (
    typeof f.eg_semanas !== 'number' ||
    !Number.isInteger(f.eg_semanas) ||
    f.eg_semanas < 37 ||
    typeof f.eg_dias !== 'number' ||
    !Number.isInteger(f.eg_dias) ||
    f.eg_dias < 0 ||
    f.eg_dias > 6 ||
    f.presentacion !== 'Cefálica'
  )
    return 'ineligible';
  return 'partogram';
}

export function currentEntries(partogram: Partogram) {
  const latest = new Map<string, PartogramEntry>();
  for (const entry of partogram.entries) {
    const previous = latest.get(entry.id);
    if (!previous || previous.revision < entry.revision) latest.set(entry.id, entry);
  }
  return [...latest.values()].sort(
    (a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt) || a.id.localeCompare(b.id),
  );
}
