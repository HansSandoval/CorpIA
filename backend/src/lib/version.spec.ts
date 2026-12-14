import { ConflictException } from "@nestjs/common";
import { exigirVersion, SIN_GUARDAR } from "./version";

const v = new Date("2026-12-13T10:00:00.123Z");

describe("exigirVersion", () => {
  it("deja pasar la misma versión, sin versión y cuando todavía no hay nada guardado", () => {
    expect(() => exigirVersion(v, v.toISOString(), "X")).not.toThrow();
    expect(() => exigirVersion(v, undefined, "X")).not.toThrow();
    expect(() => exigirVersion(null, SIN_GUARDAR, "X")).not.toThrow();
    expect(() => exigirVersion(null, v.toISOString(), "X")).not.toThrow();
  });
  it("rechaza otra versión, y crear cuando otro ya creó", () => {
    expect(() => exigirVersion(v, "2026-12-13T10:00:00.122Z", "X")).toThrow(ConflictException);
    expect(() => exigirVersion(v, SIN_GUARDAR, "X")).toThrow(ConflictException);
  });
});
