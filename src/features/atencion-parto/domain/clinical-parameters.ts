/**
 * Versioned clinical parameters, their schema validation and the bundled values.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
// Parámetros clínicos versionados (HU-34). La versión empaquetada coincide con la sección
// `parametros` de `reglas_ap.json`; una versión publicada por U-03 la reemplaza si pasa la
// validación de esquema y rangos (NFR-2934-03). Lo pendiente nunca dispara conducta.
export type CellValue = number | 'pendiente';
export type TevCell = CellValue | { readonly sin_tev: CellValue; readonly con_tev: CellValue };
export interface IntervalRow<T> {
  readonly desde?: number;
  readonly desde_incluido?: boolean;
  readonly hasta?: number;
  readonly valor: T;
}
export const HORMONAL_METHODS = [
  'implante',
  'solo_progestina',
  'medroxiprogesterona',
  'orales_combinados',
] as const;
export type HormonalMethod = (typeof HORMONAL_METHODS)[number];

export interface ClinicalParameters {
  readonly schema: 'fvl.ap.parametros.v1';
  readonly version: string;
  readonly progressMaxMinutesByCm: Readonly<Record<number, number>>;
  readonly arrestMinutes: { readonly dinamica: number; readonly oxitocina: number };
  readonly expulsiveLimitMinutes: { readonly Nulípara: number; readonly Multípara: number };
  readonly reassessmentWindowMinutes: readonly [number, number];
  readonly postpartum: { readonly intervalMinutes: number; readonly windowMinutes: number };
  readonly dischargeControlDays: {
    readonly first: readonly [number, number];
    readonly second: number;
  };
  readonly iudMinutes: readonly IntervalRow<CellValue>[];
  readonly hormonalDays: {
    readonly sin: readonly IntervalRow<Readonly<Record<HormonalMethod, TevCell>>>[];
    readonly con: readonly IntervalRow<Readonly<Record<HormonalMethod, TevCell>>>[];
  };
}

type Raw = Record<string, unknown>;
const isRecord = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const fail = (detail: string): never => {
  throw new Error(`AP_PARAMETERS_INVALID:${detail}`);
};
const minutes = (v: unknown, max: number, at: string) =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= max ? v : fail(at);
const category = (v: unknown, at: string): CellValue =>
  v === 'pendiente' || (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 4)
    ? (v as CellValue)
    : fail(at);
const tevCell = (v: unknown, at: string): TevCell =>
  isRecord(v)
    ? { sin_tev: category(v.sin_tev, at), con_tev: category(v.con_tev, at) }
    : category(v, at);

function rows<T>(v: unknown, max: number, at: string, value: (row: Raw) => T): IntervalRow<T>[] {
  if (!Array.isArray(v) || !v.length) return fail(at);
  return v.map((row: unknown, i) => {
    if (!isRecord(row)) return fail(`${at}[${i}]`);
    const desde =
      row.desde === undefined ? undefined : minutes(row.desde, max, `${at}[${i}].desde`);
    const hasta =
      row.hasta === undefined ? undefined : minutes(row.hasta, max, `${at}[${i}].hasta`);
    if (desde !== undefined && hasta !== undefined && desde >= hasta) fail(`${at}[${i}]`);
    return { desde, desde_incluido: row.desde_incluido === true, hasta, valor: value(row) };
  });
}

/** Valida el recurso publicado; lanza `AP_PARAMETERS_INVALID:<ruta>` ante cualquier valor fuera de esquema o rango. */
export function parseClinicalParameters(raw: unknown): ClinicalParameters {
  if (!isRecord(raw) || raw.schema !== 'fvl.ap.parametros.v1') return fail('schema');
  if (typeof raw.version !== 'string' || !/^AP-param-1\.\d+\.\d+$/.test(raw.version))
    return fail('version');
  const progress = isRecord(raw.progreso_max_min_por_cm)
    ? raw.progreso_max_min_por_cm
    : fail('progreso');
  const progressMaxMinutesByCm: Record<number, number> = {};
  for (const cm of [5, 6, 7, 8, 9])
    progressMaxMinutesByCm[cm] = minutes(progress[cm], 1440, `progreso.${cm}`);
  const arrest = isRecord(raw.detencion_min) ? raw.detencion_min : fail('detencion');
  const expulsive = isRecord(raw.expulsivo_limite_min)
    ? raw.expulsivo_limite_min
    : fail('expulsivo');
  const window = Array.isArray(raw.reevaluacion_ventana_min)
    ? raw.reevaluacion_ventana_min
    : fail('reevaluacion');
  const open = minutes(window[0], 240, 'reevaluacion.0');
  const close = minutes(window[1], 240, 'reevaluacion.1');
  if (open >= close) fail('reevaluacion');
  const postpartum = isRecord(raw.posparto) ? raw.posparto : fail('posparto');
  const discharge = isRecord(raw.egreso_controles_dias)
    ? raw.egreso_controles_dias
    : fail('egreso');
  const first = Array.isArray(discharge.primer) ? discharge.primer : fail('egreso.primer');
  const firstFrom = minutes(first[0], 60, 'egreso.primer.0');
  const firstTo = minutes(first[1], 60, 'egreso.primer.1');
  if (firstFrom > firstTo) fail('egreso.primer');
  const contraception = isRecord(raw.anticoncepcion) ? raw.anticoncepcion : fail('anticoncepcion');
  const hormonal = (row: Raw, at: string) => {
    const values = isRecord(row.valores) ? row.valores : fail(at);
    return Object.fromEntries(
      HORMONAL_METHODS.map((method) => [method, tevCell(values[method], `${at}.${method}`)]),
    ) as Record<HormonalMethod, TevCell>;
  };
  return {
    schema: 'fvl.ap.parametros.v1',
    version: raw.version,
    progressMaxMinutesByCm,
    arrestMinutes: {
      dinamica: minutes(arrest.dinamica, 2880, 'detencion.dinamica'),
      oxitocina: minutes(arrest.oxitocina, 2880, 'detencion.oxitocina'),
    },
    expulsiveLimitMinutes: {
      Nulípara: minutes(expulsive['Nulípara'], 1440, 'expulsivo.nulipara'),
      Multípara: minutes(expulsive['Multípara'], 1440, 'expulsivo.multipara'),
    },
    reassessmentWindowMinutes: [open, close],
    postpartum: {
      intervalMinutes: minutes(postpartum.intervalo_min, 120, 'posparto.intervalo'),
      windowMinutes: minutes(postpartum.ventana_min, 1440, 'posparto.ventana'),
    },
    dischargeControlDays: {
      first: [firstFrom, firstTo],
      second: minutes(discharge.segundo, 90, 'egreso.segundo'),
    },
    iudMinutes: rows(contraception.diu_min, 525600, 'diu', (row) =>
      category(row.categoria, 'diu.categoria'),
    ),
    hormonalDays: {
      sin: rows(contraception.sin_lactancia_dias, 3650, 'sin_lactancia', (row) =>
        hormonal(row, 'sin_lactancia'),
      ),
      con: rows(contraception.con_lactancia_dias, 3650, 'con_lactancia', (row) =>
        hormonal(row, 'con_lactancia'),
      ),
    },
  };
}

/** Fila que contiene el valor; un borde sin fila (por ejemplo, 21 días exactos) devuelve null. */
export function rowFor<T>(table: readonly IntervalRow<T>[], value: number): IntervalRow<T> | null {
  return (
    table.find(
      (row) =>
        (row.desde === undefined ||
          value > row.desde ||
          (row.desde_incluido === true && value === row.desde)) &&
        (row.hasta === undefined || value < row.hasta),
    ) ?? null
  );
}

/** Valores empaquetados: idénticos a `reglas_ap.json` → `parametros` (AP-param-1.0.0). */
export const BUNDLED_PARAMETERS: ClinicalParameters = parseClinicalParameters({
  schema: 'fvl.ap.parametros.v1',
  version: 'AP-param-1.0.0',
  progreso_max_min_por_cm: { 5: 360, 6: 300, 7: 180, 8: 150, 9: 120 },
  detencion_min: { dinamica: 240, oxitocina: 360 },
  expulsivo_limite_min: { Nulípara: 180, Multípara: 120 },
  reevaluacion_ventana_min: [15, 30],
  posparto: { intervalo_min: 15, ventana_min: 120 },
  egreso_controles_dias: { primer: [7, 10], segundo: 21 },
  anticoncepcion: {
    diu_min: [
      { hasta: 10, categoria: 2 },
      { desde: 10, desde_incluido: true, hasta: 40320, categoria: 2 },
      { desde: 40320, categoria: 1 },
    ],
    sin_lactancia_dias: [
      {
        hasta: 21,
        valores: { implante: 1, solo_progestina: 1, medroxiprogesterona: 2, orales_combinados: 4 },
      },
      {
        desde: 21,
        hasta: 42,
        valores: {
          implante: 1,
          solo_progestina: 1,
          medroxiprogesterona: { sin_tev: 1, con_tev: 2 },
          orales_combinados: { sin_tev: 2, con_tev: 3 },
        },
      },
      {
        desde: 42,
        valores: { implante: 1, solo_progestina: 1, medroxiprogesterona: 1, orales_combinados: 1 },
      },
    ],
    con_lactancia_dias: [
      {
        hasta: 21,
        valores: { implante: 2, solo_progestina: 2, medroxiprogesterona: 2, orales_combinados: 4 },
      },
      {
        desde: 21,
        hasta: 30,
        valores: {
          implante: 1,
          solo_progestina: 1,
          medroxiprogesterona: { sin_tev: 1, con_tev: 'pendiente' },
          orales_combinados: { sin_tev: 3, con_tev: 4 },
        },
      },
      {
        desde: 30,
        hasta: 42,
        valores: {
          implante: 1,
          solo_progestina: 1,
          medroxiprogesterona: { sin_tev: 1, con_tev: 2 },
          orales_combinados: { sin_tev: 2, con_tev: 'pendiente' },
        },
      },
      {
        desde: 42,
        valores: { implante: 1, solo_progestina: 1, medroxiprogesterona: 1, orales_combinados: 2 },
      },
    ],
  },
});
