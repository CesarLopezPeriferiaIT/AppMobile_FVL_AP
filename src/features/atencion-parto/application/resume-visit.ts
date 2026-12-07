import type { VisitRepository } from './ports';

export async function resumeVisit(repository: VisitRepository, id: string) {
  const visit = await repository.get(id);
  if (!visit || visit.closed) throw new Error('VISIT_UNAVAILABLE');
  return visit;
}
