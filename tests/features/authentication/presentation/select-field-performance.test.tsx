import { fireEvent, render, screen } from '@testing-library/react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SelectField } from '../../../../src/features/authentication/presentation/components/select-field';

jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: jest.fn(() => ({ top: 0, right: 0, bottom: 0, left: 0 })),
}));

it('does not mount a large options sheet during form entry or while the selector is closed', async () => {
  const options = Array.from({ length: 1120 }, (_, i) => ({
    value: String(i),
    label: `Municipio ${i}`,
  }));
  const normalization = jest.spyOn(String.prototype, 'normalize');
  const labelNormalizations = () =>
    normalization.mock.contexts.filter((value) => String(value).startsWith('Municipio ')).length;
  const select = jest.fn();
  const view = await render(
    <SelectField label="Municipio" value={null} options={options} onSelect={select} searchable />,
  );
  expect(useSafeAreaInsets).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Municipio' }));
  expect(useSafeAreaInsets).toHaveBeenCalled();
  const normalizedLabels = labelNormalizations();
  expect(normalizedLabels).toBe(1120);
  await fireEvent.press(screen.getByRole('button', { name: 'Municipio 0' }));
  expect(select).toHaveBeenCalledWith('0');
  const calls = jest.mocked(useSafeAreaInsets).mock.calls.length;
  await view.rerender(
    <SelectField label="Municipio" value="0" options={options} onSelect={select} searchable />,
  );
  expect(useSafeAreaInsets).toHaveBeenCalledTimes(calls);
  await fireEvent.press(screen.getByRole('button', { name: 'Municipio' }));
  expect(labelNormalizations()).toBe(normalizedLabels);
  await fireEvent.press(screen.getByRole('button', { name: 'Municipio 1' }));
  normalization.mockRestore();
});
