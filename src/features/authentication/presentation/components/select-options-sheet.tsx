/**
 * Sheet with the options of a registration selector: lists them, marks the selected one and
 * closes on choose or on "Cerrar".
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactElement } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useMemo, useState } from 'react';
import { Text } from 'react-native-paper';
import { Button } from '../../../../shared/components/app-button';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, designTokens } from '../../../../core/theme';
import { AppTextInput } from '../../../../shared/components/app-text-input';
import { AUTH_TEXTS } from '../auth-texts';

const SHEET_BOTTOM_SPACING = designTokens.space.xl;
const SHEET_HEIGHT_RATIO = 0.73;
const normalizedOptions = new WeakMap<
  readonly SelectOption<string | number>[],
  readonly string[]
>();

function searchKeys(options: readonly SelectOption<string | number>[]): readonly string[] {
  const saved = normalizedOptions.get(options);
  if (saved) return saved;
  const keys = options.map((option) => normalize(option.label));
  normalizedOptions.set(options, keys);
  return keys;
}

export type SelectOption<T extends string | number> = {
  readonly value: T;
  readonly label: string;
};

export type SelectOptionsSheetProps<T extends string | number> = {
  readonly visible: boolean;
  readonly title: string;
  readonly value: T | null;
  readonly options: readonly SelectOption<T>[];
  readonly searchable?: boolean;
  readonly onSelect: (value: T) => void;
  readonly onClose: () => void;
};

export const SelectOptionsSheet = <T extends string | number>({
  visible,
  title,
  value,
  options,
  searchable = false,
  onSelect,
  onClose,
}: SelectOptionsSheetProps<T>): ReactElement => {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const normalizedQuery = normalize(query);
  const searchIndex = useMemo(() => (searchable ? searchKeys(options) : []), [options, searchable]);
  const visibleOptions = useMemo(
    () =>
      searchable && normalizedQuery
        ? options.filter((_option, index) => searchIndex[index].includes(normalizedQuery))
        : options,
    [searchable, normalizedQuery, searchIndex, options],
  );

  function close() {
    setQuery('');
    onClose();
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      statusBarTranslucent
      onRequestClose={close}
    >
      <KeyboardAvoidingView style={styles.scrim} behavior="padding">
        <View
          style={[
            styles.modal,
            {
              height: windowHeight * SHEET_HEIGHT_RATIO,
              paddingBottom: insets.bottom + SHEET_BOTTOM_SPACING,
            },
          ]}
        >
          <Text variant="titleLarge" style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          {searchable ? (
            <AppTextInput
              placeholder="Buscar municipio o código DANE"
              value={query}
              onChangeText={setQuery}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Buscar municipio o código DANE"
            />
          ) : null}
          <FlatList
            data={visibleOptions}
            initialNumToRender={12}
            maxToRenderPerBatch={12}
            windowSize={5}
            keyExtractor={(option) => String(option.value)}
            style={styles.list}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <Text style={styles.emptyText}>
                {searchable && normalizedQuery
                  ? 'No hay municipios que coincidan con la búsqueda.'
                  : 'No hay opciones disponibles.'}
              </Text>
            }
            renderItem={({ item }) => {
              const isSelected = item.value === value;
              return (
                <Pressable
                  onPress={() => {
                    onSelect(item.value);
                    close();
                  }}
                  style={styles.option}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  accessibilityState={{ selected: isSelected }}
                >
                  <Text style={styles.optionLabel}>{item.label}</Text>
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
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel={AUTH_TEXTS.closeNamed(title)}
          >
            {AUTH_TEXTS.close}
          </Button>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  modal: {
    flexShrink: 1,
    paddingTop: designTokens.space.xl,
    borderTopLeftRadius: designTokens.radius.sheet,
    borderTopRightRadius: designTokens.radius.sheet,
    paddingHorizontal: designTokens.space.screen,
    gap: designTokens.space.md,
    backgroundColor: colors.surface,
  },
  title: {
    color: colors.primary,
    textAlign: 'center',
  },
  list: {
    flex: 1,
  },
  emptyText: {
    paddingVertical: designTokens.space.xl,
    color: colors.authPlaceholder,
    textAlign: 'center',
  },
  option: {
    minHeight: designTokens.control.minHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: designTokens.space.xs,
    paddingVertical: designTokens.space.sm,
  },
  optionLabel: {
    flex: 1,
    color: colors.text,
    fontSize: designTokens.typography.labelSize,
  },
});

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}
