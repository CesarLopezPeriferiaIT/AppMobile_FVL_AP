/**
 * Catalogs of the registration form: roles and departments on mount, municipalities of the
 * chosen department, with retry and the catalog error message.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { isAppError } from '../../../../core/errors/app-error';
import { errorMessage } from '../../../../core/errors/error-catalog';
import type { Department, Municipality, Role } from '../../domain/registration';
import { getAuthServices } from '../../infrastructure/auth-services';

const catalogErrorMessage = (error: unknown): string => {
  const code = isAppError(error) ? error.code : 'unknown';
  if (code === 'network') {
    return errorMessage('EX-05');
  }
  return errorMessage(code === 'timeout' ? 'EX-21' : 'EX-20');
};

type BaseCatalogs = {
  readonly roles: readonly Role[];
  readonly departments: readonly Department[];
};

export type RegistrationCatalogs = {
  readonly roles: readonly Role[];
  readonly departments: readonly Department[];
  readonly municipalities: readonly Municipality[];
  readonly isLoadingCatalogs: boolean;
  readonly isLoadingMunicipalities: boolean;
  readonly catalogError: string | null;
  readonly loadMunicipalities: (departmentCode: string) => void;
  readonly retry: (departmentCode: string | null) => void;
};

export const useRegistrationCatalogs = (): RegistrationCatalogs => {
  const [catalogs, setCatalogs] = useState<BaseCatalogs | null>(null);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [municipalities, setMunicipalities] = useState<readonly Municipality[]>([]);
  const [isLoadingMunicipalities, setIsLoadingMunicipalities] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const municipalityRequest = useRef(0);

  useEffect(() => {
    if (catalogs) {
      return undefined;
    }
    let active = true;
    const { catalog } = getAuthServices();
    Promise.all([catalog.roles(), catalog.departments()])
      .then(([roles, departments]) => {
        if (active) {
          setCatalogs({ roles, departments });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setCatalogError(catalogErrorMessage(error));
        }
      });
    return () => {
      active = false;
    };
  }, [catalogAttempt, catalogs]);

  // Solo la última petición actualiza la lista: si el departamento cambió, la anterior se ignora.
  const loadMunicipalities = useCallback((departmentCode: string): void => {
    municipalityRequest.current += 1;
    const request = municipalityRequest.current;
    const isCurrent = (): boolean => request === municipalityRequest.current;
    setMunicipalities([]);
    setIsLoadingMunicipalities(true);
    setCatalogError(null);
    getAuthServices()
      .catalog.municipalities(departmentCode)
      .then((list) => isCurrent() && setMunicipalities(list))
      .catch((error: unknown) => isCurrent() && setCatalogError(catalogErrorMessage(error)))
      .finally(() => isCurrent() && setIsLoadingMunicipalities(false));
  }, []);

  return {
    roles: catalogs?.roles ?? [],
    departments: catalogs?.departments ?? [],
    municipalities,
    isLoadingCatalogs: catalogs === null && catalogError === null,
    isLoadingMunicipalities,
    catalogError,
    loadMunicipalities,
    retry: (departmentCode) => {
      setCatalogError(null);
      if (catalogs === null) {
        setCatalogAttempt((attempt) => attempt + 1);
      }
      if (departmentCode !== null) {
        loadMunicipalities(departmentCode);
      }
    },
  };
};
