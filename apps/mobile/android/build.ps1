param(
  [string]$Sdk=$env:ANDROID_HOME,
  [string]$Jdk=$env:JAVA_HOME,
  [string]$KeyStore=(Join-Path $HOME '.android/worky-debug.keystore')
)
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
$cache=Join-Path $env:TEMP 'worky-android-tools-36'
if (!$Sdk) { $Sdk=$cache }
if (!$Jdk) { $Jdk=(Get-ChildItem -LiteralPath $cache -Directory -Filter 'jdk-21*' | Select-Object -First 1).FullName }
$platform=Join-Path $Sdk 'platforms/android-36/android.jar'
$tools=Join-Path $Sdk 'build-tools/36.0.0'
if (!(Test-Path $platform)) { $platform=Join-Path $Sdk 'android-36/android.jar'; $tools=Join-Path $Sdk 'android-16' }
function Invoke-AndroidTool {
  param([string]$ExePath,[string[]]$Arguments)
  & $ExePath @Arguments
  if($LASTEXITCODE -ne 0){throw "Failed ($LASTEXITCODE) $ExePath"}
}
$build=Join-Path $root ('dist/build-'+[guid]::NewGuid().ToString('N'))
$apk=Join-Path $root 'dist/Worky-Galaxy-debug.apk'
New-Item -ItemType Directory -Force -Path "$build/classes","$build/src","$build/dex" | Out-Null
$zxing=Join-Path $root 'dist/zxing-core-3.5.3.jar'
if (!(Test-Path -LiteralPath $zxing)) {
  Invoke-WebRequest 'https://repo.maven.apache.org/maven2/com/google/zxing/core/3.5.3/core-3.5.3.jar' -OutFile $zxing
}
if ((Get-FileHash -LiteralPath $zxing).Hash -ne '8D8064C1636FDAEF7189DD9055C7D59950A8940A12F2293956446EC3C109FD82') { throw 'Invalid ZXing checksum' }
Invoke-AndroidTool 'node.exe' @("$root/build.mjs")
Invoke-AndroidTool "$tools/aapt2.exe" @('compile','--dir',"$PSScriptRoot/res",'-o',"$build/res.zip")
Invoke-AndroidTool "$tools/aapt2.exe" @('link','-I',$platform,'--manifest',"$PSScriptRoot/AndroidManifest.xml",'-A',"$root/dist/web",'--java',"$build/src",'-o',"$build/app.apk","$build/res.zip")
$sources=Get-ChildItem -Path "$PSScriptRoot/src","$build/src" -Recurse -Filter *.java | Select-Object -ExpandProperty FullName
Invoke-AndroidTool "$Jdk/bin/javac.exe" (@('-encoding','UTF-8','-source','8','-target','8','-Xlint:-options','-bootclasspath',$platform,'-classpath',"$tools/core-lambda-stubs.jar;$zxing",'-d',"$build/classes")+$sources)
Invoke-AndroidTool "$Jdk/bin/jar.exe" @('cf',"$build/classes.jar",'-C',"$build/classes",'.')
Invoke-AndroidTool "$Jdk/bin/java.exe" @('-classpath',"$tools/lib/d8.jar",'com.android.tools.r8.D8','--lib',$platform,'--min-api','28','--output',"$build/dex","$build/classes.jar",$zxing)
Invoke-AndroidTool "$Jdk/bin/jar.exe" @('uf',"$build/app.apk",'-C',"$build/dex",'classes.dex')
Invoke-AndroidTool "$tools/zipalign.exe" @('-p','4',"$build/app.apk","$build/aligned.apk")
if (!(Test-Path -LiteralPath $KeyStore)) {
  New-Item -ItemType Directory -Force -Path (Split-Path $KeyStore) | Out-Null
  Invoke-AndroidTool "$Jdk/bin/keytool.exe" @('-genkeypair','-keystore',$KeyStore,'-storepass','android','-keypass','android','-alias','workydebug','-keyalg','RSA','-keysize','2048','-validity','3650','-dname','CN=Worky Local Debug')
}
Invoke-AndroidTool "$Jdk/bin/java.exe" @('-jar',"$tools/lib/apksigner.jar",'sign','--ks',$KeyStore,'--ks-pass','pass:android','--ks-key-alias','workydebug','--out',$apk,"$build/aligned.apk")
Invoke-AndroidTool "$Jdk/bin/java.exe" @('-jar',"$tools/lib/apksigner.jar",'verify','--verbose',$apk)
Write-Output $apk
