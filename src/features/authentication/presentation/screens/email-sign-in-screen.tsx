/**
 * Email sign in screen: asks for the email and opens the registration.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { Stack } from 'expo-router';
import type { ReactElement } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, designTokens } from '../../../../core/theme';
import { Notice } from '../../../../shared/components/notice';
import { LoginBranding } from '../components/auth-branding';
import { FormField } from '../components/form-field';
import { FORM_BOTTOM_SPACING, FORM_TOP_SPACING } from '../form-layout';
import { useEmailSignIn } from '../hooks/use-email-sign-in';
import { AUTH_TEXTS } from '../auth-texts';

export const EmailSignInScreen = (): ReactElement => {
  const form = useEmailSignIn();
  const insets = useSafeAreaInsets();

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
          <LoginBranding />
          {form.reasonMessage ? <Notice message={form.reasonMessage} inline /> : null}
          {form.confirmedMessage ? (
            <Text variant="bodyMedium" style={styles.notice} accessibilityLiveRegion="polite">
              {form.confirmedMessage}
            </Text>
          ) : null}

          <FormField
            label={AUTH_TEXTS.emailLabel}
            value={form.email}
            onChangeText={form.setEmail}
            onBlur={form.onEmailBlur}
            onSubmitEditing={form.submit}
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="send"
            editable={!form.isSubmitting}
            error={form.emailError}
          />

          {form.formError ? <Notice message={form.formError} inline /> : null}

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
              accessibilityLabel={AUTH_TEXTS.sendCode}
              accessibilityState={{ disabled: !form.canSubmit, busy: form.isSubmitting }}
            >
              {AUTH_TEXTS.sendCode}
            </Button>
            <Button
              mode="text"
              onPress={form.openRegistration}
              disabled={form.isSubmitting}
              textColor={colors.authAction}
              accessibilityRole="button"
              accessibilityLabel={AUTH_TEXTS.register}
            >
              {AUTH_TEXTS.register}
            </Button>
            {form.canReturnToPin ? (
              <Button
                mode="text"
                onPress={form.returnToPin}
                disabled={form.isSubmitting}
                textColor={colors.authAction}
                accessibilityRole="button"
                accessibilityLabel={AUTH_TEXTS.backToPin}
              >
                {AUTH_TEXTS.backToPin}
              </Button>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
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
