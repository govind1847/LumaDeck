$ErrorActionPreference='Stop'
$java='D:\Java\jdk-18.0.1\bin'
$bt='.build\android-15'
$android='.build\android-35\android.jar'
& "$bt\aapt2.exe" compile --dir packaging/android/res -o .build/res.zip
if ($LASTEXITCODE) { throw 'Resources failed' }
& "$bt\aapt2.exe" link -o .build/base.apk -I $android --manifest packaging/android/AndroidManifest.xml .build/res.zip
if ($LASTEXITCODE) { throw 'Link failed' }
& "$java\javac.exe" -encoding UTF-8 -source 8 -target 8 -bootclasspath "$android;$bt\core-lambda-stubs.jar" -d .build/classes packaging/android/MainActivity.java packaging/android/Updates.java
if ($LASTEXITCODE) { throw 'Java failed' }
& "$java\jar.exe" cf .build/app.jar -C .build/classes .
& "$java\java.exe" -cp "$bt\lib\d8.jar" com.android.tools.r8.D8 --release --min-api 26 --lib $android --output .build/dex .build/app.jar
if ($LASTEXITCODE) { throw 'Dex failed' }
python packaging/align.py
if ($LASTEXITCODE) {throw 'Asset packing failed'}
& "$bt\zipalign.exe" -f 4 .build/unsigned.apk .build/aligned.apk
if ($LASTEXITCODE) { throw 'Alignment failed' }



