/**
 * Partogram screen with takes and rectifications.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Button } from '../../../shared/components/app-button';
import { LabeledTextInput } from '../../../shared/components/labeled-text-input';
import { colors, designTokens } from '../../../core/theme';
import { SelectField } from '../../authentication/presentation/components/select-field';
import type { LaborAction } from '../application/partogram';
import { currentEntries, type PartogramEntry } from '../domain/partogram';
import type { Capture, Visit } from '../domain/visit';
import { DateOnlyField } from './date-only-field';
import { ClinicalCheckbox, ClinicalCheckboxGroup } from './clinical-checkbox';
import { formatDateTimeForDisplay } from './date-only';

const numeric = [
  ['fcf', 'Frecuencia cardíaca fetal (lpm)', 50, 220, false],
  ['tas', 'Presión sistólica (mmHg)', 50, 250, true],
  ['tad', 'Presión diastólica (mmHg)', 20, 150, true],
  ['fc_materna', 'Frecuencia cardíaca materna (lpm)', 30, 220, true],
  ['temperatura', 'Temperatura (°C)', 32, 43, false],
  ['dilatacion', 'Dilatación (cm)', 0, 10, false],
  ['contracciones_10', 'Contracciones en 10 minutos', 0, 7, true],
  ['duracion_contracciones', 'Duración de la contracción (s)', 0, 120, true],
  ['borramiento', 'Borramiento (%)', 0, 100, true],
  ['dosis_oxitocina', 'Dosis registrada de oxitocina (mUI/min)', 0, null, false],
] as const;
const lists = [
  ['membranas', 'Membranas', ['Íntegras', 'Rotas']],
  // Opcional (V-17). «Normal» corresponde a variabilidad moderada (6 a 25 lpm) en el flujograma.
  ['variabilidad', 'Variabilidad de la FCF', ['Ausente', 'Mínima', 'Normal', 'Marcada']],
  [
    'desaceleraciones',
    'Desaceleraciones de la FCF',
    ['Ninguna', 'Tempranas', 'Tardías', 'Variables'],
  ],
  ['liquido_amniotico', 'Líquido amniótico', ['Claro', 'Teñido', 'Sanguinolento', 'Ausente']],
  ['periodo', 'Periodo', ['Dilatación', 'Expulsivo']],
] as const;
const booleans = [
  ['tacto', 'Realizó tacto vaginal'],
  ['orino', 'Orinó'],
  ['infusion_uterotonica_activa', 'Infusión uterotónica activa'],
  ['cambio_clinico', 'Cambio clínico'],
] as const;

type Props = {
  visit: Visit;
  busy: boolean;
  run: (action: LaborAction) => Promise<boolean>;
  onDirty: (dirty: boolean) => void;
};
export function PartogramScreen({ visit, busy, run, onDirty }: Props) {
  const [editing, setEditing] = useState<PartogramEntry | 'new' | null>(null);
  const [values, setValues] = useState<Capture>({});
  const [at, setAt] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const partogram = visit.partogram;
  if (!partogram) return null;
  const entries = currentEntries(partogram);

  function edit(entry: PartogramEntry | 'new') {
    setEditing(entry);
    setAt(entry === 'new' ? null : entry.capturedAt);
    setValues(entry === 'new' ? {} : entry.fields);
    setError('');
    onDirty(true);
  }
  function cancel() {
    setEditing(null);
    setError('');
    onDirty(false);
  }
  async function save() {
    if (!at || !editing) {
      setError('Fecha y hora: Complete este campo para continuar.');
      return;
    }
    const fields = { ...values };
    for (const [name, label, min, max, integer] of numeric) {
      if (fields[name] == null || fields[name] === '') {
        fields[name] = null;
        continue;
      }
      const raw = String(fields[name]).trim();
      const n = Number(raw.replace(',', '.'));
      if (
        !/^\d+(?:[.,]\d+)?$/.test(raw) ||
        !Number.isFinite(n) ||
        n < min ||
        (max !== null && n > max) ||
        (integer && !Number.isInteger(n))
      ) {
        setError(
          name === 'borramiento'
            ? 'El borramiento debe ser un número entero de 0 a 100 %.'
            : `${label}: Revise el tipo o formato del dato.`,
        );
        return;
      }
      fields[name] = n;
    }
    if (
      typeof fields.tas === 'number' &&
      typeof fields.tad === 'number' &&
      fields.tas <= fields.tad
    ) {
      setError('La presión sistólica debe ser mayor que la diastólica.');
      return;
    }
    if (fields.tacto === true && !fields.periodo) {
      setError('Periodo: Complete este campo para continuar.');
      return;
    }
    setError('');
    if (
      await run({ kind: 'take', at, fields, entryId: editing === 'new' ? undefined : editing.id })
    )
      cancel();
  }

  return (
    <View style={styles.card}>
      <Text variant="headlineSmall" style={styles.title}>
        Partograma
      </Text>
      <Text>
        Ingreso: {formatDateTimeForDisplay(String(visit.fields.fecha_ingreso ?? '')) ?? 'Sin dato'}
      </Text>
      <Text>
        Edad gestacional: {visit.fields.eg_semanas}+{visit.fields.eg_dias} ·{' '}
        {visit.fields.presentacion}
      </Text>
      <Text>Tomas registradas: {entries.length}</Text>
      {editing ? (
        <>
          <Text variant="titleSmall" style={styles.subtitle}>
            {editing === 'new' ? 'Nueva toma' : 'Rectificar toma'}
          </Text>
          {error ? (
            <Text accessibilityLiveRegion="polite" style={{ color: colors.critical }}>
              {error}
            </Text>
          ) : null}
          <DateOnlyField
            label="Fecha y hora de la toma · Obligatorio"
            testID="ap-take-date"
            includeTime
            pickerTitle="Seleccione fecha y hora de la toma"
            value={at}
            disabled={busy}
            onChange={setAt}
          />
          {numeric.map(([key, label]) => (
            <LabeledTextInput
              key={key}
              label={label}
              value={String(values[key] ?? '')}
              keyboardType="decimal-pad"
              disabled={busy}
              onChangeText={(value) => setValues({ ...values, [key]: value })}
            />
          ))}
          {booleans.map(([key, label]) => (
            <ClinicalCheckboxGroup key={key} label={label}>
              {[true, false].map((value) => (
                <ClinicalCheckbox
                  key={String(value)}
                  label={value ? 'Sí' : 'No'}
                  checked={values[key] === value}
                  disabled={busy}
                  onPress={() =>
                    setValues({
                      ...values,
                      [key]: value,
                      ...(key === 'tacto' && !value ? { periodo: null } : {}),
                    })
                  }
                />
              ))}
            </ClinicalCheckboxGroup>
          ))}
          {lists.map(([key, label, options]) => (
            <SelectField
              key={key}
              testID={`ap-take-${key}`}
              label={label}
              options={options.map((option) => ({ value: option, label: option }))}
              value={typeof values[key] === 'string' ? values[key] : null}
              disabled={busy || (key === 'periodo' && values.tacto !== true)}
              onSelect={(value) => setValues({ ...values, [key]: value })}
            />
          ))}
          <Button mode="contained" disabled={busy} onPress={() => void save()}>
            Guardar toma
          </Button>
          <Button disabled={busy} onPress={cancel}>
            Cancelar
          </Button>
        </>
      ) : (
        <>
          <Button mode="contained" disabled={busy} onPress={() => edit('new')}>
            Agregar toma
          </Button>
          {entries.slice(page * 20, (page + 1) * 20).map((entry) => (
            <View key={entry.id} style={styles.entry}>
              <Text>{formatDateTimeForDisplay(entry.capturedAt) ?? entry.capturedAt}</Text>
              <Text>
                Dilatación: {entry.fields.dilatacion ?? 'Sin dato'} · Revisión {entry.revision}
              </Text>
              <Button disabled={busy} onPress={() => edit(entry)}>
                Rectificar
              </Button>
            </View>
          ))}
          {page > 0 && <Button onPress={() => setPage(page - 1)}>Página anterior</Button>}
          {(page + 1) * 20 < entries.length && (
            <Button onPress={() => setPage(page + 1)}>Página siguiente</Button>
          )}
        </>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  subtitle: { color: colors.primary, fontFamily: designTokens.typography.bodyBold },
  title: {
    color: colors.primary,
    fontSize: designTokens.typography.headingMobile,
    lineHeight: designTokens.typography.headingLine,
  },
  card: {
    borderWidth: designTokens.border.thin,
    borderColor: colors.border,
    gap: designTokens.space.sm,
    padding: designTokens.space.md,
    backgroundColor: colors.surface,
    borderRadius: designTokens.radius.card,
  },
  entry: {
    paddingVertical: designTokens.space.sm,
    borderTopWidth: designTokens.border.thin,
    borderTopColor: colors.border,
  },
});
