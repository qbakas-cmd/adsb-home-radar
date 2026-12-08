#!/bin/sh
set -eu
source_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
stage=$(mktemp -d)
export FLIGHT_CENTER_HOME="$stage/installation"
export FLIGHT_CENTER_PROJECT="community-check-$$"
export FLIGHT_CENTER_PORT=18179
receiver=
cleanup() {
    if [ -f "$FLIGHT_CENTER_HOME/compose.yaml" ]; then
        docker compose --project-directory "$FLIGHT_CENTER_HOME" -p "$FLIGHT_CENTER_PROJECT" down -v || true
    fi
    if [ -n "$receiver" ]; then kill "$receiver" 2>/dev/null || true; fi
    rm -rf "$stage"
}
trap cleanup EXIT

cd "$source_dir"
python3 -c 'from http.server import ThreadingHTTPServer; from test_community import FixtureFeed; ThreadingHTTPServer(("0.0.0.0",18178),FixtureFeed).serve_forever()' &
receiver=$!
curl -fsS --retry 5 --retry-connrefused http://127.0.0.1:18178/data/aircraft.json >/dev/null
if FLIGHT_CENTER_PORT=18178 sh ./install.sh install > "$stage/occupied" 2>&1; then
    echo "Install succeeded with occupied port" >&2
    exit 1
fi
grep -q 'Port 18178 jest zajęty' "$stage/occupied"
test ! -e "$FLIGHT_CENTER_HOME"

sh ./install.sh install
export SETUP_TOKEN=$(sed -n 's/^RADAR_SETUP_TOKEN=//p' "$FLIGHT_CENTER_HOME/.env")
python3 - <<'PY'
import json, os, time
from urllib.error import HTTPError
from urllib.request import Request, urlopen

def api(path, payload=None):
    with urlopen(Request("http://127.0.0.1:18179"+path,
                         data=None if payload is None else json.dumps(payload).encode(),
                         headers={"Content-Type":"application/json"}),timeout=10) as response:
        return json.load(response)

assert api("/health")["version"]=="0.9.5.2-beta"
assert not api("/api/setup")["ready"]
token=os.environ["SETUP_TOKEN"]
try:
    api("/api/setup/test",{"token":token,"feed":"http://host.docker.internal:18178/bad/aircraft.json"})
except HTTPError as error:
    assert error.code==400
else:
    raise AssertionError("Invalid address accepted")
config={"mode":"LOCAL","feed":"http://host.docker.internal:18178/data/aircraft.json",
        "name":"Test","site":{"lat":52,"lon":21,"alt":90},"theme":"control","timezone":"UTC",
        "units":"metric","night_brightness":55}
assert api("/api/setup/save",{"token":token,"config":config})["ready"]
for _ in range(20):
    if api("/api/live"):
        break
    time.sleep(1)
else:
    raise AssertionError("LOCAL feed unavailable")
assert api("/api/live")[0]["observation_source"]=="local"
assert api("/api/screensaver")["detected"]==1
PY
# Recreate the exact deployed 0.9.5.1 base, with local settings outside it.
sed -e '/^    labels:$/,+1d' -e '$s/$/\r/' compose.yaml > "$FLIGHT_CENTER_HOME/compose.yaml"
rm "$FLIGHT_CENTER_HOME/.compose-managed.sha256"
cp "$FLIGHT_CENTER_HOME/compose.yaml" "$stage/compose-0951.yaml"
test "$(sha256sum < "$FLIGHT_CENTER_HOME/compose.yaml" | cut -d ' ' -f1)" = 603fddf2d18c8bb6769916467d2f3852da91f7d388b9c7d6364cd3b6a5fac80a
cat > "$FLIGHT_CENTER_HOME/compose.override.yaml" <<'YAML'
services:
  radar-history:
    environment:
      IKAR_CI_LOCAL: preserved
YAML
sha256sum "$FLIGHT_CENTER_HOME/.env" "$FLIGHT_CENTER_HOME/compose.override.yaml" > "$stage/local.sha"
sh ./install.sh update
grep -q 'org.opencontainers.image.title: IKAR1090' "$FLIGHT_CENTER_HOME/compose.yaml"
sha256sum -c "$stage/local.sha"
copy=$(find "$FLIGHT_CENTER_HOME/backups" -name rollback-image -print -quit)
test -n "$copy"
sh ./install.sh rollback "$(dirname "$copy")"
cmp "$stage/compose-0951.yaml" "$FLIGHT_CENTER_HOME/compose.yaml"
sha256sum -c "$stage/local.sha"
curl -fsS http://127.0.0.1:18179/api/setup | python3 -c 'import json,sys; assert json.load(sys.stdin)["ready"]'
sh ./install.sh uninstall
docker volume inspect "${FLIGHT_CENTER_PROJECT}_radar-history" >/dev/null

