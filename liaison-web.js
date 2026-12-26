/*
 * Version web : remplace MainActivity.java et Bluetooth.java.
 * Mêmes méthodes et mêmes événements que la version Android, mais la liaison
 * passe par WebRTC : les deux téléphones se parlent directement, chiffré.
 * Un serveur de mise en relation sert seulement à se trouver, avec un code.
 */
(function () {
  'use strict';
  var LETTRES = 'ABCDEFGHJKLMNPQRSTUVWXYZ';          // sans I ni O, faciles à confondre
  var LONGUEUR = 5, PREFIXE = 'portau-fr-', VIE = '~';
  var ESSAIS = 3, ESSAIS_REPRISE = 25, SILENCE = 12000;

  function alea(n) {
    var t = new Uint32Array(1), max = Math.floor(4294967296 / n) * n;
    do { crypto.getRandomValues(t); } while (t[0] >= max);
    return t[0] % n;
  }
  function suite(n) { var s = ''; while (s.length < n) s += LETTRES[alea(LETTRES.length)]; return s; }
  function lire(cle) { try { return localStorage.getItem(cle); } catch (e) { return null; } }
  function ecrire(cle, v) { localStorage.setItem(cle, v); return true; }
  function garder(cle, fabrique) { var v = lire(cle); if (!v) { v = fabrique(); try { ecrire(cle, v); } catch (e) { /* navigation privée */ } } return v; }
  function normaliser(c) { return String(c || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, LONGUEUR); }

  /* ---------- Liaison ---------- */
  var session = 0, pair = null, lien = null, vie = 0, tic = 0, battement = 0, essais = 0;

  function dire(s, type, donnee) { if (s === session && window.evenementBluetooth) window.evenementBluetooth(type, donnee || ''); }
  function options(jeton) {
    var o = Object.assign({}, window.PORTAU_SERVEUR);
    if (jeton) o.token = jeton;
    return o;
  }
  function detruire(p) { try { p.destroy(); } catch (e) { /* déjà fermé */ } }
  function fermer() {
    session++;
    clearInterval(battement);
    var l = lien, p = pair;
    lien = null; pair = null;
    if (p) setTimeout(function () { detruire(p); }, l ? 500 : 0);   // laisse partir le dernier message
  }

  function heberger() {
    fermer();
    var s = session, echecs = 0;
    (function ouvrir() {
      if (s !== session) return;
      // Le même jeton permet de reprendre le même code après une fermeture de l'application.
      var p = pair = new Peer(PREFIXE + garder('code', function () { return suite(LONGUEUR); }), options(garder('jeton-serveur', function () { return suite(16); })));
      var fini = false;
      function recommencer() {
        if (fini || s !== session || p !== pair) return;
        fini = true;
        if (++echecs >= 5 && !lien) { fermer(); session = s; dire(s, 'erreur'); session++; return; }
        detruireSansLien(p);
        setTimeout(ouvrir, Math.min(8000, 1000 * echecs));
      }
      p.on('open', function () { echecs = 0; });
      p.on('disconnected', function () { if (lien) setTimeout(rappelerServeur, 1500); else recommencer(); });
      p.on('error', function (e) { if (['peer-unavailable', 'webrtc'].indexOf(e.type) < 0 && !lien) recommencer(); });
      p.on('connection', function (c) {
        c.on('open', function () {
          if (s !== session) return c.close();
          var qui = c.metadata && c.metadata.jeton;
          if (lien && lien.jeton !== qui) {           // la place est prise
            c.send(JSON.stringify({ t: 'refus', motif: 'occupe' }));
            setTimeout(function () { c.close(); }, 800);
            return;
          }
          if (lien) perdre(s, lien);                  // le même joueur revient avant qu'on ait vu la coupure
          brancher(s, c, qui);
        });
      });
      function rappelerServeur() { if (s === session && p === pair && p.disconnected && !p.destroyed) { try { p.reconnect(); } catch (e) { /* nouvel essai plus tard */ } setTimeout(rappelerServeur, 5000); } }
    })();
  }
  function detruireSansLien(p) { if (!lien) detruire(p); }

  function rejoindre(code) {
    fermer();
    essais = ESSAIS;
    appeler(session, normaliser(code));
  }
  function appeler(s, code) {
    if (s !== session) return;
    if (pair) detruire(pair);
    var p = pair = new Peer(options()), fini = false;
    var limite = setTimeout(rate, 12000);
    function rate() {
      if (fini || s !== session || p !== pair) return;
      fini = true; clearTimeout(limite);
      detruire(p);
      if (--essais <= 0) return dire(s, 'echec');
      setTimeout(function () { appeler(s, code); }, 1500);
    }
    p.on('error', function () { if (!lien) rate(); });
    p.on('open', function () {
      if (fini || s !== session) return;
      var c = p.connect(PREFIXE + code, { reliable: true, serialization: 'raw', metadata: { jeton: garder('jeton-lien', function () { return suite(16); }) } });
      c.on('open', function () {
        if (fini || s !== session) return c.close();
        fini = true; clearTimeout(limite);
        c.surPerte = function () { essais = ESSAIS_REPRISE; setTimeout(function () { appeler(s, code); }, 700); };
        brancher(s, c, '');
      });
      c.on('error', rate);
      c.on('close', rate);
    });
  }

  function brancher(s, c, jeton) {
    lien = c; c.jeton = jeton; vie = tic = Date.now();
    c.on('data', function (d) {
      if (c !== lien || s !== session) return;
      vie = Date.now();
      if (d !== VIE && typeof d === 'string') dire(s, 'message', d);
    });
    c.on('close', function () { perdre(s, c); });
    c.on('error', function () { perdre(s, c); });
    clearInterval(battement);
    battement = setInterval(function () {
      var m = Date.now();
      if (m - tic > 6000) vie = m;                    // l'application était en veille : on laisse une chance
      tic = m;
      if (m - vie > SILENCE) return perdre(s, c);
      try { c.send(VIE); } catch (e) { perdre(s, c); }
    }, 2500);
    dire(s, 'connecte');
  }
  function perdre(s, c) {
    if (c !== lien || s !== session) return;
    lien = null; clearInterval(battement);
    try { c.close(); } catch (e) { /* déjà fermé */ }
    dire(s, 'perdu');
    if (c.surPerte) c.surPerte();
  }

  /* ---------- Écran allumé ---------- */
  var veille = null, garderAllume = false;
  function allumer() {
    if (!garderAllume || !navigator.wakeLock || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(function (v) { if (garderAllume) veille = v; else v.release(); }).catch(function () { /* économie d'énergie */ });
  }
  document.addEventListener('visibilitychange', allumer);

  var invite = normaliser(location.hash.slice(1));
  if (invite.length !== LONGUEUR) invite = '';

  window.LiaisonWeb = {
    LONGUEUR: LONGUEUR, normaliser: normaliser,
    nouveauCode: function () { ecrire('code', suite(LONGUEUR)); },
    code: function () { return garder('code', function () { return suite(LONGUEUR); }); },
    invitation: function () { return invite; },
    oublierInvitation: function () { invite = ''; if (location.hash) history.replaceState(null, '', location.pathname + location.search); },
    lienInvitation: function (code) { return location.href.split('#')[0] + '#' + code; },
    qr: function (texte) { var q = qrcode(0, 'M'); q.addData(texte); q.make(); return q.createSvgTag({ cellSize: 4, margin: 12, scalable: true }); },
    couper: function () { if (lien) lien.close(); }      // pour les tests
  };
  window.Android = {
    lire: lire, ecrire: ecrire,
    vibrer: function (ms) { if (navigator.vibrate) navigator.vibrate(ms); },
    ecranAllume: function (oui) { garderAllume = oui; if (oui) allumer(); else if (veille) { veille.release(); veille = null; } },
    quitter: function () { /* une page ne se ferme pas elle-même */ },
    btEtat: function () { return !window.RTCPeerConnection ? 'absent' : navigator.onLine === false ? 'eteint' : 'pret'; },
    btPreparer: function () { }, btNom: function () { return ''; }, btAppareils: function () { return '[]'; },
    btHeberger: heberger, btRejoindre: rejoindre, btFermer: fermer,
    btEnvoyer: function (m) { if (lien) { try { lien.send(m); } catch (e) { perdre(session, lien); } } },
    btReglages: function () { }, btReglagesAppli: function () { }
  };
})();
