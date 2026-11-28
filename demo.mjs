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
