#!/usr/bin/env bash
# Unsigned verification only. Native MIDI integration remains explicitly opt-in.
set -euo pipefail
cd "$(dirname "$0")/.."

require_version() {
  if [[ "$2" != "$3" ]]; then
    printf '%s version mismatch: expected %s, got %s\n' "$1" "$3" "$2" >&2
    exit 1
  fi
}
require_version Node "$(node --version)" "v$(cat .node-version)"
require_version npm "$(npm --version)" "$(node -p "require('./frontend/package.json').packageManager.split('@')[1]")"
require_version Go "$(go env GOVERSION)" "go$(cat .go-version)"
require_version CGO_ENABLED "$(go env CGO_ENABLED)" 1

platform="$(go env GOOS)/$(go env GOARCH)"
case "$platform" in
  darwin/amd64|darwin/arm64|linux/amd64|linux/arm64|windows/amd64) ;;
  *) echo "No race-enabled verification configured for $platform" >&2; exit 1 ;;
esac
build_flags=()
if [[ "$platform" == linux/* ]]; then build_flags+=(-tags webkit2_41); fi

# Go embeds frontend/dist: always produce assets before root Go commands.
npm --prefix frontend ci
npm --prefix frontend run test -- --run
npm --prefix frontend run build

# The conditional expansion also supports macOS's Bash 3.2 with nounset.
go test -race -count=1 ${build_flags[@]+"${build_flags[@]}"} ./...
go vet ${build_flags[@]+"${build_flags[@]}"} ./...
go build ${build_flags[@]+"${build_flags[@]}"} ./...

# ./... above includes CLI tests. Also validate the built executable's JSON contract.
cli=build/bin/midiscout-cli
if [[ "$platform" == windows/* ]]; then cli+=.exe; fi
mkdir -p build/bin
go build -o "$cli" ./cmd/midiscout-cli/
"./$cli" version | node -e '
let data = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", chunk => data += chunk);
process.stdin.on("end", () => {
  const result = JSON.parse(data);
  if (!result || typeof result.version !== "string" || !result.version.trim()) {
    throw new Error("CLI version must contain a nonempty version string");
  }
  console.log("CLI version JSON verified:", result.version);
});'
