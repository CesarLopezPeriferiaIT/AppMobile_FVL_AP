/**
 * Consent checkbox with its link and centered dialog (Salir / Continuar), used for the terms
 * and the personal data authorization.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { useState, type ReactElement } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Button, Checkbox, Text } from 'react-native-paper';

import { colors, designTokens } from '../../../../core/theme';
import { Notice } from '../../../../shared/components/notice';
import { scrollThumbOf, type ScrollMetrics } from '../scroll-thumb';
import { TERMS_CONTENT, type ConsentContent } from '../terms-content';
import { AUTH_TEXTS } from '../auth-texts';

const DIALOG_HEIGHT_RATIO = 0.6;

export type TermsSectionProps = {
  readonly accepted: boolean;
  readonly onToggle: () => void;
  readonly onAccept: () => void;
  readonly disabled: boolean;
  readonly content?: ConsentContent;
  readonly error?: string | null;
};

export const TermsSection = ({
  accepted,
  onToggle,
  onAccept,
  disabled,
  content = TERMS_CONTENT,
  error = null,
}: TermsSectionProps): ReactElement => {
  const [isOpen, setOpen] = useState(false);
  const [metrics, setMetrics] = useState<ScrollMetrics>({ visible: 0, content: 0, offset: 0 });
  const { height: windowHeight } = useWindowDimensions();
  const thumb = scrollThumbOf(metrics);

  const close = (): void => setOpen(false);
  const accept = (): void => {
    onAccept();
    setOpen(false);
  };

  return (
    <View style={styles.section}>
      <Checkbox.Item
        label={content.checkboxLabel}
        status={accepted ? 'checked' : 'unchecked'}
        onPress={onToggle}
        disabled={disabled}
        position="leading"
        mode="android"
        color={colors.authAction}
        labelStyle={styles.checkboxLabel}
        style={styles.checkbox}
        accessibilityLabel={content.checkboxLabel}
      />
      {error ? <Notice message={error} compact inline /> : null}
      <Button
        mode="text"
        onPress={() => setOpen(true)}
        textColor={colors.authAction}
        style={styles.link}
        compact
        accessibilityRole="button"
        accessibilityLabel={content.linkLabel}
      >
        {content.linkLabel}
      </Button>
      <Modal
        visible={isOpen}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={close}
      >
        <View style={styles.backdrop}>
          <Pressable
            style={styles.overlay}
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel={AUTH_TEXTS.closeWithoutAccepting}
          />
          <View
            style={[styles.dialog, { height: windowHeight * DIALOG_HEIGHT_RATIO }]}
            accessibilityViewIsModal
          >
            <Text variant="titleMedium" style={styles.title} accessibilityRole="header">
              {content.title}
            </Text>
            <View
              style={styles.body}
              testID="consent-body"
              onLayout={(event: LayoutChangeEvent) => {
                const visible = event.nativeEvent.layout.height;
                setMetrics((current) => ({ ...current, visible }));
              }}
            >
              <ScrollView
                testID="consent-scroll"
                showsVerticalScrollIndicator={false}
                scrollEventThrottle={16}
                contentContainerStyle={styles.textContent}
                onContentSizeChange={(_width, height) =>
                  setMetrics((current) => ({ ...current, content: height }))
                }
                onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
                  const offset = event.nativeEvent.contentOffset.y;
                  setMetrics((current) => ({ ...current, offset }));
                }}
              >
                <Text variant="bodyMedium" style={styles.text}>
                  {content.text}
                </Text>
              </ScrollView>
              {thumb ? (
                <View
                  testID="consent-scroll-thumb"
                  style={[styles.thumb, { height: thumb.height, top: thumb.top }]}
                  importantForAccessibility="no"
                />
              ) : null}
            </View>
            <View style={styles.actions}>
              <Button
                mode="outlined"
                onPress={close}
                textColor={colors.authAction}
                style={[styles.action, styles.exitAction]}
                contentStyle={styles.actionContent}
                labelStyle={styles.actionLabel}
                accessibilityRole="button"
                accessibilityLabel={AUTH_TEXTS.exitDialog}
              >
                {AUTH_TEXTS.exitDialog}
              </Button>
              <Button
                mode="contained"
                onPress={accept}
                buttonColor={colors.authAction}
                textColor={colors.authOnAction}
                style={styles.action}
                contentStyle={styles.actionContent}
                labelStyle={styles.actionLabel}
                accessibilityRole="button"
                accessibilityLabel={AUTH_TEXTS.continueDialog}
              >
                {AUTH_TEXTS.continueDialog}
              </Button>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  section: {
    gap: 4,
  },
  checkbox: {
    paddingHorizontal: 0,
  },
  checkboxLabel: {
    fontSize: designTokens.typography.labelSize,
    color: colors.authText,
    textAlign: 'left',
  },
  link: {
    alignSelf: 'flex-start',
  },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: designTokens.space.lg,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.shadow,
    opacity: 0.5,
  },
  dialog: {
    borderRadius: designTokens.radius.card,
    paddingTop: designTokens.space.xl,
    paddingBottom: designTokens.space.lg,
    paddingHorizontal: designTokens.space.lg,
    gap: designTokens.space.md,
    backgroundColor: colors.surface,
  },
  title: {
    color: colors.authText,
    textAlign: 'center',
  },
  body: {
    flex: 1,
  },
  textContent: {
    paddingRight: 12,
  },
  text: {
    color: colors.authText,
  },
  thumb: {
    position: 'absolute',
    right: 0,
    width: 3,
    borderRadius: 2,
    backgroundColor: colors.authAction,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
  },
  action: {
    flex: 1,
    borderRadius: designTokens.radius.button,
  },
  exitAction: {
    borderColor: colors.authAction,
    backgroundColor: colors.surface,
  },
  actionContent: {
    minHeight: designTokens.control.minHeight,
  },
  actionLabel: {
    fontSize: designTokens.typography.bodySize,
    fontWeight: '700',
    letterSpacing: 0,
  },
});
