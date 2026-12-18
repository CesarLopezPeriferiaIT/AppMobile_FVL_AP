import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { advanceIntrapartum } from '../../../../src/features/atencion-parto/application/intrapartum';
import type { VisitRepository } from '../../../../src/features/atencion-parto/application/ports';
import { closeVisitLocally } from '../../../../src/features/atencion-parto/application/visit-lifecycle';
import type { ClinicalFact } from '../../../../src/features/atencion-parto/domain/clinical-fact';
import type { PadrinoDirectory } from '../../../../src/features/atencion-parto/domain/offline-module';
import type { Visit } from '../../../../src/features/atencion-parto/domain/visit';
import type { VisitServices } from '../../../../src/features/atencion-parto/infrastructure/visit-services';
import { ActiveVisitsScreen } from '../../../../src/features/atencion-parto/presentation/active-visits-screen';
import { PENDING_LABEL } from '../../../../src/features/atencion-parto/presentation/intrapartum-screens';
import {
  PadrinoPanel,
  padrinoReason,
  postpartumErrorMessage,
} from '../../../../src/features/atencion-parto/presentation/postpartum-screens';
import { VisitScreen } from '../../../../src/features/atencion-parto/presentation/visit-screen';
import { testParameters } from '../../../support/rule-package';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), canGoBack: () => true, replace: jest.fn() },
  useLocalSearchParams: () => ({ visitId: 'v' }),
  usePreventRemove: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: { open: jest.fn() },
}));
jest.mock('../../../../src/features/authentication/infrastructure/auth-services', () => ({
  getAuthServices: () => ({
    catalog: { departments: async () => [], municipalities: async () => [] },
  }),
}));
jest.mock('../../../../src/features/atencion-parto/infrastructure/visit-services', () => ({
  getVisitServices: jest.fn(),
}));

const local = (time: string, day = '11') => `2026-12-${day}T${time}:00-05:00`;
const directory: PadrinoDirectory = {
  contentId: 'ap-directorio-hospital-padrino',
  version: '1',
  name: 'Hospital Universitario del Valle',
  phone: '+57 602 555 0100',
};
afterEach(async () => {
  await act(async () => {
    jest.runOnlyPendingTimers();
  });
  await cleanup();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const fact = (
  id: string,
  type: ClinicalFact['type'],
  clinicalAt: string,
  value: ClinicalFact['value'],
): ClinicalFact => ({ id, type, clinicalAt, recordedAt: clinicalAt, revision: 1, value });
const birth = (at = local('10:00')) => fact('b', 'nacimiento', at, { logrado: true, hora: at });
const uterotonic = (at = local('10:05'), withTime = true) => [
  fact('u', 'uterotonico_alumbramiento', at, { uterotonico: 'Oxitocina 10 UI IM' }),
  ...(withTime ? [fact('h', 'hora_alumbramiento', at, { hora: at })] : []),
];

function postpartum(screenId: Visit['screen'], facts: ClinicalFact[], fields = {}): Visit {
  return {
    id: 'v',
    episodeId: 'episode',
    subject: 'test',
    siteId: 'site',
    ruleSetId: 'AP-base-1.5.0',
    openedAt: local('06:00'),
    updatedAt: local('06:00'),
    screen: screenId,
    revision: 3,
    fields: { partos: 0, membranas: 'Rotas', fase: 'Posparto', ...fields },
    eligible: true,
    completed: false,
    closed: false,
    serverVersion: null,
    clinicalFacts: facts,
    partogram: {
      id: 'pg',
      entries: [
        {
          id: 'e1',
          revision: 1,
          capturedAt: local('06:00'),
          recordedAt: local('06:00'),
          fields: { dilatacion: 10 },
        },
      ],
    },
  };
}

async function show(
  initial: Visit,
  now: string,
  modules: () => Promise<unknown> = async () => ({ directory }),
) {
  jest.useFakeTimers({ now: new Date(now) });
  let visit = initial;
  let seq = 0;
  const repository = {
    save: jest.fn(async (updated: Visit) => {
      visit = updated;
    }),
  } as unknown as VisitRepository;
  const clock = () => new Date().toISOString();
  const intrapartum = jest.fn((current: Visit, action: Parameters<typeof advanceIntrapartum>[2]) =>
    advanceIntrapartum(repository, current, action, () => `id-${++seq}`, clock, testParameters),
  );
  const closeVisit = jest.fn((current: Visit, closure: Parameters<typeof closeVisitLocally>[2]) =>
    closeVisitLocally(repository, current, closure, () => `id-${++seq}`, clock, 'AP-param-1.0.0'),
  );
  const open = async () =>
    ({
      get: async () => visit,
      close: async () => undefined,
      intrapartum,
      closeVisit,
      offlineModules: modules,
      returnToHemorrhage: jest.fn(),
    }) as unknown as VisitServices;
  await render(<VisitScreen open={open} />);
  return { current: () => visit, intrapartum, closeVisit };
}

it('CA-29-01/02: «Ir a alumbramiento» abre P-23 y el uterotónico es obligatorio', async () => {
  const ctx = await show(
    { ...postpartum('P-20', [birth()]), fields: { partos: 0, membranas: 'Rotas' } },
    local('10:03'),
  );
  await fireEvent.press(await screen.findByTestId('ap-go-third-stage'));
  await screen.findByTestId('ap-placenta-screen');
  expect(ctx.current()).toMatchObject({ screen: 'P-23', fields: { fase: 'Posparto' } });
  expect(screen.getByTestId('ap-open-contraception')).toBeDisabled();
  await fireEvent.press(screen.getByTestId('ap-save-placenta'));
  expect(screen.getByTestId('ap-postpartum-error')).toHaveTextContent(
    'Complete este campo para continuar.',
  );
  await fireEvent.press(screen.getByTestId('ap-uterotonic-Oxitocina 10 UI IM'));
  await fireEvent.press(screen.getByTestId('ap-save-placenta'));
  expect(await screen.findByTestId('ap-placenta-recorded')).toHaveTextContent(
    /Oxitocina 10 UI IM.*hora sin registrar/,
  );
  expect(screen.getByTestId('ap-parameters-version')).toHaveTextContent(/AP-param-1\.0\.0/);
  expect(screen.getByTestId('ap-postpartum-next')).toHaveTextContent(/Próximo control/);
});

it('CA-30: controles con MSG-01, MSG-05, MSG-30 pendiente y fin de la ventana', async () => {
  const ctx = await show(postpartum('P-23', [birth(), ...uterotonic()]), local('10:20'));
  await screen.findByTestId('ap-placenta-screen');
  await fireEvent.press(screen.getByTestId('ap-save-control'));
  expect(screen.getByTestId('ap-postpartum-error')).toHaveTextContent(
    'Complete este campo para continuar.',
  );
  await fireEvent.press(screen.getByTestId('ap-control-tone-Blando'));
  expect(screen.getByTestId('ap-msg-30')).toHaveTextContent(new RegExp(PENDING_LABEL));
  await fireEvent.changeText(screen.getByTestId('ap-control-tas'), '85');
  await fireEvent.changeText(screen.getByTestId('ap-control-tad'), '90');
  await fireEvent.press(screen.getByTestId('ap-save-control'));
  await screen.findByText('La presión sistólica debe ser mayor que la diastólica.');
  await fireEvent.changeText(screen.getByTestId('ap-control-tas'), '8,5');
  await fireEvent.press(screen.getByTestId('ap-save-control'));
  expect(screen.getByTestId('ap-postpartum-error')).toHaveTextContent(/número entero/);
  await fireEvent.changeText(screen.getByTestId('ap-control-tas'), '110');
  await fireEvent.changeText(screen.getByTestId('ap-control-tad'), '70');
  await fireEvent.changeText(screen.getByTestId('ap-control-dolor'), '3');
  await fireEvent.press(screen.getByTestId('ap-control-bleeding'));
  await fireEvent.press(screen.getByTestId('ap-control-lactation-Sí'));
  await fireEvent.press(screen.getByTestId('ap-save-control'));
  await screen.findByText(/Controles registrados: 1/);
  expect(ctx.current().clinicalFacts?.at(-1)).toMatchObject({
    type: 'control_posparto',
    value: {
      tono: 'Blando',
      tas: 110,
      tad: 70,
      dolor: 3,
      sangrado_aumentado: true,
      lactancia: 'Sí',
    },
    parametersVersion: 'AP-param-1.0.0',
  });
  // El último control con tono blando mantiene el aviso visible.
  expect(screen.getByTestId('ap-msg-30')).toBeTruthy();
  await cleanup();
  await show(postpartum('P-23', [birth(), ...uterotonic()]), local('12:01'));
  expect(await screen.findByTestId('ap-postpartum-next')).toHaveTextContent(
    /Vigilancia inmediata completada/,
  );
});

it('CA-31: tabla por método con sepsis, TEV, pendientes y MSG-32', async () => {
  const ctx = await show(postpartum('P-24', [birth(), ...uterotonic()]), local('10:10'));
  await screen.findByTestId('ap-contraception-screen');
  expect(screen.getByTestId('ap-contraception-times')).toHaveTextContent(/5 min.*0 días/);
  await fireEvent.press(screen.getByTestId('ap-sepsis-Sí'));
  expect(screen.getByTestId('ap-msg-31')).toBeTruthy();
  expect(screen.getByTestId('ap-category-diu')).toHaveTextContent('Categoría 4 · Contraindicado');
  await fireEvent.press(screen.getByTestId('ap-sepsis-No'));
  expect(screen.getByTestId('ap-category-diu')).toHaveTextContent(/Categoría 2/);
  await screen.findByText('Indique la lactancia para los demás métodos.');
  await fireEvent.press(screen.getByTestId('ap-lactation-Sin lactancia'));
  expect(screen.getByTestId('ap-category-orales_combinados')).toHaveTextContent(/Categoría 4/);
  await fireEvent.press(screen.getByTestId('ap-tev-Sí'));
  await fireEvent.press(screen.getByTestId('ap-method-Anticonceptivos orales combinados'));
  expect(screen.getByTestId('ap-msg-32')).toHaveTextContent(
    'El método elegido es categoría 4 para esta paciente.',
  );
  await fireEvent.press(screen.getByTestId('ap-method-Implante'));
  expect(screen.queryByTestId('ap-msg-32')).toBeNull();
  await fireEvent.press(screen.getByTestId('ap-save-contraception'));
  await screen.findByTestId('ap-contraception-saved');
  expect(ctx.current().clinicalFacts?.at(-1)?.value).toMatchObject({
    sepsis: false,
    metodo_elegido: 'Implante',
    categoria_metodo: 1,
  });
  await fireEvent.press(screen.getByTestId('ap-back-to-postpartum'));
  await screen.findByTestId('ap-placenta-screen');
});

it('CA-31: TEV por indicar, celda pendiente y DIU sin hora del alumbramiento', async () => {
  await show(
    postpartum('P-24', [birth(local('10:00', '01')), ...uterotonic(local('10:05', '01'), false)]),
    local('10:00', '26'),
  );
  await screen.findByTestId('ap-contraception-screen');
  await fireEvent.press(screen.getByTestId('ap-sepsis-No'));
  await screen.findByText('Sin hora del alumbramiento no se calcula el DIU.');
  expect(screen.getByTestId('ap-category-diu')).toHaveTextContent(PENDING_LABEL);
  await fireEvent.press(screen.getByTestId('ap-lactation-Con lactancia'));
  expect(screen.getByTestId('ap-category-medroxiprogesterona')).toHaveTextContent(
    'Indique si hay TEV',
  );
  await fireEvent.press(screen.getByTestId('ap-tev-Sí'));
  expect(screen.getByTestId('ap-category-medroxiprogesterona')).toHaveTextContent(PENDING_LABEL);
  await fireEvent.press(screen.getByTestId('ap-save-contraception'));
  await fireEvent.press(screen.getByTestId('ap-sepsis-Sí'));
  await fireEvent.press(screen.getByTestId('ap-open-discharge'));
  await screen.findByTestId('ap-transfer-preparation-screen');
});

it('CA-32: egreso con controles sugeridos, MSG-33 y cierre pendiente de confirmación', async () => {
  const ctx = await show(
    postpartum('P-23', [birth(local('10:00', '24').replace('-12-', '-11-')), ...uterotonic()]),
    local('10:30'),
  );
  await fireEvent.press(await screen.findByTestId('ap-open-discharge'));
  await screen.findByTestId('ap-transfer-preparation-screen');
  expect(screen.getByTestId('ap-suggested-controls')).toHaveTextContent(
    'Controles sugeridos: primer control entre 01/12/2026 y 04/12/2026; segundo control el 15/12/2026.',
  );
  expect(screen.getByTestId('ap-discharge-summary')).toHaveTextContent(/Partograma: 1 tomas/);
  await fireEvent.press(screen.getByTestId('ap-return-to-hemorrhage-protocol'));
  await screen.findByTestId('ap-placenta-screen');
  expect(ctx.current().screen).toBe('P-23');
  await fireEvent.press(screen.getByTestId('ap-open-discharge'));
  await screen.findByTestId('ap-transfer-preparation-screen');
  await fireEvent.press(screen.getByTestId('ap-outcome-Remisión'));
  expect(screen.queryByTestId('ap-suggested-controls')).toBeNull();
  await fireEvent.changeText(screen.getByTestId('ap-destination'), 'x'.repeat(201));
  await fireEvent.press(screen.getByTestId('ap-outcome-Parto y puerperio inmediato'));
  await fireEvent.press(screen.getByTestId('ap-education-Educación'));
  await fireEvent.press(screen.getByTestId('ap-education-Educación'));
  await fireEvent.press(screen.getByTestId('ap-education-Controles'));
  await fireEvent.press(screen.getByTestId('ap-confirm-transfer'));
  await fireEvent.press(screen.getByTestId('ap-confirm-close'));
  await screen.findByTestId('ap-close-pending-confirmation');
  expect(ctx.closeVisit).toHaveBeenCalledTimes(1);
  expect(ctx.current()).toMatchObject({
    closed: false,
    closeConfirmation: 'pending',
    fields: { desenlace: 'Parto y puerperio inmediato', educacion_entregada: 'Controles' },
  });
  expect(screen.queryByTestId('ap-placenta-screen')).toBeNull();
});

it('CA-32-02: la remisión exige destino y hora; el destino admite 200 caracteres', async () => {
  await show(
    postpartum('P-25', [birth(), ...uterotonic()], {
      desenlace_preparado: 'Remisión',
      origen_remision: 'P-18',
    }),
    local('10:30'),
  );
  await screen.findByTestId('ap-transfer-preparation-screen');
  await fireEvent.press(screen.getByTestId('ap-confirm-transfer'));
  expect(screen.getByTestId('ap-discharge-error')).toHaveTextContent(
    'Complete este campo para continuar.',
  );
  await cleanup();
  await show(
    postpartum('P-25', [birth(), ...uterotonic()], {
      desenlace_preparado: 'Remisión',
      hora_salida_traslado: local('10:25'),
    }),
    local('10:30'),
  );
  await screen.findByTestId('ap-transfer-preparation-screen');
  await fireEvent.changeText(screen.getByTestId('ap-destination'), 'x'.repeat(201));
  await fireEvent.press(screen.getByTestId('ap-confirm-transfer'));
  expect(screen.getByTestId('ap-discharge-error')).toHaveTextContent(/200 caracteres/);
  await fireEvent.changeText(screen.getByTestId('ap-destination'), 'HUV');
  await fireEvent.press(screen.getByTestId('ap-confirm-transfer'));
  expect(screen.getByTestId('ap-msg-33')).toBeTruthy();
});

describe('HU-33 · Hospital Padrino', () => {
  it('CA-33-01/02: motivo precargado; el intento se registra antes de abrir el marcador', async () => {
    const dial = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const ctx = await show(postpartum('P-23', [birth(), ...uterotonic()]), local('10:20'));
    await fireEvent.press(await screen.findByTestId('ap-open-padrino'));
    expect(await screen.findByTestId('ap-padrino-name')).toHaveTextContent(directory.name);
    expect(screen.getByTestId('ap-padrino-reason').props.value).toBe('Posparto inmediato');
    await fireEvent.changeText(screen.getByTestId('ap-padrino-reason'), ' ');
    await fireEvent.press(screen.getByTestId('ap-padrino-call'));
    expect(screen.getByTestId('ap-padrino-message')).toHaveTextContent(
      'Indique el motivo de la llamada.',
    );
    await fireEvent.changeText(screen.getByTestId('ap-padrino-reason'), 'Hemorragia posparto');
    await fireEvent.press(screen.getByTestId('ap-padrino-call'));
    await screen.findByText(/Intento de llamada registrado/);
    expect(dial).toHaveBeenCalledWith('tel:+576025550100');
    expect(ctx.current().clinicalFacts?.at(-1)).toMatchObject({
      type: 'intento_llamada',
      value: { motivo: 'Hemorragia posparto', no_confirmatorio: true },
    });
    expect(ctx.intrapartum.mock.invocationCallOrder[0]).toBeLessThan(
      dial.mock.invocationCallOrder[0]!,
    );
    await fireEvent.press(screen.getByTestId('ap-padrino-close'));
    expect(screen.queryByTestId('ap-padrino-panel')).toBeNull();
  });

  it('CA-33-03: sin copia local muestra «Contacto no disponible» y conserva el motivo', async () => {
    await show(postpartum('P-23', [birth(), ...uterotonic()]), local('10:20'), async () => {
      throw new Error('AP_MODULES_MISSING');
    });
    await fireEvent.press(await screen.findByTestId('ap-open-padrino'));
    await screen.findByTestId('ap-padrino-unavailable');
    expect(screen.getByTestId('ap-padrino-call')).toBeDisabled();
    expect(screen.getByTestId('ap-padrino-reason').props.value).toBe('Posparto inmediato');
  });

  it('no abre el marcador si el intento no se guarda; informa si el marcador falla', async () => {
    const visit = postpartum('P-23', [birth()]);
    const record = jest.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const openDialer = jest.fn().mockRejectedValue(new Error('no dialer'));
    await render(
      <PadrinoPanel
        visit={visit}
        loadDirectory={async () => directory}
        record={record}
        onClose={jest.fn()}
        openDialer={openDialer}
      />,
    );
    await fireEvent.press(await screen.findByTestId('ap-padrino-call'));
    expect(openDialer).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('ap-padrino-call'));
    await screen.findByText('No se pudo abrir el marcador. Marque el número manualmente.');
  });

  it('sin visita abre el marcador sin registrar hechos', async () => {
    const openDialer = jest.fn().mockResolvedValue(true);
    await render(
      <PadrinoPanel
        visit={null}
        loadDirectory={async () => directory}
        onClose={jest.fn()}
        openDialer={openDialer}
      />,
    );
    expect(screen.getByTestId('ap-padrino-reason').props.value).toBe(
      'Consulta al Hospital Padrino',
    );
    await fireEvent.press(await screen.findByTestId('ap-padrino-call'));
    await screen.findByText('Marcador abierto.');
  });

  it('motivo por ruta y mensajes de error', () => {
    const base = postpartum('P-18', []);
    const protocol = (type: 'prolapso' | 'reanimacion_fetal') => ({
      ...base,
      protocols: [{ id: 'p', type, startedAt: local('09:00'), endedAt: null, endReason: null }],
    });
    expect(padrinoReason(protocol('prolapso'))).toBe('Prolapso de cordón');
    expect(padrinoReason(protocol('reanimacion_fetal'))).toMatch(/Monitoría/);
    expect(padrinoReason({ ...base, screen: 'P-25' })).toBe('Remisión');
    expect(padrinoReason({ ...base, screen: 'P-20' })).toBe('Expulsivo');
    expect(padrinoReason(base)).toBe('Trabajo de parto');
    expect(padrinoReason({ ...base, screen: 'P-07' })).toBe('Consulta al Hospital Padrino');
    expect(postpartumErrorMessage('INVALID_PLACENTA_TIME')).toMatch(/futura/);
    expect(postpartumErrorMessage('PAIN_OUT_OF_RANGE')).toMatch(/0 a 10/);
    expect(postpartumErrorMessage('DISCHARGE_DESTINATION_TOO_LONG')).toMatch(/200/);
    expect(postpartumErrorMessage('OTRO')).toBeNull();
  });
});

it('P-00: la lista muestra «Cierre pendiente de confirmación» y el acceso a Hospital Padrino', async () => {
  const pending = {
    ...postpartum('P-25', [birth()]),
    closeConfirmation: 'pending' as const,
    updatedAt: new Date(Date.now() - 13 * 60 * 60 * 1000).toISOString(),
  };
  const open = async () =>
    ({
      list: async () => [pending],
      close: async () => undefined,
      offlineModules: async () => null,
    }) as unknown as VisitServices;
  await render(<ActiveVisitsScreen open={open} />);
  expect(await screen.findByTestId('ap-visit-close-pending-v')).toHaveTextContent(
    'Cierre pendiente de confirmación',
  );
  expect(screen.queryByTestId('ap-continuity-yes-v')).toBeNull();
  await fireEvent.press(screen.getByTestId('ap-open-padrino'));
  await screen.findByTestId('ap-padrino-unavailable');
  await fireEvent.press(screen.getByTestId('ap-padrino-close'));
  expect(screen.queryByTestId('ap-padrino-panel')).toBeNull();
});
