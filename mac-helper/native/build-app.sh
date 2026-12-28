#!/bin/sh
set -eu

root=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
sdk=/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk
if test ! -d "$sdk"; then sdk=$(xcrun --show-sdk-path); fi
node_bin=$(command -v node)
test -x "$node_bin"
test -d "$sdk"

build="$root/.build"
mkdir -p "$build/module-cache" "$build/clang-cache" "$root/dist"
stage=$(mktemp -d "$root/dist/.nse-app.XXXXXX")
trap 'rm -rf "$stage"' EXIT HUP INT TERM
app="$stage/NSE Research.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources/project/mac-helper" \
  "$app/Contents/Resources/project/packages/portfolio/src"

SWIFT_MODULECACHE_PATH="$build/module-cache" CLANG_MODULE_CACHE_PATH="$build/clang-cache" \
  swiftc -sdk "$sdk" -parse-as-library -O "$root/mac-helper/native/NSEPortfolioApp.swift" \
  -o "$app/Contents/MacOS/NSEPortfolio"
cp "$root/mac-helper/native/Info.plist" "$app/Contents/Info.plist"
printf '%s\n' "$root/.secrets/owner-token.txt" > "$app/Contents/Resources/owner-token-path.txt"
cp "$node_bin" "$app/Contents/Resources/node"
cp "$root/mac-helper/portfolio-cli.ts" "$app/Contents/Resources/project/mac-helper/portfolio-cli.ts"
cp "$root/packages/portfolio/src/"*.ts "$app/Contents/Resources/project/packages/portfolio/src/"
cat > "$app/Contents/Resources/portfolio-runner" <<'EOF'
#!/bin/sh
set -eu
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec "$here/node" --experimental-strip-types "$here/project/mac-helper/portfolio-cli.ts"
EOF
chmod 700 "$app/Contents/Resources/portfolio-runner" "$app/Contents/Resources/node"
codesign --force --sign - --deep "$app"
target="$root/dist/NSE Research.app"
if test -e "$target"; then
  echo "Existing app present. Move it before rebuilding." >&2
  exit 2
fi
mv "$app" "$target"
echo "$target"
