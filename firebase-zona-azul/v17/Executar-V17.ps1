# Ambiente ficticio apenas. Nao realiza deploy ou alteracao de plano.
param([ValidateSet('Testar','Iniciar','Contas')][string]$Modo = 'Testar')
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $env:GCLOUD_PROJECT = 'demo-zona-azul-v17'
    if ($Modo -eq 'Contas') {
        $env:FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9199'
        $env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8180'
        & node functions/seed-emulador.mjs
        if ($LASTEXITCODE -ne 0) { throw 'Falha na criacao de contas de teste.' }
        return
    }
    # Reutiliza Java 25 instalado durante os testes V10, se disponivel.
    if (Test-Path 'C:\MobilizaEduca\Java25') {
        $jdk = Get-ChildItem 'C:\MobilizaEduca\Java25' -Directory -Filter 'jdk-25*' | Select-Object -First 1
        if ($jdk) { $env:JAVA_HOME = $jdk.FullName; $env:Path = "$env:JAVA_HOME\bin;$env:Path" }
    }
    & node --test functions/core.test.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Teste do nucleo falhou.' }
    if (-not (Test-Path 'functions\node_modules\firebase-functions\package.json')) {
        & npm.cmd install --prefix functions
        if ($LASTEXITCODE -ne 0) { throw 'Falha na instalacao das dependencias.' }
    }
    $cli = Join-Path (Split-Path -Parent $PSScriptRoot) 'node_modules\.bin\firebase.cmd'
    if (-not (Test-Path $cli)) { throw 'Firebase CLI ausente. Instale firebase-tools na pasta firebase-zona-azul, conforme os testes V10.' }
    if ($Modo -eq 'Testar') {
        & $cli emulators:exec --project demo-zona-azul-v17 --config firebase.json --only auth,firestore,functions "node functions/integration.test.mjs"
        if ($LASTEXITCODE -ne 0) { throw 'Integracao falhou. Envie o resultado, nao publique.' }
    } else {
        Write-Host 'Abra http://127.0.0.1:5100/ e execute o modo Contas em outro PowerShell.'
        & $cli emulators:start --project demo-zona-azul-v17 --config firebase.json --only auth,firestore,functions,hosting
        if ($LASTEXITCODE -ne 0) { throw 'Emuladores encerrados com erro.' }
    }
} finally { Pop-Location }
