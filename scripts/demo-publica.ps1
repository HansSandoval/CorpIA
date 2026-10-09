<#
  Demo publica de CorpIA: levanta el backend (compilado), la version demo del
  frontend y un tunel gratuito de Cloudflare, y se queda vigilando. Si una
  pieza se cae la vuelve a levantar; todo queda anotado en .demo\estado.log.
  (Sin tildes a proposito: Windows PowerShell 5.1 lee los .ps1 sin BOM como ANSI.)

  Uso (desde la carpeta del proyecto):
    powershell -ExecutionPolicy Bypass -File scripts\demo-publica.ps1            levanta y vigila
    powershell -ExecutionPolicy Bypass -File scripts\demo-publica.ps1 -Estado    muestra link y estado
    powershell -ExecutionPolicy Bypass -File scripts\demo-publica.ps1 -Detener   cierra lo que levanto

  El link publico queda en .demo\link.txt. OJO: es un "quick tunnel"; si el
  tunel se reinicia (equipo suspendido, corte largo de internet) el link CAMBIA.
  El equipo debe quedar encendido, enchufado y sin suspenderse (tapa abierta).
#>
param(
  [switch]$Detener,
  [switch]$Estado,
  [switch]$SinCompilar,
  [int]$CadaSegundos = 60
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$raiz = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $raiz 'backend'
$frontend = Join-Path $raiz 'frontend'
$dir = Join-Path $raiz '.demo'
$archivoPids = Join-Path $dir 'pids.json'
$archivoLink = Join-Path $dir 'link.txt'
$archivoLog = Join-Path $dir 'estado.log'
New-Item -ItemType Directory -Force $dir | Out-Null

$PUERTO_API = 3000
$PUERTO_WEB = 4173

function Anotar([string]$msg) {
  $linea = "{0}  {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg
  Add-Content -Path $archivoLog -Value $linea -Encoding UTF8
  Write-Host $linea
}

# Codigo HTTP de una URL (0 = sin respuesta).
function Codigo([string]$url) {
  try {
    return [int](Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 12).StatusCode
  } catch {
    if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode.value__ }
    return 0
  }
}

# Un proceso "es el nuestro" solo si coincide PID, nombre y hora de inicio (los PID se reutilizan).
function Vivo($p) {
  if (-not $p) { return $false }
  $x = Get-Process -Id $p.id -ErrorAction SilentlyContinue
  if (-not $x) { return $false }
  return ($x.ProcessName -eq $p.nombre) -and ($x.StartTime.Ticks -eq [long]$p.inicio)
}

function Ficha($proc, [string]$nombre) {
  return @{ id = $proc.Id; nombre = $nombre; inicio = $proc.StartTime.Ticks }
}

function LeerPids {
  if (-not (Test-Path $archivoPids)) { return $null }
  try { return Get-Content $archivoPids -Raw | ConvertFrom-Json } catch { return $null }
}

function GuardarPids {
  @{ supervisor = $script:pSupervisor; backend = $script:pBackend; web = $script:pWeb; tunel = $script:pTunel; link = $script:link } |
    ConvertTo-Json -Depth 4 | Set-Content -Path $archivoPids -Encoding UTF8
}

function Cerrar($p, [string]$que) {
  if (Vivo $p) {
    Stop-Process -Id $p.id -Force -Confirm:$false -ErrorAction SilentlyContinue
    Write-Host "cerrado $que (PID $($p.id))"
  }
}

# ------------------------------------------------------------------ -Detener
if ($Detener) {
  $g = LeerPids
  if (-not $g) { Write-Host 'No hay nada registrado que cerrar.'; exit 0 }
  Cerrar $g.supervisor 'supervisor'
  Cerrar $g.tunel 'tunel'
  Cerrar $g.web 'version demo'
  Cerrar $g.backend 'backend'
  Remove-Item $archivoPids -ErrorAction SilentlyContinue
  Add-Content -Path $archivoLog -Value ("{0}  DETENIDO a mano" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')) -Encoding UTF8
  exit 0
}

# ------------------------------------------------------------------- -Estado
if ($Estado) {
  $g = LeerPids
  if (-not $g) { Write-Host 'La demo no esta levantada.'; exit 0 }
  Write-Host "Link:        $($g.link)"
  Write-Host "Supervisor:  $(if (Vivo $g.supervisor) { 'vivo' } else { 'CAIDO' })"
  Write-Host "Backend:     $(if (Vivo $g.backend) { 'vivo' } else { 'CAIDO' })  -> http $(Codigo "http://localhost:$PUERTO_API/campos") (esperado 401)"
  Write-Host "Version web: $(if (Vivo $g.web) { 'vivo' } else { 'CAIDO' })  -> http $(Codigo "http://localhost:$PUERTO_WEB/") (esperado 200)"
  Write-Host "Tunel:       $(if (Vivo $g.tunel) { 'vivo' } else { 'CAIDO' })  -> http $(Codigo "$($g.link)/api/campos") (esperado 401)"
  Write-Host '--- ultimas lineas del registro'
  Get-Content $archivoLog -Tail 15
  exit 0
}

# ------------------------------------------------------------------ arranque
$previo = LeerPids
if ($previo -and (Vivo $previo.supervisor)) {
  Write-Host "Ya hay una demo corriendo (supervisor PID $($previo.supervisor.id)). Link: $($previo.link)"
  Write-Host 'Para reiniciarla: primero -Detener.'
  exit 1
}

$cloudflared = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
if (-not $cloudflared) { $cloudflared = 'C:\Program Files (x86)\cloudflared\cloudflared.exe' }
if (-not (Test-Path $cloudflared)) { throw 'No encuentro cloudflared. Instalar: winget install Cloudflare.cloudflared' }

foreach ($puerto in $PUERTO_API, $PUERTO_WEB) {
  if (Get-NetTCPConnection -LocalPort $puerto -State Listen -ErrorAction SilentlyContinue) {
    throw "El puerto $puerto ya esta en uso. Cierra lo que lo ocupa (o usa -Detener) y reintenta."
  }
}

$yo = Get-Process -Id $PID
$script:pSupervisor = Ficha $yo 'powershell'
$script:pBackend = $null
$script:pWeb = $null
$script:pTunel = $null
$script:link = ''

Anotar '=== INICIO de la demo publica ==='

if (-not $SinCompilar) {
  Anotar 'compilando backend...'
  cmd /c "cd /d `"$backend`" && npm run build > `"$dir\build-backend.log`" 2>&1"
  if ($LASTEXITCODE -ne 0) { throw "Fallo la compilacion del backend (ver $dir\build-backend.log)" }
  Anotar 'compilando frontend (modo demo)...'
  cmd /c "cd /d `"$frontend`" && node node_modules\vite\bin\vite.js build --mode demo > `"$dir\build-frontend.log`" 2>&1"
  if ($LASTEXITCODE -ne 0) { throw "Fallo la compilacion del frontend (ver $dir\build-frontend.log)" }
}

function IniciarBackend {
  $p = Start-Process -FilePath 'node' -ArgumentList '--env-file=.env', 'dist/main.js' -WorkingDirectory $backend -WindowStyle Hidden `
    -RedirectStandardOutput "$dir\backend.out.log" -RedirectStandardError "$dir\backend.err.log" -PassThru
  $script:pBackend = Ficha $p 'node'
  GuardarPids
  Anotar "backend iniciado (PID $($p.Id))"
}

function IniciarWeb {
  $p = Start-Process -FilePath 'node' -ArgumentList 'node_modules\vite\bin\vite.js', 'preview', '--mode', 'demo' -WorkingDirectory $frontend -WindowStyle Hidden `
    -RedirectStandardOutput "$dir\web.out.log" -RedirectStandardError "$dir\web.err.log" -PassThru
  $script:pWeb = Ficha $p 'node'
  GuardarPids
  Anotar "version demo iniciada (PID $($p.Id))"
}

function IniciarTunel {
  Remove-Item "$dir\tunel.err.log", "$dir\tunel.out.log" -ErrorAction SilentlyContinue
  $p = Start-Process -FilePath $cloudflared -ArgumentList 'tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', "http://localhost:$PUERTO_WEB" -WindowStyle Hidden `
    -RedirectStandardOutput "$dir\tunel.out.log" -RedirectStandardError "$dir\tunel.err.log" -PassThru
  $script:pTunel = Ficha $p 'cloudflared'
  $nuevo = ''
  foreach ($i in 1..40) {
    Start-Sleep -Seconds 2
    $m = Select-String -Path "$dir\tunel.err.log", "$dir\tunel.out.log" -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($m) { $nuevo = $m.Matches[0].Value; break }
  }
  if ($nuevo -and $nuevo -ne $script:link) {
    if ($script:link) { Anotar "LINK NUEVO (el anterior dejo de servir): $nuevo" } else { Anotar "link: $nuevo" }
    $script:link = $nuevo
    Set-Content -Path $archivoLink -Value $nuevo -Encoding ASCII
  } elseif (-not $nuevo) {
    Anotar 'el tunel no entrego link (se reintenta en el proximo ciclo)'
  }
  GuardarPids
}

function Esperar([string]$url, [int]$esperado, [int]$intentos) {
  foreach ($i in 1..$intentos) {
    if ((Codigo $url) -eq $esperado) { return $true }
    Start-Sleep -Seconds 2
  }
  return $false
}

IniciarBackend
if (-not (Esperar "http://localhost:$PUERTO_API/campos" 401 45)) { Anotar 'AVISO: el backend no respondio a tiempo (ver backend.err.log)' }
IniciarWeb
if (-not (Esperar "http://localhost:$PUERTO_WEB/" 200 30)) { Anotar 'AVISO: la version demo no respondio a tiempo (ver web.err.log)' }
IniciarTunel
if ($script:link) {
  if (Esperar "$($script:link)/api/campos" 401 30) { Anotar 'TODO ARRIBA: el link responde desde internet' } else { Anotar 'AVISO: el link aun no responde desde internet' }
}

# ---------------------------------------------------------------- vigilancia
$fallasApi = 0; $fallasWeb = 0; $fallasTunel = 0
$ciclos = 0; $ciclosOk = 0
$ultimo = Get-Date

while ($true) {
  Start-Sleep -Seconds $CadaSegundos
  $ahora = Get-Date
  $hueco = ($ahora - $ultimo).TotalSeconds
  if ($hueco -gt ($CadaSegundos * 3 + 60)) {
    Anotar ("el equipo estuvo suspendido o congelado unos {0:N0} min" -f ($hueco / 60))
  }
  $ultimo = $ahora
  $ciclos++
  $todoBien = $true

  # Backend
  if ((Codigo "http://localhost:$PUERTO_API/campos") -eq 401) { $fallasApi = 0 } else { $fallasApi++; $todoBien = $false }
  if (-not (Vivo $script:pBackend) -or $fallasApi -ge 3) {
    Anotar "backend caido (proceso vivo: $(Vivo $script:pBackend), fallas seguidas: $fallasApi) -> se reinicia"
    Cerrar $script:pBackend 'backend'
    IniciarBackend
    [void](Esperar "http://localhost:$PUERTO_API/campos" 401 45)
    $fallasApi = 0
  }

  # Version demo
  if ((Codigo "http://localhost:$PUERTO_WEB/") -eq 200) { $fallasWeb = 0 } else { $fallasWeb++; $todoBien = $false }
  if (-not (Vivo $script:pWeb) -or $fallasWeb -ge 3) {
    Anotar "version demo caida (proceso vivo: $(Vivo $script:pWeb), fallas seguidas: $fallasWeb) -> se reinicia"
    Cerrar $script:pWeb 'version demo'
    IniciarWeb
    [void](Esperar "http://localhost:$PUERTO_WEB/" 200 30)
    $fallasWeb = 0
  }

  # Tunel: se prueba desde afuera, pasando por internet.
  $cod = if ($script:link) { Codigo "$($script:link)/api/campos" } else { 0 }
  if ($cod -eq 401) {
    if ($fallasTunel -gt 0) { Anotar "el link volvio a responder (estuvo $fallasTunel min sin responder)" }
    $fallasTunel = 0
  } else {
    $fallasTunel++; $todoBien = $false
    if ($fallasTunel -eq 1) { Anotar "el link no responde desde internet (http $cod)" }
  }
  # Proceso muerto: reinicio inmediato. Proceso vivo pero sin responder 5 min: Cloudflare lo dio de baja.
  if (-not (Vivo $script:pTunel) -or $fallasTunel -ge 5) {
    Anotar "tunel caido (proceso vivo: $(Vivo $script:pTunel), min sin responder: $fallasTunel) -> se reinicia; el link va a cambiar"
    Cerrar $script:pTunel 'tunel'
    IniciarTunel
    $fallasTunel = 0
  }

  if ($todoBien) { $ciclosOk++ }
  if ($ciclos % 30 -eq 0) { Anotar "sigue arriba: $ciclosOk de $ciclos chequeos sin fallas. Link: $($script:link)" }
}
