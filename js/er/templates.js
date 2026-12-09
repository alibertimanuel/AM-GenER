// Template di esempio (in DSL) + generatore "offline" quando l'AI non è configurata
import { parseDSL } from './dsl.js';
import { autoLayout } from './layout.js';

export const TEMPLATES = [
  {
    id: 'ecommerce', name: 'E-commerce', icon: '🛒', desc: 'Utenti, ordini, prodotti, pagamenti',
    keys: /e-?commerce|negozio|shop|ordin|prodott|carrello|vendit|pagament/i,
    dsl: `entity Utente {
  *id INTEGER
  nome
  email
  ?telefono
  indirizzo { via, citta, cap }
}
entity Ordine {
  *codice VARCHAR(20)
  data DATE
  stato
}
entity Prodotto {
  *sku VARCHAR(20)
  nome
  prezzo DECIMAL(10,2)
  ?descrizione TEXT
}
entity Categoria {
  *id INTEGER
  nome
}
entity Pagamento {
  *id INTEGER
  importo DECIMAL(10,2)
  metodo
}
relation Effettua (Utente 0..N, Ordine 1..1)
relation Contiene (Ordine 1..N, Prodotto 0..N) {
  quantita INTEGER
  prezzo_unitario DECIMAL(10,2)
}
relation Appartiene (Prodotto 1..1, Categoria 0..N)
relation Salda (Ordine 0..1, Pagamento 1..1)`,
  },
  {
    id: 'biblioteca', name: 'Biblioteca', icon: '📚', desc: 'Libri, autori, copie, prestiti',
    keys: /bibliotec|libr|autor|prestit|editor/i,
    dsl: `entity Libro {
  *isbn VARCHAR(20)
  titolo
  anno INTEGER
  +genere
}
entity Autore {
  *id INTEGER
  nome
  cognome
  ?data_nascita DATE
}
weak entity Copia {
  *numero INTEGER
  stato
}
entity Socio {
  *tessera VARCHAR(20)
  nome
  cognome
  email
}
entity Editore {
  *id INTEGER
  nome
  citta
}
relation Scrive (Autore 1..N, Libro 1..N)
relation HaCopia (Libro 0..N, Copia 1..1!)
relation Prestito (Socio 0..N, Copia 0..N) {
  data_inizio DATE
  ?data_restituzione DATE
}
relation Pubblica (Editore 0..N, Libro 1..1)`,
  },
  {
    id: 'universita', name: 'Università', icon: '🎓', desc: 'Studenti, corsi, docenti, esami',
    keys: /universit|scuol|student|cors|esam|docent|professor|class/i,
    dsl: `entity Persona {
  *cf VARCHAR(16)
  nome
  cognome
  data_nascita DATE
}
entity Studente {
  matricola VARCHAR(10)
  anno_iscrizione INTEGER
}
entity Docente {
  ruolo
  stipendio DECIMAL(10,2)
}
entity Corso {
  *codice VARCHAR(10)
  nome
  crediti INTEGER
}
entity Dipartimento {
  *sigla VARCHAR(10)
  nome
}
relation Esame (Studente 0..N, Corso 0..N) {
  data DATE
  voto INTEGER
}
relation Insegna (Docente 0..N, Corso 1..1)
relation Afferisce (Docente 1..1, Dipartimento 1..N)
relation Dirige (Docente 0..1, Dipartimento 1..1)
isa Persona -> Studente, Docente (partial, exclusive)`,
  },
  {
    id: 'ospedale', name: 'Ospedale', icon: '🏥', desc: 'Pazienti, medici, reparti, ricoveri',
    keys: /ospedal|clinic|pazient|medic|repart|ricover|sanit/i,
    dsl: `entity Paziente {
  *cf VARCHAR(16)
  nome
  cognome
  data_nascita DATE
  +allergia
}
entity Medico {
  *matricola VARCHAR(10)
  nome
  cognome
  specializzazione
}
entity Reparto {
  *codice VARCHAR(10)
  nome
  piano INTEGER
}
entity Farmaco {
  *codice VARCHAR(20)
  nome
}
relation Ricovero (Paziente 0..N, Reparto 0..N) {
  data_ingresso DATE
  ?data_dimissione DATE
}
relation Lavora (Medico 1..1, Reparto 1..N)
relation Primario (Medico 0..1, Reparto 1..1)
relation Prescrive (Medico 0..N, Paziente 0..N, Farmaco 0..N) {
  data DATE
  dose
}`,
  },
  {
    id: 'social', name: 'Social network', icon: '💬', desc: 'Utenti, post, commenti, follower',
    keys: /social|post|comment|follow|like|amic|messagg|chat/i,
    dsl: `entity Utente {
  *id INTEGER
  username
  email
  ?bio TEXT
}
entity Post {
  *id INTEGER
  testo TEXT
  created_at TIMESTAMP
}
entity Commento {
  *id INTEGER
  testo TEXT
  created_at TIMESTAMP
}
entity Hashtag {
  *tag VARCHAR(50)
}
relation Pubblica (Utente 0..N, Post 1..1)
relation Scrive (Utente 0..N, Commento 1..1)
relation Riguarda (Commento 1..1, Post 0..N)
relation Segue (Utente:follower 0..N, Utente:seguito 0..N) {
  dal DATE
}
relation MiPiace (Utente 0..N, Post 0..N)
relation Tagga (Post 0..N, Hashtag 1..N)`,
  },
  {
    id: 'hotel', name: 'Hotel', icon: '🏨', desc: 'Camere, clienti, prenotazioni, servizi',
    keys: /hotel|albergo|camer|prenotaz|ospit|soggiorn|turism/i,
    dsl: `entity Cliente {
  *id INTEGER
  nome
  cognome
  email
  ?telefono
}
entity Camera {
  *numero INTEGER
  tipo
  piano INTEGER
  prezzo_notte DECIMAL(10,2)
}
entity Prenotazione {
  *codice VARCHAR(20)
  check_in DATE
  check_out DATE
}
entity Servizio {
  *id INTEGER
  nome
  costo DECIMAL(10,2)
}
relation Effettua (Cliente 0..N, Prenotazione 1..1)
relation Assegnata (Prenotazione 1..N, Camera 0..N)
relation Richiede (Prenotazione 0..N, Servizio 0..N) {
  quantita INTEGER
}`,
  },
];

export function templateSchema(id) {
  const t = TEMPLATES.find(t => t.id === id);
  const { schema } = parseDSL(t.dsl);
  return autoLayout(schema, { all: true });
}

/** Fallback senza AI: sceglie il template più pertinente in base al prompt */
export function offlineGenerate(prompt) {
  let best = null, score = 0;
  for (const t of TEMPLATES) {
    const s = (prompt.match(new RegExp(t.keys.source, 'gi')) || []).length;
    if (s > score) { score = s; best = t; }
  }
  if (!best) return null;
  return { schema: templateSchema(best.id), template: best };
}
