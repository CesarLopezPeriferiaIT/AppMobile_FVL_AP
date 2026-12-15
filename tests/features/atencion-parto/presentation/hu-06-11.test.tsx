import { advanceLabor } from '../../../../src/features/atencion-parto/application/partogram';
import { act, fireEvent, render, screen, cleanup } from '@testing-library/react-native';
import { Alert, Platform } from 'react-native';
import { router } from 'expo-router';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { VisitStepForm } from '../../../../src/features/atencion-parto/presentation/visit-step-form';
import { VisitScreen } from '../../../../src/features/atencion-parto/presentation/visit-screen';
import { createRulesAdapter } from '../../../../src/features/atencion-parto/infrastructure/rules-adapter';
import { saveVisitStep } from '../../../../src/features/atencion-parto/application/save-visit-step';
import { closeVisitLocally } from '../../../../src/features/atencion-parto/application/visit-lifecycle';
import { REFERRAL_GROUPS } from '../../../../src/features/atencion-parto/domain/referral-criteria';
import type { Visit, Capture } from '../../../../src/features/atencion-parto/domain/visit';
import type { VisitRepository } from '../../../../src/features/atencion-parto/application/ports';
import type { VisitServices } from '../../../../src/features/atencion-parto/infrastructure/visit-services';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
  useLocalSearchParams: () => ({ visitId: 'hu06-11' }),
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
beforeEach(() => jest.useFakeTimers());
afterEach(async () => {
  await act(async () => {
    jest.runOnlyPendingTimers();
  });
  await cleanup();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const now = () => '2026-12-09T15:00:00Z';
const rules = createRulesAdapter('AP-base-1.5.0', now);
const base: Capture = {
  elegibilidad: 'Elegible',
  eg_semanas: 38,
  eg_dias: 2,
  embarazo_gemelar: false,
  cesarea_previa: false,
  presentacion: 'Cefálica',
  edad_anios: 26,
  partos: 0,
  imc: 25,
  sangrado_tamizaje: false,
  prolapso_tamizaje: false,
  tas: 120,
  tad: 80,
  fc_materna: 80,
  fr: 18,
  temperatura: 37,
  spo2: 98,
  sin_pulsioximetro: false,
  dilatacion: 4,
  categoria_fetal: 'I',
};

async function choose(name: string, label: string) {
  await fireEvent.press(screen.getByTestId(`ap-${name}-select`));
  await fireEvent.press(screen.getByRole('button', { name: label }));
}
async function chooseTime(id: string, date: Date) {
  await fireEvent.press(screen.getByTestId(id));
  await act(async () => {
    jest.mocked(DateTimePickerAndroid.open).mock.calls.at(-1)![0].onChange!(
      { type: 'set' } as never,
      date,
    );
    jest.mocked(DateTimePickerAndroid.open).mock.calls.at(-1)![0].onChange!(
      { type: 'set' } as never,
      date,
    );
  });
}

it.each(['I', 'II', 'III', 'Sin monitoría (solo auscultación)'])(
  'HU-05 captures manual category %s as a list with an integer FCF',
  async (category) => {
    const save = jest.fn(async () => undefined);
    await render(<VisitStepForm screen="P-05" initial={{}} busy={false} onSave={save} />);
    await fireEvent.changeText(screen.getByTestId('ap-fcf-input'), '145');
    await choose('categoria_fetal', category);
    await fireEvent.press(screen.getByTestId('ap-save-step'));
    const values = (save.mock.calls[0] as unknown as [Capture])[0];
    expect(values).toMatchObject({ fcf: 145, categoria_fetal: category });
    expect(rules.evaluate('P-05', values).errors).toEqual([]);
    expect(screen.queryByText(/categoría se mostrará cuando exista/)).toBeNull();
  },
);

it('HU-08 renders four multiple-choice groups with exclusive None and calculated criteria', async () => {
  const save = jest.fn(async () => undefined);
  await render(<VisitStepForm screen="P-07" initial={base} busy={false} onSave={save} />);
  for (const group of REFERRAL_GROUPS) {
    if (group.id !== 'base') await fireEvent.press(screen.getByTestId(`ap-referral-${group.id}`));
    await fireEvent.press(screen.getByTestId(`ap-${group.noneKey}`));
  }
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  let values = (save.mock.calls.at(-1) as unknown as [Capture])[0];
  expect(rules.evaluate('P-07', values).derivedFields?.clasificacion).toBe('Verde');
  await fireEvent.press(screen.getByTestId('ap-remision_base_cardiaca'));
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  values = (save.mock.calls.at(-1) as unknown as [Capture])[0];
  expect(values.remision_base_ninguno).toBe(false);
  expect(values.criterio_remision).toBe(true);
  expect(rules.evaluate('P-07', values).derivedFields?.clasificacion).toBe('Rojo');
});

it('HU-09/10/11 keeps boolean pain, Rh list and local timestamp in the existing capture contract', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const save = jest.fn(async () => undefined);
  await render(<VisitStepForm screen="P-09" initial={base} busy={false} onSave={save} />);
  await fireEvent.press(screen.getByTestId('ap-dolor_abdominal-true'));
  await choose('rh_materno', 'Negativo');
  await choose('ecografia_placenta', 'Placenta previa');
  await chooseTime('ap-hora_salida_traslado-picker', new Date(2026, 11, 8, 8, 30));
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  const values = (save.mock.calls[0] as unknown as [Capture])[0];
  expect(values).toMatchObject({
    dolor_abdominal: true,
    rh_materno: 'Negativo',
    ecografia_placenta: 'Placenta previa',
  });
  expect(values.hora_salida_traslado).toMatch(/^2026-12-08T08:30:00[+-]\d{2}:\d{2}$/);
  const evaluated = rules.evaluate('P-09', values);
  expect(evaluated.errors).toEqual([]);
  expect(evaluated.alerts.join(' ')).toMatch(/No retrase el traslado/);
  jest.restoreAllMocks();
});

it('HU-11 prepares referral without closing and requires an explicit confirmation using the real save and lifecycle services', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  let visit: Visit = {
    id: 'hu06-11',
    episodeId: 'episode',
    subject: 'test',
    siteId: 'context',
    ruleSetId: 'AP-base-1.5.0',
    openedAt: now(),
    updatedAt: now(),
    screen: 'P-09',
    revision: 5,
    fields: { ...base, emergencia_abierta: true },
    eligible: true,
    completed: false,
    closed: false,
    serverVersion: null,
  };
  let id = 0;
  const repository = {
    save: jest.fn(async (updated: Visit) => {
      visit = updated;
    }),
  } as unknown as VisitRepository;
  const close = jest.fn(async (current: Visit, closure: Parameters<typeof closeVisitLocally>[2]) =>
    closeVisitLocally(repository, current, closure, () => String(++id), now),
  );
  const open = async () =>
    ({
      get: async () => visit,
      close: async () => undefined,
      save: async (
        current: Visit,
        fields: Capture,
        target: Visit['screen'],
        prepareReferral?: boolean,
      ) =>
        saveVisitStep(
          repository,
          rules,
          current,
          fields,
          () => String(++id),
          now,
          target,
          prepareReferral,
        ),
      closeVisit: close,
    }) as unknown as VisitServices;
  await render(<VisitScreen open={open} />);
  await screen.findByTestId('ap-open-transfer-preparation');
  await fireEvent.press(screen.getByTestId('ap-open-transfer-preparation'));
  await screen.findByTestId('ap-transfer-preparation-screen');
  expect(visit).toMatchObject({ screen: 'P-25', closed: false });
  expect(close).not.toHaveBeenCalled();
  await cleanup();
  await render(<VisitScreen open={open} />);
  await screen.findByTestId('ap-transfer-preparation-screen');
  await chooseTime('ap-transfer-time', new Date(2026, 11, 8, 8, 30));
  // HU-32: la remisión exige destino y motivo, y el cierre pide confirmación (MSG-33).
  await fireEvent.press(screen.getByTestId('ap-confirm-transfer'));
  expect(screen.getByTestId('ap-discharge-error')).toHaveTextContent(
    'Complete este campo para continuar.',
  );
  await fireEvent.changeText(screen.getByTestId('ap-destination'), 'HUV · hemorragia anteparto');
  await fireEvent.press(screen.getByTestId('ap-education-Signos de alarma'));
  await fireEvent.press(screen.getByTestId('ap-confirm-transfer'));
  expect(screen.getByTestId('ap-msg-33')).toHaveTextContent(
    /^¿Cerrar la visita con desenlace Remisión\?/,
  );
  await fireEvent.press(screen.getByTestId('ap-cancel-close'));
  expect(close).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByTestId('ap-confirm-transfer'));
  await fireEvent.press(screen.getByTestId('ap-confirm-close'));
  expect(close).toHaveBeenCalledTimes(1);
  expect(visit).toMatchObject({
    closed: false,
    closeConfirmation: 'pending',
    fields: {
      desenlace: 'Remisión',
      destino_motivo: 'HUV · hemorragia anteparto',
      educacion_entregada: 'Signos de alarma',
    },
  });
  expect(visit.clinicalFacts?.at(-1)).toMatchObject({ type: 'egreso' });
  expect(screen.getByTestId('ap-close-pending-confirmation')).toBeTruthy();
  expect(visit.fields.hora_salida_traslado).toBe(visit.fields.fecha_hora_remision);
  expect(screen.queryByTestId('ap-emergency-close-referral')).toBeNull();
  expect(screen.queryByTestId('ap-open-transfer-preparation')).toBeNull();
  await cleanup();
  jest.restoreAllMocks();
});

it.each(['P-09', 'P-22'] as const)(
  'does not offer another referral closure when reopening a closed %s visit',
  async (screenId) => {
    const closeVisit = jest.fn();
    const visit: Visit = {
      id: 'hu06-11',
      episodeId: 'episode',
      subject: 'test',
      siteId: 'context',
      ruleSetId: 'AP-base-1.5.0',
      openedAt: now(),
      updatedAt: now(),
      screen: screenId,
      revision: 7,
      fields: { ...base, emergencia_abierta: true, desenlace: 'Remisión' },
      eligible: true,
      completed: true,
      closed: true,
      serverVersion: null,
    };
    const open = async () =>
      ({
        get: async () => visit,
        close: async () => undefined,
        closeVisit,
      }) as unknown as VisitServices;
    await render(<VisitScreen open={open} />);
    await screen.findByText('Cierre confirmado por el servidor.');
    expect(screen.queryByTestId('ap-emergency-close-referral')).toBeNull();
    expect(screen.queryByTestId('ap-emergency-referral-time')).toBeNull();
    expect(
      screen.queryByText(
        'La emergencia queda abierta y la visita permanece activa hasta registrar la remisión.',
      ),
    ).toBeNull();
    expect(closeVisit).not.toHaveBeenCalled();
  },
);

it('offers Inicio without closing the saved visit', async () => {
  const closeVisit = jest.fn();
  const visit: Visit = {
    id: 'hu06-11',
    episodeId: 'episode',
    subject: 'test',
    siteId: 'context',
    ruleSetId: 'AP-base-1.5.0',
    openedAt: now(),
    updatedAt: now(),
    screen: 'P-09',
    revision: 6,
    fields: { ...base, emergencia_abierta: true },
    eligible: true,
    completed: true,
    closed: false,
    serverVersion: null,
  };
  const open = async () =>
    ({
      get: async () => visit,
      close: async () => undefined,
      closeVisit,
    }) as unknown as VisitServices;
  await render(<VisitScreen open={open} />);
  await screen.findByTestId('ap-emergency-close-referral');
  jest.mocked(router.replace).mockClear();
  await fireEvent.press(screen.getByTestId('ap-go-home'));
  expect(router.replace).toHaveBeenCalledWith('/dashboard');
  expect(closeVisit).not.toHaveBeenCalled();
  expect(visit.closed).toBe(false);
});

it('asks before discarding unsaved fields when returning home', async () => {
  const alert = jest.spyOn(Alert, 'alert');
  const visit: Visit = {
    id: 'hu06-11',
    episodeId: 'episode',
    subject: 'test',
    siteId: 'context',
    ruleSetId: 'AP-base-1.5.0',
    openedAt: now(),
    updatedAt: now(),
    screen: 'P-05',
    revision: 3,
    fields: base,
    eligible: true,
    completed: false,
    closed: false,
    serverVersion: null,
  };
  const open = async () =>
    ({ get: async () => visit, close: async () => undefined }) as unknown as VisitServices;
  await render(<VisitScreen open={open} />);
  await screen.findByTestId('ap-save-step');
  await fireEvent.changeText(screen.getByTestId('ap-fcf-input'), '150');
  jest.mocked(router.replace).mockClear();
  await fireEvent.press(screen.getByTestId('ap-go-home'));
  expect(alert).toHaveBeenCalledWith(
    '¿Volver al inicio?',
    expect.stringContaining('cambios sin guardar'),
    expect.any(Array),
  );
  expect(router.replace).not.toHaveBeenCalled();
  const buttons = alert.mock.calls.at(-1)?.[2];
  expect(buttons?.[0]?.style).toBe('cancel');
  await act(async () => {
    buttons?.[1]?.onPress?.();
  });
  expect(router.replace).toHaveBeenCalledWith('/dashboard');
});

it('opens the partogram from ordinary classification with the saved professional assessment', async () => {
  let visit: Visit = {
    id: 'labor-ui',
    episodeId: 'episode',
    subject: 'test',
    siteId: 'context',
    ruleSetId: 'AP-base-1.5.0',
    openedAt: now(),
    updatedAt: now(),
    screen: 'P-07',
    revision: 8,
    eligible: true,
    completed: true,
    closed: false,
    serverVersion: null,
    fields: { ...base, trabajo_parto_confirmado: true, dilatacion: 5, clasificacion: 'Verde' },
  };
  const repository = {
    save: jest.fn(async (updated: Visit) => {
      visit = updated;
    }),
  } as unknown as VisitRepository;
  let sequence = 0;
  const open = async () =>
    ({
      get: async () => visit,
      close: async () => undefined,
      labor: (current: Visit, action: Parameters<typeof advanceLabor>[2]) =>
        advanceLabor(repository, current, action, () => String(++sequence), now),
    }) as unknown as VisitServices;
  await render(<VisitScreen open={open} />);
  await fireEvent.press(await screen.findByTestId('ap-continue-labor'));
  await screen.findByText('Trabajo de parto confirmado: Sí');
  await fireEvent.press(screen.getByRole('button', { name: 'Iniciar partograma' }));
  await screen.findByText('Tomas registradas: 1');
  // «Datos registrados» resume el partograma y ofrece ir a él mientras está en pantalla.
  expect(screen.getByTestId('ap-summary-record-partograma')).toBeTruthy();
  expect(screen.getByLabelText(/^Partograma: 1 toma · última /)).toBeTruthy();
  await fireEvent.press(screen.getByTestId('ap-summary-record-action-partograma'));
  expect(visit).toMatchObject({
    screen: 'P-18',
    closed: false,
    partogram: { entries: [{ fields: { dilatacion: 5 } }] },
  });
});
