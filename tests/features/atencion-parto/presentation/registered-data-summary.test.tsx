/**
 * Render tests for the registered data summary: highlights, sections, formats and expansion.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import {
  RegisteredDataSummary,
  displayValue,
  highlightsOf,
  sectionsOf,
} from '../../../../src/features/atencion-parto/presentation/registered-data-summary';

const values = {
  eg_semanas: 38,
  eg_dias: 2,
  embarazo_gemelar: false,
  cesarea_previa: false,
  presentacion: 'Cefálica',
  elegibilidad: 'Elegible',
  fecha_nacimiento: '1995-04-12',
  fecha_ingreso: '2026-12-15T08:30:00-05:00',
  gestaciones: 2,
  partos: 1,
  cesareas: 0,
  abortos: 0,
  edad_anios: 31,
  tas: 118,
  tad: 76,
  temperatura: 36.5,
  imc: 27.3456,
  dilatacion: 6,
  fcf: 142,
  criterio_remision: true,
  remision_base_hipertension: true,
  remision_base_ninguno: false,
  remision_sociales_edad: false,
  eg_dias_total: 268,
  desenlace_preparado: null,
  origen_remision: 'P-18',
};

describe('RegisteredDataSummary', () => {
  it('shows key highlights with readable values', async () => {
    await render(<RegisteredDataSummary values={values} />);
    expect(screen.getByText('Datos registrados')).toBeTruthy();
    expect(screen.getByLabelText('Edad gestacional: 38+2 sem')).toBeTruthy();
    expect(screen.getByLabelText('Paridad: G2 P1 C0 A0')).toBeTruthy();
    expect(screen.getByLabelText('Presión arterial: 118/76 mmHg')).toBeTruthy();
    expect(screen.getByLabelText('FCF: 142 lpm')).toBeTruthy();
    expect(screen.getByLabelText('Dilatación: 6 cm')).toBeTruthy();
    expect(screen.getByLabelText('Elegibilidad: Elegible')).toBeTruthy();
  });

  it('groups values by step, collapsed until opened, with labels instead of field names', async () => {
    await render(<RegisteredDataSummary values={values} />);
    expect(screen.queryByTestId('ap-summary-rows-P-01')).toBeNull();
    expect(screen.getByLabelText('Elegibilidad, 5 de 5 datos')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('ap-summary-section-P-01'));
    expect(screen.getByLabelText('Embarazo gemelar o múltiple: No')).toBeTruthy();
    expect(screen.getByLabelText('Presentación fetal: Cefálica')).toBeTruthy();
    expect(screen.queryByText(/eg_semanas/)).toBeNull();
    await fireEvent.press(screen.getByTestId('ap-summary-section-P-01'));
    expect(screen.queryByTestId('ap-summary-rows-P-01')).toBeNull();
  });

  it('shows marked referral criteria as chips and hides technical fields', async () => {
    await render(<RegisteredDataSummary values={values} />);
    await fireEvent.press(screen.getByTestId('ap-summary-section-P-07'));
    expect(screen.getByText('Criterios marcados')).toBeTruthy();
    expect(screen.queryByText(/ninguno/i)).toBeNull();
    await fireEvent.press(screen.getByTestId('ap-summary-section-otros'));
    expect(screen.getByLabelText('Edad: 31 años')).toBeTruthy();
    expect(screen.getByLabelText('IMC: 27.3')).toBeTruthy();
    expect(screen.getByLabelText('Origen remision: P-18')).toBeTruthy();
    expect(screen.queryByText(/Eg dias total/)).toBeNull();
  });

  it('renders nothing without registered data', async () => {
    await render(<RegisteredDataSummary values={{ desenlace_preparado: null }} />);
    expect(screen.queryByTestId('ap-registered-data')).toBeNull();
  });
});

describe('registered data helpers', () => {
  it('formats dates, decimals, units, booleans and missing values', () => {
    expect(displayValue('fecha_nacimiento', '1995-04-12')).toBe('12/04/1995');
    expect(displayValue('temperatura', 36.5)).toBe('36.5 °C');
    expect(displayValue('dilatacion', 6)).toBe('6 cm');
    expect(displayValue('eg_semanas', 38)).toBe('38');
    expect(displayValue('cesarea_previa', true)).toBe('Sí');
    expect(displayValue('presentacion', null)).toBe('Sin dato');
    expect(displayValue('fecha_ingreso', 'no es fecha')).toBe('no es fecha');
    expect(displayValue('desconocido', 'x')).toBe('x');
  });

  it('marks a non eligible patient and skips absent highlights', () => {
    expect(highlightsOf({ elegibilidad: 'No elegible' })).toEqual([
      { key: 'elegibilidad', label: 'Elegibilidad', value: 'No elegible', tone: 'negative' },
    ]);
    expect(highlightsOf({ eg_semanas: 37 })[0]?.value).toBe('37+0 sem');
    expect(highlightsOf({ tas: 120 })).toEqual([]);
  });

  it('places a field shared by two steps only in the first one', () => {
    const sections = sectionsOf({ categoria_fetal: 'I' });
    expect(sections.map((section) => section.screen)).toEqual(['P-05']);
  });

  it('orders every captured step once, following the clinical flow', () => {
    const sections = sectionsOf({
      categoria_fetal: 'I',
      sangrado_tamizaje: false,
      dilatacion: 4,
      remision_base_asma: true,
    });
    expect(sections.map((section) => section.screen)).toEqual(['P-05', 'P-06', 'P-04', 'P-07']);
  });
});
