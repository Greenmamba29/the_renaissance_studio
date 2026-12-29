/**
 * Waitlist form. Same contract as the page it replaces: POST /api/join, GET /api/status?code=,
 * and the member's code kept in localStorage as `rnz_code`, so earlier sign-ups are recognised.
 */
const KEY = 'rnz_code';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const store = {
  get() {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  set(v) {
    try {
      localStorage.setItem(KEY, v);
    } catch {
      /* Private browsing: the invite link still shows once. */
    }
  },
};

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

function source() {
  const q = new URLSearchParams(location.search);
  const pick = (k) => (q.get(k) || '').slice(0, 120);
  let referrer_host = '';
  try {
    const host = document.referrer ? new URL(document.referrer).host : '';
    if (host !== location.host) referrer_host = host;
  } catch {
    /* An unreadable referrer is left blank. */
  }
  return {
    ref: (q.get('ref') || '').replace(/[^a-z0-9]/gi, '').slice(0, 16),
    ...Object.fromEntries(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].map((k) => [k, pick(k)])),
    referrer_host,
    landing_path: location.pathname + location.search,
  };
}

export function mountForm(card) {
  const form = card.querySelector('form');
  const err = form.querySelector('.err');
  const button = form.querySelector('button');

  const finish = (view, focus) => {
    card.replaceChildren(view);
    if (focus) card.focus({ preventScroll: true });
  };

  const showExisting = () =>
    finish(
      el('div', { className: 'done' }, el('h2', { textContent: 'You’re already on the list' }), el('p', { textContent: 'We’ll contact you about early access. To see your place and invite link, open this page on the device you signed up with.' })),
      true,
    );

  const showPlace = (j, focus) => {
    const link = `${location.origin}/?ref=${encodeURIComponent(j.code)}`;
    const input = el('input', { value: link, readOnly: true });
    input.setAttribute('aria-label', 'Your invite link');
    const copy = el('button', { type: 'button', textContent: 'Copy link' });
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(link);
        copy.textContent = 'Copied';
      } catch {
        input.select();
        copy.textContent = 'Press Ctrl+C';
      }
      setTimeout(() => (copy.textContent = 'Copy link'), 1800);
    });
    const joined = Number(j.referrals) || 0;
    finish(
      el(
        'div',
        { className: 'done' },
        el('h2', { textContent: 'You’re on the list' }),
        el('p', { className: 'place', textContent: `#${j.position}` }),
        el('p', { textContent: `Your place out of ${j.total}.${joined ? ` ${joined} joined with your link.` : ''}` }),
        el('p', { textContent: 'You move up each time someone joins with your link.' }),
        el('div', { className: 'invite' }, input, copy),
      ),
      focus,
    );
  };

  const fail = (field, text) => {
    err.textContent = text;
    field.setAttribute('aria-invalid', 'true');
    field.focus();
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    form.querySelectorAll('[aria-invalid]').forEach((f) => f.removeAttribute('aria-invalid'));
    const data = Object.fromEntries(new FormData(form));
    if (!EMAIL.test(data.email.trim())) return fail(form.elements.email, 'Enter an email address like you@company.com.');
    if (!data.role) return fail(form.elements.role, 'Choose what best describes you.');
    button.disabled = true;
    button.textContent = 'Joining…';
    try {
      const res = await fetch('/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...data, email: data.email.trim(), ...source() }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || '');
      if (j.existing || !j.code) return showExisting();
      store.set(j.code);
      showPlace(j, true);
    } catch (e2) {
      // Only our own API's messages are shown; browser network errors are not readable.
      err.textContent = e2 instanceof TypeError || !e2.message ? 'You’re not on the list yet: we couldn’t reach it. Check your connection and try again.' : e2.message;
      button.disabled = false;
      button.textContent = 'Join the waitlist';
    }
  });

  const code = store.get();
  if (code) {
    fetch(`/api/status?code=${encodeURIComponent(code)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j?.ok && showPlace(j, false))
      .catch(() => {});
  }
}
