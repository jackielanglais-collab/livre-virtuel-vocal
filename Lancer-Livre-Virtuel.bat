@echo off
chcp 65001 >nul
setlocal
title Livre Virtuel Vocal

cd /d "%~dp0"

echo ============================================================
echo   Livre Virtuel Vocal - Lancement local - Windows
echo ============================================================
echo.

if not exist "package.json" goto :missing_package

where node >nul 2>&1
if errorlevel 1 goto :missing_node

where npm >nul 2>&1
if errorlevel 1 goto :missing_node

if exist "node_modules\vite" goto :check_build
echo [1/3] Installation des dependances - premiere execution uniquement...
call npm install
if errorlevel 1 goto :install_failed
echo.

:check_build
if exist "dist\index.html" goto :start_server
echo [2/3] Compilation de l'application - PWA hors-ligne...
call npm run build
if errorlevel 1 goto :build_failed
echo.

:start_server
echo [3/3] Demarrage du serveur local et ouverture du navigateur...
echo Laissez cette fenetre ouverte pendant l'utilisation de l'application.
echo Pour arreter, fermez cette fenetre ou appuyez sur Ctrl+C.
echo Astuce : Chrome ou Edge sont recommandes pour la commande vocale.
echo.
call npm run preview -- --open
if errorlevel 1 goto :server_failed
exit /b 0

:missing_package
echo [ERREUR] Le fichier package.json est introuvable dans ce dossier.
echo Si vous avez ouvert le fichier .zip directement sans l'extraire :
echo   1. Faites un clic droit sur le fichier .zip
echo   2. Cliquez sur "Extraire tout..."
echo   3. Relancez Lancer-Livre-Virtuel.bat depuis le dossier extrait.
echo.
pause
exit /b 1

:missing_node
echo [ERREUR] Node.js / npm n'est pas installe ou pas encore pris en compte.
echo.
echo Pour l'installer sous Windows :
echo   - Option 1 : telechargez Node.js LTS sur https://nodejs.org/fr
echo   - Option 2 : dans cmd/Terminal, tapez : winget install OpenJS.NodeJS.LTS
echo.
echo Une fois Node.js installe, relancez simplement Lancer-Livre-Virtuel.bat.
echo.
pause
exit /b 1

:install_failed
echo.
echo [ERREUR] L'installation npm a echoue. Verifiez votre connexion Internet.
pause
exit /b 1

:build_failed
echo.
echo [ERREUR] La compilation a echoue.
pause
exit /b 1

:server_failed
echo.
echo [ERREUR] Le serveur local s'est arrete avec une erreur.
pause
exit /b 1
