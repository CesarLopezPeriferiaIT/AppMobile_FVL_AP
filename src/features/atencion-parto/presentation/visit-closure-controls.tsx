/**
 * Visit closure controls for the active visits list.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Button } from '../../../shared/components/app-button';
import { useState } from 'react';
import { DateOnlyField } from './date-only-field';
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
      <DateOnlyField
        label="Fecha y hora del desenlace conocido"
        includeTime
        pickerTitle="Seleccione fecha y hora del desenlace"
        value={at || null}
        disabled={busy}
        testID="ap-closure-time"
        onChange={setAt}
      />
      <Text style={styles.help}>Registre la fecha y hora para parto, cesárea o remisión.</Text>
      <Button
        mode="contained"
        disabled={busy || !at}
        testID="ap-close-vaginal-birth"
        onPress={() => {
          void onClose({ kind: 'vaginal-birth', at });
        }}
      >
        Registrar parto vaginal
      </Button>
      <Button
        mode="contained"
        disabled={busy || !at}
        testID="ap-close-cesarean"
        onPress={() => {
          void onClose({ kind: 'cesarean', at });
        }}
      >
        Registrar cesárea
      </Button>
      <Button
        mode="contained"
        disabled={busy || !at}
        testID="ap-close-referral"
        onPress={() => {
          void onClose({ kind: 'referral', at });
        }}
      >
        Registrar remisión
      </Button>
      <Button
        mode="outlined"
        disabled={busy}
        testID="ap-close-unknown"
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
  help: { color: colors.muted, fontSize: designTokens.typography.labelSize },
});
