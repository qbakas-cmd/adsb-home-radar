# Aktualizacja i powrót do 0.9.3

Punkt przywracania to gałąź `backup/command-center-0.9.3`, commit
`8aea4447c306ffaa75e7f2b66d6d6c2a1186bce5`.

W katalogu bieżącego projektu Compose zapisz identyfikator obrazu i przygotuj
prywatny katalog kopii. Poniższe polecenia zakładają usługę `radar-history`.

```sh
umask 077
backup_dir=$(mktemp -d)
cid=$(docker compose ps -q radar-history)
test -n "$cid"
docker image tag "$(docker inspect "$cid" --format '{{.Image}}')" adsb-radar:rollback-093
docker compose exec -T radar-history python maintenance.py /tmp/before-094.sqlite
docker compose cp radar-history:/tmp/before-094.sqlite "$backup_dir/history.sqlite"
docker compose exec -T radar-history rm /tmp/before-094.sqlite
sha256sum "$backup_dir/history.sqlite"
```

Sprawdź wynik każdego polecenia przed aktualizacją. Narzędzie `maintenance.py`
używa API kopii SQLite i sprawdza kopię za pomocą `quick_check`. Zachowaj
lokalny `.env`, nakładki Compose, nazwy projektu i wolumenu. Zbuduj obraz
z commita wskazanego w PR i uruchom wyłącznie usługę aplikacji.

```sh
docker compose build radar-history
docker compose up -d --no-deps radar-history
curl -fsS http://127.0.0.1:8090/health
```

Powrót do 0.9.3. Zatrzymaj usługę, wykonaj świeżą kopię aktualnej bazy
(przed zatrzymaniem, jeśli używasz `exec`), wróć do commita archiwalnego i
uruchom zachowany obraz przez lokalną nakładkę `services.radar-history.image`
oraz `docker compose up -d --no-deps --no-build radar-history`. Zachowaj ten
sam wolumen. Przy uszkodzeniu bazy odtwórz zweryfikowaną kopię do osobnego
wolumenu przy zatrzymanej usłudze. Zachowaj oba wolumeny. Nie kopiuj samego
pliku aktywnej bazy i nie używaj `docker compose down -v`.
