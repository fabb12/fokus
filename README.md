# Fokus ⏱️

**Un timer in stile Pomodoro per concentrarti su _una sola attività_ alla volta, con le pause già pianificate.**

Scrivi su cosa stai lavorando, premi *Inizia* e guarda il cerchio svuotarsi. Quando il tempo finisce, Fokus ti manda in pausa (con un respiro guidato), poi ti riporta al lavoro. Ogni 4 sessioni arriva una pausa lunga.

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
- **Modalità zen** a schermo intero: restano solo il tempo e l’attività.
- **Suoni morbidi** generati con la Web Audio API (nessun file audio) e **notifiche** del browser quando sei su un’altra scheda.
- **Statistiche**: sessioni e minuti di oggi, giorni consecutivi, grafico degli ultimi 7 giorni, tempo per attività.
- Lo schermo **non si spegne** mentre il timer scorre (Screen Wake Lock, dove supportato).
- Timer **preciso anche in background** (calcolato sull’orario di fine) e **ripristinato** se ricarichi la pagina.
- I colori cambiano con la fase: viola/rosa per il focus, azzurro per la pausa breve, verde per la pausa lunga.
- Nessun account, nessun server: tutto resta nel `localStorage` del tuo browser.

### Scorciatoie da tastiera

| Tasto | Azione |
|---|---|
| `Spazio` | Avvia / pausa |
| `R` | Ricomincia la fase |
| `S` | Passa alla fase successiva |
| `Z` | Modalità zen (Esc per uscire) |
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
│   ├── storage.js        # salvataggio locale e statistiche
│   ├── sound.js          # suoni con Web Audio API
│   ├── timer.js          # motore del conto alla rovescia
│   └── app.js            # interfaccia e logica delle fasi
├── assets/
│   └── icon.svg          # icona dell’app
├── manifest.webmanifest  # installabile come app (PWA)
├── LICENSE
└── README.md
```

## Avvio in locale

Basta aprire `index.html` nel browser. In alternativa, con un piccolo server:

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
