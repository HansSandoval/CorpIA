const fs = require("fs");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType,
  HeadingLevel, AlignmentType, BorderStyle, LevelFormat, Footer, PageNumber, TableOfContents, PageBreak,
} = require("docx");

const VERDE = "4C7A3D", VERDE_SUAVE = "E3EEDD", GRIS = "D7DED0", TINTA = "132A21";
const ANCHO = 9360;
const borde = { style: BorderStyle.SINGLE, size: 4, color: GRIS };
const bordes = { top: borde, bottom: borde, left: borde, right: borde };

const t = (text, o = {}) => new TextRun({ text, font: "Arial", size: o.size ?? 19, bold: o.bold, color: o.color, italics: o.italics });
const p = (text, o = {}) => new Paragraph({ spacing: { after: o.after ?? 100 }, alignment: o.align, children: Array.isArray(text) ? text : [t(text, o)] });
const h1 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(text)] });
const h2 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(text)] });
const bullet = (text, nivel = 0) => new Paragraph({ numbering: { reference: "vinetas", level: nivel }, spacing: { after: 60 }, children: Array.isArray(text) ? text : [t(text)] });

function celda(contenido, ancho, o = {}) {
  const parrafos = (Array.isArray(contenido) ? contenido : [contenido]).map((c) =>
    typeof c === "string"
      ? new Paragraph({ spacing: { after: 40 }, alignment: o.align, children: [t(c, { bold: o.bold, color: o.color, size: o.size ?? 17 })] })
      : c,
  );
  return new TableCell({
    width: { size: ancho, type: WidthType.DXA },
    borders: bordes,
    shading: o.fill ? { fill: o.fill, type: ShadingType.CLEAR, color: "auto" } : undefined,
    margins: { top: 60, bottom: 60, left: 90, right: 90 },
    children: parrafos,
  });
}

function tabla(anchos, encabezado, filas, o = {}) {
  const head = new TableRow({
    tableHeader: true,
    children: encabezado.map((h, i) => celda(h, anchos[i], { bold: true, color: "FFFFFF", fill: VERDE })),
  });
  const body = filas.map((f, fi) =>
    new TableRow({
      cantSplit: true,
      children: f.map((c, i) => celda(c, anchos[i], { fill: o.cebra && fi % 2 ? "F5F8F2" : undefined, align: o.centrar?.includes(i) ? AlignmentType.CENTER : undefined, bold: o.negrita?.includes(i) })),
    }),
  );
  return new Table({ width: { size: ANCHO, type: WidthType.DXA }, columnWidths: anchos, rows: [head, ...body] });
}

// Especificación detallada (formato del documento base)
function spec(e) {
  const A = [1900, ANCHO - 1900];
  const fila = (k, v) => new TableRow({ cantSplit: true, children: [celda(k, A[0], { bold: true, fill: VERDE_SUAVE }), celda(v, A[1])] });
  const cab = new TableRow({
    children: [
      celda(`${e.codigo} · ${e.nombre}`, A[0] + A[1], { bold: true, color: "FFFFFF", fill: VERDE }),
    ],
  });
  cab.options = cab.options; // noop
  return [
    new Table({
      width: { size: ANCHO, type: WidthType.DXA },
      columnWidths: A,
      rows: [
        new TableRow({ children: [new TableCell({ columnSpan: 2, width: { size: ANCHO, type: WidthType.DXA }, borders: bordes, shading: { fill: VERDE, type: ShadingType.CLEAR, color: "auto" }, margins: { top: 60, bottom: 60, left: 90, right: 90 }, children: [new Paragraph({ children: [t(`${e.codigo} · ${e.nombre}`, { bold: true, color: "FFFFFF", size: 19 })] })] })] }),
        fila("Grado de necesidad", e.prioridad),
        fila("Actores", e.actores),
        fila("Descripción", e.descripcion),
        fila("Entrada", e.entrada),
        fila("Salida", e.salida),
        fila("Restricciones", e.restricciones),
        fila("Proceso", e.proceso),
        fila("Efecto colateral", e.efecto),
      ],
    }),
    p("", { after: 200 }),
  ];
}
const lista = (items) => items.map((x, i) => new Paragraph({ spacing: { after: 30 }, children: [t(`${i + 1}. ${x}`, { size: 17 })] }));
const vin = (items) => items.map((x) => new Paragraph({ spacing: { after: 30 }, children: [t(`– ${x}`, { size: 17 })] }));

// ---------------------------------------------------------------- contenido
const RF = [
  ["Acceso y seguridad", [
    ["RF01", "Inicio de sesión", "El usuario ingresa con correo y contraseña. Si son válidos, el sistema abre una sesión de 8 horas (cookie httpOnly) y lo lleva a Planificación. Si no, muestra un mensaje único que no revela si el correo existe.", "Alta", 12, "Implementado"],
    ["RF02", "Cierre de sesión", "Desde el menú de la cuenta, el usuario cierra su sesión; la cookie se elimina y queda registro en la bitácora.", "Baja", 2, "Implementado"],
    ["RF03", "Cambio obligatorio de la contraseña inicial", "Todo usuario creado o restablecido por el administrador entra con la contraseña inicial Corpia123 y no puede usar ninguna función hasta definir una propia que cumpla la política de contraseñas.", "Alta", 8, "Implementado"],
    ["RF04", "Cambio voluntario de contraseña", "Desde el menú de la cuenta, el usuario cambia su contraseña indicando la actual. Al hacerlo se cierran sus demás sesiones abiertas.", "Media", 4, "Implementado"],
    ["RF05", "Recuperación de contraseña por correo", "Desde el login («¿Olvidaste tu contraseña?») el usuario pide un enlace que llega a su correo. El enlace sirve una sola vez y vence a los 30 minutos. La respuesta en pantalla es idéntica exista o no el correo.", "Alta", 12, "Implementado"],
    ["RF06", "Bloqueo por intentos fallidos", "Tras 5 intentos fallidos consecutivos la cuenta queda bloqueada 15 minutos (aunque luego se ingrese la contraseña correcta). El administrador puede desbloquearla restableciendo la contraseña.", "Alta", 4, "Implementado"],
    ["RF07", "Revocación inmediata de sesiones", "Al cambiar la contraseña, el rol, los campos asignados o al desactivar un usuario, todas sus sesiones abiertas dejan de ser válidas en la siguiente acción.", "Alta", 4, "Implementado"],
    ["RF08", "Control de acceso por rol", "El sistema aplica cuatro roles (Administrador, General, Administrador de campo, Auditor) según la matriz de permisos de la sección 3. La regla se aplica en el servidor en cada solicitud; la interfaz además oculta o bloquea lo que el rol no puede hacer.", "Alta", 12, "Implementado"],
  ]],
  ["Administración de usuarios (solo Administrador)", [
    ["RF09", "Creación de usuario", "El administrador crea un usuario indicando nombre y apellido, correo, rol y, si es Administrador de campo, los campos que podrá editar. La contraseña inicial es Corpia123 y el sistema envía un correo de bienvenida con las credenciales.", "Alta", 8, "Implementado"],
    ["RF10", "Listado de usuarios", "Tabla con nombre, correo, rol, campos que edita, estado (activo, desactivado, bloqueado, con clave inicial) y último acceso, con búsqueda por nombre, correo o rol.", "Media", 4, "Implementado"],
    ["RF11", "Modificación de usuario", "El administrador modifica nombre, correo, rol y campos asignados. No puede cambiar su propio rol.", "Alta", 6, "Implementado"],
    ["RF12", "Restablecer contraseña de un usuario", "El administrador vuelve la contraseña del usuario a Corpia123, lo obliga a cambiarla, lo desbloquea, cierra sus sesiones y le envía un correo.", "Alta", 3, "Implementado"],
    ["RF13", "Desactivar y reactivar usuario", "Baja lógica: el usuario desactivado no puede entrar, pero su historial se conserva. El sistema impide quedar sin ningún administrador activo y que el administrador se desactive a sí mismo.", "Alta", 3, "Implementado"],
    ["RF14", "Bitácora de auditoría", "Registro de inicios de sesión, intentos fallidos, bloqueos, cambios y recuperaciones de contraseña, gestión de usuarios y toda escritura sobre datos de un campo (quién, qué, campo, fecha, IP). El administrador consulta los últimos 200 eventos.", "Alta", 8, "Implementado"],
  ]],
  ["Campos y bloques", [
    ["RF15", "Selección de campo", "Selector del campo activo en la barra lateral. Todos los roles ven todos los campos; la edición depende del rol.", "Alta", 3, "Implementado"],
    ["RF16", "Ficha de bloques", "Por bloque: código (ej. 6001P), sector (600, 625, 650, 675, 700, 725, 750), orientación O/P (zona Oriente/Poniente), especie, variedad, año de plantación, superficie (ha), precipitación del sistema (mm/h), horas normales de riego, mm por riego (= precipitación × horas normales) y caudal del bloque abierto (L/s).", "Alta", 6, "Implementado"],
    ["RF17", "Plantillas de riego por zona", "Por zona (Oriente, Poniente) y mes: estado fenológico, % de reposición, mm de riego base, riegos largos del mes y observaciones, que se muestran como ayuda contextual editable en Planificación.", "Media", 6, "Implementado"],
  ]],
  ["Planificación semanal", [
    ["RF18", "Grilla de planificación", "Planilla continua hacia el lado de 1 a 4 semanas (filas = bloques agrupados por sector, columnas = días), con horas de riego por celda. Navegación semana anterior/siguiente, «hoy» e ir a una fecha.", "Alta", 24, "Implementado"],
    ["RF19", "Clima de la semana", "Por semana: ETo teórico diario (promedio histórico del mes ÷ días del mes), ETo real medido («–» si no hay dato) y lluvia (mm), editables. Los cálculos usan el ETo real cuando existe y el teórico en caso contrario.", "Alta", 8, "Implementado"],
    ["RF20", "Reposición semanal por bloque", "mm riego = Σ horas × precipitación del sistema; mm recuperados = mm riego + lluvia de la semana; demanda = promedio ETo 7 días × 7; reposición % = mm recuperados ÷ demanda × 100. Semáforo: < 88 % rojo, 88–118 % verde, > 118 % azul.", "Alta", 8, "Implementado"],
    ["RF21", "Edición manual de horas", "Celdas numéricas ≥ 0 (acepta coma o punto), marcadas como manuales; navegación con flechas tipo Excel también entre semanas; guardado automático ~0,5 s después de editar; deshacer con Ctrl+Z (40 pasos por semana).", "Alta", 12, "Implementado"],
    ["RF22", "Anotaciones por celda", "Doble clic en una celda: color (rojo, amarillo, azul, verde) y nota de texto.", "Media", 4, "Implementado"],
    ["RF23", "Filtros de la grilla", "Todos los bloques, por sector, con riego largo en la semana, bajo meta o sobre meta de reposición.", "Media", 3, "Implementado"],
    ["RF24", "Operaciones por semana", "Vaciar semana, copiar la semana anterior, repetir la semana hacia adelante N semanas y exportar a CSV (neutralizando celdas que Excel interpretaría como fórmulas).", "Media", 8, "Implementado"],
    ["RF25", "Capacidad de turnos", "Horas disponibles de personal por sector y día (8 h por defecto, editable entre 8 y 24) comparadas con las horas a regar del sector; se destacan en rojo los días que exceden la capacidad.", "Media", 6, "Implementado"],
    ["RF26", "ETo histórico editable", "Tabla de ETo mensual por año; el usuario corrige valores y elige qué años entran al promedio (por defecto, años completos desde 2023). El promedio alimenta el ETo teórico, el plan automático y la meta de reposición.", "Media", 6, "Implementado"],
  ]],
  ["Plan automático", [
    ["RF27", "Modo histórico (por demanda)", "Por bloque acumula ETo diaria × % de reposición de su zona y mes; cada vez que el acumulado supera los mm por riego del bloque, asigna un riego de horas normales ese día.", "Alta", 16, "Implementado"],
    ["RF28", "Modo frecuencia", "Asigna un riego de horas normales cada N días contados desde el último riego real del bloque.", "Media", 6, "Implementado"],
    ["RF29", "Alcance y conflictos", "Se puede acotar a un rango de fechas y a bloques o sectores. Conserva el riego real ya registrado; si propone cambiar una celda manual, pregunta si reemplazar o conservar. Permite vaciar el rango.", "Alta", 8, "Implementado"],
    ["RF30", "Evitar fin de semana", "Los riegos que caen en sábado o domingo se reubican en el día hábil libre más cercano (viernes, jueves, … lunes); solo quedan en fin de semana si no hay día hábil disponible.", "Media", 4, "Implementado"],
  ]],
  ["Riego largo", [
    ["RF31", "Control de riego largo", "Por bloque: fecha y horas del último riego largo real, frecuencia (15 días por defecto, 1–365) y próximo riego largo (= último + frecuencia, o fecha fijada a mano). Se marca en la grilla y el plan automático lo asigna con las horas registradas o 2 × horas normales.", "Alta", 8, "Implementado"],
  ]],
  ["Programa diario", [
    ["RF32", "Programa diario por turnos", "Para cada día: 24 turnos fijos de una hora (17:30 a 16:30 del día siguiente) × 7 sectores; a lo más un bloque por sector en cada turno. La ventana 08:30–16:30 (personal en planta) se destaca.", "Alta", 16, "Implementado"],
    ["RF33", "Programa diario automático", "A partir de los bloques planificados ese día, llena primero 08:30–16:30, luego la tarde hasta 19:30 y al final la noche, manteniendo el caudal simultáneo de cada turno lo más cerca posible de 68–82 L/s sin superarlo. Informa avisos (bloques que no cupieron, caudal fuera de meta).", "Alta", 12, "Implementado"],
    ["RF34", "Edición del programa diario", "Arrastrar un bloque entre turnos del mismo sector, asignar desde lista, quitar y mover a otro día (mismo turno), actualizando la planificación semanal en ambos días.", "Alta", 8, "Implementado"],
    ["RF35", "Instructivo y exportación", "Nota instructiva editable sobre la tabla (texto por defecto para el operador) y exportación a PDF y Excel con el logo de la empresa, lista para imprimir.", "Media", 6, "Implementado"],
  ]],
  ["Riego automatizado y cumplimiento", [
    ["RF36", "Registro de riego real", "Matriz bloque × día del mes con las horas efectivamente regadas y totales mensuales por bloque: días regados, horas, mm aplicados, m³ teóricos y m³ del caudalímetro.", "Alta", 8, "Implementado"],
    ["RF37", "Cumplimiento del plan", "Compara, por bloque y día, las horas planificadas con las regadas usando un margen de ±6 %: al día (dentro del margen), bajo plan, sobre plan, sin regar (había plan y no hay registro) y sin plan. Resumen semanal de bloques por estado.", "Alta", 12, "Implementado"],
    ["RF38", "Carga manual del riego real", "Pantalla para registrar o corregir horas regadas por bloque y día (fuente «manual») mientras no haya integración automática.", "Alta", 8, "Pendiente"],
    ["RF39", "Importación del informe .xls de ICC PRO", "Subir el informe de eventos del controlador; el sistema empareja aperturas y cierres por bloque (incluye continuaciones entre días y re-anuncios) y carga las horas reales del día.", "Alta", 40, "Pendiente"],
    ["RF40", "Sincronización con la API de ICC PRO", "Acumulado diario por válvula (litros y segundos) vía API REST con OAuth2. Requiere credenciales del campo cifradas, mapeo bloque↔válvula y resolver la conectividad con el servidor on-premise del fundo.", "Alta", 24, "Parcial (cliente listo)"],
  ]],
  ["Clima y resumen", [
    ["RF41", "Estación climática", "ETo diaria y precipitación del período; ETo histórica mensual por año con su promedio, en tablas y gráficos.", "Media", 6, "Implementado"],
    ["RF42", "Integración WiseConn / DropControl", "Lectura automática diaria de ETo y lluvia de la estación del campo para completar el ETo real de la planificación.", "Media", 16, "Pendiente"],
    ["RF43", "Resumen del campo", "Indicadores del mes: reposición promedio, bloques regados / total, demanda (mm), días desde el último riego largo y m³ del mes; reposición por bloque contra su meta y acumulado de la temporada.", "Media", 8, "Implementado"],
  ]],
];

const RNF = [
  ["RNF01", "Tecnología", "Frontend React + TypeScript (Vite); backend NestJS + TypeScript; base de datos PostgreSQL 16 o superior con Prisma; esquema versionado con migraciones (nunca cambios manuales en producción).", "Alta"],
  ["RNF02", "Rendimiento", "Con 50 usuarios simultáneos: percentil 95 de lecturas ≤ 500 ms y de guardados ≤ 1 s; una ráfaga de 50 inicios de sesión simultáneos se atiende en ≤ 5 s en total.", "Alta"],
  ["RNF03", "Capacidad y escalabilidad", "Soportar 300 usuarios al día con picos de 50 en paralelo sin errores. La API es sin estado (la sesión viaja firmada), por lo que puede ejecutarse en varias instancias detrás de un balanceador.", "Alta"],
  ["RNF04", "Contraseñas", "Almacenadas solo como hash bcrypt (costo 12). Política: mínimo 8 caracteres, al menos una mayúscula, una minúscula y un número, distinta de la contraseña inicial y sin contener el correo. Nunca aparecen en claro en la base, logs ni respuestas.", "Alta"],
  ["RNF05", "Sesión", "Token firmado en cookie httpOnly, SameSite=Strict y Secure en HTTPS, con duración de 8 horas; revocable al cambiar clave, rol, campos o al desactivar al usuario.", "Alta"],
  ["RNF06", "Protección de la API", "Header de aplicación obligatorio en escrituras (anti-CSRF); límite de solicitudes por IP (login 10/min, recuperación 5 cada 15 min, global configurable); cabeceras de seguridad HTTP; CORS restringido al dominio de la app; validación estricta de entradas que rechaza campos no declarados.", "Alta"],
  ["RNF07", "Cifrado en tránsito", "En producción todo el tráfico va por HTTPS (TLS 1.2 o superior) terminado en el proxy; credenciales de integraciones cifradas en la base.", "Alta"],
  ["RNF08", "Integridad de datos", "Claves foráneas, restricciones únicas y validaciones CHECK en la base. El historial de riego (registro y eventos) no puede borrarse en cascada al eliminar un bloque. Los usuarios se dan de baja de forma lógica.", "Alta"],
  ["RNF09", "Auditoría y trazabilidad", "Bitácora inmutable (solo inserción) con usuario, acción, campo, IP y fecha-hora; retención mínima de 2 años.", "Alta"],
  ["RNF10", "Respaldo y recuperación", "Respaldo diario automático de PostgreSQL con retención de 30 días y prueba de restauración trimestral. Pérdida máxima tolerada: 24 h de datos (RPO); tiempo máximo de restauración: 4 h (RTO).", "Alta"],
  ["RNF11", "Disponibilidad", "99,5 % mensual; actualizaciones fuera del horario operativo (07:00–20:00) y sin cortes mayores a 15 minutos.", "Media"],
  ["RNF12", "Manejo de errores", "Los errores se muestran al usuario en lenguaje claro, sin datos internos (SQL, rutas, secretos); cada error lleva un identificador para rastrearlo en el log del servidor.", "Media"],
  ["RNF13", "Zona horaria", "Todas las fechas de negocio («hoy», semanas, turnos) se calculan en America/Santiago, independiente de dónde corra el servidor.", "Alta"],
  ["RNF14", "Compatibilidad", "Chrome, Edge y Firefox en sus dos últimas versiones. Planificación y programa diario optimizados para pantallas de 1280 px o más; login y recuperación usables en celular.", "Media"],
  ["RNF15", "Usabilidad", "Interfaz en español; sin textos explicativos innecesarios; la grilla se opera con teclado como una planilla; números en tipografía tabular; el usuario sin permiso de edición ve la marca «solo lectura».", "Media"],
  ["RNF16", "Correo", "Envío por SMTP configurable (Gmail, Office 365 u otro) con TLS; remitente institucional. Sin SMTP configurado (solo desarrollo) el contenido se escribe en el log.", "Media"],
  ["RNF17", "Despliegue", "Contenedores Docker (base de datos, API y frontend con nginx); configuración y secretos por variables de entorno, nunca en el repositorio; la API no arranca en producción sin un secreto de sesión real.", "Alta"],
  ["RNF18", "Pruebas", "Pruebas automáticas de los motores de cálculo (reposición, plan automático, programa diario, cumplimiento) y de permisos por rol, ejecutadas antes de cada despliegue; prueba de carga antes de cada versión mayor.", "Media"],
  ["RNF19", "Modelo multi-campo", "Todo dato de riego pertenece a un campo; agregar un campo nuevo no requiere cambios de código. Índices por (campo, fecha) y (bloque, fecha) para que las consultas no se degraden con el historial.", "Alta"],
  ["RNF20", "Privacidad", "Datos personales (nombre, correo, IP) visibles solo para el administrador; tratamiento conforme a la Ley 19.628.", "Media"],
];

const MATRIZ = [
  ["Ver todos los campos (planificación, programa diario, riego, clima, resumen)", "Sí", "Sí", "Sí", "Sí"],
  ["Editar planificación, programa diario, riego largo, ETo y ayuda de cualquier campo", "Sí", "Sí", "No", "No"],
  ["Editar lo anterior en los campos asignados", "Sí", "Sí", "Sí", "No"],
  ["Generar propuestas automáticas (sin guardar)", "Sí", "Sí", "Sí", "Sí"],
  ["Exportar (CSV, PDF, Excel)", "Sí", "Sí", "Sí", "Sí"],
  ["Crear, editar, desactivar usuarios y restablecer contraseñas", "Sí", "No", "No", "No"],
  ["Consultar bitácora de auditoría", "Sí", "No", "No", "No"],
  ["Cambiar su propia contraseña", "Sí", "Sí", "Sí", "Sí"],
];

const SPECS = [
  { codigo: "RF01", nombre: "Inicio de sesión", prioridad: "Alta", actores: "Todos los usuarios",
    descripcion: "Autentica al usuario con correo y contraseña y abre una sesión de 8 horas.",
    entrada: "Correo y contraseña.",
    salida: "Sesión abierta y acceso a la aplicación (o a la pantalla de cambio obligatorio si tiene la clave inicial); o el mensaje «Correo o contraseña incorrectos, o cuenta bloqueada temporalmente».",
    restricciones: vin(["El correo se compara sin distinguir mayúsculas.", "Máximo 10 intentos por minuto desde una misma IP.", "5 fallos consecutivos bloquean la cuenta 15 minutos.", "Usuarios desactivados no pueden entrar.", "El tiempo de respuesta no debe permitir deducir si un correo existe."]),
    proceso: lista(["El usuario ingresa correo y contraseña.", "El sistema verifica el hash de la contraseña, que la cuenta esté activa y no bloqueada.", "Si falla, suma un intento (al quinto bloquea) y registra «login_fallido».", "Si es correcto, reinicia los intentos, registra el acceso y entrega la cookie de sesión."]),
    efecto: "Actualiza el último acceso del usuario y agrega eventos a la bitácora." },
  { codigo: "RF03", nombre: "Cambio obligatorio de la contraseña inicial", prioridad: "Alta", actores: "Usuario recién creado o con contraseña restablecida",
    descripcion: "Impide usar la aplicación con la contraseña inicial Corpia123 hasta que el usuario defina una propia.",
    entrada: "Contraseña actual, contraseña nueva y su repetición.",
    salida: "Contraseña actualizada y acceso a la aplicación; o la lista de requisitos no cumplidos.",
    restricciones: vin(["La nueva cumple la política (8+ caracteres, mayúscula, minúscula, número).", "No puede ser Corpia123 ni la contraseña actual ni contener el correo.", "Mientras no la cambie, el servidor rechaza cualquier otra acción (403)."]),
    proceso: lista(["Tras iniciar sesión con la clave inicial, el sistema muestra solo la pantalla de cambio.", "La interfaz marca en vivo qué requisitos se cumplen.", "El servidor valida la contraseña actual y la política.", "Guarda el nuevo hash, quita la marca de cambio obligatorio y emite una sesión nueva."]),
    efecto: "Invalida las sesiones anteriores del usuario; registra «password_cambiada»." },
  { codigo: "RF05", nombre: "Recuperación de contraseña por correo", prioridad: "Alta", actores: "Usuario que olvidó su contraseña",
    descripcion: "Permite definir una contraseña nueva mediante un enlace temporal enviado al correo registrado.",
    entrada: "Correo (solicitud); desde el enlace: contraseña nueva y su repetición.",
    salida: "Mensaje genérico de envío; luego «Contraseña actualizada. Ya puedes iniciar sesión».",
    restricciones: vin(["El enlace vence a los 30 minutos y sirve una sola vez; pedir uno nuevo anula los anteriores.", "Máximo 3 enlaces por usuario por hora y 5 solicitudes por IP cada 15 minutos.", "En la base solo se guarda el hash del token.", "La respuesta es la misma exista o no el correo."]),
    proceso: lista(["El usuario ingresa su correo en «¿Olvidaste tu contraseña?».", "Si la cuenta existe y está activa, el sistema genera un token aleatorio y envía el enlace.", "El usuario abre el enlace y define la contraseña nueva.", "El sistema valida token y política, guarda la contraseña y desbloquea la cuenta."]),
    efecto: "Cierra todas las sesiones previas del usuario; registra la solicitud y el restablecimiento." },
  { codigo: "RF08", nombre: "Control de acceso por rol", prioridad: "Alta", actores: "Sistema",
    descripcion: "Decide en el servidor, en cada solicitud, si el usuario puede ver o modificar los datos del campo solicitado.",
    entrada: "Sesión del usuario, campo solicitado y tipo de operación (lectura o escritura).",
    salida: "Respuesta normal; 401 si no hay sesión válida; 403 si el rol no permite la operación; 404 si el campo no existe.",
    restricciones: vin(["Lectura: permitida a los cuatro roles en todos los campos.", "Escritura: Administrador y General en todos; Administrador de campo solo en los asignados; Auditor nunca.", "Las propuestas automáticas cuentan como lectura porque no guardan.", "La administración de usuarios es exclusiva del Administrador."]),
    proceso: lista(["Validar la firma y vigencia de la sesión y su versión.", "Verificar que no tenga pendiente el cambio de contraseña.", "Verificar que el campo exista.", "Aplicar la matriz de permisos según el método de la solicitud."]),
    efecto: "Toda escritura permitida queda registrada en la bitácora." },
  { codigo: "RF09", nombre: "Creación de usuario", prioridad: "Alta", actores: "Administrador",
    descripcion: "Alta de un usuario con su rol y, si corresponde, los campos que puede editar.",
    entrada: "Nombre y apellido, correo, rol y campos asignados (obligatorio para Administrador de campo).",
    salida: "Usuario creado con estado «clave inicial» y correo de bienvenida enviado; o el error encontrado.",
    restricciones: vin(["El correo es único (sin distinguir mayúsculas) y válido.", "Nombre de 2 a 120 caracteres.", "Un Administrador de campo debe tener al menos un campo.", "La contraseña inicial es siempre Corpia123."]),
    proceso: lista(["El administrador abre «Nuevo usuario» en la pantalla Usuarios.", "Completa los datos y elige el rol (con su descripción).", "El sistema valida, crea la cuenta con cambio obligatorio y envía el correo.", "La tabla se actualiza con el nuevo usuario."]),
    efecto: "Registra «usuario_creado» con el administrador que lo creó." },
  { codigo: "RF20", nombre: "Reposición semanal por bloque", prioridad: "Alta", actores: "Todos (cálculo automático)",
    descripcion: "Mide qué porcentaje del agua demandada por el cultivo se repuso en la semana con riego más lluvia.",
    entrada: "Horas por día del bloque, precipitación del sistema (mm/h), lluvia de la semana (mm) y ETo diario efectivo (real si existe, si no teórico).",
    salida: "Reposición % por bloque y semana, coloreada: rojo < 88 %, verde 88–118 %, azul > 118 %.",
    restricciones: vin(["Si la demanda es 0 o no hay ETo, la reposición se muestra vacía, no 0 %.", "Se recalcula al instante con cada edición."]),
    proceso: lista(["mm riego = suma de horas de la semana × precipitación del sistema.", "mm recuperados = mm riego + lluvia de la semana.", "demanda = promedio del ETo de los 7 días × 7.", "reposición % = mm recuperados ÷ demanda × 100."]),
    efecto: "Alimenta los filtros «bajo meta» y «sobre meta» y el resumen del campo." },
  { codigo: "RF27", nombre: "Plan automático — modo histórico", prioridad: "Alta", actores: "Administrador, General, Administrador de campo (en sus campos)",
    descripcion: "Propone los riegos de la semana según la demanda climática acumulada de cada bloque.",
    entrada: "Semana y rango, bloques o sectores, ETo diario, % de reposición por zona y mes, mm por riego y horas normales de cada bloque, próximo riego largo.",
    salida: "Horas propuestas por bloque y día (marcadas como automáticas) y la lista de celdas manuales en conflicto.",
    restricciones: vin(["No modifica días con riego real registrado.", "Las celdas manuales solo se reemplazan si el usuario lo confirma.", "Evita sábado y domingo salvo que no quede día hábil libre.", "Si falta el ETo de un mes, ese período no se planifica y se avisa."]),
    proceso: lista(["Por cada bloque, acumula ETo del día × % de reposición de su zona y mes.", "Cuando el acumulado alcanza los mm por riego, asigna horas normales y descuenta.", "Ubica el riego largo si cae en la semana (horas registradas o 2 × horas normales).", "Reubica lo que cayó en fin de semana y presenta conflictos al usuario."]),
    efecto: "Tras aceptar, la semana se guarda y se actualiza la reposición." },
  { codigo: "RF33", nombre: "Programa diario automático", prioridad: "Alta", actores: "Administrador, General, Administrador de campo; Auditor solo lo visualiza",
    descripcion: "Reparte los bloques a regar en el día entre los 24 turnos, respetando la ventana de caudal del sistema.",
    entrada: "Fecha y bloques planificados por sector ese día (con su caudal en L/s).",
    salida: "Asignación turno × sector y avisos.",
    restricciones: vin(["Un solo bloque por sector en cada turno.", "Caudal simultáneo por turno lo más cerca posible de 68–82 L/s sin superar 82.", "Prioridad horaria: 08:30–16:30, luego hasta 19:30, luego la noche.", "Los turnos son fijos: no se agregan, eliminan ni cambian de hora."]),
    proceso: lista(["Tomar los bloques pendientes de cada sector.", "Recorrer los turnos por prioridad horaria.", "En cada turno, ordenar candidatos por caudal (mayor a menor) y sumarlos mientras no se exceda la meta.", "Informar lo que no cupo."]),
    efecto: "Es una propuesta: solo se guarda al presionar «guardar» (roles con edición)." },
  { codigo: "RF37", nombre: "Cumplimiento del plan", prioridad: "Alta", actores: "Todos",
    descripcion: "Informa si cada bloque se regó como estaba planificado.",
    entrada: "Semana, horas planificadas y horas regadas por bloque y día.",
    salida: "Estado por bloque y día y resumen semanal: al día, bajo plan, sobre plan, sin regar.",
    restricciones: vin(["Margen de cumplimiento: ±6 % sobre lo planificado.", "Días sin plan no cuentan para el estado del bloque.", "El estado semanal del bloque es el peor de sus días con plan (sin regar > bajo > sobre > al día)."]),
    proceso: lista(["Para cada día con plan: sin registro → sin regar.", "Diferencia relativa = (regado − planificado) ÷ planificado.", "|diferencia| ≤ 6 % → al día; negativa → bajo plan; positiva → sobre plan.", "Agregar por bloque y contar bloques por estado."]),
    efecto: "Cuando se integre ICC PRO (RF39/RF40) el registro real se actualizará sin carga manual." },
];

// ---------------------------------------------------------------- documento
const hijos = [];
hijos.push(new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 60 }, children: [t("CorpIA", { size: 40, bold: true, color: VERDE })] }));
hijos.push(p("Especificación de requerimientos y alcance", { size: 28, bold: true, color: TINTA, after: 60 }));
hijos.push(p("Plataforma de planificación y control de riego — Corpora Global", { size: 20, color: "6B7A70", after: 240 }));
hijos.push(tabla([2600, ANCHO - 2600], ["Dato", "Valor"], [
  ["Versión", "1.0 — 25-09-2026"],
  ["Elaborado por", "Hans Sandoval"],
  ["Campo inicial", "La Redonda — 46 bloques, 7 sectores (600 a 750), zonas Oriente y Poniente"],
  ["Formato", "Requerimientos funcionales (RF) y no funcionales (RNF); especificación detallada de los RF críticos (IEEE 830)"],
]));
hijos.push(p("", { after: 120 }));
hijos.push(new TableOfContents("Índice", { hyperlink: true, headingStyleRange: "1-2" }));
hijos.push(new Paragraph({ children: [new PageBreak()] }));

// 1. Alcance
hijos.push(h1("1. Alcance del sistema"));
hijos.push(p("CorpIA reemplaza la planilla Excel «Registro Riegos» y la hoja «Programa riego Paltos» por una aplicación web multiusuario para planificar el riego por bloque, programar la operación diaria por turnos y controlar si lo regado corresponde a lo planificado."));
hijos.push(h2("1.1 Incluye"));
[
  "Acceso con usuario y contraseña, cuatro roles, administración de usuarios, recuperación de contraseña por correo y bitácora de auditoría.",
  "Ficha de campos, sectores y bloques con sus parámetros de riego (precipitación del sistema, horas normales, caudal, superficie).",
  "Planificación semanal por bloque con ETo teórico y real, lluvia, cálculo de reposición y semáforo de cumplimiento.",
  "Plan automático (modo histórico por demanda y modo frecuencia), control de riego largo y capacidad de turnos por sector.",
  "Programa diario de 24 turnos con reparto automático según la ventana de caudal (68–82 L/s) y exportación a PDF y Excel.",
  "Registro de riego real, resumen mensual por bloque y comparación plan vs. real con margen de ±6 %.",
  "Estación climática (ETo y precipitación) y resumen de indicadores del campo.",
  "Integración con ICC PRO (informe .xls y API REST) y con WiseConn/DropControl, según las etapas de la sección 1.4.",
].forEach((x) => hijos.push(bullet(x)));
hijos.push(h2("1.2 No incluye"));
[
  "Operar válvulas o enviar programas al controlador: la relación con ICC PRO es solo de lectura.",
  "Aplicación móvil nativa (la web es usable en celular para acceso y consulta).",
  "Fertirriego, costos de agua o energía, gestión de personal y bodega.",
  "Modelos predictivos de clima; se usa el ETo medido o el histórico.",
].forEach((x) => hijos.push(bullet(x)));
hijos.push(h2("1.3 Supuestos y restricciones"));
[
  "El ETo real y la lluvia provienen de la estación WiseConn/DropControl del campo; mientras no se integre, se ingresan en la planificación.",
  "ICC PRO es un servidor en el fundo (no en la nube): la sincronización por API requiere acceso de red a ese servidor o un agente local; mientras tanto la vía de carga es el informe .xls.",
  "Las credenciales de la API ICC PRO (client id y secret) las entrega Mottech por campo.",
  "Los datos iniciales (bloques, plantillas, ETo histórico, registro 2025–2026) se importan desde el Excel vigente.",
  "La aplicación se publica por HTTPS y el correo sale por un servidor SMTP de la empresa o proveedor.",
].forEach((x) => hijos.push(bullet(x)));
hijos.push(h2("1.4 Etapas"));
hijos.push(tabla([1400, 5360, 2600], ["Etapa", "Contenido", "Estado"], [
  ["1", "Planificación semanal, plan automático, riego largo, programa diario, clima, resumen, registro y cumplimiento (con datos del Excel).", "Implementado"],
  ["2", "Usuarios, roles, seguridad de acceso, recuperación por correo, auditoría.", "Implementado"],
  ["3", "Carga manual del riego real e importación del informe .xls de ICC PRO.", "Pendiente"],
  ["4", "Sincronización automática con ICC PRO (API) y WiseConn; mapeo bloque↔válvula; cifrado de credenciales.", "En curso (cliente ICC PRO listo)"],
], { cebra: true }));

// 2. Actores y roles
hijos.push(h1("2. Usuarios y roles"));
hijos.push(tabla([2200, 7160], ["Rol", "Alcance"], [
  ["Administrador", "Todos los privilegios: ve y edita todos los campos y es el único que crea, edita, desactiva usuarios, restablece contraseñas y consulta la bitácora."],
  ["General", "Ve y edita todos los campos. No administra usuarios."],
  ["Administrador de campo", "Ve todos los campos; edita solo los campos que el administrador le asignó."],
  ["Auditor", "Ve todos los campos, puede exportar y ver propuestas automáticas; no puede modificar nada."],
], { negrita: [0] }));
hijos.push(p("", { after: 60 }));
hijos.push(p("Reglas comunes: los usuarios los crea solo el Administrador; toda cuenta nueva entra con la contraseña inicial Corpia123 y debe cambiarla en su primer ingreso; la contraseña se recupera por correo.", { size: 18 }));

// 3. Matriz
hijos.push(h1("3. Matriz de permisos"));
hijos.push(tabla([4160, 1300, 1300, 1300, 1300], ["Acción", "Administrador", "General", "Adm. de campo", "Auditor"], MATRIZ, { centrar: [1, 2, 3, 4], cebra: true }));

// 4. Glosario
hijos.push(h1("4. Términos del dominio"));
hijos.push(tabla([2400, 6960], ["Término", "Significado en CorpIA"], [
  ["Bloque", "Unidad de riego (una válvula), identificada por código de sector + número + orientación, ej. 6001P."],
  ["Sector", "Grupo de bloques que comparten línea; solo uno de sus bloques riega a la vez (600, 625, 650, 675, 700, 725, 750)."],
  ["ETo", "Evapotranspiración de referencia (mm/día): demanda de agua del clima. Teórica = promedio histórico; real = medida por la estación."],
  ["Precipitación del sistema", "Lámina que aplica el riego del bloque (mm/h)."],
  ["Horas normales / mm por riego", "Duración de un riego estándar del bloque y la lámina que aporta (precipitación × horas)."],
  ["Reposición", "Porcentaje de la demanda de la semana que se cubrió con riego más lluvia."],
  ["Riego largo", "Riego de mayor duración que se aplica periódicamente (cada 15 días por defecto) para lavar el perfil de suelo."],
  ["Turno", "Hora fija del programa diario (24 por día, desde 17:30) en la que abre un bloque por sector."],
  ["Ventana de caudal", "Rango de caudal simultáneo del sistema por turno: 68–82 L/s."],
], { negrita: [0] }));

// 5. RF
hijos.push(new Paragraph({ children: [new PageBreak()] }));
hijos.push(h1("5. Requerimientos funcionales"));
const ANCHOS_RF = [760, 1800, 4400, 800, 700, 900];
let horasTotal = 0;
for (const [grupo, filas] of RF) {
  hijos.push(h2(grupo));
  filas.forEach((f) => (horasTotal += f[4]));
  hijos.push(tabla(ANCHOS_RF, ["Código", "Nombre", "Descripción", "Prioridad", "Horas", "Estado"], filas.map((f) => [f[0], f[1], f[2], f[3], String(f[4]), f[5]]), { negrita: [0], centrar: [3, 4], cebra: true }));
}
hijos.push(p(""));
hijos.push(p([t("Total estimado: ", { bold: true }), t(`${horasTotal} horas de desarrollo.`)]));

// 6. RNF
hijos.push(new Paragraph({ children: [new PageBreak()] }));
hijos.push(h1("6. Requerimientos no funcionales"));
hijos.push(tabla([760, 1800, 5900, 900], ["Código", "Nombre", "Descripción", "Prioridad"], RNF, { negrita: [0], centrar: [3], cebra: true }));

// 7. Especificaciones
hijos.push(new Paragraph({ children: [new PageBreak()] }));
hijos.push(h1("7. Especificación de requerimientos críticos"));
for (const e of SPECS) hijos.push(...spec(e));

const doc = new Document({
  creator: "Hans Sandoval",
  features: { updateFields: true },
  title: "CorpIA — Requerimientos y alcance",
  styles: {
    default: { document: { run: { font: "Arial", size: 19 } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 28, bold: true, font: "Arial", color: VERDE },
        paragraph: { spacing: { before: 280, after: 140 }, outlineLevel: 0, border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: VERDE, space: 4 } } } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 22, bold: true, font: "Arial", color: TINTA },
        paragraph: { spacing: { before: 200, after: 100 }, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [{ reference: "vinetas", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 270 } } } }] }] },
  sections: [{
    properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1300, bottom: 1300, left: 1440, right: 1440 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [t("CorpIA · Requerimientos y alcance · pág. ", { size: 16, color: "6B7A70" }), new TextRun({ children: [PageNumber.CURRENT], font: "Arial", size: 16, color: "6B7A70" })] })] }) },
    children: hijos,
  }],
});

const salida = process.argv[2];
Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(salida, buf); console.log("OK", salida, buf.length, "bytes;", horasTotal, "h"); });
