$ErrorActionPreference='Stop'
$assembly=[Reflection.Assembly]::LoadFile((Resolve-Path release/LumaDeck.exe).Path)
$method=$assembly.GetType('PocketDeck').GetMethod('ParseRelease',[Reflection.BindingFlags]'NonPublic,Static')
foreach ($version in @('0.2.0','0.3.0','0.3.1','0.10.0','1.0.0')) {
 $feed=@{windows=@{version=$version;notes='New version'}} | ConvertTo-Json -Compress
 $r=$method.Invoke($null,@($feed.psobject.BaseObject))
 if (($null -ne $r) -ne ([version]$version -gt $assembly.GetName().Version)) { throw "Bad comparison $version" }
 Write-Output "$version notification $($null -ne $r)"
}

