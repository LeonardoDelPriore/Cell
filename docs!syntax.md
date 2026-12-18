# Sintassi di Cell

Questa è la sintassi corrente del linguaggio. Si aggiorna qui, nello stesso punto, quando il linguaggio cresce. Le fotografie in `docs/Documentazione originale/` restano l'archivio. Non si rileggono per ricostruire questa sintassi.

Ciò che non è scritto qui non è ancora sintassi.

## Cellula

La cellula è l'unità. Una cellula formata si esegue quando arriva uno stimolo. Una volta in esecuzione non ha una procedura di avvio. La stessa cellula può avere più avvii insieme, oppure nessuno.

Una cellula è un thread e un tessuto è un gruppo di thread collegati. Gli stimoli possono percorrere più rami contemporaneamente. Il bootstrap apre insieme le cellule come attività asincrone di Node.js. Una pausa scritta nel codice resta nel codice. Non è una pausa dell'oggetto.

Una cellula è composta di aree. Un'area si scrive nello schema inline, sotto. Il Kernel è il livello delle istruzioni elementari, analogo all'assembly: legge e scrive valori, controlla il flusso e invia stimoli. Una cellula specializzata combina istruzioni elementari nel proprio Kernel oppure fa parte di un tessuto.

## Parentesi tonde

Il significato delle parentesi tonde dipende dalla posizione e dal contenuto.

- Dopo un'etichetta sono l'ordinatore: ordinano gli stimoli.
- Un valore letterale tra parentesi tonde definisce una cellula costante, simbolo o un tessuto di simboli. `(+)` indica la funzione cellulare.
- Un nome tra parentesi tonde, come `(RasterizeText)`, chiede di leggere `RasterizeText.cell`. `[RasterizeText]` usa una definizione già dichiarata o caricata.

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

L'ordinatore lavora mentre le cellule vengono create. Serve a descrivere in fretta i legami tra i thread. Poi non guida più lo stimolo: lo stimolo segue i legami già scritti sulle cellule.

`=` e la virgola sono gli stessi operatori anche fra etichette. Il compilatore crea prima i legami di ogni sequenza. Poi sistema i legami ancora aperti secondo l'ordinatore delle etichette. Se quell'ordinatore non è scritto, è la virgola delle etichette: gli input aperti restano aperti, e lo stimolo nullo entra in quelle linee. Scrivere la virgola non cambia i legami. `= [A] = [B]` lega le cellule con input aperto di `[B]` agli output aperti di `[A]`.

Senza un invio iniziale esplicito, ogni trama a monte con un legame di ingresso aperto riceve uno stimolo `NULL`, come se avesse davanti un `=` implicito. Le trame indipendenti partono in parallelo. Gli ingressi già collegati a una trama a monte ricevono lo stimolo attraverso quel legame. In Brilla, `[MELODIA]` e `[ACCOMPAGNAMENTO]` sono a monte rispettivamente di `[Audio]` e `[Audio2]` e ricevono ciascuna il proprio stimolo iniziale.

`1..n`, in quella creazione, mette su ogni thread il legame di input e il legame di output. Sulla prima cellula il legame di input è scollegato da un lato. Quel lato aperto intercetta lo stimolo che arriva da fuori, nullo o di un valore qualunque. Ogni thread aspetta lo stimolo sul proprio legame di input. Quando lo esegue, lo stimolo esce sul legame di output e sveglia il thread successivo. Sull'ultima cellula il legame di output è scollegato da un lato e lo stimolo esce verso l'esterno. `n`, da solo, mette su ogni cellula un legame di input scollegato da un lato: lo stimolo esterno arriva su tutte insieme.

Un intervallo come `4..7` o `6..n-1` fa la stessa cosa sui posti che nomina: legami interni in sequenza tra una cellula e la successiva, legame di input esterno sulla prima dell'intervallo, legame di output esterno sull'ultima. Un posto solo, come `n-4`, crea su quella cellula il legame di input esterno e il legame di output esterno.

`(n-1=n)` mette tutti gli stimoli della catena sull'ultimo elemento, insieme. `1..n-1=n` è lo stesso arrivo, in ordine: dal primo elemento fino a quello prima dell'ultimo.

In `1,4,6=n=3,4,2` i posti `1`, `4` e `6` inviano insieme a `n`, e l'ultimo posto `n` invia ogni risposta a `3`, `4` e `2` in parallelo. Il posto `4` partecipa a entrambi i gruppi. Quando riceve da `n`, lo stimolo prosegue verso l'uscita del gruppo di destinazione.

`=(1)=(2)=.` invia da `(1)` a `(2)` e poi a `.`. Qui `.` è `(1)`, quindi il segnale di 1 e di 2 torna e non finisce. In `=qui=quo=qua=.` il punto è `qui`.

In `[MELODIA] = [Audio] = .`, le cellule di `[MELODIA]` inviano le frequenze ad `[Audio]`. Dopo il completamento dell’ultimo posto, lo stimolo torna al primo posto di `[MELODIA]`. In Brilla `[ACCOMPAGNAMENTO] = [Audio2] = .` ritorna al primo posto del basso, che aspetta la prossima frequenza corrispondente da `OUTPUT(Audio)`. In Cell Studio, **Termina** interrompe il ricircolo.

Un ordinatore può contenere un sotto-ordinatore, con un altro paio di parentesi. La scrittura interna non è ancora un esempio.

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

Una cellula può dichiarare più blocchi `{Kernel: ...}` nello stesso schema. Ogni stimolo avvia un subthread per blocco. I subthread hanno registri locali e condividono il `Dream` della cellula. Nel bootstrap avanzano come attività asincrone. I risultati destinati alla continuazione ordinata vengono propagati al termine dei blocchi.

## Etichetta

```text
[etichetta](ordinatori) = (1)..(n) cellule
```

Le parentesi quadre a sinistra assegnano il nome al tessuto. Dopo il primo `=` si elencano le cellule che lo compongono. Nello schema, `(1)..(n)` indica i posti dal primo all’ultimo del gruppo. Nel sorgente ogni posto è scritto con la forma della cellula che lo occupa.

Gli ordinatori tra parentesi dopo l’etichetta descrivono i legami tra quei posti durante la creazione del tessuto. La posizione di una cellula nell’elenco e il percorso dello stimolo sono due informazioni distinte. Per esempio, `1..n` collega i posti in sequenza e `n` li attiva in parallelo. Una volta creati i legami, lo stimolo segue quei legami.

```text
[VIDEO-TEXT](1..n) = (RasterizeText) =
```

Qui `(1..n)` è l’ordinatore del tessuto e `(RasterizeText)` occupa un posto nella sua composizione. Le tonde sul nome chiedono il file della cellula. Per occupare lo stesso posto con una definizione già dichiarata si scrive `[RasterizeText]`.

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

Ogni pressione stimola entrambi i filtri. Nel Kernel `INPUT` indica il valore in ingresso, `SIGNAL` lo stimolo dell’attivazione corrente e `OUTPUT` il valore in uscita. In questi filtri `INPUT` e `SIGNAL` leggono il carattere appena ricevuto. `OUTPUT = NULL` ferma il ramo a valle del filtro. Il carattere prosegue se la condizione è falsa. Si può scrivere `? INPUT == BACKSPACE : OUTPUT = NULL` come forma compatta di `IF INPUT == BACKSPACE : OUTPUT = NULL`.

`=>+` aggiunge lo stimolo in coda alla composizione della destinazione. `=>-` scollega l’ultimo posto e porta l’uscita sul nuovo estremo. Backspace su un tessuto vuoto lascia invariata la composizione. La cellula scollegata resta disponibile per altri Entanglement o per un nuovo inserimento. Il recupero delle cellule rimaste inattive e prive di stimoli è un meccanismo separato da implementare nel runtime di Cell. Nell’esempio i caratteri diversi da Backspace passano per `FilterChar` e occupano un nuovo posto in `HELLO`. Backspace passa per `DeleteChar` e scollega il posto in coda. Si crea una cellula simbolo solo se manca, altrimenti il nuovo posto usa la cellula esistente. `HELLO` mantiene l’ordinatore `(1..n)` ereditato da `('Hello')`: il nuovo posto viene collegato all’ultimo e l’uscita passa al nuovo estremo. Dopo una modifica, `HELLO` rilascia la stringa aggiornata a `VIDEO-TEXT`. Il bootstrap esegue `=>+` e `=>-` sui tessuti sequenziali di simboli con ordinatore `(1..n)`. Le modifiche valgono per l’esecuzione corrente.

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

| Regola | Stato nel bootstrap |
| --- | --- |
| Composizione, riferimenti, costanti e tessuti di simboli | Verificati negli esempi e nei test. |
| Sequenza, intervalli, posti da fine catena e parallelismo | Verificati, compreso l'avvio implicito delle trame con ingresso aperto. |
| Ricircolo con `.` | Verificato per il collegamento di una trama ordinata a un dispositivo di uscita. Le forme generali e il ritorno attraverso trame annidate restano aperti. |
| Mutazioni dei legami e clonazione | Verificati aggiunta e distacco in coda ai tessuti di simboli e clonazione dichiarativa in Brilla. Clonazione sotto carico e raccolta delle cellule inattive restano aperte. |
| Sincronizzazione osservando `OUTPUT(Audio)` | Verificata in Brilla. Restano aperte le attese su più sorgenti. |
| Dream e Fitness | Verificati memoria, cache e regole di Fitness negli esempi numerici. Il riuso dei campioni audio nel Dream resta aperto. |
| Ordinatori composti | `(n-1=n)` funziona in parallelo e `1..n-1=n` in sequenza. Le liste combinate come `1,4,6=n=3,4,2` collegano le sorgenti all'ultimo posto e la sua uscita alle destinazioni. Il sotto-ordinatore e l'indice relativo `=1` richiedono una regola completa. |
| Monitor | Il video riceve bitmap. Resta aperta l'inizializzazione delle cellule a partire dalla risoluzione. |

## Cosa compila oggi

Il compilatore in `src/cellc/` esegue un programma scritto in Cell. I file in `examples/` sono programmi. Accetta l'ordinatore sequenziale `(1..n)`, la costante `(1)`, lo schema inline della cellula, `examples/hello-cell.cell`, `examples/contatore.cell`, `examples/fattoriale.cell` e `examples/brilla.cell`. `examples/contatore.cell` scrive il conto nel dream con `SCRIVI DREAM`. Il dream tiene la tabella degli stimoli, il tempo e la frequenza. Il legame imparato si fissa quando lo stesso input ha dato lo stesso output due volte e il tempo è stato misurato: lo stimolo successivo esce dal dream e il kernel non viene eseguito. `node src/cellc/cli.mjs run examples/brilla.cell --out build` la prima volta crea un oggetto cellula per ciascuna cellula. L'oggetto ha le aree `Dream`, `Fitness` e `Kernel`, gli Entanglement, lo stream, i canali di ingresso e di uscita e il genotipo. Per le note l'ordinatore `(1..n)` crea gli Entanglement in sequenza tra una cellula e la successiva. Ogni legame sta in output sulla cellula che invia e in input sulla cellula che riceve, e la sinapsi punta all'altra cellula. La stessa nota ripetuta è lo stesso oggetto, quindi `Do` ha più legami. `MELODIA` non tiene i legami. Sulla prima cellula, `Do`, il legame di input è scollegato da un lato e intercetta lo stimolo esterno. `Si` resta senza. Lo stimolo, nullo o un altro, entra nelle linee rimaste aperte e da lì segue i legami. Dopo i legami di ogni sequenza, i legami ancora aperti si sistemano con l'ordinatore delle etichette. Il `Kernel` della nota rilascia la frequenza con `OUTPUT`. `Audio` la riceve attraverso l’Entanglement, mentre `DELAY` trattiene la continuazione della frase. La pausa invia `OFF` al tessuto audio. Gli oggetti sono thread aperti insieme. La volta dopo, se quei file esistono già, gli oggetti si ricompongono dai file e `=` invia solo lo stimolo nullo, che attiva la stessa propagazione. Accetta anche l'ordinatore `(n)`: in creazione scrive i legami in parallelo, e lo stimolo li segue insieme. Accetta un intervallo o un posto, come `(4..7)`, `(6..n-1)` e `(n-4)`: crea i legami interni tra quei posti e i legami esterni di input e di output agli estremi. Accetta l'ordinatore delle etichette. Compila anche `(n-1=n)` per collegare in parallelo i posti precedenti al posto finale.
