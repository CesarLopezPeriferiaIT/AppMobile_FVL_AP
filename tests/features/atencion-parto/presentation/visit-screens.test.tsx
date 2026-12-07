import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { ActiveVisitsScreen } from '../../../../src/features/atencion-parto/presentation/active-visits-screen';
import { VisitStepForm } from '../../../../src/features/atencion-parto/presentation/visit-step-form';
import type { Visit } from '../../../../src/features/atencion-parto/domain/visit';
import type { VisitServices } from '../../../../src/features/atencion-parto/infrastructure/visit-services';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() } }));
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
  expect(screen.getByText('Este acceso aplica durante el seguimiento del trabajo de parto; no inicia una visita de AP.')).toBeTruthy();

  await fireEvent.changeText(screen.getByTestId('ap-eg_semanas-input'), '37');
  await fireEvent.changeText(screen.getByTestId('ap-eg_dias-input'), '0');
  await fireEvent.press(screen.getByTestId('ap-embarazo_gemelar-false'));
  await fireEvent.press(screen.getByTestId('ap-cesarea_previa-false'));
  await fireEvent.press(screen.getByTestId('ap-presentacion-Cefálica'));
  expect(screen.getByTestId('ap-emergency-entry').props.onPress).toBeUndefined();
  await fireEvent.press(screen.getByTestId('ap-emergency-entry'));
});
