import crypto from 'node:crypto';
import JSZip from 'jszip';
import { randomKeyBytes, sha256Hex, xorEncodeToBytes } from './crypto.ts';

export type ProbeTarget = 'windows' | 'linux' | 'macos' | 'python';

export interface ProbeOptions {
  language: 'python' | 'powershell' | 'bash';
  serverUrl: string;
  internalServerUrl?: string;
  externalServerUrl?: string;
  registrationToken: string;
  clientLabel?: string;
}

export function normalizeProbeTarget(raw?: string): ProbeTarget {
  const clean = (raw || '').trim().toLowerCase();
  if (clean === 'windows' || clean === 'win' || clean === 'powershell' || clean === 'ps1') {
    return 'windows';
  }
  if (clean === 'macos' || clean === 'mac' || clean === 'darwin' || clean === 'osx') {
    return 'macos';
  }
  if (clean === 'linux' || clean === 'bash' || clean === 'sh' || clean === 'unix') {
    return 'linux';
  }
  return 'python';
}

function toProbeEndpoint(rawUrl?: string): string {
  const clean = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (clean.endsWith('/api/probe/register')) return clean;
  return `${clean}/api/probe/register`;
}

export function generateProbeScript(opts: ProbeOptions): { filename: string; content: string } {
  const internalEndpoint = toProbeEndpoint(opts.internalServerUrl);
  const externalEndpoint = toProbeEndpoint(opts.externalServerUrl || opts.serverUrl);
  const endpoints = [internalEndpoint, externalEndpoint].filter(
    (u, idx, arr) => Boolean(u) && arr.indexOf(u) === idx,
  );
  const keyBytes = randomKeyBytes(16);
  const urlsEnc = endpoints.map((ep) => xorEncodeToBytes(ep, keyBytes));

  if (opts.language === 'python') {
    const content = `#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Cheiron — Sonda de Análisis e Inscripción de Hardware
Recopila el identificador único del procesador, propiedades del equipo y
metadatos opcionales del usuario. Empaqueta y cifra los datos antes de
transmitirlos al servidor Cheiron o guardar un archivo .chp para carga manual.
"""
import base64
import hashlib
import json
import os
import platform
import re
import socket
import subprocess
import sys
import urllib.error
import urllib.request
import uuid

_K = ${JSON.stringify(keyBytes)}
_ES = ${JSON.stringify(urlsEnc)}
_T = ${JSON.stringify(opts.registrationToken)}

def _d(data, key):
    return bytes(b ^ key[i % len(key)] for i, b in enumerate(data)).decode("utf-8")

def _run(cmd):
    try:
        out = subprocess.check_output(cmd, shell=False, stderr=subprocess.DEVNULL, timeout=8)
        return out.decode("utf-8", errors="ignore").strip()
    except Exception:
        return ""

def _get_cpu_id():
    sysname = platform.system().lower()
    if sysname == "windows":
        ps = _run(["powershell", "-NoProfile", "-Command", "(Get-CimInstance Win32_Processor | Select-Object -First 1 -ExpandProperty ProcessorId)"])
        if ps:
            return ps.splitlines()[0].strip()
        wmic = _run(["wmic", "cpu", "get", "processorid"])
        lines = [l.strip() for l in wmic.splitlines() if l.strip() and "processorid" not in l.lower()]
        if lines:
            return lines[0]
    elif sysname == "linux":
        try:
            with open("/etc/machine-id", "r", encoding="utf-8") as f:
                mid = f.read().strip()
                if mid:
                    return mid
        except Exception:
            pass
        try:
            with open("/proc/cpuinfo", "r", encoding="utf-8") as f:
                for line in f:
                    if line.lower().startswith(("serial", "model name", "physical id")):
                        val = line.split(":", 1)[-1].strip()
                        if val:
                            return val
        except Exception:
            pass
    elif sysname == "darwin":
        out = _run(["ioreg", "-rd1", "-c", "IOPlatformExpertDevice"])
        m = re.search(r'"IOPlatformUUID"\\s*=\\s*"([^"]+)"', out)
        if m:
            return m.group(1)
    return f"{platform.node()}-{uuid.getnode()}"

def _get_ram_gb():
    try:
        sysname = platform.system().lower()
        if sysname == "linux":
            with open("/proc/meminfo", "r", encoding="utf-8") as f:
                for line in f:
                    if line.startswith("MemTotal:"):
                        kb = int(line.split()[1])
                        return f"{round(kb / 1024 / 1024, 1)}"
        elif sysname == "windows":
            out = _run(["powershell", "-NoProfile", "-Command", "[math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB, 1)"])
            if out:
                return out.splitlines()[0].strip()
        elif sysname == "darwin":
            out = _run(["sysctl", "-n", "hw.memsize"])
            if out.isdigit():
                return f"{round(int(out) / (1024 ** 3), 1)}"
    except Exception:
        pass
    return "N/D"

def _get_geo():
    try:
        req = urllib.request.Request("https://ipapi.co/json/", headers={"User-Agent": "CheironProbe/1.0"})
        with urllib.request.urlopen(req, timeout=4) as resp:
            d = json.loads(resp.read().decode("utf-8"))
            parts = [d.get("city"), d.get("region"), d.get("country_name")]
            return ", ".join(p for p in parts if p)
    except Exception:
        return ""

def _seal(payload_dict, token):
    raw = json.dumps(payload_dict, ensure_ascii=False).encode("utf-8")
    key = hashlib.sha256(token.encode("utf-8")).digest()
    enc = bytes(b ^ key[i % len(key)] for i, b in enumerate(raw))
    return base64.b64encode(enc).decode("ascii")

def main():
    print("==============================================")
    print("  CHEIRON — Sonda de Registro de Equipo")
    print("==============================================")
    if ${JSON.stringify(Boolean(opts.clientLabel))}:
        print("Cliente asignado: " + ${JSON.stringify(opts.clientLabel || '')})

    cpu_id = _get_cpu_id()
    hostname = socket.gethostname()
    os_name = platform.system()
    os_version = platform.release()
    arch = platform.machine()
    cpu_model = platform.processor() or arch
    ram_gb = _get_ram_gb()
    mac_hash = hashlib.sha256(str(uuid.getnode()).encode("utf-8")).hexdigest()[:24]
    geo = _get_geo()

    print(f"Equipo detectado: {hostname} ({os_name} {os_version}, {arch})")
    print(f"Memoria RAM: {ram_gb} GB | Procesador ID: {cpu_id[:6]}••••{cpu_id[-4:] if len(cpu_id) > 8 else ''}")
    if geo:
        print(f"Ubicación aproximada: {geo}")

    department = ""
    area = ""
    description = ""
    profession = ""
    medical_specialty = ""
    facility_type = ""
    active_users_estimate = 1
    marketing_consent = False

    if sys.stdin.isatty():
        print("\\nDatos opcionales del equipo (Enter para omitir):")
        department = input("  Departamento o servicio: ").strip()
        area = input("  Área o unidad clínica: ").strip()
        description = input("  Descripción del equipo: ").strip()
        print("\\n--- Perfil profesional clínico (opcional, con consentimiento) ---")
        print("NO se recopilan datos de pacientes ni historias clínicas.")
        print("Estos datos se usan para estadísticas agregadas y tips")
        print("publicitarios exclusivamente en licencias gratuitas.")
        ans = input("¿Acepta compartir su perfil profesional para estos fines? (s/N): ").strip().lower()
        if ans in ("s", "si", "sí", "y", "yes"):
            marketing_consent = True
            profession = input("  Profesión (ej. Médico Especialista, Enfermería, Farmacia): ").strip()
            medical_specialty = input("  Especialidad (ej. Medicina Crítica/UCI, Cardiología, Urgencias): ").strip()
            facility_type = input("  Tipo de institución (Hospital, Clínica, Consultorio, Laboratorio): ").strip()
            users_raw = input("  Usuarios estimados en este equipo [1]: ").strip()
            if users_raw.isdigit():
                active_users_estimate = max(1, int(users_raw))

    payload = {
        "cpuId": cpu_id,
        "hostname": hostname,
        "osName": os_name,
        "osVersion": os_version,
        "architecture": arch,
        "cpuModel": cpu_model,
        "ramGb": ram_gb,
        "macHash": mac_hash,
        "geoLocation": geo,
        "department": department,
        "area": area,
        "description": description,
        "profession": profession,
        "medicalSpecialty": medical_specialty,
        "facilityType": facility_type,
        "activeUsersEstimate": active_users_estimate,
        "marketingConsent": marketing_consent,
    }

    envelope = _seal(payload, _T)
    body = json.dumps({"token": _T, "envelope": envelope}).encode("utf-8")

    # Guardar respaldo local cifrado (.chp) por si no hay salida directa
    chp_name = f"cheiron_{re.sub(r'[^a-zA-Z0-9_-]', '_', hostname)}.chp"
    with open(chp_name, "w", encoding="utf-8") as f:
        json.dump({"token": _T, "envelope": envelope}, f)

    endpoints = [_d(e, _K) for e in _ES]
    last_err = None
    for endpoint in endpoints:
        req = urllib.request.Request(
            endpoint,
            data=body,
            headers={"Content-Type": "application/json", "User-Agent": "CheironProbe/1.0"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                result = json.loads(resp.read().decode("utf-8"))
                print("\\n[OK] Equipo registrado en Cheiron.")
                print(f"     Código de máquina: {result.get('machineCode', 'N/D')}")
                print(f"     Respaldo cifrado:  {os.path.abspath(chp_name)}")
                return
        except urllib.error.HTTPError as e:
            last_err = f"HTTP {e.code}"
        except Exception as e:
            last_err = str(e)

    print(f"\\n[AVISO] No se pudo conectar directamente con Cheiron ({last_err}).")
    print(f"        Importe manualmente el archivo cifrado en Cheiron: {os.path.abspath(chp_name)}")
    sys.exit(1)

if __name__ == "__main__":
    main()
`;
    return { filename: 'cheiron_probe.py', content };
  }

  if (opts.language === 'powershell') {
    const content = `<#
  Cheiron — Sonda de Análisis e Inscripción de Hardware (Windows PowerShell)
  Empaqueta y cifra los datos del procesador antes de enviarlos al servidor Cheiron.
#>
$ErrorActionPreference = "Stop"
[byte[]]$K = ${keyBytes.join(',')}
$EndpointsEnc = @(
${urlsEnc.map((arr) => `  ,@(${arr.join(',')})`).join('\n')}
)
$Token = "${opts.registrationToken}"

function Unprotect-Bytes([byte[]]$Data, [byte[]]$Key) {
  $out = New-Object byte[] $Data.Length
  for ($i = 0; $i -lt $Data.Length; $i++) {
    $out[$i] = $Data[$i] -bxor $Key[$i % $Key.Length]
  }
  return [System.Text.Encoding]::UTF8.GetString($out)
}

$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$cs  = Get-CimInstance Win32_ComputerSystem
$os  = Get-CimInstance Win32_OperatingSystem
$cpuId = if ($cpu.ProcessorId) { $cpu.ProcessorId.Trim() } else { "$env:COMPUTERNAME-$($cs.Model)" }
$ramGb = [math]::Round($cs.TotalPhysicalMemory / 1GB, 1)

$macRaw = (Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | Select-Object -First 1).MacAddress
$sha = [System.Security.Cryptography.SHA256]::Create()
$macHash = ([System.BitConverter]::ToString($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes("$macRaw")))).Replace("-","").ToLower().Substring(0,24)

Write-Host "=============================================="
Write-Host "  CHEIRON — Sonda de Registro (Windows)"
Write-Host "=============================================="
$department = Read-Host "Departamento o servicio (opcional)"
$area       = Read-Host "Área o unidad clínica (opcional)"
$desc       = Read-Host "Descripción del equipo (opcional)"
$profession = ""
$specialty  = ""
$facility   = ""
$usersEst   = 1
$consent    = $false
Write-Host ""
Write-Host "NO se recopilan datos de pacientes ni historias clínicas."
$ans = Read-Host "¿Acepta compartir su perfil profesional para estadísticas y tips en licencias gratuitas? (s/N)"
if ($ans -match '^(s|si|sí|y|yes)$') {
  $consent    = $true
  $profession = Read-Host "Profesión (ej. Médico Especialista, Enfermería, Farmacia)"
  $specialty  = Read-Host "Especialidad (ej. Medicina Crítica/UCI, Cardiología, Urgencias)"
  $facility   = Read-Host "Tipo de institución (Hospital, Clínica, Consultorio, Laboratorio)"
  $uRaw       = Read-Host "Usuarios estimados en este equipo [1]"
  if ($uRaw -match '^\d+$' -and [int]$uRaw -gt 0) { $usersEst = [int]$uRaw }
}

$payload = @{
  cpuId               = $cpuId
  hostname            = $env:COMPUTERNAME
  osName              = $os.Caption
  osVersion           = $os.Version
  architecture        = $env:PROCESSOR_ARCHITECTURE
  cpuModel            = $cpu.Name
  ramGb               = "$ramGb"
  macHash             = $macHash
  geoLocation         = ""
  department          = $department
  area                = $area
  description         = $desc
  profession          = $profession
  medicalSpecialty    = $specialty
  facilityType        = $facility
  activeUsersEstimate = $usersEst
  marketingConsent    = $consent
} | ConvertTo-Json -Compress

$rawBytes = [System.Text.Encoding]::UTF8.GetBytes($payload)
$keyHash  = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($Token))
$encBytes = New-Object byte[] $rawBytes.Length
for ($i = 0; $i -lt $rawBytes.Length; $i++) {
  $encBytes[$i] = $rawBytes[$i] -bxor $keyHash[$i % $keyHash.Length]
}
$envelope = [Convert]::ToBase64String($encBytes)
$body = @{ token = $Token; envelope = $envelope } | ConvertTo-Json -Compress

$chpPath = Join-Path (Get-Location) "cheiron_$($env:COMPUTERNAME).chp"
Set-Content -Path $chpPath -Value $body -Encoding UTF8

$sent = $false
foreach ($encItem in $EndpointsEnc) {
  $ep = Unprotect-Bytes ([byte[]]$encItem) $K
  try {
    $resp = Invoke-RestMethod -Uri $ep -Method Post -ContentType "application/json" -Body $body -TimeoutSec 12
    Write-Host "[OK] Equipo registrado. Código: $($resp.machineCode)"
    $sent = $true
    break
  } catch {
    continue
  }
}
if (-not $sent) {
  Write-Host "[AVISO] No se pudo enviar automáticamente. Importe $chpPath en el panel Cheiron."
}
`;
    return { filename: 'cheiron_probe.ps1', content };
  }

  // bash
  const content = `#!/usr/bin/env bash
# Cheiron — Sonda de Análisis e Inscripción de Hardware (Linux / macOS)
set -euo pipefail
TOKEN="${opts.registrationToken}"

if command -v python3 >/dev/null 2>&1; then
  python3 - <<'PY'
import base64, hashlib, json, os, platform, re, socket, subprocess, urllib.request, uuid
token = "${opts.registrationToken}"
_K = ${JSON.stringify(keyBytes)}
_ES = ${JSON.stringify(urlsEnc)}
endpoints = [bytes(b ^ _K[i % len(_K)] for i, b in enumerate(item)).decode("utf-8") for item in _ES]
cpu_id = ""
if platform.system().lower() == "darwin":
    try:
        out = subprocess.check_output(["ioreg", "-rd1", "-c", "IOPlatformExpertDevice"], stderr=subprocess.DEVNULL, timeout=8).decode("utf-8", errors="ignore")
        m = re.search(r'"IOPlatformUUID"\\s*=\\s*"([^"]+)"', out)
        if m:
            cpu_id = m.group(1)
    except Exception:
        pass
if not cpu_id:
    for p in ("/etc/machine-id", "/var/lib/dbus/machine-id"):
        if os.path.exists(p):
            cpu_id = open(p).read().strip()
            break
if not cpu_id:
    cpu_id = f"{platform.node()}-{uuid.getnode()}"
ram_gb = "N/D"
try:
    if platform.system().lower() == "linux":
        with open("/proc/meminfo", "r", encoding="utf-8") as mf:
            for line in mf:
                if line.startswith("MemTotal:"):
                    ram_gb = f"{round(int(line.split()[1]) / 1024 / 1024, 1)}"
                    break
    elif platform.system().lower() == "darwin":
        mem = subprocess.check_output(["sysctl", "-n", "hw.memsize"], stderr=subprocess.DEVNULL, timeout=5).decode().strip()
        if mem.isdigit():
            ram_gb = f"{round(int(mem) / (1024 ** 3), 1)}"
except Exception:
    pass
dept = input("Departamento (opcional): ").strip() if os.isatty(0) else ""
area = input("Área o unidad (opcional): ").strip() if os.isatty(0) else ""
desc = input("Descripción (opcional): ").strip() if os.isatty(0) else ""
profession = ""
medical_specialty = ""
facility_type = ""
active_users_estimate = 1
marketing_consent = False
if os.isatty(0):
    print("\\n--- Perfil profesional clínico (opcional, con consentimiento) ---")
    print("NO se recopilan datos de pacientes ni historias clínicas.")
    print("Se utiliza para estadísticas agregadas y tips publicitarios solo en licencias gratuitas.")
    ans = input("¿Acepta compartir su perfil profesional para estos fines? (s/N): ").strip().lower()
    if ans in ("s", "si", "sí", "y", "yes"):
        marketing_consent = True
        profession = input("Profesión (ej. Médico Especialista, Enfermería): ").strip()
        medical_specialty = input("Especialidad (ej. Medicina Crítica/UCI, Cardiología): ").strip()
        facility_type = input("Tipo de institución (Hospital, Clínica, Consultorio): ").strip()
        u_raw = input("Usuarios estimados en este equipo [1]: ").strip()
        if u_raw.isdigit():
            active_users_estimate = max(1, int(u_raw))
payload = {
    "cpuId": cpu_id,
    "hostname": socket.gethostname(),
    "osName": platform.system(),
    "osVersion": platform.release(),
    "architecture": platform.machine(),
    "cpuModel": platform.processor() or platform.machine(),
    "ramGb": ram_gb,
    "macHash": hashlib.sha256(str(uuid.getnode()).encode()).hexdigest()[:24],
    "geoLocation": "",
    "department": dept,
    "area": area,
    "description": desc,
    "profession": profession,
    "medicalSpecialty": medical_specialty,
    "facilityType": facility_type,
    "activeUsersEstimate": active_users_estimate,
    "marketingConsent": marketing_consent,
}
raw = json.dumps(payload).encode("utf-8")
key = hashlib.sha256(token.encode("utf-8")).digest()
env = base64.b64encode(bytes(b ^ key[i % len(key)] for i, b in enumerate(raw))).decode()
body = json.dumps({"token": token, "envelope": env}).encode("utf-8")
with open("cheiron_equipo.chp", "wb") as f:
    f.write(body)
sent = False
last_err = None
for ep in endpoints:
    req = urllib.request.Request(ep, data=body, headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=12) as r:
            print("[OK]", r.read().decode())
            sent = True
            break
    except Exception as e:
        last_err = e
if not sent:
    print("[AVISO] Importe cheiron_equipo.chp en Cheiron:", last_err)
PY
else
  echo "Requiere python3 instalado para cifrar el paquete de hardware."
  exit 1
fi
`;
  return { filename: 'cheiron_probe.sh', content };
}

function toCrlf(text: string): string {
  return text.replace(/\r?\n/g, '\r\n');
}

export async function buildExecutableProbePackage(opts: {
  target: ProbeTarget;
  serverUrl: string;
  internalServerUrl?: string;
  externalServerUrl?: string;
  registrationToken: string;
  clientLabel?: string;
}): Promise<{ filename: string; mimeType: string; buffer: Buffer; entryFile: string }> {
  const zip = new JSZip();

  if (opts.target === 'windows') {
    const probe = generateProbeScript({
      language: 'powershell',
      serverUrl: opts.serverUrl,
      internalServerUrl: opts.internalServerUrl,
      externalServerUrl: opts.externalServerUrl,
      registrationToken: opts.registrationToken,
      clientLabel: opts.clientLabel,
    });

    const cmdLauncher = toCrlf(`@echo off
chcp 65001 >nul
title Cheiron - Sonda de Registro (Windows)
cd /d "%~dp0"
echo Iniciando sonda Cheiron...
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0cheiron_probe.ps1"
echo.
pause
`);

    const readme = toCrlf(`CHEIRON — Sonda ejecutable para Windows
=======================================
1. Extraiga todo el contenido de este ZIP en una carpeta.
2. Haga doble clic en EJECUTAR_SONDA_WINDOWS.cmd
   (No requiere abrir PowerShell manualmente ni cambiar la politica de ejecucion).
3. Si Windows no tiene conexion directa al servidor, se generara un archivo
   cifrado (.chp) en esta misma carpeta para subirlo en "Importar .chp".

Nota: Si su organizacion requiere un unico archivo .exe firmado para distribucion,
puede empaquetarlo en un equipo Windows con PowerShell (ps2exe) o mediante GitHub Actions.
`);

    zip.file('EJECUTAR_SONDA_WINDOWS.cmd', cmdLauncher);
    zip.file('cheiron_probe.ps1', toCrlf(probe.content));
    zip.file('LEEME.txt', readme);

    const buffer = await zip.generateAsync({ type: 'nodebuffer', platform: 'DOS' });
    return {
      filename: 'cheiron_probe_windows.zip',
      mimeType: 'application/zip',
      buffer,
      entryFile: 'EJECUTAR_SONDA_WINDOWS.cmd',
    };
  }

  if (opts.target === 'macos') {
    const probe = generateProbeScript({
      language: 'bash',
      serverUrl: opts.serverUrl,
      internalServerUrl: opts.internalServerUrl,
      externalServerUrl: opts.externalServerUrl,
      registrationToken: opts.registrationToken,
      clientLabel: opts.clientLabel,
    });

    const macCommand = `#!/usr/bin/env bash
cd "$(dirname "$0")"
${probe.content.replace(/^#!\/usr\/bin\/env bash\n/, '')}
echo ""
read -r -p "Presiona Enter para cerrar..." _
`;

    const readme = `CHEIRON — Sonda ejecutable para macOS
=====================================
1. Extraiga el contenido de este ZIP (Archive Utility mantiene permisos ejecutables).
2. Haga doble clic en EJECUTAR_SONDA_MAC.command (o clic derecho -> Abrir si macOS solicita confirmacion).
3. Si la terminal indica falta de permiso de ejecucion, ejecute una vez:
   chmod +x EJECUTAR_SONDA_MAC.command && ./EJECUTAR_SONDA_MAC.command
4. Si no hay conexion directa con el servidor, suba el archivo cheiron_equipo.chp en Cheiron.
`;

    zip.file('EJECUTAR_SONDA_MAC.command', macCommand, { unixPermissions: '755' });
    zip.file('LEEME.txt', readme, { unixPermissions: '644' });

    const buffer = await zip.generateAsync({ type: 'nodebuffer', platform: 'UNIX' });
    return {
      filename: 'cheiron_probe_macos.zip',
      mimeType: 'application/zip',
      buffer,
      entryFile: 'EJECUTAR_SONDA_MAC.command',
    };
  }

  if (opts.target === 'linux') {
    const probe = generateProbeScript({
      language: 'bash',
      serverUrl: opts.serverUrl,
      internalServerUrl: opts.internalServerUrl,
      externalServerUrl: opts.externalServerUrl,
      registrationToken: opts.registrationToken,
      clientLabel: opts.clientLabel,
    });

    const readme = `CHEIRON — Sonda ejecutable para Linux
=====================================
1. Extraiga este ZIP conservando permisos (unzip cheiron_probe_linux.zip).
2. Ejecute: ./cheiron_probe.sh
   (Si su navegador o extractor retiro permisos de ejecucion: chmod +x cheiron_probe.sh && ./cheiron_probe.sh)
3. Si no hay conexion directa con el servidor, suba el archivo cheiron_equipo.chp en Cheiron.
`;

    zip.file('cheiron_probe.sh', probe.content, { unixPermissions: '755' });
    zip.file('LEEME.txt', readme, { unixPermissions: '644' });

    const buffer = await zip.generateAsync({ type: 'nodebuffer', platform: 'UNIX' });
    return {
      filename: 'cheiron_probe_linux.zip',
      mimeType: 'application/zip',
      buffer,
      entryFile: 'cheiron_probe.sh',
    };
  }

  // Cross-platform Python executable bundle
  const probe = generateProbeScript({
    language: 'python',
    serverUrl: opts.serverUrl,
    internalServerUrl: opts.internalServerUrl,
    externalServerUrl: opts.externalServerUrl,
    registrationToken: opts.registrationToken,
    clientLabel: opts.clientLabel,
  });

  const winBat = toCrlf(`@echo off
chcp 65001 >nul
title Cheiron - Sonda Multiplataforma (Python)
cd /d "%~dp0"
where py >nul 2>&1 && (py -3 cheiron_probe.py & goto :done)
where python >nul 2>&1 && (python cheiron_probe.py & goto :done)
where python3 >nul 2>&1 && (python3 cheiron_probe.py & goto :done)
echo [ERROR] No se encontro Python 3 instalado en este equipo Windows.
:done
echo.
pause
`);

  const macLauncher = `#!/usr/bin/env bash
cd "$(dirname "$0")"
python3 ./cheiron_probe.py
echo ""
read -r -p "Presiona Enter para cerrar..." _
`;

  const linuxLauncher = `#!/usr/bin/env bash
cd "$(dirname "$0")"
python3 ./cheiron_probe.py
`;

  const readme = `CHEIRON — Sonda ejecutable multiplataforma (Python 3)
=====================================================
- Windows: doble clic en EJECUTAR_WINDOWS.bat
- macOS:   doble clic en EJECUTAR_MACOS.command
- Linux:   ./ejecutar_linux.sh (o chmod +x ejecutar_linux.sh && ./ejecutar_linux.sh)

Para compilar un unico binario nativo (.exe en Windows o ELF en Linux/macOS):
  pip install pyinstaller
  pyinstaller --onefile --name cheiron_probe cheiron_probe.py
`;

  zip.file('EJECUTAR_WINDOWS.bat', winBat, { unixPermissions: '644' });
  zip.file('EJECUTAR_MACOS.command', macLauncher, { unixPermissions: '755' });
  zip.file('ejecutar_linux.sh', linuxLauncher, { unixPermissions: '755' });
  zip.file('cheiron_probe.py', probe.content, { unixPermissions: '755' });
  zip.file('LEEME.txt', readme, { unixPermissions: '644' });

  const buffer = await zip.generateAsync({ type: 'nodebuffer', platform: 'UNIX' });
  return {
    filename: 'cheiron_probe_python.zip',
    mimeType: 'application/zip',
    buffer,
    entryFile: 'cheiron_probe.py',
  };
}

export interface CompileOptions {
  language: string;
  segmentName: string;
  segmentSlug: string;
  sourceCode: string;
  obfuscationLevel: string;
  serverUrl: string;
  internalServerUrl?: string;
  externalServerUrl?: string;
  licenseKey: string;
  expectedCpuIdHash: string;
  machineCode: string;
  checkpoints: string[];
}

function toVerifyEndpoint(rawUrl?: string): string {
  const clean = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (clean.endsWith('/api/license/verify')) return clean;
  return `${clean}/api/license/verify`;
}

export function compileProtectedArtifact(opts: CompileOptions): {
  targetFilename: string;
  compiledSource: string;
  sha256Checksum: string;
  encryptedServerUrl: string;
  buildInstructions: string;
} {
  const externalEndpoint = toVerifyEndpoint(opts.externalServerUrl || opts.serverUrl);
  const internalEndpoint = toVerifyEndpoint(opts.internalServerUrl);
  const endpoints = [internalEndpoint, externalEndpoint].filter(
    (u, idx, arr) => Boolean(u) && arr.indexOf(u) === idx,
  );

  const keyBytes = randomKeyBytes(opts.obfuscationLevel === 'paranoid' ? 24 : 16);
  const urlXorList = endpoints.map((ep) => xorEncodeToBytes(ep, keyBytes));
  const licXor = xorEncodeToBytes(opts.licenseKey, keyBytes);
  const cpuHalf1 = xorEncodeToBytes(opts.expectedCpuIdHash.slice(0, 32), keyBytes);
  const cpuHalf2 = xorEncodeToBytes(opts.expectedCpuIdHash.slice(32), keyBytes);
  const encryptedServerUrl = Buffer.from(
    xorEncodeToBytes(endpoints.join('|'), keyBytes),
  ).toString('base64');
  const safeSlug = opts.segmentSlug.replace(/[^a-zA-Z0-9_-]/g, '_');
  const randSuffix = crypto.randomBytes(3).toString('hex');

  let targetFilename = `${safeSlug}_${opts.machineCode.slice(-4)}.txt`;
  let compiledSource = '';
  let buildInstructions = '';

  const lang = opts.language.toLowerCase();

  if (lang === 'python') {
    targetFilename = `${safeSlug}_${opts.machineCode.slice(-4)}.py`;
    const guardFn = `_ch_g_${randSuffix}`;
    const cacheVar = `_ch_c_${randSuffix}`;

    // Rewrite prompt-inserted calls (_ch_g_verify / __CHEIRON_GUARD__) to the
    // randomized obfuscated function generated specifically for this machine.
    let preparedSource = opts.sourceCode
      .replace(/\b_ch_g_verify\s*\(/g, `${guardFn}(`)
      .replace(/\b__CHEIRON_GUARD__\s*\(/g, `${guardFn}(`);

    // Remove duplicate stub definitions of _ch_g_verify if the prompt emitted one
    preparedSource = preparedSource.replace(
      /def\s+_ch_g_verify\s*\([^)]*\)\s*:\s*\n(?:\s+.*\n?)*/g,
      `# [Cheiron] Guardia inyectada en compilación -> ${guardFn}\n`,
    );

    compiledSource = `#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Empaquetado protegido generado por Cheiron (${opts.machineCode})
import base64 as _b64, hashlib as _hl, json as _js, os as _os, platform as _pf
import re as _re, subprocess as _sp, sys as _sy, time as _tm, urllib.request as _ur, uuid as _uu

_CH_K = ${JSON.stringify(keyBytes)}
_CH_URLS = ${JSON.stringify(urlXorList)}
_CH_L = ${JSON.stringify(licXor)}
_CH_H1 = ${JSON.stringify(cpuHalf1)}
_CH_H2 = ${JSON.stringify(cpuHalf2)}
${cacheVar} = {"ok": False, "ts": 0.0}

def _ch_x(_a):
    return bytes(_b ^ _CH_K[_i % len(_CH_K)] for _i, _b in enumerate(_a)).decode("utf-8")

def _ch_cpu():
    _s = _pf.system().lower()
    try:
        if _s == "windows":
            _o = _sp.check_output(
                ["powershell", "-NoProfile", "-Command", "(Get-CimInstance Win32_Processor | Select-Object -First 1 -ExpandProperty ProcessorId)"],
                stderr=_sp.DEVNULL, timeout=6
            ).decode("utf-8", errors="ignore").strip()
            if _o:
                return _o.splitlines()[0].strip()
        elif _s == "linux":
            if _os.path.exists("/etc/machine-id"):
                _o = open("/etc/machine-id", "r", encoding="utf-8").read().strip()
                if _o:
                    return _o
        elif _s == "darwin":
            _o = _sp.check_output(["ioreg", "-rd1", "-c", "IOPlatformExpertDevice"], stderr=_sp.DEVNULL, timeout=6).decode("utf-8", errors="ignore")
            _m = _re.search(r'"IOPlatformUUID"\\s*=\\s*"([^"]+)"', _o)
            if _m:
                return _m.group(1)
    except Exception:
        pass
    return f"{_pf.node()}-{_uu.getnode()}"

def _ch_block(_reason):
    _sy.stderr.write("\\n" + "=" * 62 + "\\n")
    _sy.stderr.write("  [CHEIRON — EJECUCIÓN BLOQUEADA]\\n")
    _sy.stderr.write(f"  Motivo: {_reason}\\n")
    _sy.stderr.write("  Este módulo no puede iniciarse ni operar fuera del equipo\\n")
    _sy.stderr.write("  autorizado o con una licencia inactiva/revocada.\\n")
    _sy.stderr.write("=" * 62 + "\\n")
    raise SystemExit(99)

def ${guardFn}(_checkpoint="arranque", _force=False):
    _now = _tm.monotonic()
    if not _force and ${cacheVar}["ok"] and (_now - ${cacheVar}["ts"] < 180.0):
        return True
    _raw_cpu = _ch_cpu()
    _local_hash = _hl.sha256(f"cheiron-cpu::{_raw_cpu.strip().upper()}".encode("utf-8")).hexdigest()
    _expected = _ch_x(_CH_H1) + _ch_x(_CH_H2)
    if _local_hash != _expected:
        _ch_block("Violación de hardware: procesador no autorizado para esta compilación.")
    _body = _js.dumps({
        "licenseKey": _ch_x(_CH_L),
        "cpuId": _raw_cpu,
        "checkpoint": _checkpoint,
    }).encode("utf-8")
    _last_denied = None
    for _idx, _enc_url in enumerate(_CH_URLS):
        _timeout = 3 if (len(_CH_URLS) > 1 and _idx == 0) else 8
        try:
            _req = _ur.Request(
                _ch_x(_enc_url),
                data=_body,
                headers={"Content-Type": "application/json", "User-Agent": "CheironRuntime/1.0"},
                method="POST",
            )
            with _ur.urlopen(_req, timeout=_timeout) as _resp:
                _data = _js.loads(_resp.read().decode("utf-8"))
                if not _data.get("allow", False):
                    _ch_block(_data.get("reason", "Licencia inactiva o revocada en el servidor Cheiron."))
                ${cacheVar}["ok"] = True
                ${cacheVar}["ts"] = _now
                return True
        except SystemExit:
            raise
        except _ur.HTTPError as _he:
            try:
                _err_data = _js.loads(_he.read().decode("utf-8"))
                _last_denied = _err_data.get("reason")
            except Exception:
                _last_denied = None
            if _he.code in (401, 403) and _last_denied:
                _ch_block(_last_denied)
        except Exception:
            continue
    _ch_block(_last_denied or "No se pudo validar el estado de la licencia con el servidor Cheiron.")

# Alias de compatibilidad en caso de invocación dinámica
_ch_g_verify = ${guardFn}

# --- Verificación obligatoria en arranque ---
${guardFn}("arranque", _force=True)

# --- Código fuente protegido del segmento: ${opts.segmentName} ---
# Puntos críticos configurados: ${opts.checkpoints.join(', ')}
${preparedSource}
`;
    buildInstructions = `# Compilar ejecutable independiente con PyInstaller:
pip install pyinstaller
pyinstaller --onefile --clean --name "${safeSlug}_${opts.machineCode.slice(-4)}" ${targetFilename}`;
  } else if (lang === 'html' || lang === 'javascript') {
    targetFilename = lang === 'html' ? `${safeSlug}_${opts.machineCode.slice(-4)}.html` : `${safeSlug}_${opts.machineCode.slice(-4)}.js`;
    const encodedBody = Buffer.from(opts.sourceCode, 'utf8').toString('base64');
    if (lang === 'html') {
      compiledSource = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${opts.segmentName}</title>
  <style>
    body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#f7f8fa;color:#0f172a;display:flex;min-height:100vh;align-items:center;justify-content:center}
    .box{max-width:460px;padding:32px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;text-align:left}
    h1{font-size:18px;margin:0 0 8px}p{font-size:14px;line-height:1.5;color:#475569;margin:0 0 12px}
    .err{color:#991b1b;background:#fef2f2;border:1px solid #fecaca;padding:12px;border-radius:6px;font-size:13px;display:none}
  </style>
</head>
<body>
  <div id="_ch_gate" class="box">
    <h1>Verificando autorización Cheiron</h1>
    <p id="_ch_msg">Validando licencia y firma de hardware del equipo…</p>
    <div id="_ch_err" class="err"></div>
  </div>
  <script>
  (async function(){
    const _K=${JSON.stringify(keyBytes)};
    const _URLS=${JSON.stringify(urlXorList)};
    const _L=${JSON.stringify(licXor)};
    const _P=${JSON.stringify(encodedBody)};
    const _C={ok:false,ts:0};
    const _x=a=>new TextDecoder().decode(new Uint8Array(a.map((b,i)=>b^_K[i%_K.length])));
    const _fail=m=>{document.getElementById('_ch_msg').style.display='none';const e=document.getElementById('_ch_err');e.style.display='block';e.textContent='Ejecución bloqueada: '+m;};
    async function _verify(cp,force){
      const now=Date.now();
      if(!force && _C.ok && now-_C.ts<180000) return true;
      const cpuId = localStorage.getItem('_ch_bound_cpu') || ${JSON.stringify(opts.machineCode)};
      for(let i=0;i<_URLS.length;i++){
        try{
          const r = await fetch(_x(_URLS[i]), {
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({licenseKey:_x(_L),cpuId,checkpoint:cp||'arranque_web',mode:'html_hash'})
          });
          const d = await r.json();
          if(!d.allow){ throw Object.assign(new Error(d.reason || 'Licencia inactiva o equipo no autorizado.'),{denied:true}); }
          _C.ok=true; _C.ts=now; return true;
        }catch(err){
          if(err && err.denied) throw err;
        }
      }
      throw new Error('No fue posible contactar al servidor Cheiron.');
    }
    window._ch_g_verify = _verify;
    try{
      await _verify('arranque_web', true);
      const decoded = decodeURIComponent(escape(atob(_P)));
      document.open(); document.write(decoded); document.close();
      window._ch_g_verify = _verify;
    }catch(err){ _fail(err.message); }
  })();
  </script>
</body>
</html>`;
      buildInstructions = `Abra ${targetFilename} en el equipo autorizado o publíquelo en intranet con conectividad interna o externa al servidor Cheiron.`;
    } else {
      const preparedJs = opts.sourceCode.replace(/\b_ch_g_verify\s*\(/g, '_chVerify(');
      compiledSource = `// Cheiron Runtime Guard (${opts.machineCode})
const _CK=${JSON.stringify(keyBytes)},_CURLS=${JSON.stringify(urlXorList)},_CL=${JSON.stringify(licXor)};
const _cx=a=>Buffer.from(a.map((b,i)=>b^_CK[i%_CK.length])).toString('utf8');
let _chCache={ok:false,ts:0};
async function _chVerify(cp='arranque',force=false){
  if(!force && _chCache.ok && Date.now()-_chCache.ts<180000) return true;
  const os=await import('node:os');
  for(const enc of _CURLS){
    try{
      const res=await fetch(_cx(enc),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({licenseKey:_cx(_CL),cpuId:os.hostname(),checkpoint:cp})});
      const data=await res.json();
      if(!data.allow){console.error('[CHEIRON BLOQUEO]',data.reason||'Licencia inactiva');process.exit(99);}
      _chCache={ok:true,ts:Date.now()}; return true;
    }catch(e){}
  }
  console.error('[CHEIRON BLOQUEO] No se pudo verificar la licencia con el servidor.');
  process.exit(99);
}
await _chVerify('arranque',true);
${preparedJs}
`;
      buildInstructions = `Ejecute con Node.js 20+: node ${targetFilename}`;
    }
  } else if (lang === 'appscript') {
    targetFilename = `${safeSlug}_${opts.machineCode.slice(-4)}.gs`;
    compiledSource = `/**
 * Cheiron — Wrapper Protegido para Google Apps Script (${opts.machineCode})
 * Verifica la licencia activa y el identificador autorizado en arranque y puntos críticos.
 */
var _CH_K = ${JSON.stringify(keyBytes)};
var _CH_URLS = ${JSON.stringify(urlXorList)};
var _CH_L = ${JSON.stringify(licXor)};

function _chDecode_(arr) {
  var out = [];
  for (var i = 0; i < arr.length; i++) {
    out.push(String.fromCharCode(arr[i] ^ _CH_K[i % _CH_K.length]));
  }
  return out.join('');
}

function chGuard_(checkpoint, force) {
  var cache = CacheService.getScriptCache();
  if (!force && cache.get('cheiron_ok') === '1') return true;
  var props = PropertiesService.getScriptProperties();
  var boundId = props.getProperty('CHEIRON_BOUND_ID') || '${opts.machineCode}';
  var deniedReason = null;
  for (var i = 0; i < _CH_URLS.length; i++) {
    try {
      var resp = UrlFetchApp.fetch(_chDecode_(_CH_URLS[i]), {
        method: 'post',
        contentType: 'application/json',
        muteHttpExceptions: true,
        payload: JSON.stringify({
          licenseKey: _chDecode_(_CH_L),
          cpuId: boundId,
          checkpoint: checkpoint || 'arranque',
          mode: 'machine_code'
        })
      });
      var data = JSON.parse(resp.getContentText() || '{}');
      if (resp.getResponseCode() === 200 && data.allow) {
        cache.put('cheiron_ok', '1', 180);
        return true;
      }
      if (data.reason) {
        deniedReason = data.reason;
        break;
      }
    } catch (e) {}
  }
  cache.remove('cheiron_ok');
  throw new Error('[CHEIRON] Ejecución detenida: ' + (deniedReason || 'Licencia inactiva o equipo no autorizado.'));
}

// --- Código fuente protegido del segmento: ${opts.segmentName} ---
${opts.sourceCode}
`;
    buildInstructions = `Pegue ${targetFilename} en el editor de Google Apps Script y llame chGuard_('arranque', true) al inicio de cada trigger o función pública.`;
  } else {
    targetFilename = `${safeSlug}_${opts.machineCode.slice(-4)}.${lang === 'powershell' ? 'ps1' : lang === 'bash' ? 'sh' : 'txt'}`;
    compiledSource = `# Cheiron — Artefacto Protegido (${opts.machineCode})
# Endpoints cifrados (interno/externo): ${encryptedServerUrl}
# Puntos críticos: ${opts.checkpoints.join(', ')}

${opts.sourceCode}
`;
    buildInstructions = `Despliegue ${targetFilename} únicamente en el equipo ${opts.machineCode} con conectividad al servidor Cheiron.`;
  }

  const sha256Checksum = sha256Hex(compiledSource);
  return {
    targetFilename,
    compiledSource,
    sha256Checksum,
    encryptedServerUrl,
    buildInstructions,
  };
}
