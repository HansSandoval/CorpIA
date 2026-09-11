"""Cliente de la API REST de WiseConn / DropControl (v2.17.0).

Todo lo de aquí está verificado contra `wiseconn-api-wiseconn-2.17.0-swagger.json`,
no adivinado. Los puntos que sacó ese archivo y que cambian el diseño:

* **Los IDs de medida son deterministas**, no hay que buscar por nombre:
      ETo                       6-{zoneId}-1
      Etc                       6-{zoneId}-2
      Tiempo de riego (min)     5-{zoneId}-5
      Volumen de riego (m³)     5-{zoneId}-6
      Precipitación de riego    5-{zoneId}-7   ← mm APLICADOS por el riego
      Sensor real               1-{sensorId}   ← aquí vive el pluviómetro
* ⚠ En esta API "precipitation" es el **agua aplicada por el riego**, NO la lluvia.
  La lluvia es un sensor real y su id hay que descubrirlo (`--descubrir`).
* Los timestamps van **sin la Z final** y están en la **zona horaria del fundo**.
* Tope de **180 días** por consulta de datos y de **6 MiB** por respuesta (gzip).
* Límite de **3 request/segundo**.

Diseño: un archivo, sin clases abstractas. Agregar una métrica = una línea en
`METRICAS`. Agregar un endpoint = un método de dos líneas.

La clave NUNCA vive en el repo ni en config/*.json (que está en OneDrive).
Va al Administrador de credenciales de Windows. Ver `leer_clave()`.

Opcional: la app funciona igual sin nada de esto configurado (§ARQUITECTURA.md).
"""
from __future__ import annotations

import gzip
import json
import logging
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import date, datetime, timedelta

log = logging.getLogger(__name__)

BASE = "https://api.wiseconn.com"
CABECERA_CLAVE = "api_key"

MAX_DIAS = 180          # tope de la API por consulta
PAUSA = 0.34            # 3 req/s

SERVICIO_KEYRING = "riegos-corpora"
USUARIO_KEYRING = "wiseconn"
VAR_ENTORNO = "WISECONN_API_KEY"

# --- Métricas -----------------------------------------------------------------
# nombre -> (etiqueta, plantilla de id o None, agregación diaria)
# Con plantilla: el id se arma solo desde el zoneId.
# Sin plantilla (None): es un sensor real, se busca por nombre en `PALABRAS`.
SUMA, ULTIMO, PROMEDIO = "suma", "ultimo", "promedio"

METRICAS = {
    "eto":           ("ETo (mm/día)",            "6-{zona}-1", ULTIMO),
    "lluvia":        ("Lluvia (mm)",             None,         SUMA),
    # --- listas para cuando se necesiten: descomentar y listo ---
    # "etc":            ("Etc (mm/día)",           "6-{zona}-2", ULTIMO),
    # "riego_minutos":  ("Tiempo de riego (min)",  "5-{zona}-5", SUMA),
    # "riego_m3":       ("Volumen de riego (m³)",  "5-{zona}-6", SUMA),
    # "riego_mm":       ("mm aplicados por riego", "5-{zona}-7", SUMA),
}

# Para las métricas sin plantilla: cómo reconocer el sensor real.
# `sensorType` es un campo tipado de la API ("Rain", "Soil Moisture", "Temperature",
# "Humidity", "Solar Radiation", "Wind Speed", …), así que se busca por ahí y el
# nombre queda solo como respaldo.
TIPOS_SENSOR = {
    "lluvia": ("rain",),
    # "humedad_suelo": ("soil moisture",),
    # "temperatura":   ("temperature",),
}
PALABRAS = {
    "lluvia": ("lluvia", "rain", "pluvi"),
    # "humedad_suelo": ("humedad", "moisture", "vwc"),
}


class ErrorWiseConn(Exception):
    pass


# ------------------------------------------------------------------ la clave
def leer_clave() -> str:
    """Devuelve la clave guardada.

    Precedencia: la variable de entorno GANA sobre el llavero. Lo explícito manda
    sobre lo guardado — si no, poner una clave temporal para una prueba no tendría
    efecto y uno creería estar probando algo que no es.

    NO se lee de config/*.json a propósito: esa carpeta se sincroniza a OneDrive.
    """
    clave = os.environ.get(VAR_ENTORNO)
    if clave and clave.strip():
        return clave.strip()
    try:
        import keyring
        clave = keyring.get_password(SERVICIO_KEYRING, USUARIO_KEYRING)
        if clave:
            return clave
    except ImportError:
        pass
    raise ErrorWiseConn(
        "No hay una clave de DropControl guardada en este computador.\n\n"
        "La clave no viaja con la app: queda cifrada en el Administrador de "
        "credenciales de Windows, que es propio de cada usuario y cada máquina.\n\n"
        + _como_guardarla())


def _como_guardarla() -> str:
    """Instrucciones que sirven tanto corriendo el .py como el .exe empaquetado."""
    import sys
    if getattr(sys, "frozen", False):
        return ("Desde la app: pestaña «Seguimiento semanal» → botón «Traer clima "
                "de DropControl» → te la va a pedir.")
    return (f'Desde la app: pestaña «Seguimiento semanal» → «Traer clima de '
            f'DropControl».\n'
            f'O por consola:  python "{os.path.abspath(__file__)}" --guardar-clave')


def guardar_clave(clave: str) -> None:
    import keyring
    keyring.set_password(SERVICIO_KEYRING, USUARIO_KEYRING, clave.strip())


def borrar_clave() -> None:
    import keyring
    keyring.delete_password(SERVICIO_KEYRING, USUARIO_KEYRING)


def enmascarar(clave: str) -> str:
    """Lo justo para reconocerla sin exponerla: largo y las puntas.

    Sirve para contestar '¿la pegué bien?' sin dejar la clave en pantalla ni en
    el historial del terminal.
    """
    c = (clave or "").strip()
    if not c:
        return "(vacía)"
    if len(c) <= 8:
        return f"{c[0]}{'•' * (len(c) - 1)}  ({len(c)} caracteres)"
    return f"{c[:4]}{'•' * (len(c) - 8)}{c[-4:]}  ({len(c)} caracteres)"


# ------------------------------------------------------------------- cliente
class WiseConn:
    """Cliente mínimo sobre urllib. Sin `requests`: es stdlib y no engorda el .exe."""

    def __init__(self, clave: str | None = None, base: str = BASE, timeout: int = 60):
        self.clave = clave or leer_clave()
        self.base = base.rstrip("/")
        self.timeout = timeout
        self._ultima = 0.0

    def _get(self, ruta: str, **params):
        # 3 req/s: se espacian solas en vez de esperar el 429.
        espera = PAUSA - (time.monotonic() - self._ultima)
        if espera > 0:
            time.sleep(espera)

        url = self.base + ruta
        limpio = {k: v for k, v in params.items() if v is not None}
        if limpio:
            url += "?" + urllib.parse.urlencode(limpio)
        pedido = urllib.request.Request(url, headers={
            CABECERA_CLAVE: self.clave,
            "Accept": "application/json",
            "Accept-Encoding": "gzip",      # tope de 6 MiB por respuesta
        })

        for intento in range(3):
            try:
                with urllib.request.urlopen(pedido, timeout=self.timeout) as r:
                    crudo = r.read()
                    if r.headers.get("Content-Encoding") == "gzip":
                        crudo = gzip.decompress(crudo)
                    self._ultima = time.monotonic()
                    return json.loads(crudo.decode("utf-8"))
            except urllib.error.HTTPError as exc:
                self._ultima = time.monotonic()
                if exc.code in (401, 403):
                    raise ErrorWiseConn(
                        f"La API rechazó la clave (HTTP {exc.code}). Revísala con "
                        f"--guardar-clave.") from None
                if exc.code == 429 or exc.code >= 500:
                    if intento < 2:
                        time.sleep(2 ** intento)
                        continue
                detalle = exc.read().decode("utf-8", "replace")[:300]
                raise ErrorWiseConn(f"HTTP {exc.code} en {ruta}: {detalle}") from None
            except urllib.error.URLError as exc:
                if intento < 2:
                    time.sleep(2 ** intento)
                    continue
                raise ErrorWiseConn(
                    f"No se pudo conectar a {self.base}: {exc.reason}") from None
        raise ErrorWiseConn(f"Sin respuesta de {ruta} tras 3 intentos.")

    # --- endpoints. Agregar uno nuevo = dos líneas ---------------------------
    def farms(self):
        return self._get("/farms")

    def farm(self, farm_id):
        return self._get(f"/farms/{farm_id}")

    def zones(self, farm_id):
        return self._get(f"/farms/{farm_id}/zones")

    def measures(self, farm_id):
        return self._get(f"/farms/{farm_id}/measures")

    def datos(self, measure_id, desde: date, hasta: date):
        """Datos de una medida. Parte el rango en tramos de 180 días (tope de la API).

        Los timestamps van SIN la Z final y en la zona horaria del fundo.
        """
        salida = []
        ini = desde
        while ini <= hasta:
            fin = min(hasta, ini + timedelta(days=MAX_DIAS - 1))
            salida += self._get(
                f"/measures/{measure_id}/data",
                initTime=f"{ini.isoformat()}T00:00:00",
                endTime=f"{fin.isoformat()}T23:59:59",
            ) or []
            ini = fin + timedelta(days=1)
        return salida


# ------------------------------------------------- mapeo y normalización
def _texto(m: dict) -> str:
    return " ".join(str(m.get(k, "")) for k in ("name", "sensorType", "unit")).lower()


def buscar_sensor(medidas: list[dict], palabras: tuple[str, ...],
                  tipos: tuple[str, ...] = (), zona=None) -> dict | None:
    """El sensor REAL (id `1-…`) que corresponde a la métrica.

    Prioriza `sensorType`, que es un campo tipado de la API ("Rain", "Soil
    Moisture", …); el nombre queda de respaldo. Los ids `5-…` se excluyen porque
    ahí `Irrigation Precipitation` son los mm que aplicó el RIEGO, no la lluvia.

    `zona` acota a una zona concreta: en fundos con más de una estación
    meteorológica hay que saber cuál pluviómetro se usa.
    """
    candidatos = [m for m in medidas if str(m.get("id", "")).startswith("1-")]
    if zona is not None:
        propios = [m for m in candidatos if str(m.get("zoneId")) == str(zona)]
        if propios:
            candidatos = propios
    for m in candidatos:
        if any(t == str(m.get("sensorType", "")).strip().lower() for t in tipos):
            return m
    for m in candidatos:
        if any(p in _texto(m) for p in palabras):
            return m
    return None


def resolver_medidas(medidas: list[dict], zona_id) -> dict[str, dict]:
    """métrica -> medida. Por plantilla de id cuando existe, por nombre si no."""
    por_id = {str(m.get("id")): m for m in medidas}
    salida = {}
    for metrica, (_, plantilla, _) in METRICAS.items():
        if plantilla:
            mid = plantilla.format(zona=zona_id)
            if mid in por_id:
                salida[metrica] = por_id[mid]
            else:
                # la medida existe aunque el fundo no la liste; se usa igual
                salida[metrica] = {"id": mid, "name": METRICAS[metrica][0], "unit": "mm"}
        else:
            m = buscar_sensor(medidas, PALABRAS.get(metrica, ()),
                              TIPOS_SENSOR.get(metrica, ()), zona_id)
            if m:
                salida[metrica] = m
    return salida


def _fecha_de(registro: dict) -> date | None:
    v = registro.get("time") or registro.get("date")
    if not v:
        return None
    try:
        return datetime.fromisoformat(str(v).replace("Z", "+00:00")).date()
    except ValueError:
        return None


def por_dia(registros: list[dict], agregacion: str = SUMA) -> dict[date, float]:
    """Lecturas crudas -> un valor por día.

    El ETo diario ya viene calculado (grupo 6), así que se toma el ÚLTIMO del día
    en vez de sumarlo: sumar lecturas repetidas lo multiplicaría.
    """
    acum: dict[date, list[float]] = defaultdict(list)
    for r in registros or []:
        f = _fecha_de(r)
        v = r.get("value")
        if f is None or v is None:
            continue
        try:
            acum[f].append(float(v))
        except (TypeError, ValueError):
            continue
    if agregacion == ULTIMO:
        return {f: vs[-1] for f, vs in acum.items()}
    if agregacion == PROMEDIO:
        return {f: round(sum(vs) / len(vs), 3) for f, vs in acum.items()}
    return {f: round(sum(vs), 3) for f, vs in acum.items()}


def clima(cliente: WiseConn, farm_id, zona_id, desde: date, hasta: date) -> dict:
    """Lo que necesita la pestaña semanal: un valor por día y por métrica."""
    medidas = resolver_medidas(cliente.measures(farm_id), zona_id)

    valores: dict[str, dict[date, float]] = {}
    errores: dict[str, str] = {}
    for metrica, medida in medidas.items():
        try:
            crudos = cliente.datos(medida["id"], desde, hasta)
            valores[metrica] = por_dia(crudos, METRICAS[metrica][2])
        except ErrorWiseConn as exc:
            errores[metrica] = str(exc)

    dias = []
    d = desde
    while d <= hasta:
        fila = {"fecha": d.isoformat()}
        for metrica in METRICAS:
            fila[metrica] = valores.get(metrica, {}).get(d)
        dias.append(fila)
        d += timedelta(days=1)

    return {
        "farm_id": farm_id,
        "zona_id": zona_id,
        "desde": desde.isoformat(),
        "hasta": hasta.isoformat(),
        "obtenido": datetime.now().isoformat(timespec="seconds"),
        "dias": dias,
        "fuentes": {k: {"id": v.get("id"), "nombre": v.get("name"), "unidad": v.get("unit")}
                    for k, v in medidas.items()},
        "sin_medida": [m for m in METRICAS if m not in medidas],
        "errores": errores,
        "sin_dato": [f["fecha"] for f in dias if all(f[m] is None for m in METRICAS)],
    }


# ------------------------------------- contraste: qué dice DropControl del riego
# El ICC manda SIEMPRE. Esto es una segunda opinión para detectar cuándo el informe
# no capturó algo, no un reemplazo. Ver `semanal.marcar_contraste`.
ID_RIEGO_MINUTOS = "5-{zona}-5"


def riego_dropcontrol(cliente: WiseConn, zonas: dict[int, str],
                      desde: date, hasta: date) -> dict[tuple[str, str], float]:
    """(unidad, fecha ISO) -> horas regadas según DropControl.

    `zonas` mapea zoneId -> código de unidad de riego (config/zonas.json). Sin
    ese mapeo no hay contraste posible: DropControl no sabe cómo se llaman las
    unidades de la planilla.
    """
    salida: dict[tuple[str, str], float] = {}
    for zona_id, unidad in zonas.items():
        try:
            crudos = cliente.datos(ID_RIEGO_MINUTOS.format(zona=zona_id), desde, hasta)
        except ErrorWiseConn as exc:
            log.warning("contraste: zona %s (%s) sin datos: %s", zona_id, unidad, exc)
            continue
        for f, minutos in por_dia(crudos, SUMA).items():
            salida[(unidad, f.isoformat())] = round(minutos / 60.0, 4)
    return salida


def cargar_zonas(ruta) -> dict[int, str]:
    """config/zonas.json: {"1234": "6001P", ...}. Vacío = contraste apagado."""
    from pathlib import Path
    p = Path(ruta)
    if not p.exists():
        return {}
    datos = json.loads(p.read_text(encoding="utf-8-sig"))
    return {int(k): str(v).upper() for k, v in datos.items()
            if not str(k).startswith("_")}


def sugerir_zonas(zonas_api: list[dict], codigos_unidad) -> dict[int, str]:
    """Propone zoneId -> código de unidad buscándolo dentro del nombre de la
    zona. Es una SUGERENCIA para revisar a ojo, no se aplica sola."""
    salida = {}
    for z in zonas_api:
        nombre = str(z.get("name", "")).upper().replace(" ", "")
        for codigo in codigos_unidad:
            if codigo.upper() in nombre:
                salida[z.get("id")] = codigo
                break
    return salida


def guardar_en_almacen(almacen, resultado: dict) -> int:
    """Vuelca el clima en la base que ya usa la pestaña semanal. NO pisa lo que
    hay: si un día ya tiene valor escrito a mano, se respeta."""
    previo = almacen.clima()
    n = 0
    for f in resultado["dias"]:
        if f["eto"] is None and f["lluvia"] is None:
            continue
        d = date.fromisoformat(f["fecha"])
        actual = previo.get(d, {})
        eto = actual.get("eto") if actual.get("eto") is not None else f["eto"]
        pre = (actual.get("precipitacion") if actual.get("precipitacion") is not None
               else f["lluvia"])
        almacen.guardar_clima(d, eto, pre)
        n += 1
    return n


# ------------------------------------------------------------------- consola
def _descubrir(cliente: WiseConn, farm_id=None) -> None:
    """Imprime lo que la API devuelve de verdad. Sirve sobre todo para encontrar
    el pluviómetro, que es el único id que no se puede deducir."""
    if farm_id is None:
        for f in cliente.farms():
            print(f"farm {f.get('id')}: {f.get('name')}  tz={f.get('timeZone')}")
        print("\nVuelve a correr con --descubrir FARM_ID")
        return

    print(f"--- fundo {farm_id} ---")
    print(json.dumps(cliente.farm(farm_id), indent=2, ensure_ascii=False)[:800])
    print("\n--- zonas ---")
    for z in cliente.zones(farm_id):
        print(f"  zona {z.get('id')}: {z.get('name')}")
    print("\n--- sensores reales (id 1-…) ---")
    medidas = cliente.measures(farm_id)
    for m in medidas:
        if str(m.get("id", "")).startswith("1-"):
            print(f"  {m.get('id'):>12}  {m.get('name')}  [{m.get('unit')}] "
                  f"tipo={m.get('sensorType')} zona={m.get('zoneId')}")
    print("\n--- medidas derivadas y de riego (5-… y 6-…) ---")
    for m in medidas:
        mid = str(m.get("id", ""))
        if mid.startswith(("5-", "6-", "3-")):
            print(f"  {mid:>14}  {m.get('name')}  [{m.get('unit')}]")

    print(f"\n({len(medidas)} medidas en total)")
    print("\n--- calce de métricas ---")
    for metrica, (_, plantilla, _) in METRICAS.items():
        if plantilla:
            print(f"  {metrica:10s} -> plantilla {plantilla} (una por zona)")
        else:
            m = buscar_sensor(medidas, PALABRAS.get(metrica, ()),
                              TIPOS_SENSOR.get(metrica, ()))
            print(f"  {metrica:10s} -> "
                  f"{mid_nombre(m) if m else 'NO ENCONTRADO'}")

    print("\n--- config/zonas.json sugerido (revísalo antes de usarlo) ---")
    try:
        import sys
        from pathlib import Path as _P
        sys.path.insert(0, str(_P(__file__).resolve().parent.parent.parent))
        from backend.catalogo import catalogo as _cat_mod
        codigos_unidad = list(_cat_mod.cargar(
            _P(__file__).resolve().parent.parent / "config").unidades)
    except Exception as exc:                             # noqa: BLE001
        log.debug("sin catálogo de unidades: %s", exc)
        codigos_unidad = []
    sug = sugerir_zonas(cliente.zones(farm_id), codigos_unidad)
    print(json.dumps({str(k): v for k, v in sug.items()}, indent=2, ensure_ascii=False))


def mid_nombre(m: dict) -> str:
    return f"{m.get('id')}  {m.get('name')}  [{m.get('unit')}]  tipo={m.get('sensorType')}"


def main(argv=None) -> int:
    import argparse
    import getpass
    ap = argparse.ArgumentParser(description="Cliente WiseConn / DropControl.")
    ap.add_argument("--guardar-clave", action="store_true")
    ap.add_argument("--borrar-clave", action="store_true")
    ap.add_argument("--probar", action="store_true",
                    help="comprueba que la clave guardada funciona, sin mostrarla")
    ap.add_argument("--descubrir", nargs="?", const=True, metavar="FARM_ID")
    ap.add_argument("--clima", nargs=4, metavar=("FARM_ID", "ZONA_ID", "DESDE", "HASTA"),
                    help="ej: --clima 2009 1234 2026-07-06 2026-07-12")
    args = ap.parse_args(argv)

    if args.guardar_clave:
        clave = getpass.getpass("API key de WiseConn (no se muestra al escribir): ")
        if not clave.strip():
            print("No escribiste nada. No se guardó.")
            return 2
        guardar_clave(clave)
        print(f"Guardada: {enmascarar(clave)}")
        print("En el Administrador de credenciales de Windows.")
        print("Compruébala con --probar")
        return 0

    if args.probar:
        try:
            clave = leer_clave()
        except ErrorWiseConn as exc:
            print(f"\n{exc}\n")
            return 2
        origen = "variable de entorno" if os.environ.get(VAR_ENTORNO) == clave \
            else "Administrador de credenciales"
        print(f"Clave encontrada en el {origen}: {enmascarar(clave)}")
        print(f"Probando contra {BASE} …")
        try:
            fundos = WiseConn(clave).farms()
        except ErrorWiseConn as exc:
            print(f"\nNO funcionó: {exc}\n")
            print("Si dice que la rechazó, vuelve a guardarla con --guardar-clave.")
            return 2
        print(f"\nFUNCIONA. La cuenta ve {len(fundos)} fundo(s):")
        for f in fundos:
            print(f"   id={f.get('id')}  {f.get('name')}   tz={f.get('timeZone')}")
        print("\nSigue con:  --descubrir <FARM_ID>")
        return 0
    if args.borrar_clave:
        borrar_clave()
        print("Borrada.")
        return 0

    if not (args.descubrir or args.clima):
        ap.print_help()          # sin argumentos no hace falta la clave
        return 1

    try:
        cliente = WiseConn()
        if args.descubrir:
            _descubrir(cliente, None if args.descubrir is True else args.descubrir)
        else:
            fid, zid, desde, hasta = args.clima
            r = clima(cliente, fid, zid, date.fromisoformat(desde),
                      date.fromisoformat(hasta))
            print(json.dumps(r, indent=2, ensure_ascii=False))
    except ErrorWiseConn as exc:
        print(f"\n{exc}\n")
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
