export const demo = [
  { path: 'interfaccia/prenota.ts', text: `import { creaPrenotazione } from '../servizi/prenotazioni';

export function inviaRichiesta(postiRichiesti: number) {
  return creaPrenotazione(postiRichiesti);
}` },
  { path: 'servizi/prenotazioni.ts', text: `import { verificaDisponibilita } from './disponibilita';
import { leggiPosti } from '../dati/posti';

export function creaPrenotazione(postiRichiesti: number) {
  const disponibili = leggiPosti();
  if (!verificaDisponibilita(postiRichiesti, disponibili)) {
    return 'Posti insufficienti';
  }
  return 'Prenotazione accettata';
}` },
  { path: 'servizi/disponibilita.ts', text: `export function verificaDisponibilita(richiesti: number, disponibili: number) {
  return disponibili >= richiesti;
}` },
  { path: 'dati/posti.ts', text: `export function leggiPosti() {
  return 2;
}` },
];

export const demoConcepts = new Map([
  ['interfaccia/prenota.ts', { title: 'Richiedi una prenotazione', summary: 'L’utente indica quanti posti vuole. La richiesta passa al servizio di prenotazione.' }],
  ['servizi/prenotazioni.ts', { title: 'Prenotazione', summary: 'Il servizio legge i posti disponibili e decide se accettare la richiesta.' }],
  ['servizi/disponibilita.ts', { title: 'Verifica disponibilità', summary: 'Confronta i posti richiesti con quelli disponibili. Se bastano, il controllo passa.' }],
  ['dati/posti.ts', { title: 'Posti disponibili', summary: 'Fornisce il numero di posti liberi che il servizio usa per verificare la richiesta.' }],
]);
const explanations = {
  inviaRichiesta: 'Passa al servizio il numero di posti richiesti dall’utente.',
  creaPrenotazione: 'Legge i posti disponibili, li confronta con quelli richiesti e restituisce l’esito.',
  leggiPosti: 'Simula una lettura dei dati. In questo esempio ci sono due posti disponibili.',
  verificaDisponibilita: 'Confronta i posti disponibili con la richiesta. Se i due valori coincidono, la richiesta è accettata.',
};

export const steps = [
  ['inviaRichiesta', 'L’utente chiede tre posti.', 4],
  ['creaPrenotazione', 'Il servizio riceve la richiesta e legge la disponibilità.', 5],
  ['leggiPosti', 'La lettura restituisce due posti disponibili.', 2],
  ['verificaDisponibilita', 'Due posti disponibili non bastano per una richiesta di tre.', 2],
  ['creaPrenotazione', 'Il servizio restituisce “Posti insufficienti”.', 7],
];

export function explanation(node, sample) {
  return sample && Object.hasOwn(explanations, node.name) ? explanations[node.name] : node.summary;
}
