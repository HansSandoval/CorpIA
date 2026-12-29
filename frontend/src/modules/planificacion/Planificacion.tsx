/**
 * Planificación — la planilla de riego. La línea de tiempo se extiende **hacia
 * el lado**: una sola grilla continua, semana tras semana, con scroll
 * horizontal. Cada semana trae su bloque de 7 días + su columna de reposición.
 * El plan se traza automático (histórico de ETo o frecuencia fija, esta última
 * acotable por rango de fechas y bloques) y se ajusta a mano. Lo manual gana; el
 * automático pide confirmación antes de pisarlo. Doble clic en una celda abre
 * color + nota. Ver PLANIFICACION_DISEÑO.md.
 *
 * Este archivo solo compone: el estado vive en `./hooks`, el dibujo en
 * `GrillaSemanas`.
 */
import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { AvisoDeshacer } from "@/design/AvisoDeshacer";
import { useCampo } from "@/context/CampoProvider";
import { FONT_SANS, T } from "@/design/tokens";
import { isoHoy, moverSemana, semanaDe, type Semana } from "@/lib/semana";
import { GrillaSemanas } from "./GrillaSemanas";
import { usePlanesSemana } from "./hooks/usePlanesSemana";
import { useAutoPlan } from "./hooks/useAutoPlan";
import { useEtoHistorico } from "./hooks/useEtoHistorico";
import { useRiegoLargo } from "./hooks/useRiegoLargo";
import { useEdicionContextual } from "./hooks/useEdicionContextual";

export function Planificacion() {
  const { campoId, campo, bloques } = useCampo();
  const [nSemanas, setNSemanas] = useState(3);
  const [base, setBase] = useState<Semana>(() => semanaDe(isoHoy()));

  const semanas = useMemo(
    () => Array.from({ length: nSemanas }, (_, i) => (i === 0 ? base : moverSemana(base, i))),
    [base, nSemanas],
  );

  const plan = usePlanesSemana(campoId, semanas, bloques);
  const auto = useAutoPlan({
    campoId,
    semanas,
    bloques,
    planes: plan.planes,
    planesRef: plan.planesRef,
    guardarAhora: plan.guardarAhora,
    actualizar: plan.actualizar,
    ofrecerDeshacer: plan.ofrecerDeshacer,
  });
  const eto = useEtoHistorico(campoId);
  const largo = useRiegoLargo({ campoId, semanas, setPlanes: plan.setPlanes });
  const popovers = useEdicionContextual();

  return (
    // Los avisos van arriba de la planilla: sin esta envoltura serían una columna más del marco.
    <div style={{ flex: 1, minWidth: 0 }}>
      {plan.errorGuardado && (
        <div
          role="alert"
          style={{
            position: "sticky",
            top: 0,
            zIndex: 30,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            background: T.alertSoft,
            color: T.alert,
            fontFamily: FONT_SANS,
            fontSize: 13,
            fontWeight: 500,
            padding: "10px 18px",
            borderBottom: `1px solid ${T.alert}33`,
          }}
        >
          <span>{plan.errorGuardado}</span>
          <button
            onClick={plan.reintentar}
            className="btn-primario"
            style={{
              fontFamily: FONT_SANS,
              fontSize: 12.5,
              fontWeight: 600,
              color: "#fff",
              background: T.alert,
              border: "none",
              borderRadius: 5,
              padding: "6px 12px",
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            Reintentar ahora
          </button>
        </div>
      )}
      {plan.aviso && (
        <div
          role="alert"
          style={{
            position: "sticky",
            top: 0,
            zIndex: 30,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            background: T.soilSoft,
            color: T.soil,
            fontFamily: FONT_SANS,
            fontSize: 13,
            fontWeight: 500,
            padding: "10px 18px",
            borderBottom: `1px solid ${T.soil}33`,
          }}
        >
          <span>{plan.aviso}</span>
          <button onClick={plan.cerrarAviso} aria-label="Cerrar aviso" style={{ border: "none", background: "none", cursor: "pointer", color: T.soil, padding: 4, display: "grid" }}>
            <X size={16} />
          </button>
        </div>
      )}
      {plan.accion && <AvisoDeshacer {...plan.accion} />}
    <GrillaSemanas
      campoId={campoId}
      campoNombre={campo?.nombre ?? campoId}
      base={base}
      setBase={setBase}
      nSemanas={nSemanas}
      setNSemanas={setNSemanas}
      semanas={semanas}
      bloques={bloques}
      plan={plan}
      auto={auto}
      eto={eto}
      largo={largo}
      popovers={popovers}
    />
    </div>
  );
}
