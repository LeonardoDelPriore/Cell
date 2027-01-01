# Programmare in Cell 0.4.0-beta.3

[Manuale delle primitive](kernel.md) · [Sintassi ufficiale](../docs!syntax.md) · [Note di versione](../CHANGELOG.md)

## 1. Verifica l’ambiente

Usa una copia dei sorgenti della versione `v0.4.0-beta.3`. Dalla radice del progetto, con Node.js 22 o 24, esegui questi comandi. Per il compilatore e la Machine bastano i moduli inclusi in Node.

```sh
node --version
node scripts/start.mjs
```

Apri [Cell Studio](http://127.0.0.1:4174/), seleziona `kernel-base.cell` e premi **Esegui**. Controlla in ordine i cinque valori `42, 0, 256, 3, 1`. La Machine locale risponde sulla porta 5182. Chiudendo la scheda lasci il programma attivo. Con **Ctrl+C** nel terminale del launcher arresti entrambi i servizi.

Per verificare il calcolo da terminale, apri un secondo terminale nella stessa cartella.

```sh
node src/cellc/cli.mjs run examples/fattoriale.cell --out build/factorial --input 3 --input 4 --input 4 --input 5
```

Cerca `6, 24, 24, 120`. Il [fattoriale](../examples/fattoriale.cell) conosce già il caso 3. Confronta in **Debug** il primo 4 con il secondo. Il primo richiede il calcolo, il secondo può riutilizzare la risposta verificata. Confronta il percorso seguito, perché i tempi dipendono dalla Machine.

### Esecuzione nativa senza Node.js

Estrai il [pacchetto](release-0.4.md) in una cartella scrivibile. Su Windows usa `.\cell04.exe` al posto di `./cell04`. Dalla radice del pacchetto esegui quanto segue.

```sh
./cell04 --version
./cell04 compile examples/fitness-live.cell rete.cellg .
./cell04 events rete.cellg --input 1 --input 2 --input 3
```

Controlla la versione `0.4.0-beta.3` e le uscite `11, 12, 13`. Il compilatore produce il Genome e la Machine lo esegue. Per confrontare due implementazioni usa lo stesso sorgente e gli stessi ingressi. Per le repliche leggi il [protocollo del Bridge](bridge-0.4.md) e il [recupero dopo un commit interrotto](../docs!syntax.md#recupero-del-commit-distribuito).

## 2. Progetta una rete prima di scrivere il Kernel

Decidi chi produce i dati, chi li consuma e quanto a lungo devono esistere. In questo esempio vogliamo ricevere due numeri distinti, sommarli progressivamente e vedere ogni totale sul video. Incolla il programma in Studio e avvialo su una nuova esecuzione.

```cell
[Sorgente]({Kernel: OUTPUT = 17; OUTPUT = 25; SLEEP;})
[Totale]({Kernel:
  ADD DREAM[1], INPUT;
  OUTPUT = DREAM[1];
  SLEEP;
})
[Percorso](1..n) = (Sorgente),(Totale)
= [Percorso] = [VIDEO-TEXT]
```

| Passaggio | Osservazione |
| --- | --- |
| Avvio | La sorgente produce due stimoli distinti, poi si sospende. |
| Primo consumo | `INPUT` estrae 17. L’accumulatore inizialmente vuoto produce 17. |
| Secondo consumo | La FIFO consegna 25. Il Dream della stessa cellula conserva 17 e il nuovo totale è 42. |
| Uscita | `VIDEO-TEXT` riceve prima 17 e poi 42. Le scritture successive nel Dream lasciano intatta la copia già inviata. |

**Esercizio.** Aggiungi `OUTPUT = 8;` prima dello `SLEEP` della sorgente. Prevedi il terzo risultato prima di eseguire il programma. Se ottieni 50, sposta la somma su `DREAM[totale]` aggiornando anche la lettura. Il comportamento deve restare identico.

### Come leggere la topologia

- `[Percorso]` identifica una trama, `(Totale)` una cellula. Rispetta maiuscole e minuscole. Per una specializzazione verifica le definizioni locali, il file del simbolo e la [libreria di sistema](../library/system.cell). Un’etichetta nuova può ricevere un indice anche in presenza di un refuso.
- `=` tra elementi indica il passaggio. Gli ordinatori definiscono i collegamenti. L’avvio implicito riguarda le radici indipendenti. `=` iniziale esplicita lo stimolo nullo.
- `1..n` segue la sequenza fino all’ultimo elemento. In `1..(2..3,4..5),6` il sesto riceve dai due rami su ingressi indipendenti. Con `..6` gli arrivi verso il sesto sono serializzati. Non presumere quale ramo arrivi prima.
- In `[A] = [B] = .` il ritorno riguarda il primo elemento della catena, `[A]`. Dentro una sottosequenza come `2..3.` riguarda il 2. Prevedi quando interrompere un programma con feedback.
- `[HELLO] = ('Hello')` dà un nome a un tessuto di simboli. Due letterali anonimi uguali creano due tessuti. Apri [Hello](../examples/hello-cell.cell) e prova un carattere seguito da Backspace.

### Cambiare una trama in esecuzione

`=>+` aggrega elementi già costruiti. `=>+()` trasforma un dato in cellula, `=>+[]` in trama. Il `NULL` in questa conversione viene consumato e ignorato. `()=>` e `[]=>` riportano strutture a stimoli. Scegli `[]=>` per includere anche i Dream delle trame annidate.

Nel segmento dinamico `+..k`, `k` indica l’ultimo elemento aggiunto della sequenza, `n` l’ultimo della trama. Con `k-1` l’inserimento in coda lascia un elemento dopo la posizione scelta. Se lo stesso innesto compare in più rami prevale l’offset maggiore. `=>-()` segue l’offset, `=->()` rimuove dalla testa. La rimozione di un legame conserva le code durante il ricablaggio. Distinguila dalla creazione di nuovi connettori dopo un trasferimento.

## 3. Coordina più Kernel

Per sommare due risultati che diventano disponibili in momenti diversi, assegna a ciascun produttore una chiave distinta e lascia a un solo Kernel la decisione di emettere il totale.

```cell
[Somma](
  {Kernel: DELAY 10; DREAM[sinistra] = 17; SLEEP;}
  {Kernel: DELAY 20; DREAM[destra] = 25; SLEEP;}
  {Kernel:
    WAIT DREAM[sinistra] != NULL AND DREAM[destra] != NULL;
    ADD DREAM[totale], DREAM[sinistra], DREAM[destra];
    OUTPUT = DREAM[totale];
    SLEEP;
  }
)
[Percorso](1..n) = (Somma)
= [Percorso] = [VIDEO-TEXT]
```

L’uscita attesa è una sola, 42. Inverti i ritardi per verificare l’indipendenza dall’ordine. Il [sorgente](../examples/wait-dream.cell) usa valori numerici. Se `NULL` è un dato valido usa una chiave separata per segnalare la disponibilità. Per elaborare più coppie associa i due valori allo stesso identificativo e ritira le chiavi dopo il consumo.

`WAIT` conserva il punto di esecuzione. La condizione non riserva una voce FIFO. Tra il controllo e la lettura un altro Kernel potrebbe consumarla. `SIGNAL` conserva l’ultima lettura del canale e può cambiare per opera di un altro Kernel. Per condividere una lettura, consumala una volta e depositala nel Dream. Le singole scritture sono protette, una serie di istruzioni può intercalarsi con altre.

## 4. Diagnostica con Studio

Usa **Esegui** per il comportamento normale e **Debug** per seguire gli stimoli. **Pausa**, **Indietro** e **Avanti** servono a ispezionare la traccia. Tornare indietro nella traccia lascia invariati i dati già inviati. Controlla la Machine selezionata prima di usare **Termina**.

| Sintomo | Primo controllo |
| --- | --- |
| Più risultati del previsto | Cerca un ritorno `.` o un Kernel ciclico senza `SLEEP`. Verifica le radici indipendenti. |
| Nessuna uscita | Segui i legami fino al primo canale con FIFO in crescita. Controlla nome, indice e dominio. |
| Seconda lettura vuota | Cerca chi ha consumato `INPUT`. Verifica `AVAILABLE` prima di distinguere una coda vuota da un dato nullo. |
| Valore inatteso | Confronta `DOMAIN` e `ANOMALY` prima di convertire il dato o cancellare le anomalie. |
| Totali parziali dopo un clone | Ogni copia evolve con un Dream indipendente. Decidi dove riunire i risultati o se eseguire `NOT CLONE;`. |

## 5. Contratto di lavoro per programmatori e AI

1. Indica versione, runtime di destinazione (CLI C17 o Node.js), file di partenza e librerie. Controlla nella [sintassi](../docs!syntax.md) ogni forma nuova. Se un costrutto è solo una proposta segnalalo separatamente.
2. Descrivi ingressi, domini, ordine garantito, casi nulli, uscite attese e criterio di arresto. Definisci chi consuma ciascuna FIFO e chi scrive ciascun ramo del Dream.
3. Scrivi un sorgente completo. Mantieni i collegamenti nella trama. Per inoltrare uno stimolo usa `OUTPUT = INPUT;`. Per bloccarlo evita la scrittura. `OUTPUT = NULL;` invia una voce.
4. Prova il caso normale, uno limite e uno con ordine di arrivo diverso. Registra ambiente, comando, output osservato e verifiche rimaste manuali. Per un programma continuo specifica una finestra di osservazione.
5. Esegui solo sorgenti e codice RNA fidati. Usa i servizi locali per le prove. Leggi le [indicazioni di sicurezza](../SECURITY.md) prima di collegare altre Machine.

### Richiesta riutilizzabile per un assistente AI

> Scrivi un programma Cell 0.4.0-beta.3 partendo dall’accumulatore della guida. Produci 17, 25 e 8 come tre stimoli. Mostra su VIDEO-TEXT i totali 17, 42 e 50, poi lascia i Kernel in SLEEP. Specifica i consumatori FIFO, il ramo del Dream e i domini. Usa solo forme documentate in docs!syntax.md. Fornisci il file completo, eseguilo se hai accesso alla Machine e separa risultati osservati da quelli attesi. Ripeti con il secondo valore uguale a zero.

Per contribuire, leggi [CONTRIBUTING](../CONTRIBUTING.md). Il comando `node --test tests/documentation.test.mjs` esegue i programmi di questa guida e del manuale. Per il collaudo completo usa `node --test --test-concurrency=2`.
