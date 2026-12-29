/**
 * Validadores de `class-validator` para las formas que el contrato repite
 * mucho y que sus decoradores estándar no cubren directo: fechas civiles
 * `YYYY-MM-DD`, y los `Record<bloqueId|sector, ...>` de tamaño dinámico
 * (`horas`, `origen`, `horasDisponiblesPorSector`, `riegoLargoDia`,
 * `anotaciones`) — `class-validator` valida bien objetos con propiedades
 * fijas (`@ValidateNested` + `@Type`), pero estos son diccionarios cuyas
 * claves son ids de bloque/sector, no conocidas de antemano.
 */
import { registerDecorator, type ValidationArguments, type ValidationOptions } from "class-validator";
import { esFechaIsoValida } from "../../lib/fecha";

const HORAS_MAX = 24;

function validador(name: string, validate: (v: unknown) => boolean, mensaje: string) {
  return (options?: ValidationOptions): PropertyDecorator =>
    (obj: object, propertyName: string | symbol) => {
      registerDecorator({
        name,
        target: obj.constructor,
        propertyName: propertyName as string,
        options,
        validator: {
          validate,
          defaultMessage: () => mensaje,
        },
      });
    };
}

/** `Object.values` tipado sobre `unknown` sin que TS degrade el resultado a `{}[]`. */
function valoresDe(v: unknown): unknown[] {
  return Object.values(v as Record<string, unknown>);
}

function esObjetoPlano(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function esNumeroFinitoONull(v: unknown): v is number | null {
  return v === null || (typeof v === "number" && Number.isFinite(v));
}

function esArrayDe7(v: unknown, item: (x: unknown) => boolean): boolean {
  return Array.isArray(v) && v.length === 7 && (v as unknown[]).every(item);
}

/** `YYYY-MM-DD`, fecha civil real (rechaza 2024-02-30, mes 13, etc). */
/** Años que la app puede manejar: fuera de este rango (p. ej. 9999-12-31) el cálculo de semanas desbordaba (500). */
const ANIO_MIN = 1990;
const ANIO_MAX = 2100;
export const IsIsoDate = validador(
  "isIsoDate",
  (v) => esFechaIsoValida(v) && Number(v.slice(0, 4)) >= ANIO_MIN && Number(v.slice(0, 4)) <= ANIO_MAX,
  `debe ser una fecha YYYY-MM-DD válida (años ${ANIO_MIN}–${ANIO_MAX})`,
);

/** Array de exactamente 7 posiciones (lun→dom), cada una `null` o número finito. */
export const Is7ArrayNullableNumber = validador(
  "is7ArrayNullableNumber",
  (v) => esArrayDe7(v, esNumeroFinitoONull),
  "debe ser un array de 7 posiciones, cada una número o null",
);

/** Igual, pero además exige `>= 0` (ETo, lluvia, caudales: no negativos). */
export const Is7ArrayNullableNumberNoNegativo = validador(
  "is7ArrayNullableNumberNoNegativo",
  (v) => esArrayDe7(v, (x) => esNumeroFinitoONull(x) && (x === null || x >= 0)),
  "debe ser un array de 7 posiciones, cada una número >= 0 o null",
);

/** `Record<string, (number|null)[7]>` — ej. `horas`, `horasDisponiblesPorSector`. Horas: 0-24. */
export const IsRecordOf7NullableHoras = validador(
  "isRecordOf7NullableHoras",
  (v) =>
    esObjetoPlano(v) &&
    valoresDe(v).every((fila) =>
      esArrayDe7(fila, (x) => esNumeroFinitoONull(x) && (x === null || (x >= 0 && x <= HORAS_MAX))),
    ),
  `debe ser un objeto cuyos valores sean arrays de 7 horas (0-${HORAS_MAX}) o null`,
);

/** `Record<string, (OrigenCelda|null)[7]>` — `origen`. */
export const IsRecordOf7Origen = validador(
  "isRecordOf7Origen",
  (v) =>
    esObjetoPlano(v) &&
    valoresDe(v).every((fila) => esArrayDe7(fila, (x) => x === null || x === "auto" || x === "manual")),
  'debe ser un objeto cuyos valores sean arrays de 7 ("auto"|"manual"|null)',
);

/** `Record<string, number|null>` — ej. `riegoLargoDia` (índice 0-6 o null). */
export const IsRecordOfNullableDiaIndex = validador(
  "isRecordOfNullableDiaIndex",
  (v) =>
    esObjetoPlano(v) &&
    valoresDe(v).every((x) => x === null || (typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 6)),
  "debe ser un objeto cuyos valores sean un índice de día (0-6) o null",
);

/**
 * En el campo `hasta` de un DTO: exige `hasta >= <otherProperty>` (ej.
 * `desde`) cuando AMBOS vienen presentes — comparar strings `YYYY-MM-DD`
 * funciona directo (orden lexicográfico = orden cronológico). Si alguno de
 * los dos falta, no aplica (son opcionales por separado).
 */
export function IsAfterOrEqual(otherProperty: string, options?: ValidationOptions): PropertyDecorator {
  return (obj: object, propertyName: string | symbol) => {
    registerDecorator({
      name: "isAfterOrEqual",
      target: obj.constructor,
      propertyName: propertyName as string,
      options,
      constraints: [otherProperty],
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          const other = (args.object as Record<string, unknown>)[otherProperty];
          if (value == null || other == null) return true;
          if (typeof value !== "string" || typeof other !== "string") return false;
          if (!esFechaIsoValida(value) || !esFechaIsoValida(other)) return true; // lo reporta @IsIsoDate
          return value >= other;
        },
        defaultMessage: (args?: ValidationArguments) => `${String(args?.property)} debe ser >= ${otherProperty}`,
      },
    });
  };
}

/** `Record<string, string[]>` — ej. `bloquesPorSector` (programación diaria automática). */
export const IsRecordOfStringArrays = validador(
  "isRecordOfStringArrays",
  (v) =>
    esObjetoPlano(v) &&
    valoresDe(v).every(
      (arr) =>
        Array.isArray(arr) &&
        arr.length <= 280 &&
        (arr as unknown[]).every((x) => typeof x === "string" && x.length <= 64),
    ),
  "debe ser un objeto cuyos valores sean arrays de códigos de bloque",
);

/** `Record<string, number>` — ej. `horasPorBloque`. Horas: 0-24. */
export const IsRecordOfHoras = validador(
  "isRecordOfHoras",
  (v) =>
    esObjetoPlano(v) &&
    valoresDe(v).every((h) => typeof h === "number" && Number.isFinite(h) && h >= 0 && h <= HORAS_MAX),
  `debe ser un objeto cuyos valores sean horas (0-${HORAS_MAX})`,
);

/** `Record<string, number>` — días de riego por semana de cada bloque: enteros 1-7. */
export const IsRecordOfDias = validador(
  "isRecordOfDias",
  (v) =>
    esObjetoPlano(v) &&
    Object.keys(v).length <= 1000 &&
    Object.entries(v).every(([k, n]) => k.length <= 64 && Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 7),
  "debe ser un objeto cuyos valores sean días por semana (1-7)",
);

/** `Record<string, {color: ColorCelda|null, nota: string}>` — `anotaciones`. */
export const IsRecordOfAnotaciones = validador(
  "isRecordOfAnotaciones",
  (v) =>
    esObjetoPlano(v) &&
    valoresDe(v).every((a) => {
      if (typeof a !== "object" || a === null) return false;
      const { color, nota } = a as { color?: unknown; nota?: unknown };
      const colorOk = color === null || ["rojo", "amarillo", "azul", "verde"].includes(color as string);
      return colorOk && typeof nota === "string" && nota.length <= 500;
    }),
  "debe ser un objeto de anotaciones válidas (color + nota)",
);
