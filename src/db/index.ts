/**
 * There is intentionally no server database connection in the Local-First web client.
 * Browser persistence is implemented in src/lib/local-store.ts.
 * Native Android/Windows builds will use a SQLite adapter behind the same repository contract.
 */
export {};
