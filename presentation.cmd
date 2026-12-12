@echo off
rem Double-click to open the pitch deck in your browser.
rem The deck needs the app's server (a page opened straight from the file cannot load the 3D city).
rem Keep this window open while you present; close it when you are done.
cd /d "%~dp0"
if not exist node_modules call npm install
call npx vite --port 5180 --open /presentation/
