import { IccProService } from "./icc-pro.service";
import type { IccProCredenciales } from "./icc-pro.types";

const CRED: IccProCredenciales = {
  baseUrl: "http://localhost/iccpro",
  clientId: "Client1",
  clientSecret: "1234",
  usuario: "user_api",
  password: "123456",
};

// Respuesta de /token tal cual el PDF (§"Acquire the token").
function tokenResponse(accessToken: string, refreshToken: string, expiresIn = 7199) {
  return {
    access_token: accessToken,
    token_type: "bearer",
    expires_in: expiresIn,
    refresh_token: refreshToken,
  };
}

function jsonResponse(body: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as Response;
}

describe("IccProService", () => {
  let service: IccProService;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    service = new IccProService();
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it("pide un token por password grant con el body exacto del PDF", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(tokenResponse("tok1", "ref1")));
    fetchMock.mockResolvedValueOnce(jsonResponse([{ Id: 1, Name: "Valve_1", Description: "d" }]));

    await service.listarValvulas(CRED);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost/iccpro/token");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/x-www-form-urlencoded");
    const body = new URLSearchParams(init.body as string);
    expect(body.get("grant_type")).toBe("password");
    expect(body.get("username")).toBe("user_api");
    expect(body.get("password")).toBe("123456");
    expect(body.get("client_id")).toBe("Client1");
    expect(body.get("client_secret")).toBe("1234");
  });

  it("manda el token como Bearer en /api/valves y mapea Id/Name/Description", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(tokenResponse("tok1", "ref1")));
    fetchMock.mockResolvedValueOnce(
      jsonResponse([
        { Id: 899, Name: "Valve_1", Description: "This is valve 1" },
        { Id: 900, Name: "Valve_2", Description: null },
      ]),
    );

    const valvulas = await service.listarValvulas(CRED);

    const [url, init] = fetchMock.mock.calls[1] as [URL, RequestInit];
    expect(String(url)).toBe("http://localhost/iccpro/api/valves");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok1");
    expect(valvulas).toEqual([
      { id: 899, nombre: "Valve_1", descripcion: "This is valve 1" },
      { id: 900, nombre: "Valve_2", descripcion: null },
    ]);
  });

  it("reusa el token cacheado en una segunda llamada (no vuelve a pedir /token)", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(tokenResponse("tok1", "ref1")));
    fetchMock.mockResolvedValueOnce(jsonResponse([]));
    fetchMock.mockResolvedValueOnce(jsonResponse([]));

    await service.listarValvulas(CRED);
    await service.listarValvulas(CRED);

    expect(fetchMock).toHaveBeenCalledTimes(3); // 1 token + 2 listas, no un 2° token
  });

  it("arma la query de accumulation/valves con fromdatetime/todatetime/resolution=día y aplana Time×Data", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(tokenResponse("tok1", "ref1")));
    fetchMock.mockResolvedValueOnce(
      jsonResponse([
        {
          Time: "20260906000000",
          Data: [
            { Id: 3, WaterVolume: 120, WaterTime: 3600 },
            { Id: 2, WaterVolume: 80, WaterTime: 1800 },
          ],
        },
        {
          Time: "20260907000000",
          Data: [{ Id: 3, WaterVolume: 0, WaterTime: 0 }],
        },
      ]),
    );

    const dias = await service.accumulacionDiaria(CRED, "2026-09-06", "2026-09-07", [3, 2]);

    const [url] = fetchMock.mock.calls[1] as [URL];
    const params = new URL(String(url)).searchParams;
    expect(params.get("utc")).toBe("true");
    expect(params.get("fromdatetime")).toBe("20260906000000");
    expect(params.get("todatetime")).toBe("20260907235959");
    expect(params.get("resolution")).toBe("2"); // Daily, ver PDF tabla de Resolution
    expect(params.getAll("id")).toEqual(["3", "2"]);

    expect(dias).toEqual([
      { fecha: "2026-09-06", valvulaId: 3, aguaVolumenLitros: 120, aguaTiempoSegundos: 3600 },
      { fecha: "2026-09-06", valvulaId: 2, aguaVolumenLitros: 80, aguaTiempoSegundos: 1800 },
      { fecha: "2026-09-07", valvulaId: 3, aguaVolumenLitros: 0, aguaTiempoSegundos: 0 },
    ]);
  });

  it("usa refresh_token en vez de password grant cuando el token cacheado venció", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(tokenResponse("tok1", "ref1", 1))); // vence casi al toque
    fetchMock.mockResolvedValueOnce(jsonResponse([]));
    fetchMock.mockResolvedValueOnce(jsonResponse(tokenResponse("tok2", "ref2")));
    fetchMock.mockResolvedValueOnce(jsonResponse([]));

    await service.listarValvulas(CRED);
    await service.listarValvulas(CRED);

    const [, refreshInit] = fetchMock.mock.calls[2] as [string, RequestInit];
    const body = new URLSearchParams(refreshInit.body as string);
    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("refresh_token")).toBe("ref1");

    const [, secondListInit] = fetchMock.mock.calls[3] as [URL, RequestInit];
    expect((secondListInit.headers as Record<string, string>).Authorization).toBe("Bearer tok2");
  });

  it("propaga un error legible si /token responde con error HTTP", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "invalid_grant" }, false, 400));

    await expect(service.listarValvulas(CRED)).rejects.toThrow(/ICC PRO \/token respondió 400/);
  });

  it("sincronizarRiego sigue sin implementar (falta credenciales + mapeo de bloques)", async () => {
    await expect(service.sincronizarRiego("la-redonda")).rejects.toThrow(/mapeo bloque/);
  });
});
