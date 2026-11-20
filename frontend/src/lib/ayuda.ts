/**
 * Textos del modo ayuda: el recorrido de cada sección, en el orden en que se
 * usa. Cada paso apunta a un elemento por `ancla` (atributo `data-ayuda`),
 * `selector` o `texto` (lo que dice el botón o el título). Ver `@/design/Recorrido`.
 */
import type { ModuloId } from "@/layout/Sidebar";

export interface PasoAyuda {
  titulo: string;
  explicacion: string;
  ancla?: string;
  selector?: string;
  texto?: string;
  /** `data-ayuda` de algo a lo que se le hace clic antes (p. ej. una pestaña). */
  abrir?: string;
  /** Un consejo práctico, en un recuadro aparte. */
  consejo?: string;
  /** Se agrega si el elemento no está en pantalla. */
  siNoEsta?: string;
}

export const PASOS_AYUDA: Record<ModuloId, PasoAyuda[]> = {
  planificacion: [
    {
      titulo: "El menú",
      ancla: "menu",
      explicacion:
        "Desde aquí se cambia de sección: Resumen, Planificación, Riego automatizado, Fertilización y Estación climática. Arriba se elige el campo. El modo ayuda se apaga en el mismo botón con que se encendió.",
    },
    {
      titulo: "Planificación del riego",
      texto: "Planificación",
      explicacion:
        "Aquí se decide cuántas horas riega cada bloque cada día. Cada fila es un bloque y cada columna un día; el número de la celda son horas de riego. Lo que se escribe se guarda solo.",
    },
    {
      titulo: "Elegir la semana",
      texto: "hoy",
      explicacion:
        "Con las flechas se pasa a la semana anterior o siguiente, «hoy» vuelve a la semana actual y el calendario salta a una fecha. «Semanas» define cuántas se ven a la vez.",
    },
    {
      titulo: "Planificar automático",
      texto: "Planificar automático",
      explicacion:
        "Reparte los riegos solo, según la demanda de agua del mes (ETo) y el % de reposición de cada zona. Respeta lo que ya se escribió a mano. Después se puede corregir cualquier celda.",
      consejo: "Planifica primero la semana: la programación diaria y la fertilización salen de estos riegos.",
    },
    {
      titulo: "Reposición",
      texto: "Reposición",
      explicacion:
        "Muestra si cada bloque recibe el agua que pierde: verde está en la meta, rojo queda corto y azul se pasa. Sirve para ajustar las horas antes de que el bloque se atrase.",
    },
    {
      titulo: "Programación diaria",
      selector: '[title="Programación diaria de este día"]',
      explicacion:
        "Al hacer clic en el encabezado de un día se abre la programación diaria: a qué hora riega cada bloque, en turnos de una hora, sin pasarse del caudal del sistema. Las horas se pueden cambiar y se descarga en Excel o PDF.",
    },
    {
      titulo: "Detalle de un bloque",
      selector: ".grilla-plan tr.fila-bloque",
      explicacion: "Al hacer clic en el código de un bloque se abre su detalle: cuándo le toca el riego largo, su patrón de horas y notas.",
    },
    {
      titulo: "Filtrar bloques",
      texto: "Todos los bloques",
      explicacion: "Muestra solo un sector o una orientación (Oriente / Poniente), para trabajar con menos filas.",
    },
    {
      titulo: "ETo histórico y capacidad de turnos",
      texto: "ETo histórico",
      explicacion:
        "«ETo histórico» son los valores de demanda de agua por mes que usa el automático; se pueden corregir. «Capacidad de turnos» son las horas de personal por sector y día: el automático no planifica más de lo que se puede atender.",
    },
  ],

  riego: [
    {
      titulo: "Riego automatizado",
      texto: "Riego automatizado",
      explicacion: "Compara lo que se planificó con lo que de verdad se regó, según el controlador de riego (ICC).",
    },
    {
      titulo: "Cargar el informe del ICC",
      texto: "Cargar informes del ICC",
      explicacion:
        "Se sube el archivo .xls tal como lo exporta el ICC. La app lee cada riego real (horas y caudal) y lo pone en su día. Si se subió un archivo equivocado, «deshacer» deja todo como estaba.",
      consejo: "Subir dos veces el mismo período no duplica nada: los eventos repetidos se reconocen solos.",
    },
    {
      titulo: "Precisión del riego",
      texto: "Precisión del riego",
      explicacion: "Resume la semana: qué parte de lo planificado se regó. Dentro de ±6 % se considera bien.",
      siNoEsta: "Aparece cuando hay riego planificado o registrado esa semana.",
    },
    {
      titulo: "Plan vs. regado por bloque",
      texto: "Plan vs. regado por bloque",
      explicacion:
        "Por bloque y día: horas planificadas contra horas regadas. Los botones de colores filtran los que quedaron bajo, sobre o sin regar; «peor primero» ordena por los más atrasados.",
      siNoEsta: "Aparece cuando hay riego planificado o registrado esa semana.",
    },
    {
      titulo: "Control heladas",
      texto: "Control heladas",
      explicacion: "Las activaciones automáticas por helada. No cuentan como riego del bloque ni entran a la planificación.",
      siNoEsta: "Aparece cuando hay un informe del ICC cargado.",
    },
    {
      titulo: "Totales del mes",
      texto: "Totales del mes",
      explicacion: "Horas regadas y días con riego de cada bloque en el mes elegido.",
      siNoEsta: "Aparece cuando hay riego registrado en el mes.",
    },
  ],

  fertilizacion: [
    {
      titulo: "Fertilización",
      texto: "Fertilización",
      explicacion:
        "El fertilizante entra por el riego. La app calcula cuánto le toca a cada bloque según el programa de la asesoría y arma la orden del día. Un riego puede ir sin fertilizante, pero nunca se fertiliza sin riego.",
    },
    {
      titulo: "Elegir el día",
      ancla: "fert-fecha",
      explicacion:
        "Solo aparecen los bloques con riego planificado ese día, ordenados por la hora de su turno. Si no hay riegos, primero hay que planificarlos en Planificación.",
      consejo: "Con las flechas se pasa al día anterior o siguiente; el calendario salta a cualquier fecha.",
    },
    {
      titulo: "Quién aplica",
      ancla: "fert-aplicador",
      explicacion: "Se elige la persona que aplica hoy; queda registrada al marcar «aplicado». La lista de nombres se edita en «ajustes».",
    },
    {
      titulo: "La orden del día",
      ancla: "fert-orden",
      explicacion:
        "Cada fila es un producto para un bloque, con la dosis en sacos, kilos o litros. La app reparte el mes entre los riegos que le quedan al bloque, así que normalmente propone uno o dos productos por riego. «Mes» muestra lo que lleva el bloque contra el total del mes. Con − y + se ajusta la dosis.",
    },
    {
      titulo: "Agregar a la orden",
      ancla: "fert-agregar-todo",
      explicacion: "Pasa todas las dosis propuestas a la orden de una vez. También se pueden agregar una por una con «agregar» en cada fila.",
      consejo: "Revisa las dosis con − y + antes de descargar: lo que se agrega es lo que sale en la orden.",
      siNoEsta: "Este botón aparece cuando hay dosis propuestas sin agregar.",
    },
    {
      titulo: "Marcar lo aplicado",
      ancla: "fert-orden",
      explicacion:
        "Cuando se aplica, se presiona «aplicado». Si se aplicó otra cantidad, se corrige en la casilla; el aplicador se puede cambiar en su columna. La × quita una fila de la orden. En rojo, «sin riego ICC»: el controlador no registró riego ese día.",
    },
    {
      titulo: "Descargar la orden",
      ancla: "fert-descargar",
      explicacion: "Descarga la orden en Excel, igual a la hoja DOSIS de la caseta. Una franja oscura separa cada turno de hora.",
      consejo: "Solo salen las filas que están en la orden; las propuestas sin agregar no se descargan.",
    },
    {
      titulo: "Avance del mes",
      abrir: "fert-tab-mes",
      ancla: "fert-mes",
      explicacion: "Aplicado / programado por bloque y producto. Verde: cumplido; café: falta; azul: se pasó. La última fila es el total del mes.",
    },
    {
      titulo: "Programa de la asesoría",
      abrir: "fert-tab-programa",
      ancla: "fert-dosis",
      explicacion: "Dosis por hectárea de cada producto y mes, para el sector adulto y el clonal. Se corrige escribiendo directo en la celda.",
    },
    {
      titulo: "Pedido del mes",
      ancla: "fert-pedido",
      explicacion: "Lo que hay que tener en bodega cada mes: dosis × hectáreas reales de cada bloque.",
    },
    {
      titulo: "Libro de fertilización",
      abrir: "fert-tab-ajustes",
      ancla: "fert-libro",
      explicacion:
        "Se sube el libro en Excel y la app toma el programa, los productos, los aplicadores, las cuentas y lo ya aplicado. Si se vuelve a subir, reemplaza solo lo que vino del libro: lo anotado en la app no se toca. Lo puede hacer el administrador.",
    },
    {
      titulo: "Productos",
      ancla: "fert-productos",
      explicacion:
        "Nombre, en qué unidad viene la dosis y en cuál se aplica, densidad (para pasar de kilos a litros), tamaño del saco, en cuántos riegos se reparte, tope por riego (2 kg/ha por mm en el potasio) y si va en estanque aparte. Se agregan o eliminan aquí.",
    },
    {
      titulo: "Aplicadores",
      ancla: "fert-aplicadores",
      explicacion: "Las personas que aplican en la caseta; no necesitan cuenta en la app. Se agregan, se les cambia el nombre o se eliminan (lo ya registrado conserva su nombre).",
    },
    {
      titulo: "Cuentas contables",
      ancla: "fert-cuentas",
      explicacion: "El centro de costo de cada bloque, para que lo aplicado se cargue a la cuenta correcta.",
    },
    {
      titulo: "Lo que no calza",
      abrir: "fert-tab-nocalza",
      ancla: "fert-nocalza",
      explicacion:
        "Todo lo que no cuadra entre el libro, la app y el riego real: fertilizaciones en días sin riego, hectáreas o cuentas distintas, fechas mal escritas y meses que cerraron lejos de lo programado.",
    },
  ],

  resumen: [
    {
      titulo: "Resumen",
      texto: "Resumen",
      explicacion: "El informe de la semana en un vistazo: riego, control de heladas y clima.",
    },
    {
      titulo: "Cambiar de semana",
      selector: '[aria-label="Semana anterior"]',
      explicacion: "Con las flechas se ve el resumen de otra semana.",
    },
    {
      titulo: "Enviar y descargar",
      texto: "Enviar por correo",
      explicacion: "«Enviar por correo» manda este resumen a quien se elija; «Descargar PDF» lo guarda para imprimir o adjuntar.",
    },
    {
      titulo: "Reposición hídrica",
      texto: "Reposición hídrica",
      explicacion: "Si cada bloque recibió el agua que pedía la demanda en el último mes con riego. Bajo la meta conviene subir horas.",
      siNoEsta: "Aparece más abajo en la página.",
    },
  ],

  clima: [
    {
      titulo: "Estación climática",
      texto: "Estación climática",
      explicacion: "Datos de la estación: ETo (el agua que pierde el cultivo cada día) y lluvia. Son la base para calcular cuánto regar.",
    },
    {
      titulo: "ETo diaria",
      texto: "ETo diaria",
      explicacion: "La ETo de los últimos 60 días con registro.",
    },
    {
      titulo: "ETo histórica",
      texto: "ETo histórica mensual",
      explicacion: "El promedio de cada mes en los años anteriores: es lo que usa el planificador automático cuando todavía no hay datos del mes.",
    },
  ],

  usuarios: [
    {
      titulo: "Cuentas",
      texto: "Cuentas",
      explicacion: "Las personas con acceso a la app, su rol (qué pueden hacer) y los campos que ven.",
    },
    {
      titulo: "Nuevo usuario",
      texto: "nuevo usuario",
      explicacion: "Crea una cuenta. A la persona le llega un correo con un enlace para elegir su contraseña.",
    },
    {
      titulo: "Bitácora",
      texto: "bitácora",
      explicacion: "Quién hizo qué y cuándo: ingresos, planes guardados, informes cargados.",
    },
  ],
};
