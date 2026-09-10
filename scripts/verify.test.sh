#!/usr/bin/env bash
set -euo pipefail

# Disposable command-boundary fixture: no package downloads, hardware, or releases.
root="$(cd "$(dirname "$0")/.." && pwd)"
fixture="$(mktemp -d)"
trap 'rm -rf "$fixture"' EXIT
mkdir -p "$fixture/repo/scripts" "$fixture/repo/frontend" "$fixture/bin"
cp "$root/scripts/verify.sh" "$fixture/repo/scripts/"
cp "$root/.node-version" "$root/.go-version" "$fixture/repo/"
cp "$root/frontend/package.json" "$fixture/repo/frontend/"
export VERIFY_TRACE="$fixture/trace"
cat > "$fixture/bin/npm" <<'MOCK'
#!/usr/bin/env bash
set -eu
if [[ "$*" == '--version' ]]; then echo 11.6.2; exit; fi
printf 'npm %s\n' "$*" >> "$VERIFY_TRACE"
if [[ "${FAIL_AT:-}" == frontend && "$*" == '--prefix frontend run test -- --run' ]]; then exit 23; fi
if [[ "$*" == '--prefix frontend run build' ]]; then mkdir -p frontend/dist; touch frontend/dist/index.html; fi
MOCK
cat > "$fixture/bin/go" <<'MOCK'
#!/usr/bin/env bash
set -eu
case "$*" in
  'env GOVERSION') printf 'go%s\n' "$(cat .go-version)"; exit;;
  'env GOOS') echo darwin; exit;;
  'env GOARCH') echo arm64; exit;;
  'env CGO_ENABLED') echo 1; exit;;
esac
printf 'go %s\n' "$*" >> "$VERIFY_TRACE"
test -f frontend/dist/index.html
if [[ "${FAIL_AT:-}" == go && "$1" == test ]]; then exit 24; fi
if [[ "$*" == 'build -o build/bin/midiscout-cli ./cmd/midiscout-cli/' ]]; then
  mkdir -p build/bin
  printf '#!/usr/bin/env bash\necho '\''{"version":"dev"}'\''\n' > build/bin/midiscout-cli
  chmod +x build/bin/midiscout-cli
fi
MOCK
chmod +x "$fixture/bin/"*
export PATH="$fixture/bin:$PATH"

for failure in frontend go none; do
  : > "$VERIFY_TRACE"
  rm -rf "$fixture/repo/frontend/dist"
  export FAIL_AT="$failure"
  status=0
  (cd /tmp && bash "$fixture/repo/scripts/verify.sh") || status=$?
  case "$failure" in
    frontend)
      test "$status" = 23
      ! grep -q 'run build\|^go ' "$VERIFY_TRACE"
      ;;
    go)
      test "$status" = 24
      ! grep -q '^go vet\|^go build' "$VERIFY_TRACE"
      ;;
    none)
      test "$status" = 0
      cat > "$fixture/expected" <<'EXPECTED'
npm --prefix frontend ci
npm --prefix frontend run test -- --run
npm --prefix frontend run build
go test -race -count=1 ./...
go vet ./...
go build ./...
go build -o build/bin/midiscout-cli ./cmd/midiscout-cli/
EXPECTED
      diff -u "$fixture/expected" "$VERIFY_TRACE"
      ;;
  esac
done
printf 'verify wrapper order and frontend/Go fail-fast checks passed\n'
