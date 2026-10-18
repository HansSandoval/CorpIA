import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as XLSX from "xlsx";
import { ErrorDeLectura, MAX_FILAS, leerInformeXls, tamanoDescomprimidoZip } from "./lector-xls";

const MUESTRA = join(__dirname, "..", "..", "test", "fixtures", "icc", "informe_muestra.xls");

/** Arma un .xls (Excel 97-2003) en memoria con las filas dadas. */
function xls(filas: unknown[][]): Buffer {
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet(filas), "tmp1");
  return XLSX.write(libro, { type: "buffer", bookType: "biff8" }) as Buffer;
}

describe("leerInformeXls", () => {
  it("lee el informe real: fecha al segundo, texto y número de fila de Excel", () => {
    const informe = leerInformeXls(readFileSync(MUESTRA));
    expect(informe.columnas).toEqual(["Tiempo Log", "Evento", "Falla"]);
    expect(informe.filas).toHaveLength(197);
    expect(informe.filas[0]).toEqual({
      fila: 2,
      ts: "2026-07-09T22:21:18",
      evento: "Programa de Irrigacion pozo inicio. Agua Restante: 31:14:00",
      falla: "",
    });
    expect(informe.filas[196].ts).toBe("2026-07-10T16:27:27");
    expect(informe.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("la hora no depende de la zona horaria del servidor", () => {
    const tz = process.env.TZ;
    try {
      for (const zona of ["UTC", "America/Santiago", "Asia/Tokyo"]) {
        process.env.TZ = zona;
        expect(leerInformeXls(readFileSync(MUESTRA)).filas[0].ts).toBe("2026-07-09T22:21:18");
      }
    } finally {
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
    }
  });

  it("acepta la fecha como texto y salta las filas vacías", () => {
    const informe = leerInformeXls(
      xls([
        ["Tiempo Log", "Evento", "Falla"],
        ["09-07-2026 22:21:18", "Programa de Irrigacion pozo inicio. Agua Restante: 31:14:00", ""],
        ["", "", ""],
        ["2026-07-10 01:02:03", "Programa de Irrigacion pozo finalizo. Agua Restante: 30:00:00", "X"],
      ]),
    );
    expect(informe.filas.map((f) => [f.fila, f.ts, f.falla])).toEqual([
      [2, "2026-07-09T22:21:18", ""],
      [4, "2026-07-10T01:02:03", "X"],
    ]);
    expect(informe.filasVacias).toBe(1);
  });

  it("rechaza lo que no es un Excel", () => {
    expect(() => leerInformeXls(Buffer.from("PK\u0003\u0004 un zip cualquiera"))).toThrow(ErrorDeLectura);
    expect(() => leerInformeXls(Buffer.from("esto es un texto"))).toThrow(/no es un Excel/);
    expect(() => leerInformeXls(Buffer.alloc(0))).toThrow(ErrorDeLectura);
  });

  it("también lee el informe si alguien lo guardó como .xlsx, con la fecha como fecha de Excel", () => {
    const libro = XLSX.utils.book_new();
    const hoja = XLSX.utils.aoa_to_sheet(
      [
        ["Tiempo Log", "Evento", "Falla"],
        [new Date(Date.UTC(2026, 6, 9, 22, 21, 18)), "Programa de Irrigacion pozo inicio. Agua Restante: 31:14:00", ""],
      ],
      { cellDates: true },
    );
    XLSX.utils.book_append_sheet(libro, hoja, "Hoja1");
    const informe = leerInformeXls(XLSX.write(libro, { type: "buffer", bookType: "xlsx", cellDates: true }) as Buffer);
    expect(informe.filas).toHaveLength(1);
    expect(informe.filas[0].evento).toContain("pozo inicio");
  });

  it("reconoce la planilla de la app de escritorio y lo dice", () => {
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([["Jornada", "Bloque"], ["2026-07-10", "6002P"]]), "Riego diario");
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([["Jornada", "Programa"], ["2026-07-10", "pozo"]]), "Ciclos");
    expect(() => leerInformeXls(XLSX.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer)).toThrow(/app de escritorio/);
  });

  it("rechaza un .xls que no es el informe del ICC", () => {
    // Por ejemplo, la planilla que exporta la app de escritorio.
    const otro = xls([
      ["Jornada", "Sector", "Bloque", "Horas regadas"],
      ["2026-07-10", "600", "6002P", 2],
    ]);
    expect(() => leerInformeXls(otro)).toThrow(/Tiempo Log/);
  });

  it("rechaza un informe sin filas de datos", () => {
    expect(() => leerInformeXls(xls([["Tiempo Log", "Evento", "Falla"]]))).toThrow(ErrorDeLectura);
  });
});

/** ZIP mínimo con UNA entrada que declara `declarado` bytes descomprimidos (sin contenido real). */
function zipDeclarando(declarado: number): Buffer {
  const nombre = Buffer.from("x.xml");
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(nombre.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt32LE(declarado, 24); // tamaño descomprimido
  central.writeUInt16LE(nombre.length, 28);
  const offsetCentral = local.length + nombre.length;
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(1, 8);
  fin.writeUInt16LE(1, 10);
  fin.writeUInt32LE(central.length + nombre.length, 12);
  fin.writeUInt32LE(offsetCentral, 16);
  return Buffer.concat([local, nombre, central, nombre, fin]);
}

describe("límites del archivo", () => {
  it("lee el tamaño descomprimido declarado de un zip sin descomprimirlo", () => {
    expect(tamanoDescomprimidoZip(zipDeclarando(1234))).toEqual({ entradas: 1, bytes: 1234 });
    expect(tamanoDescomprimidoZip(Buffer.from("PK basura"))).toBeNull();
  });

  it("rechaza una «bomba» zip (declara cientos de MB) antes de abrirla", () => {
    expect(() => leerInformeXls(zipDeclarando(500 * 1024 * 1024))).toThrow(/demasiado grande/);
  });

  it("rechaza un archivo con más filas que cualquier informe real", () => {
    const filas: unknown[][] = [["Tiempo Log", "Evento", "Falla"]];
    for (let i = 0; i <= MAX_FILAS; i++) filas.push(["09-07-2026 22:21:18", "Programa de Irrigacion pozo inicio. Agua Restante: 1:00:00", ""]);
    expect(() => leerInformeXls(xls(filas))).toThrow(/máximo 10.000/);
  });

  it("rechaza un evento con un texto desmesurado", () => {
    const largo = "Programa de Irrigacion " + "x".repeat(1500);
    // El .xls (BIFF8) corta las celdas en 255 caracteres al escribir; el texto largo solo cabe en un .xlsx.
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([["Tiempo Log", "Evento", "Falla"], ["09-07-2026 22:21:18", largo, ""]]), "Hoja1");
    expect(() => leerInformeXls(XLSX.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer)).toThrow(/demasiado largo/);
  });
});

describe("nombreDeArchivo", () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { nombreDeArchivo } = require("./informe-icc.service") as typeof import("./informe-icc.service");

  it("recupera tildes y ñ que multer entrega como latin1", () => {
    const comoLlega = Buffer.from("ñandú café.xls", "utf8").toString("latin1");
    expect(nombreDeArchivo(comoLlega)).toBe("ñandú café.xls");
  });
  it("deja intacto un nombre ASCII y acota a 255", () => {
    expect(nombreDeArchivo("informe.xls")).toBe("informe.xls");
    expect(nombreDeArchivo("a".repeat(400))).toHaveLength(255);
  });
  it("no rompe un nombre que no era latin1 mal leído", () => {
    expect(nombreDeArchivo("日本語.xls")).toBe("日本語.xls");
  });
});
