import { createClient } from '@supabase/supabase-js';

// Access environment variables
const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseApiKey = process.env.SUPABASE_API_KEY || '';

const supabase = createClient(supabaseUrl, supabaseApiKey);

// Test the connection
// Note: This will only work if the environment variables are correctly configured
if (supabaseUrl && supabaseApiKey) {
  supabase
    .from('your_table') // Replace with your actual table name
    .select('*')
    .limit(1)
    .then(({ data, error }) => {
      if (error) {
        console.error('Supabase connection error:', error.message);
      } else {
        console.log('Supabase connected successfully:', data);
      }
    })
    .catch(err => {
      console.error('Supabase unexpected error:', err);
    });
} else {
  console.warn('Supabase URL or API Key missing. Please check your .env file.');
}

export default supabase;
