import zipfile, pathlib,struct,zlib,shutil
from pathlib import Path
def chunk(tag,data):
 return struct.pack('>I',len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data))
def pixel(x,y):
 if (x-175)**2+(y-75)**2<21**2:return b'\xff\xce\x76\xff'
 if (72<=x<=106 and 57<=y<=193) or (72<=x<=187 and 158<=y<=193):return b'\x79\xef\xd0\xff'
 return b'\x10\x13\x1c\xff'
raw=b''.join(b'\0'+b''.join(pixel(x,y) for x in range(256)) for y in range(256))
png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',256,256,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b'')
Path('packaging/android/res/drawable/luma.png').write_bytes(png)
Path('.build/app.ico').write_bytes(struct.pack('<HHHBBBBHHII',0,1,1,0,0,0,0,1,32,len(png),22)+png)
with zipfile.ZipFile('.build/runtime.zip','w',zipfile.ZIP_DEFLATED,compresslevel=4) as z:
 z.write(shutil.which('node'),'desktop/node.exe')
 z.write('.build/node-license.txt','desktop/NODE-LICENSE.txt')
 for f in ['desktop/server.js','desktop/launcher.js','desktop/pairing.js','desktop/win-bridge.ps1','desktop/package.json','mobile/src/channel.js','mobile/src/browser.js']:z.write(f)
 for root in ('desktop/node_modules','mobile/dist'):
  for f in Path(root).rglob('*'):
   if f.is_file() and '.bin' not in f.parts:z.write(f)
 for f in Path('mobile/node_modules').rglob('LICENSE*'):
  if f.is_file():z.write(f,'notices/'+f.relative_to('mobile/node_modules').as_posix())
