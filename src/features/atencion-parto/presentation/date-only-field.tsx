/**
 * Date and date-time picker field.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import {
  DateTimePickerAndroid,
  default as DateTimePicker,
} from '@react-native-community/datetimepicker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { colors, designTokens } from '../../../core/theme';
import {
  formatDateOnlyForDisplay,
  formatDateOnlyForStorage,
  formatDateTimeForStorage,
  parseClinicalDateTime,
  parseDateOnly,
} from './date-only';

export function DateOnlyField({
  label,
  value,
  disabled,
  onChange,
  includeTime = false,
  testID,
  pickerTitle,
}: {
  readonly label: string;
  readonly value: string | null;
  readonly disabled: boolean;
  readonly onChange: (value: string) => void;
  readonly includeTime?: boolean;
  readonly testID?: string;
  readonly pickerTitle?: string;
}) {
  const [iosVisible, setIosVisible] = useState(false);
  const [iosDraft, setIosDraft] = useState<Date>(new Date());
  const timestamp = includeTime ? parseClinicalDateTime(value) : null;
  const validTimestamp = timestamp && Number.isFinite(timestamp.getTime()) ? timestamp : null;
  const displayValue = includeTime
    ? validTimestamp
      ? `${formatDateOnlyForDisplay(formatDateOnlyForStorage(validTimestamp))} ${String(validTimestamp.getHours()).padStart(2, '0')}:${String(validTimestamp.getMinutes()).padStart(2, '0')}`
      : null
    : formatDateOnlyForDisplay(value);

  function commit(date: Date) {
    onChange(includeTime ? formatDateTimeForStorage(date) : formatDateOnlyForStorage(date));
  }

  function openPicker() {
    const initialDate = (includeTime ? validTimestamp : parseDateOnly(value)) ?? new Date();
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: initialDate,
        mode: 'date',
        display: 'calendar',
        maximumDate: new Date(),
        onChange: (event, selectedDate) => {
          if (event.type === 'set' && selectedDate) {
            if (includeTime) {
              DateTimePickerAndroid.open({
                value: selectedDate,
                mode: 'time',
                is24Hour: true,
                onChange: (timeEvent, selectedTime) => {
                  if (timeEvent.type === 'set' && selectedTime) {
                    const combined = new Date(selectedDate);
                    combined.setHours(selectedTime.getHours(), selectedTime.getMinutes(), 0, 0);
                    commit(combined);
                  }
                },
              });
            } else commit(selectedDate);
          }
        },
      });
      return;
    }
    setIosDraft(initialDate);
    setIosVisible(true);
  }

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: displayValue ?? 'Seleccione fecha' }}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={openPicker}
        style={[styles.input, disabled && styles.disabled]}
        testID={testID ?? (includeTime ? 'ap-fecha_ingreso-picker' : 'ap-fecha_nacimiento-picker')}
      >
        <Text style={displayValue ? styles.value : styles.placeholder}>
          {displayValue ??
            (includeTime ? 'Seleccione fecha y hora' : 'Seleccione fecha · DD/MM/AAAA')}
        </Text>
        <MaterialCommunityIcons
          name="calendar-month-outline"
          size={22}
          color={colors.primary}
          importantForAccessibility="no"
        />
      </Pressable>
      <Text style={styles.help}>
        {includeTime ? 'Formato: DD/MM/AAAA HH:mm (hora local).' : 'Formato de fecha: DD/MM/AAAA.'}
      </Text>
      {Platform.OS === 'ios' ? (
        <Modal
          visible={iosVisible}
          animationType="slide"
          transparent
          onRequestClose={() => setIosVisible(false)}
        >
          <View style={styles.overlay}>
            <View style={styles.dialog}>
              <Text variant="titleMedium" style={styles.dialogTitle}>
                {pickerTitle ??
                  (includeTime
                    ? 'Seleccione fecha y hora de ingreso'
                    : 'Seleccione la fecha de nacimiento')}
              </Text>
              <DateTimePicker
                mode={includeTime ? 'datetime' : 'date'}
                display="spinner"
                locale="es-CO"
                is24Hour
                value={iosDraft}
                maximumDate={new Date()}
                onChange={(_event, selectedDate) => {
                  if (selectedDate) setIosDraft(selectedDate);
                }}
              />
              <View style={styles.actions}>
                <Button onPress={() => setIosVisible(false)}>Cancelar</Button>
                <Button
                  mode="contained"
                  buttonColor={colors.primary}
                  textColor={colors.surface}
                  onPress={() => {
                    commit(iosDraft);
                    setIosVisible(false);
                  }}
                >
                  Usar fecha
                </Button>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: designTokens.space.xs },
  label: {
    color: colors.text,
    fontSize: designTokens.typography.labelSize,
    fontWeight: '700',
  },
  input: {
    minHeight: designTokens.control.minHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: designTokens.space.sm,
    paddingHorizontal: designTokens.space.md,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: designTokens.radius.input,
  },
  value: {
    flex: 1,
    color: colors.text,
    fontSize: designTokens.typography.bodySize,
  },
  placeholder: {
    flex: 1,
    color: colors.muted,
    fontSize: designTokens.typography.bodySize,
  },
  disabled: { opacity: 0.55 },
  help: {
    color: colors.muted,
    fontSize: designTokens.typography.secondarySize,
    lineHeight: 18,
  },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.38)',
  },
  dialog: {
    padding: designTokens.space.lg,
    paddingBottom: designTokens.space.xl,
    gap: designTokens.space.md,
    backgroundColor: colors.surface,
    borderTopLeftRadius: designTokens.radius.card,
    borderTopRightRadius: designTokens.radius.card,
  },
  dialogTitle: { color: colors.primary, textAlign: 'center' },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
