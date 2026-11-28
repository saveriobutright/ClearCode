# Codice in chiaro

Strumento locale per studiare progetti JavaScript, TypeScript e Svelte. All'avvio si apre una demo sulle prenotazioni. Usa **Apri cartella** per analizzare i tuoi sorgenti oppure **Importa GitHub** per leggere una repo pubblica dal suo link.

## Avvio

Richiede Node.js 22 o successivo.

```powershell
npm.cmd install
npm.cmd start
```

Apri http://127.0.0.1:4173. Il server ascolta sull'interfaccia locale. Dopo l'installazione delle dipendenze, l'app funziona senza connessione.

## Cosa puoi provare

- Ruota e ingrandisci il grafo 3D. Le frecce piene indicano chiamate, quelle tratteggiate indicano import o riferimenti di tipo.
- In **Generale** parti dai concetti e dalle aree dedotte dal sorgente. In **Specifica** vedi subito i nomi dei file. Apri poi una funzione per leggere note collegate alle righe.
- Nei file di test, i nodi usano il titolo scritto nel caso di prova. Se un test chiama una funzione indicizzata, puoi navigare in entrambe le direzioni.
- Il banco di prova interpreta localmente un sottoinsieme di istruzioni. Se riconosce un confronto con argomenti e risultato espliciti nei test esistenti, lo propone come caso di partenza. Puoi modificare i valori e il corpo della funzione e leggere i rami seguiti.
- Usa **Operazione** per isolare un flusso. L’azzurro indica la richiesta e l’arancione la risposta. Il selettore è sincronizzato con **Apri guida**.
- Usa **Esporta PDF** nella guida per scaricare il documento della vista selezionata. Il menu resta interattivo nella guida web.
- Apri **Comandi** con **Ctrl+K** o **⌘K**. Usa **Alt+G** per GitHub, **Alt+O** per una cartella e **Alt+←** per risalire nel grafo. Se il grafo ha il focus, le frecce ruotano e i tasti **+**, **−**, **0** controllano lo zoom.
- Selezionando un nodo, i suoi elementi si aprono nel pannello laterale. Usa **Esplora sottografo** per cambiare la vista del grafo.

## Limiti

L'analisi statica usa il compilatore TypeScript e indicizza gli script dei componenti Svelte. I flussi HTTP riconoscono rotte Express in forma diretta e richieste Axios o fetch con percorsi ricostruibili dal sorgente. Il collegamento tra frontend e backend si basa su metodo e percorso. Quando non vengono trovate rotte, il programma prova a individuare operazioni dalle funzioni di ingresso. I nomi e le note sono dedotti con regole locali. Rust, le chiamate dinamiche, gli alias di compilazione personalizzati e le dipendenze esterne possono restare fuori dal grafo. Il prototipo usa fino a 250 sorgenti, 300 kB per file e 5 MB complessivi.

Il banco di prova non avvia il progetto o la suite di test. Supporta alcune funzioni isolate e un insieme controllato di operazioni, con limiti di memoria e passaggi a livello di interpretazione. I file locali sono letti nel browser e non vengono inviati a servizi esterni. L'import da link scarica i sorgenti da GitHub e li analizza sul dispositivo. Per le repo private usa una copia locale e **Apri cartella**.

## Repo di esempio

[Book Store Project](https://github.com/JosephDoUrden/Book-Store-Project) è un progetto pubblico con React, Express e MongoDB. Nella lista delle operazioni scegli **Crea · /books** o **Elimina · /books/:id** per confrontare i flussi.

