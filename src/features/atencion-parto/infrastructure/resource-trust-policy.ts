/**
 * Resource trust policy read from the build configuration.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */

export type ResourceTrustPolicy = 'pending' | 'signed';

/**
 * FVL has not selected the institutional publication trust profile yet.
 * `pending` is therefore the temporary, uniform policy for local/dev/qas/prd.
 * Once approved, set the build-time variable to `signed` in every environment.
 */
export function getResourceTrustPolicy(): ResourceTrustPolicy {
  const configured = process.env.EXPO_PUBLIC_AP_RESOURCE_TRUST_POLICY;
  if (configured === undefined || configured === '' || configured === 'signed') return 'signed';
  if (configured === 'pending') return 'pending';
  throw new Error('AP_RESOURCE_TRUST_POLICY_INVALID');
}
