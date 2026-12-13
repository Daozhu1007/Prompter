#!/bin/sh
# Installs Prompter for the current user.
#   curl -fsSL https://raw.githubusercontent.com/Daozhu1007/Prompter/main/install.sh | sh
# Set PROMPTER_REF to a tag (for example v2.0.1) to pin a version.
set -eu

repo="Daozhu1007/Prompter"
ref="${PROMPTER_REF:-main}"
target="${PROMPTER_HOME:-$HOME/.prompter/app}"
bin_dir="${PROMPTER_BIN:-$HOME/.local/bin}"

if ! command -v node >/dev/null 2>&1; then
    echo "Node.js 22.19 or newer is required: https://nodejs.org" >&2
    exit 1
fi
if ! node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=19)?0:1)'; then
    echo "Node.js 22.19 or newer is required (found $(node -v))." >&2
    exit 1
fi
if ! command -v npm >/dev/null 2>&1; then
    echo "npm was not found next to node." >&2
    exit 1
fi
if ! command -v unzip >/dev/null 2>&1; then
    echo "unzip is required to extract the archive." >&2
    exit 1
fi

case "$ref" in
    [0-9]*) url="https://codeload.github.com/$repo/zip/refs/tags/$ref" ;;
    *) url="https://codeload.github.com/$repo/zip/refs/heads/$ref" ;;
esac

staging=$(mktemp -d)
trap 'rm -rf "$staging"' EXIT

echo "Downloading $url"
curl -fsSL "$url" -o "$staging/prompter.zip"
unzip -q "$staging/prompter.zip" -d "$staging"

src=$(find "$staging" -maxdepth 1 -type d -name 'Prompter-*' | head -n 1)
if [ -z "$src" ]; then
    echo "the archive did not contain a source directory" >&2
    exit 1
fi

echo "Installing dependencies"
(
    cd "$src"
    npm install --no-audit --no-fund
    if [ ! -f "$src/tui/dist/cli.js" ]; then
        npm run build
    fi
    npm prune --omit=dev --no-audit --no-fund
)

rm -rf "$target"
mkdir -p "$(dirname "$target")"
mv "$src" "$target"

mkdir -p "$bin_dir"
chmod +x "$target/bin/prompter.mjs"
ln -sf "$target/bin/prompter.mjs" "$bin_dir/prompter"

echo ""
echo "Prompter installed to $target"
echo "Add $bin_dir to PATH if it is not there yet, then run: prompter"
