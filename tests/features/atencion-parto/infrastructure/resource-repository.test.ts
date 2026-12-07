import {
  AxiosError, AxiosHeaders, type AxiosInstance, type AxiosResponse, type InternalAxiosRequestConfig,
} from 'axios';
import { inspectCurrentResources } from '../../../../src/features/atencion-parto/infrastructure/resource-repository';

const now = Date.parse('2026-12-03T12:00:00Z');
const ruleSet = {
  error: false, code: 'OK', data: {
    siteId: 'site-a', ruleSetId: 'rules-1', version: '1.0.0',
    validFrom: '2026-12-01T00:00:00Z', validUntil: '2027-01-01T00:00:00Z',
  },
};
const contents = {
  error: false, code: 'OK', data: {
    siteId: 'site-a', bundleId: 'contents-1', version: '1.0.0',
    validFrom: '2026-12-01T00:00:00Z', validUntil: '2027-01-01T00:00:00Z',
  },
};

function httpWith(responses: unknown[]) {
  const get = jest.fn(async (_path: string, _config?: { params?: Record<string, string> }) => ({
    data: responses.shift(),
  }));
  return { http: { get } as unknown as Pick<AxiosInstance, 'get'>, get };
}

function failure(status?: number) {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;
  const response = status === undefined ? undefined : {
    status, statusText: 'failure', headers: new AxiosHeaders(), config, data: {},
  } satisfies AxiosResponse;
  return new AxiosError('request failed', 'ERR_BAD_RESPONSE', undefined, undefined, response);
}

describe('inspectCurrentResources', () => {
  it('loads compatible, current rules and content metadata for the requested site', async () => {
    const { http, get } = httpWith([ruleSet, contents]);
    await expect(inspectCurrentResources(http, 'site-a', now)).resolves.toMatchObject({
      rules: { ruleSetId: 'rules-1', version: '1.0.0' },
      contents: { bundleId: 'contents-1', version: '1.0.0' },
    });
    expect(get.mock.calls.map((call) => call[0])).toEqual([
      '/ap/rule-sets/current', '/ap/content-bundles/current',
    ]);
    expect(get.mock.calls[0]?.[1]).toEqual({ params: { siteId: 'site-a' } });
  });

  it.each([
    [401, 'AP_REAUTH_REQUIRED'], [403, 'AP_ACCESS_DENIED'],
    [404, 'AP_RULES_MISSING'], [500, 'AP_RULES_UNAVAILABLE'],
  ])('maps rules endpoint failure %p to %s', async (status, code) => {
    const get = jest.fn().mockRejectedValue(failure(status));
    await expect(inspectCurrentResources({ get } as unknown as Pick<AxiosInstance, 'get'>, 'site-a', now))
      .rejects.toThrow(code);
  });

  it('maps a non-Axios network failure to unavailable', async () => {
    const get = jest.fn().mockRejectedValue(new Error('network unavailable'));
    await expect(inspectCurrentResources(
      { get } as unknown as Pick<AxiosInstance, 'get'>, 'site-a', now,
    )).rejects.toThrow('AP_RULES_UNAVAILABLE');
  });

  it.each([
    null,
    { error: true, code: 'OK', data: {} },
    { error: false, code: 'OTHER', data: {} },
    { error: false, code: 'OK', data: null },
    { error: false, code: 'OK', data: { siteId: 'site-b', ruleSetId: 'r', version: '1', validFrom: '2026-12-01', validUntil: '2027-01-01' } },
    { error: false, code: 'OK', data: { siteId: 'site-a', ruleSetId: ' ', version: '1', validFrom: '2026-12-01', validUntil: '2027-01-01' } },
    { error: false, code: 'OK', data: { siteId: 'site-a', ruleSetId: 'r', version: '', validFrom: '2026-12-01', validUntil: '2027-01-01' } },
    { error: false, code: 'OK', data: { siteId: 'site-a', ruleSetId: 'r', version: '1', validFrom: 'bad', validUntil: '2027-01-01' } },
    { error: false, code: 'OK', data: { siteId: 'site-a', ruleSetId: 'r', version: '1', validUntil: '2027-01-01' } },
    { error: false, code: 'OK', data: { siteId: 'site-a', ruleSetId: 'r', version: '1', validFrom: '2026-12-01' } },
    { error: false, code: 'OK', data: { siteId: 'site-a', ruleSetId: 'r', version: '1', validFrom: '2027-01-01', validUntil: '2026-12-01' } },
  ])('rejects invalid rules manifest %#', async (body) => {
    const { http } = httpWith([body]);
    await expect(inspectCurrentResources(http, 'site-a', now)).rejects.toThrow('AP_RULES_INVALID');
  });

  it.each([
    ['before start', '2026-12-04T00:00:00Z', '2026-12-05T00:00:00Z'],
    ['at end', '2026-12-01T00:00:00Z', '2026-12-03T12:00:00Z'],
  ])('rejects rules outside the validity window (%s)', async (_label, validFrom, validUntil) => {
    const body = { ...ruleSet, data: { ...ruleSet.data, validFrom, validUntil } };
    const { http } = httpWith([body]);
    await expect(inspectCurrentResources(http, 'site-a', now)).rejects.toThrow('AP_RULES_OUTSIDE_VALIDITY');
  });

  it('fails closed when the content bundle cannot be read or is invalid', async () => {
    const unavailable = jest.fn()
      .mockResolvedValueOnce({ data: ruleSet })
      .mockRejectedValueOnce(failure(404));
    await expect(inspectCurrentResources(
      { get: unavailable } as unknown as Pick<AxiosInstance, 'get'>, 'site-a', now,
    )).rejects.toThrow('AP_CONTENTS_MISSING');

    const invalid = httpWith([ruleSet, { ...contents, data: { ...contents.data, bundleId: '' } }]);
    await expect(inspectCurrentResources(invalid.http, 'site-a', now)).rejects.toThrow('AP_CONTENTS_INVALID');
  });
});
