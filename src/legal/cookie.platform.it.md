# Cookie policy

**Versione:** 2026-12-22

PoliTost Smartbook usa un cookie di sessione e, sul tuo browser, alcune chiavi di memoria locale. Non usiamo cookie di profilazione o di statistica.

Tutto quello che segue serve a un servizio che chiedi tu: accedere, ricordare il tema che hai scelto e dove eri arrivato, tenere i libri che importi. Per questo non chiediamo il consenso e non mostriamo un banner.

## Necessari

Senza questi elementi il login non funziona.

**`politost_auth`.** Cookie httpOnly, SameSite Lax. Contiene il token di sessione. Se il sito è in HTTPS il cookie è marcato Secure. Dura quanto impostato sul server. In sviluppo il valore predefinito è 7 giorni. In produzione la durata è più breve di 7 giorni. Si cancella anche con «Esci».

## Preferenze e memoria del browser

Non sono cookie e non tracciano la navigazione fra siti.

**`politost-theme`.** Chiave in localStorage, valore `light` o `dark`. La scriviamo solo quando usi il pulsante del tema, per riaprire il reader con la stessa scelta. Finché non lo usi, il reader segue il tema del sistema.

**`politost-folds`.** Chiave in localStorage, valore `open` o `closed`. La scriviamo solo quando cambi l'impostazione "Dimostrazioni e svolgimenti", per aprire i capitoli con dimostrazioni e svolgimenti aperti o chiusi come hai scelto. Finché non la cambi, sono chiusi.

**`pwa-install-snooze-until`.** Se chiudi l'avviso di installazione sul telefono, salviamo fino a quando non mostrarlo di nuovo. L'intervallo è 14 giorni. Serve solo a non ripetere l'avviso.

**`politost-print-formulas`.** Chiave in localStorage, usata dalla pagina di stampa. La prima volta che apri l'anteprima, se serve, misuriamo quanti millisecondi impiega il dispositivo a impaginare alcune formule e salviamo quel numero con la versione del metodo di misura, così sappiamo se stampare le formule nel modo «Migliore» o in quello «Veloce». Se scegli tu uno dei due modi, salviamo anche la tua scelta, che vale per tutti i libri su quel browser. Resta sul browser e non arriva al server.

**`politost-last-read`.** Chiave in localStorage. Per ogni libro aperto su quel browser salva l'ultimo capitolo letto, con numero e titolo, e, se avevi superato il primo paragrafo, anche il paragrafo a cui eri arrivato, sempre con numero e titolo. Salva inoltre quanto del capitolo hai letto e quando, così la home può proporti «Riprendi» partendo dal libro letto per ultimo. Resta sul browser e non arriva al server. «Rimuovi da questo dispositivo» cancella la posizione di quel libro. «Esci» cancella le posizioni di tutti i libri, così chi usa il browser dopo di te non vede dove eri arrivato.

**`politost-print-pdf`.** Chiave in localStorage, usata dalla pagina di stampa. Alcuni browser, per esempio quelli integrati in altre app sul telefono, non aprono la finestra di stampa. Se dopo «Stampa» la finestra non compare, salviamo il valore `1`, così le volte successive il pulsante prepara subito un PDF e apre la condivisione, da cui puoi stamparlo. Se in seguito il browser apre la finestra di stampa, cancelliamo la chiave. Resta sul browser e non arriva al server.

**`politost-scroll-anchors`.** Chiave in sessionStorage. Per ogni pagina della cronologia della scheda salva il paragrafo che avevi in cima allo schermo, così tornando indietro, andando avanti o ricaricando ritrovi lo stesso punto del capitolo. Tiene al massimo le ultime 100 pagine e dura quanto la sessione della scheda: di solito sparisce quando la chiudi, ma il browser può ripristinarla se riapri la scheda chiusa.

**`ptsb-print-options`.** Chiave in sessionStorage. Per ogni libro salva le opzioni che hai scelto nell'anteprima di stampa, per esempio i capitoli e le soluzioni, così riaprendo l'anteprima le ritrovi. Come la chiave precedente, dura quanto la sessione della scheda.

**`politost-oauth-next`.** Chiave in sessionStorage. Quando usi «Accedi con Google» salva la pagina del reader da cui sei partito, per riportarti lì al ritorno. La cancelliamo appena la leggiamo.

**IndexedDB `politost-smartbook`.** Contiene i file `.ptsb` che importi. Restano su quel browser. «Rimuovi da questo dispositivo» cancella un libro. Uscendo dall'account cancelliamo le copie collegate al tuo utente.

**Cache `smartbook-…`.** Nelle build di produzione un service worker tiene in cache la shell dell'app, icone, manifest e i file del reader che hai già aperto, per riaprire il reader se la rete manca. Il nome finisce con il codice della versione del reader, e restano solo le cache delle ultime due versioni: quando ne esce una nuova, quelle più vecchie vengono cancellate. Non mette in cache le chiamate a `/api`, `/auth` o `/users`, e non è un profilo di lettura.

## Analitici

Nessuno. In questa versione non carichiamo Matomo, Google Analytics o altri strumenti di statistica. Se un giorno li aggiungessimo, chiederemmo prima il consenso.

## Terze parti

Il cookie di sessione e la memoria locale sono di questo sito. Non impostiamo cookie di Google, Cloudflare o altri per pubblicità o statistica.

Se usi «Accedi con Google», il passaggio avviene sul dominio di Google, che può impostare cookie propri secondo la sua [informativa](https://policies.google.com/privacy). Al ritorno su PoliTost Smartbook vale di nuovo questa pagina.

## Come cambiare scelta

Per tornare al tema del sistema, o togliere ogni dato locale, cancella i dati del sito dalle impostazioni del browser. Cancellare i dati del sito toglie anche i libri importati su quel browser.

Per chiudere la sessione usa «Esci». Quello cancella `politost_auth` e `politost-last-read`. Non cancella da solo i libri importati di altri account sullo stesso browser. I libri del tuo utente sì, all'uscita.

L'informativa sui dati che escono dal browser è la [privacy](/privacy).
