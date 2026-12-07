import { laborPhase } from '../../../../src/features/atencion-parto/domain/visit';

describe('laborPhase', () => {
  it.each([
    [1, 'Fase latente'],
    [4, 'Fase latente'],
    [5, 'Fase activa'],
    [9, 'Fase activa'],
    [10, 'Expulsivo'],
    [0, 'Fase por definir'],
    [11, 'Fase por definir'],
    [-1, 'Fase por definir'],
    [1.5, 'Fase por definir'],
    ['5', 'Fase por definir'],
    [null, 'Fase por definir'],
    [undefined, 'Fase por definir'],
  ])('maps dilatation %p to %s', (dilatacion, expected) => {
    expect(laborPhase(dilatacion)).toBe(expected);
  });

  it('shows postpartum after the birth timestamp is recorded', () => {
    expect(laborPhase(8, '2026-12-03T11:30:00Z')).toBe('Posparto');
    expect(laborPhase(undefined, ' ')).toBe('Fase por definir');
  });
});
