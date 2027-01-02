# Cell 0.4.0-beta.4 · Manuale delle primitive del Kernel

[Guida pratica](guida.md) · [Sintassi ufficiale](../docs!syntax.md) · [Esempi](../examples/) · [English overview](../README.md)

Il manuale copre la Machine di riferimento in Node.js. Per la CLI C17 verifica il [profilo nativo](../native/README.md) e i [driver](device-0.4.md). Entrambi i runtime dichiarano la stessa versione. Il protocollo CEL/3 e il formato CELL/1 hanno versioni indipendenti.

Il Kernel è un ciclo di istruzioni dentro una cellula. Per leggere questo manuale parti dall'effetto che vuoi ottenere. Nelle tabelle, `d` indica la destinazione, `x` e `y` gli operandi, `i` una chiave e `k` la chiave di un Kernel. Sostituiscili con espressioni Cell. Ogni istruzione termina con `;`. I blocchi completi sono eseguibili in Studio.

| Voglio… | Vai a |
| --- | --- |
| Ricevere, controllare o inoltrare un dato | [1. Stimoli](#stimoli) |
| Conservare valori, copiare e unire alberi | [2. Dream](#dream) |
| Calcolare, confrontare e trattare le anomalie | [3. Calcolo](#calcolo) |
| Coordinare più Kernel | [4. Controllo](#controllo) |
| Filtrare e ordinare una collezione | [5. Navigazione](#navigazione) |
| Misurare il tempo | [6. Tempo](#tempo) |
| Identificare cellule e cambiare legami | [7. Rete](#rete) |
| Gestire ciclo di vita, repliche e codice | [8. Evoluzione](#evoluzione) |
| Usare dispositivi o leggere sorgenti storici | [9. Librerie](#librerie) |

<a id="stimoli"></a>
## 1. Stimoli

Ogni connettore ha una FIFO. L'ingresso della cellula ricevente e l'uscita della mittente hanno code distinte. Senza indice si usa il connettore 1.

| Espressione o istruzione | Effetto osservabile |
| --- | --- |
| `INPUT`, `INPUT[2]` | Estrae la testa della FIFO e aggiorna `SIGNAL` sullo stesso canale. A coda vuota restituisce `NULL` e azzera la cache di quel canale. |
| `INPUT[2];` | Consuma anche se il valore non viene assegnato. |
| `SIGNAL`, `SIGNAL[2]` | Ultima lettura, condivisa dai Kernel della cellula e di sola lettura. |
| `AVAILABLE(INPUT[2])`, `AVAILABLE(OUTPUT[1])` | Numero di stimoli in attesa. Una voce di dominio `NULL` conta uno. |
| `OUTPUT = x;`, `OUTPUT[2] = x;` | Accoda una copia indipendente. Omettere la scrittura impedisce la propagazione. Scrivere `NULL` invia un dato. |
| `OUTPUT[2]` | Legge l'ultimo valore scritto senza estrarlo. |
| `INPUT(A)[1]`, `OUTPUT(A)[1]` | Seleziona un canale della cellula indicata. Anche la lettura di un INPUT qualificato consuma. |

`OUTPUT[2] = INPUT[1];` trasferisce una voce. Per delimitare un lotto, salva `AVAILABLE(INPUT[1])` nel Dream una volta e decrementa il contatore a ogni inoltro. Riserva quel consumo a un solo Kernel. Vedi [trasferisci-fifo](../examples/trasferisci-fifo.cell).

`INPUT[1][2]` estrae l'intero stimolo e ne legge il ramo 2. Se devi accedere a più campi, usa `DREAM[1] = INPUT;` e consulta la copia. La lettura ripetuta di `INPUT` passerebbe allo stimolo successivo.

<a id="dream"></a>
## 2. Dream

Il Dream è locale alla cellula e condiviso dai suoi Kernel. La Machine serializza le singole scritture. Una sequenza di più istruzioni può essere interrotta da altri Kernel.

| Forma | Risultato |
| --- | --- |
| `DREAM[1][10] = 200;` | Crea il percorso necessario in una struttura sparsa. Una lettura assente vale `NULL`. |
| `DREAM[2] = DREAM[1];` | Copia tutto il ramo. Scrivere un valore sul padre sostituisce il sottoalbero precedente. |
| `EXISTS(DREAM[1])` | Controlla se la chiave è presente, anche quando il valore è `NULL`. |
| `CLEAR DREAM[1];` | Scrive `NULL` e mantiene la chiave. |
| `DELETE DREAM[1];` | Elimina la chiave e i suoi discendenti. |
| `SIZE(DREAM[1])` | Peso complessivo in byte secondo la Machine. |
| `SWAP DREAM[1], DREAM[2];` | Scambia i due valori o rami. |
| `MERGE DREAM[1], DREAM[2];` | Unisce il secondo ramo nel primo. Prevale la foglia di destinazione in caso di collisione. Se occorre sostituire una foglia per scendere nel ramo, la struttura conserva l'anomalia. |

La chiave include il dominio del dato. `1`, `BYTE(1)` e `INT(1)` possono individuare posti distinti. Lo stesso criterio vale per connettori e Kernel. Le anomalie non partecipano alla chiave. `totale = 101` dichiara una costante numerica. `totale = (101)` inizializza una cellula. I nomi distinguono maiuscole e minuscole.

Prova [chiavi](../examples/chiavi.cell), [scambio](../examples/scambio.cell) e [merge](../examples/merge.cell).

<a id="calcolo"></a>
## 3. Calcolo

Nella forma `ADD d, x, y;` la destinazione riceve la somma. In `ADD d, x;` il primo operando è il valore corrente di `d`. Le operazioni unarie accettano `NEG d, x;` oppure `NEG d;`. Una destinazione può essere un ramo del Dream, `FOR VALUE` o un registro `@nome` già definito.

| Primitive | Significato |
| --- | --- |
| `ADD SUB MUL DIV MOD` | Somma, sottrazione, prodotto, divisione e resto. |
| `NEG ABS` | Cambio di segno e valore assoluto o modulo. |
| `REAL IMAG CONJ` | Componente reale, componente immaginaria e coniugato. |
| `EQ NE GT LT GE LE` | Scrivono l'esito di `== != > < >= <=`. Un confronto indefinito può dare `NULL`. |
| `AND OR XOR NOT` | Operazioni logiche o sui bit. `NOT` sul numero libero 5 dà −5. Su `BYTE(5)` dà `BYTE(250)`. |
| `SHL SHR ROL ROR` | Scorrimenti e rotazioni di bit a sinistra e a destra. |
| `CONCAT d, x, y;` | Concatenazione, usata per esempio nella libreria del tempo. |

### Domini e anomalie

`DOMAIN(x)` consulta il dominio. Un valore libero può ampliarsi. Un cast esplicito fissa un dominio. I calcoli con operandi di domini diversi possono tornare liberi. Per richiedere un dominio all'uscita applica il cast al risultato.

- Interi e bit — `BIT`, `BYTE`, `INT`, `UINT`, `INT8`, `INT16`, `INT32`, `INT64`, `UINT8`, `UINT16`, `UINT32`, `UINT64`.
- Altri numeri — `DECIMAL`, `FLOAT`, `DOUBLE`, `RATIONAL(1,3)`, `IMAGINARY(4)`, `COMPLEX(3,4)`.
- Altri cast — `BOOL`, `CHAR`, `DURATION`. Per i valori logici si usano `TRUE` e `FALSE`.

`ANOMALY(x)` restituisce `NULL` oppure la pila delle anomalie del valore. `DIV DREAM[1], 10, 0;` conserva 10 con un'anomalia. `CLEAR ANOMALY(DREAM[1]);` rimuove le anomalie dalla destinazione conservandone il valore. Le copie già inviate rimangono invariate.

```cell
[Limiti]({Kernel:
  ADD DREAM[1], BYTE(255), 1;
  ADD DREAM[2], 255, 1;
  OUTPUT = DREAM[1];
  OUTPUT = DREAM[2];
  SLEEP;
})
[Limiti] = [VIDEO-TEXT]
```

Il video mostra prima 0 e poi 256. Confronta [domini](../examples/domini.cell), [complessi](../examples/complessi.cell) e [anomalie](../examples/anomalie.cell).

<a id="controllo"></a>
## 4. Controllo e sincronizzazione

| Istruzione | Comportamento |
| --- | --- |
| `IF DREAM[1] > 0 : OUTPUT = DREAM[1];` | Esegue la singola istruzione dopo i due punti se il confronto è vero. `?` è la forma breve di `IF`. |
| `WAIT DREAM[1] == 1 AND DREAM[2] != NULL;` | Se la condizione è falsa o indefinita, sospende quel Kernel in `WAITING`. Riprende dalla prossima istruzione quando la condizione è vera. |
| `SLEEP;` | Termina il ciclo corrente. Con uno stimolo successivo riparte dall'inizio. |
| `SLEEP KERNEL[2];` | Interrompe anche un `DELAY` o `WAIT` del Kernel indicato. Restano le scritture già effettuate. |
| `WAKE KERNEL[2];` | Riavvia quel Kernel dall'inizio, anche se era in attesa. |
| `DELAY 250;` | Attende 250 millisecondi, poi prosegue nello stesso ciclo. |

In `WAIT`, `AND` precede `OR` e le parentesi raggruppano i confronti. Ogni cambiamento osservato fa rivalutare la condizione. `WAIT` non prenota le FIFO. Conviene depositare gli stimoli nel Dream e attendere su chiavi condivise. Se `NULL` è un valore ammesso, usa anche una chiave che indichi l'arrivo.

Un Kernel senza sospensione continua anche con Dream invariato. La Machine regola il ritmo. Per una reazione a ogni arrivo termina con `SLEEP;`. Un Kernel che legge sempre `INPUT` può emettere ripetutamente `NULL` a coda vuota. Vedi [ciclo continuo](../examples/ciclo-continuo.cell) e [attese alternative](../examples/wait-alternative.cell).

<a id="navigazione"></a>
## 5. Navigazione

`FOR DREAM[1] FILTER (FOR VALUE > 10) ORDER (FOR VALUE DESC);` costruisce un libro privato del Kernel sul livello corrente. Filtro e ordinamento sono facoltativi. Il cursore parte dal primo elemento. Il libro non è un ciclo di istruzioni.

| Forme | Uso |
| --- | --- |
| `FOR KEY`, `FOR VALUE` | Chiave e valore correnti. Una scrittura su `FOR VALUE` modifica il dato di origine. |
| `FOR COUNT`, `FOR POSITION` | Numero delle voci selezionate e posizione del cursore. |
| `FOR FIRST;`, `FOR LAST;`, `FOR NEXT;`, `FOR PREVIOUS;` | Navigazione nello stesso livello. Fuori dalla selezione la lettura restituisce `NULL`. |
| `FOR DOWN;`, `FOR UP;` | Discesa al livello del valore corrente e ritorno al livello superiore. |
| `ORDER (FOR VALUE ASC)`, `DESC`, `MIDDLE` | Crescente, decrescente o dal centro verso gli estremi. Senza ordine esplicito si conserva quello della struttura. |
| `DREAM[2] = FOR;` | Copia la selezione nel Dream. |

La selezione avviene una volta, i valori restano riferimenti. Una voce modificata resta nel libro. Un nuovo `FOR` lo sostituisce. `WAIT` conserva il cursore, `SLEEP` lo elimina. Prova [for-copia](../examples/for-copia.cell) e [for-albero](../examples/for-albero.cell).

<a id="tempo"></a>
## 6. Tempo

`TIME` è composto da `ERA`, `YEAR` ed `ELAPSED`. Leggi ad esempio `TIME[YEAR]`. `AGE` restituisce una durata della cellula. Avanza durante il riposo e si ferma durante il congelamento. `DURATION` esprime intervalli nel sistema di unità della Machine. La precisione reale si consulta con `MACHINE[TIME][RESOLUTION]`, `MACHINE[TIME][ACCURACY]` e `MACHINE[TIME][SOURCE]`. `DELAY` usa millisecondi.

La conversione civile è nella libreria [CIVIL.cell](../library/CIVIL.cell). Vedi [orologio](../examples/orologio.cell) e [età](../examples/eta.cell).

<a id="rete"></a>
## 7. Rete, indirizzi e identità

| Espressione o istruzione | Effetto |
| --- | --- |
| `ADDRESS` | Indirizzo opaco della cellula. |
| `ADDRESS(INPUT[2])`, `ADDRESS(OUTPUT[1])` | Indirizzo dell'altro estremo oppure `NULL`. Nessuna estrazione dalla FIFO. |
| `DREAM[1] = ADDRESS(INPUT[1]);` | Conserva l'indirizzo prima dello sgancio. |
| `ADDRESS(OUTPUT[2]) = DREAM[1];` | Collega l'uscita all'indirizzo disponibile. |
| `ADDRESS(OUTPUT[2]) = NULL;` | Scollega il canale. Le FIFO dei connettori conservati restano disponibili al riaggancio. |
| `KERNELID`, `CELLID`, `PARENTID` | Chiave del Kernel, identità relativa della cellula e identità della cellula di origine attraverso le generazioni. |
| `MACHINE`, `VERSION` | Ambiente corrente e versione. La Machine di riferimento restituisce `'0.4.0-beta.4'`. |

Il trasferimento con sostituzione dei connettori esterni è un caso distinto. Prima di ritirare quei connettori conserva nel Dream ciò che servirà alla ripresa. Vedi [recupero](recovery.md).

<a id="evoluzione"></a>
## 8. Stati, direttive e codice

`STATE`, `PREVIOUS STATE` e `NEXT STATE` sono letture. Per un Kernel usa ad esempio `STATE(KERNEL[2])`. Le costanti numeriche della Machine includono `BIRTH RUNNING SLEEP WAITING CLONING MIGRATION FITNESS APOPTOSIS`. Una costante di stato sconosciuta in un confronto vale `NULL`.

| Forma | Effetto |
| --- | --- |
| `CLONE;`, `CLONE 'M2';` | Richiede una copia locale o distribuita. Senza operando decide la Machine. La figlia parte in `BIRTH` con Dream indipendente, FIFO e cache vuote. |
| `CLONE DREAM[1];`, `CLONE INPUT;`, `CLONE SIGNAL;` | Valuta una sola volta la destinazione conservandone il dominio. INPUT consuma un solo stimolo. DREAM e SIGNAL permettono di riutilizzare il valore. Gli apici in `'M2'` costruiscono il blocco STREAM. |
| `FITNESS;` | Chiede una valutazione secondo la strategia della Machine. |
| `APOPTOSIS;` | Chiede il ritiro. Predisponi gli inoltri prima dell'isolamento. Le uscite in attesa devono essere smaltite. |
| `NOT CLONE;`, `NOT FITNESS;`, `NOT APOPTOSIS;`, `NOT SLEEP;` | Disabilitano la decisione automatica corrispondente dalla prima esecuzione per la vita della cellula. Le richieste esplicite restano disponibili. |
| `OUTPUT = KERNEL[1];` | Invia un Kernel nel dominio `CELL_CODE`. `RNA(KERNEL[1])` ne offre una struttura RNA. |
| `KERNEL[2] = SIGNAL;` | Installa o sostituisce il codice ricevuto. Solo il Kernel ricevente decide quando eseguire questa istruzione. |
| `OUTPUT = CELL;` | Trasmette la struttura della cellula. |

Una figlia mutata esegue le direttive rimaste nel proprio codice. Il ripristino della stessa cellula conserva quelle già attivate. Per ricevere codice usa solo sorgenti fidate. Verificare il dominio non garantisce la sicurezza del contenuto. Vedi [codice](../examples/codice.cell), [RNA](../examples/rna.cell) e [sicurezza](../SECURITY.md).

<a id="librerie"></a>
## 9. Librerie e istruzioni specializzate

`(+)` è una cellula della [libreria di sistema](../library/system.cell). `ADD` è una primitiva. Analogamente, `(RasterizeText)` è una cellula specializzata e `[VIDEO-TEXT]` una trama. I collegamenti e gli ordinatori si dichiarano all'esterno del Kernel.

- [Audio](../devices/Audio.cell) usa `SOUND INPUT = OUTPUT;` per riprodurre e rendere osservabile la frequenza. I produttori scrivono in OUTPUT.
- [RasterizeText](../library/RasterizeText.cell) usa `READ INPUT`, `ALLOC PIXELS`, `EACH`, `LOOKUP`, `APPEND` ed `END EACH` per comporre un fotogramma. `LOOKUP` richiede una tabella disponibile.
- Il [fattoriale](../examples/fattoriale.cell) mostra il percorso di calcolo con memoria esatta, `ADD DREAM;`, `READ INPUT`, registri `ADD STREAM` e la sintassi storica del calcolo numerico. Il [contatore](../examples/contatore.cell) usa `SCRIVI DREAM;`. Per programmi nuovi, preferisci gli accessi indicizzati e le primitive delle sezioni precedenti.
