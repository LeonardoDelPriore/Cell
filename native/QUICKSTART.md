# Cell 0.4.0-rc.1 · Native CLI

[Cell on GitHub](https://github.com/LeonardoDelPriore/Cell) · [CELL 1.0](LICENSE)

Extract the complete archive and open a terminal in its directory. Run only trusted programs. This beta includes a C17 compiler and a native Machine for a subset of Cell. Use the source package with Node.js 22 or 24 for Studio, interactive debugging and the mTLS gateway.

Estrai l’archivio e apri il terminale nella sua cartella. Esegui solo programmi fidati. Il compilatore C17 e la Machine nativa funzionano senza Node.js. Per Studio, debug interattivo e gateway mTLS usa i sorgenti della stessa beta con Node.js 22 o 24.

## First program / Primo programma

Open a terminal in the extracted folder. On Windows use `.\cell04.exe` in place of `./cell04`. Try these commands before starting any services.

Apri il terminale nella cartella estratta. Su Windows usa `.\cell04.exe` al posto di `./cell04`. Per questa prova basta la CLI.

```sh
./cell04 --version
./cell04 compile examples/hello-cell.cell hello.cellg
./cell04 events hello.cellg --keyboard xy
```

```text
Hello
Hellox
Helloxy
```

The archive includes 96 programs. Copy an example into your own folder and invoke the installed CLI from there. Keep `devices/` and `library/` beside the executable. Local modules go beside your source. Use `--help` for the command list.

L'archivio contiene 96 programmi. Copia un esempio nella tua cartella e richiama la CLI da lì. Lascia `devices/` e `library/` accanto all'eseguibile. I moduli locali vanno accanto al sorgente. Per i comandi usa `--help`.

## Distributed Fitness / Fitness distribuita

Run `./cell04 worker 7042 M2` in a separate terminal. In the main terminal set `CELL_NETWORK_FITNESS=1`, compile `examples/fitness-distribuita.cell` to `rete.cellg` and run `./cell04 distributed rete.cellg M1 M2 7042 --input 0 --input 1 --input 2 --input 3 --input 4`. The expected values are 10 through 14. La prova usa due processi locali. Before startup, set `CELL_FITNESS_STORE` on the worker to an existing private directory and `CELL_FITNESS_JOURNAL` on the coordinator to a unique file path in a private directory. After an interrupted commit restart the worker and repeat the same coordinator command. Keep the same binary, Genome, inputs and paths. Recovery ends when the commit record is cleared.

Per riprendere un commit interrotto, prima dell'avvio assegnare al worker una directory privata esistente con `CELL_FITNESS_STORE` e al coordinatore un percorso di file esclusivo con `CELL_FITNESS_JOURNAL`. Riavviare prima il worker, poi ripetere lo stesso comando con identici Genome, percorsi e ingressi. Il registro riguarda solo il commit e viene rimosso quando la decisione è applicata.

## Compatibility / Compatibilità

Check that `./cell04 --version` reports `0.4.0-rc.1`. Recompile development Genomes from their .cell sources. Keep your previous snapshots and test migration on copies.

Verifica la versione con `./cell04 --version`. Ricompila i Genome di sviluppo dai sorgenti .cell. Conserva gli snapshot precedenti e prova la migrazione su copie.

## JSON

Run the following commands in the extracted directory, using the local executable. Choose a new output file on each run. I convertitori JSON sono scritti in Cell. La destinazione deve essere un file nuovo.

```sh
./cell04 compile examples/json-storage.cell json-storage.cellg .
./cell04 storage json-storage.cellg examples/json-storage.json result.json
```

## Windows x64 · PowerShell

```powershell
.\cell04.exe --version
.\cell04.exe compile examples/condivisa.cell rete.cellg
.\cell04.exe run rete.cellg
```

## Linux x64 / ARM64

```sh
./cell04 --version
./cell04 compile examples/condivisa.cell rete.cellg
./cell04 run rete.cellg
```

**Expected output / Risultato atteso** — 42.

Keep the devices and library folders alongside the compiler. To run an already compiled program, only the CLI and the .cellg file are needed.

Per compilare mantieni le cartelle devices e library accanto all'eseguibile. Per eseguire un programma già compilato bastano la CLI e il file .cellg.

## Bridge CEL/3

Avvia una Machine locale con il programma di somma. Apri un secondo terminale nella stessa cartella per il mittente. Su Windows usa `.\cell04.exe` al posto di `./cell04`. Il listener locale accetta programmi e processi fidati. Il risultato atteso al primo invio è 10, 22, 42.

```sh
./cell04 compile examples/bridge-somma.cell somma.cellg
./cell04 serve somma.cellg 5193 C1
```

```sh
./cell04 compile examples/bridge-sorgente.cell sorgente.cellg
./cell04 forward sorgente.cellg 5193 1 1 2
```

## Device da terminale

```sh
./cell04 compile examples/device-eventi.cell eventi.cellg
./cell04 events eventi.cellg --keyboard AAB --mouse 10,20
./cell04 compile examples/device-audio.cell audio.cellg
./cell04 events audio.cellg --input 440
```

Le uscite AUDIO e PRINTER sono anteprime testuali. I file Cell degli adattatori sono nella cartella devices.

## Sincronizzazione e posizioni ripetute

```sh
./cell04 compile examples/posizioni.cell posizioni.cellg
./cell04 trace posizioni.cellg 100
./cell04 compile examples/brilla.cell brilla.cellg
./cell04 trace brilla.cellg 400
```

Le due reti ricircolano con `= .`. Il comando `trace` limita il numero di turni e mostra tempo virtuale, interfaccia, ID locale e valore. L'uscita è testuale.
