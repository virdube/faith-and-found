// His Plan — Faith & Found — single-page app.
(function () {
  'use strict';

  // ---------- language ----------
  let lang = localStorage.getItem('faf_lang');
  if (!lang) {
    lang = (navigator.language || 'en').toLowerCase().startsWith('es') ? 'es' : 'en';
  }
  const t = (key, vars) => {
    let s = (window.I18N[lang] && window.I18N[lang][key]) || window.I18N.en[key] || key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
    return s;
  };
  const valueLabel = (v) => (lang === 'es' && window.VALUE_LABELS_ES[v]) || v;
  const lookingForLabel = (v) => (lang === 'es' && window.LOOKING_FOR_LABELS_ES[v]) || v;

  function setLang(next) {
    lang = next;
    localStorage.setItem('faf_lang', next);
    document.documentElement.lang = next;
    render();
  }
  document.getElementById('langEn').addEventListener('click', () => setLang('en'));
  document.getElementById('langEs').addEventListener('click', () => setLang('es'));

  // ---------- state / api ----------
  let myProfile = null;
  let memberCount = 0;

  async function api(path, options = {}) {
    const res = await fetch(path, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || 'error');
      err.code = data.error;
      throw err;
    }
    return data;
  }

  async function refreshState() {
    const data = await api('/api/state');
    myProfile = data.myProfile;
    memberCount = data.memberCount;
  }

  // ---------- helpers ----------
  const app = document.getElementById('app');
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));

  function toast(message) {
    const el = document.getElementById('toast');
    el.textContent = message;
    el.hidden = false;
    setTimeout(() => { el.hidden = true; }, 3500);
  }

  function avatarHtml(profile, small) {
    const cls = small ? ' small' : '';
    if (profile.photoUrl) {
      return `<img class="avatar${cls}" src="${esc(profile.photoUrl)}" alt="${esc(profile.name)}" />`;
    }
    const initial = esc((profile.name || '?').trim().charAt(0).toUpperCase());
    return `<div class="avatar-initials${cls}" aria-hidden="true">${initial}</div>`;
  }

  function errorMessage(err) {
    switch (err && err.code) {
      case 'email_invalid': return t('errEmailInvalid');
      case 'password_too_short': return t('errPasswordShort');
      case 'email_taken': return t('errEmailTaken');
      case 'invalid_credentials': return t('errInvalidCredentials');
      case 'name_required': return t('errNameRequired');
      case 'age_18_plus': return t('errAge');
      default: return t('errGeneric');
    }
  }

  function renderNav() {
    const nav = document.getElementById('mainNav');
    document.getElementById('langEn').classList.toggle('active', lang === 'en');
    document.getElementById('langEs').classList.toggle('active', lang === 'es');
    const hash = location.hash || '#/';
    if (myProfile) {
      nav.innerHTML = `
        <a href="#/discover" class="${hash.startsWith('#/discover') ? 'active' : ''}">${t('navDiscover')}</a>
        <a href="#/matches" class="${hash.startsWith('#/matches') || hash.startsWith('#/chat') ? 'active' : ''}">${t('navMatches')}<span id="navUnread"></span></a>
        <a href="#/profile" class="${hash.startsWith('#/profile') ? 'active' : ''}">${t('navProfile')}</a>
        <button type="button" id="navSignOut">${t('navSignOut')}</button>`;
      document.getElementById('navSignOut').addEventListener('click', async () => {
        await api('/api/logout', { method: 'POST' });
        myProfile = null;
        location.hash = '#/';
        render();
      });
      api('/api/matches').then(({ matches }) => {
        const unread = matches.reduce((n, m) => n + (m.unreadCount || 0), 0);
        const badge = document.getElementById('navUnread');
        if (badge && unread > 0) badge.innerHTML = `<span class="badge">${unread}</span>`;
      }).catch(() => {});
    } else {
      nav.innerHTML = `
        <a href="#/login">${t('signInCta')}</a>
        <a href="#/join" class="active">${t('createProfileCta')}</a>`;
    }
  }

  // ---------- profile display ----------
  function profileSections(p) {
    const sections = [];
    const add = (label, value) => {
      if (value && String(value).trim()) {
        sections.push(`<div class="profile-section"><h4>${esc(label)}</h4><p>${esc(value)}</p></div>`);
      }
    };
    add(t('relationshipLabel'), p.relationshipWithChrist);
    add(t('identityLabel'), p.identityInChrist);
    add(t('devotionsLabel'), p.devotions);
    add(t('churchHeading'), p.church);
    add(t('faithJourneyLabel'), p.faithJourney);
    add(t('aboutLabel'), p.about);
    if (p.values && p.values.length) {
      sections.push(
        `<div class="profile-section"><h4>${esc(t('valuesHeading'))}</h4><div class="chips">` +
          p.values.map((v) => `<span class="chip">${esc(valueLabel(v))}</span>`).join('') +
          '</div></div>',
      );
    }
    add(t('lookingForHeading'), p.lookingFor ? lookingForLabel(p.lookingFor) : '');
    add(t('verseLabel'), p.favoriteVerse);
    add(t('languagesHeading'), p.languages);
    return sections.join('');
  }

  function profileCard(p, { leadLine } = {}) {
    return `
      <div class="card profile-card">
        <div class="avatar-wrap">${avatarHtml(p)}</div>
        ${p.likedYou ? `<span class="liked-you">${t('likedYouBadge')}</span>` : ''}
        <h3>${esc(p.name)}, ${p.age}</h3>
        <p class="profile-sub">${esc(p.city || '')}</p>
        ${leadLine && p.relationshipWithChrist ? `<p class="lead" style="text-align:center;font-style:italic;color:var(--accent-dark)">${esc(p.relationshipWithChrist)}</p>` : ''}
        ${profileSections(p)}
      </div>`;
  }

  // ---------- welcome ----------
  function viewWelcome() {
    const countLine =
      memberCount === 1 ? t('membersJoinedOne') : t('membersJoinedMany', { count: memberCount });
    app.innerHTML = `
      <section class="hero">
        <h1>His Plan<br /><span class="line2">Faith &amp; Found</span></h1>
        <p class="tagline">${t('welcomeTagline')}</p>
        <p class="verse">${t('verseJeremiah')}</p>
        <p class="verse">${t('verseEcclesiastes')}</p>
        <img class="hero-img" src="/assets/founders-hero.webp" alt="Jaime & Vie" />
        <p class="member-count">${esc(countLine)}</p>
        <div class="cta-row">
          ${myProfile
            ? `<a class="btn" href="#/discover">${t('navDiscover')}</a>`
            : `<a class="btn" href="#/join">${t('createProfileCta')}</a>
               <a class="btn secondary" href="#/login">${t('signInCta')}</a>`}
        </div>
      </section>

      <section class="section">
        <p class="kicker">${t('foundersKicker')}</p>
        <h2>${t('foundersTitle')}</h2>
        <div class="card">
          <img class="founders-img" src="/assets/founders-story.webp" alt="Jaime & Vie" />
          <p>${t('storyP1')}</p>
          <p>${t('storyP2')}</p>
          <p>${t('storyP3')}</p>
          <p>${t('storyP4')}</p>
          <p class="signoff">${t('foundersSignoff')}</p>
        </div>
      </section>

      <section class="section">
        <p class="kicker">${t('whyOnlineKicker')}</p>
        <h2>${t('whyOnlineTitle')}</h2>
        <div class="card">
          <p>${t('whyOnlineP1')}</p>
          <p>${t('whyOnlineP2')}</p>
          <p class="arranged">${t('whyOnlineP3')}</p>
        </div>
      </section>

      <section class="section">
        <p class="kicker">${t('languagesTitle')}</p>
        <div class="card"><p style="text-align:center;margin:0">${t('languagesBody')}</p></div>
      </section>

      <section class="section">
        <p class="kicker">${t('howItWorksKicker')}</p>
        <h2>${t('howItWorksTitle')}</h2>
        <div class="steps">
          <div class="step"><div class="step-num">1</div><h3>${t('step1Title')}</h3><p>${t('step1Body')}</p></div>
          <div class="step"><div class="step-num">2</div><h3>${t('step2Title')}</h3><p>${t('step2Body')}</p></div>
          <div class="step"><div class="step-num">3</div><h3>${t('step3Title')}</h3><p>${t('step3Body')}</p></div>
        </div>
        <div class="card safety">
          <h3 style="margin-top:0">${t('safetyTitle')}</h3>
          <ul>
            <li>${t('safety1')}</li>
            <li>${t('safety2')}</li>
            <li>${t('safety3')}</li>
          </ul>
        </div>
      </section>

      <section class="section">
        <p class="kicker">${t('premiumKicker')}</p>
        <h2>${t('premiumTitle')}</h2>
        <p style="text-align:center;max-width:640px;margin:0 auto 1rem">${t('premiumIntro')}</p>
        <div class="premium-grid">
          <div class="premium-item"><h3>${t('premium1Title')}</h3><p>${t('premium1Body')}</p></div>
          <div class="premium-item"><h3>${t('premium2Title')}</h3><p>${t('premium2Body')}</p></div>
          <div class="premium-item"><h3>${t('premium3Title')}</h3><p>${t('premium3Body')}</p></div>
          <div class="premium-item"><h3>${t('premium4Title')}</h3><p>${t('premium4Body')}</p></div>
        </div>
        <p class="center-note">${t('premiumNote')}</p>
      </section>

      <p class="footnote">${t('welcomeFootnote')}</p>`;
  }

  // ---------- profile form (join / edit) ----------
  let selectedValues = new Set();
  let photoPayload = undefined; // undefined = unchanged, null = remove, object = new photo

  function profileFormHtml({ editing, profile }) {
    const p = profile || {};
    selectedValues = new Set(p.values || []);
    photoPayload = undefined;
    const valuesChips = window.VALUE_OPTIONS.map(
      (v) =>
        `<button type="button" class="value-chip ${selectedValues.has(v) ? 'selected' : ''}" data-value="${esc(v)}">${esc(valueLabel(v))}</button>`,
    ).join('');
    const lookingOptions = window.LOOKING_FOR_OPTIONS.map(
      (v) =>
        `<option value="${esc(v)}" ${p.lookingFor === v ? 'selected' : ''}>${esc(lookingForLabel(v))}</option>`,
    ).join('');
    return `
      <h1 class="page-title">${editing ? t('formTitleEdit') : t('formTitleJoin')}</h1>
      <p style="text-align:center">${t('formIntro')}</p>
      <div id="formError"></div>
      <form class="profile-form card" id="profileForm">
        ${editing ? '' : `
        <fieldset>
          <legend>${t('accountSection')}</legend>
          <div>
            <label for="f-email">${t('emailLabel')}</label>
            <input type="email" id="f-email" required autocomplete="email" />
          </div>
          <div style="margin-top:0.7rem">
            <label for="f-password">${t('passwordLabel')}</label>
            <input type="password" id="f-password" required autocomplete="new-password" />
            <div class="hint">${t('passwordHint')}</div>
          </div>
        </fieldset>`}
        <div>
          <label>${t('photoLabel')}</label>
          <div class="hint">${t('photoHint')}</div>
          <div id="photoArea" style="margin-top:0.5rem;display:flex;gap:0.8rem;align-items:center;flex-wrap:wrap">
            ${p.photoUrl ? `<img class="photo-preview" id="photoPreview" src="${esc(p.photoUrl)}" alt="" />` : '<span id="photoPreview"></span>'}
            <button type="button" class="btn secondary small" id="photoBtn">${p.photoUrl ? t('photoChange') : t('photoAdd')}</button>
            ${p.photoUrl ? `<button type="button" class="btn secondary small" id="photoRemoveBtn">${t('photoRemove')}</button>` : ''}
            <input type="file" id="photoInput" accept="image/jpeg,image/png,image/webp" hidden />
          </div>
        </div>
        <div>
          <label for="f-name">${t('firstNameLabel')}</label>
          <input type="text" id="f-name" maxlength="60" required value="${esc(p.name || '')}" />
        </div>
        <div>
          <label for="f-age">${t('ageLabel')}</label>
          <input type="number" id="f-age" min="18" max="120" required value="${p.age || ''}" />
        </div>
        <div>
          <label for="f-gender">${t('iAmLabel')}</label>
          <select id="f-gender">
            <option value="woman" ${p.gender === 'woman' ? 'selected' : ''}>${t('woman')}</option>
            <option value="man" ${p.gender === 'man' ? 'selected' : ''}>${t('man')}</option>
          </select>
        </div>
        <div>
          <label for="f-seeking">${t('seekingLabel')}</label>
          <select id="f-seeking">
            <option value="men" ${p.seeking === 'men' ? 'selected' : ''}>${t('seekingMen')}</option>
            <option value="women" ${p.seeking === 'women' ? 'selected' : ''}>${t('seekingWomen')}</option>
            <option value="everyone" ${p.seeking === 'everyone' || !p.seeking ? 'selected' : ''}>${t('seekingEveryone')}</option>
          </select>
        </div>
        <div>
          <label for="f-city">${t('cityLabel')}</label>
          <input type="text" id="f-city" maxlength="80" placeholder="${esc(t('cityPlaceholder'))}" value="${esc(p.city || '')}" />
        </div>
        <div>
          <label for="f-relationship">${t('relationshipLabel')}</label>
          <textarea id="f-relationship" maxlength="600" placeholder="${esc(t('relationshipPlaceholder'))}">${esc(p.relationshipWithChrist || '')}</textarea>
        </div>
        <div>
          <label for="f-identity">${t('identityLabel')}</label>
          <textarea id="f-identity" maxlength="600" placeholder="${esc(t('identityPlaceholder'))}">${esc(p.identityInChrist || '')}</textarea>
        </div>
        <div>
          <label for="f-devotions">${t('devotionsLabel')}</label>
          <textarea id="f-devotions" maxlength="600" placeholder="${esc(t('devotionsPlaceholder'))}">${esc(p.devotions || '')}</textarea>
        </div>
        <div>
          <label for="f-church">${t('churchLabel')}</label>
          <input type="text" id="f-church" maxlength="120" placeholder="${esc(t('churchPlaceholder'))}" value="${esc(p.church || '')}" />
        </div>
        <div>
          <label for="f-journey">${t('faithJourneyLabel')}</label>
          <textarea id="f-journey" maxlength="1200" placeholder="${esc(t('faithJourneyPlaceholder'))}">${esc(p.faithJourney || '')}</textarea>
        </div>
        <div>
          <label for="f-about">${t('aboutLabel')}</label>
          <textarea id="f-about" maxlength="1200" placeholder="${esc(t('aboutPlaceholder'))}">${esc(p.about || '')}</textarea>
        </div>
        <div>
          <label>${t('valuesLabel')}</label>
          <div class="values-grid" id="valuesGrid">${valuesChips}</div>
        </div>
        <div>
          <label for="f-looking">${t('lookingForLabel')}</label>
          <select id="f-looking">
            <option value="">${t('lookingForChoose')}</option>
            ${lookingOptions}
          </select>
        </div>
        <div>
          <label for="f-verse">${t('verseLabel')}</label>
          <input type="text" id="f-verse" maxlength="200" placeholder="${esc(t('versePlaceholder'))}" value="${esc(p.favoriteVerse || '')}" />
        </div>
        <div>
          <label for="f-languages">${t('languagesLabel')}</label>
          <input type="text" id="f-languages" maxlength="200" placeholder="${esc(t('languagesPlaceholder'))}" value="${esc(p.languages || '')}" />
        </div>
        <button type="submit" class="btn">${editing ? t('saveSubmit') : t('joinSubmit')}</button>
      </form>
      ${editing ? '' : `<p style="text-align:center">${t('joinHaveAccount')} <a href="#/login">${t('joinSignInLink')}</a></p>`}`;
  }

  function wireProfileForm({ editing }) {
    document.querySelectorAll('.value-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const v = chip.dataset.value;
        if (selectedValues.has(v)) selectedValues.delete(v);
        else if (selectedValues.size < 12) selectedValues.add(v);
        chip.classList.toggle('selected', selectedValues.has(v));
      });
    });
    const photoInput = document.getElementById('photoInput');
    document.getElementById('photoBtn').addEventListener('click', () => photoInput.click());
    const removeBtn = document.getElementById('photoRemoveBtn');
    if (removeBtn) {
      removeBtn.addEventListener('click', () => {
        photoPayload = null;
        document.getElementById('photoArea').querySelector('img')?.remove();
        removeBtn.remove();
      });
    }
    photoInput.addEventListener('change', () => {
      const file = photoInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result);
        photoPayload = { dataBase64: dataUrl.split(',')[1], mimeType: file.type };
        let img = document.getElementById('photoPreview');
        if (!img || img.tagName !== 'IMG') {
          img = document.createElement('img');
          img.className = 'photo-preview';
          img.id = 'photoPreview';
          document.getElementById('photoArea').prepend(img);
        }
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    });

    document.getElementById('profileForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        name: document.getElementById('f-name').value,
        age: Number(document.getElementById('f-age').value),
        gender: document.getElementById('f-gender').value,
        seeking: document.getElementById('f-seeking').value,
        city: document.getElementById('f-city').value,
        relationshipWithChrist: document.getElementById('f-relationship').value,
        identityInChrist: document.getElementById('f-identity').value,
        devotions: document.getElementById('f-devotions').value,
        church: document.getElementById('f-church').value,
        faithJourney: document.getElementById('f-journey').value,
        about: document.getElementById('f-about').value,
        values: [...selectedValues],
        lookingFor: document.getElementById('f-looking').value,
        favoriteVerse: document.getElementById('f-verse').value,
        languages: document.getElementById('f-languages').value,
      };
      if (photoPayload !== undefined) payload.photo = photoPayload;
      try {
        if (editing) {
          const { profile } = await api('/api/profile', { method: 'PUT', body: payload });
          myProfile = profile;
          toast(t('saved'));
          location.hash = '#/profile';
        } else {
          payload.email = document.getElementById('f-email').value;
          payload.password = document.getElementById('f-password').value;
          const { profile } = await api('/api/register', { method: 'POST', body: payload });
          myProfile = profile;
          memberCount += 1;
          location.hash = '#/discover';
        }
        render();
      } catch (err) {
        document.getElementById('formError').innerHTML =
          `<div class="error-box">${esc(errorMessage(err))}</div>`;
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }

  function viewJoin() {
    app.innerHTML = profileFormHtml({ editing: false, profile: null });
    wireProfileForm({ editing: false });
  }

  function viewLogin() {
    app.innerHTML = `
      <h1 class="page-title">${t('loginTitle')}</h1>
      <div id="formError"></div>
      <form class="profile-form card" id="loginForm" style="max-width:440px;margin:0 auto">
        <div>
          <label for="l-email">${t('emailLabel')}</label>
          <input type="email" id="l-email" required autocomplete="email" />
        </div>
        <div>
          <label for="l-password">${t('passwordLabel')}</label>
          <input type="password" id="l-password" required autocomplete="current-password" />
        </div>
        <button type="submit" class="btn">${t('loginSubmit')}</button>
      </form>
      <p style="text-align:center">${t('loginNoAccount')} <a href="#/join">${t('loginJoinLink')}</a></p>`;
    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const { profile } = await api('/api/login', {
          method: 'POST',
          body: {
            email: document.getElementById('l-email').value,
            password: document.getElementById('l-password').value,
          },
        });
        myProfile = profile;
        location.hash = '#/discover';
        render();
      } catch (err) {
        document.getElementById('formError').innerHTML =
          `<div class="error-box" style="max-width:440px;margin:0 auto 1rem">${esc(errorMessage(err))}</div>`;
      }
    });
  }

  // ---------- discover ----------
  let discoverMembers = [];
  let discoverIndex = 0;
  let discoverView = 'card';

  async function viewDiscover() {
    app.innerHTML = `<h1 class="page-title">${t('discoverTitle')}</h1><div id="discoverBody"></div>`;
    const { members } = await api('/api/discover');
    discoverMembers = members;
    discoverIndex = 0;
    renderDiscoverBody();
  }

  function renderDiscoverBody() {
    const body = document.getElementById('discoverBody');
    if (!body) return;
    if (!discoverMembers.length) {
      body.innerHTML = `
        <div class="card" style="text-align:center">
          <p>${t('discoverEmpty')}</p>
          <button type="button" class="btn secondary" id="resetPassesBtn">${t('resetPasses')}</button>
        </div>`;
      document.getElementById('resetPassesBtn').addEventListener('click', async () => {
        await api('/api/reset-passes', { method: 'POST' });
        viewDiscover();
      });
      return;
    }
    const toggle = `
      <div class="view-toggle">
        <button type="button" data-view="card" class="${discoverView === 'card' ? 'active' : ''}">${t('viewCard')}</button>
        <button type="button" data-view="list" class="${discoverView === 'list' ? 'active' : ''}">${t('viewList')}</button>
      </div>`;
    if (discoverView === 'list') {
      body.innerHTML =
        toggle +
        discoverMembers
          .map(
            (p) => `
          <div class="list-item">
            ${avatarHtml(p, true)}
            <div class="grow">
              <h3>${esc(p.name)}, ${p.age} ${p.likedYou ? `<span class="liked-you" style="display:inline-block;margin:0">${t('likedYouBadge')}</span>` : ''}</h3>
              <p class="profile-sub" style="text-align:left">${esc(p.city || '')}</p>
              ${p.relationshipWithChrist ? `<p class="lead">${esc(p.relationshipWithChrist)}</p>` : ''}
              ${profileSections(p)}
              <div class="swipe-row" style="justify-content:flex-start">
                <button type="button" class="btn pass small" data-swipe="pass" data-id="${p.id}">${t('pass')}</button>
                <button type="button" class="btn like small" data-swipe="like" data-id="${p.id}">${t('like')}</button>
              </div>
            </div>
          </div>`,
          )
          .join('');
    } else {
      const p = discoverMembers[Math.min(discoverIndex, discoverMembers.length - 1)];
      body.innerHTML =
        toggle +
        profileCard(p) +
        `<div class="swipe-row">
           <button type="button" class="btn pass" data-swipe="pass" data-id="${p.id}">${t('pass')}</button>
           <button type="button" class="btn like" data-swipe="like" data-id="${p.id}">${t('like')}</button>
         </div>`;
    }
    body.querySelectorAll('.view-toggle button').forEach((btn) => {
      btn.addEventListener('click', () => {
        discoverView = btn.dataset.view;
        renderDiscoverBody();
      });
    });
    body.querySelectorAll('[data-swipe]').forEach((btn) => {
      btn.addEventListener('click', () => doSwipe(Number(btn.dataset.id), btn.dataset.swipe));
    });
  }

  async function doSwipe(targetId, action) {
    const { matched } = await api('/api/swipe', { method: 'POST', body: { targetId, action } });
    const member = discoverMembers.find((m) => m.id === targetId);
    discoverMembers = discoverMembers.filter((m) => m.id !== targetId);
    if (discoverIndex >= discoverMembers.length) discoverIndex = Math.max(0, discoverMembers.length - 1);
    if (matched && member) {
      showMatchModal(member);
    }
    renderDiscoverBody();
  }

  function showMatchModal(member) {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal">
        <h2>${t('itsAMatch')}</h2>
        <div class="avatar-wrap">${avatarHtml(member)}</div>
        <p>${t('matchMessage', { name: esc(member.name) })}</p>
        <div class="cta-row">
          <a class="btn" href="#/chat/${member.id}">${t('startChat')}</a>
          <button type="button" class="btn secondary" id="matchClose">${t('keepBrowsing')}</button>
        </div>
      </div>`;
    document.body.appendChild(backdrop);
    backdrop.querySelector('#matchClose').addEventListener('click', () => backdrop.remove());
    backdrop.querySelector('a.btn').addEventListener('click', () => backdrop.remove());
  }

  // ---------- matches & chat ----------
  async function viewMatches() {
    app.innerHTML = `<h1 class="page-title">${t('matchesTitle')}</h1><div id="matchesBody"></div>`;
    const { matches } = await api('/api/matches');
    const body = document.getElementById('matchesBody');
    if (!matches.length) {
      body.innerHTML = `<div class="card" style="text-align:center"><p>${t('matchesEmpty')}</p></div>`;
      return;
    }
    body.innerHTML = matches
      .map(
        (m) => `
      <a class="match-item" href="#/chat/${m.id}">
        ${avatarHtml(m, true)}
        <div class="grow">
          <h3>${esc(m.name)}, ${m.age}</h3>
          <p class="match-snippet">${m.lastMessage ? esc(m.lastMessage.body) : esc(t('noMessagesYet'))}</p>
        </div>
        ${m.unreadCount ? `<span class="badge">${m.unreadCount}</span>` : ''}
      </a>`,
      )
      .join('');
  }

  let chatTimer = null;
  async function viewChat(otherId) {
    const { matches } = await api('/api/matches');
    const other = matches.find((m) => m.id === otherId);
    if (!other) {
      location.hash = '#/matches';
      return;
    }
    app.innerHTML = `
      <p><a href="#/matches">← ${t('backToMatches')}</a></p>
      <div class="card">
        <div class="chat-head">
          ${avatarHtml(other, true)}
          <div class="grow"><strong>${esc(other.name)}, ${other.age}</strong><br /><span style="color:var(--muted)">${esc(other.city || '')}</span></div>
          <button type="button" class="btn secondary small" id="blockBtn">${t('block')}</button>
        </div>
        <div class="chat-box" id="chatBox"></div>
        <form class="chat-form" id="chatForm">
          <input type="text" id="chatInput" maxlength="2000" placeholder="${esc(t('chatPlaceholder'))}" autocomplete="off" />
          <button type="submit" class="btn">${t('send')}</button>
        </form>
      </div>`;
    const loadMessages = async () => {
      try {
        const { messages } = await api(`/api/conversation/${otherId}`);
        const box = document.getElementById('chatBox');
        if (!box) return;
        box.innerHTML = messages
          .map((m) => `<div class="bubble ${m.mine ? 'mine' : 'theirs'}">${esc(m.body)}</div>`)
          .join('');
        box.scrollTop = box.scrollHeight;
      } catch { /* conversation may have ended */ }
    };
    await loadMessages();
    clearInterval(chatTimer);
    chatTimer = setInterval(() => {
      if (location.hash === `#/chat/${otherId}`) loadMessages();
      else clearInterval(chatTimer);
    }, 4000);
    document.getElementById('chatForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('chatInput');
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      await api('/api/message', { method: 'POST', body: { memberId: otherId, body: text } });
      loadMessages();
    });
    document.getElementById('blockBtn').addEventListener('click', async () => {
      if (!confirm(t('blockConfirm', { name: other.name }))) return;
      await api('/api/block', { method: 'POST', body: { memberId: otherId } });
      toast(t('blocked', { name: other.name }));
      location.hash = '#/matches';
      render();
    });
  }

  // ---------- my profile ----------
  function viewProfile() {
    app.innerHTML = `
      <h1 class="page-title">${t('myProfileTitle')}</h1>
      ${profileCard(myProfile)}
      <div class="cta-row">
        <a class="btn" href="#/edit">${t('editProfile')}</a>
        <button type="button" class="btn danger" id="deleteBtn">${t('deleteProfile')}</button>
      </div>`;
    document.getElementById('deleteBtn').addEventListener('click', async () => {
      if (!confirm(t('deleteConfirm'))) return;
      await api('/api/profile', { method: 'DELETE' });
      myProfile = null;
      toast(t('deleted'));
      location.hash = '#/';
      render();
    });
  }

  function viewEdit() {
    app.innerHTML = profileFormHtml({ editing: true, profile: myProfile });
    wireProfileForm({ editing: true });
  }

  // ---------- router ----------
  async function render() {
    if (myProfile === null) {
      try { await refreshState(); } catch { /* offline */ }
    }
    renderNav();
    document.querySelector('.footer-verse').textContent = t('verseJeremiah');
    const hash = location.hash || '#/';
    const chatMatch = hash.match(/^#\/chat\/(\d+)$/);
    if (chatMatch && myProfile) return viewChat(Number(chatMatch[1]));
    if (hash === '#/join' && !myProfile) return viewJoin();
    if (hash === '#/login' && !myProfile) return viewLogin();
    if (hash === '#/discover' && myProfile) return viewDiscover();
    if (hash === '#/matches' && myProfile) return viewMatches();
    if (hash === '#/profile' && myProfile) return viewProfile();
    if (hash === '#/edit' && myProfile) return viewEdit();
    if (['#/discover', '#/matches', '#/profile', '#/edit'].includes(hash) && !myProfile) {
      location.hash = '#/login';
      return viewLogin();
    }
    return viewWelcome();
  }

  window.addEventListener('hashchange', render);
  render();
})();
