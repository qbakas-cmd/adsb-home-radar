# IKAR1090 Beta 0.9.8 · Identification & Statistics

- Przelot ma trwały klucz `(started, hex)` i własne dane identyfikacyjne. Dwa przeloty
  jednego samolotu mogą zostać przypisane do różnych przewoźników.
- Samoloty bez współrzędnych trafiają do kolekcji z dostępną rejestracją i typem ICAO.
- Kolektor używa `now - seen` przy dostępnej dacie migawki. Przerwa od 1800 sekund
  rozpoczyna nowy przelot. Nowe zapisy katalogu i profilu wykorzystują ten sam licznik.
- Diagnostyka pokazuje rozpoznanie całej kolekcji aktywnego źródła, konflikty i kolejkę.
- Przy odpowiedzi 429 lub 503 zapytania do danego źródła metadanych zwalniają zgodnie
  z `Retry-After`. Lokalna identyfikacja i odbiór działają niezależnie.
- Zaktualizowano cache PWA.

## Reguły identyfikacji

Kod operatora przelotu wynika ze znormalizowanego callsignu w formacie trzech liter,
cyfry i opcjonalnego sufiksu alfanumerycznego. Rozpoznane nazwy i logotypy korzystają
z istniejącego słownika interfejsu. Kod spoza słownika może mieć tylko etykietę
literową. Sam format callsignu daje wskazówkę operacyjną, bez uwierzytelnienia
nadawcy. Zobacz [FAA Order JO 7340.2](https://www.faa.gov/regulations_policies/orders_notices/index.cfm/go/document.current/documentNumber/7340.2)
oraz [format planu lotu FAA](https://www.faa.gov/air_traffic/publications/atpubs/fs_html/appendix_b.html).

Pierwszy rozpoznawalny callsign w ciągłym przelocie ustala operatora w rankingu.
Późniejszy callsign może uzupełnić pustą wartość. Zmiana już ustalonego operatora
staje się osobnym wpisem dopiero po wymaganej przerwie. Katalog bieżący może
pokazywać operatora z późniejszego callsignu. Operator z bazy stanowi informację
o samolocie i może uzupełniać katalog. Kod właściciela z metadanych może być źródłem
wskazówki katalogowej, ale nie jest przepisywany do historycznego przelotu.
Przewoźnicy z jednej grupy zachowują oddzielne kody.

Typ z feedu ma pierwszeństwo przed typem z metadanych. Metadane uzupełniają braki,
a wykrywalna rozbieżność trafia do diagnostyki. Dane bez czasu migawki korzystają
z czasu odebrania, więc w tym trybie nie da się wiarygodnie wykryć każdej powtórki
starej migawki. LOCAL i INTERNET nadal mają osobne SQLite.

## Aktualizacja z 0.9.7 i rollback

Punkt przywracania `28ba5ef91f4a5f2d95018f1d3e4719d0c75a98d6`.
Wybierz checkout gałęzi rozwojowej `codex/ikar1090-0.9.8` na instalacji testowej.
Dla instalacji zarządzanej przez instalator wykonaj z katalogu repozytorium:

```sh
sudo sh app/install.sh backup
sudo sh app/install.sh update
```

Mechanizm update zabezpiecza poprzedni obraz oraz pliki Compose i .env.
Zachowaj ścieżkę utworzonej kopii. Dla instalacji niestandardowej
wykorzystaj [procedurę podmiany wyłącznie obrazu aplikacji](COMMUNITY-INSTALL.md#aktualizacja-i-powrót)
z aktualnym projektem Compose, portem i wolumenem.

Przy własnej procedurze wykonaj spójną kopię poleceniem `python maintenance.py`
z poziomu bieżącego obrazu, wyprowadź kopię poza kontener i użyj także opcji
`--internet`, jeżeli istnieje osobna historia tego źródła.

Migracja dodaje kolumny oraz indeks i zachowuje dotychczasowe liczniki. W przelotach
z 0.9.7 mogą brakować podstawy do przypisania operatora. Pozostają w sumach
ogólnych i są wykazywane jako nieprzypisane w rankingu. Starsza wersja może
ponownie korzystać z rozszerzonego wolumenu. Przy konieczności przywrócenia danych
przywróć kopię do osobnego wolumenu po zatrzymaniu usługi i zweryfikuj SQLite.

```sh
sudo sh app/install.sh rollback /pełna/ścieżka/do/kopii
```

## Checklista stacji testowej

1. Porównaj liczniki kolekcji i XP przed aktualizacją i po starcie.
2. Porównaj rozpoznanie operatorów Ryanair, Buzz, Wizz Air oraz wariantów UK i Malta.
3. Porównaj wszystkie cztery sortowania, listę samolotów operatora i szczegóły modelu.
4. Sprawdź zmianę callsignu, czas powrotu i lokalną północ.
5. Sprawdź restart i podział LOCAL / INTERNET, a następnie diagnostykę przy awarii usług metadanych.
6. Sprawdź tryb dzienny, nocny, kiosk, audio i zdjęcia na rzeczywistym urządzeniu.

## Raport weryfikacji

Baza kodu to Beta 0.9.7, `28ba5ef`, z gałęzi `codex/adsb-community-0.9.5`.
Kopia lokalna `backup/ikar1090-0.9.7`. Gałąź robocza `codex/ikar1090-0.9.8`.
Oddzielny katalog roboczy zachował różnice zastane w lokalnej kopii aplikacji.

| ID | Problem | Przyczyna | Poprawka | Przed | Po | Status |
| --- | --- | --- | --- | --- | --- | --- |
| I1 | Dwa przeloty pod ostatnim operatorem | Agregacja całej historii według aktualnej tożsamości HEX | Operator zapisany przy przelocie | RYR 0, WZZ 2 | RYR 1, WZZ 1 | Potwierdzony |
| I2 | Typ bez pozycji pomijany | Aktualizacja katalogu zależała od pozycji | Identyfikacja przed filtrem pozycji | A320 1 | A320 2 | Potwierdzony |
| I3 | Stara migawka wydłużała obserwację | Liczenie od czasu pobrania | Czas obserwacji z danych źródła | 2 przeloty | 1 przelot | Potwierdzony |
| I4 | Inne progi katalogu i kolekcji | Niespójne porównania czasu | Jeden próg i wspólny licznik bieżący | W kodzie katalog wymagał >1800 s | 1799 s → 1, 1800 i 1801 s → 2 | Potwierdzony |
| I5 | Sprzeczne metadane nadpisywały bieżącą klasyfikację | Różne priorytety w SQL i interfejsie | Callsign do operatora, typ feedu przed metadanymi | Niespójność w kodzie | Test konfliktu i późnego callsignu | Potwierdzony |
| I6 | Publiczne limity dotyczyły pojedynczego żądania | Brak wspólnej przerwy dostawcy metadanych | Ograniczenie per źródło | Weryfikacja kodu | Test 404, timeout i 429 | Potwierdzony |
| I7 | Permanentna blokada po pierwszym UNKNOWN | Hipoteza | Zachowano ponawianie i idempotencję | Istniał termin kolejnej próby | Testy zapisu po wzbogaceniu | Hipoteza niepotwierdzona |

Sprawdzono moduły kolekcji, kolektora, katalogu, statystyk, zapisu SQLite i
metadanych oraz wyświetlanie identyfikacji w interfejsie. Mechanizm tras i
techniczne 90-sekundowe odcinki replay pozostają niezależne od przelotów w rankingu.

- Python: 50 zaliczonych testów (40 wcześniejszych i 10 nowych).
  Testy migracji objęły ponowienie, rollback transakcji po wymuszonym błędzie,
  zachowanie liczników i XP oraz `integrity_check` i `foreign_key_check`.
- JavaScript: 5 testów (lokalizacja, jednostki, ruch, harmonogram).
- Symulacja: 500 egzemplarzy, 1500 przelotów, 2000 dziennych wpisów wykryć.
  Porównano rozkłady operatorów i modeli z niezależnymi licznikami, przy trzech
  dobach, utracie pozycji, powieleniu rekordów i restartach.
- Chrome: cztery sortowania, przewoźnicy, pełne nazwy modeli, galerie szczegółów,
  diagnostyka PL/EN, Daylight i nocny kiosk
  sprawdzone przy odłączonych usługach zewnętrznych. Zdjęcia i zewnętrzne logotypy
  na rzeczywistych usługach wymagają testu na stacji.
- Porównanie pojedynczego obciążenia na Windows (500 samolotów, 6 migawek,
  narzut `tracemalloc`): czas jednego odczytu rankingu 16 → 32 ms, SQLite
  680 → 760 KiB, szczyt alokacji Pythona 831 → 1152 KiB, czas CPU na próbę
  594 → 703 ms. Pomiar opóźnień migawek zależał od I/O. W stabilnej symulacji
  z asercjami para migawek zajęła maksymalnie około 103 ms, ranking 14 ms.
  Brak pomiaru na docelowym LXC, długiej historii i pod ciągłym obciążeniem.
- Docker, sprzęt odbiorczy i produkcyjna kopia SQLite wymagają weryfikacji
  społecznościowej. Próby wykonano na świeżych lub tymczasowych bazach.
  Nie potwierdzono poprawy odsetka identyfikacji na rzeczywistym odbiorniku.
  Diagnostyka pokazuje kolejkę automatyczną. Brak ręcznego wymuszania zapytań.

Gotowość ograniczona do odizolowanych testów wersji beta. Instalacja produkcyjna
i ramka 8082 nie były używane do testów.
