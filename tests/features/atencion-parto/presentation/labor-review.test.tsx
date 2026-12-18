import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { Visit } from '../../../../src/features/atencion-parto/domain/visit';
import { LaborReview } from '../../../../src/features/atencion-parto/presentation/labor-review';

const visit = {
  screen: 'P-17',
  fields: { contracciones_10: 2, oxitocina_disponible: true, velocidad_oxitocina_registrada: 12 },
} as unknown as Visit;

describe('Conducción', () => {
  it.each([
    [true, 'Registro guardado en el dispositivo. Pendiente de sincronizar.'],
    [false, 'No se pudo guardar el registro. Conserva los datos y reintenta.'],
  ])('informa el resultado del guardado: %s', async (saved, message) => {
    const run = jest.fn().mockResolvedValue(saved);
    await render(
      <LaborReview
        visit={visit}
        busy={false}
        run={run}
        closeObservation={jest.fn()}
        onDirty={jest.fn()}
      />,
    );
    await fireEvent.changeText(screen.getByDisplayValue('12'), '24');
    await fireEvent.press(screen.getByText('Guardar registro'));
    expect(run).toHaveBeenCalledWith({ kind: 'conduction-record', available: true, rate: 24 });
    await waitFor(() => expect(screen.getByText(message)).toBeTruthy());
  });

  it('evita guardar dos veces y permite guardar al cambiar el valor', async () => {
    const run = jest.fn().mockResolvedValue(true);
    await render(
      <LaborReview
        visit={visit}
        busy={false}
        run={run}
        closeObservation={jest.fn()}
        onDirty={jest.fn()}
      />,
    );
    const save = () => screen.getByRole('button', { name: 'Guardar registro' });
    expect(save()).toBeDisabled();
    await fireEvent.press(save());
    expect(run).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByDisplayValue('12'), '24');
    expect(save()).toBeEnabled();
    await fireEvent.press(save());
    await waitFor(() => expect(save()).toBeDisabled());
    await fireEvent.press(save());
    expect(run).toHaveBeenCalledTimes(1);
    await fireEvent.changeText(screen.getByDisplayValue('24'), '36');
    expect(save()).toBeEnabled();
  });
});
