#!/usr/bin/env bash
# Legt das GitHub-Repo an, speichert die Schlüssel als Actions-Secrets,
# schaltet GitHub Pages ein und startet den ersten Tageslauf.
set -euo pipefail

cd "$(dirname "$0")/.."

fail() { printf '\nFehler: %s\n' "$1" >&2; exit 1; }

command -v git >/dev/null || fail "git fehlt."
command -v gh >/dev/null || fail "GitHub CLI fehlt. Installation: https://cli.github.com"
gh auth status >/dev/null 2>&1 || fail "Bitte zuerst 'gh auth login' ausführen."
# Ohne dieses Recht lehnt GitHub den Push der Workflow-Dateien ab.
SCOPES="$(gh auth status 2>&1 | grep "Token scopes" || true)"
if [[ -n "$SCOPES" && "$SCOPES" != *workflow* ]]; then
  echo "Die GitHub CLI braucht zusätzlich das Recht für Workflows."
  gh auth refresh -h github.com -s workflow
fi

OWNER="$(gh api user --jq .login)"
read -r -p "Name des Repos [jakis-stock-tracker]: " REPO
REPO="${REPO:-jakis-stock-tracker}"
SLUG="$OWNER/$REPO"

echo
echo "Das Repo $SLUG wird öffentlich, weil GitHub Pages im Gratis-Tarif das verlangt."
echo "Nachrichten, Kurse und Tagesaktie liegen darin nur verschlüsselt."
read -r -p "Weiter? [j/N] " OK
[[ "$OK" =~ ^[jJ]$ ]] || fail "Abgebrochen, es wurde nichts angelegt."

EXISTING_SECRETS=""

ask_secret() {
  local name="$1" text="$2" required="$3" value="" known="nein" reset=""
  if grep -qx "$name" <<<"$EXISTING_SECRETS"; then
    known="ja"
    text="$text [Enter behält den alten Wert]"
  fi
  while true; do
    read -r -s -p "$text: " value
    echo
    if [[ -z "$value" ]]; then
      if [[ "$known" == "ja" || "$required" == "nein" ]]; then return 0; fi
      echo "Dieser Wert ist nötig."
      continue
    fi
    if [[ "$name" == "APP_CODE" && ${#value} -lt 12 ]]; then
      echo "Bitte mindestens 12 Zeichen, zum Beispiel vier zufällige Wörter."
      continue
    fi
    break
  done
  if [[ "$name" == "APP_CODE" && "$known" == "ja" && -f public/data/latest.enc.json ]]; then
    echo "Achtung: Mit einem neuen Code ist der alte Bericht samt Bilanz nicht mehr lesbar."
    read -r -p "Alten Bericht löschen und neu beginnen? [j/N] " reset
    if [[ ! "$reset" =~ ^[jJ]$ ]]; then
      echo "Der alte Code bleibt."
      return 0
    fi
    git rm -q -f public/data/latest.enc.json
    git commit -q -m "Neuer Zugangscode"
  fi
  printf '%s' "$value" | gh secret set "$name" --repo "$SLUG"
}

enable_pages() {
  gh api --method POST "repos/$SLUG/pages" -f build_type=workflow >/dev/null 2>&1 \
    || gh api --method PUT "repos/$SLUG/pages" -f build_type=workflow >/dev/null 2>&1
}

if [[ ! -d .git ]]; then
  git init -b main
fi
git add -A
if ! git diff --cached --quiet; then
  git commit -m "Jakis Stock Tracker"
fi
git branch -M main

if ! gh repo view "$SLUG" >/dev/null 2>&1; then
  gh repo create "$SLUG" --public --description "Private Familien-App" --disable-wiki
fi
if ! git remote get-url origin >/dev/null 2>&1; then
  git remote add origin "https://github.com/$SLUG.git"
fi
gh auth setup-git

# Beim zweiten Aufruf liegen auf GitHub schon Tagesberichte, die lokal fehlen.
if git ls-remote --exit-code --heads origin main >/dev/null 2>&1; then
  git pull --rebase origin main || fail "Lokale Änderungen passen nicht zum Stand auf GitHub."
fi
EXISTING_SECRETS="$(gh secret list --repo "$SLUG" --json name --jq '.[].name' 2>/dev/null || true)"

echo
echo "Schlüssel eingeben. Die Eingabe bleibt unsichtbar."
ask_secret FINNHUB_API_KEY "Finnhub API-Key (https://finnhub.io/register)" ja
ask_secret APP_CODE "Zugangscode für Jaki, mindestens 12 Zeichen" ja
ask_secret ALPHAVANTAGE_API_KEY "Alpha-Vantage-Key für ETF-Kurse (Enter überspringt)" nein
ask_secret EXTRA_INSTRUMENTS "Weitere Depottitel als ISIN:KÜRZEL:EUR, mit Komma getrennt (Enter überspringt)" nein
ask_secret ANTHROPIC_API_KEY "Anthropic API-Key für deutsche Zusammenfassungen (Enter überspringt)" nein

# Vor dem Push versuchen, damit das erste Deployment klappt. Bei leerem Repo geht es erst danach.
PAGES="nein"
if enable_pages; then PAGES="ja"; fi
git push -u origin main
if [[ "$PAGES" == "nein" ]] && ! enable_pages; then
  echo "Hinweis: Pages bitte von Hand einschalten (Settings, Pages, Source: GitHub Actions)."
fi

echo "Starte den ersten Tageslauf ..."
for _ in 1 2 3 4 5 6; do
  if gh workflow run daily.yml --repo "$SLUG" --ref main >/dev/null 2>&1; then
    STARTED=1
    break
  fi
  sleep 5
done
[[ "${STARTED:-0}" == "1" ]] || echo "Hinweis: Lauf bitte unter Actions, daily, 'Run workflow' starten."

URL="$(gh api "repos/$SLUG/pages" --jq .html_url 2>/dev/null || echo "https://$OWNER.github.io/$REPO/")"
echo
echo "Fertig. In rund 10 Minuten ist die App hier: $URL"
echo "Fortschritt: https://github.com/$SLUG/actions"
