const STORAGE_KEY = 'link-preview-cards';

// Pinned cards always appear and cannot be removed
const PINNED_URLS = ['https://coral.scottreule.com'];

function isPinned(url) {
  try {
    const norm = u => new URL(u).href.replace(/\/$/, '');
    return PINNED_URLS.some(p => norm(p) === norm(url));
  } catch { return false; }
}

const CARD_ACCENTS = ['#ff6b9d','#c77dff','#48cae4','#ffd166','#06d6a0','#ff8500'];
let accentIndex = 0;
function nextAccent() {
  const color = CARD_ACCENTS[accentIndex % CARD_ACCENTS.length];
  accentIndex++;
  return color;
}

const form = document.getElementById('url-form');
const input = document.getElementById('url-input');
const addBtn = document.getElementById('add-btn');
const btnText = addBtn.querySelector('.btn-text');
const btnSpinner = addBtn.querySelector('.btn-spinner');
const container = document.getElementById('cards-container');
const emptyState = document.getElementById('empty-state');
const toastContainer = document.getElementById('toast-container');

// ── Storage ──────────────────────────────────────────────────────────────────

function loadCards() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveCards(cards) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cards));
}

// ── Toast ─────────────────────────────────────────────────────────────────────

function showToast(message, type = 'error') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('dismissing');
    toast.addEventListener('animationend', () => toast.remove());
  }, 4000);
}

// ── Rendering ─────────────────────────────────────────────────────────────────

function createSkeletonCard() {
  const wrapper = document.createElement('div');
  wrapper.className = 'card-wrapper skeleton-card';
  wrapper.innerHTML = `
    <div class="skeleton skeleton-image"></div>
    <div class="skeleton-body">
      <div class="skeleton-meta">
        <div class="skeleton skeleton-favicon"></div>
        <div class="skeleton skeleton-domain"></div>
      </div>
      <div class="skeleton skeleton-title"></div>
      <div class="skeleton skeleton-title-short"></div>
      <div class="skeleton skeleton-desc"></div>
      <div class="skeleton skeleton-desc-mid"></div>
      <div class="skeleton skeleton-desc-short"></div>
    </div>
  `;
  return wrapper;
}

function createCard(data) {
  const wrapper = document.createElement('div');
  wrapper.className = 'card-wrapper';
  wrapper.dataset.url = data.url;
  const accent = data._accent || nextAccent();
  data._accent = accent;

  const pinned = isPinned(data.url);

  const removeBtn = document.createElement('button');
  removeBtn.className = 'card-remove';
  removeBtn.title = 'Remove card';
  removeBtn.setAttribute('aria-label', 'Remove preview card');
  removeBtn.innerHTML = '&times;';
  removeBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    removeCard(data.url);
  });
  if (pinned) removeBtn.style.display = 'none';

  if (pinned) {
    const pin = document.createElement('div');
    pin.className = 'card-pin';
    pin.title = 'Pinned';
    pin.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M16 12V4h1V2H7v2h1v8l-2 2v2h5.2v6h1.6v-6H18v-2l-2-2z"/></svg>`;
    wrapper.appendChild(pin);
  }

  const link = document.createElement('a');
  link.className = 'preview-card';
  link.href = data.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.title = `Open ${data.url}`;
  link.style.setProperty('--card-accent', accent);

  // Ripple on click
  link.addEventListener('click', (e) => {
    const rect = link.getBoundingClientRect();
    const ripple = document.createElement('span');
    ripple.className = 'ripple';
    const size = Math.max(rect.width, rect.height);
    ripple.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - rect.left - size/2}px;top:${e.clientY - rect.top - size/2}px`;
    link.appendChild(ripple);
    ripple.addEventListener('animationend', () => ripple.remove());
  });

  // Image section
  if (data.image) {
    const img = document.createElement('img');
    img.className = 'card-image';
    img.src = data.image;
    img.alt = data.title || '';
    img.loading = 'lazy';
    img.onerror = function () {
      this.replaceWith(createImagePlaceholder());
    };
    link.appendChild(img);
  } else {
    link.appendChild(createImagePlaceholder());
  }

  // Body
  const body = document.createElement('div');
  body.className = 'card-body';

  const meta = document.createElement('div');
  meta.className = 'card-meta';

  if (data.favicon) {
    const favicon = document.createElement('img');
    favicon.className = 'card-favicon';
    favicon.src = data.favicon;
    favicon.alt = '';
    favicon.onerror = function () {
      this.replaceWith(createFaviconPlaceholder());
    };
    meta.appendChild(favicon);
  } else {
    meta.appendChild(createFaviconPlaceholder());
  }

  const domain = document.createElement('span');
  domain.className = 'card-domain';
  domain.textContent = data.domain || new URL(data.url).hostname;
  meta.appendChild(domain);

  body.appendChild(meta);

  const title = document.createElement('div');
  title.className = 'card-title';
  title.textContent = data.title || data.url;
  body.appendChild(title);

  if (data.description) {
    const desc = document.createElement('div');
    desc.className = 'card-description';
    desc.textContent = data.description;
    body.appendChild(desc);
  }

  link.appendChild(body);

  wrapper.appendChild(removeBtn);
  wrapper.appendChild(link);
  return wrapper;
}

function createImagePlaceholder() {
  const div = document.createElement('div');
  div.className = 'card-image-placeholder';
  div.innerHTML = `
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
      <circle cx="8.5" cy="8.5" r="1.5"/>
      <polyline points="21 15 16 10 5 21"/>
    </svg>
  `;
  return div;
}

function createFaviconPlaceholder() {
  const div = document.createElement('div');
  div.className = 'card-favicon-placeholder';
  return div;
}

function updateEmptyState(cards) {
  if (cards.length === 0) {
    if (!document.getElementById('empty-state')) {
      container.appendChild(emptyState);
    }
  } else {
    emptyState.remove();
  }
}

// ── Cards Management ──────────────────────────────────────────────────────────

function renderAll() {
  const cards = loadCards();
  // Remove all card wrappers (keep empty state if no cards)
  container.querySelectorAll('.card-wrapper').forEach(el => el.remove());
  cards.forEach(data => container.appendChild(createCard(data)));
  updateEmptyState(cards);
}

function removeCard(url) {
  if (isPinned(url)) return; // cannot remove pinned cards
  const cards = loadCards().filter(c => c.url !== url);
  saveCards(cards);

  const wrapper = container.querySelector(`.card-wrapper[data-url="${CSS.escape(url)}"]`);
  if (wrapper) wrapper.remove();
  updateEmptyState(cards);
}

// ── Fetch Preview ─────────────────────────────────────────────────────────────

async function fetchPreview(url) {
  const skeleton = createSkeletonCard();
  if (document.getElementById('empty-state')) emptyState.remove();
  container.prepend(skeleton);

  try {
    const res = await fetch('/api/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });

    const data = await res.json();

    if (!res.ok) {
      skeleton.remove();
      updateEmptyState(loadCards());
      showToast(data.error || 'Failed to fetch preview.');
      return;
    }

    // Assign accent color before saving
    data._accent = nextAccent();

    // Save and render
    const cards = loadCards();
    cards.unshift(data);
    saveCards(cards);

    const card = createCard(data);
    card.dataset.url = data.url;
    skeleton.replaceWith(card);
    updateEmptyState(cards);
  } catch (err) {
    skeleton.remove();
    updateEmptyState(loadCards());
    showToast('Network error — could not reach the server.');
  }
}

// ── Form Submit ───────────────────────────────────────────────────────────────

form.addEventListener('submit', async (e) => {
  e.preventDefault();

  let url = input.value.trim();
  if (!url) return;

  // Auto-prepend https:// if missing
  if (!/^https?:\/\//i.test(url)) {
    url = 'https://' + url;
  }

  // Validate URL format
  try {
    new URL(url);
  } catch {
    showToast('Please enter a valid URL (e.g. https://example.com)');
    return;
  }

  // Duplicate check
  const existing = loadCards();
  if (existing.some(c => c.url === url || c.url === input.value.trim())) {
    showToast('That URL is already in your preview cards.');
    return;
  }

  // Loading state
  input.value = '';
  addBtn.disabled = true;
  btnText.hidden = true;
  btnSpinner.hidden = false;

  await fetchPreview(url);

  addBtn.disabled = false;
  btnText.hidden = false;
  btnSpinner.hidden = true;
  input.focus();
});

// ── Init ──────────────────────────────────────────────────────────────────────

async function ensurePinnedCards() {
  const cards = loadCards();
  const existing = new Set(cards.map(c => {
    try { return new URL(c.url).href.replace(/\/$/, ''); } catch { return c.url; }
  }));

  for (const url of PINNED_URLS) {
    const norm = new URL(url).href.replace(/\/$/, '');
    if (!existing.has(norm)) {
      // Silently fetch in background — show skeleton while loading
      const skeleton = createSkeletonCard();
      container.appendChild(skeleton);
      try {
        const res = await fetch('/api/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
        });
        const data = await res.json();
        if (res.ok) {
          data._accent = nextAccent();
          const updated = loadCards();
          updated.push(data);
          saveCards(updated);
          skeleton.replaceWith(createCard(data));
        } else {
          skeleton.remove();
        }
      } catch {
        skeleton.remove();
      }
      updateEmptyState(loadCards());
    }
  }
}

renderAll();
ensurePinnedCards();
