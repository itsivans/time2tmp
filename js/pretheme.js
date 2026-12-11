/* Apply a valid theme before rendering, including when browser storage is blocked. */
(function () {
  try {
    const saved = localStorage.getItem('tt_theme');
    const dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = ['light', 'dark'].includes(saved) ? saved : (dark ? 'dark' : 'light');
  } catch (_) {
    document.documentElement.dataset.theme = 'light';
  }
})();

// Surface a CDN/SRI failure instead of leaving the authentication view hidden.
window.addEventListener('error', function (event) {
  if (event.target?.tagName !== 'SCRIPT' || !event.target.src.startsWith('https://www.gstatic.com/firebasejs/')) return;
  const showError = () => {
    document.body.classList.remove('preauth');
    const message = document.createElement('p');
    message.setAttribute('role', 'alert');
    message.textContent = 'Impossibile caricare il servizio di accesso. Controlla la connessione e ricarica la pagina.';
    document.body.prepend(message);
    for (const id of ['loginBtn', 'signupBtn', 'resetPasswordBtn']) {
      const button = document.getElementById(id);
      if (button) button.disabled = true;
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showError, {once:true});
  else showError();
}, true);
