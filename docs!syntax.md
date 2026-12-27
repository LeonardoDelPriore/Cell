# Sintassi di Cell

Questa è la sintassi corrente del linguaggio. Si aggiorna qui, nello stesso punto, quando il linguaggio cresce. Le fotografie in `docs/Documentazione originale/` restano l'archivio. Non si rileggono per ricostruire questa sintassi.

Ciò che non è scritto qui non è ancora sintassi.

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

1. Se il programma ha già dichiarato o caricato la definizione, la riusa. Gli alias di una trama raggiungono la stessa definizione.
2. Per un nome ancora sconosciuto, il compilatore cerca prima `symbol.cell` nello spazio locale. La CLI lo cerca accanto al sorgente che contiene il riferimento. In Studio si selezionano i file del progetto in **Librerie locali**. Aprendo un altro sorgente o esempio si azzera la selezione. La regola vale per cellule, trame, collegamenti e clonazioni.
3. In assenza del file locale, il compilatore cerca il nome in [system.cell](library/system.cell) e importa solo la definizione richiesta. Per personalizzare `(+)` basta quindi fornire un file locale `+.cell` che definisca `[+]`.
4. Se il nome manca anche in `system.cell`, la ricerca del file specifico prosegue in `devices/` e poi in `library/`. Si prova il nome previsto e poi la grafia minuscola del file. Il nome esportato nel codice Cell distingue maiuscole e minuscole.
5. Se nessuna libreria contiene il nome richiesto, si procede all'allocazione automatica. Un primo riferimento isolato come `(Nuova)` o `[Nuova]` crea una trama con una cellula priva di Kernel specializzato. La trama usa l'indice esplicito, se presente, oppure il primo libero da 0. In `[Linea](1..n) = (Nuova)` la trama è già specificata e il nuovo membro occupa il posto previsto dall'ordinatore.

Un'etichetta di cellula sconosciuta riceve un indice relativo al programma, distinto dall'indice della trama e dalla posizione nell'ordinatore. In un programma nuovo, `[R](1..n) = (Alpha),(Beta),(Alpha)` usa gli indici di etichetta `0, 1, 0` per tre posizioni distinte.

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

L'ordinatore si applica una sola volta, alla prima definizione della trama. Stabilisce come collegare gli ingressi e le uscite degli elementi della trama. Durante l'esecuzione gli stimoli seguono gli Entanglement esistenti. Solo i Kernel possono modificarli. L'ordinatore non viene riapplicato quando la trama cambia.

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
[A]({Kernel: OUTPUT = 7;})
[B]({Kernel: IF INPUT == 7 : OUTPUT = 8;})
[C]({Kernel: OUTPUT = INPUT;})
[D]({Kernel: OUTPUT = 9;})
[E]({Kernel: OUTPUT = INPUT;})
[F]({Kernel: OUTPUT = INPUT;})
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
[F]({Kernel: OUTPUT = INPUT[1];}{Kernel: OUTPUT = INPUT[2];})
```

## Funzioni cellulari

`+`, `-`, `*`, `/` e gli altri segni elencati sui fogli come operatori matematici o logici non sono operatori. Sono funzioni cellulari: sono cellule. `(+)` è la cellula della somma.

Con `(n-1=n)` i posti da 1 a n-1 mandano i loro stimoli in parallelo al posto n. La cellula che occupa il posto n si attiva a ogni arrivo. Con `1..n-1=n` gli stimoli le arrivano in sequenza secondo l'ordinatore.

In `[somma](n-1=n) = (1)(2)(+)`, il simbolo `+` identifica una cellula specializzata. I nomi `+`, `sum`, `somma` e `Audio` seguono la stessa regola di riferimento. Se la definizione della cellula non è conosciuta, il compilatore cerca il file `.cell` con quel nome. Una definizione del programma può ridefinire la cellula specializzata. Il Kernel della somma mantiene un totale, aggiunge il valore dello stimolo appena ricevuto e rilascia il totale aggiornato. Se il totale iniziale è zero e arrivano prima 1 e poi 2, le uscite sono 1 e 3. Se arriva prima 2, le uscite sono 2 e 3. In un tessuto matematico, una cellula come `azzerasomma` può ricevere il totale emesso da `somma`, moltiplicarlo per `-1` e rimandare il risultato a `somma` come stimolo. Per esempio, restituendo `-3` quando il totale vale `3`, il Kernel di `somma` emette `0` dopo la nuova addizione.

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

Una volta avviato, un Kernel indipendente può continuare a lavorare senza ricevere altri stimoli. In [contatore-autonomo.cell](examples/contatore-autonomo.cell) il cambiamento del Dream rende il Kernel nuovamente eseguibile dopo ogni ciclo.

```cell
[Contatore]({Kernel:
  ADD DREAM[1], 1;
  OUTPUT = DREAM[1];
  IF DREAM[1] >= 5 : SLEEP;
})
[Contatore] = [VIDEO-TEXT]
```

Il video riceve 1, 2, 3, 4 e 5. Togliendo la riga con `SLEEP`, il conteggio prosegue finché la Machine può eseguirlo. Nel bootstrap il pianificatore confronta i valori delle posizioni scritte con quelli di inizio ciclo. Riscrivere un valore identico o aggiornare soltanto la frequenza di accesso non basta per ripartire. Anche `DELAY` può programmare un altro ciclo. Le cellule inserite in una sequenza seguono gli Entanglement e gli ordinatori della trama.

Un semaforo protegge le scritture sul `Dream` condiviso. Anche le scritture sullo stesso `Output` sono protette da un semaforo. Se due Kernel tentano di scrivere contemporaneamente sulla stessa risorsa, scrive un Kernel alla volta. Chi progetta la cellula deve tenere conto dell'ordine in cui le scritture concorrenti possono avvenire.

### Tempo, durate e ora civile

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

Dopo lo scollegamento il Kernel non può più recuperare da quel connettore l'indirizzo della cellula precedente. Se gli servirà per ristabilire il legame, può leggerlo prima dello scollegamento e conservarlo nel `Dream`. Per raggiungere una cellula con cui non ha legami e di cui non conosce l'indirizzo, può farselo comunicare tramite uno stimolo su un collegamento esistente. `ADDRESS` consulta il singolo Entanglement e non offre una ricerca globale delle cellule.

L'indirizzo è un riferimento utilizzabile dal programma Cell. L'ID locale di esecuzione e la firma di origine restano interni alla Cell Machine. Nel bootstrap 0.3-dev l'indirizzo è un valore opaco rappresentato da una stringa. La lettura su un connettore aperto restituisce `NULL`. Sono scelte di questa implementazione. Il programma non deve interpretare il formato dell'indirizzo.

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
[Sorgente]({Kernel: OUTPUT = {"frequenza":440,"durata":500,"volume":80};})
[Lettore]({Kernel: DREAM[nota] = INPUT; OUTPUT = DREAM[nota][frequenza];})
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

I criteri successivi risolvono le parità. Si possono usare anche `REAL` e `IMAG` per scegliere la componente da ordinare. `ASC` dispone i valori in ordine crescente, `DESC` in ordine decrescente. `MIDDLE` parte dalla posizione centrale dell'ordine crescente e alterna i lati verso gli estremi. Con sette elementi visita le posizioni 4, 3, 5, 2, 6, 1, 7. Con sei parte dal centrale inferiore e visita 3, 4, 2, 5, 1, 6.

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

#### Sospensione e risveglio

| Istruzione | Effetto |
| --- | --- |
| `SLEEP;` | Termina il ciclo corrente e libera il libro e i registri locali. |
| `SLEEP KERNEL[2];` | Interrompe immediatamente il ciclo del secondo Kernel, anche durante `DELAY` o `WAIT`. |
| `WAKE KERNEL[2];` | Risveglia il secondo Kernel senza produrre uno stimolo o leggere le FIFO. |
| `IF NEXT STATE == SLEEP : NOT SLEEP;` | Pone il veto alla sospensione dell'intera cellula proposta dalla Machine. |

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
  }
  {Kernel: WAIT STATE(KERNEL[1]) == SLEEP; DREAM[1] = 2; WAKE KERNEL[1];}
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
[Origine]({Kernel: OUTPUT = {"type":"RNA","version":1,"code":"OUTPUT = 42;"};})
[Linfocita]({Kernel: INPUT; IF SIGNAL[1][version] == 1 : OUTPUT = SIGNAL;})
[Destinataria](
  {Kernel:
    DREAM[messaggio] = INPUT;
    WAIT STATE(KERNEL[2]) == SLEEP;
    IF DREAM[messaggio][type] == RNA : KERNEL[2] = DREAM[messaggio][code];
  }
  {Kernel: DELAY 100;}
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

Il controllo sull'ultimo elemento riguarda la cellula indicata a destra della trama. Quando invece si accoda uno stimolo a un tessuto di simboli, come in `[FilterChar] =>+ [HELLO]`, anche due simboli uguali consecutivi occupano due posti.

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

#### Domini disponibili nel bootstrap

| Cast | Regola |
| --- | --- |
| `BIT(x)`, `BYTE(x)` | Interi senza segno a 1 e 8 bit. |
| `INT(x)`, `UINT(x)` | Interi a 32 bit con e senza segno. |
| `INT8(x)`, `INT16(x)`, `INT32(x)`, `INT64(x)` | Interi con segno in complemento a due. |
| `UINT8(x)`, `UINT16(x)`, `UINT32(x)`, `UINT64(x)` | Interi senza segno. |
| `FLOAT(x)`, `DOUBLE(x)` | Virgola mobile binaria a 32 e 64 bit. Un risultato non finito genera errore. |
| `DECIMAL(x)` | Decimale esatto finito. Una divisione periodica in questo dominio genera errore. |
| `RATIONAL(x)`, `RATIONAL(a,b)` | Razionale esatto, anche per divisioni periodiche. |
| `BOOL(x)` | Zero dà `FALSE`, ogni altro numero dà `TRUE`. |
| `CHAR(x)` | Simbolo Unicode ottenuto da un codice scalare valido o da un singolo simbolo come `CHAR('A')`. |
| `IMAGINARY(b)` | Numero immaginario puro con coefficiente b. |
| `COMPLEX(a,b)` | Numero complesso con parte reale a e coefficiente immaginario b. |

I domini interi troncano verso zero e applicano l'aritmetica modulare alla larghezza scelta. Il nome del cast identifica il dominio, quindi `BYTE` e `UINT8` hanno la stessa larghezza e sono domini distinti. I letterali decimali, esadecimali (`0xFF`) e binari (`0b1`) sono liberi. Per imporre il dominio si scrive ad esempio `BYTE(0xFF)`. I cast accettano letterali, registri e letture di connettori o Dream. Per applicare più cast in sequenza si usano passaggi separati.

#### Logica e operazioni binarie

`AND`, `OR` e `XOR` operano sui valori logici e sui singoli bit degli interi. Accettano le stesse forme a due o tre operandi di `ADD`. La forma breve di `NOT` modifica la destinazione sul posto. L'istruzione `NOT CLONE` mantiene il significato di veto a una transizione.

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
- **Se l'originale entra in apoptosi**, un suo Kernel può rilevare lo stato di eliminazione, collegarsi al clone e inoltrargli gli stimoli di ingresso ancora da elaborare. Il programma decide quali ingressi trasferire e quando, tenendo conto dei nuovi Entanglement del clone. Uno stimolo valido nel contesto di origine potrebbe avere un significato diverso a destinazione.

Durante l'apoptosi, gli stimoli già accodati in uscita vengono consegnati dagli Output dell'originale fino allo svuotamento delle rispettive FIFO. Terminata la gestione degli ingressi prevista dal programma e svuotate le uscite, la Cell Machine elimina la cellula originale.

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

#### Blocco di una transizione prevista

Un Kernel può impedire una transizione se verifica con `NEXT STATE` che la Cell Machine la prevede e impartisce il comando di blocco corrispondente. La regola vale per tutti gli stati. Per esempio, una cellula che deve mantenere un unico totale può eseguire questa istruzione nel proprio Kernel ciclico.

```cell
IF NEXT STATE == CLONING : NOT CLONE;
```

`NOT CLONE` blocca solo la clonazione prevista e verificata dal Kernel. Il comando non disabilita permanentemente la clonazione e non annulla una clonazione già in corso. Se la Cell Machine prevede una nuova clonazione, il Kernel deve verificare di nuovo `NEXT STATE` per bloccarla. La Cell Machine mantiene la gestione dello stato.

#### Destinazione di `CLONE`

| Istruzione | Scelta della destinazione |
| --- | --- |
| `CLONE;` | La Cell Machine valuta le condizioni di esecuzione e sceglie la destinazione. |
| `CLONE 'identificativo-machine';` | Il Kernel indica la Cell Machine di destinazione tramite il suo identificativo. |

Con una destinazione esplicita, la Cell Machine avvia sempre in parallelo alla cellula di origine un processo di clonazione per trasferimento verso la macchina indicata. La cellula di origine può continuare a elaborare stimoli durante il trasferimento. Il clone nasce in `BIRTH` sulla destinazione. Per la gestione degli Entanglement, delle FIFO e dell'eventuale apoptosi dell'originale valgono le regole di «Trasferimento e apoptosi».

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

### Verifica nel bootstrap 0.3-dev

Il compilatore genera istruzioni per ingressi e uscite indicizzati, `SIGNAL`, `ADDRESS`, `MACHINE`, `VERSION`, gli stati e i comandi di trasformazione. Il valore di versione predefinito è `'0.3-dev'`. L'ambiente assegna i numeri degli stati. Una macchina può fornire una tabella diversa.

Ogni Kernel ha un proprio ciclo di esecuzione. Uno stimolo risveglia i Kernel della cellula. Le attivazioni dello stesso Kernel si accodano, mentre Kernel diversi possono procedere insieme. Gli aggiornamenti del Dream e il prelievo dalla FIFO avvengono in sezioni sincrone senza sospensioni. Ogni uscita serializza le proprie trasmissioni. La continuazione di una trama ordinata attende il completamento dei Kernel. Il bootstrap riesamina le condizioni di stato alle transizioni e supporta cicli autonomi con `DELAY` su cellule indipendenti avviate esplicitamente o collegate in uscita.

Il bilanciamento usa il tempo medio di elaborazione e il lavoro già assegnato. L'ambiente può fornire un criterio per avviare trasformazioni automatiche. In assenza di tale criterio, il bootstrap esegue i comandi programmati. `FITNESS` attiva la fase `Mutation` se presente. `APOPTOSIS` disattiva la cellula dopo lo svuotamento delle uscite. Lo storico resta disponibile al debugger. La raccolta automatica delle cellule inutilizzate e la politica di sostituzione delle repliche restano da completare.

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

Se una macchina è scollegata, il bilanciatore preferisce le repliche disponibili. Restano da completare il recupero degli stimoli in transito dopo una disconnessione, la modifica remota dei legami e la migrazione completa dei dispositivi.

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

La politica locale per le regole Fitness dell'esempio interpreta due stimoli di almeno 8 entro un secondo come stimoli veloci e richiede una clonazione se c'è una sola copia attiva. In caso di calo, `verifica tessuto` consente l'apoptosi solo se rimane un'altra copia attiva. Ogni clone riceve il Dream corrente e poi apprende indipendentemente. Per confrontare i due tempi senza clonazioni si può usare `7, 7, 7`.

`contatore.cell` è un esempio a singolo avvio. Per i cicli autonomi usare `continuita.cell`.

### Servizio web e pubblicazione

La Cell Machine serve l'API sulla porta indicata al primo argomento. `CELL_MACHINE` sceglie l'identificativo locale. Il server accetta per impostazione predefinita solo connessioni locali. Per l'ascolto su un'interfaccia di rete specificare `CELL_HOST`, i percorsi PEM `CELL_CERT` e `CELL_KEY`, e un segreto `CELL_TOKEN`. Il client si collega tramite HTTPS e usa il token per l'API di controllo. `CELL_ORIGINS` elenca eventuali origini web di Studio autorizzate, separate da virgole. Il browser accetta anche indirizzi come `https://cell.example.org:8443`. Un eventuale proxy deve inoltrare le richieste sotto `/api/` e trasmettere gli eventi senza accumularli.

Per mostrare solo l'identità pubblica, impostare `CELL_PUBLIC_HOST` e `CELL_PUBLIC_PORT`, ad esempio `80`. Il listener pubblico risponde a `GET /` e `GET /api/machines` con `MACHINE`, `VERSION` e, se configurato, l'URL HTTPS `CELL_CONTROL_URL`. Non pubblica programmi, stimoli, codice o Dream. Non è previsto il lancio anonimo di codice.

#### Bridge tra Cell Machine

### Trasferimenti a blocchi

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

**Frammentazione automatica.** Sul bridge TCP o mTLS ogni messaggio oltre 256 KiB di JSON viene diviso in frammenti, anche durante l'installazione di un clone con il suo Dream. La Machine ricompone il messaggio intero prima di interpretarlo. Uno stimolo resta una sola voce FIFO. Il kernel non vede i frammenti. Se la connessione cade, la parte incompleta viene scartata. Non è previsto il ripristino automatico del trasferimento.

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

### Aggiunta e rimozione in coda

```text
[HELLO] = ('Hello')
[VIDEO-TEXT](1..n) = (RasterizeText) =
= [HELLO] = [VIDEO-TEXT]
[FilterChar] = ({Kernel: IF INPUT != BACKSPACE : OUTPUT = SIGNAL;})
[DeleteChar] = ({Kernel: IF INPUT == BACKSPACE : OUTPUT = SIGNAL;})
[KEYBOARD] = [FilterChar] =>+ [HELLO] = [VIDEO-TEXT]
[KEYBOARD] = [DeleteChar] =>- [HELLO] = [VIDEO-TEXT]
```

Ogni pressione stimola entrambi i filtri. In ciascun filtro la condizione legge il carattere da `INPUT` una sola volta. Se è vera, il Kernel inoltra il carattere tramite `SIGNAL`. Se è falsa, il Kernel conclude il ciclo senza scrivere in uscita e il ramo si ferma. La forma compatta di `DeleteChar` è `? INPUT == BACKSPACE : OUTPUT = SIGNAL;`.

`=>+` aggiunge lo stimolo in coda alla composizione della destinazione. `=>-` scollega l’ultimo posto e porta l’uscita sul nuovo estremo. Backspace su un tessuto vuoto lascia invariata la composizione. La cellula scollegata resta disponibile per altri Entanglement o per un nuovo inserimento. Il recupero delle cellule rimaste inattive e prive di stimoli è un meccanismo separato da implementare nel runtime di Cell. Nell’esempio i caratteri diversi da Backspace passano per `FilterChar` e occupano un nuovo posto in `HELLO`. Backspace passa per `DeleteChar` e scollega il posto in coda. Si crea una cellula simbolo solo se manca, altrimenti il nuovo posto usa la cellula esistente. L'ordinatore `(1..n)` ereditato da `('Hello')` inizializza la sequenza. Durante l'esecuzione spetta ai Kernel mantenere la sequenza e spostare l'uscita sul nuovo estremo. Dopo una modifica, `HELLO` rilascia la stringa aggiornata a `VIDEO-TEXT`. Il bootstrap esegue `=>+` e `=>-` sui tessuti sequenziali di simboli con ordinatore `(1..n)`. Le modifiche valgono per l’esecuzione corrente.

### Tessuto di testo sopra Video

```text
[Video]( {Device: VIDEO;} )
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

### Adattatori disponibili nel bootstrap

Nel bootstrap un tessuto specializzato può essere rappresentato da una sola cellula. L’area `Device` dichiara il tipo di interfaccia del dispositivo. Il Kernel si può omettere per un adattatore che usa direttamente quell’interfaccia. Il nome tra parentesi quadre è scelto nel programma.

```text
[Video]( {Device: VIDEO;} )
[Audio]( {Device: AUDIO;}{Kernel: SOUND;} )
[Printer]( {Device: PRINTER;} )
[KEYBOARD]( {Device: KEYBOARD;} )
[Mouse]( {Device: MOUSE;} )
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

La 0.3 è in sviluppo. Il primo obiettivo è poter scaricare i sorgenti da GitHub, scrivere un programma e verificarne l'esecuzione con la Cell Machine di riferimento in Node.js. Il set minimo proposto comprende le seguenti operazioni e regole osservabili.

| Area | Operazioni da verificare | Prova |
| --- | --- | --- |
| Stimoli | `INPUT` consuma una voce, `SIGNAL` conserva la lettura, `OUTPUT` accoda una copia, `AVAILABLE` distingue una FIFO vuota da un valore `NULL` | [Machine](tests/machine.test.mjs) |
| Calcolo | `ADD SUB MUL DIV MOD NEG ABS REAL IMAG CONJ`, domini espliciti, ampliamento dei valori liberi e anomalie | [Numeri](tests/numbers.test.mjs) |
| Decisioni | Confronti, `IF`, `?`, `AND OR XOR NOT SHL SHR ROL ROR` | [Kernel di prova](examples/kernel-base.cell) e [numeri](tests/numbers.test.mjs) |
| Memoria | Lettura e scrittura del Dream, `EXISTS DELETE CLEAR SIZE SWAP MERGE`, copia dei rami | [Strutture](tests/structure.test.mjs) |
| Navigazione | `FOR FILTER ORDER`, cursore privato, selezione per chiave o valore, salita e discesa tra livelli | [Libri](tests/book.test.mjs) |
| Tempo e attese | `TIME DURATION DELAY WAIT SLEEP WAKE`, ripresa e nuovo ciclo | [Tempo](tests/time.test.mjs) e [risveglio](tests/sleep.test.mjs) |
| Rete | Indirizzi, identità, stato, modifica degli entanglement e propagazione secondo gli ordinatori | [Machine](tests/machine.test.mjs) e [ricircolo](tests/feedback.test.mjs) |

### Prova ripetibile su più implementazioni

Il file [core-0.3.json](tests/fixtures/core-0.3.json) associa al nome di ciascun programma in `examples/` la sequenza di testi attesi su video. Avviare ogni programma con un Dream iniziale pulito e confrontare ogni emissione, inclusi ordine e ripetizioni. Per esempio [kernel-base.cell](examples/kernel-base.cell) emette `42`, `0`, `256`, `3`, `1`. I test dei singoli componenti controllano anche domini, code e stato interno che il testo visualizzato non distingue.

Eseguire `node --test tests/standalone.test.mjs` per provare gli esempi con una Machine indipendente e `node --test` per la suite completa. Il confronto dei risultati va mantenuto durante il passaggio a una Machine nativa. Il file JSON descrive risultati osservabili, senza imporre un formato binario agli opcode.

### Questioni aperte prima della 0.3

La ripetizione autonoma dei Kernel collegati richiede altre verifiche. La tabella seguente distingue i limiti attuali dalle funzionalità sperimentali di evoluzione e distribuzione.

## Stato delle regole

Le sezioni precedenti descrivono anche il comportamento previsto dal linguaggio. Questa tabella distingue ciò che il compilatore e la Cell Machine 0.3-dev eseguono oggi dalle regole ancora da completare. La suite si esegue dalla radice con `node --test`.

| Regola | Stato nel bootstrap |
| --- | --- |
| Composizione, riferimenti, costanti e tessuti di simboli | Verificati negli esempi e nei test. |
| Sequenza, intervalli, posti da fine catena e parallelismo | Verificati, compreso l'avvio implicito delle trame con ingresso aperto. |
| Ricircolo con `.` | Verificati ritorno locale e di catena, ingressi sequenziali e paralleli, prima trama annidata e uscite audio indipendenti. Vedi i [test di ricircolo](tests/feedback.test.mjs). |
| Nomi, indici e librerie | Verificati costanti numeriche, cellule inizializzate, alias di trama, caricamento al primo riferimento e assegnazione automatica in assenza del file. Una libreria invalida produce un errore. |
| Entanglement | Verificati chiavi sparse con dominio, FIFO distinte, lettura distruttiva di INPUT, SIGNAL condiviso, ultimo OUTPUT, ADDRESS e modifica dinamica dei legami. |
| Kernel | Più Kernel condividono il Dream e competono per le letture. Nelle cellule senza collegamenti di ingresso il bootstrap ripete i cicli autonomi che modificano il Dream o contengono `DELAY`. |
| Composizione dinamica | Aggiunta e distacco in coda in Hello, priorità di inserimento alla composizione e clonazione dichiarativa in Brilla. Le mutazioni dinamiche `=>+` e `=>-` pilotate da un dispositivo sono limitate ai tessuti di simboli. |
| Clonazione e distribuzione | CLONE locale e remoto, firma di origine condivisa, copie indipendenti del Dream, FIFO e SIGNAL inizialmente vuoti. La Machine distribuisce i nuovi stimoli con pesi basati sui tempi e sul lavoro in corso. Restano da completare il trasferimento programmabile delle code e la sincronizzazione delle repliche di riserva. |
| Ciclo di vita | Verificati SLEEP, WAKE, veto e risveglio al primo stimolo. Restano da sviluppare la raccolta generale delle cellule inattive e l'archiviazione opzionale delle cellule sospese. |
| RNA | Aggiunta e sostituzione di Kernel tramite codice Cell, con validazione prima dell'innesto. Vedi i [test di esecuzione](tests/rna.test.mjs). |
| Sincronizzazione osservando `OUTPUT(Audio)` | Verificata in Brilla. Restano aperte le attese su più sorgenti. |
| Dream | Memoria indicizzata, richiamo esatto e previsione numerica sperimentale a base radiale. Le trame numeriche sequenziali annidate apprendono ma eseguono ancora i propri membri. Restano da sviluppare il modello multidimensionale generale e la risposta autonoma dei tessuti. |
| Fitness | Il fattoriale usa una prima politica di clonazione e riduzione delle repliche. Restano da sviluppare la valutazione congiunta di CPU, memoria e code, la mutazione automatica dei Kernel e la verifica isolata dei candidati. |
| Genome | Il sorgente può inizializzare il Dream. Il contatore conserva la memoria nel backup locale della build. Restano da sviluppare il salvataggio e ripristino dell'intero organismo evoluto, la trascrizione inversa in Cell e la distribuzione persistente del Genome. |
| Studio e Machine | Esecuzione normale e debug, più Machine, osservazione e riconnessione allo stesso programma finché la Machine resta attiva. La chiusura dell'editor e l'arresto della Machine hanno effetti diversi. |
| Audio | Riproduzione di voci distinte e sincronizzazione nell'esempio Brilla. Resta aperto il riuso dei campioni audio tramite Dream. |
| Ordinatori composti | `(n-1=n)` funziona in parallelo e `1..n-1=n` in sequenza. Le liste combinate come `1,4,6=n=3,4,2` collegano le sorgenti all'ultimo posto e la sua uscita alle destinazioni. In `1..(2,3)..4` i rami paralleli convergono in ordine di arrivo. L'indice relativo `=1` richiede una regola completa. |
| Monitor | Il video riceve bitmap. Resta aperta l'inizializzazione delle cellule a partire dalla risoluzione. |

## Cosa compila oggi

Il compilatore in `src/cellc/` esegue un programma scritto in Cell. I file in `examples/` sono programmi. Accetta l'ordinatore sequenziale `(1..n)`, la costante `(1)`, lo schema inline della cellula, `examples/hello-cell.cell`, `examples/contatore.cell`, `examples/fattoriale.cell` e `examples/brilla.cell`. `examples/contatore.cell` scrive il conto nel dream con `SCRIVI DREAM`. Il dream tiene la tabella degli stimoli, il tempo e la frequenza. Nel contatore il legame imparato si fissa quando lo stesso input ha dato lo stesso output due volte e il tempo è stato misurato: lo stimolo successivo esce dal dream e il kernel non viene eseguito. `node src/cellc/cli.mjs run examples/brilla.cell --out build` la prima volta crea un oggetto cellula per ciascuna cellula. L'oggetto ha le aree `Dream`, `Fitness` e `Kernel`, gli Entanglement, lo stream, i canali di ingresso e di uscita e il genotipo. Per le note l'ordinatore `(1..n)` crea gli Entanglement in sequenza tra una cellula e la successiva. Ogni legame sta in output sulla cellula che invia e in input sulla cellula che riceve, e la sinapsi punta all'altra cellula. La stessa nota ripetuta è lo stesso oggetto, quindi `Do` ha più legami. `MELODIA` non tiene i legami. Sulla prima cellula, `Do`, il legame di input è scollegato da un lato e intercetta lo stimolo esterno. `Si` resta senza. Lo stimolo, nullo o un altro, entra nelle linee rimaste aperte e da lì segue i legami. Dopo i legami di ogni sequenza, i legami ancora aperti si sistemano con l'ordinatore delle etichette. Il `Kernel` della nota rilascia la frequenza con `OUTPUT`. `Audio` la riceve attraverso l’Entanglement, mentre `DELAY` trattiene la continuazione della frase. La pausa invia `OFF` al tessuto audio. Gli oggetti sono thread aperti insieme. La volta dopo, se quei file esistono già, gli oggetti si ricompongono dai file e `=` invia solo lo stimolo nullo, che attiva la stessa propagazione. Accetta anche l'ordinatore `(n)`: in creazione scrive i legami in parallelo, e lo stimolo li segue insieme. Accetta un intervallo o un posto, come `(4..7)`, `(6..n-1)` e `(n-4)`: crea i legami interni tra quei posti e i legami esterni di input e di output agli estremi. Accetta l'ordinatore delle etichette. Compila anche `(n-1=n)` per collegare in parallelo i posti precedenti al posto finale.
