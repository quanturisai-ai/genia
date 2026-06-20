# Reinicia o Node que escuta em PORT (padrão 8443) e sobe server.mjs nesta pasta.
# Requisito: Node >= 20.
$ErrorActionPreference = 'SilentlyContinue'
Set-Location $PSScriptRoot

$nodeVer = (node -v 2>$null)
if ($nodeVer -match 'v(\d+)') {
  $major = [int]$Matches[1]
  if ($major -lt 20) {
    Write-Warning "Node $nodeVer detectado. Recomendado Node >= 20."
  }
}

$port = 8443
if ($env:PORT -match '^\d+$') { $port = [int]$env:PORT }

Write-Host "Encerrando instâncias anteriores na porta $port..."
$pids = Get-NetTCPConnection -LocalPort $port -State Listen |
  Select-Object -ExpandProperty OwningProcess -Unique |
  Where-Object { $_ -gt 0 }

foreach ($p in $pids) {
  Stop-Process -Id $p -Force -ErrorAction SilentlyContinue
  Write-Host "Processo $p encerrado (porta $port)."
}

if (-not $pids) {
  Write-Host "Nenhum processo escutando na porta $port."
}

Start-Sleep -Milliseconds 400

# 1. Verificar node_modules
if (-not (Test-Path (Join-Path $PSScriptRoot 'node_modules'))) {
  Write-Host "Pasta node_modules não encontrada. Executando npm install..."
  npm install
}

# 2. Compilar recursos da interface (build:ai)
Write-Host "Compilando recursos da interface (npm run build:ai)..."
npm run build:ai

Write-Host "Iniciando: node server.mjs (PORT=$port)"
$env:PORT = "$port"
node (Join-Path $PSScriptRoot 'server.mjs')
