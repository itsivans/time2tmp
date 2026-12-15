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

Ogni evento chiude l'intervallo precedente con il tag scelto dall'utente.
La giornata va dalle 00:00 locali alla mezzanotte successiva. Home, calendario e
statistiche usano il calcolo condiviso in `js/data-model.js`.

- Il primo evento del giorno parte da mezzanotte, salvo un inizio esplicito.
  Al primo inserimento dell'account si può indicare l'ora effettiva di inizio.
  Il riferimento `time-start-v1` nella raccolta attività segna solo un orario.
  Non ha durata e non conta come attività nel Wrapped. Se si inizia alle 14,
  un evento delle 14:30 vale 30 minuti. Il riferimento si può correggere
  con la matita come gli altri orari.
- In una giornata con registrazioni, l'ultimo intervallo si chiude con il tag
  del primo evento del giorno immediatamente successivo. Un'attività tra le
  22:20 e le 02:00 vale 1h 40m nella prima data e 2h nella seconda.
- Lo Sleep automatico decorre dal **14 dicembre 2026** incluso. Le date precedenti
  conservano i giorni vuoti e le sere senza chiusura, anche se consultate in futuro.
  I tag effettivamente registrati continuano a valere anche nello storico.
- Dalla decorrenza, un giorno concluso senza eventi conta come Sleep automatico.
  Sono esclusi i giorni vuoti precedenti alla creazione dell'account e le
  giornate terminate con il solo riferimento di inizio.
  Se manca il primo evento del giorno successivo, lo stesso criterio completa
  il tratto serale. Il calcolo viene aggiornato alla lettura successiva dei dati
  e non crea documenti. Il primo giorno idoneo si chiude alle 00:00 del 15 dicembre.
- Nessun riempimento automatico per oggi, per il futuro o con una cache parziale.
  I giorni del cambio d'ora possono durare 23 o 25 ore. I record storici senza
  fuso non distinguono le due occorrenze della stessa ora autunnale.
- Gli intervalli extra non gestibili sovrapposti contano una volta sola e
  sostituiscono il tempo già attribuito, compreso lo Sleep automatico.

Con le impostazioni predefinite, Entertainment è neutro entro il 20% del tempo
gestibile. L'eccedenza viene classificata come spreco.

## Personalizzare la Home

Come iniziare si apre dopo la registrazione. Si può saltare e riaprire
da Impostazioni → Guida rapida oppure dalla Home senza registrazioni.
La prova di OUT Ufficio, IN Casa e inserimento manuale e le viste di 1, 7 e
30 giorni usano solo esempi in memoria. Nella configurazione si possono
salvare fino a due nuovi pulsanti insieme, mantenendo quelli esistenti.
La modalità di prova `index.html#prova-guida` è accessibile anche senza
account. In questa modalità anche la configurazione resta in memoria.

Per un account senza attività, Ricostruisci la giornata prepara una bozza da
mezzanotte all'ora locale. La conferma salva insieme il punto iniziale e le
sole voci concluse. Un'attività in corso resta come promemoria locale in Home
fino al prossimo evento, alla chiusura del promemoria o alla fine della
sessione. Non vengono inviati avvisi di sistema e non si usa la posizione.
Inizia solo da adesso registra invece il punto di partenza corrente. Inserisci
un solo evento permette di indicare l'ora di inizio prima di confermare.

- Toccare Tempo rimasto o aprire Impostazioni → Ora di dormire. Fino al primo
  salvataggio il conto arriva a mezzanotte. Con un obiettivo attivo il ritardo
  rimane visibile fino alla registrazione Sleep del risveglio o alle 06:00.
  Il conto non registra sonno e non cambia i confini della giornata.
  Se Firestore rifiuta l’orario, le impostazioni segnalano che la scelta vale
  solo sul dispositivo fidato o nella sessione corrente. Per sincronizzarla
  riprovare con Salva o Usa mezzanotte.
- Toccare la barra di La tua giornata per leggere i totali per categoria. I
  colori dipendono dalla categoria scelta in Gestione tag. Neutro e Non
  gestibile usano due grigi distinti e restano separati nelle statistiche.
- Da Pulsanti rapidi → Abbina IN e OUT scegliere luogo, entrata e uscita.
  Le due direzioni identificano i pulsanti. Ogni tag continua a descrivere il
  tempo appena trascorso. Separare una coppia conserva nomi, icone e tag.

## Sessioni

Toccare una riga di Oggi per vedere la durata intera e la quota di ciascuna
data. La matita continua ad aprire la modifica. In Statistiche selezionare un
tag e alternare Giorni e Sessioni. La data in alto apre il selettore del periodo.

- Un evento chiude una sessione con il proprio tag. Due eventi distinti con lo
  stesso tag restano separati. A parità di orario si ignora la durata nulla.
- La sessione conta nel giorno di fine, anche se finisce alle 00:00. Per Sleep
  si usa la data del risveglio. Se manca il riferimento del giorno precedente
  il conteggio parte da mezzanotte e il dettaglio lo segnala.
- Giorni divide il tempo a mezzanotte. I totali del periodo possono differire
  se una sessione attraversa l'inizio o la fine del periodo. La media giornaliera
  usa tutte le date selezionate. La media per sessione usa gli eventi di chiusura.
- Lo Sleep automatico compare solo nei totali giornalieri e nei riepiloghi.
  Le sessioni usano gli orari delle attività registrate. Nessuna sessione viene
  scritta su Firestore.

## Time Wrapped

In Statistiche la scheda propone il mese concluso più recente con eventi, oppure
un’anteprima del mese in corso per chi inizia. Dopo la prima lettura del mese
rimane Archivio Wrapped, raggiungibile anche dalla Home sotto La tua giornata.
Il link `pages/statistics.html#wrapped/AAAA-MM` indica solo il mese. Ogni
visitatore vede esclusivamente il riepilogo del proprio account.

- Il browser calcola le quattro schermate quando si apre il mese. Le correzioni
  compaiono alla successiva apertura. Serve una lettura online completa.
- Il conteggio degli eventi segue la data locale di chiusura. Le durate richiedono
  due eventi reali nello stesso giorno o in giorni consecutivi e sono divise a
  mezzanotte. Sono esclusi Sleep automatico e gli intervalli extra locali.
- Il confronto richiede eventi ogni giorno, almeno tre giorni per periodo e
  almeno il 75% del tempo coperto in ciascun periodo. La nuova attività deve
  comparire in almeno tre giorni e nel 60% dei giorni del secondo periodo.
  In alternativa si vedono i tag con più tempo registrato.
- La stima del sonno considera il primo risveglio prima delle 14, esclude
  i pisolini riconoscibili e confronta le mediane di gruppi di almeno tre
  giorni ciascuno. Con pochi dati si vede il ritmo delle registrazioni.
- Il focus facoltativo parte dalla data della scelta e dura sette giorni
  di calendario. Scelta e mesi già visti restano separati per utente, nella
  scheda o sul dispositivo personale, fino al logout. L’archivio si ricostruisce
  dalle attività e rimane accessibile anche dopo un nuovo accesso.

Il riepilogo non crea documenti su Firebase. Le attività di origine sono
sincronizzate con Firestore e possono essere lette da amministratori con
permessi sufficienti. Time non offre ancora la cifratura end-to-end.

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
