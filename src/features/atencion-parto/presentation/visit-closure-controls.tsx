import { StyleSheet, View } from 'react-native';
import { Button, Text, TextInput } from 'react-native-paper';
import { useState } from 'react';
import { colors, designTokens } from '../../../core/theme';
import type { VisitClosure } from '../application/visit-lifecycle';

export function VisitClosureControls({
  busy,
  onClose,
}: {
  readonly busy: boolean;
  readonly onClose: (closure: VisitClosure) => Promise<void>;
}) {
  const [at, setAt] = useState('');
  return (
    <View style={styles.container}>
      <TextInput
        mode="outlined"
        label="Hora del desenlace conocido"
        placeholder="AAAA-MM-DDTHH:mm:ssZ"
        value={at}
        disabled={busy}
        testID="ap-closure-time"
        outlineColor={colors.border}
        activeOutlineColor={colors.primary}
        outlineStyle={styles.inputOutline}
        textColor={colors.text}
        style={styles.input}
        onChangeText={setAt}
      />
      <Text style={styles.help}>Registre la fecha y hora para parto, cesárea o remisión.</Text>
      <Button
        mode="contained"
        buttonColor={colors.primary}
        textColor={colors.surface}
        disabled={busy || !at}
        testID="ap-close-vaginal-birth"
        style={styles.button}
        contentStyle={styles.buttonContent}
        onPress={() => {
          void onClose({ kind: 'vaginal-birth', at });
        }}
      >
        Registrar parto vaginal
      </Button>
      <Button
        mode="contained"
        buttonColor={colors.primary}
        textColor={colors.surface}
        disabled={busy || !at}
        testID="ap-close-cesarean"
        style={styles.button}
        contentStyle={styles.buttonContent}
        onPress={() => {
          void onClose({ kind: 'cesarean', at });
        }}
      >
        Registrar cesárea
      </Button>
      <Button
        mode="contained"
        buttonColor={colors.primary}
        textColor={colors.surface}
        disabled={busy || !at}
        testID="ap-close-referral"
        style={styles.button}
        contentStyle={styles.buttonContent}
        onPress={() => {
          void onClose({ kind: 'referral', at });
        }}
      >
        Registrar remisión
      </Button>
      <Button
        mode="outlined"
        textColor={colors.primary}
        disabled={busy}
        testID="ap-close-unknown"
        style={styles.button}
        contentStyle={styles.buttonContent}
        onPress={() => {
          void onClose({ kind: 'unknown' });
        }}
      >
        Se desconoce
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: designTokens.space.xs },
  help: { color: colors.muted, fontSize: designTokens.typography.bodySize },
  input: { minHeight: designTokens.control.minHeight, backgroundColor: colors.surface },
  inputOutline: { borderRadius: designTokens.radius.input },
  button: { borderRadius: designTokens.radius.button, borderColor: colors.border, margin: 0 },
  buttonContent: { minHeight: designTokens.control.minHeight },
});
