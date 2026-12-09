/**
 * Tests for the catalog repository against the real backend contract.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { createHttpCatalogRepository } from '../../../../src/features/authentication/infrastructure/http-catalog-repository';
import {
  DEPARTMENTS_RESPONSE,
  MUNICIPALITIES_RESPONSE,
  ROLES_RESPONSE,
  serverError,
  successEnvelope,
} from '../../../support/backend-fixtures';
import { createRecordingHttp, type Responder } from '../../../support/fakes';

const build = (respond: Responder) => {
  const { http, requests } = createRecordingHttp(respond);
  return { catalog: createHttpCatalogRepository(http), requests };
};

const answering =
  (data: unknown, status = 200): Responder =>
  async () => ({ status, data });

describe('createHttpCatalogRepository', () => {
  it('reads the roles of GET /catalog/get-roles', async () => {
    const { catalog, requests } = build(answering(ROLES_RESPONSE));
    expect(await catalog.roles()).toEqual([
      { code: 1, name: 'Medico General' },
      { code: 5, name: 'Partera' },
    ]);
    expect(requests[0]).toMatchObject({ url: '/catalog/get-roles', method: 'get' });
  });

  it('reads the departments of GET /catalog/get-departments', async () => {
    const { catalog, requests } = build(answering(DEPARTMENTS_RESPONSE));
    expect(await catalog.departments()).toEqual([
      { code: '05', name: 'Antioquia' },
      { code: '76', name: 'Valle del Cauca' },
    ]);
    expect(requests[0]).toMatchObject({ url: '/catalog/get-departments', method: 'get' });
  });

  it('filters the municipalities by department with the department query parameter', async () => {
    const urls: string[] = [];
    const { catalog } = build(async (request) => {
      urls.push(String(request.url));
      return { status: 200, data: MUNICIPALITIES_RESPONSE };
    });
    expect(await catalog.municipalities('76')).toEqual([
      { code: '76001', name: 'Cali', departmentCode: '76' },
      { code: '76109', name: 'Buenaventura', departmentCode: '76' },
    ]);
    expect(urls).toEqual(['/catalog/get-municipalities']);
  });

  it('sends the department as a query parameter', async () => {
    const { http, requests } = createRecordingHttp(answering(MUNICIPALITIES_RESPONSE));
    const get = jest.spyOn(http, 'get');
    await createHttpCatalogRepository(http).municipalities('76');
    expect(get).toHaveBeenCalledWith('/catalog/get-municipalities', {
      params: { department: '76' },
    });
    expect(requests).toHaveLength(1);
  });

  it('loads the complete DANE municipality catalog without a department filter', async () => {
    const { http, requests } = createRecordingHttp(answering(MUNICIPALITIES_RESPONSE));
    const get = jest.spyOn(http, 'get');
    const municipalities = await createHttpCatalogRepository(http).municipalities();
    expect(municipalities).toEqual([
      { code: '76001', name: 'Cali', departmentCode: '76' },
      { code: '76109', name: 'Buenaventura', departmentCode: '76' },
    ]);
    expect(get).toHaveBeenCalledWith('/catalog/get-municipalities', {});
    expect(requests).toHaveLength(1);
  });

  it('does not call the backend for a department code that is not two digits', async () => {
    const { catalog, requests } = build(answering(MUNICIPALITIES_RESPONSE));
    expect(await catalog.municipalities('7')).toEqual([]);
    expect(requests).toHaveLength(0);
  });

  it('rejects municipalities of another department as invalid-response', async () => {
    const { catalog } = build(answering(MUNICIPALITIES_RESPONSE));
    await expect(catalog.municipalities('05')).rejects.toMatchObject({
      code: 'invalid-response',
    });
  });

  it.each([
    ['no envelope', { roles: [] }],
    ['no roles list', successEnvelope({})],
    ['a role with a text codigo', successEnvelope({ roles: [{ codigo: '1', nombre: 'Rol' }] })],
    ['a role without nombre', successEnvelope({ roles: [{ codigo: 1 }] })],
  ])('rejects roles with %s as invalid-response', async (_label, data) => {
    const { catalog } = build(answering(data));
    await expect(catalog.roles()).rejects.toMatchObject({ code: 'invalid-response' });
  });

  it.each([
    ['a three digit codigo', { codigo: '760', nombre: 'Valle' }],
    ['a numeric codigo', { codigo: 76, nombre: 'Valle' }],
  ])('rejects a department with %s', async (_label, department) => {
    const { catalog } = build(answering(successEnvelope({ departamentos: [department] })));
    await expect(catalog.departments()).rejects.toMatchObject({ code: 'invalid-response' });
  });

  it('maps an unreachable server to network', async () => {
    const { catalog } = build(async () => ({ status: 0, data: null }));
    await expect(catalog.roles()).rejects.toMatchObject({ code: 'network' });
  });

  it('maps ERROR_INTERNO keeping its codigo', async () => {
    const { catalog } = build(async () => serverError('ERROR_INTERNO'));
    await expect(catalog.departments()).rejects.toMatchObject({
      code: 'unknown',
      status: 500,
      serverCode: 'ERROR_INTERNO',
    });
  });
});
