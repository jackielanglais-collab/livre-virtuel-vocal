@echo off
chcp 65001 >nul
setlocal
title Livre Virtuel Vocal

cd /d "%~dp0"

set "REPO_URL=https://github.com/jackielanglais-collab/livre-virtuel-vocal.git"
set "REPO_DIR=livre-virtuel-vocal"
set "NEED_INSTALL=0"
set "NEED_BUILD=0"

echo ============================================================
echo   Livre Virtuel Vocal - Mise a jour Git et lancement local
echo ============================================================
echo.

REM --- 1. Verification / installation automatique de Git ---
if exist "%ProgramFiles%\Git\cmd\git.exe" set "PATH=%ProgramFiles%\Git\cmd;%PATH%"
if exist "%LOCALAPPDATA%\Programs\Git\cmd\git.exe" set "PATH=%LOCALAPPDATA%\Programs\Git\cmd;%PATH%"
where git >nul 2>&1
if not errorlevel 1 goto :check_node

where winget >nul 2>&1
if errorlevel 1 goto :missing_git

echo [Outils] Git n'est pas installe. Installation automatique via winget...
echo Acceptez la demande Windows si une fenetre de confirmation apparait.
echo.
winget install --id Git.Git -e --source winget --accept-package-agreements --accept-source-agreements
if exist "%ProgramFiles%\Git\cmd\git.exe" set "PATH=%ProgramFiles%\Git\cmd;%PATH%"
if exist "%LOCALAPPDATA%\Programs\Git\cmd\git.exe" set "PATH=%LOCALAPPDATA%\Programs\Git\cmd;%PATH%"
where git >nul 2>&1
if errorlevel 1 goto :missing_git
echo.

REM --- 2. Verification / installation automatique de Node.js LTS ---
:check_node
if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"
where node >nul 2>&1
if errorlevel 1 goto :install_node
where npm >nul 2>&1
if not errorlevel 1 goto :check_repo

:install_node
where winget >nul 2>&1
if errorlevel 1 goto :missing_node

echo [Outils] Node.js / npm n'est pas installe. Installation automatique via winget...
echo Acceptez la demande Windows si une fenetre de confirmation apparait.
echo.
winget install --id OpenJS.NodeJS.LTS -e --source winget --accept-package-agreements --accept-source-agreements
if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"
where node >nul 2>&1
if errorlevel 1 goto :missing_node
where npm >nul 2>&1
if errorlevel 1 goto :missing_node
echo.

REM --- 3. Clonage initial ou mise a jour de main ---
:check_repo
if exist "package.json" goto :in_repo
if exist "%REPO_DIR%\.git" goto :enter_subdir
if exist "%REPO_DIR%\package.json" goto :enter_subdir

echo [Git] Telechargement du depot depuis GitHub - branche main...
echo Le depot etant prive, une fenetre GitHub peut s'ouvrir pour vous connecter une seule fois.
echo.
git clone --branch main "%REPO_URL%" "%REPO_DIR%"
if errorlevel 1 goto :clone_failed
cd /d "%REPO_DIR%"
set "NEED_INSTALL=1"
set "NEED_BUILD=1"
echo.
goto :check_install

:enter_subdir
cd /d "%REPO_DIR%"

:in_repo
if not exist ".git" goto :check_install

echo [Git] Verification des mises a jour sur main...
set "BEFORE_REV="
set "AFTER_REV="
git rev-parse HEAD > "%TEMP%\lvv_rev.tmp" 2>nul
set /p BEFORE_REV=<"%TEMP%\lvv_rev.tmp"
del /q "%TEMP%\lvv_rev.tmp" >nul 2>&1

git pull --ff-only origin main
if errorlevel 1 goto :pull_warning

git rev-parse HEAD > "%TEMP%\lvv_rev.tmp" 2>nul
set /p AFTER_REV=<"%TEMP%\lvv_rev.tmp"
del /q "%TEMP%\lvv_rev.tmp" >nul 2>&1

if "%BEFORE_REV%"=="%AFTER_REV%" goto :after_git
echo [Git] Nouvelle version recuperee : mise a jour automatique en cours...
set "NEED_BUILD=1"
git diff --name-only "%BEFORE_REV%" "%AFTER_REV%" | findstr /i /c:"package-lock.json" /c:"package.json" >nul 2>&1
if not errorlevel 1 set "NEED_INSTALL=1"
echo.
goto :after_git

:pull_warning
echo [INFO] Impossible de contacter GitHub ou modifications locales detectees.
echo        Demarrage de la version deja installee sur votre ordinateur...
echo.

:after_git

REM --- 4. Dependances & compilation uniquement si necessaire ---
:check_install
if not exist "node_modules\vite" set "NEED_INSTALL=1"
if not "%NEED_INSTALL%"=="1" goto :check_build
echo [1/3] Installation des dependances npm...
call npm install
if errorlevel 1 goto :install_failed
echo.

:check_build
if not exist "dist\index.html" set "NEED_BUILD=1"
if not "%NEED_BUILD%"=="1" goto :start_server
echo [2/3] Compilation de l'application - PWA hors-ligne...
call npm run build
if errorlevel 1 goto :build_failed
echo.

REM --- 5. Lancement du serveur local ---
:start_server
echo [3/3] Demarrage du serveur local et ouverture du navigateur...
echo Laissez cette fenetre ouverte pendant l'utilisation de l'application.
echo Pour arreter, fermez cette fenetre ou appuyez sur Ctrl+C.
echo Astuce : Chrome ou Edge sont recommandes pour la commande vocale.
echo.
call npm run preview -- --open
if errorlevel 1 goto :server_failed
exit /b 0

:missing_git
echo.
echo [ERREUR] Git est requis mais n'a pas pu etre detecte apres installation.
echo Si l'installation vient de finir, fermez cette fenetre et double-cliquez a nouveau sur Lancer-Livre-Virtuel.bat.
echo Sinon, installez Git manuellement depuis : https://git-scm.com/download/win
echo.
pause
exit /b 1

:missing_node
echo.
echo [ERREUR] Node.js / npm est requis mais n'a pas pu etre detecte apres installation.
echo Si l'installation vient de finir, fermez cette fenetre et double-cliquez a nouveau sur Lancer-Livre-Virtuel.bat.
echo Sinon, installez Node.js LTS manuellement depuis : https://nodejs.org/fr
echo.
pause
exit /b 1

:clone_failed
echo.
echo [ERREUR] Le telechargement GitHub a echoue.
echo Verifiez votre connexion Internet et votre connexion au compte GitHub autorise.
echo.
pause
exit /b 1

:install_failed
echo.
echo [ERREUR] L'installation npm a echoue. Verifiez votre connexion Internet.
echo.
pause
exit /b 1

:build_failed
echo.
echo [ERREUR] La compilation a echoue.
echo.
pause
exit /b 1

:server_failed
echo.
echo [ERREUR] Le serveur local s'est arrete avec une erreur.
echo.
pause
exit /b 1
