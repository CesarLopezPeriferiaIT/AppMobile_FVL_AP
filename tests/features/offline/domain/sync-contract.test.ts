/**
 * Tests for the classification of HTTP failures and the stored reason.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import {
  classifyHttpFailure,
  CONFLICT_STATUS,
  describeFailure,
} from '../../../../src/features/offline/domain/sync-contract';

describe('classifyHttpFailure', () => {
  it.each([
    [401, 'unauthorized'],
    [CONFLICT_STATUS, 'conflict'],
    [400, 'rejected'],
    [404, 'rejected'],
    [422, 'rejected'],
    [408, 'transient'],
    [429, 'transient'],
    [500, 'transient'],
    [503, 'transient'],
    [302, 'transient'],
  ])('classifies %i as %s', (status, kind) => {
    expect(classifyHttpFailure(status)).toBe(kind);
  });
});

describe('describeFailure', () => {
  it('includes the server message when there is one', () => {
    expect(describeFailure(422, 'documento inválido')).toBe('HTTP 422: documento inválido');
    expect(describeFailure(500, null)).toBe('HTTP 500');
  });

  it('caps the reason at 200 characters', () => {
    expect(describeFailure(400, 'x'.repeat(500))).toHaveLength(200);
  });
});
