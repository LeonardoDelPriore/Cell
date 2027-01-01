# Cell Monitor su più computer

[Cell 0.4.0-beta.1](../CHANGELOG.md) · [Programming guide](../docs/guida.md) · Optional service documentation. Multi-host HTTPS validation is pending.

Cell Studio controlla un servizio di gestione per computer, avviato con `fleet.mjs`. Il servizio resta in ascolto anche quando il Monitor locale è fermo. Può avviare soltanto il gruppo locale, i nodi blockchain e i profili di recupero registrati dall'operatore. La chiusura del browser lascia attivi i servizi.

Il Monitor locale resta facoltativo. Si può eseguire una [Machine autonoma](recovery.md) senza il servizio, senza Studio e senza blockchain.

## Prova locale con Nord e Sud

I due processi simulano due computer e usano directory distinte. Nord ospita la Machine A. Sud ospita B, il nodo blockchain Archivio e un profilo per ricostruire A. I comandi vanno eseguiti dalla radice del progetto. Generare le chiavi una sola volta.

```powershell
node src/cellc/fleet.mjs keygen build/fleet/nord.identity
node src/cellc/fleet.mjs keygen build/fleet/sud.identity
node src/cellc/blockchain.mjs keygen build/fleet/chain.key
```

Per ogni Monitor, il file `.identity` resta sul computer proprietario. Il file `.identity.pub` serve ai Monitor che ne verificano la firma. Il file `.identity.admin` concede accesso amministrativo al servizio. Conservarlo sul server di Studio e limitarne la lettura. Il servizio blockchain richiede soltanto `chain.key.pub`. La Machine di destinazione autorizzata ha bisogno della chiave privata del patrimonio per ricostruire la cellula.

In due terminali distinti avviare i servizi.

```powershell
node src/cellc/fleet.mjs examples/fleet/nord.json
```

```powershell
node src/cellc/fleet.mjs examples/fleet/sud.json
```

In un terzo terminale avviare Studio. Se è già in esecuzione, impostare la variabile prima di riavviarne il server.

```powershell
$env:CELL_STUDIO_MONITORS = "examples/fleet/studio.json"
node scripts/start.mjs
```

1. Aprire [Cell Studio](http://127.0.0.1:4174) e scegliere **Monitor e blockchain**. Selezionare Sud e avviare **Blockchain Archivio**. Aggiornare fino a vedere Attivo.
2. Avviare il Monitor su Sud e su Nord. Aggiornare dopo alcuni secondi. Controllare le Machine, i PID, il numero di cellule, la memoria e i nodi che hanno sincronizzato lo stato.
3. Su Sud abilitare **Consenti a Nord di salvare e ripristinare il gruppo** e salvare i permessi. Su Nord selezionare Sud sotto **Generazione condivisa** e scegliere **Salva insieme**. I due gruppi conservano un'immagine con lo stesso identificativo.
4. **Ripristina gruppo** riavvia le Machine di entrambi i gruppi da quella generazione. Il lavoro successivo può andare perso. Il permesso concesso da Sud a Nord lascia invariati i diritti di Sud su Nord.

## Subentro dopo la perdita di un computer

Su Nord selezionare **Delega A** per Sud. Su Sud abilitare **Accetta recuperi da Nord**. Salvare su entrambi e attendere almeno due intervalli di aggiornamento. Il [profilo di destinazione](../examples/fleet/replacement.json) usa lo stesso ID logico, un'altra directory e l'archivio cifrato. È privo di sorgente. Senza un salvataggio disponibile la ricostruzione fallisce e l'errore è visibile in Studio.

Provare a chiudere il servizio Nord e, su Sud, premere **Aggiorna** dopo tre intervalli di presenza. Per simulare la perdita del computer deve cessare anche la pubblicazione degli annunci di Nord. Arrestare intenzionalmente il solo gruppo dal pannello lascia il servizio in ascolto e revoca gli annunci di disponibilità al recupero.

| Politica su Sud | Comportamento |
| --- | --- |
| MANUAL | Il pulsante Recupera diventa disponibile quando mancano gli annunci e le autorizzazioni e le risorse sono sufficienti. |
| AUTOMATIC | Il servizio avvia il profilo idoneo in ordine di priorità decrescente. |
| CONDITIONAL | Prima di avviare la Machine verifica anche i limiti impostati in Studio. |

In ogni modalità valgono i limiti locali `limits` del servizio. I campi sono `max` per il totale delle Machine gestite, `cores` per i core disponibili al processo, `cpu` per l'utilizzo massimo in percentuale, `freeMB` e `diskMB` per RAM e disco liberi in MiB. Sono controlli all'avvio. Il servizio non riserva le risorse al sistema operativo. Le impostazioni di Studio aggiungono vincoli e non possono allentare quelli locali. L'arresto manuale di una replica sospende ulteriori tentativi automatici fino al successivo recupero manuale.

La scadenza degli annunci è distinta da quella del patrimonio. Dopo tre intervalli di `heartbeat` senza nuovi annunci firmati il servizio può avviare il recupero. L'ultima delega nota rimane valida fino a `expiry` millisecondi, per default 24 ore. Durante una partizione una revoca può arrivare in ritardo. La Machine applica anche la propria `lease` prima di riattivare cellule già in esecuzione. Se due copie hanno lavorato, la [riconciliazione per Fitness](recovery.md) preserva i due Dream. Scegliere una destinazione primaria per ogni Machine quando si vogliono evitare più avvii durante una partizione.

## Installazione su host distinti

Copiare e adattare [Nord](../examples/fleet/nord.json), [Sud](../examples/fleet/sud.json) e il [catalogo di Studio](../examples/fleet/studio.json). Ogni percorso è locale al processo che legge il file. Verificare le impronte delle chiavi pubbliche attraverso un canale fidato prima di concedere diritti.

- Impostare `address` su un indirizzo dell'host e `url` sull'endpoint HTTPS raggiungibile. Configurare il certificato del servizio con `"tls":{"cert":"certs/host.pem","key":"certs/host.key"}`. Il servizio richiede TLS 1.3 fuori da 127.0.0.1. Nei client configurare la CA privata con `NODE_EXTRA_CA_CERTS` se necessario. Usare nomi validi per i certificati e orologi sincronizzati.
- Registrare gli URL HTTPS nei rispettivi `peers` e nel catalogo di Studio. Il server Studio invia il token del profilo scelto. Il browser riceve solo dati amministrativi. Chiunque abbia accesso all'istanza locale di Studio può usare i profili registrati. Installarla solo su un computer amministrativo fidato.
- Sostituire anche gli URL del nodo in A e nella replica. La blockchain remota usa mTLS come indicato nella [guida al recupero](recovery.md). Avviare il nodo su un host che resti raggiungibile se quello di origine si arresta.
- I profili di ripristino in `recover` sono autorizzazioni locali esplicite. Indicano il Monitor di origine, il file di configurazione della Machine e una priorità. Studio può cambiare permessi e politiche. Percorsi, chiavi e programmi eseguibili sono predisposti sull'host.

## Coordinamento e limiti

Le richieste di coordinamento sono firmate con Ed25519 e legate a destinatario, data e identificativo univoco. Le deleghe per recuperare una Machine e il permesso di ripristinare un intero gruppo sono distinti. Concedere il secondo soltanto ad amministratori che possono riportare tutte le Machine del gruppo a una versione precedente.

Nel salvataggio comune ogni Monitor ferma il proprio gruppo al successivo punto di salvataggio e conserva un file `.pin` accanto al manifest. Il coordinatore registra la generazione condivisa dopo tutte le conferme. I Monitor si sbloccano anche per timeout. Conservare file di stato, immagini fissate, manifest e archivi locali. La blockchain replica le immagini delle singole Machine. La perdita del disco che custodisce una generazione fissata impedisce il ripristino di quella generazione di gruppo.

Prima del ripristino il coordinatore verifica la disponibilità delle immagini. Poi registra su disco la decisione e riprova sui partecipanti mancanti. I gruppi si riavviano progressivamente. In caso di interruzione possono trovarsi temporaneamente su generazioni differenti. Le conferme del bridge e gli effetti esterni tra due salvataggi non hanno garanzia di esecuzione esattamente una volta. Per le prove su più processi vedere [fleet.test.mjs](../tests/fleet.test.mjs).

## Coordinatore pubblico facoltativo

[La directory di presenza](../public-monitor/README.md) può essere ospitata indipendentemente da Cell Machine, servizi di gestione e blockchain. Serve a condividere annunci firmati tra Monitor, anche quando mancano collegamenti diretti. Per il salvataggio e il ripristino coordinati occorre il collegamento diretto autorizzato tra i servizi.
