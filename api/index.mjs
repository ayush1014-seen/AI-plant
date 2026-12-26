let modPromise = null;

export default async function handler(req, res) {
  try {
    if (!modPromise) modPromise = import("./_app.mjs");
    const mod = await modPromise;
    return await mod.default(req, res);
  } catch (err) {
    console.error("Vercel function error:", err);
    res.statusCode = 500;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ error: err instanceof Error ? err.stack || err.message : String(err) }));
  }
}
