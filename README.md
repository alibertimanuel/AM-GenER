<p align="center">
  <img src="assets/banner.jpg" alt="AM-GenER · AI-Powered ER Diagram Generator" width="100%" />
</p>

<h1 align="center">AM-GenER</h1>
<p align="center"><b>AI-Powered ER Diagram Generator</b> · progetta database con il modello Entità-Relazione, dal diagramma al codice SQL</p>

<p align="center">
  <a href="https://alibertimanuel.github.io/AM-GenER/"><b>🚀 Apri il sito</b></a> ·
  <a href="#funzionalità">Funzionalità</a> ·
  <a href="#come-si-usa">Come si usa</a> ·
  <a href="#installazione-e-configurazione">Installazione</a>
</p>

---

**AM-GenER** è uno studio web per progettare basi di dati con il modello **Entità-Relazione** in notazione Chen.
Disegni il diagramma (o lo fai generare da una descrizione in italiano), lo traduci in **schema logico** e
**SQL** per PostgreSQL, MySQL o SQLite, e ritrovi tutto nel tuo **cloud personale**: ogni utente ha il suo account
e vede solo i propri progetti.

## Funzionalità

| | |
|---|---|
| 👤 **Account personali** | Registrazione e accesso con email e password (su Supabase). Ognuno vede solo i propri progetti. |
| ☁️ **Cloud** | Salvataggio automatico mentre lavori: rientri da qualsiasi computer e ritrovi tutti i tuoi ER. |
| 🧩 **Canvas Chen completo** | Entità, entità deboli, relazioni (anche n-arie e ricorsive con ruoli), attributi identificatori, opzionali, multivalore e composti, gerarchie ISA (totale/parziale, esclusiva/sovrapposta). |
| ⌨️ **Pannello Codice** | Scrivi lo schema come testo e il diagramma si aggiorna, e viceversa. |
| 🔁 **Traduci** | Schema logico + `CREATE TABLE` con chiavi esterne, tabelle ponte, attributi multivalore e gerarchie. |
| ↩️ **Reverse engineering** | Incolli del codice SQL e ottieni il diagramma ER. |
| ✨ **Genera con AI** | Descrivi il dominio in italiano e ottieni il diagramma (con Claude, opzionale). |
| 🕓 **Versioni** | Commit di snapshot del progetto e ripristino con backup automatico. |
| 📤 **Export** | PNG, SVG, SQL, codice `.amg`, schema `.erschema`, progetto completo `.amger`. |
| 🌗 **Tema chiaro / scuro** | Scegli tu, oppure "automatico" come il sistema. La scelta si salva nell'account. |
| ⚡ **Comodità** | Explorer con cartelle e tab in stile IDE, palette comandi `Ctrl K`, scorciatoie, auto-layout, 6 template pronti. |

## Come si usa

1. Vai su **https://alibertimanuel.github.io/AM-GenER/** e premi **Inizia gratis** per creare il tuo account.
2. Dalla dashboard crea un **progetto vuoto**, parti da un **template** o scrivi cosa ti serve nella barra **Genera ER**.
3. Nel canvas usa la barra degli strumenti a sinistra: **Entità** (`E`), **Relazione** (`R`), **Attributo** (`A`),
   **Collega** (`C`, trascina da un'entità all'altra), **ISA** (`G`). Clicca su una cardinalità per cambiarla.
4. Premi **Traduci** (`T`) per vedere schema logico e SQL, oppure **Esporta** per scaricare immagine o codice.
5. Il progetto si salva da solo. Con **Commit** fissi una versione a cui puoi tornare.

### Linguaggio del pannello Codice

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

### Scorciatoie

| Azione | Tasti |
|---|---|
| Selezione / Pan | `V` / `H` (o tieni premuto Spazio) |
| Entità / Relazione / Attributo | `E` / `R` / `A` |
| Collega / Generalizzazione | `C` / `G` |
| Annulla / Ripeti | `Ctrl Z` / `Ctrl Y` |
| Duplica / Elimina | `Ctrl D` / `Canc` |
| Adatta vista / Traduci | `F` / `T` |
| Salva / Comandi | `Ctrl S` / `Ctrl K` |

## Installazione e configurazione

È un sito **statico**, senza build: HTML, CSS e JavaScript (moduli ES). Il backend è [Supabase](https://supabase.com).

### Struttura

```
index.html          landing page
auth.html           accesso e registrazione
app.html            dashboard + editor
css/                base.css (stile e temi), landing.css, app.css
js/config.js        URL e chiave pubblica di Supabase
js/store.js         dati: Supabase oppure localStorage (modalità demo)
js/theme.js         tema chiaro / scuro / automatico
js/app.js           logica dell'applicazione
js/er/              canvas, linguaggio, traduzione SQL, reverse engineering, layout, template
supabase/           schema del database, correzioni e funzione AI
assets/             logo e banner
```

### Prova in locale

```powershell
python -m http.server 8080
```

Poi apri http://localhost:8080. Se `js/config.js` è vuoto il sito parte in **modalità demo**:
account e progetti restano solo nel browser.

### Collegare un progetto Supabase

1. Crea un progetto gratuito su [supabase.com](https://supabase.com).
2. **SQL Editor → New query**: incolla `supabase/schema.sql` e premi **Run**. Crea le tabelle
   `profiles`, `projects` e `project_versions` con le regole RLS (ogni utente accede solo ai propri dati).
   Se il database era stato creato con una versione precedente dello schema, esegui anche
   `supabase/fix-versions-policy.sql`.
3. **Project Settings → API Keys**: copia *Project URL* e *Publishable key* in `js/config.js`.
   La chiave publishable è pubblica per design. **Non inserire mai** la secret / service_role key.
4. **Authentication → Sign In / Providers → Email**: con indirizzi istituzionali conviene disattivare
   **Confirm email**, perché le mail di conferma non arriverebbero.
5. **Authentication → URL Configuration**: imposta come *Site URL* l'indirizzo del sito.
6. (Opzionale) Abilita Google o GitHub tra i provider: i pulsanti di accesso compaiono da soli.

### Pubblicare su GitHub Pages

**Settings → Pages → Deploy from a branch → `main` / `(root)` → Save.**
Ogni `git push` su `main` aggiorna il sito in circa un minuto.

### Generazione con AI (opzionale)

La chiave dell'AI resta sul server, in una Edge Function di Supabase:

```powershell
npm install -g supabase
supabase login
supabase link --project-ref IL_TUO_PROJECT_REF
supabase secrets set ANTHROPIC_API_KEY=la-tua-chiave
supabase functions deploy generate-er
```

Senza la funzione, **Genera con AI** sceglie il template più vicino alla descrizione.

---

<p align="center">Realizzato da <b>Manuel Aliberti</b> · AM-GenER</p>
