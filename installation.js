/* Version web : fonctionnement hors ligne et installation sur l'écran d'accueil. */
(function () {
  'use strict';
  var A = window.App, bouton = document.getElementById('installer'), demande = null;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('service-worker.js').catch(function () { /* sans hors-ligne */ });
  var installee = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  bouton.hidden = !!installee;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); demande = e; });
  window.addEventListener('appinstalled', function () { bouton.hidden = true; });
  A.appui(bouton, function () {
    if (demande) { demande.prompt(); demande = null; return; }
    var iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
    A.dialogue('Installer Portau', iphone ?
      'Dans Safari, touche le bouton Partager (un carré avec une flèche vers le haut), puis « Sur l’écran d’accueil » et « Ajouter ».' :
      'Dans le menu du navigateur, touche « Installer l’application » ou « Ajouter à l’écran d’accueil ».', [{ texte: 'Fermer', style: 'contour' }]);
  });
})();
