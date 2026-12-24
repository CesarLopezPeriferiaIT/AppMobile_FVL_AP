import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Button } from '../../../shared/components/app-button';
import { AppTextInput } from '../../../shared/components/app-text-input';
import { ChoiceOption } from '../../../shared/components/choice-option';
import { colors, designTokens } from '../../../core/theme';
import { getAuthServices } from '../../authentication/infrastructure/auth-services';
import { SelectField } from '../../authentication/presentation/components/select-field';
import type { SelectOption } from '../../authentication/presentation/components/select-options-sheet';
import type { Capture, ScreenId } from '../domain/visit';
import {
  formDefinitionsFor,
  isFieldRequired,
  isFieldVisible,
} from '../infrastructure/rules-adapter';
import { DateOnlyField } from './date-only-field';
import { clinicalNumberHint, parseClinicalNumber } from './clinical-number';
import { formatDateTimeForStorage } from './date-only';
import { municipalityOptionsFor } from './municipality-options';
import { REFERRAL_FIELD_NAMES, referralCapture } from '../domain/referral-criteria';
import { ReferralCriteriaFields } from './referral-criteria-fields';
const referralFieldNames = new Set(REFERRAL_FIELD_NAMES);

const presentationLabels: Readonly<Record<string, string>> = {
  Cefálica: 'Cefálica (de cabeza)',
  Podálica: 'Podálica (de nalgas o pies)',
  Transversa: 'Transversa (atravesado)',
};

const variabilityLabels: Readonly<Record<string, string>> = {
  Ausente: 'Ausente (menor de 5)',
  Mínima: 'Mínima (5 a 10)',
  Normal: 'Normal (11 a 25)',
  Marcada: 'Marcada (mayor de 25)',
};

const INLINE_CHOICES = 2;
const emptyMunicipalityOptions: readonly SelectOption<string>[] = [];

type MunicipalityCatalogState =
  | { readonly status: 'idle' | 'loading' }
  | { readonly status: 'loaded'; readonly options: readonly SelectOption<string>[] }
  | { readonly status: 'error'; readonly message: string };

export function VisitStepForm({
  screen,
  initial,
  busy,
  onSave,
  readOnly = false,
  onDraftChange,
  ruleSetId,
}: {
  readonly screen: ScreenId;
  /** Paquete de reglas fijado a la visita; sin él se usa el empaquetado. */
  readonly ruleSetId?: string;
  readonly initial: Capture;
  readonly busy: boolean;
  readonly readOnly?: boolean;
  readonly onDraftChange?: (fields: Capture) => void;
  readonly onSave: (fields: Capture) => Promise<void>;
}) {
  const controlsDisabled = busy || readOnly;
  const [values, setValues] = useState<Capture>(() =>
    screen === 'P-02' && !readOnly
      ? {
          fecha_ingreso: formatDateTimeForStorage(new Date()),
          ...initial,
        }
      : initial,
  );
  const [municipalityCatalog, setMunicipalityCatalog] = useState<MunicipalityCatalogState>({
    status: 'idle',
  });
  const [formatErrors, setFormatErrors] = useState<Record<string, string>>({});
  const [municipalityRetry, setMunicipalityRetry] = useState(0);
  const formDefinitions = formDefinitionsFor(ruleSetId);
  const definition = formDefinitions.pantallas[screen];
  const municipalityOptions =
    municipalityCatalog.status === 'loaded'
      ? municipalityCatalog.options
      : emptyMunicipalityOptions;
  const municipalityValue = typeof values.municipio === 'string' ? values.municipio : null;
  const municipalityChoices = useMemo(
    () =>
      municipalityValue && !municipalityOptions.some((option) => option.value === municipalityValue)
        ? [{ value: municipalityValue, label: municipalityValue }, ...municipalityOptions]
        : municipalityOptions,
    [municipalityValue, municipalityOptions],
  );
  const municipalityLoading =
    !readOnly &&
    screen === 'P-02' &&
    (municipalityCatalog.status === 'idle' || municipalityCatalog.status === 'loading');
  const municipalityError =
    municipalityCatalog.status === 'error' ? municipalityCatalog.message : null;

  useEffect(() => {
    if (screen !== 'P-02' || readOnly) return undefined;
    let active = true;

    void (async () => {
      try {
        const { catalog } = getAuthServices();
        const [departments, municipalities] = await Promise.all([
          catalog.departments(),
          catalog.municipalities(),
        ]);
        const options = municipalityOptionsFor(departments, municipalities);
        if (!active) return;
        setMunicipalityCatalog(
          options.length === 0
            ? { status: 'error', message: 'El catálogo DANE no contiene municipios disponibles.' }
            : { status: 'loaded', options },
        );
      } catch {
        if (active) {
          setMunicipalityCatalog({
            status: 'error',
            message:
              'No se pudo cargar el catálogo DANE. Puede continuar sin municipio o reintentar.',
          });
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [screen, municipalityRetry, readOnly]);
  function setField(name: string, value: Capture[string]) {
    const next = { ...values, [name]: value };
    if (name === 'peso_no_disponible' && value === true) next.peso_kg = null;
    if (name === 'talla_no_disponible' && value === true) next.talla_cm = null;
    if (name === 'peso_talla_no_disponibles' && value === true) {
      next.peso_kg = null;
      next.talla_cm = null;
    }
    if (name === 'sin_pulsioximetro' && value === true) next.spo2 = null;
    setFormatErrors((previous) => {
      const remaining = { ...previous };
      delete remaining[name];
      return remaining;
    });
    setValues(next);
    onDraftChange?.(next);
  }
  function save() {
    if (readOnly) return;
    const normalized = { ...(screen === 'P-07' ? referralCapture(values).fields : values) };
    const errors: Record<string, string> = {};
    for (const name of definition.campos) {
      const field = formDefinitions.campos[name];
      if (
        !field ||
        !isFieldVisible(name, values, ruleSetId) ||
        !['entero', 'decimal'].includes(field.tipo)
      )
        continue;
      const parsed = parseClinicalNumber(values[name] as string | number | null, field);
      if (parsed.error !== undefined) errors[name] = parsed.error;
      else normalized[name] = parsed.value;
    }
    setFormatErrors(errors);
    if (Object.keys(errors).length === 0) void onSave(normalized);
  }
  return (
    <View style={styles.card}>
      <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">
        {definition.titulo}
      </Text>
      {definition.nota ? <Text style={styles.note}>{definition.nota}</Text> : null}
      {screen === 'P-07' ? (
        <ReferralCriteriaFields
          values={values}
          disabled={controlsDisabled}
          onChange={(patch) => {
            const next = { ...values, ...patch };
            setValues(next);
            onDraftChange?.(next);
          }}
        />
      ) : null}
      {definition.campos.map((name) => {
        if (screen === 'P-07' && (name === 'criterio_remision' || referralFieldNames.has(name)))
          return null;
        const field = formDefinitions.campos[name];
        if (!field || !isFieldVisible(name, values, ruleSetId)) return null;
        const options = field.tipo === 'booleano' ? [true, false] : field.opciones;
        const fieldLabel = name === 'variabilidad' ? 'Variabilidad' : field.etiqueta;
        const label = field.unidad ? `${fieldLabel} (${field.unidad})` : fieldLabel;
        const numeric = ['entero', 'decimal'].includes(field.tipo);
        const required = isFieldRequired(name, screen, values, ruleSetId);
        const displayLabel = required ? `${label} *` : label;
        return (
          <View key={name} style={styles.field}>
            {field.ayuda ? <Text style={styles.help}>{field.ayuda}</Text> : null}
            {field.tipo === 'fecha' || field.tipo === 'fechaHora' ? (
              <DateOnlyField
                includeTime={field.tipo === 'fechaHora'}
                testID={`ap-${name}-picker`}
                pickerTitle={
                  field.tipo === 'fechaHora' ? `Seleccione ${label.toLowerCase()}` : undefined
                }
                label={displayLabel}
                value={typeof values[name] === 'string' ? values[name] : null}
                disabled={controlsDisabled}
                onChange={(value) => setField(name, value)}
              />
            ) : screen === 'P-02' && name === 'municipio' ? (
              <>
                <SelectField
                  smallLabel
                  label={displayLabel}
                  value={municipalityValue}
                  options={municipalityChoices}
                  onSelect={(value) => setField(name, value)}
                  disabled={controlsDisabled}
                  loading={municipalityLoading}
                  error={municipalityError}
                  searchable
                />
                {municipalityError ? (
                  <Button
                    mode="text"
                    disabled={controlsDisabled || municipalityLoading}
                    onPress={() => {
                      setMunicipalityCatalog({ status: 'loading' });
                      setMunicipalityRetry((attempt) => attempt + 1);
                    }}
                    testID="ap-municipio-retry"
                  >
                    Reintentar catálogo DANE
                  </Button>
                ) : null}
              </>
            ) : field.tipo === 'lista' ? (
              <>
                <SelectField
                  smallLabel
                  testID={`ap-${name}-select`}
                  label={displayLabel}
                  value={typeof values[name] === 'string' ? values[name] : null}
                  options={(field.opciones ?? []).map((option) => ({
                    value: option,
                    label:
                      name === 'presentacion'
                        ? (presentationLabels[option] ?? option)
                        : name === 'variabilidad'
                          ? (variabilityLabels[option] ?? option)
                          : option,
                  }))}
                  disabled={controlsDisabled}
                  onSelect={(value) => setField(name, value)}
                />
                {!required && values[name] != null ? (
                  <Button
                    testID={`ap-${name}-clear`}
                    disabled={controlsDisabled}
                    onPress={() => setField(name, null)}
                  >
                    Limpiar selección
                  </Button>
                ) : null}
              </>
            ) : options ? (
              <>
                <Text style={styles.label}>{displayLabel}</Text>
                <View
                  style={[styles.choices, options.length <= INLINE_CHOICES && styles.choicesInline]}
                >
                  {options.map((option) => {
                    const selected = values[name] === option;
                    const optionLabel =
                      typeof option === 'boolean' ? (option ? 'Sí' : 'No') : option;
                    return (
                      <ChoiceOption
                        key={String(option)}
                        label={optionLabel}
                        selected={selected}
                        disabled={controlsDisabled}
                        testID={`ap-${name}-${String(option)}`}
                        inline={options.length <= INLINE_CHOICES}
                        onPress={() => setField(name, option as Capture[string])}
                      />
                    );
                  })}
                </View>
              </>
            ) : (
              <>
                <Text style={styles.inputLabel}>{displayLabel}</Text>
                <AppTextInput
                  disabled={controlsDisabled}
                  testID={`ap-${name}-input`}
                  placeholder={
                    numeric ? (field.tipo === 'entero' ? 'Ej.: 0' : 'Ej.: 37,5') : undefined
                  }
                  error={Boolean(formatErrors[name])}
                  accessibilityLabel={displayLabel}
                  autoCorrect={numeric ? false : undefined}
                  value={
                    values[name] === null || values[name] === undefined ? '' : String(values[name])
                  }
                  keyboardType={
                    field.tipo === 'entero'
                      ? 'number-pad'
                      : field.tipo === 'decimal'
                        ? 'decimal-pad'
                        : 'default'
                  }
                  onChangeText={(text) => setField(name, text === '' ? null : text)}
                />
                {numeric ? <Text style={styles.help}>{clinicalNumberHint(field)}</Text> : null}
                {formatErrors[name] ? (
                  <Text style={styles.fieldError} accessibilityRole="alert">
                    {formatErrors[name]}
                  </Text>
                ) : null}
              </>
            )}
          </View>
        );
      })}
      {!readOnly ? (
        <Button
          mode="contained"
          loading={busy}
          disabled={controlsDisabled}
          testID="ap-save-step"
          onPress={save}
        >
          Guardar y continuar
        </Button>
      ) : null}
      {screen === 'P-01' && !readOnly ? (
        <View style={styles.hintCard}>
          <Button variant="emergency" disabled={true} testID="ap-emergency-entry">
            Emergencia
          </Button>
          <Text style={styles.help}>
            Este acceso aplica durante el seguimiento del trabajo de parto; no inicia una visita de
            AP.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: designTokens.space.md,
    padding: designTokens.space.md,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: designTokens.border.thin,
    borderRadius: designTokens.radius.card,
  },
  title: {
    color: colors.primary,
    fontSize: designTokens.typography.headingMobile,
    lineHeight: designTokens.typography.headingLine,
  },
  note: {
    padding: designTokens.space.lg,
    borderRadius: designTokens.radius.card,
    borderWidth: designTokens.border.thin,
    borderColor: colors.infoBorder,
    backgroundColor: colors.infoBackground,
    color: colors.info,
    fontSize: designTokens.typography.labelSize,
    lineHeight: designTokens.typography.noticeLine,
  },
  field: { gap: designTokens.space.xs },
  help: {
    color: colors.muted,
    fontSize: designTokens.typography.secondarySize,
    lineHeight: designTokens.typography.secondaryLine,
  },
  fieldError: {
    color: colors.critical,
    fontSize: designTokens.typography.secondarySize,
    lineHeight: designTokens.typography.secondaryLine,
  },
  label: {
    color: colors.text,
    fontSize: designTokens.typography.labelSize,
    fontFamily: designTokens.typography.bodyBold,
  },
  choices: { gap: designTokens.space.xs },
  choicesInline: { flexDirection: 'row', gap: designTokens.space.sm },
  inputLabel: {
    color: colors.textSecondary,
    fontFamily: designTokens.typography.bodyBold,
    fontSize: designTokens.typography.secondarySize,
    lineHeight: designTokens.typography.secondaryLine,
  },
  hintCard: {
    gap: designTokens.space.xs,
    padding: designTokens.space.md,
    borderRadius: designTokens.radius.card,
    borderWidth: designTokens.border.thin,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
});
