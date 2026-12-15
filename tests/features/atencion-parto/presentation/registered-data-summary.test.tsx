/**
 * Render tests for the registered data summary: highlights, sections, formats and expansion.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import {
  RegisteredDataSummary,
  classifyField,
  displayValue,
  hasReadableLabel,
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
    expect(screen.getByLabelText('Resultados y cierre, 3 datos')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('ap-summary-section-resultados'));
    expect(screen.getByLabelText('Edad: 31 años')).toBeTruthy();
    expect(screen.getByLabelText('IMC: 27.3')).toBeTruthy();
    expect(screen.queryByText(/Origen remision/)).toBeNull();
    expect(screen.queryByText(/Eg dias total/)).toBeNull();
  });

  it('lists clinical records with an optional action', async () => {
    const open = jest.fn();
    await render(
      <RegisteredDataSummary
        values={{}}
        records={[
          {
            key: 'partograma',
            title: 'Partograma',
            detail: '4 tomas · última 15/12/2026 10:40',
            icon: 'chart-timeline-variant',
            actionLabel: 'Ver partograma',
          },
          { key: 'protocolos', title: 'Protocolos', detail: 'Ninguno activo', icon: 'alert' },
        ]}
        onRecordAction={open}
      />,
    );
    expect(screen.getByLabelText('Partograma: 4 tomas · última 15/12/2026 10:40')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('ap-summary-record-action-partograma'));
    expect(open).toHaveBeenCalledWith('partograma');
    expect(screen.queryByTestId('ap-summary-record-action-protocolos')).toBeNull();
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

  it('places intrapartum, postpartum and discharge data in their own clinical step', () => {
    const later = {
      bishop: 8,
      condiciones_induccion: true,
      oxitocina_disponible: true,
      velocidad_oxitocina_registrada: 24,
      fecha_hora_nacimiento: '2026-12-15T10:40:00-05:00',
      uterotonico_alumbramiento: true,
      hora_alumbramiento: '2026-12-15T10:50:00-05:00',
      lactancia: true,
      categoria_metodo: '1',
      desenlace: 'Parto y puerperio inmediato',
      tipo_resolucion: 'Parto vaginal',
      educacion_entregada: 'Signos de alarma',
      confirmar_cierre: true,
    };
    const sections = sectionsOf(later);
    expect(sections.map((section) => section.screen)).toEqual([
      'P-16',
      'P-17',
      'P-20',
      'P-23',
      'P-24',
      'P-25',
    ]);
    const discharge = sections.find((section) => section.screen === 'P-25')!;
    expect(discharge.title).toBe('Egreso y cierre');
    expect(discharge.rows.map((row) => row.field)).toEqual([
      'desenlace',
      'tipo_resolucion',
      'educacion_entregada',
    ]);
    expect(displayValue('velocidad_oxitocina_registrada', 24)).toBe('24 cc/h (4 mUI/min)');
    expect(displayValue('velocidad_oxitocina_registrada', 36)).toBe('36 cc/h (6 mUI/min)');
    expect(displayValue('fecha_hora_nacimiento', '2026-12-15T10:40:00-05:00')).toMatch(
      /^15\/12\/2026 10:40/,
    );
  });

  it('never shows technical or navigation fields', () => {
    const technical = [
      'eg_dias_total',
      'horas_inactividad',
      'fecha_evaluacion',
      'emergencia_abierta',
      'origen_prolapso',
      'origen_remision',
      'origen_egreso',
      'desenlace_preparado',
      'hecho_id',
      'hecho_tipo',
      'parametros_version',
      'cierre_pendiente',
      'fecha_pregunta_cierre',
      'visita_cerrada',
      'visita_activa',
      'evaluacion_ginecologica_guardada',
      'partograma',
      'confirmar_cierre',
    ];
    expect(sectionsOf(Object.fromEntries(technical.map((field) => [field, true])))).toEqual([]);
    technical.forEach((field) => expect(classifyField(field)).toBe('oculto'));
  });

  it('classifies every field the app stores and gives it a readable label', () => {
    const stored = [
      'edad_anios',
      'paridad',
      'tipo_paciente',
      'imc',
      'elegibilidad',
      'fase',
      'clasificacion',
      'tamizaje',
      'acceso_partograma',
      'fecha_valoracion_parto',
      'paciente_sigue_en_atencion',
      'fecha_confirmacion_continuidad',
      'dilatacion_no_evaluada_por_sangrado',
      'fecha_inicio_emergencia',
      'velocidad_oxitocina_registrada',
      'fecha_hora_nacimiento',
      'hora_codigo_prolapso',
      'uterotonico_alumbramiento',
      'hora_alumbramiento',
      'categoria_metodo',
      'categoria_diu',
      'tipo_resolucion',
      'fecha_hora_cesarea',
      'fecha_hora_remision',
      'destino_motivo',
      'educacion_entregada',
      'desenlace',
      'bishop',
      'oxitocina_disponible',
    ];
    stored.forEach((field) => {
      expect(classifyField(field)).not.toBe('oculto');
      expect(hasReadableLabel(field)).toBe(true);
    });
    expect(classifyField('fase')).toBe('resultados');
    expect(classifyField('hora_codigo_prolapso')).toBe('P-22');
    expect(classifyField('campo_nuevo')).toBe('resultados');
    expect(hasReadableLabel('campo_nuevo')).toBe(false);
  });

  it('shows each clinical step once, in the clinical order of the motor', () => {
    const everything = Object.fromEntries(
      [
        'eg_semanas',
        'fecha_nacimiento',
        'tas',
        'fcf',
        'sangrado_tamizaje',
        'contracciones_10',
        'criterio_remision',
        'prolapso_confirmado',
        'bishop',
        'desenlace',
      ].map((field) => [field, 1]),
    );
    const order = sectionsOf(everything).map((section) => section.screen);
    expect(order).toEqual([
      'P-01',
      'P-02',
      'P-03',
      'P-05',
      'P-06',
      'P-04',
      'P-07',
      'P-22',
      'P-16',
      'P-25',
    ]);
    expect(new Set(order).size).toBe(order.length);
  });
});
