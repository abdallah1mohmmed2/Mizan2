/** Local-first application health endpoint. No remote database is required. */
export const dynamic = "force-static";

export function GET() {
  return Response.json({ ok: true, mode: "local-first", storage: "browser-indexeddb" });
}
