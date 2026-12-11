#!/usr/bin/env bash
# Gera o zip da versão para Windows: backend/target/desktop/AssistenteCG-windows.zip
# Requer Node (frontend) e Java 21 (backend) na máquina que empacota.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/backend/target/desktop"

(cd "$ROOT/frontend" && NG_CLI_ANALYTICS=false npx ng build)
(cd "$ROOT/backend" && ./mvnw -q -B -Pdesktop -Dmaven.test.skip=true clean package)

rm -rf "$OUT" && mkdir -p "$OUT/AssistenteCG"
cp "$ROOT"/backend/target/assistente-cg-*.jar "$OUT/AssistenteCG/assistente-cg.jar"
for f in Iniciar-Assistente-CG.bat LEIA-ME.txt config.properties.exemplo; do
  # Arquivos de texto do Windows com quebra de linha CRLF.
  sed 's/\r*$/\r/' "$ROOT/desktop/windows/$f" > "$OUT/AssistenteCG/$f"
done
(cd "$OUT" && rm -f AssistenteCG-windows.zip && zip -qr AssistenteCG-windows.zip AssistenteCG)
echo "Pronto: $OUT/AssistenteCG-windows.zip"
