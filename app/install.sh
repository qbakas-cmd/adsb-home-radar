#!/bin/sh
set -eu
umask 077

SOURCE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
INSTALL=${FLIGHT_CENTER_HOME:-/opt/adsb-flight-center}
PROJECT=${FLIGHT_CENTER_PROJECT:-adsb-flight-center}
SERVICE=radar-history

die() { printf '%s\n' "$*" >&2; exit 1; }
compose() {
    if [ -f "$INSTALL/compose.override.yaml" ]; then
        docker compose --project-directory "$INSTALL" --env-file "$INSTALL/.env" -p "$PROJECT" \
            -f "${COMPOSE_BASE:-$INSTALL/compose.yaml}" -f "$INSTALL/compose.override.yaml" "$@"
    else
        docker compose --project-directory "$INSTALL" --env-file "$INSTALL/.env" -p "$PROJECT" -f "${COMPOSE_BASE:-$INSTALL/compose.yaml}" "$@"
    fi
}

require_tools() {
    case "$(uname -m)" in x86_64|aarch64|arm64) ;; *) die "Wymagana architektura AMD64 albo ARM64." ;; esac
    command -v docker >/dev/null 2>&1 || die "Zainstaluj Docker Engine i plugin Docker Compose."
    docker compose version >/dev/null || die "Wymagany jest plugin Docker Compose."
    docker info >/dev/null || die "Brak dostępu do działającego Dockera."
}

managed() {
    [ -f "$INSTALL/.flight-center" ] && [ "$(cat "$INSTALL/.flight-center")" = "$PROJECT" ] ||
        die "Katalog nie jest zarządzaną instalacją tego projektu."
    [ -r "$INSTALL/.env" ] && [ -r "$INSTALL/.image" ] || die "Brak plików instalacji."
    RADAR_IMAGE=$(cat "$INSTALL/.image")
    export RADAR_IMAGE
}

port_free() {
    case "$1" in ''|*[!0-9]*) die "Port musi być liczbą 1–65535." ;; esac
    [ "$1" -ge 1 ] && [ "$1" -le 65535 ] || die "Port musi być liczbą 1–65535."
    command -v ss >/dev/null 2>&1 || die "Do sprawdzania portów potrzebny jest pakiet iproute2."
    if [ -n "$(ss -H -ltn "sport = :$1")" ]; then die "Port $1 jest zajęty. Ustaw FLIGHT_CENTER_PORT."; fi
}

wait_healthy() {
    attempt=0
    while [ "$attempt" -lt 12 ]; do
        if compose exec -T "$SERVICE" python -c 'from urllib.request import urlopen; urlopen("http://127.0.0.1:8090/health",timeout=2).close()' >/dev/null 2>&1; then
            return 0
        fi
        attempt=$((attempt+1))
        sleep 2
    done
    return 1
}

start() {
    compose up -d --no-deps --no-build --pull never "$SERVICE" && wait_healthy
}

backup() {
    container=$(compose ps -q "$SERVICE")
    [ -n "$container" ] || die "Do kopii online potrzebny jest uruchomiony kontener."
    mkdir -p "$INSTALL/backups"
    BACKUP=$(mktemp -d "$INSTALL/backups/flight-center-$(date +%Y%m%d-%H%M%S)-XXXXXX")
    cp "$INSTALL/.env" "$INSTALL/compose.yaml" "$INSTALL/.image" "$BACKUP/"
    if [ -f "$INSTALL/compose.override.yaml" ]; then cp "$INSTALL/compose.override.yaml" "$BACKUP/"; fi
    if [ -f "$INSTALL/.compose-managed.sha256" ]; then cp "$INSTALL/.compose-managed.sha256" "$BACKUP/"; fi
    compose config > "$BACKUP/compose.resolved.yaml"
    remote="/data/$(basename "$BACKUP").sqlite"
    docker exec "$container" python /app/maintenance.py "$remote"
    docker cp "$container:$remote" "$BACKUP/history.sqlite"
    docker exec "$container" rm -- "$remote"
    test -s "$BACKUP/history.sqlite"
    if docker exec "$container" python -c 'from pathlib import Path; from collector import DB; p=Path(DB); raise SystemExit(not p.with_name(p.stem+"-internet.sqlite").is_file())'; then
        internet_remote="/data/$(basename "$BACKUP")-internet.sqlite"
        docker exec "$container" python -c '
from contextlib import closing
from pathlib import Path
import sqlite3,sys
from collector import DB
p=Path(DB)
source=p.with_name(p.stem+"-internet.sqlite").resolve().as_uri()+"?mode=ro"
with closing(sqlite3.connect(source,uri=True)) as src, closing(sqlite3.connect(sys.argv[1])) as dst:
    src.backup(dst,pages=128)
    assert dst.execute("PRAGMA quick_check").fetchone()[0]=="ok"
' "$internet_remote"
        docker cp "$container:$internet_remote" "$BACKUP/history-internet.sqlite"
        docker exec "$container" rm -- "$internet_remote"
        (cd "$BACKUP" && sha256sum history-internet.sqlite > history-internet.sqlite.sha256 && sha256sum -c history-internet.sqlite.sha256)
    fi
    if docker exec "$container" python -c 'from pathlib import Path; from collector import DB; raise SystemExit(not Path(DB).with_name("audio-overrides.sqlite").is_file())'; then
        audio_remote="/data/$(basename "$BACKUP")-audio.sqlite"
        docker exec "$container" python -c '
from contextlib import closing
from pathlib import Path
import sqlite3,sys
from collector import DB
source=Path(DB).with_name("audio-overrides.sqlite").resolve().as_uri()+"?mode=ro"
with closing(sqlite3.connect(source,uri=True)) as src, closing(sqlite3.connect(sys.argv[1])) as dst:
    src.backup(dst,pages=128)
    assert dst.execute("PRAGMA quick_check").fetchone()[0]=="ok"
' "$audio_remote"
        docker cp "$container:$audio_remote" "$BACKUP/audio-overrides.sqlite"
        docker exec "$container" rm -- "$audio_remote"
        (cd "$BACKUP" && sha256sum audio-overrides.sqlite > audio-overrides.sqlite.sha256 && sha256sum -c audio-overrides.sqlite.sha256)
    fi
    (cd "$BACKUP" && sha256sum history.sqlite > history.sqlite.sha256 && sha256sum -c history.sqlite.sha256)
    PREVIOUS="adsb-flight-center:$(basename "$BACKUP")"
    docker image tag "$(docker inspect -f '{{.Image}}' "$container")" "$PREVIOUS"
    printf '%s\n' "$PREVIOUS" > "$BACKUP/rollback-image"
    printf 'Kopia i poprzedni obraz: %s\n' "$BACKUP"
}

replace_base() {
    temp=$(mktemp "$INSTALL/.compose-XXXXXX") || return
    if ! cp "$1" "$temp" || ! mv -f "$temp" "$INSTALL/compose.yaml"; then
        rm -f "$temp"
        return 1
    fi
}

managed_base() {
    if [ -f "$INSTALL/.compose-managed.sha256" ] &&
        [ "$(sha256sum < "$INSTALL/compose.yaml" | cut -d ' ' -f1)" = "$(cat "$INSTALL/.compose-managed.sha256")" ]; then
        return 0
    fi
    # The unmodified 0.9.5.1 template predates the fingerprint.
    case "$(sha256sum < "$INSTALL/compose.yaml" | cut -d ' ' -f1)" in
        603fddf2d18c8bb6769916467d2f3852da91f7d388b9c7d6364cd3b6a5fac80a|1a97ef04dd303c21a034f29b63267bfb3b77bbb160fa0a2f3d269a6906f39e72) return 0 ;;
        *) return 1 ;;
    esac
}

fingerprint() { sha256sum < "$INSTALL/compose.yaml" | cut -d ' ' -f1 > "$INSTALL/.compose-managed.sha256"; }
restore_fingerprint() {
    if [ -f "$1/.compose-managed.sha256" ]; then
        cp "$1/.compose-managed.sha256" "$INSTALL/.compose-managed.sha256"
    else
        rm -f "$INSTALL/.compose-managed.sha256"
    fi
}

build_image() {
    suffix=$(date +%Y%m%d%H%M%S)-$$
    NEXT_IMAGE="adsb-flight-center:build-$suffix"
    docker build -t "$NEXT_IMAGE" "$SOURCE"
    [ "$(docker image inspect -f '{{.Config.User}}' "$NEXT_IMAGE")" = 10001:10001 ] || die "Nieprawidłowy użytkownik obrazu."
}

require_tools
case "${1:-}" in
    install)
        [ ! -e "$INSTALL" ] || die "Katalog już istnieje. Wybierz inny FLIGHT_CENTER_HOME lub użyj update."
        [ -z "$(docker ps -aq --filter "label=com.docker.compose.project=$PROJECT")" ] || die "Projekt Compose już istnieje."
        if docker volume inspect "${PROJECT}_radar-history" >/dev/null 2>&1; then die "Wolumen projektu już istnieje."; fi
        port=${FLIGHT_CENTER_PORT:-8093}
        port_free "$port"
        build_image
        mkdir "$INSTALL"
        mkdir "$INSTALL/audio" "$INSTALL/branding"
        # UID 10001 needs traversal only. Private audio and images can stay root-owned.
        chmod 755 "$INSTALL/audio" "$INSTALL/branding"
        cp "$SOURCE/compose.yaml" "$INSTALL/"
        fingerprint
        token=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')
        printf 'RADAR_PORT=%s\nRADAR_SETUP_TOKEN=%s\n' "$port" "$token" > "$INSTALL/.env"
        printf '%s\n' "$PROJECT" > "$INSTALL/.flight-center"
        printf '%s\n' "$NEXT_IMAGE" > "$INSTALL/.image"
        managed
        start || die "Start nie powiódł się. Sprawdź logi projektu."
        printf 'Otwórz http://127.0.0.1:%s\nOdczytaj klucz: grep ^RADAR_SETUP_TOKEN= "%s/.env"\n' "$port" "$INSTALL"
        ;;
    backup)
        managed
        backup
        ;;
    update)
        managed
        backup
        build_image
        RADAR_IMAGE=$NEXT_IMAGE
        replace=no
        if managed_base; then
            COMPOSE_BASE="$SOURCE/compose.yaml" compose config --quiet || die "Nowa konfiguracja Compose jest nieprawidłowa."
            replace_base "$SOURCE/compose.yaml"
            replace=yes
        else
            printf '%s\n' "Pozostawiono lokalnie zmieniony compose.yaml. Nowy szablon: $SOURCE/compose.yaml"
        fi
        if start; then
            printf '%s\n' "$RADAR_IMAGE" > "$INSTALL/.image"
            if [ "$replace" = yes ]; then fingerprint; fi
        else
            RADAR_IMAGE=$PREVIOUS
            if [ "$replace" = yes ]; then replace_base "$BACKUP/compose.yaml"; fi
            start || die "Aktualizacja i powrót nie powiodły się. Kopia: $BACKUP"
            die "Nowy obraz nie wystartował. Przywrócono poprzedni obraz."
        fi
        ;;
    rollback)
        managed
        ref=${2:-}
        [ -n "$ref" ] && [ -f "$ref/rollback-image" ] || die "Podaj katalog kopii z rollback-image."
        [ -f "$ref/compose.yaml" ] || die "Brak compose.yaml w kopii."
        current_image=$RADAR_IMAGE
        RADAR_IMAGE=$(cat "$ref/rollback-image")
        docker image inspect "$RADAR_IMAGE" >/dev/null
        COMPOSE_BASE="$ref/compose.yaml" compose config --quiet || die "Kopia Compose jest nieprawidłowa."
        if managed_base; then
            current=$(mktemp "$INSTALL/.rollback-XXXXXX")
            cp "$INSTALL/compose.yaml" "$current"
            replace_base "$ref/compose.yaml"
            if ! start; then
                replace_base "$current"
                rm -f "$current"
                RADAR_IMAGE=$current_image
                start || die "Nie udało się uruchomić żadnego obrazu."
                die "Rollback nie powiódł się. Przywrócono bieżącą wersję."
            fi
            rm -f "$current"
            restore_fingerprint "$ref"
        else
            if ! start; then
                RADAR_IMAGE=$current_image
                start || die "Nie udało się uruchomić żadnego obrazu."
                die "Rollback nie powiódł się. Przywrócono bieżącą wersję."
            fi
        fi
        printf '%s\n' "$RADAR_IMAGE" > "$INSTALL/.image"
        ;;
    uninstall)
        managed
        compose stop "$SERVICE"
        compose rm -f "$SERVICE"
        printf 'Usunięto kontener. Zachowano wolumen, konfigurację i kopie w %s.\n' "$INSTALL"
        ;;
    start)
        managed
        start || die "Start nie powiódł się."
        ;;
    *)
        die "Użycie: sh app/install.sh install|start|backup|update|rollback KATALOG_KOPII|uninstall"
        ;;
esac
