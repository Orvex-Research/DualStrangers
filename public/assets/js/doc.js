// Static pages: privacy, terms, safety.
import { state } from './api.js';
import { page } from './layout.js';
page({ render() {
  const s = state.boot?.settings; if (!s) return;
  for (const el of document.querySelectorAll('[data-setting]')) if (s[el.dataset.setting] !== '' && s[el.dataset.setting] != null) el.textContent = s[el.dataset.setting];
} });
