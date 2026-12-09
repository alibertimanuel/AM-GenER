# AM-GenER · AI-Powered ER Diagram Generator

Studio web per progettare basi di dati con il modello **Entità-Relazione** (notazione Chen):
disegna o genera con l'AI il diagramma, traducilo in **schema logico** e **SQL**
(PostgreSQL / MySQL / SQLite) e salva tutto nel tuo **cloud personale** su Supabase.

## Funzionalità

- **Account e cloud**: registrazione/login (email + password, opzionale Google/GitHub), recupero password.
  Ogni progetto viene salvato automaticamente su Supabase: rientri da qualsiasi dispositivo e ritrovi tutti i tuoi ER.
- **Dashboard**: elenco progetti con anteprima, ricerca, preferiti, rinomina, duplica, esporta, elimina.
- **Workspace** in stile IDE: Explorer con cartelle (drag & drop), tab, file `.erschema`, `.sql`, `.txt`.
- **Canvas Chen**: entità, entità deboli, relazioni (anche n-arie e ricorsive con ruoli), attributi
  (identificatori, opzionali, multivalore, composti), partecipazioni identificanti, generalizzazioni (t/p, e/o).
  Zoom, pan, selezione multipla, snap alla griglia, annulla/ripeti, duplica, auto-layout, menu contestuale.
- **Pannello Codice bidirezionale**: scrivi lo schema in un linguaggio testuale e il canvas si aggiorna (e viceversa).
- **Traduci**: schema logico + DDL SQL con chiavi esterne, tabelle ponte, attributi multivalore, gerarchie,
  vincoli circolari risolti con `ALTER TABLE`.
- **Reverse engineering**: da `CREATE TABLE` a diagramma ER (riconosce tabelle ponte ed entità deboli).
- **Genera con AI**: descrivi il dominio in italiano e ottieni il diagramma (Edge Function con Claude).
  Senza AI configurata usa il template più vicino alla richiesta.
- **Versioni**: commit di snapshot, ripristino (con backup automatico), download.
- **Export**: PNG, SVG (tema scuro/chiaro), SQL, codice `.amg`, `.erschema`, progetto completo `.amger`.
- **Palette comandi** (`Ctrl K`) e scorciatoie da tastiera.

## Struttura

```
index.html          landing page
auth.html           accesso / registrazione / recupero password
app.html            dashboard + workspace
css/                base.css (design system), landing.css, app.css
js/config.js        ← QUI vanno URL e chiave di Supabase
js/store.js         dati: Supabase oppure localStorage (modalità demo)
js/app.js           logica dell'applicazione
js/er/              canvas.js, dsl.js, translate.js, reverse.js, layout.js, templates.js
supabase/schema.sql tabelle + sicurezza (RLS)
supabase/functions/generate-er/   Edge Function per l'AI
assets/             logo e banner
```

È un sito **statico**, senza build: si può pubblicare così com'è su GitHub Pages, Netlify, Vercel, Cloudflare Pages…

## Prova in locale

Senza configurare nulla il sito parte in **modalità demo** (account e progetti salvati solo nel browser):

```powershell
python -m http.server 8080
```

poi apri http://localhost:8080 (serve un server: aprendo il file con doppio clic i moduli JS non si caricano).

## Collegare Supabase (cloud vero)

1. Crea un progetto gratuito su [supabase.com](https://supabase.com).
2. **SQL Editor → New query**: incolla tutto il contenuto di `supabase/schema.sql` e premi **Run**.
   Crea le tabelle `profiles`, `projects`, `project_versions` con le policy RLS
   (ogni utente vede e modifica solo i propri progetti).
3. **Project Settings → API**: copia *Project URL* e *anon public key* in `js/config.js`:
   ```js
   export const SUPABASE_URL = 'https://xxxx.supabase.co';
   export const SUPABASE_ANON_KEY = 'eyJhbGciOi...';
   ```
   La anon key è pubblica per design: la protezione dei dati la fanno le policy RLS.
4. **Authentication → URL Configuration**: imposta *Site URL* con l'indirizzo del tuo sito
   (es. `https://tuonome.github.io/am-gener/`) e aggiungi tra i *Redirect URLs*
   `.../app.html` e `.../auth.html` (servono per conferma email, recupero password e login social).
5. (Opzionale) **Authentication → Providers**: abilita Google e/o GitHub per i pulsanti di login social.
   Se non li abiliti, nascondi i pulsanti rimuovendo il blocco `socialWrap` in `auth.html`.

Di default Supabase chiede la **conferma email** alla registrazione: l'utente riceve un link e poi può accedere.
Puoi disattivarla in *Authentication → Providers → Email*.

## Attivare la generazione con AI (opzionale)

La chiave dell'AI resta sul server, dentro una Edge Function di Supabase:

```powershell
npm install -g supabase
supabase login
supabase link --project-ref IL_TUO_PROJECT_REF
supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
supabase functions deploy generate-er
```

La funzione usa il modello `claude-opus-5-5` e restituisce lo schema nel linguaggio del pannello Codice.
Per default Supabase richiede un utente autenticato per invocarla, quindi solo chi ha un account può usarla.

## Linguaggio del pannello Codice

```
# * identificatore   ? opzionale   + multivalore
entity Cliente {
  *id INTEGER
  nome
  ?telefono
  +email
  indirizzo { via, citta, cap }
}
weak entity Riga { *numero INTEGER }
entity Ordine { *codice; data DATE }

relation Effettua (Cliente 0..N, Ordine 1..1)
relation Contiene (Ordine 1..N, Riga 1..1!)        # ! = identificante
relation Segue (Cliente:fan 0..N, Cliente:idolo 0..N)

isa Persona -> Studente, Docente (total, exclusive)
```

## Scorciatoie

| Azione | Tasti |
|---|---|
| Selezione / Pan | `V` / `H` (o tieni premuto Spazio) |
| Entità / Relazione / Attributo | `E` / `R` / `A` |
| Collega / Generalizzazione | `C` / `G` |
| Annulla / Ripeti | `Ctrl Z` / `Ctrl Y` |
| Duplica / Elimina | `Ctrl D` / `Canc` |
| Adatta vista / Traduci | `F` / `T` |
| Salva / Comandi | `Ctrl S` / `Ctrl K` |
