# Sintassi di Cell

**Versione 0.4.0-rc.1** · [Manuale delle primitive](docs/kernel.md) · [Guida per programmatori e AI](docs/guida.md) · [Note di versione](CHANGELOG.md)

Questa è la sintassi corrente del linguaggio. Si aggiorna qui, nello stesso punto, quando il linguaggio cresce. Le fotografie in `docs/Documentazione originale/` restano l'archivio. Non si rileggono per ricostruire questa sintassi.

Ciò che non è scritto qui non è ancora sintassi.

Le Machine C e Node.js dichiarano `0.4.0-rc.1` con `VERSION`. CELL/1 identifica il formato binario e CEL/3 il protocollo di rete. Una stessa versione non implica la disponibilità degli stessi driver. Consultare i [limiti della beta](docs/release-0.4.md#migration-and-limits).

## Profilo nativo 0.4.0-rc.1

La [specifica CELL/1](docs/genome-0.4.md) definisce la rappresentazione comune di Genome, dati, codice RNA e checkpoint. La [guida C17](native/README.md) elenca le forme eseguibili oggi. Le regole seguenti riguardano il profilo 0.4.

### Sorgente, Genome e Dictionary

Il file `.cell` descrive un progetto. Contiene etichette, definizioni, dipendenze, trame, ordinatori e collegamenti iniziali. La compilazione risolve i riferimenti e produce un programma che può includere molti Genome. Ogni cellula ha il proprio Genome. Una trama può avere un Dream e contenere riferimenti alla stessa cellula in più posizioni.

**La Dictionary è la rappresentazione comune dei dati e del codice.** Un nodo ha un dominio, un valore e uno stack facoltativo di anomalie. Un valore composto è una successione ordinata di coppie chiave e valore. Ciascuna chiave e ciascun valore è a sua volta un nodo. I dati elementari sono foglie. Il dominio fa parte dell'identità della chiave, le anomalie ne restano escluse. Aggiornare una chiave conserva posizione e anomalie della chiave. Cancellarla e reinserirla la mette in fondo.

Il Genome comprende i Kernel e il Dream iniziale programmato. Il Dream appreso durante l'esecuzione, le FIFO, la cache SIGNAL e lo stato dei Kernel descrivono l'esecuzione. Una Machine può trasferire insieme codice e stato conservandone la distinzione. Gli ordinatori appartengono al progetto e inizializzano gli Entanglement. L'istruzione di un Kernel che modifica un collegamento appartiene invece al codice della cellula.

#### Istruzioni come dati

La Dictionary dei Kernel usa le chiavi relative della cellula, anche sparse e tipizzate. All'interno di ogni Kernel, le istruzioni sono ordinate da 1. Ogni istruzione è una Dictionary di dominio REFERENCE, con una sola chiave di dominio PRIMITIVE. Il valore della chiave è la Dictionary MAP degli operandi, numerati da 1. Anche un'istruzione senza operandi possiede una MAP vuota. Due occorrenze della stessa primitiva restano separate perché occupano due posizioni nel Kernel.

```cell
IF INPUT == 1 : CLONE DREAM[2];
SLEEP;
```

La rappresentazione seguente mostra i nomi simbolici accanto agli identificativi binari. I numeri a sinistra delle frecce sono chiavi NUMBER.

```text
CODE
  1 → REFERENCE
      PRIMITIVE(8 IF) → MAP
        1 → REFERENCE
            PRIMITIVE(30 EQ) → MAP
              1 → REFERENCE
                  PRIMITIVE(51 INPUT) → MAP
                    1 → NUMBER(1)
              2 → NUMBER(1)
        2 → REFERENCE
            PRIMITIVE(12 CLONE) → MAP
              1 → REFERENCE
                  PRIMITIVE(50 DREAM) → MAP
                    1 → NUMBER(2)
  2 → REFERENCE
      PRIMITIVE(9 SLEEP) → MAP vuota
```

Leggere, copiare o modificare questo albero non consuma la FIFO. Solo l'esecuzione del confronto legge INPUT. Solo se il confronto è vero il Kernel legge DREAM[2]. Un letterale come `'M2'` occuperebbe il posto del riferimento con il suo blocco STREAM. Gli altri dati conservano il dominio che possiedono.

`OUTPUT = KERNEL[1]` invia la Dictionary del codice. `OUTPUT = CELL` invia il pacchetto della cellula. La ricezione conserva il dato. L'innesto richiede una decisione del Kernel ricevente, ad esempio `KERNEL[2] = SIGNAL;`. Il controllo della struttura precede la sostituzione. La Machine può mantenere una forma ottimizzata per l'esecuzione e ricostruirla dal codice trasferito. Commenti, formattazione e nomi originali restano nel progetto.

Il formato conserva una primitiva futura come chiave tipizzata. Per eseguirla servono le capacità della Machine di destinazione. La [specifica binaria](docs/genome-0.4.md#verifica-della-dictionary) distingue il controllo strutturale dalla disponibilità delle primitive.

- La chiave comprende il dominio e il contenuto. Le anomalie sono conservate con il dato ed escluse dal confronto di identità. Un dominio mutato riceve una nuova identità. I dati precedenti mantengono il proprio dominio.
- Tutte le dictionary conservano l'ordine d'inserimento, incluse quelle di codice. La riscrittura mantiene la posizione. Dopo `DELETE` il reinserimento avviene in fondo. Una primitiva è una chiave nel dominio delle primitive. I suoi operandi sono oggetti ordinati e possono contenere altre dictionary.
- `B = ({Kernel: SLEEP;})` dichiara una cellula. `[B] = ({Kernel: SLEEP;})` dichiara una trama con una cellula anonima. In [due trame che usano (B)](native/examples/condivisa.cell) il riferimento raggiunge una sola istanza, con Dream condiviso e ingressi distinti. Codice identico non implica origine comune.
- Il [trasporto ricorsivo](#contenuto-della-cellula) funziona nei profili C17 e Node.js. La rete viaggia come un unico stimolo `CELL_CODE`. Gli operatori `()=>` e `[]=>` scelgono quali Dream includere.
- Gli [ordinatori dinamici](#ordinatori-dinamici-nella-dichiarazione) e i sotto-ordinatori annidati sono disponibili anche nel profilo C17. Il programma conserva il piano iniziale. Il checkpoint conserva i membri correnti, l'ordine di ogni ramo, i connettori e le FIFO.
- Il Genome appartiene alla cellula. Comprende i Kernel e il Dream iniziale programmato. Gli ordinatori appartengono alla trama. I collegamenti effettivi cambiano durante l'esecuzione. Il codice che li programma resta genetico. Il Dream delle trame e dell'organismo è acquisito e non programmabile.
- Il clone parte da `BIRTH` con `AGE = 0`, identità relativa nuova e impronta di origine ereditata. Copia il Dream corrente, compresi i dati anomali. I nuovi connettori hanno FIFO e SIGNAL vuoti. Ripristinare un checkpoint conserva invece le code esistenti.
- Una primitiva binaria sconosciuta aggiunge un record ad `ANOMALY(KERNEL[1])` se si trova nel primo Kernel. La Machine prosegue dall'istruzione successiva, senza valutare gli operandi di quella sconosciuta. Il Dream attribuisce meno peso all'esperienza anomala. Gli allarmi di debug sono separati dalle FIFO.

### Dream, registri e stimoli strutturati nel profilo C

In [contatore.cell](examples/contatore.cell) la forma storica `SCRIVI DREAM;` restituisce in `SIGNAL` il valore corrente di `DREAM[0]` e incrementa la memoria. Con un operando numerico restituisce il valore indicato. L'invio avviene quando il Kernel scrive `OUTPUT`. Questa primitiva costituisce un caso interno di aggiornamento della cache. Il programma può solo leggere `SIGNAL`.

In [fattoriale.cell](examples/fattoriale.cell) la voce `3 = 6;` è già una risposta. La direttiva `peso 4 = opcode;` affida al Kernel il calcolo per il primo ingresso 4. Nel profilo C `ADD DREAM;` apre il campione, `READ INPUT n;` consuma lo stimolo e associa al registro privato il dato letto. Una risposta esatta disponibile evita il calcolo. In caso contrario la scrittura sulla prima uscita registra la risposta per quell'ingresso. Un campione anomalo viene escluso dal riuso. Le fasi `Clean`, `Clone` e `Mutation` sono conservate nel Genome. La politica di Fitness della Machine decide gli interventi.

```cell
ADD STREAM i;
ADD STREAM prodotto;
= prodotto, (1);
FOR [i], (1), n;
    * prodotto, i;
NEXT i;
OUTPUT = @prodotto;
```

Questa forma numerica di `FOR` visita l'intervallo inclusivo. Se il limite è inferiore all'inizio, il corpo è saltato. Con ingresso 0 il prodotto resta 1. I registri e la posizione del ciclo appartengono al Kernel. Per interrogare i nodi di una Dictionary si usa invece il libro creato da `FOR DREAM[...]`.

In [rna.cell](examples/rna.cell) il compilatore traduce il campo `code` del messaggio RNA in una Dictionary di dominio `CODE`. La FIFO contiene un solo messaggio. Il destinatario può verificarne tipo e versione, attendere con `WAIT STATE(KERNEL[2]) == SLEEP;` e installare il codice con `KERNEL[2] = DREAM[messaggio][code];`. L'arrivo del messaggio da solo non modifica alcun Kernel.

### JSON e memoria permanente

La libreria espone due cellule indipendenti. [JsonDecode](library/JsonDecode.cell) legge uno stimolo `STREAM`, scorre i caratteri e costruisce il valore nel Dream. [JsonEncode](library/JsonEncode.cell) riceve il valore e visita i rami con `FOR` e `FILTER` per emettere un solo `STREAM`. Si possono usare separatamente, anche fra cellule che comunicano attraverso un Bridge. Il codice in un campo JSON rimane un dato. La lettura non installa Kernel.

Il device di memoria permanente espone [StorageRead](devices/StorageRead.cell) e [StorageWrite](devices/StorageWrite.cell). La Machine collega le due estremità ai percorsi indicati nella CLI. Il device trasferisce testo UTF-8 senza interpretarne il contenuto. Ogni esecuzione del comando `storage` legge al massimo un file e crea al massimo un file nuovo. Il percorso `-` lascia scollegata la rispettiva estremità. I percorsi non provengono dal documento.

```cell
[StorageRead] = [JsonDecode]
[Edit]({Kernel:
  IF AVAILABLE(INPUT) == 0 : SLEEP;
  DREAM[doc] = INPUT;
  DREAM[field] = 'items';
  DREAM[doc][DREAM[field]][0] = 42;
  OUTPUT = DREAM[doc];
  SLEEP;
})
[JsonDecode] = [Edit]
[Edit] = [JsonEncode]
[JsonEncode] = [StorageWrite]
```

Con ingresso `{"items":[1,2]}` si ottiene `{"items":[42,2]}`. Il controllo iniziale distingue l'assenza di uno stimolo da uno stimolo che contiene `NULL`.

| JSON | Valore ricevuto in Cell |
| --- | --- |
| Oggetto | Dictionary del Dream con nomi di campo letti come blocchi di simboli |
| Array | Lista ordinata, prima posizione logica 0 |
| Stringa | `STREAM` di simboli Unicode, prima posizione 1 |
| Numero | `DECIMAL` con conversione dal blocco di simboli |
| Booleano | `BOOL` |
| `null` | `NULL` nella FIFO |

La conversione conserva i dati, inclusi i contenitori vuoti. Spaziatura, escape e notazione numerica possono cambiare. Se un campo si ripete, prevale l'ultimo valore. Il lettore accetta fino a 32 livelli di contenitori. Se un documento è incompleto o malformato, imposta `DREAM[error]` a 1 e termina il ciclo con `SLEEP` senza emettere la radice. In assenza di uno stimolo valido la CLI non crea il file. Per scrivere strutture costruite da un Kernel usare chiavi testuali e valori rappresentabili in JSON. Forme specifiche di Cell come codice eseguibile, anomalie e domini numerici arbitrari richiedono CELL/1 per un trasferimento fedele.

Il caricamento statico `JSON 'tzdata.json'` nella dichiarazione iniziale del Dream resta un'operazione del compilatore. La libreria gestisce i documenti ricevuti durante l'esecuzione.

Per provare [json-storage.cell](examples/json-storage.cell) con [il documento di esempio](examples/json-storage.json), dalla radice del progetto con `cell04` nel PATH eseguire

```sh
cell04 compile examples/json-storage.cell json-storage.cellg .
cell04 storage json-storage.cellg examples/json-storage.json output-c.json
node src/cellc/cli.mjs storage examples/json-storage.cell examples/json-storage.json output-node.json
```

Il comando è pensato per piccoli documenti. Le Machine elaborano il blocco in memoria. La CLI C assegna due milioni di turni alla conversione. Un testo lungo può raggiungere il limite di turni prima del limite di lettura di 16 MiB.

### Tempo assoluto e collegamenti trasportati

In [orologio.cell](examples/orologio.cell) `TIME` legge l'orologio fisico della Machine alla risoluzione di un millisecondo nel profilo C. Il valore contiene `ERA`, `YEAR` ed `ELAPSED`. La differenza fra due istanti usa le unità convenzionali di Cell. `DELAY` nella CLI continua a usare il tempo logico dello scheduler. La libreria [Time.cell](library/Time.cell) incorpora nel Dream il file indicato da `0 = JSON 'tzdata.json';` alla compilazione. Il file è relativo alla directory della libreria. La cellula CIVIL seleziona la regola del fuso con `FOR`, `FILTER` e `FOR LAST` e compone il testo con `CONCAT`. Il Genome compilato può funzionare anche senza il file JSON originale.

Un pacchetto di trama può contenere legami dinamici creati con `ADDRESS`. Al ripristino la Machine risolve gli identificatori locali dei membri e applica le chiavi tipizzate dei connettori. Un'uscita collegata a un membro esterno al pacchetto resta aperta. Per esempio, un legame da `OUTPUT[BYTE(7)]` a `INPUT[BYTE(8)]` continua a usare quei domini anche se cambiano gli ID delle cellule. Un innesto crea FIFO nuove. Il ripristino di un checkpoint conserva anche le code.

## Etichette, valori e indici

Un indice è un valore. Se un'etichetta è composta interamente da cifre, il suo valore è il numero stesso. Per esempio `101` vale centouno. Un'etichetta come `centouno`, `totale` o `1totale` richiede un valore definito dal programma. Il compilatore legge tutta l'etichetta, compresa la cifra iniziale di `1totale`. Maiuscole e minuscole sono distinte.

Gli indici logici delle trame sono interi non negativi a partire da 0. Il compilatore e la Machine li conservano in cifre decimali esatte anche oltre la precisione degli interi JavaScript. Un nome serve a rendere leggibile il programma.

Il Dream usa chiavi associative. Un indice numerico libero, il suo valore in un dominio esplicito e lo stesso valore in un altro dominio possono indicare posizioni diverse. Per esempio `DREAM[5]`, `DREAM[BYTE(5)]`, `DREAM[INT(5)]` e `DREAM[RATIONAL(10,2)]` identificano quattro posizioni. Le anomalie sono escluse dalla chiave. Una lettura di una posizione assente restituisce `NULL` e una scrittura crea soltanto la posizione richiesta. Sono ammesse anche chiavi come `DREAM[-1]`, `DREAM[3.5]`, `DREAM[NULL]` e `DREAM[COMPLEX(3,4)]`.

La destinazione viene risolta prima del valore da scrivere. Con gli stimoli 10, 25, 30 e 45 in coda, `DREAM[INPUT] = INPUT;` scrive 25 nella posizione 10. Subito dopo, `DREAM[INPUT] = SIGNAL;` scrive 30 nella posizione 30 e lascia 45 in coda. La forma breve `ADD DREAM[INPUT], 1;` risolve la chiave una volta sola.

| Scrittura | Effetto |
| --- | --- |
| `centouno = 101` | Definisce una costante numerica. Non crea cellule. |
| `centouno = (101)` | Dichiara una cellula locale. Quando viene stimolata, restituisce come valore iniziale 101. |
| `[centouno]` | Identifica una trama. Se la costante `centouno` vale 101, la trama ha indice 101. Altrimenti la dichiarazione della trama riceve un indice libero. |

Per esempio, qui `[101]` e `[centouno]` raggiungono la stessa trama. La cellula `(valore)` è definita nel programma.

```cell
centouno = 101
valore = (101)
[centouno](1..n) = (valore)
= [101]
```

Più etichette con lo stesso valore sono **alias della stessa trama**. La struttura si definisce una volta sola. Per collegarla, modificarla o stimolarla si può usare qualsiasi alias oppure l'indice numerico.

```cell
centouno = 101
fattoriale = 101
inizio = (7)
fine = (8)
[centouno](1..n) = (inizio)
[fattoriale](1..n) = >+ (fine)
[101] = >- (fine)
= [fattoriale]
```

Il primo collegamento crea la trama con la cellula `(inizio)`. L'inserimento tramite `[fattoriale]` aggiunge `(fine)` in coda. La rimozione tramite `[101]` la scollega. All'avvio resta collegata soltanto `(inizio)`, che emette 7. Le tre grafie condividono la struttura, gli Entanglement e il Dream della trama. Un alias da solo non crea una replica.

Il compilatore riserva gli indici espliciti e assegna alle altre trame nominate il primo intero libero partendo da 0. Una seconda definizione completa allo stesso indice è un errore. I nomi progressivi delle stringhe anonime continuano a partire da `[1]` e saltano gli indici occupati. L'indice della trama è distinto dalla posizione di una cellula nella trama. L'ordinatore `1..n` parte dal primo posto. Anche gli ordinatori possono usare costanti numeriche.

In questo esempio le costanti si risolvono durante la compilazione. Il registro locale `1totale` riceve il valore di `centouno` durante l'esecuzione.

```cell
centouno = 101
[1Calcolo]({Kernel:
  ADD STREAM 1totale;
  = 1totale, centouno;
  DREAM[1totale] = DREAM[centouno] + INPUT;
  OUTPUT = DREAM[101];
})
[2Trama](1..n) = (Natural), [1Calcolo]
[1Calcolo] = [VIDEO-TEXT]
```

Con gli stimoli `5, 5, 5` si ottengono `5, 10, 15`. Il registro vale per il ciclo corrente del Kernel. La memoria nel Dream appartiene alla cellula e resta disponibile tra uno stimolo e il successivo. La lettura di un posto assente restituisce `NULL`. Nella somma intera il posto inizialmente vuoto parte da zero.

In `DREAM[totale]` si usa il valore corrente di `totale`. Gli apici non fanno parte dell'indirizzo. La scrittura `('Hello')` continua a definire un tessuto di simboli. Se un'etichetta usata come indice non ha un registro inizializzato, l'esecuzione segnala l'errore.

La stessa risoluzione si applica agli indici di `INPUT`, `OUTPUT`, `SIGNAL` e ai connettori dentro `ADDRESS` e `AVAILABLE`. La numerazione automatica parte da 1. È possibile indicare esplicitamente la chiave 0. I nomi misti sono ammessi anche per cellule e trame. Gli ordinatori strutturali come `1..n` vengono risolti alla creazione della trama, prima dell'esecuzione dei Kernel.

## Cellula

La cellula è l'unità. I suoi Kernel sono ciclici e restano attivi anche in assenza di stimoli. La Cell Machine decide quando eseguirli. Più Kernel possono ascoltare contemporaneamente lo stesso ingresso. Il primo che legge lo stimolo lo consuma.

Una cellula è un thread e un tessuto è un gruppo di thread collegati. Gli stimoli possono percorrere più rami contemporaneamente. Il bootstrap apre insieme le cellule come attività asincrone di Node.js. Una pausa scritta nel codice resta nel codice. Non è una pausa dell'oggetto.

Una cellula è composta di aree. Un'area si scrive nello schema inline, sotto. Il Kernel è il livello delle istruzioni elementari, analogo all'assembly: legge e scrive valori, controlla il flusso e invia stimoli. Una cellula specializzata combina istruzioni elementari nel proprio Kernel oppure fa parte di un tessuto.

## Parentesi tonde

Il significato delle parentesi tonde dipende dalla posizione e dal contenuto.

- Dopo un'etichetta racchiudono l'ordinatore che inizializza gli Entanglement della trama.
- Un valore letterale tra parentesi tonde definisce una cellula costante, simbolo o un tessuto di simboli. `(+)` indica la funzione cellulare.
- Un nome tra parentesi tonde, come `(RasterizeText)`, indica una cellula. Le quadre identificano una trama o una definizione già disponibile.

### Identità della cellula e del Kernel

Il Kernel può leggere le tre proprietà seguenti come valori o usarle come chiavi del Dream. Ogni proprietà conserva il dominio della chiave. Gli indirizzi di rete e gli identificatori interni della Machine rimangono separati.

| Proprietà | Significato |
| --- | --- |
| `KERNELID` | Chiave relativa del Kernel in esecuzione nella cellula. Le chiavi automatiche partono da 1. Sostituire il codice via RNA conserva la chiave. |
| `CELLID` | Chiave della cellula nel programma. Una clonazione assegna al nuovo esemplare una chiave distinta. |
| `PARENTID` | Chiave della cellula di origine. Tutte le generazioni di cloni mantengono lo stesso valore anche su un'altra Machine. |

Nella cellula di origine `PARENTID` coincide con `CELLID`. Se una dichiarazione come `(Audio) =>+ [Audio]` sostituisce il modello con la trama omonima, la prima istanza rappresenta la radice. Il passaggio attraverso il bridge conserva le chiavi e i loro domini.

```cell
DREAM[KERNELID] = INPUT;
DREAM[KERNELID][3] = CELLID;
DREAM[KERNELID][4] = PARENTID;
```

In questo esempio lo stimolo atteso è una struttura. Il Kernel la salva nel proprio ramo prima che un altro Kernel possa aggiornare `SIGNAL`. Tutti i Kernel mantengono accesso all'intero Dream. Usare la chiave del Kernel rende separati i rami di lavoro, ma non riserva lo stimolo a più lettori. La prima lettura di `INPUT` lo estrae dalla FIFO.

### Strutture iniziali nel Dream

L'area `Dream` può inizializzare una posizione con un oggetto JSON, una sequenza JSON o il contenuto di un file JSON. Il compilatore incorpora il valore nel file `.CBK`. La Cell Machine lo apre come memoria locale prima del primo stimolo. Le operazioni di lettura, scrittura e navigazione sono le stesse delle strutture create nel Kernel.

```cell
[Parametri](
  {Dream:
    0 = {"limite":10};
    1 = JSON [3,5,8];
  }
  {Kernel:
    OUTPUT = DREAM[0][limite];
    OUTPUT = DREAM[1][0];
    SLEEP;
  }
)
```

La forma `0 = JSON 'dati.json';` usa il file accanto al sorgente che dichiara la cellula. In Cell Studio si può fornire il JSON tra le librerie locali. È ammesso un nome semplice senza percorso. Le modifiche al file entrano nel Dream alla ricompilazione. Il backup contiene i dati necessari anche per una Machine priva del file sorgente. In debug, per i file importati sopra 64 KiB, Cell Studio visualizza nome e dimensione del JSON per evitare di trasferire l'intero albero a ogni evento.

### Copie e sottoalberi del Dream

Ogni nodo contiene un valore oppure un ramo. Scrivere un valore su un ramo sostituisce tutti i discendenti. Scrivere sotto un valore crea il ramo necessario e sostituisce il valore precedente. I rami fratelli restano invariati.

```cell
DREAM[1][2][3] = 100;
DREAM[1][5] = 300;
DREAM[2] = DREAM[1];
DREAM[1][2] = 50;
OUTPUT = DREAM[2];
DREAM[2][2][3] = 700;
```

La prima modifica lascia `DREAM[2][2][3]` a 100. `OUTPUT` invia tutto il sottoalbero come un singolo stimolo congelato. L'ultima scrittura cambia la copia locale e lascia 100 nello stimolo già inviato. La Machine può condividere internamente parti immutate e copiare il percorso modificato a ogni scrittura.

Nella cellula ricevente `DREAM[10] = INPUT[1][2];` estrae tutto lo stimolo dal connettore 1 e salva soltanto il ramo 2. `SIGNAL[1][5]` vale ancora 300 fino alla prossima lettura di quel connettore. In presenza di più Kernel conviene salvare lo stimolo intero in una singola istruzione, come in [kernelid.cell](examples/kernelid.cell).

### Esistenza, cancellazione e dimensione

La lettura di una chiave assente e quella di una chiave contenente `NULL` restituiscono entrambe `NULL`. La primitiva `EXISTS` distingue i due casi senza creare una posizione nel Dream.

| Istruzione o espressione | Effetto |
| --- | --- |
| `EXISTS(DREAM[10])` | Restituisce un `BOOL`. Vale `TRUE` anche per una chiave contenente `NULL`. |
| `CLEAR DREAM[10];` | Equivale a `DREAM[10] = NULL;`. Crea la chiave se manca e sostituisce ogni valore o sottoalbero. Dominio e anomalie valgono `NULL`. |
| `DELETE DREAM[10];` | Elimina la chiave e tutti i discendenti. Su una chiave assente lascia il Dream invariato. Le altre chiavi conservano i propri indici. |
| `CLEAR ANOMALY(DREAM[10]);` | Rimuove lo stack delle anomalie conservando il contenuto. |
| `SIZE(DREAM[10])` | Restituisce il peso complessivo del dato in byte secondo la rappresentazione della Cell Machine. |

```cell
DREAM[10] = BYTE(100);
CLEAR DREAM[10];
OUTPUT = EXISTS(DREAM[10]);
DELETE DREAM[10];
OUTPUT = EXISTS(DREAM[10]);
```

Il primo stimolo è `TRUE`, il secondo è `FALSE`. Le stesse operazioni accettano `FOR VALUE` e i suoi campi. Dopo `DELETE FOR VALUE;` il libro corrente conserva chiave, posizione e conteggio. `EXISTS(FOR VALUE)` restituisce `FALSE` e `FOR VALUE` restituisce `NULL`. Il successivo `FOR` esclude la chiave eliminata. Vedi [chiavi.cell](examples/chiavi.cell).

**Misura in byte.** Il bootstrap usa la dimensione della serializzazione binaria V8 del dato, inclusi dominio, stack delle anomalie, chiavi interne e discendenti. Una posizione assente pesa 0. Un `NULL` presente occupa spazio. La misura esclude il contenitore esterno, la memoria del processo e il pacchetto di trasporto. Machine diverse possono restituire dimensioni diverse. `SIZE(FOR VALUE)` misura il contenuto corrente, `SIZE(FOR)` l'intera selezione materializzata e `FOR COUNT` conta gli elementi. `SIZE(INPUT)` estrae uno stimolo, mentre `SIZE(SIGNAL)` misura il valore già letto.

### Scambio e unione di rami

`SWAP DREAM[1], DREAM[2];` scambia atomicamente i contenuti, compresi dominio, anomalie e discendenti. La Machine pubblica le notifiche dopo avere aggiornato entrambe le posizioni. Con una sola chiave presente il contenuto si sposta, anche quando vale `NULL`. Con due chiavi assenti, due percorsi identici o un ramo e un suo discendente il bootstrap lascia il Dream invariato. Vedi [scambio.cell](examples/scambio.cell).

`MERGE destinazione, sorgente;` unisce ricorsivamente i rami. Il primo operando riceve le modifiche. I dati della sorgente rimangono disponibili. Entrambe le primitive accettano percorsi del Dream o riferimenti tramite `FOR VALUE`. Il dominio concorre all'identità della chiave a ogni livello.

| Destinazione | Sorgente | Risultato |
| --- | --- | --- |
| Chiave assente | Dato presente | Copia il dato con i suoi discendenti. |
| Valore presente, anche `NULL` | Valore | Conserva il valore della destinazione. |
| Ramo | Ramo | Confronta le chiavi dei figli ricorsivamente. |
| Ramo | Valore | Conserva il ramo della destinazione. |
| Valore | Ramo con figli | Crea il ramo necessario e registra il valore sostituito nello stack delle anomalie della destinazione. |

```cell
DREAM[1][10] = 500;
DREAM[2][10][2] = 200;
MERGE DREAM[1], DREAM[2];
OUTPUT = DREAM[1][10][2];
OUTPUT = ANOMALY(DREAM[1])[1][previous];
```

Le uscite sono 200 e 500. La voce più recente ha codice `MERGE_REPLACEMENT`, operazione `MERGE`, percorso relativo `[path]` e dato sostituito `[previous]` completo di dominio ed eventuali anomalie. Lo stack accompagna la struttura attraverso le FIFO e resta separato dalle chiavi visitate dal libro. Ripetere l'unione senza nuove sostituzioni conserva lo stack. Vedi [merge.cell](examples/merge.cell).

### Primo utilizzo di un nome

Il nome distingue maiuscole e minuscole. La ricerca di un file con nome minuscolo non cambia l'etichetta esportata. Ad esempio, `strumento.cell` può definire `[Strumento]`. Se definisce soltanto `[strumento]`, il riferimento `[Strumento]` resta privo della definizione richiesta e la compilazione fallisce.

1. Se il programma ha già dichiarato o caricato la definizione, la riusa. Gli alias di una trama raggiungono la stessa definizione.
2. Per un nome ancora sconosciuto, il compilatore cerca prima `symbol.cell` nello spazio locale. La CLI lo cerca accanto al sorgente che contiene il riferimento. In Studio si selezionano i file del progetto in **Librerie locali**. Aprendo un altro sorgente o esempio si azzera la selezione. La regola vale per cellule, trame, collegamenti e clonazioni.
3. In assenza del file locale, il compilatore cerca il nome in [system.cell](library/system.cell) e importa solo la definizione richiesta. Per personalizzare `(+)` basta quindi fornire un file locale `+.cell` che definisca `[+]`.
4. Se il nome manca anche in `system.cell`, la ricerca del file specifico prosegue in `devices/` e poi in `library/`. Si prova il nome previsto e poi la grafia minuscola del file. Il nome esportato nel codice Cell distingue maiuscole e minuscole.
5. Se nessuna libreria contiene il nome richiesto, si procede all'allocazione automatica. Un primo riferimento isolato come `(Nuova)` o `[Nuova]` crea una trama con una cellula priva di Kernel specializzato. La trama usa l'indice esplicito, se presente, oppure il primo libero da 0. In `[Linea](1..n) = (Nuova)` la trama è già specificata e il nuovo membro occupa il posto previsto dall'ordinatore.

Un'etichetta di cellula sconosciuta riceve un indice relativo al programma, distinto dall'indice della trama e dalla posizione nell'ordinatore. In un programma nuovo, `[R](1..n) = (Alpha),(Beta),(Alpha)` usa gli indici di etichetta `0, 1, 0` per tre posizioni distinte.

Una cellula creata per un nome privo di definizione ha un Dream vuoto e nessun Kernel. Un arrivo rimane nella FIFO di ingresso. La cellula non lo consuma e non produce un'uscita automatica. Per inoltrare uno stimolo si può definire un Kernel con `OUTPUT = INPUT; SLEEP;`. Anche `NULL` occupa un posto nella FIFO. Nella cache `SIGNAL`, la lettura di un canale mai consumato e quella successiva al consumo di `NULL` restituiscono entrambe `NULL`.

In `cell04 compile programma.cell programma.cellg [ROOT]`, `ROOT` è la cartella che contiene `library/` e `devices/`. La CLI installata su Windows e Linux usa la cartella dell'eseguibile quando trova `library/system.cell`. Una build senza librerie accanto all'eseguibile usa la cartella corrente. Se si specifica `ROOT`, quel percorso prevale in entrambi i casi. I moduli del progetto conservano la precedenza.

Le parentesi quadre delimitano una trama e le tonde un membro. Un riferimento isolato su una nuova riga non è l'ordinatore della riga precedente. Due costanti numeriche con lo stesso valore possono identificare la stessa trama. La dichiarazione ripetuta della stessa costante è un errore.

Gli indici espliciti delle trame sono riservati prima dell'assegnazione automatica. Un riferimento numerico a una trama già assegnata la riutilizza. Definire due trame allo stesso indice è invece un errore, anche se hanno etichette diverse.

```cell
Zero = 0
[Zero] = ('Z')
[Successiva] = ('A')
= [1]
```

Qui `[1]` stimola `[Successiva]`. Il programma contiene due trame.

### Avvio e canali delle trame indipendenti

In assenza di un ingresso esplicito, la Machine individua le sorgenti dopo aver collegato anche le trame annidate. Una sorgente comune a più passaggi diretti riceve un solo stimolo iniziale `NULL`. Una cellula già raggiunta attraverso una trama esterna non riceve un secondo avvio per il solo fatto che compare anche come sorgente interna.

```cell
[Origine]({Kernel: INPUT; OUTPUT = 1; OUTPUT[2] = 2; SLEEP;})
[Prima]({Kernel: OUTPUT = INPUT; SLEEP;})
[Seconda]({Kernel: OUTPUT = INPUT; SLEEP;})
[Origine] = [Prima]
[Origine] = [Seconda]
```

Il primo passaggio usa il canale 1 e il secondo il canale 2. `Prima` riceve 1, `Seconda` riceve 2. Se si omette la seconda scrittura, il primo canale non alimenta il secondo. Una diramazione dello stesso connettore definita da un ordinatore e le destinazioni dello stesso evento di un device di ingresso ricevono invece ciascuna una copia.

La [suite di conformità](scripts/check-conformance.mjs) esegue questi casi su entrambe le Machine. Dalla radice del progetto si usa `node scripts/check-conformance.mjs percorso/cell04`. Il confronto riguarda i valori osservabili, le posizioni condivise, gli estremi dei collegamenti, gli stati dei Kernel e le FIFO ordinate. Gli identificativi interni e gli orologi delle due Machine possono differire.

### Esecuzione degli esempi sui due motori

Il comando `node scripts/check-examples.mjs percorso/cell04` verifica i sorgenti di `examples/` e `native/examples/`. Un esempio privo di prova di esecuzione fa fallire la verifica. Per le esecuzioni finite si confrontano le sequenze di risultati attese. Per i cicli continui la prova confronta un numero prefissato di emissioni. Per i device indipendenti conta l'ordine su ciascun canale. Per i Bridge si verificano anche le risposte dopo il trasporto.

Un singolo Kernel reattivo collegato direttamente a un device di ingresso attende il primo evento. La creazione della cellula o di una sua replica locale non equivale alla consegna di un evento. Uno stimolo `NULL` accodato conta invece come un arrivo. In [repliche.cell](examples/repliche.cell) la sequenza `a+bcde` produce sei indirizzi. La madre gestisce i primi due tasti, incluso `+`. La replica parte con le FIFO vuote. I tasti successivi possono essere distribuiti tra i due indirizzi secondo il carico locale.

Per riprodurre lo stesso istante, `cell04 trace programma.cellg turni UTC_MS` fissa la sorgente di `TIME` ai millisecondi Unix indicati. In Node.js si può fornire `machine.now` a `runProgram`. La conversione in ora locale resta in Cell. Il parametro facoltativo di collaudo lascia invariati il dominio di `TIME` e l'avanzamento di `DELAY`. La prova di [orologio.cell](examples/orologio.cell) osserva il secondo prima e quello subito dopo entrambi i cambi d'ora italiani del 2026.

Per esempio, `(Audio)` e `[Audio]` trovano [Audio.cell](devices/Audio.cell). Il file dichiara la cellula del dispositivo e crea la trama standard. Anche `(Audio) =>+ [Audio2]` può essere il primo utilizzo. Una libreria che contiene errori, richiama sé stessa o non esporta il nome richiesto genera un errore di compilazione.

```text
(1)          cellula costante
('a')        cellula simbolo
(+)          cellula della funzione
[nome](n-1=n)    ordinatore dell'etichetta
```

`(1)` è solo la cellula il cui valore costante è uno. Il compilatore la costruisce. Stimolata, restituisce il valore 1, e quel valore può alimentare un'altra cellula. `('a')` è una cellula simbolo, dello stesso tipo. `('Hello')` è una stringa: è l'implicito dei legami in sequenza tra le cellule che contengono un solo carattere della parola. Il carattere ripetuto è la stessa cellula.

## Operatori

Gli operatori stanno nelle parentesi, insieme a `=`.

| Operatore | Sintassi |
| --- | --- |
| `=` | Invia uno stimolo. Dentro un'etichetta indica come inviare lo stimolo. Davanti a un programma, `= [brilla.cell]` crea le cellule se non esistono, poi i legami, e il programma vive. Se il sistema esiste già, `=` invia solo uno stimolo nullo, che attiva le cellule nella loro catena. |
| `..` | Sequenza inclusiva nel verso indicato dagli estremi. `1..4` visita 1, 2, 3, 4. `6..1` visita 6, 5, 4, 3, 2, 1. `n..1` parte dall'ultimo posto. `n-1..2` parte dal penultimo e termina sul secondo. La stessa regola vale dentro ogni ramo. |
| `.` | Primo elemento della trama da cui parte la catena. In `= .`, lo stimolo torna a quell'elemento. Se il primo elemento è una trama, lo stimolo entra in parallelo dai suoi connettori di ingresso aperti. |
| `n` | Parallelismo puro. Le cellule suonano insieme. |
| `-1` | Un posto contato dalla fine. `n-1` è il posto prima dell'ultimo, come in `n-1=n` e in `1..n-1=n`. `n-4` è quattro posti prima dell'ultimo. |
| `,` | Nomina un posto. Non invia e non riempie i posti in mezzo. Una lista separata da virgole invia in parallelo. |

`=(1)` invia uno stimolo nullo alla cellula costante, che restituisce uno stimolo di valore 1. `=fattoriale` invia lo stimolo alla cellula di quel nome: è l'avvio del progetto, non una procedura dentro la cellula. La scrittura `=1` è un indice relativo ed è ancora indefinita.

`= [brilla.cell]` invia lo stimolo al programma. La prima volta, se le cellule non esistono, bisogna crearle. Una volta che ci sono, si creano i legami con gli ordinatori. Dopodiché partono tutte le funzioni, con gli stimoli, i dream, il kernel e i fitness, e il programma inizia a vivere. In `examples/brilla.cell` la prima cellula definita è `Do`.

L'ordinatore si applica una sola volta, alla prima definizione della trama. Stabilisce come collegare gli ingressi e le uscite degli elementi della trama. Durante l'esecuzione gli stimoli seguono gli Entanglement esistenti. Solo i Kernel possono modificarli. Un punto di innesto dichiarato conserva lo schema locale per collegare e scollegare i membri dinamici.

`=` e la virgola sono gli stessi operatori anche fra etichette. Il compilatore crea prima i legami di ogni sequenza. Poi sistema i legami ancora aperti secondo l'ordinatore delle etichette. Se quell'ordinatore non è scritto, è la virgola delle etichette: gli input aperti restano aperti, e lo stimolo nullo entra in quelle linee. Scrivere la virgola non cambia i legami. `= [A] = [B]` lega le cellule con input aperto di `[B]` agli output aperti di `[A]`.

Senza un invio iniziale esplicito, ogni trama a monte con un legame di ingresso aperto riceve uno stimolo `NULL`, come se avesse davanti un `=` implicito. Le trame indipendenti partono in parallelo. Gli ingressi già collegati a una trama a monte ricevono lo stimolo attraverso quel legame. In Brilla, `[MELODIA]` e `[ACCOMPAGNAMENTO]` sono a monte rispettivamente di `[Audio]` e `[Audio2]` e ricevono ciascuna il proprio stimolo iniziale.

`1..n`, in quella creazione, mette su ogni thread il legame di input e il legame di output. Sulla prima cellula il legame di input è scollegato da un lato. Quel lato aperto intercetta lo stimolo che arriva da fuori, nullo o di un valore qualunque. Ogni thread aspetta lo stimolo sul proprio legame di input. Quando lo esegue, lo stimolo esce sul legame di output e sveglia il thread successivo. Sull'ultima cellula il legame di output è scollegato da un lato e lo stimolo esce verso l'esterno. `n`, da solo, mette su ogni cellula un legame di input scollegato da un lato: lo stimolo esterno arriva su tutte insieme.

Un intervallo come `4..7` o `6..n-1` fa la stessa cosa sui posti che nomina: legami interni in sequenza tra una cellula e la successiva, legame di input esterno sulla prima dell'intervallo, legame di output esterno sull'ultima. Un posto solo, come `n-4`, crea su quella cellula il legame di input esterno e il legame di output esterno.

`(n-1=n)` mette tutti gli stimoli della catena sull'ultimo elemento, insieme. `1..n-1=n` è lo stesso arrivo, in ordine: dal primo elemento fino a quello prima dell'ultimo.

In `1,4,6=n=3,4,2` i posti `1`, `4` e `6` inviano insieme a `n`, e l'ultimo posto `n` invia ogni risposta a `3`, `4` e `2` in parallelo. Il posto `4` partecipa a entrambi i gruppi. Quando riceve da `n`, lo stimolo prosegue verso l'uscita del gruppo di destinazione.

`=(1)=(2)=.` invia da `(1)` a `(2)` e poi a `.`. Qui `.` è `(1)`, quindi il segnale di 1 e di 2 torna e non finisce. In `=qui=quo=qua=.` il punto è `qui`.

### Il punto è relativo alla riga

L'ordinatore inizializza gli Entanglement dei membri della trama alla creazione. Fra trame, `=` indica il passaggio dello stimolo dalle uscite agli ingressi. Il punto finale lo rimanda agli ingressi del primo elemento della catena scritta **sulla stessa riga**. Ogni giro riusa i connettori esistenti.

```cell
[A](1..n) = (a), (b), (c)
[B](1..n) = (d), (e), (f)
[A] = [B] = .
```

Il percorso è `a → b → c → d → e → f → a`. La forma `= [A] = [B] = .` rende esplicito l'innesco e ha lo stesso ritorno. Se al posto dell'ultima riga scriviamo le due righe seguenti, cambia il destinatario del punto.

```cell
= [A] = [B]
[B] = .
```

Il percorso diventa `a → b → c → d → e → f → d`. La trama A innesca B una volta. Il valore emesso da f rientra sullo stesso ingresso di d usato per il primo passaggio.

Con `[B](n) = (d), (e), (f)` il ritorno raggiunge d, e ed f in parallelo. Ogni uscita che emette un valore genera un ritorno distinto. Se due uscite emettono un valore ciascuna, si hanno sei consegne. Se il primo elemento è una trama annidata, valgono i suoi ingressi esposti. Anche `OUTPUT = NULL` genera un ritorno. Per interrompere il ramo il Kernel omette la scrittura in uscita. Prima di eseguire un ricircolo parallelo considera che il numero di stimoli può crescere a ogni giro.

In `[MELODIA] = [Audio] = .`, le cellule di `[MELODIA]` inviano le frequenze ad `[Audio]`. Dopo il completamento dell’ultimo posto, lo stimolo torna al primo posto di `[MELODIA]`. In Brilla `[ACCOMPAGNAMENTO] = [Audio2] = .` ritorna al primo posto del basso, che aspetta la prossima frequenza corrispondente da `OUTPUT(Audio)`. In Cell Studio, **Termina** interrompe il ricircolo.

### Ritorno locale nell'ordinatore

Il punto finale riporta lo stimolo al primo elemento della sequenza in cui compare. In `[RETE](2..3.) = (A),(B),(C)` il percorso è B → C → B. Il posto 1 rimane fuori dal ciclo. In `n..n-1.` il ritorno va dal penultimo posto all'ultimo.

```cell
[A]({Kernel: OUTPUT = 7; SLEEP;})
[B]({Kernel: IF INPUT == 7 : OUTPUT = 8; SLEEP;})
[C]({Kernel: OUTPUT = INPUT; SLEEP;})
[D]({Kernel: OUTPUT = 9; SLEEP;})
[E]({Kernel: OUTPUT = INPUT; SLEEP;})
[F]({Kernel: OUTPUT = INPUT; SLEEP;})
[RETE](1..(2..3.,4..5)..6) = (A),(B),(C),(D),(E),(F)
= [RETE]
```

A stimola B e D. C rimanda a B il valore 8. B emette solo quando riceve 7, quindi il ricircolo si ferma. Il ramo D → E prosegue autonomamente e F riceve solo il valore 9 da E. Se B e C continuano a emettere stimoli, il ciclo rimane attivo.

### Sotto-ordinatore parallelo in una sequenza

```cell
[RETE](1..(2,3)..4) = (A),(B),(C),(D)
= [RETE]
```

Le parentesi interne raggruppano i posti 2 e 3 della stessa trama. Ogni uscita di A stimola B e C in parallelo. Il tratto `..4` consegna a D uno stimolo alla volta, nell’ordine di arrivo. D inizia appena uno dei due rami produce un valore. Se l’altro valore arriva mentre D sta lavorando, attende il suo turno sullo stesso ingresso. Un ramo che emette `NULL` lascia proseguire l’altro.

Nell’[esempio eseguibile](examples/sotto-ordinatore.cell) C attende 20 ms e B 100 ms. D impiega 150 ms per stimolo. In condizioni normali si vede prima `3` e poi `2`. Scambiando i ritardi di B e C si inverte l’ordine dei risultati senza cambiare i collegamenti.

### Sequenze annidate e ingressi indipendenti

Ogni ramo può contenere una sequenza e ulteriori gruppi di rami. In entrambe le forme qui sotto A stimola B e D in parallelo. B passa il suo risultato a C, mentre D lo passa a E.

```cell
[RETE](1..(2..3,4..5)..6) = (A),(B),(C),(D),(E),(F)
```

Con `..6` C ed E convergono sullo stesso ingresso di F. Il primo risultato disponibile avvia F e il successivo attende che F abbia terminato. Il Kernel può leggere entrambi con `INPUT`, una volta per attivazione.

```cell
[RETE](1..(2..3,4..5), 6) = (A),(B),(C),(D),(E),(F)
```

Con `, 6` dopo il gruppo esterno, C ed E raggiungono F su due FIFO indipendenti. La posizione del ramo fissa il connettore. C scrive su `INPUT[1]` ed E su `INPUT[2]` anche quando E arriva prima. In F, `INPUT` da solo legge soltanto il primo ingresso. L'[esempio eseguibile](examples/ingressi-paralleli.cell) usa due Kernel per leggere i due canali.

```cell
[F]({Kernel: IF AVAILABLE(INPUT[1]) > 0 : OUTPUT = INPUT[1]; SLEEP;}{Kernel: IF AVAILABLE(INPUT[2]) > 0 : OUTPUT = INPUT[2]; SLEEP;})
```

## Funzioni cellulari

`+`, `-`, `*`, `/` e gli altri segni elencati sui fogli come operatori matematici o logici non sono operatori. Sono funzioni cellulari: sono cellule. `(+)` è la cellula della somma.

#### Raccolta parallela con n-1=n

```cell
[Gruppo](n-1=n) = (4),(8),(9),(+)
[+] = [Printer]
```

Con quattro posti, `n` indica il quarto e `n-1` il terzo. Le sorgenti 1, 2 e 3 sono indipendenti e ciascuna ha un legame verso un ingresso distinto del posto 4. Il segno `=` dentro l'ordinatore definisce la convergenza. La stessa regola vale per qualunque cellula finale e per sorgenti espresse come trame.

Il Kernel della cellula finale determina la risposta. Nel programma [somma.cell](examples/somma.cell), `(+)` viene risolta come una normale cellula specializzata. Il compilatore usa prima la definizione nel programma, poi il file locale `+.cell`, quindi la definizione disponibile in [system.cell](library/system.cell). Il Kernel legge il valore arrivato con `READ INPUT valore`, aggiorna il totale in `DREAM[0]` e pubblica il nuovo totale. La lettura esplicita `INPUT[2]` rimane legata al solo secondo ingresso. Con 10 e 12, il primo risultato dipende da quale sorgente arriva prima. Il secondo è 22 in entrambi i casi.

Se due posti contengono la stessa cellula sorgente, ogni posto conserva il proprio collegamento al raccoglitore. Per esempio, `[Doppio](n-1=n) = (4)(4)(+)` invia due contributi e produce 4 e 8. La forma `1..n-1=n` indica una raccolta sequenziale ed è distinta dalla raccolta parallela.

## Creare una cellula

Una cellula si crea con le quadre sul nome e, nelle parentesi, lo schema. Lo schema dice se il comando si legge da un file, oppure se le funzioni della cellula si definiscono inline.

```text
[+](somma.cell)
[+]( {Dream: istruzione; istruzione;}{Fitness: istruzione;}{Kernel: istruzioni;istruzioni;})
```

`[+](somma.cell)` inizializza la cellula `+` leggendo il comando dal file `somma.cell`.

La forma inline definisce le funzioni nel dettaglio. Ogni area sta tra graffe. Il nome dell'area sta prima dei due punti. Le istruzioni dell'area sono separate dal punto e virgola. Le aree di questo schema sono `Dream`, `Fitness` e `Kernel`.

Gli **Entanglement** sono i legami tra cellule. Lo stesso legame è **Output** per la cellula che invia lo stimolo e **Input** per quella che lo riceve. La sinapsi indica l’altra cellula del collegamento.

L’ordinatore inizializza gli Entanglement durante la creazione del tessuto. Un intervallo scrive i legami interni in sequenza e i due legami esterni: input aperto sul primo posto, output aperto sull'ultimo. Un posto solo scrive quei due legami esterni su quella cellula. `n` da solo scrive, su ogni cellula, un legame di input aperto. Lo stimolo inviato all'etichetta arriva su quel lato aperto. Dopo la creazione lo stimolo segue i legami.

Un'istruzione non è la cellula che la contiene. Le istruzioni sono mattoncini, e possono essere modificate per fare cose diverse.

`SOUND` nel Kernel del dispositivo `Audio` legge lo stimolo in ingresso. Un numero modula la frequenza della voce in hertz. `OFF` spegne quella voce.

La voce mantiene la frequenza fino a un nuovo stimolo. Due frequenze successive sulla stessa voce suonano in legato. Una cellula come `Pausa` rilascia `OUTPUT = OFF` per interrompere il suono.

`DELAY` è una primitiva. Si scrive nel codice del `Kernel`. Il tempo è in millisecondi: è la lettura di ora. Non è una pausa dopo l'esecuzione. Lavora sul rilascio dello stimolo: trattiene lo stimolo per quel tempo, e quella attesa è la durata. Durante l'attesa la frequenza che sta suonando continua. Il compilatore non copia `DELAY` sull'oggetto come pausa.

`WRITE` è una primitiva. Si scrive nel `Kernel`. Per ora scrive a video la stringa che arriva dallo stimolo.

`SCRIVI DREAM` è una primitiva. Si scrive nel `Kernel` e scrive direttamente nel `Dream`. Senza un valore, legge il numero tenuto in memoria, lo rilascia e scrive al suo posto il successivo. Con un valore, scrive quel valore come output dello stimolo. In `examples/contatore.cell` la memoria parte da `0 = 0`.

Il `Dream` è la memoria interna della cellula. Oltre a ciò che il `Kernel` ci scrive, costruisce la tabella degli stimoli di input e di output e tiene il tempo tra i due, insieme alla frequenza. Una riga già scritta nel dream è memoria e risponde subito. Un legame imparato, in base a quel tempo e a quella frequenza, può essere fissato: la cellula non esegue il `Kernel` e rilascia direttamente l'output. È la cache.

Una cellula può dichiarare più blocchi `{Kernel: ...}` nello stesso schema. Ogni Kernel è un subthread ciclico con registri locali. I subthread condividono il `Dream` e gli ingressi della cellula. Ciascun Kernel può emettere uno stimolo indipendentemente dal punto raggiunto dagli altri nel proprio ciclo.

#### Ciclo autonomo

Ogni Kernel è ciclico, indipendentemente dagli Entanglement della cellula. Gli ordinatori stabiliscono come viaggiano gli stimoli. La Cell Machine decide quando eseguire il ciclo successivo. Il ciclo prosegue anche se il Dream resta invariato, se non arrivano stimoli e se manca un `DELAY`. In [contatore-autonomo.cell](examples/contatore-autonomo.cell) il Kernel conta fino alla condizione di sospensione.

```cell
[Contatore]({Kernel:
  ADD DREAM[1], 1;
  OUTPUT = DREAM[1];
  IF DREAM[1] >= 5 : SLEEP;
})
[Contatore] = [VIDEO-TEXT]
```

Il video riceve 1, 2, 3, 4 e 5. Togliendo la riga con `SLEEP`, il conteggio prosegue finché la Machine può eseguirlo.

In [cicli.cell](examples/cicli.cell) il contatore è al centro di una trama sequenziale. Riceve un solo stimolo e produce quattro valori. Il lettore si risveglia per ogni valore, lo inoltra e torna in `SLEEP`.

```cell
[Avvio]({Kernel: OUTPUT = NULL; SLEEP;})
[Contatore]({Kernel:
  ADD DREAM[1], 1;
  OUTPUT = DREAM[1];
  IF DREAM[1] == 4 : SLEEP;
})
[Lettore]({Kernel: OUTPUT = INPUT; SLEEP;})
[Rete](1..n) = (Avvio),(Contatore),(Lettore)
= [Rete] = [VIDEO-TEXT]
```

Il nuovo ciclo non inserisce nulla in FIFO. Il contatore lascia quindi in coda l'unico `NULL` ricevuto. Dopo il quarto valore, la presenza di quel dato non provoca altri risvegli. Se continuano ad arrivare stimoli ignorati, la coda cresce e la Machine può segnalarne la pressione e applicare la propria politica di gestione delle risorse.

In [ciclo-continuo.cell](examples/ciclo-continuo.cell) il produttore lavora senza timer e senza scrivere nel Dream. Questa variante minima consente di osservare le FIFO nel debugger.

```cell
[A]({Kernel: OUTPUT = 42;})
[B]({Kernel: OUTPUT = INPUT;})
[C]({Kernel: INPUT; SLEEP;})
[RETE](1..n) = (A),(B),(C)
```

- A genera 42 a ogni ciclo. Lo stimolo iniziale è sufficiente per avviare la trama.
- B ha un ritmo proprio. Se la FIFO contiene uno stimolo, lo estrae e lo inoltra. Se è vuota, la lettura restituisce `NULL` e la scrittura in OUTPUT accoda uno stimolo di dominio `NULL`.
- C si risveglia anche per un `NULL`, consuma un solo stimolo e si sospende fino al prossimo arrivo. Il file di esempio inoltra a video solo i valori diversi da `NULL`. Usare **Stop** per terminare il programma.

In [ciclo-vuoto.cell](examples/ciclo-vuoto.cell) la cellula a monte non scrive in uscita. Il lettore conta tre letture a vuoto, mostra 1, 2 e 3 ed esegue `SLEEP`.

Il compilatore riconosce un `SLEEP` finale incondizionato come forma reattiva. La Machine può tenere questo Kernel a riposo fino a uno stimolo o a un `WAKE`. Un `IF ... : SLEEP` sospende solo quando la condizione è vera. I simboli letterali e i connettori privi di istruzioni restano passivi. Per i calcoli puri con Dream che richiedono un campione di ingresso, la Machine può evitare il lavoro a vuoto quando questo non ha effetti osservabili.

La Machine cede la CPU tra cicli dello stesso Kernel. Il Kernel resta in `RUNNING` durante questa pausa di pianificazione. `WAIT` conserva la posizione di esecuzione e `SLEEP` interrompe il ciclo. Una nuova esecuzione riparte dalla prima istruzione con registri temporanei nuovi. La stessa regola vale per Kernel aggiunti via RNA e per le repliche.

La velocità dipende dalle risorse e dalla pressione delle FIFO. La Machine Node.js usa `cycleMs` come intervallo minimo richiesto tra cicli autonomi, inizialmente 1 ms. Anche a zero cede il controllo al pianificatore. Se un ciclo non emette dati e non cambia il Dream, la Machine può allungare progressivamente la pausa fino a 32 ms, rispettando intervalli configurati più lunghi. Se una FIFO di uscita o di destinazione supera la soglia, il produttore può attendere che si liberi spazio. I tempi effettivi dipendono dalla Machine. Per esprimere un tempo nel programma si usa `DELAY`.

Le [prove sui cicli](tests/cycles.test.mjs) interrompono dall'esterno i programmi continui dopo aver osservato le emissioni. La fine della prova non richiede un contatore nel programma Cell.

Un semaforo protegge le scritture sul `Dream` condiviso. Anche le scritture sullo stesso `Output` sono protette da un semaforo. Se due Kernel tentano di scrivere contemporaneamente sulla stessa risorsa, scrive un Kernel alla volta. Chi progetta la cellula deve tenere conto dell'ordine in cui le scritture concorrenti possono avvenire.

### Tempo, durate e ora civile

`AGE` restituisce la durata di vita della cellula in `DURATION`. Vedere [AGE e criogenesi](#age-e-criogenesi).

`TIME` legge un istante dalla Cell Machine. Per consultare più campi dello stesso istante, salvarlo una volta nel Dream. Letture distinte possono attraversare il confine di un'orbita.

| Campo | Significato |
| --- | --- |
| `TIME[ERA]` | Intero con segno. Ogni era comprende un milione di rivoluzioni terrestri. |
| `TIME[YEAR]` | Contatore da 0 a 999999. Dopo 999999 incrementa l'era e riparte da 0. |
| `TIME[ELAPSED]` | Unità intere trascorse dall'inizio della rivoluzione corrente. |
| `MACHINE[TIME][SOURCE]` | Sorgente dell'orologio. Il bootstrap usa `Date.now`. |
| `MACHINE[TIME][RESOLUTION]` | Passo nominale della sorgente in unità Cell, pari a un millisecondo nel bootstrap. |
| `MACHINE[TIME][ACCURACY]` | Accuratezza dichiarata, oppure `NULL` se sconosciuta. |

L'unità convenzionale di Cell vale esattamente **5,391247 × 10⁻⁴⁴ secondi**. Il valore è fissato a partire dalla [stima CODATA 2022 del tempo di Planck](https://physics.nist.gov/cuu/pdf/JPCRD2022CODATA.pdf#page=45). La Machine calcola la conversione con interi e arrotonda all'unità più vicina. La risoluzione e l'accuratezza effettive dipendono dalla sorgente.

Lo zero rappresenta convenzionalmente l'origine della vita sulla Terra. Per rendere riproducibili i test il bootstrap pone provvisoriamente il perielio del 3 gennaio 2026 alle 17:15:38 UTC all'inizio di `ERA 3430`, `YEAR 0`. I confini dal 2022 al 2032 seguono le [effemeridi IMCCE](https://www.imcce.fr/newsletter/medias/2026/01/docs/Perihelie_2026_plus.pdf). Fuori da questo intervallo la Machine estrapola con la durata media delle dieci orbite tabulate. Si tratta di una convenzione di calcolo. Le date geologiche e il numero storico di rivoluzioni rimangono stime.

La differenza tra due istanti produce una `DURATION` con segno, espressa in unità Cell. Sommare o sottrarre una durata a un istante restituisce un nuovo `TIME`. Il calcolo attraversa i confini di anno ed era. `DURATION(1)` identifica un'unità Cell. L'istruzione esistente `DELAY 1000;` continua a usare millisecondi.

```cell
DREAM[1] = TIME;
DELAY 1000;
DREAM[2] = TIME;
SUB DREAM[3], DREAM[2], DREAM[1];
OUTPUT = DOMAIN(DREAM[3]);
OUTPUT = DREAM[3];
```

#### La cellula CIVIL

La libreria [Time.cell](library/Time.cell) definisce la cellula specializzata `(CIVIL)` e la espone nella trama `[Time]`. Il programma collega la sorgente e il destinatario con gli Entanglement. L'istante e il nome del fuso viaggiano nella stessa posizione della FIFO.

```cell
[Sorgente]({Kernel:
  INPUT;
  DREAM[1][TIME] = TIME;
  DREAM[1][ZONE] = 'Europe/Rome';
  OUTPUT = DREAM[1];
  SLEEP;
})
[Quadrante]({Kernel:
  DREAM[1] = INPUT;
  OUTPUT = DREAM[1][TEXT];
  SLEEP;
})
[Sorgente] = [Time]
[Time] = [Quadrante]
[Quadrante] = [VIDEO-TEXT]
```

Il codice di [Time.cell](library/Time.cell) calcola la differenza tra l'istante ricevuto e il riferimento civile del primo gennaio 1970. Questo riferimento serve a leggere le transizioni dei fusi orari espresse in secondi UTC. Lo zero del dominio `TIME` rimane quello biologico. La conversione usa il rapporto intero tra unità Cell e secondi e tiene conto dell'arrotondamento all'unità Cell più vicina.

La dichiarazione `0 = JSON 'tzdata.json';` nell'area `Dream` di `CIVIL` inizializza `DREAM[0][aliases]` e `DREAM[0][rows]`. Il riferimento civile del 1970 è già in `DREAM[1]`. Ogni riga delle transizioni contiene l'istante UTC di inizio, lo scarto in secondi, l'indicatore di ora legale e la sigla del fuso.

```cell
DREAM[fuso] = DREAM[richiesta][ZONE];
IF EXISTS(DREAM[0][aliases][DREAM[fuso]]) == TRUE : DREAM[fuso] = DREAM[0][aliases][DREAM[fuso]];
FOR DREAM[0][rows][DREAM[fuso]] FILTER (FOR VALUE[0] <= DREAM[utc]);
FOR LAST;
ADD DREAM[locale], INT64(DREAM[secondi]), FOR VALUE[1];
```

Il libro seleziona l'ultima transizione già avvenuta. La cellula applica lo scarto prima di separare i giorni dai secondi dopo mezzanotte. Calcola anno, mese e giorno usando i cicli gregoriani di 400 anni e contando i mesi da marzo, con febbraio alla fine del ciclo.

`CONCAT destinazione, sinistra, destra;` unisce le due sequenze di simboli nell'ordine indicato. Per i numeri usa la rappresentazione testuale del valore. Per esempio `CONCAT DREAM[ora], '0', 7;` scrive `07`. Il Kernel di `CIVIL` usa questa primitiva per comporre il testo del quadrante.

La risposta contiene `YEAR`, `MONTH`, `DAY`, `HOUR`, `MINUTE`, `SECOND`, `ZONE`, `OFFSET`, `DST`, `CLOCK` e `TEXT`. `YEAR` è l'anno civile, `ZONE` è la sigla locale, `OFFSET` è lo scarto da UTC in secondi e `DST` vale 1 durante l'ora legale. Un fuso sconosciuto, un istante mancante o un anno UTC fuori da 1..9999 producono `NULL`. Il bootstrap segue l'orologio di sistema senza una rappresentazione separata dei secondi intercalari.

**Copertura dei fusi.** Il progetto include una [copia dei dati](library/tzdata.json) ricavata dalle tabelle `tzdata` di Tcl 8.6 distribuite con Git per Windows. Per rigenerarla usare `node scripts/import-tzdata.mjs <percorso-tcl8.6/tzdata>`. Le transizioni di `Europe/Rome` arrivano al 2099. Dopo l'ultima transizione disponibile resta attivo l'ultimo scarto registrato. Cambiamenti normativi e nuove previsioni richiedono l'aggiornamento dei dati.

In [orologio.cell](examples/orologio.cell) `Orologio` campiona il tempo ogni 250 ms. `Quadrante` invia a `[VIDEO-TEXT]` soltanto i cambiamenti del testo. In Cell Studio usare **Termina** per fermarlo. I test coprono i [cambi d'ora europei del 29 marzo e del 25 ottobre 2026](https://eur-lex.europa.eu/legal-content/IT/TXT/?uri=CELEX:52021XC0427%2801%29).

### Cell Machine e stato della cellula

Nel Kernel, `INPUT(A)` indica gli Entanglement di ingresso della cellula `A`. `INPUT(A)[1]` seleziona il primo connettore di ingresso di `A`, `INPUT(A)[2]` il secondo. L'ordine di lettura degli stimoli dipende dalla FIFO di quel connettore.

#### Dream, FIFO e fotografie del FOR

Il dato nativo è il Dream. `FIFO(...)` applica a un ramo le regole di una coda. La conversione è un'espressione e l'assegnazione sceglie dove conservare il risultato. Non occorre dichiarare variabili.

```cell
DREAM[Coda][7][1] = 10;
DREAM[Coda][7][2] = 20;
DREAM[Coda] = FIFO(DREAM[Coda]);
OUTPUT Coda[7] = 30;
DREAM[Primo] = INPUT Coda[7];
DREAM[Letto] = SIGNAL Coda[7];
DREAM[Copia] = DREAM(DREAM[Coda]);
```

Con due livelli, le chiavi del primo identificano i canali. I valori del secondo diventano stimoli in ordine di visita. Un eventuale sottoalbero viaggia intero in un solo stimolo. Un ramo piatto alimenta il canale predefinito `1`. Un ramo assente permette di iniziare con una FIFO vuota. Le chiavi dei canali conservano il dominio, perciò `1` e `BYTE(1)` identificano canali distinti.

`OUTPUT Coda[7]` in scrittura accoda una copia e in lettura osserva l'ultimo valore scritto. `INPUT Coda[7]` estrae la testa e aggiorna `SIGNAL Coda[7]`. Una lettura a vuoto aggiorna la cache a `NULL`. `AVAILABLE(INPUT Coda[7])` misura gli stimoli in attesa, compresi quelli di valore `NULL`. I Kernel della cellula condividono il ramo. La forma con parentesi, ad esempio `INPUT(Coda)[7]`, indica invece un connettore della cellula identificata da `Coda`.

Nell'esempio `Primo` e `Letto` valgono 10. La copia contiene `DREAM[Copia][7][1]` uguale a 20 e `DREAM[Copia][7][2]` uguale a 30. Si può modificare la copia indipendentemente. Per riconvertire lo stesso ramo si scrive `DREAM[Coda] = DREAM(DREAM[Coda]);`. La conversione esporta solo i dati in attesa. Le cache del canale restano interne alla FIFO.

| Istruzione | Contenuto del libro |
| --- | --- |
| `FOR DREAM;` o `FOR DREAM[Dati];` | Riferimenti vivi al livello scelto di una dictionary ordinaria. |
| `FOR INPUT;` o `FOR OUTPUT;` | Fotografia di tutti i canali del lato richiesto, compresi quelli vuoti. |
| `FOR OUTPUT(Source);` | Fotografia delle uscite della cellula indicata per nome o ID. |
| `FOR INPUT[7];` | Stimoli già presenti nel canale 7, dalla testa alla coda, con indici da 1. |
| `FOR DREAM[Coda];` quando il dominio è `FIFO` | Fotografia dei canali della FIFO locale, come `FOR INPUT Coda;`. |
| `FOR OUTPUT Coda[7];` | Fotografia della coda locale 7. |
| `FOR DREAM[Dati] FILTER KEY;` | Sole chiavi del ramo. |
| `FOR OUTPUT[7] FILTER KEY;` | Sole posizioni degli stimoli in attesa. |

Il libro di una FIFO ha dominio `DREAM`. La Machine fissa il contenuto all'apertura, prima del filtro. Il trasporto può proseguire. La navigazione non consuma ingressi e non modifica `SIGNAL`. `FOR DOWN` entra nel canale corrente, `FOR UP` torna alla posizione del padre. Una scrittura mediante `FOR VALUE` è efficace soltanto su un riferimento vivo. Per modificare una fotografia si copia il livello con `DREAM[Destinazione] = FOR;`. Le posizioni mantengono le chiavi selezionate anche dopo un filtro o un ordinamento.

```cell
FOR INPUT;
FOR DOWN;
DREAM[Arrivati] = FOR;
FOR UP;
FOR OUTPUT[7] FILTER (FOR VALUE > 10) ORDER (FOR VALUE DESC);
DREAM[InAttesa] = FOR;
```

`FILTER KEY` vale anche per il Dream. Costruisce la selezione con le sole chiavi, senza dover copiare gli stimoli. Un `INPUT` esplicito nel predicato mantiene il suo effetto di consumo. Per esaminare una fotografia si usa `FOR VALUE`. Il libro è privato del Kernel, sopravvive a `WAIT` e `DELAY` e termina con un nuovo `FOR`, con `SLEEP` o alla fine del ciclo.

Esempi eseguibili in C e Node.js sono [fifo-locale.cell](native/examples/fifo-locale.cell), [fifo-dream.cell](native/examples/fifo-dream.cell) e [for-fotografia.cell](native/examples/for-fotografia.cell).

#### Esplorare i connettori con FILTER KEY

`FOR INPUT FILTER KEY` e `FOR OUTPUT FILTER KEY` costruiscono il libro delle chiavi del lato indicato. Senza condizione includono **tutte le chiavi esistenti**, anche quelle delle FIFO vuote o scollegate. La selezione conserva il dominio di ciascuna chiave. Enumerare i connettori e consultarne gli indirizzi non crea canali e non estrae stimoli.

Il proprietario tra parentesi può essere un nome di cellula o un ID locale. Senza parentesi si usa la cellula corrente. Le parentesi quadre selezionano invece il canale, che per una lettura singola è `[1]` se omesso. Per riferirsi a un'altra cellula per ID conviene riceverne il `CELLID` come stimolo. La numerazione può cambiare tra esecuzioni e Machine.

```cell
DREAM[0] = INPUT;
FOR OUTPUT(DREAM[0]) FILTER KEY (ADDRESS(OUTPUT(DREAM[0])[FOR KEY]) != NULL);
DREAM[1] = FOR COUNT;
IF FOR COUNT > 0 : DREAM[2] = OUTPUT(DREAM[0])[FOR KEY];
```

Qui il primo `INPUT` consuma lo stimolo contenente l'ID. Il filtro conserva le uscite collegate. La lettura finale osserva l'ultimo valore pubblicato sulla prima uscita selezionata. Per osservare il flusso degli eventi resta disponibile la forma di sincronizzazione `IF OUTPUT(Audio) == ...`.

La Machine valuta il predicato una volta per chiave. Il cursore parte dal primo risultato. `FOR KEY` e `FOR VALUE` restituiscono entrambi la chiave corrente, `FOR POSITION` la posizione nel libro e `FOR COUNT` il numero di risultati. Si naviga con `FOR FIRST`, `FOR NEXT`, `FOR PREVIOUS` e `FOR LAST`. Per cambiare l'ordine si può aggiungere, ad esempio, `ORDER (FOR KEY DESC)`. Un nuovo `FOR` sostituisce il libro privato del Kernel.

```cell
FOR INPUT FILTER KEY (ADDRESS(INPUT[FOR KEY]) != NULL);
DREAM[1] = FOR COUNT;
FOR INPUT(CELLID) FILTER KEY (INPUT[FOR KEY] > 10);
DREAM[2] = FOR COUNT;
```

Il primo filtro controlla il legame. Il secondo **legge un ingresso per ogni chiave**. Ogni lettura esplicita di `INPUT` estrae uno stimolo se presente, anche quando il predicato risulta falso. La cache `SIGNAL` aggiornata appartiene alla cellula proprietaria del canale. Su una FIFO vuota la lettura restituisce `NULL` e aggiorna la cache a `NULL`. Per conoscere la profondità si usa `AVAILABLE(INPUT[...])`.

Per provare il filtro sui connettori vedere [chiavi-ingresso.cell](native/examples/chiavi-ingresso.cell) e [chiavi-uscita.cell](native/examples/chiavi-uscita.cell).

#### Testo nel Dream di una cellula

Nel Kernel gli apici delimitano **un solo dato di dominio `STREAM`**. La scrittura non crea cellule, trame o Entanglement. L'indice esterno può essere un'etichetta o un numero.

```cell
DREAM[nome] = 'Pippo';
DREAM[1] = DREAM[nome];
FOR DREAM[1];
OUTPUT = FOR COUNT;
OUTPUT = DREAM[1][2];
OUTPUT = DREAM[nome];
```

Le tre uscite sono `5`, il carattere `i` e l'intero blocco `Pippo`. Dentro il blocco ogni chiave numerica a partire da 1 individua un carattere Unicode di dominio `CHAR`. Le posizioni 3 e 4 contengono entrambe `p` e sono modificabili separatamente. Per esempio `DREAM[1][3] = CHAR('l');` cambia solo la copia in `DREAM[1]`. Un carattere corrisponde a un punto di codice, indipendentemente dai byte della codifica. `'è🌍'` ha due elementi e `''` ne ha zero.

`OUTPUT = DREAM[nome];` accoda una copia del blocco in una sola posizione FIFO. Il destinatario può salvarlo nel Dream, indicizzarlo o visitarlo con `FOR`. La primitiva del dispositivo video visita direttamente i caratteri per ottenere i glifi. L'adattatore della stampante li ricompone per la stampa. Nel profilo Node.js anche `CONCAT` produce una collezione di simboli. Il pacchetto usa la codifica universale CELL/1. Gli apici appartengono al sorgente.

Nella composizione delle cellule, `('Pippo')` segue invece le regole dei simboli e dei loro Entanglement. In [stringhe-stream.cell](examples/stringhe-stream.cell) il video mostra `STREAM`, `Pippo`, `5`, `P`, `i` e `CHAR`. Il filtro sulle due lettere `p` restituisce le chiavi `3` e `4`. Seguono le lunghezze `2` e `0` dei blocchi Unicode e vuoto. Il secondo invio mostra `Pilpo` perché il mittente ha modificato soltanto la posizione 3. [stream.cell](native/examples/stream.cell) mostra anche la resa sulla stampante.

#### Chiavi dei connettori e dominio

Ogni lato della cellula ha un insieme indipendente di connettori. La chiave comprende il valore e il dominio dello stesso indice. L'eventuale pila di anomalie del dato non partecipa alla chiave. Il dominio dello stimolo trasportato è indipendente da quello del connettore.

| Scrittura o lettura | Effetto |
| --- | --- |
| `INPUT`, `OUTPUT`, `SIGNAL` | Ciascuno usa la chiave numerica libera `1`. |
| `INPUT[BYTE(1)]` | Estrae uno stimolo dalla propria FIFO e aggiorna soltanto `SIGNAL[BYTE(1)]`. |
| `INPUT(A)[INT(1)]` | Estrae un dato dalla FIFO di `A` alla chiave `INT(1)`. |
| `OUTPUT[DREAM[chiave]]` | Usa il valore e il dominio memorizzati nel Dream al momento dell'accesso. |
| `AVAILABLE(OUTPUT[BYTE(1)])` | Conta gli stimoli ancora in attesa, compresi quelli di valore `NULL`. |
| `ADDRESS(INPUT[BYTE(1)])` | Legge l'indirizzo della controparte senza estrarre lo stimolo. |

Una lettura da una FIFO di ingresso vuota restituisce `NULL` e azzera la cache di quel solo ingresso. `SIGNAL` è in sola lettura e condiviso dai Kernel. Per leggere un campo di uno stimolo strutturato, `INPUT[BYTE(1)][dato]` consuma una voce completa e `SIGNAL[BYTE(1)][dato]` osserva il campo della voce già letta.

Una scrittura crea l'uscita se manca. La Machine conserva le chiavi in una mappa sparsa. Per esempio `OUTPUT[9007199254740993]` e `OUTPUT[9007199254740992]` restano distinti senza allocare le posizioni intermedie. Una copia della cellula conserva le chiavi e inizia con FIFO e cache vuote.

In [canali.cell](examples/canali.cell) due uscite scollegate conservano gli stimoli. Il Kernel legge l'ultimo valore di ciascuna e poi la profondità delle due FIFO.

```cell
DREAM[chiave] = INT(1);
OUTPUT[BYTE(1)] = 10;
OUTPUT[DREAM[chiave]] = 20;
OUTPUT[BYTE(1)] = 30;
OUTPUT = OUTPUT[BYTE(1)];
OUTPUT = OUTPUT[INT(1)];
OUTPUT = AVAILABLE(OUTPUT[BYTE(1)]);
OUTPUT = AVAILABLE(OUTPUT[DREAM[chiave]]);
```

Il video riceve nell'ordine `30`, `20`, `2`, `1`. In [ingresso-tipizzato.cell](examples/ingresso-tipizzato.cell) la sorgente accoda 42, poi comunica il proprio indirizzo sul collegamento iniziale. Il ricevitore collega `INPUT[BYTE(1)]` alla sorgente. All'arrivo di 42 lo legge e verifica che `SIGNAL[1]` contenga ancora l'indirizzo. Le uscite sono `42` e `1`.

#### Accesso agli Entanglement dal Kernel

Tramite `INPUT` e `OUTPUT` il Kernel può operare sul singolo Entanglement. Per esempio, sul lato `INPUT[2]` la cellula collegata è quella che invia gli stimoli, mentre sul lato `OUTPUT[2]` è quella che li riceve.

Quando il connettore è collegato, il Kernel può consultare informazioni di base sulla cellula all'altro capo del legame e ottenerne l'indirizzo. Può scollegare il connettore, lasciarlo aperto oppure collegarlo a un'altra cellula di cui conosce l'indirizzo, nella stessa trama o in una trama diversa. Queste modifiche avvengono durante l'esecuzione senza riapplicare gli ordinatori.

`ADDRESS` senza argomenti restituisce l'indirizzo della cellula che esegue il Kernel. Per comunicarlo come stimolo sulla prima uscita, il Kernel scrive

```cell
OUTPUT = ADDRESS;
```

`ADDRESS(INPUT[2])` legge la proprietà indirizzo dell'Entanglement sul secondo canale di ingresso. Restituisce l'indirizzo della cellula che invia gli stimoli su quel canale. In questa espressione `INPUT[2]` identifica il connettore. La consultazione lascia invariati sia la FIFO sia `SIGNAL[2]`.

Per esempio, se `SIGNAL[2]` vale `10` e la FIFO contiene `20` e `30`, dopo `ADDRESS(INPUT[2])` la cache vale ancora `10` ed entrambi gli stimoli restano in coda. La successiva lettura diretta di `INPUT[2]` restituisce `20` e aggiorna `SIGNAL[2]` a `20`.

Il Kernel può modificare il legame scrivendo nella proprietà `ADDRESS`. Per esempio, per collegare la prima uscita alla cellula da cui provengono gli stimoli del secondo ingresso, scrive

```cell
ADDRESS(OUTPUT[1]) = ADDRESS(INPUT[2]);
```

Il secondo ingresso rimane collegato. L'assegnazione modifica la destinazione della prima uscita senza inviare l'indirizzo come stimolo. Per scollegare la prima uscita e lasciare aperto il connettore, il Kernel scrive

```cell
ADDRESS(OUTPUT[1]) = NULL;
```

L'assegnazione a `ADDRESS` modifica il collegamento del canale indicato. Con un indirizzo valido, la controparte offre il primo connettore libero del lato opposto o ne apre uno nuovo. Il dominio distingue le chiavi anche quando il numero coincide. Con `NULL` si apre il connettore. Entrambe le FIFO conservano i dati presenti e `SIGNAL` resta invariato. Al nuovo collegamento gli stimoli in attesa escono in ordine FIFO. [ricollega.cell](native/examples/ricollega.cell) salva l'indirizzo prima dello scollegamento e invia 17 e 23 mentre l'uscita è aperta.

Dopo lo scollegamento il Kernel non può più recuperare da quel connettore l'indirizzo della cellula precedente. Se gli servirà per ristabilire il legame, può leggerlo prima dello scollegamento e conservarlo nel `Dream`. Per raggiungere una cellula con cui non ha legami e di cui non conosce l'indirizzo, può farselo comunicare tramite uno stimolo su un collegamento esistente. `ADDRESS` consulta il singolo Entanglement e non offre una ricerca globale delle cellule.

L'indirizzo è un riferimento utilizzabile dal programma Cell. L'ID locale di esecuzione e la firma di origine restano interni alla Cell Machine. Nel bootstrap 0.3.0 l'indirizzo è un valore opaco rappresentato da una stringa. La lettura su un connettore aperto restituisce `NULL`. Sono scelte di questa implementazione. Il programma non deve interpretare il formato dell'indirizzo.

#### Lettura e invio degli stimoli

Ogni connettore di ingresso ha una propria coda FIFO. Gli stimoli si accodano nell'ordine in cui arrivano su quel connettore. Se arrivano `10`, `20` e `30` mentre i Kernel sono impegnati, le tre letture successive da quel connettore restituiscono `10`, `20` e `30`. Le altre code conservano i propri stimoli.

Nel Kernel della cellula corrente, `INPUT` equivale a `INPUT[1]`. Se la prima FIFO è vuota e la seconda contiene `10`, la lettura di `INPUT` restituisce `NULL`. Il valore `10` resta disponibile per `INPUT[2]`.

Uno stimolo `NULL` occupa **una posizione** in ogni FIFO che attraversa. Il suo dominio e le sue anomalie valgono entrambi `NULL`. Anche lo stimolo iniziale di `=` segue questa regola.

`AVAILABLE(INPUT)` conta gli stimoli in attesa sul primo ingresso senza estrarli né modificare `SIGNAL`. Con una FIFO contenente solo `NULL` il conteggio vale 1 prima della lettura e 0 dopo. `AVAILABLE(INPUT[2])` e `AVAILABLE(OUTPUT[3])` osservano i rispettivi connettori. Il conteggio fotografa la coda in quell'istante e lascia gli stimoli disponibili anche agli altri Kernel.

```cell
[Passaggio]({Kernel:
  WAIT AVAILABLE(INPUT) > 0;
  OUTPUT = INPUT;
  SLEEP;
})
```

La scrittura `OUTPUT = INPUT` invia il valore letto, anche quando una lettura a vuoto restituisce `NULL`. Per inoltrare solo gli stimoli presenti si può usare `IF AVAILABLE(INPUT) > 0 : OUTPUT = INPUT;`. Un ciclo senza scritture lascia invariati l'ultimo valore di uscita e gli stimoli già accodati.

La lettura di `INPUT` preleva e rimuove in un'unica operazione lo stimolo in testa alla FIFO del connettore letto. Anche se più Kernel tentano di leggere lo stesso stimolo contemporaneamente, solo il primo lo riceve. La lettura successiva sullo stesso connettore restituisce lo stimolo seguente oppure `NULL` se la coda è vuota.

Per condividere il valore con tutti i Kernel, il programma può farlo scrivere nel `Dream` dal Kernel che ha letto `INPUT`. Una volta completata la scrittura, tutti i Kernel della cellula possono leggere quel valore dalla memoria condivisa.

`SIGNAL` restituisce l'ultimo valore letto da `INPUT` nella cellula. Ogni ingresso ha una propria cache veloce, condivisa da tutti i Kernel della cellula e mantenuta fuori dal `Dream`. Per i Kernel `SIGNAL` è di sola lettura. Leggerlo lascia intatta la FIFO. La Cell Machine aggiorna la cache del connettore a ogni lettura di `INPUT`, anche quando la lettura restituisce `NULL`.

Se la seconda FIFO contiene `10` e `20`, un Kernel che legge `INPUT[2]` consuma `10`. Tutti i Kernel possono ora leggere `10` tramite `SIGNAL[2]`, anche più volte. La seconda lettura di `INPUT[2]` consuma `20` e lascia la FIFO vuota. A questo punto `SIGNAL[2]` vale `20`. Se la FIFO è ancora vuota alla terza lettura di `INPUT[2]`, questa restituisce `NULL` e anche `SIGNAL[2]` diventa `NULL` per tutti i Kernel della cellula.

`OUTPUT` conserva l'ultimo valore inviato.

#### Stimoli strutturati

Una struttura di simboli viaggia come **un solo stimolo**. Occupa una posizione nella FIFO anche se contiene oggetti o sequenze annidate. Il sorgente può esprimerla in JSON. La Machine conserva i valori strutturati durante l'esecuzione e il bridge può trasmetterli tra ambienti distinti.

Per gli oggetti e gli array, la Machine scrive nelle FIFO di ingresso e di uscita un pacchetto binario. Serializza il JSON in UTF-8 senza spazi superflui e usa DEFLATE se il contenuto è di almeno 32 byte e la compressione lo riduce. Poi cifra il pacchetto con [AES-256-GCM tramite Node.js](https://nodejs.org/api/crypto.html) e una chiave temporanea locale all'esecuzione. Il formato aggiunge 29 byte per indicare la codifica, distinguere le cifrature e verificare l'integrità. I messaggi piccoli possono quindi crescere.

Quando estrae lo stimolo la Machine verifica il pacchetto, lo decifra e lo decomprime se necessario. Il Kernel legge il valore originale con `INPUT`. Studio mostra i dati già interpretati. Chi ha accesso al debug può leggerli. La protezione delle FIFO riguarda gli stimoli strutturati in coda. Valori scalari, cache SIGNAL, ultimo OUTPUT, Dream, sorgenti e tracce sono disponibili in chiaro nell'ambiente di esecuzione. Le chiavi delle FIFO restano locali anche quando una cellula viene clonata.

```cell
[Sorgente]({Kernel: OUTPUT = {"frequenza":440,"durata":500,"volume":80}; SLEEP;})
[Lettore]({Kernel: DREAM[nota] = INPUT; OUTPUT = DREAM[nota][frequenza]; SLEEP;})
[RETE](1..n) = (Sorgente),(Lettore)
= [RETE] = [VIDEO-TEXT]
```

In `DREAM[nota] = INPUT` la lettura estrae l'intero messaggio. Una scrittura con una nuova etichetta locale del Dream riserva un indice libero condiviso tra i Kernel della cellula. Le costanti numeriche e i registri dichiarati mantengono il proprio significato. Un indice sconosciuto usato soltanto in lettura produce un errore.

```cell
INPUT;
OUTPUT = SIGNAL[1][frequenza];
```

La prima istruzione estrae un elemento. La seconda legge il campo dalla cache dell'ingresso 1. In `SIGNAL[2][note][0][frequenza]` il primo indice seleziona il connettore, gli altri attraversano la struttura. Gli array JSON partono da 0. Un campo assente restituisce `NULL`. Per un array alla radice si può scrivere `OUTPUT = JSON [440,880];`. Vedi [stimolo strutturato](examples/stimolo-strutturato.cell).

#### Navigare il Dream con FOR

`FOR DREAM[1];` apre un **libro** sulle chiavi del solo livello indicato. Il libro è una vista temporanea privata del Kernel. Ogni nuovo `FOR` sostituisce la vista precedente e posiziona il cursore su `FIRST`. Il programma decide quando spostarlo. La forma numerica `FOR [i], (1), n;` del fattoriale conserva il suo significato e il suo `NEXT i;`.

```cell
[Selezione]({Kernel:
  INPUT;
  DREAM[1][10] = 80;
  DREAM[1][20] = 150;
  DREAM[1][30] = 200;
  FOR DREAM[1] FILTER (FOR VALUE > 100) ORDER (FOR VALUE DESC);
  DREAM[2] = FOR;
  FOR VALUE = 50;
  OUTPUT = FOR COUNT;
  OUTPUT = DREAM[1][30];
  OUTPUT = DREAM[2][30];
  SLEEP;
})
[Selezione] = [VIDEO-TEXT]
```

Il primo elemento selezionato ha chiave 30 e valore 200. La scrittura di 50 modifica il Dream originale. La selezione conserva due elementi anche se 50 non supera più la soglia. Il video riceve 2, 50 e 200.

| Espressione o istruzione | Effetto |
| --- | --- |
| `FOR COUNT` | Numero di chiavi selezionate al livello corrente. |
| `FOR POSITION` | Posizione da 1 a `FOR COUNT`, oppure `NULL` fuori dalla collezione. |
| `FOR KEY` | Chiave corrente con il suo dominio. Si può usare in `DREAM[3][FOR KEY]`. |
| `FOR VALUE` | Valore corrente, anche un sottoalbero. Ammette lettura, assegnazione e operazioni come `ADD FOR VALUE, 1;`. |
| `FOR VALUE[eta]` | Campo dell'elemento corrente. |
| `FOR FIRST;`, `FOR LAST;` | Selezionano il primo o l'ultimo elemento. |
| `FOR NEXT;`, `FOR PREVIOUS;` | Avanzano o arretrano di un posto, senza ricircolo. |
| `FOR DOWN;` | Entra nel valore corrente e apre il livello figlio in ordine nativo sul primo elemento. Uno scalare dà un livello vuoto. |
| `FOR UP;` | Ripristina la posizione e la selezione del padre. Alla radice lascia il cursore invariato. |
| `DREAM[2] = FOR;` | Materializza una copia indipendente delle chiavi selezionate e dei rispettivi valori attuali al livello corrente, compresi i sottoalberi. |

Oltre l'ultimo elemento, `FOR PREVIOUS;` torna all'ultimo. Prima del primo, `FOR NEXT;` torna al primo. Fuori dalla collezione, `FOR KEY` e `FOR VALUE` valgono `NULL` e una scrittura tramite il cursore non modifica il Dream. Una posizione valida può contenere `NULL`. Per distinguere i due casi si consulta `FOR POSITION`.

**Selezione e ordine.** Senza clausole il libro segue l'ordine nativo della struttura. `FILTER` applica un confronto per elemento. `ORDER` ordina la selezione. Entrambe le operazioni avvengono una sola volta. Le modifiche successive ai valori sono visibili, le nuove chiavi entrano con una nuova interrogazione. Se un altro Kernel sostituisce il ramo e la chiave scompare, `FOR KEY` conserva la chiave selezionata e `FOR VALUE` restituisce `NULL`.

```cell
FOR DREAM[1] ORDER (FOR KEY ASC);
FOR DREAM[1] FILTER (FOR VALUE[eta] >= 18) ORDER (FOR VALUE[nome] ASC, FOR VALUE[eta] DESC);
FOR DREAM[1] ORDER (DOMAIN(FOR VALUE) ASC, FOR VALUE ASC);
FOR DREAM[1] ORDER (ABS(FOR VALUE) MIDDLE);
```

#### ORDER con più criteri

`ORDER` ordina il libro del `FOR` dopo il filtro. Ogni criterio contiene un campo e una direzione esplicita. Il primo criterio ha la precedenza. Il successivo agisce solo tra gli elementi risultati pari nei precedenti. Per `ASC` e `DESC`, a parità di tutti i criteri resta l'ordine di visita iniziale. Si può aggiungere un ultimo criterio su `FOR KEY` per risolvere la parità in modo esplicito.

```cell
FOR DREAM[Tabella] FILTER (FOR VALUE[punti] >= 60) ORDER (FOR VALUE[gruppo] ASC, FOR VALUE[punti] DESC, FOR KEY ASC);
```

Qui il Kernel seleziona i punteggi da 60 in su, visita i gruppi in ordine crescente e al loro interno parte dal punteggio più alto. A parità di punteggio nel gruppo visita prima la chiave più piccola. Il cursore parte dal primo risultato.

| Campo | Valore usato dal criterio |
| --- | --- |
| `FOR KEY`, `FOR VALUE` | Chiave o valore del candidato. Con `FILTER KEY` entrambi indicano la chiave. |
| `FOR VALUE[misure][quota]` | Campo annidato, oppure `NULL` se assente. |
| `FOR POSITION`, `FOR COUNT` | Posizione e dimensione del livello durante la selezione, prima del riordino. |
| `DOMAIN(FOR KEY)`, `DOMAIN(FOR VALUE)` | Nome del dominio, oppure `NULL` per un numero libero. |
| `ABS(FOR VALUE)` | Valore assoluto o modulo. |
| `REAL(FOR VALUE)`, `IMAG(FOR VALUE)` | Parte reale o immaginaria. |

Le funzioni si applicano anche ai campi annidati. I numeri si confrontano per valore. `ASC` colloca i valori `NULL` in fondo, `DESC` in testa. Le proiezioni servono solo per stabilire l'ordine. Chiavi, domini e stimoli restano quelli originali.

**Visita dal centro.** `MIDDLE` parte dalla sequenza crescente dopo aver risolto le parità con i criteri successivi. Visita poi il centro e alterna i lati verso gli estremi. Con sette elementi visita le posizioni 4, 3, 5, 2, 6, 1, 7. Con sei parte dal centrale inferiore e visita 3, 4, 2, 5, 1, 6. Se `MIDDLE` è il secondo criterio, ogni gruppo formato dal primo ha il proprio centro.

```cell
FOR OUTPUT[7] ORDER (ABS(FOR VALUE) MIDDLE, FOR VALUE DESC);
```

Per gli stimoli `-2, 2, -1, 1, 3`, l'ordine per modulo con precedenza al positivo è `1, -1, 2, -2, 3`. La visita dal centro produce `2, -1, -2, 1, 3`. La FIFO contiene ancora i cinque stimoli nell'ordine di invio.

L'ordine resta fissato all'apertura del libro. Una successiva scrittura su un ramo vivo può cambiare il valore letto senza spostare il cursore. Su una fotografia delle FIFO anche i valori rimangono quelli acquisiti all'apertura.

Esempi per entrambi i motori sono [classifica](native/examples/for-classifica.cell), [centro della FIFO](native/examples/for-centro-fifo.cell), [centro di ogni gruppo](native/examples/for-gruppi.cell) e [componenti e domini](native/examples/for-componenti.cell).

La lettura avviene senza semaforo. Ogni scrittura segue la stessa sezione critica di una scrittura diretta nel Dream. Nessun blocco resta acquisito durante la navigazione o l'attesa. Per interrogare uno stimolo strutturato, prima depositarlo con `DREAM[1] = INPUT;`.

Gli esempi eseguibili mostrano [l'ordine dal centro](examples/for-centro.cell), [la navigazione di un albero](examples/for-albero.cell) e [la differenza tra vista e copia](examples/for-copia.cell).

#### Stato locale e attesa di un Kernel

La Cell Machine assegna gli indici dei Kernel a partire da 1 nell'ordine di dichiarazione. `KERNEL[2]` identifica il codice del secondo Kernel. Lo stato dipende dall'ambiente di esecuzione della cellula osservatrice. Si consulta in sola lettura.

| Espressione | Valore |
| --- | --- |
| `STATE` | Stato della cellula |
| `STATE(KERNEL[2])` | Stato corrente del secondo Kernel |
| `PREVIOUS STATE(KERNEL[2])` | Ultimo stato prima della transizione |
| `NEXT STATE(KERNEL[2])` | Prossimo stato previsto dalla Machine |

Un Kernel nasce in `BIRTH`, entra in `RUNNING` durante il ciclo e passa a `SLEEP` quando la Machine lo mette a riposo. `WAIT` con condizione falsa o indefinita lo porta in `WAITING`. Gli altri Kernel restano attivi. La Machine osserva i cambiamenti delle grandezze coinvolte e riprende dalla prossima istruzione quando il confronto è vero. Una condizione già vera consente di proseguire subito. Sono disponibili `==`, `!=`, `>`, `<`, `>=` e `<=`.

| Istruzione | Effetto |
| --- | --- |
| `WAIT INPUT[2] != NULL;` | Ogni valutazione estrae dalla FIFO 2 e aggiorna la cache, anche a vuoto. Quando arriva il valore lo si può rileggere da `SIGNAL[2]`. |
| `WAIT SIGNAL[2] != NULL;` | Osserva la cache. Un valore in coda diventa visibile in SIGNAL solo quando un Kernel lo legge. |
| `WAIT DREAM[pronto] == 1;` | Attende il valore scritto nel Dream condiviso. |
| `WAIT STATE(KERNEL[2]) == SLEEP;` | Attende che il secondo Kernel sia a riposo. |

#### WAIT su più sorgenti

Un solo `WAIT` può combinare confronti con `AND`, `OR` e parentesi. `AND` ha precedenza su `OR`. La Cell Machine valuta i confronti da sinistra a destra e salta quelli che non possono più cambiare l'esito. Le parentesi consentono di raggruppare alternative.

**Quando più Kernel collaborano, conviene attendere i dati nel Dream.** Il Kernel che riceve uno stimolo lo estrae dalla sua FIFO e lo deposita nel Dream condiviso. Gli altri Kernel possono consultare il dato più volte senza consumarlo. Se `NULL` è un dato valido, si può usare una chiave separata per indicare che il dato è pronto.

```cell
WAIT DREAM[sinistra] != NULL AND DREAM[destra] != NULL;
ADD DREAM[totale], DREAM[sinistra], DREAM[destra];
OUTPUT = DREAM[totale];
```

In [wait-dream.cell](examples/wait-dream.cell) due Kernel scrivono 17 e 25. Il terzo attende entrambi i valori e invia 42 a video. Se un dato torna a `NULL` prima che arrivi l'altro, il Kernel continua ad attendere. I confronti devono risultare veri nella stessa valutazione.

```cell
WAIT DREAM[abilitato] == 1 AND (DREAM[principale] != NULL OR DREAM[riserva] != NULL);
```

In [wait-alternative.cell](examples/wait-alternative.cell) l'abilitazione da sola non basta. Quando arriva la misura di riserva, il Kernel riprende e invia 18 a video.

La Machine osserva le sorgenti di tutti i confronti, anche quelle a destra degli operatori. Ogni cambiamento osservato fa rivalutare la condizione completa. Finché questa non è vera, il Kernel resta in `WAITING` e gli altri Kernel proseguono. Alla ripresa, la Machine rimuove le attese e passa all'istruzione successiva.

```cell
WAIT AVAILABLE(INPUT[1]) > 0 AND AVAILABLE(INPUT[2]) > 0;
DREAM[1] = INPUT[1];
DREAM[2] = INPUT[2];
```

`AVAILABLE` controlla la profondità delle FIFO senza estrarre stimoli. **`WAIT` non riserva i dati.** Tra la verifica e le letture un altro Kernel può consumare uno stimolo, e la lettura di una FIFO ormai vuota restituisce `NULL`. Anche il Dream può cambiare dopo la verifica. Il programmatore decide come coordinare letture e scritture. Un riferimento diretto a `INPUT` nella condizione consuma uno stimolo ogni volta che il confronto viene valutato.

Le [prove di WAIT](tests/wait.test.mjs) coprono anche le uscite di cellule diverse, come `WAIT OUTPUT(A) == 1 AND OUTPUT(B) == 2;`.

#### Sospensione e risveglio

Una cellula può eseguire più Kernel concorrenti anche quando appartiene a una trama sequenziale. Gli ordinatori stabiliscono i percorsi degli stimoli. Il Dream, le FIFO e la cache `SIGNAL` sono condivisi. Ogni Kernel ha un proprio stato, cursore, libro `FOR`, registri e scadenza di `DELAY`. La Machine C alterna i Kernel pronti a ogni istruzione. Il programma può sincronizzarli con `WAIT` senza presumere quale eseguirà per primo.

`STATE` legge lo stato della cellula. `STATE(KERNEL[2])` legge quello del Kernel con chiave numerica 2. `PREVIOUS STATE(KERNEL[2])` restituisce l'ultimo stato distinto, oppure `NULL` se manca. `NEXT STATE(KERNEL[2])` legge la previsione della Machine, che può cambiare. I due profili correnti prevedono `SLEEP` per un Kernel in `RUNNING` e `RUNNING` per un Kernel in `BIRTH`, `SLEEP` o `WAITING`. `DELAY` conserva lo stato `RUNNING`. Le verifiche ripetute di una stessa attesa lasciano invariato lo stato precedente.

Il dominio della chiave distingue `KERNEL[2]` da `KERNEL[BYTE(2)]`. Una lettura dello stato di una chiave assente restituisce `NULL`. `KERNELID` viene risolto nel Kernel che esegue l'istruzione. Per esempio, `SLEEP KERNEL[KERNELID];` interrompe il ciclo corrente.

| Istruzione | Effetto |
| --- | --- |
| `SLEEP;` | Termina il ciclo corrente e libera il libro e i registri locali. |
| `SLEEP KERNEL[2];` | Interrompe immediatamente il ciclo del secondo Kernel, anche durante `DELAY` o `WAIT`. |
| `WAKE KERNEL[2];` | Risveglia il secondo Kernel senza produrre uno stimolo o leggere le FIFO. |
| `IF NEXT STATE == SLEEP : NOT SLEEP;` | Alla prima esecuzione disabilita la proposta corrente e le successive sospensioni automatiche della cellula. |

Il primo stimolo su qualunque ingresso risveglia i Kernel in `SLEEP`. Ognuno riparte dalla prima istruzione con un contesto nuovo. I dati nel Dream e quelli ancora in coda rimangono disponibili. Per conservare una selezione prima di `SLEEP`, copiarla nel Dream.

L'interruzione è immediata dal punto di vista del programma Cell. Da quando `SLEEP KERNEL[2]` ha effetto, gli altri Kernel osservano `STATE(KERNEL[2]) == SLEEP`. Il ciclo interrotto non può più proseguire, neppure se scade il timer o diventa vera la condizione che stava aspettando. Le scritture completate nel Dream e gli stimoli già emessi restano validi. La Machine può registrare la transizione o archiviare dati internamente senza cambiare questi effetti.

Nell'esempio [sospensione.cell](examples/sospensione.cell) il secondo Kernel scrive 10 nel Dream e avvia un `DELAY` di un minuto. Il primo lo sospende e lo risveglia. Ripartendo dalla prima istruzione, il secondo Kernel trova il 10 e lo mostra subito. La scrittura di 20 dopo il vecchio timer non viene eseguita.

Durante `WAIT` la cellula resta in `RUNNING`. Il Kernel in `WAITING` conserva registri, libro e cursore. Quando la condizione diventa vera, prosegue dall'istruzione successiva. Un altro Kernel può invece eseguire `WAKE KERNEL[2];` per annullare l'attesa del secondo Kernel e riavviarlo dalla prima istruzione con un contesto nuovo. Un `WAKE` su un Kernel già in esecuzione non crea un ciclo concorrente.

La Cell Machine genera un evento `wait-alarm` in debug se la stessa attesa supera la soglia `CELL_WAIT_ALARM_MS` (30 000 ms di default, 0 per disattivarla). L'allarme lascia attiva l'attesa.

```cell
[Ricevitore](
  {Kernel:
    IF AVAILABLE(INPUT) > 0 : DREAM[0] = INPUT;
    IF DREAM[1] == NULL : DREAM[1] = 1;
    IF DREAM[1] == 1 : SLEEP;
    OUTPUT = DREAM[0];
    SLEEP;
  }
  {Kernel: WAIT STATE(KERNEL[1]) == SLEEP; DREAM[1] = 2; WAKE KERNEL[1]; SLEEP;}
)
```

Nell'[esempio di risveglio](examples/risveglio.cell) il primo Kernel conserva 42 nel Dream. Il secondo osserva il passaggio a `SLEEP` e risveglia il primo, che emette 42.

Lo stato di un singolo Kernel è distinto da quello della cellula. La politica predefinita della Machine propone il riposo della cellula quando tutti i Kernel si sono esplicitamente sospesi e non ci sono dati in coda, consegne o trasformazioni pendenti. Un Kernel può eseguire calcoli autonomi o scrivere nel Dream anche con gli ingressi vuoti. All'arrivo di uno stimolo la cellula in `SLEEP` torna in `RUNNING`. La scelta di conservare una cellula sospesa in RAM o su un altro supporto appartiene alla Machine. `STORED` non è uno stato del linguaggio.

#### RNA e sostituzione del codice

La lettura di `KERNEL[1]` restituisce una copia delle istruzioni con dominio `CELL_CODE`. Il codice è uno stimolo e può attraversare una FIFO, essere conservato nel Dream o passare attraverso un bridge. Il dominio identifica il contenuto. La decisione di eseguirlo spetta a un Kernel già presente nella destinataria.

```cell
' Nella mittente
OUTPUT = KERNEL[1];
```

```cell
' Nella destinataria
INPUT;
IF DOMAIN(SIGNAL) == CELL_CODE : KERNEL[2] = SIGNAL;
```

La verifica del dominio è facoltativa. Con una sorgente di codice fidata bastano `INPUT;` e `KERNEL[2] = SIGNAL;`. La Machine valida le istruzioni, crea il Kernel alla chiave indicata se manca e lo avvia. Se esiste già, lo sostituisce a caldo. La chiave è locale e comprende il dominio. `KERNEL[1]` e `KERNEL[BYTE(1)]` possono coesistere. Una chiave numerica distante lascia libere quelle intermedie. Leggere una chiave assente restituisce `NULL`.

In [codice.cell](examples/codice.cell) il primo Kernel invia il proprio codice. Nella destinataria lo stesso codice legge `KERNELID` uguale a 2 e produce 42. Nessuno stato di esecuzione della mittente viene trasmesso. Verificare il dominio da solo non autentica la provenienza del codice.

Un messaggio RNA può contenere il corpo di un Kernel. `OUTPUT = RNA(KERNEL[2]);` emette un oggetto con i campi `type` e `code`. Lo stato del mittente, le sue FIFO e i suoi registri locali rimangono nella cellula di origine. Ricevere il messaggio da solo non modifica la cellula. Un Kernel già presente decide se accettarlo e quale operazione compiere.

```cell
[Origine]({Kernel: OUTPUT = {"type":"RNA","version":1,"code":"OUTPUT = 42; SLEEP;"}; SLEEP;})
[Linfocita]({Kernel: INPUT; IF SIGNAL[1][version] == 1 : OUTPUT = SIGNAL; SLEEP;})
[Destinataria](
  {Kernel:
    DREAM[messaggio] = INPUT;
    WAIT STATE(KERNEL[2]) == SLEEP;
    IF DREAM[messaggio][type] == RNA : KERNEL[2] = DREAM[messaggio][code];
    SLEEP;
  }
  {Kernel: DELAY 100; SLEEP;}
)
[RETE](1..n) = (Origine),(Linfocita),(Destinataria)
= [RETE] = [VIDEO-TEXT]
```

Nell'[esempio RNA](examples/rna.cell) il filtro verifica la versione e la destinataria verifica il tipo. Sono controlli dimostrativi. Un mittente può scegliere entrambi i campi. Usa codice di provenienza fidata. Il compilatore Cell verifica la sintassi del corpo ricevuto prima di sostituire il codice precedente. Il corpo contiene istruzioni Cell separate da `;`, senza dichiarazioni di device o di trame.

L'operatore `=>+` appartiene alla composizione tra cellule e trame. Nel Kernel ricevente, `INPUT` estrae lo stimolo dalla FIFO e `SIGNAL` permette di esaminare lo stesso dato senza consumarne un altro. Per sostituire il secondo Kernel con il codice contenuto nel messaggio RNA si può scrivere

```cell
INPUT;
IF SIGNAL[1][type] == RNA : KERNEL[2] = SIGNAL[1][code];
```

Per sostituire immediatamente il secondo Kernel si usa `KERNEL[2] = SIGNAL[1][code];`. Senza `WAIT` la Machine interrompe il ciclo precedente, anche durante `DELAY` o un'attesa, e avvia il nuovo codice allo stesso indice. La sostituzione può riguardare anche il Kernel che la richiede. Le sue istruzioni successive vengono abbandonate. Le letture già effettuate e le scritture completate restano valide. Dream, cache SIGNAL, FIFO, Entanglement e altri Kernel appartengono ancora alla stessa cellula. Il nuovo codice entra nel genotipo in esecuzione e nelle successive clonazioni. Il sorgente su disco rimane invariato.

#### Trasmissione sulle uscite

Ogni connettore di uscita ha una propria coda FIFO. Quando il Kernel scrive `OUTPUT` senza specificare un connettore, usa il primo connettore di uscita della cellula. Per esempio, `OUTPUT = 10` accoda `10` soltanto alla FIFO del primo connettore.

Gli stimoli attraversano il connettore nell'ordine in cui sono stati accodati. Due invii dello stesso valore producono due stimoli distinti. Se un Kernel invia `10`, `20` e `30` sullo stesso connettore prima che inizi la consegna, la FIFO contiene ancora tutti e tre gli stimoli in quest'ordine e `OUTPUT` vale già `30`.

Per decidere se eseguire i Kernel, la Cell Machine valuta gli stimoli disponibili, le associazioni tra input e output nel `Dream` e lo stato della cellula. Considera in particolare la duplicazione, il trasferimento, l'esecuzione della Fitness e la cancellazione imminente. Quando il Dream può già fornire la risposta, la Cell Machine può evitare di rieseguire il Kernel.

Ogni Entanglement tra due cellule collega due FIFO indipendenti. Per un legame da `A` a `B`, lo stimolo parte dalla FIFO di uscita di `A` e, dopo la trasmissione, entra nella FIFO di ingresso di `B`. Ciascuna cellula mantiene le proprie code anche quando le due cellule vivono su Cell Machine differenti.

Un'uscita aperta conserva gli stimoli nella propria FIFO. Quando il Kernel collega l'uscita con `ADDRESS`, la Machine trasmette prima gli stimoli già accodati, dal più vecchio al più recente. Un connettore aperto è una condizione ordinaria. Un allarme della Machine segnala invece il raggiungimento della soglia di memoria della coda. La soglia e la strategia di intervento dipendono dalla Machine. Un allarme di questo tipo non modifica `ANOMALY` degli stimoli.

Ogni Cell Machine gestisce la capacità e il bilanciamento delle FIFO di ingresso e di uscita delle cellule che ospita. Il bilanciamento preserva l'ordine di arrivo degli stimoli in ciascuna coda.

Quando la Cell Machine clona una cellula, la copia eredita la struttura, il codice di tutti i Kernel, la Fitness e il contenuto del `Dream` al momento della duplicazione. Il clone nasce con le FIFO di ingresso e di uscita vuote e con la cache `SIGNAL` di ciascun ingresso vuota. Gli stimoli già accodati restano nella cellula originale.

Il `Dream` appartiene alla singola cellula ed è condiviso tra i suoi Kernel. Il clone ne riceve una copia indipendente. Da quel momento ogni cellula aggiorna il proprio `Dream` senza propagare le modifiche alla madre o alle altre repliche. La Cell Machine non sincronizza periodicamente i `Dream` delle cellule che lavorano in parallelo.

Il clone inizia una propria sequenza di stati. Alla nascita `STATE` vale `BIRTH` e `PREVIOUS STATE` vale `NULL`. La Cell Machine determina le successive transizioni del clone indipendentemente dalla cronologia dell'originale.

### Clonazione per parallelismo e bilanciamento degli stimoli

Quando la cellula `A` si clona in `B` per ripartire il carico, `A` continua a elaborare tutti gli stimoli già presenti nella propria FIFO di ingresso. `B` nasce con le FIFO vuote e partecipa al bilanciamento solo quando è pronta.

Da quel momento lo stesso Entanglement offre due percorsi, ciascuno con un peso. Per ogni nuovo stimolo la Cell Machine sceglie un solo percorso e consegna lo stimolo alla FIFO di ingresso della cellula selezionata. La Cell Machine adegua i pesi in base alla capacità prevista di ciascuna cellula di gestire il carico. A parità di capacità prevista, l'obiettivo è ripartire a metà il nuovo carico. Ogni FIFO conserva l'ordine degli stimoli ricevuti.

Per esempio, se la FIFO di `A` contiene già `10, 12, 45, 67` quando `B` è pronta, tutti e quattro gli stimoli restano a carico di `A`. Solo gli stimoli successivi possono essere indirizzati a `B`.

Ogni cellula elabora gli stimoli alla propria velocità. La Cell Machine misura la velocità di elaborazione di ciascuna cellula e usa le misure per ricalibrare i pesi dei percorsi dell'Entanglement per gli stimoli successivi.

Salvo i vincoli imposti dagli ordinatori programmati nelle trame, i risultati che confluiscono nella stessa FIFO escono in ordine di arrivo. La Cell Machine non ricostruisce l'ordine degli ingressi prima della distribuzione. Per esempio, se `A` riceve `10` e subito dopo `B` riceve `12`, il risultato di `B` esce per primo se raggiunge la FIFO prima di quello di `A`.

Quando il peso di un percorso scende a zero, la Cell Machine smette di indirizzarvi nuovi stimoli e può candidare la cellula all'apoptosi per inefficienza. Il peso zero da solo non determina il passaggio a `APOPTOSIS`.

#### Posizione di una cellula nella trama

Gli operatori `>+` e `+>` indicano la priorità di inserimento. La Cell Machine usa questa indicazione per assegnare all'elemento un ID logico nella trama. La posizione logica è distinta dall'ID di esecuzione della cellula e dalla direzione degli Entanglement. Senza ordinatore, la posizione predefinita per un nuovo elemento è in fondo alla collezione.

Un clone che ripartisce il carico della madre nella stessa trama condivide la sua posizione logica e lavora in parallelo con lo stesso ordinamento. Per esempio, se la madre occupa il posto 2 di una sequenza di tre elementi, anche il clone lavora al posto 2. Il posto 3 rimane invariato.

| Espressione | Effetto |
| --- | --- |
| `[somma] (1..n) =>+ (+)` | Aggiunge `(+)` in fondo alla catena solo se l'ultimo elemento non è già `(+)`. |
| `[somma] (1..n) =+> (+)` | Con l'ordinatore esplicito senza segnaposto, inserisce `(+)` come primo elemento della catena. |
| `[somma] =+> (G)` | Accoda `(G)` alla trama già dichiarata utilizzando l'ultimo ordinatore. |

Il controllo sull'ultimo elemento riguarda la cellula indicata a destra della trama. Quando invece si accoda uno stimolo a un tessuto di simboli, come in `[FilterChar] =>+() [HELLO]`, anche due simboli uguali consecutivi occupano due posti.

Gli operatori `>-` e `->` hanno lo stesso effetto. Rimuovono l'elemento dalla trama se presente. Se manca, la trama resta invariata. La rimozione non distrugge la cellula. Le forme `<+` e `<-` non hanno ancora una semantica definita.

In `[Contenitore] (n) = [Interna] >+ (Cellula)`, `>+` indica la posizione di inserimento di `(Cellula)` in `[Contenitore]`. Gli Entanglement iniziali dipendono dalla definizione di `[Contenitore]` e dal suo ordinatore. Da `>+` da solo non si può dedurre quali uscite raggiungano la cellula.

#### Innesto in una trama dichiarata

```cell
[RETE](1..(2..3,4..5),6) = (A),(B),(C),(D),(E),(F)
[RETE] (1..(2..3,4..5, +), 6) =+> (G)
```

Il segnaposto `+` indica dove inserire il ramo. Nell'[esempio eseguibile](examples/innesto.cell) G occupa il posto libero 7 e l'ordinatore diventa `1..(2..3,4..5,7),6`. A stimola B, D e G. C ed E conservano i primi due ingressi di F. G raggiunge `INPUT[3]` di F. Ripetendo l'innesto si conserva una sola G. Senza il segnaposto, la riga `[RETE] =+> (G)` applicata alla dichiarazione iniziale collocherebbe invece G dopo F.

Il segnaposto `+` può raccogliere più cellule. `=+>` inserisce in testa alla lista di quel segnaposto e `=>+` in coda. Se la lista è vuota il risultato è identico. Partendo dall'innesto di G, si possono aggiungere H e I.

```cell
[RETE] (1..(2..3,4..5, +), 6) =>+ (H)
[RETE] (1..(2..3,4..5, +), 6) =+> (I)
```

La lista locale passa da `G` a `G,H` e poi a `I,G,H`. Gli ingressi di F ricevono da C, E, I, G e H in quest'ordine di numerazione. La velocità dei rami determina l'ordine di arrivo. Se si toglie G restano I e H. Un nuovo inserimento in testa precede I, uno in coda segue H.

Per scollegare il ramo si usa lo stesso schema con `-`.

```cell
[RETE] (1..(2..3,4..5, -), 6) =-> (G)
```

La rimozione lascia disponibile la cellula G. Se G è già assente la trama rimane invariata. Il segno isolato `-` occupa un posto, mentre in `n-1` indica la distanza dall'ultimo posto. Se nell'esempio il destinatario era `n`, l'innesto mantiene F come destinatario aggiornando il riferimento a `n-1`. Il compilatore risolve queste righe prima dell'avvio dei Kernel. Il resto dello schema deve corrispondere alla trama dichiarata.

#### Ordinatori dinamici nella dichiarazione

Quando il `+` compare nella **dichiarazione** della trama, il punto di innesto rimane disponibile durante l'esecuzione. Il compilatore registra i posti iniziali e lo schema dei rami. La Cell Machine aggiorna i passaggi a ogni inserimento o distacco.

```cell
[RETE](1..+..k..2) = (A),(B)
[Generatore] =>+() [RETE]
[Rimuovi] =>-() [RETE]
```

All'inizio A è collegata a B. Il primo dato di Generatore diventa una cellula G e il percorso diventa A → G → B. Rimuovi scollega G e ripristina A → B. Lo sgancio e il riaggancio conservano le FIFO dei connettori, anche se piene. Gli stimoli già arrivati restano nella FIFO di INPUT della cellula ricevente. Quelli ancora nella FIFO di OUTPUT seguono il percorso attivo al riaggancio, in ordine di accodamento, prima dei nuovi stimoli. G rimane disponibile fino a quando la Machine ne decide il ciclo di vita.

| Forma | Significato |
| --- | --- |
| `+` | Ogni membro aggiunto occupa un ramo parallelo. Se il gruppo è vuoto quel ramo manca. |
| `+..k` | I membri aggiunti formano una sequenza. `k` è il suo ultimo elemento. |
| `+..k-d` | Inserisce prima degli ultimi `d` membri della sequenza. Se ce ne sono meno di `d`, inserisce in testa. |
| `n`, `n-1` | Ultimo e penultimo posto dell'intera trama. |
| `(+..k.)` | Il punto riporta lo stimolo al primo membro della sequenza locale. |

Per esempio, con `[RETE](1..+..k-1..2) = (A),(B)` si possono innestare cellule per nome.

```cell
[RETE] =>+ (G)
[RETE] =>+ (H)
[RETE] =>+ (I)
[RETE] =>+ (J)
[RETE] =>-()
[RETE] =>-(G)
```

| Dopo l'operazione | Sequenza con `k-1` |
| --- | --- |
| Inserimento di G | G |
| Inserimento di H | H → G |
| Inserimento di I | H → I → G |
| Inserimento di J | H → I → J → G |
| `=>-()` | H → I → G |
| `=>-(G)` | H → I |

Con `k-2` gli stessi quattro inserimenti producono I → J → H → G. L'operatore `=>-()` scollega il membro alla posizione relativa di coda (`k-2` in questo esempio). L'operatore `=->()` scollega il membro in testa, alla posizione 1 della sequenza dinamica. Se la sequenza è vuota, entrambe le operazioni la lasciano invariata. Una rimozione per nome scollega il membro da tutti i suoi percorsi. A runtime si può scrivere `[Rimuovi] =>-(G) [RETE]` per effettuare il distacco all'arrivo dello stimolo.

```cell
[RETE](1..(2..+..k..3,4..+..k-1..5)..6) = (A),(B),(C),(D),(E),(F)
[RETE] =>+ (G)
[RETE] =>+ (H)
[RETE] =>+ (I)
```

Il primo ramo percorre A → B → G → H → I → C → F. Il secondo percorre A → D → H → I → G → E → F. G, H e I hanno ciascuna un solo Dream e gli stessi Kernel sui due percorsi. Ogni passaggio ha i suoi connettori. In F il tratto `..6` serializza gli arrivi.

Se si inserisce anche J e poi si scollega esplicitamente G, entrambi i tratti dinamici contengono H → I → J. Tra `k` e `k-1` prevale `k-1` perché `k` ha offset zero. Le due operazioni seguenti sono alternative e partono dalla stessa sequenza.

| Operazione | Posizione | Cellula scollegata da entrambi i rami | Sequenza residua |
| --- | --- | --- | --- |
| `[RETE] =>-()` | `k-1` | I | H → J |
| `[RETE] =->()` | `1` | H | I → J |

**Precedenza tra offset diversi.** Quando più rami condividono le cellule dinamiche, `=>-()` usa il **maggiore** degli offset `d` presenti in `k-d`, indipendentemente dall'ordine di dichiarazione. Il compilatore e la Cell Machine individuano la cellula una sola volta nella sequenza che ha quell'offset e la scollegano da tutti i rami. Ogni ramo conserva l'ordine dei membri rimasti.

```cell
[RETE](1..(2..+..k-1..3,4..+..k-2..5)..6) = (A),(B),(C),(D),(E),(F)
[RETE] =>+ (G)
[RETE] =>+ (H)
[RETE] =>+ (I)
[RETE] =>+ (J)
[RETE] =>-(H)
[RETE] =>-()
```

Dopo il distacco di H entrambi i tratti dinamici percorrono I → J → G. Il ramo con `k-1` indica J e quello con `k-2` indica I. Prevale 2, quindi l'ultima istruzione scollega I da entrambi. Restano i percorsi A → B → J → G → C → F e A → D → J → G → E → F. La stessa scelta vale se il distacco è attivato da uno stimolo con `[Rimuovi] =>-() [RETE]`.

Con `[RETE](1..(2..3,4..5,+),6)` F riceve invece da C ed E su due ingressi indipendenti. Il ramo vuoto non crea un passaggio diretto A → F. Aggiungendo G si apre il percorso A → G → F sul terzo ingresso di F.

Con Cell 0.4.0-rc.1, C e Node.js accettano anche `=+>()` per trasformare uno stimolo in una cellula e inserirla in testa. Le parentesi vuote distinguono la conversione di un dato dall'innesto di una cellula già dichiarata. La conversione consuma `NULL` senza creare un membro. Un dato ordinario viene copiato in `DREAM[0]` della nuova cellula, che lo restituisce a ogni attivazione.

```cell
[Generatore]({Kernel: OUTPUT = 10; OUTPUT = NULL; OUTPUT = 20; OUTPUT = 30; SLEEP;})
[A]({Kernel: INPUT; OUTPUT = 0; SLEEP;})
[B]({Kernel: OUTPUT = INPUT; SLEEP;})
[Rete](1..+..k..2) = (A),(B)
[Generatore] =+>() [Rete] = [VIDEO-TEXT]
```

Nell'[esempio di inserimento in testa](native/examples/innesto-testa.cell) i percorsi tra A e B sono prima `10`, poi `20 → 10`, infine `30 → 20 → 10`. Si vede tre volte `10`. Sostituendo `=+>()` con `=>+()` si vede `10`, poi `20`, poi `30`. Il posto di coda cambia a ogni inserimento.

Un segnaposto scritto solo nella riga di modifica individua un punto del percorso iniziale. Nell'[esempio con due innesti](native/examples/innesti-multipli.cell) si aggiunge G tra B e C, poi H tra A e B. I riferimenti ai vicini iniziali restano validi. Si ottiene A → H → B → G → C → D. La stessa regola vale in discesa, dove la testa è il primo posto incontrato nel verso di percorrenza.

Si possono eseguire [innesto-dinamico.cell](examples/innesto-dinamico.cell) per vedere tre innesti da stimoli e [innesto-offset.cell](examples/innesto-offset.cell) per verificare il distacco di J con `k-1`.

#### Innesto tra due posti consecutivi

```cell
[RETE](1..n) = (A),(B),(C),(D)
[RETE](1..2..+..3..4) =+> (G)
[RETE](1..2..+..n-1..n) =>+ (H)
```

Il primo innesto sostituisce il passaggio B → C con B → G → C. Il compilatore conserva i riferimenti ai posti originali 3 e 4 contando dalla fine. L'ordinatore interno diventa `1..2..n-1..n`. Il tratto da 2 a `n-1` attraversa tutte le cellule inserite.

| Operazione | Percorso | `n-1` | `n` |
| --- | --- | --- | --- |
| Dichiarazione | A → B → C → D | 3, C | 4, D |
| Inserimento di G | A → B → G → C → D | 4, C | 5, D |
| Inserimento di H in coda al segnaposto | A → B → G → H → C → D | 5, C | 6, D |

Si può ripetere lo schema originale `1..2..+..3..4` oppure scrivere la coda relativa. Con `=+>` H precederebbe G. La riga `[RETE](1..2..-..3..4) =-> (G)` lascia il percorso A → B → H → C → D. La stessa regola vale in discesa, con testa e coda riferite al verso di percorrenza.

Nell'[esempio eseguibile](examples/innesto-sequenziale.cell) ogni cellula controlla il valore ricevuto prima di emettere il successivo. Il video mostra 6 quando lo stimolo attraversa nell'ordine A, B, G, H, C e D.

#### Una cellula condivisa da più rami

```cell
[RETE](1..(2,3)..4) = (A),(B),(C),(D)
[RETE](1..(2..+,3..+)..4) =+> (G)
```

I due segnaposto indicano la stessa cellula G. Il compilatore la inserisce una sola volta nella trama. B e C lavorano in parallelo e ciascuna invia il proprio risultato a G. I due tratti `..+` convergono su un solo ingresso FIFO. G elabora uno stimolo alla volta in ordine di arrivo e passa ogni risultato a D. I rami privi del segnaposto proseguono senza attraversare G.

Nell'[esempio eseguibile](examples/innesto-condiviso.cell) C arriva prima di B. G elabora 3 e poi 2. Scambiando i ritardi si inverte l'ordine di arrivo. La riga `[RETE](1..(2..-,3..-)..4) =-> (G)` ripristina i percorsi originali.

Per avere due ingressi indipendenti su G, nella seconda riga si può scrivere `[RETE](1..(2,3),+..4) =+> (G)`. In questa variante B raggiunge `INPUT[1]` e C raggiunge `INPUT[2]`. Il Kernel deve leggere i rispettivi ingressi.

#### Somma distribuita

La Cell Machine tende a clonare raramente una cellula come `(+)` di propria iniziativa. Chi programma la trama deve comunque tenere conto della clonazione, soprattutto quando la richiede con `CLONE`. Se due copie lavorano in parallelo su Cell Machine diverse, ciascuna accumula un totale parziale nel proprio `Dream`.

Le uscite dei cloni confluiscono già nell'uscita della trama nell'ordine in cui i cloni restituiscono i risultati. La trama esterna può elaborare questi stimoli con una sola cellula finale.

```cell
[sommatoria] (1..n) = [somma] >+ (+)
```

Qui `[somma]` e `(+)` occupano rispettivamente il primo e il secondo posto di `[sommatoria]`. L'ordinatore `(1..n)` collega in sequenza i due posti. Con `(n)` i posti sarebbero in parallelo. I cloni interni a `[somma]` lavorano alla posizione delle rispettive madri. La cellula finale riceve gli stimoli emessi da `[somma]`, compresi gli eventuali totali progressivi.

In questo esempio il Kernel della cellula finale può bloccare la propria clonazione con `IF NEXT STATE == CLONING : NOT CLONE;`. Il Kernel di ciascun accumulatore può verificare `STATE == BIRTH` e azzerare il valore di uscita nel proprio `Dream` per partire da zero anche quando nasce da un clone. Entrambe le scelte dipendono dalla funzione programmata nei Kernel.

Il compilatore risolve queste priorità durante la composizione della trama, prima di applicare l'ordinatore. Per modificare un Entanglement in esecuzione si usa `ADDRESS`.

### Aritmetica del Kernel, tipi e domini

Il **dominio** è il vincolo che il programma impone a uno stimolo con un cast. La **rappresentazione** è il formato che la Cell Machine usa per conservarlo. Un intero libero come `255` può occupare un solo byte nella FIFO e crescere a `256` alla somma successiva. Lo stimolo `BYTE(255)` conserva il vincolo a 8 bit e sommando 1 torna a `BYTE(0)`.

Il dominio segue lo stimolo attraverso `OUTPUT`, FIFO, bridge, `INPUT`, `SIGNAL`, registri e Dream. Una scrittura sostituisce il valore e il dominio precedenti. Il Dream distingue le risposte apprese per `255` e `BYTE(255)`, anche se il confronto numerico li considera uguali. L'esempio [domini.cell](examples/domini.cell) invia due volte entrambi gli stimoli allo stesso Kernel e visualizza nell'ordine `0`, `256`, `0`, `256`.

#### Scelta del dominio del risultato

| Operandi | Risultato | Esempio |
| --- | --- | --- |
| Entrambi liberi | Libero | `255 + 1` dà `256` |
| Un dominio esplicito e un valore libero | Conserva il dominio esplicito | `BYTE(255) + 1` dà `BYTE(0)` |
| Due domini espliciti uguali | Conserva il dominio comune | `BYTE(0) - BYTE(1)` dà `BYTE(255)` |
| Due domini espliciti differenti | Libero fino al prossimo cast | `BYTE(250) + INT(1000)` dà `1250` |

La tabella usa la notazione matematica. Nel Kernel le operazioni si scrivono come istruzioni distinte.

```cell
[Domini]({Kernel:
  DREAM[0] = BYTE(250);
  DREAM[1] = INT(1000);
  ADD DREAM[0], DREAM[1];
  OUTPUT = DREAM[0];
  DREAM[0] = BYTE(DREAM[0]);
  OUTPUT = DREAM[0];
})
```

Il primo stimolo è libero e vale `1250`. Il secondo è `BYTE(226)`. In una forma a tre operandi contano soltanto i due valori sorgente. Il vecchio dominio della destinazione viene sostituito.

#### Primitive aritmetiche

| Istruzione | Operazione |
| --- | --- |
| `ADD DREAM[0], 1;` | Aggiunge 1 al valore corrente. |
| `SUB DREAM[0], 2;` | Sottrae 2 dal valore corrente. |
| `MUL DREAM[1], DREAM[0], 3;` | Scrive il triplo in posizione 1. |
| `DIV DREAM[2], 10, 3;` | Scrive la frazione esatta 10/3. |
| `MOD DREAM[3], -7, 3;` | Scrive il resto −1, con il segno del dividendo. |
| `NEG DREAM[4], DREAM[3];` | Cambia il segno e scrive 1. |

Le cinque primitive binarie accettano `OP destinazione, destra;` oppure `OP destinazione, sinistra, destra;`. Nella forma breve la destinazione fornisce il primo valore. `NEG destinazione;` cambia il segno sul posto e conserva il dominio. La destinazione può essere una posizione del Dream oppure un registro locale già dichiarato, per esempio `@x`. Le sorgenti vengono lette da sinistra a destra. Ogni lettura di `INPUT` consuma uno stimolo. Per pubblicare un risultato si usa `OUTPUT`.

La divisione libera conserva il risultato esatto. Quando il decimale è finito la Machine può rappresentarlo direttamente, altrimenti mantiene la frazione ridotta. Dopo `DIV DREAM[0], 10, 3;` e `MUL DREAM[0], 3;` si ottiene esattamente `10`. Divisione e resto per zero conservano il dividendo, gli associano un'anomalia e lasciano proseguire il Kernel.

#### Anomalie dello stimolo

`ANOMALY(dato)` restituisce `NULL` oppure un riferimento allo stack delle anomalie che il dato porta con sé. Ogni nuova anomalia si inserisce in cima, anche quando si ripetono la stessa operazione e gli stessi operandi. `ANOMALY(dato)[1]` restituisce la voce più recente, `[2]` la precedente e così via. Oltre il fondo dello stack la lettura restituisce `NULL`. Consultare una voce lascia intatto lo stack.

| Campo della voce | Significato |
| --- | --- |
| `[code]` | Causa, per esempio `DIVISION_BY_ZERO` o `MODULO_BY_ZERO`. |
| `[operation]` | Operazione che ha prodotto l'anomalia, per esempio `DIV` o `MOD`. |
| `[cell]`, `[kernel]` | Nome della cellula e indice del Kernel, se l'anomalia nasce durante l'esecuzione di un Kernel. |
| `[left]`, `[right]` | Valori e domini degli operandi al momento dell'operazione. Le voci precedenti restano nello stack del risultato. |

Quando due percorsi confluiscono, la Machine conserva una volta sola ciascun evento che i due rami hanno ereditato prima di separarsi. Due operazioni eseguite indipendentemente generano sempre due voci. Fra rami indipendenti, la Machine presenta prima il ramo sinistro, poi il destro e infine la storia comune. Un'eventuale nuova anomalia dell'operazione corrente viene sempre in cima.

Nell'esempio [anomalie.cell](examples/anomalie.cell), `Origine` divide 10 per zero. `Calcolo` aggiunge 5 e divide nuovamente per zero. La cellula `Esamina` recupera i dividendi 15 e 10 con `ANOMALY(DREAM[0])[1][left]` e `ANOMALY(DREAM[0])[2][left]`. Dopo `CLEAR ANOMALY(DREAM[0]);` mostra il valore 15.

```cell
[Controllo]({Kernel:
  DIV DREAM[1], 10, 0;
  ADD DREAM[1], 5;
  IF ANOMALY(DREAM[1]) != NULL : OUTPUT = ANOMALY(DREAM[1])[1][code];
  DREAM[2] = ANOMALY(DREAM[1]);
  CLEAR ANOMALY(DREAM[1]);
  OUTPUT = DREAM[1];
})
```

Il primo stimolo è `DIVISION_BY_ZERO`, il secondo è 15. Il riferimento salvato in `DREAM[2]` resta valido. `CLEAR ANOMALY` rimuove il riferimento dalla sola destinazione, conservandone valore e dominio. Può agire anche su un registro, per esempio `CLEAR ANOMALY(@x);`.

Un'operazione successiva conserva le cause degli operandi anche quando riesce. Il riferimento accompagna il dato nelle FIFO e in `SIGNAL`. `ANOMALY(INPUT)` consuma uno stimolo, mentre `ANOMALY(SIGNAL)` consulta l'ultimo letto. Per un ingresso anomalo la Machine esegue il Kernel senza sostituire la risposta appresa per la stessa chiave.

#### Domini numerici nella Machine C17 e in Node.js

Il profilo nativo 0.4.0-rc.1 usa gli stessi nomi di dominio del compilatore Node.js. Gli esempi [numeri.cell](native/examples/numeri.cell) e [precisione.cell](native/examples/precisione.cell) verificano i due motori sullo stesso sorgente. Il tag 0.3.0 conserva il comportamento della versione pubblicata.

- `ADD SUB MUL DIV MOD` accettano la forma a tre operandi oppure la forma breve che legge anche la destinazione. `NEG NOT ABS REAL IMAG CONJ` possono operare sul posto. L'indice della destinazione viene risolto una sola volta prima degli operandi.
- Senza dominio esplicito il calcolo conserva il valore esatto, anche oltre 64 bit. `DIV DREAM[1], 1, 3;` produce `1/3`. `MUL DREAM[1], 3;` torna a `1`. La conversione a un intero tronca verso zero prima del riporto.
- Con un solo dominio esplicito o due domini uguali il risultato aritmetico lo conserva quando rappresentabile. Con due domini espliciti diversi il risultato è libero. `ADD DREAM[1], BYTE(255), INT8(1);` produce `256` e `DOMAIN(DREAM[1])` restituisce `NULL`. Il programmatore può applicare un nuovo cast.
- `EQ NE LT LE GT GE` confrontano i valori numerici. `EQ DREAM[2], BYTE(1), INT(1);` produce `TRUE` anche se le due chiavi di una dictionary restano distinte. Per i complessi sono definiti solo uguaglianza e disuguaglianza. Gli altri confronti restituiscono `NULL`.
- `AND OR XOR SHL SHR ROL ROR` si applicano agli interi secondo le convenzioni descritte sotto. La larghezza delle rotazioni viene dall'operando sinistro. `DURATION` conserva un numero intero di unità temporali. L'orologio C continua a usare turni logici.
- `DIV` e `MOD` con divisore zero conservano il dividendo e aggiungono un evento ad `ANOMALY`. Una conversione trasporta lo stack. Quando due rami riportano la stessa anomalia, il suo evento compare una sola volta. In C il campo `cell` è l'indice dell'istanza. I nomi sorgente restano esterni al Genome.

Il limite operativo del profilo C è 10 000 caratteri per scalare e 33 000 posizioni per uno spostamento. L'aritmetica esatta usa [imath](native/imath/LICENSE). Un risultato fuori intervallo in FLOAT, DOUBLE o CHAR e un decimale periodico in DECIMAL conservano il primo operando e aggiungono OUT_OF_RANGE nei due motori di sviluppo. I due motori segnalano una rotazione di un letterale libero. Se il dominio mancante si scopre soltanto a runtime, il profilo C registra INVALID_OPERAND e Node.js emette una diagnostica. Usare un cast intero prima della rotazione.


| Cast | Regola |
| --- | --- |
| `BIT(x)`, `BYTE(x)` | Interi senza segno a 1 e 8 bit. |
| `INT(x)`, `UINT(x)` | Interi a 32 bit con e senza segno. |
| `INT8(x)`, `INT16(x)`, `INT32(x)`, `INT64(x)` | Interi con segno in complemento a due. |
| `UINT8(x)`, `UINT16(x)`, `UINT32(x)`, `UINT64(x)` | Interi senza segno. |
| `FLOAT(x)`, `DOUBLE(x)` | Virgola mobile binaria a 32 e 64 bit. Un risultato non finito produce OUT_OF_RANGE nel profilo di sviluppo. |
| `DECIMAL(x)` | Decimale esatto finito. Una divisione periodica produce OUT_OF_RANGE nel profilo di sviluppo. |
| `RATIONAL(x)`, `RATIONAL(a,b)` | Razionale esatto, anche per divisioni periodiche. |
| `BOOL(x)` | Zero dà `FALSE`, ogni altro numero dà `TRUE`. |
| `CHAR(x)` | Simbolo Unicode ottenuto da un codice scalare valido o da un singolo simbolo come `CHAR('A')`. |
| `IMAGINARY(b)` | Numero immaginario puro con coefficiente b. |
| `COMPLEX(a,b)` | Numero complesso con parte reale a e coefficiente immaginario b. |

I domini interi troncano verso zero e applicano l'aritmetica modulare alla larghezza scelta. Il nome del cast identifica il dominio, quindi `BYTE` e `UINT8` hanno la stessa larghezza e sono domini distinti. I letterali decimali, esadecimali (`0xFF`) e binari (`0b1`) sono liberi. Per imporre il dominio si scrive ad esempio `BYTE(0xFF)`. I cast accettano letterali, registri e letture di connettori o Dream. Per applicare più cast in sequenza si usano passaggi separati.

#### Logica e operazioni binarie

`AND`, `OR` e `XOR` operano sui valori logici e sui singoli bit degli interi. Accettano le stesse forme a due o tre operandi di `ADD`. La forma breve di `NOT` modifica la destinazione sul posto. L'istruzione `NOT CLONE` disabilita la clonazione automatica per tutta la vita della cellula.

| Istruzione | Risultato in `DREAM[0]` |
| --- | --- |
| `AND DREAM[0], TRUE, FALSE;` | `FALSE` |
| `AND DREAM[0], 12, 10;` | `8` |
| `OR DREAM[0], 8, 3;` | `11` |
| `XOR DREAM[0], 12, 5;` | `9` |
| `NOT DREAM[0], TRUE;` | `FALSE` |
| `NOT DREAM[0], BYTE(5);` | `BYTE(250)` |
| `NOT DREAM[0], 5;` | `-5` |

`NOT` inverte tutti i bit di un dominio intero esplicito, compreso `BIT`. Su un numero libero cambia il segno come `NEG`, indipendentemente dallo spazio occupato in FIFO. Anche sui razionali, sui decimali e sui complessi cambia il segno.

`SHL` e `SHR` spostano i bit verso sinistra e destra. Lo spostamento a destra estende il segno nei valori negativi. `ROL` e `ROR` ruotano i bit e richiedono un dominio intero esplicito che stabilisca la larghezza. Il conteggio è un intero non negativo. Le rotazioni lo riducono modulo la larghezza. Il risultato conserva il dominio del valore spostato.

```cell
SHL DREAM[0], 255, 1;
SHL DREAM[1], BYTE(255), 1;
ROL DREAM[2], BYTE(129), 1;
```

Le tre posizioni contengono rispettivamente `510`, `BYTE(254)` e `BYTE(3)`.

#### Confronti e consultazione del dominio

| Primitiva | Condizione equivalente |
| --- | --- |
| `EQ`, `NE` | `==`, `!=` |
| `GT`, `LT` | `>`, `<` |
| `GE`, `LE` | `>=`, `<=` |

Una primitiva di confronto scrive un `BOOL` oppure `NULL` se il confronto è indefinito. `IF`, `?` e `WAIT` usano gli stessi operatori. Solo un confronto vero esegue il ramo o conclude l'attesa.

```cell
GT DREAM[grande], INPUT, 100;
IF DREAM[grande] == TRUE : OUTPUT = SIGNAL;
? DOMAIN(SIGNAL) == BYTE : OUTPUT = 1;
```

`DOMAIN` restituisce il dominio esplicito o `NULL` per un valore libero. `DOMAIN(INPUT)` consuma uno stimolo. `DOMAIN(SIGNAL)` consulta l'ultimo stimolo letto senza estrarne un altro.

#### Numeri immaginari e complessi

Le componenti possono includere frazioni esatte, per esempio `COMPLEX(RATIONAL(1,3),RATIONAL(2,5))`. La somma di due immaginari puri conserva `IMAGINARY`. Il prodotto e il quoziente fra due immaginari puri restituiscono un reale libero. La somma di un immaginario puro e di un reale libero diverso da zero produce un complesso libero.

```cell
MUL DREAM[0], IMAGINARY(3), IMAGINARY(2);
ADD DREAM[1], IMAGINARY(3), 2;
REAL DREAM[2], DREAM[1];
IMAG DREAM[3], DREAM[1];
CONJ DREAM[4], DREAM[1];
ABS DREAM[5], COMPLEX(3,4);
```

I risultati sono `-6`, `2+3i`, `2`, `3`, `2-3i` e `5`. `CONJ` cambia il segno della sola componente immaginaria. `ABS` restituisce il modulo esatto quando è razionale e usa `DOUBLE` per una radice irrazionale.

L'uguaglianza confronta le due componenti. Un reale partecipa al confronto con componente immaginaria zero. Se almeno un operando è complesso o immaginario, i confronti ordinati restituiscono `NULL`, anche quando la componente immaginaria vale zero. Nell'esempio [complessi.cell](examples/complessi.cell) la cellula legge una volta `INPUT`, rileva il confronto indefinito e usa `SIGNAL` per calcolare il modulo da confrontare con la soglia.

#### Primitiva ADD e cellula (+)

La libreria [system.cell](library/system.cell) definisce la cellula `(+)` in Cell.

```cell
[+](
  {Dream: 0 = 0;}
  {Kernel:
    READ INPUT valore;
    ADD DREAM[0], @valore;
    OUTPUT = DREAM[0];
    SLEEP;
  }
)
```

`READ INPUT valore` consuma lo stimolo sul connettore che ha attivato il ciclo e lo salva nel registro locale. `ADD` aggiorna il totale. `OUTPUT` pubblica il risultato. Il genotipo contiene tre istruzioni distinte, osservabili separatamente in debug. Una futura strategia di Fitness potrà valutare le variazioni di questa sequenza.

| Istruzione | Effetto |
| --- | --- |
| `ADD DREAM[0], @valore;` | Aggiunge il registro al totale nel Dream. |
| `ADD DREAM[totale], INPUT;` | Consuma il primo ingresso e lo aggiunge al totale. |
| `ADD @x, 2, 3;` | Scrive 5 nel registro già dichiarato con `ADD STREAM x;`. |
| `ADD DREAM[2], DREAM[1], 10;` | Scrive in posizione 2 la somma del valore in posizione 1 e di 10. |

Con due operandi la destinazione è anche il primo addendo. Con tre operandi i due addendi sono espliciti. La somma accetta interi e decimali con punto, anche negativi. Un accumulatore vuoto parte da zero. Un secondo addendo nullo lascia invariata la destinazione. La forma precedente `DREAM[0] = DREAM[0] + INPUT;` viene compilata come `ADD DREAM[0], DREAM[0], INPUT;`. L'istruzione storica `ADD INPUT` rimane leggibile per compatibilità.

### Trasferimento e apoptosi

Il trasferimento su un'altra Cell Machine inizia con una clonazione. Gli Entanglement della cellula trasferita restano attivi. Quando un legame collega cellule su macchine diverse, le Cell Machine gestiscono un bridge che trasmette gli stimoli dalla FIFO di uscita alla FIFO di ingresso. Il bridge è trasparente al programma Cell, che usa gli stessi riferimenti e connettori come in un unico ambiente di esecuzione.

La continuità dei legami è indipendente dalla gestione degli stimoli già accodati. Il programma sceglie, in base al compito della cellula, se trasferire al clone gli stimoli ancora in attesa nelle FIFO di ingresso.

- **Se l'originale resta attiva**, può continuare a elaborare le proprie code. Il clone riceve gli stimoli attraverso gli Entanglement del nuovo contesto.
- **Se l'originale deve ritirarsi**, il programma prepara i collegamenti quando i rispettivi indirizzi sono ancora disponibili. Può conservarli nel Dream prima di scollegarli. `NEXT STATE == APOPTOSIS` permette un ultimo intervento prima dell'isolamento. Quando `STATE == APOPTOSIS` la cellula non riceve più lavoro e gli indirizzi dei suoi legami non sono più visibili. Il trasporto completa le uscite già affidate alle FIFO. La Machine ritira definitivamente la cellula quando le uscite sono vuote.

#### Trasferimento programmabile delle FIFO

```cell
OUTPUT[2] = INPUT[1];
```

La lettura estrae **un solo stimolo** dalla testa di `INPUT[1]` e aggiorna `SIGNAL[1]`. La scrittura ne accoda una copia indipendente in `OUTPUT[2]` con dominio, struttura e anomalie. La destinazione dipende dall'entanglement di uscita. Si usano le normali istruzioni di Cell, anche quando il trasporto passa per un bridge.

Per trasferire un lotto, un solo Kernel deve consumare quella FIFO per la durata del trasferimento. Si legge `AVAILABLE` una volta e si conserva il numero di elementi rimasti nel Dream. Ecco un Kernel con uscita 2 già predisposta e un lotto per cellula.

```cell
NOT APOPTOSIS;
IF DREAM[restano] == NULL : DREAM[restano] = AVAILABLE(INPUT[1]);
IF DREAM[restano] == 0 : SLEEP;
OUTPUT[2] = INPUT[1];
SUB DREAM[restano], 1;
IF DREAM[restano] == 0 : SLEEP;
```

Il Kernel riparte ciclicamente finché il contatore raggiunge zero. Se all'inizio ci sono 10, 12 e 45, un 67 arrivato dopo la misura rimane in ingresso. Anche uno stimolo di dominio `NULL` conta come un posto. Il conteggio non prenota i dati. Un altro Kernel che consumasse la stessa FIFO cambierebbe il contenuto del lotto. Per un lotto successivo il programma deve reimpostare il contatore, per esempio con `CLEAR DREAM[restano]` quando decide di avviarlo.

In [trasferisci-fifo.cell](examples/trasferisci-fifo.cell) il terzo arrivo avvia il trasferimento. Il video mostra 10, 20 e 30 in quest'ordine.

Per un singolo stimolo già disponibile, con uscita 2 predisposta, si può programmare l'inoltro durante la preparazione.

```cell
IF NEXT STATE == APOPTOSIS : OUTPUT[2] = INPUT[1];
```

Questo controllo da solo non svuota l'ingresso. Se la FIFO fosse vuota invierebbe `NULL`. Per completare più cicli prima del ritiro, il programma può eseguire `NOT APOPTOSIS` e richiedere esplicitamente `APOPTOSIS` solo dopo aver gestito gli ingressi e i collegamenti.

### Repliche e interruzioni della comunicazione

Le Cell Machine riconoscono le repliche dalla firma identificativa ereditata a ogni clonazione. La firma è l'ID della cellula di origine e si conserva anche quando si clona un clone. Ogni replica riceve inoltre un proprio ID locale di esecuzione. Entrambi gli identificativi sono interni alle Cell Machine e invisibili al programma Cell.

Ogni clonazione crea una nuova cellula, anche quando la destinazione ospita già una replica con la stessa firma. La nuova cellula nasce in `BIRTH` con una copia del `Dream` della sorgente, le FIFO vuote e la cache `SIGNAL` vuota. Durante la clonazione la replica precedente rimane disponibile e può continuare a elaborare stimoli. Solo a clonazione completata la nuova replica può sostituirla.

La logica dei Kernel determina se la replica precedente continua a lavorare insieme alla nuova per ripartire il carico. Se dopo la sostituzione la replica precedente rimane inutilizzata, la Cell Machine la porta automaticamente in apoptosi (`APOPTOSIS`). Si applicano le regole di gestione delle FIFO descritte in «Trasferimento e apoptosi». I Kernel possono leggere lo stato e reagire alla transizione, mentre la Cell Machine gestisce il cambiamento di stato.

Se la Cell Machine di destinazione diventa irraggiungibile, gli stimoli in attesa di trasmissione restano nella FIFO di uscita del mittente. La Cell Machine può attendere il ripristino del collegamento oppure cercare su altre Cell Machine una replica disponibile con la stessa firma. Il passaggio è trasparente al programma Cell.

Per esempio, una cellula che calcola il fattoriale può essere presente su tre Cell Machine. Una sola copia è in `RUNNING` e le altre due restano in attesa. Se il collegamento con la copia attiva si interrompe mentre una delle macchine sta creando una nuova replica, su quella macchina può ancora subentrare la replica precedente.

### Lettura dello stato

Ogni cellula nasce in `BIRTH` e ha un solo stato corrente alla volta. La Cell Machine determina le transizioni. Tutti i Kernel della cellula possono consultare in sola lettura le tre espressioni seguenti.

| Espressione | Valore |
| --- | --- |
| `PREVIOUS STATE` | Stato immediatamente precedente a quello corrente. |
| `STATE` | Stato corrente. |
| `NEXT STATE` | Prossimo stato previsto dalla Cell Machine. |

La Cell Machine in esecuzione definisce le costanti enumerative numeriche degli stati. Ogni versione della Cell Machine può introdurre ulteriori stati. I Kernel possono confrontare le costanti disponibili con ciascuna delle tre espressioni.

| Costante | Significato |
| --- | --- |
| `BIRTH` | Nascita della cellula |
| `RUNNING` | Esecuzione ordinaria |
| `SLEEP` | Riposo |
| `WAITING` | Kernel sospeso da una condizione di attesa |
| `CLONING` | Clonazione |
| `MIGRATION` | Trasferimento |
| `FITNESS` | Esecuzione della Fitness |
| `APOPTOSIS` | Eliminazione programmata |

Negli esempi i puntini indicano l'istruzione da eseguire quando la condizione è vera.

```cell
IF STATE == APOPTOSIS : ...
IF STATE == CLONING : ...
IF STATE == MIGRATION : ...
IF PREVIOUS STATE == FITNESS : ...
IF NEXT STATE == MIGRATION : ...
```

`PREVIOUS STATE` restituisce `NULL` finché la cellula non ha avuto uno stato precedente. `NEXT STATE` restituisce `NULL` ogni volta che la Cell Machine non ha ancora previsto la prossima transizione, anche durante l'esecuzione.

Durante `CLONING`, il Kernel può consultare `NEXT STATE` per conoscere lo scopo della clonazione, se la Cell Machine ha già previsto il passaggio successivo. Per esempio, nella sequenza `CLONING` → `FITNESS`, durante la clonazione `STATE` vale `CLONING` e `NEXT STATE` vale `FITNESS`. Dopo il passaggio, `PREVIOUS STATE` vale `CLONING` e `STATE` vale `FITNESS`. Una clonazione può anche precedere un trasferimento (`MIGRATION`) o un'apoptosi (`APOPTOSIS`).

### Trasformazioni avviate dal Kernel

La Cell Machine può avviare autonomamente una trasformazione in base alle metriche che raccoglie. Un Kernel può anche impartire un'istruzione diretta alla Cell Machine. In questo caso la Cell Machine prepara la cellula alla trasformazione indicata senza attendere che le metriche soddisfino i criteri automatici.

| Istruzione del Kernel | Operazione da preparare | Stato durante l'operazione |
| --- | --- | --- |
| `CLONE` | Clonazione della cellula | `CLONING` |
| `APOPTOSIS` | Eliminazione programmata della cellula | `APOPTOSIS` |
| `FITNESS` | Esecuzione della Fitness della cellula | `FITNESS` |

La Cell Machine gestisce le transizioni anche quando l'iniziativa parte dal Kernel. `STATE`, `PREVIOUS STATE` e `NEXT STATE` restano di sola lettura. L'esecuzione dell'istruzione avvia la preparazione e non implica che lo stato sia già cambiato alla lettura successiva.

La posizione distingue le istruzioni dalle costanti di stato. Per esempio, nella riga seguente `FITNESS` è la costante confrontata con lo stato precedente e `APOPTOSIS` è l'istruzione da eseguire se la condizione è vera.

```cell
IF PREVIOUS STATE == FITNESS : APOPTOSIS;
```

#### Direttive NOT persistenti

Una direttiva `NOT` su una transizione diventa attiva **quando il Kernel la esegue per la prima volta**. Vale per tutta la cellula, compresi gli altri Kernel, e resta attiva fino alla fine della sua vita. Un ramo `IF` mai eseguito non cambia le decisioni della Machine. Ripetere una direttiva già attiva non ne cambia l'effetto.

| Direttiva | Decisione automatica disabilitata | Istruzione esplicita ancora disponibile |
| --- | --- | --- |
| `NOT CLONE;` | Creare una replica per distribuire il lavoro | `CLONE;` |
| `NOT FITNESS;` | Avviare la Fitness | `FITNESS;` |
| `NOT APOPTOSIS;` | Portare la cellula in apoptosi | `APOPTOSIS;` |
| `NOT SLEEP;` | Sospendere la cellula per inattività | `SLEEP;` nel Kernel |

La regola riguarda le scelte automatiche della Machine. Non impedisce il passaggio iniziale da `BIRTH` a `RUNNING`, un risveglio richiesto da uno stimolo o la sospensione necessaria per `WAIT`. Resta distinta dall'operazione numerica o logica `NOT DREAM[1]`.

```cell
IF STATE == BIRTH : NOT CLONE;
IF NEXT STATE == FITNESS : NOT FITNESS;
```

La prima direttiva si attiva se il Kernel la esegue in `BIRTH`. La seconda può intercettare la prima proposta automatica di Fitness e bloccare anche le successive. Una richiesta esplicita prevale anche se nello stesso ciclo è stata eseguita la direttiva corrispondente. Vedi [direttive-not.cell](examples/direttive-not.cell), che produce 17 e 42.

**Ripristino e clonazione.** La stessa cellula conserva le direttive dopo `SLEEP`, risveglio e ripristino di un checkpoint. Una figlia nasce in `BIRTH` e attiva solo le direttive che esegue nel proprio codice. Se la Fitness elimina `NOT CLONE` dal Kernel della figlia, la madre conserva il blocco e la figlia può essere clonata automaticamente. La Machine di riferimento permette all'host di proporre il codice della figlia con `machine.mutateKernel` durante `FITNESS`. Il compilatore convalida il codice proposto prima della creazione. La scelta della mutazione è facoltativa e spetta alla strategia dell'host.

**Raccolta per inattività.** La Machine di riferimento attende un intervallo senza scritture nel Dream e verifica che la cellula sia isolata, abbia tutti i Kernel in `SLEEP` e non abbia lavori o stimoli pendenti. Un risveglio, una nuova scrittura o un collegamento attivo impediscono il ritiro immediato. Il valore predefinito di `idleApoptosisMs` è 60 000 ms. Zero disattiva la raccolta per inattività. La soglia è una scelta della Machine. Le [prove delle direttive](tests/directives.test.mjs) verificano anche il trasferimento e la nascita di una figlia mutata.

#### Ciclo vitale nel profilo C 0.4

Il primo ciclo della cellula espone `BIRTH` fino alla prima sospensione, attesa o conclusione di un ciclo di Kernel. Il primo accesso a `INPUT` non chiude questa fase. In [direttive-not.cell](examples/direttive-not.cell) i due controlli iniziali attivano quindi entrambi i veti. La somma emette 17 e poi 42. Al raggiungimento di 42 il comando esplicito `FITNESS;` viene eseguito una volta.

La Machine raccoglie le richieste dei Kernel e le esamina al confine del ciclo. Prima del passaggio rende visibile `NEXT STATE` alle condizioni che lo osservano. Quando il passaggio avviene aggiorna `PREVIOUS STATE` e `STATE`. La rivalutazione riguarda le condizioni di stato e lascia ferme le altre istruzioni. Un veto attivo blocca le proposte automatiche corrispondenti. L'operatore aritmetico `NOT DREAM[1];` continua a operare sul dato.

```cell
IF STATE == BIRTH : NOT APOPTOSIS;
IF NEXT STATE == CLONING : NOT CLONE;
IF DREAM[1] == 42 : FITNESS;
```

Per gli Entanglement diretti locali, `CLONE;` crea una figlia con il Dream corrente, i Kernel e le chiavi dei connettori. Le FIFO sono vuote, la cache `SIGNAL` è nuova e le direttive della figlia diventano attive solo alla loro esecuzione. La Machine C assegna i nuovi stimoli alla coda meno carica e alterna le repliche a parità di carico. Le risposte convergono sugli ingressi collegati. Se la madre richiede in sequenza `CLONE; APOPTOSIS;`, una replica viva riceve i nuovi arrivi. Gli stimoli già accodati in ingresso alla madre restano a lei.

In [trasferisci-fifo.cell](examples/trasferisci-fifo.cell) i tre arrivi attivano il Kernel. `AVAILABLE(INPUT[1])` stabilisce la dimensione del lotto. Ogni esecuzione di `OUTPUT[1] = INPUT[1];` estrae un solo valore e ne accoda la copia. Il risultato è 10, 20, 30. Un eventuale trasferimento delle entrate deve essere programmato prima dell'apoptosi. La Machine interrompe i nuovi ingressi in `APOPTOSIS` e attende lo svuotamento delle uscite prima del ritiro. Una FIFO di uscita aperta e ancora piena mantiene la cellula in questa fase finché il trasporto non la svuota.

Le Machine C e Node.js possono ospitare reciprocamente una replica tramite il [Bridge CEL/3](docs/bridge-0.4.md#repliche-distribuite). In C, `CLONE;` sceglie la Machine locale. `CLONE 'M2';` usa il nome configurato dall'host e controllato dal Bridge. Se coincide con `MACHINE`, la copia è locale. Un nome remoto sconosciuto genera una segnalazione della Machine senza creare una copia locale.

```cell
[Sonda]({Kernel:
  IF MACHINE == 'M1' : DREAM[1] = 77;
  IF MACHINE == 'M1' : CLONE 'M2';
  IF MACHINE == 'M1' : SLEEP;
  OUTPUT = MACHINE;
  OUTPUT = VERSION;
  OUTPUT = DREAM[1];
  IF MACHINE == 'M2' : SLEEP;
})
[Sonda] = [VIDEO-TEXT]
```

Con origine `M1` si osservano `M2`, la versione del runtime di destinazione e `77`. Il Kernel della replica parte anche in assenza di stimoli. Per reagire esclusivamente agli arrivi si può iniziare con `IF AVAILABLE(INPUT) == 0 : SLEEP;`, come in [bridge.cell](examples/bridge.cell). Questo controllo distingue una coda vuota da un elemento `NULL`. La FIFO mantiene l'ordine del singolo canale. L'ordine di completamento fra madre e figlia dipende dal lavoro in corso.

#### Destinazione di `CLONE`

| Istruzione | Scelta della destinazione |
| --- | --- |
| `CLONE;` | La Cell Machine valuta le condizioni di esecuzione e sceglie la destinazione. |
| `CLONE 'M2';` | Gli apici costruiscono il blocco STREAM con i due simboli Unicode M e 2. |
| `CLONE DREAM[1];` | Legge il dato corrente senza rimuoverlo dal Dream. |
| `CLONE INPUT;` | Estrae un solo stimolo dalla FIFO 1 e aggiorna SIGNAL. |
| `CLONE INPUT[2];` | Estrae un solo stimolo dal canale 2 e aggiorna SIGNAL[2]. |
| `CLONE SIGNAL;` | Riutilizza l'ultimo stimolo letto sul canale 1 senza estrarne un altro. |

La forma generale è `CLONE espressione;`. Il Kernel valuta l'operando una volta quando esegue l'istruzione. Se la condizione di un `IF` è falsa, l'operando resta intatto. Il valore conserva il suo dominio. Soltanto la scrittura fra apici costruisce un blocco di simboli. Leggere il blocco da una FIFO o dal Dream lo restituisce già formato.

La Machine confronta la chiave della destinazione per dominio e valore. I nomi configurati nel Bridge sono blocchi STREAM. Il numero `2`, il simbolo `CHAR(50)` e il blocco `'2'` sono chiavi distinte. Una lettura che restituisce `NULL` o una chiave senza destinazione corrispondente non genera una figlia locale. Soltanto `CLONE;` delega la scelta alla Machine.

```cell
DREAM[1] = 'M2';
CLONE DREAM[1];
DREAM[1] = 77;
```

La richiesta ha già acquisito la destinazione M2. La copia del Dream avviene quando la Machine crea la figlia. In [clone-dream.cell](examples/clone-dream.cell) la figlia legge 77. In [clone-input.cell](examples/clone-input.cell) la cellula mittente emette un unico blocco. La madre esegue `CLONE INPUT;` e poi copia `SIGNAL` nel Dream per renderlo disponibile alla figlia.

Quando la destinazione identifica una Machine remota raggiungibile, la Cell Machine avvia la clonazione per trasferimento in parallelo alla cellula di origine. La cellula di origine può continuare a elaborare stimoli durante il trasferimento. Il clone nasce in `BIRTH` sulla destinazione. Per la gestione degli Entanglement, delle FIFO e dell'eventuale apoptosi dell'originale valgono le regole di «Trasferimento e apoptosi».

#### Stato della madre e conferma dal clone

Al termine della clonazione la cellula madre può tornare in `RUNNING` oppure avviarsi verso `APOPTOSIS`. La Cell Machine non comunica al Kernel l'eventuale fallimento della clonazione. Il confronto `PREVIOUS STATE == CLONING` indica soltanto che la madre era in fase di clonazione e non permette di dedurne l'esito.

Solo la Cell Machine conosce automaticamente la relazione tra madre e clone. La clonazione non crea alcun Entanglement implicito di ritorno verso la madre.

Se il programma richiede una conferma, deve definire esplicitamente un Entanglement dal clone alla madre e programmare il Kernel del clone perché invii uno stimolo su quel legame. La madre riceve la conferma su un proprio ingresso. L'assenza dello stimolo, da sola, non dimostra che la clonazione sia fallita.

### Compatibilità tra versioni della Cell Machine

Una cellula può entrare solo negli stati previsti dalla Cell Machine che la ospita. In un confronto con `STATE`, una costante di stato sconosciuta alla versione in esecuzione vale `NULL`. Per esempio, se la versione corrente non definisce `MIGRATION`, il Kernel valuta `STATE == MIGRATION` come `STATE == NULL`. Lo stato corrente della cellula conserva il proprio valore.

`VERSION` restituisce la versione della Cell Machine che ospita la cellula. Il Kernel può confrontarla con una stringa per scegliere il comportamento adatto a quella versione.

```cell
IF VERSION == '123456' : ...
```

`MACHINE` restituisce l'identificativo della Cell Machine che ospita la cellula. Tutti i Kernel possono leggere `MACHINE` e `VERSION` in sola lettura. Se un trasferimento crea un clone su un'altra Cell Machine, il clone legge l'identificativo e la versione della destinazione fin da `BIRTH`. L'originale continua a leggere quelli della macchina di origine finché vi risiede.

Ogni Cell Machine assegna alle cellule identificativi interni validi nel proprio contesto di esecuzione. Il programma Cell accede alle cellule tramite i riferimenti del linguaggio, per esempio `(Audio)`. I Kernel non possono leggere gli identificativi interni delle cellule. `MACHINE` identifica la macchina ospitante.

### Verifica della versione della Machine

Il compilatore genera istruzioni per ingressi e uscite indicizzati, `SIGNAL`, `ADDRESS`, `MACHINE`, `VERSION`, gli stati e i comandi di trasformazione. Il valore di versione predefinito è `'0.4.0-rc.1'`. L'ambiente assegna i numeri degli stati. Una macchina può fornire una tabella diversa.

Ogni Kernel ha un proprio ciclo di esecuzione. Uno stimolo risveglia i Kernel in `SLEEP`. Le attivazioni dello stesso Kernel si accodano, mentre Kernel diversi possono procedere insieme. Gli aggiornamenti del Dream e il prelievo dalla FIFO avvengono in sezioni sincrone senza sospensioni. Ogni uscita serializza le proprie trasmissioni. In una trama ordinata, il risultato di un Kernel che ha concluso il ciclo può raggiungere la cellula successiva mentre un altro Kernel della stessa cellula è ancora in `DELAY` o in `WAIT`. Gli ordinatori continuano a regolare l'accesso agli ingressi di destinazione.

Il bilanciamento usa il tempo medio di elaborazione e il lavoro già assegnato. L'ambiente può fornire un criterio per avviare trasformazioni automatiche. I comandi programmati restano disponibili anche quando la corrispondente strategia automatica è disabilitata. `FITNESS` attiva la fase `Mutation` se presente. `APOPTOSIS` disattiva la cellula dopo lo svuotamento delle uscite. Lo storico resta disponibile al debugger. Per le cellule isolate si applica la raccolta per inattività descritta nelle [direttive persistenti](#direttive-not-persistenti). La politica di sostituzione delle repliche resta da completare.

Avviare la Cell Machine e Cell Studio in due terminali distinti. La macchina gestisce il programma anche se si chiudono il browser e il server dell'editor.

```powershell
node src/cellc/server.mjs 5182 M2 M3
node src/editor/server.mjs 4174
```

In alternativa si può eseguire un singolo esempio da terminale.

```powershell
node src/cellc/cli.mjs run examples/bridge.cell --peer M2 --keyboard '+abcde' --out build/bridge
```

In Studio selezionare `bridge.cell`, avviare il debug, premere `+` una volta e digitare altri caratteri. Il video mostra la macchina che ha elaborato ciascuno stimolo. In `repliche.cell` mostra invece l'indirizzo della cellula. `indirizzi.cell` confronta l'indirizzo sul legame con quello comunicato dallo stimolo. `somma.cell` mostra i totali progressivi di due ingressi.

Il bridge trasporta il codice e il Dream iniziale della replica e scambia stimoli e risultati. Un nome come `M2` negli argomenti del server della Cell Machine o della CLI avvia un worker locale. Tra processi il mittente usa `Bridge.connectStream(id, stream)` e la destinazione `hostStream(stream, { id, version })`. Ogni lato riceve una connessione già stabilita. Su rete esterna è richiesto TLS 1.3 con certificati reciproci. La Machine remota riceve i dati necessari all'esecuzione. Durante la normale consegna tra processi la risposta omette Dream e contenuto dei connettori. In debug si possono richiedere anche questi dati.

#### Cicli e concorrenza sulle repliche remote

La destinazione di una clonazione esegue i Kernel della replica con il proprio pianificatore. La replica riceve il codice, le chiavi e una copia del Dream. Inizia con FIFO e cache vuote. I suoi Kernel condividono il Dream della replica. Le modifiche successive restano locali a ciascuna copia.

Un Kernel che può lavorare autonomamente può partire sulla destinazione senza attendere uno stimolo della madre. Il bridge mantiene il programma attivo finché la replica ha cicli in corso. Ogni risultato può attraversare gli Entanglement della rete di origine anche dopo la risposta al primo stimolo. La Machine di origine distingue le repliche per indirizzo e connessione. Nessun ciclo aggiunge automaticamente un valore alla FIFO di ingresso.

In [cicli-remoti.cell](examples/cicli-remoti.cell) la madre richiede una sola clonazione e si sospende. Solo la replica su `M2` incrementa il contatore.

```cell
[Contatore]({Kernel:
  IF MACHINE != 'M2' : CLONE 'M2';
  IF MACHINE != 'M2' : SLEEP;
  ADD DREAM[1], 1;
  OUTPUT = DREAM[1];
  DELAY 50;
  IF DREAM[1] == 4 : SLEEP;
})
[Contatore] = [VIDEO-TEXT]
```

In [kernel-remoti.cell](examples/kernel-remoti.cell) due Kernel condividono la memoria su `M2`. Il primo aspetta che il secondo sia in `WAITING`, emette 10 e scrive il via nel Dream. Il secondo esegue tre cicli e si sospende. Il primo può completare il proprio lavoro mentre il secondo è in attesa.

Per provare entrambi dalla radice del progetto con un worker locale eseguire

```sh
node src/cellc/cli.mjs run examples/cicli-remoti.cell --peer M2 --out build/cicli-remoti
node src/cellc/cli.mjs run examples/kernel-remoti.cell --peer M2 --out build/kernel-remoti
```

Il primo programma mostra `1, 2, 3, 4`, il secondo `10, 1, 2, 3`. In Studio scegliere gli stessi file e includere `M2` tra le Machine osservate per vedere anche i passaggi interni della replica. Il debug è facoltativo. Chiudendo la scheda di Studio il programma rimane sulla Machine. Fermando il programma si annullano le attese e si rilasciano le sue repliche.

#### FIFO del bridge e ripristino del collegamento

Per il Kernel l'invio termina quando la Cell Machine prende in carico lo stimolo. `OUTPUT` conserva il valore inviato. La conferma di ricezione appartiene alle FIFO del bridge e non produce uno stimolo, una voce in `SIGNAL` o un'istruzione aggiuntiva nel Kernel.

1. La Machine conserva una copia dello stimolo nella FIFO di trasmissione del bridge. Assegna un progressivo interno per canale e direzione.
2. Il bridge della Machine destinataria accoda una copia completa nella sua FIFO di ricezione e registra il progressivo prima di inviare la conferma. La conferma riguarda la presa in carico. Il Kernel destinatario può leggere `INPUT` in seguito.
3. La Machine mittente libera la copia di trasmissione alla conferma. Se la conferma si perde, ritrasmette il messaggio. Il destinatario riconosce il progressivo già acquisito e ripete la conferma senza accodare di nuovo il dato.

Due scritture consecutive di `OUTPUT = 42;` hanno progressivi diversi. Il ricevitore deve quindi elaborare due stimoli anche se i valori coincidono. I progressivi restano privati delle Machine.

Quando il socket si interrompe le cellule restano sulla Machine che le ospita. Il Dream e le FIFO restano in memoria. I Kernel possono continuare a lavorare e il bilanciatore preferisce le repliche raggiungibili per i nuovi stimoli. Per contenere la crescita delle code il pianificatore può rallentare i cicli autonomi tra un'esecuzione e la successiva. Le tracce di debug durante la disconnessione possono andare perse.

Per le destinazioni configurate con `M2@host:porta` il registro tenta automaticamente la riconnessione. Quando la sessione riprende, il bridge ritrasmette le copie non confermate nell'ordine di invio. Su mTLS la sessione è legata anche all'identità certificata del peer. Una richiesta esplicita di arresto resta distinta dalla perdita del collegamento.

Aggiornare entrambe le Machine. Il bridge mantiene i progressivi e le code della sessione attraverso le interruzioni di rete. Il peer può anche salvarli durante un arresto controllato. Se la sessione richiesta manca, la Machine segnala il problema per evitare di ripetere operazioni.

### AGE e criogenesi

`AGE` è una lettura di tipo `DURATION`. Misura il tempo di vita della cellula dalla nascita, espresso in unità di Planck con la risoluzione disponibile sulla Machine. Il bootstrap usa un orologio monotono con lettura in millisecondi interi. Ogni clone parte da zero. Una cellula trasferita conserva la propria età.

| Condizione | AGE | Ripresa |
| --- | --- | --- |
| `SLEEP` | Avanza | Un nuovo ciclo ricomincia dalla prima istruzione. |
| `WAIT` | Avanza | Il Kernel prosegue appena la condizione è vera. |
| Congelamento | Si ferma | La Machine ripristina il punto di esecuzione e le variabili locali. |

Il congelamento è una scelta della Machine. Il Kernel conserva il suo stato visibile. `TIME` continua a indicare l'istante assoluto della Machine di destinazione. Al ripristino una `WAIT` rivaluta la condizione e un `DELAY` attende il tempo residuo. Se sono trascorsi 3 secondi di un `DELAY 10000`, ne restano 7, anche dopo un anno di conservazione.

La Machine può congelare una cellula, una trama con i suoi membri annidati o l'intera esecuzione. Il salvataggio comprende il codice dei Kernel, gli indici con i rispettivi domini, il Dream, i registri, il libro `FOR`, le FIFO, la cache `SIGNAL` e la rete dei legami.

- **Legame conservato.** Durante il congelamento locale gli stimoli continuano ad accodarsi. Al ripristino ciascuna FIFO conserva il proprio ordine. Per includere gli arrivi successivi al congelamento, acquisire una nuova immagine prima di scrivere il file.
- **Nuovi connettori per trasferimento esplicito (`detach: true`).** Per trasferire una trama si possono scollegare i legami esterni. La Machine conserva le istruzioni di riconnessione con indirizzi e chiavi dei connettori. I legami interni restano intatti. Solo in questo caso i connettori esterni vengono sostituiti e partono con FIFO vuote su entrambe le estremità. Per conservare un dato della vecchia coda occorre leggerlo e copiarlo nel Dream prima del distacco. Il ripristino lascia la copia nel Dream senza reiniettarla.

```cell
[Memoria]({Kernel:
  IF AVAILABLE(INPUT) > 0 : DREAM[1] = INPUT;
  DREAM[2] = AGE;
  SLEEP;
})
```

Il programma [eta.cell](examples/eta.cell) misura due età separate da un `DELAY`. In [criogenesi.cell](examples/criogenesi.cell) il Kernel incrementa un contatore e si posiziona sul secondo valore di un libro `FOR` prima della pausa. Dalla radice del progetto eseguire i due comandi in sequenza.

```sh
node src/cellc/cli.mjs save examples/criogenesi.cell --after 150 --state stato.json
node src/cellc/cli.mjs resume stato.json
```

`--after` indica i millisecondi dall'avvio. Il secondo processo stampa `1` e `42`. Il contatore conferma che il Kernel ha eseguito una sola volta la parte iniziale. Con `stato.bin` si ottiene la stessa immagine in formato binario compresso. Entrambi i formati contengono codice eseguibile e dati in chiaro dopo l'eventuale decompressione. Proteggere i file e caricare solo immagini fidate.

Il servizio `peer.mjs` con `CELL_PEER_STATE` salva periodicamente le repliche, i progressivi e le code senza conferma. `CELL_CHECKPOINT_MS` regola l'intervallo. Ripartire con lo stesso identificativo e le stesse credenziali. Il processo di origine deve mantenere la sessione. Le modifiche successive all'ultima immagine possono andare perse.

### Recupero automatico e rami evolutivi

I [Monitor distribuiti](docs/monitor.md) coordinano le generazioni di più gruppi. Le politiche `MANUAL`, `AUTOMATIC` e `CONDITIONAL` sono impostazioni del servizio configurabili in Cell Studio. Il programma Cell conserva le stesse primitive anche quando viene ripristinato su un computer diverso.

`node src/cellc/cli.mjs serve examples/recovery/a.json` avvia una Machine autonoma che riparte dal proprio salvataggio. Il Monitor facoltativo coordina più processi locali. La blockchain facoltativa replica il patrimonio completo su nodi indipendenti. Entrambi operano al livello della Machine e lasciano invariato il codice Cell.

Se una copia torna online e trova la cellula attiva altrove, entra in standby e sincronizza il patrimonio. Se entrambe hanno lavorato dall'ultimo antenato comune, conservano due Dream distinti. La Fitness determina per ciascuna cellula quale ramo resta attivo. Lo standby rimane interno alla Machine. Consultare gli [esempi di recupero](docs/recovery.md) per configurazione, tempi e limiti.

Le [prove di riconnessione](tests/reconnect.test.mjs) interrompono il socket TCP dopo l'accodamento e prima della conferma. Dalla radice del progetto eseguire `node --test tests/reconnect.test.mjs`.

### Connessioni del debugger di Cell Studio

Il pannello **Cell Machine** mostra `MACHINE` e `VERSION` dichiarati da ogni macchina raggiungibile. Passando sul nome si consultano gli stati supportati. **Aggiorna** interroga le macchine e aggiorna l'elenco dei programmi in esecuzione sulla Cell Machine collegata.

Con **Connetti** e **Scollega** si scelgono le macchine da osservare. La scelta vale per la scheda corrente e può cambiare durante il debug. I nuovi eventi interni delle macchine scollegate non vengono mostrati. L'esecuzione, i percorsi degli stimoli e gli eventi già registrati restano invariati. La struttura della rete e i transiti al confine di una macchina osservata rimangono visibili. Per esempio, `local → M2` indica un passaggio tra macchine. Gli eventi di Kernel, FIFO e stato provenienti da `M2` sono inviati dal suo runtime.

Per ritrovare un programma, anche da un altro computer, inserire in Studio l'indirizzo della macchina oppure l'URL del server web con la porta e l'eventuale prefisso di percorso. Premere **Collega** e poi **Aggiorna**. L'indirizzo predefinito è `127.0.0.1:5182`. Studio conserva l'ultimo indirizzo valido nel browser. Il token resta nella memoria della scheda e deve essere reinserito dopo la chiusura.

- **Osserva** riceve il grafo attuale e le nuove propagazioni senza inviare tasti.
- **Gestisci** riapre il debug della stessa esecuzione e consente di inviarle nuovi stimoli dalla tastiera.
- **Scollega** o la chiusura della scheda interrompono la ricezione degli eventi. **Termina** arresta esplicitamente il programma sulla macchina.
- Il limite di 10.000 eventi riguarda la traccia nella scheda. Un nuovo collegamento riparte dallo stato corrente. La cronologia precedente non viene trasferita.

`continuita.cell` incrementa il totale nel Dream della cellula `(+)` ogni secondo. Avviare il programma, scollegarsi, attendere e scegliere **Gestisci** per verificare il totale aggiornato. Lo stato resta nella memoria del processo Cell Machine. La chiusura di questo processo o lo spegnimento del computer interrompono le esecuzioni. Il video e l'audio di Studio sono riprodotti dai client collegati.

### Fattoriale e costo di una risposta

In `examples/fattoriale.cell` la cellula `(Natural)` è definita in `devices/Natural.cell`. Il dispositivo di ingresso `NATURAL` accetta interi da 0 a 1000, limite dell'implementazione attuale. Ogni numero è un singolo stimolo. In Studio si possono inserire più valori separati da virgole. Da terminale si può ripetere `--input`.

```sh
node src/cellc/cli.mjs run examples/fattoriale.cell --out build --input 4 --input 4 --input 4
```

`[Natural] = [cellFattoriale]` porta ogni stimolo nella FIFO di ingresso. `READ INPUT n` lo consuma e lo copia nel registro locale `n`. Il prodotto parte da 1. `FOR [i], (1), n` comprende entrambi gli estremi e salta il corpo per zero. La moltiplicazione intera è esatta. `OUTPUT = @risultato` emette le cifre decimali in un solo stimolo. `[cellFattoriale] = [VIDEO-TEXT]` le invia alla rasterizzazione.

Il riuso automatico con `ADD DREAM` si applica qui a un solo Kernel con una lettura iniziale, operazioni locali sui registri e una sola uscita finale da registro. La Cell Machine consuma l'ingresso e aggiorna SIGNAL anche se trova una risposta fissata. Entrambi i percorsi usano la stessa FIFO di uscita. I Kernel con effetti collaterali o altri consumatori restano attivi.

- La tabella iniziale contiene già `3 = 6`. La prima richiesta di 3 usa il Dream.
- `peso 4 = opcode` richiede il calcolo. La prima risposta verificata fissa il risultato nella copia della cellula che lo ha calcolato. Il secondo 4 restituisce 24 senza eseguire il ciclo.
- Per un nuovo numero il primo calcolo crea una riga. Studio mostra i tempi più recenti di calcolo e di riuso in millisecondi, la frequenza e i passi Kernel evitati. I tempi escludono il trasferimento in uscita e il video. Una riga precompilata non ha un costo Kernel misurato.

#### Tolleranza della Cell Machine

`CELL_DREAM_TOLERANCE` è un parametro della Machine tra 0 e 1. Il valore predefinito 0 consente solo il riuso esatto delle associazioni dichiarate certe o verificate. Per gli ingressi sconosciuti il Kernel calcola l'uscita. Il Dream può comunque valutare una previsione internamente per misurarne l'accuratezza.

Questo primo modello usa una rete a base radiale per ingressi numerici interi rappresentabili esattamente. Ogni ingresso verificato diventa un centro gaussiano. Il livello di uscita somma le attivazioni per risposta appresa. La confidenza combina vicinanza, quota della risposta prevalente e accuratezza storica regolarizzata. È una stima euristica, senza garanzia statistica sul tasso di errori.

Il Dream apprende dai risultati verificati. Durante l'inattività, anche in `SLEEP` o in viaggio, pesi e accuratezza restano invariati. A parità di modello e di ingresso la confidenza rimane la stessa, indipendentemente dal tempo trascorso. La stessa regola vale per le trame. Una verifica errata può abbassare l'accuratezza.

Per le cellule numeriche con `ADD DREAM`, Studio misura la latenza di ogni stimolo dal suo arrivo fino alla scrittura della risposta nella FIFO di uscita. Include l'attesa in ingresso ed esclude il lavoro delle cellule successive. In caso di anticipo, la misura termina quando esce la previsione. La verifica del Kernel ha un tempo separato. La scheda Dream mostra l'ultima latenza per ingresso accanto alle misure di calcolo e di riuso.

Con tolleranza positiva, se la confidenza raggiunge 1 meno la tolleranza, la cellula emette la previsione e verifica il risultato con il Kernel. La verifica aggiorna accuratezza e memoria per il futuro. Nessuno stimolo di rettifica viene propagato. Ad esempio, con tolleranza 1 e un nuovo fattoriale, il primo 4 può ricevere 6 dalla vicinanza al 3. Dopo la verifica, il secondo 4 riceve 24. In Studio la scheda Dream distingue gli anticipi dalle previsioni valutate solo internamente.

Le trame numeriche sequenziali `(1..n)` formate da queste cellule, anche annidate, apprendono separatamente l'ingresso e l'uscita dell'intera sequenza. In questa versione osservano il calcolo senza saltare i membri della trama. Un anticipo interno esclude quel transito dai campioni verificati della trama. Ogni clone eredita associazioni e statistiche, poi apprende indipendentemente.

#### Fitness evolutiva e controllo del Dream in Cell 0.4

La politica locale per le regole Fitness di `fattoriale.cell` interpreta due stimoli consecutivi di almeno 8 come veloci se distano al massimo 1.000 tick logici in C o 1.000 ms in Node.js. Richiede una clonazione se c'è una sola copia attiva. In caso di calo, `verifica tessuto` consente l'apoptosi solo se rimane un'altra copia attiva. Ogni clone riceve il Dream corrente e poi apprende indipendentemente. Per confrontare i due tempi senza clonazioni si può usare `7, 7, 7`.

Con `Mutation;` vuota la Machine può generare varianti durante la clonazione automatica locale. La madre conserva il proprio codice. La figlia parte con una copia indipendente del Dream. Se nessuna variante supera le prove eredita il Kernel originale. `NOT FITNESS` impedisce la selezione e `NOT CLONE` blocca la clonazione automatica.

La strategia basata sui campioni del Dream opera su una cellula con un solo Kernel numerico isolabile, fino a 1.024 istruzioni. Genera fino a sette varianti combinando tre trasformazioni, nell'ordine indicato.

1. Calcola in anticipo somme, differenze e prodotti di interi costanti esatti su registri conosciuti. Interrompe la propagazione delle costanti alle frontiere dei cicli.
2. Elimina assegnazioni letterali sovrascritte prima della lettura nello stesso blocco di inizializzazioni. Conserva le dichiarazioni `ADD STREAM`.
3. Omette il fattore neutro 1 nel prodotto finale di un ciclo con indice e accumulatore distinti, limite stabile e indice non più osservato.

Ogni versione riparte con registri privati per ciascuna associazione certa o verificata nel Dream. I pesi in attesa restano esclusi. La prova richiede almeno un campione e si interrompe al primo risultato difforme, anomalia, operando non supportato o superamento di 100.000 passi complessivi per versione. Il controllo riguarda i campioni disponibili. Non costituisce una prova di equivalenza per tutti i possibili ingressi. In presenza di effetti esterni, altri ingressi o stato condiviso si usa la strategia per Kernel concorrenti descritta più avanti.

| Misura nel resoconto | Significato |
|---|---|
| `before`, `after` | Passi interpretati del calcolo, esclusi lettura e invio comuni |
| `cpu_us` | Microsecondi CPU del processo durante il collaudo, compresa la strumentazione. Lo zero può dipendere dalla risoluzione dell'orologio |
| `bytes` | Peso CELL/1 del Kernel più il picco dei valori dei registri codificati. Esclude il costo interno dell'allocatore |
| `backlog` | Byte in attesa sulle FIFO di ingresso e uscita al momento della selezione, secondo la contabilità del motore |
| `fifo` | Stima in byte × passi di attesa, ottenuta sommando per ogni campione il prodotto fra i byte pendenti e i passi del campione più uno |
| `variants` | Numero di varianti generate |

La simulazione conserva il carico iniziale delle FIFO e aggiunge gli ingressi del Dream in ordine di Dictionary. Dopo ogni prova scarica il peso del campione simulato. Le FIFO reali restano intatte. La stima misura l'esposizione all'attesa, senza simulare la velocità della rete o del destinatario.

Una variante deve migliorare almeno una fra passi, peso e attesa senza peggiorare le altre, sia rispetto alla madre sia rispetto alla migliore variante corrente. Il tempo CPU può bloccare la scelta se supera quello di riferimento di oltre il 25% più 32 ms di margine per la granularità del contatore. Se la prima misura CPU supera 32 ms, sia per il riferimento sia per una variante, C e Node.js ripetono due volte la prova in isolamento e usano la mediana delle tre misure. La stessa regola vale per i Kernel concorrenti e le reti. I replay usano gli stessi dati e le risposte registrate del Bridge, senza ripetere operazioni esterne. Una prova incompleta o con risultati discordanti viene scartata. A parità di misure resta la versione precedente. I confronti si svolgono sulla stessa Machine. L'istante di consegna delle FIFO, la codifica locale delle code e la risoluzione dei contatori possono cambiare i valori fra motori.

In [fitness.cell](examples/fitness.cell) inviare `10, 10, 11` in rapida successione. Le risposte sono `120, 120, 132`. Il Kernel della figlia può sostituire la costruzione del fattore con una costante e rimuovere assegnazioni intermedie. Il nome della cellula e il valore del fattore sono liberi.

#### Fitness con Kernel concorrenti, dispositivi e legami dinamici

La Machine C e Node.js possono ottimizzare una cellula con più Kernel oppure un singolo Kernel che produce effetti osservabili. La selezione avviene durante la clonazione automatica locale con `Mutation;` vuota. Anche `FITNESS;` può richiedere la prova direttamente. In questo caso la Machine crea una figlia solo se trova una variante migliore. Le strategie personalizzate di mutazione della Machine conservano la precedenza. Il limite complessivo è di 1.024 istruzioni per cellula.

Una cellula con più ingressi, Dream condiviso e uscite concorrenti può rispondere in modi diversi allo stesso dato. Per queste cellule la prova confronta le operazioni dei singoli Kernel nell'ordine del codice. Ogni Kernel ha registri di prova privati. La Machine conserva le chiavi relative, il numero di istruzioni e le loro posizioni, così un calcolo più corto non anticipa un accesso condiviso di un turno.

La trasformazione ammessa in questa modalità è il calcolo anticipato di somme, differenze e prodotti fra costanti intere note. Dopo ogni passo locale devono coincidere il registro scritto e il relativo valore con il dominio. La Machine considera una barriera qualsiasi altra istruzione, comprese le seguenti.

- Letture e scritture di Dream, FIFO e SIGNAL, invii a dispositivi e comunicazioni via Bridge.
- Lettura o modifica di un legame con `ADDRESS`, inclusi il dominio del connettore e la direzione.
- Condizioni, cicli, `WAIT`, `DELAY`, `SLEEP`, `WAKE`, modifiche RNA e richieste di stato.

Se la cellula rende osservabile il proprio codice come dato con `CELL` o usa direttamente `KERNEL[...]` per leggere o sostituire codice, la Machine rinuncia alla trasformazione. La lettura dello stato di un Kernel e i comandi di sospensione e risveglio restano ammessi.

La barriera deve rimanere identica alla stessa posizione nello stesso Kernel. La prova la confronta senza eseguirla e dimentica le costanti precedenti. In questo modo non consuma stimoli, non invia comandi ai driver e non modifica i legami della rete in esecuzione. La verifica riguarda i calcoli privati fra le barriere. Non esplora tutte le possibili interazioni temporali tra Kernel e non risolve le condizioni di concorrenza del programma.

Nel resoconto `kernels` conta i Kernel della prova, `barriers` le posizioni protette e `tested` i passi locali confrontati. Il peso include i codici e la somma dei picchi dei registri privati osservati nei blocchi. La stima FIFO moltiplica i byte già in attesa per le posizioni esaminate. Resta invariata se la trasformazione conserva il numero di posizioni. Il tempo CPU riguarda la prova locale ed esclude il tempo degli effetti esterni.

In [fitness-concorrente.cell](examples/fitness-concorrente.cell) una sorgente deposita 42 sul canale 2 prima di trasmettere il proprio indirizzo. Il primo Kernel del ricevitore collega l'ingresso `BYTE(1)`, scrive 42 in `DREAM[1]` e richiede `FITNESS`. Il secondo legge il canale tipizzato, scrive 43 in `DREAM[2]` e invia a video lo stimolo letto. Se la clonazione si completa prima della seconda consegna, la Machine può affidarla alla figlia. Entrambi chiamano `x` il proprio registro. Sul video compare una sola volta 42. La figlia conserva le due istruzioni di scrittura nel Dream e il codice che stabilisce il legame. Le FIFO della madre restano indipendenti.

```sh
cell04 compile examples/fitness-concorrente.cell concorrente.cellg .
cell04 run concorrente.cellg
node src/cellc/cli.mjs run examples/fitness-concorrente.cell --out build/concorrente
```

Per osservare la selezione impostare `CELL_DREAM_REPORT=1` prima dell'esecuzione.

#### Fitness della rete completa

La Fitness di rete si abilita con la variabile di ambiente `CELL_NETWORK_FITNESS=1`. Il valore predefinito lascia invariata la rete compilata. La scelta vale per la singola esecuzione. Il sorgente e il Genome compilato rimangono disponibili nella forma originale. Non occorre aggiungere primitive al Kernel.

La Machine prepara una copia indipendente dell'intera rete iniziale e la esegue con lo scheduler ordinario. La simulazione comprende cellule, Kernel concorrenti, trame, Dream, connettori, FIFO e propagazione fino ai dispositivi di uscita. I driver esterni vengono sostituiti da un registro delle emissioni. Il programma reale parte una sola volta da una rete ancora da eseguire. Il Dream, le FIFO e le esperienze accumulate nelle prove vengono scartati.

La prima versione confronta fino a tre varianti con l'originale. Il campo `plan` nel resoconto indica la scelta.

| Piano | Modifica |
|---|---|
| 0 | Mantiene la rete originale, anche quando la prova è incompleta o non applicabile |
| 1 | Sostituisce due legami consecutivi con un legame diretto attraverso il primo inoltro trasparente idoneo |
| 2 | Riunisce la prima coppia idonea di attese sul Dream in una condizione con `AND` |
| 3 | Applica entrambe le modifiche alla stessa rete e la collauda nuovamente |

Il piano 1 cerca una cellula con un ingresso, un'uscita, Dream iniziale vuoto e un solo Kernel `OUTPUT = INPUT; SLEEP;`. Il nuovo legame conserva il connettore di partenza e quello di arrivo. La cellula intermedia rimane nella collezione, scollegata dal percorso. È ammessa anche la guardia iniziale `IF AVAILABLE(INPUT) == 0 : SLEEP;`. La selezione a caldo richiede che il percorso sia libero.

Il piano 2 considera due istruzioni consecutive della forma seguente.

```cell
WAIT DREAM[1] != NULL;
WAIT DREAM[2] != NULL;
```

La variante da provare è `WAIT DREAM[1] != NULL AND DREAM[2] != NULL;`. Gli indici numerici dipendono dal programma. Le due forme possono dare risultati diversi. Se il primo dato viene cancellato prima dell'arrivo del secondo, il programma originale può proseguire e la variante può rimanere in attesa. Una prova bloccata viene scartata. La semantica ordinaria di `WAIT` resta invariata.

**Criteri di selezione.** La Machine confronta l'ordine e i valori delle uscite esterne, i flussi delle singole cellule, i Dream locali finali e lo stato dei connettori. Dal confronto dei passaggi interni è escluso il solo inoltro eliminato. La prova deve produrre almeno un'uscita, terminare entro il budget e lasciare le FIFO vuote. La variante deve ridurre almeno uno fra numero di legami e attese, senza aumentare l'altro, il lavoro dello scheduler, il peso codificato di legami e Kernel o il picco di coda osservato. Resta il margine CPU del 25% più 32 ms. I tick C e i passi Node.js sono misure locali. La verifica confronta esecuzioni osservate sulla stessa Machine e non garantisce equivalenza per ogni possibile ordine dei thread.

**Selezione prima dell'avvio.** Questa modalità riguarda reti locali chiuse di massimo 128 cellule, con avvio finito, Kernel reattivi e uscita video o stampante. Vengono esclusi, fra gli altri, ingressi esterni, audio, dipendenze dal tempo, Bridge, riscritture dinamiche tramite `ADDRESS`, RNA e clonazioni durante la prova. Per questi programmi resta disponibile la Fitness locale dei Kernel. Il limite predefinito è 10.000 tick in C o 10.000 passi in Node.js. In Node.js ogni simulazione ha inoltre un limite di 1,5 secondi. Il superamento dei limiti lascia disponibile la versione originale.

**Esempio.** In [fitness-rete.cell](examples/fitness-rete.cell) il primo Kernel di `Somma` scrive i due dati e il secondo attende prima di calcolare la somma. Con il piano 3 i legami passano da quattro a tre e le attese da due a una. Sul video compare una volta sola `42`.

```powershell
$env:CELL_NETWORK_FITNESS = '1'
cell04 compile examples/fitness-rete.cell rete.cellg .
cell04 run rete.cellg
node src/cellc/cli.mjs run examples/fitness-rete.cell --out build/rete
Remove-Item Env:CELL_NETWORK_FITNESS
```

In C `network_variant(image, budget, report)` restituisce una nuova immagine di esecuzione da avviare oppure `NULL` se va conservato l'originale. Il chiamante possiede la nuova immagine. La Dictionary facoltativa `report` contiene piano, numero di prove, misure iniziali e misure selezionate nelle chiavi 1–4. Le misure usano le chiavi 1–6 per legami, attese, tick, picco FIFO, byte e microsecondi CPU. In Node.js `runProgram` accetta `networkFitness: true` e il limite facoltativo `networkBudget`. Il risultato espone `networkFitness` con `plan`, `tested`, `baseline` e `best` quando la simulazione è applicabile.

#### Fitness a caldo

Con `CELL_NETWORK_FITNESS=1` la Cell Machine può valutare gli stessi piani mentre riceve eventi da Natural, Keyboard o Mouse. Ogni finestra segue un evento reale fino a un punto di quiete. Il dispositivo può continuare a produrre eventi. Le prove richiedono tempo e possono rallentare la lettura del flusso.

1. La Machine conserva una copia dello stato di partenza e osserva le emissioni reali verso video o stampante e le risposte del Bridge.
2. Sulla copia ripete l'evento con la rete originale. Controlla che uscite e stato osservato coincidano con l'esecuzione reale. Prova quindi le varianti su copie indipendenti, confrontando anche Dream, connettori, FIFO e costo di esecuzione.
3. Per applicare una modifica occorrono due finestre valide consecutive che selezionino lo stesso piano sulla stessa topologia. In presenza di repliche almeno una deve aver coinvolto il Bridge. La Machine aggiorna i legami o le attese locali al confine tra eventi. Restano in uso le cellule, i Dream e le FIFO reali. Lo stato delle copie di prova viene scartato.

**Repliche.** La simulazione riutilizza le risposte confermate dalla Machine remota per le richieste osservate, nello stesso ordine. Una richiesta diversa per destinazione, canale o stimolo invalida la prova. Le copie non inviano pacchetti e non azionano dispositivi. La Machine remota continua a eseguire il proprio codice. Il confronto verifica solo i percorsi effettivamente osservati. La modifica dei Kernel replicati richiede anche il consenso descritto nella sezione successiva.

**Limiti.** Una FIFO ancora occupata, una risposta incompleta, un cambiamento di topologia o una simulazione fuori budget impediscono la sostituzione. Se la rete resta sempre occupata può continuare a lavorare senza adottare alcuna variante. Restano fuori dalla prova a caldo, tra gli altri, audio, dipendenze temporali, RNA e riscritture dei collegamenti tramite `ADDRESS`. Una clonazione che cambia la rete richiede nuove osservazioni a topologia stabile.

**Attivazione durante l'esecuzione.** In C il ciclo dei dispositivi usa `network_begin`, `network_run` e `network_finish`. Il Bridge registra le risposte con `network_receipt`. In Node.js si può passare `networkFitness: true` a `runProgram` oppure chiamare `execution.setNetworkFitness(true)` sull'esecuzione ottenuta con `onExecution`. Con `false` si interrompono le prove e si scartano le osservazioni in corso. Le modifiche già adottate restano attive.

In [fitness-live.cell](examples/fitness-live.cell) ogni ingresso produce il suo valore aumentato di dieci. Lo zero iniziale chiede anche una replica su M2. La prova locale C parte da uno e produce 11, 12, 13 e 14. La prova Node.js con M2 produce i valori da 10 a 16.

```powershell
$env:CELL_NETWORK_FITNESS = '1'
cell04 compile examples/fitness-live.cell live.cellg .
cell04 events live.cellg --input 1 --input 2 --input 3 --input 4
node src/cellc/cli.mjs run examples/fitness-live.cell --out build/fitness-live --peer M2 --input 0 --input 1 --input 2 --input 3 --input 4 --input 5 --input 6
Remove-Item Env:CELL_NETWORK_FITNESS
```

Il resoconto `Live Fitness` indica il piano adottato e le finestre di valutazione. I risultati del programma devono restare gli stessi anche quando la Machine mantiene il piano 0.

#### Fitness coordinata tra Machine

Quando il piano 2 o 3 riguarda una madre con repliche, la Machine che distribuisce gli stimoli coordina il cambio. L'unità di voto è la replica. Anche due repliche ospitate sulla stessa Machine hanno sessioni distinte. La scelta richiede l'unanimità dei partecipanti coinvolti.

La prima trasformazione distribuita riguarda un gruppo con un solo Kernel per cellula, codice iniziale coincidente e due attese consecutive della forma `WAIT DREAM[n] != NULL`. Si applicano gli stessi controlli della Fitness a caldo. L'unico Kernel si trova a riposo e nessun altro Kernel della cellula può riscrivere il primo valore durante la seconda attesa. Il coordinatore confronta la rete candidata con quella originale usando le risposte osservate. Ciascuna replica ricostruisce localmente la fusione alla posizione concordata. Il Bridge trasmette la decisione senza trasportare codice eseguibile o sostituire il Dream.

1. Prima del prossimo evento, il coordinatore chiede di preparare la variante. Una replica occupata o con un Kernel incompatibile può rifiutare.
2. Durante la preparazione il Kernel corrente rimane invariato. Un veto annulla le preparazioni precedenti e lascia invariati anche i legami della rete locale.
3. Con tutti i voti favorevoli il coordinatore invia la conferma, raccoglie le risposte e installa la variante locale prima di ammettere il prossimo evento. Le FIFO, gli indirizzi e i Dream restano indipendenti.

La barriera vale per il flusso coordinato, senza richiedere orologi sincronizzati. Se una conferma manca anche dopo i tentativi del Bridge, il coordinatore sospende la propagazione. Il registro facoltativo consente di riprendere la stessa decisione dopo il riavvio.

[fitness-distribuita.cell](examples/fitness-distribuita.cell) crea una replica su M2 quando il dispositivo invia zero. Avviare il worker e il coordinatore in due terminali sullo stesso computer.

```powershell
.\cell04.exe worker 7042 M2
```

```powershell
$env:CELL_NETWORK_FITNESS = '1'
.\cell04.exe compile examples/fitness-distribuita.cell rete.cellg .
.\cell04.exe distributed rete.cellg M1 M2 7042 --input 0 --input 1 --input 2 --input 3 --input 4 --input 5 --input 6
Remove-Item Env:CELL_NETWORK_FITNESS
```

Con Node.js dalla radice del progetto si può eseguire lo stesso programma con `node src/cellc/cli.mjs run examples/fitness-distribuita.cell --out build/fitness-distribuita --peer M2 --input 0 --input 1 --input 2 --input 3 --input 4 --input 5 --input 6` e la stessa variabile d'ambiente. L'uscita attesa va da 10 a 16. Il contatore `coordinated` indica quante repliche hanno confermato il cambio, `aborted` quante proposte sono state annullate. Non servono nuove istruzioni Cell.

#### Recupero del commit distribuito

La decisione di commit è definitiva dal momento in cui il coordinatore la registra, prima di inviarla alle repliche. Una conferma persa provoca un nuovo tentativo con la stessa transazione. Una replica che ha già confermato restituisce il risultato senza fondere nuovamente le attese. Un veto prima della decisione continua ad annullare la preparazione.

Per sopravvivere al riavvio abilitare la persistenza **prima della prova**. Usare percorsi privati persistenti e un registro esclusivo per ogni esecuzione. Le directory devono già esistere.

| Dove | Impostazione | Contenuto |
| --- | --- | --- |
| Coordinatore | `CELL_FITNESS_JOURNAL` | File della decisione, stato locale, posizione negli eventi, partecipanti e sessioni da riprendere |
| Worker CEL/3 | `CELL_FITNESS_STORE` | Directory con la replica preparata o aggiornata e l'ultima richiesta con la risposta |
| Node.js con worker interni | `fitnessJournal` di `runProgram` oppure `CELL_FITNESS_JOURNAL` | Il registro del coordinatore comprende anche le copie dei worker locali |

Esempio Linux, nel terminale del worker di [fitness-distribuita.cell](examples/fitness-distribuita.cell) eseguire prima i comandi seguenti.

```sh
mkdir -p -m 700 "$HOME/cell-m2"
CELL_FITNESS_STORE="$HOME/cell-m2" ./cell04 worker 7042 M2
```

Nel terminale del coordinatore compilare una volta e avviare il programma.

```sh
mkdir -p -m 700 "$HOME/cell-m1"
./cell04 compile examples/fitness-distribuita.cell rete.cellg .
export CELL_NETWORK_FITNESS=1
export CELL_FITNESS_JOURNAL="$HOME/cell-m1/decision.cellg"
./cell04 distributed rete.cellg M1 M2 7042 --input 0 --input 1 --input 2 --input 3 --input 4
```

Se il processo si arresta durante il commit, riavviare prima i worker necessari con le stesse directory e identità, poi rieseguire lo stesso comando del coordinatore con gli stessi parametri. Il coordinatore riconosce il registro, completa il commit, ripristina la rete locale e salta gli stimoli già elaborati. L'uscita precedente non viene ristampata. Un registro incompatibile o una conferma ancora mancante impediscono di riprendere gli eventi. Conservare il registro per il tentativo successivo.

Il registro copre la finestra del commit e viene rimosso dopo l'applicazione locale. Prima della decisione e durante la successiva elaborazione ordinaria valgono i meccanismi di checkpoint della Machine. Per esempio, rilanciare il comando dopo un'esecuzione conclusa senza registro avvia una nuova esecuzione. Il recupero automatico del cursore richiede una sequenza riproducibile di eventi CLI o un array `events` di Node.js. Per ingressi fisici in diretta occorre gestire anche la ripresa della sorgente esterna.

I formati di ripristino sono privati di ciascun runtime. I peer C e Node.js possono collaborare via CEL/3. Ogni processo va riavviato con lo stesso runtime e la stessa versione usati per il salvataggio. Usare solo registri locali fidati, che possono contenere dati del Dream e identificativi privati di sessione.

#### Verifica del Dream numerico

Il riuso diretto riguarda calcoli numerici isolabili con un Kernel, `ADD DREAM`, una lettura, lavoro su registri e una sola uscita finale. La Machine deve eseguire le operazioni con effetti osservabili. Per controllare le decisioni impostare `CELL_DREAM_REPORT=1` nell'ambiente della CLI. I contatori del Dream e della Fitness vanno su stderr. Su stdout la CLI Node.js aggiunge alle uscite del dispositivo il riepilogo finale della Machine. In questo esempio la riga `NULL` del riepilogo non è uno stimolo inviato al video.

```sh
cell04 compile examples/fattoriale.cell fattoriale.cellg .
cell04 events fattoriale.cellg --input 3 --input 4 --input 4 --input 5
node src/cellc/cli.mjs run examples/fattoriale.cell --out build/fact --input 3 --input 4 --input 4 --input 5
```

Con tolleranza 0 si ottengono `6, 24, 24, 120`. Il Dream conosce già 3 e impara 4 alla prima richiesta. Con un'esecuzione nuova, `CELL_DREAM_TOLERANCE=1` e ingressi `4, 4`, il Dream può anticipare 6. Il Kernel calcola 24 e aggiorna il Dream senza una seconda emissione per il primo ingresso. Il secondo ingresso ottiene 24. Per osservare la selezione della variante, ripartire con tolleranza 0 e inviare due volte 10 in rapida successione.

`contatore.cell` è un esempio a singolo avvio. Per i cicli autonomi usare `continuita.cell`.

### Servizio web e pubblicazione

La Cell Machine serve l'API sulla porta indicata al primo argomento. `CELL_MACHINE` sceglie l'identificativo locale. Il server accetta per impostazione predefinita solo connessioni locali. Per l'ascolto su un'interfaccia di rete specificare `CELL_HOST`, i percorsi PEM `CELL_CERT` e `CELL_KEY`, e un segreto `CELL_TOKEN`. Il client si collega tramite HTTPS e usa il token per l'API di controllo. `CELL_ORIGINS` elenca eventuali origini web di Studio autorizzate, separate da virgole. Il browser accetta anche indirizzi come `https://cell.example.org:8443`. Un eventuale proxy deve inoltrare le richieste sotto `/api/` e trasmettere gli eventi senza accumularli.

Per mostrare solo l'identità pubblica, impostare `CELL_PUBLIC_HOST` e `CELL_PUBLIC_PORT`, ad esempio `80`. Il listener pubblico risponde a `GET /` e `GET /api/machines` con `MACHINE`, `VERSION` e, se configurato, l'URL HTTPS `CELL_CONTROL_URL`. Non pubblica programmi, stimoli, codice o Dream. Non è previsto il lancio anonimo di codice.

#### Bridge tra Cell Machine

Nel profilo 0.4 il [Bridge CEL/3](docs/bridge-0.4.md) collega una FIFO di uscita a un ingresso di una Machine C o Node.js con un programma già caricato. Nel Kernel restano valide le normali letture di `INPUT` e scritture di `OUTPUT`. Il programma può ottenere più risposte oppure nessuna. Sessione, progressivi e conferme sono gestiti dalla Machine.

Nel profilo CEL/3, C e Node.js possono eseguire un Genome portabile ricevuto come `CELL_CODE`. Il [mittente](native/examples/bridge-invia.cell) usa `[]=>` per includere i Dream collettivi. Il [destinatario](native/examples/bridge-ricevi.cell) usa `[Ingresso] =>+[] [Rete] = [Risultato]` per ricostruire e stimolare la rete in locale. Il solo passaggio in FIFO conserva il pacchetto. Per un singolo Kernel il ricevente può scegliere di eseguire `KERNEL[2] = SIGNAL` dopo la lettura di INPUT. Vedi [profilo, limiti ed esempi](docs/bridge-0.4.md#eseguire-il-genome-sulla-destinazione). Le regole CEL/1 e CEL/2 sulle repliche del bootstrap restano distinte.

### Trasferimenti a blocchi

La frammentazione automatica descritta qui riguarda le sessioni Node.js CEL/1 e CEL/2. Il profilo CEL/3 ricompone una richiesta binaria per connessione, entro il limite di 16 MiB.

**Blocchi scelti dal programma.** Ogni scrittura su `OUTPUT` invia una copia indipendente. In [blocchi.cell](examples/blocchi.cell) la sorgente seleziona due sottoinsiemi con `FOR` e invia prima i campi 3 e 4. Il ricevitore ripete queste istruzioni per ogni stimolo.

```cell
DREAM[2] = INPUT;
MERGE DREAM[1], DREAM[2];
FOR DREAM[1];
IF FOR COUNT == 4 : OUTPUT = DREAM[1][1];
IF FOR COUNT == 4 : OUTPUT = DREAM[1][4];
SLEEP;
```

Il primo blocco è già consultabile nel Dream. Il secondo completa i quattro campi e il ricevitore emette `10` e `40`. Valgono le normali regole di conflitto di `MERGE`. L'esempio tratta un solo trasferimento con quattro chiavi note. Per più trasferimenti sovrapposti il programma deve distinguere i rispettivi rami e decidere quando ciascuno è completo.

**Frammentazione automatica.** Sul bridge TCP o mTLS ogni messaggio oltre 256 KiB di JSON viene diviso in frammenti, anche durante l'installazione di un clone con il suo Dream. La Machine ricompone il messaggio intero prima di interpretarlo. Uno stimolo resta una sola voce FIFO. Il Kernel non vede i frammenti. Se la connessione cade, la parte incompleta viene scartata. Alla ripresa della sessione il mittente ritrasmette il messaggio completo dalla propria FIFO.

La versione di prova ammette 32 MiB per struttura nella FIFO e 64 MiB per messaggio di rete, inclusi i metadati, prima della compressione. La ricomposizione richiede memoria per l'intero messaggio. Per lavorare progressivamente su dati più grandi usare blocchi espliciti.

Aggiornare entrambi gli estremi del bridge. Su una porta dedicata ogni frame contiene `CEL`, versione su un byte e lunghezza del corpo su quattro byte in ordine di rete. La versione 1 porta il messaggio intero e resta leggibile fino a 8 MiB. La versione 2 antepone a ogni frammento tre interi senza segno di quattro byte in ordine di rete per identificativo, dimensione totale e offset in byte. Seguono in entrambe le versioni la codifica (0 per dati grezzi, 1 per DEFLATE) e i dati. I frammenti sono contigui e ordinati. La Machine rifiuta buchi, duplicati e intercalazioni nello stesso trasferimento.

Su entrambi i computer configurare i percorsi dei file PEM nelle variabili di ambiente seguenti.

| Variabile | File |
| --- | --- |
| `CELL_BRIDGE_CA` | Autorità dedicata ai peer fidati |
| `CELL_BRIDGE_CERT` | Certificato del nodo locale |
| `CELL_BRIDGE_KEY` | Chiave privata del nodo locale, da mantenere fuori dal repository |

Usare identità distinte e un certificato server valido per il nome DNS o l'IP di destinazione. Ogni nodo autorizzato può ricevere dati e codice. Limitare le connessioni ai peer previsti. Il server di replica richiede sempre [TLS con verifica reciproca](https://nodejs.org/api/tls.html). Per esempio, sul computer che ospita M2, sostituire l'indirizzo di esempio con un indirizzo locale dell'interfaccia dedicata.

```sh
node src/cellc/peer.mjs M2 5190 192.0.2.20
```

Sul computer di origine, sostituire il nome di esempio con quello del certificato di M2.

```sh
node src/cellc/server.mjs 5182 M2@machine2.example.org:5190
```

In assenza di credenziali il registro consente TCP semplice esclusivamente su loopback per applicazioni locali fidate che forniscono il proprio `hostStream`. Una connessione TLS fallita non viene ritentata in chiaro. L'API di Studio mantiene le proprie credenziali HTTPS e il proprio token.

## Etichetta

```text
[etichetta](ordinatori) = (1)..(n) cellule
```

Le parentesi quadre a sinistra assegnano il nome al tessuto. Dopo il primo `=` si elencano le cellule che lo compongono. Nello schema, `(1)..(n)` indica i posti dal primo all’ultimo del gruppo. Nel sorgente ogni posto è scritto con la forma della cellula che lo occupa.

Gli ordinatori tra parentesi dopo l’etichetta descrivono i legami tra quei posti durante la creazione del tessuto. La posizione di una cellula nell’elenco e il percorso dello stimolo sono due informazioni distinte. Per esempio, `1..n` collega i posti in sequenza e `n` li attiva in parallelo. Una volta creati i legami, lo stimolo segue quei legami.

```text
[VIDEO-TEXT](1..n) = (RasterizeText) =
```

Qui `(1..n)` è l’ordinatore del tessuto e `(RasterizeText)` occupa un posto nella sua composizione. Al primo riferimento il compilatore risolve il nome secondo le regole di ricerca delle librerie.

`1..n-1=n` è l'ordinatore di un'operazione in cui la sequenza decide il risultato, come la sottrazione umana. La somma resta `(n-1=n)`.

```text
[Testo] = ('Hello')
```

`[Testo] = ('Hello')` è la forma implicita della composizione per una stringa nominata. Dichiara un tessuto con il nome `Testo`. L’invio `= [Testo]` stimola quel tessuto. L’espansione è `[Testo](1..n)=('H'),('e'),('l'),('l'),('o')`, dove `1..n` ordina i simboli. Ogni occorrenza anonima della forma implicita `('Hello')` crea un tessuto anonimo con la stessa sequenza. Il compilatore gli assegna un identificatore interno progressivo, mostrato come `[1]`, `[2]` e così via nel debugger. Le virgole qui elencano i posti del tessuto e l'ordinatore stabilisce il percorso dello stimolo. I due posti di `('l')` raggiungono la stessa cellula simbolo. Una riga `('Hello')` seguita più avanti da `=('Hello')` crea due tessuti. Il secondo riceve lo stimolo della riga di invio. Tutti e due rilasciano `Hello` quando sono stimolati.

#### Identità del simbolo e posizione nella trama

La forma abbreviata e quella esplicita seguenti descrivono lo stesso tessuto. Si usa una sola delle due nel programma.

```cell
[Parola] = ('Hello')
```

```cell
[Parola](1..n) = ('H'),('e'),('l'),('l'),('o')
```

Il compilatore identifica le cellule per simbolo e conserva tutte le occorrenze nell'ordine della trama. Qui ci sono **quattro cellule e cinque posti**. La sequenza logica è `(H) = (e) = (l) = (l) = (o)`. I posti 3 e 4 puntano alla stessa cellula con lo stesso Dream. L'ordinatore fa avanzare il cursore di una posizione anche quando l'identità resta uguale.

| Posto | Simbolo | Stimolo ricevuto | Stimolo rilasciato |
| ---: | --- | --- | --- |
| 1 | H | `NULL` | `H` |
| 2 | e | `H` | `He` |
| 3 | l | `He` | `Hel` |
| 4 | l | `Hel` | `Hell` |
| 5 | o | `Hell` | `Hello` |

Ogni passaggio porta il prefisso al posto successivo. Solo al termine la trama invia il testo composto ai destinatari. Il ricevente può essere un'altra cellula, una trama di visualizzazione o una stampante. Il meccanismo vale anche per simboli Unicode. L'apostrofo in `('…')` delimita il testo, mentre a inizio riga introduce un commento.

Una cellula può avere più Entanglement. I legami possono essere definiti dal codice o inizializzati dall’ordinatore e possono mutare. Un lato aperto dell’Entanglement è privo di cellula.

Una composizione sequenziale può contenere trame già dichiarate e riferimenti a cellule. Le virgole separano i posti.

```cell
[BACINO]\(1..n)=[Uomo],(Bacio),[Donna]
```

Qui `[Uomo]` e `[Donna]` sono trame e `(Bacio)` è una cellula. Per ogni passaggio, il compilatore unisce l'uscita aperta del posto precedente all'ingresso aperto del successivo quando entrambi sono univoci. I connettori che non vengono selezionati restano aperti. Se un lato espone più connettori, questa forma lascia aperto quel passaggio.

## Tessuti dei dispositivi

### Inizializzazione e librerie (bozza)

Un file iniziale eseguibile dal compilatore crea i tessuti legati all'hardware. Per il monitor, `[MONITOR](n)` è la forma di esempio: `n` corrisponde al numero di pixel della risoluzione disponibile e il tessuto contiene una cellula per pixel. La risoluzione si determina all'inizializzazione.

Una libreria può esporre `[MONITOR.TEXT]` come destinatario di uno stimolo testuale. La libreria trasforma il testo in aggiornamenti delle cellule del monitor. `[MONITOR](n)` e `[MONITOR.TEXT]` sono forme di progetto da definire. Restano aperti il formato del file iniziale, il modo in cui ottiene la risoluzione e la forma dello stimolo testuale.

### Collegare Keyboard al video

```text
[KEYBOARD] = [VIDEO-TEXT]
```

La dichiarazione collega l’Output di `KEYBOARD` all’Input di `VIDEO-TEXT`. Per questi due nomi standard il bootstrap carica le definizioni di libreria quando mancano dal sorgente. Ogni pressione attraversa l’Entanglement come un singolo carattere. `VIDEO-TEXT` lo converte in pixel e li invia a `Video`.

Una dichiarazione di collegamento può seguire l’invio iniziale. Il compilatore costruisce i legami prima dell’esecuzione. Uno stesso Input del tessuto può ricevere stimoli da più Output collegati. In questo esempio uno stimolo nullo avvia `HELLO`, mentre `KEYBOARD` è operativo e può emettere un carattere anche mentre un altro ramo è in attesa. `VIDEO-TEXT` elabora gli stimoli man mano che arrivano. Se `HELLO` ha già raggiunto `VIDEO-TEXT` al momento della pressione, viene visualizzato prima della lettera.

```text
[HELLO] = ('Hello')
[VIDEO-TEXT](1..n) = (RasterizeText) =
= [HELLO] = [VIDEO-TEXT]
[KEYBOARD] = [VIDEO-TEXT]
```

Se gli stimoli arrivano più rapidamente di quanto `VIDEO-TEXT` riesca a elaborarli, il tessuto può clonarsi per smaltire il carico, se ci sono risorse disponibili. Questa politica resta da implementare. Restano da definire la misura dell’accumulo, il limite dei cloni e la distribuzione degli stimoli tra i cloni.

### Dalla struttura agli stimoli e ritorno

Una trama contiene posti. Un posto può riferirsi a una cellula o a un'altra trama. Uno stimolo che attraversa un Entanglement resta un dato finché un operatore richiede una trasformazione.

```cell
[RETE](1..n) = (A),(B),(C)
[GENERATORE] =>+ [RETE]
```

Il compilatore crea `[GENERATORE]` se manca e vi inserisce `[RETE]` una sola volta. Il primo posto di `[GENERATORE]` contiene la trama intera. Gli indici di `(A)`, `(B)` e `(C)` restano relativi a `[RETE]`. Se `(C)` emette `42` e il connettore è aperto, `42` resta nella FIFO di uscita. La dichiarazione `(42)` crea invece una cellula che restituisce quel valore.

Una nuova trama con una lista di membri senza ordinatore esplicito, per esempio `[RETE] = (A),(B),(C)`, usa `(1..n)`. La stessa regola vale per una trama vuota creata da un inserimento. La forma `[A] = [B]` continua a indicare un passaggio. Un ordinatore già dichiarato resta associato alla trama.

| Forma | Effetto |
| --- | --- |
| `[A] =>+ [B]` | Inserisce la trama B nella trama A, se manca. |
| `[S] =>+() [T]` | Ogni stimolo utile di S materializza una cellula in coda a T. |
| `[S] =>-() [T]` | Uno stimolo utile scollega da tutti i rami il membro indicato dall'offset maggiore, oppure l'ultimo posto nella sequenza predefinita. La cellula resta viva. |
| `[S] =->() [T]` | Uno stimolo utile scollega la testa della sequenza, in posizione 1. La cellula resta viva. |
| `[S] =>+[] [T]` | Aggrega una struttura cellulare già costruita. Una cellula singola entra in una trama anonima, una trama mantiene la propria composizione. I dati ordinari sono consumati senza inserimenti. |
| `[S] =>+() =>+[] [T]` | Crea una cellula e una nuova trama anonima per ogni stimolo utile. |
| `(A) ()=> [Canale]` | Trasmette la struttura della cellula come stimolo. |
| `[R] ()=> [Canale]` | Trasmette la rete conservando i Dream delle cellule e omettendo quelli di tutte le trame. |
| `[R] []=> [Canale]` | Conserva anche il Dream di ogni trama, a qualunque profondità. |

`NULL` occupa un posto nella FIFO. Gli operatori di aggregazione e distacco lo consumano senza cambiare la composizione e senza riattivare la destinazione. Il numero zero rimane un dato valido. Un filtro che vuole fermare la propagazione evita di scrivere in `OUTPUT`.

#### Contenuto della cellula

Per numeri, valori con dominio esplicito e alberi di dati, `=>+()` memorizza una copia nel Dream della cellula. A ogni stimolo la cellula restituisce il dato con il suo dominio. Nei tessuti di simboli è possibile riusare una cellula esistente e assegnarle più posti distinti. Se dopo la destinazione compare un passaggio, per esempio `[S] =>+() [T] = [VIDEO-TEXT]`, la trama aggiornata viene stimolata e il risultato prosegue sul collegamento.

```cell
[Generatore]({Kernel:
  OUTPUT = 10;
  OUTPUT = NULL;
  OUTPUT = 20;
  OUTPUT = 30;
  SLEEP;
})
[Generatore] =>+() =>+[] [Organismo] = [VIDEO-TEXT]
```

L'esempio [materializza.cell](examples/materializza.cell) crea tre trame anonime distinte dentro `[Organismo]`. Ciascuna contiene una cellula. Il video mostra in successione `10`, `20` e `30`.

#### Trasporto del codice e del patrimonio

`OUTPUT = KERNEL[1]` trasmette solo il codice del Kernel selezionato. `=>+()` ne fa una cellula con Dream inizialmente vuoto. `OUTPUT = CELL` trasmette invece la struttura della cellula corrente con tutti i Kernel e le loro chiavi, il Dream e la Fitness. Entrambe le forme hanno dominio `CELL_CODE`. Si può usare anche `CELLCODE` nel confronto del dominio. La lettura di `CELL` è di sola lettura. La copia ricostruita riceve una nuova identità locale e conserva l'origine. Parte da `BIRTH` con FIFO e `SIGNAL` vuoti.

```cell
[Madre]({Kernel: OUTPUT = CELL; SLEEP;})
[Madre] =>+() [Colonia]
```

Il trasporto di una rete mantiene l'ordine dei posti e i riferimenti condivisi. Il pacchetto contiene la struttura interna, con gli ordinatori e le informazioni sui collegamenti dinamici. I connettori esterni restano fuori dalla copia. La ricostruzione esegue il codice della copia con un nuovo ciclo. Per riprendere da un'istruzione sospesa con le code originarie usare la [criogenesi](#age-e-criogenesi).

```cell
[Sistema] []=> [Trasporto]
[Trasporto] =>+[] [Copia]
```

In [trasporto.cell](examples/trasporto.cell) il canale riceve una rete annidata, verifica il dominio e la inoltra. La copia calcola `40 + 2` e mostra `42`. Sostituendo `[]=>` con `()=>` si omettono ricorsivamente i Dream di Sistema e Modulo. Quelli delle cellule Base e Incremento restano nella copia. Il trasferimento lascia intatto il patrimonio di partenza. I [test di materializzazione](tests/materialization.test.mjs) verificano anche le copie indipendenti e il passaggio attraverso un salvataggio.

#### Trasporto ricorsivo in Cell 0.4

La Machine fotografa la composizione corrente della trama al momento del trasporto. Il pacchetto contiene i suoi membri, gli ordinatori, le sequenze dinamiche e i riferimenti condivisi. Se due sottotrame usano la stessa cellula, la ricezione crea una sola istanza per entrambe. Una seconda ricezione dello stesso pacchetto genera una nuova rete indipendente.

| Contenuto della copia | `()=>` | `[]=>` |
| --- | --- | --- |
| Kernel e Dream correnti delle cellule | Sì | Sì |
| Dream della trama radice e di ogni sottotrama | No | Sì |
| Ordine dei membri, rami condivisi e offset dinamici | Sì | Sì |
| FIFO in attesa, cache SIGNAL e ultimo OUTPUT | No | No |

Nell'[esempio a tre livelli](native/examples/trasporto-modulo.cell) Sistema contiene Sezione, che contiene Modulo. La cellula Base ricava `40` dal proprio Dream. Incremento aggiunge `2`. Anche con `()=>` il risultato della copia è `42`, perché il dato appartiene a Base.

```cell
[Modulo](1..n) = (Base),(Incremento)
[Sezione](1..n) = [Modulo]
[Sistema](1..n) = [Sezione]
[Canale]({Kernel: OUTPUT = INPUT; SLEEP;})
[Sistema] ()=> [Canale]
[Canale] =>+[] [Ricezione] = [VIDEO-TEXT]
```

Per includere anche l'esperienza delle tre trame si sostituisce `()=>` con `[]=>`. Se la sorgente cresce tramite `=>+()`, ogni nuovo invio fotografa la rete aggiornata. Le copie già consegnate rimangono invariate. I collegamenti esterni alla rete originale restano sulla Machine di partenza. Il checkpoint della Machine conserva anche le code in transito e il punto di esecuzione dei Kernel.

La materializzazione di codice esegue istruzioni ricevute. Collegare questi operatori a sorgenti fidate o predisporre una cellula di controllo a monte.

### Aggiunta e rimozione in coda

```text
[HELLO] = ('Hello')
[VIDEO-TEXT](1..n) = (RasterizeText) =
= [HELLO] = [VIDEO-TEXT]
[FilterChar] = ({Kernel: IF INPUT != BACKSPACE : OUTPUT = SIGNAL; SLEEP;})
[DeleteChar] = ({Kernel: IF INPUT == BACKSPACE : OUTPUT = SIGNAL; SLEEP;})
[KEYBOARD] = [FilterChar] =>+() [HELLO] = [VIDEO-TEXT]
[KEYBOARD] = [DeleteChar] =>-() [HELLO] = [VIDEO-TEXT]
```

Le due trame che partono dalla stessa uscita di `KEYBOARD` ricevono una copia dello stesso stimolo. Il passaggio `= [Filtro] =>+() [Testo]` usa l'uscita del filtro per materializzare un posto nella sequenza. Se la cellula del simbolo esiste, la Machine aggiunge un nuovo riferimento a quella cellula. Altrimenti crea la cellula e deposita il simbolo nel Dream. Uno stimolo `NULL` non modifica la composizione.

Per esempio, aggiungere `l` a `Hello` produce `Hellol` con sei posti e ancora quattro cellule. `=>-()` scollega il sesto posto e lascia intatti il terzo e il quarto. Dopo il distacco dell'ultimo posto la trama emette il testo vuoto. Un'altra cancellazione non genera una nuova emissione. Una nuova pressione può riutilizzare una cellula ancora disponibile. La gestione della sua durata di vita resta alla Cell Machine.

Ogni pressione stimola entrambi i filtri. In ciascun filtro la condizione legge il carattere da `INPUT` una sola volta. Se è vera, il Kernel inoltra il carattere tramite `SIGNAL`. Se è falsa, il Kernel conclude il ciclo senza scrivere in uscita e il ramo si ferma. La forma compatta di `DeleteChar` è `? INPUT == BACKSPACE : OUTPUT = SIGNAL;`.

Nell'esempio [hello-cell.cell](examples/hello-cell.cell), `=>+()` aggiunge il simbolo alla sequenza. Backspace attiva `=>-()`, che scollega l’ultimo posto e porta l’uscita sul nuovo estremo. Su una trama vuota Backspace lascia invariata la composizione. Il distacco conserva la cellula e gli eventuali altri posti che la usano. I simboli raggiungono `VIDEO-TEXT` come stimoli ordinari.

### Tessuto di testo sopra Video

```text
[Video]( {Device: VIDEO;}{Kernel: INPUT; SLEEP;} )
[RasterizeText]( {Kernel:
READ INPUT text;
ALLOC PIXELS frame;
EACH symbol IN text;
LOOKUP glyph BITMAP_FONT symbol;
APPEND frame glyph;
END EACH;
OUTPUT = @frame;
} )
[RasterizeText] = [Video]
[VIDEO-TEXT](1..n) = [RasterizeText] =
= ('Hello') = [VIDEO-TEXT]
```

L’esempio [hello-cell.cell](examples/hello-cell.cell) dichiara il tessuto `HELLO` una volta e lo stimola per nome. La cellula `RasterizeText` è caricata dal file.

```text
[HELLO] = ('Hello')
[VIDEO-TEXT](1..n) = (RasterizeText) =
= [HELLO] = [VIDEO-TEXT]
```

Il tessuto di simboli consegna al tessuto `VIDEO-TEXT` lo stimolo composto in sequenza. `RasterizeText` è una cellula di libreria. `READ INPUT` scrive lo stimolo in un registro e `ALLOC PIXELS` alloca un buffer. `EACH … IN …` e `END EACH` percorrono i simboli. `LOOKUP … BITMAP_FONT …` legge un glifo dalla tabella e `APPEND` lo scrive in coda al buffer. `OUTPUT = @frame` legge il buffer dal registro `frame`. L’Entanglement `[RasterizeText] = [Video]` porta la mappa di pixel a `Video`. Il bootstrap usa glifi bitmap per lettere latine di base, cifre e alcuni segni. Il glifo `?` rappresenta i caratteri fuori dal repertorio. Cell Studio mostra la mappa in corrispondenza del transito e della ricezione. La CLI mostra il testo associato al fotogramma. Il tessuto di pixel dimensionato sulla risoluzione del monitor resta nel progetto di inizializzazione.

I nomi delle cellule e delle etichette possono contenere il trattino dopo il primo carattere. Dentro un ordinatore si possono mescolare riferimenti a file e a definizioni già disponibili, come `(KEYBOARD)[MostraTesto]`. La CLI cerca il file accanto al sorgente che lo richiama, poi in `devices/` e `library/`. Cell Studio usa le due librerie di progetto. `RasterizeText.cell` appartiene a `library/` e carica il dispositivo `Video` da `devices/`. Il file richiamato espone la definizione con lo stesso nome e può contenere altre cellule e tessuti.

### Sincronizzazione tramite OUTPUT(nome)

La forma `IF OUTPUT(nome) == valore : OUTPUT = risposta;` attende un evento dell'uscita principale della cellula indicata. Anche `?` può introdurre il confronto. Nel profilo comune C e Node.js, nome identifica una cellula oppure una trama con una sola cellula. Valore e risposta possono essere numeri non negativi o `OFF`.

```cell
[Clock]({Kernel: OUTPUT = 2; OUTPUT = 7; OUTPUT = 2; SLEEP;})
[Primo]({Kernel: READ INPUT dato; IF OUTPUT(Clock) == 7 : OUTPUT = 40; SLEEP;})
[Secondo]({Kernel: READ INPUT dato; IF OUTPUT(Clock) == 2 : OUTPUT = 42; SLEEP;})
[Sequenza](1..n) = (Primo),(Secondo)
= [Clock],[Sequenza]
[Secondo] = [Printer]
```

Nell'[esempio di ascolto](native/examples/ascolto.cell) Primo scarta il primo 2 e consuma il 7. Secondo parte con il 40 ricevuto dall'ordinatore e trova il secondo 2 nella FIFO di ascolto. Printer riceve 42. Se quel secondo 2 manca, il Kernel resta in attesa sulla stessa istruzione, senza rileggere il suo INPUT.

- La Machine accoda una copia di ogni emissione, comprese le ripetizioni. Il legame di ascolto lascia disponibili le consegne ordinarie. La lettura locale di `OUTPUT` conserva il significato di ultimo valore inviato.
- I posti della stessa sequenza condividono la FIFO per quella sorgente. [Due trame indipendenti](native/examples/ascolto-parallelo.cell) hanno FIFO separate e possono reagire entrambe allo stesso evento.
- `OUTPUT(Audio)` osserva la voce standard. Una cellula clonata in `[Audio2]` ha una propria uscita. I valori che produce non rientrano nella FIFO di ascolto di Audio.
- In un collegamento diretto `[R] = [C]`, dove R è una trama lineare e C una cellula, ogni posto di R può inviare la sua uscita a C. L'emissione raggiunge la FIFO di C subito. L'ordinatore stabilisce la continuazione. Un `DELAY` successivo all'emissione trattiene il passaggio al posto seguente.
- La posizione appartiene alla trama. Nell'[esempio con posizioni ripetute](native/examples/posizioni.cell), `[R](1..n)=(A),(A),(B)` usa due volte la stessa cellula A. Con `[R] = [C] = .`, dopo B la sequenza torna al primo posto di R. La cellula ordinaria C riceve 1, 1, 2 a ogni giro. La stampa serve solo a osservare il risultato.

La [prova di Brilla](docs/device-0.4.md#verificare-brilla) esegue entrambe le trame con lo stesso sorgente su C e Node.js. L'ascolto nominativo descritto qui è locale alla Machine.

### Device in Cell e driver locali

L’area `Device:` dichiara il collegamento provvisorio con un’interfaccia fornita dalla Machine. Sta sullo stesso livello del Kernel. I file in [devices](devices/) definiscono le cellule base. Le operazioni di lettura, propagazione e sospensione sono espresse nel loro Kernel. Una nuova interfaccia può essere associata a un driver C tramite il nome dichiarato. Il nome della cellula resta libero.

Con `= [Prima],[Seconda]` la Machine inizializza entrambe le trame. I device di ingresso aspettano un evento reale. La forma `READ INPUT registro` preleva dal connettore che ha dati da consegnare. Se più FIFO sono pronte, il profilo C sceglie la prima nell’ordine dei connettori. In una normale espressione `INPUT` mantiene il significato di `INPUT[1]`.

Nelle cellule di uscita l’istruzione autonoma `INPUT;` consegna al driver il valore estratto dalla FIFO. Le cellule di ingresso emettono attraverso `OUTPUT = INPUT;`. Per Audio la primitiva `SOUND INPUT = OUTPUT;` consegna lo stimolo al driver e lo ripubblica. La [guida ai device](docs/device-0.4.md) descrive l’interfaccia C, i limiti dei driver da terminale ed esempi eseguibili nei due motori.

```text
[Video]( {Device: VIDEO;}{Kernel: INPUT; SLEEP;} )
[Audio]( {Device: AUDIO;}{Kernel: SOUND INPUT = OUTPUT; SLEEP;} )
[Printer]( {Device: PRINTER;}{Kernel: INPUT; SLEEP;} )
[KEYBOARD]( {Device: KEYBOARD;}{Kernel: OUTPUT = INPUT; SLEEP;} )
[Mouse]( {Device: MOUSE;}{Kernel: OUTPUT = INPUT; SLEEP;} )
[Natural]( {Device: NATURAL;}{Kernel: OUTPUT = INPUT; SLEEP;} )
[La]( {Kernel: READ INPUT nota; OUTPUT = 440; DELAY 450; SLEEP;} )
[Pausa]( {Kernel: READ INPUT nota; OUTPUT = OFF; DELAY 450; SLEEP;} )
[MELODIA](1..n) = [La][Pausa] =
[MELODIA] = [Audio]
```

In [Brilla](examples/brilla.cell) la prima nota consuma il `NULL` di avvio. Ogni nota successiva riceve lo stimolo della precedente dopo il suo `DELAY`. La stessa cellula può comparire più volte nella melodia. `READ INPUT nota` preleva lo stimolo dal connettore che ha attivato quel posto e lo salva nel registro `nota`. Il valore può essere `NULL`, una frequenza o `OFF`. Il Kernel termina il ciclo con `SLEEP` e si risveglia alla consegna successiva.

`VIDEO`, `AUDIO` e `PRINTER` ricevono stimoli. `KEYBOARD` e `MOUSE` si attivano quando il bootstrap consegna un evento del loro tipo. La cellula `[KEYBOARD]` conserva l’ultimo carattere premuto e lo emette come stimolo di uscita a ogni pressione, anche quando due pressioni consecutive producono lo stesso carattere. Nel simulatore, `--keyboard Ciao` rappresenta quattro pressioni distinte, nell’ordine `C`, `i`, `a`, `o`. Un input vuoto rappresenta l’assenza di pressioni. `OUTPUT` rilascia un valore attraverso gli Entanglement dichiarati fuori dal Kernel. `[Sorgente] = [Destinazione]` collega l’Output della sorgente alla destinazione senza aspettare la fine del Kernel. Se la sorgente è un tessuto, ricevono quel legame le cellule che lo compongono. `DELAY` trattiene la continuazione della catena, così la frequenza già ricevuta da `Audio` continua a suonare durante l’attesa.

In `brilla.cell`, il file del device dichiara `(Audio) =>+ [Audio]`. Il programma dichiara `(Audio) =>+ [Audio2]` per aggiungere una copia in una trama distinta. Se la cellula `Audio` non risulta ancora dichiarata, questa forma carica il device `Audio.cell`, che fornisce anche la trama standard `[Audio]`. La forma statica `(cellula) =>+ [TRAMA]` clona una cellula dichiarata e aggiunge la copia in coda alla trama ordinata, creandola se manca. La copia ha Kernel, Dream ed Entanglement propri.

Con `SOUND INPUT = OUTPUT` la cellula audio emette la frequenza ricevuta (oppure `OFF`) anche come stimolo osservabile. In `IF OUTPUT(Audio) == 349.23 : OUTPUT = 174.61`, il posto attivo della trama attende uno stimolo corrispondente dall'uscita di `Audio`, poi emette `174.61`. Gli stimoli si leggono in ordine di emissione e le note successive della stessa trama proseguono da dove si era fermata la lettura. In Brilla il basso ascolta solo l'uscita della trama standard `[Audio]` e suona attraverso la copia in `[Audio2]`. Entrambe le trame ricircolano con `.`.

Il bootstrap mostra il video nel terminale, usa l'uscita audio di Windows e presenta la stampante come anteprima testuale. I flag `--keyboard` e `--mouse` consegnano stimoli testuali simulati, nell'ordine indicato, dopo l'eventuale stimolo iniziale del programma. Le forme precedenti `WRITE`, `SOUND` con operando e `CLOSE` restano leggibili per i programmi esistenti.

## Kernel 0.3

La versione 0.3.0 si esegue dai sorgenti con Node.js. La tabella collega le operazioni del Kernel alle prove della Machine di riferimento.

| Area | Operazioni coperte | Prova |
| --- | --- | --- |
| Stimoli | `INPUT` consuma una voce, `SIGNAL` conserva la lettura, `OUTPUT` accoda una copia, `AVAILABLE` distingue una FIFO vuota da un valore `NULL` | [Machine](tests/machine.test.mjs) |
| Calcolo | `ADD SUB MUL DIV MOD NEG ABS REAL IMAG CONJ`, domini espliciti, ampliamento dei valori liberi e anomalie | [Numeri](tests/numbers.test.mjs) |
| Decisioni | Confronti, `IF`, `?`, `AND OR XOR NOT SHL SHR ROL ROR` | [Kernel di prova](examples/kernel-base.cell) e [numeri](tests/numbers.test.mjs) |
| Memoria | Lettura e scrittura del Dream, `EXISTS DELETE CLEAR SIZE SWAP MERGE`, copia dei rami | [Strutture](tests/structure.test.mjs) |
| Navigazione | `FOR FILTER ORDER`, cursore privato, selezione per chiave o valore, salita e discesa tra livelli | [Libri](tests/book.test.mjs) |
| Tempo e attese | `TIME DURATION DELAY WAIT SLEEP WAKE`, ripresa e nuovo ciclo | [Tempo](tests/time.test.mjs) e [risveglio](tests/sleep.test.mjs) |
| Rete | Indirizzi, identità, stato, modifica degli entanglement e propagazione secondo gli ordinatori | [Machine](tests/machine.test.mjs) e [ricircolo](tests/feedback.test.mjs) |

### Prova ripetibile su più implementazioni

Il file [core-0.3.json](tests/fixtures/core-0.3.json) raccoglie le sequenze di testi attesi per gli esempi deterministici. Le prove con eventi, limiti di osservazione o dispositivi sono specificate anche in [standalone.test.mjs](tests/standalone.test.mjs). Avviare ogni programma con un Dream iniziale pulito e confrontare ogni emissione, inclusi ordine e ripetizioni. Per esempio [kernel-base.cell](examples/kernel-base.cell) emette `42`, `0`, `256`, `3`, `1`. I test dei singoli componenti controllano anche domini, code e stato interno che il testo visualizzato non distingue.

Eseguire `node --test tests/standalone.test.mjs` per provare gli esempi con una Machine indipendente e `node --test` per la suite completa. Il confronto dei risultati va mantenuto durante il passaggio a una Machine nativa. Il file JSON descrive risultati osservabili, senza imporre un formato binario agli opcode.

### Limiti della versione 0.3.0

La tabella seguente distingue i limiti attuali dalle funzionalità sperimentali di evoluzione e distribuzione.

## Stato delle regole

Le sezioni precedenti descrivono anche il comportamento previsto dal linguaggio. Questa tabella distingue ciò che il compilatore e la Cell Machine di riferimento 0.4.0-rc.1 eseguono dalle regole ancora da completare. La suite si esegue dalla radice con `node --test`.

| Regola | Stato nel bootstrap |
| --- | --- |
| Composizione, riferimenti, costanti e tessuti di simboli | Verificati negli esempi e nei test. |
| Sequenza, intervalli, posti da fine catena e parallelismo | Verificati, compreso l'avvio implicito delle trame con ingresso aperto. |
| Ricircolo con `.` | Verificati ritorno locale e di catena, ingressi sequenziali e paralleli, prima trama annidata e uscite audio indipendenti. Vedi i [test di ricircolo](tests/feedback.test.mjs). |
| Nomi, indici e librerie | Verificati costanti numeriche, cellule inizializzate, alias di trama, caricamento al primo riferimento e assegnazione automatica in assenza del file. Una libreria invalida produce un errore. |
| Entanglement | Verificati chiavi sparse con dominio, FIFO distinte, lettura distruttiva di INPUT, SIGNAL condiviso, ultimo OUTPUT, ADDRESS e modifica dinamica dei legami. |
| Kernel | Più Kernel condividono il Dream e competono per le letture. I cicli autonomi proseguono anche a FIFO vuota, senza scritture nel Dream e senza `DELAY`. |
| Composizione dinamica | Verificati inserimento strutturale, materializzazione di dati e codice, distacco, trasporto ricorsivo con e senza i Dream delle trame. Le prove coprono sequenze dinamiche, offset, rami paralleli, ritorno locale e ripristino delle FIFO. |
| Clonazione e distribuzione | CLONE locale e remoto, firma di origine condivisa, copie indipendenti del Dream, FIFO e SIGNAL inizialmente vuoti. La Machine distribuisce i nuovi stimoli con pesi basati sui tempi e sul lavoro in corso. Il programma può trasferire un lotto tramite AVAILABLE, INPUT e OUTPUT. La sincronizzazione delle riserve resta in verifica. |
| Ciclo di vita | Verificati SLEEP, WAKE, veto e risveglio al primo stimolo. Verificate le direttive NOT persistenti e la raccolta per inattività. Resta sperimentale l'archiviazione delle cellule sospese. |
| RNA | Aggiunta e sostituzione di Kernel tramite codice Cell, con validazione prima dell'innesto. Vedi i [test di esecuzione](tests/rna.test.mjs). |
| Sincronizzazione osservando `OUTPUT(Audio)` | Verificata in Brilla. `WAIT` supporta condizioni su più sorgenti con `AND`, `OR` e parentesi. |
| Dream | Memoria indicizzata, richiamo esatto e previsione numerica sperimentale a base radiale. Le trame numeriche sequenziali annidate apprendono ma eseguono ancora i propri membri. Restano da sviluppare il modello multidimensionale generale e la risposta autonoma dei tessuti. |
| Fitness | Il fattoriale usa una prima politica di clonazione e riduzione delle repliche. Restano da sviluppare la valutazione congiunta di CPU, memoria e code, la mutazione automatica dei Kernel e la verifica isolata dei candidati. |
| Genome | Il sorgente può inizializzare il Dream. La Machine salva e ripristina lo stato tramite checkpoint. Monitor e blockchain opzionali supportano il [recupero](docs/recovery.md). La trascrizione automatica dello stato evoluto in sorgente Cell resta un obiettivo di ricerca. |
| Studio e Machine | Esecuzione normale e debug, più Machine, osservazione e riconnessione allo stesso programma finché la Machine resta attiva. La chiusura dell'editor e l'arresto della Machine hanno effetti diversi. |
| Audio | Riproduzione di voci distinte e sincronizzazione nell'esempio Brilla. Resta aperto il riuso dei campioni audio tramite Dream. |
| Ordinatori composti | `(n-1=n)` funziona in parallelo e `1..n-1=n` in sequenza. Le liste combinate come `1,4,6=n=3,4,2` collegano le sorgenti all'ultimo posto e la sua uscita alle destinazioni. In `1..(2,3)..4` i rami paralleli convergono in ordine di arrivo. L'indice relativo `=1` richiede una regola completa. |
| Monitor | Il video riceve bitmap. Resta aperta l'inizializzazione delle cellule a partire dalla risoluzione. |

## Cosa compila oggi

Il compilatore in `src/cellc/` esegue un programma scritto in Cell. I file in `examples/` sono programmi. Accetta l'ordinatore sequenziale `(1..n)`, la costante `(1)`, lo schema inline della cellula, `examples/hello-cell.cell`, `examples/contatore.cell`, `examples/fattoriale.cell` e `examples/brilla.cell`. `examples/contatore.cell` scrive il conto nel dream con `SCRIVI DREAM`. Il dream tiene la tabella degli stimoli, il tempo e la frequenza. Nel contatore il legame imparato si fissa quando lo stesso input ha dato lo stesso output due volte e il tempo è stato misurato: lo stimolo successivo esce dal dream e il kernel non viene eseguito. `node src/cellc/cli.mjs run examples/brilla.cell --out build` la prima volta crea un oggetto cellula per ciascuna cellula. L'oggetto ha le aree `Dream`, `Fitness` e `Kernel`, gli Entanglement, lo stream, i canali di ingresso e di uscita e il genotipo. Per le note l'ordinatore `(1..n)` crea gli Entanglement in sequenza tra una cellula e la successiva. Ogni legame sta in output sulla cellula che invia e in input sulla cellula che riceve, e la sinapsi punta all'altra cellula. La stessa nota ripetuta è lo stesso oggetto, quindi `Do` ha più legami. `MELODIA` non tiene i legami. Sulla prima cellula, `Do`, il legame di input è scollegato da un lato e intercetta lo stimolo esterno. `Si` resta senza. Lo stimolo, nullo o un altro, entra nelle linee rimaste aperte e da lì segue i legami. Dopo i legami di ogni sequenza, i legami ancora aperti si sistemano con l'ordinatore delle etichette. Il `Kernel` della nota rilascia la frequenza con `OUTPUT`. `Audio` la riceve attraverso l’Entanglement, mentre `DELAY` trattiene la continuazione della frase. La pausa invia `OFF` al tessuto audio. Gli oggetti sono thread aperti insieme. La volta dopo, se quei file esistono già, gli oggetti si ricompongono dai file e `=` invia solo lo stimolo nullo, che attiva la stessa propagazione. Accetta anche l'ordinatore `(n)`: in creazione scrive i legami in parallelo, e lo stimolo li segue insieme. Accetta un intervallo o un posto, come `(4..7)`, `(6..n-1)` e `(n-4)`: crea i legami interni tra quei posti e i legami esterni di input e di output agli estremi. Accetta l'ordinatore delle etichette. Compila anche `(n-1=n)` per collegare in parallelo i posti precedenti al posto finale.
