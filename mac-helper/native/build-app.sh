#!/bin/sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
NODE=$(command -v node)
case "$NODE" in /*) ;; *) echo 'Absolute Node path required' >&2; exit 1;; esac
APP="$ROOT/mac-helper/native/dist/NSE Portfolio.app"
CONTENTS="$APP/Contents"
RESOURCES="$CONTENTS/Resources"
mkdir -p "$CONTENTS/MacOS" "$RESOURCES/mac-helper" "$RESOURCES/packages/portfolio/src"
cp "$ROOT/mac-helper/native/Info.plist" "$CONTENTS/Info.plist"
printf 'APPL????' > "$CONTENTS/PkgInfo"
cp "$ROOT/mac-helper/portfolio-cli.ts" "$RESOURCES/mac-helper/portfolio-cli.ts"
cp "$ROOT/packages/portfolio/src/"*.ts "$RESOURCES/packages/portfolio/src/"
cp "$NODE" "$RESOURCES/node"
printf '{"type":"module"}\n' > "$RESOURCES/package.json"
swiftc -parse-as-library -module-cache-path "${TMPDIR:-/tmp}/nse-swift-cache" \
  "$ROOT/mac-helper/native/NSEPortfolioApp.swift" -o "$CONTENTS/MacOS/NSEPortfolio"
swiftc -parse-as-library -module-cache-path "${TMPDIR:-/tmp}/nse-swift-cache" \
  "$ROOT/mac-helper/PortfolioKeychain.swift" -o "$RESOURCES/portfolio-keychain"
{
  printf '#!/bin/sh\nset -eu\n'
  printf 'ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)\n'
  printf 'export NSE_PORTFOLIO_KEYCHAIN="$ROOT/portfolio-keychain"\n'
  printf 'exec "$ROOT/node" --experimental-strip-types "$ROOT/mac-helper/portfolio-cli.ts"\n'
} > "$RESOURCES/portfolio-runner"
chmod 700 "$RESOURCES/portfolio-runner" "$RESOURCES/portfolio-keychain" "$RESOURCES/node"
codesign --force --sign - --deep "$APP"
printf '%s\n' "$APP"
