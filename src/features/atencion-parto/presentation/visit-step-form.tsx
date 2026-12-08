import { useState } from 'react';
import { View } from 'react-native';
import { Button, Text, TextInput } from 'react-native-paper';
import type { Capture, ScreenId } from '../domain/visit';
import { formDefinitions, isFieldRequired, isFieldVisible } from '../infrastructure/rules-adapter';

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
  const definition = formDefinitions.pantallas[screen];
  const screenNote =
    screen === 'P-05'
      ? definition.nota
          ?.replace(
            'La categoría la selecciona el profesional. ',
            'La categoría es de solo lectura y solo se muestra si una regla aprobada puede calcularla. ',
          )
          .replace(
            'Si elige Sin monitoría (solo auscultación), cuente',
            'Si la evaluación es solo por auscultación, cuente',
          )
      : definition.nota;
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
    <View style={{ gap: 16 }}>
      <Text variant="headlineSmall" accessibilityRole="header">
        {definition.titulo}
      </Text>
      {screenNote ? <Text>{screenNote}</Text> : null}
      {definition.campos.map((name) => {
        const field = formDefinitions.campos[name];
        if (!field || !isFieldVisible(name, values)) return null;
        if (name === 'categoria_fetal' && (screen === 'P-05' || screen === 'P-07')) {
          const category = values[name];
          return (
            <View key={name} style={{ gap: 4 }}>
              <Text>{field.etiqueta}</Text>
              <Text accessibilityLabel={field.etiqueta}>
                {typeof category === 'string' && category.length > 0
                  ? category
                  : 'La categoría se mostrará cuando exista una regla clínica aprobada que pueda calcularla.'}
              </Text>
            </View>
          );
        }
        const options = field.tipo === 'booleano' ? [true, false] : field.opciones;
        const label = field.unidad ? `${field.etiqueta} (${field.unidad})` : field.etiqueta;
        const required = isFieldRequired(name, screen, values);
        return (
          <View key={name} style={{ gap: 8 }}>
            {field.ayuda ? <Text>{field.ayuda}</Text> : null}
            {options ? (
              <>
                <Text>
                  {label}
                  {required ? ' · Obligatorio' : ' · Opcional'}
                </Text>
                {options.map((option) => (
                  <Button
                    key={String(option)}
                    disabled={busy}
                    testID={`ap-${name}-${String(option)}`}
                    accessibilityState={{ selected: values[name] === option }}
                    mode={values[name] === option ? 'contained' : 'outlined'}
                    onPress={() => setField(name, option as Capture[string])}
                  >
                    {typeof option === 'boolean' ? (option ? 'Sí' : 'No') : option}
                  </Button>
                ))}
              </>
            ) : (
              <TextInput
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
        loading={busy}
        disabled={busy}
        testID="ap-save-step"
        onPress={() => {
          void onSave(values);
        }}
      >
        Guardar y continuar
      </Button>
      {screen === 'P-01' ? (
        <View style={{ gap: 4 }}>
          <Button mode="outlined" disabled={true} testID="ap-emergency-entry">
            Emergencia
          </Button>
          <Text>
            Este acceso aplica durante el seguimiento del trabajo de parto; no inicia una visita de
            AP.
          </Text>
        </View>
      ) : null}
    </View>
  );
}
