import { isEnglish } from '../i18n.mjs';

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

const englishFiles = [
  { path: 'interface/reserve.ts', text: `import { createReservation } from '../services/reservations';

export function requestReservation(requestedSeats: number) {
  return createReservation(requestedSeats);
}` },
  { path: 'services/reservations.ts', text: `import { checkAvailability } from './availability';
import { readSeats } from '../data/seats';

export function createReservation(requestedSeats: number) {
  const availableSeats = readSeats();
  if (!checkAvailability(requestedSeats, availableSeats)) {
    return 'Not enough seats';
  }
  return 'Reservation accepted';
}` },
  { path: 'services/availability.ts', text: `export function checkAvailability(requestedSeats: number, availableSeats: number) {
  return availableSeats >= requestedSeats;
}` },
  { path: 'data/seats.ts', text: `export function readSeats() {
  return 2;
}` },
];

const englishConcepts = new Map([
  ['interface/reserve.ts', { title: 'Request a reservation', summary: 'The user selects how many seats they want and sends the request to the reservation service.' }],
  ['services/reservations.ts', { title: 'Reservation', summary: 'The service reads the available seats and decides whether it can accept the request.' }],
  ['services/availability.ts', { title: 'Check availability', summary: 'Compares the number of seats requested with the number available.' }],
  ['data/seats.ts', { title: 'Available seats', summary: 'Provides the number of free seats used to check the request.' }],
]);

const englishSteps = [
  ['requestReservation', 'The user requests three seats.', 4],
  ['createReservation', 'The service receives the request. createReservation calls readSeats on line 5.', 5],
  ['readSeats', 'The seat lookup returns two available seats.', 2],
  ['checkAvailability', 'Two available seats are not enough for a request for three.', 2],
  ['createReservation', 'The service returns "Not enough seats".', 7],
];

const englishExplanations = {
  requestReservation: 'Passes the requested seat count to the reservation service.',
  createReservation: englishConcepts.get('services/reservations.ts').summary,
  readSeats: 'Simulates a seat lookup. This example has two available seats.',
  checkAvailability: englishConcepts.get('services/availability.ts').summary,
};

export const booking = isEnglish ? {
  files: englishFiles, concepts: englishConcepts, steps: englishSteps,
  comparison: { available: 'availableSeats', requested: 'requestedSeats' },
} : {
  files: demo, concepts: demoConcepts, steps,
  comparison: { available: 'disponibili', requested: 'richiesti' },
};

export function explanation(node, sample) {
  const descriptions = isEnglish ? englishExplanations : explanations;
  return sample && Object.hasOwn(descriptions, node.name) ? descriptions[node.name] : node.summary;
}
