// ============================================================
//  AM-GenER · configurazione
//  Incolla qui i valori del tuo progetto Supabase:
//  Supabase → Project Settings → API → "Project URL" e "anon public key"
//  (la anon key è pubblica per design: la sicurezza è garantita dalle policy RLS)
//
//  Se lasci i valori vuoti il sito funziona in "modalità demo":
//  account e progetti vengono salvati solo nel browser (localStorage).
// ============================================================
export const SUPABASE_URL = 'https://dhbnkdjymzyturlkxyze.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_eDdgaEe0dvSeV0YM6zwc9Q_gb7CCMew';

// Nome della Edge Function che genera schemi ER con l'AI (opzionale)
export const AI_FUNCTION = 'generate-er';
