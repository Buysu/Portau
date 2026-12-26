/*
 * Moteur de règles du Portau. Aucune dépendance, aucun affichage.
 *
 * Une partie ne contient pas de score enregistré : elle contient la liste des
 * actions jouées, et tout le reste (scores, joueur actif, défausses du tour)
 * est recalculé à partir de cette liste. « Annuler » retire donc simplement la
 * dernière action, sans risque d'incohérence.
 */
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.Regles = fabrique();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ACTIONS = {
    defausse: { nom: 'Carte défaussée', points: -1, finTour: false },
    deck:     { nom: 'Deck défaussé',   points: 0,  finTour: true },
    joker:    { nom: 'Joker remplacé',  points: 0,  finTour: true },
    pose:     { nom: 'Posé',            points: 2,  finTour: true },
    entoure:  { nom: 'Entouré',         points: 4,  finTour: true },
    centre:   { nom: 'Centré',          points: 7,  finTour: true }
  };
  var MAX_DEFAUSSES = 4;     // par joueur, pour toute la partie
  var LONGUEUR_NOM = 14;

  function estAction(type) {
    return Object.prototype.hasOwnProperty.call(ACTIONS, type);
  }

  function copie(partie, changements) {
    return Object.assign({}, partie, changements);
  }

  /* Noms saisis -> noms affichés : valeurs par défaut, et deux noms toujours distincts. */
  function noms(nom1, nom2) {
    function propre(nom, defaut) {
      return String(nom == null ? '' : nom).replace(/\s+/g, ' ').trim().slice(0, LONGUEUR_NOM).trim() || defaut;
    }
    var a = propre(nom1, 'Joueur 1');
    var b = propre(nom2, 'Joueur 2');
    if (cle(a) === cle(b)) b = b + ' (2)';
    return [a, b];
  }

  /* Identifie un joueur dans l'historique sans tenir compte des majuscules. */
  function cle(nom) {
    return nom.toLocaleLowerCase('fr');
  }

  /* hasard : fonction qui renvoie 0 ou 1 */
  function nouvelle(nom1, nom2, hasard, maintenant) {
    return {
      v: 2,
      id: maintenant,
      joueurs: noms(nom1, nom2),
      premier: hasard() ? 1 : 0,
      actions: [],
      phase: 'tirage',
      fin: null
    };
  }

  /* defausses : nombre de cartes défaussées par chaque joueur depuis le début de la partie */
  function etat(partie) {
    var e = { scores: [0, 0], actif: partie.premier, defausses: [0, 0], tour: 1 };
    partie.actions.forEach(function (type) {
      var action = ACTIONS[type];
      e.scores[e.actif] += action.points;
      if (type === 'defausse') e.defausses[e.actif] += 1;
      if (action.finTour) {
        e.actif = 1 - e.actif;
        e.tour += 1;
      }
    });
    return e;
  }

  function autorisee(partie, type) {
    if (partie.phase !== 'jeu' || !estAction(type)) return false;
    if (type !== 'defausse') return true;
    var e = etat(partie);
    return e.defausses[e.actif] < MAX_DEFAUSSES;
  }

  /* Renvoie la partie inchangée si l'action n'est pas permise. */
  function jouer(partie, type) {
    if (!autorisee(partie, type)) return partie;
    return copie(partie, { actions: partie.actions.concat(type) });
  }

  function annuler(partie) {
    if (partie.phase !== 'jeu' || !partie.actions.length) return partie;
    return copie(partie, { actions: partie.actions.slice(0, -1) });
  }

  function commencer(partie) {
    return partie.phase === 'tirage' ? copie(partie, { phase: 'jeu' }) : partie;
  }

  function terminer(partie, maintenant) {
    return partie.phase === 'jeu' ? copie(partie, { phase: 'fin', fin: maintenant }) : partie;
  }

  /* gagnant : 0, 1, ou null en cas d'égalité */
  function resultat(partie) {
    var s = etat(partie).scores;
    return { scores: s, gagnant: s[0] === s[1] ? null : (s[0] > s[1] ? 0 : 1) };
  }

  /* Un élément par tour : { tour, joueur, actions, points, scores } */
  function feuille(partie) {
    var tours = [], scores = [0, 0], joueur = partie.premier, courant = null;
    partie.actions.forEach(function (type) {
      if (!courant) {
        courant = { tour: tours.length + 1, joueur: joueur, actions: [], points: 0, scores: null };
        tours.push(courant);
      }
      courant.actions.push(type);
      courant.points += ACTIONS[type].points;
      scores[joueur] += ACTIONS[type].points;
      courant.scores = scores.slice();
      if (ACTIONS[type].finTour) { joueur = 1 - joueur; courant = null; }
    });
    return tours;
  }

  /* Relit une sauvegarde : renvoie la partie, ou null si elle est absente ou abîmée. */
  function relire(texte) {
    var p;
    try { p = JSON.parse(texte); } catch (e) { return null; }
    if (!p || (p.v !== 1 && p.v !== 2) || !Array.isArray(p.joueurs) || p.joueurs.length !== 2) return null;
    if (!p.joueurs.every(function (n) { return typeof n === 'string' && n; })) return null;
    if (p.premier !== 0 && p.premier !== 1) return null;
    if (['tirage', 'jeu', 'fin'].indexOf(p.phase) < 0) return null;
    if (!Array.isArray(p.actions) || !p.actions.every(estAction)) return null;
    if (p.v === 1) {
      // Partie commencée avec la version 1, qui permettait 4 défausses par tour : on garde ses scores.
      var suite = 0;
      for (var i = 0; i < p.actions.length; i++) {
        suite = p.actions[i] === 'defausse' ? suite + 1 : 0;
        if (suite > MAX_DEFAUSSES) return null;
      }
    } else if (Math.max.apply(null, etat(p).defausses) > MAX_DEFAUSSES) return null;
    return p;
  }

  /* Ligne d'historique conservée après la partie. */
  function resume(partie) {
    return {
      id: partie.id,
      fin: partie.fin,
      joueurs: partie.joueurs,
      scores: etat(partie).scores,
      tours: feuille(partie).length
    };
  }

  function statistiques(historique) {
    var par = {};
    historique.forEach(function (h) {
      h.joueurs.forEach(function (nom, i) {
        var c = cle(nom), moi = h.scores[i], autre = h.scores[1 - i];
        var s = par[c] || (par[c] = { nom: nom, parties: 0, victoires: 0, egalites: 0, total: 0, record: moi });
        s.parties += 1;
        s.total += moi;
        s.record = Math.max(s.record, moi);
        if (moi > autre) s.victoires += 1;
        if (moi === autre) s.egalites += 1;
      });
    });
    return Object.keys(par).map(function (c) {
      par[c].moyenne = Math.round(par[c].total / par[c].parties);
      return par[c];
    }).sort(function (a, b) {
      return b.victoires - a.victoires || b.parties - a.parties || a.nom.localeCompare(b.nom, 'fr');
    });
  }

  /* Bilan entre deux joueurs, dans un sens ou dans l'autre. */
  function faceAFace(historique, nom1, nom2) {
    var a = cle(nom1), b = cle(nom2), r = { parties: 0, victoires: [0, 0], egalites: 0 };
    historique.forEach(function (h) {
      var x = cle(h.joueurs[0]), y = cle(h.joueurs[1]), s;
      if (x === a && y === b) s = h.scores;
      else if (x === b && y === a) s = [h.scores[1], h.scores[0]];
      else return;
      r.parties += 1;
      if (s[0] === s[1]) r.egalites += 1;
      else r.victoires[s[0] > s[1] ? 0 : 1] += 1;
    });
    return r;
  }

  return {
    ACTIONS: ACTIONS, MAX_DEFAUSSES: MAX_DEFAUSSES, LONGUEUR_NOM: LONGUEUR_NOM,
    noms: noms, nouvelle: nouvelle, etat: etat, autorisee: autorisee, jouer: jouer,
    annuler: annuler, commencer: commencer, terminer: terminer, resultat: resultat,
    feuille: feuille, relire: relire, resume: resume, statistiques: statistiques,
    faceAFace: faceAFace
  };
});
