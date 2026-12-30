/* La pagina della password. La password non viene spedita da nessuna parte: serve solo qui, per ricavare le chiavi. */
(async function () {
  const $ = (id) => document.getElementById(id), modulo = $("modulo"), campo = $("password"), avviso = $("avviso"), bottone = $("apri");
  const DENTRO = "vetrina/index.html";
  const config = () => fetch("config.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error("config " + r.status); return r.json(); });
  const di = (testo) => { avviso.textContent = testo; };

  $("mostra").addEventListener("change", (e) => { campo.type = e.target.checked ? "text" : "password"; });
  modulo.addEventListener("submit", (e) => e.preventDefault());

  if (!isSecureContext || !navigator.serviceWorker || !self.DecompressionStream) {
    di("Questo browser non può aprire la pagina. Usa Chrome, Edge, Firefox o Safari aggiornati, in una finestra normale e non in incognito."); return;
  }
  try { await navigator.serviceWorker.register("sw.js"); await navigator.serviceWorker.ready; } catch (e) {
    di("Il browser ha bloccato l'apertura. Prova in una finestra normale, non in incognito."); return;
  }

  // Chi è già entrato da poco non deve riscrivere la password.
  try { const s = await Sessione.leggi(); if (s && s.versione === (await config()).versione) { location.replace(DENTRO); return; } } catch (e) {}

  bottone.disabled = false; campo.disabled = false; campo.focus();
  modulo.addEventListener("submit", async () => {
    if (!campo.value.trim()) { di("Scrivi la password."); campo.focus(); return; }
    bottone.disabled = true; bottone.textContent = "Un momento…"; di("");
    try {
      const c = await config(), chiavi = await creaChiavi(campo.value, c);
      await apriPacco("00", chiavi, c.versione); // se si apre, la password è giusta
      await Sessione.scrivi(chiavi, c.versione); campo.value = ""; location.replace(DENTRO); return;
    } catch (errore) {
      di(errore instanceof NonValido ? "La password non è giusta. Controlla maiuscole e trattini." : "La pagina non si carica. Controlla la connessione e riprova.");
    }
    bottone.disabled = false; bottone.textContent = "Apri"; campo.select();
  });
})();
