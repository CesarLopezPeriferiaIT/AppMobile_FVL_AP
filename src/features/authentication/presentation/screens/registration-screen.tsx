/**
 * Registration screen: email, role, location and the two consents, validated on submit.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { Stack } from 'expo-router';
import type { ReactElement } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, designTokens } from '../../../../core/theme';
import { Notice } from '../../../../shared/components/notice';
import { LoginBranding } from '../components/auth-branding';
import { FormField } from '../components/form-field';
import { FORM_BOTTOM_SPACING, FORM_TOP_SPACING } from '../form-layout';
import { SelectField } from '../components/select-field';
import { TermsSection } from '../components/terms-section';
import { DATA_AUTHORIZATION_CONTENT } from '../data-authorization-content';
import { useRegistration } from '../hooks/use-registration';
import { AUTH_TEXTS } from '../auth-texts';

export const RegistrationScreen = (): ReactElement => {
  const form = useRegistration();
  const insets = useSafeAreaInsets();
  const isBusy = form.isSubmitting;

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

          <FormField
            label={AUTH_TEXTS.emailLabel}
            value={form.email}
            onChangeText={form.setEmail}
            onBlur={form.onEmailBlur}
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="next"
            editable={!isBusy}
            error={form.emailError}
          />
          <SelectField
            label={AUTH_TEXTS.roleLabel}
            value={form.roleCode}
            options={form.roles.map((role) => ({ value: role.code, label: role.name }))}
            onSelect={form.selectRole}
            error={form.roleError}
            disabled={isBusy}
            loading={form.isLoadingCatalogs}
          />
          <SelectField
            label={AUTH_TEXTS.departmentLabel}
            value={form.departmentCode}
            options={form.departments.map((department) => ({
              value: department.code,
              label: department.name,
            }))}
            onSelect={form.selectDepartment}
            error={form.departmentError}
            disabled={isBusy}
            loading={form.isLoadingCatalogs}
          />
          <SelectField
            label={AUTH_TEXTS.municipalityLabel}
            value={form.municipalityCode}
            options={form.municipalities.map((municipality) => ({
              value: municipality.code,
              label: municipality.name,
            }))}
            onSelect={form.selectMunicipality}
            error={form.municipalityError}
            disabled={isBusy || form.departmentCode === null}
            loading={form.isLoadingMunicipalities}
          />

          {form.catalogError ? (
            <View style={styles.inlineGroup}>
              <Notice message={form.catalogError} inline />
              <Button
                mode="text"
                onPress={form.retryCatalogs}
                textColor={colors.authAction}
                accessibilityRole="button"
                accessibilityLabel={AUTH_TEXTS.retry}
              >
                {AUTH_TEXTS.retry}
              </Button>
            </View>
          ) : null}

          <TermsSection
            accepted={form.termsAccepted}
            onToggle={form.toggleTerms}
            onAccept={form.acceptTerms}
            disabled={isBusy}
            error={form.termsError}
          />
          <TermsSection
            accepted={form.dataAuthorized}
            onToggle={form.toggleDataAuthorization}
            onAccept={form.acceptDataAuthorization}
            disabled={isBusy}
            content={DATA_AUTHORIZATION_CONTENT}
            error={form.dataAuthorizationError}
          />

          {form.formError ? <Notice message={form.formError} inline /> : null}

          <View style={styles.actions}>
            <Button
              mode="contained"
              onPress={form.submit}
              disabled={form.isSubmitting}
              loading={form.isSubmitting}
              buttonColor={colors.authAction}
              textColor={colors.authOnAction}
              style={styles.button}
              contentStyle={styles.buttonContent}
              labelStyle={styles.buttonLabel}
              accessibilityRole="button"
              accessibilityLabel={AUTH_TEXTS.register}
              accessibilityState={{ disabled: form.isSubmitting, busy: form.isSubmitting }}
            >
              {AUTH_TEXTS.register}
            </Button>
            <Button
              mode="text"
              onPress={form.returnToSignIn}
              disabled={isBusy}
              textColor={colors.authAction}
              accessibilityRole="button"
              accessibilityLabel={AUTH_TEXTS.back}
            >
              {AUTH_TEXTS.back}
            </Button>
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
  inlineGroup: {
    gap: 4,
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
