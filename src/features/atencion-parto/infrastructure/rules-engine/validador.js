const { fechaValida } = require('./derivadas');

function valorPresente(valor) {
  return valor !== null && valor !== undefined && valor !== '';
}

function evaluarCondicion(condicion, datos) {
  if (condicion.all) {
    const resultados = condicion.all.map((c) => evaluarCondicion(c, datos));
    return resultados.includes(false) ? false : resultados.includes(null) ? null : true;
  }
  if (condicion.any) {
    const resultados = condicion.any.map((c) => evaluarCondicion(c, datos));
    return resultados.includes(true) ? true : resultados.includes(null) ? null : false;
  }
  if (condicion.not) {
    const resultado = evaluarCondicion(condicion.not, datos);
    return resultado === null ? null : !resultado;
  }
  const actual = datos[condicion.variable];
  const esperado = condicion.valor;
  if (condicion.op === 'is null') return !valorPresente(actual);
  if (condicion.op === 'not null') return valorPresente(actual);
  if (!valorPresente(actual)) return null;
  switch (condicion.op) {
    case '==':
      return actual === esperado;
    case '!=':
      return actual !== esperado;
    case '<':
      return typeof actual === 'number' && actual < esperado;
    case '<=':
      return typeof actual === 'number' && actual <= esperado;
    case '>':
      return typeof actual === 'number' && actual > esperado;
    case '>=':
      return typeof actual === 'number' && actual >= esperado;
    case 'in':
      return esperado.includes(actual);
    case 'not in':
      return !esperado.includes(actual);
    case 'between':
      return typeof actual === 'number' && actual >= esperado[0] && actual <= esperado[1];
    default:
      throw new Error('Operador desconocido: ' + condicion.op);
  }
}

function fechaHoraValida(valor) {
  return (
    typeof valor === 'string' &&
    /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(
      valor,
    ) &&
    fechaValida(valor.slice(0, 10)) &&
    Number.isFinite(Date.parse(valor))
  );
}

function validar({
  pantalla,
  campos,
  definiciones,
  datos,
  entrada,
  confirmaciones,
  evaluacion,
  camposNoExigibles = [],
}) {
  const errores = [];
  const noExigibles = new Set(camposNoExigibles);
  for (const id of campos) {
    const campo = definiciones[id];
    if (campo.ocultoSi && evaluarCondicion(campo.ocultoSi, datos) === true) continue;
    const valor = datos[id];
    const requerido =
      campo.requerido ||
      campo.requeridoEn?.includes(pantalla) ||
      (campo.requeridoSi && evaluarCondicion(campo.requeridoSi, datos) === true);
    if (!valorPresente(valor)) {
      if (requerido && !noExigibles.has(id))
        errores.push({
          campo: id,
          codigo: 'MSG-01',
          mensaje: 'Complete este campo para continuar.',
        });
      continue;
    }
    let valido;
    switch (campo.tipo) {
      case 'booleano':
        valido = typeof valor === 'boolean';
        break;
      case 'entero':
        valido = Number.isSafeInteger(valor);
        break;
      case 'decimal':
        valido = Number.isFinite(valor);
        break;
      case 'fecha':
        valido = fechaValida(valor);
        break;
      case 'fechaHora':
        valido = fechaHoraValida(valor);
        break;
      case 'lista':
        valido = campo.opciones.includes(valor);
        break;
      case 'texto':
        valido = typeof valor === 'string' && valor.trim().length > 0 && valor.length <= 200;
        break;
      default:
        throw new Error('Tipo desconocido: ' + campo.tipo);
    }
    if (!valido) {
      errores.push({ campo: id, codigo: 'TIPO', mensaje: 'Revise el tipo o formato del dato.' });
      continue;
    }
    if (
      campo.noFutura &&
      (campo.tipo === 'fecha'
        ? valor > evaluacion.slice(0, 10)
        : Date.parse(valor) > Date.parse(evaluacion))
    ) {
      errores.push({
        campo: id,
        codigo: 'MSG-04',
        mensaje: campo.mensajeNoFutura ?? 'La fecha no puede ser posterior a hoy.',
      });
      continue;
    }
    if (campo.precision !== undefined && !Number.isInteger(valor * 10 ** campo.precision)) {
      errores.push({
        campo: id,
        codigo: 'PRECISION',
        mensaje: 'Registre como máximo ' + campo.precision + ' decimal.',
      });
      continue;
    }
    if (campo.rango && (valor < campo.rango[0] || valor > campo.rango[1])) {
      if (campo.confirmable && Object.hasOwn(confirmaciones, id) && confirmaciones[id] === valor)
        continue;
      const [minimo, maximo] = campo.rango;
      const mensaje = campo.confirmable
        ? 'El valor ' +
          valor +
          ' está fuera del rango esperado (' +
          minimo +
          '-' +
          maximo +
          '). ¿Confirma que es correcto?'
        : 'Fuera del rango documentado (' + campo.rango.join(' a ') + ').';
      errores.push({
        campo: id,
        valor,
        codigo: campo.confirmable ? 'MSG-02' : 'RANGO',
        confirmable: Boolean(campo.confirmable),
        mensaje,
      });
    }
  }
  if (
    campos.includes('tas') &&
    campos.includes('tad') &&
    typeof datos.tas === 'number' &&
    typeof datos.tad === 'number' &&
    datos.tas <= datos.tad
  ) {
    errores.push({
      campo: 'tas',
      codigo: 'MSG-05',
      mensaje: 'La presión sistólica debe ser mayor que la diastólica.',
    });
  }
  if (
    campos.includes('partos') &&
    campos.includes('cesareas') &&
    typeof datos.cesarea_previa === 'boolean' &&
    Number.isInteger(datos.cesareas) &&
    datos.cesareas > 0 &&
    datos.cesarea_previa === false
  ) {
    errores.push({
      campo: 'cesareas',
      codigo: 'OBSTETRIC_HISTORY_MISMATCH',
      mensaje: 'Revise la respuesta de cesárea previa y el número de cesáreas.',
    });
  }
  if (campos.includes('periodo') && datos.tacto === false && valorPresente(entrada.periodo)) {
    errores.push({
      campo: 'periodo',
      codigo: 'MSG-16',
      mensaje: 'El periodo solo se registra si se realizó tacto vaginal.',
    });
  }
  return errores;
}

function variablesDe(condicion) {
  if (condicion.all || condicion.any) return (condicion.all || condicion.any).flatMap(variablesDe);
  return condicion.not ? variablesDe(condicion.not) : [condicion.variable];
}

module.exports = { validar, evaluarCondicion, variablesDe };
