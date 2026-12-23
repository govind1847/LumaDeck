from pathlib import Path
from hashlib import sha256
import json, re, zipfile, xml.etree.ElementTree as ET
root = Path('lumadeck-site/dist')
dest = root / 'downloads'
manifest = ET.parse('packaging/android/AndroidManifest.xml').getroot()
android = '{http://schemas.android.com/apk/res/android}'
version = manifest.get(android+'versionName')
code = int(manifest.get(android+'versionCode'))
assert f'AssemblyVersion("{version}.0")' in Path('desktop/PocketDeck.cs').read_text()
exe = Path('release/LumaDeck.exe').read_bytes()
apk = Path('release/LumaDeck.apk').read_bytes()
with zipfile.ZipFile('release/LumaDeck.apk') as z:
    assert z.testzip() is None and z.read('assets/index.html') == Path('mobile/dist/index.html').read_bytes()
sha = sha256(exe).hexdigest()
script = (root/'site.js').read_text()
old = re.search("const releaseHash = '([a-f0-9]+)'",script)[1]
size = 7*1024*1024
parts = [exe[i:i+size] for i in range(0,len(exe),size)]
for i,part in enumerate(parts):
    (dest / f'{sha[:12]}-{i}.part').write_bytes(part)
if old != sha:
    for f in dest.glob(old[:12]+'-*.part'):
        assert f.parent.resolve() == Path('lumadeck-site/dist/downloads').resolve()
        f.unlink()
(dest/'LumaDeck.apk').write_bytes(apk)
script = re.sub(r'received [*] 100 / [0-9]+',f'received * 100 / {len(exe)}',script.replace(old,sha))
script = re.sub(r'Array.from\(\{length: [0-9]+\}, async', 'Array.from({length: '+str(len(parts))+'}, async',script)
(root/'site.js').write_text(script)
html = (root/'index.html').read_text()
html = re.sub(r'Version [0-9.]+ ·',f'Version {version} ·',html)
html = re.sub(r'site.js[?]v=[0-9]+',f'site.js?v={code}',html)
html = re.sub(r'EXE · [0-9.]+ MB',f'EXE · {len(exe)/1048576:.1f} MB',html)
html = re.sub(r'APK · [0-9]+ KB',f'APK · {len(apk)/1024:.0f} KB',html)
(root/'index.html').write_text(html)
notes = json.loads(Path('packaging/notes.json').read_text())
feed = dict(windows=dict(version=version,notes=notes['windows'],sha256=sha),
            android=dict(version=version,versionCode=code,notes=notes['android'],sha256=sha256(apk).hexdigest()))
(root/'updates.json').write_text(json.dumps(feed,indent=2)+'\n')
