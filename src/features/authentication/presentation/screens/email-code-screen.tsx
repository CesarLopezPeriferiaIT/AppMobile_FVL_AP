/**
 * Email code screen for sign in and email confirmation.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import type { ReactElement } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, designTokens } from '../../../../core/theme';
import { getEmailIssue, normalizeEmail } from '../../domain/credentials-rules';
import { FormField } from '../components/form-field';
import { FORM_BOTTOM_SPACING, FORM_TOP_SPACING } from '../form-layout';
import { formatCountdown, useEmailCode, type EmailCodeMode } from '../hooks/use-email-code';
import { AUTH_TEXTS } from '../auth-texts';

const EmailCodeForm = ({
  email,
  mode,
}: {
  readonly email: string;
  readonly mode: EmailCodeMode;
}): ReactElement => {
  const form = useEmailCode(email, mode);
  const submitLabel = mode === 'register' ? AUTH_TEXTS.confirmCode : AUTH_TEXTS.signIn;
  const insets = useSafeAreaInsets();
  const canResend = form.resendInSeconds === 0 && !form.isResending && !form.isSubmitting;

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ statusBarStyle: 'dark' }} />
      <KeyboardAvoidingView
        style={styles.keyboardAvoider}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: insets.top + FORM_TOP_SPACING,
              paddingBottom: insets.bottom + FORM_BOTTOM_SPACING,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          <Text variant="titleLarge" style={styles.title} accessibilityRole="header">
            {AUTH_TEXTS.codeTitle}
          </Text>
          <Text variant="bodyMedium" style={styles.supportText}>
            {AUTH_TEXTS.codeHint(form.codeLength, email)}
          </Text>

          <FormField
            label={AUTH_TEXTS.codeLabel}
            value={form.code}
            onChangeText={form.setCode}
            onSubmitEditing={form.submit}
            maxLength={form.codeLength}
            keyboardType={form.isNumeric ? 'number-pad' : 'default'}
            autoCapitalize={form.isNumeric ? 'none' : 'characters'}
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            returnKeyType="go"
            editable={!form.isSubmitting}
            error={form.error}
          />
          {form.notice ? (
            <Text variant="bodySmall" style={styles.notice} accessibilityLiveRegion="polite">
              {form.notice}
            </Text>
          ) : null}

          {mode === 'sign-in' ? (
            <Button
              mode="text"
              onPress={form.resend}
              disabled={!canResend}
              loading={form.isResending}
              textColor={colors.authAction}
              accessibilityRole="button"
              accessibilityLabel={AUTH_TEXTS.resendCode}
              accessibilityState={{ disabled: !canResend }}
            >
              {form.resendInSeconds > 0
                ? AUTH_TEXTS.resendCodeIn(formatCountdown(form.resendInSeconds))
                : AUTH_TEXTS.resendCode}
            </Button>
          ) : null}

          <View style={styles.actions}>
            <Button
              mode="contained"
              onPress={form.submit}
              disabled={!form.canSubmit}
              loading={form.isSubmitting}
              buttonColor={colors.authAction}
              textColor={colors.authOnAction}
              style={styles.button}
              contentStyle={styles.buttonContent}
              labelStyle={styles.buttonLabel}
              accessibilityRole="button"
              accessibilityLabel={submitLabel}
              accessibilityState={{ disabled: !form.canSubmit, busy: form.isSubmitting }}
            >
              {submitLabel}
            </Button>
            <Button
              mode="text"
              onPress={() => router.back()}
              disabled={form.isSubmitting}
              textColor={colors.authAction}
              accessibilityRole="button"
              accessibilityLabel={AUTH_TEXTS.changeEmail}
            >
              {AUTH_TEXTS.changeEmail}
            </Button>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

export const EmailCodeScreen = (): ReactElement => {
  const params = useLocalSearchParams<{ email?: string; mode?: string }>();
  const email = typeof params.email === 'string' ? normalizeEmail(params.email) : '';
  if (getEmailIssue(email)) {
    return <Redirect href="/email-sign-in" />;
  }
  const mode: EmailCodeMode = params.mode === 'register' ? 'register' : 'sign-in';
  return <EmailCodeForm key={`${mode}:${email}`} email={email} mode={mode} />;
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.authBackground,
  },
  keyboardAvoider: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: designTokens.space.lg,
    gap: 16,
  },
  title: {
    color: colors.authText,
    textAlign: 'center',
  },
  supportText: {
    color: colors.authPlaceholder,
    textAlign: 'center',
  },
  notice: {
    color: colors.authText,
    textAlign: 'center',
  },
  actions: {
    marginTop: 'auto',
    paddingTop: 24,
    gap: 12,
  },
  button: {
    borderRadius: designTokens.radius.button,
  },
  buttonContent: {
    minHeight: 48,
  },
  buttonLabel: {
    fontSize: designTokens.typography.bodySize,
    fontWeight: '500',
    letterSpacing: 0,
  },
});
