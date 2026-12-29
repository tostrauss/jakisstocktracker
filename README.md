# Jakis Stock Tracker

Private Web-App fürs Handy. Jeden Tag in der Früh:

- Schlagzeilen aus mindestens drei Quellen, ausgewertet und zusammengefasst
- eine Aktie des Tages mit Punktzahl, Gründen dafür und dagegen
- Check des eigenen Trade-Republic-Depots nach festen Regeln und Analystendaten

Die App läuft auf GitHub Pages, der Tageslauf auf GitHub Actions. Es gibt keinen Server.

## Einrichten

Du brauchst Git, die [GitHub CLI](https://cli.github.com) und diese Schlüssel:

| Secret | Nötig? | Wofür |
|---|---|---|
| `FINNHUB_API_KEY` | ja | Kurse, Kennzahlen, Analysten, Firmennachrichten ([gratis](https://finnhub.io/register)) |
| `APP_CODE` | ja | Zugangscode, verschlüsselt die Tagesdaten (mind. 12 Zeichen) |
| `ALPHAVANTAGE_API_KEY` | empfohlen | Kurse für ETFs und europäische Titel ([gratis](https://www.alphavantage.co/support/#api-key)) |
| `EXTRA_INSTRUMENTS` | optional | Kurse für bis zu 6 weitere Depottitel, siehe unten |
| `ANTHROPIC_API_KEY` | optional | deutsche Zusammenfassungen, sonst nur gruppierte Schlagzeilen |

Dann:

```bash
gh auth login
./scripts/setup.sh
```

Das Skript legt ein öffentliches Repo an, speichert die Schlüssel als Secrets, schaltet Pages ein und startet den ersten Lauf.

Danach unter **Actions → Einrichtung prüfen → Run workflow** prüfen, ob alle Quellen antworten.

## Auf Jakis Handy

1. Link öffnen und den Zugangscode eingeben.
2. iPhone: Teilen → Zum Home-Bildschirm. Android: Menü → App installieren.
3. Depot: In Trade Republic unter Profil → Kontoauszüge → Transaktionsexport die CSV-Datei erstellen und in der App auswählen.

Neue Käufe kommen dazu, wenn er einen neuen Export einliest. Doppelte Buchungen erkennt die App.

### Kurse für weitere Depottitel

Gängige ETFs und große Aktien sind schon dabei. Alles andere gehört ins Secret `EXTRA_INSTRUMENTS`, damit es nicht öffentlich im Repo steht:

```
ISIN:KÜRZEL:EUR,ISIN:KÜRZEL:EUR
```

Das Kürzel ist das von Alpha Vantage, für Xetra zum Beispiel `SAP.DEX`. Ein reines US-Kürzel wie `AAPL` geht mit `USD` an Finnhub. Der Workflow **Einrichtung prüfen** sagt, ob die Kürzel stimmen.

## Wo welche Daten liegen

- **Depot:** nur im Browser auf dem Handy. Kontobewegungen, Namen und IBANs verwirft die App beim Einlesen.
- **Tagesdaten:** verschlüsselt (AES-256) in `public/data/latest.enc.json`.
- **Schlüssel:** nur in den GitHub-Secrets.

Alle GitHub-Pages-Seiten eines Kontos teilen sich den Browser-Speicher. Auf demselben Konto sollten daher nur eigene Seiten laufen.

Bitte nie eine CSV-Datei ins Repo legen. `.gitignore` sperrt sie bereits.

## So entsteht die Aktie des Tages

| Teil | Gewicht | Grundlage |
|---|---|---|
| Nachrichten | 30 | Stimmung der Schlagzeilen zur Firma |
| Analysten | 25 | Kaufen, Halten, Verkaufen laut Finnhub |
| Trend | 25 | Kursverlauf über 13, 26 und 52 Wochen |
| Kennzahlen | 20 | Bewertung, Gewinn, Dividende |

Ohne Schlagzeilen zählt der Nachrichtenteil neutral mit 50 Punkten. Für hohes Risiko gibt es bis zu 15 Punkte Abzug. Nach einem Tagesverlust von über 5 % oder bei sehr schlechten Nachrichten ist das Signal höchstens „mittel“. Dieselbe Aktie kommt frühestens nach 14 Tagen wieder. Die Gewichte stehen in `pipeline/src/score.ts`, die Aktienliste in `config/universe.json`.

Das Verfahren ist nicht an alten Kursen getestet. Die App zeigt deshalb, wie sich frühere Tagesaktien gegen den S&P 500 geschlagen haben.

## Grenzen

- Zur Auswahl stehen nur Aktien mit US-Notierung, darunter europäische Konzerne wie SAP und ASML. Der Gratis-Tarif von Finnhub deckt keine europäischen Börsen ab.
- Alpha Vantage erlaubt gratis 25 Abfragen pro Tag, daher ist `config/instruments.json` kurz. Für andere Titel lässt sich der Kurs in der App von Hand eintragen.
- Anleihen haben keine Gratis-Kursquelle. Die App nimmt den letzten Kaufkurs oder einen eigenen Wert.
- Die Gratis-Tarife sind für private Nutzung gedacht. Link und Code bitte in der Familie lassen.
- GitHub kann geplante Läufe verspätet starten.

- Anthropic steht nicht zur Auswahl, weil die App mit Claude gebaut wurde, einem Modell von Anthropic. Fürs Depot gibt es den Kurs trotzdem.

Die Tagesaktie ist für alle gleich und keine persönliche Anlageberatung.

## Entwicklung

```bash
npm install
npm run dev        # App mit Beispieldaten
npm test
npm run build
npm run daily      # Tageslauf lokal, braucht die Schlüssel als Umgebungsvariablen
```

| Ordner | Inhalt |
|---|---|
| `src/` | Oberfläche (React) |
| `src/depot/` | CSV-Import, Bestand, Bewertung |
| `pipeline/` | Tageslauf |
| `config/` | Quellen, Aktienliste, ETFs |
| `shared/` | Datentypen und Verschlüsselung |
