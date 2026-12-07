import { View } from 'react-native';
import { Button, Text, TextInput } from 'react-native-paper';
import { useState } from 'react';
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
    <View style={{ gap: 8 }}>
      <TextInput
        label="Hora del desenlace conocido"
        placeholder="AAAA-MM-DDTHH:mm:ssZ"
        value={at}
        disabled={busy}
        testID="ap-closure-time"
        onChangeText={setAt}
      />
      <Text>Registre la fecha y hora para parto, cesárea o remisión.</Text>
      <Button
        disabled={busy || !at}
        testID="ap-close-vaginal-birth"
        onPress={() => { void onClose({ kind: 'vaginal-birth', at }); }}
      >
        Registrar parto vaginal
      </Button>
      <Button
        disabled={busy || !at}
        testID="ap-close-cesarean"
        onPress={() => { void onClose({ kind: 'cesarean', at }); }}
      >
        Registrar cesárea
      </Button>
      <Button
        disabled={busy || !at}
        testID="ap-close-referral"
        onPress={() => { void onClose({ kind: 'referral', at }); }}
      >
        Registrar remisión
      </Button>
      <Button
        mode="outlined"
        disabled={busy}
        testID="ap-close-unknown"
        onPress={() => { void onClose({ kind: 'unknown' }); }}
      >
        Se desconoce
      </Button>
    </View>
  );
}
