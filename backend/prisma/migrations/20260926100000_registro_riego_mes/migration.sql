-- Resumen mensual del riego real por bloque, mantenido por trigger.
-- Las pantallas de totales mensuales, temporada e índice de meses leen de acá
-- (~46 filas por mes y campo) en vez de agregar los días (crecen sin límite).
CREATE TABLE "registro_riego_mes" (
    "bloque_id" UUID NOT NULL,
    "mes" DATE NOT NULL,                                   -- primer día del mes
    "horas" DECIMAL(9,2) NOT NULL DEFAULT 0,
    "dias_regados" INTEGER NOT NULL DEFAULT 0,             -- días con horas > 0
    "dias_registrados" INTEGER NOT NULL DEFAULT 0,         -- filas del mes (para borrar el resumen vacío)
    CONSTRAINT "registro_riego_mes_pkey" PRIMARY KEY ("bloque_id", "mes"),
    CONSTRAINT "registro_riego_mes_mes_chk" CHECK (extract(day FROM "mes") = 1),
    CONSTRAINT "registro_riego_mes_bloque_id_fkey" FOREIGN KEY ("bloque_id") REFERENCES "bloques"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE FUNCTION registro_riego_mes_sumar(p_bloque UUID, p_fecha DATE, p_horas NUMERIC, p_signo INTEGER)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO registro_riego_mes (bloque_id, mes, horas, dias_regados, dias_registrados)
  VALUES (p_bloque, date_trunc('month', p_fecha)::date, p_signo * p_horas,
          CASE WHEN p_horas > 0 THEN p_signo ELSE 0 END, p_signo)
  ON CONFLICT (bloque_id, mes) DO UPDATE SET
    horas = registro_riego_mes.horas + EXCLUDED.horas,
    dias_regados = registro_riego_mes.dias_regados + EXCLUDED.dias_regados,
    dias_registrados = registro_riego_mes.dias_registrados + EXCLUDED.dias_registrados;
  DELETE FROM registro_riego_mes
   WHERE bloque_id = p_bloque AND mes = date_trunc('month', p_fecha)::date AND dias_registrados <= 0;
END $$;

CREATE FUNCTION registro_riego_mes_trigger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM registro_riego_mes_sumar(OLD.bloque_id, OLD.fecha, OLD.horas_riego, -1);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM registro_riego_mes_sumar(NEW.bloque_id, NEW.fecha, NEW.horas_riego, 1);
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER registro_riego_mes_sync
AFTER INSERT OR UPDATE OF bloque_id, fecha, horas_riego OR DELETE ON registro_riego
FOR EACH ROW EXECUTE FUNCTION registro_riego_mes_trigger();

-- Carga inicial con lo que ya existe.
INSERT INTO registro_riego_mes (bloque_id, mes, horas, dias_regados, dias_registrados)
SELECT bloque_id, date_trunc('month', fecha)::date, SUM(horas_riego),
       COUNT(*) FILTER (WHERE horas_riego > 0), COUNT(*)
FROM registro_riego GROUP BY 1, 2;
