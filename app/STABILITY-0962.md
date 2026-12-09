# IKAR1090 Beta 0.9.6.2 · Stability & Polish

## INTERNET po restarcie

0.9.6.1 przechowywała termin kolejnego żądania w SQLite, ale
migawkę tylko w pamięci. Po restarcie oczekiwanie zgodne z limitem
przechodziło przez obsługę błędu dostawcy. Poprzedniej migawki
brakowało, a interfejs pokazywał niedostępność. Odróżniono oczekiwanie
na pierwszy odczyt, działające połączenie, pustą migawkę, stare dane,
limit usługodawcy, błąd połączenia i błąd zapisu.

Ostatnia poprawna migawka jest przechowywana w bazie INTERNET tylko dla
zgodnego dostawcy i obszaru. Zachowuje oryginalny czas. Po błędzie lub
po upływie zwykłego interwału jest opisana jako ostatnia migawka,
a widoczność kończy się najpóźniej po 10 min. Po odtworzeniu migawki
kolektor nie dopisuje jej ponownie do historii. Interwał adsb.lol,
Retry-After i odliczanie pozostają w gestii backendu.

Stacja testowa po powrocie połączenia zgłosiła 15 samolotów w dniu,
5 w ostatniej migawce oraz niezerowe wartości godzinowe 2, 8 i 7.
Odczyt nie dokumentuje przyczyny wcześniejszego błędu upstream.
Na wykresie Daylight reguła dla przycisków pokrywała warstwę słupków.
Przyciski godzin są ponownie przezroczyste. Licznik dzienny obejmuje
wszystkie wykrycia, a wykres 24 h liczy samoloty z zapisanymi pozycjami.

## Prywatne MP3 na testowym LXC

Sprawdzony endpoint stacji wykazał 0/9 plików. Domyślne montowanie
zarządzanej instalacji używa katalogu ./audio, który różni się od
/opt/adsb/audio. Odczyt HTTP nie udostępnia ścieżki hosta ani zawartości
pliku .env, więc stan montowania i uprawnień wymaga poniższej weryfikacji.
Aplikacja sprawdza teraz, czy plik jest niepusty i czy proces może go
otworzyć. Typ odpowiedzi to audio/mpeg.

Polecenia wykonaj na konsoli LXC. Montowanie pozostaje tylko do odczytu.
W poniższym przykładzie katalog źródeł zawiera nowszy skrypt install.sh.

```sh
cd /opt/adsb-flight-center
container=$(docker ps -q --filter label=com.docker.compose.project=adsb-flight-center --filter label=com.docker.compose.service=radar-history)
test -n "$container"
docker inspect --format '{{range .Mounts}}{{if eq .Destination "/audio"}}{{.Source}} -> {{.Destination}} RW={{.RW}}{{end}}{{end}}' "$container"
ls -ld /opt/adsb/audio
ls -l /opt/adsb/audio/{military,rare,rescue,emergency,favorite,startup,offline,online,test}.mp3

cp -p .env ".env.before-audio-$(date +%Y%m%d-%H%M%S)"
nano .env
# Dodaj albo zmień jeden wpis: RADAR_AUDIO_HOST=/opt/adsb/audio
FLIGHT_CENTER_HOME=/opt/adsb-flight-center FLIGHT_CENTER_PROJECT=adsb-flight-center sh /sciezka/do/zrodel/app/install.sh start

container=$(docker ps -q --filter label=com.docker.compose.project=adsb-flight-center --filter label=com.docker.compose.service=radar-history)
docker exec -u 10001:10001 "$container" python -c 'from pathlib import Path; import os; print([(p.name,os.access(p,os.R_OK),p.stat().st_size) for p in Path("/audio").glob("*.mp3")])'
curl -fsS http://127.0.0.1:8093/api/audio
curl -fsSI http://127.0.0.1:8093/audio/test.mp3
```

Jeśli katalog lub pliki są niedostępne dla UID 10001, sprawdź właściciela,
grupę i ewentualne mapowanie UID. Można wskazać osobny katalog testowy
z kopią prywatnych plików i prawami odczytu, pozostawiając produkcyjny
katalog bez zmian. Upewnij się, że override Compose nie podmienia /audio.
W Chrome lub kiosku użyj przycisku Włącz dźwięk po otwarciu strony.

## Aktualizacja i powrót

Z zaufanego checkoutu użyj polecenia `sh app/install.sh update`
z obecnymi wartościami FLIGHT_CENTER_HOME i FLIGHT_CENTER_PROJECT.
Instalator zachowuje lokalny .env, override i wolumeny. Przed zmianą
zapisuje kopie obu baz i obrazu. Aby wrócić, wywołaj
`sh app/install.sh rollback KATALOG_KOPII` z zachowanym katalogiem
wskazanym podczas aktualizacji.
