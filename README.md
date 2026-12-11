# Time Tracker

PWA personale in HTML e JavaScript con autenticazione Firebase e dati Firestore
isolati per UID. Offre attività con tag, template IN/OUT, calendario e note,
statistiche, backup JSON e CSV delle attività.

## Sviluppo e verifica

Serve Node.js 22 o successivo. Build e test unitari non richiedono dipendenze npm:

```sh
node --test tests/*.test.js
node scripts/build.js
```

Servire `dist/` tramite HTTP per verificare l'app. Il Firebase client usa il progetto
configurato in `js/config.js`: non effettuare prove di scrittura sul progetto reale.

I test browser usano Playwright con Edge, SDK CDN reali con SRI e dati simulati:

```sh
# Con Playwright disponibile nel progetto:
node tests/browser-smoke.js
```

`PLAYWRIGHT_MODULE` consente di specificare un'installazione di Playwright esistente;
`BROWSER_CHANNEL` cambia il browser (predefinito `msedge`). I test browser non
accedono ai dati Firestore reali. La prova iniziale del login carica il vero SDK
senza autenticare nessuno; le altre prove sostituiscono soltanto l'adattatore locale.

## Come viene calcolato il tempo

Il tag di una registrazione descrive **l'intervallo appena concluso**, dalla
registrazione precedente dello stesso giorno. È la convenzione storica delle
statistiche e dei template (per esempio Sveglia → Sleep). Calendario
e statistiche usano `js/data-model.js`; non si inventano ore prima del primo marker
o dopo l'ultimo. Gli intervalli extra non gestibili sovrapposti contano una volta e
sostituiscono, senza sommarvisi, il tempo già tracciato. La durata del giorno tiene
conto del cambio tra ora solare e legale del browser.

Resta la regola del progetto: Entertainment è neutro entro il 20% del tempo
gestibile; l'eccedenza viene classificata come spreco, in entrambe le viste.
I tag storici conservano il loro significato. I risultati cambiano dove prima si
inventavano ore esterne agli intervalli effettivamente registrati, senza riscrivere le attività.

## Dati locali e dispositivi condivisi

La persistenza su disco è disattivata per impostazione predefinita. La casella
“Dispositivo personale” abilita accesso persistente e cache Firestore offline.
Preferenze, ultima attività e bozze sono separate per UID. Le vecchie cache prive
di proprietario non vengono assegnate al successivo account.

Le note vengono accodate prima di cambiare giorno/mese; le bozze non confermate
restano recuperabili nello storage del dispositivo e vengono ritentate al ritorno
online. Su un dispositivo condiviso lo storage è limitato alla sessione e viene
ripulito al logout. Il logout attende la sincronizzazione delle scritture: se non
può completarla, mostra un errore invece di scartarle. Su dispositivi personali gli
intervalli extra, che non sono presenti nel cloud, vengono conservati e inclusi nel backup.

## Backup

Il JSON v2 comprende `activities`, `notes`, `settings/preferences` e gli intervalli
extra del dispositivo. L'esportazione richiede il server: non etichetta come completo
un insieme proveniente solo dalla cache. Il CSV comprende le attività e neutralizza
le formule dei fogli di calcolo.

L'import verifica l'intero file (massimo 10 MB e 10000 documenti) prima di scrivere.
La destinazione è sempre l'account attuale. Per impostazione predefinita mantiene
i documenti esistenti; la sostituzione richiede una scelta esplicita. Le scritture
sono transazioni in gruppi di 100: un'interruzione può lasciare gruppi già completati,
che vengono indicati nell'interfaccia. Nessun documento assente dal file viene eliminato.

Sono accettati vecchi backup utente e backup legacy di attività. Le collezioni legacy
`entries`/`tags` non vuote richiedono una conversione esplicita, senza ignorare dati.
La migrazione non richiede più di aprire le collezioni root nelle regole.

## Pubblicazione

Pubblicare **solo `dist/`**; vedere [DEPLOYMENT.md](DEPLOYMENT.md). Archivi, mockup,
vecchi script, regole, test e documentazione restano fuori dalla build pubblica.
Le restrizioni della chiave, App Check e gli avvisi di spesa richiedono interventi
nella console del progetto: vedere [SECURITY.md](SECURITY.md).
