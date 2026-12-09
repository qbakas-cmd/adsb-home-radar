# IKAR1090 Beta 0.9.6.1 · Smooth Radar

## Radar i ustawienia

Ikony interpolują krótkie korekty i przewidują ruch z ostatniego
pomiaru, kursu i prędkości. Horyzont wynosi do 12 s w locie,
5 s przy pozycji MLAT lub NIC 0 i 4 s na ziemi. Starsze wskazania
są przygaszane. Odczyty i estymaty mają osobne oznaczenia.
Interpolacja odbywa się w przeglądarce. SQLite zachowuje dotychczasowe
próbkowanie i przechowuje tylko odebrane pozycje.

Miękka wiązka wykorzystuje gradient kątowy z maską radialną
i obrót jednej warstwy. Regulator pozwala skorygować siłę i okres
obrotu albo całkowicie wyłączyć dekorację. INTERNET pokazuje
harmonogram dostawcy z backendu niezależnie od wiązki.

Ustawienia mają osiem kategorii. Motyw Daylight używa osobnej
palety. Harmonogram działa według czasu stacji lub miejscowej
wysokości Słońca obliczanej lokalnie. Dotychczasowy wybór
i ustawienie automatycznego trybu nocnego zostają wczytane.

## adsb.fi

[Oficjalne warunki Open Data](https://github.com/adsbfi/opendata)
opisują publiczny dostęp bez klucza do obszaru do 250 NM,
limit 1 zapytania/s oraz limit 1/30 s dla osobnego snapshotu
od nadających. Użytek jest osobisty i niekomercyjny. Wymagana
jest atrybucja z linkiem. Warunki zakazują licencjonowania,
sprzedaży, wynajmu i dzierżawy danych. Dokumentacja nie daje
jednoznacznej zgody na ciągłe archiwizowanie i publiczną
redystrybucję bazy pochodnej. Publikacja kodu otwartego nie
nadaje automatycznie praw do danych. Wydanie zachowuje adsb.lol
i jego dotychczasowy limit, cache, historię i licencję ODbL 1.0.
