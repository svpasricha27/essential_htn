import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const supabase = (supabaseUrl && supabaseKey)
  ? createClient(supabaseUrl, supabaseKey)
  : null;

export async function saveEncounter(data) {
  if (!supabase) {
    console.warn('Supabase not configured — encounter not saved');
    return null;
  }
  try {
    const { data: result, error } = await supabase
      .from('encounters')
      .insert([data])
      .select()
      .single();
    if (error) throw error;
    return result;
  } catch (err) {
    console.error('Failed to save encounter:', err);
    return null;
  }
}
