// Runs before the deferred SDKs. Only a local calendar date is remembered.
const HomeStart = (() => {
  const key = 'tt_home_opened';
  const today = new Date().toDateString();
  let storage;
  try {
    storage = localStorage.getItem('tt_trusted_device') === 'true' ? localStorage : sessionStorage;
    if (storage.getItem(key) === today) document.documentElement.classList.add('return-visit');
  } catch { /* Storage is optional. */ }

  const slow = setTimeout(() => {
    const notice = document.getElementById('slowStart');
    if (notice && document.body.classList.contains('preauth')) notice.hidden = false;
  }, 6000);

  function reveal() {
    const body = document.body;
    if (!body.classList.contains('preauth')) return;
    clearTimeout(slow);
    document.getElementById('slowStart').hidden = true;
    const logo = document.querySelector('.launch-logo');
    const start = logo.getBoundingClientRect();
    body.classList.remove('preauth');
    try { storage?.setItem(key, today); } catch { /* Private browsing. */ }
    if (!start.width || body.classList.contains('home-still') || document.hidden || !logo.animate ||
        matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    // Animate the visible header itself. No overlay or timer blocks input.
    const mark = document.querySelector('.wordmark');
    mark.querySelector('small').animate([{opacity:0},{opacity:1}],{duration:120,delay:200,fill:'backwards'});
    const end = mark.getBoundingClientRect();
    const x = start.left - end.left, y = start.top - end.top;
    mark.animate([
      {transformOrigin:'left top',transform:'translate('+x+'px,'+y+'px) scale(1.95)'},
      {transformOrigin:'left top',transform:'none'}
    ], {duration:280,easing:'cubic-bezier(.36,.03,.19,1)'});
  }
  return {reveal};
})();
