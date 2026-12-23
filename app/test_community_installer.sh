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

previous=${IKAR_PREVIOUS_COMMIT:-4b8bec95b3e1c949a5ff2851865d07dc828468b0}
export IKAR_PREVIOUS_VERSION=${IKAR_PREVIOUS_VERSION:-0.9.6.2-beta}
mkdir "$stage/previous"
git -C "$source_dir/.." archive "$previous" app | tar -xf - -C "$stage/previous"
sh "$stage/previous/app/install.sh" install
mkdir "$stage/private-audio"
chmod 755 "$stage/private-audio"
python3 - "$stage/private-audio" <<'PY'
from pathlib import Path
import sys
audio=Path(sys.argv[1])
for key in ("military","rare","rescue","emergency","favorite","startup","offline","online","test"):
    path=audio/(key+".mp3")
    path.write_bytes((bytes.fromhex("fffb90c4")+bytes(413))*12)
    path.chmod(0o644)
PY
# Docker binds the resolved directory directly. Keep the fixture outside the application source.
printf 'RADAR_AUDIO_HOST=%s\n' "$stage/private-audio" >> "$FLIGHT_CENTER_HOME/.env"
sh "$stage/previous/app/install.sh" start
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

assert api("/health")["version"]==os.environ["IKAR_PREVIOUS_VERSION"]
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
cp "$FLIGHT_CENTER_HOME/compose.yaml" "$stage/compose-previous.yaml"
cmp "$stage/previous/app/compose.yaml" "$stage/compose-previous.yaml"
cat > "$FLIGHT_CENTER_HOME/compose.override.yaml" <<'YAML'
services:
  radar-history:
    environment:
      IKAR_CI_LOCAL: preserved
YAML
sha256sum "$FLIGHT_CENTER_HOME/.env" "$FLIGHT_CENTER_HOME/compose.override.yaml" > "$stage/local.sha"
sh ./install.sh update
grep -q 'RADAR_ADSB_LOL_KEY:' "$FLIGHT_CENTER_HOME/compose.yaml"
curl -fsS http://127.0.0.1:18179/health | python3 -c 'import json,sys; assert json.load(sys.stdin)["version"]=="0.10.0-rc.1"'
sha256sum -c "$stage/local.sha"
curl -fsS http://127.0.0.1:18179/api/audio | python3 -c 'import json,sys; assert len(json.load(sys.stdin))==9'
curl -fsSI http://127.0.0.1:18179/audio/test.mp3 | grep -qi '^Content-Type: audio/mpeg'
copy=$(find "$FLIGHT_CENTER_HOME/backups" -name rollback-image -print -quit)
test -n "$copy"
python3 - <<'AUDIO'
import base64,json,os
from urllib.request import Request,urlopen
data=(bytes.fromhex("fffb90c4")+bytes(413))*3
req=Request("http://127.0.0.1:18179/api/audio-manager",
 data=json.dumps({"action":"upload","lang":"en","name":"test","data":base64.b64encode(data).decode()}).encode(),
 headers={"Authorization":"Bearer "+os.environ["SETUP_TOKEN"],"Content-Type":"application/json"})
assert json.load(urlopen(req))["ok"]
assert urlopen("http://127.0.0.1:18179/audio/en/test.mp3").read()==data
AUDIO
sh ./install.sh backup
find "$FLIGHT_CENTER_HOME/backups" -name audio-overrides.sqlite -print | grep -q audio-overrides.sqlite
sh ./install.sh rollback "$(dirname "$copy")"
cmp "$stage/compose-previous.yaml" "$FLIGHT_CENTER_HOME/compose.yaml"
curl -fsS http://127.0.0.1:18179/health | python3 -c 'import json,sys,os; assert json.load(sys.stdin)["version"]==os.environ["IKAR_PREVIOUS_VERSION"]'
sha256sum -c "$stage/local.sha"
curl -fsS http://127.0.0.1:18179/api/setup | python3 -c 'import json,sys; assert json.load(sys.stdin)["ready"]'
sh ./install.sh uninstall
docker volume inspect "${FLIGHT_CENTER_PROJECT}_radar-history" >/dev/null
