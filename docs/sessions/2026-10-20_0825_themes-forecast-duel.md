# Session 2026-10-19 20:00 → 2026-10-20 08:25 — Themes, Prognose, Pausen-Erkennung, Duell

## Kontext & Ziel
Nico wollte Repz „geil" machen: fünf komplett unterschiedliche Designvorschläge, saubere Animationen, Kraftverlauf pro Übung mit nicht-linearer Prognose, automatische Pausen-Erkennung (nach ≥ 2 Wochen ohne Training leichter starten), Wochenziel in bewegten Kilo und Challenges mit Freunden. Alles sollte vollständig durchgetestet sein, bevor er selbst klickt. Seine Ansage nach dem Spec-Go: „bau einfach und geh mir nicht auf die eier".

## Ergebnis
- **Durchklicktest** `scripts/e2e-smoke.mjs` (`npm run e2e`) auf `fix/decimal-comma` (17face3). Die zwei Flakes waren Testfehler, keine App-Bugs: react-native-web markiert bei `selectTextOnFocus` verzögert per setTimeout(0), und starre Sleeps vor dem Zählen.
- **5 Design-Mockups** (A Evolved, B Iron Editorial, C Warm, D Arcade, E Instrument): `docs/superpowers/specs/2026-10-19-repz-designs-v1.html`. Nico hat A, C, D und E gewählt.
- **Spec** `docs/superpowers/specs/2026-10-19-repz-themes-and-strength-insights-design.md` (a1a8f6a, zweimal ergänzt: Prognose-Plausibilitätsregeln).
- **Plan + Outcome + Gerätecheck-Liste** `docs/superpowers/plans/2026-10-19-themes-and-strength-insights.md`.
- **Umsetzung** auf `feat/themes-insights`, 49 Commits ab a1a8f6a, Head d5eb20c, **nicht gemergt, nicht gepusht**: 11 Tasks per subagent-driven-development mit Review pro Task, Gesamt-Review auf Opus und einer Fix-Runde. Gebaut wurde:
  - 4 umschaltbare Themes (Einstellungen → Design) mit eigenen Schriften, Formen, Tab-Leisten und Animationen. Die Kopfzeilen sind im Theme-Stil gestaltet.
  - Wochenziel in kg und km, Serie, XP (nur Arcade), Rekord- und Ziel-Feier.
  - Kraftverlauf mit Sättigungs-Prognose, Status rising/plateau/declining/unreliable und Gym-Filter, gespeichert pro Übung.
  - Pausen-Erkennung: ab 14 Tagen −10 %, ab 56 Tagen −15 %, nur übertragene Gewichte.
  - Wochen-Duell per Share-Code, ohne Server.
- **Verifikation (selbst gelaufen, 03:50):** tsc und lint sauber, jest 507/507, `npm run e2e:all` in allen 5 Looks grün (je 27 Schritte, 243 Prüfungen, 0 Konsolenfehler), `npx expo export --platform android` ok. Perf-Wächter-Test: `getWeekProgress` braucht ~5 ms bei 17,5k Sätzen.

## Entscheidungen
- **Kein Play Store und kein App Store** (Nico). Verteilt wird als APK über das EAS-Profil `preview`. Grund: 25 $/99 $ Gebühren, und Googles Regel mit 12 Testern über 14 Tage lohnt sich nicht.
- **Keine Server-Challenges** (Nico). Das Duell läuft per Code über WhatsApp, Freunde brauchen dieselbe APK.
- **Pausen-Erkennung global** (Nico): Gemeint ist eine Pause vom Training insgesamt, nicht pro Übung.
- **Gym-Filter als Mehrfachauswahl, gespeichert** (Nico). Dass er pro Übung gespeichert wird, war meine Entscheidung, weil die Geräte je nach Übung unterschiedlich ziehen.
- **Inaktive Tabs nur als Icon** (bei E nur die Nummer). Das war meine Entscheidung, weil „Einstellungen" sonst auf 360 px nicht in mindestens 11 pt passt. Nico hat ein Veto.
- **Prognose-Plausibilitätsregeln** waren meine Entscheidung. Ohne sie hätte die Kurve bei Rückgang oder Pause Fortschritt erfunden. Die Schwellen sind auf echten Daten noch nicht abgestimmt.
- Alle weiteren Entscheidungen stehen im Outcome-Abschnitt des Plans unter „Deviations".

## Offene Fragen
- Gefallen Nico die icon-only-Tabs und die Prognose-Schwellen auf seinen echten Daten?
- Soll der vorgeschlagene CLAUDE.md-Eintrag rein? („Privat: Spec-Go deckt den Plan mit ab, danach durchbauen ohne Zwischen-Go.") Als Memory ist er schon gespeichert.

## To-dos
### Nico
1. Dev-Server starten und die App im Browser durchklicken. Der Server wurde nachts wegen Speichermangel beendet. Befehl: `! cd ~/private/reptic && npx expo start --port 8081`, dann http://localhost:8081/phone.html öffnen.
2. Dabei alle 4 Designs in Einstellungen → Design ausprobieren. Danach sagen, welches Standard sein soll und ob die Tabs ohne Beschriftung okay sind.
3. Wenn alles passt, Bescheid geben. Dann wird zusammengeführt und die neue APK gebaut.
4. Nach der Installation auf dem Handy die Gerätecheck-Liste aus dem Plan-Outcome kurz durchgehen: Haptik, Schatten, Teilen per WhatsApp.

### Nächste Session (Agent)
- Nach Nicos Abnahme: `fix/decimal-comma` und `feat/themes-insights` nach `main` mergen (finishing-a-development-branch) und versionCode auf 6 setzen. Dann `eas build -p android --profile preview --non-interactive --no-wait`.
- Optional: geparkter Randfall „Satz löschen, einklappen, Übernehmen" (braucht persistierte Übertrags-Info), Lade-Fehler-Alert mit dem Titel „Speichern fehlgeschlagen" umformulieren, Hex-Farben in Skin-Dateien auf Tokens umstellen.
- `docs/sessions/` ist in diesem Repo **nicht** in .gitignore. Nico entscheidet, ob das so bleiben soll.

## Einstieg für die nächste Session
Branch `feat/themes-insights` (Head d5eb20c, basiert auf `fix/decimal-comma`). Zuerst den Outcome-Abschnitt in `docs/superpowers/plans/2026-10-19-themes-and-strength-insights.md` lesen. Das SDD-Ledger mit allen Entscheidungen liegt unter `.superpowers/sdd/2026-10-19-themes-and-strength-insights/progress.md` (nicht versioniert). Dev-Server starten, Nicos Feedback einarbeiten, danach `finishing-a-development-branch` und den APK-Build. Prozessregel: EAS-Build erst nach Nicos Live-Abnahme.
