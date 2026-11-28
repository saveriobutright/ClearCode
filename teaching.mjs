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
  [/^booksRoute$/i, 'Operazioni sui libri', 'Contiene le rotte HTTP che ricevono le richieste sui libri.'],
  [/^bookModel$/i, 'Modello dei libri', 'Definisce la struttura dei dati dei libri.'],
  [/^counter$/i, 'Contatore', 'Raggruppa il componente che visualizza il conteggio.'],
  [/^documents$/i, 'Gestione dei documenti', 'Raggruppa il codice relativo ai documenti.'],
  [/^app$/i, 'Schermata principale', 'È il componente principale dell’interfaccia.'],
  [/^main$/i, 'Avvio dell’applicazione', 'Contiene il codice iniziale del frontend.'],
];

export function conceptFor(file) {
  const parts = file.path.split('/');
  const stem = parts.pop().replace(/\.[^.]+$/, '').replace(/\.(test|spec)$/i, '');
  const firstPublic = file.children.find(child => child.public);
  const subject = stem.match(/^(Create|Delete|Edit|Show)Books?$/i)?.[1]?.toLowerCase();
  const bookAction = new Map([['create', 'Aggiunta di un libro'], ['delete', 'Eliminazione di un libro'],
    ['edit', 'Modifica di un libro'], ['show', 'Dettaglio del libro']]).get(subject);
  const term = terms.find(([pattern]) => pattern.test(stem.replace(/[-_.\s]+/g, '')));
  const generic = /^(?:index|mod)$/i.test(stem);
  const inferred = words(generic && parts.length ? parts.at(-1) : firstPublic?.name ?? stem);
  if (bookAction && file.parent.name === 'interface') return { title: bookAction, summary: 'Schermata dedicata a questa operazione sui libri.' };
  if (isTestPath(file.path)) {
    return { title: 'Test · ' + (term?.[1] ?? inferred), summary: 'Raccoglie le prove già scritte in questo file.' };
  }
  const realTerm = term && (!/^(main|app)$/i.test(stem) || file.parent.name === 'start' || /\.(?:svelte|[jt]sx)$/i.test(file.name));
  return { title: realTerm ? term[1] : inferred, summary: realTerm ? term[2] : undefined };
}

export function describeFunction(ts, ast, test) {
  const notes = [];
  const params = ast.parameters.map(parameter => parameter.name.getText()).join(', ');
  const annotation = ast.type?.getText();
  const file = ast.getSourceFile();
  const line = node => file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
  const purpose = terms.find(([pattern]) => ast.name && pattern.test(ast.name.getText()));
  const docs = (ast.jsDoc ?? []).map(doc => typeof doc.comment === 'string' ? doc.comment : '').filter(Boolean);
  const statements = ast.body.statements;
  if (!statements) notes.push({ line: line(ast.body), text: 'Calcola e restituisce ' + short(ast.body.getText()) + '.' });
  function visit(node) {
    if (ts.isFunctionLike(node)) return;
    if (ts.isVariableDeclaration(node) && node.initializer && !ts.isFunctionLike(node.initializer)) {
      notes.push({ line: line(node), text: 'Salva ' + short(node.initializer.getText()) + ' in ' + node.name.getText() + ' per riusarlo qui.' });
    }
    if (ts.isIfStatement(node)) notes.push({ line: line(node), text: 'Segue questo ramo quando ' + short(node.expression.getText()) + ' è vero.' });
    if (ts.isReturnStatement(node) && node.expression) notes.push({ line: line(node), text: 'Restituisce ' + short(node.expression.getText()) + ' al chiamante.' });
    ts.forEachChild(node, visit);
  }
  if (statements) ts.forEachChild(ast.body, visit);
  return {
    summary: test ? 'Esegue il caso di prova «' + test + '» definito nel progetto.'
      : ((docs[0] ?? purpose?.[2]) ? (docs[0] ?? purpose[2]) + ' ' : '')
        + (params ? 'Riceve ' + params + '.' : 'Si può chiamare senza parametri.')
        + (annotation ? ' Il risultato dichiarato è di tipo ' + annotation + '.' : ''),
    notes: notes.slice(0, 12),
  };
}

function short(text) {
  const compact = text.replace(/\s+/g, ' ');
  return compact.length > 95 ? compact.slice(0, 92) + '…' : compact;
}

