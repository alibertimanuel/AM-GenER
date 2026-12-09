// Supabase Edge Function: genera uno schema ER (nel DSL di AM-GenER) da una descrizione in linguaggio naturale.
// Deploy:  supabase functions deploy generate-er
// Segreto: supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
import Anthropic from "npm:@anthropic-ai/sdk";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SYSTEM = `Sei un esperto di progettazione concettuale di basi di dati (modello Entità-Relazione, notazione Chen).
Dalla descrizione dell'utente produci UNO schema ER scritto ESCLUSIVAMENTE in questo linguaggio, senza testo prima o dopo e senza blocchi di codice markdown:

entity NomeEntita {
  *identificatore TIPO
  attributo
  ?attributo_opzionale
  +attributo_multivalore
  composto { parte1, parte2 }
}
weak entity NomeDebole { *chiave_parziale INTEGER }
relation NomeRelazione (EntitaA 0..N, EntitaB 1..1) {
  attributo_della_relazione TIPO
}
relation Identifica (EntitaForte 0..N, NomeDebole 1..1!)
relation Ricorsiva (Persona:ruolo1 0..N, Persona:ruolo2 0..1)
isa Padre -> Figlio1, Figlio2 (total, exclusive)

Regole:
- Cardinalità ammesse: 0..1, 1..1, 0..N, 1..N. Il "!" finale marca la partecipazione identificante di un'entità debole.
- Nomi senza spazi (usa _), entità al singolare in PascalCase, attributi in snake_case. Usa la lingua della descrizione.
- Ogni entità (tranne le figlie di una isa) ha almeno un identificatore marcato con *.
- Tipi SQL opzionali dopo il nome (INTEGER, VARCHAR(n), TEXT, DATE, TIMESTAMP, BOOLEAN, DECIMAL(10,2)).
- Non mettere chiavi esterne tra gli attributi: i legami si esprimono solo con le relazioni.
- Da 3 a 12 entità, cardinalità realistiche, attributi essenziali (3-6 per entità).
- Le righe che iniziano con # sono commenti: puoi usarne al massimo una all'inizio.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  try {
    const { prompt } = await req.json();
    if (typeof prompt !== "string" || prompt.trim().length < 5) return json({ error: "Prompt mancante" }, 400);
    if (prompt.length > 4000) return json({ error: "Descrizione troppo lunga (max 4000 caratteri)" }, 400);

    const client = new Anthropic(); // legge ANTHROPIC_API_KEY dai secrets della funzione
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium" },
      system: SYSTEM,
      messages: [{ role: "user", content: prompt.trim() }],
    });

    if (response.stop_reason === "refusal") return json({ error: "Richiesta rifiutata dal modello" }, 422);

    let dsl = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    dsl = dsl.replace(/^```[a-z]*\n?/i, "").replace(/```\s*$/, "").trim();
    return json({ dsl });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) return json({ error: "Troppe richieste, riprova tra poco" }, 429);
    if (error instanceof Anthropic.AuthenticationError) return json({ error: "Chiave API Anthropic non valida" }, 500);
    if (error instanceof Anthropic.APIError) return json({ error: `Errore API (${error.status})` }, 502);
    return json({ error: String(error) }, 500);
  }
});
