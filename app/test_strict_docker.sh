#!/bin/sh
set -eu

context=$(mktemp -d)
container=
image=adsb-radar-permissions:test
cleanup() {
    if [ -n "$container" ]; then docker rm -f "$container" >/dev/null 2>&1 || true; fi
    rm -rf "$context"
}
trap cleanup EXIT
umask 077
app_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cp "$app_dir"/Dockerfile "$app_dir"/*.py "$context/"
cp -R "$app_dir"/static "$context/"
find "$context" -type f -exec chmod 600 {} +
find "$context" -type d -exec chmod 700 {} +
test "$(stat -c '%a' "$context/server.py")" = 600
test "$(stat -c '%a' "$context/static")" = 700
docker build --no-cache -t "$image" "$context"
test "$(docker image inspect --format '{{.Config.User}}' "$image")" = 10001:10001
container=$(docker run --read-only --tmpfs /data:rw,uid=10001,gid=10001,noexec,nosuid,size=32m --cap-drop ALL --security-opt no-new-privileges --network none -e TZ=UTC -d "$image")
docker exec "$container" python -c '
import json, os, time, urllib.error, urllib.request
assert os.geteuid() == 10001
for attempt in range(60):
    try:
        with urllib.request.urlopen("http://127.0.0.1:8090/health",timeout=1) as response:
            assert json.load(response)["version"] == "0.10.0-rc.1"
        with urllib.request.urlopen("http://127.0.0.1:8090/",timeout=1) as response:
            assert b"0.10.0 Community Beta RC1" in response.read()
        break
    except urllib.error.URLError:
        time.sleep(.25)
else:
    raise SystemExit("Unprivileged server failed to start")
'
