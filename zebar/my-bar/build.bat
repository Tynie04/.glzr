@echo off
setlocal
set NODE="C:\Program Files\nodejs\node.exe"
set ESBUILD=node_modules\esbuild\bin\esbuild

if not exist node_modules (
  echo Installing dependencies...
  "C:\Program Files\nodejs\npm.cmd" install
  if errorlevel 1 ( echo npm install failed & pause & exit /b 1 )
)

echo Bundling...
%NODE% %ESBUILD% src\bar.jsx --bundle --format=iife --platform=browser --minify --outfile=dist\bundle.js
if errorlevel 1 ( echo Build failed & pause & exit /b 1 )

echo Inlining into with-glazewm.html...
%NODE% -e "const fs=require('fs');const b=fs.readFileSync('dist/bundle.js','utf8');const t=fs.readFileSync('src/template.html','utf8');const p=t.split('<!-- %%%%BUNDLE%%%% -->');fs.writeFileSync('with-glazewm.html',p[0]+'<script>'+b+'</script>'+p[1],'utf8');console.log('Done! Reload zebar.');"

endlocal
