const testPath = /(?:^|\/)(?:tests?|__tests__|specs?)(?:\/|$)|\.(?:test|spec)\.[^.]+$/i;
export const isTestPath = path => testPath.test(path);

export function words(name) {
  const text = name.replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/[-_.]+/g, ' ').trim();
  return text ? text[0].toLocaleUpperCase('it') + text.slice(1) : name;
}

export function roleFor(path, folders) {
  const filename = path.split('/').at(-1);
  const areaFolders = folders.filter(part => !['src', 'backend', 'frontend', 'server', 'client'].includes(part));
  const firstArea = areaFolders[0] ?? '';
  if (isTestPath(path)) return ['tests', 'Test automatici', 'Contiene i casi di prova scritti nel progetto.', true];
  if (/^(?:config)\.[cm]?[jt]s$/i.test(filename) || /\.config\./i.test(filename) || folders.includes('scripts')) {
    return ['tools', 'Configurazione e strumenti', 'Configura o prepara il progetto per lo sviluppo.', true];
  }
  if (folders.includes('public')) return ['assets', 'Risorse eseguite dal browser', 'Contiene script distribuiti come risorse statiche.', true];
  if (/^(main|index)\.(?:[cm]?[jt]s|[jt]sx)$/i.test(filename) && !firstArea) {
    return ['start', 'Avvio', 'Contiene i punti di ingresso individuati nel progetto.', false];
  }
  if (/\.(svelte|[jt]sx)$/i.test(filename) || /^(ui|pages|views|components|interfaccia)$/i.test(firstArea)) {
    return ['interface', 'Interfaccia', 'Contiene i componenti e gli eventi dell’interfaccia.', false];
  }
  if (/^(db|database|dati|data|repositories|storage|models)$/i.test(firstArea)) {
    return ['data', 'Dati', 'Raggruppa il codice della cartella dedicata ai dati.', false];
  }
  if (/^(routes|api|handlers|controllers)$/i.test(firstArea)) return ['api', 'API e operazioni', 'Riceve richieste o instrada il lavoro al codice applicativo.', false];
  if (/^(lib|services|servizi|utils|logic|helpers|core)$/i.test(firstArea)) {
    return ['logic', 'Logica applicativa', 'Contiene funzioni e servizi che elaborano dati o richieste.', false];
  }
  const key = folders[0] ?? 'Radice';
  return ['folder:' + key, words(key), 'Raggruppa i file della stessa area del progetto.', false];
}

const terms = [
  [/^(?:pageExcerpt|pageText)$/i, 'Ricerca nel testo delle pagine', 'Cerca una frase nel testo della pagina e restituisce un estratto quando la trova.'],
  [/^(?:parseVoiceCommand|voiceCommand)$/i, 'Interpretazione dei comandi vocali', 'Interpreta una trascrizione e individua il comando da eseguire.'],
  [/^pdfPages$/i, 'Lettura delle pagine PDF', 'Raggruppa il codice che legge ed elabora le pagine dei PDF.'],
  [/^pageSearch$/i, 'Risultati nelle pagine', 'Raggruppa il componente dedicato alla ricerca per pagina.'],
  [/^booksRoute$/i, 'Operazioni sui libri', 'Riceve le richieste per consultare, aggiungere, modificare o eliminare libri.',
    'Parte del server che riceve le richieste', 'Collega le azioni dell’interfaccia alla gestione dei libri salvati.'],
  [/^bookModel$/i, 'Dati dei libri', 'Definisce quali informazioni vengono registrate per ciascun libro.',
    'Descrizione delle informazioni di un libro', 'Serve a salvare e leggere i libri mantenendo la stessa struttura.'],
  [/^counter$/i, 'Contatore', 'Raggruppa il componente che visualizza il conteggio.'],
  [/^documents$/i, 'Gestione dei documenti', 'Raggruppa il codice relativo ai documenti.'],
  [/^app$/i, 'Schermata principale', 'È il componente principale dell’interfaccia.'],
  [/^main$/i, 'Avvio dell’applicazione', 'Contiene il codice iniziale del frontend.'],
];

const interfaceTerms = [
  [/^(?:spinner|loader|loadingindicator|activityindicator)$/i, 'Indicatore di caricamento', 'Segnale visivo di attesa',
    'Mostra un simbolo animato mentre la schermata aspetta una risposta.', 'Fa capire che l’app sta lavorando e che i dati non sono ancora pronti.'],
  [/^(?:backbutton|backlink)$/i, 'Tasto per tornare indietro', 'Pulsante di navigazione',
    'Riporta a una schermata di partenza o a quella precedente, secondo il collegamento impostato nel codice.', 'Permette di uscire dalla schermata corrente.'],
  [/^bookmodal$/i, 'Anteprima del libro', 'Finestra che si apre sopra la schermata',
    'Mostra informazioni sul libro selezionato.', 'Permette di consultare il libro senza lasciare l’elenco.'],
  [/^booksinglecard$/i, 'Scheda di un libro', 'Riquadro che rappresenta un singolo libro',
    'Raccoglie le informazioni e le azioni disponibili per quel libro.', 'Aiuta a riconoscere e aprire il libro dall’elenco.'],
  [/^bookscard$/i, 'Elenco dei libri a schede', 'Vista dell’elenco a riquadri',
    'Mostra una scheda per ciascun libro.', 'Permette di sfogliare i libri uno accanto all’altro.'],
  [/^bookstable$/i, 'Elenco dei libri in tabella', 'Vista dell’elenco a righe',
    'Mostra i libri in una tabella.', 'Permette di confrontare le informazioni dei libri a colpo d’occhio.'],
  [/^home$/i, 'Pagina iniziale', 'Schermata di partenza',
    'Presenta il contenuto principale della pagina iniziale.', 'Dà accesso alle azioni da cui si comincia a usare il progetto.'],
];

const interfaceElements = {
  form: ['Modulo', 'Mostra campi in cui inserire informazioni.', 'Permette all’utente di fornire i dati richiesti dalla schermata.'],
  dialog: ['Finestra di dialogo', 'Apre una finestra sopra il contenuto della pagina.', 'Mostra informazioni o chiede una scelta senza cambiare schermata.'],
  table: ['Tabella', 'Dispone le informazioni in righe e colonne.', 'Aiuta a leggere e confrontare più elementi.'],
  nav: ['Menu di navigazione', 'Raccoglie i collegamenti ad altre sezioni.', 'Aiuta l’utente a spostarsi nel progetto.'],
  button: ['Elemento con pulsanti', 'Mostra uno o più pulsanti nella schermata.', 'Dà all’utente un modo per avviare un’azione.'],
};

export function conceptFor(file) {
  if (file.behavior) return file.behavior;
  const parts = file.path.split('/');
  const stem = parts.pop().replace(/\.[^.]+$/, '').replace(/\.(test|spec)$/i, '');
  const firstPublic = file.children.find(child => child.public);
  const subject = stem.match(/^(Create|Delete|Edit|Show)Books?$/i)?.[1]?.toLowerCase();
  const bookAction = {
    create: ['Aggiunta di un libro', 'Raccoglie i dati del nuovo libro.', 'Permette di aggiungere un titolo al catalogo.'],
    delete: ['Eliminazione di un libro', 'Chiede di confermare la rimozione del libro selezionato.', 'Permette di controllare l’azione prima di rimuovere il libro dall’elenco.'],
    edit: ['Modifica di un libro', 'Mostra i dati salvati del libro e permette di cambiarli.', 'Serve ad aggiornare un libro già nel catalogo.'],
    show: ['Dettaglio del libro', 'Mostra le informazioni di un singolo libro.', 'Permette di consultare da vicino un titolo scelto nell’elenco.'],
  }[subject];
  const normalized = stem.replace(/[-_.\s]+/g, '');
  const term = terms.find(([pattern]) => pattern.test(normalized));
  const generic = /^(?:index|mod)$/i.test(stem);
  const inferred = words(generic && parts.length ? parts.at(-1) : firstPublic?.name ?? stem);
  if (bookAction && file.parent.name === 'interface') return { title: bookAction[0], summary: bookAction[1], purpose: bookAction[2], category: 'Schermata dei libri' };
  if (isTestPath(file.path)) {
    return { title: 'Test · ' + (term?.[1] ?? inferred), summary: 'Raccoglie le prove già scritte in questo file.' };
  }
  const realTerm = term && (!/^(main|app)$/i.test(stem) || file.parent.name === 'start' || /\.(?:svelte|[jt]sx)$/i.test(file.name));
  if (file.ui || /\.(?:svelte|[jt]sx)$/i.test(file.name)) {
    const known = interfaceTerms.find(([pattern]) => pattern.test(normalized));
    if (known) return { title: known[1], category: known[2], summary: known[3], purpose: known[4] };
    const heading = file.children.find(child => child.screenTitle)?.screenTitle;
    if (heading && !realTerm) return { title: 'Schermata «' + heading + '»', category: 'Schermata dell’interfaccia',
      summary: 'Mostra la pagina intitolata «' + heading + '».' };
    const structure = Object.keys(interfaceElements).find(tag => file.uiElements?.includes(tag));
    if (structure && !realTerm) {
      const [category, summary, purpose] = interfaceElements[structure];
      return { title: category + ' · ' + inferred, category, summary, purpose };
    }
    if (!realTerm) return { title: inferred, category: 'Componente dell’interfaccia',
      summary: 'Definisce un elemento visibile che può essere inserito in una schermata.' };
  }
  if (file.parent.name === 'tools') {
    const knownTool = {
      postcssconfig: ['Preparazione degli stili', 'Imposta come vengono elaborati i fogli di stile delle pagine.'],
      tailwindconfig: ['Regole per l’aspetto delle pagine', 'Definisce dove cercare le regole grafiche usate dall’interfaccia.'],
      viteconfig: ['Avvio e preparazione dell’interfaccia', 'Imposta come avviare e preparare la parte del progetto visibile nel browser.'],
    }[normalized.toLowerCase()];
    if (knownTool) return { title: knownTool[0], category: 'Impostazioni del progetto', summary: knownTool[1] };
    const tool = /^(.*?)config$/i.exec(normalized)?.[1];
    return { title: tool ? 'Impostazioni di ' + words(tool) : 'Impostazioni del progetto', category: 'Configurazione',
      summary: 'Raccoglie le impostazioni usate dal progetto o dai suoi strumenti.' };
  }
  if (generic && file.parent.name === 'start' && parts.includes('backend')) {
    return { title: 'Avvio del server', category: 'Punto di partenza del server',
      summary: 'Prepara e avvia la parte dell’app che risponde alle richieste.' };
  }
  return realTerm ? { title: term[1], summary: term[2], category: term[3], purpose: term[4] } : { title: inferred };
}

export function inferBehavior(nodes, calls, interactions, imports) {
  const grouped = Map.groupBy(calls, call => call.from);
  const has = (refs, member) => refs.some(call => call.name === member || call.name.endsWith('.' + member));
  const uses = (refs, kind) => refs.some(call => call.to?.behavior?.kind === kind);
  const nativeCall = (refs, command) => refs.find(call => call.module === '@tauri-apps/api/core' && call.literalArgument === command);
  for (const node of nodes) {
    const refs = grouped.get(node) ?? [];
    if (refs.some(call => /^pdfjs-dist(?:\/|$)/.test(call.module ?? '') && /(?:^|\.)getDocument$/.test(call.name))) {
      node.behavior = { kind: 'pdf-open', title: 'Caricamento del PDF', category: 'Funzione che apre un PDF',
        summary: 'Legge il contenuto del file e lo consegna al lettore PDF.',
        purpose: 'Prepara il documento per leggere o visualizzare le sue pagine.',
        action: 'Legge il file e avvia il caricamento del PDF.',
        result: 'il lettore del PDF, da cui si attende che il documento sia pronto' };
    } else if (has(refs, 'normalize') && (has(refs, 'replace') || has(refs, 'replaceAll')) && has(refs, 'trim') && node.returnsValue) {
      node.behavior = { kind: 'normalize-text', title: 'Uniformazione del testo', category: 'Preparazione del testo',
        summary: 'Uniforma i caratteri, applica le sostituzioni previste e rimuove gli spazi alle estremità.',
        purpose: 'Prepara il testo per confrontarlo in una forma coerente.',
        action: 'Uniforma il testo prima del confronto.', result: 'il testo uniformato' };
    }
  }
  for (const node of nodes) {
    const refs = grouped.get(node) ?? [];
    if (node.kind === 'function' && uses(refs, 'normalize-text') && has(refs, 'indexOf') && has(refs, 'slice')) {
      node.behavior = { kind: 'excerpt', title: 'Ricerca nel testo delle pagine', category: 'Funzione di ricerca nel testo',
        summary: 'Uniforma pagina e frase, cerca la corrispondenza e ritaglia un estratto attorno alla frase trovata.',
        purpose: 'Mostra il contesto in cui compare la frase cercata.',
        action: 'Cerca la frase nel testo della pagina e prepara un estratto.', result: 'l’estratto se la frase compare nella pagina' };
    } else if (uses(refs, 'pdf-open') && has(refs, 'getPage') && has(refs, 'getTextContent')) {
      node.behavior = { kind: 'pdf-scan', title: 'Ricerca nelle pagine di un PDF', category: 'Analisi del testo di un documento',
        summary: 'Apre il PDF, estrae il testo delle pagine e cerca la frase in ciascuna pagina letta.',
        purpose: 'Individua le pagine del documento che contengono la frase cercata.',
        action: 'Esamina il testo delle pagine del PDF alla ricerca della frase.' };
    } else if (uses(refs, 'pdf-open') && has(refs, 'getPage') && has(refs, 'render')) {
      node.behavior = { kind: 'pdf-draw', title: 'Visualizzazione di una pagina PDF', category: 'Preparazione di un’anteprima',
        summary: 'Carica la pagina scelta, calcola le dimensioni dell’anteprima e la disegna nella schermata.',
        purpose: 'Permette di vedere la pagina del PDF direttamente nell’app.',
        action: 'Carica e disegna la pagina scelta nell’anteprima.' };
    } else if (has(refs, 'arrayBuffer') && refs.some(call => call.name === 'crypto.subtle.digest' && call.literalArgument === 'SHA-256')) {
      node.behavior = { kind: 'file-fingerprint', title: 'Impronta del contenuto del file', category: 'Controllo dell’identità di un file',
        summary: 'Legge i byte del file e calcola un’impronta SHA-256 a partire dal contenuto.',
        purpose: 'Permette di confrontare due copie anche se hanno nomi diversi.',
        action: 'Calcola l’impronta del contenuto di questo file.', result: 'l’impronta del file da confrontare con quella salvata' };
    } else if (node.kind === 'function' && nativeCall(refs, 'operating_system')) {
      node.behavior = { title: 'Lettura del sistema operativo', category: 'Richiesta al programma desktop',
        summary: 'Chiede al programma desktop il nome del sistema operativo e lo aggiorna nella schermata.',
        purpose: 'Mostra all’utente il sistema operativo rilevato.', action: 'Chiede al programma desktop il nome del sistema operativo.' };
    } else if (node.kind === 'function' && nativeCall(refs, 'default_microphone_name')) {
      node.behavior = { title: 'Lettura del microfono predefinito', category: 'Richiesta al programma desktop',
        summary: 'Chiede al programma desktop il nome del microfono predefinito e aggiorna la schermata.',
        purpose: 'Mostra quale microfono può essere usato.', action: 'Chiede al programma desktop il nome del microfono predefinito.' };
    } else if (refs.some(call => call.module === '@tauri-apps/api/core' && call.literalArgument === 'wait_for_wake')) {
      node.behavior = { title: 'Attivazione vocale locale', category: 'Controllo dell’ascolto',
        summary: 'Attiva o interrompe l’ascolto del richiamo. Dopo il richiamo, avvia la registrazione del comando.',
        purpose: 'Permette di usare l’assistente con la voce dalla schermata principale.',
        action: 'Attende il richiamo prima di avviare l’ascolto del comando.' };
    } else if (refs.some(call => call.module === '@tauri-apps/api/core' && call.literalArgument === 'test_microphone')) {
      node.behavior = { title: 'Acquisizione del comando vocale', category: 'Ascolto e trascrizione',
        summary: 'Chiede al programma desktop di ascoltare e trascrivere la frase, poi inoltra il testo ottenuto al passaggio che esegue il comando.',
        purpose: 'Trasforma ciò che l’utente dice in un’azione dell’assistente.',
        action: 'Acquisisce la frase dal microfono e inoltra la trascrizione.' };
    } else if (refs.some(call => call.module === '@tauri-apps/api/core' && call.literalArgument === 'stop_voice_session')) {
      node.behavior = { title: 'Interruzione dell’ascolto vocale', category: 'Controllo dell’ascolto',
        summary: 'Se c’è una sessione in corso, chiede al programma desktop di chiuderla e segnala eventuali errori nella schermata.',
        purpose: 'Permette di terminare l’ascolto quando non serve più.',
        action: 'Chiede al programma desktop di chiudere la sessione vocale in corso.' };
    } else if (node.checksActiveRun && !node.behavior) {
      node.behavior = { kind: 'active-run', title: 'Controllo dell’operazione attiva', category: 'Verifica prima di proseguire',
        summary: 'Confronta l’identificativo di questa esecuzione con quello dell’esecuzione corrente.',
        purpose: 'Evita che un’operazione interrotta o sostituita produca ancora effetti.',
        action: 'Controlla se questa esecuzione è ancora quella attiva.', result: 'l’esito del controllo sull’esecuzione attiva' };
    } else if (node.kind === 'function' && refs.some(call => /^localStorage\.(?:setItem|removeItem)$/.test(call.name))) {
      node.behavior = { title: 'Aggiornamento delle informazioni salvate', category: 'Gestione della memoria locale',
        summary: 'Aggiorna informazioni archiviate nella memoria locale dell’app.',
        purpose: 'Mantiene disponibili le informazioni quando si riapre l’app.', action: 'Aggiorna le informazioni nella memoria locale.' };
    }
  }
  for (const node of nodes) {
    if (node.kind !== 'function' || node.behavior) continue;
    const refs = grouped.get(node) ?? [];
    if (uses(refs, 'pdf-scan')) node.behavior = { kind: 'pdf-search', title: 'Ricerca nei PDF selezionati', exposed: true, category: 'Ricerca nei documenti',
      summary: 'Avvia la ricerca della frase nei PDF selezionati e raccoglie i risultati da mostrare.',
      purpose: 'Mostra quali documenti e pagine contengono la frase cercata.', action: 'Cerca la frase nei PDF selezionati e raccoglie i risultati.' };
    else if (uses(refs, 'pdf-draw')) node.behavior = { kind: 'pdf-preview', title: 'Apertura dell’anteprima PDF', category: 'Apertura di un’anteprima',
      summary: 'Imposta la pagina da mostrare e chiede al lettore PDF di disegnarla.',
      purpose: 'Fa vedere il contesto completo del risultato.', action: 'Prepara l’anteprima della pagina selezionata.' };
    else if (node.public && node.screenTitle) node.behavior = { title: node.screenTitle, category: 'Schermata dell’interfaccia',
      summary: 'Mostra la schermata intitolata «' + node.screenTitle + '».', purpose: 'Raggruppa le azioni disponibili in questa schermata.' };
  }
  for (const node of nodes.filter(item => item.kind === 'function' && !item.behavior)) {
    const refs = grouped.get(node) ?? [];
    const writes = node.stateWrites ?? [];
    if (node.comparesSizes && uses(refs, 'file-fingerprint')) {
      node.behavior = { kind: 'verify-copy', title: 'Verifica della copia memorizzata', category: 'Ricerca di una copia precisa',
        summary: 'Scorre i file della cartella scelta e confronta dimensione e impronta con quelle memorizzate.',
        purpose: 'Individua le copie con lo stesso contenuto anche se il nome del file è cambiato.',
        action: 'Se il nome corrisponde a un documento memorizzato, cerca nella cartella una copia con la stessa dimensione e la stessa impronta.' };
    } else if (writes.some(write => write.name === 'results' && write.value === 'empty-list')
        && writes.some(write => write.name === 'preview' && write.value === 'null')) {
      node.behavior = { kind: 'reset-results', title: 'Pulizia dei risultati precedenti', category: 'Aggiornamento della ricerca',
        summary: 'Svuota l’elenco dei risultati e chiude l’anteprima della pagina.',
        purpose: 'Evita che i risultati della ricerca precedente restino visibili quando si passa a un’altra ricerca.',
        action: 'Svuota i risultati precedenti e chiude l’anteprima del PDF.' };
    }
  }
  for (const node of nodes.filter(item => item.kind === 'function' && !item.behavior)) {
    const refs = grouped.get(node) ?? [];
    if (uses(refs, 'pdf-preview')) node.behavior = { kind: 'pdf-open-result', title: 'Apertura di un risultato nei PDF', exposed: true,
      category: 'Scelta di un risultato della ricerca', summary: 'Controlla il risultato selezionato e apre la sua pagina in anteprima.',
      purpose: 'Permette di passare dal risultato alla pagina dove compare la frase.', action: 'Apre la pagina del risultato selezionato.',
      result: 'un messaggio sull’apertura della pagina' };
    else if (node.public && refs.some(call => call.to?.behavior?.kind === 'pdf-search' || call.to?.behavior?.kind === 'pdf-open-result')) {
      const target = refs.find(call => ['pdf-search', 'pdf-open-result'].includes(call.to?.behavior?.kind)).to;
      node.behavior = { ...target.behavior, exposed: false };
    } else if (node.public && has(refs, 'trim') && has(refs, 'find') && imports.some(ref => ref.from.path === node.path && /\.svelte$/.test(ref.name))) {
      node.behavior = { title: 'Ricerca di documenti per nome', exposed: true, category: 'Ricerca nell’elenco dei documenti',
        summary: uses(refs, 'verify-copy')
          ? 'Cerca il nome inserito tra quelli memorizzati. Se lo trova, verifica quali file della cartella corrispondono alla copia salvata.'
          : 'Ripulisce il nome cercato e controlla se corrisponde a un nome memorizzato.',
        purpose: 'Aiuta a ritrovare un documento partendo dal suo nome.', action: 'Verifica il nome cercato tra quelli memorizzati.' };
    }
  }
  for (const capture of calls.filter(call => nativeCall([call], 'test_microphone') && call.resultBinding)) {
    const refs = grouped.get(capture.from) ?? [];
    for (const handoff of refs.filter(call => call.to && call.inputs === capture.resultBinding)) {
      const handler = handoff.to;
      const actions = grouped.get(handler) ?? [];
      const dispatch = handler.dispatches?.find(item => item.cases.includes('unknown')
        && item.cases.some(value => ['name', 'content', 'pageResult', 'system', 'microphone'].includes(value)));
      const parser = dispatch && actions.find(call => call.resultBinding === dispatch.binding && call.to);
      if (!parser) continue;
      const options = new Map([
        ['name', 'cercare un documento per nome'], ['content', 'cercare una frase nei PDF'],
        ['pageResult', 'aprire la pagina di un risultato'], ['system', 'mostrare il sistema operativo'],
        ['microphone', 'mostrare il microfono predefinito'],
      ]);
      const supported = new Intl.ListFormat('it').format(dispatch.cases.filter(value => options.has(value)).map(value => options.get(value)));
      handler.behavior = { kind: 'voice-dispatch', title: 'Esecuzione del comando vocale', category: 'Scelta dell’azione',
        summary: 'Interpreta la frase e sceglie quale azione eseguire. Può ' + supported + '.',
        purpose: 'Permette di usare le funzioni dell’app a voce.',
        action: 'Interpreta la frase e avvia l’azione corrispondente.' };
      parser.to.behavior ??= { kind: 'voice-parser', title: 'Interpretazione della frase pronunciata', category: 'Riconoscimento del comando',
        summary: 'Distingue i comandi riconosciuti e segnala le frasi che non corrispondono a un comando.',
        purpose: 'Dà all’app le informazioni per scegliere l’azione da eseguire.',
        action: 'Identifica quale comando esprime la frase.',
        result: 'il tipo di comando riconosciuto, oppure l’indicazione che la frase non corrisponde a un comando' };
      handoff.journeyAction = 'L’app interpreta la frase trascritta e avvia l’azione corrispondente.'
        + (handoff.breaksOnFalsy ? ' Se non riconosce il comando o non riesce a eseguirlo, interrompe il ciclo di ascolto.' : '');
    }
  }
  const mounted = interactions.filter(ref => ref.mount);
  for (const { from, to } of mounted) {
    from.behavior = { title: 'Avvio dell’applicazione', category: 'Punto di ingresso dell’interfaccia',
      summary: 'Carica la schermata principale e la inserisce nella finestra dell’app.',
      purpose: 'Fa comparire la prima schermata quando si avvia l’applicazione.' };
    const rendered = interactions.filter(ref => ref.from === to && ref.kind === 'render').map(ref => conceptFor(ref.to).title.toLowerCase());
    const native = calls.some(call => call.from.path === to.path && call.module === '@tauri-apps/api/core' && call.name === 'invoke');
    const parts = [...new Set(rendered)].map(part => part === 'gestione dei documenti' ? 'la gestione dei documenti' : '«' + part + '»');
    const voice = calls.some(call => call.from.path === to.path && call.module === '@tauri-apps/api/core' && call.literalArgument === 'test_microphone');
    to.behavior = { title: 'Schermata principale', category: 'Schermata visibile all’avvio',
      summary: 'Mostra la schermata' + (to.screenTitle ? ' «' + to.screenTitle + '»' : ' iniziale')
        + (parts.length ? ' e include ' + new Intl.ListFormat('it').format(parts) : '') + '.'
        + (voice ? ' Da qui puoi avviare l’ascolto e vedere il comando trascritto.' : native ? ' Da qui partono anche richieste al programma desktop.' : ''),
      purpose: voice && parts.length ? 'Riunisce l’accesso ai documenti e i comandi vocali nella prima schermata.'
        : parts.length ? 'Dà accesso alle funzioni disponibili appena aperta l’app.' : 'È il primo punto di accesso alle funzioni dell’app.' };
  }
  for (const file of nodes.filter(node => node.kind === 'file' && !node.behavior)) {
    const kinds = new Set(file.children.map(node => node.behavior?.kind));
    if (kinds.has('pdf-scan') && kinds.has('pdf-draw')) {
      file.behavior = { title: 'Lettura delle pagine PDF', category: 'Lettore dei documenti',
        summary: 'Apre i PDF, estrae il testo delle pagine e disegna la pagina scelta per l’anteprima.',
        purpose: 'Fornisce alla ricerca e all’anteprima le informazioni lette dal documento.' };
    } else if (file.ui && kinds.has('pdf-search') && kinds.has('pdf-open-result')) {
      const byName = file.children.some(node => node.behavior?.title === 'Ricerca di documenti per nome');
      file.behavior = { title: byName ? 'Gestione dei documenti' : 'Risultati nelle pagine', category: 'Parte della schermata dedicata ai PDF',
        summary: (byName ? 'Cerca documenti per nome. ' : '') + 'Cerca una frase nel testo e permette di aprire la pagina di un risultato.',
        purpose: 'Aiuta a ritrovare il documento e a consultare il punto in cui compare la frase.' };
    } else if (kinds.has('excerpt')) {
      file.behavior = file.children.find(node => node.behavior?.kind === 'excerpt').behavior;
    }
  }
  for (const call of calls) {
    if (call.from.behavior?.kind === 'pdf-scan' && /\.getTextContent$/.test(call.name)) {
      call.sourceAction = 'Estrae il testo della pagina caricata, così può confrontarlo con la frase cercata.';
    } else if (call.from.behavior?.kind === 'pdf-draw' && /\.render$/.test(call.name)) {
      call.sourceAction = 'Disegna la pagina nella schermata, alle dimensioni calcolate per l’anteprima.';
    } else if (nativeCall([call], 'operating_system')) {
      call.sourceAction = 'Chiede al programma desktop il nome del sistema operativo e mostra il nome ricevuto nella schermata.';
    } else if (nativeCall([call], 'default_microphone_name')) {
      call.sourceAction = 'Chiede al programma desktop il nome del microfono predefinito.';
      const notice = call.from.stateWrites?.find(write => write.line > call.line && /microfon/i.test(write.value));
      if (notice) call.from.narrativeSteps = [{ ...notice,
        action: 'Mostra il nome del microfono. Se il programma desktop non fornisce un nome, mostra «' + notice.value + '».' }];
    } else if (call.from.behavior?.title === 'Ricerca di documenti per nome' && call.name === 'bookmarks.find') {
      call.sourceAction = 'Confronta il nome cercato con i nomi memorizzati per vedere se esiste una copia da verificare.';
    } else if (nativeCall([call], 'wait_for_wake')) {
      call.sourceAction = 'Chiede al programma desktop di attendere il richiamo vocale.';
    } else if (nativeCall([call], 'test_microphone')) {
      call.sourceAction = 'Chiede al programma desktop di acquisire e trascrivere il comando vocale.';
    } else if (nativeCall([call], 'stop_voice_session')) {
      call.sourceAction = 'Chiede al programma desktop di chiudere la sessione vocale in corso.';
    }
  }
}

export function describeFunction(ts, ast, test) {
  const notes = [];
  let checksActiveRun = false;
  const resultKinds = new Set();
  const params = ast.parameters.map(parameter => parameter.name.getText()).join(', ');
  const annotation = ast.type?.getText();
  const file = ast.getSourceFile();
  const line = node => file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
  const purpose = terms.find(([pattern]) => ast.name && pattern.test(ast.name.getText()));
  const docs = (ast.jsDoc ?? []).map(doc => typeof doc.comment === 'string' ? doc.comment : '').filter(Boolean);
  const statements = ast.body.statements;
  function recordResult(expression) {
    while (ts.isParenthesizedExpression(expression)) expression = expression.expression;
    if (ts.isBinaryExpression(expression)) {
      const operator = expression.operatorToken.getText();
      if (operator === '===' && ts.isIdentifier(expression.left) && ts.isIdentifier(expression.right)
          && [expression.left, expression.right].some(value => /^(?:generation|runId|requestId|revision)$/i.test(value.text))) {
        checksActiveRun = true;
      }
      if (['*', '/', '%', '-', '**'].includes(operator)) { resultKinds.add('calculation'); return; }
      if (['===', '!==', '<', '>', '<=', '>='].includes(operator)) { resultKinds.add('comparison'); return; }
    }
    if (ts.isObjectLiteralExpression(expression)) resultKinds.add('object');
    else if (ts.isArrayLiteralExpression(expression)) resultKinds.add('list');
    else if (ts.isStringLiteralLike(expression) || ts.isTemplateExpression(expression)) resultKinds.add('text');
    else resultKinds.add('unknown');
  }
  if (!statements) {
    recordResult(ast.body);
    notes.push({ line: line(ast.body), text: 'Calcola e restituisce ' + short(ast.body.getText()) + '.' });
  }
  function visit(node) {
    if (ts.isFunctionLike(node)) return;
    if (ts.isVariableDeclaration(node) && node.initializer && !ts.isFunctionLike(node.initializer)) {
      notes.push({ line: line(node), text: 'Salva ' + short(node.initializer.getText()) + ' in ' + node.name.getText() + ' per riusarlo qui.' });
    }
    if (ts.isIfStatement(node)) notes.push({ line: line(node), text: 'Segue questo ramo quando ' + short(node.expression.getText()) + ' è vero.' });
    if (ts.isReturnStatement(node) && node.expression) {
      recordResult(node.expression);
      notes.push({ line: line(node), text: 'Restituisce ' + short(node.expression.getText()) + ' al chiamante.' });
    }
    ts.forEachChild(node, visit);
  }
  if (statements) ts.forEachChild(ast.body, visit);
  return {
    summary: test ? 'Esegue il caso di prova «' + test + '» definito nel progetto.'
      : ((docs[0] ?? purpose?.[2]) ? (docs[0] ?? purpose[2]) + ' ' : '')
        + (params ? 'Riceve ' + params + '.' : 'Si può chiamare senza parametri.')
        + (annotation ? ' Il risultato dichiarato è di tipo ' + annotation + '.' : ''),
    notes: notes.slice(0, 12),
    resultKind: resultKinds.size === 1 ? [...resultKinds][0] : undefined,
    checksActiveRun,
  };
}

function short(text) {
  const compact = text.replace(/\s+/g, ' ');
  return compact.length > 95 ? compact.slice(0, 92) + '…' : compact;
}

