#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
node -e 'const [a,b]=process.versions.node.split(".").map(Number); if(!((a===22&&b>=12)||a===24||a>=26)){console.error("Node.js 22.12以上の22系、24系、26以降のいずれかが必要です。現在: "+process.version);process.exit(1)}'
npm ci
npm run check
[ -d .git ] || git init -q -b main
echo "準備完了。次は claude を起動してください。"
