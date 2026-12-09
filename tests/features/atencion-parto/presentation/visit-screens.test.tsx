import { Platform } from 'react-native';
import { createRulesAdapter } from '../../../../src/features/atencion-parto/infrastructure/rules-adapter';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { ActiveVisitsScreen } from '../../../../src/features/atencion-parto/presentation/active-visits-screen';
import { VisitStepForm } from '../../../../src/features/atencion-parto/presentation/visit-step-form';
import type { Visit } from '../../../../src/features/atencion-parto/domain/visit';
import type { VisitServices } from '../../../../src/features/atencion-parto/infrastructure/visit-services';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() } }));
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
    catalog: {
      departments: async () => [{ code: '76', name: 'Valle del Cauca' }],
      municipalities: async () => [
        { code: '76001', name: 'Santiago de Cali', departmentCode: '76' },
        { code: '76109', name: 'Buenaventura', departmentCode: '76' },
      ],
    },
  }),
}));
jest.mock('../../../../src/features/atencion-parto/infrastructure/visit-services', () => ({
  getVisitServices: async () => {
    throw new Error('resources unavailable');
  },
}));

it('shows the pending institutional resources and permits returning to the dashboard', async () => {
  await render(<ActiveVisitsScreen />);
  expect(
    await screen.findByText(
      'Se requiere conexión, identidad válida y reglas y contenidos clínicos autorizados.',
    ),
  ).toBeTruthy();
  await fireEvent.press(screen.getByText('Volver'));
  expect(router.back).toHaveBeenCalled();
});

it.each([
  ['before 12 hours', 12 * 60 * 60 * 1000 - 60_000, false],
  ['at 12 hours', 12 * 60 * 60 * 1000, true],
] as const)('HU-03 shows the continuity question %s', async (_label, idleMs, expected) => {
  const now = Date.now();
  const visit: Visit = {
    id: 'visit-continuity',
    episodeId: 'episode-continuity',
    subject: 'authenticated-user',
    siteId: 'operational-context',
    ruleSetId: 'AP-base-1.3.0',
    openedAt: new Date(now - 13 * 60 * 60 * 1000).toISOString(),
    updatedAt: new Date(now - idleMs).toISOString(),
    screen: 'P-01',
    revision: 1,
    fields: { eg_semanas: 38, eg_dias: 2 },
    eligible: true,
    completed: false,
    closed: false,
    serverVersion: null,
  };
  const open = async () =>
    ({
      list: async () => [visit],
      close: async () => undefined,
    }) as unknown as VisitServices;

  await render(<ActiveVisitsScreen open={open} />);
  expect(await screen.findByTestId('ap-visit-visit-continuity')).toBeTruthy();
  expect(Boolean(screen.queryByText(/¿La paciente sigue en atención\?/))).toBe(expected);
});

it('captures typed eligibility values and preserves explicit No answers', async () => {
  const save = jest.fn(async () => undefined);
  await render(<VisitStepForm screen="P-01" initial={{}} busy={false} onSave={save} />);
  await fireEvent.changeText(screen.getByTestId('ap-eg_semanas-input'), '38');
  await fireEvent.changeText(screen.getByTestId('ap-eg_dias-input'), '2');
  await fireEvent.press(screen.getByTestId('ap-embarazo_gemelar-false'));
  await fireEvent.press(screen.getByTestId('ap-cesarea_previa-false'));
  await fireEvent.press(screen.getByTestId('ap-presentacion-Cefálica'));
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  expect(save).toHaveBeenCalledWith({
    eg_semanas: 38,
    eg_dias: 2,
    embarazo_gemelar: false,
    cesarea_previa: false,
    presentacion: 'Cefálica',
  });
});

it('loads the DANE catalog in admission and lets the user search and select a municipality', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const save = jest.fn(
    async (_fields: Record<string, string | number | boolean | null>) => undefined,
  );
  await render(<VisitStepForm screen="P-02" initial={{}} busy={false} onSave={save} />);

  const field = await screen.findByRole('button', {
    name: 'Municipio registrado en el catálogo DANE · Opcional',
  });
  await fireEvent.press(field);

  const search = await screen.findByLabelText('Buscar municipio o código DANE');
  expect(screen.getByText('Santiago de Cali · Valle del Cauca (76001)')).toBeTruthy();
  await fireEvent.changeText(search, 'buenaventura');
  expect(screen.getByText('Buenaventura · Valle del Cauca (76109)')).toBeTruthy();
  await waitFor(() => {
    expect(screen.queryByText('Santiago de Cali · Valle del Cauca (76001)')).toBeNull();
  });
  await fireEvent.press(
    screen.getByRole('button', { name: 'Buenaventura · Valle del Cauca (76109)' }),
  );
  await fireEvent.press(screen.getByTestId('ap-save-step'));

  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({
      municipio: 'Buenaventura · Valle del Cauca (76109)',
      fecha_ingreso: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    }),
  );
});

it('shows date of birth as DD/MM/YYYY while the stored capture stays ISO', async () => {
  await render(
    <VisitStepForm
      screen="P-02"
      initial={{ fecha_nacimiento: '2000-05-10' }}
      busy={false}
      onSave={async () => undefined}
    />,
  );
  expect(screen.getByText('10/05/2000')).toBeTruthy();
  expect(screen.getByText('Formato de fecha: DD/MM/AAAA.')).toBeTruthy();
});

it('keeps the P-01 emergency action visible but inactive for a new visit', async () => {
  await render(
    <VisitStepForm screen="P-01" initial={{}} busy={false} onSave={async () => undefined} />,
  );
  expect(screen.getByTestId('ap-emergency-entry').props.onPress).toBeUndefined();
  expect(
    screen.getByText(
      'Este acceso aplica durante el seguimiento del trabajo de parto; no inicia una visita de AP.',
    ),
  ).toBeTruthy();

  await fireEvent.changeText(screen.getByTestId('ap-eg_semanas-input'), '37');
  await fireEvent.changeText(screen.getByTestId('ap-eg_dias-input'), '0');
  await fireEvent.press(screen.getByTestId('ap-embarazo_gemelar-false'));
  await fireEvent.press(screen.getByTestId('ap-cesarea_previa-false'));
  await fireEvent.press(screen.getByTestId('ap-presentacion-Cefálica'));
  expect(screen.getByTestId('ap-emergency-entry').props.onPress).toBeUndefined();
  await fireEvent.press(screen.getByTestId('ap-emergency-entry'));
});

it('selects admission date and time, stores a complete ISO timestamp and passes admission rules', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const save = jest.fn(
    async (_fields: Record<string, string | number | boolean | null>) => undefined,
  );
  await render(
    <VisitStepForm
      screen="P-02"
      initial={{
        fecha_nacimiento: '1999-01-13',
        fecha_ingreso: '2026-12-09',
        gestaciones: 1,
        partos: 0,
        cesareas: 0,
        abortos: 0,
      }}
      busy={false}
      onSave={save}
    />,
  );
  expect(screen.queryByTestId('ap-fecha_ingreso-input')).toBeNull();
  await fireEvent.press(screen.getByTestId('ap-fecha_ingreso-picker'));
  const dateOptions = jest.mocked(DateTimePickerAndroid.open).mock.calls.at(-1)![0];
  const selected = new Date(2026, 11, 9, 9, 30);
  // Trigger native date and time confirmations independently.
  await act(async () => {
    dateOptions.onChange!({ type: 'set' } as never, selected);
    const timeOptions = jest.mocked(DateTimePickerAndroid.open).mock.calls.at(-1)![0];
    expect(timeOptions.mode).toBe('time');
    timeOptions.onChange!({ type: 'set' } as never, selected);
  });
  expect(screen.getByText('09/12/2026 09:30')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  const fields = save.mock.calls[0][0] as unknown as Record<string, string | number>;
  expect(fields.fecha_ingreso).toBe(selected.toISOString());
  const rules = createRulesAdapter('AP-base-1.3.0', () => new Date(2026, 11, 10).toISOString());
  const result = await rules.evaluate('P-02', fields);
  expect(result.errors).toEqual([]);
  expect(result.derivedFields).toEqual(expect.objectContaining({ edad_anios: 27 }));
  jest.restoreAllMocks();
});
