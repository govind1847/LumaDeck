python packaging/windows.py
if ($LASTEXITCODE) {throw 'Runtime build failed'}
C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /target:winexe /platform:x64 /optimize+ /win32icon:.build\app.ico /resource:.build\runtime.zip,LumaDeck.zip /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll /out:release\LumaDeck.exe /reference:System.Net.Http.dll /reference:System.Web.Extensions.dll desktop\PocketDeck.cs desktop\Updates.cs


if ($LASTEXITCODE) { throw 'Launcher build failed' }
