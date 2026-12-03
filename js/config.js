/**
 * Fokus — configurazione: modalità, preset di durata e suggerimenti.
 * Tutto il codice vive nel namespace globale `Fokus` così l'app funziona
 * anche aprendo index.html direttamente dal disco (senza server).
 */
window.Fokus = window.Fokus || {};

(function (F) {
  'use strict';

  F.MODES = {
    focus: { label: 'Focus', title: 'Focus' },
    short: { label: 'Pausa breve', title: 'Pausa' },
    long:  { label: 'Pausa lunga', title: 'Pausa lunga' },
  };

  /** Durate in minuti. `rounds` = sessioni di focus prima della pausa lunga. */
  F.PRESETS = [
    {
      id: 'classic', name: 'Classico', focus: 25, short: 5, long: 15, rounds: 4,
      hint: 'Il Pomodoro originale: perfetto per iniziare e per attività che richiedono attenzione costante.',
    },
    {
      id: 'deep', name: 'Deep work', focus: 50, short: 10, long: 20, rounds: 3,
      hint: 'Blocchi più lunghi per studio, scrittura o programmazione, quando serve entrare “in flow”.',
    },
    {
      id: 'flow', name: 'Flow 90', focus: 90, short: 20, long: 30, rounds: 2,
      hint: 'Sessioni da 90 minuti ispirate ai cicli ultradiani. Solo se sei già allenato alla concentrazione.',
    },
  ];

  F.DEFAULT_SETTINGS = {
    preset: 'classic',
    focus: 25, short: 5, long: 15, rounds: 4,
    autoBreak: true,
    autoFocus: false,
    sound: true,
    volume: 0.7,
    notify: false,
    dailyGoal: 6,        // sessioni di focus al giorno (0 = disattivato)
    adaptive: false,     // durata del focus calibrata sullo storico
    ambient: 'off',      // id di F.AMBIENTS
    ambientVolume: 0.5,
    ambientAlways: false, // suono d'ambiente anche durante le pause
    dialStyle: 'classic', // minimal | classic | segments | orbit | liquid | bloom
  };

  /** Fasce orarie usate per calibrare il ritmo. */
  F.BANDS = [
    { id: 'morning',   label: 'Mattina',    from: 5,  to: 12 },
    { id: 'afternoon', label: 'Pomeriggio', from: 12, to: 18 },
    { id: 'evening',   label: 'Sera',       from: 18, to: 24 },
    { id: 'night',     label: 'Notte',      from: 0,  to: 5 },
  ];

  /** Suoni d'ambiente, raggruppati per famiglia (generati in ambient.js). */
  F.AMBIENT_GROUPS = [
    { id: 'quiet',   name: 'Silenzio' },
    { id: 'noise',   name: 'Rumori colorati' },
    { id: 'nature',  name: 'Natura' },
    { id: 'machine', name: 'Macchine' },
    { id: 'places',  name: 'Luoghi' },
    { id: 'travel',  name: 'In viaggio' },
    { id: 'mood',    name: 'Atmosfere' },
  ];

  F.AMBIENTS = [
    { id: 'off',        group: 'quiet',   name: 'Silenzio',              hint: 'Nessun suono di sottofondo.' },
    { id: 'brown',      group: 'noise',   name: 'Brown noise',           hint: 'Grave, profondo e uniforme. Ottimo per isolarsi.' },
    { id: 'pink',       group: 'noise',   name: 'Pink noise',            hint: 'Più morbido del bianco, con bassi piacevoli.' },
    { id: 'white',      group: 'noise',   name: 'White noise',           hint: 'Fruscio costante, copre i rumori esterni.' },
    { id: 'rain',       group: 'nature',  name: 'Pioggia costante',      hint: 'Sottofondo naturale senza cambi bruschi.' },
    { id: 'water',      group: 'nature',  name: 'Ruscello',              hint: 'Flusso d’acqua continuo che gorgoglia tra i sassi.' },
    { id: 'underwater', group: 'nature',  name: 'Subacqueo',             hint: 'Ovattato e immersivo, con qualche bolla.' },
    { id: 'fire',       group: 'nature',  name: 'Camino',                hint: 'Crepitio delicato su un fuoco che respira.' },
    { id: 'whales',     group: 'nature',  name: 'Canto delle balene',    hint: 'Richiami lunghi e lontani nel blu profondo.' },
    { id: 'fan',        group: 'machine', name: 'Ventola industriale',   hint: 'Ronzio regolare che maschera le distrazioni.' },
    { id: 'ac',         group: 'machine', name: 'Condizionatore',        hint: 'Il soffio uniforme di una camera d’albergo.' },
    { id: 'server',     group: 'machine', name: 'Server room',           hint: 'Ronzio elettronico e ventilazione costante.' },
    { id: 'generator',  group: 'machine', name: 'Generatore elettrico',  hint: 'Ronzio grave e costante del motore.' },
    { id: 'dryer',      group: 'machine', name: 'Phon',                  hint: 'Il soffio caldo dell’asciugacapelli, senza pause.' },
    { id: 'library',    group: 'places',  name: 'Biblioteca',            hint: 'Leggero brusio, qualche pagina che si gira.' },
    { id: 'cafe',       group: 'places',  name: 'Bar tranquillo',        hint: 'Conversazioni lontane e tazzine che tintinnano.' },
    { id: 'laundry',    group: 'places',  name: 'Lavanderia',            hint: 'Lavatrici in funzione e panni che girano.' },
    { id: 'aquarium',   group: 'places',  name: 'Acquario',              hint: 'La pompa, il filtro e un filo di bollicine.' },
    { id: 'plane',      group: 'travel',  name: 'Cabina d’aereo',        hint: 'Suono continuo e profondo dei motori.' },
    { id: 'train',      group: 'travel',  name: 'Treno in movimento',    hint: 'Il ritmo meccanico delle ruote sui binari.' },
    { id: 'highway',    group: 'travel',  name: 'Auto in autostrada',    hint: 'Rotolamento costante e qualche sorpasso.' },
    { id: 'bus',        group: 'travel',  name: 'Autobus in viaggio',    hint: 'Motore diesel, vibrazioni e qualche voce.' },
    { id: 'cruise',     group: 'travel',  name: 'Nave da crociera',      hint: 'Il ronzio dei ponti e il mare che culla.' },
    { id: 'engineroom', group: 'travel',  name: 'Sala motori',           hint: 'Il battito potente dei diesel di bordo.' },
    { id: 'carrain',    group: 'travel',  name: 'Pioggia in auto',       hint: 'Gocce ovattate sul tetto, regolari.' },
    { id: 'drone',      group: 'mood',    name: 'Ambient drone',         hint: 'Un accordo lento e caldo che si apre e si chiude.' },
  ];

  /** Esercizi per la pausa attiva. `s` = durata in secondi. */
  F.ROUTINE = {
    eyes:      { s: 20,  text: 'Occhi: guarda un punto lontano almeno 6 metri.' },
    breathe:   { s: 60,  text: 'Respira con il cerchio: 4 secondi dentro, 4 fuori.' },
    neck:      { s: 30,  text: 'Collo: inclina piano la testa a destra e a sinistra.' },
    shoulders: { s: 30,  text: 'Spalle: ruotale all’indietro per 10 volte.' },
    wrists:    { s: 30,  text: 'Polsi e dita: apri e chiudi le mani, ruota i polsi.' },
    back:      { s: 30,  text: 'Schiena: in piedi, braccia in alto, allungati.' },
    stand:     { s: 90,  text: 'Alzati e cammina, anche solo per la stanza.' },
    water:     { s: 30,  text: 'Bevi un bicchiere d’acqua.' },
    outside:   { s: 300, text: 'Esci o affacciati: luce naturale e aria fresca.' },
  };

  F.TIPS = {
    focus: [
      'Una cosa sola. Se ti viene in mente altro, premi D, annotalo e torna qui.',
      'Hai scritto l’obiettivo? Sapere cosa vuoi aver fatto alla fine aiuta a non divagare.',
      'Silenzia il telefono e mettilo fuori dalla vista: anche solo vederlo distrae.',
      'Chiudi le schede che non servono a questa attività.',
      'Se ti blocchi, scrivi il prossimo passo più piccolo possibile.',
      'Non controllare email o chat finché il cerchio non si chiude.',
      'Va bene se non è perfetto: l’obiettivo è restare sul compito.',
    ],
    short: [
      'Alzati e sgranchisci le gambe: il corpo ringrazia, la mente pure.',
      'Guarda qualcosa di lontano per 20 secondi: rilassa gli occhi.',
      'Bevi un bicchiere d’acqua.',
      'Segui il cerchio: inspira mentre si allarga, espira mentre si stringe.',
      'Niente social: una pausa vera ricarica, lo scroll no.',
    ],
    long: [
      'Pausa lunga meritata: fai due passi, magari all’aria aperta.',
      'Mangia qualcosa di leggero e idratati.',
      'Allontanati dalla scrivania: cambiare ambiente aiuta a ricaricarsi.',
      'Ripensa a cosa hai concluso finora: è più di quanto credi.',
    ],
  };
})(window.Fokus);
