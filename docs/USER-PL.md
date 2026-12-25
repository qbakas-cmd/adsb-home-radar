# IKAR1090 – instrukcja użytkownika

Kandydat do testów społeczności, instalacja wyłącznie w zaufanej sieci. Projekt hobbystyczny; nie jest systemem nawigacji, kontroli ruchu ani źródłem alarmów bezpieczeństwa.

## Instalacja i konfiguracja
Na Debian/Ubuntu/Raspberry Pi OS 64-bit przygotuj Docker Engine, Compose v2, Git, iproute2. Zacznij od oddzielnego projektu i wolumenu. [Instalator, polecenia i rollback](../app/COMMUNITY-INSTALL.md). Najpierw przeczytaj [bezpieczeństwo](../SECURITY.md), [prywatność](../PRIVACY.md) i [źródła](../EXTERNAL-SOURCES.md).

Kreator: klucz stacji z prywatnego .env, adres źródła aircraft.json osiągalny z kontenera, współrzędne stacji, strefa, jednostki i motyw. LOCAL wymaga odbiornika; INTERNET korzysta z adsb.lol i oddzielnej bazy, z ograniczeniem odświeżania. Nie jest to radar czasu rzeczywistego: przewidywania nie są pomiarami. Nie zmieniaj trybu, aby naprawić niedostępny feed.

## Użytkowanie
- Radar Live: orientacja, promień, ślady, kliknięcie samolotu, rozpoznanie i dane telemetryczne.
- Historia, rankingi i kolekcja: obserwacje lokalne oraz internetowe nie są łączone. Brak danych identyfikacyjnych oznacza niepewność.
- Ustawienia: motyw, jednostki, język, animacja, alerty, kiosk i wygaszacz.
- [Audio Manager](AUDIO-MANAGER.md): własne nagrania PL/EN, podgląd, podmiana, usuwanie.
- Zdjęcia, trasy i pogoda są zależne od dostawców i ich uprawnień; opcjonalne integracje domyślnie wyłączone.

## Aktualizacja / diagnostyka
Zapisz wersję i commit, wykonaj backup, sprawdź nową gałąź i dopiero wykonaj update. /health sprawdza HTTP i stan źródła osobno; 200 nie oznacza poprawnych danych. Sprawdź /api/feed oraz /api/live, zegar odbiornika i logi własnego kontenera. Zobacz instrukcję instalatora i [Audio backup](AUDIO-MANAGER.md). Przy problemie nie kasuj wolumenu. Zgłoszenie powinno zawierać wersję, architekturę, kroki, oczekiwany/rzeczywisty wynik i oczyszczone logi bez adresów, kluczy, współrzędnych, bazy i nagrań.
