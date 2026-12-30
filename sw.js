/* Sul server la cartella "vetrina/" non esiste. Quando il browser chiede un suo file, questo script apre il pacco giusto e risponde al posto del server.
   I file aperti restano solo in memoria. Senza una sessione valida si torna alla pagina della password. */
importScripts("cifra.js");

const RADICE = new URL("vetrina/", registration.scope);
const TIPI = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", json: "application/json", svg: "image/svg+xml", jpg: "image/jpeg", png: "image/png", txt: "text/plain; charset=utf-8" };
let aperti = new Map(), versioneAperta = null; // pacchi già aperti

addEventListener("install", () => skipWaiting());
addEventListener("activate", (e) => e.waitUntil(clients.claim()));
addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (u.origin === RADICE.origin && u.pathname.startsWith(RADICE.pathname)) e.respondWith(servi(e.request, u));
});

function pacco(nome, sessione) {
  if (versioneAperta !== sessione.versione) { aperti = new Map(); versioneAperta = sessione.versione; }
  if (!aperti.has(nome)) { const p = apriPacco(nome, sessione.chiavi, sessione.versione); aperti.set(nome, p); p.catch(() => aperti.delete(nome)); }
  return aperti.get(nome);
}

const fuori = (richiesta) => (richiesta.mode === "navigate" ? Response.redirect(registration.scope) : new Response("", { status: 401 }));

async function servi(richiesta, u) {
  const sessione = await Sessione.leggi();
  if (!sessione) { aperti = new Map(); return fuori(richiesta); }
  try {
    let percorso = decodeURIComponent(u.pathname.slice(RADICE.pathname.length));
    if (!percorso || percorso.endsWith("/")) percorso += "index.html";
    const indice = JSON.parse(new TextDecoder().decode((await pacco("00", sessione)).get("indice.json")));
    if (!Object.hasOwn(indice, percorso)) return new Response("File non trovato", { status: 404 });
    const contenuto = (await pacco(indice[percorso], sessione)).get(percorso);
    return new Response(contenuto, { headers: { "Content-Type": TIPI[percorso.split(".").pop()] || "application/octet-stream", "Cache-Control": "no-store" } });
  } catch (errore) {
    if (errore instanceof NonValido) { await Sessione.chiudi(); return fuori(richiesta); } // il sito è stato ripubblicato, forse con un'altra password
    return new Response("Il contenuto non si carica. Controlla la connessione e ricarica la pagina.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
