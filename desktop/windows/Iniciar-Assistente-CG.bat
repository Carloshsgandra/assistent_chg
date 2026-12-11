@echo off
chcp 65001 >nul
title Assistente CG
cd /d "%~dp0"

where java >nul 2>nul
if errorlevel 1 (
  echo.
  echo Java nao encontrado. Instale o Java 21 e abra este arquivo de novo:
  echo   winget install EclipseAdoptium.Temurin.21.JRE
  echo ou baixe em https://adoptium.net/temurin/releases/?version=21
  echo.
  pause
  exit /b 1
)

echo Iniciando o Assistente CG. Na primeira vez pode levar 1 ou 2 minutos.
echo O navegador abre sozinho quando estiver pronto. Para encerrar, feche esta janela.
echo.
java -XX:+ExitOnOutOfMemoryError -jar assistente-cg.jar
echo.
echo O Assistente CG foi encerrado.
pause
