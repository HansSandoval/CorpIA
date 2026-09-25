"""Extrae de `Registro Riegos - 2026.xlsx` los datos que consume el frontend
(fixtures) y el seed del backend, a un solo JSON.

Uso:
    python extraer_excel.py "ruta/al/Registro Riegos - 2026.xlsx" salida.json

Requiere openpyxl. El resultado se copia a:
    frontend/src/data/excel-data.json
    backend/prisma/seed-data.json

Nada de esto se recalcula en runtime: es una foto del Excel al momento de correr
el script. Cuando el Excel cambie, volver a correrlo.

Mecánica que replica (hoja `Resumen por semana`):
    mm_por_riego   = BD col P = pp_sistema × horas_normales
    mm_recuperados = dias_regados × mm_por_riego
    demanda        = promedio(ET0 de los 7 dias) × 7
    reposicion_%   = mm_recuperados × 100 / demanda
"""
from __future__ import annotations

import datetime
import json
import sys

import openpyxl


def num(v):
    if v is None:
        return None
    if isinstance(v, str):
        v = v.strip().replace(",", ".")
        try:
            return float(v)
        except ValueError:
            return None
    if isinstance(v, (int, float)):
        return float(v)
    return None


def txt(v):
    return str(v).strip() if v is not None else ""


def extraer(path: str) -> dict:
    wb = openpyxl.load_workbook(path, data_only=True)

    # --- BD: bloques -----------------------------------------------------
    ws = wb["BD"]
    bloques = []
    for r in range(2, ws.max_row + 1):
        cod = ws.cell(row=r, column=2).value
        if not cod:
            continue
        cod = str(cod).strip().upper()
        pp = round(num(ws.cell(row=r, column=14).value), 3)          # N: PRECIPITACION SISTEMA (mm/h)
        horas_norm = num(ws.cell(row=r, column=15).value)            # O: HORAS NORMALES DE RIEGO
        mm_riego = round(num(ws.cell(row=r, column=16).value), 3)    # P: PRECIPITACION POR riego
        bloques.append({
            "codigo": cod,
            "cuenta": str(ws.cell(row=r, column=1).value),
            "sector": cod[:3],
            "orientacion": cod[-1],
            "especie": txt(ws.cell(row=r, column=4).value),
            "variedad": txt(ws.cell(row=r, column=5).value),
            "anio_plantacion": num(ws.cell(row=r, column=6).value),
            "superficie_ha": num(ws.cell(row=r, column=7).value),
            "q_emisor_lh": num(ws.cell(row=r, column=11).value),
            "emisores_pl": num(ws.cell(row=r, column=13).value),
            "pp_sistema_mmh": pp,
            "horas_normales": horas_norm,
            "mm_por_riego": mm_riego,
            "m3_caudalimetro": {
                m: num(ws.cell(row=r, column=17 + i).value)
                for i, m in enumerate(
                    ["ene", "feb", "mar", "abr", "may", "jun",
                     "jul", "ago", "sep", "oct", "nov", "dic"])
            },
        })

    # --- Programa riego Paltos LR: plantillas (referencia) + ETo hist ---
    ws = wb["Programa riego Paltos LR"]

    def leer_plantilla(r0):
        filas = []
        for k in range(12):
            r = r0 + k
            filas.append({
                "estado_fenologico": txt(ws.cell(row=r, column=2).value),
                "mes": txt(ws.cell(row=r, column=3).value),
                "pct_reposicion": num(ws.cell(row=r, column=4).value),
                "riegos_largos": txt(ws.cell(row=r, column=5).value),
                "mm_riego_ha": num(ws.cell(row=r, column=6).value),
                "et_prom_2023_25": round(num(ws.cell(row=r, column=7).value) or 0, 2),
                "etc": round(num(ws.cell(row=r, column=8).value) or 0, 2),
                "nro_riegos_mes": round(num(ws.cell(row=r, column=9).value) or 0, 2),
                "observaciones": txt(ws.cell(row=r, column=11).value),
            })
        return filas

    plantillas = {
        "ORIENTE": {"nombre": txt(ws.cell(row=4, column=2).value), "meses": leer_plantilla(6)},
        "CENTRO": {"nombre": txt(ws.cell(row=23, column=2).value), "meses": leer_plantilla(25)},
        "PONIENTE": {"nombre": txt(ws.cell(row=42, column=2).value), "meses": leer_plantilla(44)},
    }

    anios = [ws.cell(row=3, column=c).value for c in range(14, 25)]
    eto_hist = []
    for k in range(12):
        r = 4 + k
        row = {"mes": txt(ws.cell(row=r, column=13).value)}
        for i, a in enumerate(anios):
            v = num(ws.cell(row=r, column=14 + i).value)
            if a is not None:
                row[str(a).strip()] = round(v, 2) if v is not None else None
        eto_hist.append(row)

    # --- Registro Riegos: grilla diaria COMPLETA -----------------------
    ws = wb["Registro Riegos"]
    fechas = [(c, ws.cell(row=3, column=c).value) for c in range(2, ws.max_column + 1)]
    fechas = [(c, v.date().isoformat()) for c, v in fechas if hasattr(v, "date")]
    col_by_date = {d: c for c, d in fechas}

    et0_dia = {d: num(ws.cell(row=4, column=c).value) for c, d in fechas}
    preci_dia = {d: num(ws.cell(row=5, column=c).value) for c, d in fechas}

    registro = {}
    mensual = {}
    for r in range(6, ws.max_row + 1):
        cod = ws.cell(row=r, column=1).value
        if not cod:
            continue
        cod = str(cod).strip().upper()
        serie = {}
        agg = {}
        for c, d in fechas:
            v = num(ws.cell(row=r, column=c).value)
            if v is None:
                continue
            serie[d] = v
            a = agg.setdefault(d[:7], {"horas": 0.0, "dias": 0})
            a["horas"] += v
            a["dias"] += 1 if v > 0 else 0
        registro[cod] = serie
        mensual[cod] = {k: {"horas": round(x["horas"], 2), "dias": x["dias"]} for k, x in agg.items()}

    # --- Resumen por semana: fecha/horas del ultimo riego largo -------
    ws = wb["Resumen por semana"]
    riego_largo = {}
    for r in range(12, 60):
        cod = ws.cell(row=r, column=1).value
        if not cod:
            continue
        cod = str(cod).strip().upper()
        if cod.startswith("TOTAL"):  # fila de totales, no es un bloque
            continue
        f = ws.cell(row=r, column=8).value
        h = num(ws.cell(row=r, column=9).value)
        riego_largo[cod] = {
            "ultimo": f.date().isoformat() if hasattr(f, "date") else None,
            "horas": h,
        }

    fechas_iso = sorted(col_by_date)
    return {
        "meta": {
            "fundo": "La Redonda",
            "generado": datetime.date.today().isoformat(),
            "fuente": "Registro Riegos - 2026.xlsx",
            "rango": [fechas_iso[0], fechas_iso[-1]] if fechas_iso else None,
            "dias_ciclo_riego_largo": 15,
        },
        "bloques": bloques,
        "plantillas": plantillas,
        "eto_historico_mensual": eto_hist,
        "clima_diario": {
            "et0": {d: et0_dia[d] for d in fechas_iso},
            "preci": {d: preci_dia[d] for d in fechas_iso},
        },
        "registro_diario": registro,
        "registro_mensual": mensual,
        "riego_largo": riego_largo,
    }


if __name__ == "__main__":
    src = sys.argv[1] if len(sys.argv) > 1 else "Registro Riegos - 2026.xlsx"
    dst = sys.argv[2] if len(sys.argv) > 2 else "excel-data.json"
    data = extraer(src)
    with open(dst, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=1)
    print(f"OK -> {dst}  ({len(data['bloques'])} bloques, rango {data['meta']['rango']})")
