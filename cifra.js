/* Chiave, sessione e apertura dei pacchi. Lo usano sia la pagina della password (apri.js) sia sw.js.
   Un pacco: 16 byte di IV, 32 di firma HMAC-SHA256, poi i dati in AES-256-CBC. Dentro, compressi con gzip: lunghezza dell'elenco, elenco dei file, file.
   La firma copre anche il nome del pacco e si controlla prima di aprire: password sbagliata o file cambiato danno lo stesso errore. */

const DURATA = 12 * 60 * 60 * 1000; // dopo 12 ore si chiede di nuovo la password
class NonValido extends Error {}

const daBase64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));

async function creaChiavi(password, config) {
  const testo = new TextEncoder().encode(password.trim().normalize("NFKC"));
  const base = await crypto.subtle.importKey("raw", testo, "PBKDF2", false, ["deriveBits"]);
  const bit = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: daBase64(config.sale), iterations: config.giri }, base, 512);
  return { // non esportabili: nemmeno questa pagina può rileggerle
    apre: await crypto.subtle.importKey("raw", bit.slice(0, 32), "AES-CBC", false, ["decrypt"]),
    controlla: await crypto.subtle.importKey("raw", bit.slice(32), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]),
  };
}

/* Restituisce una Map: percorso del file → contenuto. */
async function apriPacco(nome, chiavi, versione) {
  const risposta = await fetch(new URL(`dati/${nome}.bin?v=${versione}`, self.registration ? registration.scope : location.href));
  if (!risposta.ok) throw new Error(`Pacco ${nome}: errore ${risposta.status}`);
  const tutto = new Uint8Array(await risposta.arrayBuffer()), iv = tutto.subarray(0, 16), firma = tutto.subarray(16, 48), dati = tutto.subarray(48);
  const etichetta = new TextEncoder().encode(nome + "\0"), firmato = new Uint8Array(etichetta.length + 16 + dati.length);
  firmato.set(etichetta); firmato.set(iv, etichetta.length); firmato.set(dati, etichetta.length + 16);
  if (!await crypto.subtle.verify("HMAC", chiavi.controlla, firma, firmato)) throw new NonValido("Password sbagliata o pacco cambiato");
  const compresso = await crypto.subtle.decrypt({ name: "AES-CBC", iv }, chiavi.apre, dati);
  const b = new Uint8Array(await new Response(new Blob([compresso]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  const lungo = new DataView(b.buffer).getUint32(0, true), elenco = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + lungo)));
  return new Map(elenco.map((f) => [f.nome, b.subarray(4 + lungo + f.da, 4 + lungo + f.da + f.byte)]));
}

/* La sessione: le chiavi, non la password. Sta nel browser di chi è entrato. */
const Sessione = (() => {
  // Più siti possono stare sotto lo stesso indirizzo: il nome comprende la cartella.
  const nome = "accesso " + new URL(self.registration ? registration.scope : ".", location.href).pathname;
  const archivio = () => new Promise((si, no) => { const r = indexedDB.open(nome, 1); r.onupgradeneeded = () => r.result.createObjectStore("s"); r.onsuccess = () => si(r.result); r.onerror = () => no(r.error); });
  async function fai(modo, azione) {
    const db = await archivio();
    try { return await new Promise((si, no) => { const t = db.transaction("s", modo), r = azione(t.objectStore("s")); t.oncomplete = () => si(r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); }
  }
  return {
    async leggi() { const s = await fai("readonly", (a) => a.get("ora")); return s && s.fino > Date.now() ? s : null; },
    scrivi: (chiavi, versione) => fai("readwrite", (a) => a.put({ chiavi, versione, fino: Date.now() + DURATA }, "ora")),
    chiudi: () => fai("readwrite", (a) => a.delete("ora")),
  };
})();
