/*
 * Partie à deux téléphones : connexion, réglages, table de jeu.
 *
 * L'hôte (celui qui crée la partie) est le joueur 0 et arbitre avec
 * duel-regles.js. L'invité, joueur 1, demande ses coups et affiche ce qu'il reçoit.
 *
 * Messages (une ligne JSON chacun)
 *   invité -> hôte : bonjour, pret, coup
 *   hôte -> invité : salon, vue, refus
 *   dans les deux sens : quitter
 */
(function () {
  'use strict';
  var A = window.App, R = window.Regles, D = window.ReglesDuel, bt = A.Tel.bt;
  var $ = A.$, el = A.el, icone = A.icone, appui = A.appui;
  var web = window.LiaisonWeb || null;   // version web : on se trouve avec un code, pas en Bluetooth
  var PROTOCOLE = 1;
  var RANGS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'V', 'D', 'R'];
  var NOMS = ['l’As', 'le 2', 'le 3', 'le 4', 'le 5', 'le 6', 'le 7', 'le 8', 'le 9', 'le 10', 'le Valet', 'la Dame', 'le Roi'];
  var COULEURS = ['pique', 'coeur', 'trefle', 'carreau'];
  var COUPS = { pose: 'Posé', entoure: 'Entouré', centre: 'Centré' };

  function hasard(n) {               // entier uniforme, sans biais de modulo
    if (n <= 1) return 0;
    var t = new Uint32Array(1), max = Math.floor(4294967296 / n) * n;
    do { crypto.getRandomValues(t); } while (t[0] >= max);
    return t[0] % n;
  }
  if (!A.reglages.jeton) { A.reglages.jeton = hasard(4294967295).toString(36) + hasard(4294967295).toString(36); A.sauverReglages(); }

  /* ---------- Session ---------- */
  // role, lien, adresse, adv { nom, jeton }, pret (invité dans le salon), options, partie (hôte), vue, etape : attente, salon, jeu, fin
  var s = null;
  var choisie = null, visee = null;  // carte sélectionnée, emplacement visé (Joker)
  var enAttente = false;             // un coup de l'invité est parti, la réponse n'est pas arrivée
  var suiteBluetooth = null, listeOuverte = false;

  function envoyer(m) { if (s && s.lien) bt.envoyer(JSON.stringify(m)); }
  function sauver() {
    var utile = s && s.vue && s.vue.phase === 'jeu';
    A.Tel.ecrire('duel', !utile ? '' : JSON.stringify({ role: s.role, adresse: s.adresse, adv: s.adv, partie: s.partie, options: s.options, vue: s.role === 'invite' ? s.vue : null }));
  }
  function relire() {
    var x = A.lireJson('duel', null, function (v) { return v.role === 'hote' || v.role === 'invite'; });
    if (!x || !x.adv || typeof x.adv.nom !== 'string') return null;
    if (x.role === 'hote') return D.relire(x.partie) && x.partie.phase === 'jeu' ? x : null;
    return x.adresse && x.vue && Array.isArray(x.vue.plateau) ? x : null;
  }
  function terminer(message) {       // retour à l'accueil, plus de liaison ni de sauvegarde
    s = null; listeOuverte = false; suiteBluetooth = null; enAttente = false;
    bt.fermer(); A.Tel.ecrire('duel', '');
    A.accueil();
    if (message) A.dire(message);
  }
  function quitter() { envoyer({ t: 'quitter' }); terminer(); }

  /* ---------- Salon ---------- */
  function salon(titre, texte, corps, boutons) {
    $('salon-titre').textContent = titre;
    $('salon-texte').textContent = texte;
    var c = $('salon-corps'), b = $('salon-boutons');
    c.textContent = ''; b.textContent = '';
    (corps || []).forEach(function (x) { c.appendChild(x); });
    (boutons || []).forEach(function (x) {
      var y = el('button', 'bouton ' + x.style, x.texte);
      y.disabled = !!x.inactif;
      appui(y, x.action); b.appendChild(y);
    });
    if ($('salon').hidden) A.montrer('salon');
  }
  function jetonAttente() { return el('div', 'attente'); }

  function ouvrir() {
    listeOuverte = false; suiteBluetooth = null;
    var repris = relire();
    if (repris) return proposerReprise(repris);
    var l = el('label', 'champ', 'Ton nom'), i = el('input');
    i.id = 'mon-nom'; i.maxLength = R.LONGUEUR_NOM; i.placeholder = 'Nom'; i.autocapitalize = 'words'; i.spellcheck = false; i.setAttribute('enterkeyhint', 'done');
    i.value = A.reglages.monNom || A.reglages.noms[0] || '';
    i.addEventListener('input', function () { A.reglages.monNom = i.value.trim(); A.sauverReglages(); });
    i.addEventListener('keydown', function (e) { if (e.key === 'Enter') i.blur(); });
    if (!A.reglages.monNom) A.reglages.monNom = i.value.trim();
    l.appendChild(i);
    var code = web && web.invitation();
    if (code) return salon('Invitation', 'On t’attend dans la partie ' + code + '.', [l], [
      { texte: 'Rejoindre la partie', style: 'laiton', action: function () { avecBluetooth(function () { web.oublierInvitation(); rejoindre(code, 'la partie ' + code); }); } },
      { texte: 'Autre partie', style: 'contour', action: function () { web.oublierInvitation(); ouvrir(); } }]);
    salon('Deux téléphones', web ? 'Un joueur crée la partie et donne le code à l’autre. Côte à côte ou à distance, il faut Internet sur les deux téléphones.' :
      'Un joueur crée la partie, l’autre la rejoint. Les deux téléphones doivent être côte à côte, avec Portau ouvert.', [l], [
      { texte: 'Créer la partie', style: 'laiton', action: function () { avecBluetooth(creer); } },
      { texte: 'Rejoindre la partie', style: 'creme centre', action: function () { avecBluetooth(web ? saisirCode : choisirAppareil); } }
    ]);
  }
  function proposerReprise(x) {
    salon('Partie en cours', 'Ta partie avec ' + x.adv.nom + ' n’est pas terminée. Reprenez-la tous les deux pour continuer.', [], [
      { texte: 'Reprendre la partie', style: 'laiton', action: function () { avecBluetooth(function () { reprendre(x); }); } },
      { texte: 'Abandonner cette partie', style: 'contour', action: function () {
        A.dialogue('Abandonner la partie ?', 'Elle ne sera pas ajoutée à l’historique.', [
          { texte: 'Abandonner', style: 'danger', action: function () { A.Tel.ecrire('duel', ''); ouvrir(); } },
          { texte: 'Garder', style: 'contour' }]);
      } }
    ]);
  }

  /* Appelle suite() quand le Bluetooth est autorisé et allumé ; sinon, explique quoi faire. */
  function avecBluetooth(suite) {
    suiteBluetooth = suite;
    var e = bt.etat();
    if (e === 'pret') return etatBluetooth(e);
    etatBluetooth(e);
    if (e !== 'absent') bt.preparer();
  }
  function etatBluetooth(e) {
    if (!suiteBluetooth) return;
    if (e === 'pret') { var f = suiteBluetooth; suiteBluetooth = null; return f(); }
    if (web) {
      if (e === 'absent') return salon('Navigateur trop ancien', 'Mets à jour ton téléphone ou ton navigateur pour jouer à deux. Tu peux quand même compter les points avec un vrai jeu de cartes.', [], []);
      return salon('Pas d’Internet', 'Il faut une connexion pour jouer à deux téléphones. Le comptage des points, lui, marche hors ligne.', [], [{ texte: 'Réessayer', style: 'laiton', action: function () { avecBluetooth(suiteBluetooth); } }]);
    }
    if (e === 'absent') { suiteBluetooth = null; return salon('Pas de Bluetooth', 'Ce téléphone n’a pas de Bluetooth. Tu peux quand même compter les points avec un vrai jeu de cartes.', [], []); }
    if (e === 'permission') salon('Autoriser le Bluetooth', 'Pour parler à l’autre téléphone, Portau a besoin de l’autorisation « Appareils à proximité ». Si Android ne la demande plus, active-la dans les réglages de l’application.', [], [
      { texte: 'Autoriser', style: 'laiton', action: bt.preparer },
      { texte: 'Réglages de l’application', style: 'contour', action: bt.reglagesAppli }]);
    else salon('Activer le Bluetooth', 'Le Bluetooth de ce téléphone est éteint.', [], [{ texte: 'Activer', style: 'laiton', action: bt.preparer }]);
  }

  function creer() {
    s = { role: 'hote', lien: false, adv: null, pret: false, options: { mainsVisibles: !!A.reglages.mainsVisibles }, partie: null, vue: null, etape: 'attente' };
    if (web) web.nouveauCode();
    attendre();
  }
  function attendre() {
    if (web) return attendreWeb();
    var nom = bt.nom();
    bt.heberger();
    salon('En attente', (s.partie ? 'Sur le téléphone de ' + s.adv.nom + ', touche « Reprendre la partie ».' :
      'Sur l’autre téléphone, touche « Jouer sur deux téléphones », puis « Rejoindre la partie »' + (nom ? ' et choisis « ' + nom + ' ».' : ' et choisis ce téléphone.')) +
      '\n\nLa première fois, associe d’abord les deux téléphones dans les réglages Bluetooth.', [jetonAttente()], [
      { texte: 'Réglages Bluetooth', style: 'contour', action: bt.reglages }]);
  }
  function attendreWeb() {
    var code = web.code(), lien = web.lienInvitation(code), c = el('div', 'code', code), q = el('div', 'qr');
    bt.heberger();
    q.innerHTML = web.qr(lien); q.setAttribute('role', 'img'); q.setAttribute('aria-label', 'QR code du lien de la partie');
    salon('En attente', s.partie ? 'La partie reprendra dès que ' + s.adv.nom + ' touchera « Reprendre la partie ».' :
      'Donne ce code à l’autre joueur, ou fais-lui scanner le QR code avec son appareil photo.', [c, q], [
      { texte: 'Envoyer le lien', style: 'contour', action: function () {
        var m = { title: 'Portau', text: 'Rejoins ma partie de Portau, code ' + code, url: lien };
        if (navigator.share) navigator.share(m).catch(function () { /* partage annulé */ });
        else if (navigator.clipboard) navigator.clipboard.writeText(lien).then(function () { A.dire('Lien copié'); }, function () { A.dire('Copie impossible : donne le code ' + code); });
        else A.dire('Donne le code ' + code);
      } }]);
  }
  function saisirCode() {
    var l = el('label', 'champ', 'Code de la partie'), i = el('input');
    i.id = 'code-partie'; i.maxLength = 12; i.autocapitalize = 'characters'; i.autocomplete = 'off'; i.spellcheck = false; i.setAttribute('enterkeyhint', 'go');
    function valider() {
      var c = web.normaliser(i.value);
      if (c.length !== web.LONGUEUR) return A.dire('Le code contient ' + web.LONGUEUR + ' lettres');
      i.blur(); rejoindre(c, 'la partie ' + c);
    }
    i.addEventListener('keydown', function (e) { if (e.key === 'Enter') valider(); });
    l.appendChild(i);
    salon('Rejoindre', 'L’autre joueur voit ce code sur son écran.', [l], [{ texte: 'Rejoindre la partie', style: 'laiton', action: valider }]);
    i.focus();
  }
  function choisirAppareil() {
    listeOuverte = true;
    var liste = bt.appareils().sort(function (a, b) { return b.tel - a.tel || a.nom.localeCompare(b.nom, 'fr'); });
    salon('Rejoindre', liste.length ? 'Touche le téléphone de l’autre joueur. S’il n’est pas dans la liste, associe-le dans les réglages Bluetooth.' :
      'Aucun appareil associé. Ouvre les réglages Bluetooth sur les deux téléphones, associe-les, puis reviens ici.', liste.map(function (a) {
      var b = el('button', 'bouton ' + (a.tel ? 'creme' : 'contour') + ' appareil', a.nom);
      appui(b, function () { rejoindre(a.adresse, a.nom); });
      return b;
    }), [{ texte: 'Réglages Bluetooth', style: 'contour', action: bt.reglages }]);
  }
  function rejoindre(adresse, nom) {
    listeOuverte = false;
    if (!s || s.role !== 'invite') s = { role: 'invite', lien: false, adv: null, options: {}, vue: null, etape: 'attente' };
    s.adresse = adresse; s.nomAppareil = nom;
    bt.rejoindre(adresse);
    salon('Connexion', 'Connexion à ' + nom + '…', [jetonAttente()], []);
  }
  function reprendre(x) {
    s = { role: x.role, lien: false, adv: x.adv, pret: false, options: x.options || {}, partie: x.partie || null, vue: x.vue || null, adresse: x.adresse, etape: 'attente' };
    if (s.role === 'hote') { s.vue = D.vue(s.partie, 0); attendre(); }
    else rejoindre(x.adresse, (web ? 'la partie de ' : 'le téléphone de ') + x.adv.nom);
  }

  /* Les deux joueurs sont reliés : l'hôte règle la partie et la lance. */
  function afficherSalon() {
    s.etape = 'salon';
    var hote = s.role === 'hote', oui = !!s.options.mainsVisibles, corps = [];
    var c = el(hote ? 'button' : 'div', 'choix'), t = el('span', '', 'Mains visibles');
    t.appendChild(el('small', '', oui ? 'Chaque joueur voit les cartes de l’autre.' : 'Chaque joueur ne voit que ses cartes.'));
    c.appendChild(t); c.appendChild(el('i'));
    c.id = 'mains-visibles'; c.setAttribute('role', 'switch'); c.setAttribute('aria-checked', String(oui));
    if (hote) appui(c, function () {
      s.options = { mainsVisibles: !oui }; A.reglages.mainsVisibles = !oui; A.sauverReglages();
      envoyer({ t: 'salon', nom: monNom(), options: s.options }); afficherSalon();
    });
    corps.push(c);
    var texte = !s.lien ? 'Connexion perdue avec ' + s.adv.nom + '. Reconnexion…' :
      hote ? (s.pret ? s.adv.nom + ' est prêt.' : s.adv.nom + ' n’est pas encore dans le salon.') : s.adv.nom + ' va lancer la partie.';
    salon('Avec ' + s.adv.nom, texte, corps, hote ? [{ texte: 'Lancer la partie', style: 'laiton', inactif: !s.pret || !s.lien, action: lancer }] : []);
  }
  function monNom() { return A.reglages.monNom || ''; }
  function lancer() {
    if (!s.pret || !s.lien) return;
    s.partie = D.nouvelle(R.noms(monNom(), s.adv.saisi), s.options, hasard, Date.now());
    diffuser();
  }
  function diffuser() {
    envoyer({ t: 'vue', vue: D.vue(s.partie, 1) });
    recevoirVue(D.vue(s.partie, 0));
  }

  /* ---------- Événements du téléphone ---------- */
  window.evenementBluetooth = function (type, donnee) {
    if (type === 'etat') return etatBluetooth(donnee);
    if (type === 'retour') { if (listeOuverte && !$('salon').hidden && bt.etat() === 'pret') choisirAppareil(); return; }
    if (!s) return;
    if (type === 'connecte') {
      s.lien = true; enAttente = false;
      if (s.role === 'invite') envoyer({ t: 'bonjour', p: PROTOCOLE, nom: monNom(), jeton: A.reglages.jeton, pret: s.etape !== 'fin', id: s.vue ? s.vue.id : 0, seq: s.vue ? s.vue.seq : -1 });
    } else if (type === 'perdu') {
      s.lien = false; s.pret = false; enAttente = false;
      if (s.etape === 'salon') afficherSalon();
      if (s.etape === 'jeu') rendre();
    } else if (type === 'echec') {
      s.lien = false; s.coupe = true;
      if (s.etape === 'jeu') return rendre();
      if (s.etape === 'fin') return;
      salon('Connexion impossible', web ? 'Vérifie le code, et que l’autre joueur voit encore l’écran « En attente ». Si ça ne marche toujours pas, essayez sur le même Wi-Fi.' :
        'Vérifie que l’autre joueur a touché « ' + (s.vue ? 'Reprendre' : 'Créer') + ' la partie » et que son Bluetooth est allumé.', [], [
        { texte: 'Réessayer', style: 'laiton', action: function () { rejoindre(s.adresse, s.nomAppareil || s.adv.nom); } },
        web ? { texte: 'Changer de code', style: 'contour', action: function () { bt.fermer(); if (s.vue) { s = null; return ouvrir(); } s = null; saisirCode(); } } :
          { texte: 'Réglages Bluetooth', style: 'contour', action: bt.reglages }]);
    } else if (type === 'erreur') {
      if (web) return salon('Mise en relation impossible', 'Le serveur qui relie les téléphones ne répond pas. Vérifie ta connexion, puis réessaie.', [], [{ texte: 'Réessayer', style: 'laiton', action: function () { avecBluetooth(attendre); } }]);
      suiteBluetooth = function () { attendre(); };
      if (bt.etat() === 'pret') salon('Bluetooth indisponible', 'Éteins puis rallume le Bluetooth, et réessaie.', [], [{ texte: 'Réessayer', style: 'laiton', action: function () { avecBluetooth(attendre); } }]);
      else etatBluetooth(bt.etat());
    } else if (type === 'message') {
      var m;
      try { m = JSON.parse(donnee); } catch (e) { return; }
      if (m && typeof m.t === 'string') recevoir(m);
    }
  };

  function recevoir(m) {
    if (m.t === 'quitter') return terminer((s.adv ? s.adv.nom : 'L’autre joueur') + ' a quitté la partie');
    if (s.role === 'hote') {
      if (m.t === 'bonjour') return accueillir(m);
      if (!s.adv) return;
      if (m.t === 'pret') { s.pret = true; if (s.etape === 'salon') afficherSalon(); }
      if (m.t === 'coup' && s.partie && m.seq === s.partie.seq && m.id === s.partie.id) jouerHote(1, m.coup);
    } else {
      if (m.t === 'refus') return terminer(m.motif === 'version' ? (web ? 'Fermez et rouvrez Portau sur les deux téléphones pour le mettre à jour' : 'Installe la même version de Portau sur les deux téléphones') : (web ? 'Cette partie est déjà complète' : 'Ce téléphone joue déjà avec quelqu’un d’autre'));
      if (m.t === 'salon') {
        s.adv = { nom: R.noms(m.nom, '')[0] }; s.options = m.options || {};
        if (s.etape !== 'fin') { s.vue = null; sauver(); afficherSalon(); }
      }
      if (m.t === 'vue' && m.vue && Array.isArray(m.vue.plateau)) { s.adv = { nom: m.vue.joueurs[0] }; recevoirVue(m.vue); }
    }
  }
  function accueillir(m) {
    var enJeu = s.partie && s.partie.phase === 'jeu', refus = m.p !== PROTOCOLE ? 'version' : enJeu && s.adv.jeton !== m.jeton ? 'occupe' : null;
    if (refus) { envoyer({ t: 'refus', motif: refus }); return; }
    var meme = s.partie && s.adv && s.adv.jeton === m.jeton;
    s.pret = !!m.pret;
    if (enJeu || (meme && m.id === s.partie.id && m.seq < s.partie.seq)) {   // reprise après une coupure
      envoyer({ t: 'vue', vue: D.vue(s.partie, 1) });
      if (enJeu) { if (s.etape === 'attente') entrer(); else rendre(); }
      return;
    }
    s.adv = { nom: R.noms('', m.nom)[1], saisi: String(m.nom || ''), jeton: m.jeton };
    envoyer({ t: 'salon', nom: monNom() || 'Joueur 1', options: s.options });
    if (s.etape !== 'fin') { A.Tel.vibrer(60); afficherSalon(); }
  }

  /* ---------- Partie ---------- */
  function jouerHote(joueur, coup) {
    var e = D.jouer(s.partie, joueur, coup, hasard, Date.now());
    if (e === s.partie) { if (joueur === 1) envoyer({ t: 'vue', vue: D.vue(e, 1) }); return; }
    s.partie = e; diffuser();
  }
  function jouer(coup) {
    if (!s.lien || enAttente || s.vue.actif !== s.vue.moi) return;
    A.verrouiller(500);
    choisie = null; visee = null;
    if (s.role === 'hote') return jouerHote(0, coup);
    enAttente = true;
    envoyer({ t: 'coup', id: s.vue.id, seq: s.vue.seq, coup: coup });
    rendre();
  }
  function recevoirVue(v) {
    var avant = s.vue, nouvelle = !avant || avant.id !== v.id;
    s.vue = v; enAttente = false; s.coupe = false;
    sauver();
    if (nouvelle) {
      choisie = null; visee = null;
      if (v.seq === 0) { s.etape = 'tirage'; return A.tirer(v.joueurs, v.premier, true, entrer); }
      return entrer();
    }
    if (s.etape === 'tirage') { if (v.phase === 'fin') entrer(); return; }
    if (s.etape !== 'jeu') return entrer();
    if (choisie !== null && v.main.indexOf(choisie) < 0) { choisie = null; visee = null; }
    if (visee !== null && v.plateau[visee] !== null) visee = null;
    rendre();
    if (v.seq !== avant.seq) animer(v);
  }
  function entrer() {
    s.etape = 'jeu';
    A.montrer('duel'); rendre();
    if (s.vue.phase === 'fin') finir();
    else if (s.vue.actif === s.vue.moi) A.Tel.vibrer(60);
  }
  function animer(v) {
    var d = v.dernier;
    Sons.jouer(d.t === 'defausse' ? 'carte' : COUPS[d.t] ? d.t : 'passe');
    if (d.points && !A.calme) {
      var x = (d.joueur === v.moi ? $('moi') : $('lui')).querySelector('.score');
      if (x.animate) x.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
    }
    if (d.place !== undefined && !A.calme) {
      var p = $('rangee').children[d.place];
      if (p.animate) p.animate([{ transform: 'translateY(' + (d.joueur === v.moi ? 60 : -60) + 'px) scale(1.5)', opacity: .2 }, { transform: 'none', opacity: 1 }], { duration: 280, easing: 'cubic-bezier(.2,.8,.3,1)' });
    }
    if (v.phase === 'fin') { var id = v.id; setTimeout(function () { if (s && s.vue && s.vue.id === id && s.etape === 'jeu') finir(); }, 1100); }
    else if (v.actif === v.moi && d.joueur !== v.moi) { A.Tel.vibrer(60); setTimeout(function () { Sons.jouer('tour'); }, 350); }
  }
  function finir() {
    var v = s.vue, x = v.scores;
    s.etape = 'fin'; s.pret = false;
    A.archiver({ id: v.id, fin: v.fin, joueurs: v.joueurs, scores: x, tours: v.tour });
    A.afficherFin(v.joueurs, { scores: x, gagnant: x[0] === x[1] ? null : x[0] > x[1] ? 0 : 1 }, {
      ok: quitter,
      revanche: function () {
        s.etape = 'salon';
        if (s.role === 'invite') { envoyer({ t: 'pret' }); if (!s.lien && s.coupe) return rejoindre(s.adresse, s.adv.nom); }
        afficherSalon();
      }
    });
  }

  /* ---------- Affichage de la table ---------- */
  function carte(balise, classe, c) {
    var j = D.estJoker(c), r = !j && D.couleur(c) % 2 === 1;
    var b = el(balise, classe + ' jouee' + (j ? ' joker' : r ? ' rouge' : ''));
    b.appendChild(el('span', '', j ? (classe === 'tenue' ? 'Joker' : '') : RANGS[D.rang(c)]));
    b.appendChild(icone(j ? 'joker' : COULEURS[D.couleur(c)]));
    return b;
  }
  function nomCarte(c) { return D.estJoker(c) ? 'le Joker' : NOMS[D.rang(c)]; }
  function phrase(v) {
    var d = v.dernier;
    if (!d) return v.joueurs[v.premier] + ' commence.';
    var qui = v.joueurs[d.joueur];
    if (d.t === 'defausse') return qui + ' défausse une carte (−1).';
    if (d.t === 'deck') return qui + ' change toute sa main.';
    if (d.t === 'joker') return qui + ' pose ' + nomCarte(d.carte) + ' et prend le Joker.';
    return qui + ' pose ' + (D.estJoker(d.carte) ? 'un Joker sur ' + NOMS[d.place] : nomCarte(d.carte)) + '\u00a0: ' + COUPS[d.t] + ', +' + d.points + '.';
  }
  function rendre() {
    var v = s.vue, moi = v.moi, aMoi = v.actif === moi && v.phase === 'jeu', libre = aMoi && s.lien && !enAttente;
    [['moi', moi], ['lui', 1 - moi]].forEach(function (x) {
      var p = $(x[0]), i = x[1], actif = v.actif === i && v.phase === 'jeu';
      p.className = 'plaque ' + A.ENSEIGNES[i] + (actif ? ' actif' : '');
      p.querySelector('use').setAttribute('href', '#' + A.ENSEIGNES[i]);
      p.querySelector('.nom').textContent = v.joueurs[i];
      p.querySelector('small').textContent = actif ? (x[0] === 'moi' ? 'À toi de jouer' : 'Joue…') : '';
      p.querySelector('.score').textContent = A.nombre(v.scores[i]);
    });
    var pm = document.querySelector('.petite-main'); pm.textContent = '';
    v.adverse.forEach(function (c) { pm.appendChild(c === null ? el('i', 'dos') : carte('i', '', c)); });

    var u = choisie === null ? null : D.usage(v.plateau, choisie), but = u ? (u.cases.length === 1 ? u.cases[0] : visee) : null;
    var rg = $('rangee'); rg.textContent = '';
    v.plateau.forEach(function (c, i) {
      var b;
      if (c !== null) {
        b = carte('button', 'place', c);
        if (D.estJoker(c)) b.firstChild.textContent = RANGS[i];
        if (v.dernier && v.dernier.place === i) b.classList.add('derniere');
      } else { b = el('button', 'place', RANGS[i]); b.appendChild(el('b')); }
      if (libre && u && u.cases.indexOf(i) >= 0) {
        b.classList.add(but === i ? 'choisie' : 'visee');
        if (c === null) b.lastChild.textContent = '+' + D.valeur(v.plateau, i).points;
      }
      b.setAttribute('aria-label', (c === null ? 'Emplacement libre, ' : D.estJoker(c) ? 'Joker sur ' : 'Occupé, ') + NOMS[i]);
      rg.appendChild(b);
    });

    var mm = $('ma-main'); mm.textContent = ''; mm.className = aMoi ? '' : 'pas-mon-tour';
    v.main.forEach(function (c) {
      var b = carte('button', 'tenue', c), x = D.usage(v.plateau, c);
      if (c === choisie) b.classList.add('prise');
      if (aMoi && x && !D.estJoker(c)) {       // ce que rapporte la carte, sans avoir à compter
        var val = x.t === 'joker' ? null : D.valeur(v.plateau, x.cases[0]);
        b.appendChild(el('em', val ? val.nom : 'echange', val ? '+' + val.points : '0'));
      }
      b.setAttribute('aria-label', nomCarte(c)); b.setAttribute('aria-pressed', String(c === choisie));
      b.addEventListener('click', function () { if (!libre) return; choisie = choisie === c ? null : c; visee = null; Sons.jouer('tic'); rendre(); });
      mm.appendChild(b);
    });

    $('duel-message').textContent = s.lien ? phrase(v) : s.coupe ? 'Connexion perdue avec ' + s.adv.nom + (web ? '. Vérifiez votre connexion.' : '. Rapproche les téléphones.') : 'Connexion perdue avec ' + s.adv.nom + '. Reconnexion…';
    var j = $('duel-jouer'), aucune = !D.peutJouer(v.plateau, v.main), reste = D.MAX_DEFAUSSES - v.defausses[moi], action = null, texte;
    if (!s.lien) { texte = s.coupe ? 'Réessayer' : 'Reconnexion…'; if (s.coupe) action = function () { s.coupe = false; bt.rejoindre(s.adresse); rendre(); }; }
    else if (v.phase === 'fin') texte = 'Partie terminée';
    else if (!aMoi) texte = 'Au tour de ' + v.joueurs[1 - moi];
    else if (choisie === null) texte = aucune ? 'Aucune carte jouable' : 'Choisis une carte';
    else if (!u) texte = 'Emplacement déjà occupé';
    else if (u.t === 'joker') { texte = 'Joker remplacé, 0 point'; action = function (c) { return function () { jouer({ t: 'joker', carte: c }); }; }(choisie); }
    else if (but === null) texte = 'Choisis un emplacement';
    else {
      var w = D.valeur(v.plateau, but);
      texte = COUPS[w.nom] + ' sur ' + NOMS[but] + ', +' + w.points;
      action = function (c, p) { return function () { jouer({ t: 'poser', carte: c, place: p }); }; }(choisie, but);
    }
    j.textContent = texte; j.disabled = !action; j.action = action;
    var df = $('duel-defausse');
    df.disabled = !(libre && choisie !== null && reste > 0 && v.recues.indexOf(choisie) < 0);
    Array.prototype.forEach.call(df.querySelectorAll('.restes i'), function (p, i) { p.classList.toggle('jouee', i >= reste); });
    df.setAttribute('aria-label', 'Carte défaussée, moins 1 point, encore ' + reste + ' pour cette partie');
    $('duel-deck').disabled = !(libre && aucune);
  }
  /* Le doigt peut glisser sur la rangée : les 13 emplacements sont étroits. */
  function viser(ev) {
    if (choisie === null || !s || !s.lien || enAttente || s.vue.actif !== s.vue.moi) return;
    var u = D.usage(s.vue.plateau, choisie), r = $('rangee').getBoundingClientRect();
    if (!u || u.cases.length < 2) return;
    var x = (ev.clientX - r.left) / r.width * 13 - .5, p = u.cases.reduce(function (a, b) { return Math.abs(b - x) < Math.abs(a - x) ? b : a; });
    if (Math.abs(p - x) < 1.6 && p !== visee) { visee = p; Sons.jouer('tic'); rendre(); }
  }
  $('rangee').addEventListener('pointerdown', function (ev) {
    try { $('rangee').setPointerCapture(ev.pointerId); } catch (e) { /* sans gravité */ }   // la rangée est redessinée sous le doigt
    viser(ev);
  });
  $('rangee').addEventListener('pointermove', function (ev) { if (ev.buttons) viser(ev); });

  appui($('duel-jouer'), function () { if ($('duel-jouer').action) $('duel-jouer').action(); });
  appui($('duel-defausse'), function () { if (choisie !== null) jouer({ t: 'defausse', carte: choisie }); });
  appui($('duel-deck'), function () { jouer({ t: 'deck' }); });
  appui($('duel-regles'), A.montrerRegles);
  appui($('duel-quitter'), demanderQuitter);
  appui($('ouvrir-salon'), ouvrir);
  appui($('salon-retour'), retourSalon);
  function demanderQuitter() {
    A.dialogue('Quitter la partie ?', 'Elle s’arrête pour les deux joueurs et ne compte pas dans l’historique.', [
      { texte: 'Quitter la partie', style: 'danger', action: quitter }, { texte: 'Continuer à jouer', style: 'contour' }]);
  }
  function retourSalon() {
    if (!s) { listeOuverte = false; suiteBluetooth = null; if (web) web.oublierInvitation(); return A.accueil(); }
    if (s.vue && s.vue.phase === 'jeu') { bt.fermer(); s = null; return A.accueil(); }   // la sauvegarde reste : on pourra reprendre
    quitter();
  }

  /* ---------- Bouton Retour et reprise ---------- */
  A.retour = function () {
    if (!$('salon').hidden) { retourSalon(); return true; }
    if (!$('duel').hidden || (s && s.etape === 'tirage' && !$('table').hidden)) { demanderQuitter(); return true; }
    return false;
  };
  A.reprise = function () { if (!relire() && !(web && web.invitation())) return false; ouvrir(); return true; };

  A.demarrer();
})();
