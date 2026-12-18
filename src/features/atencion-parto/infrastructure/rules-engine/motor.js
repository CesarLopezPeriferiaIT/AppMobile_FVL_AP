/**
 * Evaluador del motor paramétrico de AP (motor_reglas_ap), incorporado a la app para que el build no
 * dependa de carpetas fuera del repositorio. Aquí no hay reglas: el paquete vigente llega de la BD
 * (Reglas Clínicas), se verifica y se registra en `rules-adapter`. Si cambia este código, sube
 * `VERSION_EVALUADOR`.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
const { derivar } = require('./derivadas');
const { validar, evaluarCondicion, variablesDe } = require('./validador');
const { TIPOS_ACCION } = require('./tipos');

/**
 * Versión de la semántica del evaluador (operadores, tipos de acción y validaciones), no de las reglas.
 * Sube solo cuando cambia este código. Los paquetes publicados declaran el rango compatible en
 * `evaluatorCompatibility` y la app rechaza los que no puede ejecutar.
 */
const VERSION_EVALUADOR = '1.0.0';

/**
 * Crea un motor para un paquete de reglas recibido en tiempo de ejecución (por ejemplo, el
 * publicado en la BD y guardado en SQLite). Cada instancia trabaja solo con su configuración.
 */
function crearMotor(configuracion) {
  if (
    !configuracion ||
    typeof configuracion !== 'object' ||
    !configuracion.pantallas ||
    !Array.isArray(configuracion.reglas) ||
    !configuracion.reglaPorDefecto ||
    !configuracion.campos
  ) {
    throw new Error('Paquete de reglas inválido.');
  }
  const reglasPorPantalla = new Map(
    Object.keys(configuracion.pantallas).map((pantalla) => [
      pantalla,
      configuracion.reglas
        .filter((r) => r.pantallaOrigen === pantalla)
        .sort((a, b) => b.prioridad - a.prioridad),
    ]),
  );

  function crearEstado(pantalla = configuracion.pantallaInicial, datos = {}) {
    if (!Object.hasOwn(configuracion.pantallas, pantalla))
      throw new Error('Pantalla desconocida: ' + pantalla);
    return {
      pantallaActual: pantalla,
      datos: { ...datos },
      historial: [],
      version: configuracion.version,
    };
  }

  /**
   * Evalúa una captura sin mutar la sesión. La app gestiona el reloj y la persistencia.
   * @returns {import('./tipos').Decision}
   */
  function evaluar(sesion, pantalla = sesion.pantallaActual, entrada = {}, opciones = {}) {
    if (sesion.version !== configuracion.version)
      throw new Error('La sesión requiere su versión original de reglas.');
    if (pantalla !== sesion.pantallaActual)
      throw new Error('Use editarPaso para volver a una pantalla del historial.');
    if (!reglasPorPantalla.has(pantalla))
      throw new Error('La sesión ya terminó o la pantalla es desconocida.');
    const ficha = configuracion.pantallas[pantalla];
    const datos = { ...sesion.datos, ...entrada };
    const campos = camposActivos(pantalla, datos);
    if (Object.keys(entrada).some((campo) => !campos.includes(campo))) {
      throw new Error('La captura contiene campos que no corresponden a la acción en ' + pantalla);
    }
    const evaluacion = opciones.ahora ?? new Date().toISOString();
    if (typeof evaluacion !== 'string' || !Number.isFinite(Date.parse(evaluacion)))
      throw new Error('Reloj de evaluación inválido.');
    const derivados = derivar(datos);
    const valores = { ...datos, ...derivados };
    const errores = validar({
      pantalla,
      campos: [...campos, ...(ficha.validarDerivadas ?? [])],
      definiciones: configuracion.campos,
      datos: valores,
      entrada,
      confirmaciones: opciones.confirmaciones ?? {},
      evaluacion,
      camposNoExigibles: opciones.camposNoExigibles ?? [],
    });
    const base = {
      siguientePantalla: null,
      alertas: [],
      conductas: [],
      resultados: [],
      reglasDisparadas: [],
      husCubiertas: [],
      estadoSesion: sesion,
    };
    if (errores.length) {
      return {
        ...base,
        estado: 'invalido',
        errores,
        explicacion: { motivo: 'La captura requiere corrección o confirmación.' },
      };
    }
    const candidatas = reglasPorPantalla.get(pantalla);
    const evaluadas = candidatas.map((regla) => ({
      regla,
      aplica: evaluarCondicion(regla.condicion, valores),
    }));
    const primera = evaluadas.find((item) => item.aplica !== false);
    const elegida = primera?.aplica === true ? primera.regla : configuracion.reglaPorDefecto;
    const considerada = primera?.regla ?? elegida;
    const desconocidos = [...new Set(variablesDe(considerada.condicion))].filter(
      (clave) => valores[clave] === null || valores[clave] === undefined || valores[clave] === '',
    );
    const acciones = elegida.acciones.filter(
      (accion) => !accion.si || evaluarCondicion(accion.si, valores) === true,
    );
    const pendiente = acciones.find((accion) => accion.tipo === 'pendiente');
    const navegacion = acciones.find((accion) => accion.tipo === 'navegar');
    const destino = navegacion?.destino ?? valores[navegacion?.destinoDesde] ?? null;
    if (destino !== null && !reglasPorPantalla.has(destino))
      throw new Error('Destino desconocido: ' + destino);
    const cierre = acciones.some((accion) => accion.tipo === 'cerrar');
    const resultados = acciones
      .filter((accion) => accion.tipo === 'resultado')
      .map((accion) => {
        const valor = accion.valorDesde
          ? valores[accion.valorDesde]
          : accion.valoresDesde
            ? Object.fromEntries(
                accion.valoresDesde.map((campo) => {
                  const definicion = configuracion.campos[campo];
                  const oculto =
                    definicion.ocultoSi && evaluarCondicion(definicion.ocultoSi, valores) === true;
                  return [campo, oculto ? null : (valores[campo] ?? null)];
                }),
              )
            : accion.valor;
        return { campo: accion.campo, valor };
      });
    const siguientesDatos = { ...datos };
    for (const limpieza of ficha.limpiarAlEvaluar ?? []) {
      if (evaluarCondicion(limpieza.si, valores) === true) {
        for (const campo of limpieza.campos) delete siguientesDatos[campo];
      }
    }
    const accionesResultado = acciones.filter((accion) => accion.tipo === 'resultado');
    for (const [indice, accion] of accionesResultado.entries()) {
      const { campo, valor } = resultados[indice];
      if (accion.guardar) siguientesDatos[campo] = valor;
      if (accion.guardarEn)
        siguientesDatos[accion.guardarEn] = [...(siguientesDatos[accion.guardarEn] ?? []), valor];
    }
    const explicacion = {
      id: elegida.id,
      motivo: pendiente?.mensaje ?? elegida.descripcion,
      evidencia: elegida.trazabilidad,
      hito: elegida.hitos ?? [],
      valores: Object.fromEntries(
        [...new Set(variablesDe(considerada.condicion))].map((clave) => [
          clave,
          valores[clave] ?? null,
        ]),
      ),
      desconocidos,
      candidatas: evaluadas.map(({ regla, aplica }) => ({ id: regla.id, aplica })),
    };
    const registro = {
      pantalla,
      datosPrevios: { ...sesion.datos },
      entrada: { ...entrada },
      destino,
      regla: elegida.id,
      estado: pendiente ? 'pendiente' : 'resuelto',
      fecha: evaluacion,
    };
    // En resultados sin transición la captura queda disponible en el episodio.
    const estadoSesion = {
      ...sesion,
      datos: siguientesDatos,
      historial: [...sesion.historial, registro],
      pantallaActual: cierre ? null : (destino ?? pantalla),
    };
    if (cierre) {
      estadoSesion.fechaCierre = evaluacion;
      estadoSesion.desenlace = datos.desenlace;
    }
    return {
      ...base,
      estado: registro.estado,
      siguientePantalla: destino,
      alertas: acciones
        .filter((accion) => accion.tipo === 'alerta')
        .map((accion) => ({
          ...accion,
          mensaje: accion.mensaje.replace(/\{([a-z_]+)\}/g, (_, campo) =>
            String(valores[campo] ?? ''),
          ),
        })),
      conductas: acciones.filter((accion) => accion.tipo === 'conducta'),
      resultados,
      reglasDisparadas: [elegida.id],
      husCubiertas: elegida.hu,
      explicacion,
      estadoSesion,
    };
  }

  function camposActivos(pantalla, datos) {
    const ficha = configuracion.pantallas[pantalla];
    const variante = (ficha.variantes ?? []).find(
      (accion) => evaluarCondicion(accion.si, datos) === true,
    );
    return variante?.campos ?? ficha.campos;
  }

  function editarPaso(sesion, indice) {
    if (!Number.isInteger(indice) || !sesion.historial[indice])
      throw new Error('Paso inexistente.');
    const { pantalla, datosPrevios, entrada } = sesion.historial[indice];
    const restaurada = crearEstado(pantalla, datosPrevios);
    restaurada.historial = sesion.historial.slice(0, indice);
    return { sesion: restaurada, borrador: { ...entrada } };
  }

  // Una capacidad sin validación publicada se trata como pendiente: nunca dispara conducta.
  function estadoValidacion(clave) {
    return configuracion.validaciones?.[clave]?.estado === 'aprobada' ? 'aprobada' : 'pendiente';
  }

  return {
    crearEstado,
    evaluar,
    editarPaso,
    camposActivos,
    configuracion,
    evaluarCondicion,
    estadoValidacion,
  };
}

const AHORA_CASOS = '2026-11-01T18:00:00Z';

/**
 * Ejecuta los casos declarados en el paquete: cada regla debe tener su caso y dispararse con él.
 * Lo usa la publicación antes de aprobar una versión. No lanza errores: devuelve los fallos.
 */
function ejecutarCasos(configuracion, opciones = {}) {
  const fallos = [];
  let motor;
  try {
    motor = crearMotor(configuracion);
  } catch (error) {
    return { total: 0, fallos: [{ regla: null, motivo: error.message }] };
  }
  const reglas = new Map(configuracion.reglas.map((regla) => [regla.id, regla]));
  const casos = Array.isArray(configuracion.casos) ? configuracion.casos : [];
  for (const id of reglas.keys()) {
    if (!casos.some((caso) => caso.regla === id))
      fallos.push({ regla: id, motivo: 'La regla no tiene caso de prueba.' });
  }
  for (const regla of configuracion.reglas) {
    for (const accion of regla.acciones ?? []) {
      if (!TIPOS_ACCION.includes(accion.tipo))
        fallos.push({ regla: regla.id, motivo: 'Acción desconocida: ' + accion.tipo });
      if (accion.destino && !configuracion.pantallas[accion.destino]) {
        fallos.push({ regla: regla.id, motivo: 'Destino desconocido: ' + accion.destino });
      }
    }
  }
  for (const { regla, pantalla, datos } of casos) {
    const definicion = reglas.get(regla);
    if (!definicion) {
      fallos.push({ regla, motivo: 'El caso apunta a una regla inexistente.' });
      continue;
    }
    try {
      const decision = motor.evaluar(
        motor.crearEstado(pantalla, datos),
        pantalla,
        {},
        { ahora: opciones.ahora ?? AHORA_CASOS },
      );
      const pendiente = definicion.acciones.some((accion) => accion.tipo === 'pendiente');
      if (decision.reglasDisparadas[0] !== regla || decision.reglasDisparadas.length !== 1) {
        fallos.push({
          regla,
          motivo: 'Se disparó ' + (decision.reglasDisparadas.join(', ') || 'ninguna regla') + '.',
        });
      } else if (decision.estado !== (pendiente ? 'pendiente' : 'resuelto')) {
        fallos.push({ regla, motivo: 'Estado inesperado: ' + decision.estado + '.' });
      }
    } catch (error) {
      fallos.push({ regla, motivo: error.message });
    }
  }
  return { total: casos.length, fallos };
}

// Sin paquete por defecto: la app solo evalúa paquetes descargados de la BD y verificados.
module.exports = { crearMotor, ejecutarCasos, VERSION_EVALUADOR };
