/**
 * The form a merchant's name is matched in: lowercase, without punctuation, accents on Latin letters or store
 * numbers, so that "STARBUCKS #1234" and "Starbucks" are one merchant.
 */

// "#1234", "no. 12", "store 042", "branch 7"
const NUMBERED_STORE = /#\s*\d+|\b(?:store|shop|branch|tienda|sucursal|no\.?|nro\.?|n°)\s*#?\s*\d+/gu;
// A long number left at the end is a store or terminal id. Short ones belong to names, as in "Studio 54".
const TRAILING_NUMBERS = /(?:\s\d{3,})+$/u;
// Only Latin letters lose their accents: in other scripts the marks change the word.
const LATIN_ACCENTS = /(\p{Script=Latin})[\u0300-\u036f]+/gu;

function words(text: string): string {
  return text
    .replace(/['’]/gu, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
}

/** Null when nothing is left to match on. */
export function normalizeMerchant(merchant: string): string | null {
  const text = merchant.normalize('NFD').replace(LATIN_ACCENTS, '$1').normalize('NFC').toLowerCase();
  const withoutNumbers = words(text.replace(NUMBERED_STORE, ' ')).replace(TRAILING_NUMBERS, '');
  // A name that is only a number, such as a shop called "1850", is kept as it is.
  return withoutNumbers || words(text) || null;
}
