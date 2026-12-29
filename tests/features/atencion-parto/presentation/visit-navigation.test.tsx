import { Alert, Linking } from 'react-native';
import { createRulesAdapter } from '../../../../src/features/atencion-parto/infrastructure/rules-adapter';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router, usePreventRemove } from 'expo-router';
import { VisitScreen } from '../../../../src/features/atencion-parto/presentation/visit-screen';
import type { VisitServices } from '../../../../src/features/atencion-parto/infrastructure/visit-services';
import type {
  Visit,
  Capture,
  ScreenId,
} from '../../../../src/features/atencion-parto/domain/visit';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: jest.fn(() => true), replace: jest.fn() },
  useLocalSearchParams: () => ({ visitId: 'navigation-test' }),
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
    catalog: { departments: mockDepartments, municipalities: mockMunicipalities },
  }),
}));
jest.mock('../../../../src/features/atencion-parto/infrastructure/visit-services', () => ({
  getVisitServices: jest.fn(),
}));
const mockDepartments = jest.fn(async () => []);
const mockMunicipalities = jest.fn(async () => []);

const savedFields: Capture = {
  eg_semanas: 38,
  eg_dias: 2,
  embarazo_gemelar: false,
  cesarea_previa: false,
  presentacion: 'Cefálica',
  fecha_nacimiento: '2000-05-10',
  fecha_ingreso: '2026-12-09T08:00:00-05:00',
  municipio: 'Cali · Valle del Cauca (76001)',
  gestaciones: 1,
  partos: 0,
  cesareas: 0,
  abortos: 0,
  edad_anios: 26,
  tas: 120,
  tad: 80,
  fc_materna: 80,
  fr: 18,
  spo2: 98,
  temperatura: 37,
  peso_kg: 70,
  talla_cm: 160,
};
function build(patch: Partial<Visit> = {}) {
  const visit: Visit = {
    id: 'navigation-test',
    episodeId: 'episode',
    subject: 'owner',
    siteId: 'context',
    ruleSetId: 'AP-base-1.3.0',
    openedAt: '2026-12-09T13:00:00Z',
    updatedAt: '2026-12-09T13:00:00Z',
    screen: 'P-03',
    revision: 2,
    fields: savedFields,
    eligible: true,
    completed: false,
    closed: false,
    serverVersion: null,
    ...patch,
  };
  const rules = createRulesAdapter('AP-base-1.3.0', () => '2026-12-09T15:00:00Z');
  const save = jest.fn(
    async (current: Visit, input: Capture, target: ScreenId = current.screen) => {
      const evaluation = rules.evaluate(target, { ...current.fields, ...input });
      if (evaluation.errors.length) return { kind: 'invalid' as const, evaluation };
      return {
        kind: 'saved' as const,
        evaluation,
        visit: {
          ...current,
          revision: current.revision + 1,
          screen: evaluation.nextScreen,
          completed: evaluation.complete,
          eligible: evaluation.eligible ?? current.eligible,
          fields: { ...current.fields, ...input, ...evaluation.derivedFields },
        },
      };
    },
  );
  const close = jest.fn(async () => undefined);
  const open = async () => ({ get: async () => visit, save, close }) as unknown as VisitServices;
  return { visit, save, close, open };
}
beforeEach(() => {
  jest.clearAllMocks();
});

it('edits previous admission and eligibility while preserving drafts at every stage', async () => {
  const owner = build();
  await render(<VisitScreen open={owner.open} />);
  await screen.findByTestId('ap-temperatura-input');
  await fireEvent.changeText(screen.getByTestId('ap-temperatura-input'), '37,9');
  await fireEvent.press(screen.getByTestId('ap-previous-step'));
  expect(screen.getByText('Editar datos: Admisión.')).toBeTruthy();
  expect(screen.getByText('10/05/2000')).toBeTruthy();
  expect(screen.getByTestId('ap-gestaciones-input').props.editable).toBe(true);
  await fireEvent.changeText(screen.getByTestId('ap-gestaciones-input'), '2');
  await fireEvent.press(screen.getByTestId('ap-previous-step-footer'));
  expect(screen.getByTestId('ap-eg_semanas-input').props.value).toBe('38');
  expect(screen.getByText('Editar datos: Elegibilidad.')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  await screen.findByTestId('ap-gestaciones-input');
  expect(screen.getByTestId('ap-gestaciones-input').props.value).toBe('2');
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  await screen.findByTestId('ap-temperatura-input');
  expect(screen.getByTestId('ap-temperatura-input').props.value).toBe('37,9');
  expect(owner.save).toHaveBeenCalledTimes(2);
  expect(owner.save.mock.calls[0][2]).toBe('P-01');
  expect(owner.save.mock.calls[1][2]).toBe('P-02');
  expect(owner.save.mock.calls[1][1]).toEqual(expect.objectContaining({ gestaciones: 2 }));
  expect(owner.save.mock.calls[1][1]).not.toHaveProperty('temperatura');
  expect(router.back).not.toHaveBeenCalled();
});

it.each(['GO_BACK', 'POP'])(
  'routes system %s to the preceding step instead of removing the visit screen',
  async (type) => {
    const owner = build({ screen: 'P-02' });
    await render(<VisitScreen open={owner.open} />);
    await screen.findByTestId('ap-gestaciones-input');
    const [prevent, callback] = jest.mocked(usePreventRemove).mock.calls.at(-1)!;
    expect(prevent).toBe(true);
    await act(async () => callback!({ data: { action: { type } }, repeat: jest.fn() }));
    expect(screen.getByText('Editar datos: Elegibilidad.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('ap-save-step'));
    await screen.findByTestId('ap-gestaciones-input');
    expect(screen.getByTestId('ap-gestaciones-input').props.value).toBe('1');
    expect(owner.save).toHaveBeenCalledTimes(1);
    expect(router.back).not.toHaveBeenCalled();
  },
);

const fetalFields: Capture = {
  fcf: 140,
  variabilidad: 'Normal',
  aceleraciones: 'Presentes',
  desaceleraciones: 'Ninguna',
  categoria_fetal: 'I',
};

it('can consult all preceding stages after HU-05 is complete without reopening the episode for writes', async () => {
  const owner = build({
    screen: 'P-05',
    completed: true,
    revision: 4,
    fields: { ...savedFields, ...fetalFields },
  });
  await render(<VisitScreen open={owner.open} />);
  await screen.findByTestId('ap-fcf-input');
  expect(screen.getByTestId('ap-fcf-input').props.value).toBe('140');
  expect(screen.getByText('Paso 4 de 4')).toBeTruthy();
  // HU-PROP-006: «Módulos clínicos» está oculto por solicitud del usuario (2026-12-15).
  expect(screen.queryByText('Módulos clínicos')).toBeNull();
  expect(
    screen.getByText(
      'Ingreso inicial guardado. La visita permanece activa para consulta y cierre posterior.',
    ),
  ).toBeTruthy();
  for (let step = 0; step < 2; step++)
    await fireEvent.press(screen.getByTestId('ap-previous-step'));
  expect(screen.getByText('Consulta de datos guardados: Admisión.')).toBeTruthy();
  for (let step = 0; step < 2; step++) await fireEvent.press(screen.getByTestId('ap-review-next'));
  expect(screen.getByTestId('ap-fcf-input').props.value).toBe('140');
  expect(screen.queryByTestId('ap-save-step')).toBeNull();
  expect(owner.save).not.toHaveBeenCalled();
  expect(owner.visit.completed).toBe(true);
});

it('exits normally when Back is pressed at eligibility', async () => {
  const owner = build({ screen: 'P-01' });
  await render(<VisitScreen open={owner.open} />);
  await screen.findByTestId('ap-eg_semanas-input');
  await fireEvent.press(screen.getByTestId('ap-previous-step'));
  expect(router.back).toHaveBeenCalledTimes(1);
  expect(owner.save).not.toHaveBeenCalled();
});

it('keeps save-and-continue working after editing an earlier stage', async () => {
  const owner = build();
  await render(<VisitScreen open={owner.open} />);
  await screen.findByTestId('ap-tas-input');
  await fireEvent.changeText(screen.getByTestId('ap-tas-input'), '122');
  await fireEvent.press(screen.getByTestId('ap-previous-step'));
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  await screen.findByTestId('ap-tas-input');
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  await waitFor(() => expect(owner.save).toHaveBeenCalledTimes(2));
  await screen.findByTestId('ap-fcf-input');
  await fireEvent.press(screen.getByTestId('ap-previous-step'));
  expect(screen.getByTestId('ap-tas-input').props.value).toBe('122');
  expect(screen.getByTestId('ap-tas-input').props.editable).toBe(true);
});

it.each([
  ['P-06', false, { sangrado_tamizaje: false }],
  ['P-04', false, { sangrado_tamizaje: false, prolapso_tamizaje: false, dilatacion: 4 }],
  ['P-09', true, { sangrado_tamizaje: true, emergencia_abierta: true }],
] as const)(
  'opens a visit saved beyond HU-05 on %s as a completed intake in consultation mode',
  async (stored, completed, extra) => {
    const owner = build({
      screen: stored,
      completed,
      revision: 6,
      fields: { ...savedFields, ...fetalFields, ...extra },
    });
    await render(<VisitScreen open={owner.open} />);
    await screen.findByTestId('ap-fcf-input');
    expect(screen.getByText('Consulta de datos guardados: Bienestar fetal.')).toBeTruthy();
    expect(screen.queryByTestId('ap-save-step')).toBeNull();
    expect(screen.queryByTestId('ap-emergency-close-referral')).toBeNull();
    expect(
      screen.getByText(
        'Ingreso inicial guardado. La visita permanece activa para consulta y cierre posterior.',
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByTestId('ap-previous-step'));
    expect(
      screen.getByText('Consulta de datos guardados: Signos vitales y antropometría.'),
    ).toBeTruthy();
    expect(owner.save).not.toHaveBeenCalled();
  },
);

it('allows non-back route replacement so session navigation is not trapped', async () => {
  const owner = build();
  await render(<VisitScreen open={owner.open} />);
  await screen.findByTestId('ap-tas-input');
  const callback = jest.mocked(usePreventRemove).mock.calls.at(-1)![1]!;
  const repeat = jest.fn();
  await act(async () => callback({ data: { action: { type: 'REPLACE' } }, repeat }));
  expect(repeat).toHaveBeenCalledTimes(1);
  expect(jest.mocked(usePreventRemove).mock.calls.at(-1)![0]).toBe(false);
});

it('returns to active visits when the visit was opened without a previous route', async () => {
  jest.mocked(router.canGoBack).mockReturnValueOnce(false);
  const owner = build({ screen: 'P-01' });
  await render(<VisitScreen open={owner.open} />);
  await screen.findByTestId('ap-eg_semanas-input');
  await fireEvent.press(screen.getByTestId('ap-previous-step'));
  expect(router.back).not.toHaveBeenCalled();
  expect(router.replace).toHaveBeenCalledWith('/atencion-parto');
});

it('reevaluates eligibility instead of returning to the old cursor when a correction makes the patient ineligible', async () => {
  const owner = build();
  await render(<VisitScreen open={owner.open} />);
  await screen.findByTestId('ap-tas-input');
  await fireEvent.press(screen.getByTestId('ap-previous-step'));
  await fireEvent.press(screen.getByTestId('ap-previous-step'));
  await fireEvent.changeText(screen.getByTestId('ap-eg_semanas-input'), '36');
  await fireEvent.press(screen.getByTestId('ap-save-step'));
  await screen.findByTestId('ap-no-eligible-understood');
  expect(screen.queryByTestId('ap-tas-input')).toBeNull();
  expect(owner.save.mock.calls[0][2]).toBe('P-01');
});

const notEligible = {
  screen: 'P-01' as const,
  completed: true,
  eligible: false,
  fields: { ...savedFields, eg_semanas: 35 },
};

it('opens the phone with the Hospital Padrino number without closing a non eligible visit', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  try {
    const owner = build(notEligible);
    await render(<VisitScreen open={owner.open} />);
    const call = await screen.findByTestId('ap-no-eligible-call');
    expect(screen.getByText('Llamar a Hospital Padrino')).toBeTruthy();
    expect(screen.getByText('(+57) 602 331 9090')).toBeTruthy();
    await fireEvent.press(call);
    expect(openURL).toHaveBeenCalledWith('tel:+576023319090');
    expect(owner.visit.closed).toBe(false);
    expect(screen.getByTestId('ap-no-eligible-understood')).toBeTruthy();
  } finally {
    openURL.mockRestore();
  }
});

it('asks to dial by hand when the phone cannot be opened', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no dialer'));
  try {
    await render(<VisitScreen open={build(notEligible).open} />);
    await fireEvent.press(await screen.findByTestId('ap-no-eligible-call'));
    await screen.findByText('No se pudo abrir el teléfono. Marque (+57) 602 331 9090 manualmente.');
  } finally {
    openURL.mockRestore();
  }
});

it('does not offer the call when the patient is eligible', async () => {
  await render(<VisitScreen open={build().open} />);
  await screen.findByTestId('ap-temperatura-input');
  expect(screen.queryByTestId('ap-no-eligible-call')).toBeNull();
});

it('returns to Inicio without saving or closing an active visit', async () => {
  const owner = build();
  await render(<VisitScreen open={owner.open} />);
  await screen.findByTestId('ap-temperatura-input');
  await fireEvent.press(screen.getByTestId('ap-go-home'));
  expect(router.replace).toHaveBeenCalledWith('/dashboard');
  expect(owner.save).not.toHaveBeenCalled();
  expect(owner.visit.closed).toBe(false);
});

it('allows cancellation before discarding unsaved changes on exit to Inicio', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  try {
    const owner = build();
    await render(<VisitScreen open={owner.open} />);
    await screen.findByTestId('ap-temperatura-input');
    await fireEvent.changeText(screen.getByTestId('ap-temperatura-input'), '37,9');
    await fireEvent.press(screen.getByTestId('ap-go-home'));
    expect(router.replace).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith(
      '¿Volver al inicio?',
      expect.stringContaining('cambios sin guardar'),
      expect.any(Array),
    );
    const buttons = alert.mock.calls.at(-1)?.[2];
    expect(buttons?.[0]?.style).toBe('cancel');
    expect(screen.getByTestId('ap-temperatura-input').props.value).toBe('37,9');
    await act(async () => {
      buttons?.[1]?.onPress?.();
    });
    expect(router.replace).toHaveBeenCalledWith('/dashboard');
    expect(owner.save).not.toHaveBeenCalled();
  } finally {
    alert.mockRestore();
  }
});
