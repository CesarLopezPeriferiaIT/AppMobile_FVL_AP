/**
 * Sheet with the options of a registration selector: lists them, marks the selected one and
 * closes on choose or on "Cerrar".
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactElement } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '../../../../core/theme';
import { AUTH_TEXTS } from '../auth-texts';

const SHEET_BOTTOM_SPACING = 24;

export type SelectOption<T extends string | number> = {
  readonly value: T;
  readonly label: string;
};

export type SelectOptionsSheetProps<T extends string | number> = {
  readonly visible: boolean;
  readonly title: string;
  readonly value: T | null;
  readonly options: readonly SelectOption<T>[];
  readonly onSelect: (value: T) => void;
  readonly onClose: () => void;
};

export const SelectOptionsSheet = <T extends string | number>({
  visible,
  title,
  value,
  options,
  onSelect,
  onClose,
}: SelectOptionsSheetProps<T>): ReactElement => {
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[styles.modal, { paddingBottom: insets.bottom + SHEET_BOTTOM_SPACING }]}>
        <Text variant="titleLarge" style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        <FlatList
          data={options}
          keyExtractor={(option) => String(option.value)}
          style={styles.list}
          renderItem={({ item }) => {
            const isSelected = item.value === value;
            return (
              <Pressable
                onPress={() => {
                  onSelect(item.value);
                  onClose();
                }}
                style={styles.option}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                accessibilityState={{ selected: isSelected }}
              >
                <Text variant="bodyLarge" style={styles.optionLabel}>
                  {item.label}
                </Text>
                {isSelected ? (
                  <MaterialCommunityIcons
                    name="check"
                    size={22}
                    color={colors.authAction}
                    importantForAccessibility="no"
                  />
                ) : null}
              </Pressable>
            );
          }}
        />
        <Button
          mode="contained"
          onPress={onClose}
          buttonColor={colors.authAction}
          textColor={colors.authOnAction}
          style={styles.closeButton}
          contentStyle={styles.closeButtonContent}
          accessibilityRole="button"
          accessibilityLabel={AUTH_TEXTS.closeNamed(title)}
        >
          {AUTH_TEXTS.close}
        </Button>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modal: {
    flex: 1,
    paddingTop: 32,
    paddingHorizontal: 16,
    gap: 16,
    backgroundColor: colors.authBackground,
  },
  title: {
    color: colors.authText,
    textAlign: 'center',
  },
  list: {
    flex: 1,
  },
  option: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 12,
  },
  optionLabel: {
    flex: 1,
    color: colors.authText,
  },
  closeButton: {
    borderRadius: 26,
  },
  closeButtonContent: {
    minHeight: 48,
  },
});
