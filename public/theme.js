(function () {
  'use strict';
  const key = 'lms-theme';
  const root = document.documentElement;
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  let preference;
  try { preference = localStorage.getItem(key); } catch {}
  if (!['light', 'dark'].includes(preference)) preference = null;
  let button;
  function apply(theme) {
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    if (button) {
      const label = `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`;
      button.textContent = theme === 'dark' ? '☀' : '☾';
      button.setAttribute('aria-label', label);
      button.title = label;
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#111a17' : '#f5f7f5');
  }
  apply(preference || (system.matches ? 'dark' : 'light'));
  system.addEventListener('change', event => { if (!preference) apply(event.matches ? 'dark' : 'light'); });
  window.addEventListener('storage', event => {
    if (event.key !== key) return;
    preference = ['light', 'dark'].includes(event.newValue) ? event.newValue : null;
    apply(preference || (system.matches ? 'dark' : 'light'));
  });
  document.addEventListener('DOMContentLoaded', () => {
    const header = document.querySelector('.app-topbar');
    if (!header) return;
    let actions = header.querySelector('.topbar-right');
    if (!actions) {
      actions = document.createElement('div'); actions.className = 'topbar-right';
      const link = header.querySelector('.button-quiet');
      if (link) actions.appendChild(link);
      header.appendChild(actions);
    }
    button = document.createElement('button'); button.type = 'button'; button.className = 'theme-toggle';
    button.addEventListener('click', () => {
      preference = root.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(key, preference); } catch {}
      apply(preference);
    });
    actions.prepend(button); apply(root.dataset.theme);
  });
})();
