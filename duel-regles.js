/*
 * Moteur du Portau sans cartes physiques (partie à deux téléphones).
 * Aucun affichage, aucune connexion.
 *
 * Un seul téléphone, celui qui crée la partie, garde l'état complet et arbitre.
 * L'autre ne reçoit que vue(etat, 1) : il ne connaît ni la pioche, ni la main
 * adverse quand les mains sont cachées.
 *
 * Cartes : 0 à 51 (couleur * 13 + rang), puis 52 à 55 pour les Jokers.
 * Emplacements du plateau : 0 (As) à 12 (Roi).
 */
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.ReglesDuel = fabrique();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CARTES = 56, PREMIER_JOKER = 52, CASES = 13, MAIN = 4, MAX_DEFAUSSES = 4;

  function estJoker(c) { return c >= PREMIER_JOKER; }
  function rang(c) { return c % 13; }              // sans objet pour un Joker
  function couleur(c) { return Math.floor(c / 13); }

  /* hasard(n) : entier uniforme entre 0 et n - 1 */
  function melanger(cartes, hasard) {
    var t = cartes.slice();
    for (var i = t.length - 1; i > 0; i--) { var j = hasard(i + 1), x = t[i]; t[i] = t[j]; t[j] = x; }
    return t;
  }

  /* +2, +4 ou +7 selon les cartes les plus proches de chaque côté */
  function valeur(plateau, place) {
    var g = place - 1, d = place + 1;
    while (g >= 0 && plateau[g] === null) g--;
    while (d < CASES && plateau[d] === null) d++;
    if (g < 0 || d >= CASES) return { nom: 'pose', points: 2 };
    return place - g === d - place ? { nom: 'centre', points: 7 } : { nom: 'entoure', points: 4 };
  }

  /* Ce qu'une carte permet de faire : { t: 'poser', cases: [...] }, { t: 'joker', cases: [x] } ou null */
  function usage(plateau, carte) {
    if (estJoker(carte)) {
      var libres = [];
      plateau.forEach(function (c, i) { if (c === null) libres.push(i); });
      return libres.length ? { t: 'poser', cases: libres } : null;
    }
    var r = rang(carte), la = plateau[r];
    if (la === null) return { t: 'poser', cases: [r] };
    return estJoker(la) ? { t: 'joker', cases: [r] } : null;
  }
  function peutJouer(plateau, main) {
    return main.some(function (c) { return usage(plateau, c) !== null; });
  }

  function nouvelle(joueurs, options, hasard, maintenant) {
    var paquet = [];
    for (var i = 0; i < CARTES; i++) paquet.push(i);
    paquet = melanger(paquet, hasard);
    // La carte de départ est la première carte ordinaire : un Joker n'a pas d'emplacement à lui.
    var d = paquet.findIndex(function (c) { return !estJoker(c); });
    var depart = paquet.splice(d, 1)[0], plateau = Array(CASES).fill(null);
    plateau[rang(depart)] = depart;
    var premier = hasard(2);
    return {
      v: 3, id: maintenant, seq: 0, joueurs: joueurs, options: { mainsVisibles: !!options.mainsVisibles },
      premier: premier, actif: premier, tour: 1, phase: 'jeu', fin: null,
      plateau: plateau, mains: [paquet.splice(0, MAIN), paquet.splice(0, MAIN)], pioche: paquet, defausse: [],
      scores: [0, 0], defausses: [0, 0], recues: [], dernier: null
    };
  }

  /* Tire n cartes ; quand la pioche est vide, les défausses sont remélangées. */
  function piocher(e, n, hasard) {
    var prises = [];
    while (prises.length < n) {
      if (!e.pioche.length) { e.pioche = melanger(e.defausse, hasard); e.defausse = []; }
      if (!e.pioche.length) break;                 // impossible avec 56 cartes : 21 au plus sont en jeu
      prises.push(e.pioche.pop());
    }
    return prises;
  }

  /* Renvoie l'état suivant, ou le même objet si le coup n'est pas permis. */
  function jouer(etat, joueur, coup, hasard, maintenant) {
    if (etat.phase !== 'jeu' || joueur !== etat.actif || !coup) return etat;
    var e = JSON.parse(JSON.stringify(etat)), main = e.mains[joueur], i = main.indexOf(coup.carte), finTour = true;
    if (coup.t !== 'deck' && i < 0) return etat;
    var u = coup.t === 'deck' ? null : usage(e.plateau, coup.carte);

    if (coup.t === 'poser') {
      if (!u || u.t !== 'poser' || u.cases.indexOf(coup.place) < 0) return etat;
      var val = valeur(e.plateau, coup.place);
      e.plateau[coup.place] = coup.carte;
      e.scores[joueur] += val.points;
      e.dernier = { joueur: joueur, t: val.nom, points: val.points, carte: coup.carte, place: coup.place };
      if (e.plateau.indexOf(null) < 0) { main.splice(i, 1); e.phase = 'fin'; e.fin = maintenant; }
      else main.splice.apply(main, [i, 1].concat(piocher(e, 1, hasard)));
    } else if (coup.t === 'joker') {
      if (!u || u.t !== 'joker') return etat;
      var place = u.cases[0];
      main[i] = e.plateau[place];                  // le Joker prend la place de la carte dans la main
      e.plateau[place] = coup.carte;
      e.dernier = { joueur: joueur, t: 'joker', points: 0, carte: coup.carte, place: place };
    } else if (coup.t === 'defausse') {
      if (e.defausses[joueur] >= MAX_DEFAUSSES || e.recues.indexOf(coup.carte) >= 0) return etat;
      var neuve = piocher(e, 1, hasard);           // on pioche avant de jeter : la carte jetée ne peut pas revenir
      e.defausse.push(coup.carte);
      main.splice.apply(main, [i, 1].concat(neuve));
      e.recues = e.recues.concat(neuve);
      e.defausses[joueur] += 1;
      e.scores[joueur] -= 1;
      e.dernier = { joueur: joueur, t: 'defausse', points: -1 };
      finTour = false;
    } else if (coup.t === 'deck') {
      if (peutJouer(e.plateau, main)) return etat;
      e.mains[joueur] = piocher(e, MAIN, hasard);
      e.defausse = e.defausse.concat(main);
      e.dernier = { joueur: joueur, t: 'deck', points: 0 };
    } else return etat;

    e.seq += 1;
    if (finTour && e.phase === 'jeu') { e.actif = 1 - joueur; e.tour += 1; e.recues = []; }
    return e;
  }

  /* Ce que le joueur a le droit de voir. */
  function vue(e, joueur) {
    return {
      id: e.id, seq: e.seq, moi: joueur, joueurs: e.joueurs, options: e.options, premier: e.premier, actif: e.actif,
      tour: e.tour, phase: e.phase, fin: e.fin, plateau: e.plateau, scores: e.scores, defausses: e.defausses,
      main: e.mains[joueur], recues: e.actif === joueur ? e.recues : [],
      adverse: e.options.mainsVisibles ? e.mains[1 - joueur] : e.mains[1 - joueur].map(function () { return null; }),
      pioche: e.pioche.length, dernier: e.dernier
    };
  }

  /* Vérifie une sauvegarde : les 56 cartes doivent être là, une seule fois chacune. */
  function relire(e) {
    try {
      if (!e || e.v !== 3 || e.joueurs.length !== 2 || (e.actif !== 0 && e.actif !== 1) || ['jeu', 'fin'].indexOf(e.phase) < 0) return null;
      if (e.plateau.length !== CASES || !e.scores.every(Number.isFinite) || !Array.isArray(e.recues)) return null;
      var tout = e.pioche.concat(e.defausse, e.mains[0], e.mains[1], e.plateau.filter(function (c) { return c !== null; }));
      tout.sort(function (a, b) { return a - b; });
      return tout.length === CARTES && tout.every(function (c, i) { return c === i; }) ? e : null;
    } catch (x) { return null; }
  }

  return {
    MAIN: MAIN, MAX_DEFAUSSES: MAX_DEFAUSSES, estJoker: estJoker, rang: rang, couleur: couleur, valeur: valeur, usage: usage,
    peutJouer: peutJouer, nouvelle: nouvelle, jouer: jouer, vue: vue, relire: relire
  };
});
