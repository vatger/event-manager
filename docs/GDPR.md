# DSGVO-Endpunkte

Die VATGER-Homepage fragt bei Auskunfts- und Löschanträgen alle Dienste ab.
Der Eventmanager stellt dafür zwei Endpunkte bereit (`app/api/gdpr-removal/[cid]/route.ts`,
Logik in `lib/gdpr/`).

| Methode  | URL                           | Antwort |
|----------|-------------------------------|---------|
| `GET`    | `/api/gdpr-removal/{cid}`     | `200` mit allen Daten als JSON, oder `200 {"message":"no account"}` |
| `DELETE` | `/api/gdpr-removal/{cid}`     | `200 {"message":"deleted", …}` nach vollständiger Löschung, oder `200 {"message":"no account"}` |

Authentifizierung: Header `Authorization: Token <ADMIN_API_TOKEN>` (`Bearer` geht auch).
Ohne gesetztes `ADMIN_API_TOKEN` antworten beide Endpunkte mit `503`, falsches Token `401`,
ungültige CID `400`, Fehler beim Löschen `500` (dann liegen noch Daten vor).

## Löschen

In einer Transaktion, wiederholbar:

- **Gelöscht**: Nutzerkonto, Event- und Weekly-Anmeldungen, N/A-Meldungen, Einteilungen
  (Roster, Weekly-Roster), Rollen und Zuständigkeiten (Gruppen, VATGER-Leitung,
  Eventverantwortung, Roster-Bearbeiter, Weekly-Manager, CPT-Zuständigkeit),
  Benachrichtigungen, Notizen des Eventteams zur Person, Training-Cache-Einträge.
- **Anonymisiert** (bleiben für andere erhalten): Protokolleinträge, Zwischenstände und
  veröffentlichte Pläne (Schichten der Person entfernt), Benachrichtigungen an andere,
  Notizen über andere, Änderungsprotokolle fremder Anmeldungen, Aufgaben, angelegte
  Events, Sperrtage und API-Tokens. Name und CID werden durch „Gelöschter Nutzer“ ersetzt.
- Danach werden alle zwischengespeicherten Anmeldelisten verworfen.

Kommt ein neues Modell mit CID oder Namen hinzu, gehört es in `lib/gdpr/userData.ts`
in Auskunft **und** Löschung.

## Grenzen

- Die Training-Caches (Endorsements, Solos, Familiarizations) spiegeln die Training-API
  und werden alle 6 h neu befüllt – dauerhaft weg sind sie erst, wenn die Person auch dort
  gelöscht ist.
- Meldet sich die Person erneut über VATGER Connect an, wird ein neues Konto angelegt.
  Eine bestehende Sitzung (JWT) bleibt bis zum Ablauf gültig.
- Nicht erfasst: Server-Logs, `MAIN_ADMIN_CIDS` in der Umgebung, bereits nach Google Sheets
  exportierte Anmeldelisten und Forum-PNs.
