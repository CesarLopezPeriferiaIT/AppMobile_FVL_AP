/**
 * User messages for visit access errors.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */

const messages: Readonly<Record<string, string>> = {
  AP_REAUTH_REQUIRED: 'Vuelve a iniciar sesión para acceder a Atención al Parto.',
  AP_OFFLINE_PERMIT_UNAVAILABLE:
    'El permiso para trabajar sin conexión venció o no está disponible. Conéctate a internet para continuar.',
  AP_ACCESS_DENIED:
    'No fue posible validar el acceso de tu sesión a Atención al Parto. Inicia sesión de nuevo o solicita ayuda.',
  AP_INSTALLATION_REVOKED: 'Este dispositivo ya no está autorizado. Contacta con soporte.',
  AP_SESSION_UNAVAILABLE: 'No se pudo verificar el acceso a Atención al Parto. Revisa tu conexión.',
  AP_RULES_MISSING: 'No hay reglas clínicas publicadas para el contexto actual.',
  AP_RULES_UNAVAILABLE: 'No se pudo consultar el servicio de reglas clínicas.',
  AP_RULES_NOT_DOWNLOADED:
    'Este equipo aún no tiene las reglas clínicas. Conéctate e inicia sesión para descargarlas.',
  AP_PARAMETERS_NOT_DOWNLOADED:
    'Este equipo no tiene parámetros clínicos válidos descargados. Conéctate e inicia sesión; si continúa, contacta con soporte.',
  AP_CONTENTS_MISSING: 'No hay contenidos publicados para el contexto actual.',
  AP_CONTENTS_UNAVAILABLE: 'No se pudo consultar el catálogo de contenidos.',
  AP_RESOURCE_TRUST_UNAVAILABLE:
    'No se pudo validar la llave pública de confianza de la publicación clínica. La captura sigue bloqueada; contacta con soporte.',
  AP_RESOURCE_SIGNATURE_INVALID:
    'La firma de las reglas o los contenidos no es válida. La captura sigue bloqueada; contacta con soporte.',
  AP_RESOURCE_INTEGRITY_INVALID:
    'La integridad de las reglas o los contenidos no coincide con su publicación. La captura sigue bloqueada; contacta con soporte.',
  AP_RESOURCE_VERSION_INCOMPATIBLE:
    'La publicación clínica no es compatible con esta versión de la aplicación.',
  AP_RESOURCE_OUTSIDE_VALIDITY:
    'Las reglas o los contenidos están fuera de vigencia. Conéctate y solicita una publicación vigente.',
  AP_RESOURCE_INVALID:
    'La publicación clínica está dañada o incompleta. La captura sigue bloqueada; contacta con soporte.',
  AP_RESOURCE_SCOPE_INVALID: 'Los recursos disponibles no corresponden al contexto vigente.',
  AP_RULES_INVALID: 'La referencia de reglas clínicas no es válida para el contexto vigente.',
  AP_CONTENTS_INVALID: 'El catálogo de contenidos no es válido para el contexto vigente.',
  AP_RULES_OUTSIDE_VALIDITY: 'Las reglas publicadas están fuera de su vigencia.',
  AP_CONTENTS_OUTSIDE_VALIDITY: 'El catálogo publicado está fuera de su vigencia.',
};

export function visitAccessMessage(error: unknown): string {
  return (
    (error instanceof Error ? messages[error.message] : undefined) ??
    'Se requiere conexión, identidad válida y reglas y contenidos clínicos autorizados.'
  );
}
