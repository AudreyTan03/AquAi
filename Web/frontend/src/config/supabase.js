import { createClient } from '@supabase/supabase-js'

// DEBUG: This will print to your browser console (F12)
console.log("Full Env Object:", import.meta.env); 

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_KEY

if (!supabaseUrl) {
  console.error("Vite is NOT reading your .env file! Check if it is in the correct folder.");
}

export const supabase = createClient(supabaseUrl || "", supabaseKey || "")