/**
 * Referral criteria groups and their fields.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import type { Capture } from './visit';

export interface ReferralItem {
  readonly key: string;
  readonly label: string;
  readonly detail?: string;
  readonly auto?: 'parity' | 'bmi' | 'age';
}
export interface ReferralGroup {
  readonly id: string;
  readonly title: string;
  readonly noneKey: string;
  readonly items: readonly ReferralItem[];
}
export const REFERRAL_GROUPS: readonly ReferralGroup[] = [
  {
    id: 'base',
    title: 'Enfermedades de base',
    items: [
      {
        key: 'remision_base_cardiaca',
        label: 'Enfermedad cardíaca confirmada',
      },
      {
        key: 'remision_base_hipertension',
        label: 'Hipertensión arterial',
      },
      {
        key: 'remision_base_asma',
        label: 'Asma',
      },
      {
        key: 'remision_base_fibrosis',
        label: 'Fibrosis quística',
      },
      {
        key: 'remision_base_conectivo',
        label: 'Lupus, esclerodermia u otra enfermedad del tejido conectivo',
      },
      {
        key: 'remision_base_tiroides',
        label: 'Enfermedad de tiroides',
      },
      {
        key: 'remision_base_diabetes',
        label: 'Diabetes',
      },
      {
        key: 'remision_base_renal',
        label: 'Enfermedad renal crónica',
      },
      {
        key: 'remision_base_otras',
        label: 'Otras enfermedades de base',
        detail:
          'Epilepsia, miastenia, accidente cerebrovascular previo, enfermedad de Crohn, colitis ulcerativa, enfermedad hepática, anormalidades esqueléticas o neurológicas o cáncer previo.',
      },
      {
        key: 'remision_base_psiquiatrica',
        label: 'Enfermedad psiquiátrica',
      },
    ],
    noneKey: 'remision_base_ninguno',
  },
  {
    id: 'hematologicas',
    title: 'Hematológicas e infecciones',
    items: [
      {
        key: 'remision_hematologicas_anemia',
        label: 'Anemia o hemoglobinopatía',
        detail:
          'Anemia de células falciformes o beta talasemia mayor. El documento menciona hemoglobina menor de 11 g/dL y agrega menor de 10 para atención de parto en nivel I; registre la valoración profesional.',
      },
      {
        key: 'remision_hematologicas_coagulacion',
        label: 'Trastornos de coagulación',
        detail:
          'Tromboembolia, púrpura trombocitopénica, plaquetas menores de 150.000, enfermedad de von Willebrand o coagulación alterada en la mujer o el bebé.',
      },
      {
        key: 'remision_hematologicas_anticuerpos',
        label: 'Anticuerpos de enfermedad hemolítica del recién nacido',
      },
      {
        key: 'remision_hematologicas_infecciones',
        label: 'Infecciones',
        detail:
          'Hepatitis B, hepatitis C, VIH, tuberculosis, toxoplasmosis, sífilis, varicela, rubéola o herpes.',
      },
    ],
    noneKey: 'remision_hematologicas_ninguno',
  },
  {
    id: 'antecedentes',
    title: 'Antecedentes y embarazo actual',
    items: [
      {
        key: 'remision_antecedentes_partos',
        label: '4 partos o más',
        auto: 'parity',
      },
      {
        key: 'remision_antecedentes_imc',
        label: 'Índice de masa corporal mayor de 30',
        auto: 'bmi',
      },
      {
        key: 'remision_antecedentes_hemorragia',
        label: 'Hemorragia anteparto de origen desconocido',
        detail: 'Episodio único después de la semana 24.',
      },
      {
        key: 'remision_antecedentes_actual',
        label: 'Complicaciones del embarazo actual',
        detail:
          'Embarazo múltiple, placenta previa, preeclampsia, parto prematuro, ruptura prematura de membranas, desprendimiento de placenta, muerte del bebé en el útero, inducción, distocias, hemorragia anteparto repetida, bebé pequeño o frecuencia cardíaca fetal o doppler anormal.',
      },
      {
        key: 'remision_antecedentes_previos',
        label: 'Antecedentes obstétricos o ginecológicos',
        detail:
          'Bebé de más de 4 kg, muerte fetal o neonatal, encefalopatía o ictericia del bebé, preeclampsia o eclampsia, ruptura del útero, hemorragia posparto, placenta retenida, cesárea, distocia de hombros, desgarro vaginal amplio, cirugía ginecológica mayor, conización o miomas.',
      },
    ],
    noneKey: 'remision_antecedentes_ninguno',
  },
  {
    id: 'sociales',
    title: 'Condiciones sociales',
    items: [
      {
        key: 'remision_sociales_edad',
        label: 'Menor de 15 o mayor de 38 años',
        auto: 'age',
      },
      {
        key: 'remision_sociales_control',
        label: 'Sin control prenatal',
      },
      {
        key: 'remision_sociales_apoyo',
        label: 'Sin red de apoyo',
      },
      {
        key: 'remision_sociales_consumo',
        label: 'Consumo de drogas o alcohol',
      },
    ],
    noneKey: 'remision_sociales_ninguno',
  },
];

export const REFERRAL_FIELD_NAMES = REFERRAL_GROUPS.flatMap((group) => [
  group.noneKey,
  ...group.items.map((item) => item.key),
]);
export function referralValue(item: ReferralItem, fields: Capture): boolean | null {
  const value =
    item.auto === 'parity'
      ? fields.partos
      : item.auto === 'bmi'
        ? fields.imc
        : item.auto === 'age'
          ? fields.edad_anios
          : fields[item.key];
  if (!item.auto) return typeof value === 'boolean' ? value : null;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return item.auto === 'parity'
    ? value >= 4
    : item.auto === 'bmi'
      ? value > 30
      : value < 15 || value > 38;
}
export function referralCapture(values: Capture): {
  readonly fields: Capture;
  readonly errors: readonly string[];
} {
  const fields = { ...values };
  const errors: string[] = [];
  let any = false;
  for (const group of REFERRAL_GROUPS) {
    for (const item of group.items) if (item.auto) fields[item.key] = referralValue(item, values);
    const selected = group.items.some((item) => fields[item.key] === true);
    if (selected) {
      any = true;
      fields[group.noneKey] = false;
    } else if (fields[group.noneKey] !== true)
      errors.push(`${group.title}: seleccione al menos un criterio o Ninguno.`);
  }
  fields.criterio_remision = any ? true : errors.length ? null : false;
  return { fields, errors };
}
