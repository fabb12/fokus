# Fokus ⏱️

**Un timer in stile Pomodoro per concentrarti su _una sola attività_ alla volta, con le pause già pianificate. Non si limita a misurare il tempo: ti aiuta a lavorare meglio dentro quel tempo.**

Scrivi su cosa stai lavorando e cosa vuoi aver finito, premi *Inizia* e guarda il cerchio svuotarsi. Se ti viene in mente altro lo annoti e torni al compito. A fine sessione dici com’è andata e dove ti sei fermato; in pausa fai una mini‑routine per il corpo e ritrovi le cose annotate; prima di ripartire Fokus ti ricorda da dove riprendere. Col tempo impara il *tuo* ritmo.

![Fokus](assets/icon.svg)

## Funzionalità

- **Tempo sempre visibile**: quadrante grande con anello e tacche che si svuotano, barra di avanzamento in cima alla pagina, conto alla rovescia nel titolo della scheda e **favicon animata** con il progresso.
- **Una sola attività**: un campo “Su cosa ti concentri adesso?” ti tiene sul compito e finisce nelle statistiche.
- **Pause pianificate** sul tempo medio di concentrazione, con 3 ritmi pronti:
  | Preset | Focus | Pausa breve | Pausa lunga | Pausa lunga ogni |
  |---|---|---|---|---|
  | Classico | 25 min | 5 min | 15 min | 4 sessioni |
  | Deep work | 50 min | 10 min | 20 min | 3 sessioni |
  | Flow 90 | 90 min | 20 min | 30 min | 2 sessioni |
  Oppure durate personalizzate.
- **Respiro guidato** durante le pause (4 s inspira, 4 s espira) e suggerimenti per staccare davvero.
- **8 stili del timer**, scelti in *Impostazioni → Stile del timer* o con il tasto `V`: dal più minimale al più creativo, fino alle scene 3D — *Essenziale* (una linea sottile), *Anello* (l’originale con le tacche), *Segmenti* (60 barre che si spengono), *Orbite* (un pianeta segna i secondi, una luna gira veloce), *Liquido* (un’ampolla che si svuota, con le onde e le bollicine) e *Fioritura* (12 petali che si chiudono col passare del tempo). Ogni stile ha animazioni proprie: scintille che si staccano dal punto dell'anello, un'onda di luce lungo i segmenti, stelle cadenti e polvere di cometa, bolle, riflessi e onde nel liquido (che ondeggia se sposti il tempo), petali che ondeggiano e cadono quando si chiudono. Tutto segue i colori del tema e si ferma con l'impostazione di sistema “riduci movimento” (ma un tocco sul quadrante fa sempre reagire la grafica).
- **2 quadranti 3D realistici**, disegnati in tempo reale sulla scheda grafica (WebGL, nessuna libreria e nessuna immagine):
  - *Clessidra*: vetro, legno e sabbia che scende davvero, con il livello calcolato sul volume dei bulbi.
  - *Ampolla*: una sfera di vetro con un liquido luminoso che cala piano, con rifrazione, caustiche, bollicine e un’ombra colorata; se sposti il tempo il liquido ondeggia.

  La risoluzione si adatta da sola alla potenza del dispositivo e, a timer fermo, le scene vanno a mezzo ritmo per risparmiare batteria. Se il browser non supporta WebGL questi stili non compaiono.
- **La grafica interagisce con le cifre dell’ora.** Le cifre vengono ridisegnate in una texture nascosta (`glyphs.js`), così la scena conosce la loro forma:
  - *Liquido* e *Ampolla*: l’ora è immersa nel liquido. Sotto il pelo le cifre ondeggiano, si ingrandiscono e prendono il colore del liquido, con caustiche e bollicine attaccate ai bordi. La superficie si arrampica lungo le cifre e si calma attorno a loro, le bollicine le scansano e, quando il livello scende, le cifre riemergono bagnate, con le gocce.
  - *Clessidra*: la sabbia già scesa si posa sui bordi superiori delle cifre, sempre più spessa, e qualche granello scivola giù.
  - *Anello* e *Segmenti*: la testa dell’anello lancia scintille che rimbalzano sulle cifre e le fanno luccicare, e illumina il lato delle cifre rivolto verso di lei (come la cometa in *Orbite*).
  - *Fioritura*: i petali cadono, si posano sulle cifre e dopo un po’ scivolano giù; il polline ci rimbalza sopra.
  - *Orbite*: le stelle cadenti lasciano un luccichio quando passano sulle cifre.
- **Il quadrante segue il suono d’ambiente**, con qualunque stile: col *Nevischio* cade la neve, che si posa sul bordo superiore delle cifre e si accumula piano; quando una cifra cambia, la neve sopra scivola giù, e quando smetti si scioglie. Nel *Liquido* e nell’*Ampolla* i fiocchi si sciolgono sul pelo del liquido. Con *Foglie e canneto* cadono foglie secche che girano nell’aria, si posano sulle cifre e dopo un po’ scivolano via. Un tocco scuote la neve dalle cifre e fa volare le foglie posate.
- **Sposta il tempo quando vuoi, ma non per sbaglio**: **doppio tocco (o doppio clic) sul quadrante** per entrare in *modifica del tempo*; l’anello si illumina e puoi **trascinarlo** per impostare il tempo che resta, a scatti di un minuto, anche a sessione avviata. Si esce con un altro doppio tocco, con `Esc`, toccando fuori dal quadrante o dopo 6 secondi senza toccarlo. Un tocco singolo non cambia mai il tempo. Da tastiera, `+` e `−` aggiungono o tolgono un minuto. Le statistiche contano solo il tempo davvero trascorso.
- **Una grafica che si tocca**: un tocco, o un dito che scorre sul quadrante, fa reagire ogni stile come un oggetto vero. Il *Liquido* si muove davvero sotto il dito: dove lo tocchi la superficie si affossa e partono due onde che corrono verso le pareti del vetro, ci rimbalzano e si calmano piano (il volume resta lo stesso); trascinando il dito nel liquido lo spingi davanti a te, e vicino alla superficie te la tiri dietro su e giù. Intanto schizzano goccioline che ricadono sulle onde, si allargano cerchi e dentro parte un’onda che piega la luce e fa salire bollicine. L’*Ampolla* fa lo stesso, ondeggia e fa bolle, la *Clessidra* gira su se stessa dal lato in cui la spingi e perde qualche granello di sabbia. Nella *Fioritura* i petali vicini al dito si piegano e oscillano, e uno si stacca. Nelle *Orbite* pianeta e luna fanno un giro in più e tornano al loro posto, con polvere di stelle e una stella cadente. Nei *Segmenti* un lampo fa il giro delle barre. *Anello* ed *Essenziale* mandano scintille e un’onda di luce.
- **Segue il telefono**: su telefono e tablet il quadrante usa giroscopio e accelerometro. Nel *Liquido* e nell’*Ampolla* il pelo del liquido resta orizzontale quando inclini il telefono (con il volume giusto), ci arriva con un po’ d’inerzia e sciaborda se lo scuoti; bolle e goccioline seguono il basso vero. La *Clessidra* gira con uno scossone e i granelli cadono verso il basso vero, nella *Fioritura* i petali pendono verso terra e quelli che cadono seguono la gravità, nelle *Orbite* il cielo stellato si sposta appena, in prospettiva. Su iPhone/iPad il permesso viene chiesto al primo tocco sul quadrante; con “riduci movimento” niente ondeggiamenti né scossoni.
- **Tutto in una schermata**: al 100% di zoom la pagina si adatta all’altezza della finestra senza barra di scorrimento. Il quadrante si ridimensiona e, solo sugli schermi più bassi, si nascondono gli accessori (scorciatoie, consiglio, etichette; in pausa resta visibile solo l’esercizio in corso). Lo scorrimento torna solo se ingrandisci molto.
- **Temi colore** (*Impostazioni → Tema colori* o tasto `T`): Aurora, Tramonto, Oceano, Foresta, Neon, Brace, Pastello, Notte dorata, Monocromo, oppure **Personalizzato**, con la sfumatura di ogni fase e lo sfondo scelti con il selettore colore.
- **Modalità zen** a schermo intero: restano solo il tempo e l’attività.
- **Campanelle registrate** (generate con ElevenLabs: una nota chiara all’avvio, un rintocco grave in pausa, un arpeggio che sale a fine focus, una campana tibetana a fine pausa) e **notifiche** del browser quando sei su un’altra scheda.
- **Statistiche**: sessioni e minuti di oggi, giorni consecutivi, grafico degli ultimi 7 giorni, tempo per attività.
- Lo schermo **non si spegne** mentre il timer scorre (Screen Wake Lock, dove supportato).
- Timer **preciso anche in background** (calcolato sull’orario di fine) e **ripristinato** se ricarichi la pagina.
- I colori cambiano con la fase: viola/rosa per il focus, azzurro per la pausa breve, verde per la pausa lunga.
- Nessun account, nessun server: tutto resta nel `localStorage` del tuo browser (e, se vuoi, in un tuo repository GitHub).

### Cosa lo rende diverso

- **La lista di oggi** (`L`, o la riga «Oggi» sotto l’attività): scrivi le 3–5 cose che vuoi chiudere oggi. Per ognuna Fokus **stima quanti focus servono**, guardando quante sessioni ti sono servite in passato per finire la stessa attività (o, se è nuova, un’attività qualsiasi); puoi correggere la stima con − e +. I pallini mostrano i focus fatti e quelli che mancano, e in cima vedi quanti focus restano, quanto tempo serve con le pause e **a che ora finiresti**. Tocca un’attività per lavorarci. A fine focus, se l’attività è in lista, un tocco su **«✓ Fatta, passa a …»** la chiude e ti porta alla successiva (succede anche scegliendo ✓ Fatto). Il giorno dopo le attività finite spariscono, quelle aperte restano con l’etichetta «da ieri».

- **Obiettivo e verifica**: oltre all’attività scrivi *cosa vuoi aver fatto alla fine* (es. «finita la bozza»). Quando il cerchio si chiude rispondi con un clic: ✓ fatto, ◐ in parte, ✕ no. Le statistiche misurano i **risultati**, non solo i minuti.
- **Taccuino delle distrazioni** (`D`): un pensiero ti distrae? Lo scrivi in una riga e torni al lavoro. Durante il focus il taccuino resta nascosto; in pausa lo ritrovi e decidi: fatto, più tardi o elimina. Il numero di distrazioni finisce nello storico.
- **Restare sul progetto** (*Impostazioni → Restare sul progetto*, attivo di default):
  - *Progetto principale*: indichi il progetto su cui vuoi restare. Accanto all’obiettivo compare un’etichetta (◆ nome del progetto; «?» se non hai ancora detto se l’attività ne fa parte, «fuori» se non ne fa parte); la prima volta che avvii un focus su un’attività nuova Fokus te lo chiede e poi se lo ricorda (un clic sull’etichetta per cambiare). Se non scrivi nessuna attività, si lavora al progetto principale.
  - *Controlli durante il focus*: in momenti a caso, circa ogni 15 minuti (regolabile), Fokus ti mostra il tuo **obiettivo** e chiede solo «**Sei concentrato?**»: rispondi **Sì** o **No** con un tocco; senza risposta entro 2 minuti conta come «nessuna risposta». Se sei su un’altra finestra arriva una notifica (il permesso viene chiesto quando li attivi). Il primo controllo arriva presto, tra 2 e 6 minuti dall’avvio, e mai negli ultimi 2 minuti.
  - Appena attivi i controlli, Fokus ti dice quando arriverà il primo; con **Prova un controllo** ne vedi subito uno di prova (non viene contato). Durante il focus il chip con l’occhio, accanto all’obiettivo, ricorda che i controlli sono attivi; cliccalo per un controllo immediato.
  - Nelle statistiche: minuti di oggi sul progetto, quota del focus dedicata al progetto e percentuale di «ci sono» ai controlli. Nello storico ogni sessione mostra progetto, controlli e il **diario dei controlli**: minuto per minuto, se eri concentrato.

  Una pagina web non può vedere quali app o siti stai usando: i controlli si basano sulla tua risposta onesta, che è proprio ciò che ti riporta al compito.
- **Nota di ripartenza**: a fine sessione scrivi dove ti sei fermato. La nota resta sotto l’attività e **ricompare negli ultimi 30 secondi di pausa**, così riparti subito.
- **Ritmo su misura**: Fokus analizza le sessioni degli ultimi 30 giorni per fascia oraria (mattina, pomeriggio, sera, notte). Se arrivi in fondo quasi sempre ti propone di allungare, se ti fermi spesso di accorciare. Con il **ritmo adattivo** la durata viene applicata da sola.
- **Mappa dell’energia**: una griglia giorno × ora delle ultime 8 settimane mostra quando ti concentri meglio, con il consiglio della finestra di 2 ore più produttiva.
- **Pausa attiva**: invece di un generico «fai una pausa», una mini‑routine (occhi, collo, spalle, alzarsi, bere, respirare…) scelta in base alla durata della pausa e a **quanto sei stato seduto**, che avanza da sola con il timer.
- **Focus insieme**: crei un link e chi lo apre lavora con il tuo stesso ritmo, con focus e pause che iniziano insieme (*body doubling* a distanza). Non serve un server: il timer è calcolato dallo stesso orario di partenza contenuto nel link.
- **35 suoni d’ambiente**, divisi per famiglia: *rumori colorati* (brown, pink, white noise), *natura* (pioggia costante, temporale lontano, onde del mare, cascata, cicale, prato d’estate con insetti lontani, foglie secche e canneto, mare sui sassi, nevischio, ruscello, subacqueo, camino, canto delle balene), *macchine* (ventola industriale, condizionatore d’albergo, server room, generatore elettrico, phon), *luoghi* (biblioteca, bar tranquillo, lavanderia, doccia calda, acquario), *in viaggio* (cabina d’aereo, treno, auto in autostrada, autobus, nave da crociera, sala motori, pioggia in auto) e *atmosfere* (ambient drone, campane tibetane).
  - I suoni reali sono **registrazioni realistiche** generate con ElevenLabs (2–3 registrazioni diverse da 15 s per suono, in `audio/ambient/`), **senza effetto loop**: il player non ripete mai un file in giro, ma lo “intreccia” prendendo ogni volta un pezzo a caso (registrazione, punto di partenza, durata da 6 a 12 s e, per acqua, fuoco e pioggia, velocità ±3%) e lo sovrappone al precedente con una dissolvenza lunga a potenza costante, mai due volte di fila dalla stessa registrazione né dallo stesso punto. Il volume “respira” di ±1 dB e un limitatore ferma i rari picchi (scoppi del camino, schizzi). Tutte le registrazioni sono allo stesso volume percepito. Nel *temporale lontano* la pioggia fa da fondo e ogni 12–35 s un tuono registrato rotola in lontananza, rallentato a caso per sembrare più grave e distante.
  - Il canto delle balene e le campane tibetane sono **eventi**: i richiami e i rintocchi arrivano in momenti casuali, ognuno con volume, posizione e intonazione un po’ diversi (le campane si sovrappongono mentre le precedenti risuonano ancora).
  - I rumori colorati e il drone sono calcolati in tempo reale in un AudioWorklet, campione per campione. La stessa sintesi (con voci a formanti per bar e biblioteca) fa da riserva per tutti i suoni quando i file non si possono caricare, per esempio aprendo la pagina dal disco.
  - I file si scaricano solo quando scegli un suono e poi restano in cache, anche offline. Partono con il focus, volume regolabile, opzionali anche in pausa.
- **Obiettivo giornaliero** di sessioni, con barra di avanzamento.

### Storico e salvataggio su GitHub

- **Storico completo** di ogni sessione (anche quelle interrotte): orario, attività, obiettivo, esito, nota, pause, distrazioni. Si può cercare per parola.
- **Backup**: esporta e importa tutto in un file JSON.
- **GitHub**: in *Impostazioni → I tuoi dati* colleghi un tuo repository (meglio privato) con un *fine‑grained token* che ha solo il permesso *Contents: Read and write* su quel repository. Fokus salva un file al mese:
  ```
  fokus-data/
  ├── index.json               # metadati
  ├── sessions-2026-11.json
  └── sessions-2026-12.json
  ```
  Ogni salvataggio è un commit, quindi hai anche la cronologia completa. La sincronizzazione è bidirezionale: puoi usare Fokus su più computer e lo storico si unisce senza perdere nulla. Il token resta solo nel tuo browser e viene inviato soltanto a `api.github.com`.
- **Funziona offline** (service worker) ed è **installabile come app** (PWA) su computer, Android e iPhone. Quando il browser lo permette compare in alto un piccolo pulsante **Installa**; su iPhone/iPad spiega come fare da Safari (Condividi → «Aggiungi alla schermata Home»). Se Fokus è già installata il pulsante non compare. L'installazione richiede che la pagina sia servita in https (per esempio con GitHub Pages), non aperta da file.

### Scorciatoie da tastiera

| Tasto | Azione |
|---|---|
| `Spazio` | Avvia / pausa |
| `R` | Ricomincia la fase |
| `S` | Passa alla fase successiva |
| `Z` | Modalità zen (Esc per uscire) |
| `D` | Annota una distrazione |
| `A` | Suoni d’ambiente |
| `V` | Cambia stile del timer |
| `T` | Cambia tema colori |
| `+` / `−` | Aggiungi / togli un minuto |
| `1` `2` `3` | Focus / Pausa breve / Pausa lunga |

## Perché HTML, CSS e JavaScript “puri”

Per un’app così, il JavaScript nativo del browser è la scelta migliore: nessun framework, nessuna dipendenza, nessuna compilazione. Si apre con un doppio clic, pesa pochi KB e si pubblica gratis su GitHub Pages.

## Struttura del progetto

```
fokus/
├── index.html            # struttura della pagina e dialog
├── css/
│   └── styles.css        # tema, animazioni, layout responsive
├── js/
│   ├── config.js         # modalità, preset, suggerimenti
│   ├── storage.js        # storico, taccuino, backup (localStorage)
│   ├── sound.js          # campanelle (audio/ui), con riserva sintetizzata
│   ├── ambient.js        # suoni d'ambiente: registrazioni intrecciate + sintesi
│   ├── timer.js          # motore del conto alla rovescia
│   ├── insights.js       # ritmo ideale, mappa dell’energia, pausa attiva
│   ├── together.js       # sessioni condivise via link
│   ├── github.js         # sincronizzazione con un repository GitHub
│   ├── panels.js         # viste di statistiche, storico e ritmo
│   ├── tilt.js           # giroscopio e accelerometro: inclinazione e scossoni
│   ├── dials.js          # stili grafici del quadrante e loro reazioni al tocco
│   ├── fx.js             # particelle animate del quadrante (canvas)
│   ├── glyphs.js         # la forma delle cifre, per farle toccare dalla grafica
│   ├── gl.js             # Liquido, Clessidra e Ampolla in WebGL (shader)
│   └── app.js            # interfaccia e logica delle fasi
├── assets/
│   └── icon.svg          # icona dell’app
├── audio/
│   ├── ambient/          # registrazioni dei suoni d'ambiente (ElevenLabs)
│   └── ui/               # campanelle di avvio, pausa e fine fase
├── manifest.webmanifest  # installabile come app (PWA)
├── sw.js                 # service worker: funziona offline
├── LICENSE
└── README.md
```

## Avvio in locale

Basta aprire `index.html` nel browser. Per l’uso offline e l’installazione come app serve però un piccolo server (o GitHub Pages):

```bash
python3 -m http.server 8000
# poi apri http://localhost:8000
```

## Pubblicare su GitHub (e online con GitHub Pages)

1. Crea un repository vuoto su GitHub, per esempio `fokus` (senza README).
2. Dalla cartella del progetto:
   ```bash
   git init            # salta se la cartella è già un repo
   git add .
   git commit -m "Prima versione di Fokus"
   git branch -M main
   git remote add origin https://github.com/TUO-UTENTE/fokus.git
   git push -u origin main
   ```
3. Su GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, scegli `main` e cartella `/ (root)`, poi **Save**.
4. Dopo un minuto l’app è online su `https://TUO-UTENTE.github.io/fokus/`.

## Perché queste durate?

Il metodo Pomodoro, ideato da Francesco Cirillo alla fine degli anni ’80, alterna 25 minuti di lavoro e 5 di pausa, con una pausa lunga ogni 4 sessioni. Le ricerche sull’attenzione sostenuta indicano che la vigilanza tende a calare dopo 20–45 minuti di compito continuo e che pause brevi e regolari aiutano a recuperarla. Parti dal Classico e allunga solo se arrivi a fine sessione ancora lucido.

## Licenza

[MIT](LICENSE)
