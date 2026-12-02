/**
 * Tests that other features get the authenticated client through the public
 * API of the authentication feature.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { getAuthenticatedHttpClient } from '../../../../src/features/authentication';
import { fakeServices } from '../../../support/fake-services';

const mockServices = fakeServices();

jest.mock('../../../../src/features/authentication/infrastructure/auth-services', () => ({
  getAuthServices: () => mockServices,
}));

describe('getAuthenticatedHttpClient', () => {
  it('returns the client built by the composition root', () => {
    expect(getAuthenticatedHttpClient()).toBe(mockServices.httpClient);
  });
});
