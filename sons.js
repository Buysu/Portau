/* Sons fabriqués à la volée (aucun fichier audio) : carton, jetons, coups sur la table. */
var Sons = (function () {
  'use strict';
  var ctx = null, actif = true;

  function contexte() {
    if (!ctx) {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      ctx = new C();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function enveloppe(c, t, volume, duree) {
    var g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duree);
    g.connect(c.destination);
    return g;
  }
  function note(c, t, freq, volume, duree, forme) {
    var o = c.createOscillator();
    o.type = forme || 'sine';
    o.frequency.setValueAtTime(freq, t);
    o.connect(enveloppe(c, t, volume, duree));
    o.start(t); o.stop(t + duree + 0.02);
  }
  function souffle(c, t, freq, volume, duree) {
    var n = Math.ceil(c.sampleRate * duree), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    var s = c.createBufferSource(), f = c.createBiquadFilter();
    s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    s.connect(f); f.connect(enveloppe(c, t, volume, duree));
    s.start(t);
  }
  function jeton(c, t, v) {
    note(c, t, 3150, 0.10 * v, 0.07); note(c, t, 4720, 0.06 * v, 0.05); souffle(c, t, 5200, 0.10 * v, 0.03);
  }
  function coup(c, t) { note(c, t, 130, 0.45, 0.09); souffle(c, t, 420, 0.25, 0.05); }

  var SONS = {
    carte: function (c, t) { souffle(c, t, 2300, 0.32, 0.09); },
    passe: function (c, t) { coup(c, t); coup(c, t + 0.13); },
    pose: function (c, t) { jeton(c, t, 1); jeton(c, t + 0.06, 0.6); },
    entoure: function (c, t) { [0, 0.06, 0.12].forEach(function (d) { jeton(c, t + d, 1); }); },
    centre: function (c, t) { [0, 0.05, 0.1, 0.16, 0.21].forEach(function (d) { jeton(c, t + d, 1); }); },
    tour: function (c, t) { note(c, t, 784, 0.10, 0.12, 'triangle'); },
    annuler: function (c, t) { note(c, t, 520, 0.10, 0.08); note(c, t + 0.07, 390, 0.10, 0.1); },
    tic: function (c, t) { jeton(c, t, 0.55); },
    choisi: function (c, t) { note(c, t, 659, 0.12, 0.16, 'triangle'); note(c, t + 0.12, 988, 0.14, 0.35, 'triangle'); },
    egalite: function (c, t) { note(c, t, 523, 0.12, 0.3, 'triangle'); note(c, t + 0.18, 523, 0.12, 0.5, 'triangle'); },
    victoire: function (c, t) {
      [523, 659, 784, 1047, 784, 1047].forEach(function (f, i) {
        var d = [0, 0.12, 0.24, 0.36, 0.56, 0.68][i];
        note(c, t + d, f, 0.15, i === 5 ? 0.9 : 0.22, 'triangle'); note(c, t + d, f / 2, 0.07, 0.25);
      });
    }
  };
  return {
    regler: function (oui) { actif = oui; },
    jouer: function (nom) {
      if (!actif) return;
      try { var c = contexte(); if (c) SONS[nom](c, c.currentTime + 0.01); } catch (e) { /* le son ne doit jamais bloquer le comptage */ }
    }
  };
})();
