# Device di Cell 0.4

[Cell 0.4.0-beta.3](release-0.4.md) · [Sintassi](../docs!syntax.md)

Una cellula specializzata contiene il Kernel che tratta gli stimoli e dichiara il nome dell'interfaccia locale nell'area `Device:`. Il programma che ospita la Cell Machine associa quel nome a un driver. La dichiarazione è provvisoria e resta fuori dalle primitive del Kernel.

## Provare gli esempi

Dalla radice del progetto usare la [CLI C](../native/README.md). Il comando `events` avvia una Machine, la porta a riposo e consegna gli eventi in ordine. Ogni esecuzione del comando parte da una nuova immagine.

```sh
cell04 compile native/examples/device-eventi.cell eventi.cellg .
cell04 events eventi.cellg --keyboard AAB --mouse 10,20
cell04 compile native/examples/device-audio.cell audio.cellg .
cell04 events audio.cellg --input 440 --input 220
cell04 compile native/examples/device-led.cell led.cellg .
cell04 events led.cellg --input 0 --input 20
```

| Programma | Risultato atteso nel terminale C |
| --- | --- |
| [Eventi](../native/examples/device-eventi.cell) | A, A e B su righe distinte, poi `PRINTER 10,20` |
| [Audio](../native/examples/device-audio.cell) | `AUDIO 440`, `PRINTER 440`, poi le due righe per 220 |
| [Spia](../native/examples/device-led.cell) | `LED 0` e `LED 20` |

La CLI C fornisce driver di prova testuali. Non apre la scheda audio, lo spooler della stampante o i GPIO. Tastiera e mouse ricevono gli eventi passati alla CLI. Per i programmi interattivi in esecuzione continua è il processo ospite a regolare il budget dello scheduler e a raccogliere gli eventi.

Anche [dispositivi.cell](../examples/dispositivi.cell) funziona nei due motori. La tastiera alimenta in parallelo Video e Printer, il mouse alimenta Video. I rami indipendenti possono completarsi in ordine diverso. La prova confronta la sequenza di ogni singola uscita.

```sh
cell04 compile examples/dispositivi.cell multi.cellg .
cell04 events multi.cellg --keyboard AB --mouse 10,20
```

## Verificare Brilla

[Brilla](../examples/brilla.cell) collega la melodia ad Audio e l'accompagnamento alla copia Audio2. Il Kernel di ciascun posto dell'accompagnamento si sincronizza con le emissioni della prima voce mediante [OUTPUT(nome)](../docs!syntax.md#sincronizzazione-tramite-outputnome). Entrambe le catene terminano con `= .`, quindi per un collaudo riproducibile usare un numero finito di turni.

```sh
cell04 compile examples/brilla.cell brilla.cellg .
cell04 trace brilla.cellg 400
node scripts/check-sync.mjs build/native/cell04
```

Sostituire il percorso dell'eseguibile se necessario. La traccia riporta, in colonne separate da tabulazioni, il tempo virtuale della Machine, il device, l'ID locale della voce e lo stimolo. Il limite è espresso in turni dello scheduler. Il tempo virtuale può avanzare fino alla scadenza del prossimo DELAY. La CLI resta testuale.

Il [collaudo](../scripts/check-sync.mjs) confronta in ordine i primi due giri dei motori. Per ciascun giro conta 23 eventi di melodia e 6 di accompagnamento, pause comprese. L'accompagnamento risponde agli eventi 1, 9, 13, 17, 21 e 23 della melodia. La prova nativa verifica anche la ripresa da snapshot. Due programmi senza musica controllano l'ascolto condiviso in una sequenza e l'ascolto indipendente in due trame.

La stessa regola vale per un destinatario ordinario. La prova [posizioni.cell](../native/examples/posizioni.cell) collega una sequenza con due posizioni della stessa cellula a una cellula che inoltra i valori. Il test verifica due giri e il ritardo fra le prime due emissioni. Il profilo C di questa prova copre l'ordinatore lineare statico con un'unica cellula per posto. Gli innesti durante il ciclo e l'ascolto nominativo fra Machine diverse restano fuori dalla prova.

## Cellule della libreria

| Interfaccia | Kernel e convenzione |
| --- | --- |
| [KEYBOARD](../devices/Keyboard.cell) | `OUTPUT = INPUT; SLEEP;` emette un simbolo per pressione. Una ripetizione genera un nuovo stimolo. La CLI C legge UTF-8 e usa CHAR. |
| [MOUSE](../devices/Mouse.cell) | Lo stesso Kernel inoltra un evento intero. La CLI passa un testo, ad esempio `10,20`. |
| [STORAGE_READ](../devices/StorageRead.cell) | Riceve dal driver un file di testo UTF-8 come singolo stimolo STREAM. |
| [STORAGE_WRITE](../devices/StorageWrite.cell) | Consegna al driver uno STREAM completo da salvare in un file nuovo. |
| [NATURAL](../devices/Natural.cell) | Inoltra un intero. Entrambe le CLI limitano gli esempi a 0…1000. |
| [VIDEO](../devices/Video.cell) | `INPUT; SLEEP;` consegna al driver il valore estratto. [RasterizeText](../library/RasterizeText.cell) costruisce i glifi in Cell. |
| [PRINTER](../devices/Printer.cell) | `INPUT; SLEEP;` consegna uno stimolo al driver per ogni lettura. |
| [AUDIO](../devices/Audio.cell) | `SOUND INPUT = OUTPUT; SLEEP;` invia la frequenza o `OFF` al driver e pubblica il valore sulla FIFO di uscita. |

Nei device di uscita la forma autonoma `INPUT;` è il punto di consegna al driver. Una lettura usata come operando, ad esempio `DREAM[1] = INPUT;`, resta una normale lettura. La lettura di SIGNAL non ripete l'operazione. Le cellule di ingresso si attivano quando il driver deposita un evento. SLEEP conserva l'ultimo OUTPUT e l'arrivo successivo risveglia il Kernel.

## Memoria permanente

Il comando `storage` associa i due percorsi alla singola esecuzione. Il Genome trasporta i nomi delle interfacce. Dopo un trasferimento il destinatario deve associare le proprie risorse locali. Un nome di file contenuto in un messaggio è un dato e non concede accesso al disco.

La [libreria JSON](../docs!syntax.md#json-e-memoria-permanente) è un esempio di utilizzo del device. Un altro formato testuale può usare gli stessi due endpoint. Il [collaudo](../scripts/check-storage.mjs) modifica un valore nel Dream fra lettura e scrittura.

## Aggiungere un driver in C17

Per un'uscita aggiuntiva basta assegnare un nome all'interfaccia e scrivere una cellula. Il nome accetta da 1 a 63 caratteri ASCII, inizia con una lettera maiuscola e può contenere lettere maiuscole, cifre e underscore. Il nome della cellula e quello dell'interfaccia sono indipendenti.

```cell
[Spia]({Device: LED;}{Kernel: INPUT; SLEEP;})
[Natural] = [Spia]
```

Il [driver di esempio](../native/examples/driver-led.c) usa [cell.h](../native/cell.h) e si collega a `cell_genome`. CMake lo compila come `driver_led` con BUILD_TESTING attivo. Eseguirlo dalla radice del progetto. Il test immette tre eventi prima di riattivare lo scheduler. Per usare una scheda reale, fornire la scrittura specifica della scheda in `write_led`.

```c
CellDriver driver = {"LED", write_led, &led};
int result = run_devices(image, 100, (Hooks){0}, &driver, 1);
```

- La callback `write_led(const V *cell, const V *port, const V *value, void *context)` riceve riferimenti in prestito durante la chiamata. Usare `copy` e `drop` se il lavoro continua dopo il ritorno. L'ID locale della cellula distingue le istanze, comprese le voci Audio clonate.
- `device_push(image, name, port, value)` deposita una copia nella FIFO di ogni istanza con quel nome di interfaccia e restituisce il numero di destinatari. Per una sola cellula usare `send_input`. Chiamare queste funzioni sul thread della Machine tra due esecuzioni dello scheduler.
- `run_devices` accetta una tabella locale di callback di uscita. Respinge nomi duplicati o non validi e callback mancanti. Per un nome senza driver usa l'osservatore di uscita di Hooks, se presente. Restituisce gli stessi codici di `run` per riposo (0), budget esaurito (1), attesa (2) o errore (-1).
- In Node.js `runProgram` riceve `events` e una callback `output(cell, line, value)`. Anche `serveProgram` accetta `output`. L'host può scegliere il destinatario usando `cell.device`. Il [confronto automatico](../scripts/check-devices.mjs) mostra come provare gli stessi tre sorgenti su entrambi i motori.

## Genome e Bridge

Il [programma di trasporto](../native/examples/bridge-device.cell) esporta la cellula Spia con la dichiarazione LED. Il pacchetto contiene il nome del driver e il Kernel. Callback, puntatori, handle e autorizzazioni restano nella Machine locale. Il server C accumula le scritture durante la prova della richiesta e le consegna dopo aver accettato stato e risposta. La ripetizione identica nella stessa sessione CEL/3 usa la risposta memorizzata. Questa protezione è volatile. Non garantisce una singola scrittura fisica dopo un arresto improvviso.

Associare dispositivi reali soltanto a programmi e mittenti fidati. Il nome di un device nel Genome non autentica il programma e non carica librerie native dal mittente.

```sh
node scripts/check-devices.mjs build/native/cell04
node scripts/check-bridge.mjs build/native/cell04
```
