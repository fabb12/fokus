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
  };

  F.TIPS = {
    focus: [
      'Una cosa sola. Se ti viene in mente altro, annotalo e torna qui.',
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
