$ErrorActionPreference='Stop'
$java='D:\Java\jdk-18.0.1\bin'
$store='.build\LumaDeck.p12'
$passfile='.build\LumaDeck.dpapi'
if (!(Test-Path $passfile)) {
    if (Test-Path $store) {throw 'Existing key needs its original password'}
    $bytes=New-Object byte[] 32
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    ConvertTo-SecureString ([Convert]::ToBase64String($bytes)) -AsPlainText -Force | ConvertFrom-SecureString | Set-Content $passfile
}
$secret=Get-Content $passfile | ConvertTo-SecureString
$env:LUMA_SIGN=([System.Net.NetworkCredential]::new('', $secret)).Password
try {
 if (!(Test-Path $store)) {
   & "$java\keytool.exe" -genkeypair -alias lumadeck -keystore $store -storetype PKCS12 -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=LumaDeck' -storepass:env LUMA_SIGN
   if ($LASTEXITCODE) { throw 'Key generation failed' }
 }
 & "$java\java.exe" -jar .build/android-15/lib/apksigner.jar sign --ks $store --ks-pass env:LUMA_SIGN --v4-signing-enabled false --out release/LumaDeck.apk .build/aligned.apk
 if ($LASTEXITCODE) { throw 'Signing failed' }
} finally { Remove-Item Env:LUMA_SIGN }
& "$java\java.exe" -jar .build/android-15/lib/apksigner.jar verify --verbose release/LumaDeck.apk
if ($LASTEXITCODE) {throw 'APK verification failed'}
.build/android-15/zipalign.exe -c 4 release/LumaDeck.apk
.build/android-15/aapt.exe dump badging release/LumaDeck.apk | Select-String 'package:|sdkVersion|launchable-activity|application-label:'
