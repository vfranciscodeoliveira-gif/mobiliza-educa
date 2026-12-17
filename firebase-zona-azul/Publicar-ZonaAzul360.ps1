# Publica somente o site secundario zonaazulprudente. Nao publica regras nem altera o app Android.
$ErrorActionPreference = 'Stop'
$sourceRoot = Split-Path -Parent $PSScriptRoot
$source = Join-Path $sourceRoot 'zona-azul'
if (-not (Test-Path (Join-Path $source 'gestao360.js'))) { throw 'Atualize o repositorio antes de executar.' }
$base = Join-Path $env:USERPROFILE 'ZonaAzulPrudente'
$stage = Join-Path $base ('deploy360-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
$public = Join-Path $stage 'public'
New-Item -ItemType Directory -Path $public -Force | Out-Null
Copy-Item (Join-Path $source '*') $public -Recurse
New-Item -ItemType Directory -Path (Join-Path $public 'assets') -Force | Out-Null
foreach ($icon in @('icon-192.webp','icon.svg')) {
    $path = Join-Path (Join-Path $sourceRoot 'assets') $icon
    if (Test-Path $path) { Copy-Item $path (Join-Path $public 'assets') }
    else { throw "Icone ausente: $icon" }
}
$utf8 = New-Object System.Text.UTF8Encoding($false)
$index = Join-Path $public 'index.html'
$html = [IO.File]::ReadAllText($index).Replace('href="../"','href="https://vfranciscodeoliveira-gif.github.io/mobiliza-educa/"')
# Incorpora o JS e a base inicial ao HTML para evitar bloqueio por requisicoes extras.
$begin = '<!-- ZA-BOOT-BEGIN -->'
$end = '<!-- ZA-BOOT-END -->'
$from = $html.IndexOf($begin)
$to = $html.IndexOf($end)
if ($from -lt 0 -or $to -le $from) { throw 'Marcadores da inicializacao do guia ausentes.' }
$runtime = [IO.File]::ReadAllText((Join-Path $public 'app.js'))
if ($runtime -match '</script') { throw 'Script do guia contem fechamento HTML inesperado.' }
$pontosEmbed = [IO.File]::ReadAllText((Join-Path $public 'pontos.json')).Replace('<','\u003c')
$placasEmbed = [IO.File]::ReadAllText((Join-Path $public 'placas.json')).Replace('<','\u003c')
$boot = $begin + "`n" + '<script type="application/json" id="za-seed-pontos">' + $pontosEmbed + '</script>' + "`n" + '<script type="application/json" id="za-seed-placas">' + $placasEmbed + '</script>' + "`n<script>`n" + $runtime + "`n</script>`n" + $end
$html = $html.Substring(0,$from) + $boot + $html.Substring($to + $end.Length)
[IO.File]::WriteAllText($index,$html,$utf8)
$manifest = Join-Path $public 'manifest.webmanifest'
[IO.File]::WriteAllText($manifest,[IO.File]::ReadAllText($manifest).Replace('../assets/','./assets/'),$utf8)
Copy-Item (Join-Path $public 'gestao-placas.html') (Join-Path $public 'gestao.html')
$pontos = Get-Content (Join-Path $public 'pontos.json') -Raw | ConvertFrom-Json
if (@($pontos.pontos).Count -ne 45) { throw 'Base original deve conter 45 pontos.' }
if (@($pontos.pontos | Where-Object {$null -eq $_.lat -or $null -eq $_.lng}).Count -ne 0) { throw 'Existem pontos sem coordenadas.' }
$config = @{hosting=@{target='zonaazulprudente';public='public';ignore=@('firebase.json','**/.*','**/node_modules/**');headers=@(@{source='/sw.js';headers=@(@{key='Cache-Control';value='no-cache'})},@{source='/';headers=@(@{key='Cache-Control';value='no-cache'})},@{source='**/*.html';headers=@(@{key='Cache-Control';value='no-cache'})},@{source='/piloto10.js';headers=@(@{key='Cache-Control';value='no-store'})},@{source='/piloto10-core.mjs';headers=@(@{key='Cache-Control';value='no-store'})},@{source='/piloto10.css';headers=@(@{key='Cache-Control';value='no-cache'})})}} | ConvertTo-Json -Depth 10
[IO.File]::WriteAllText((Join-Path $stage 'firebase.json'),$config,$utf8)
Write-Host '45 pontos conferidos. Destino exclusivo: https://zonaazulprudente.web.app'
if ((Read-Host 'Digite PUBLICAR para continuar') -ne 'PUBLICAR') { Write-Host "Cancelado. Arquivos preparados em $stage"; return }
Push-Location $stage
try {
    & firebase.cmd target:apply hosting zonaazulprudente zonaazulprudente --project zona-azul-digital
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao configurar destino de Hosting.' }
    & firebase.cmd deploy --only hosting:zonaazulprudente --project zona-azul-digital
    if ($LASTEXITCODE -ne 0) { throw 'Falha na publicacao.' }
    Write-Host 'Publicado: https://zonaazulprudente.web.app/'
    Write-Host 'Gestao: https://zonaazulprudente.web.app/gestao.html'
    Write-Host 'Piloto v10 (restrito, desativado por padrao): https://zonaazulprudente.web.app/piloto.html'
    Write-Host 'As regras do Firestore devem ser publicadas separadamente no console.'
} finally { Pop-Location }
