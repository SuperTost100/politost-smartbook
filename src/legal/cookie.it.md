# Cookie policy

**Versione:** 2026-12-22

Il reader non imposta cookie. Usa solo la memoria del tuo browser, per servizi che chiedi tu: ricordare il tema, se aprire dimostrazioni e svolgimenti, dove eri arrivato e i libri che hai aperto o importato. Per questo non chiediamo il consenso e non mostriamo un banner.

## Memoria del browser

Nessuna di queste chiavi arriva al server o traccia la navigazione fra siti.

**`politost-theme`.** Chiave in localStorage, valore `light` o `dark`. La scriviamo solo quando usi il pulsante del tema. Finché non lo usi, il reader segue il tema del sistema.

**`politost-folds`.** Chiave in localStorage, valore `open` o `closed`. La scriviamo solo quando cambi l'impostazione "Dimostrazioni e svolgimenti", per aprire i capitoli con dimostrazioni e svolgimenti aperti o chiusi come hai scelto. Finché non la cambi, sono chiusi.

**`politost-last-read`.** Chiave in localStorage. Per ogni libro aperto salva l'ultimo capitolo letto, con numero e titolo, e, se avevi superato il primo paragrafo, anche il paragrafo a cui eri arrivato, sempre con numero e titolo. Salva inoltre quanto del capitolo hai letto e quando, così la home può proporti «Riprendi» partendo dal libro letto per ultimo. Resta sul browser e non arriva al server. «Rimuovi da questo dispositivo» cancella anche la posizione di quel libro.

**`pwa-install-snooze-until`.** Se chiudi l'avviso di installazione sul telefono, salviamo fino a quando non mostrarlo di nuovo. L'intervallo è 14 giorni.

**`politost-print-formulas`.** Chiave in localStorage, usata dalla pagina di stampa. La prima volta che apri l'anteprima, se serve, misuriamo quanti millisecondi impiega il dispositivo a impaginare alcune formule e salviamo quel numero con la versione del metodo di misura, così sappiamo se stampare le formule nel modo «Migliore» o in quello «Veloce». Se scegli tu uno dei due modi, salviamo anche la tua scelta, che vale per tutti i libri su quel browser. Resta sul browser e non arriva al server.

**`politost-print-pdf`.** Chiave in localStorage, usata dalla pagina di stampa. Alcuni browser, per esempio quelli integrati in altre app sul telefono, non aprono la finestra di stampa. Se dopo «Stampa» la finestra non compare, salviamo il valore `1`, così le volte successive il pulsante prepara subito un PDF e apre la condivisione, da cui puoi stamparlo. Se in seguito il browser apre la finestra di stampa, cancelliamo la chiave. Resta sul browser e non arriva al server.

**`politost-scroll-anchors`.** Chiave in sessionStorage. Per ogni pagina della cronologia della scheda salva il paragrafo che avevi in cima allo schermo, così tornando indietro, andando avanti o ricaricando ritrovi lo stesso punto del capitolo. Tiene al massimo le ultime 100 pagine e dura quanto la sessione della scheda: di solito sparisce quando la chiudi, ma il browser può ripristinarla se riapri la scheda chiusa.

**`ptsb-print-options`.** Chiave in sessionStorage. Per ogni libro salva le opzioni che hai scelto nell'anteprima di stampa, per esempio i capitoli e le soluzioni, così riaprendo l'anteprima le ritrovi. Come la chiave precedente, dura quanto la sessione della scheda.

**IndexedDB `politost-smartbook`.** Contiene due cose. I file `.ptsb` che importi, che restano finché usi «Rimuovi da questo dispositivo». Le copie dei libri del catalogo che hai aperto, una per libro, così si riaprono senza rete. Quando esce una versione nuova di un libro, la copia vecchia viene sostituita.

**Cache `smartbook-…`.** Un service worker tiene in cache la struttura dell'app, le icone, il manifest e i file del reader che hai già aperto, per aprire il reader anche senza rete. Il nome finisce con il codice della versione del reader, per esempio `smartbook-6f1f58593aaf`. Restano solo le cache delle ultime due versioni: quando ne esce una nuova, quelle più vecchie vengono cancellate.

## Analitici

Nessuno. Non carichiamo Google Analytics, Matomo, Cloudflare Web Analytics o altri strumenti di statistica. Se un giorno li aggiungessimo, chiederemmo prima il consenso.

## Cloudflare

Cloudflare, che ospita il sito, può impostare un cookie tecnico come `__cf_bm` o `cf_clearance` se deve distinguere persone e traffico automatico, per esempio durante un attacco. Serve solo alla sicurezza del sito e non lo usiamo noi. I dettagli sono nella [cookie policy di Cloudflare](https://www.cloudflare.com/cookie-policy/).

## Come cancellare

Per togliere un solo libro usa «Rimuovi da questo dispositivo» sulla sua scheda. Per togliere tutto, cancella i dati del sito dalle impostazioni del browser: spariscono anche i libri importati.

Il resto dell'informativa è nella pagina [privacy](/privacy).
