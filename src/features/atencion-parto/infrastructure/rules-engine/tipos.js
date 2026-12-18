/**
 * @typedef {'resuelto'|'pendiente'|'invalido'} EstadoDecision
 * @typedef {{tipo:string,destino?:string,mensaje?:string,nivel?:string,valores?:Object}} Accion
 * @typedef {{datos:Object,pantallaActual:string|null,historial:Array,version:string}} Sesion
 * @typedef {{estado:EstadoDecision,siguientePantalla:string|null,alertas:Array,conductas:Array,reglasDisparadas:Array,husCubiertas:Array,explicacion:Object,errores?:Array,estadoSesion:Sesion}} Decision
 */

const TIPOS_ACCION = Object.freeze([
  'navegar',
  'alerta',
  'conducta',
  'resultado',
  'pendiente',
  'cerrar',
]);

module.exports = { TIPOS_ACCION };
