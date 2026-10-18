/**
 * Prueba de carga: 50 usuarios simultáneos (el escenario de 300 usuarios/día
 * con picos de 50 en paralelo), contra Postgres real y la API compilada en
 * modo producción.
 *
 *   npm run build && npm run carga
 *
 * NO toca tu base `riego`: crea/usa una base aparte `riego_carga` (mismas
 * migraciones y seed), levanta la API en el puerto 3100 apuntando a ella, y al
 * final deja los resultados en ../docs/prueba-carga-resultados.md.
 *
 * Fases:
 *   1. 50 logins simultáneos (bcrypt costo 12) + cambio de clave obligatorio.
 *   2. Lectura: 50 conexiones durante 60 s recorriendo las pantallas.
 *   3. Estrés: 50 conexiones sin pausa durante 60 s, 80 % lecturas / 20 %
 *      guardados del plan semanal (el autoguardado de la planilla).
 *   4. Ritmo real: los mismos 50 usuarios a 1 solicitud/s cada uno.
 */
import { spawn, execSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import autocannon from "autocannon";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUERTO = 3100;
const BASE = `http://localhost:${PUERTO}`;
const N_USUARIOS = Number(process.env.CARGA_USUARIOS ?? 50);
const DURACION = Number(process.env.CARGA_SEGUNDOS ?? 60);
const CAMPO = "la-redonda";
/** Base a usar: `riego_carga` (se crea) o `riego_volumen` (con `generar-volumen.sql` ya corrido). */
const BASE_CARGA = process.env.CARGA_DB ?? "riego_carga";
const ADMIN = "admin-carga@corpia.test";

// ---------------------------------------------------------------- base aparte
const env = readFileSync(join(root, ".env"), "utf-8");
const urlBase = (env.match(/^\s*DATABASE_URL\s*=\s*"?([^"\r\n]+)"?/m) ?? [])[1] ?? "";
if (!urlBase || urlBase.includes("TU_PASSWORD")) {
  console.error("Falta la contraseña de Postgres en backend/.env (DATABASE_URL).");
  process.exit(1);
}
const urlCarga = urlBase.replace(/\/[^/?]+(\?|$)/, `/${BASE_CARGA}$1`);
const entornoDb = { ...process.env, DATABASE_URL: urlCarga, ADMIN_INICIAL_EMAIL: ADMIN, ADMIN_INICIAL_NOMBRE: "Admin Carga" };
console.log(`→ Preparando base ${BASE_CARGA} (migraciones + seed)…`);
execSync("npx prisma migrate deploy", { cwd: root, stdio: "inherit", env: entornoDb });
execSync("npx prisma db seed", { cwd: root, stdio: "inherit", env: entornoDb });

// ------------------------------------------------------------------ API real
const api = spawn(process.execPath, ["dist/main.js"], {
  cwd: root,
  env: {
    ...entornoDb,
    NODE_ENV: "production",
    PORT: String(PUERTO),
    JWT_SECRET: randomBytes(48).toString("hex"),
    COOKIE_SECURE: "false",
    // En producción la API exige una dirección pública (no localhost): se simula con un dominio de prueba.
    APP_URL: "https://carga.corpia.test",
    CORS_ORIGIN: "https://carga.corpia.test",
    TRUST_PROXY: "1",
    // Todo sale de 127.0.0.1: sin esto el límite por IP cortaría la prueba.
    // En producción 50 personas de una oficina comparten IP: ver el informe.
    RATE_LIMIT_POR_MINUTO: "1000000",
    LOGIN_LIMITE_POR_MINUTO: "1000000",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let logApi = "";
api.stdout.on("data", (d) => (logApi += d));
api.stderr.on("data", (d) => (logApi += d));
const terminar = (codigo) => {
  api.kill();
  process.exit(codigo);
};
process.on("SIGINT", () => terminar(130));

async function esperarApi() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE}/auth/me`);
      if (r.status === 401) return;
    } catch {
      /* todavía arrancando */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  console.error(logApi);
  throw new Error("La API no arrancó");
}

// ------------------------------------------------------------------ helpers
async function llamar(method, path, { cookie, body } = {}) {
  const t0 = performance.now();
  const r = await fetch(BASE + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-CorpIA": "1",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const ms = performance.now() - t0;
  const setCookie = r.headers.get("set-cookie");
  const texto = await r.text();
  return { status: r.status, ms, cookie: setCookie ? setCookie.split(";")[0] : null, json: texto ? JSON.parse(texto) : null };
}

const pct = (arr, p) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const r0 = (n) => Math.round(n);

function lunesDeSemana(i) {
  const d = new Date(Date.UTC(2026, 0, 5 + 7 * i)); // lunes 5-ene-2026 + i semanas
  return d.toISOString().slice(0, 10);
}
const BLOQUES = ["6001P", "6002P", "6251O", "6501O", "7001O", "7251P", "7501O"];
function planInput(lunes, k) {
  const b = BLOQUES[k % BLOQUES.length];
  return {
    lunes,
    et0: [3, 3, 3, 3, 3, 3, 3],
    et0Real: [null, null, null, null, null, null, null],
    lluvia: [0, 0, 0, 0, 0, 0, 0],
    horas: { [b]: [2, null, 2, null, 2, null, null] },
    origen: { [b]: ["manual", null, "manual", null, "manual", null, null] },
    riegoLargoDia: {},
    config: { modo: "historico", frecuenciaDias: 2 },
    anotaciones: {},
    horasDisponiblesPorSector: { "600": [10, 10, 10, 10, 10, null, null] },
  };
}

// ------------------------------------------------------------------- fases
const resultados = { fecha: new Date().toISOString(), usuarios: N_USUARIOS, duracion: DURACION, fases: {} };

async function prepararUsuarios() {
  // Admin: no existe una clave inicial. `crear-admin` imprime un enlace de un solo uso y con él se elige la clave
  // (como en la vida real). Re-corrida: si ya tiene la suya, entra directo.
  const claveAdmin = "CargaAdmin2026x";
  let r = await llamar("POST", "/auth/login", { body: { email: ADMIN, password: claveAdmin } });
  if (r.status !== 200) {
    const salida = execSync(`npx ts-node scripts/crear-admin.ts --email ${ADMIN} --nombre "Admin Carga"`, { cwd: root, env: entornoDb, encoding: "utf8" });
    const token = decodeURIComponent((salida.match(/restablecer=([\w%-]+)/) ?? [])[1] ?? "");
    if (!token) throw new Error("crear-admin no entregó el enlace de acceso");
    r = await llamar("POST", "/auth/restablecer-password", { body: { token, nueva: claveAdmin } });
    if (r.status !== 200) throw new Error(`elegir clave del admin: ${r.status} ${JSON.stringify(r.json)}`);
    r = await llamar("POST", "/auth/login", { body: { email: ADMIN, password: claveAdmin } });
    if (r.status !== 200) throw new Error(`login admin: ${r.status} ${JSON.stringify(r.json)}`);
  }
  const admin = r.cookie;

  const emails = Array.from({ length: N_USUARIOS }, (_, i) => `carga${String(i + 1).padStart(2, "0")}@corpia.test`);
  const existentes = new Map(((await llamar("GET", "/usuarios", { cookie: admin })).json ?? []).map((u) => [u.email, u.id]));
  const tokens = [];
  for (const [i, email] of emails.entries()) {
    const rol = i % 10 === 0 ? "auditor" : i % 5 === 0 ? "admin_campo" : "general";
    // Crear (o restablecer, si ya existía): sin SMTP, la respuesta trae el enlace de invitación.
    const c = existentes.has(email)
      ? await llamar("POST", `/usuarios/${existentes.get(email)}/restablecer-password`, { cookie: admin })
      : await llamar("POST", "/usuarios", {
          cookie: admin,
          body: { nombre: `Usuario Carga ${i + 1}`, email, rol, camposAsignados: rol === "admin_campo" ? [CAMPO] : [] },
        });
    if (![200, 201].includes(c.status) || !c.json?.enlaceInvitacion) throw new Error(`invitar ${email}: ${c.status} ${JSON.stringify(c.json)}`);
    tokens.push(decodeURIComponent(c.json.enlaceInvitacion.split("restablecer=")[1]));
  }

  // FASE 1 — 50 personas eligen su contraseña con el enlace a la vez, y luego entran a la vez.
  const cambios = await Promise.all(
    tokens.map((token, i) => llamar("POST", "/auth/restablecer-password", { body: { token, nueva: `Carga${i}Riego2026` } })),
  );
  const t0 = performance.now();
  const logins = await Promise.all(emails.map((email, i) => llamar("POST", "/auth/login", { body: { email, password: `Carga${i}Riego2026` } })));
  const totalLogin = performance.now() - t0;
  const fallidos = [...logins, ...cambios].filter((x) => x.status !== 200).length;
  resultados.fases.logins = {
    descripcion: `${N_USUARIOS} elecciones de contraseña (enlace) simultáneas + ${N_USUARIOS} logins simultáneos`,
    loginP50: r0(pct(logins.map((l) => l.ms), 50)),
    loginP95: r0(pct(logins.map((l) => l.ms), 95)),
    loginMax: r0(Math.max(...logins.map((l) => l.ms))),
    cambioP95: r0(pct(cambios.map((l) => l.ms), 95)),
    tandaCompletaMs: r0(totalLogin),
    errores: fallidos,
  };
  console.log("Fase 1 (logins):", resultados.fases.logins);
  return logins.map((l, i) => ({ cookie: l.cookie, rol: i % 10 === 0 ? "auditor" : "editor", i }));
}

let CAMPOS = [CAMPO];
const hoyIso = new Date().toISOString().slice(0, 10);
const menos = (dias) => new Date(Date.now() - dias * 864e5).toISOString().slice(0, 10);
/** Lo que pide cada pantalla al abrirse (como lo hace el frontend). */
const lecturas = (c) => [
  `/campos/${c}/bloques`,
  `/campos/${c}/planificacion/semana?lunes=2026-09-21`,
  `/campos/${c}/planificacion/semana?lunes=2026-09-28`,
  `/campos/${c}/riego/meses`,
  `/campos/${c}/riego/registro?desde=2026-07-01&hasta=2026-07-31`,
  `/campos/${c}/riego/mensual?anio=2026`,
  `/campos/${c}/riego/comparacion?desde=2026-09-21&hasta=2026-09-27`,
  `/campos/${c}/riego/largo`,
  `/campos/${c}/clima/diario?desde=${menos(183)}&hasta=${hoyIso}`,
  `/campos/${c}/resumen`,
  `/campos/${c}/programa-diario?fecha=2026-09-25`,
  `/auth/me`,
];
const N_LECTURAS = 12;

function correr(nombre, sesiones, pctEscritura, ritmoTotal) {
  let k = 0;
  const editores = sesiones.filter((s) => s.rol === "editor");
  return new Promise((resolve, reject) => {
    const inst = autocannon(
      {
        url: BASE,
        connections: N_USUARIOS,
        duration: DURACION,
        ...(ritmoTotal ? { overallRate: ritmoTotal } : {}),
        requests: [
          {
            setupRequest: (req) => {
              const n = k++;
              const escribe = pctEscritura > 0 && n % 100 < pctEscritura;
              if (escribe) {
                const s = editores[n % editores.length];
                return {
                  ...req,
                  method: "PUT",
                  path: `/campos/${CAMPO}/planificacion/semana`,
                  headers: { "content-type": "application/json", "x-corpia": "1", cookie: s.cookie },
                  body: JSON.stringify(planInput(lunesDeSemana(n % 52), n)),
                };
              }
              const s = sesiones[n % sesiones.length];
              const campo = CAMPOS[Math.floor(n / N_LECTURAS) % CAMPOS.length];
              // 1 de cada 25: el plan automático (calcula, no guarda; usa "último riego previo").
              if (n % 25 === 7) {
                return {
                  ...req,
                  method: "POST",
                  path: `/campos/${campo}/planificacion/semana/auto`,
                  headers: { "content-type": "application/json", "x-corpia": "1", cookie: s.cookie },
                  body: JSON.stringify({ lunes: "2026-09-28", modo: "historico" }),
                };
              }
              return { ...req, method: "GET", path: lecturas(campo)[n % N_LECTURAS], headers: { cookie: s.cookie } };
            },
          },
        ],
      },
      (err, res) => (err ? reject(err) : resolve(res)),
    );
    autocannon.track(inst, { renderProgressBar: true, renderResultsTable: false });
  }).then((res) => {
    const codigos = Object.fromEntries(Object.entries(res.statusCodeStats ?? {}).map(([c, v]) => [c, v.count]));
    const f = {
      descripcion: nombre,
      solicitudesTotales: res.requests.total,
      solicitudesPorSegundo: r0(res.requests.average),
      latenciaPromedioMs: r0(res.latency.average),
      p50: res.latency.p50,
      p90: res.latency.p90,
      p99: res.latency.p99,
      max: res.latency.max,
      errores: res.errors + res.timeouts,
      no2xx: res.non2xx,
      codigos,
    };
    console.log(nombre, f);
    return f;
  });
}

async function conexionesPg() {
  try {
    const out = execSync(
      `node -e "const {PrismaClient}=require('@prisma/client');const p=new PrismaClient();p.$queryRawUnsafe(\\"select count(*)::int n from pg_stat_activity where datname='riego_carga'\\").then(r=>{console.log(r[0].n);return p.$disconnect()})"`,
      { cwd: root, env: entornoDb },
    );
    return Number(String(out).trim());
  } catch {
    return null;
  }
}

try {
  await esperarApi();
  const sesiones = await prepararUsuarios();
  CAMPOS = ((await llamar("GET", "/campos", { cookie: sesiones[1].cookie })).json ?? []).map((c) => c.id);
  resultados.campos = CAMPOS.length;
  console.log(`Campos en la base: ${CAMPOS.length}`);
  const memAntes = process.memoryUsage().rss;
  resultados.fases.lectura = await correr(`Lectura: ${N_USUARIOS} conexiones, ${DURACION}s`, sesiones, 0);
  resultados.fases.mixto = await correr(`Estrés: ${N_USUARIOS} conexiones sin pausa, ${DURACION}s, 20% guardados del plan`, sesiones, 20);
  // Ritmo humano: cada usuario ~1 solicitud por segundo (holgado: el autoguardado
  // espera 0,5 s tras dejar de escribir y leer una pantalla son 3–6 llamadas).
  resultados.fases.ritmoReal = await correr(`Ritmo real: ${N_USUARIOS} usuarios × 1 solicitud/s, ${DURACION}s, 20% guardados`, sesiones, 20, N_USUARIOS);
  resultados.conexionesPostgresAlFinal = await conexionesPg();
  resultados.memoriaScriptMB = r0((process.memoryUsage().rss - memAntes) / 1e6);

  const errApi = (logApi.match(/ERROR/g) ?? []).length;
  resultados.erroresEnLogApi = errApi;
  mkdirSync(join(root, "..", "docs"), { recursive: true });
  writeFileSync(join(root, "..", "docs", "prueba-carga-resultados.json"), JSON.stringify(resultados, null, 2));
  console.log("\nResultados en docs/prueba-carga-resultados.json");
  terminar(0);
} catch (e) {
  console.error(e);
  console.error(logApi.slice(-3000));
  terminar(1);
}
