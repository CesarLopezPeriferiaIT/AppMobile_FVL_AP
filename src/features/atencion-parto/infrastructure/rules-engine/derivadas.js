function fechaValida(valor) {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(valor + 'T00:00:00Z');
  return Number.isFinite(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
}

function edadEnFecha(nacimiento, referencia) {
  if (!fechaValida(nacimiento) || !fechaValida(referencia) || nacimiento > referencia) return null;
  const antesDelCumpleanos = referencia.slice(5) < nacimiento.slice(5);
  return (
    Number(referencia.slice(0, 4)) - Number(nacimiento.slice(0, 4)) - Number(antesDelCumpleanos)
  );
}

function derivar(datos) {
  const ahora = Date.parse(datos.fecha_evaluacion);
  const ultima = Date.parse(datos.fecha_ultimo_registro);
  const fechaReferencia = datos.fecha_referencia_edad ?? datos.fecha_ingreso?.slice(0, 10);
  const noDisponiblePeso =
    datos.peso_no_disponible === true || datos.peso_talla_no_disponibles === true;
  const noDisponibleTalla =
    datos.talla_no_disponible === true || datos.peso_talla_no_disponibles === true;
  return {
    eg_dias_total:
      Number.isInteger(datos.eg_semanas) && Number.isInteger(datos.eg_dias)
        ? datos.eg_semanas * 7 + datos.eg_dias
        : null,
    edad_anios: edadEnFecha(datos.fecha_nacimiento, fechaReferencia),
    paridad: Number.isInteger(datos.partos)
      ? datos.partos === 0
        ? 'Nulípara'
        : 'Multípara'
      : null,
    tipo_paciente: datos.fecha_hora_nacimiento
      ? 'Puérpera'
      : datos.fecha_ingreso
        ? 'Embarazada'
        : null,
    imc:
      !noDisponiblePeso &&
      !noDisponibleTalla &&
      datos.peso_kg > 0 &&
      datos.talla_cm > 0 &&
      Number.isFinite(datos.peso_kg) &&
      Number.isFinite(datos.talla_cm)
        ? datos.peso_kg / (datos.talla_cm / 100) ** 2
        : null,
    horas_inactividad:
      Number.isFinite(ahora) && Number.isFinite(ultima) && ahora >= ultima
        ? (ahora - ultima) / 3600000
        : null,
  };
}

module.exports = { derivar, fechaValida, edadEnFecha };
