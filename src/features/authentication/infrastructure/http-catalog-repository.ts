/**
 * Catalog endpoints of the backend (roles, departments and municipalities by department) with
 * strict validation of the response.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { AxiosInstance } from 'axios';

import {
  invalidResponse,
  isNonBlankString,
  isRecord,
  readEnvelopeData,
} from '../../../core/network/api-envelope';
import type { CatalogRepository } from '../application/ports';
import type { Department, Municipality, Role } from '../domain/registration';
import { getJson } from './http-request';

const ROLES_PATH = '/catalog/get-roles';
const DEPARTMENTS_PATH = '/catalog/get-departments';
const MUNICIPALITIES_PATH = '/catalog/get-municipalities';

const DEPARTMENT_CODE = /^\d{2}$/;
const MUNICIPALITY_CODE = /^\d{5}$/;

const readList = <T>(body: unknown, key: string, parse: (item: unknown) => T | null): T[] => {
  const data = readEnvelopeData(body);
  const list = isRecord(data) ? data[key] : undefined;
  if (!Array.isArray(list)) {
    throw invalidResponse();
  }
  return list.map((item) => {
    const parsed = parse(item);
    if (parsed === null) {
      throw invalidResponse();
    }
    return parsed;
  });
};

const parseRole = (item: unknown): Role | null =>
  isRecord(item) &&
  typeof item.codigo === 'number' &&
  Number.isInteger(item.codigo) &&
  item.codigo > 0 &&
  isNonBlankString(item.nombre)
    ? { code: item.codigo, name: item.nombre }
    : null;

const parseDepartment = (item: unknown): Department | null =>
  isRecord(item) &&
  typeof item.codigo === 'string' &&
  DEPARTMENT_CODE.test(item.codigo) &&
  isNonBlankString(item.nombre)
    ? { code: item.codigo, name: item.nombre }
    : null;

const parseMunicipality = (item: unknown): Municipality | null =>
  isRecord(item) &&
  typeof item.codigo === 'string' &&
  MUNICIPALITY_CODE.test(item.codigo) &&
  isNonBlankString(item.nombre) &&
  typeof item.codigo_departamento === 'string' &&
  item.codigo.startsWith(item.codigo_departamento)
    ? { code: item.codigo, name: item.nombre, departmentCode: item.codigo_departamento }
    : null;

export const createHttpCatalogRepository = (http: AxiosInstance): CatalogRepository => ({
  roles: async () => readList(await getJson(http, ROLES_PATH), 'roles', parseRole),
  departments: async () =>
    readList(await getJson(http, DEPARTMENTS_PATH), 'departamentos', parseDepartment),
  municipalities: async (departmentCode) => {
    if (departmentCode !== undefined && !DEPARTMENT_CODE.test(departmentCode)) {
      return [];
    }
    const municipalities = readList(
      await getJson(
        http,
        MUNICIPALITIES_PATH,
        departmentCode === undefined ? undefined : { department: departmentCode },
      ),
      'municipios',
      parseMunicipality,
    );
    if (
      departmentCode !== undefined &&
      municipalities.some((municipality) => municipality.departmentCode !== departmentCode)
    ) {
      throw invalidResponse();
    }
    return municipalities;
  },
});
