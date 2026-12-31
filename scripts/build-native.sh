#!/bin/sh
# Compiles the Swift helper for Apple Silicon and Intel into the plugin's bin folder.
set -e
cd "$(dirname "$0")/.."

out=ai.berk.layout-manager.sdPlugin/bin/window-helper
if [ -x "$out" ] && [ "$out" -nt native/main.swift ] && [ "$out" -nt scripts/build-native.sh ]; then
	exit 0
fi

if ! xcrun --find swiftc >/dev/null 2>&1; then
	echo "The Swift compiler is missing. Install it with: xcode-select --install" >&2
	exit 1
fi

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$(dirname "$out")"

for arch in arm64 x86_64; do
	xcrun swiftc -O -target "$arch-apple-macos15.0" native/main.swift -o "$tmp/$arch"
done
lipo -create "$tmp/arm64" "$tmp/x86_64" -output "$tmp/window-helper"
codesign --force --sign - "$tmp/window-helper" 2>/dev/null
mv "$tmp/window-helper" "$out"
