import type { VisitRepository } from './ports';

export const listActiveVisits = (repository: VisitRepository) => repository.list();
