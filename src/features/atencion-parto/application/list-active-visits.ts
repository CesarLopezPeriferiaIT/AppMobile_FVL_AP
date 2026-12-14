/**
 * Use case that lists the active visits stored on the device.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { VisitRepository } from './ports';

export const listActiveVisits = (repository: VisitRepository) => repository.list();
