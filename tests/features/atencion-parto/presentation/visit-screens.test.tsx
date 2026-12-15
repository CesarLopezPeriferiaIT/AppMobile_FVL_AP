import { VisitClosureControls } from '../../../../src/features/atencion-parto/presentation/visit-closure-controls';
import { formatDateTimeForStorage } from '../../../../src/features/atencion-parto/presentation/date-only';
import { Platform } from 'react-native';
import { createRulesAdapter } from '../../../../src/features/atencion-parto/infrastructure/rules-adapter';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { ActiveVisitsScreen } from '../../../../src/features/atencion-parto/presentation/active-visits-screen';
import { VisitScreen } from '../../../../src/features/atencion-parto/presentation/visit-screen';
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
  // HU-PROP-006: «Módulos clínicos» está oculto por solicitud del usuario (2026-12-15).
  expect(screen.queryByText('Módulos clínicos')).toBeNull();
});

it('captures typed eligibility values and preserves explicit No answers', async () => {
  const save = jest.fn(async () => undefined);
  await render(<VisitStepForm screen="P-01" initial={{}} busy={false} onSave={save} />);
  await fireEvent.changeText(screen.getByTestId('ap-eg_semanas-input'), '38');
  await fireEvent.changeText(screen.getByTestId('ap-eg_dias-input'), '2');
  await fireEvent.press(screen.getByTestId('ap-embarazo_gemelar-false'));
  await fireEvent.press(screen.getByTestId('ap-cesarea_previa-false'));
  await fireEvent.press(screen.getByTestId('ap-presentacion-select'));
  await fireEvent.press(screen.getByRole('button', { name: 'Cefálica (de cabeza)' }));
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
    name: 'Municipio registrado en el catálogo DANE',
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
  await fireEvent.press(screen.getByTestId('ap-presentacion-select'));
  await fireEvent.press(screen.getByRole('button', { name: 'Cefálica (de cabeza)' }));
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
  expect(fields.fecha_ingreso).toBe(formatDateTimeForStorage(selected));
  const rules = createRulesAdapter('AP-base-1.3.0', () => new Date(2026, 11, 10).toISOString());
  const result = await rules.evaluate('P-02', fields);
  expect(result.errors).toEqual([]);
  expect(result.derivedFields).toEqual(expect.objectContaining({ edad_anios: 27 }));
  jest.restoreAllMocks();
});

it('preserves the decimal separator while typing and submits JSON numbers with the existing clinical keys', async () => {
  const save = jest.fn(async () => undefined);
  await render(
    <VisitStepForm
      screen="P-03"
      initial={{ tas: 120, tad: 80, fc_materna: 80, fr: 18, spo2: 98, talla_cm: 160 }}
      busy={false}
      onSave={save}
    />,
  );
  await fireEvent.changeText(screen.getByTestId('ap-temperatura-input'), '37,');
  expect(screen.getByTestId('ap-temperatura-input').props.value).toBe('37,');
  await fireEvent.changeText(screen.getByTestId('ap-temperatura-input'), '37,9');
  await fireEvent.changeText(screen.getByTestId('ap-peso_kg-input'), '70.5');
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ temperatura: 37.9, peso_kg: 70.5, talla_cm: 160 }),
  );
  expect(screen.getByTestId('ap-talla_cm-input').props.keyboardType).toBe('number-pad');
  expect(screen.getByTestId('ap-temperatura-input').props.keyboardType).toBe('decimal-pad');
});

it.each([
  ['P-05', 'fcf', '140.5', 140],
  ['P-02', 'gestaciones', '1,5', 1],
] as const)('prevents a fractional %s %s without truncation', async (step, name, value, whole) => {
  const message = 'Ingrese un número entero, sin decimales.';
  const save = jest.fn(async () => undefined);
  await render(<VisitStepForm screen={step} initial={{}} busy={false} onSave={save} />);
  await fireEvent.changeText(screen.getByTestId(`ap-${name}-input`), value);
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByText(message)).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId(`ap-${name}-input`), String(whole));
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ [name]: whole }));
});

it('rejects extra precision instead of rounding and accepts a corrected temperature', async () => {
  const save = jest.fn(async () => undefined);
  await render(<VisitStepForm screen="P-03" initial={{}} busy={false} onSave={save} />);
  await fireEvent.changeText(screen.getByTestId('ap-temperatura-input'), '37,95');
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByText('Ingrese como máximo 1 decimal, sin redondear el dato.')).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('ap-temperatura-input'), '37,9');
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ temperatura: 37.9 }));
});

it('uses independent unavailability checkboxes, preserves available measurements and clears hidden values', async () => {
  const save = jest.fn(async () => undefined);
  await render(
    <VisitStepForm
      screen="P-03"
      initial={{ peso_kg: 70, talla_cm: 160, spo2: 98 }}
      busy={false}
      onSave={save}
    />,
  );
  await fireEvent.press(screen.getByTestId('ap-peso_no_disponible-true'));
  await fireEvent.press(screen.getByTestId('ap-sin_pulsioximetro-true'));
  expect(screen.queryByTestId('ap-peso_kg-input')).toBeNull();
  expect(screen.queryByTestId('ap-spo2-input')).toBeNull();
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({
      peso_no_disponible: true,
      peso_kg: null,
      talla_cm: 160,
      sin_pulsioximetro: true,
      spo2: null,
    }),
  );
  await fireEvent.press(screen.getByTestId('ap-peso_no_disponible-false'));
  expect(screen.getByTestId('ap-peso_kg-input').props.value).toBe('');
});

it('allows clearing optional membranes while keeping required choices exclusive', async () => {
  const save = jest.fn(async () => undefined);
  await render(<VisitStepForm screen="P-04" initial={{}} busy={false} onSave={save} />);
  await fireEvent.press(screen.getByTestId('ap-membranas-select'));
  await fireEvent.press(screen.getByRole('button', { name: 'Rotas' }));
  await fireEvent.press(screen.getByTestId('ap-membranas-select'));
  await fireEvent.press(screen.getByRole('button', { name: 'Íntegras' }));
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ membranas: 'Íntegras' }));
  await fireEvent.press(screen.getByTestId('ap-membranas-clear'));
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ membranas: null }));
});

it('HU-03 selects a closure date and time without typing ISO and keeps unknown available', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const close = jest.fn(async () => undefined);
  await render(<VisitClosureControls busy={false} onClose={close} />);
  await fireEvent.press(screen.getByTestId('ap-close-unknown'));
  expect(close).toHaveBeenCalledWith({ kind: 'unknown' });
  await fireEvent.press(screen.getByTestId('ap-closure-time'));
  const selected = new Date(2026, 11, 9, 8, 10);
  await act(async () => {
    jest.mocked(DateTimePickerAndroid.open).mock.calls.at(-1)![0].onChange!(
      { type: 'set' } as never,
      selected,
    );
    jest.mocked(DateTimePickerAndroid.open).mock.calls.at(-1)![0].onChange!(
      { type: 'set' } as never,
      selected,
    );
  });
  expect(screen.getByText('09/12/2026 08:10')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('ap-close-referral'));
  expect(close).toHaveBeenLastCalledWith({
    kind: 'referral',
    at: formatDateTimeForStorage(selected),
  });
  jest.restoreAllMocks();
});

it('iOS preserves the ISO contract when confirming its localized date and time picker', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  const save = jest.fn(async () => undefined);
  const initial = new Date(2026, 11, 9, 8, 10);
  await render(
    <VisitStepForm
      screen="P-02"
      initial={{ fecha_ingreso: initial.toISOString() }}
      busy={false}
      onSave={save}
    />,
  );
  await fireEvent.press(screen.getByTestId('ap-fecha_ingreso-picker'));
  expect(screen.getByText('Seleccione fecha y hora de ingreso')).toBeTruthy();
  await fireEvent.press(screen.getByText('Usar fecha'));
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ fecha_ingreso: formatDateTimeForStorage(initial) }),
  );
  jest.restoreAllMocks();
});

it.each([
  ['P-01', 'embarazo_gemelar'],
  ['P-01', 'cesarea_previa'],
  ['P-03', 'sin_pulsioximetro'],
  ['P-03', 'peso_no_disponible'],
  ['P-03', 'talla_no_disponible'],
] as const)(
  '%s %s provides exclusive Yes/No checkboxes and preserves boolean false',
  async (step, name) => {
    const save = jest.fn(async () => undefined);
    await render(<VisitStepForm screen={step} initial={{}} busy={false} onSave={save} />);
    await fireEvent.press(screen.getByTestId(`ap-${name}-true`));
    await fireEvent.press(screen.getByTestId('ap-save-step'));
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ [name]: true }));
    await fireEvent.press(screen.getByTestId(`ap-${name}-false`));
    await fireEvent.press(screen.getByTestId(`ap-${name}-false`));
    await fireEvent.press(screen.getByTestId('ap-save-step'));
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ [name]: false }));
  },
);

it.each([
  ['Cefálica (de cabeza)', 'Cefálica', true],
  ['Podálica (de nalgas o pies)', 'Podálica', false],
  ['Transversa (atravesado)', 'Transversa', false],
] as const)(
  'selects presentation %s from a list and preserves its canonical clinical value',
  async (optionLabel, value, eligible) => {
    const save = jest.fn(async () => undefined);
    await render(
      <VisitStepForm
        screen="P-01"
        initial={{ eg_semanas: 38, eg_dias: 2, embarazo_gemelar: false, cesarea_previa: false }}
        busy={false}
        onSave={save}
      />,
    );
    expect(screen.queryByTestId(`ap-presentacion-${value}`)).toBeNull();
    expect(screen.queryByTestId('ap-presentacion-clear')).toBeNull();
    await fireEvent.press(screen.getByTestId('ap-presentacion-select'));
    expect(screen.getByRole('button', { name: 'Cefálica (de cabeza)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Podálica (de nalgas o pies)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Transversa (atravesado)' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: optionLabel }));
    await fireEvent.press(screen.getByTestId('ap-save-step'));
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ presentacion: value }));
    const captured = (
      save.mock.calls[0] as unknown as [
        Parameters<ReturnType<typeof createRulesAdapter>['evaluate']>[1],
      ]
    )[0];
    const decision = createRulesAdapter('AP-base-1.3.0', () => '2026-12-09T12:00:00Z').evaluate(
      'P-01',
      captured,
    );
    expect(decision.errors).toEqual([]);
    expect(decision.eligible).toBe(eligible);
  },
);

it.each(['I', 'II', 'III', 'Sin monitoría (solo auscultación)'])(
  'HU-05 lets the professional choose the trace category %s as a list',
  async (category) => {
    const rules = createRulesAdapter('AP-base-1.3.0', () => '2026-12-15T12:00:00Z');
    const save = jest.fn(async () => undefined);
    await render(<VisitStepForm screen="P-05" initial={{}} busy={false} onSave={save} />);
    expect(screen.queryByText(/categoría se mostrará cuando exista/)).toBeNull();
    await fireEvent.changeText(screen.getByTestId('ap-fcf-input'), '145');
    await fireEvent.press(screen.getByTestId('ap-categoria_fetal-select'));
    await fireEvent.press(screen.getByRole('button', { name: category }));
    await fireEvent.press(screen.getByTestId('ap-save-step'));
    const values = (save.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(values).toMatchObject({ fcf: 145, categoria_fetal: category });
    expect(rules.evaluate('P-05', values as never).errors).toEqual([]);
  },
);
