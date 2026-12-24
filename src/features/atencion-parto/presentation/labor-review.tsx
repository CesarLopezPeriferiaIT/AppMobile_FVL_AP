/**
 * Review of the labor assessment captures.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Button } from '../../../shared/components/app-button';
import { LabeledTextInput } from '../../../shared/components/labeled-text-input';
import { colors, designTokens } from '../../../core/theme';
import type { LaborAction } from '../application/partogram';
import { laborDestination } from '../domain/partogram';
import type { Visit } from '../domain/visit';
import { ClinicalCheckbox, ClinicalCheckboxGroup } from './clinical-checkbox';

type Props = {
  visit: Visit;
  busy: boolean;
  run: (action: LaborAction) => Promise<boolean>;
  closeObservation: () => void;
  onDirty: (dirty: boolean) => void;
};
export function LaborReview({ visit, busy, run, closeObservation, onDirty }: Props) {
  const [bishop, setBishop] = useState(String(visit.fields.bishop ?? ''));
  const [conditions, setConditions] = useState<boolean | null>(
    typeof visit.fields.condiciones_induccion === 'boolean'
      ? visit.fields.condiciones_induccion
      : null,
  );
  const [available, setAvailable] = useState<boolean | null>(
    typeof visit.fields.oxitocina_disponible === 'boolean'
      ? visit.fields.oxitocina_disponible
      : null,
  );
  const [rate, setRate] = useState(String(visit.fields.velocidad_oxitocina_registrada ?? ''));
  const [conductionFeedback, setConductionFeedback] = useState('');
  const [savedConduction, setSavedConduction] = useState<{
    available: boolean;
    rate: number | null;
  } | null>(() =>
    typeof visit.fields.oxitocina_disponible === 'boolean'
      ? {
          available: visit.fields.oxitocina_disponible,
          rate:
            visit.fields.oxitocina_disponible &&
            typeof visit.fields.velocidad_oxitocina_registrada === 'number'
              ? visit.fields.velocidad_oxitocina_registrada
              : null,
        }
      : null,
  );
  useEffect(() => {
    if (visit.screen !== 'P-17') return;
    const currentRate = available && rate !== '' ? Number(rate) : null;
    const unchanged =
      savedConduction?.available === available && savedConduction?.rate === currentRate;
    onDirty(!unchanged && (available !== null || rate !== ''));
  }, [visit.screen, available, rate, savedConduction, onDirty]);
  const f = visit.fields;
  const destination = laborDestination(visit);
  const score = bishop === '' ? null : Number(bishop);
  const validScore = score !== null && Number.isInteger(score) && score >= 0 && score <= 13;
  const choose = (label: string, value: boolean | null, onChange: (value: boolean) => void) => (
    <ClinicalCheckboxGroup label={label}>
      {[true, false].map((option) => (
        <ClinicalCheckbox
          key={String(option)}
          label={option ? 'Sí' : 'No'}
          disabled={busy}
          checked={value === option}
          onPress={() => {
            onChange(option);
            onDirty(true);
          }}
        />
      ))}
    </ClinicalCheckboxGroup>
  );
  const action = (label: string, value: LaborAction) => (
    <Button mode="contained" disabled={busy} onPress={() => void run(value)}>
      {label}
    </Button>
  );

  if (visit.screen === 'P-16')
    return (
      <View style={styles.card}>
        <Text variant="headlineSmall" style={styles.title}>
          Bishop e inducción
        </Text>
        <LabeledTextInput
          label="Puntaje de Bishop"
          value={bishop}
          onChangeText={(value) => {
            setBishop(value);
            onDirty(true);
          }}
          keyboardType="number-pad"
          disabled={busy}
        />
        {validScore &&
          score < 6 &&
          choose('¿Hay condiciones para inducir y atender el parto?', conditions, setConditions)}
        {validScore && score === 6 && <Text>Puntaje 6. Pendiente de validación.</Text>}
        {validScore && score > 6 && <Text>Favorable</Text>}
        {validScore && score < 6 && conditions === false && (
          <Text>No hay condiciones para inducir: remita.</Text>
        )}
        {validScore && score < 6 && conditions === true && (
          <Text>
            Inducción con misoprostol. El registro de administración y sus avisos quedan pendientes
            de validación.
          </Text>
        )}
        {validScore && (
          <Button
            mode="contained"
            disabled={busy || (score < 6 && conditions === null)}
            onPress={() =>
              void run({ kind: 'bishop-record', score, conditions: score < 6 ? conditions : null })
            }
          >
            Guardar valoración
          </Button>
        )}
        {validScore &&
          score > 6 &&
          f.bishop === score &&
          action('Ir a conducción', { kind: 'conduction' })}
        <Button disabled={busy} onPress={() => void run({ kind: 'latent' })}>
          Volver a fase latente
        </Button>
      </View>
    );
  if (visit.screen === 'P-17') {
    const eligible = typeof f.contracciones_10 === 'number' && f.contracciones_10 <= 2;
    const currentRate = available && rate !== '' ? Number(rate) : null;
    const alreadySaved =
      savedConduction !== null &&
      savedConduction.available === available &&
      savedConduction.rate === currentRate;
    return (
      <View style={styles.card}>
        <Text variant="headlineSmall" style={styles.title}>
          Conducción del trabajo de parto
        </Text>
        <Text>Contracciones en 10 minutos: {f.contracciones_10 ?? 'Sin dato'}</Text>
        {eligible ? (
          choose('¿Hay oxitocina para conducción?', available, (value) => {
            setAvailable(value);
            setConductionFeedback('');
          })
        ) : (
          <Text>Conducta pendiente de validación para este resultado.</Text>
        )}
        {eligible && available === false && <Text>Sin oxitocina para la conducción: remita.</Text>}
        {eligible && available === true && (
          <>
            <LabeledTextInput
              label="Velocidad ya registrada por el profesional (cc/h)"
              value={rate}
              onChangeText={(value) => {
                setRate(value);
                setConductionFeedback('');
                onDirty(true);
              }}
              keyboardType="number-pad"
              disabled={busy}
            />
            {[12, 24, 36, 48, 60].includes(Number(rate)) && (
              <Text>Dosis equivalente: {Number(rate) / 6} mUI/min</Text>
            )}
          </>
        )}
        {eligible && available !== null && (
          <>
            <Button
              mode="contained"
              disabled={
                busy ||
                alreadySaved ||
                (available && rate !== '' && ![12, 24, 36, 48, 60].includes(Number(rate)))
              }
              onPress={() => {
                setConductionFeedback('');
                void run({
                  kind: 'conduction-record',
                  available,
                  rate: currentRate,
                }).then((saved) => {
                  if (saved) setSavedConduction({ available, rate: currentRate });
                  setConductionFeedback(
                    saved
                      ? 'Registro guardado en el dispositivo. Pendiente de sincronizar.'
                      : 'No se pudo guardar el registro. Conserva los datos y reintenta.',
                  );
                });
              }}
            >
              Guardar registro
            </Button>
            <Text accessibilityLiveRegion="polite">
              {conductionFeedback ||
                (alreadySaved
                  ? 'Sin cambios por guardar.'
                  : 'Al guardar, permanecerás en esta pantalla.')}
            </Text>
          </>
        )}
        <Button disabled={busy} onPress={() => void run({ kind: 'latent' })}>
          Volver a fase latente
        </Button>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <Text variant="headlineSmall" style={styles.title}>
        {visit.screen === 'P-15' ? 'Fase latente' : 'Revisar trabajo de parto'}
      </Text>
      <Text>
        Trabajo de parto confirmado:{' '}
        {f.trabajo_parto_confirmado === true
          ? 'Sí'
          : f.trabajo_parto_confirmado === false
            ? 'No'
            : 'Sin dato'}
      </Text>
      <Text>Dilatación: {f.dilatacion ?? 'Sin dato'} cm</Text>
      <Text>Clasificación: {f.clasificacion ?? 'Sin dato'}</Text>
      {destination === 'observation' && (
        <>
          <Text>Observación o alta con signos de alarma</Text>
          {visit.observationPrepared ? (
            <View style={styles.card}>
              <Button mode="contained" disabled={busy} onPress={closeObservation}>
                Confirmar cierre
              </Button>
              {action('Cancelar', { kind: 'observation-preparation', prepared: false })}
            </View>
          ) : (
            action('Preparar desenlace', { kind: 'observation-preparation', prepared: true })
          )}
        </>
      )}
      {destination === 'ineligible' && (
        <Text>
          No se abre el partograma antes de 37+0. Podálica o transversa: no se abre; recomiende
          remisión y ofrezca llamar a Hospital Padrino.
        </Text>
      )}
      {destination === 'expulsive' && (
        <Text>Expulsivo. Continúa en la historia correspondiente.</Text>
      )}
      {destination === 'blocked' && (
        <Text>Continúe según la conducta registrada en la clasificación.</Text>
      )}
      {visit.screen === 'P-15' ? (
        <>
          <Text>
            Fase latente: monitoreo clínico, hidratación oral y apoyo emocional. No inicie el
            partograma aún.
          </Text>
          {action('Nueva evaluación', { kind: 'assess' })}
          {action('Evaluar Bishop', { kind: 'bishop' })}
        </>
      ) : (
        <>
          {destination === 'latent' && action('Ir a fase latente', { kind: 'continue' })}
          {destination === 'partogram' && action('Iniciar partograma', { kind: 'continue' })}
          {destination !== 'blocked' &&
            action(destination === 'assessment' ? 'Completar evaluación' : 'Corregir evaluación', {
              kind: 'assess',
            })}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    color: colors.primary,
    fontSize: designTokens.typography.headingMobile,
    lineHeight: designTokens.typography.headingLine,
  },
  card: {
    borderWidth: designTokens.border.thin,
    borderColor: colors.border,
    gap: designTokens.space.sm,
    padding: designTokens.space.md,
    backgroundColor: colors.surface,
    borderRadius: designTokens.radius.card,
  },
});
