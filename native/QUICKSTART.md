# Cell 0.4.0-dev · Native CLI

[Cell on GitHub](https://github.com/LeonardoDelPriore/Cell) · [CELL 1.0](LICENSE)

Extract the complete archive. Open a terminal in the folder containing the executable. Use only trusted programs and binaries. This preview includes a subset of Cell and a text output device. Node.js is unnecessary. Use [0.3.0](https://github.com/LeonardoDelPriore/Cell/releases/tag/v0.3.0) for Studio and interactive examples.

Estrai tutto l'archivio e apri il terminale nella cartella dell'eseguibile. Usa solo sorgenti e binari fidati. Questa anteprima comprende un sottoinsieme del linguaggio e l'uscita testuale. Funziona senza Node.js. Per Studio e gli esempi interattivi usa la 0.3.0.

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

## Linux x64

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
