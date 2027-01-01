# Persistenza e recupero delle Cell Machine

[Cell 0.4.0-beta.3](../CHANGELOG.md) · [Programming guide](../docs/guida.md) · Optional service documentation. Multi-host HTTPS validation is pending.

La Machine esegue il programma e salva il suo stato. Il Monitor può riavviare un gruppo di processi. Un nodo blockchain può custodire e replicare le immagini anche su un computer privo di Cell Machine in esecuzione. Le tre funzioni si configurano separatamente. Cell Studio può essere chiuso.

Eseguire i comandi dalla radice del progetto con Node.js 20.10 o successivo. I percorsi nella configurazione sono relativi alla directory di lavoro. Usare una directory privata e un percorso di stato diverso per ciascun processo.

## 1. Machine autonoma

```sh
node src/cellc/cli.mjs serve examples/recovery/a.json
```

[Contatore](../examples/recovery/contatore.cell) incrementa il Dream ogni 250 ms. La [configurazione A](../examples/recovery/a.json) salva una prima immagine all'avvio e poi ogni secondo. Interrompere il processo e ripetere il comando. Se esiste già un'immagine, la Machine usa il codice salvato, anche quando il file sorgente è cambiato. Per ispezionare il contatore locale usare un secondo terminale.

```sh
node --input-type=module -e "import {readState} from './src/cellc/checkpoint.mjs'; console.log(readState('build/recovery/a.bin').cells[0].dream)"
```

Con `state` che termina in `.json` il file è leggibile, altrimenti è compresso. Entrambi contengono dati privati e codice eseguibile. Ogni scrittura completa passa per un file temporaneo. Alla ripartenza si legge l'ultima immagine conclusa. Il lavoro successivo può andare perso. Gli effetti già inviati a dispositivi o sistemi esterni possono ripetersi. I file locali ordinari richiedono un supporto protetto.

Per un processo che ospita repliche, usare una configurazione come questa con le credenziali mTLS del bridge.

```json
{"id":"M2","peer":{"port":5190,"address":"127.0.0.1"},"state":"build/recovery/m2.bin","interval":5000}
```

In alternativa `peer.mjs` accetta `CELL_PEER_STATE` e `CELL_CHECKPOINT_MS`. Conservare identità, credenziali e sessione del mittente. Il peer sospende brevemente le consegne per acquisire repliche, code del bridge e progressivi. Il protocollo di conferma resta in memoria fra due salvataggi. Una conferma successiva all'immagine può lasciare i due estremi disallineati dopo un guasto. Il recupero non garantisce una singola consegna per eventi esterni a quell'immagine.

## 2. Monitor facoltativo

Prima di questa prova fermare le istanze autonome A e B che usano gli stessi file.

```sh
node src/cellc/monitor.mjs examples/recovery/group.json
```

Il [gruppo](../examples/recovery/group.json) contiene due file di configurazione. Il Monitor avvia processi Node distinti sullo stesso host e stampa i PID. A ogni intervallo chiede a ciascuno di fermarsi e scrivere una generazione provvisoria. Pubblica il manifest solo dopo tutte le conferme. Le Machine riprendono e possono pubblicare i blocchi preparati. Per provare il recupero interrompere solo uno dei due processi figli. Il Monitor riavvia l'intero gruppo dall'ultima generazione completa, mantenendo gli ID. Un timeout di preparazione, 60 secondi per default, provoca lo stesso recupero.

Il manifest e i file `.stage` che indica costituiscono un insieme. Conservarli insieme. Usare un manifest distinto per ciascun gruppo. Il Monitor governa solo i processi che avvia. Il coordinamento avviene via IPC locale. I nodi blockchain possono stare su altri host. Ogni Machine effettua il proprio caricamento verso i nodi in modo asincrono. Una copia remota di un singolo membro non certifica che l'intero gruppo sia già disponibile su quel nodo.

## 3. Blockchain facoltativa

Creare una volta la chiave del dominio di fiducia e custodirne una copia fuori dalla Machine. La perdita del file privato rende impossibile decifrare le immagini. Ai nodi distribuire solo il file pubblico `.pub`.

```sh
node src/cellc/blockchain.mjs keygen build/recovery.key
```

Avviare il primo nodo e, se si vuole la replica, il secondo in un altro terminale. Il secondo contatta il primo anche in assenza delle Machine.

```sh
node src/cellc/blockchain.mjs build/node1 build/recovery.key.pub 5290
node src/cellc/blockchain.mjs build/node2 build/recovery.key.pub 5291 127.0.0.1 http://127.0.0.1:5290
```

Avviare [C](../examples/recovery/chain.json) e lasciare passare alcuni intervalli. Per il caso singolo lasciare un solo URL nella lista `chain.nodes`. Con una lista vuota si usa unicamente l'archivio locale firmato. Senza la sezione `chain` la Machine esegue solo la persistenza locale ordinaria.

```sh
node src/cellc/cli.mjs serve examples/recovery/chain.json
```

Per simulare la perdita del disco, arrestare C e usare [la configurazione di recupero](../examples/recovery/restore.json). Mantiene l'ID logico C e usa una nuova directory, la chiave privata e il secondo nodo. Il sorgente è assente, quindi il processo può partire solo da un'immagine recuperata.

```sh
node src/cellc/cli.mjs serve examples/recovery/restore.json
```

Un nodo ascolta in HTTP solo su `127.0.0.1`. Per altre interfacce usare HTTPS, con `CELL_BRIDGE_CA`, `CELL_BRIDGE_CERT`, `CELL_BRIDGE_KEY` e certificati validi per gli indirizzi usati. L'accesso HTTP locale permette di leggere i blocchi cifrati. Pubblicare un blocco richiede una firma valida.

### Come si sceglie la copia attiva

Lo stesso ID logico identifica la Machine da ricostruire. Ogni installazione che recupera su un disco nuovo ottiene una propria identità di scrittura. Il confronto usa la firma di origine e l'indirizzo salvato della replica, così i cloni creati volontariamente in parallelo conservano posizioni distinte. Le Machine scoprono le altre copie tramite la storia condivisa. La validità di un segnale di attività è `lease` millisecondi, per default quattro intervalli. Usare orologi sincronizzati e un intervallo adeguato alla latenza.

1. Una copia che trova la propria cellula attiva altrove rimane in standby e sincronizza codice, Dream, Fitness ed esecuzione. Le FIFO restano associate alla rispettiva sessione.
2. Se entrambe hanno lavorato dopo l'antenato comune restano due rami. La Machine confronta per cellula accuratezza del Dream, tempo medio e numero di stimoli in coda. Il punteggio iniziale è `(1 + accuratezza) / ((1 + tempo medio in ms) × (1 + stimoli in coda))`. Vince il più alto. A parità decide l'ordine degli identificativi di scrittura. Il ramo in standby conserva il proprio Dream.
3. Scaduta l'attività remota, la copia disponibile può riprendere. Durante una partizione possono quindi esistere più copie attive. Il confronto riparte al ricongiungimento. Standby è una scelta della Machine, invisibile alla sintassi Cell.

### Formato e limiti

Il blocco contiene lo stato completo oppure un delta binario compresso rispetto al genitore. Ogni 16 blocchi si crea una nuova base completa. La catena conserva i rami. Gli archivi verificano impronte SHA-256, firme Ed25519 e continuità dei genitori. Il payload è cifrato con AES-256-GCM. Un nodo usa solo la chiave pubblica. Il formato accetta blocchi serializzati fino a 128 MiB. L'archivio cresce nel tempo e non esegue potature automatiche.

La replica è asincrona. Se un nodo è irraggiungibile, i blocchi restano nella directory locale `.blocks` e la Machine ritenta ai salvataggi successivi. Su un host nuovo è disponibile l'ultima immagine effettivamente replicata. Il sistema è una blockchain privata a rami firmati. Sono fuori dal modello attuale consenso a quorum, difesa dalla cancellazione di tutte le copie e protezione contro un amministratore che possiede la chiave privata. Con un solo nodo la perdita di quel disco può comportare la perdita della storia. Conservare separatamente chiavi e configurazioni operative.

Le prove automatiche sono in [recovery.test.mjs](../tests/recovery.test.mjs), [checkpoint.test.mjs](../tests/checkpoint.test.mjs) e [reconnect.test.mjs](../tests/reconnect.test.mjs).


## Monitor su host differenti

Per coordinare più gruppi, configurare le deleghe e avviare le repliche da Studio seguire la [guida ai Monitor distribuiti](monitor.md).
