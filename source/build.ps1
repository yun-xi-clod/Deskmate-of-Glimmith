$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
New-Item -ItemType Directory -Force deps | Out-Null
curl.exe --fail --location --retry 2 --output deps/electron.zip https://github.com/electron/electron/releases/download/v45.8.2/electron-v45.8.2-win32-x64.zip
if($LASTEXITCODE){throw 'Electron download failed'}
curl.exe --fail --location --retry 2 --output deps/cp-win.zip https://www.cpolar.com/static/downloads/releases/3.3.12/cpolar-stable-windows-amd64.zip
if($LASTEXITCODE -or (Get-FileHash deps/cp-win.zip).Hash -ne '92AF567EFB1B10038DA742DFF872DA99A7CC277E22B804D55762E67BDECEB25E'){throw 'cpolar download or checksum failed'}
tar.exe -xf deps/cp-win.zip -C deps cpolar.exe
if($LASTEXITCODE){throw 'cpolar extraction failed'}
Push-Location app
try{npm.cmd ci --ignore-scripts --no-audit --no-fund; if($LASTEXITCODE){throw 'npm ci failed'}}finally{Pop-Location}
& "$PSScriptRoot\package.ps1"
New-Item -ItemType Directory -Force ..\outputs\配套 | Out-Null
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /target:winexe /platform:anycpu /optimize+ /win32icon:app\icon.ico /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /out:..\outputs\配套\同桌网络诊断.exe NetworkDoctor.cs
if($LASTEXITCODE){throw 'Diagnostic build failed'}
