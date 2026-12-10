@echo off
rem Inicia o Horizonte Desktop e abre no navegador. Dados em .\data\ (sem internet, exceto a leitura de prints pelo agy).
cd /d "%~dp0"
if not exist node_modules (
  echo Instalando dependencias...
  call npm install || goto erro
)
if not exist dist-web\index.html (
  echo Gerando a versao web...
  call npm run build:web || goto erro
)
start "" http://127.0.0.1:4780
node server\index.js
goto :eof
:erro
echo Falha. Veja a mensagem acima.
pause
