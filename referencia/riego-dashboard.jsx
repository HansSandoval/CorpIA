import React, { useState, useMemo, useContext, createContext } from "react";
import {
  Droplets, CloudSun, Gauge, ClipboardList, TrendingUp, LayoutGrid,
  Wind, Thermometer, CloudRain, AlertTriangle, CheckCircle2, Clock,
  Play, Pause, ChevronRight, Sprout, Activity, Waves, Zap,
  Beaker, PlugZap, GitCompare, Plus, Boxes
} from "lucide-react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, Legend, ScatterChart, Scatter, ReferenceLine
} from "recharts";

/* ---------------------------------------------------------------
   TOKENS
   bg #F1F4EF · surface #FFFFFF · ink #142B22 · muted #5C6B62
   water #1C6E8C · crop #4C7A3D · soil #9C6B30 · alert #C2410C
   line #DCE3D8
----------------------------------------------------------------*/

const T = {
  bg: "#F1F4EF",
  surface: "#FFFFFF",
  ink: "#142B22",
  muted: "#5C6B62",
  water: "#1C6E8C",
  waterSoft: "#DCEBF0",
  crop: "#4C7A3D",
  cropSoft: "#E4EEDF",
  soil: "#9C6B30",
  soilSoft: "#F1E6D6",
  alert: "#C2410C",
  alertSoft: "#F7E3D8",
  line: "#DCE3D8",
};

const FONT_IMPORT = `
@import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap');
`;

/* ---------------------------------------------------------------
   MOCK DATA — ejemplo para un predio de paltos bajo riego por goteo.
   Reemplazar por datos reales desde la API de las sondas / estación /
   controlador de riego una vez definidos los endpoints.
----------------------------------------------------------------*/

const CAMPOS = [
  { id: "santa-adela", nombre: "Santa Adela", conDatos: true },
  { id: "la-redonda", nombre: "La Redonda", conDatos: true },
  { id: "agustinos", nombre: "Agustinos", conDatos: false },
  { id: "bellavista", nombre: "Bellavista", conDatos: false },
];

/* A qué campo pertenece cada sector. Los códigos de sector (S1..S4) se
   mantienen únicos en todo el prototipo por simplicidad — en la plataforma
   real cada campo numera sus propios sectores desde S1. */
const CAMPO_SECTOR_IDS = {
  "santa-adela": ["S1", "S2"],
  "la-redonda": ["S3", "S4"],
  agustinos: [],
  bellavista: [],
};

const CampoDataContext = createContext(null);

const TODOS_SECTORES = [
  { id: "S1", nombre: "Sector 1 · Paltos Hass", ha: 8.2, cultivo: "Palto" },
  { id: "S2", nombre: "Sector 2 · Paltos Hass", ha: 6.5, cultivo: "Palto" },
  { id: "S3", nombre: "Sector 3 · Paltos Hass", ha: 5.1, cultivo: "Palto" },
  { id: "S4", nombre: "Sector 4 · Paltos Hass", ha: 4.8, cultivo: "Palto" },
];

const TODOS_SONDAS = [
  {
    id: "SND-01", sector: "S1",
    perfil: [
      { prof: "20cm", pct: 34, rango: [28, 38] },
      { prof: "40cm", pct: 29, rango: [26, 36] },
      { prof: "60cm", pct: 24, rango: [24, 34] },
    ],
  },
  {
    id: "SND-02", sector: "S2",
    perfil: [
      { prof: "20cm", pct: 18, rango: [26, 36] },
      { prof: "40cm", pct: 21, rango: [25, 34] },
      { prof: "60cm", pct: 23, rango: [23, 32] },
    ],
  },
  {
    id: "SND-03", sector: "S3",
    perfil: [
      { prof: "20cm", pct: 31, rango: [24, 34] },
      { prof: "40cm", pct: 33, rango: [24, 33] },
      { prof: "60cm", pct: 30, rango: [22, 31] },
    ],
  },
  {
    id: "SND-04", sector: "S4",
    perfil: [
      { prof: "20cm", pct: 40, rango: [22, 32] },
      { prof: "40cm", pct: 37, rango: [22, 31] },
      { prof: "60cm", pct: 33, rango: [21, 30] },
    ],
  },
];

const CLIMA_POR_CAMPO = {
  "santa-adela": {
    hoy: { temp: 27.4, hr: 38, viento: 14, et0: 5.8, precip: 0 },
    semana: [
      { dia: "Lun", tmax: 26, tmin: 11, et0: 5.1, hr: 42, viento: 10 },
      { dia: "Mar", tmax: 27, tmin: 12, et0: 5.4, hr: 40, viento: 12 },
      { dia: "Mié", tmax: 29, tmin: 13, et0: 6.0, hr: 35, viento: 15 },
      { dia: "Jue", tmax: 28, tmin: 12, et0: 5.7, hr: 37, viento: 13 },
      { dia: "Vie", tmax: 30, tmin: 14, et0: 6.3, hr: 33, viento: 18 },
      { dia: "Sáb", tmax: 29, tmin: 13, et0: 5.9, hr: 36, viento: 14 },
      { dia: "Hoy", tmax: 27, tmin: 12, et0: 5.8, hr: 38, viento: 14 },
    ],
  },
  "la-redonda": {
    hoy: { temp: 24.8, hr: 45, viento: 9, et0: 4.6, precip: 0 },
    semana: [
      { dia: "Lun", tmax: 23, tmin: 9, et0: 4.0, hr: 48, viento: 7 },
      { dia: "Mar", tmax: 24, tmin: 10, et0: 4.2, hr: 47, viento: 8 },
      { dia: "Mié", tmax: 26, tmin: 11, et0: 4.7, hr: 43, viento: 10 },
      { dia: "Jue", tmax: 25, tmin: 10, et0: 4.4, hr: 45, viento: 9 },
      { dia: "Vie", tmax: 27, tmin: 12, et0: 5.0, hr: 40, viento: 12 },
      { dia: "Sáb", tmax: 26, tmin: 11, et0: 4.6, hr: 44, viento: 9 },
      { dia: "Hoy", tmax: 25, tmin: 10, et0: 4.6, hr: 45, viento: 9 },
    ],
  },
};

const TODOS_RIEGO_SECTORES = [
  { sector: "S1", estado: "activo", mmSemana: 32, eventosSemana: 5, horasSemana: 14.5, proximo: "En curso", pctAvance: 62 },
  { sector: "S2", estado: "alerta", mmSemana: 18, eventosSemana: 3, horasSemana: 9.0, proximo: "Hoy 19:30", pctAvance: 0 },
  { sector: "S3", estado: "programado", mmSemana: 24, eventosSemana: 4, horasSemana: 10.0, proximo: "Hoy 21:00", pctAvance: 0 },
  { sector: "S4", estado: "detenido", mmSemana: 9, eventosSemana: 2, horasSemana: 5.5, proximo: "Mañana 06:00", pctAvance: 0 },
];

const TODOS_LABORES = [
  { id: 1, tarea: "Poda sanitaria", sector: "S1", cuadrilla: "Cuadrilla A (6)", estado: "en curso", hora: "08:00" },
  { id: 2, tarea: "Control de malezas", sector: "S3", cuadrilla: "Cuadrilla B (4)", estado: "pendiente", hora: "10:30" },
  { id: 3, tarea: "Revisión goteros", sector: "S2", cuadrilla: "Mantención (2)", estado: "urgente", hora: "09:00" },
  { id: 4, tarea: "Aplicación foliar", sector: "S4", cuadrilla: "Cuadrilla C (5)", estado: "completada", hora: "07:00" },
  { id: 5, tarea: "Cosecha muestreo", sector: "S1", cuadrilla: "Cuadrilla A (6)", estado: "pendiente", hora: "13:00" },
];

const TODOS_RENDIMIENTO = [
  { sector: "S1", actual: 14.2, anterior: 12.8 },
  { sector: "S2", actual: 11.6, anterior: 13.1 },
  { sector: "S3", actual: 3.4, anterior: 3.1 },
  { sector: "S4", actual: 3.0, anterior: 2.7 },
];

/* Serie horaria de humedad por profundidad, últimas 24h, por sonda */
const SONDA_SERIE = {
  "SND-01": [
    { hora: "00:00", "20cm": 37, "40cm": 31, "60cm": 25 },
    { hora: "04:00", "20cm": 36, "40cm": 30, "60cm": 25 },
    { hora: "08:00", "20cm": 33, "40cm": 30, "60cm": 24 },
    { hora: "12:00", "20cm": 30, "40cm": 29, "60cm": 24 },
    { hora: "16:00", "20cm": 32, "40cm": 29, "60cm": 24 },
    { hora: "20:00", "20cm": 34, "40cm": 29, "60cm": 24 },
    { hora: "Hoy", "20cm": 34, "40cm": 29, "60cm": 24 },
  ],
  "SND-02": [
    { hora: "00:00", "20cm": 24, "40cm": 24, "60cm": 25 },
    { hora: "04:00", "20cm": 22, "40cm": 23, "60cm": 24 },
    { hora: "08:00", "20cm": 20, "40cm": 22, "60cm": 24 },
    { hora: "12:00", "20cm": 17, "40cm": 21, "60cm": 23 },
    { hora: "16:00", "20cm": 16, "40cm": 21, "60cm": 23 },
    { hora: "20:00", "20cm": 18, "40cm": 21, "60cm": 23 },
    { hora: "Hoy", "20cm": 18, "40cm": 21, "60cm": 23 },
  ],
  "SND-03": [
    { hora: "00:00", "20cm": 29, "40cm": 32, "60cm": 30 },
    { hora: "04:00", "20cm": 29, "40cm": 32, "60cm": 30 },
    { hora: "08:00", "20cm": 30, "40cm": 33, "60cm": 30 },
    { hora: "12:00", "20cm": 31, "40cm": 33, "60cm": 30 },
    { hora: "16:00", "20cm": 32, "40cm": 33, "60cm": 30 },
    { hora: "20:00", "20cm": 31, "40cm": 33, "60cm": 30 },
    { hora: "Hoy", "20cm": 31, "40cm": 33, "60cm": 30 },
  ],
  "SND-04": [
    { hora: "00:00", "20cm": 35, "40cm": 34, "60cm": 32 },
    { hora: "04:00", "20cm": 36, "40cm": 35, "60cm": 32 },
    { hora: "08:00", "20cm": 38, "40cm": 36, "60cm": 33 },
    { hora: "12:00", "20cm": 39, "40cm": 36, "60cm": 33 },
    { hora: "16:00", "20cm": 40, "40cm": 37, "60cm": 33 },
    { hora: "20:00", "20cm": 39, "40cm": 37, "60cm": 33 },
    { hora: "Hoy", "20cm": 40, "40cm": 37, "60cm": 33 },
  ],
};

/* Generador determinístico (sin Math.random, para no saltar en cada render)
   de series semanales/mensuales por sonda, a partir de su lectura actual por
   profundidad. El último punto siempre coincide con la lectura de hoy. */
function seedDesdeTexto(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 100000;
  return h;
}
function pseudoRandom01(seed) {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}
function generarSerieRango(sonda, etiquetas) {
  return etiquetas.map((etiqueta, i) => {
    const punto = { hora: etiqueta };
    sonda.perfil.forEach(p => {
      const esUltimo = i === etiquetas.length - 1;
      if (esUltimo) {
        punto[p.prof] = p.pct;
      } else {
        const seed = seedDesdeTexto(sonda.id + p.prof + etiqueta);
        const wiggle = (pseudoRandom01(seed) - 0.5) * 8;
        punto[p.prof] = Math.max(5, Math.min(95, Math.round(p.pct + wiggle)));
      }
    });
    return punto;
  });
}

/* Opciones de rango de tiempo para el gráfico de una sonda. */
const RANGOS_SONDA = {
  diario: { label: "Diario", etiquetas: ["00:00", "04:00", "08:00", "12:00", "16:00", "20:00", "Hoy"], eje: "Hora" },
  semanal: { label: "Semanal", etiquetas: ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Hoy"], eje: "Día" },
  mensual: { label: "Mensual", etiquetas: ["Sem 1", "Sem 2", "Sem 3", "Sem 4"], eje: "Semana" },
};

function serieSondaPorRango(sonda, rango) {
  if (rango === "diario") return SONDA_SERIE[sonda.id];
  return generarSerieRango(sonda, RANGOS_SONDA[rango].etiquetas);
}

/* Programa de riego del día por sector */
const TODOS_RIEGO_PROGRAMA = [
  { sector: "S1", inicio: "06:00", fin: "09:00", horasProg: 3, horasAcum: 1.9, mmProg: 12, mmAcum: 7.6 },
  { sector: "S2", inicio: "19:30", fin: "22:30", horasProg: 3, horasAcum: 0, mmProg: 10, mmAcum: 0 },
  { sector: "S3", inicio: "21:00", fin: "23:30", horasProg: 2.5, horasAcum: 0, mmProg: 8, mmAcum: 0 },
  { sector: "S4", inicio: "06:00", fin: "07:30", horasProg: 1.5, horasAcum: 1.5, mmProg: 6, mmAcum: 6 },
];

/* Parámetros de caseta de riego (lecturas actuales — el rango válido lo define ALERTAS_CONFIG) */
const TODOS_CASETAS = [
  { id: "Caseta bombeo 1", campo: "santa-adela", sectores: "S1 · S2", presion: 3.2, caudal: 148 },
  { id: "Caseta bombeo 2", campo: "la-redonda", sectores: "S3 · S4", presion: 2.3, caudal: 96 },
  { id: "Cabezal filtrado", campo: "santa-adela", sectores: "General", presion: 2.9, caudal: 244 },
];

/* Resumen de riego por centro de gestión y sector, en tres horizontes.
   Los valores de "semana" coinciden con TODOS_RIEGO_SECTORES para consistencia.
   "meses" trae el detalle de los últimos 6 meses para poder elegir cuál ver. */
/* Marzo–Agosto de la temporada en curso (2026), con su índice de mes (0 = enero). */
const MESES_RIEGO_INFO = [
  { label: "Marzo", year: 2026, month: 2 },
  { label: "Abril", year: 2026, month: 3 },
  { label: "Mayo", year: 2026, month: 4 },
  { label: "Junio", year: 2026, month: 5 },
  { label: "Julio", year: 2026, month: 6 },
  { label: "Agosto", year: 2026, month: 7 },
];
const MESES_RIEGO = MESES_RIEGO_INFO.map(m => m.label);

/* Semana ISO 8601 de una fecha (una semana pertenece al mes que contiene su jueves). */
function semanaISO(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const diaLunes1 = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - diaLunes1 + 3);
  const primerJueves = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const diaLunes2 = (primerJueves.getUTCDay() + 6) % 7;
  primerJueves.setUTCDate(primerJueves.getUTCDate() - diaLunes2 + 3);
  const numero = 1 + Math.round((d - primerJueves) / (7 * 24 * 3600 * 1000));
  return { isoYear: d.getUTCFullYear(), isoWeek: numero };
}

/* Todas las semanas ISO cuyo jueves cae dentro del mes/año dado. */
function semanasIsoDelMes(year, month) {
  const primerDia = new Date(Date.UTC(year, month, 1));
  const diaLunes = (primerDia.getUTCDay() + 6) % 7;
  const lunesInicial = new Date(primerDia);
  lunesInicial.setUTCDate(primerDia.getUTCDate() - diaLunes);
  const semanas = [];
  for (let i = 0; i < 6; i++) {
    const jueves = new Date(lunesInicial);
    jueves.setUTCDate(lunesInicial.getUTCDate() + i * 7 + 3);
    if (jueves.getUTCMonth() === month) semanas.push(semanaISO(jueves));
  }
  return semanas;
}

/* Reparte el total mensual de un sector entre sus semanas ISO en partes iguales
   (no hay datos semana a semana cargados a mano para los 6 meses). */
function desglosarSemanasDelMes(mesTotal, semanasIso) {
  const n = semanasIso.length || 1;
  return semanasIso.map(({ isoYear, isoWeek }) => ({
    semana: `Semana ISO ${isoWeek} · ${isoYear}`,
    eventos: Math.round(mesTotal.eventos / n),
    horas: +(mesTotal.horas / n).toFixed(1),
    mm: Math.round(mesTotal.mm / n),
  }));
}

/* Una semana al mes incluye un riego largo (el doble de duración de uno normal).
   Se muestra el detalle real (horas y mm del riego largo tal como ocurrió), pero
   para el % de reposición de ETo se usa el mm que habría dejado un riego normal
   en su lugar — es decir, la mitad del mm que aportó ese riego largo. */
const INDICE_SEMANA_RIEGO_LARGO = 1;

function conDetalleRiegoLargo(semana) {
  const N = semana.eventos;
  if (N < 1) return { ...semana, mmAjustado: semana.mm, detalle: null };
  const horasNormal = +(semana.horas / (N + 1)).toFixed(2);
  const mmNormal = +(semana.mm / (N + 1)).toFixed(1);
  const horasLargo = +(horasNormal * 2).toFixed(2);
  const mmLargo = +(mmNormal * 2).toFixed(1);
  const mmAjustado = +((semana.mm * N) / (N + 1)).toFixed(1);
  return {
    ...semana,
    mmAjustado,
    detalle: { normales: Math.max(0, N - 1), horasNormal, mmNormal, horasLargo, mmLargo },
  };
}

const TODOS_RIEGO_RESUMEN = [
  {
    sector: "S1", centro: "Caseta bombeo 1",
    semana: { eventos: 5, horas: 14.5, mm: 32 },
    meses: {
      Marzo: { eventos: 24, horas: 71, mm: 158 },
      Abril: { eventos: 22, horas: 65, mm: 145 },
      Mayo: { eventos: 15, horas: 45, mm: 98 },
      Junio: { eventos: 10, horas: 30, mm: 64 },
      Julio: { eventos: 12, horas: 35, mm: 75 },
      Agosto: { eventos: 21, horas: 62, mm: 138 },
    },
    temporada: { eventos: 96, horas: 284, mm: 640 },
  },
  {
    sector: "S2", centro: "Caseta bombeo 1",
    semana: { eventos: 3, horas: 9.0, mm: 18 },
    meses: {
      Marzo: { eventos: 15, horas: 45, mm: 92 },
      Abril: { eventos: 14, horas: 42, mm: 85 },
      Mayo: { eventos: 9, horas: 27, mm: 52 },
      Junio: { eventos: 6, horas: 18, mm: 34 },
      Julio: { eventos: 7, horas: 21, mm: 40 },
      Agosto: { eventos: 13, horas: 39, mm: 79 },
    },
    temporada: { eventos: 58, horas: 178, mm: 360 },
  },
  {
    sector: "S3", centro: "Caseta bombeo 2",
    semana: { eventos: 4, horas: 10.0, mm: 24 },
    meses: {
      Marzo: { eventos: 19, horas: 48, mm: 115 },
      Abril: { eventos: 18, horas: 45, mm: 108 },
      Mayo: { eventos: 12, horas: 30, mm: 70 },
      Junio: { eventos: 8, horas: 20, mm: 45 },
      Julio: { eventos: 10, horas: 25, mm: 55 },
      Agosto: { eventos: 17, horas: 43, mm: 103 },
    },
    temporada: { eventos: 78, horas: 198, mm: 470 },
  },
  {
    sector: "S4", centro: "Caseta bombeo 2",
    semana: { eventos: 2, horas: 5.5, mm: 9 },
    meses: {
      Marzo: { eventos: 11, horas: 28, mm: 50 },
      Abril: { eventos: 10, horas: 26, mm: 46 },
      Mayo: { eventos: 6, horas: 16, mm: 28 },
      Junio: { eventos: 4, horas: 10, mm: 17 },
      Julio: { eventos: 5, horas: 13, mm: 21 },
      Agosto: { eventos: 9, horas: 24, mm: 41 },
    },
    temporada: { eventos: 42, horas: 112, mm: 198 },
  },
];

/* ETo mensual (mm totales del mes) por campo, mismos 6 meses que TODOS_RIEGO_RESUMEN,
   para comparar contra mm regados en la tabla de riego. */
const ETO_MENSUAL_CAMPO = {
  "santa-adela": { Marzo: 165, Abril: 120, Mayo: 75, Junio: 50, Julio: 55, Agosto: 80 },
  "la-redonda": { Marzo: 135, Abril: 98, Mayo: 62, Junio: 42, Julio: 46, Agosto: 68 },
};

/* Configuración de alertas al celular por parámetro de caseta.
   Rango válido = valorBase ± tolerancia %. */
const ALERTAS_CONFIG_INICIAL = [
  { id: "c1-p", campo: "santa-adela", caseta: "Caseta bombeo 1", parametro: "Presión", unidad: "bar", valorBase: 3.2, tolMin: 11, tolMax: 11, activa: true },
  { id: "c1-q", campo: "santa-adela", caseta: "Caseta bombeo 1", parametro: "Caudal", unidad: "m³/h", valorBase: 148, tolMin: 11, tolMax: 11, activa: true },
  { id: "c2-p", campo: "la-redonda", caseta: "Caseta bombeo 2", parametro: "Presión", unidad: "bar", valorBase: 3.2, tolMin: 10, tolMax: 10, activa: true },
  { id: "c2-q", campo: "la-redonda", caseta: "Caseta bombeo 2", parametro: "Caudal", unidad: "m³/h", valorBase: 125, tolMin: 12, tolMax: 12, activa: true },
  { id: "c3-p", campo: "santa-adela", caseta: "Cabezal filtrado", parametro: "Presión", unidad: "bar", valorBase: 2.85, tolMin: 10, tolMax: 10, activa: false },
  { id: "c3-q", campo: "santa-adela", caseta: "Cabezal filtrado", parametro: "Caudal", unidad: "m³/h", valorBase: 250, tolMin: 10, tolMax: 10, activa: false },
];

/* Registro de labores con horario planificado/real, para carta Gantt */
const TODOS_LABORES_GANTT = [
  { id: 1, tarea: "Poda sanitaria", cuadrilla: "Cuadrilla A", sector: "S1", inicioProg: 8.0, durProg: 3, inicioReal: 8.2, durReal: 3.4, avance: 100 },
  { id: 2, tarea: "Control de malezas", cuadrilla: "Cuadrilla B", sector: "S3", inicioProg: 10.5, durProg: 2.5, inicioReal: 10.5, durReal: 1.3, avance: 55 },
  { id: 3, tarea: "Revisión goteros", cuadrilla: "Mantención", sector: "S2", inicioProg: 9.0, durProg: 1.5, inicioReal: 9.3, durReal: 1.9, avance: 100 },
  { id: 4, tarea: "Aplicación foliar", cuadrilla: "Cuadrilla C", sector: "S4", inicioProg: 7.0, durProg: 2, inicioReal: 7.0, durReal: 1.8, avance: 100 },
  { id: 5, tarea: "Cosecha muestreo", cuadrilla: "Cuadrilla A", sector: "S1", inicioProg: 13.0, durProg: 2, inicioReal: null, durReal: 0, avance: 0 },
];

/* Programa de aplicaciones (fertirriego / fitosanitario) */
const PROGRAMA_APLICACIONES_INICIAL = [
  { id: 1, fecha: "Lun 03", sector: "S1", producto: "Nitrato de potasio", tipo: "Fertirriego", dosisProg: 45, unidad: "kg", estado: "aplicada" },
  { id: 2, fecha: "Mar 04", sector: "S2", producto: "Ácido fosfórico", tipo: "Fertirriego", dosisProg: 20, unidad: "L", estado: "aplicada" },
  { id: 3, fecha: "Hoy", sector: "S1", producto: "Nitrato de calcio", tipo: "Fertirriego", dosisProg: 38, unidad: "kg", estado: "pendiente" },
  { id: 4, fecha: "Hoy", sector: "S3", producto: "Fungicida cúprico", tipo: "Fitosanitario", dosisProg: 12, unidad: "L", estado: "pendiente" },
  { id: 5, fecha: "Mañana", sector: "S4", producto: "Ácido fosfórico", tipo: "Fertirriego", dosisProg: 15, unidad: "L", estado: "programada" },
  { id: 6, fecha: "Mañana", sector: "S2", producto: "Nitrato de potasio", tipo: "Fertirriego", dosisProg: 30, unidad: "kg", estado: "programada" },
];

/* Inventario de bodega */
const INVENTARIO_INICIAL = [
  { id: "P1", campo: "santa-adela", producto: "Nitrato de potasio", unidad: "kg", stock: 420, stockMin: 100 },
  { id: "P2", campo: "santa-adela", producto: "Nitrato de calcio", unidad: "kg", stock: 65, stockMin: 80 },
  { id: "P3", campo: "santa-adela", producto: "Ácido fosfórico", unidad: "L", stock: 140, stockMin: 50 },
  { id: "P4", campo: "la-redonda", producto: "Fungicida cúprico", unidad: "L", stock: 30, stockMin: 25 },
];

/* Registro de consumo eléctrico */
const EQUIPOS_ELECTRICOS = ["Bomba principal", "Bomba secundaria", "Filtro autolimpiante", "Fertirrigador", "Otro"];
const CONSUMOS_INICIALES = [
  { id: 1, campo: "santa-adela", equipo: "Bomba principal", sector: "S1", kwh: 184, fecha: "Lun" },
  { id: 2, campo: "santa-adela", equipo: "Bomba principal", sector: "S2", kwh: 96, fecha: "Lun" },
  { id: 3, campo: "la-redonda", equipo: "Bomba secundaria", sector: "S3", kwh: 74, fecha: "Mar" },
  { id: 4, campo: "santa-adela", equipo: "Filtro autolimpiante", sector: "General", kwh: 22, fecha: "Mar" },
  { id: 5, campo: "santa-adela", equipo: "Bomba principal", sector: "S1", kwh: 176, fecha: "Mié" },
  { id: 6, campo: "la-redonda", equipo: "Bomba secundaria", sector: "S4", kwh: 58, fecha: "Mié" },
];

/* Datos semanales combinados por sector — base para el graficador libre.
   En una integración real esto vendría de agregar riego, cosecha y consumo eléctrico. */
const TODOS_DATOS_SEMANALES = (() => {
  const semanas = ["Sem 1", "Sem 2", "Sem 3", "Sem 4", "Sem 5", "Sem 6"];
  const base = {
    S1: { m3: [2100, 2250, 2400, 2600, 2500, 2300], kg: [0, 0, 500, 3200, 4100, 2800], kwh: [420, 445, 470, 500, 485, 455] },
    S2: { m3: [1700, 1800, 1900, 2000, 1950, 1850], kg: [0, 0, 300, 2600, 3400, 2200], kwh: [340, 360, 375, 395, 385, 368] },
    S3: { m3: [1100, 1150, 1300, 1250, 1000, 900], kg: [1800, 2600, 1900, 600, 0, 0], kwh: [230, 240, 265, 255, 215, 195] },
    S4: { m3: [950, 1000, 1100, 1050, 900, 850], kg: [1500, 2100, 1600, 400, 0, 0], kwh: [200, 210, 225, 218, 195, 183] },
  };
  const filas = [];
  semanas.forEach((semana, i) => {
    Object.entries(base).forEach(([sector, s]) => {
      filas.push({ semana, sector, m3Agua: s.m3[i], kgProduccion: s.kg[i], kwh: s.kwh[i] });
    });
  });
  return filas;
})();

const METRICAS_GRAFICADOR = [
  { key: "m3Agua", label: "m³ agua aplicada", unidad: "m³" },
  { key: "kgProduccion", label: "kg producción", unidad: "kg" },
  { key: "kwh", label: "kWh consumidos", unidad: "kWh" },
];

const SECTOR_COLOR = { S1: T.water, S2: T.crop, S3: T.soil, S4: T.alert };

/* Arma el set de datos de un campo a partir de las listas completas,
   filtrando todo lo que cuelga de sus sectores + lo que tiene campo propio
   (estación climática, casetas). Campos sin `conDatos` reciben listas vacías. */
function datosParaCampo(campoId) {
  const idsSector = CAMPO_SECTOR_IDS[campoId] || [];
  const enCampo = (codigoSector) => idsSector.includes(codigoSector);
  const clima = CLIMA_POR_CAMPO[campoId] || { hoy: {}, semana: [] };
  const etoMensual = ETO_MENSUAL_CAMPO[campoId] || {};
  return {
    SECTORES: TODOS_SECTORES.filter(s => enCampo(s.id)),
    SONDAS: TODOS_SONDAS.filter(s => enCampo(s.sector)),
    CLIMA_HOY: clima.hoy,
    CLIMA_7D: clima.semana,
    RIEGO_SECTORES: TODOS_RIEGO_SECTORES.filter(r => enCampo(r.sector)),
    RIEGO_PROGRAMA: TODOS_RIEGO_PROGRAMA.filter(r => enCampo(r.sector)),
    RIEGO_RESUMEN: TODOS_RIEGO_RESUMEN.filter(r => enCampo(r.sector)),
    ETO_MENSUAL: etoMensual,
    CASETAS: TODOS_CASETAS.filter(c => c.campo === campoId),
    LABORES_GANTT: TODOS_LABORES_GANTT.filter(l => enCampo(l.sector)),
    LABORES: TODOS_LABORES.filter(l => enCampo(l.sector)),
    DATOS_SEMANALES: TODOS_DATOS_SEMANALES.filter(d => enCampo(d.sector)),
    RENDIMIENTO: TODOS_RENDIMIENTO.filter(r => enCampo(r.sector)),
  };
}

/* ---------------------------------------------------------------
   HELPERS
----------------------------------------------------------------*/

function moistureColor(pct, rango) {
  if (pct < rango[0]) return T.soil;
  if (pct > rango[1]) return T.water;
  return T.crop;
}

function estadoTag(estado) {
  const map = {
    activo: { bg: T.cropSoft, fg: T.crop, label: "Activo" },
    alerta: { bg: T.alertSoft, fg: T.alert, label: "Alerta" },
    programado: { bg: T.waterSoft, fg: T.water, label: "Programado" },
    detenido: { bg: "#EFEFEF", fg: T.muted, label: "Detenido" },
    urgente: { bg: T.alertSoft, fg: T.alert, label: "Urgente" },
    "en curso": { bg: T.waterSoft, fg: T.water, label: "En curso" },
    pendiente: { bg: "#EFEFEF", fg: T.muted, label: "Pendiente" },
    completada: { bg: T.cropSoft, fg: T.crop, label: "Completada" },
  };
  const s = map[estado] || map.pendiente;
  return (
    <span style={{
      background: s.bg, color: s.fg, fontFamily: "'IBM Plex Mono', monospace",
      fontSize: 11, padding: "3px 9px", borderRadius: 999, fontWeight: 500,
      letterSpacing: 0.2, whiteSpace: "nowrap",
    }}>{s.label}</span>
  );
}

/* ---------------------------------------------------------------
   SIGNATURE ELEMENT — Perfil de humedad de suelo (columna estilo calicata)
----------------------------------------------------------------*/

function PerfilHumedad({ sonda, compact }) {
  const alerta = sonda.perfil.some(p => p.pct < p.rango[0] - 3 || p.pct > p.rango[1] + 3);
  return (
    <div style={{
      background: T.surface, border: `1px solid ${T.line}`, borderRadius: 12,
      padding: compact ? 14 : 18, minWidth: compact ? 150 : 190,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
        <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: T.ink, fontWeight: 500 }}>
          {sonda.id}
        </span>
        {alerta && <AlertTriangle size={13} color={T.alert} />}
      </div>
      <div style={{ display: "flex", gap: 6, height: compact ? 90 : 120, alignItems: "flex-end" }}>
        {sonda.perfil.map((p, i) => {
          const col = moistureColor(p.pct, p.rango);
          const h = Math.max(14, Math.min(100, p.pct * 2.1));
          return (
            <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
              <div style={{
                width: "100%", height: (compact ? 90 : 120), borderRadius: 5,
                background: T.bg, position: "relative", overflow: "hidden",
                border: `1px solid ${T.line}`,
              }}>
                <div style={{
                  position: "absolute", bottom: 0, left: 0, right: 0, height: `${h}%`,
                  background: col, transition: "height .3s",
                }} />
              </div>
              <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, color: T.muted }}>{p.prof}</span>
              <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.ink, fontWeight: 500 }}>{p.pct}%</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------
   LAYOUT PIECES
----------------------------------------------------------------*/

const NAV = [
  { id: "resumen", label: "Resumen", icon: LayoutGrid },
  { id: "sondas", label: "Sondas de humedad", icon: Droplets },
  { id: "clima", label: "Estación climática", icon: CloudSun },
  { id: "riego", label: "Riego automatizado", icon: Gauge },
  { id: "labores", label: "Labores diarias", icon: ClipboardList },
  { id: "aplicaciones", label: "Aplicaciones", icon: Beaker },
  { id: "electricidad", label: "Electricidad", icon: PlugZap },
  { id: "rendimiento", label: "Rendimiento", icon: TrendingUp },
  { id: "graficador", label: "Graficador libre", icon: GitCompare },
];

function KPI({ label, value, unit, tone = "ink", sub }) {
  return (
    <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 12, padding: 16, flex: 1, minWidth: 150 }}>
      <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 12, color: T.muted, marginBottom: 6 }}>{label}</div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
        <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 26, fontWeight: 600, color: T[tone] || T.ink }}>{value}</span>
        {unit && <span style={{ fontSize: 13, color: T.muted, fontFamily: "'IBM Plex Mono', monospace" }}>{unit}</span>}
      </div>
      {sub && <div style={{ fontSize: 11, color: T.muted, marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

function Panel({ title, action, children }) {
  return (
    <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 14, padding: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 15, fontWeight: 600, color: T.ink, margin: 0 }}>{title}</h3>
        {action}
      </div>
      {children}
    </div>
  );
}

/* ---------------------------------------------------------------
   TABS
----------------------------------------------------------------*/

function TabResumen() {
  const { SECTORES, SONDAS, CLIMA_HOY, CLIMA_7D, RIEGO_SECTORES, RIEGO_RESUMEN } = useContext(CampoDataContext);
  const alertas = [
    { text: "SND-02 (Sector 2) bajo el umbral mínimo hace 6 h", tone: "alert" },
    { text: "Válvula Sector 4 detenida — revisar programación", tone: "alert" },
    { text: "Cosecha muestreo Sector 1 agendada 13:00", tone: "water" },
  ];
  const etoSemanal = CLIMA_7D.reduce((a, d) => a + d.et0, 0);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
        <KPI label="ET0 hoy" value={CLIMA_HOY.et0} unit="mm" tone="water" />
        <KPI label="Lámina aplicada — semana" value="83" unit="mm" sub="4 sectores" tone="crop" />
        <KPI label="Humedad media suelo" value="27" unit="%" sub="rango objetivo 24–34%" />
        <KPI label="Tareas activas" value="5" sub="1 urgente" tone="alert" />
        <KPI label="Rendimiento estimado" value="32.2" unit="ton" sub="temporada actual, todos los sectores" tone="crop" />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr", gap: 20 }}>
        <Panel title="Perfil de humedad por sector">
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {SONDAS.map(s => <PerfilHumedad key={s.id} sonda={s} compact />)}
          </div>
        </Panel>
        <Panel title="Alertas y pendientes">
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {alertas.map((a, i) => (
              <div key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                <AlertTriangle size={14} color={T[a.tone]} style={{ marginTop: 2, flexShrink: 0 }} />
                <span style={{ fontSize: 13, color: T.ink, fontFamily: "'Inter', sans-serif" }}>{a.text}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <Panel title="Riego semanal por sector vs. ET0 de estación" action={
        <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.muted }}>
          ET0 semanal: <span style={{ color: T.ink, fontWeight: 500 }}>{etoSemanal.toFixed(1)} mm</span>
        </span>
      }>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", gap: 14, padding: "0 14px 6px", fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, color: T.muted }}>
            <span style={{ width: 150 }}>Sector</span>
            <span style={{ width: 90, textAlign: "right" }}>Eventos</span>
            <span style={{ width: 110, textAlign: "right" }}>Horas totales</span>
            <span style={{ width: 110, textAlign: "right" }}>mm aplicados</span>
            <span style={{ flex: 1 }}>mm aplicados vs. ET0 semanal</span>
            <span style={{ width: 80, textAlign: "right" }}>Cobertura</span>
          </div>
          {RIEGO_SECTORES.map(r => {
            const nombre = SECTORES.find(s => s.id === r.sector)?.nombre;
            const cobertura = Math.round((r.mmSemana / etoSemanal) * 100);
            const tone = cobertura < 70 ? T.alert : cobertura > 130 ? T.water : T.crop;
            return (
              <div key={r.sector} style={{
                display: "flex", alignItems: "center", gap: 14, padding: "10px 14px",
                border: `1px solid ${T.line}`, borderRadius: 10,
              }}>
                <span style={{ width: 150, fontFamily: "'Inter', sans-serif", fontSize: 13, fontWeight: 500, color: T.ink }}>{nombre}</span>
                <span style={{ width: 90, textAlign: "right", fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: T.ink }}>{r.eventosSemana}</span>
                <span style={{ width: 110, textAlign: "right", fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: T.ink }}>{r.horasSemana} h</span>
                <span style={{ width: 110, textAlign: "right", fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: T.ink }}>{r.mmSemana} mm</span>
                <div style={{ flex: 1, position: "relative", height: 8, background: T.bg, borderRadius: 999, overflow: "hidden" }}>
                  <div style={{ height: "100%", borderRadius: 999, background: tone, width: `${Math.min(140, cobertura)}%`, maxWidth: "100%" }} />
                </div>
                <span style={{ width: 80, textAlign: "right", fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, fontWeight: 500, color: tone }}>{cobertura}%</span>
              </div>
            );
          })}
          <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 11, color: T.muted, padding: "2px 14px 0" }}>
            Cobertura = mm aplicados en la semana ÷ ET0 semanal de la estación. Bajo 70% sugiere déficit hídrico, sobre 130% posible sobre-riego.
          </div>
        </div>
      </Panel>

      <Panel title="Totales de riego por sector — temporada">
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", gap: 14, padding: "0 14px 6px", fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, color: T.muted }}>
            <span style={{ width: 160 }}>Centro de gestión</span>
            <span style={{ flex: 1 }}>Sector</span>
            <span style={{ width: 90, textAlign: "right" }}>N° riegos</span>
            <span style={{ width: 90, textAlign: "right" }}>Horas</span>
            <span style={{ width: 90, textAlign: "right" }}>mm</span>
          </div>
          {RIEGO_RESUMEN.map(r => {
            const nombre = SECTORES.find(s => s.id === r.sector)?.nombre || r.sector;
            return (
              <div key={r.sector} style={{
                display: "flex", alignItems: "center", gap: 14, padding: "10px 14px",
                border: `1px solid ${T.line}`, borderRadius: 10,
              }}>
                <span style={{ width: 160, fontFamily: "'Inter', sans-serif", fontSize: 12.5, color: T.muted }}>{r.centro}</span>
                <span style={{ flex: 1, fontFamily: "'Inter', sans-serif", fontSize: 13, fontWeight: 500, color: T.ink }}>{nombre}</span>
                <span style={{ width: 90, textAlign: "right", fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: T.ink }}>{r.temporada.eventos}</span>
                <span style={{ width: 90, textAlign: "right", fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: T.ink }}>{r.temporada.horas} h</span>
                <span style={{ width: 90, textAlign: "right", fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, fontWeight: 500, color: T.ink }}>{r.temporada.mm} mm</span>
              </div>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}

function TabSondas() {
  const { SONDAS, SECTORES } = useContext(CampoDataContext);
  const [sel, setSel] = useState(SONDAS[0]?.id);
  const [rango, setRango] = useState("diario");
  const [umbral, setUmbral] = useState(80);
  const sonda = SONDAS.find(s => s.id === sel) || SONDAS[0];
  if (!sonda) return null;

  const serie = serieSondaPorRango(sonda, rango);
  const infoRango = RANGOS_SONDA[rango];
  const ultimo = serie[serie.length - 1];
  const profundidadesBajoUmbral = sonda.perfil
    .map(p => p.prof)
    .filter(prof => (ultimo[prof] ?? 100) < umbral);

  const inputStyle = {
    fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.ink, background: T.bg,
    border: `1px solid ${T.line}`, borderRadius: 6, padding: "5px 8px",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {profundidadesBajoUmbral.length > 0 && (
        <div style={{ background: T.alertSoft, border: `1px solid ${T.alert}`, borderRadius: 12, padding: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <AlertTriangle size={16} color={T.alert} />
            <span style={{ fontFamily: "'Inter', sans-serif", fontSize: 13, color: T.ink }}>
              <strong>{sonda.id}</strong> está bajo el umbral de riego ({umbral}%) en {profundidadesBajoUmbral.join(", ")}
              — última lectura {profundidadesBajoUmbral.map(prof => `${ultimo[prof]}%`).join(", ")}.
            </span>
          </div>
        </div>
      )}

      <Panel title={`Evolución de humedad por profundidad — ${sonda.id}`} action={
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <select value={sel} onChange={e => setSel(e.target.value)} style={inputStyle}>
            {SONDAS.map(s => (
              <option key={s.id} value={s.id}>{s.id} — {SECTORES.find(sec => sec.id === s.sector)?.nombre}</option>
            ))}
          </select>
          <select value={rango} onChange={e => setRango(e.target.value)} style={inputStyle}>
            {Object.entries(RANGOS_SONDA).map(([key, r]) => <option key={key} value={key}>{r.label}</option>)}
          </select>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.muted }}>
            Umbral de riego
            <input type="number" value={umbral} min={0} max={100}
              onChange={e => setUmbral(Math.max(0, Math.min(100, parseInt(e.target.value) || 0)))}
              style={{ ...inputStyle, width: 56 }} />
            %
          </label>
        </div>
      }>
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={serie}>
            <CartesianGrid stroke={T.line} vertical={false} />
            <XAxis dataKey="hora" tick={{ fontFamily: "IBM Plex Mono", fontSize: 11, fill: T.muted }} axisLine={{ stroke: T.line }}
              label={{ value: infoRango.eje, position: "insideBottom", offset: -6, fontFamily: "Inter", fontSize: 11, fill: T.muted }} />
            <YAxis domain={[0, 100]} tick={{ fontFamily: "IBM Plex Mono", fontSize: 11, fill: T.muted }} axisLine={{ stroke: T.line }} unit="%" />
            <Tooltip contentStyle={{ fontFamily: "Inter", fontSize: 12, border: `1px solid ${T.line}`, borderRadius: 8 }} />
            <Legend wrapperStyle={{ fontFamily: "Inter", fontSize: 12 }} />
            <ReferenceLine y={umbral} stroke={T.alert} strokeDasharray="5 4" strokeWidth={1.5}
              label={{ value: `Umbral ${umbral}%`, position: "insideTopRight", fontFamily: "IBM Plex Mono", fontSize: 10, fill: T.alert }} />
            <Line type="monotone" dataKey="20cm" name="20 cm" stroke={T.soil} strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="40cm" name="40 cm" stroke={T.crop} strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="60cm" name="60 cm" stroke={T.water} strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
        <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 11, color: T.muted, marginTop: 10 }}>
          El aviso de arriba se dispara cuando la última lectura de alguna profundidad cae bajo el umbral de riego
          definido. Cambia el rango (diario/semanal/mensual) para ver la tendencia a distinta escala.
        </div>
      </Panel>
    </div>
  );
}

function TabClima() {
  const { CLIMA_HOY, CLIMA_7D } = useContext(CampoDataContext);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
        <KPI label="Temperatura" value={CLIMA_HOY.temp} unit="°C" tone="soil" />
        <KPI label="Humedad relativa" value={CLIMA_HOY.hr} unit="%" tone="water" />
        <KPI label="Viento" value={CLIMA_HOY.viento} unit="km/h" />
        <KPI label="ET0" value={CLIMA_HOY.et0} unit="mm/día" tone="crop" />
        <KPI label="Precipitación" value={CLIMA_HOY.precip} unit="mm" />
      </div>
      <Panel title="Temperatura y ET0 — últimos 7 días">
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={CLIMA_7D}>
            <CartesianGrid stroke={T.line} vertical={false} />
            <XAxis dataKey="dia" tick={{ fontFamily: "IBM Plex Mono", fontSize: 11, fill: T.muted }} axisLine={{ stroke: T.line }} />
            <YAxis yAxisId="left" tick={{ fontFamily: "IBM Plex Mono", fontSize: 11, fill: T.muted }} axisLine={{ stroke: T.line }} />
            <YAxis yAxisId="right" orientation="right" tick={{ fontFamily: "IBM Plex Mono", fontSize: 11, fill: T.muted }} axisLine={{ stroke: T.line }} />
            <Tooltip contentStyle={{ fontFamily: "Inter", fontSize: 12, border: `1px solid ${T.line}`, borderRadius: 8 }} />
            <Legend wrapperStyle={{ fontFamily: "Inter", fontSize: 12 }} />
            <Line yAxisId="left" type="monotone" dataKey="tmax" name="Temp. máx (°C)" stroke={T.soil} strokeWidth={2} dot={false} />
            <Line yAxisId="left" type="monotone" dataKey="tmin" name="Temp. mín (°C)" stroke={T.muted} strokeWidth={2} dot={false} />
            <Line yAxisId="right" type="monotone" dataKey="et0" name="ET0 (mm)" stroke={T.water} strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </Panel>
      <Panel title="Humedad relativa y viento — últimos 7 días">
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={CLIMA_7D}>
            <CartesianGrid stroke={T.line} vertical={false} />
            <XAxis dataKey="dia" tick={{ fontFamily: "IBM Plex Mono", fontSize: 11, fill: T.muted }} axisLine={{ stroke: T.line }} />
            <YAxis tick={{ fontFamily: "IBM Plex Mono", fontSize: 11, fill: T.muted }} axisLine={{ stroke: T.line }} />
            <Tooltip contentStyle={{ fontFamily: "Inter", fontSize: 12, border: `1px solid ${T.line}`, borderRadius: 8 }} />
            <Legend wrapperStyle={{ fontFamily: "Inter", fontSize: 12 }} />
            <Line type="monotone" dataKey="hr" name="HR (%)" stroke={T.water} strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="viento" name="Viento (km/h)" stroke={T.crop} strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </Panel>
    </div>
  );
}

function rangoAlerta(a) {
  return [+(a.valorBase * (1 - a.tolMin / 100)).toFixed(2), +(a.valorBase * (1 + a.tolMax / 100)).toFixed(2)];
}

function ParamCaseta({ c, alertaPresion, alertaCaudal }) {
  const rangoP = rangoAlerta(alertaPresion);
  const rangoQ = rangoAlerta(alertaCaudal);
  const presionAlerta = c.presion < rangoP[0] || c.presion > rangoP[1];
  const caudalAlerta = c.caudal < rangoQ[0] || c.caudal > rangoQ[1];
  const barra = (valor, rango, alerta, colorOk) => {
    const pct = Math.max(4, Math.min(100, ((valor - 0) / (rango[1] * 1.3)) * 100));
    return (
      <div style={{ height: 6, background: T.bg, borderRadius: 999, overflow: "hidden", position: "relative" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: alerta ? T.alert : colorOk }} />
      </div>
    );
  };
  const enAlerta = (alerta, cfg) => alerta && cfg.activa;
  return (
    <div style={{ border: `1px solid ${T.line}`, borderRadius: 10, padding: "12px 14px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <div>
          <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 13, fontWeight: 500, color: T.ink }}>{c.id}</div>
          <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.muted }}>{c.sectores}</div>
        </div>
        {(enAlerta(presionAlerta, alertaPresion) || enAlerta(caudalAlerta, alertaCaudal)) && (
          <AlertTriangle size={14} color={T.alert} />
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 5, fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.muted }}>
              <Activity size={11} /> Presión
            </span>
            <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: presionAlerta ? T.alert : T.ink, fontWeight: 500 }}>
              {c.presion} bar <span style={{ color: T.muted }}>/ {rangoP[0]}–{rangoP[1]}</span>
            </span>
          </div>
          {barra(c.presion, rangoP, presionAlerta, T.water)}
        </div>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 5, fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.muted }}>
              <Waves size={11} /> Caudal
            </span>
            <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: caudalAlerta ? T.alert : T.ink, fontWeight: 500 }}>
              {c.caudal} m³/h <span style={{ color: T.muted }}>/ {rangoQ[0]}–{rangoQ[1]}</span>
            </span>
          </div>
          {barra(c.caudal, rangoQ, caudalAlerta, T.crop)}
        </div>
      </div>
    </div>
  );
}

function FilaAlerta({ a, valorActual, onActualizar, onToggle }) {
  const rango = rangoAlerta(a);
  const enAlerta = valorActual < rango[0] || valorActual > rango[1];
  const inputStyle = {
    fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, padding: "5px 8px",
    border: `1px solid ${T.line}`, borderRadius: 6, color: T.ink, background: T.bg,
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", border: `1px solid ${T.line}`, borderRadius: 10, flexWrap: "wrap" }}>
      <div style={{ width: 170 }}>
        <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 13, fontWeight: 500, color: T.ink }}>{a.caseta}</div>
        <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.muted }}>{a.parametro} ({a.unidad})</div>
      </div>
      <label style={{ display: "flex", flexDirection: "column", gap: 2, fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, color: T.muted }}>
        Base
        <input type="number" value={a.valorBase} step="0.1"
          onChange={e => onActualizar(a.id, "valorBase", parseFloat(e.target.value) || 0)}
          style={{ ...inputStyle, width: 66 }} />
      </label>
      <label style={{ display: "flex", flexDirection: "column", gap: 2, fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, color: T.muted }}>
        Tol. mín %
        <input type="number" value={a.tolMin}
          onChange={e => onActualizar(a.id, "tolMin", parseFloat(e.target.value) || 0)}
          style={{ ...inputStyle, width: 60 }} />
      </label>
      <label style={{ display: "flex", flexDirection: "column", gap: 2, fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, color: T.muted }}>
        Tol. máx %
        <input type="number" value={a.tolMax}
          onChange={e => onActualizar(a.id, "tolMax", parseFloat(e.target.value) || 0)}
          style={{ ...inputStyle, width: 60 }} />
      </label>
      <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.muted, width: 110 }}>
        Rango: {rango[0]}–{rango[1]}
      </div>
      <button onClick={() => onToggle(a.id)} style={{
        border: "none", cursor: "pointer", borderRadius: 999, padding: "6px 12px",
        fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, fontWeight: 500,
        background: a.activa ? T.cropSoft : "#EFEFEF", color: a.activa ? T.crop : T.muted,
      }}>
        {a.activa ? "Activa" : "Inactiva"}
      </button>
      {a.activa
        ? (enAlerta
            ? <span style={{ display: "flex", alignItems: "center", gap: 4, color: T.alert }}><AlertTriangle size={13} /><span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11 }}>fuera de rango</span></span>
            : <span style={{ display: "flex", alignItems: "center", gap: 4, color: T.crop }}><CheckCircle2 size={13} /><span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11 }}>OK</span></span>)
        : <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.muted }}>sin monitoreo</span>}
    </div>
  );
}

const NOMBRES_DIA = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const NOMBRES_MES_CORTO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/* Los 14 días desde el lunes de la semana actual hasta el domingo de la próxima. */
function diasEstaSemanaYLaQueViene() {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const offsetLunes = (hoy.getDay() + 6) % 7; // Lun=0..Dom=6
  const lunes = new Date(hoy);
  lunes.setDate(hoy.getDate() - offsetLunes);
  return Array.from({ length: 14 }, (_, i) => {
    const d = new Date(lunes);
    d.setDate(lunes.getDate() + i);
    return d;
  });
}

function CalendarioRiego({ SECTORES }) {
  const [plan, setPlan] = useState({});
  const dias = useMemo(() => diasEstaSemanaYLaQueViene(), []);
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const claveDia = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const esHoy = (d) => d.getTime() === hoy.getTime();
  const esFinDeSemana = (d) => [0, 6].includes(d.getDay());

  const actualizarHora = (d, sectorId, campo, valor) => {
    const key = `${claveDia(d)}-${sectorId}`;
    setPlan(prev => ({ ...prev, [key]: { ...prev[key], [campo]: valor } }));
  };

  const thCal = {
    textAlign: "center", padding: "6px 8px", fontFamily: "'IBM Plex Mono', monospace",
    fontSize: 11, color: T.muted, borderBottom: `1px solid ${T.line}`, whiteSpace: "nowrap",
  };
  const tdDia = {
    padding: "4px 10px", fontFamily: "'IBM Plex Mono', monospace", fontSize: 11,
    color: T.ink, borderBottom: `1px solid ${T.line}`, whiteSpace: "nowrap",
  };
  const inputHora = {
    width: 62, fontFamily: "'IBM Plex Mono', monospace", fontSize: 10.5,
    border: "none", background: "transparent", color: T.ink, padding: "1px 2px",
  };

  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th style={{ ...thCal, textAlign: "left" }}>Día</th>
            {SECTORES.map(s => (
              <th key={s.id} style={thCal}>{s.id}<br /><span style={{ fontWeight: 400 }}>inicio / fin</span></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dias.map((d, idx) => (
            <React.Fragment key={claveDia(d)}>
              {idx === 7 && (
                <tr>
                  <td colSpan={SECTORES.length + 1} style={{
                    padding: "5px 10px", fontFamily: "'IBM Plex Mono', monospace", fontSize: 10,
                    color: T.muted, background: T.bg, borderBottom: `1px solid ${T.line}`,
                  }}>
                    PRÓXIMA SEMANA
                  </td>
                </tr>
              )}
              <tr style={{ background: esHoy(d) ? T.cropSoft : esFinDeSemana(d) ? T.bg : "transparent" }}>
                <td style={tdDia}>
                  {String(d.getDate()).padStart(2, "0")}-{NOMBRES_MES_CORTO[d.getMonth()]}{" "}
                  <span style={{ color: T.muted }}>{NOMBRES_DIA[d.getDay()]}</span>
                  {esHoy(d) && <span style={{ color: T.crop, fontWeight: 500 }}> · hoy</span>}
                </td>
                {SECTORES.map(s => {
                  const key = `${claveDia(d)}-${s.id}`;
                  const valor = plan[key] || {};
                  const programado = !!(valor.inicio || valor.fin);
                  return (
                    <td key={s.id} style={{ padding: 2, borderBottom: `1px solid ${T.line}`, textAlign: "center" }}>
                      <div style={{
                        display: "flex", flexDirection: "column", alignItems: "center", gap: 1,
                        border: `1px solid ${programado ? SECTOR_COLOR[s.id] : T.line}`,
                        background: programado ? T.bg : "transparent",
                        borderRadius: 5, padding: "2px 3px",
                      }}>
                        <input
                          type="time" value={valor.inicio || ""}
                          onChange={e => actualizarHora(d, s.id, "inicio", e.target.value)}
                          style={inputHora}
                        />
                        <input
                          type="time" value={valor.fin || ""}
                          onChange={e => actualizarHora(d, s.id, "fin", e.target.value)}
                          style={inputHora}
                        />
                      </div>
                    </td>
                  );
                })}
              </tr>
            </React.Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TabRiego({ alertasConfig, onActualizarAlerta, onToggleAlerta }) {
  const { SECTORES, RIEGO_PROGRAMA, RIEGO_SECTORES, CASETAS, RIEGO_RESUMEN, ETO_MENSUAL } = useContext(CampoDataContext);
  const [mesSeleccionado, setMesSeleccionado] = useState(MESES_RIEGO[MESES_RIEGO.length - 1]);
  const alertaDe = (casetaId, parametro) => alertasConfig.find(a => a.caseta === casetaId && a.parametro === parametro);

  const thStyle = {
    textAlign: "left", padding: "6px 10px", fontFamily: "'IBM Plex Mono', monospace",
    fontSize: 10, color: T.muted, borderBottom: `1px solid ${T.line}`,
  };
  const thSub = { ...thStyle, textAlign: "right", fontSize: 10, paddingTop: 2 };
  const tdStyle = {
    padding: "8px 10px", fontFamily: "'Inter', sans-serif", fontSize: 12.5,
    color: T.ink, borderBottom: `1px solid ${T.line}`,
  };
  const tdNum = { ...tdStyle, textAlign: "right", fontFamily: "'IBM Plex Mono', monospace" };

  const alertasEnPantalla = alertasConfig
    .filter(a => a.activa)
    .map(a => {
      const caseta = CASETAS.find(c => c.id === a.caseta);
      if (!caseta) return null;
      const valorActual = a.parametro === "Presión" ? caseta.presion : caseta.caudal;
      const rango = rangoAlerta(a);
      const fuera = valorActual < rango[0] || valorActual > rango[1];
      return fuera ? { ...a, valorActual, rango } : null;
    })
    .filter(Boolean);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {alertasEnPantalla.length > 0 && (
        <div style={{ background: T.alertSoft, border: `1px solid ${T.alert}`, borderRadius: 12, padding: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <AlertTriangle size={16} color={T.alert} />
            <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 14, fontWeight: 600, color: T.alert }}>
              {alertasEnPantalla.length} parámetro{alertasEnPantalla.length > 1 ? "s" : ""} fuera de rango
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {alertasEnPantalla.map(a => (
              <div key={a.id} style={{ fontFamily: "'Inter', sans-serif", fontSize: 13, color: T.ink }}>
                <strong>{a.caseta}</strong> — {a.parametro} en {a.valorActual} {a.unidad}, fuera del rango {a.rango[0]}–{a.rango[1]} {a.unidad}
              </div>
            ))}
          </div>
        </div>
      )}

      <Panel title="Programa de riego del día por sector">
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {RIEGO_PROGRAMA.map(r => {
            const meta = RIEGO_SECTORES.find(x => x.sector === r.sector);
            const nombre = SECTORES.find(s => s.id === r.sector)?.nombre;
            const pctHoras = Math.round((r.horasAcum / r.horasProg) * 100);
            const pctMm = Math.round((r.mmAcum / r.mmProg) * 100);
            return (
              <div key={r.sector} style={{
                display: "flex", alignItems: "center", gap: 18, padding: "12px 14px",
                border: `1px solid ${T.line}`, borderRadius: 10, flexWrap: "wrap",
              }}>
                <div style={{ width: 30, height: 30, borderRadius: 8, background: T.waterSoft, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  {meta?.estado === "activo"
                    ? <Play size={14} color={T.water} />
                    : meta?.estado === "detenido"
                    ? <Pause size={14} color={T.muted} />
                    : <Clock size={14} color={T.water} />}
                </div>
                <div style={{ minWidth: 150 }}>
                  <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 13, fontWeight: 500, color: T.ink }}>{nombre}</div>
                  <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.muted }}>{r.inicio} – {r.fin}</div>
                </div>
                <div style={{ width: 150 }}>
                  <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.muted, marginBottom: 4 }}>
                    {r.horasAcum} / {r.horasProg} h
                  </div>
                  <div style={{ height: 6, background: T.bg, borderRadius: 999, overflow: "hidden" }}>
                    <div style={{ width: `${Math.min(100, pctHoras)}%`, height: "100%", background: T.water }} />
                  </div>
                </div>
                <div style={{ width: 150 }}>
                  <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.muted, marginBottom: 4 }}>
                    {r.mmAcum} / {r.mmProg} mm
                  </div>
                  <div style={{ height: 6, background: T.bg, borderRadius: 999, overflow: "hidden" }}>
                    <div style={{ width: `${Math.min(100, pctMm)}%`, height: "100%", background: T.crop }} />
                  </div>
                </div>
                {meta && estadoTag(meta.estado)}
              </div>
            );
          })}
        </div>
      </Panel>

      <Panel title="Calendario de riego — esta semana y la próxima">
        <CalendarioRiego SECTORES={SECTORES} />
        <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 11, color: T.muted, marginTop: 10 }}>
          Escribe hora de inicio y fin en el recuadro de cada sector y día para dejar un riego tentativo. Es solo
          planificación en pantalla — no envía órdenes al controlador ni queda guardado al recargar.
        </div>
      </Panel>

      <Panel title="Riego por centro de gestión y sector — semanas del mes, vs. ETo" action={
        <select value={mesSeleccionado} onChange={e => setMesSeleccionado(e.target.value)} style={{
          fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.ink, background: T.bg,
          border: `1px solid ${T.line}`, borderRadius: 6, padding: "5px 8px",
        }}>
          {MESES_RIEGO.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
      }>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 820 }}>
            <thead>
              <tr>
                <th style={thStyle}>Centro de gestión</th>
                <th style={thStyle}>Sector</th>
                <th style={thStyle}>Semana</th>
                <th style={{ ...thStyle, textAlign: "right" }}>N° riegos</th>
                <th style={{ ...thStyle, textAlign: "right" }}>Horas</th>
                <th style={{ ...thStyle, textAlign: "right" }}>mm regados</th>
                <th style={{ ...thStyle, textAlign: "right" }}>mm ETo</th>
                <th style={{ ...thStyle, textAlign: "right" }}>Diferencia</th>
                <th style={{ ...thStyle, textAlign: "right" }}>% reposición ETo</th>
              </tr>
            </thead>
            <tbody>
              {RIEGO_RESUMEN.map(r => {
                const nombre = SECTORES.find(s => s.id === r.sector)?.nombre || r.sector;
                const infoMes = MESES_RIEGO_INFO.find(m => m.label === mesSeleccionado);
                const semanasIso = semanasIsoDelMes(infoMes.year, infoMes.month);
                const semanas = desglosarSemanasDelMes(r.meses[mesSeleccionado], semanasIso);
                const etoMes = ETO_MENSUAL[mesSeleccionado] || 0;
                const etoSemana = semanas.length > 0 ? +(etoMes / semanas.length).toFixed(1) : 0;
                return semanas.map((sem, i) => {
                  const esLarga = i === INDICE_SEMANA_RIEGO_LARGO;
                  const info = esLarga ? conDetalleRiegoLargo(sem) : { ...sem, mmAjustado: sem.mm, detalle: null };
                  const diferencia = +(info.mmAjustado - etoSemana).toFixed(1);
                  const pctReposicion = etoSemana > 0 ? Math.round((info.mmAjustado / etoSemana) * 100) : 0;
                  const tonoPct = pctReposicion < 90 ? T.alert : pctReposicion > 120 ? T.water : T.crop;
                  return (
                    <tr key={`${r.sector}-${sem.semana}`}>
                      {i === 0 && <td rowSpan={semanas.length} style={{ ...tdStyle, verticalAlign: "top" }}>{r.centro}</td>}
                      {i === 0 && <td rowSpan={semanas.length} style={{ ...tdStyle, fontWeight: 500, verticalAlign: "top" }}>{nombre}</td>}
                      <td style={{ ...tdStyle, color: T.muted }}>
                        {sem.semana}
                        {info.detalle && (
                          <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 10.5, color: T.alert, marginTop: 3 }}>
                            incl. 1 riego largo ({info.detalle.horasLargo} h · {info.detalle.mmLargo} mm)
                          </div>
                        )}
                      </td>
                      <td style={tdNum}>{sem.eventos}</td>
                      <td style={tdNum}>{sem.horas} h</td>
                      <td style={tdNum}>{sem.mm} mm</td>
                      <td style={tdNum}>{etoSemana} mm</td>
                      <td style={{ ...tdNum, color: diferencia < 0 ? T.alert : T.crop, fontWeight: 500 }}>
                        {diferencia > 0 ? "+" : ""}{diferencia} mm
                      </td>
                      <td style={{ ...tdNum, color: tonoPct, fontWeight: 500 }}>{pctReposicion}%</td>
                    </tr>
                  );
                });
              })}
            </tbody>
          </table>
        </div>
        <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 11, color: T.muted, marginTop: 10 }}>
          mm ETo se reparte en partes iguales entre las semanas ISO de {mesSeleccionado} a partir del total mensual
          de la estación del campo. % reposición ETo = mm regados ÷ mm ETo × 100 — bajo 90% sugiere déficit (rojo),
          sobre 120% posible sobre-riego (azul). La semana marcada con "riego largo" muestra el detalle real de ese
          riego (el doble de duración de uno normal), pero para el % de reposición se cuenta como un riego normal
          — se usa la mitad del mm que aportó, no el total.
        </div>
      </Panel>

      <Panel title="Parámetros de caseta — presión y caudal">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          {CASETAS.map(c => (
            <ParamCaseta key={c.id} c={c}
              alertaPresion={alertaDe(c.id, "Presión")}
              alertaCaudal={alertaDe(c.id, "Caudal")} />
          ))}
        </div>
      </Panel>

      <Panel title="Configurar alertas de presión y caudal" action={
        <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.muted }}>
          {alertasConfig.filter(a => a.activa).length} activas
        </span>
      }>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {alertasConfig.map(a => {
            const caseta = CASETAS.find(c => c.id === a.caseta);
            const valorActual = a.parametro === "Presión" ? caseta.presion : caseta.caudal;
            return (
              <FilaAlerta key={a.id} a={a} valorActual={valorActual} onActualizar={onActualizarAlerta} onToggle={onToggleAlerta} />
            );
          })}
        </div>
        <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 11, color: T.muted, marginTop: 10 }}>
          El rango válido se calcula como valor base ± tolerancia. Cuando una lectura sale del rango y la alerta
          está activa, aparece arriba en este mismo módulo.
        </div>
      </Panel>

      <Panel title="Nota de integración">
        <p style={{ fontFamily: "'Inter', sans-serif", fontSize: 13, color: T.muted, lineHeight: 1.6, margin: 0 }}>
          Este panel muestra datos de ejemplo. Para conectar el controlador real se necesita el endpoint o protocolo
          del automatismo (API REST, Modbus, webhook) para leer estado de válvulas y presión/caudal de caseta,
          reemplazando esta vista por lecturas en vivo que alimenten las alertas en pantalla.
        </p>
      </Panel>
    </div>
  );
}

const GANTT_INICIO = 6;
const GANTT_FIN = 19;
const GANTT_HORAS = GANTT_FIN - GANTT_INICIO;

function pctEje(h) {
  return Math.max(0, Math.min(100, ((h - GANTT_INICIO) / GANTT_HORAS) * 100));
}

function GanttRow({ l }) {
  const { SECTORES } = useContext(CampoDataContext);
  const noIniciada = l.inicioReal === null;
  const rendimiento = !noIniciada && l.durReal > 0 ? Math.round((l.durProg / l.durReal) * 100) : null;
  const colorBarra = l.avance === 100 ? T.crop : l.avance > 0 ? T.water : T.line;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "9px 0", borderBottom: `1px solid ${T.line}` }}>
      <div style={{ width: 190, flexShrink: 0 }}>
        <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 13, fontWeight: 500, color: T.ink }}>{l.tarea}</div>
        <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.muted }}>
          {l.cuadrilla} · {SECTORES.find(s => s.id === l.sector)?.id}
        </div>
      </div>
      <div style={{ flex: 1, position: "relative", height: 30 }}>
        {/* Planificado */}
        <div style={{
          position: "absolute", top: 4, height: 8, borderRadius: 4,
          left: `${pctEje(l.inicioProg)}%`, width: `${pctEje(l.inicioProg + l.durProg) - pctEje(l.inicioProg)}%`,
          border: `1.5px dashed ${T.muted}`, background: "transparent",
        }} />
        {/* Real */}
        {!noIniciada && (
          <div style={{
            position: "absolute", top: 16, height: 10, borderRadius: 5,
            left: `${pctEje(l.inicioReal)}%`, width: `${Math.max(2, pctEje(l.inicioReal + l.durReal) - pctEje(l.inicioReal))}%`,
            background: colorBarra,
          }} />
        )}
      </div>
      <div style={{ width: 64, textAlign: "right", fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.ink, fontWeight: 500 }}>
        {l.avance}%
      </div>
      <div style={{ width: 66, textAlign: "right" }}>
        {rendimiento !== null
          ? <span style={{
              fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, fontWeight: 500,
              color: rendimiento >= 100 ? T.crop : T.alert,
            }}>{rendimiento}%</span>
          : <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.muted }}>—</span>}
      </div>
    </div>
  );
}

function CartaGantt() {
  const { LABORES_GANTT } = useContext(CampoDataContext);
  const ticks = [6, 8, 10, 12, 14, 16, 18];
  return (
    <div>
      <div style={{ display: "flex", gap: 14, marginBottom: 8 }}>
        <div style={{ width: 190, flexShrink: 0 }} />
        <div style={{ flex: 1, position: "relative", height: 16 }}>
          {ticks.map(h => (
            <span key={h} style={{
              position: "absolute", left: `${pctEje(h)}%`, transform: "translateX(-50%)",
              fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, color: T.muted,
            }}>{String(h).padStart(2, "0")}:00</span>
          ))}
        </div>
        <div style={{ width: 64, textAlign: "right", fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, color: T.muted }}>Avance</div>
        <div style={{ width: 66, textAlign: "right", fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, color: T.muted }}>Rendim.</div>
      </div>
      {LABORES_GANTT.map(l => <GanttRow key={l.id} l={l} />)}
      <div style={{ display: "flex", gap: 18, marginTop: 12 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: "'Inter', sans-serif", fontSize: 11, color: T.muted }}>
          <span style={{ width: 16, height: 0, borderTop: `1.5px dashed ${T.muted}` }} /> Planificado
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: "'Inter', sans-serif", fontSize: 11, color: T.muted }}>
          <span style={{ width: 16, height: 8, borderRadius: 4, background: T.crop }} /> Ejecutado
        </span>
        <span style={{ fontFamily: "'Inter', sans-serif", fontSize: 11, color: T.muted }}>
          Rendimiento = horas planificadas / horas reales
        </span>
      </div>
    </div>
  );
}

function TabLabores() {
  const { LABORES, SECTORES } = useContext(CampoDataContext);
  const [filtro, setFiltro] = useState("todas");
  const estados = ["todas", "urgente", "en curso", "pendiente", "completada"];
  const filtradas = filtro === "todas" ? LABORES : LABORES.filter(l => l.estado === filtro);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <Panel title="Labores del día" action={
        <div style={{ display: "flex", gap: 6 }}>
          {estados.map(e => (
            <button key={e} onClick={() => setFiltro(e)} style={{
              border: "none", cursor: "pointer", borderRadius: 999, padding: "5px 11px",
              fontFamily: "'IBM Plex Mono', monospace", fontSize: 11,
              background: filtro === e ? T.ink : T.bg,
              color: filtro === e ? "#fff" : T.muted,
            }}>{e}</button>
          ))}
        </div>
      }>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {filtradas.map(l => (
            <div key={l.id} style={{
              display: "flex", alignItems: "center", gap: 14, padding: "11px 14px",
              border: `1px solid ${T.line}`, borderRadius: 10,
            }}>
              <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.muted, width: 42 }}>{l.hora}</span>
              <div style={{ flex: 1, minWidth: 160 }}>
                <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 13, fontWeight: 500, color: T.ink }}>{l.tarea}</div>
                <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 12, color: T.muted }}>
                  {SECTORES.find(s => s.id === l.sector)?.nombre} · {l.cuadrilla}
                </div>
              </div>
              {estadoTag(l.estado)}
              <ChevronRight size={15} color={T.muted} />
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Carta Gantt — planificado vs. ejecutado">
        <CartaGantt />
      </Panel>
    </div>
  );
}

function TabAplicaciones({ aplicaciones, inventario, onRegistrar }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <Panel title="Programa de aplicaciones vs. registro real">
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", gap: 12, padding: "0 14px 4px", fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, color: T.muted }}>
            <span style={{ width: 60 }}>Fecha</span>
            <span style={{ width: 60 }}>Sector</span>
            <span style={{ flex: 1 }}>Producto</span>
            <span style={{ width: 90 }}>Tipo</span>
            <span style={{ width: 90, textAlign: "right" }}>Dosis prog.</span>
            <span style={{ width: 100 }} />
          </div>
          {aplicaciones.map(a => (
            <div key={a.id} style={{
              display: "flex", alignItems: "center", gap: 12, padding: "10px 14px",
              border: `1px solid ${T.line}`, borderRadius: 10,
            }}>
              <span style={{ width: 60, fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.muted }}>{a.fecha}</span>
              <span style={{ width: 60, fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.ink }}>{a.sector}</span>
              <span style={{ flex: 1, fontFamily: "'Inter', sans-serif", fontSize: 13, color: T.ink, fontWeight: 500 }}>{a.producto}</span>
              <span style={{ width: 90, fontFamily: "'Inter', sans-serif", fontSize: 12, color: T.muted }}>{a.tipo}</span>
              <span style={{ width: 90, textAlign: "right", fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: T.ink }}>{a.dosisProg} {a.unidad}</span>
              <div style={{ width: 100, display: "flex", justifyContent: "flex-end" }}>
                {a.estado === "aplicada"
                  ? estadoTag("completada")
                  : (
                    <button onClick={() => onRegistrar(a.id)} style={{
                      display: "flex", alignItems: "center", gap: 5, border: "none", cursor: "pointer",
                      background: T.cropSoft, color: T.crop, borderRadius: 999, padding: "5px 10px",
                      fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, fontWeight: 500,
                    }}>
                      <CheckCircle2 size={12} /> Registrar
                    </button>
                  )}
              </div>
            </div>
          ))}
          <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 11, color: T.muted, padding: "2px 14px 0" }}>
            Registrar una aplicación la marca como aplicada y descuenta la dosis programada del inventario de bodega.
          </div>
        </div>
      </Panel>

      <Panel title="Inventario de bodega">
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {inventario.map(p => {
            const pct = Math.min(100, (p.stock / (p.stockMin * 3)) * 100);
            const bajo = p.stock < p.stockMin;
            return (
              <div key={p.id} style={{
                display: "flex", alignItems: "center", gap: 16, padding: "10px 14px",
                border: `1px solid ${T.line}`, borderRadius: 10,
              }}>
                <div style={{ width: 30, height: 30, borderRadius: 8, background: bajo ? T.alertSoft : T.cropSoft, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <Boxes size={14} color={bajo ? T.alert : T.crop} />
                </div>
                <div style={{ width: 190 }}>
                  <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 13, fontWeight: 500, color: T.ink }}>{p.producto}</div>
                  <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, color: T.muted }}>Mínimo: {p.stockMin} {p.unidad}</div>
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ height: 8, background: T.bg, borderRadius: 999, overflow: "hidden" }}>
                    <div style={{ width: `${pct}%`, height: "100%", background: bajo ? T.alert : T.crop }} />
                  </div>
                </div>
                <span style={{ width: 90, textAlign: "right", fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, fontWeight: 500, color: bajo ? T.alert : T.ink }}>
                  {p.stock} {p.unidad}
                </span>
                {bajo && <AlertTriangle size={14} color={T.alert} />}
              </div>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}

function TabElectricidad({ consumos, onAgregar }) {
  const { SECTORES } = useContext(CampoDataContext);
  const opcionesSector = [...SECTORES.map(s => s.id), "General"];
  const [equipo, setEquipo] = useState(EQUIPOS_ELECTRICOS[0]);
  const [sector, setSector] = useState(opcionesSector[0]);
  const [kwh, setKwh] = useState("");

  const totalSemana = consumos.reduce((a, c) => a + c.kwh, 0);
  const porEquipo = EQUIPOS_ELECTRICOS.map(eq => ({
    equipo: eq, kwh: consumos.filter(c => c.equipo === eq).reduce((a, c) => a + c.kwh, 0),
  })).filter(e => e.kwh > 0);
  const porSector = opcionesSector.map(sec => ({
    sector: sec, kwh: consumos.filter(c => c.sector === sec).reduce((a, c) => a + c.kwh, 0),
  })).filter(s => s.kwh > 0);

  const inputStyle = {
    fontFamily: "'Inter', sans-serif", fontSize: 12, padding: "7px 10px",
    border: `1px solid ${T.line}`, borderRadius: 8, color: T.ink, background: T.bg,
  };

  const enviar = () => {
    const valor = parseFloat(kwh);
    if (!valor || valor <= 0) return;
    onAgregar({ id: Date.now(), equipo, sector, kwh: valor, fecha: "Hoy" });
    setKwh("");
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
        <KPI label="Consumo total — semana" value={totalSemana} unit="kWh" tone="soil" />
        <KPI label="Registros cargados" value={consumos.length} />
        <KPI label="Mayor consumo por sector" value={porSector.sort((a, b) => b.kwh - a.kwh)[0]?.sector || "—"} />
      </div>

      <Panel title="Cargar consumo de equipo">
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <select value={equipo} onChange={e => setEquipo(e.target.value)} style={inputStyle}>
            {EQUIPOS_ELECTRICOS.map(eq => <option key={eq} value={eq}>{eq}</option>)}
          </select>
          <select value={sector} onChange={e => setSector(e.target.value)} style={inputStyle}>
            {opcionesSector.map(sec => <option key={sec} value={sec}>{sec}</option>)}
          </select>
          <input type="number" placeholder="kWh" value={kwh} onChange={e => setKwh(e.target.value)} style={{ ...inputStyle, width: 90 }} />
          <button onClick={enviar} style={{
            display: "flex", alignItems: "center", gap: 6, border: "none", cursor: "pointer",
            background: T.ink, color: "#fff", borderRadius: 8, padding: "8px 14px",
            fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, fontWeight: 500,
          }}>
            <Plus size={13} /> Agregar
          </button>
        </div>
      </Panel>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
        <Panel title="Consumo por equipo (kWh)">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={porEquipo}>
              <CartesianGrid stroke={T.line} vertical={false} />
              <XAxis dataKey="equipo" tick={{ fontFamily: "IBM Plex Mono", fontSize: 10, fill: T.muted }} axisLine={{ stroke: T.line }} interval={0} angle={-15} textAnchor="end" height={50} />
              <YAxis tick={{ fontFamily: "IBM Plex Mono", fontSize: 11, fill: T.muted }} axisLine={{ stroke: T.line }} />
              <Tooltip contentStyle={{ fontFamily: "Inter", fontSize: 12, border: `1px solid ${T.line}`, borderRadius: 8 }} />
              <Bar dataKey="kwh" fill={T.soil} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Panel>
        <Panel title="Consumo por sector de riego (kWh)">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={porSector}>
              <CartesianGrid stroke={T.line} vertical={false} />
              <XAxis dataKey="sector" tick={{ fontFamily: "IBM Plex Mono", fontSize: 11, fill: T.muted }} axisLine={{ stroke: T.line }} />
              <YAxis tick={{ fontFamily: "IBM Plex Mono", fontSize: 11, fill: T.muted }} axisLine={{ stroke: T.line }} />
              <Tooltip contentStyle={{ fontFamily: "Inter", fontSize: 12, border: `1px solid ${T.line}`, borderRadius: 8 }} />
              <Bar dataKey="kwh" fill={T.water} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Panel>
      </div>

      <Panel title="Registros recientes">
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {[...consumos].reverse().slice(0, 8).map(c => (
            <div key={c.id} style={{ display: "flex", gap: 14, padding: "8px 12px", borderBottom: `1px solid ${T.line}`, fontFamily: "'IBM Plex Mono', monospace", fontSize: 12 }}>
              <span style={{ width: 44, color: T.muted }}>{c.fecha}</span>
              <span style={{ flex: 1, color: T.ink }}>{c.equipo}</span>
              <span style={{ width: 60, color: T.muted }}>{c.sector}</span>
              <span style={{ width: 70, textAlign: "right", color: T.ink, fontWeight: 500 }}>{c.kwh} kWh</span>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function TabGraficador() {
  const { SECTORES, DATOS_SEMANALES } = useContext(CampoDataContext);
  const [modo, setModo] = useState("dispersion");
  const [ejeX, setEjeX] = useState("m3Agua");
  const [ejeY, setEjeY] = useState("kgProduccion");
  const [sectorFiltro, setSectorFiltro] = useState("todos");

  const inputStyle = {
    fontFamily: "'Inter', sans-serif", fontSize: 12, padding: "7px 10px",
    border: `1px solid ${T.line}`, borderRadius: 8, color: T.ink, background: T.bg,
  };

  const datos = sectorFiltro === "todos" ? DATOS_SEMANALES : DATOS_SEMANALES.filter(d => d.sector === sectorFiltro);
  const metaX = METRICAS_GRAFICADOR.find(m => m.key === ejeX);
  const metaY = METRICAS_GRAFICADOR.find(m => m.key === ejeY);

  const porSectorScatter = SECTORES.map(s => ({
    sector: s.id,
    puntos: datos.filter(d => d.sector === s.id).map(d => ({ x: d[ejeX], y: d[ejeY], semana: d.semana })),
  })).filter(s => s.puntos.length > 0);

  const semanas = [...new Set(DATOS_SEMANALES.map(d => d.semana))];
  const tendencia = semanas.map(sem => {
    const filas = datos.filter(d => d.semana === sem);
    return {
      semana: sem,
      [ejeX]: filas.reduce((a, f) => a + f[ejeX], 0),
      [ejeY]: filas.reduce((a, f) => a + f[ejeY], 0),
    };
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <Panel title="Graficador libre">
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 18 }}>
          <select value={modo} onChange={e => setModo(e.target.value)} style={inputStyle}>
            <option value="dispersion">Dispersión (correlación)</option>
            <option value="tendencia">Tendencia semanal</option>
          </select>
          <select value={ejeX} onChange={e => setEjeX(e.target.value)} style={inputStyle}>
            {METRICAS_GRAFICADOR.map(m => <option key={m.key} value={m.key}>Eje X: {m.label}</option>)}
          </select>
          <select value={ejeY} onChange={e => setEjeY(e.target.value)} style={inputStyle}>
            {METRICAS_GRAFICADOR.map(m => <option key={m.key} value={m.key}>Eje Y: {m.label}</option>)}
          </select>
          {modo === "dispersion" && (
            <select value={sectorFiltro} onChange={e => setSectorFiltro(e.target.value)} style={inputStyle}>
              <option value="todos">Todos los sectores</option>
              {SECTORES.map(s => <option key={s.id} value={s.id}>{s.id}</option>)}
            </select>
          )}
        </div>

        {modo === "dispersion" ? (
          <ResponsiveContainer width="100%" height={340}>
            <ScatterChart>
              <CartesianGrid stroke={T.line} />
              <XAxis type="number" dataKey="x" name={metaX.label} unit={` ${metaX.unidad}`}
                tick={{ fontFamily: "IBM Plex Mono", fontSize: 11, fill: T.muted }} axisLine={{ stroke: T.line }}
                label={{ value: metaX.label, position: "insideBottom", offset: -6, fontFamily: "Inter", fontSize: 12, fill: T.muted }} />
              <YAxis type="number" dataKey="y" name={metaY.label} unit={` ${metaY.unidad}`}
                tick={{ fontFamily: "IBM Plex Mono", fontSize: 11, fill: T.muted }} axisLine={{ stroke: T.line }}
                label={{ value: metaY.label, angle: -90, position: "insideLeft", fontFamily: "Inter", fontSize: 12, fill: T.muted }} />
              <Tooltip cursor={{ strokeDasharray: "3 3" }} contentStyle={{ fontFamily: "Inter", fontSize: 12, border: `1px solid ${T.line}`, borderRadius: 8 }} />
              <Legend wrapperStyle={{ fontFamily: "Inter", fontSize: 12 }} />
              {porSectorScatter.map(s => (
                <Scatter key={s.sector} name={s.sector} data={s.puntos} fill={SECTOR_COLOR[s.sector]} />
              ))}
            </ScatterChart>
          </ResponsiveContainer>
        ) : (
          <ResponsiveContainer width="100%" height={340}>
            <LineChart data={tendencia}>
              <CartesianGrid stroke={T.line} vertical={false} />
              <XAxis dataKey="semana" tick={{ fontFamily: "IBM Plex Mono", fontSize: 11, fill: T.muted }} axisLine={{ stroke: T.line }} />
              <YAxis yAxisId="left" tick={{ fontFamily: "IBM Plex Mono", fontSize: 11, fill: T.muted }} axisLine={{ stroke: T.line }} />
              <YAxis yAxisId="right" orientation="right" tick={{ fontFamily: "IBM Plex Mono", fontSize: 11, fill: T.muted }} axisLine={{ stroke: T.line }} />
              <Tooltip contentStyle={{ fontFamily: "Inter", fontSize: 12, border: `1px solid ${T.line}`, borderRadius: 8 }} />
              <Legend wrapperStyle={{ fontFamily: "Inter", fontSize: 12 }} />
              <Line yAxisId="left" type="monotone" dataKey={ejeX} name={metaX.label} stroke={T.water} strokeWidth={2} dot={{ r: 3 }} />
              <Line yAxisId="right" type="monotone" dataKey={ejeY} name={metaY.label} stroke={T.crop} strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        )}
        <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 11, color: T.muted, marginTop: 10 }}>
          Datos de ejemplo agregados por semana y sector (riego, cosecha, electricidad). En dispersión cada punto es
          una combinación sector–semana; en tendencia se suman todos los sectores filtrados por semana.
        </div>
      </Panel>
    </div>
  );
}

function TabRendimiento() {
  const { RENDIMIENTO } = useContext(CampoDataContext);
  const total = RENDIMIENTO.reduce((a, r) => a + r.actual, 0);
  const totalAnt = RENDIMIENTO.reduce((a, r) => a + r.anterior, 0);
  const delta = (((total - totalAnt) / totalAnt) * 100).toFixed(1);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
        <KPI label="Rendimiento total temporada" value={total.toFixed(1)} unit="ton" tone="crop" />
        <KPI label="Variación vs. temporada anterior" value={`${delta > 0 ? "+" : ""}${delta}`} unit="%" tone={delta >= 0 ? "crop" : "alert"} />
        <KPI label="Superficie productiva" value="24.6" unit="ha" />
      </div>
      <Panel title="Rendimiento por sector — actual vs. temporada anterior (ton)">
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={RENDIMIENTO}>
            <CartesianGrid stroke={T.line} vertical={false} />
            <XAxis dataKey="sector" tick={{ fontFamily: "IBM Plex Mono", fontSize: 11, fill: T.muted }} axisLine={{ stroke: T.line }} />
            <YAxis tick={{ fontFamily: "IBM Plex Mono", fontSize: 11, fill: T.muted }} axisLine={{ stroke: T.line }} />
            <Tooltip contentStyle={{ fontFamily: "Inter", fontSize: 12, border: `1px solid ${T.line}`, borderRadius: 8 }} />
            <Legend wrapperStyle={{ fontFamily: "Inter", fontSize: 12 }} />
            <Bar dataKey="anterior" name="Temporada anterior" fill={T.soilSoft} radius={[4, 4, 0, 0]} />
            <Bar dataKey="actual" name="Temporada actual" fill={T.crop} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </Panel>
    </div>
  );
}

/* ---------------------------------------------------------------
   ROOT
----------------------------------------------------------------*/

function EmptyCampoState({ nombre }) {
  return (
    <div style={{
      background: T.surface, border: `1px dashed ${T.line}`, borderRadius: 14,
      padding: 40, textAlign: "center", display: "flex", flexDirection: "column",
      alignItems: "center", gap: 10,
    }}>
      <Sprout size={26} color={T.muted} />
      <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 16, color: T.ink, margin: 0 }}>
        {nombre} todavía no tiene datos conectados
      </h3>
      <p style={{ fontFamily: "'Inter', sans-serif", fontSize: 13, color: T.muted, maxWidth: 420, margin: 0 }}>
        Este campo está creado en la plataforma pero aún no tiene sectores, sondas ni estación
        asociados. Se completa igual que los demás — dando de alta sus sectores y conectando
        DropControl / WiseConn e ICC PRO para este predio.
      </p>
    </div>
  );
}

export default function RiegoDashboard() {
  const [campoId, setCampoId] = useState(CAMPOS[0].id);
  const [tab, setTab] = useState("resumen");
  const [aplicaciones, setAplicaciones] = useState(PROGRAMA_APLICACIONES_INICIAL);
  const [inventario, setInventario] = useState(INVENTARIO_INICIAL);
  const [consumos, setConsumos] = useState(CONSUMOS_INICIALES);
  const [alertasConfig, setAlertasConfig] = useState(ALERTAS_CONFIG_INICIAL);

  const campoActual = CAMPOS.find(c => c.id === campoId);
  const idsSectorCampo = CAMPO_SECTOR_IDS[campoId] || [];
  const datosCampo = useMemo(() => datosParaCampo(campoId), [campoId]);

  const aplicacionesCampo = aplicaciones.filter(a => idsSectorCampo.includes(a.sector));
  const inventarioCampo = inventario.filter(p => p.campo === campoId);
  const consumosCampo = consumos.filter(c => c.campo === campoId);
  const alertasCampo = alertasConfig.filter(a => a.campo === campoId);

  const registrarAplicacion = (id) => {
    setAplicaciones(prev => prev.map(a => a.id === id ? { ...a, estado: "aplicada" } : a));
    const app = aplicaciones.find(a => a.id === id);
    if (!app) return;
    setInventario(prev => prev.map(p => p.producto === app.producto
      ? { ...p, stock: Math.max(0, +(p.stock - app.dosisProg).toFixed(1)) }
      : p));
  };

  const agregarConsumo = (registro) => setConsumos(prev => [...prev, { ...registro, campo: campoId }]);

  const actualizarAlerta = (id, campo, valor) =>
    setAlertasConfig(prev => prev.map(a => a.id === id ? { ...a, [campo]: valor } : a));

  const toggleAlerta = (id) =>
    setAlertasConfig(prev => prev.map(a => a.id === id ? { ...a, activa: !a.activa } : a));

  const content = useMemo(() => {
    if (!campoActual.conDatos) return <EmptyCampoState nombre={campoActual.nombre} />;
    switch (tab) {
      case "resumen": return <TabResumen key={campoId} />;
      case "sondas": return <TabSondas key={campoId} />;
      case "clima": return <TabClima key={campoId} />;
      case "riego": return <TabRiego key={campoId} alertasConfig={alertasCampo} onActualizarAlerta={actualizarAlerta} onToggleAlerta={toggleAlerta} />;
      case "labores": return <TabLabores key={campoId} />;
      case "aplicaciones": return <TabAplicaciones key={campoId} aplicaciones={aplicacionesCampo} inventario={inventarioCampo} onRegistrar={registrarAplicacion} />;
      case "electricidad": return <TabElectricidad key={campoId} consumos={consumosCampo} onAgregar={agregarConsumo} />;
      case "rendimiento": return <TabRendimiento key={campoId} />;
      case "graficador": return <TabGraficador key={campoId} />;
      default: return null;
    }
  }, [tab, campoId, campoActual, aplicaciones, inventario, consumos, alertasConfig]);

  return (
    <CampoDataContext.Provider value={datosCampo}>
    <div style={{ background: T.bg, minHeight: "100vh", fontFamily: "'Inter', sans-serif" }}>
      <style>{FONT_IMPORT}</style>
      <div style={{ display: "flex" }}>
        {/* Sidebar */}
        <aside style={{
          width: 210, flexShrink: 0, background: T.surface, borderRight: `1px solid ${T.line}`,
          minHeight: "100vh", padding: "20px 12px", display: "flex", flexDirection: "column", gap: 4,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px 14px" }}>
            <Sprout size={20} color={T.crop} />
            <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 600, fontSize: 15, color: T.ink }}>AgroRiego</span>
          </div>

          <div style={{ padding: "0 10px 14px" }}>
            <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, color: T.muted, marginBottom: 6 }}>CAMPO</div>
            <select value={campoId} onChange={e => { setCampoId(e.target.value); setTab("resumen"); }} style={{
              width: "100%", fontFamily: "'Inter', sans-serif", fontWeight: 600, fontSize: 13,
              color: T.ink, background: T.bg, border: `1px solid ${T.line}`, borderRadius: 8, padding: "8px 10px",
            }}>
              {CAMPOS.map(c => (
                <option key={c.id} value={c.id}>{c.nombre}{!c.conDatos ? " (sin datos)" : ""}</option>
              ))}
            </select>
          </div>

          <div style={{ height: 1, background: T.line, margin: "0 10px 8px" }} />

          {NAV.map(n => {
            const Icon = n.icon;
            const active = tab === n.id;
            return (
              <button key={n.id} onClick={() => setTab(n.id)} style={{
                display: "flex", alignItems: "center", gap: 10, border: "none", cursor: "pointer",
                background: active ? T.cropSoft : "transparent", color: active ? T.crop : T.muted,
                padding: "10px 12px", borderRadius: 9, fontFamily: "'Inter', sans-serif",
                fontSize: 13, fontWeight: active ? 600 : 500, textAlign: "left",
              }}>
                <Icon size={16} />
                {n.label}
              </button>
            );
          })}
        </aside>

        {/* Main */}
        <main style={{ flex: 1, padding: "24px 32px", maxWidth: 1180 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 22 }}>
            <div>
              <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: T.muted, marginBottom: 4 }}>
                {campoActual.nombre} · {datosCampo.SECTORES.reduce((a, s) => a + s.hectareas, 0).toFixed(1)} ha
              </div>
              <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 24, fontWeight: 700, color: T.ink, margin: 0 }}>
                {NAV.find(n => n.id === tab)?.label}
              </h1>
            </div>
            {campoActual.conDatos && (
              <div style={{
                display: "flex", alignItems: "center", gap: 10, background: T.surface,
                border: `1px solid ${T.line}`, borderRadius: 999, padding: "7px 14px",
              }}>
                <Thermometer size={14} color={T.soil} />
                <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: T.ink }}>{datosCampo.CLIMA_HOY.temp}°C</span>
                <Wind size={14} color={T.water} />
                <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: T.ink }}>{datosCampo.CLIMA_HOY.viento} km/h</span>
                <CloudRain size={14} color={T.muted} />
                <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: T.ink }}>{datosCampo.CLIMA_HOY.precip} mm</span>
              </div>
            )}
          </div>
          {content}
        </main>
      </div>
    </div>
    </CampoDataContext.Provider>
  );
}
