# Sicurezza

## Protezioni nel codice

- Dati visualizzati come testo o con escaping completo; script esterni e CSP senza
  `unsafe-inline`/`unsafe-eval` per JavaScript. Gli stili inline restano consentiti.
- Firebase JS 13.4.0 e Chart.js 4.5.1 con URL fissati e hash SRI verificati.
- Validazione condivisa di attività, date, tag, impostazioni, note e importazioni.
- Regole Firestore con isolamento UID, elenco chiuso dei campi, tipi e limiti.
  Le liste di template/tag hanno un limite anche nelle regole; i loro elementi
  vengono validati dal client e trattati come non affidabili nel rendering.
- Cache personale separata per account; persistenza offline solo su dispositivi
  esplicitamente personali. Il service worker gestisce soltanto risorse pubbliche
  note dello stesso sito, senza query string o richieste Firebase.
- Backup e importazione non accedono a collezioni root o ad altri UID.
- Firebase Hosting configurato con CSP, `frame-ancestors`, `nosniff`, Referrer-Policy,
  X-Frame-Options e Permissions-Policy. Su altri hosting vanno applicati gli header
  equivalenti; la CSP in HTML non può applicare `frame-ancestors`.

La chiave in `js/config.js` è la chiave pubblica Firebase del frontend. Non è una
credenziale Admin e non sostituisce le regole del database.

## Interventi necessari nella console

Configurare e verificare queste impostazioni nella console Firebase:

1. Pubblicare le nuove regole e la build; verificare con due account che ciascuno
   acceda solo ai propri documenti, e che una richiesta anonima sia negata.
2. Limitare la chiave alle API Firebase effettivamente utilizzate. Usare chiavi
   separate per altri servizi. Verificare domini autorizzati e quote di Authentication.
3. Configurare App Check per i servizi supportati. Il progetto non contiene una
   chiave reCAPTCHA/App Check: integrare il provider e aggiornare CSP/SRI prima di
   attivare l'enforcement, per non bloccare i client esistenti.
4. Attivare monitoraggio di errori, utilizzo e avvisi di budget. Il limite nel
   pulsante del client è una misura UX, non un limite di richieste lato server.
5. Se l'app è solo personale, valutare restrizioni alla creazione di nuovi account.
   L'invio dell'email di verifica non equivale a imporre `email_verified` nelle rules;
   questa imposizione richiede una migrazione degli account e della schermata di accesso.
6. Collaudare le regole con l'emulatore Firestore prima del deploy, installando
   il runtime Java richiesto. I test unitari e browser non sostituiscono la verifica
   delle regole del database.

## PHP2Shell

L'app pubblicata è statica e non richiede PHP. Le vulnerabilità del runtime PHP
non sono applicabili al suo codice; verificare separatamente eventuali altri
servizi PHP sull'hosting. Un repository pulito non certifica l'intera infrastruttura.
