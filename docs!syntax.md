# Sintassi di Cell

Questa è la sintassi corrente del linguaggio. Si aggiorna qui, nello stesso punto, quando il linguaggio cresce. Le fotografie in `docs/Documentazione originale/` restano l'archivio. Non si rileggono per ricostruire questa sintassi.

Ciò che non è scritto qui non è ancora sintassi.

## Cellula

La cellula è l'unità. Una cellula formata si esegue quando arriva uno stimolo. Una volta in esecuzione non ha una procedura di avvio. La stessa cellula può avere più avvii insieme, oppure nessuno.

Le cellule sono thread e vanno in parallelo. Il compilatore, quando crea gli oggetti, li tratta così: apre i thread insieme. Una pausa scritta nel codice resta nel codice. Non è una pausa dell'oggetto.

Una cellula è composta di aree. Un'area si scrive nello schema inline, sotto.

## Parentesi tonde

Le parentesi tonde hanno due letture.

- Dopo un'etichetta sono l'ordinatore: ordinano gli stimoli.
- Se non sono un'etichetta, definiscono una cellula.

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
| `.` | Primo posto della catena. Lo stimolo torna lì. |
| `n` | Parallelismo puro. Le cellule suonano insieme. |
| `-1` | Un posto contato dalla fine. `n-1` è il posto prima dell'ultimo, come in `n-1=n` e in `1..n-1=n`. `n-4` è quattro posti prima dell'ultimo. |
| `,` | Nomina un posto. Non invia e non riempie i posti in mezzo. Una lista separata da virgole invia in parallelo. |

`=(1)` invia uno stimolo nullo alla cellula costante, che restituisce uno stimolo di valore 1. `=fattoriale` invia lo stimolo alla cellula di quel nome: è l'avvio del progetto, non una procedura dentro la cellula. La scrittura `=1` è un indice relativo ed è ancora indefinita.

`= [brilla.cell]` invia lo stimolo al programma. La prima volta, se le cellule non esistono, bisogna crearle. Una volta che ci sono, si creano i legami con gli ordinatori. Dopodiché partono tutte le funzioni, con gli stimoli, i dream, il kernel e i fitness, e il programma inizia a vivere. In `examples/brilla.cell` la prima cellula definita è `Do`.

L'ordinatore lavora mentre le cellule vengono create. Serve a descrivere in fretta i legami tra i thread. Poi non guida più lo stimolo: lo stimolo segue i legami già scritti sulle cellule.

`=` e la virgola sono gli stessi operatori anche fra etichette. Il compilatore crea prima i legami di ogni sequenza. Poi sistema i legami ancora aperti secondo l'ordinatore delle etichette. Se quell'ordinatore non è scritto, è la virgola delle etichette: gli input aperti restano aperti, e lo stimolo nullo entra in quelle linee. Scrivere la virgola non cambia i legami. `= [A] = [B]` lega le cellule con input aperto di `[B]` agli output aperti di `[A]`.

`1..n`, in quella creazione, mette su ogni thread il legame di input e il legame di output. Sulla prima cellula il legame di input è scollegato da un lato. Quel lato aperto intercetta lo stimolo che arriva da fuori, nullo o di un valore qualunque. Ogni thread aspetta lo stimolo sul proprio legame di input. Quando lo esegue, lo stimolo esce sul legame di output e sveglia il thread successivo. Sull'ultima cellula il legame di output è scollegato da un lato e lo stimolo esce verso l'esterno. `n`, da solo, mette su ogni cellula un legame di input scollegato da un lato: lo stimolo esterno arriva su tutte insieme.

Un intervallo come `4..7` o `6..n-1` fa la stessa cosa sui posti che nomina: legami interni in sequenza tra una cellula e la successiva, legame di input esterno sulla prima dell'intervallo, legame di output esterno sull'ultima. Un posto solo, come `n-4`, crea su quella cellula il legame di input esterno e il legame di output esterno.

`(n-1=n)` mette tutti gli stimoli della catena sull'ultimo elemento, insieme. `1..n-1=n` è lo stesso arrivo, in ordine: dal primo elemento fino a quello prima dell'ultimo.

In `1,4,6=n=3,4,2` i posti `1`, `4` e `6` inviano insieme a `n`, e `n` invia insieme a `3`, `4` e `2`.

`=(1)=(2)=.` invia da `(1)` a `(2)` e poi a `.`. Qui `.` è `(1)`, quindi il segnale di 1 e di 2 torna e non finisce. In `=qui=quo=qua=.` il punto è `qui`.

Un ordinatore può contenere un sotto-ordinatore, con un altro paio di parentesi. La scrittura interna non è ancora un esempio.

## Funzioni cellulari

`+`, `-`, `*`, `/` e gli altri segni elencati sui fogli come operatori matematici o logici non sono operatori. Sono funzioni cellulari: sono cellule. `(+)` è la cellula della somma.

## Creare una cellula

Una cellula si crea con le quadre sul nome e, nelle parentesi, lo schema. Lo schema dice se il comando si legge da un file, oppure se le funzioni della cellula si definiscono inline.

```text
[+](somma.cell)
[+]( {Dream: istruzione; istruzione;}{Fitness: istruzione;}{Kernel: istruzioni;istruzioni;})
```

`[+](somma.cell)` inizializza la cellula `+` leggendo il comando dal file `somma.cell`.

La forma inline definisce le funzioni nel dettaglio. Ogni area sta tra graffe. Il nome dell'area sta prima dei due punti. Le istruzioni dell'area sono separate dal punto e virgola. Le aree di questo schema sono `Dream`, `Fitness` e `Kernel`.

Il cuore è un'area della cellula, come `Dream` e `Fitness`. Identifica i legami in input e i legami in output. La sinapsi è il legame che dice a quale altra cellula questa è collegata. L'ordinatore definisce quel collegamento. In inizializzazione il collegamento si concretizza nei legami tra le cellule.

Se il cuore non è definito dentro la cellula, l'ordinatore lo definisce in creazione. Un intervallo scrive i legami interni in sequenza e i due legami esterni: input aperto sul primo posto, output aperto sull'ultimo. Un posto solo scrive quei due legami esterni su quella cellula. `n` da solo scrive, su ogni cellula, un legame di input aperto. Lo stimolo inviato all'etichetta arriva su quel lato aperto. Dopo la creazione lo stimolo segue i legami.

Un'istruzione non è la cellula che la contiene. Le istruzioni sono mattoncini, e possono essere modificate per fare cose diverse.

`SOUND` è una primitiva. Scritta nel `Kernel`, modula la frequenza. La frequenza è in hertz. La cellula, quando suona una frequenza, continua a suonarla. Non si spegne da sola. In `examples/brilla.cell` il La è 440 e il Do è il Do centrale: `SOUND 261.63` per il Do, `SOUND 440` per il La.

`CLOSE` chiude il suono precedente. Se il suono non viene chiuso, la nota resta finché un'altra frequenza la modula: è il legato.

`DELAY` è una primitiva. Si scrive nel codice del `Kernel`. Il tempo è in millisecondi: è la lettura di ora. Non è una pausa dopo l'esecuzione. Lavora sul rilascio dello stimolo: trattiene lo stimolo per quel tempo, e quella attesa è la durata. Durante l'attesa la frequenza che sta suonando continua. Il compilatore non copia `DELAY` sull'oggetto come pausa.

`WRITE` è una primitiva. Si scrive nel `Kernel`. Per ora scrive a video la stringa che arriva dallo stimolo. In `examples/hello-cell.cell` la cellula `Video` è quella specializzata a stampare i caratteri.

`SCRIVI DREAM` è una primitiva. Si scrive nel `Kernel` e scrive direttamente nel `Dream`. Senza un valore, legge il numero tenuto in memoria, lo rilascia e scrive al suo posto il successivo. Con un valore, scrive quel valore come output dello stimolo. In `examples/contatore.cell` la memoria parte da `0 = 0`.

Il `Dream` è la memoria interna della cellula. Oltre a ciò che il `Kernel` ci scrive, costruisce la tabella degli stimoli di input e di output e tiene il tempo tra i due, insieme alla frequenza. Una riga già scritta nel dream è memoria e risponde subito. Un legame imparato, in base a quel tempo e a quella frequenza, può essere fissato: la cellula non esegue il `Kernel` e rilascia direttamente l'output. È la cache.

## Etichetta

```text
[nome](ordinatore) = cellule
```

Le quadre tengono il nome. L'ordinatore, mentre le cellule si creano, descrive i legami. Senza ordinatore i segnali non hanno un ordine. Dopo la creazione lo stimolo segue i legami.

`1..n-1=n` è l'ordinatore di un'operazione in cui la sequenza decide il risultato, come la sottrazione umana. La somma resta `(n-1=n)`.

```text
[STRINGAHELLO](1..n) = ('h') = ('e') = ('l') = ('l') = ('o') =
```

`1..n` è la sequenzialità di quel tessuto. `('Hello')` è quello stesso tessuto, scritto senza elencare i caratteri. `stringaHello` rilascia uno stimolo coordinato i cui byte sono `'Hello'`.

Gli ordinatori sono caratteristiche delle cellule e inizializzano i legami. Un legame sta nel cuore della cellula, può essere uno o più di uno, può essere definito dal codice o predefinito dall'ordinatore, e può mutare. Il cuore tiene distinti i legami in input e i legami in output. La sinapsi di un legame collegato è l'altra cellula. Un legame scollegato da un lato non ha cellula su quel lato.

## Cosa compila oggi

Il compilatore in `src/cellc/` esegue un programma scritto in Cell. I file in `examples/` sono programmi. Accetta l'ordinatore sequenziale `(1..n)`, la costante `(1)`, lo schema inline della cellula, `examples/hello-cell.cell`, `examples/contatore.cell`, `examples/fattoriale.cell` e `examples/brilla.cell`. `examples/contatore.cell` scrive il conto nel dream con `SCRIVI DREAM`. Il dream tiene la tabella degli stimoli, il tempo e la frequenza. Il legame imparato si fissa quando lo stesso input ha dato lo stesso output due volte e il tempo è stato misurato: lo stimolo successivo esce dal dream e il kernel non viene eseguito. `node src/cellc/cli.mjs run examples/brilla.cell --out build` la prima volta crea un oggetto cellula per ciascuna cellula. L'oggetto ha le aree `Dream`, `Fitness`, `Kernel` e `Cuore`, lo stream, i canali di ingresso e di uscita e il genotipo. Le note non definiscono il cuore: l'ordinatore `(1..n)` crea i legami in sequenza tra una cellula e la successiva. Ogni legame sta in output sulla cellula che invia e in input sulla cellula che riceve, e la sinapsi punta all'altra cellula. La stessa nota ripetuta è lo stesso oggetto, quindi `Do` ha più legami. `MELODIA` non tiene i legami. Sulla prima cellula, `Do`, il legame di input è scollegato da un lato e intercetta lo stimolo esterno. `Si` resta senza. Lo stimolo, nullo o un altro, entra nelle linee rimaste aperte e da lì segue i legami. Dopo i legami di ogni sequenza, i legami ancora aperti si sistemano con l'ordinatore delle etichette. Il `Kernel` della cellula raggiunta esegue il suo codice. `SOUND` continua a suonare quella frequenza. `DELAY` trattiene il rilascio dello stimolo: è la durata. `CLOSE` chiude il suono precedente; se non c'è, la nota resta in legato finché un'altra frequenza la modula. Gli oggetti sono thread aperti insieme. La volta dopo, se quei file esistono già, gli oggetti si ricompongono dai file e `=` invia solo lo stimolo nullo, che attiva la stessa propagazione. Accetta anche l'ordinatore `(n)`: in creazione scrive i legami in parallelo, e lo stimolo li segue insieme. Accetta un intervallo o un posto, come `(4..7)`, `(6..n-1)` e `(n-4)`: crea i legami interni tra quei posti e i legami esterni di input e di output agli estremi. Accetta l'ordinatore delle etichette. Non compila ancora l'ordinatore `(n-1=n)`.
