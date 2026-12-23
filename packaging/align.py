import zipfile
with zipfile.ZipFile('.build/base.apk') as base, zipfile.ZipFile('.build/unsigned.apk','w') as out:
    for f in base.infolist():
        if f.filename != 'classes.dex':
            out.writestr(f.filename,base.read(f),compress_type=f.compress_type)
    out.write('.build/dex/classes.dex','classes.dex',zipfile.ZIP_DEFLATED)
    from pathlib import Path
    for f in Path('mobile/dist').rglob('*'):
        if f.is_file(): out.write(f,'assets/'+f.relative_to('mobile/dist').as_posix(),zipfile.ZIP_DEFLATED)
