/**
 * Texts of the personal data authorization consent (sample text pending the official one).
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { ConsentContent } from './terms-content';

const SAMPLE_DATA_AUTHORIZATION_TEXT_TO_REPLACE_WITH_FVL_OFFICIAL = `1. Responsable del tratamiento

La Fundación Valle del Lili (en adelante, "la Fundación"), institución prestadora de servicios de salud con domicilio en Santiago de Cali, Colombia, es la responsable del tratamiento de los datos personales que usted registra en las aplicaciones de Hemorragia Posparto (HPP), Atención Prenatal (AP) y Control Prenatal (CPN), en adelante "la Aplicación".

Esta autorización se otorga en los términos de la Ley 1581 de 2012, del Decreto 1377 de 2013 (compilado en el Decreto 1074 de 2015) y de la Política de Tratamiento de Datos Personales de la Fundación.

2. Datos que se recolectan

Al registrarse y usar la Aplicación, la Fundación recolecta:
- Su correo electrónico, que identifica su cuenta y al que se envían los códigos de verificación.
- Su rol en el equipo de salud.
- Su ubicación de trabajo: departamento y municipio.
- Los datos técnicos necesarios para operar la Aplicación de forma segura, como el identificador de la instalación y los registros de acceso.
- La información clínica de las gestantes y puérperas que usted registre en el ejercicio de su labor asistencial.

3. Finalidades del tratamiento

Sus datos serán tratados para:
- Gestionar su acceso a la Aplicación: crear y administrar su cuenta, verificar su identidad por correo y mantener su sesión.
- Apoyar la atención y el seguimiento en salud de las gestantes y puérperas, de acuerdo con su rol y su ubicación.
- Enviarle comunicaciones de seguridad, como códigos de verificación, avisos de acceso y cambios en su cuenta.
- Elaborar estadísticas e indicadores de calidad de la atención, preferiblemente con datos anonimizados.
- Cumplir las obligaciones legales y atender los requerimientos de las autoridades competentes.

4. Tratamiento de datos sensibles de salud

La información relativa a la salud es un dato sensible según la ley. Usted no está obligado a autorizar el tratamiento de datos sensibles. Sin embargo, sin esta autorización la Fundación no puede prestar las funciones de atención y seguimiento de la Aplicación.

Los datos sensibles se tratan con medidas reforzadas de seguridad y confidencialidad, se usan solo para las finalidades descritas y solo acceden a ellos las personas autorizadas. Cuando usted registre información de pacientes, declara que cuenta con la autorización de cada titular o que actúa bajo una de las excepciones previstas en la ley para la prestación de servicios de salud.

5. Derechos del titular

Como titular de los datos, usted tiene derecho a:
- Conocer los datos personales que la Fundación tiene sobre usted y el uso que les ha dado.
- Actualizar y rectificar sus datos cuando sean inexactos, incompletos o induzcan a error.
- Solicitar la supresión de sus datos cuando no exista un deber legal o contractual de conservarlos.
- Revocar esta autorización en cualquier momento, salvo cuando el tratamiento sea obligatorio por ley.
- Solicitar prueba de la autorización otorgada.
- Presentar quejas ante la Superintendencia de Industria y Comercio por infracciones a la ley.
- Acceder en forma gratuita a sus datos personales.

6. Canales de contacto

Para ejercer sus derechos, presentar consultas o reclamos, o revocar esta autorización, puede comunicarse con la Fundación a través de los canales de atención de protección de datos personales publicados en su sitio web oficial. Las consultas se atenderán en un plazo máximo de diez días hábiles y los reclamos en un plazo máximo de quince días hábiles, conforme a la Ley 1581 de 2012.

7. Transferencia y transmisión a terceros

La Fundación podrá transmitir sus datos a proveedores que le prestan servicios tecnológicos, como alojamiento, envío de correos y soporte de la Aplicación, que actuarán como encargados del tratamiento bajo contratos que les obligan a proteger la información y a usarla solo para las finalidades autorizadas.

La Fundación no venderá ni cederá sus datos. Solo los compartirá con autoridades sanitarias o judiciales cuando la ley lo exija. Si para alguna finalidad fuera necesario transferirlos fuera de Colombia, se hará hacia países con niveles adecuados de protección o con las garantías que exige la ley.

8. Vigencia

Esta autorización estará vigente mientras exista la relación que justifica el tratamiento y durante el tiempo adicional que exijan las normas sobre historia clínica, conservación de archivos y obligaciones legales. Una vez cumplidas las finalidades, los datos se suprimirán o se anonimizarán.

9. Declaración

Al marcar la casilla de autorización, usted declara que ha leído esta autorización, que entiende las finalidades del tratamiento y el carácter facultativo de autorizar el tratamiento de datos sensibles, y que otorga su autorización previa, expresa e informada a la Fundación Valle del Lili.`;

export const DATA_AUTHORIZATION_CONTENT: ConsentContent = {
  title: 'Autorización de tratamiento de datos personales',
  text: SAMPLE_DATA_AUTHORIZATION_TEXT_TO_REPLACE_WITH_FVL_OFFICIAL,
  checkboxLabel: 'He leído y autorizo el tratamiento de mis datos personales',
  linkLabel: 'Ver autorización',
};
