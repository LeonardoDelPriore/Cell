# Directory pubblica di Cell Monitor

[Cell 0.4.0-beta.4](../CHANGELOG.md) · [Programming guide](../docs/guida.md) · Optional service documentation. Multi-host HTTPS validation is pending.

```sh
node public-monitor/relay.mjs 5399
```

Il processo usa solo Node.js e ascolta su 127.0.0.1. Per renderlo pubblico collocarlo dietro un reverse proxy HTTPS con limiti di frequenza e dimensione. Impostare `relay` nei file dei Monitor partecipanti, per esempio `"relay":"https://monitor.example.org"`. Per una prova locale usare `http://127.0.0.1:5399`. Scegliere `heartbeat` inferiore a 30000 ms.

Ogni Monitor invia un annuncio firmato con `POST /<impronta>`. L'impronta è SHA-256 del testo PEM della chiave pubblica. Il corpo JSON contiene `key`, `payload` e `signature`. La firma Ed25519 in base64 copre i byte UTF-8 del payload. Il payload contiene `type` uguale a `presence`, `time` in millisecondi Unix, `active` e `grants`. Ciascuna delega è l'impronta del destinatario concatenata con una barra e l'ID della Machine, poi sottoposta a SHA-256. I nomi prevedibili potrebbero essere indovinati. Considerare gli annunci pubblici.

La directory restituisce l'ultima busta firmata tramite GET sullo stesso percorso. Rifiuta firme invalide, date fuori finestra e annunci precedenti o uguali a quello conservato. Mantiene al massimo 4096 annunci in memoria per 60 secondi. I destinatari verificano di nuovo la firma con la chiave registrata localmente. Un'interruzione della directory può ritardare la ricezione di revoche e far scattare un recupero. La directory non possiede token amministrativi, chiavi private o immagini del patrimonio.

Il servizio è separato per consentire l'hosting pubblico. Resta soggetto alla [licenza CELL 1.0](../LICENSE). La disponibilità pubblica del servizio non costituisce una licenza open source.
