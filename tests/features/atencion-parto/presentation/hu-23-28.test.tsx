import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { advanceIntrapartum } from '../../../../src/features/atencion-parto/application/intrapartum';
import { advanceLabor } from '../../../../src/features/atencion-parto/application/partogram';
import type { VisitRepository } from '../../../../src/features/atencion-parto/application/ports';
import type { Capture, Visit } from '../../../../src/features/atencion-parto/domain/visit';
import { VisitScreen } from '../../../../src/features/atencion-parto/presentation/visit-screen';
import { PENDING_LABEL } from '../../../../src/features/atencion-parto/presentation/intrapartum-screens';
import type { VisitServices } from '../../../../src/features/atencion-parto/infrastructure/visit-services';
import { testParameters } from '../../../support/rule-package';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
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

const local = (time: string) => `2026-12-11T${time}:00-05:00`;
const at = (time: string) => new Date(local(time));
afterEach(async () => {
  await act(async () => {
    jest.runOnlyPendingTimers();
  });
  await cleanup();
  jest.useRealTimers();
});

function labor(screenId: Visit['screen'], entries: Capture[], fields: Capture = {}): Visit {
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
    fields: {
      elegibilidad: 'Elegible',
      eg_semanas: 38,
      eg_dias: 2,
      presentacion: 'Cefálica',
      partos: 0,
      membranas: 'Rotas',
      ...fields,
    },
    eligible: true,
    completed: false,
    closed: false,
    serverVersion: null,
    partogram: {
      id: 'pg',
      entries: entries.map((entry, i) => ({
        id: `e${i}`,
        revision: 1,
        capturedAt: String(entry.hora),
        recordedAt: String(entry.hora),
        fields: { tacto: true, ...entry, hora: null },
      })),
    },
  };
}

async function show(initial: Visit, time: string) {
  jest.useFakeTimers({ now: at(time) });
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
  const open = async () =>
    ({
      get: async () => visit,
      close: async () => undefined,
      intrapartum,
      labor: (current: Visit, action: Parameters<typeof advanceLabor>[2]) =>
        advanceLabor(repository, current, action, () => `id-${++seq}`, clock),
      returnToHemorrhage: jest.fn(),
      closeVisit: jest.fn(),
    }) as unknown as VisitServices;
  await render(<VisitScreen open={open} />);
  return { current: () => visit, intrapartum };
}

it('HU-23: MSG-26 a las 11:01 con 7 cm desde las 08:00 y registro de amniotomía y analgesia', async () => {
  const ctx = await show(labor('P-18', [{ hora: local('08:00'), dilatacion: 7 }]), '11:01');
  expect(await screen.findByTestId('ap-msg-26')).toHaveTextContent(
    '7 cm por más de 3 h: considere titular oxitocina o amniotomía.',
  );
  await fireEvent.press(screen.getByTestId('ap-amniotomy'));
  await screen.findByText(/Amniotomía: Sí/);
  await fireEvent.press(screen.getByTestId('ap-analgesia-Epidural'));
  await screen.findByText('Analgesia obstétrica: Epidural');
  expect(ctx.current().clinicalFacts!.map((fact) => fact.type)).toEqual([
    'amniotomia',
    'analgesia',
  ]);
});

it('HU-24: detención con dinámica adecuada muestra MSG-27 y prepara la referencia', async () => {
  const ctx = await show(labor('P-18', [{ hora: local('08:00'), dilatacion: 6 }]), '12:00');
  await screen.findByTestId('ap-progress-panel');
  expect(screen.queryByTestId('ap-msg-27')).toBeNull();
  await fireEvent.press(screen.getByTestId('ap-dynamics-yes'));
  await screen.findByTestId('ap-msg-27');
  await fireEvent.press(screen.getByTestId('ap-arrest-referral'));
  await screen.findByTestId('ap-transfer-preparation-screen');
  expect(ctx.current()).toMatchObject({ screen: 'P-25', fields: { origen_remision: 'P-18' } });
  await fireEvent.press(screen.getByTestId('ap-return-to-hemorrhage-protocol'));
  await screen.findByTestId('ap-progress-panel');
  expect(ctx.current().screen).toBe('P-18');
});

it('HU-25: expulsivo excedido para nulípara, MSG-01 sin hora y remisión con MSG-23', async () => {
  const ctx = await show(labor('P-20', [{ hora: local('10:00'), dilatacion: 10 }]), '13:01');
  expect(await screen.findByTestId('ap-expulsive-status')).toHaveTextContent(/Nulípara.*EXCEDIDO/);
  expect(screen.getAllByText(new RegExp(PENDING_LABEL)).length).toBeGreaterThan(0);
  await fireEvent.press(screen.getByTestId('ap-birth-yes'));
  await fireEvent.press(screen.getByTestId('ap-save-birth'));
  expect(await screen.findByTestId('ap-birth-error')).toHaveTextContent(
    'Complete este campo para continuar.',
  );
  expect(ctx.intrapartum).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByTestId('ap-expulsive-referral'));
  await screen.findByTestId('ap-transfer-preparation-screen');
  expect(ctx.current().clinicalFacts!.at(-1)!.value).toEqual({ origen: 'expulsivo' });
});

it('HU-26 y HU-27: categoría provisional sin conducta; reanimación con banner y traslado en dos toques', async () => {
  const ctx = await show(
    labor('P-21', [
      {
        hora: local('09:00'),
        dilatacion: 7,
        fcf: 140,
        variabilidad: 'Ausente',
        desaceleraciones: 'Tardías',
      },
    ]),
    '10:00',
  );
  expect(await screen.findByTestId('ap-fetal-category')).toHaveTextContent(/\(provisional\): III/);
  expect(screen.queryByTestId('ap-msg-29')).toBeNull();
  await fireEvent.press(screen.getByTestId('ap-start-resuscitation'));
  expect(await screen.findByTestId('ap-protocol-banner')).toHaveTextContent(
    /Reanimación fetal intrauterina/,
  );
  expect(screen.getByTestId('ap-reassessment-window')).toHaveTextContent(/aún no/);
  expect(screen.getByTestId('ap-reassess-failed')).toBeDisabled();
  await fireEvent.press(screen.getByTestId('ap-banner-transfer'));
  await screen.findByTestId('ap-transfer-preparation-screen');
  expect(ctx.current().fields).toMatchObject({ desenlace_preparado: 'Remisión' });
});

it('HU-27: fallo de la reanimación muestra MSG-28 y la decisión de parto inmediato', async () => {
  const visit = labor('P-21', [{ hora: local('09:00'), dilatacion: 8 }]);
  const ctx = await show(
    {
      ...visit,
      protocols: [
        {
          id: 'r',
          type: 'reanimacion_fetal',
          startedAt: local('10:00'),
          endedAt: null,
          endReason: null,
        },
      ],
    },
    '10:20',
  );
  expect(await screen.findByTestId('ap-reassessment-window')).toHaveTextContent(/reevalúe ahora/);
  await fireEvent.press(screen.getByTestId('ap-reassess-failed'));
  await screen.findByTestId('ap-msg-28');
  await fireEvent.press(screen.getByTestId('ap-immediate-birth'));
  await screen.findByTestId('ap-expulsive-screen');
  expect(ctx.current().protocols![0]).toMatchObject({ endReason: 'parto_inmediato' });
});

it('HU-28: «NO RETIRAR la mano», código con hora y descarte que vuelve al partograma', async () => {
  const visit = labor('P-22', [{ hora: local('09:00'), dilatacion: 8 }], {
    origen_prolapso: 'P-18',
  });
  const ctx = await show(visit, '10:00');
  expect(await screen.findByTestId('ap-no-retirar')).toHaveTextContent(/NO RETIRAR la mano/);
  await fireEvent.press(screen.getByTestId('ap-prolapse-confirm'));
  await screen.findByTestId('ap-prolapse-code-time');
  expect(screen.getByTestId('ap-protocol-banner')).toHaveTextContent(/Prolapso de cordón/);
  await fireEvent.press(screen.getByTestId('ap-prolapse-transfer'));
  await screen.findByTestId('ap-transfer-preparation-screen');
  expect(ctx.current()).toMatchObject({ screen: 'P-25', fields: { prolapso_confirmado: true } });
});

it('HU-28: descartar el prolapso desde el partograma regresa al origen sin código', async () => {
  const ctx = await show(
    labor('P-22', [{ hora: local('09:00'), dilatacion: 8 }], { origen_prolapso: 'P-18' }),
    '10:00',
  );
  await fireEvent.press(await screen.findByTestId('ap-prolapse-discard'));
  await screen.findByTestId('ap-progress-panel');
  expect(ctx.current().protocols ?? []).toEqual([]);
});

describe('NFR-2328-06 · una regla aprobada se activa sin cambiar la app', () => {
  const hypotensive = () => {
    const visit = labor('P-21', [
      {
        hora: local('09:00'),
        dilatacion: 8,
        fcf: 100,
        variabilidad: 'Ausente',
        desaceleraciones: 'Ninguna',
      },
      { hora: local('10:05'), tas: 95 },
      { hora: local('10:10'), tas: 95 },
    ]);
    return {
      ...visit,
      protocols: [
        {
          id: 'r',
          type: 'reanimacion_fetal' as const,
          startedAt: local('10:00'),
          endedAt: null,
          endReason: null,
        },
      ],
    };
  };

  it('pendiente: MSG-29 y MSG-35 no se activan', async () => {
    await show(hypotensive(), '10:12');
    await screen.findByTestId('ap-monitoring-screen');
    expect(screen.queryByTestId('ap-msg-29')).toBeNull();
    expect(screen.queryByTestId('ap-msg-35')).toBeNull();
    expect(
      screen.getByText(new RegExp(`${PENDING_LABEL} · Hipotensión materna persistente`)),
    ).toBeTruthy();
  });

  it('aprobada: MSG-29 por categoría III y MSG-35 por dos TAS menores de 100', async () => {
    const adapter = jest.requireActual<
      typeof import('../../../../src/features/atencion-parto/infrastructure/rules-adapter')
    >('../../../../src/features/atencion-parto/infrastructure/rules-adapter');
    const spy = jest.spyOn(adapter, 'validationStatus').mockReturnValue('aprobada');
    try {
      await show(hypotensive(), '10:12');
      expect(await screen.findByTestId('ap-msg-29')).toHaveTextContent(/categoría III/);
      expect(screen.getByTestId('ap-msg-35')).toHaveTextContent(/fenilefrina/);
    } finally {
      spy.mockRestore();
    }
  });
});

it('HU-26: la toma del partograma ofrece la variabilidad de la FCF para la categoría', async () => {
  await show(labor('P-18', [{ hora: local('09:00'), dilatacion: 6 }]), '10:00');
  await screen.findByTestId('ap-progress-panel');
  await fireEvent.press(screen.getByText('Agregar toma'));
  expect(await screen.findByTestId('ap-take-variabilidad')).toBeTruthy();
});
