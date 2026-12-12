# IKAR1090 Beta 0.9.8.1 · Statistics Migration Fix

## Co spowodowało regresję

Beta 0.9.8 nadal pokazywała członkostwo w rankingu na podstawie katalogu, ale
sumowała przeloty przewoźnika wyłącznie ze zdarzeń posiadających zapisany kod
operatora. Starsze zdarzenia przechowywały tylko początek przelotu i HEX.
Licznik kolekcji pozostał poprawny, a sumy przewoźników spadły.

## Reguły migracji

- Dokładny zapis z tym samym HEX, czasem początku i rozpoznawalnym callsignem
  odzyskuje przypisanie, jeżeli datowane dowody są zgodne.
- Datowany zapis pomiędzy początkiem a kolejnym zdarzeniem, w pierwszych
  30 minutach przelotu, jest przesłanką szacunkową.
- Dzienny callsign to przesłanka szacunkowa, gdy okres wykrycia zawiera tylko
  jeden zapisany przelot, a podsumowanie dzienne nie wskazuje innego operatora.
  Początki poprzedzające zakres o mniej niż 30 minut wstrzymują tę regułę.
- Sprzeczne zapisy czasowe i niejednoznaczne dni pozostają bez przypisania.
  Zapis pozycji nie ma callsignu. Historyczna suma bez datowanych zdarzeń
  pozostaje w statystykach ogólnych. Aktualny przewoźnik katalogowy nie stanowi
  dowodu przelotu.
- Migracja działa raz w każdej bazie (LOCAL i INTERNET), wewnątrz transakcji
  inicjalizacji. Uzupełnia istniejące zdarzenia, bez dodawania przelotów ani
  zmiany czasów, progów, historii, XP i odznak.
- Rankingi modeli i krajów nadal używają całkowitej historycznej liczby
  przelotów z kolekcji i obecnej klasyfikacji samolotu. Nie było utraty tych
  liczników związanej z przypisaniami operatorów.

## Porównanie na odizolowanej bazie syntetycznej

| Metryka | Przed | Po | W tym szacunkowe po |
| --- | ---: | ---: | ---: |
| Ryanair, przeloty | 0 | 2 | 1 |
| Turkish Airlines, przeloty | 0 | 1 | 1 |
| Wizz Air, przeloty | 1 | 1 | 0 |
| flydubai, przeloty | 0 | 1 | 1 |
| Bez przypisanego operatora | 11 | 7 | — |
| Wszystkie przeloty | 12 | 12 | — |

Porównanie obejmuje konflikty, wielokrotne przeloty tego samego HEX, zmianę
operatora, brak datowanych zdarzeń, rankingi modeli i krajów, XP, odznaki oraz
ponowny start. Wynik stacji zależy od jej zapisów historycznych. Liczby zgłoszone
przez użytkownika są punktem odniesienia, bez potwierdzonych wartości po migracji.

## Przewoźnicy

Dodano flydubai (FDB) i Georgian Airways (TGZ). Źródła nazw i domen to
[IATA flydubai](https://www.iata.org/en/about/members/airline-list/flydubai/474/)
oraz [IATA Georgian Airways](https://www.iata.org/en/about/members/airline-list/georgian-airways/405/).
Karty używają istniejącej ścieżki ikon domen z tekstowym fallbackiem.
Sprawdzenie ścieżki Google Favicons zwróciło HTTP 200 i PNG dla obu domen.
Bezpośredni adres ikony flydubai przekroczył limit czasu, a Georgian Airways
odpowiedział HTTP 404. Pliki znaków towarowych nie są dołączane do wydania.

## Aktualizacja testowa

Wykonaj spójną kopię każdej aktywnej bazy i zabezpiecz obraz 0.9.8.
Skorzystaj z procedury aktualizacji i powrotu w
[Community Installer](COMMUNITY-INSTALL.md#aktualizacja-i-powrót). Porównaj rankingi
przewoźników, modeli i krajów w tej samej strefie i przy tej samej dacie.
Po powrocie do 0.9.8 bieżąca baza zachowa uzupełnione pola. Dokładne odtworzenie
stanu sprzed migracji wymaga kopii sprzed aktualizacji.
