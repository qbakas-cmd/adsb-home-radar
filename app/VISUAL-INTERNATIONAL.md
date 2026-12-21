# IKAR1090 Beta 0.9.7 · Visual & International

## Instalacja i aktualizacja

Użyj istniejącego [instalatora Community](COMMUNITY-INSTALL.md).
Przy nowej instalacji wywołaj `sh app/install.sh install`. Na stacji
zarządzanej przez instalator przejdź w checkoutcie na commit wydania
i wywołaj `sh app/install.sh update` z dotychczasowymi wartościami
FLIGHT_CENTER_HOME i FLIGHT_CENTER_PROJECT. Instalator wcześniej kopiuje
bazy, konfigurację i obraz. Do powrotu służy
`sh app/install.sh rollback KATALOG_KOPII`. Punkt odniesienia dla kodu to
backup/ikar1090-0.9.6.2. Projekt Compose, wolumeny i nazwy usług zachowują zgodność.

## Wygaszacz

Warstwa pełnoekranowa korzysta z rozwiązania ramki produkcyjnej.
Ciemne tło i turkusowy zegar są połączone z aktualną pogodą i licznikiem
IKAR1090. Ruch grupy co minutę używa dziewięciu położeń znanych z ramki.
Przy preferencji ograniczonego ruchu przesunięcie działa bez animacji.
Nocny motyw i jasność są używane zgodnie z bieżącym harmonogramem.
Podgląd jest w kategorii Kiosk i wygaszacz.
[Starsza ramka](https://github.com/qbakas-cmd/adsb-home-radar/blob/70a1d1730ab2476f57550f2703b07f224e3764be/frame.html)

## Język, region i nagrania

Ustawienia języka oraz 12/24 h i wybór jednostek można zmieniać
w kategorii Wygląd i język. Wygaszacz ma pełne słowniki PL i EN.
Wspólny mechanizm działa na kluczach, parametrach, formatach Intl
i regułach liczby. Słownik UI obejmuje część istniejących widoków.
Brakujące komunikaty zachowują wersję polską. Część starszych widoków,
tekstów dynamicznych i formatów jednostek wymaga dalszej migracji.

Nowe tłumaczenia wygaszacza dodaj do static/saver-locales.js, zachowując
te same klucze w każdym języku. Kody i formaty regionalne rejestruje
static/i18n.js. Zasób static/ui-locales.js obsługuje wspólne etykiety
starszych ekranów w okresie migracji. Sprawdź słowniki i formaty przez
`node --test app/test_i18n.mjs`.

RADAR_AUDIO_HOST nadal montuje katalog prywatny tylko do odczytu.
Polskie nagrania mogą znajdować się w /audio/pl albo bezpośrednio
w /audio. Opcjonalny angielski komplet umieść w /audio/en, używając
dotychczasowych nazw plików. Język nagrań wybiera się w Dźwięki i alerty
niezależnie od języka interfejsu.

## Installation and rollback

Use the existing Community Installer. Start a new installation with
`sh app/install.sh install`. From the release checkout, update an
existing managed installation with `sh app/install.sh update` and your
previous FLIGHT_CENTER_HOME and FLIGHT_CENTER_PROJECT values. It takes
backups before replacing the image. Use `sh app/install.sh rollback BACKUP_DIRECTORY`
for rollback. The legacy flat recordings directory still works, and an
optional English pack uses /audio/en with the existing filenames.

The screensaver is available in Polish and English. Existing stations
keep Polish by default. Some legacy screens and validation messages
still use Polish. To add a screensaver language, mirror the existing keys
in static/saver-locales.js, register its locale in static/i18n.js, and
run the Node tests.
