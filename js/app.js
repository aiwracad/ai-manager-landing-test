(() => {
  'use strict';
  const cfg = window.LANDING_CONFIG || {};
  const isDemo = cfg.mode !== 'production';
  const isGitHub = /(^|\.)github\.io$/i.test(location.hostname);
  const approved = cfg.legalApproved === true && cfg.infrastructureApproved === true;
  const live = !isDemo && !isGitHub && location.protocol === 'https:' && approved;
  const KEY = 'ai-manager-analytics-' + (isDemo ? 'demo' : 'live');
  const banner = document.getElementById('analytics-banner');
  const settings = document.getElementById('cookie-settings');
  const modal = document.getElementById('presentation-modal');
  const form = document.getElementById('presentation-form');
  const submit = document.getElementById('presentation-submit');
  const status = document.getElementById('presentation-status');
  const fields = form ? Array.from(form.querySelectorAll('input')) : [];
  let returnFocus = null;
  let busy = false;
  let operation = 0;
  let controller = null;
  let timer = null;
  let choice = null;
  let counterStarted = false;
  let analyticsPending = false;
  let settingsReturnFocus = null;
  const analytics = cfg.analytics || {};
  const ttl = Number(analytics.consentTtlDays);
  const hasTTL = Number.isFinite(ttl) && ttl > 0;
  const counterId = Number(analytics.counterId);
  const canTrack = live && analytics.enabled === true && Number.isSafeInteger(counterId) && counterId > 0 && hasTTL;
  const warn = document.getElementById('runtime-note');
  document.querySelectorAll('[data-demo-note]').forEach(el => { el.hidden = !isDemo; });
  if (!isDemo && !live && warn) {
    warn.hidden = false;
    warn.textContent = 'Приём заявок пока недоступен. Свяжитесь с образовательным центром по указанным контактам.';
  }
  // Keep the settings on the safe side if storage is unavailable or records are stale.
  function readChoice() {
    try {
      const storage = isDemo ? sessionStorage : localStorage;
      const raw = storage.getItem(KEY);
      if (!raw) return null;
      const entry = JSON.parse(raw);
      if (!entry || entry.version !== analytics.consentVersion || !['allowed','declined'].includes(entry.choice)) return null;
      if (!isDemo && (!hasTTL || !Number.isFinite(entry.expires) || entry.expires <= Date.now())) {
        storage.removeItem(KEY); return null;
      }
      return entry.choice;
    } catch (_) { return null; }
  }
  function persistChoice(value) {
    try {
      const storage = isDemo ? sessionStorage : localStorage;
      if (!isDemo && !hasTTL) return;
      const entry = { choice: value, version: analytics.consentVersion };
      if (!isDemo) entry.expires = Date.now() + ttl * 86400000;
      storage.setItem(KEY, JSON.stringify(entry));
    } catch (_) { /* The choice remains in memory for the current page. */ }
  }
  function cleanURL(value) {
    if (!value) return '';
    try { const u = new URL(value, location.href); return u.origin + u.pathname; } catch (_) { return ''; }
  }
  function track(goal) {
    // The event payload never includes form fields or identifying parameters.
    if (canTrack && choice === 'allowed' && counterStarted && typeof window.ym === 'function') {
      window.ym(counterId, 'reachGoal', goal);
    }
  }
  function startCounter() {
    if (!canTrack || choice !== 'allowed' || counterStarted || analyticsPending) return;
    analyticsPending = true;
    const tag = document.createElement('script');
    tag.id = 'analytics-provider-tag'; tag.async = true;
    tag.src = 'https://mc.yandex.ru/metrika/tag.js';
    window.ym = window.ym || function () { (window.ym.a = window.ym.a || []).push(arguments); };
    window.ym.l = Date.now();
    tag.onload = () => {
      analyticsPending = false;
      if (!canTrack || choice !== 'allowed') return;
      window.ym(counterId, 'init', {
        defer: true, webvisor: false, clickmap: false, trackLinks: false,
        accurateTrackBounce: false, ecommerce: false, disableYtm: true, trackHash: false
      });
      counterStarted = true;
      window.ym(counterId, 'hit', cleanURL(location.href), {
        referer: cleanURL(document.referrer), title: document.title
      });
    };
    tag.onerror = () => { analyticsPending = false; tag.remove(); };
    document.head.append(tag);
  }
  function clearAnalyticsCookies() {
    const names = document.cookie.split(';').map(s => s.trim().split('=')[0]).filter(n => /^_ym/.test(n));
    const parts = location.hostname.split('.');
    const domains = ['', location.hostname];
    for (let i = 0; i < parts.length - 1; i++) domains.push('.' + parts.slice(i).join('.'));
    const paths = new Set(['/']);
    const segments = location.pathname.split('/').filter(Boolean);
    let prefix = '';
    for (const part of segments) { prefix += '/' + part; paths.add(prefix); paths.add(prefix + '/'); }
    for (const name of names) for (const domain of domains) for (const path of paths) {
      document.cookie = name + '=; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=' + path + (domain ? '; domain=' + domain : '') + '; SameSite=Lax';
    }
  }
  function stopCounter() {
    const wasActive = counterStarted || analyticsPending;
    counterStarted = false; analyticsPending = false;
    try {
      const instance = window['yaCounter' + counterId];
      if (instance && typeof instance.destruct === 'function') instance.destruct();
    } catch (_) { /* A reload below also removes in-page listeners. */ }
    const tag = document.getElementById('analytics-provider-tag');
    if (tag) { tag.onload = null; tag.remove(); }
    if (window.ym && Array.isArray(window.ym.a)) window.ym.a.length = 0;
    clearAnalyticsCookies();
    return wasActive;
  }
  function syncChoiceUI() {
    const label = choice === 'allowed' ? 'Аналитика разрешена' : choice === 'declined' ? 'Аналитика отключена' : 'Выбор ещё не сделан';
    document.querySelectorAll('[data-choice-status]').forEach(el => { el.textContent = label + (isDemo ? ' — демонстрационный режим.' : '.'); });
  }
  function decide(value) {
    choice = value; persistChoice(value); syncChoiceUI();
    if (banner) banner.hidden = true;
    if (settings && settings.open) settings.close();
    if (value === 'allowed') startCounter();
    else {
      const active = stopCounter();
      // On a live site, reload removes all provider event handlers after withdrawal.
      if (live && active) location.reload();
    }
  }
  function showSettings(trigger) {
    settingsReturnFocus = trigger || document.activeElement;
    syncChoiceUI();
    if (!settings.open) settings.showModal();
  }
  document.querySelectorAll('[data-cookie-settings]').forEach(el => el.addEventListener('click', () => showSettings(el)));
  document.querySelectorAll('[data-analytics-choice]').forEach(el => el.addEventListener('click', () => decide(el.dataset.analyticsChoice)));
  document.querySelectorAll('[data-close-cookie-settings]').forEach(el => el.addEventListener('click', () => settings.close()));
  if (settings) settings.addEventListener('close', () => { if (settingsReturnFocus?.isConnected) settingsReturnFocus.focus(); });
  choice = readChoice(); syncChoiceUI();
  if (banner) banner.hidden = choice !== null;
  if (choice === 'allowed') startCounter();

  function clearFieldError(input) {
    input.removeAttribute('aria-invalid');
    const error = document.getElementById(input.id + '-error');
    if (error) { error.textContent = ''; error.hidden = true; }
  }
  function fieldError(input, message) {
    input.setAttribute('aria-invalid','true');
    const error = document.getElementById(input.id + '-error');
    if (error) { error.textContent = message; error.hidden = false; }
  }
  function clearErrors() { fields.forEach(clearFieldError); }
  function clearStatus() { if (status) { status.textContent = ''; status.className = 'form-status'; status.hidden = true; } }
  function setStatus(message, error = false) {
    status.textContent = message; status.className = 'form-status' + (error ? ' form-status-error' : ''); status.hidden = false;
  }
  function setBusy(value) {
    busy = value; submit.disabled = value; form.setAttribute('aria-busy', String(value));
    submit.textContent = value ? (isDemo ? 'Проверяем…' : 'Отправляем…') : 'Получить презентацию';
  }
  function openForm(trigger) {
    returnFocus = trigger || document.activeElement;
    form.reset(); clearErrors(); clearStatus(); setBusy(false);
    if (!modal.open) modal.showModal();
    document.getElementById('request-name').focus();
    track('presentation_open');
  }
  function cleanupForm() {
    operation++;
    if (controller) { controller.abort(); controller = null; }
    if (timer) { clearTimeout(timer); timer = null; }
    form.reset(); clearErrors(); clearStatus(); setBusy(false);
    if (returnFocus?.isConnected) returnFocus.focus();
  }
  document.querySelectorAll('[data-open-presentation]').forEach(el => el.addEventListener('click', () => openForm(el)));
  document.querySelectorAll('[data-close-presentation]').forEach(el => el.addEventListener('click', () => modal.close()));
  if (modal) {
    modal.addEventListener('close', cleanupForm);
    modal.addEventListener('click', event => {
      if (event.target !== modal) return;
      const r = modal.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) modal.close();
    });
  }
  if (form) {
    fields.forEach(input => input.addEventListener(input.type === 'checkbox' ? 'change' : 'input', () => clearFieldError(input)));
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy) return;
      clearErrors(); clearStatus();
      const name = document.getElementById('request-name');
      const email = document.getElementById('request-email');
      const consent = document.getElementById('request-consent');
      let first = null;
      const invalid = (el, message) => { fieldError(el, message); first = first || el; };
      if (!name.value.trim()) invalid(name, 'Укажите ваше имя.');
      if (!email.value.trim()) invalid(email, 'Укажите электронную почту.');
      else if (!email.validity.valid || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) invalid(email, 'Проверьте адрес электронной почты, например name@example.org.');
      if (!consent.checked) invalid(consent, 'Для продолжения необходимо согласие на обработку персональных данных.');
      if (first) { setStatus('Проверьте отмеченные поля.', true); first.focus(); return; }
      if (!isDemo && !live) { setStatus('Приём заявок пока не подключён. Свяжитесь с образовательным центром по телефону или электронной почте.', true); return; }
      setBusy(true);
      const current = ++operation;
      if (isDemo) {
        timer = setTimeout(() => {
          timer = null;
          if (current !== operation) return;
          const failure = new URLSearchParams(location.search).get('demoFormResult') === 'error';
          if (failure) setStatus('Демонстрация ошибки: отправка не выполнена. Данные никуда не передавались. Попробуйте ещё раз.', true);
          else {
            form.reset(); clearErrors();
            setStatus('Демонстрационная проверка пройдена. Данные не отправлены, заявка не создана.');
          }
          setBusy(false);
        }, 350);
        return;
      }
      try {
        const endpoint = new URL(cfg.submission?.endpoint || '', location.href);
        if (!cfg.submission?.endpoint || endpoint.protocol !== 'https:' || endpoint.origin !== location.origin) throw new Error('configuration');
        controller = new AbortController();
        const thisController = controller;
        timer = setTimeout(() => thisController.abort(), cfg.submission.timeoutMs || 12000);
        const response = await fetch(endpoint.href, {
          method:'POST', credentials:'same-origin', cache:'no-store', signal:thisController.signal,
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            name:name.value.trim(), email:email.value.trim(),
            company:document.getElementById('request-company').value.trim(),
            phone:document.getElementById('request-phone').value.trim(),
            consent:{ accepted:true, version:cfg.submission.consentVersion },
            requestId:crypto.randomUUID()
          })
        });
        if (current !== operation) return;
        const data = await response.json();
        if (!response.ok || data.accepted !== true || typeof data.requestId !== 'string' || !data.requestId.trim()) throw new Error('not accepted');
        form.reset(); clearErrors();
        setStatus('Спасибо! Мы получили ваш запрос. Презентация будет отправлена на указанную электронную почту');
        track('presentation_request_success');
      } catch (_) {
        if (current === operation) setStatus('Не удалось отправить запрос. Попробуйте ещё раз или свяжитесь с нами напрямую.', true);
      } finally {
        if (current === operation) {
          if (timer) clearTimeout(timer); timer = null; controller = null; setBusy(false);
        }
      }
    });
  }
  // Native dialog supplies the focus boundary, inert background and Escape handling.
  // Prevent tabbing to a negative-tabindex heading after all form controls are disabled.
  for (const dialog of [modal,settings].filter(Boolean)) {
    dialog.addEventListener('keydown', event => {
      if (event.key !== 'Tab') return;
      const controls = Array.from(dialog.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),[tabindex="0"]'))
        .filter(el => !el.hidden && el.getClientRects().length);
      if (!controls.length) return;
      const first = controls[0], last = controls[controls.length-1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
  }
  // Enable controls only after every local submit/close handler has been installed.
  if (form) {
    fields.forEach(input => { input.disabled = false; });
    submit.disabled = false;
  }
  if (!isDemo && modal) modal.setAttribute('aria-describedby', 'presentation-intro');
})();
