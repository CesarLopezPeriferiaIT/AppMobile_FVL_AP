/**
 * Activa desde el layout raíz la consulta del motor de reglas tras cada login exitoso.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { useEffect } from 'react';

import { subscribeRuleRefreshOnLogin } from '../infrastructure/rule-refresh';

export function useRuleRefreshOnLogin(): void {
  useEffect(() => subscribeRuleRefreshOnLogin(), []);
}
