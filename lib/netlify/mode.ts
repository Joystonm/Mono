/**
 * Is there a Netlify Database to talk to?
 *
 * Netlify injects `NETLIFY_DB_URL` into every function and every server
 * runtime once the site has a database attached. The variable is the switch:
 * without it Mono behaves exactly as it does on a laptop — research in JSON
 * files on disk — and with it the database is the store.
 *
 * Nothing else has to be configured. A key you set yourself is never
 * overridden, and a deployment without a database simply never takes this
 * path.
 */
export function isNetlifyDatabaseConfigured(): boolean {
  return Boolean(process.env.NETLIFY_DB_URL?.trim());
}
