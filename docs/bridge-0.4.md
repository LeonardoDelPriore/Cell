# Bridge CEL/3 tra Cell Machine C e Node.js

[Cell 0.4.0-beta.3](release-0.4.md) · [Sintassi](../docs!syntax.md)

Il Bridge collega una FIFO di uscita a un programma già caricato. Il ricevente conserva il proprio Dream fra le richieste. Ogni richiesta può produrre zero, uno o più stimoli di risposta. Il Kernel legge `INPUT` e scrive `OUTPUT` come in locale. Indirizzi, porte e ritrasmissioni sono responsabilità della Machine.

Questo è il profilo sperimentale di Cell 0.4. CEL/3 usa una porta dedicata, distinta dal server HTTP di Studio e da CEL/1 e CEL/2 per le repliche Node.js. Un listener `worker` espone la capacità `replica/1` per installare una cellula ed eseguirne i Kernel. Il debug remoto completo resta sul protocollo Node.js.

## Repliche distribuite

Dalla radice del progetto avvia in un terminale uno dei due worker equivalenti. Utilizza solo codice fidato. Chi può raggiungere la porta del worker può installarvi Kernel Cell.

```sh
cell04 worker 5194 M2
```

```sh
node src/cellc/native-bridge.mjs worker 5194 M2
```

Nel secondo terminale compila ed esegui le prove. Su Windows sostituisci `cell04` con il percorso dell'eseguibile.

```sh
cell04 compile examples/clone-dream.cell dream.cellg .
cell04 distributed dream.cellg M1 M2 5194
cell04 compile examples/clone-input.cell input.cellg .
cell04 distributed input.cellg M1 M2 5194
cell04 compile examples/bridge.cell bridge.cellg .
cell04 distributed bridge.cellg M1 M2 5194 --keyboard +abc
cell04 compile examples/cicli-remoti.cell cicli.cellg .
cell04 distributed cicli.cellg M1 M2 5194
cell04 compile examples/kernel-remoti.cell kernel.cellg .
cell04 distributed kernel.cellg M1 M2 5194
```

| Prova | Risultato atteso |
| --- | --- |
| clone-dream | M2 e 77. La modifica del Dream successiva a CLONE lascia invariata la destinazione. |
| clone-input | M2. La madre copia SIGNAL nel Dream dopo aver consumato il blocco con CLONE INPUT. |
| bridge | Il primo tasto crea la figlia. Quattro risposte complessive distribuite fra M1 e M2. |
| cicli-remoti | La figlia conta da 1 a 4 senza altri ingressi. |
| kernel-remoti | Il primo Kernel emette 10 e sblocca il secondo tramite il Dream. Seguono 1, 2 e 3. |

Per aggiungere destinazioni ripeti le coppie nome e porta prima degli eventi. Il client Node.js usa `await bridge.connectNative("M2",{port:5194})` e passa `bridge.session()` alla Machine di origine. Il test `node scripts/check-distributed.mjs percorso/cell04` avvia processi su porte locali libere e prova entrambe le direzioni, comprese le coppie omogenee.

Ogni replica ha una sessione CEL/3 dedicata. La richiesta zero verifica nome, versione e capacità. Il primo campo della richiesta seleziona installazione (1), consegna su chiave tipizzata (2), raccolta delle uscite (3) o rilascio (4). La risposta contiene lo stato di attività e fino a 64 coppie chiave/valore. La ritrasmissione dello stesso progressivo recupera la risposta già calcolata. La Machine di destinazione esegue i Kernel autonomamente fra due richieste. I device rimangono nel programma di origine.

Il worker ascolta su loopback. Fra computer usare i gateway mTLS descritti sotto. Il profilo sperimentale ammette 64 sessioni, con scadenza dopo cinque minuti senza richieste. Il comando `distributed` termina a riposo e rilascia le repliche. Il protocollo copre singole cellule del profilo comune senza endpoint hardware. La sessione vive in RAM e richiede un nuovo avvio dopo la perdita del processo.

## Prova locale

Compila la [CLI nativa](../native/README.md) e avvia i comandi dalla radice del progetto. Negli esempi `cell04` indica l'eseguibile compilato. Su Windows si può usare ad esempio `.\build\native\Debug\cell04.exe`. Ogni listener resta attivo fino a Ctrl+C. Usare programmi e interlocutori fidati.

### Node.js invia, C calcola

Nel primo terminale avvia [la somma progressiva](../native/examples/bridge-somma.cell).

```sh
cell04 compile native/examples/bridge-somma.cell somma.cellg .
cell04 serve somma.cellg 5193 C1
```

Nel secondo terminale esegui il [client Node.js](../scripts/bridge-client.mjs).

```sh
node scripts/bridge-client.mjs C1 5193
```

Il client verifica l'identità della Machine e invia 10, 12 e 20. Alla prima esecuzione le risposte sono **10, 22 e 42**. Ripetendo il comando senza riavviare C si ottengono 52, 64 e 84.

### C invia, Node.js calcola e C visualizza

Avvia una nuova Machine nel primo terminale.

```sh
node src/cellc/native-bridge.mjs serve native/examples/bridge-somma.cell 5194 Somma
```

Nel secondo terminale compila [la sorgente](../native/examples/bridge-sorgente.cell). Il programma invia i dati dalla porta 1 della cellula 1. Il Bridge scrive le risposte su INPUT della cellula 2, che le passa a VIDEO-TEXT.

```sh
cell04 compile native/examples/bridge-sorgente.cell sorgente.cellg .
cell04 forward sorgente.cellg 5194 1 1 2
```

### Rete annidata in transito

Il [canale Node.js](../native/examples/bridge-canale.cell) controlla il dominio CELL_CODE e inoltra lo stimolo. Nel primo terminale avvia il canale.

```sh
node src/cellc/native-bridge.mjs serve native/examples/bridge-canale.cell 5195 Canale
```

Nel secondo terminale [la Machine C](../native/examples/bridge-rete.cell) esporta Sistema con `[]=>`, riceve il pacchetto sulla cellula 4 e ricostruisce la rete con `=>+[]`. La copia esegue 40 + 2 e stampa **42**.

```sh
cell04 compile native/examples/bridge-rete.cell rete.cellg .
cell04 forward rete.cellg 5195 3 1 4
```

### Eseguire il Genome sulla destinazione

Il [mittente](../native/examples/bridge-invia.cell) prepara `[Sistema]`, che contiene `[Modulo]` con due cellule. La prima legge 71 dal Dream, la seconda aggiunge 2. Il [ricevente](../native/examples/bridge-ricevi.cell) contiene solo l'ingresso, il punto di innesto e l'uscita. Con `=>+[]` ricostruisce il Genome ricevuto e stimola la nuova rete. La risposta attesa è **73** in entrambi i versi. Per ripetere una prova da zero riavviare il ricevente, perché l'innesto modifica la rete.

**Da C a Node.js**. Avviare il ricevente nel primo terminale.

```sh
node src/cellc/native-bridge.mjs serve native/examples/bridge-ricevi.cell 5197 Ingresso Risultato
```

Nel secondo terminale compilare e spedire la FIFO 1 della cellula 3, `Invio`.

```sh
cell04 compile native/examples/bridge-invia.cell invia.cellg .
cell04 forward invia.cellg 5197 3 1
```

**Da Node.js a C**. Avviare la Machine nativa indicando le cellule locali di ingresso e uscita.

```sh
cell04 compile native/examples/bridge-ricevi.cell ricevi.cellg .
cell04 serve ricevi.cellg 5198 Dest 1 2
```

Nel secondo terminale salvare il pacchetto con il Dream collettivo e inviarlo in un processo distinto.

```sh
node scripts/send-genome.mjs pack sistema.bin native/examples/bridge-invia.cell Sistema
node scripts/send-genome.mjs send sistema.bin Dest 5198
```

Il [client](../scripts/send-genome.mjs) in modalità `send` legge soltanto il file binario. Il pacchetto è un singolo valore CELL/1 senza intestazione di file. Un programma completo `.cellg` include anche l'organizzazione iniziale della Machine e si avvia con `cell04 run`. Per preservare un Genome ricevuto basta inoltrare lo stimolo senza interpretarlo.

**Ambito**. Il profilo condiviso copre le istruzioni convertibili da entrambi i motori, le chiavi con dominio, i Dream, i membri condivisi e gli ordinatori ricostruibili. Le cellule con area Device usano il [driver della destinazione](device-0.4.md). Connessioni dinamiche ADDRESS e primitive esclusive di un motore richiedono ancora adattamenti. Il convertitore Node.js segnala le istruzioni fuori profilo. Le FIFO attive, i registri e il punto di esecuzione restano locali. Questo esempio autorizza esplicitamente l'esecuzione di codice ricevuto. Usarlo solo con mittenti fidati e limitarne l'accesso anche su loopback.

## Configurazione

- `cell04 serve FILE.cellg PORT NAME [IN_CELL OUT_CELL IN_PORT OUT_PORT]` espone i connettori specificati. I quattro selettori numerici valgono 1 se omessi. Una porta TCP pari a 0 chiede al sistema operativo una porta disponibile.
- `cell04 forward FILE.cellg PORT [OUT_CELL OUT_PORT REPLY_CELL]` esegue il programma, svuota in ordine la FIFO pubblicata e consegna le risposte su INPUT[1] della cellula indicata. Se REPLY_CELL è omessa, stampa le risposte scalari. Usare una FIFO libera da Entanglement locali per l'uscita verso la rete.
- `node src/cellc/native-bridge.mjs serve FILE.cell PORT IN [OUT NAME]` compila il sorgente nel bootstrap. IN identifica la cellula o la trama da stimolare. OUT identifica la cellula con OUTPUT[1] aperta. Per una singola cellula si può omettere OUT. Il nome predefinito è Node.
- In JavaScript, `await bridge.connectNative(id,{host,port})` verifica il nome dichiarato e restituisce versione e trasporto. `await bridge.exchange(id,stimulus)` restituisce la lista delle risposte. `await bridge.close()` chiude il client.

### Installare un Kernel su un'altra Machine

Il [ricevente RNA](../native/examples/bridge-rna.cell) legge INPUT, controlla il dominio e installa il codice alla chiave 2. Il [mittente](../native/examples/bridge-kernel.cell) usa KERNELID per distinguere l'esportazione dall'esecuzione del codice ricevuto. Il controllo del dominio verifica il tipo del dato, senza autenticare l'autore. Usare l'esempio solo in un ambiente fidato.

Nel primo terminale avviare Node.js.

```sh
node src/cellc/native-bridge.mjs serve native/examples/bridge-rna.cell 5199 Ricevente
```

Nel secondo terminale inviare il Kernel da C. Il risultato atteso è **87**.

```sh
cell04 compile native/examples/bridge-kernel.cell kernel.cellg .
cell04 forward kernel.cellg 5199 1 1
```

## Collegamento fra computer

L'eseguibile C ascolta e si collega solo su 127.0.0.1. Il traffico TCP locale è in chiaro e accessibile agli altri processi locali. Per una rete esterna i gateway Node.js riusano [il trasporto TLS del progetto](../src/cellc/transport.mjs). Configurare su ciascun computer `CELL_BRIDGE_CA`, `CELL_BRIDGE_CERT` e `CELL_BRIDGE_KEY` con i percorsi della CA fidata, del certificato locale e della chiave privata. Il certificato del server deve corrispondere al nome o all'IP usato dal client. Tenere le chiavi fuori dal repository.

Sul computer della Machine ricevente già attiva su 5193, pubblicare su un indirizzo autorizzato della sua interfaccia. Sostituire gli indirizzi di esempio.

```sh
node src/cellc/native-bridge.mjs publish 192.0.2.10 6193 5193
```

Il client Node.js può usare direttamente `node scripts/bridge-client.mjs C1 6193 192.0.2.10`. Per un mittente C avviare sul computer mittente il tunnel locale e usare la porta 5196 con `forward`.

```sh
node src/cellc/native-bridge.mjs tunnel 5196 192.0.2.10 6193
```

Il segmento tra gateway richiede TLS 1.3 con verifica reciproca dei certificati. I gateway inoltrano i byte della richiesta e della risposta. Limitare l'accesso agli interlocutori autorizzati. Il nome della Machine è un controllo applicativo e non sostituisce la verifica dei certificati.

## Formato e limiti della versione di sviluppo

Ogni connessione porta una richiesta e una risposta. L'intestazione di 32 byte contiene quattro byte `43 45 4c 03`, la lunghezza del corpo su 4 byte, 16 byte casuali di sessione e un progressivo su 8 byte. Gli interi dell'intestazione sono in ordine di rete. Il corpo è un [elemento CELL/1](genome-0.4.md) senza intestazione di file, lungo al massimo 16 MiB. La risposta ripete sessione e progressivo e contiene una MAP con chiavi 1..n. Il progressivo 0 interroga nome e versione. Il primo stimolo usa 1.

I numeri mantengono il dominio e la precisione della rappresentazione CELL/1. Il profilo usa 39 per il testo UTF-8 del trasporto e 43 e 44 per le liste e i record di dati importati da JSON. Entrambi i motori emettono il codice portabile come Dictionary CODE. Un vecchio payload scalare di dominio 6 viene rifiutato. Il vecchio dominio 40 può transitare come dato opaco, senza essere interpretato come codice. I valori nativi che il bootstrap non sa interpretare possono essere inoltrati in forma opaca. Per accedere a rami da entrambi i Kernel preferire chiavi numeriche condivise. Le etichette simboliche risolte dal compilatore C hanno indici locali.

Il mittente attende la risposta prima di inviare la voce seguente. Dopo una disconnessione tenta fino a tre invii totali con lo stesso identificativo e gli stessi byte. Il ricevente ricorda l'ultima richiesta e la risposta di ciascuna sessione. Una ripetizione identica riceve la stessa risposta senza una seconda esecuzione. Un salto di progressivo o un riuso con dati diversi chiude la connessione. Il limite è 64 sessioni e 64 MiB per le copie di ritrasmissione. Le sessioni inattive scadono dopo cinque minuti.

Il meccanismo è in memoria. Dopo il riavvio di un processo o la scadenza della sessione non è garantita la deduplicazione. Un errore dopo l'ultimo tentativo lascia incerto l'esito remoto. Il comando forward termina senza salvare la FIFO su disco. Questo profilo è pensato per programmi reattivi che terminano un'attivazione in tempi brevi. Il server C ammette fino a 10.000 turni per richiesta. Il timeout di lettura è di 5 secondi.

## Voto della Fitness

Il protocollo delle repliche usa tre azioni aggiuntive nella Dictionary CEL/3. La chiave 1 contiene la fase, la 2 il progressivo della proposta nella sessione e la 3 la posizione della prima WAIT a partire da 1. La risposta contiene il voto numerico (1 o 0) e il progressivo ricevuto. La sequenza CEL/3 di trasporto rimane indipendente e riconosce le ritrasmissioni dello stesso pacchetto.

| Azione | Operazione |
| --- | --- |
| 5 | Prepara la fusione delle WAIT nella replica inattiva |
| 6 | Installa il Kernel preparato per la proposta indicata |
| 7 | Scarta la preparazione senza modificare il Kernel corrente |

Usare peer aggiornati su entrambi i lati. Il voto è idempotente per sessione e transazione. Il coordinatore ritrasmette la stessa decisione se perde la risposta. Con il [registro di recupero](../docs!syntax.md#recupero-del-commit-distribuito) attivo, prima del primo COMMIT salva lo stato e i progressivi CEL/3. Prima della risposta positiva a PREPARE o COMMIT il worker salva la propria copia e la risposta. Al riavvio il token e il progressivo permettono di ritrovare la sessione sullo stesso endpoint. Il worker elimina la copia temporanea alla ripresa delle normali richieste o al rilascio. Le repliche estranee alla votazione richiedono la loro sessione ordinaria se non sono comprese nel checkpoint dei worker interni. Questa opzione non estende la persistenza a `forward` o ai collegamenti Studio CEL/1 e CEL/2. Vedere [Fitness coordinata](../docs!syntax.md#fitness-coordinata-tra-machine) per requisiti, limiti ed esempio.

## Verifica riproducibile

```sh
node --test tests/native-bridge.test.mjs
node scripts/check-bridge.mjs build/native/cell04
node scripts/check-fitness-recovery.mjs build/native/cell04
```

Per gli ultimi due comandi indicare il percorso dell'eseguibile locale. La prova di recupero arresta e riavvia entrambi i processi prima e dopo la consegna di COMMIT e controlla che i nove valori siano prodotti una sola volta. Il test del Bridge usa OpenSSL per certificati temporanei. Copre le due direzioni, il calcolo sulla destinazione, il ritorno di reti annidate, una risposta persa, un'intestazione frammentata e la verifica dei certificati su loopback.
