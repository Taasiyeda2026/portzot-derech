// The 19 products of the existing reels page (steps/product-reels.html).
// Images are the existing files in product-reels-images/ — never copied,
// never uploaded to Supabase. Keys must match hos_private.product_keys().
// Note: the reels code titles "food.webp" as „אביזר לאכילה” (the brief lists
// it as „תופס חטיפים”); the reels title is kept as the source of truth.
export const PRODUCTS = [
 ['stanley', 'כוס סטנלי'], ['raincoat', 'מעיל גשם'], ['rhode', 'כיסוי טלפון עם גלוס'], ['starface', 'מדבקות לפצעונים'],
 ['bangs', 'מסרק לגזירת פוני'], ['shoes', 'נעליים עם מטריות'], ['waze', 'Waze'], ['kitchen', 'אביזר למטבח'],
 ['headphones', 'אוזניות אלחוטיות'], ['noodles', 'מגן פנים לאכילת נודלס'], ['food', 'אביזר לאכילה'], ['airtag', 'AirTag'],
 ['umbrella', 'מטרייה לסמארטפון'], ['lipstick', 'שבלונה למריחת אודם'], ['moovit', 'Moovit'], ['hat', 'כובע מטרייה'],
 ['jbl', 'JBL Clip'], ['sleep', 'מתקן תמיכה לשינה בנסיעה'], ['toilet', 'מתקן לנייר טואלט'],
].map(([key, title]) => ({ key, title }));
const byKey = new Map(PRODUCTS.map(p => [p.key, p]));
export const product = key => byKey.get(key) || null;
// Only allowlisted keys become a URL; anything else yields no image at all.
export function productImage(key) {
 return byKey.has(key) ? new URL(`../product-reels-images/${key}.webp`, import.meta.url).href : null;
}

// Extra angles are optional and live only under the game folder.
// Keep the reels images unchanged and never guess an alternate path for unknown keys.
const ALTERNATE_KEYS = new Set(['umbrella', 'starface', 'food', 'kitchen', 'stanley', 'rhode', 'jbl', 'airtag', 'bangs', 'noodles']);
export function productAlternateImage(key) {
 return ALTERNATE_KEYS.has(key) && byKey.has(key)
  ? new URL(`./images/alternate/${key}-angle-02.webp`, import.meta.url).href
  : null;
}
