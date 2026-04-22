@echo off
cd /d "%~dp0"
start /min "" powershell -WindowStyle Hidden -Command "npm run electron"
exit
