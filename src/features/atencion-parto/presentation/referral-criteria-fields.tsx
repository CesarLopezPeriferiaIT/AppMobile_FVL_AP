import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Checkbox, Icon, Text } from 'react-native-paper';
import { colors, designTokens } from '../../../core/theme';
import type { Capture } from '../domain/visit';
import { REFERRAL_GROUPS, referralValue } from '../domain/referral-criteria';

export function ReferralCriteriaFields({
  values,
  disabled,
  onChange,
}: {
  readonly values: Capture;
  readonly disabled: boolean;
  readonly onChange: (patch: Capture) => void;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ base: true });
  return (
    <View style={styles.groups}>
      <Text style={styles.help}>
        Seleccione los criterios de cada grupo o Ninguno. Los datos calculados se reutilizan del
        ingreso.
      </Text>
      {REFERRAL_GROUPS.map((group) => {
        const selected = group.items.filter((item) => referralValue(item, values) === true);
        const automatic = group.items.some(
          (item) => item.auto && referralValue(item, values) === true,
        );
        const none = values[group.noneKey] === true && !selected.length;
        return (
          <View key={group.id} style={styles.card}>
            <Pressable
              testID={`ap-referral-${group.id}`}
              accessibilityRole="button"
              accessibilityLabel={group.title}
              accessibilityState={{ expanded: Boolean(expanded[group.id]) }}
              style={styles.header}
              onPress={() => setExpanded((old) => ({ ...old, [group.id]: !old[group.id] }))}
            >
              <View style={styles.headerText}>
                <Text variant="titleMedium" style={styles.groupTitle}>
                  {group.title}
                </Text>
                <Text style={styles.help}>
                  {selected.length
                    ? `${selected.length} seleccionado(s)`
                    : none
                      ? 'Ninguno'
                      : 'Por completar'}
                </Text>
              </View>
              <Icon
                source={expanded[group.id] ? 'chevron-up' : 'chevron-down'}
                size={24}
                color={colors.primary}
              />
            </Pressable>
            {expanded[group.id] ? (
              <>
                {group.items.map((item) => (
                  <View key={item.key}>
                    <Checkbox.Item
                      label={item.auto ? `${item.label} · Calculado` : item.label}
                      status={referralValue(item, values) === true ? 'checked' : 'unchecked'}
                      testID={`ap-${item.key}`}
                      disabled={disabled || Boolean(item.auto)}
                      color={colors.primary}
                      labelStyle={styles.label}
                      position="leading"
                      onPress={() =>
                        onChange({ [item.key]: values[item.key] !== true, [group.noneKey]: false })
                      }
                    />
                    {item.detail ? <Text style={styles.help}>{item.detail}</Text> : null}
                  </View>
                ))}
                <Checkbox.Item
                  label="Ninguno"
                  status={none ? 'checked' : 'unchecked'}
                  testID={`ap-${group.noneKey}`}
                  disabled={disabled || automatic}
                  color={colors.primary}
                  position="leading"
                  labelStyle={styles.label}
                  onPress={() =>
                    onChange(
                      Object.fromEntries([
                        [group.noneKey, !none],
                        ...group.items
                          .filter((item) => !item.auto)
                          .map((item) => [item.key, false]),
                      ]),
                    )
                  }
                />
              </>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
const styles = StyleSheet.create({
  groups: { gap: designTokens.space.sm },
  card: {
    borderWidth: designTokens.border.thin,
    borderColor: colors.border,
    borderRadius: designTokens.radius.card,
    padding: designTokens.space.xs,
    backgroundColor: colors.surface,
  },
  header: {
    minHeight: designTokens.control.minHeight,
    padding: designTokens.space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: designTokens.space.xs,
  },
  headerText: { flex: 1 },
  groupTitle: { color: colors.primary, fontSize: designTokens.typography.labelSize },
  label: { color: colors.text, fontSize: designTokens.typography.bodySize, textAlign: 'left' },
  help: {
    color: colors.muted,
    fontSize: designTokens.typography.secondarySize,
    lineHeight: designTokens.typography.secondaryLine,
    paddingHorizontal: designTokens.space.xs,
  },
});
