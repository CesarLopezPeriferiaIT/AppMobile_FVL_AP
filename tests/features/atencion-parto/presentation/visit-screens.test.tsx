import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { ActiveVisitsScreen } from '../../../../src/features/atencion-parto/presentation/active-visits-screen';
import { VisitScreen } from '../../../../src/features/atencion-parto/presentation/visit-screen';
import { VisitStepForm } from '../../../../src/features/atencion-parto/presentation/visit-step-form';
import type { Visit } from '../../../../src/features/atencion-parto/domain/visit';
import type { VisitServices } from '../../../../src/features/atencion-parto/infrastructure/visit-services';

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ visitId: 'visit-test' }),
  router: { push: jest.fn(), back: jest.fn() },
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

it('shows fetal category as read-only in P-05', async () => {
  await render(
    <VisitStepForm
      screen="P-05"
      initial={{ fcf: 145, variabilidad: 'Normal' }}
      busy={false}
      onSave={async () => undefined}
    />,
  );
  expect(screen.getByText('Categoría del trazado')).toBeTruthy();
  expect(
    screen.getByText(
      'La categoría se mostrará cuando exista una regla clínica aprobada que pueda calcularla.',
    ),
  ).toBeTruthy();
  expect(screen.queryByTestId('ap-categoria_fetal-I')).toBeNull();
  expect(screen.queryByTestId('ap-categoria_fetal-input')).toBeNull();
});

it('updates P-06 required labels after a single positive answer', async () => {
  await render(
    <VisitStepForm screen="P-06" initial={{}} busy={false} onSave={async () => undefined} />,
  );
  expect(
    screen.getByText(/Resultado del tamizaje de prolapso de cordón · Obligatorio/),
  ).toBeTruthy();
  await fireEvent.press(screen.getByTestId('ap-sangrado_tamizaje-true'));
  expect(screen.getByText(/Resultado del tamizaje de prolapso de cordón · Opcional/)).toBeTruthy();
});

it('shows the calculated P-07 result and derived conduct', async () => {
  const visit: Visit = {
    id: 'visit-test',
    episodeId: 'episode-test',
    subject: 'subject-test',
    siteId: 'site-test',
    ruleSetId: 'AP-base-1.3.0',
    openedAt: '2026-12-07T12:00:00Z',
    updatedAt: '2026-12-07T12:01:00Z',
    screen: 'P-07',
    revision: 1,
    fields: { clasificacion: 'Verde' },
    eligible: true,
    completed: true,
    closed: false,
    serverVersion: null,
    guidance: ['Continuar en nivel I según Variables clínicas.'],
  };
  const services = {
    get: async () => visit,
    close: async () => undefined,
  } as unknown as VisitServices;
  const open = async () => services;

  await render(<VisitScreen open={open} />);
  expect(await screen.findByText('Clasificación de ingreso')).toBeTruthy();
  expect(screen.getByText('Verde')).toBeTruthy();
  expect(screen.getByText('Continuar en nivel I según Variables clínicas.')).toBeTruthy();
});

it('opens P-25 as a preparation view without closing or asserting a completed transfer', async () => {
  const visit: Visit = {
    id: 'visit-test',
    episodeId: 'episode-test',
    subject: 'subject-test',
    siteId: 'site-test',
    ruleSetId: 'AP-base-1.3.0',
    openedAt: '2026-12-07T12:00:00Z',
    updatedAt: '2026-12-07T12:01:00Z',
    screen: 'P-09',
    revision: 1,
    fields: {},
    eligible: true,
    completed: true,
    closed: false,
    serverVersion: null,
  };
  const closeVisit = jest.fn();
  const services = {
    get: async () => visit,
    close: async () => undefined,
    closeVisit,
  } as unknown as VisitServices;
  const open = async () => services;

  await render(<VisitScreen open={open} />);
  await fireEvent.press(await screen.findByTestId('ap-open-transfer-preparation'));
  expect(screen.getByTestId('ap-transfer-preparation-screen')).toBeTruthy();
  expect(
    screen.getByText('Desenlace: Remisión (precargado; pendiente de confirmación).'),
  ).toBeTruthy();
  expect(screen.queryByTestId('ap-emergency-close-referral')).toBeNull();
  expect(screen.getByText(/No se muestra un contacto sin verificar/)).toBeTruthy();
  expect(closeVisit).not.toHaveBeenCalled();
});
