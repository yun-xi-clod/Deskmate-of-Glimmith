$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
Add-Type -AssemblyName System.Drawing,System.IO.Compression,System.IO.Compression.FileSystem
if((Get-FileHash deps/electron.zip).Hash -ne '995589212D0DACEB6E37E828DCC565765C343ABA9BF2B7ACBC4F912C8B1BE3B3'){throw 'Electron checksum'}
if(!(Test-Path runtime/electron.exe)){
 New-Item -ItemType Directory -Force runtime | Out-Null
 tar.exe -xf deps/electron.zip -C runtime
}
if((Get-FileHash deps/cpolar.exe).Hash -ne 'AE4A871C33F8CD3A6AD118247B6205219B2008425D018F56CB9FEEC8ACA90CEA'){throw 'cpolar checksum'}
Copy-Item -LiteralPath deps/cpolar.exe -Destination runtime/resources -Force
$img=New-Object System.Drawing.Bitmap 64,64
$g=[System.Drawing.Graphics]::FromImage($img)
$g.SmoothingMode='AntiAlias'
$brush=New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#9FF3CF'))
$g.FillEllipse($brush,1,1,62,62)
$pen=New-Object System.Drawing.Pen ([System.Drawing.ColorTranslator]::FromHtml('#10332C')),5
$pen.StartCap=$pen.EndCap='Round'
$g.DrawLine($pen,15,39,30,16)
$g.DrawLine($pen,30,16,36,25)
$g.DrawLine($pen,49,25,34,48)
$g.DrawLine($pen,34,48,28,39)
$g.FillEllipse($pen.Brush,14,45,6,6)
$g.FillEllipse($pen.Brush,44,13,6,6)
$g.Dispose()
$ico=[System.Drawing.Icon]::FromHandle($img.GetHicon())
$icoFile=[System.IO.File]::Create("$PSScriptRoot\app\icon.ico")
$ico.Save($icoFile);$icoFile.Close()
$ico.Dispose();$img.Dispose()
New-Item -ItemType Directory -Force runtime/resources/app | Out-Null
Copy-Item -Path app/* -Destination runtime/resources/app -Recurse -Force
$dir=(Resolve-Path runtime).Path
$archive=Join-Path $PSScriptRoot ('payload-'+[guid]::NewGuid().ToString('N')+'.zip')
$zip=[IO.Compression.ZipFile]::Open($archive,[IO.Compression.ZipArchiveMode]::Create)
try{
 Get-ChildItem -LiteralPath $dir -Recurse -File | ForEach-Object {
  $rel=$_.FullName.Substring($dir.Length+1).Replace('\','/')
  if($rel -eq 'electron.exe'){$rel='TongZhuo.exe'}
  if($rel -eq 'resources/default_app.asar' -or ($rel.StartsWith('locales/') -and $rel -notmatch '(en-US|zh-CN|zh-TW)\.pak$')){return}
  [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$_.FullName,$rel,[IO.Compression.CompressionLevel]::Optimal)
 }
}finally{$zip.Dispose()}
$build='0.3.4-'+(Get-FileHash $archive).Hash.Substring(0,12)
[IO.File]::WriteAllText("$PSScriptRoot\built.cs",(Get-Content Launcher.cs -Encoding UTF8 -Raw).Replace("BUILD_ID",$build),[Text.Encoding]::UTF8)
New-Item -ItemType Directory -Force ../outputs | Out-Null
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /win32icon:app\icon.ico "/resource:$archive,app.zip" /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll /reference:System.Windows.Forms.dll /out:..\outputs\同桌.exe built.cs
if($LASTEXITCODE -ne 0){throw 'Build failed'}
Write-Output $build
Get-Item ../outputs/同桌.exe | Select-Object Name,Length
