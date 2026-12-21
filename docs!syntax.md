# Sintassi di Cell

Questa è la sintassi corrente del linguaggio. Si aggiorna qui, nello stesso punto, quando il linguaggio cresce. Le fotografie in `docs/Documentazione originale/` restano l'archivio. Non si rileggono per ricostruire questa sintassi.

Ciò che non è scritto qui non è ancora sintassi.

## Etichette, valori e indici

Un indice è un valore. Se un'etichetta è composta interamente da cifre, il suo valore è il numero stesso. Per esempio `101` vale centouno. Un'etichetta come `centouno`, `totale` o `1totale` richiede un valore definito dal programma. Il compilatore legge tutta l'etichetta, compresa la cifra iniziale di `1totale`. Maiuscole e minuscole sono distinte.

Gli indici logici delle trame e del Dream sono interi non negativi, a partire da 0. Il compilatore e la Machine li conservano in cifre decimali esatte anche oltre la precisione degli interi JavaScript. Un nome serve a rendere leggibile il programma.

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

La stessa risoluzione si applica agli indici di `INPUT`, `OUTPUT`, `SIGNAL` e ai connettori dentro `ADDRESS`. Le FIFO partono da 1. Il Dream ammette anche il posto 0. I nomi misti sono ammessi anche per cellule e trame. Gli ordinatori strutturali come `1..n` vengono ancora risolti alla creazione della trama, prima dell'esecuzione dei Kernel.

## Cellula

La cellula è l'unità. I suoi Kernel sono ciclici e restano attivi anche in assenza di stimoli. La Cell Machine decide quando eseguirli. Più Kernel possono ascoltare contemporaneamente lo stesso ingresso. Il primo che legge lo stimolo lo consuma.

Una cellula è un thread e un tessuto è un gruppo di thread collegati. Gli stimoli possono percorrere più rami contemporaneamente. Il bootstrap apre insieme le cellule come attività asincrone di Node.js. Una pausa scritta nel codice resta nel codice. Non è una pausa dell'oggetto.

Una cellula è composta di aree. Un'area si scrive nello schema inline, sotto. Il Kernel è il livello delle istruzioni elementari, analogo all'assembly: legge e scrive valori, controlla il flusso e invia stimoli. Una cellula specializzata combina istruzioni elementari nel proprio Kernel oppure fa parte di un tessuto.

## Parentesi tonde

Il significato delle parentesi tonde dipende dalla posizione e dal contenuto.

- Dopo un'etichetta racchiudono l'ordinatore che inizializza gli Entanglement della trama.
- Un valore letterale tra parentesi tonde definisce una cellula costante, simbolo o un tessuto di simboli. `(+)` indica la funzione cellulare.
- Un nome tra parentesi tonde, come `(RasterizeText)`, indica una cellula. Le quadre identificano una trama o una definizione già disponibile.

### Primo utilizzo di un nome

1. Se il programma ha già dichiarato o caricato la definizione, la riusa. Gli alias di una trama raggiungono la stessa definizione.
2. Per un nome ancora sconosciuto, il compilatore cerca la libreria prima di assegnare un indice automatico. La regola vale per cellule, trame, collegamenti e clonazioni. Da riga di comando la ricerca parte dalla cartella del sorgente che contiene il riferimento, poi prosegue in `devices/` e `library/`. Studio usa le due librerie del progetto. In ciascuna cartella si prova il nome previsto e poi la grafia minuscola del file. Il nome esportato nel codice Cell distingue maiuscole e minuscole.
3. Solo se il file manca si procede all'allocazione automatica. Un primo riferimento isolato come `(Nuova)` o `[Nuova]` crea una trama con una cellula priva di Kernel specializzato. La trama usa l'indice esplicito, se presente, oppure il primo libero da 0. In `[Linea](1..n) = (Nuova)` la trama è già specificata e il nuovo membro occupa il posto previsto dall'ordinatore.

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
| `..` | Continuità di ponte. `1..4` è `1,2,3,4`. `4..7` è `4,5,6,7`. `1..n` è la sequenzialità, da 1 fino a n. `6..n-1` va dal posto 6 fino al posto prima dell'ultimo. |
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

Con `[B](n) = (d), (e), (f)` il ritorno raggiunge d, e ed f in parallelo. Ogni uscita che emette un valore genera un ritorno distinto. Se due uscite emettono un valore ciascuna, si hanno sei consegne. Se il primo elemento è una trama annidata, valgono i suoi ingressi esposti. Un ramo che scrive `OUTPUT = NULL` interrompe la propria propagazione. Prima di eseguire un ricircolo parallelo considera che il numero di stimoli può crescere a ogni giro.

In `[MELODIA] = [Audio] = .`, le cellule di `[MELODIA]` inviano le frequenze ad `[Audio]`. Dopo il completamento dell’ultimo posto, lo stimolo torna al primo posto di `[MELODIA]`. In Brilla `[ACCOMPAGNAMENTO] = [Audio2] = .` ritorna al primo posto del basso, che aspetta la prossima frequenza corrispondente da `OUTPUT(Audio)`. In Cell Studio, **Termina** interrompe il ricircolo.

### Sotto-ordinatore parallelo in una sequenza

```cell
[RETE](1..(2,3)..4) = (A),(B),(C),(D)
= [RETE]
```

Le parentesi interne raggruppano i posti 2 e 3 della stessa trama. Ogni uscita di A stimola B e C in parallelo. Il tratto `..4` consegna a D uno stimolo alla volta, nell’ordine di arrivo. D inizia appena uno dei due rami produce un valore. Se l’altro valore arriva mentre D sta lavorando, attende il suo turno sullo stesso ingresso. Un ramo che emette `NULL` lascia proseguire l’altro.

Nell’[esempio eseguibile](examples/sotto-ordinatore.cell) C attende 20 ms e B 100 ms. D impiega 150 ms per stimolo. In condizioni normali si vede prima `3` e poi `2`. Scambiando i ritardi di B e C si inverte l’ordine dei risultati senza cambiare i collegamenti.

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

Un semaforo protegge le scritture sul `Dream` condiviso. Anche le scritture sullo stesso `Output` sono protette da un semaforo. Se due Kernel tentano di scrivere contemporaneamente sulla stessa risorsa, scrive un Kernel alla volta. Chi progetta la cellula deve tenere conto dell'ordine in cui le scritture concorrenti possono avvenire.

### Cell Machine e stato della cellula

Nel Kernel, `INPUT(A)` indica l'insieme ordinato degli Entanglement di ingresso della cellula `A`. Gli indici partono da 1. `INPUT(A)[1]` seleziona il primo connettore di ingresso di `A`, `INPUT(A)[2]` il secondo. L'indice identifica il connettore. L'ordine di lettura degli stimoli dipende dalla FIFO di quel connettore.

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

L'indirizzo è un riferimento utilizzabile dal programma Cell. L'ID locale di esecuzione e la firma di origine restano interni alla Cell Machine. Nel bootstrap 0.2 l'indirizzo è un valore opaco rappresentato da una stringa. La lettura su un connettore aperto restituisce `NULL`. Sono scelte di questa implementazione. Il programma non deve interpretare il formato dell'indirizzo.

#### Lettura e invio degli stimoli

Ogni connettore di ingresso ha una propria coda FIFO. Gli stimoli si accodano nell'ordine in cui arrivano su quel connettore. Se arrivano `10`, `20` e `30` mentre i Kernel sono impegnati, le tre letture successive da quel connettore restituiscono `10`, `20` e `30`. Le altre code conservano i propri stimoli.

Nel Kernel della cellula corrente, `INPUT` equivale a `INPUT[1]`. Se la prima FIFO è vuota e la seconda contiene `10`, la lettura di `INPUT` restituisce `NULL`. Il valore `10` resta disponibile per `INPUT[2]`.

La lettura di `INPUT` preleva e rimuove in un'unica operazione lo stimolo in testa alla FIFO del connettore letto. Anche se più Kernel tentano di leggere lo stesso stimolo contemporaneamente, solo il primo lo riceve. La lettura successiva sullo stesso connettore restituisce lo stimolo seguente oppure `NULL` se la coda è vuota.

Per condividere il valore con tutti i Kernel, il programma può farlo scrivere nel `Dream` dal Kernel che ha letto `INPUT`. Una volta completata la scrittura, tutti i Kernel della cellula possono leggere quel valore dalla memoria condivisa.

`SIGNAL` restituisce l'ultimo valore letto da `INPUT` nella cellula. Ogni ingresso ha una propria cache veloce, condivisa da tutti i Kernel della cellula e mantenuta fuori dal `Dream`. Per i Kernel `SIGNAL` è di sola lettura. Leggerlo lascia intatta la FIFO. La Cell Machine aggiorna la cache del connettore a ogni lettura di `INPUT`, anche quando la lettura restituisce `NULL`.

Se la seconda FIFO contiene `10` e `20`, un Kernel che legge `INPUT[2]` consuma `10`. Tutti i Kernel possono ora leggere `10` tramite `SIGNAL[2]`, anche più volte. La seconda lettura di `INPUT[2]` consuma `20` e lascia la FIFO vuota. A questo punto `SIGNAL[2]` vale `20`. Se la FIFO è ancora vuota alla terza lettura di `INPUT[2]`, questa restituisce `NULL` e anche `SIGNAL[2]` diventa `NULL` per tutti i Kernel della cellula.

`OUTPUT` conserva l'ultimo valore inviato.

Ogni connettore di uscita ha una propria coda FIFO. Quando il Kernel scrive `OUTPUT` senza specificare un connettore, usa il primo connettore di uscita della cellula. Per esempio, `OUTPUT = 10` accoda `10` soltanto alla FIFO del primo connettore.

Gli stimoli attraversano il connettore nell'ordine in cui sono stati accodati. Due invii dello stesso valore producono due stimoli distinti. Se un Kernel invia `10`, `20` e `30` sullo stesso connettore prima che inizi la consegna, la FIFO contiene ancora tutti e tre gli stimoli in quest'ordine e `OUTPUT` vale già `30`.

Per decidere se eseguire i Kernel, la Cell Machine valuta gli stimoli disponibili, le associazioni tra input e output nel `Dream` e lo stato della cellula. Considera in particolare la duplicazione, il trasferimento, l'esecuzione della Fitness e la cancellazione imminente. Quando il Dream può già fornire la risposta, la Cell Machine può evitare di rieseguire il Kernel.

Ogni Entanglement tra due cellule collega due FIFO indipendenti. Per un legame da `A` a `B`, lo stimolo parte dalla FIFO di uscita di `A` e, dopo la trasmissione, entra nella FIFO di ingresso di `B`. Ciascuna cellula mantiene le proprie code anche quando le due cellule vivono su Cell Machine differenti.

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
| `[somma] (1..n) =+> (+)` | Inserisce `(+)` come primo elemento della catena. |

Il controllo sull'ultimo elemento riguarda la cellula indicata a destra della trama. Quando invece si accoda uno stimolo a un tessuto di simboli, come in `[FilterChar] =>+ [HELLO]`, anche due simboli uguali consecutivi occupano due posti.

Gli operatori `>-` e `->` hanno lo stesso effetto. Rimuovono l'elemento dalla trama se presente. Se manca, la trama resta invariata. La rimozione non distrugge la cellula. Le forme `<+` e `<-` non hanno ancora una semantica definita.

In `[Contenitore] (n) = [Interna] >+ (Cellula)`, `>+` indica la posizione di inserimento di `(Cellula)` in `[Contenitore]`. Gli Entanglement iniziali dipendono dalla definizione di `[Contenitore]` e dal suo ordinatore. Da `>+` da solo non si può dedurre quali uscite raggiungano la cellula.

#### Somma distribuita

La Cell Machine tende a clonare raramente una cellula come `(+)` di propria iniziativa. Chi programma la trama deve comunque tenere conto della clonazione, soprattutto quando la richiede con `CLONE`. Se due copie lavorano in parallelo su Cell Machine diverse, ciascuna accumula un totale parziale nel proprio `Dream`.

Le uscite dei cloni confluiscono già nell'uscita della trama nell'ordine in cui i cloni restituiscono i risultati. La trama esterna può elaborare questi stimoli con una sola cellula finale.

```cell
[sommatoria] (1..n) = [somma] >+ (+)
```

Qui `[somma]` e `(+)` occupano rispettivamente il primo e il secondo posto di `[sommatoria]`. L'ordinatore `(1..n)` collega in sequenza i due posti. Con `(n)` i posti sarebbero in parallelo. I cloni interni a `[somma]` lavorano alla posizione delle rispettive madri. La cellula finale riceve gli stimoli emessi da `[somma]`, compresi gli eventuali totali progressivi.

In questo esempio il Kernel della cellula finale può bloccare la propria clonazione con `IF NEXT STATE == CLONING : NOT CLONE;`. Il Kernel di ciascun accumulatore può verificare `STATE == BIRTH` e azzerare il valore di uscita nel proprio `Dream` per partire da zero anche quando nasce da un clone. Entrambe le scelte dipendono dalla funzione programmata nei Kernel.

Il compilatore 0.2 risolve queste priorità durante la composizione della trama, prima di applicare l'ordinatore. Per modificare un Entanglement in esecuzione si usa `ADDRESS`. La libreria `library/+.cell` usa l'istruzione sperimentale `ADD INPUT` del bootstrap. Legge il canale su cui è arrivato lo stimolo numerico, lo somma al valore della riga `0` del Dream e rilascia il totale. La somma dipende dal codice della cellula e può essere ridefinita.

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

### Verifica nel bootstrap 0.2

Il compilatore genera istruzioni per ingressi e uscite indicizzati, `SIGNAL`, `ADDRESS`, `MACHINE`, `VERSION`, gli stati e i comandi di trasformazione. Il valore di versione predefinito è `'0.2'`. L'ambiente assegna i numeri degli stati. Una macchina può fornire una tabella diversa.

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

Il bridge trasporta il codice e il Dream iniziale della replica e scambia stimoli e risultati. Un nome come `M2` negli argomenti del server della Cell Machine o della CLI avvia un worker locale. Per collegare processi distinti, l'applicazione ospitante può fornire una connessione bidirezionale già stabilita tra ambienti fidati. Il mittente usa `Bridge.connectStream(id, stream)` e la destinazione usa `hostStream(stream, { id, version })`. La prova automatica usa due processi Node e una connessione TCP su localhost. Il protocollo accetta codice Cell e non autentica le controparti. Usarlo solo su canali fidati.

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

Il bridge TCP per lo scambio di stimoli usa un protocollo diverso dall'API web. Per un endpoint fidato già predisposto con `hostStream`, usare ad esempio `M2@127.0.0.1:5190` al posto di `M2` tra gli argomenti del server della Cell Machine.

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
[FilterChar] = ({Kernel: IF INPUT == BACKSPACE : OUTPUT = NULL;})
[DeleteChar] = ({Kernel: IF INPUT != BACKSPACE : OUTPUT = NULL;})
[KEYBOARD] = [FilterChar] =>+ [HELLO] = [VIDEO-TEXT]
[KEYBOARD] = [DeleteChar] =>- [HELLO] = [VIDEO-TEXT]
```

Ogni pressione stimola entrambi i filtri. In ciascun filtro la condizione legge il carattere da `INPUT`. Da quel momento i Kernel della stessa cellula possono rileggerlo tramite `SIGNAL` senza consumare il carattere successivo. `OUTPUT = NULL` ferma il ramo a valle del filtro. Il carattere prosegue se la condizione è falsa. Si può scrivere `? INPUT == BACKSPACE : OUTPUT = NULL` come forma compatta di `IF INPUT == BACKSPACE : OUTPUT = NULL`.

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
[La]( {Kernel: OUTPUT = 440; DELAY 450;} )
[Pausa]( {Kernel: OUTPUT = OFF; DELAY 450;} )
[MELODIA](1..n) = [La][Pausa] =
[MELODIA] = [Audio]
```

`VIDEO`, `AUDIO` e `PRINTER` ricevono stimoli. `KEYBOARD` e `MOUSE` si attivano quando il bootstrap consegna un evento del loro tipo. La cellula `[KEYBOARD]` conserva l’ultimo carattere premuto e lo emette come stimolo di uscita a ogni pressione, anche quando due pressioni consecutive producono lo stesso carattere. Nel simulatore, `--keyboard Ciao` rappresenta quattro pressioni distinte, nell’ordine `C`, `i`, `a`, `o`. Un input vuoto rappresenta l’assenza di pressioni. `OUTPUT` rilascia un valore attraverso gli Entanglement dichiarati fuori dal Kernel. `[Sorgente] = [Destinazione]` collega l’Output della sorgente alla destinazione senza aspettare la fine del Kernel. Se la sorgente è un tessuto, ricevono quel legame le cellule che lo compongono. `DELAY` trattiene la continuazione della catena, così la frequenza già ricevuta da `Audio` continua a suonare durante l’attesa.

In `brilla.cell`, il file del device dichiara `(Audio) =>+ [Audio]`. Il programma dichiara `(Audio) =>+ [Audio2]` per aggiungere una copia in una trama distinta. Se la cellula `Audio` non risulta ancora dichiarata, questa forma carica il device `Audio.cell`, che fornisce anche la trama standard `[Audio]`. La forma statica `(cellula) =>+ [TRAMA]` clona una cellula dichiarata e aggiunge la copia in coda alla trama ordinata, creandola se manca. La copia ha Kernel, Dream ed Entanglement propri.

Con `SOUND INPUT = OUTPUT` la cellula audio emette la frequenza ricevuta (oppure `OFF`) anche come stimolo osservabile. In `IF OUTPUT(Audio) == 349.23 : OUTPUT = 174.61`, il posto attivo della trama attende uno stimolo corrispondente dall'uscita di `Audio`, poi emette `174.61`. Gli stimoli si leggono in ordine di emissione e le note successive della stessa trama proseguono da dove si era fermata la lettura. In Brilla il basso ascolta solo l'uscita della trama standard `[Audio]` e suona attraverso la copia in `[Audio2]`. Entrambe le trame ricircolano con `.`.

Il bootstrap mostra il video nel terminale, usa l'uscita audio di Windows e presenta la stampante come anteprima testuale. I flag `--keyboard` e `--mouse` consegnano stimoli testuali simulati, nell'ordine indicato, dopo l'eventuale stimolo iniziale del programma. Le forme precedenti `WRITE`, `SOUND` con operando e `CLOSE` restano leggibili per i programmi esistenti.

## Stato delle regole

Le sezioni precedenti descrivono anche il comportamento previsto dal linguaggio. Questa tabella distingue ciò che il compilatore e la Cell Machine 0.2 eseguono oggi dalle regole ancora da completare. La suite si esegue dalla radice con `node --test`.

| Regola | Stato nel bootstrap |
| --- | --- |
| Composizione, riferimenti, costanti e tessuti di simboli | Verificati negli esempi e nei test. |
| Sequenza, intervalli, posti da fine catena e parallelismo | Verificati, compreso l'avvio implicito delle trame con ingresso aperto. |
| Ricircolo con `.` | Verificati ritorno locale e di catena, ingressi sequenziali e paralleli, prima trama annidata e uscite audio indipendenti. Vedi i [test di ricircolo](tests/feedback.test.mjs). |
| Nomi, indici e librerie | Verificati costanti numeriche, cellule inizializzate, alias di trama, caricamento al primo riferimento e assegnazione automatica in assenza del file. Una libreria invalida produce un errore. |
| Entanglement | Verificati FIFO distinte, lettura distruttiva di INPUT, SIGNAL condiviso, ultimo OUTPUT, ADDRESS e modifica dinamica dei legami. Il runtime attuale accetta i canali da 1 a 65536. |
| Kernel | Più Kernel condividono il Dream e competono per le letture. I cicli autonomi con DELAY sono implementati per cellule senza collegamenti di ingresso. Resta da generalizzare la pianificazione dei Kernel ciclici. |
| Composizione dinamica | Aggiunta e distacco in coda in Hello, priorità di inserimento alla composizione e clonazione dichiarativa in Brilla. Le mutazioni dinamiche `=>+` e `=>-` pilotate da un dispositivo sono limitate ai tessuti di simboli. |
| Clonazione e distribuzione | CLONE locale e remoto, firma di origine condivisa, copie indipendenti del Dream, FIFO e SIGNAL inizialmente vuoti. La Machine distribuisce i nuovi stimoli con pesi basati sui tempi e sul lavoro in corso. Restano da completare il trasferimento programmabile delle code e la sincronizzazione delle repliche di riserva. |
| Ciclo di vita | BIRTH, RUNNING, CLONING, FITNESS e APOPTOSIS hanno percorsi di esecuzione. SLEEP è enumerato. Restano da implementare il riposo automatico, il risveglio al primo stimolo e la raccolta generale delle cellule inattive. |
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
