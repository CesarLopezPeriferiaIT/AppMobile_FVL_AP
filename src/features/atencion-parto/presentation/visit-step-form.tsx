import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text, TextInput } from 'react-native-paper';
import { colors, designTokens } from '../../../core/theme';
import { getAuthServices } from '../../authentication/infrastructure/auth-services';
import type { Municipality } from '../../authentication/domain/registration';
import { SelectField } from '../../authentication/presentation/components/select-field';
import type { SelectOption } from '../../authentication/presentation/components/select-options-sheet';
import type { Capture, ScreenId } from '../domain/visit';
import { formDefinitions, isFieldRequired, isFieldVisible } from '../infrastructure/rules-adapter';
import { DateOnlyField } from './date-only-field';

type MunicipalityCatalogState =
  | { readonly status: 'idle' | 'loading' }
  | { readonly status: 'loaded'; readonly options: readonly SelectOption<string>[] }
  | { readonly status: 'error'; readonly message: string };

export function VisitStepForm({
  screen,
  initial,
  busy,
  onSave,
}: {
  readonly screen: ScreenId;
  readonly initial: Capture;
  readonly busy: boolean;
  readonly onSave: (fields: Capture) => Promise<void>;
}) {
  const [values, setValues] = useState<Capture>(() =>
    screen === 'P-02'
      ? {
          fecha_ingreso: new Date().toISOString(),
          ...initial,
        }
      : initial,
  );
  const [municipalityCatalog, setMunicipalityCatalog] = useState<MunicipalityCatalogState>({
    status: 'idle',
  });
  const [municipalityRetry, setMunicipalityRetry] = useState(0);
  const definition = formDefinitions.pantallas[screen];
  const municipalityOptions =
    municipalityCatalog.status === 'loaded' ? municipalityCatalog.options : [];
  const municipalityLoading =
    screen === 'P-02' &&
    (municipalityCatalog.status === 'idle' || municipalityCatalog.status === 'loading');
  const municipalityError =
    municipalityCatalog.status === 'error' ? municipalityCatalog.message : null;

  useEffect(() => {
    if (screen !== 'P-02') return undefined;
    let active = true;

    void (async () => {
      try {
        const { catalog } = getAuthServices();
        const [departments, municipalities] = await Promise.all([
          catalog.departments(),
          catalog.municipalities(),
        ]);
        const departmentNames = new Map(
          departments.map((department) => [department.code, department.name]),
        );
        const options = toMunicipalityOptions(municipalities, departmentNames);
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
  }, [screen, municipalityRetry]);
  function setField(name: string, value: Capture[string]) {
    const next = { ...values, [name]: value };
    if (name === 'peso_no_disponible' && value === true) next.peso_kg = null;
    if (name === 'talla_no_disponible' && value === true) next.talla_cm = null;
    if (name === 'peso_talla_no_disponibles' && value === true) {
      next.peso_kg = null;
      next.talla_cm = null;
    }
    setValues(next);
  }
  return (
    <View style={styles.card}>
      <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">
        {definition.titulo}
      </Text>
      {definition.nota ? <Text style={styles.note}>{definition.nota}</Text> : null}
      {definition.campos.map((name) => {
        const field = formDefinitions.campos[name];
        if (!field || !isFieldVisible(name, values)) return null;
        const options = field.tipo === 'booleano' ? [true, false] : field.opciones;
        const label = field.unidad ? `${field.etiqueta} (${field.unidad})` : field.etiqueta;
        const required = isFieldRequired(name, screen, values);
        const municipalityValue =
          name === 'municipio' && typeof values[name] === 'string' ? values[name] : null;
        const municipalityChoices =
          municipalityValue &&
          !municipalityOptions.some((option) => option.value === municipalityValue)
            ? [{ value: municipalityValue, label: municipalityValue }, ...municipalityOptions]
            : municipalityOptions;
        return (
          <View key={name} style={styles.field}>
            {field.ayuda ? <Text style={styles.help}>{field.ayuda}</Text> : null}
            {field.tipo === 'fecha' || (screen === 'P-02' && name === 'fecha_ingreso') ? (
              <DateOnlyField
                includeTime={name === 'fecha_ingreso'}
                label={`${label} · ${required ? 'Obligatorio' : 'Opcional'}`}
                value={typeof values[name] === 'string' ? values[name] : null}
                disabled={busy}
                onChange={(value) => setField(name, value)}
              />
            ) : screen === 'P-02' && name === 'municipio' ? (
              <>
                <SelectField
                  label={`${label} · ${required ? 'Obligatorio' : 'Opcional'}`}
                  value={municipalityValue}
                  options={municipalityChoices}
                  onSelect={(value) => setField(name, value)}
                  disabled={busy}
                  loading={municipalityLoading}
                  error={municipalityError}
                  searchable
                />
                {municipalityError ? (
                  <Button
                    mode="text"
                    disabled={busy || municipalityLoading}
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
            ) : options ? (
              <>
                <Text style={styles.label}>
                  {label}
                  {required ? ' · Obligatorio' : ' · Opcional'}
                </Text>
                <View style={styles.choices}>
                  {options.map((option) => {
                    const selected = values[name] === option;
                    return (
                      <Button
                        key={String(option)}
                        disabled={busy}
                        testID={`ap-${name}-${String(option)}`}
                        accessibilityState={{ selected }}
                        mode={selected ? 'contained' : 'outlined'}
                        buttonColor={selected ? colors.accent : colors.surface}
                        textColor={colors.primary}
                        style={styles.optionButton}
                        contentStyle={styles.controlContent}
                        onPress={() => setField(name, option as Capture[string])}
                      >
                        {typeof option === 'boolean' ? (option ? 'Sí' : 'No') : option}
                      </Button>
                    );
                  })}
                </View>
              </>
            ) : (
              <TextInput
                mode="outlined"
                label={label}
                disabled={busy}
                testID={`ap-${name}-input`}
                placeholder={field.tipo === 'fechaHora' ? 'AAAA-MM-DDTHH:mm:ss±HH:mm' : undefined}
                value={
                  values[name] === null || values[name] === undefined ? '' : String(values[name])
                }
                keyboardType={
                  ['entero', 'decimal'].includes(field.tipo) ? 'decimal-pad' : 'default'
                }
                outlineColor={colors.border}
                activeOutlineColor={colors.primary}
                outlineStyle={styles.inputOutline}
                textColor={colors.text}
                style={styles.input}
                onChangeText={(text) =>
                  setField(
                    name,
                    text === ''
                      ? null
                      : ['entero', 'decimal'].includes(field.tipo)
                        ? Number(text.replace(',', '.'))
                        : text,
                  )
                }
              />
            )}
          </View>
        );
      })}
      <Button
        mode="contained"
        buttonColor={colors.primary}
        textColor={colors.surface}
        loading={busy}
        disabled={busy}
        testID="ap-save-step"
        style={styles.primaryButton}
        contentStyle={styles.controlContent}
        onPress={() => {
          void onSave(values);
        }}
      >
        Guardar y continuar
      </Button>
      {screen === 'P-01' ? (
        <View style={styles.hintCard}>
          <Button
            mode="outlined"
            disabled={true}
            testID="ap-emergency-entry"
            style={styles.optionButton}
            contentStyle={styles.controlContent}
          >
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
    borderWidth: 1,
    borderRadius: designTokens.radius.card,
  },
  title: {
    color: colors.primary,
    fontSize: designTokens.typography.headingMobile,
    lineHeight: 34,
  },
  note: {
    padding: designTokens.space.sm,
    borderRadius: 13,
    backgroundColor: colors.infoBackground,
    color: colors.info,
  },
  field: { gap: designTokens.space.xs },
  help: { color: colors.muted, fontSize: designTokens.typography.secondarySize, lineHeight: 18 },
  label: {
    color: colors.text,
    fontSize: designTokens.typography.labelSize,
    fontWeight: '700',
  },
  choices: { gap: designTokens.space.xs },
  optionButton: {
    borderRadius: designTokens.radius.button,
    borderColor: colors.border,
    margin: 0,
  },
  primaryButton: { borderRadius: designTokens.radius.button, marginTop: designTokens.space.xs },
  controlContent: { minHeight: designTokens.control.minHeight },
  input: {
    minHeight: designTokens.control.minHeight,
    fontSize: designTokens.typography.bodySize,
    backgroundColor: colors.surface,
  },
  inputOutline: { borderRadius: designTokens.radius.input },
  hintCard: {
    gap: designTokens.space.xs,
    padding: designTokens.space.sm,
    borderRadius: designTokens.radius.card,
    backgroundColor: colors.background,
  },
});

function toMunicipalityOptions(
  municipalities: readonly Municipality[],
  departmentNames: ReadonlyMap<string, string>,
): readonly SelectOption<string>[] {
  return municipalities
    .map((municipality) => {
      const department =
        departmentNames.get(municipality.departmentCode) ?? municipality.departmentCode;
      const label = `${municipality.name} · ${department} (${municipality.code})`;
      return { value: label, label };
    })
    .sort((first, second) => first.label.localeCompare(second.label, 'es-CO'));
}
