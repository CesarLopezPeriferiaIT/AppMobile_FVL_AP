/**
 * Aviso antes de cerrar sesión con visitas sin enviar. Cerrar sesión no las borra, pero solo se envían
 * cuando la misma cuenta vuelve a ingresar en este equipo, y para ingresar se necesita internet.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */

import { Alert } from 'react-native';

import { countUnsentVisits } from '../infrastructure/visit-services';

const messageFor = (visits: number): string =>
  visits === 1
    ? 'Tienes 1 visita sin enviar. Si cierras sesión, quedará guardada en este celular y no se enviará hasta que vuelvas a ingresar aquí con tu cuenta y con internet.'
    : `Tienes ${visits} visitas sin enviar. Si cierras sesión, quedarán guardadas en este celular y no se enviarán hasta que vuelvas a ingresar aquí con tu cuenta y con internet.`;

/** Resuelve true si se puede cerrar sesión: no hay visitas sin enviar o el profesional lo confirmó. */
export const confirmSignOut = async (): Promise<boolean> => {
  // Si la base no se puede leer, no se retiene a nadie en la sesión: cerrarla no borra las visitas.
  const visits = await countUnsentVisits().catch(() => 0);
  if (visits === 0) return true;
  return new Promise((resolve) =>
    Alert.alert('Hay visitas sin enviar', messageFor(visits), [
      { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Cerrar sesión', style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
};
