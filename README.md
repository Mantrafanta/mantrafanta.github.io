# Mantrafanta

App per la gestione amministrativa di una lega di fantacalcio Mantra: rose, contratti, trattative, budget e cassa.

Questa repository è pubblica: non deve contenere dati della Lega, email, file originali o chiavi segrete.

## Sviluppo

Serve Node 22.

```sh
npm install
npm run dev        # app in locale
npm run controlli  # tutti i controlli della pull request, tranne la ricerca di segreti
npm run formatta   # sistema la formattazione
```

React e TypeScript con Vite. A ogni pull request GitHub controlla formattazione, codice, tipi, prove e build, e cerca chiavi segrete e file riservati (`.gitleaks.toml`, `strumenti/file-vietati.mjs`). Le prove usano solo dati inventati.

## Pubblicazione

Ogni modifica unita a `main` va online su https://mantrafanta.github.io, se passano tutti i controlli. Si può anche riavviare a mano da Actions, "Pubblicazione".

Gli indirizzi interni usano il cancelletto (`/#/rose`): GitHub Pages serve solo file, e così una pagina interna si può ricaricare.

Se una pubblicazione introduce un problema, si annulla la sua pull request con "Revert": la versione precedente torna online da sola.

## Database

Ogni modifica al database è un file in `supabase/migrations`, con le sue prove in `supabase/tests`. Serve Docker.

```sh
npm run db:avvia   # avvia un Supabase temporaneo e applica tutte le modifiche
npm run db:ricrea  # lo ricrea da zero
npm run db:prove   # controlla permessi e calcoli
npm run db:prove-accesso  # prova inviti, password e login dall'inizio alla fine (serve psql)
npm run db:ferma   # lo elimina
```

Questi comandi lavorano solo in locale. Al database reale le modifiche si applicano dopo l'unione su `main`, una alla volta, con un backup prima se ci sono dati.

Le tabelle nuove nascono chiuse: ogni modifica che ne crea una attiva le regole di accesso (`enable row level security`) e concede solo i permessi che servono, mai ad `anon`. Un file già applicato non si cambia: si aggiunge una modifica nuova.

Dall'app non si scrive mai direttamente nelle tabelle. Ogni modifica passa da una funzione, che per prima cosa chiama `accesso.richiedi_squadra`, `accesso.richiedi_triumvirato` o `accesso.richiedi_admin`.

Ogni tabella di `public` ha il trigger `interno.registra`, che annota da solo autore, data, valori prima e dopo in `interno.registro`. Il registro non si modifica e non si cancella. Una funzione può aggiungere il motivo con `set_config('interno.motivo', '...', true)`. Se una tabella nuova non ha il trigger, le prove falliscono.

## Accesso

Ci si registra solo con un invito: un link che scade dopo 7 giorni e vale una volta. Chi dimentica la password riceve dall'admin un link nuovo, che dura 2 giorni.

Il link lo controlla la funzione `supabase/functions/invito`, che gira su Supabase con la chiave segreta: la fornisce Supabase e non sta mai nel codice. Nel database resta solo l'impronta del codice, non il codice. La funzione si pubblica dopo l'unione, insieme alle modifiche al database, senza la verifica del token (`verify_jwt: false`), perché chi la usa non ha ancora un accesso.

`npm run dev` usa il progetto reale. Per usare quello locale, vedi `.env.example`.
