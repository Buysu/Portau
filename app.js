(function () {
  'use strict';
  var R = window.Regles;
  var $ = function (id) { return document.getElementById(id); };
  var tous = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };
  var calme = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Pont vers Android (remplacé par le navigateur pendant les tests) ---------- */
  var natif = window.Android || null;
  var Tel = {
    lire: function (cle) {
      try { return natif ? natif.lire(cle) : localStorage.getItem(cle); } catch (e) { return null; }
    },
    ecrire: function (cle, valeur) {
      try { if (natif) return natif.ecrire(cle, valeur); localStorage.setItem(cle, valeur); return true; } catch (e) { return false; }
    },
    vibrer: function (ms) { try { if (natif && reglages.vibration) natif.vibrer(ms); } catch (e) { /* sans effet */ } },
    ecranAllume: function (oui) { try { if (natif) natif.ecranAllume(oui); } catch (e) { /* sans effet */ } },
    quitter: function () { try { if (natif) natif.quitter(); } catch (e) { /* sans effet */ } },
    bt: {
      etat: function () { return natif ? natif.btEtat() : 'absent'; },
      preparer: function () { natif.btPreparer(); },
      nom: function () { return natif.btNom(); },
      appareils: function () { try { return JSON.parse(natif.btAppareils()); } catch (e) { return []; } },
      heberger: function () { natif.btHeberger(); },
      rejoindre: function (adresse) { natif.btRejoindre(adresse); },
      envoyer: function (ligne) { natif.btEnvoyer(ligne); },
      fermer: function () { if (natif) natif.btFermer(); },
      reglages: function () { natif.btReglages(); },
      reglagesAppli: function () { natif.btReglagesAppli(); }
    }
  };
  function lireJson(cle, defaut, valide) {
    try { var v = JSON.parse(Tel.lire(cle)); return v && valide(v) ? v : defaut; } catch (e) { return defaut; }
  }

  /* ---------- Données ---------- */
  var partie = R.relire(Tel.lire('partie'));
  var historique = lireJson('historique', [], Array.isArray).filter(function (h) {
    return h && Array.isArray(h.joueurs) && h.joueurs.length === 2 && h.joueurs.every(function (n) { return typeof n === 'string'; }) &&
      Array.isArray(h.scores) && h.scores.length === 2 && h.scores.every(Number.isFinite);
  });
  var reglages = Object.assign({ son: true, vibration: true, noms: ['', ''] },
    lireJson('reglages', {}, function (v) { return typeof v === 'object' && (!v.noms || Array.isArray(v.noms)); }));

  function sauver() {
    if (!Tel.ecrire('partie', partie ? JSON.stringify(partie) : '')) dire('Sauvegarde impossible : la mémoire du téléphone est peut-être pleine.');
  }
  function sauverHistorique() { Tel.ecrire('historique', JSON.stringify(historique)); }
  function archiver(ligne) {
    if (historique.some(function (h) { return h.id === ligne.id; })) return;
    historique.unshift(ligne); historique = historique.slice(0, 500); sauverHistorique();
  }
  function sauverReglages() { Tel.ecrire('reglages', JSON.stringify(reglages)); }

  /* ---------- Appuis : tout passe par ici ----------
   * Après un appui accepté, les suivants sont ignorés pendant un court instant.
   * Le délai est plus long quand le tour change, pour qu'un double appui sur
   * « Posé » ne donne jamais 2 points à l'adversaire.
   */
  var DELAI = 350, DELAI_TOUR = 900;
  var verrouJusqua = 0, minuterieVerrou = 0;
  function verrouiller(ms) {
    verrouJusqua = Math.max(verrouJusqua, performance.now() + ms);
    $('commandes').classList.add('verrou');
    clearTimeout(minuterieVerrou);
    minuterieVerrou = setTimeout(function () { $('commandes').classList.remove('verrou'); }, verrouJusqua - performance.now());
  }
  function appui(element, action) {
    element.addEventListener('click', function (ev) {
      ev.preventDefault();
      if (performance.now() < verrouJusqua) return;
      verrouiller(DELAI);
      action(ev);
    });
  }

  /* ---------- Outils d'affichage ---------- */
  function el(balise, classe, texte) {
    var e = document.createElement(balise);
    if (classe) e.className = classe;
    if (texte != null) e.textContent = texte;
    return e;
  }
  function icone(nom, classe) {
    var ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), u = document.createElementNS(ns, 'use');
    if (classe) s.setAttribute('class', classe);
    u.setAttribute('href', '#' + nom); s.appendChild(u);
    return s;
  }
  var ENSEIGNES = ['pique', 'coeur'];
  function nombre(n) { return n < 0 ? '−' + (-n) : String(n); }
  function signe(n) { return n > 0 ? '+' + n : nombre(n); }
  function points(n) { return nombre(n) + (Math.abs(n) < 2 ? ' point' : ' points'); }
  function pluriel(n, mot) { return n + ' ' + mot + (n < 2 ? '' : 's'); }
  /* Plus grand chiffre possible qui tient dans la carte, selon le nombre de caractères. */
  function ajusterScore(carte) {
    var s = carte.querySelector('.score'), l = carte.clientWidth - 22, h = carte.clientHeight - 62;
    if (l <= 0 || h <= 0) return;
    var n = Math.max(2, s.textContent.length);
    s.style.fontSize = Math.floor(Math.min(l / (n * 0.53), h * 1.05)) + 'px';
    var nom = carte.querySelector('.nom'), t = 20;
    do { nom.style.fontSize = t + 'px'; } while (nom.scrollWidth > nom.clientWidth && --t >= 14);
  }
  var minuterieMessage = 0;
  function dire(texte) {
    $('message').textContent = texte; $('message').hidden = false;
    clearTimeout(minuterieMessage);
    minuterieMessage = setTimeout(function () { $('message').hidden = true; }, 2400);
  }
  function montrer(id) {
    tous('.ecran').forEach(function (e) { e.hidden = e.id !== id; });
    if (document.activeElement) document.activeElement.blur();
    arreterPluie();
    Tel.ecranAllume(['table', 'salon', 'duel'].indexOf(id) >= 0);
    verrouiller(DELAI);
  }

  /* ---------- Feuille du bas (dialogues) ---------- */
  var fermerDialogue = null;
  function dialogue(titre, corps, boutons) {
    var f = $('feuille');
    f.querySelector('h2').textContent = titre;
    var c = f.querySelector('.corps'); c.textContent = '';
    if (typeof corps === 'string') c.textContent = corps; else c.appendChild(corps);
    var p = f.querySelector('.pied'); p.textContent = '';
    boutons.forEach(function (b) {
      var x = el('button', 'bouton ' + b.style, b.texte);
      appui(x, function () { fermer(); if (b.action) b.action(); });
      p.appendChild(x);
    });
    $('voile').hidden = false; c.scrollTop = 0;
    verrouiller(500);          // un double appui ne doit pas valider la confirmation
    fermerDialogue = fermer;
    if (!calme && f.animate) f.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 220, easing: 'ease-out' });
  }
  function fermer() { $('voile').hidden = true; fermerDialogue = null; }
  appui($('voile'), function (ev) { if (ev.target === $('voile')) fermer(); });

  /* ---------- Réglages ---------- */
  function rendreReglages() {
    Sons.regler(reglages.son);
    tous('[data-reglage]').forEach(function (b) {
      var c = b.dataset.reglage, oui = reglages[c];
      b.textContent = '';
      b.appendChild(icone(c === 'son' ? (oui ? 'i-son' : 'i-muet') : (oui ? 'i-vibre' : 'i-fixe')));
      b.setAttribute('aria-label', c === 'son' ? 'Son' : 'Vibrations');
      b.setAttribute('aria-pressed', String(oui));
    });
  }
  tous('[data-reglage]').forEach(function (b) {
    appui(b, function () {
      var c = b.dataset.reglage;
      reglages[c] = !reglages[c];
      sauverReglages(); rendreReglages();
      if (c === 'son') { Sons.jouer('pose'); dire(reglages.son ? 'Son activé' : 'Son coupé'); }
      else { Tel.vibrer(40); dire(reglages.vibration ? 'Vibrations activées' : 'Vibrations coupées'); }
    });
  });

  /* ---------- Accueil ---------- */
  function accueil() {
    partie = null;
    $('nom1').value = reglages.noms[0] || ''; $('nom2').value = reglages.noms[1] || '';
    rendreBilan();
    montrer('accueil');
  }
  function rendreBilan() {
    var n = R.noms($('nom1').value, $('nom2').value), f = R.faceAFace(historique, n[0], n[1]);
    $('bilan').textContent = !f.parties ? '' :
      n[0] + ' ' + f.victoires[0] + ' – ' + f.victoires[1] + ' ' + n[1] + ' en ' + pluriel(f.parties, 'partie');
  }
  ['nom1', 'nom2'].forEach(function (id) { $(id).addEventListener('input', rendreBilan); });
  $('nom1').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('nom2').focus(); } });
  $('nom2').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('nom2').blur(); } });
  $('formulaire').addEventListener('submit', function (e) { e.preventDefault(); });
  appui($('lancer'), function () {
    reglages.noms = [$('nom1').value.trim(), $('nom2').value.trim()];
    sauverReglages();
    lancer(reglages.noms[0], reglages.noms[1]);
  });

  function montrerRegles() {
    dialogue('Règles du Portau', $('texte-regles').content.cloneNode(true), [{ texte: 'Fermer', style: 'contour' }]);
  }
  appui($('ouvrir-regles'), montrerRegles);

  function auHasard() { return crypto.getRandomValues(new Uint8Array(1))[0] & 1; }
  function lancer(n1, n2) {
    partie = R.nouvelle(n1, n2, auHasard, Date.now());
    sauver();                  // le sort est fixé avant l'animation : fermer l'application ne le change pas
    tirage(true);
  }

  /* ---------- Table : cartes communes au tirage et à la partie ---------- */
  function rendreCartes(joueurs, e, designe) {
    [0, 1].forEach(function (i) {
      var c = $('carte' + i);
      c.querySelector('.nom').textContent = joueurs[i];
      c.querySelector('.score').textContent = nombre(e.scores[i]);
      c.classList.toggle('actif', designe === i);
      c.classList.toggle('repos', designe !== i);
      ajusterScore(c);
    });
    $('jeton-tour').classList.toggle('droite', designe === 1);
  }
  function ouvrirTable(phase) {
    $('tirage').hidden = phase !== 'tirage';
    $('commandes').hidden = phase !== 'jeu';
    $('ouvrir-feuille').hidden = phase !== 'jeu';
    montrer('table');
  }

  /* ---------- Tirage ---------- */
  var numeroTirage = 0, apresTirage = null;
  function tirage(anime) {
    tirer(partie.joueurs, partie.premier, anime, function () { partie = R.commencer(partie); sauver(); jeu(); });
  }
  /* Montre qui commence, puis appelle suite() quand on touche « Commencer ». */
  function tirer(joueurs, gagnant, anime, suite) {
    var e = { scores: [0, 0] }, numero = ++numeroTirage;
    apresTirage = suite;
    ouvrirTable('tirage');
    $('commencer').disabled = true;
    function fini() {
      rendreCartes(joueurs, e, gagnant);
      $('tirage-texte').textContent = joueurs[gagnant] + ' commence';
      $('commencer').disabled = false;
      verrouiller(DELAI);
      Sons.jouer('choisi'); Tel.vibrer(60);
    }
    if (!anime || calme) return fini();
    $('tirage-texte').textContent = 'Qui commence ?';
    var sauts = 13, i = 0, jeton = $('jeton-tour');
    (function saut() {
      if (numero !== numeroTirage || $('table').hidden || $('tirage').hidden) { jeton.style.transitionDuration = ''; return; }
      if (i === sauts) { jeton.style.transitionDuration = ''; return fini(); }
      var duree = 80 + 260 * Math.pow(i / (sauts - 1), 2.4);
      jeton.style.transitionDuration = duree + 'ms';
      rendreCartes(joueurs, e, (gagnant + sauts - 1 - i) % 2);   // le dernier saut tombe toujours sur le joueur désigné
      Sons.jouer('tic');
      i++;
      setTimeout(saut, duree + 30);
    })();
  }
  appui($('commencer'), function () { apresTirage(); });

  /* ---------- Partie ---------- */
  function jeu() { ouvrirTable('jeu'); rendreJeu(); }
  function rendreJeu() {
    var e = R.etat(partie), derniere = partie.actions[partie.actions.length - 1];
    rendreCartes(partie.joueurs, e, e.actif);
    $('ouvrir-feuille').textContent = 'Tour ' + e.tour;
    $('ouvrir-feuille').setAttribute('aria-label', 'Tour ' + e.tour + ', voir la feuille de partie');
    $('annonce').textContent = 'À ' + partie.joueurs[e.actif] + ' de jouer. ' + partie.joueurs[0] + ' ' + e.scores[0] + ', ' + partie.joueurs[1] + ' ' + e.scores[1] + '.';
    var d = document.querySelector('[data-action="defausse"]'), reste = Math.max(0, R.MAX_DEFAUSSES - e.defausses[e.actif]);
    d.disabled = reste === 0;
    d.setAttribute('aria-label', 'Carte défaussée, moins 1 point, encore ' + reste + ' pour cette partie');
    Array.prototype.forEach.call(d.querySelectorAll('.restes i'), function (p, i) { p.classList.toggle('jouee', i >= reste); });
    $('annuler').disabled = !derniere;
    $('annuler').querySelector('small').textContent = derniere ? R.ACTIONS[derniere].nom : '';
  }
  function rebond(i) {
    var s = $('carte' + i).querySelector('.score');
    if (!calme && s.animate) s.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
  }
  /* Le jeton appuyé vole jusqu'à la carte du joueur. */
  function voler(bouton, i, ensuite) {
    var b = bouton.querySelector('b');
    if (calme || !b || !b.animate || !bouton.classList.contains('jeton')) return ensuite();
    var de = b.getBoundingClientRect(), vers = $('carte' + i).getBoundingClientRect(), v = el('div', 'vol ' + bouton.className);
    v.appendChild(b.cloneNode(true));
    v.style.left = de.left + 'px'; v.style.top = de.top + 'px';
    document.body.appendChild(v);
    var dx = vers.left + vers.width / 2 - de.left - de.width / 2, dy = vers.top + vers.height / 2 - de.top - de.height / 2;
    v.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.7)', opacity: 1, offset: .85 }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.3)', opacity: 0 }],
      { duration: 300, easing: 'cubic-bezier(.3,0,.3,1)', fill: 'forwards' });
    setTimeout(function () { v.remove(); ensuite(); }, 290);
  }
  tous('[data-action]').forEach(function (b) {
    appui(b, function () {
      var type = b.dataset.action, joueur = R.etat(partie).actif, avant = partie;
      partie = R.jouer(partie, type);
      if (partie === avant) return;
      sauver();                // enregistré avant toute animation
      var action = R.ACTIONS[type];
      verrouiller(action.finTour ? DELAI_TOUR : DELAI);
      Sons.jouer(type === 'defausse' ? 'carte' : action.points ? type : 'passe');
      Tel.vibrer(action.finTour ? 45 : 20);
      voler(b, joueur, function () {
        if (!partie || partie.phase !== 'jeu') return;
        rendreJeu();
        if (action.points) rebond(joueur);
      });
    });
  });
  appui($('annuler'), function () {
    var derniere = partie.actions[partie.actions.length - 1];
    if (!derniere) return;
    partie = R.annuler(partie); sauver();
    verrouiller(500);
    Sons.jouer('annuler'); Tel.vibrer(20);
    rendreJeu();
    if (R.ACTIONS[derniere].points) rebond(R.etat(partie).actif);
    dire('Annulé : ' + R.ACTIONS[derniere].nom);
  });
  appui($('terminer'), function () {
    var s = R.etat(partie).scores;
    dialogue('Terminer la partie ?', partie.joueurs[0] + ' : ' + points(s[0]) + ', ' + partie.joueurs[1] + ' : ' + points(s[1]) + '.', [
      { texte: 'Terminer la partie', style: 'laiton', action: function () {
        partie = R.terminer(partie, Date.now());
        if (partie.actions.length) archiver(R.resume(partie));
        sauver(); fin();
      } },
      { texte: 'Continuer à jouer', style: 'contour' }
    ]);
  });

  /* ---------- Feuille de partie ---------- */
  function feuillePartie() {
    var boite = el('div'), tours = R.feuille(partie);
    if (!tours.length) boite.textContent = 'Aucune action jouée pour le moment.';
    tours.reverse().forEach(function (t) {
      var l = el('div', 'feuille-tour'), defausses = t.actions.filter(function (a) { return a === 'defausse'; }).length;
      var parts = [];
      if (defausses) parts.push(defausses + (defausses > 1 ? ' cartes défaussées' : ' carte défaussée'));
      t.actions.forEach(function (a) { if (a !== 'defausse') parts.push(R.ACTIONS[a].nom); });
      var texte = el('div'), ens = icone(ENSEIGNES[t.joueur], ENSEIGNES[t.joueur]);
      texte.appendChild(el('strong', '', 'Tour ' + t.tour + ', ' + partie.joueurs[t.joueur]));
      texte.appendChild(el('br')); texte.appendChild(el('small', '', parts.join(', ') + ' (' + signe(t.points) + ')'));
      l.appendChild(ens); l.appendChild(texte);
      l.appendChild(el('b', '', nombre(t.scores[0]) + ' – ' + nombre(t.scores[1])));
      boite.appendChild(l);
    });
    dialogue('Feuille de partie', boite, [{ texte: 'Fermer', style: 'contour' }]);
  }
  appui($('ouvrir-feuille'), feuillePartie);
  appui($('fin-feuille'), function () { actionsFin.feuille(); });

  /* ---------- Fin ---------- */
  var actionsFin = null;
  function fin() {
    afficherFin(partie.joueurs, R.resultat(partie), {
      ok: function () { partie = null; sauver(); accueil(); },
      revanche: function () { var j = partie.joueurs; lancer(j[0], j[1]); },
      feuille: feuillePartie
    });
  }
  function afficherFin(joueurs, r, actions) {
    var g = r.gagnant, zone = $('fin-cartes');
    actionsFin = actions;
    $('fin-feuille').hidden = !actions.feuille;
    zone.textContent = '';
    $('fin-titre').textContent = g === null ? 'Égalité' : joueurs[g] + ' gagne !';
    $('fin-detail').textContent = g === null ? 'Les deux joueurs ont ' + points(r.scores[0]) + '.' :
      'Victoire avec ' + points(r.scores[g]) + ', contre ' + nombre(r.scores[1 - g]) + '.';
    montrer('fin');
    [0, 1].forEach(function (i) {
      var c = el('div', 'carte ' + ENSEIGNES[i] + (g === null ? '' : i === g ? ' gagnante' : ' perdante'));
      c.appendChild(icone(ENSEIGNES[i], 'coin')); c.appendChild(el('span', 'nom', joueurs[i]));
      c.appendChild(el('strong', 'score', nombre(r.scores[i]))); c.appendChild(icone(ENSEIGNES[i], 'coin bas'));
      zone.appendChild(c); ajusterScore(c);
      if (i === g && !calme && c.animate) c.animate([{ transform: 'translateY(60px) rotateY(180deg) scale(.6)' }, { transform: 'translateY(-14px) rotateY(0) scale(1.06)', offset: .75 }, { transform: 'none' }], { duration: 750, easing: 'ease-out' });
    });
    verrouiller(700);
    if (g === null) { Sons.jouer('egalite'); Tel.vibrer(60); }
    else { Sons.jouer('victoire'); Tel.vibrer(250); pluie(); }
  }
  appui($('fin-ok'), function () { actionsFin.ok(); });
  appui($('revanche'), function () { actionsFin.revanche(); });

  /* Pluie d'enseignes et de jetons de laiton */
  var animation = 0;
  function arreterPluie() { cancelAnimationFrame(animation); animation = 0; }
  function pluie() {
    if (calme) return;
    var toile = $('pluie'), c = toile.getContext('2d'), k = Math.min(2, window.devicePixelRatio || 1);
    var L = toile.clientWidth, H = toile.clientHeight;
    toile.width = L * k; toile.height = H * k;
    var formes = ENSEIGNES.map(function (n) { return new Path2D(document.querySelector('#' + n + ' path').getAttribute('d')); });
    var couleurs = ['#f7f1e1', '#d8394a', '#e2b04a'], morceaux = [];
    for (var i = 0; i < 90; i++) morceaux.push({
      x: Math.random() * L, y: -30 - Math.random() * H * 1.1, v: 150 + Math.random() * 170, t: 12 + Math.random() * 16,
      a: Math.random() * 6.28, r: (Math.random() - .5) * 5, b: Math.random() * 6.28, g: i % 3
    });
    var debut = 0, avant = 0;
    animation = requestAnimationFrame(function image(t) {
      if (!debut) { debut = t; avant = t; }
      var dt = Math.min(.05, (t - avant) / 1000), visible = false; avant = t;
      c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, L, H);
      morceaux.forEach(function (m) {
        m.y += m.v * dt; m.a += m.r * dt;
        if (m.y > H + 30) return;
        visible = true;
        c.save();
        c.translate(m.x + Math.sin(m.y / 60 + m.b) * 16, m.y); c.rotate(m.a); c.scale(m.t / 100, m.t / 100);
        c.fillStyle = couleurs[m.g];
        if (m.g === 2) { c.beginPath(); c.ellipse(0, 0, 48, 48 * Math.abs(Math.cos(m.a * 1.5)) + 3, 0, 0, 6.29); c.fill(); }
        else { c.translate(-50, -50); c.fill(formes[m.g]); }
        c.restore();
      });
      animation = visible ? requestAnimationFrame(image) : 0;
    });
  }

  /* ---------- Historique ---------- */
  var onglet = 'parties';
  function ouvrirHistorique() { rendreHistorique(); montrer('historique'); }
  function dateFr(ms) {
    return new Date(ms).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  function rendreHistorique() {
    var l = $('liste'); l.textContent = '';
    tous('[data-onglet]').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.onglet === onglet)); });
    if (!historique.length) { l.appendChild(el('p', 'vide', 'Les parties terminées apparaîtront ici.')); return; }
    if (onglet === 'joueurs') {
      var t = el('table'), tete = el('tr');
      ['Joueur', 'Parties', 'Gagnées', 'Record', 'Moyenne'].forEach(function (x) { tete.appendChild(el('th', '', x)); });
      t.appendChild(tete);
      R.statistiques(historique).forEach(function (s) {
        var r = el('tr');
        [s.nom, s.parties, s.victoires, nombre(s.record), nombre(s.moyenne)].forEach(function (x) { r.appendChild(el('td', '', x)); });
        t.appendChild(r);
      });
      l.appendChild(t); return;
    }
    historique.forEach(function (h) {
      var r = el('div', 'ligne'), d = el('div'), p = el('p');
      [0, 1].forEach(function (i) { p.appendChild(el('span', h.scores[i] > h.scores[1 - i] ? 'gagne' : '', h.joueurs[i] + ' ' + nombre(h.scores[i]))); });
      d.appendChild(p); d.appendChild(el('small', '', dateFr(h.fin) + ', ' + pluriel(h.tours, 'tour')));
      var x = el('button', 'rond'); x.appendChild(icone('i-poubelle')); x.setAttribute('aria-label', 'Supprimer cette partie');
      appui(x, function () {
        dialogue('Supprimer cette partie ?', h.joueurs[0] + ' ' + nombre(h.scores[0]) + ', ' + h.joueurs[1] + ' ' + nombre(h.scores[1]) + '. Les statistiques seront recalculées.', [
          { texte: 'Garder', style: 'contour' },
          { texte: 'Supprimer', style: 'danger', action: function () {
            historique = historique.filter(function (y) { return y !== h; }); sauverHistorique(); rendreHistorique();
          } }]);
      });
      r.appendChild(d); r.appendChild(x); l.appendChild(r);
    });
    var tout = el('button', 'bouton contour', 'Effacer l’historique'); tout.id = 'tout-effacer';
    appui(tout, function () {
      dialogue('Effacer tout l’historique ?', pluriel(historique.length, 'partie') + ' et toutes les statistiques seront supprimées définitivement.', [
        { texte: 'Garder', style: 'contour' },
        { texte: 'Tout effacer', style: 'danger', action: function () { historique = []; sauverHistorique(); rendreHistorique(); } }]);
    });
    l.appendChild(tout);
  }
  appui($('ouvrir-historique'), ouvrirHistorique);
  appui($('fermer-historique'), accueil);
  tous('[data-onglet]').forEach(function (b) { appui(b, function () { onglet = b.dataset.onglet; rendreHistorique(); }); });

  /* ---------- Bouton Retour d'Android ---------- */
  var dernierRetour = -1e9;
  window.retourAndroid = function () {
    if (fermerDialogue) return fermer();
    if (!$('historique').hidden) return accueil();
    if (App.retour && App.retour()) return;
    if (!$('fin').hidden) return actionsFin.ok();
    if (!$('table').hidden) {
      if (performance.now() - dernierRetour < 2400) return Tel.quitter();
      dernierRetour = performance.now();
      return dire('Encore un retour pour quitter. La partie est sauvegardée.');
    }
    Tel.quitter();
  };

  window.addEventListener('resize', function () { tous('.carte').forEach(function (c) { if (c.querySelector('.score')) ajusterScore(c); }); });

  /* ---------- Partagé avec duel.js (partie à deux téléphones) ---------- */
  var App = window.App = {
    $: $, el: el, icone: icone, appui: appui, verrouiller: verrouiller, dire: dire, montrer: montrer, dialogue: dialogue,
    nombre: nombre, signe: signe, pluriel: pluriel, calme: calme, Tel: Tel, reglages: reglages, sauverReglages: sauverReglages,
    lireJson: lireJson, archiver: archiver, accueil: accueil, tirer: tirer, afficherFin: afficherFin, montrerRegles: montrerRegles,
    ENSEIGNES: ENSEIGNES, retour: null, reprise: null, demarrer: demarrer
  };

  /* ---------- Démarrage : on reprend là où on s'était arrêté ---------- */
  function demarrer() {
    rendreReglages();
    if (!partie) { if (!App.reprise || !App.reprise()) accueil(); }
    else if (partie.phase === 'tirage') tirage(false);
    else if (partie.phase === 'jeu') { jeu(); if (partie.actions.length) dire('Partie reprise'); }
    else fin();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { window.dispatchEvent(new Event('resize')); });
  }
})();
