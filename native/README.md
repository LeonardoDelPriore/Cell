# Cell 0.4.0-rc.1 · Profilo nativo C17

Il [primo programma](QUICKSTART.md#first-program--primo-programma) usa la tastiera simulata dalla CLI. Il pacchetto contiene i 96 esempi delle due cartelle di sorgenti. Per provare un progetto separato, chiama la CLI installata dalla cartella del progetto. Il compilatore cerca prima i moduli accanto al sorgente. Puoi indicare una radice diversa per le librerie standard con il terzo argomento di `compile`.

Scegli percorsi distinti per sorgente, Genome e snapshot. La CLI sostituisce un file esistente solo se riconosce un documento CELL/1 dello stesso tipo. Scrive prima un file temporaneo nella cartella di destinazione. Usa una cartella scrivibile e non avviare più scrittori sulla stessa destinazione.

[Specifica del Genome binario](../docs/genome-0.4.md) · [Sintassi](../docs!syntax.md) · [Esempio completo](examples/condivisa.cell)

[ingresso-tipizzato.cell](../examples/ingresso-tipizzato.cell) collega un ingresso `BYTE(1)` durante l'esecuzione e produce 42 e 1. [ricollega.cell](examples/ricollega.cell) conserva due stimoli durante uno scollegamento. [stream.cell](examples/stream.cell) invia un dato `STREAM` in un solo pacchetto, visita i suoi caratteri Unicode nel Dream e lo stampa.

[risveglio.cell](../examples/risveglio.cell) coordina due Kernel tramite `WAIT STATE(KERNEL[1]) == SLEEP` e `WAKE KERNEL[1]`. [sospensione.cell](../examples/sospensione.cell) interrompe un `DELAY` e mostra 10. Lo scheduler C esegue a turno un'istruzione per Kernel pronto e conserva i contesti nei checkpoint.

Il compilatore e l'interprete usano C17 e i moduli per interi e razionali di [imath](imath/README.md), inclusi nei sorgenti. L'eseguibile `cell04` compila il sorgente, salva il programma in formato CELL/1, lo carica e ne esegue i Kernel senza Node.js. Per Studio e le funzioni non ancora migrate usa la [versione Node.js della beta](../README.it.md). I [pacchetti](../docs/release-0.4.md) includono le librerie necessarie alla CLI.

## Politiche del ciclo vitale

`run_policy(image, budget, hooks, &policy)` accetta una `CellPolicy`. La funzione facoltativa `propose` restituisce zero o una proposta locale (`CLONING`, `FITNESS`, `APOPTOSIS`, `ASLEEP`). Le richieste esplicite dei Kernel restano prioritarie. Durante `FITNESS`, `mutate` può restituire un programma compilato con una sola cellula e lo stesso endpoint. La Machine verifica il programma e copia i Kernel modificati nella figlia. Il chiamante conserva la proprietà del programma. In assenza di una variante la fase viene registrata e la madre torna in esecuzione.

`idle_ticks` stabilisce la soglia per la raccolta delle cellule isolate a riposo e senza code pendenti. Zero la disattiva. `run` usa 60 000 tick dell'orologio della Machine. La verifica avviene ai turni dello scheduler, senza far avanzare il tempo di una simulazione ferma. Le istanze ritirate rimangono ispezionabili nel checkpoint. Per `CLONE 'M2';` avvia `cell04 worker 5194 M2` in un secondo processo e configura la destinazione con `cell04 distributed programma.cellg M1 M2 5194`. La [guida alle repliche](../docs/bridge-0.4.md#repliche-distribuite) include le prove con C e Node.js.

[Direttive](../examples/direttive-not.cell) · [Lotto FIFO](../examples/trasferisci-fifo.cell) · [Subentro locale](tests/life-handoff.cell)

## Compilazione e test

Servono un compilatore C17 e CMake 3.19 o successivo. Dalla radice del repository:

```sh
cmake -S native -B build/native -DCMAKE_BUILD_TYPE=Debug
cmake --build build/native --config Debug
ctest --test-dir build/native -C Debug --output-on-failure
```

Il generatore Visual Studio di CMake usa normalmente `build/native/Debug/cell04.exe`. Su Linux con Make o Ninja usa `build/native/cell04`. Su Windows con Ninja usa `build/native/cell04.exe`.

Su Linux puoi anche compilare direttamente con GCC.

```sh
cc -std=c17 -Wall -Wextra native/value.c native/codec.c native/compiler.c native/order.c native/transport.c native/machine.c native/fitness_cpu.c native/numeric.c native/imath/imath.c native/imath/imrat.c native/main.c native/bridge.c -lm -o cell04
```

## Device

La [guida ai driver](../docs/device-0.4.md) descrive i sei device, i Kernel scritti in Cell, il comando `events` e la registrazione di un driver personalizzato. Vedi [driver-led.c](examples/driver-led.c) e [device.c](device.c).

### Sincronizzazione e Brilla

La [prova di Brilla](../docs/device-0.4.md#verificare-brilla) mostra come osservare con `trace` le due voci e confrontarle con Node.js. Vedi anche [ascolto.cell](examples/ascolto.cell) e [ascolto-parallelo.cell](examples/ascolto-parallelo.cell).

## Bridge CEL/3

La prova [Genome eseguibile sulla destinazione](../docs/bridge-0.4.md#eseguire-il-genome-sulla-destinazione) esegue la stessa rete su C e su Node.js. Il destinatario C usa direttamente il pacchetto CELL/1.

La [guida al Bridge](../docs/bridge-0.4.md) mostra come avviare un servizio C, usare un programma Node.js come ricevente e trasportare una rete annidata. I comandi `serve` e `forward` usano TCP su loopback. Il collegamento esterno usa un gateway Node.js con mTLS.

## Pacchetto locale e allineamento con Node.js

La build si identifica con `cell04 --version`. Per preparare una cartella di prova locale e controllarla dalla radice del progetto:

```sh
cmake --install build/native --config Debug --prefix build/local04
node scripts/compare-native.mjs build/local04/cell04
```

Su Windows aggiungi `.exe` al percorso del secondo comando. La directory include [istruzioni di avvio](QUICKSTART.md), logo, licenza, librerie, device e sorgenti di esempio. Per eseguire il pacchetto nativo basta un terminale. Node.js serve per il confronto.

Lo script esegue entrambi i motori sugli stessi [esempi di riferimento](examples.txt) e sui [nuovi esempi](expected.json). Confronta testi e ordine dei fotogrammi VIDEO, compreso il caso senza output. Un esito positivo non implica che i due motori condividano lo stesso formato binario, lo scheduler o tutti i device. Qualsiasi nuova funzionalità comune deve avere una prova di confronto prima di essere integrata.

## Prima esecuzione

Su Linux, dalla radice, con la build CMake a configurazione singola:

```sh
build/native/cell04 compile native/examples/condivisa.cell build/condivisa.cellg
build/native/cell04 inspect build/condivisa.cellg
build/native/cell04 run build/condivisa.cellg
```

Su Windows con Visual Studio:

```powershell
$cell = ".\build\native\Debug\cell04.exe"
& $cell compile native/examples/condivisa.cell build/condivisa.cellg
& $cell inspect build/condivisa.cellg
& $cell run build/condivisa.cellg
```

L'uscita è **42**. La cellula B legge i valori 17 e 25 da ingressi indipendenti. `inspect` conta anche le cellule portate dalle librerie. Per compilare da un'altra cartella passa come ultimo argomento di `compile` la radice contenente `devices` e `library`. Dopo la compilazione puoi spostare il file su una Machine con lo stesso profilo. Il comando `run` legge solo il binario.

Altre prove disponibili:

- [libreria.cell](examples/libreria.cell) distingue una trama dalla cellula omonima e incorpora la cellula `(+)` di `system.cell`. I risultati sono 17 e 42.
- [controllo.cell](examples/controllo.cell) controlla `ANOMALY(KERNEL[1])`. Senza anomalie resta silenzioso. Il test C sostituisce `ADD` con una primitiva futura e verifica che la Machine produca 17 senza consumare la voce iniziale.
- [ingressi-paralleli.cell](../examples/ingressi-paralleli.cell) e [sotto-ordinatore.cell](../examples/sotto-ordinatore.cell) confrontano ingressi indipendenti e convergenza su una FIFO.

- [trasporto.cell](../examples/trasporto.cell) include i Dream delle trame. [trasporto-modulo.cell](examples/trasporto-modulo.cell) conserva quelli delle cellule in tre livelli annidati. Entrambi stampano 42.
- [materializza.cell](../examples/materializza.cell) crea una trama per ogni dato utile e ignora NULL.
- [innesto-testa.cell](examples/innesto-testa.cell) stampa 10 tre volte. [innesto-dinamico.cell](../examples/innesto-dinamico.cell) accoda i dati e stampa 10, 20 e 30.
- [innesti-multipli.cell](examples/innesti-multipli.cell) inserisce due cellule in punti distinti dello stesso percorso e stampa 6.

## Libri e FIFO locali

I tre esempi usano lo stesso comando di compilazione degli esempi sui connettori. [fifo-locale.cell](examples/fifo-locale.cell) confronta la fotografia con la coda dopo una lettura e una scrittura. [fifo-dream.cell](examples/fifo-dream.cell) converte un ramo piatto nel canale 1 e modifica la copia. [for-fotografia.cell](examples/for-fotografia.cell) confronta una FIFO di uscita con un riferimento vivo al Dream.

C e Node.js condividono la sintassi di `ORDER` per più criteri, anche su campi annidati. Per provare il filtro e la precedenza dei criteri eseguire dalla radice del progetto

```sh
build/native/cell04 compile native/examples/for-classifica.cell build/classifica.cellg .
build/native/cell04 run build/classifica.cellg
```

[Classifica](examples/for-classifica.cell) stampa le chiavi `2, 3, 4, 1`. [Centro della FIFO](examples/for-centro-fifo.cell) mostra la visita dal centro e la profondità invariata. [Gruppi](examples/for-gruppi.cell) applica `MIDDLE` separatamente a gruppi di tre e quattro elementi. [Componenti](examples/for-componenti.cell) usa `REAL`, `IMAG` e `DOMAIN`.

Ricompilare dai sorgenti i Genome di sviluppo che usavano la precedente codifica di `ORDER` del Kernel. La nuova rappresentazione usa una sequenza uniforme anche per un solo criterio.

## Chiavi dei connettori

Dalla radice del progetto, dopo la compilazione della Machine, eseguire i due esempi con la libreria dei device del repository.

```sh
build/native/cell04 compile native/examples/chiavi-ingresso.cell build/in.cellg .
build/native/cell04 run build/in.cellg
build/native/cell04 compile native/examples/chiavi-uscita.cell build/out.cellg .
build/native/cell04 run build/out.cellg
```

[Chiavi in ingresso](examples/chiavi-ingresso.cell) stampa `1, 1, 1, 42, 0`. La profondità della FIFO scende a zero solo dopo la lettura esplicita di `INPUT`. [Chiavi in uscita](examples/chiavi-uscita.cell) stampa `3, 2, 20, 30`. La cellula riceve il `CELLID` della sorgente e trova due uscite scollegate su tre. Le chiavi `1` e `BYTE(1)` restano distinte.

## Congelare dopo due turni e riprendere

```sh
build/native/cell04 run build/condivisa.cellg build/pausa.cells 2
build/native/cell04 resume build/pausa.cells
```

Il primo comando segnala il limite di turni e salva lo stato. Il secondo stampa 42 una sola volta. Il limite predefinito è 10 000 turni. Il quarto argomento di `run` o `resume` è il file di destinazione del checkpoint, il quinto è il numero di turni. Usa un percorso nuovo per conservare l'immagine precedente. Gli allarmi sono scritti su stderr, i fotogrammi testuali su stdout. Il callback C `Hooks.alarm` è il punto di integrazione del debugger.

## Simboli e raccolta parallela

Dalla radice del progetto si possono provare i sorgenti condivisi con Node.js.

```sh
build/native/cell04 compile examples/hello-cell.cell build/hello.cellg .
build/native/cell04 events build/hello.cellg --keyboard xlx
build/native/cell04 compile examples/somma.cell build/somma.cellg .
build/native/cell04 run build/somma.cellg
```

[Hello](../examples/hello-cell.cell) stampa `Hello`, `Hellox`, `Helloxl` e `Helloxlx`. Backspace corrisponde al simbolo di codice 8. [Somma](../examples/somma.cell) collega le due sorgenti a ingressi distinti di `(+)` in [system.cell](../library/system.cell). Il totale finale è 22.

## File UTF-8 e JSON

La CLI collega gli endpoint `STORAGE_READ` e `STORAGE_WRITE` ai file specificati all'avvio. [JsonDecode](../library/JsonDecode.cell) e [JsonEncode](../library/JsonEncode.cell) eseguono la conversione in Cell. Consulta [la sintassi e la modifica di un campo](../docs!syntax.md#json-e-memoria-permanente).

```sh
cell04 compile examples/json-storage.cell json-storage.cellg .
cell04 storage json-storage.cellg examples/json-storage.json nuovo.json
```

La destinazione deve essere nuova. Per confrontare i due motori eseguire `node scripts/check-storage.mjs percorso/cell04`.

## Simulazione della rete

Con `CELL_NETWORK_FITNESS=1`, `cell04 events` e `cell04 distributed` valutano anche le [reti in esecuzione](../docs!syntax.md#fitness-a-caldo). Le copie riutilizzano le risposte del Bridge. Dopo due prove concordi a rete stabile la Machine può aggiornare i legami e le attese locali. Esempio in [fitness-live.cell](../examples/fitness-live.cell).

Con [fitness-distribuita.cell](../examples/fitness-distribuita.cell) la madre e le repliche concordano anche la fusione di due attese. Un veto lascia attivo il codice precedente. Un commit incerto ferma il flusso. Con `CELL_FITNESS_JOURNAL` e `CELL_FITNESS_STORE` si può [riprendere la decisione dopo un arresto](../docs!syntax.md#recupero-del-commit-distribuito). Vedere [protocollo del Bridge](../docs/bridge-0.4.md#voto-della-fitness) e [prova con due Machine](../docs!syntax.md#fitness-coordinata-tra-machine).

Per verificare il contenuto della distribuzione dopo `cmake --install build/native --prefix build/preview04`, eseguire `node scripts/check-preview.mjs build/preview04`. Il controllo copia la distribuzione in una cartella temporanea, compila ogni esempio incluso ed esegue due prove. Le verifiche richiedono Node.js, l'eseguibile nativo funziona autonomamente.

Con `CELL_NETWORK_FITNESS=1`, `cell04 run` valuta la rete prima dell'avvio. [network-fitness.inc](network-fitness.inc) esegue le copie con lo scheduler ordinario, intercetta le uscite e confronta i flussi prima di scegliere un collegamento diretto o una sincronizzazione congiunta. [Sintassi, condizioni e prova con fitness-rete.cell](../docs!syntax.md#fitness-della-rete-completa).

## Dream, RNA e ora civile

La Machine C apprende dai calcoli numerici con `ADD DREAM` e osserva le sequenze numeriche annidate. Il riuso predefinito è esatto. La Fitness locale combina trasformazioni dei registri e dei cicli. Per i [Kernel concorrenti](../docs!syntax.md#fitness-con-kernel-concorrenti-dispositivi-e-legami-dinamici) verifica i calcoli privati mantenendo ogni effetto e ogni modifica dei legami nella stessa posizione. Prova le varianti in isolamento e confronta costo CPU, memoria codificata e pressione stimata sulle FIFO prima di modificare il clone. Vedi [sintassi, tolleranza e prove con fattoriale](../docs!syntax.md#tolleranza-della-cell-machine).

Dalla radice del progetto, con `cell04` nel PATH, si possono provare i quattro programmi con questi comandi.

```sh
cell04 compile examples/contatore.cell count.cellg .
cell04 run count.cellg
cell04 compile examples/fattoriale.cell product.cellg .
cell04 events product.cellg --input 3 --input 4 --input 4 --input 0
cell04 compile examples/rna.cell message.cellg .
cell04 run message.cellg
cell04 compile examples/orologio.cell clock.cellg .
cell04 run clock.cellg clock.state 200
cell04 resume clock.state next.state 200
```

Le prime tre prove restituiscono rispettivamente `0`, `6 24 24 1` su righe separate e `42`. L'orologio è ciclico. Il messaggio `Round limit reached` indica la fine dei turni richiesti. Il collaudo di CIVIL verifica anche i due cambi d'ora italiani del 2026.

## Cosa eseguire oggi

- Dichiarazioni di cellule, Dream iniziali scalari e strutturati, più Kernel nella stessa cellula, costanti numeriche dichiarate prima dell'uso, riferimenti condivisi, trame singole, sequenze `1..n`, sotto-ordinatori annidati, ingressi distinti o serializzati e ritorno locale `.`.
- Trasporto locale di cellule e trame con `OUTPUT = CELL`, `()=>`, `[]=>`, `=>+[]` e `=>+() =>+[]`. La visita segue fino a 32 livelli di appartenenza e 4096 membri distinti, entro i limiti CELL/1.
- Innesti per nome e da stimoli, posti paralleli `+`, sequenze `+..k` e `+..k-d`, distacco relativo o per nome e ripristino delle FIFO dal checkpoint. Il profilo limita la profondità dei gruppi a 20 e il numero di archi a 4096.
- Risoluzione nel programma, nei file locali, in `system.cell`, nei device e nelle librerie. Un nome assente crea un membro senza Kernel o una trama con un solo membro. Un file presente ma invalido o privo della definizione richiesta genera una diagnostica. Vedi [primo utilizzo](../docs!syntax.md#primo-utilizzo-di-un-nome) e [suite di conformità](../scripts/check-conformance.mjs).
- Calcolo multiprecisione, domini interi a larghezza fissa, BOOL, CHAR, DURATION, decimali, frazioni esatte, FLOAT e DOUBLE, immaginari e complessi. Prova [numeri](examples/numeri.cell) e [precisione](examples/precisione.cell). Consulta le [regole numeriche](../docs!syntax.md) per gli operatori e i limiti.
- `INPUT OUTPUT SIGNAL AVAILABLE`, `DREAM`, `EXISTS CLEAR DELETE SIZE SWAP MERGE`, `ANOMALY`, `CLEAR ANOMALY`, `KERNELID CELLID PARENTID`, trasferimento di codice `KERNEL[i]` e clonazione locale. `SIZE` misura qui la rappresentazione CELL/1 senza intestazione.
- `IF`, `?`, `SLEEP`, `WAIT`, `DELAY` e `AGE` in uno scheduler cooperativo a turni logici. I turni non misurano il tempo fisico. `CLONE` distribuisce gli arrivi successivi fra le repliche dei collegamenti diretti. Evita clonazioni ricorsive non controllate.
- `VIDEO-TEXT` usa il codice della libreria, il font incorporato e l'uscita testuale della CLI. `SOUND` inoltra il valore al callback. La CLI non pilota una scheda audio.
- L'interprete sa leggere una primitiva futura dal binario, segnalare l'anomalia e proseguire. Il compilatore accetta la sintassi che conosce. Non assegna un codice arbitrario a una parola sconosciuta.

Restano da portare il resto del linguaggio 0.3, lo scheduler multicore, i driver, l'estensione della previsione a dati non numerici, la generazione di codice CPU tramite Fitness, le repliche autonome tra motori diversi, la persistenza distribuita e il collegamento a Studio. Non usare dati o programmi non fidati.

## Conformità tra le Machine

Dalla radice del repository, con Node.js 22 o 24 e la CLI C compilata, esegui:

```sh
node scripts/check-conformance.mjs build/native/cell04
node scripts/check-examples.mjs build/native/cell04
```

Per verificare un aggiornamento, usa due CLI fidate sullo stesso computer. Da questa revisione, `node scripts/check-upgrade.mjs PERCORSO_BETA_4 PERCORSO_CANDIDATA` ricompila gli esempi con entrambe e confronta i byte dei Genome. Riprende anche tre programmi dopo 1, 4 e 8 turni della Beta.4, verificando la sequenza finale e la conservazione del file di partenza. La prova lavora su copie temporanee. Per aggiornare un'applicazione propria, conserva il sorgente e gli snapshot precedenti e prova la migrazione su copie.

Su Windows indica il percorso di `cell04.exe`. La prima prova compila i sorgenti di `examples/` e `native/examples/` e verifica scenari mirati, compresi i casi che entrambi i compilatori devono rifiutare. Il confronto di esecuzione legge il checkpoint C e la fotografia delle FIFO Node.js. Controlla gli estremi dei collegamenti, gli stati dei Kernel, il Dream, i valori in coda, SIGNAL, l'ultimo OUTPUT e le cause delle anomalie aritmetiche. Per le cache, una voce assente si legge come NULL. Nelle FIFO un NULL accodato conta come elemento. La seconda prova verifica anche gli output degli esempi dotati di risultati attesi.

Per aggiungere scenari locali passa uno o più file JSON dopo il nome della CLI. Ciascun file contiene una lista come questa:

```json
[
  {
    "name": "consegna senza consumo",
    "source": "[A]({Kernel: INPUT; OUTPUT = 42; SLEEP;})\n= [A] = [B]",
    "state": ["A", "cell0"]
  }
]
```

Usa solo sorgenti fidati. `state` elenca i nomi Node.js nell'ordine degli ID locali C da 1. Per verificare la compilazione puoi invece indicare `cells` e `tissues` oppure `reject: true`. La proprietà `files` associa nomi di moduli locali al testo dei file. Il confronto non richiede gli stessi indirizzi fisici o tempi CPU. Non dimostra l'equivalenza per ogni possibile pianificazione concorrente.

## Mappa del codice

| File | Responsabilità |
| --- | --- |
| [cell.h](cell.h) | Registri, costanti, contratto di proprietà e API |
| [value.c](value.c) | Dictionary, anomalie, confronto, versioni dei domini |
| [codec.c](codec.c) | Lettura e scrittura del formato universale |
| [compiler.c](compiler.c) | Lettura del sorgente e risoluzione delle dipendenze |
| [transport.c](transport.c) | Esportazione e ricostruzione delle reti, identità condivise e Dream |
| [order.c](order.c) | Piani dei sotto-ordinatori e permutazioni degli innesti |
| [numeric.c](numeric.c) | Cast, aritmetica, confronti e rappresentazione numerica |
| [evolution.inc](evolution.inc) e [fitness_cpu.c](fitness_cpu.c) | Generazione e confronto delle varianti, misura CPU del processo |
| [machine.c](machine.c) | Caricamento, rete, scheduler, RNA, osservazione delle esperienze |
| [bridge.c](bridge.c) | Connessione TCP locale, progressivi e conferme CEL/3 |
| [main.c](main.c) | Interfaccia a riga di comando |
| [tests.c](tests.c) | Prove di conformità e ripristino |
| [compare.cmake](compare.cmake) | Confronto con i risultati di riferimento dei programmi 0.3 |
