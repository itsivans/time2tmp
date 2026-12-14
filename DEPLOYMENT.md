# Pubblicazione di Time Tracker

1. Eseguire i test e creare la build:

```sh
node --test tests/*.test.js
node scripts/build.js
```

2. Con Playwright disponibile, eseguire anche `node tests/browser-smoke.js`.
3. Collaudare le regole nell'emulatore Firestore e verificare la compatibilità
   con eventuali dati legacy prima di pubblicarle.
4. Con Firebase CLI configurata per il progetto corretto:

```sh
firebase deploy --only firestore:rules,firestore:indexes
firebase deploy --only hosting
```

La configurazione hosting ricrea automaticamente `dist/` prima del deploy.
Le regole più restrittive accettano i campi legacy `ownerId` soltanto se corrispondono
al proprietario; le nuove scritture normalizzano date e campi. I vecchi dati non
vengono riscritti o cancellati dal deploy. I documenti non validi vanno corretti
esplicitamente dopo averne salvato un backup amministrativo.

Il sito attuale su GitHub Pages viene pubblicato da `main` nella radice di
`https://itsivans.github.io/time2tmp/`. Jekyll applica le esclusioni di
`_config.yml`. Verificare che coincidano con la lista della build prima del push.
Non aggiungere `.nojekyll` a questo ramo. Controllare dopo il deploy sia il
commit pubblicato sia che prototipi e archivi restituiscano 404.
Per un hosting diverso usare soltanto il contenuto di `dist/`.
Applicare gli header di sicurezza equivalenti a quelli di
`firebase.json` quando l'hosting lo consente; la CSP è presente anche nelle pagine.

Dopo il deploy verificare login, recupero password, creazione/modifica/eliminazione,
calendario, salvataggio note cambiando mese, backup e ripristino in un account di
prova. Confrontare due account per verificare l'isolamento sia cloud sia locale.
Il tag mantiene la convenzione storica: descrive l'intervallo appena concluso.
Controllare la suddivisione a mezzanotte anche a fine mese e la voce Sleep
automatico nei giorni conclusi senza dati dal 14 dicembre 2026 incluso. Verificare
che un giorno vuoto antecedente resti vuoto. Il calcolo descritto nel README
non modifica i record memorizzati.

Il service worker ha una nuova versione e aggiorna le risorse pubbliche dalla rete.
Chi usa una vecchia cache offline deve tornare online e riaprire l'app. Sui
computer condivisi chiudere le altre schede del sito se compare l'avviso sulla
cancellazione della cache precedente.

Il deploy, la configurazione delle API,
App Check e gli avvisi di budget richiedono accesso al progetto Firebase. Vedere
[SECURITY.md](SECURITY.md). Non aprire le regole root per far funzionare gli strumenti legacy.
