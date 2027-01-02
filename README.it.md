<img src="assets/logo.svg" width="82" alt="Cell">

# Cell · Cellular Evolutionary Language

## Quale versione scegliere

| Versione | Per chi | Come iniziare |
| --- | --- | --- |
| 0.4.0-beta.4 · beta | CLI nativa Windows x64, Linux x64 e ARM64. Studio e Machine di riferimento nei sorgenti | [Pacchetti e compatibilità](docs/release-0.4.md) · [Guida C17](native/README.md) |
| [0.3.0 · pubblicata](https://github.com/LeonardoDelPriore/Cell/releases/tag/v0.3.0) | Studio, debug, device interattivi ed esempi in Node.js | [Scarica i sorgenti](https://github.com/LeonardoDelPriore/Cell/archive/refs/tags/v0.3.0.zip) ed esegui `node scripts/start.mjs` |

Scarica il pacchetto della tua piattaforma dalla [pagina delle release](https://github.com/LeonardoDelPriore/Cell/releases) e verifica il digest in `SHA256SUMS`. La CLI nativa funziona senza Node.js. Per Studio e il gateway mTLS usa i sorgenti della beta con Node.js 22 o 24.

**0.4.0-beta.4 · Versione preliminare** · [Note di versione](CHANGELOG.md) · [Manuale delle primitive del Kernel](docs/kernel.md) · [Guida per programmatori e AI](docs/guida.md)

[English](README.md) · **Italiano** · [Sintassi](docs!syntax.md) · [Esempi](examples/) · [Contribuire](CONTRIBUTING.md)

Cell è un linguaggio di programmazione sperimentale. Si scrivono piccole unità di calcolo dotate di memoria, le **cellule**, e si collegano in **trame** o **tessuti**. In **Cell Studio** puoi seguire uno stimolo mentre attraversa la rete.

Una domanda guida lo sviluppo di Cell. Quando una cellula ha già risolto un problema, come può riutilizzare ciò che ha imparato preservando il comportamento del programma?

## Leggi il primo programma

```text
[HELLO] = ('Hello')
[VIDEO-TEXT](1..n) = (RasterizeText) =
= [HELLO] = [VIDEO-TEXT]
```

1. `[HELLO]` contiene cinque posizioni e quattro cellule simbolo. Le due posizioni della `l` fanno riferimento alla stessa cellula.
2. `[VIDEO-TEXT]` usa la cellula [RasterizeText](library/RasterizeText.cell) per convertire il testo in pixel. L'ordinatore `1..n` collega i posti in sequenza.
3. Il primo `=` invia uno stimolo nullo a `[HELLO]`. Il testo raggiunge `[VIDEO-TEXT]`.

La [versione interattiva](examples/hello-cell.cell) aggiunge due filtri per la tastiera. Digitando aggiungi un simbolo. Con Backspace scolleghi l'ultimo posto.

## Prova la Machine nativa

Estrai tutto il pacchetto e apri un terminale nella sua cartella. In PowerShell sostituisci `./cell04` con `.\cell04.exe`. Il programma produce `42`.

```sh
./cell04 --version
./cell04 compile examples/condivisa.cell rete.cellg .
./cell04 run rete.cellg
```

## Prova Studio dai sorgenti

Clona il repository o scarica i sorgenti da GitHub. La versione sperimentale include il [set minimo del Kernel](docs!syntax.md#kernel-03). Per provare Studio e la Machine insieme esegui `node scripts/start.mjs` dalla radice e apri [Cell Studio](http://127.0.0.1:4174/). Seleziona `kernel-base.cell` e premi **Esegui**. I cinque valori attesi sono 42, 0, 256, 3 e 1. Ctrl+C arresta i due servizi.

Usa Node.js 22 o 24. Esegui i comandi dalla cartella principale del progetto. Compilatore, runtime, editor e test usano i moduli inclusi in Node.js.

### Da terminale

```sh
node src/cellc/cli.mjs run examples/fattoriale.cell --out build/factorial --input 3 --input 4 --input 4 --input 5
```

Cerca nell'uscita **6, 24, 24, 120**. Il [fattoriale](examples/fattoriale.cell) conosce già `3 = 6`. Al primo 4 il **Kernel** calcola 24. Al secondo 4 il **Dream** restituisce la risposta verificata. Per 5 serve un nuovo calcolo.

### In Cell Studio

Avvia la Cell Machine in un terminale.

```sh
node src/cellc/server.mjs 5182 M2 M3
```

Avvia Studio in un secondo terminale.

```sh
node src/editor/server.mjs 4174
```

Apri [Cell Studio](http://127.0.0.1:4174/). La Machine risponde su `127.0.0.1:5182`. I nomi facoltativi `M2` e `M3` attivano due ulteriori ambienti di esecuzione locali nello stesso processo.

| Esempio | Prova | Osserva |
| --- | --- | --- |
| [Hello](examples/hello-cell.cell) | Premi **Esegui** e digita in **Tastiera attiva**. | Il testo cambia quando aggiungi e scolleghi i simboli. |
| [Stimolo strutturato](examples/stimolo-strutturato.cell) | In **Debug** apri il **Dream** di `Lettore`. | Un solo messaggio contiene la nota e il volume. Sul video compare la frequenza 440. |
| [RNA](examples/rna.cell) | In **Debug** seleziona `Destinataria` e apri **Kernel**. | Il primo Kernel attende il riposo del secondo e lo sostituisce. Il nuovo codice emette 42. |
| [Fattoriale](examples/fattoriale.cell) | Inserisci `3, 4, 4, 5` in **Stimoli di ingresso**, premi **Debug** e seleziona `cellFattoriale`. | Confronta i passi del Kernel e i tempi dei due 4 nella scheda **Dream**. |
| [Bridge](examples/bridge.cell) | Con M2 disponibile, premi `+` una volta e digita alcuni caratteri. | Il video indica quale Machine ha elaborato ciascuno stimolo. |
| [Continuità](examples/continuita.cell) | Chiudi Studio, riaprilo e scegli **Aggiorna** e **Osserva**. | Il programma ha continuato a lavorare sulla Machine. |

**Pausa** ferma la riproduzione della traccia. **Scarica** salva una copia locale del sorgente. **Termina** arresta il programma. Per ricollegarti lascia attivo il processo della Machine. Usa programmi e nodi fidati in un ambiente locale di sviluppo.

## A che punto siamo

La Cell Machine esegue i programmi indipendentemente da Studio. Ogni Entanglement collega code FIFO distinte. La Fitness può richiedere un clone, che eredita una copia indipendente del Dream e parte con code vuote.

La tolleranza predefinita è zero. Il Dream numerico può riutilizzare una risposta esatta. Per un ingresso sconosciuto il Kernel calcola il risultato. Le trame numeriche sequenziali, anche annidate, apprendono separatamente. La Machine può [salvare e ripristinare lo stato](docs/recovery.md). La risposta autonoma di interi tessuti e la riscrittura evolutiva del Kernel restano obiettivi di ricerca.

## Approfondisci

- [Sintassi corrente](docs!syntax.md), [guida al runtime in inglese](docs/runtime.md), [esempi](examples/) e [test](tests/).
- [Compilatore e Cell Machine](src/cellc/), [Studio](src/editor/), [dispositivi](devices/) e [libreria](library/).
- [Cronologia](PROGRESS.md), [visione](docs!vision.md), [bozza tecnica](docs!technical-specification.md), [glossario storico](docs!glossary.md) e [roadmap](docs!roadmap.md).
- [Documenti originali](docs/Documentazione%20originale/), [trascrizioni](docs/Documentazione%20originale/trascrizioni/) e [sito del progetto](https://www.umainnovation.com/cell.html).

## Costruisci con Cell

Il primo traguardo è un linguaggio con un ambiente di esecuzione funzionante su cui altri sviluppatori possano costruire le proprie architetture. In questa fase il fondatore Leonardo Del Priore e Uma Innovation mantengono un'unica implementazione ufficiale. Chiediamo a chi sviluppa di usare questa base e di proporre qui le modifiche al linguaggio o alla Cell Machine.

Prova a realizzare una piccola architettura nei tuoi file `.cell`. Definisci gli ingressi, collega le trame e mostra cosa succede quando arrivano due stimoli ravvicinati. Puoi condividere il progetto, i risultati attesi e i limiti che incontri seguendo la [guida ai contributi](CONTRIBUTING.md).

## Partecipa

Per la ricerca e la didattica usa i [dati per la citazione](CITATION.cff) e indica il commit provato, così chi legge potrà riprodurre i risultati.

Esegui `node --test` dalla cartella principale. Prima di inviare una proposta leggi la [guida ai contributi](CONTRIBUTING.md), il [codice di condotta](CODE_OF_CONDUCT.md) e le [indicazioni di sicurezza](SECURITY.md).

Leonardo Del Priore è il fondatore di Cell. Uma Innovation sviluppa e finanzia il progetto. La [Licenza d'uso CELL 1.0](LICENSE) permette l'uso, l'esecuzione e lo studio del codice. Limita la redistribuzione e i fork. Fa fede il testo italiano. I [termini di GitHub per i repository pubblici](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#5-license-grant-to-other-users) consentono separatamente i fork all'interno della piattaforma. L'unica linea ufficiale di Cell resta quella pubblicata da Leonardo Del Priore o da Uma Innovation.

## Recupero delle Machine

Avviare una Machine persistente con `node src/cellc/cli.mjs serve examples/recovery/a.json`. La [guida al recupero](docs/recovery.md) descrive Monitor e nodi blockchain facoltativi.

## Monitor distribuiti

La [guida a Cell Monitor](docs/monitor.md) mostra come collegare Nord e Sud, configurare le deleghe da Cell Studio e ripristinare insieme le Machine di due computer. Gli [esempi](examples/fleet/) sono eseguibili anche in locale.
