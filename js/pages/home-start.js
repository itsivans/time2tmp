// Runs before the deferred SDKs. Only a local calendar date is remembered.
const HomeStart = (() => {
  const key = 'tt_home_opened';
  const today = 'tempus:' + new Date().toDateString();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let storage;
  try {
    storage = localStorage.getItem('tt_trusted_device') === 'true' ? localStorage : sessionStorage;
    if (storage.getItem(key) === today) document.documentElement.classList.add('return-visit');
  } catch { /* Storage is optional. */ }

  const slow = setTimeout(() => {
    const notice = document.getElementById('slowStart');
    if (notice && document.body.classList.contains('preauth')) notice.hidden = false;
  }, 6000);

  function syncMotion() {
    const header = document.querySelector('.wordmark');
    header.disabled = reduced.matches || document.body.classList.contains('home-still') ||
      !Element.prototype.animate || !Element.prototype.getAnimations;
    header.setAttribute('aria-label',header.disabled?'Tempus':'Tempus · Rivedi animazione di avvio');
  }

  function canAnimate() {
    return !document.hidden && !document.querySelector('.wordmark').disabled;
  }

  // The face is drawn by CSS while the SDKs load. Only the remaining
  // part of that first revolution needs to precede the move to the header.
  function launch() {
    const body = document.body;
    const splash = document.getElementById('splash');
    const header = document.querySelector('.wordmark');
    body.classList.add('launching');
    body.classList.remove('preauth');
    const hand = splash.querySelector('.ora-hand').getAnimations()[0];
    const remaining = hand ? Math.max(0, 940 - (hand.currentTime || 0)) : 0;
    const timer = setTimeout(fly, remaining);
    // A cancelled or unsupported visual transition must never cover the app.
    const fallback = setTimeout(finish, remaining + 700);
    const actions = new AbortController();
    const options = {signal:actions.signal};
    splash.addEventListener('click',finish,options);
    document.addEventListener('keydown',finish,options);
    document.addEventListener('visibilitychange',finish,options);
    window.addEventListener('scroll',finish,options);

    function finish() {
      actions.abort();
      clearTimeout(timer);
      clearTimeout(fallback);
      body.classList.remove('launching');
      splash.classList.remove('departing');
      splash.getAnimations({subtree:true}).forEach(animation=>animation.cancel());
    }

    function fly() {
      if (!canAnimate() || document.querySelector('dialog[open]')) return finish();
      window.addEventListener('resize',finish,options);
      const timing = {duration:465,easing:'cubic-bezier(.5,0,.2,1)',fill:'forwards'};
      const move = (item, target) => {
        const from = item.getBoundingClientRect(), to = target.getBoundingClientRect();
        const x = to.left - from.left, y = to.top - from.top;
        return item.animate([
          {translate:'0 0',scale:1,transformOrigin:'top left'},
          {translate:x+'px '+y+'px',scale:to.width/from.width,transformOrigin:'top left'}
        ],timing);
      };
      splash.querySelector('.launch-orbit').animate([{opacity:1},{opacity:0}],{duration:180,fill:'forwards'});
      splash.classList.add('departing');
      move(splash.querySelector('.launch-logo span'),header.querySelector('span'));
      move(splash.querySelector('.ora-mark'),header.querySelector('img')).onfinish=finish;
    }
  }

  function reveal() {
    const body = document.body;
    if (!body.classList.contains('preauth')) return;
    clearTimeout(slow);
    document.getElementById('slowStart').hidden = true;
    try { storage?.setItem(key, today); } catch { /* Private browsing. */ }
    const header = document.querySelector('.wordmark');
    reduced.addEventListener?.('change',syncMotion);
    header.onclick = () => {
      if(canAnimate() && !body.classList.contains('launching')) launch();
    };
    if (canAnimate() && !document.documentElement.classList.contains('return-visit') &&
        !location.hash && !window.scrollY) launch();
    else body.classList.remove('preauth');
  }
  return {reveal,syncMotion};
})();
