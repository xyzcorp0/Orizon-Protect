@echo off
echo 🔍 Vérification des instances existantes...
tasklist | findstr "node.exe" >nul
if %errorlevel% equ 0 (
    echo ⚠️ Une instance Node.js est déjà en cours d'exécution !
    echo Voulez-vous l'arrêter ? (O/N)
    choice /C ON /N
    if errorlevel 2 (
        echo ❌ Démarrage annulé.
        pause
        exit
    )
    echo 🛑 Arrêt des instances existantes...
    taskkill /F /IM node.exe >nul 2>&1
    timeout /t 2 >nul
)

echo 🚀 Démarrage du bot...
node index.js
pause
