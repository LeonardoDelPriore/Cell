# Genome binario di Cell 0.4

[Cell 0.4.0-beta.4](release-0.4.md) · [Sintassi](../docs!syntax.md)

**Specifica sperimentale CELL/1 · profilo C17**  
[Sintassi](../docs!syntax.md) · [Build e prove](../native/README.md) · [Identificativi binari](../native/cell.h) · [Test di conformità](../native/tests.c)

Il numero 1 identifica il formato di scambio. La versione 0.4 identifica il progetto della Machine nativa. Il tag 0.3.0 conserva il compilatore e la Machine di riferimento in Node. I checkpoint JSON e binari del bootstrap hanno un formato proprio.

Le regole seguenti definiscono il formato. Le scelte di implementazione e i limiti del primo esecutore sono indicati separatamente. Le estensioni dei file negli esempi sono convenzioni della CLI.

## 1. Cosa si conserva

| Oggetto | Parte iniziale | Parte che cambia durante la vita |
| --- | --- | --- |
| Cellula | Genome con Kernel, eventuale Dream iniziale e istruzioni che decidono i collegamenti | Dream corrente, Kernel correnti, storia delle mutazioni, stato e connettori |
| Trama | Struttura, membri e ordinatori per inizializzare i collegamenti | Dream acquisito, connessioni e pesi correnti |
| Organismo | Composizione delle strutture e riferimenti alle cellule | Dream acquisito e configurazione operativa |

Solo la cellula possiede un Genome. Il compilatore produce un contenitore di Genome e strutture. Un ordinatore appartiene alla trama. Un'istruzione che scrive `ADDRESS(OUTPUT[2])` appartiene invece al Kernel. L'indirizzo effettivamente ottenuto e la FIFO corrente sono dati operativi.

Il Dream iniziale dichiarato nel programma è genetico. Il Kernel legge e scrive un solo Dream corrente. Una cancellazione lascia intatta la dotazione iniziale. Le trame e l'organismo apprendono senza un Dream iniziale programmabile. L'esperienza si può salvare nella stessa immagine o su una linea epigenetica distinta.

## 2. Identità e riferimenti

- Una dichiarazione `B = ({Kernel: ...})` introduce una cellula. `[B] = ({Kernel: ...})` introduce una trama e una cellula anonima. I tre puntini sono metanotazione.
- Due riferimenti `(B)` in trame distinte raggiungono lo stesso record di istanza. Gli ingressi sono distinti. I Kernel condividono il Dream. Due dichiarazioni indipendenti con codice uguale conservano identità differenti.
- Una clonazione genera un nuovo `CELLID` relativo. La figlia parte in `BIRTH` con `AGE = 0` e conserva `PARENTID` e impronta di origine attraverso le generazioni. Eredita per valore il Dream corrente, il codice e la storia delle mutazioni. FIFO, cache `SIGNAL`, cursori e anomalie operative del Kernel ripartono vuoti. Le anomalie dei dati copiati restano con i dati.
- La Machine può condividere i blocchi uguali, purché le mutazioni restino indipendenti. La CLI utilizza copie profonde.
- L'impronta di origine registra gli ID e l'età di origine. L'età corrente avanza anche durante il sonno. L'istante di una mutazione registra l'ID e l'età di chi la compie. Nel profilo locale questi riferimenti valgono entro una sola immagine. Non garantiscono unicità globale tra due Machine o due esecuzioni. Il campo facoltativo `SOURCE_ID` può qualificare l'origine nell'archivio.
- Una blockchain facoltativa può conservare il Genome e le sue evoluzioni. Una sola impronta consente il recupero solo se l'archivio possiede ancora i dati. Un trasferimento autonomo include le dipendenze necessarie. Il trasporto di una copia completa e il riuso concordato di parti già presenti devono produrre lo stesso risultato.

Nel [programma di esempio](../native/examples/condivisa.cell), A e C producono 17 e 25. B compare due volte, legge due canali e scrive 42 in un solo Dream. Il programma comprende anche la trama video e le sue dipendenze.

## 3. Formato di scambio

Ogni elemento ha un dominio, un valore e uno stack facoltativo di anomalie. La dimensione appartiene alla codifica. Una chiave e un valore usano la stessa grammatica. Nessun puntatore, allineamento C, dimensione di `size_t` o istruzione CPU locale entra nel flusso.

```text
file        = 43 45 4c 4c 01  uvar(payload_bytes)  element
element     = uvar(domain_id)  flags  uvar(n)  payload  [anomaly]
flags       = un ottetto
payload     = n ottetti                    se bit 0 = 0
            | n coppie (element, element)  se bit 0 = 1
anomaly     = element di dominio MAP        se bit 1 = 1
```

Il prefisso è in esadecimale. `payload_bytes` conta tutti i byte dell'unico elemento radice, stack compreso. La lunghezza esterna e i dati devono finire nello stesso punto. Per una FIFO o un messaggio già delimitato usa direttamente `element`. L'API C seleziona il contenitore con `encode(v, file, &buffer)` e `decode(bytes, n, file)`. Un Bridge può aggiungere un proprio framing, compressione e protezione del trasporto. Il codec non autentica né cifra.

`uvar` usa gruppi di sette bit, meno significativi per primi. Il bit alto vale 1 se segue un gruppo. La codifica è minima. 0 diventa `00`, 127 diventa `7f`, 128 diventa `80 01`. Nel profilo CELL/1 un identificativo di dominio o una lunghezza usa al massimo 64 bit. I bit 2–7 di `flags` sono riservati e valgono zero. Una versione di formato ignota richiede un altro decoder.

### Vettori di verifica

| Dato | Byte esadecimali |
| --- | --- |
| NULL senza anomalie | `00 00 00` |
| BYTE(42) | `02 00 01 2a` |
| Numero libero 256 | `01 00 02 00 01` |
| Dictionary vuota | `04 01 00` |
| Dictionary con chiave 1 e valore BYTE(42) | `04 01 01 01 00 01 01 02 00 01 2a` |
| BYTE(42) con un'anomalia di valore libero 7 | `02 02 01 2a 04 01 01 01 00 01 01 01 00 01 07` |
| File completo per BYTE(42) | `43 45 4c 4c 01 04 02 00 01 2a` |

Gli interi non negativi del profilo sono ottetti little-endian senza zeri alti superflui. Lo zero numerico occupa un ottetto `00`. Il dominio NULL ha lunghezza zero. BYTE e BOOL usano un ottetto, BOOL ammette 0 e 1. I domini futuri possono definire altre regole per il contenuto interno.

### Rappresentazione numerica del profilo 0.4

I valori interi da zero a UINT64_MAX conservano la codifica precedente anche quando appartengono a domini espliciti. Per gli altri valori il payload scalare contiene la forma numerica ASCII canonica seguita da un ottetto zero. Questo terminatore distingue il formato esteso dagli interi positivi minimali. La lunghezza include il terminatore. Le frazioni usano il decimale finito se possibile, altrimenti numeratore e denominatore ridotti separati da una barra. I complessi sono coppie di componenti separate da una virgola. CHAR contiene il codice Unicode. Il dominio libero è NUMBER, il cui DOMAIN osservabile restituisce NULL.

Il registro aggiunge BIT, UINT, INT8…INT64, UINT8…UINT64, DECIMAL, FLOAT, DOUBLE, RATIONAL, CHAR, IMAGINARY e COMPLEX negli ID 21–37. L'ID 38 identifica le etichette diagnostiche. La Machine conserva il contatore locale degli eventi nel checkpoint per distinguere anomalie ripetute e copie di uno stesso evento. I nuovi ID delle primitive e dei campi sono definiti in [cell.h](../native/cell.h).

## 4. Domini e dictionary

Il [registro C](../native/cell.h) fissa i codici di avvio di questa revisione. Riserva 0–255 al profilo di base. La sezione `DOMAINS` associa ogni ulteriore ID numerico a una `DOMAIN_DEF`. Nel record, la posizione 1 contiene il dominio precedente e la posizione 2 la dictionary dello schema. Uno schema può descrivere a sua volta altri domini. Il formato esplicita la distinzione tra scalare e struttura anche quando il destinatario ignora il dominio.

Una mutazione registra un ID nuovo. Chiavi e valori precedenti mantengono la definizione usata alla creazione. `define_domain` copia la definizione e impedisce il riuso dell'ID. `merge_domains` confronta le definizioni prima di importarle. Un conflitto interrompe l'importazione senza modifiche parziali. La negoziazione o rimappatura tra archivi distinti resta esterna al codec.

La chiave è costituita da dominio e contenuto. Le anomalie non partecipano al confronto di identità, anche per chiavi composte. Inserire una chiave nuova accoda la coppia. Modificarne il valore mantiene posizione e chiave originale, incluse le anomalie di quest'ultima. `DELETE` seguito da inserimento accoda. `CLEAR` conserva la posizione con valore NULL. Un duplicato nello stesso flusso è invalido.

Lo stack di anomalie è una dictionary non vuota con chiavi numeriche libere 1, 2, … in ordine. Il record più recente è il primo. L'assenza dello stack è NULL. `CLEAR ANOMALY` toglie lo stack dal dato selezionato. Nessuna compressione può perdere le anomalie individuali di una sequenza omogenea.

## 5. Oggetti del programma

I nomi maiuscoli qui sotto descrivono i numeri del registro C. I campi sono coppie ordinate con chiave numerica libera. I nomi delle variabili del sorgente e i commenti non vengono memorizzati. Per il debug simbolico occorre conservare il sorgente.

| Dominio | Campi e vincoli |
| --- | --- |
| `PROGRAM` | `DOMAINS`, `CELLS`, `TISSUES`, `LINKS` |
| `GENOME` | `KERNELS` e `DREAM` iniziale. `ENDPOINT` facoltativo per un dispositivo, `SOURCE_ID` facoltativo per la provenienza |
| `OBJECT` di trama | `MEMBERS` con riferimenti in ordine, `ORDER` con il criterio di connessione. 0 indica il membro unico, 1 la sequenza `1..n`. Un piano esplicito è una MAP di archi |
| `CELL_REF` e `TISSUE_REF` | ID relativo alle rispettive tabelle, risolto prima di collegare la rete |
| `OBJECT` di collegamento | `SOURCE` e `TARGET`. NULL come sorgente esplicita l'impulso iniziale. Il ritorno `.` usa il riferimento al primo elemento della catena |
| `CODE` | Dictionary di istruzioni nell'ordine naturale, ciascuna con una chiave `PRIMITIVE` e una dictionary degli operandi |
| `REFERENCE` | Una coppia primitiva–operandi per l'istruzione o l'accesso, con operandi ricorsivi |

Nei piani espliciti del compilatore 0.4, `SOURCE` e `TARGET` della trama sono liste ordinate di posizioni locali a partire da 1. Un gruppo aperto può avere più ingressi o uscite. Un ritorno locale chiude le uscite del proprio percorso. La Machine legge anche gli estremi scalari dei piani precedenti.

Ogni arco di `ORDER` contiene le posizioni `SOURCE` e `TARGET`. `PORT = 0` apre un ingresso distinto. `PORT = 1` riutilizza l'ingresso di convergenza appena creato per quel destinatario. `ORDINAL = 1` riutilizza l'uscita della stessa diramazione. In `1..(2..3,4..5),6` gli arrivi da 3 e 5 restano indipendenti. In `1..(2,3)..4` raggiungono una sola FIFO in ordine di consegna.

`SCHEMA` conserva la sequenza dei passi, i gruppi `BRANCHES`, i riferimenti relativi e i ritorni `FEEDBACK`. Un passo `SLOT` contiene NULL per i rami paralleli oppure l'offset numerico per una sequenza. `FIXED` conta i membri iniziali. `PERMUTATIONS` associa ogni offset alla lista ordinata dei riferimenti aggiunti. Una cellula presente in più liste conserva un solo ID. Un distacco relativo usa l'offset massimo e aggiorna tutte le liste.

Le istruzioni di modifica attivate da stimolo viaggiano in `LINKS` con `ACTION` ed eventualmente `SELECTED`. `MATERIAL` conserva il modello di cellula usato per i dati ordinari. `LIVE_TISSUES` nell'immagine di esecuzione separa l'appartenenza corrente dal programma iniziale. Il ripristino riprende la rete e le code salvate senza reinviare gli stimoli di avvio.

L'ordine delle istruzioni dipende dalla sequenza delle coppie, non dal valore numerico delle chiavi. Le istruzioni ripetute restano distinte. Le chiavi di `KERNELS` mantengono il proprio dominio. Esempio di forma decodificata di `ADD DREAM[101], INPUT;` con indice implicito 1:

```text
CODE
  1 → REFERENCE
        PRIMITIVE(ADD) → MAP
          1 → REFERENCE { PRIMITIVE(MEM)   → MAP { 1 → NUMBER(101) } }
          2 → REFERENCE { PRIMITIVE(INPUT) → MAP { 1 → NUMBER(1)   } }
```

L'operando di destinazione si risolve una volta, prima delle letture. Il trasferimento RNA usa lo stesso dominio `CODE` per `OUTPUT = KERNEL[1]` e per `KERNEL[2] = SIGNAL`. Il ricevente decide se installarlo. Il trasporto non esegue codice. La Machine registra la sostituzione nella storia della cellula.

### Simboli e raccolta

Il campo `SYMBOL` (110) del Genome di una cellula simbolo porta il valore `CHAR`. Il valore iniziale è anche in `DREAM[0]`. Il campo omonimo sulla trama sequenziale identifica la composizione di testo. In `MEMBERS` ogni posizione contiene un riferimento. Più posizioni possono contenere lo stesso riferimento. Il checkpoint conserva nel turno la coppia trama e posizione, nelle FIFO il prefisso in transito e nella cellula condivisa il Dream, la cache SIGNAL e l'ultimo OUTPUT. Il distacco modifica `MEMBERS` della trama viva. Un nuovo innesto può riutilizzare l'istanza rimasta nella Machine.

Per `n-1=n` lo schema contiene un gruppo di rami indipendenti e il posto finale relativo `n`. La Machine assegna un ingresso distinto a ogni arrivo. La risposta del destinatario dipende dal suo Kernel. Il Genome non contiene un'istruzione speciale per la sommatoria.

## 6. Esecuzione e anomalie

Il compilatore incorpora le dipendenze risolte. La Machine carica dalle tabelle del programma una sola istanza per ID. Le porte dei collegamenti nascono durante l'inizializzazione. Un canale usa la coppia dominio–valore. Ogni invio in FIFO copia l'elemento con l'intero stack. La lettura di `INPUT` estrae una voce e aggiorna `SIGNAL`. Un NULL in coda conta come una voce.

**Primitiva sconosciuta.** Il decoder conserva il record. Al momento dell'esecuzione la Machine aggiunge al Kernel corrente un'anomalia con categoria, ID della primitiva e posizione. Salta tutta l'istruzione, anche la valutazione degli operandi. Prosegue dalla successiva. Il programmatore può interrogare `ANOMALY(KERNEL[1])`. L'evento di debug è separato dagli stimoli del programma. Un file strutturalmente guasto viene invece respinto prima dell'avvio.

Nel profilo C la categoria 1 identifica una primitiva sconosciuta, 2 una divisione impossibile, 3 un intervallo aritmetico superato, 4 un argomento invalido. I campi `left`, `right` e `previous` hanno chiavi di dominio CHANNEL 1, 2 e 3. Le anomalie sulle esperienze ne riducono il peso. La politica sperimentale misura per uscita il rapporto tra osservazioni sospette e totali e usa `1 − 0,75 × rapporto`. Per ciascuna porta e configurazione di SIGNAL, `preferred` seleziona la risposta con la somma dei pesi maggiore. Un campione pulito vale 1 e uno anomalo 0,25. A parità prevale il primo registrato. Questi pesi sono una scelta sperimentale della Machine. Il risultato osservato dal Kernel rimane invariato. Il profilo non anticipa ancora le risposte.

## 7. Checkpoint, ripresa e portabilità

### Trasporto ricorsivo delle trame

Nel profilo C17 uno stimolo di dominio `CODE` può contenere un Kernel oppure un pacchetto di rete. Il pacchetto versione 1 ha `FORMAT = 1`, una radice `ROOT_REF` e tre dictionary ordinate, `CELLS`, `TISSUES` e `TISSUE_MEMORY`. La radice è un riferimento tipizzato a cellula o trama. Il programma registra la scelta tra `()=>` e `[]=>` nel campo `EXPORT_GRAPH` del legame. Il campo `WRAP` distingue l'aggregazione di una struttura già formata dalla conversione di un dato in cellula e poi in trama.

La visita segue le appartenenze. Un riferimento già visitato riusa la stessa voce, anche in due rami diversi. Il mittente assegna indici locali al pacchetto e traduce anche le liste `PERMUTATIONS`. La Machine ricevente riassegna gli indici locali, verifica le dipendenze e ricostruisce i piani prima di collegare la radice. Un ciclo di appartenenza è invalido. Il ritorno `.` è un arco del piano e non crea una dipendenza ricorsiva.

I record delle cellule comprendono i Kernel correnti, il Dream, la provenienza e le chiavi dei connettori. Le code ripartono vuote. La modalità collettiva copia `TISSUE_MEMORY` a ogni livello. I record di trasporto descrivono lo stato trasferibile e possono includere dati epigenetici. Il Genome iniziale nel programma rimane invariato.

Sul [Bridge CEL/3](bridge-0.4.md) entrambi i motori scambiano lo stesso valore CODE (dominio 6). Per un singolo Kernel contiene la sequenza di istruzioni. Per una rete contiene FORMAT (56) pari a 1, ROOT_REF (55), CELLS (2), TISSUES (3) e TISSUE_MEMORY (33). Ogni istruzione è una REFERENCE (13) con una chiave PRIMITIVE (5) e una MAP (4) degli argomenti numerati da 1. I riferimenti CELL_REF (7) e TISSUE_REF (8) hanno spazi di indici distinti.

Nel programma C l'istruzione OBSERVE (81) codifica la forma condizionale di ascolto. I tre argomenti sono il riferimento locale alla trama della sorgente, il valore atteso e la risposta. Il compilatore risolve il nome prima dell'avvio. Gli indici del programma non sono indirizzi di rete. Il profilo CEL/3 attuale non ricostruisce questi legami nominativi esterni.

Nello snapshot C, WATCHES (100) conserva le FIFO per sorgente e trama in ascolto. TRACKS (101), PASSAGES (102), TURN (103), EMITTED (104) e LISTEN_SCOPE (105) registrano la destinazione dei posti, i passaggi in coda, la posizione attiva, le emissioni in attesa di continuazione e il contesto dell'ascoltatore. TEMPLATE_ID (106) indica la cellula da cui è stata generata una copia statica. DIRECT (107) identifica la forma diretta del collegamento nel programma. DESTINATIONS (108) raccoglie i destinatari delle emissioni autonome nello stato della Machine. I dati di esecuzione restano separati dal Kernel.

Il riferimento `PORT_OF` (82) associa il proprietario a un connettore. La risoluzione di un nome usa il riferimento della trama a cellula singola nel Genome. Un ID calcolato viene risolto tra le istanze locali durante l'esecuzione. `ADDRESS_OF` (83) consulta il legame senza leggere la FIFO. `OPEN_KEYS` (84) fotografa le chiavi e applica il predicato con il cursore sulla chiave candidata. `MOVE_KEY` (85) sposta il cursore. Le operazioni 86–90 leggono rispettivamente chiave, conteggio, posizione, valore e copia della selezione. Il checkpoint conserva il libro nel campo `KEY_BOOK` (109) del Kernel. Per trasferire codice isolato via Bridge, usare il contesto locale della destinazione. I nomi esterni richiedono il Genome che li definisce.

Il dominio DREAM usa la dictionary MAP (4). Il dominio FIFO (41) specializza un ramo. I campi 19, 21 e 22 conservano rispettivamente le code per canale, le cache SIGNAL e gli ultimi valori scritti. Il libro di una FIFO esporta solo i dati delle code come MAP con posizioni da 1. I codici 91–94 indicano apertura del libro completo, accesso al canale locale, conversione a FIFO e conversione a DREAM. Il codice 84 seleziona le sole chiavi sia sul Dream sia sulle FIFO. Nel checkpoint il libro conserva la posizione e i livelli padre, con il percorso per i riferimenti vivi oppure il contenuto acquisito per le fotografie.

Per `OPEN_KEYS` (84) e `OPEN_BOOK` (91) il terzo operando facoltativo rappresenta `ORDER` del Kernel. È una MAP ordinata con chiavi consecutive da 1. Ogni elemento è una MAP di due operandi, l'espressione di proiezione e la direzione (1 per `ASC`, 2 per `DESC`, 3 per `MIDDLE`). Una proiezione usa un campo del libro (86–89), eventualmente racchiuso in `DOMAIN`, `ABS`, `REAL` o `IMAG`. Le direzioni sono indipendenti. La sequenza deve contenere almeno un criterio. In assenza di ordinamento il terzo operando è assente. I Genome di sviluppo con direzione scalare devono essere ricompilati dai sorgenti. Gli ordinatori che inizializzano gli entanglement delle trame conservano il proprio formato.

Il campo ENDPOINT (27) della cellula usa il dominio DEVICE (18). I valori in un byte 1…6 indicano rispettivamente VIDEO, AUDIO, PRINTER, KEYBOARD, MOUSE e NATURAL. Le estensioni codificano il nome ASCII terminato da zero, fino a 63 caratteri prima del terminatore. Il destinatario associa il nome al [driver locale](device-0.4.md). Questo formato riguarda il campo ENDPOINT. I bitmap dei glifi usano separatamente byte del dominio DEVICE.

Il [convertitore Node.js](../src/cellc/portable.mjs) traduce gli opcode al momento della serializzazione. In ricezione conserva i byte fino a un innesto o a un'assegnazione esplicita a KERNEL. Verifica le dipendenze e ricostruisce gli opcode locali senza file sorgente. Il destinatario C usa lo stesso importatore delle reti native. Il trasferimento riguarda il profilo comune documentato nella [prova nelle due direzioni](bridge-0.4.md#eseguire-il-genome-sulla-destinazione).

### Ripristino dell'esecuzione

Il dominio 42 (`STREAM`) rappresenta un blocco di testo come dictionary ordinata. Il compilatore traduce un letterale del Kernel in chiavi `NUMBER` da 1 e valori Unicode `CHAR` (35). La dictionary vuota rappresenta il testo vuoto. La FIFO trasporta l'intera dictionary come un solo valore CELL/1.

L'assegnazione a un connettore usa `SET` con destinazione `ADDRESS_OF` (83). Il checkpoint conserva i canali modificati (111) e identifica i collegamenti creati dal Kernel (112) per mantenerli durante la ricostruzione delle trame.

Il controllo dei Kernel usa `SLEEP` (9) con zero o un riferimento `KERNEL` (54) e `WAKE` (18) con un riferimento obbligatorio. `STATE` (62), `PREVIOUS STATE` (95) e `NEXT STATE` (96) accettano lo stesso riferimento facoltativo. La chiave conserva il dominio. Il codice non incorpora lo stato della cellula osservata.

Nel profilo corrente le costanti `BIRTH`, `RUNNING`, `SLEEP` e `WAITING` valgono rispettivamente 1, 2, 3 e 8. La versione sperimentale precedente del motore C usava 4 per `WAITING`. Per le immagini di esecuzione usare una build con la stessa enumerazione. Il checkpoint del Kernel conserva lo stato precedente (113) e il conteggio degli arrivi per canale (114). Il ripristino conserva la scadenza e il cursore. Un'interruzione esplicita scarta il contesto privato e annulla la scadenza.

Le espressioni di sola lettura `MACHINE` (99) e `VERSION` (100) consultano l'host corrente. La primitiva `CLONE` (12) conserva l'espressione dell'operando. Un letterale fra apici è uno STREAM (42). `DREAM[1]`, `INPUT` e `SIGNAL` sono riferimenti da valutare all'esecuzione, una sola volta e con il dominio del dato letto. Il compilatore e il Bridge conservano la distinzione tra dato e riferimento. L'assenza dell'operando delega la scelta alla Machine. I campi dell'immagine di esecuzione 125–129 identificano nell'ordine nome, versione, destinazioni configurate, richieste di clonazione e destinazione della replica. Questi dati di esecuzione restano fuori dall'impronta genetica. Il pacchetto della replica conserva Kernel, Dream corrente, origine e chiavi dei connettori. Una nuova sessione CEL/3 ricrea le FIFO e la cache SIGNAL vuote. Il ripristino di un checkpoint locale da solo non riapre sessioni remote.

Il ciclo vitale usa `CLONE` (12), `VETO` (97) e `REQUEST` (98). La direttiva porta l'indice dello stato in un operando numerico. `NOT CLONE` seleziona `CLONING` (4). Gli altri stati sono `MIGRATION` (5), `FITNESS` (6) e `APOPTOSIS` (7). `REQUEST` accetta 6 e 7. Il complemento aritmetico resta la primitiva 74.

I campi di istanza 115–121 registrano rispettivamente veti eseguiti, richieste, proposta, ritiro, inizio dell'inattività, conteggio delle fasi Fitness e prima attivazione dello scheduler. I campi 122–124 identificano il gruppo di repliche locali e il turno di selezione. Il checkpoint conserva questi dati. La clonazione parte con una nuova istanza. Il Genome contiene il codice delle direttive, la loro attivazione appartiene allo stato di esecuzione.

`STATE_IMAGE` comprende `PROGRAM_IMAGE`, `INSTANCES`, `ROUTES`, `CLOCK`, `NEXT_ID` e le memorie epigenetiche di trame e organismo. Per ogni istanza conserva identità e origine, età, storia delle mutazioni, Dream, codice corrente, esperienze, FIFO, SIGNAL, ultimo OUTPUT e contesti dei Kernel. Il contesto comprende cursore, registri, stato, scadenze e avanzamento nel rendering. I riferimenti di rete usano ID e chiavi delle porte.

Il checkpoint C è preso tra due turni dello scheduler. Il ripristino riparte dai cursori e dalle code salvati senza rigenerare gli stimoli iniziali. Il tempo esterno trascorso durante il congelamento non avanza il clock logico. Una nuova esecuzione del programma riparte invece dai Genome originali.

Il codice CPU prodotto da una futura strategia di Fitness resta una specializzazione locale. Il Genome mantiene sempre il codice universale. Il prototipo esegue il codice con un interprete compilato in C17. Non genera ancora istruzioni macchina per un Kernel individuale.

### Verifica della Dictionary

La [rappresentazione Node.js](../src/cellc/dictionary.mjs) consente di aprire un file CELL/1 con `readDictionary(bytes,{file:true})`. Il campo `pairs` mantiene l'ordine fisico anche per chiavi numeriche, composte o con dominio sconosciuto. Le foglie espongono i byte originali. `getEntry`, `putEntry` e `deleteEntry` confrontano dominio e valore ricorsivamente. `writeDictionary(tree,{file:true})` riscrive l'albero corrente. La stessa API senza `file:true` opera su un singolo valore del Bridge.

C e Node.js verificano dominio della primitiva, forma delle coppie, indici degli operandi, cardinalità e annidamento. La [tabella C](../native/operands.inc) e la [tabella Node.js](../src/cellc/operands.mjs) sono confrontate dai test. Il massimo -1 indica un percorso di lunghezza variabile. Una chiave futura resta trasportabile. La Machine C registra l'anomalia di un'istruzione sconosciuta. Il convertitore eseguibile Node.js rifiuta l'innesto di un'istruzione che non sa tradurre. Un valore CODE scalare contenente JSON non è un Kernel valido.

Il profilo Node.js usa 43 e 44 per le Dictionary dei dati importati da liste e record JSON. Il codice annidato nei letterali RNA è una sequenza CODE. Le regole di Fitness sono raggruppate per fase. I riferimenti a trame esterne richiedono la tabella di associazione del contesto, separata dai dati serializzati.

| ID PRIMITIVE | Estensione del convertitore Node.js |
| --- | --- |
| 101–103 | TIME, CONCAT, SCRIVI DREAM |
| 104–108 | Registri, FOR numerico, NEXT, assegnazione e moltiplicazione dei registri del bootstrap |
| 109–112 | RNA, SOUND del bootstrap, CLOSE, WRITE |
| 113–118 | Line Input, GUI_PRINT, SEND del bootstrap, ADD INPUT, LOOKUP e proprietà temporali di MACHINE |
| 120–123 | Regole di Fitness per stimoli veloci, diminuzione degli stimoli, verifica del tessuto e soglia numerica |

La Machine C esegue anche le primitive 101–109. Le fasi di Fitness usano i descrittori 120–123 per valutare carico, clonazione e riduzione delle repliche. La disponibilità degli altri codici dipende dal motore.

Nel trasporto del Dream, la Dictionary della cellula conserva le associazioni nella chiave 6, i pesi in attesa nella 132 e le statistiche nella 140. Le sottochiavi 1–6 indicano verifiche, previsioni corrette, anticipi, riusi esatti, calcoli e ultima previsione se presente. I centri della rete si ricostruiscono dalle associazioni verificate. Le osservazioni apprese appartengono allo stato epigenetico. Il Dream iniziale scritto nel sorgente resta genetico. Una variante selezionata modifica il Kernel della sola figlia.

Nel pacchetto CODE di una trama il campo 4 (`LINKS`) contiene i legami dinamici. Ogni voce indica sorgente (10), destinazione (11), chiave OUTPUT (52) ed eventuale chiave INPUT (51). Una destinazione NULL conserva un'uscita aperta. I riferimenti sono locali al pacchetto. Il caricatore C verifica gli estremi prima di confermare l'innesto e mantiene la precedenza dei connettori modificati quando ricalcola i percorsi. Gli ID di dominio, campo e primitiva appartengono a spazi separati.

Per il collaudo eseguire `node scripts/audit-native.mjs percorso/cell04` e poi `node scripts/check-dictionary.mjs cartella-audit`. Il secondo comando confronta i byte dei file nativi prima e dopo la lettura, compila le cellule degli esempi Node.js e verifica i dati esterni del Dream. Riporta anche gli ID assenti dagli esempi. Le prove di esecuzione distribuita sono in `scripts/check-distributed.mjs`.

## 8. Limiti della prima implementazione

Il profilo locale accetta un file fino a 16 MiB, 1 048 576 nodi del codec contando chiavi, valori e anomalie, profondità massima 96, riferimenti di trama fino a 32 livelli e 512 simboli per tabella del compilatore. La rappresentazione in RAM usa copie e ricerche lineari. I valori numerici liberi usano precisione multipla con limite di 10 000 caratteri per componente. Gli identificativi strutturali restano a 64 bit. La sezione domini trasporta schemi futuri senza inventarne l'aritmetica. Usare soltanto sorgenti e immagini fidati. Il limite del decoder non costituisce un isolamento delle risorse durante l'esecuzione.

Per l'elenco delle forme eseguibili e delle differenze dalla 0.3 consultare [il profilo nativo](../native/README.md).
