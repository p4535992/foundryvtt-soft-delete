# Soft Delete · Foundry VTT 14

[Italiano](#italiano) · [English](#english) · [Scarica il pacchetto / Download package](./module.zip)

## Italiano

Soft Delete permette al Game Master di liberare spazio dal pannello delle impostazioni. Dalla versione **14.1.0** il selettore accetta tutti i formati per cui Foundry autorizza la sovrascrittura, inclusi documenti e dati. Si può anche incollare il link locale di un allegato della chat.

> **Attenzione. L’operazione è irreversibile.** Il modulo sovrascrive il contenuto originale con un piccolo sostituto. Il nome e il percorso restano sul disco. Non esiste un cestino. Per ripristinare il file serve una copia di sicurezza.

### Installazione e aggiornamento

1. Accedi a GitHub con un account che può leggere questo repository privato. Apri [module.zip](./module.zip) e scegli **Download raw file**. L’archivio del codice sorgente di GitHub ha una struttura diversa.
2. Ferma Foundry. Per aggiornare un’installazione esistente, conserva una copia della vecchia cartella **fuori** da `Data/modules/`.
3. Estrai lo ZIP in `Data/modules/foundryvtt-soft-delete/`. Verifica che il manifest sia in `Data/modules/foundryvtt-soft-delete/module.json`, senza un’altra sottocartella.
4. Riavvia Foundry VTT 14, apri il mondo come **Game Master**, attiva **Soft Delete** da **Gestisci moduli** e salva. Ricarica il mondo se richiesto.
5. Vai in **Configura impostazioni → Impostazioni dei moduli → Soft Delete → Sfoglia file**. Il modulo non aggiunge pulsanti ai selettori standard o alla chat.

Il pacchetto privato si aggiorna manualmente. Per installarlo non servono Node.js, Python o altri moduli.

### Prima prova e uso quotidiano

1. Fai un backup. Per la prima prova carica con Foundry una **copia sacrificabile** di un file nella cartella scrivibile del mondo attivo, ad esempio `worlds/campagna/prove/nota.txt`. Usa il vero ID del mondo.
2. Scegli **Mondi** o **Moduli**. Apri le cartelle e filtra per nome. La freccia verso l’alto risale di un livello, **Aggiorna** rilegge la cartella.
3. Seleziona un solo file. Controlla percorso completo, tipo MIME e dimensioni prima e dopo l’operazione. Premi **Annulla** per tornare alla lista senza scrivere.
4. Premi **Sovrascrivi file** solo se sei sicuro. Per `modules/<id>/module.json`, `worlds/<id>/world.json` e i file in `data/` o `packs/` direttamente sotto un pacchetto, devi anche digitare il nome esatto, estensione inclusa. **Un manifest danneggiato può impedire l’apertura del mondo o del modulo.**
5. Attendi **File sostituito e verificato**. Il modulo rilegge il file dal server prima di nasconderlo nel proprio selettore. Controlla sul disco che il nome sia rimasto e che la dimensione corrisponda al sostituto.

Il cambiamento vale per tutti i mondi che usano quel percorso. I riferimenti rimangono invariati. I selettori standard continuano a mostrare il nome. Soft Delete ricorda le sostituzioni in questo browser e ricontrolla i byte prima di nasconderle. Se ripristini un contenuto diverso allo stesso percorso, premi **Aggiorna** per rivederlo.

### Allegati della chat e percorsi diretti

1. Nel messaggio copia **l’indirizzo dell’immagine o il link del file**. Il collegamento al messaggio o al documento di Foundry non identifica il file.
2. Incollalo nel campo **Percorso o link locale copiato dalla chat** e premi **Apri** o Invio. Puoi usare anche il percorso relativo o una cartella.
3. Se il file compare nell’elenco di Foundry, il selettore apre la cartella e isola il nome esatto. **Apri** serve solo a navigare. Seleziona il risultato e segui la procedura di conferma.

| Esempio | Risultato |
| --- | --- |
| `worlds/campagna/chat-media/mappa.webp` | Cerca la mappa dentro il mondo |
| `modules/diario/storage/allegati/nota.pdf` | Cerca il PDF dentro il modulo |
| `worlds/campagna/allegati/` | Mostra la cartella, se presente |
| Link dello stesso server e prefisso di Foundry, con spazi codificati come `%20` | Cerca il percorso locale, ignorando i parametri e il frammento |
| `systems/…`, `assets/…`, `chat-media/…` alla radice, S3, link esterni, `data:` e `blob:` | Bloccati |

I nomi delle cartelle sono esempi. La posizione reale dipende da chi ha caricato l’allegato. Il modulo non legge i messaggi, non modifica la cronologia della chat e non crea una terza area di accesso. Se un file è fuori da `modules/<id>/` e `worlds/<id>/`, va gestito con gli strumenti dell’host.

### Formati e contenuto sostitutivo

Il modulo controlla l’estensione in `CONST.UPLOADABLE_FILE_EXTENSIONS` e verifica che il MIME corrispondente sia in `CONST.MEDIA_MIME_TYPES`. Usa il MIME registrato da Foundry. Il server decide quali file elencare e quali destinazioni sono scrivibili.

| Formato ammesso | Contenuto che rimane |
| --- | --- |
| Immagini, audio e video con sostituto dedicato | Immagine minima, silenzio o un fotogramma nero |
| PDF | Una pagina bianca |
| JSON, YAML e YML | Un oggetto vuoto `{}` |
| XML | Un elemento `<empty/>` |
| TXT, Markdown, CSV, TSV | Un ritorno a capo |
| glTF, GLB, OBJ e MTL | Una scena vuota o un commento |
| Altri formati autorizzati, ad esempio alcuni font | Un byte nullo. Compare un avviso perché il file non sarà più valido per l’applicazione che lo usa |

**Un lucchetto** indica un’estensione senza permesso di sovrascrittura o una cartella in sola lettura. I file che Foundry non elenca non sono raggiungibili neanche incollando il link. Per evitare percorsi ambigui il selettore esclude nomi nascosti, sequenze di attraversamento, separatori codificati e alcuni caratteri speciali.

### Problemi comuni e ripristino

- **Il file è cambiato.** Aggiorna l’elenco e ripeti la selezione. Prima dell’invio vengono confrontati i metadati disponibili e i primi 4 KiB. Non esiste un blocco esclusivo. Evita modifiche simultanee.
- **Formato errato.** Per i media con sostituto dedicato viene controllata anche l’intestazione del file. Rinominare un file non ne converte il formato.
- **Verifica fallita.** Controlla il percorso e il file sul server prima di riprovare. La scrittura potrebbe essere già avvenuta. Un caricamento rinominato non viene indicato come riuscito.
- **Vedo ancora la vecchia immagine.** Ricarica il client per aggiornare la cache. Un successivo aggiornamento del pacchetto può anche ripristinare le risorse distribuite con esso.
- **Ho scelto il file sbagliato.** Ferma Foundry, ripristina la copia di sicurezza al percorso originale, riavvia e aggiorna il selettore.

Il modulo usa solo la sorgente locale `data` di Foundry. Mantieni le cartelle consentite prive di collegamenti simbolici verso directory protette. Un client nel browser non può risolvere i collegamenti fisici presenti sul server.

## English

Soft Delete 14.1.0 lets a Game Master replace one file at a time under `modules/<id>/` or `worlds/<id>/`. The original bytes are **permanently lost**. The filename remains on disk and all references continue to use it. Make a backup first.

### Install or update

1. Sign in to GitHub and download [module.zip](./module.zip) using **Download raw file**. Updates from this private repository are manual.
2. Stop Foundry. Keep a backup of any previous installation outside the modules directory. Extract the package so that `Data/modules/foundryvtt-soft-delete/module.json` exists.
3. Start Foundry VTT 14. Enter the world as Game Master, enable **Soft Delete** under **Manage Modules**, save and reload if prompted.
4. Open **Configure Settings → Module Settings → Soft Delete → Browse files**. This is the only entry point. Standard file pickers remain unchanged.

### Choose, check and overwrite

1. Start with a disposable copy. Browse **Modules** or **Worlds** and filter by name. Alternatively, copy the file URL from chat, paste it into the path field and choose **Open**. A local path such as `worlds/campaign/chat-media/map.webp` works if Foundry lists that file. Actual upload locations vary.
2. Check the exact file, path, MIME and sizes. **Open** only navigates. Select the file and choose **Cancel** to leave it untouched or **Overwrite file** to proceed. Package manifests and files inside top-level package `data/` or `packs/` folders require typing the exact filename. Overwriting them can break a world or module.
3. Wait for verification. The picker hides verified replacements in this browser. Other pickers still show the filename. To restore a file, stop Foundry, copy the backup to the original path, restart and refresh the picker.

Only local files listed by Foundry and eligible for both upload and overwrite are actionable. The server still enforces permissions. Locked entries cannot be replaced. The module never scans chat or follows pasted links. It resolves same-server file URLs against the allowed folders. System paths, core assets, other roots and external storage are excluded. Avoid server-side symlinks to protected directories.

Media use tiny files of the corresponding format. PDFs get a blank page. Text and data files get minimal content. For other eligible types, a warning identifies the one-byte fallback, which leaves an unusable file. The module checks the directory listing, available metadata and first 4 KiB again before uploading. Avoid simultaneous edits. If verification fails, inspect the server before retrying.

## Development

The runtime lives in `src/`. The settings application and file layout are adapted from [p4535992/foundryvtt-module-template](https://github.com/p4535992/foundryvtt-module-template/tree/83ce0b4aa2298e3de4ab6fc64adbc0ba1c90affe). No package installation is needed.

1. Use Node.js 22+ and Python 3. Run `npm test` for the simulated Foundry API and settings tests.
2. Keep the version in `package.json`, `src/module.json` and `src/scripts/constants.js` synchronized.
3. Run `npm run build` to recreate `module.zip`, then `npm run check` to run the tests and compare every packaged file with its source.
4. Test with disposable files on a Foundry 14 installation. Verify cancellation, denied paths, a copied attachment link and the on-disk result before using real assets.

MIT license. See [LICENSE](LICENSE).
