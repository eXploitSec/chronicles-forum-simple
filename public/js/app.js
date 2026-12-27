let currentUser = null;
let allPosts = [];
let activeCategory = 'ALL';
const busyReactions = new Set();
const toastTimers = new WeakMap();
let modalReturnFocus = null;

function init() {
  setupListeners();
  showLoadingState();
  loadUser();
  loadAnnouncements();
}

async function loadUser() {
  try {
    const res = await fetch('/api/auth/me');
    if (!res.ok) throw new Error('Sesi pengguna tidak dapat dimuat.');

    const { user } = await res.json();
    currentUser = user;
    renderAuthArea();
  } catch {
    currentUser = null;
    renderAuthArea();
    showToast('Status akun tidak dapat dimuat. Coba muat ulang halaman.', 'error');
  }
}

function renderAuthArea() {
  const authArea = document.getElementById('authArea');
  if (!currentUser) {
    authArea.innerHTML = '<a href="/api/auth/login" class="btn-glass">Connect Discord</a>';
    return;
  }

  const roleClass = getRoleClass(currentUser.roleName);
  const createBtn = currentUser.canPost
    ? '<button class="btn-glass btn-gold" type="button" onclick="toggleModal(true)">New Announcement</button>'
    : '';

  authArea.innerHTML = `
    <div class="auth-user">
      <div class="user-pill">
        ${avatarMarkup(currentUser.avatar, currentUser.username)}
        <span class="auth-username">${escapeHtml(currentUser.username)}</span>
        <span class="role-badge ${roleClass}" style="color:${safeCssColor(currentUser.roleColor)};">${escapeHtml(currentUser.roleName)}</span>
      </div>
      ${createBtn}
      <a href="/api/auth/logout" class="btn-glass logout-link" title="Sign Out">Sign Out</a>
    </div>
  `;
}

function showLoadingState() {
  const container = document.getElementById('feedContainer');
  container.setAttribute('aria-busy', 'true');
  container.innerHTML = Array.from({ length: 2 }, () => `
    <div class="skeleton-card smoked-glass" aria-hidden="true">
      <span class="skeleton skeleton-author"></span>
      <span class="skeleton skeleton-title"></span>
      <span class="skeleton skeleton-line"></span>
      <span class="skeleton skeleton-line skeleton-line-short"></span>
    </div>
  `).join('');
}

async function loadAnnouncements() {
  const container = document.getElementById('feedContainer');
  showLoadingState();

  try {
    const res = await fetch('/api/announcements');
    if (!res.ok) throw new Error('Gagal mengambil daftar pengumuman.');
    const data = await res.json();
    allPosts = Array.isArray(data.announcements) ? data.announcements : [];
    container.setAttribute('aria-busy', 'false');
    renderFeed();
  } catch {
    container.setAttribute('aria-busy', 'false');
    container.innerHTML = `
      <div class="smoked-glass post-card empty-state">
        <p>Announcements belum dapat dimuat. Silakan coba lagi.</p>
        <button class="btn-glass retry-button" type="button" onclick="loadAnnouncements()">Try Again</button>
      </div>
    `;
    showToast('Announcements gagal dimuat. Coba lagi sebentar.', 'error');
  }
}

function renderFeed() {
  const container = document.getElementById('feedContainer');
  const keyword = document.getElementById('searchInput').value.trim().toLocaleLowerCase();

  const filtered = allPosts.filter(post => {
    const title = String(post.title || '');
    const content = String(post.content || '');
    const matchCat = activeCategory === 'ALL' || post.category === activeCategory;
    const matchText = `${title}\n${content}`.toLocaleLowerCase().includes(keyword);
    return matchCat && matchText;
  });

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="smoked-glass post-card empty-state">
        <p>${allPosts.length ? 'Tidak ada announcement yang cocok. Coba kata kunci lain.' : 'Belum ada announcement. Silakan kembali lagi nanti.'}</p>
      </div>
    `;
    return;
  }

  container.innerHTML = filtered.map(renderPost).join('');
}

function renderPost(post) {
  let dateValue = post.created_at;
  if (typeof dateValue === 'string') {
    dateValue = dateValue.includes('T') ? dateValue : dateValue.replace(' ', 'T');
    if (!/(Z|[+-]\d{2}:\d{2})$/i.test(dateValue)) dateValue += 'Z';
  }

  const date = new Date(dateValue);
  const dateStr = Number.isNaN(date.getTime())
    ? ''
    : `${date.toLocaleDateString('id-ID', {
      day: 'numeric', month: 'short', year: 'numeric'
    })} · ${date.toLocaleTimeString('id-ID', {
      hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta'
    })} WIB`;

  const postId = Number.isSafeInteger(Number(post.id)) ? Number(post.id) : 0;
  const roleClass = getRoleClass(post.author_role);
  const pinBadge = post.is_pinned
    ? '<span class="pin-indicator"><svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m7 3 6 6m-2-8 8 8-4 1-3 3-1 4-8-8 4-1 3-3 1-4Z" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="m7 13-4 4" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg> Pinned</span>'
    : '';
  const deleteBtn = currentUser?.canPost
    ? `<button class="btn-glass delete-button" type="button" onclick="deletePost(${postId})">Delete</button>`
    : '';

  const reactions = ['🔥', '👍', '🎉'].map(emoji => {
    const key = reactionKey(postId, emoji);
    const reacted = post.userReacted?.includes(emoji) || false;
    const busy = busyReactions.has(key);
    const count = Number(post.reactions?.[emoji]) || 0;
    return `
      <button class="react-btn ${reacted ? 'reacted' : ''}" type="button"
        aria-label="${emoji} ${count} reactions" aria-pressed="${reacted}"
        ${busy ? 'disabled aria-busy="true"' : ''}
        onclick="toggleReact(${postId}, '${emoji}', this)">${emoji} <span>${count}</span></button>
    `;
  }).join('');

  return `
    <article id="post-${postId}" class="smoked-glass post-card ${post.is_pinned ? 'pinned-card' : ''}">
      <div class="post-header">
        <div class="author-box">
          ${avatarMarkup(post.author_avatar, post.author_name)}
          <div>
            <div class="author-meta">
              <span class="author-name">${escapeHtml(post.author_name)}</span>
              <span class="role-badge ${roleClass}" style="color:${safeCssColor(post.role_color)};">${escapeHtml(post.author_role)}</span>
              ${pinBadge}
            </div>
            <span class="post-time">${dateStr}</span>
          </div>
        </div>
        <div class="post-header-actions">
          <span class="category-tag">${escapeHtml(post.category)}</span>
          ${deleteBtn}
        </div>
      </div>

      <h2 class="post-title">${escapeHtml(post.title)}</h2>
      <div class="post-content">${formatContent(post.content)}</div>

      <div class="post-footer">
        <div class="reaction-bar">${reactions}</div>
        <button class="btn-glass share-button" type="button" onclick="sharePost(${postId})"><svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M7.5 10.8 12.7 5.6M8.2 5.4h4.5v4.5M12.1 10.8v3.7a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1V8.9a1 1 0 0 1 1-1h3.7" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg> Share Link</button>
      </div>
    </article>
  `;
}

function formatContent(value) {
  const lines = String(value || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let paragraph = [];
  let list = [];

  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push(`<p>${paragraph.map(escapeHtml).join('<br>')}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (!list.length) return;
    blocks.push(`<ul>${list.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`);
    list = [];
  };

  for (const line of lines) {
    const bullet = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.+)$/);
    if (!line.trim()) {
      flushParagraph();
      flushList();
    } else if (bullet) {
      flushParagraph();
      list.push(bullet[1]);
    } else {
      flushList();
      paragraph.push(line);
    }
  }
  flushParagraph();
  flushList();
  return blocks.join('');
}

async function toggleReact(postId, emoji, button) {
  if (!currentUser) {
    showToast('Silakan Connect Discord terlebih dahulu.', 'error');
    return;
  }

  const key = reactionKey(postId, emoji);
  if (busyReactions.has(key)) return;
  busyReactions.add(key);
  if (button) {
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
  }

  try {
    const res = await fetch('/api/react', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ announcement_id: postId, emoji })
    });
    if (!res.ok) throw new Error('Reaksi tidak berhasil disimpan.');
    busyReactions.delete(key);
    await loadAnnouncements();
  } catch {
    showToast('Reaksi gagal dikirim. Coba lagi.', 'error');
    if (button?.isConnected) {
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  } finally {
    busyReactions.delete(key);
  }
}

async function deletePost(id) {
  if (!confirm('Hapus announcement ini secara permanen?')) return;
  try {
    const res = await fetch(`/api/announcements?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Pengumuman gagal dihapus.');
    showToast('Announcement berhasil dihapus.');
    await loadAnnouncements();
  } catch {
    showToast('Announcement gagal dihapus. Coba lagi.', 'error');
  }
}

async function sharePost(id) {
  const link = `${window.location.origin}/#post-${encodeURIComponent(id)}`;
  const copied = await copyTextToClipboard(link);
  showToast(copied ? 'Link announcement disalin.' : 'Link tidak dapat disalin. Coba lagi.', copied ? 'success' : 'error');
}

async function copyServerIP() {
  const copied = await copyTextToClipboard('play.chronicles.my.id');
  showToast(copied ? 'IP server berhasil disalin.' : 'IP server tidak dapat disalin. Coba lagi.', copied ? 'success' : 'error');
}

async function copyTextToClipboard(value) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to the selection-based clipboard path.
  }

  const input = document.createElement('textarea');
  input.value = value;
  input.setAttribute('readonly', '');
  input.style.position = 'fixed';
  input.style.opacity = '0';
  document.body.append(input);
  input.focus();
  input.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  } finally {
    input.remove();
  }
  return copied;
}

function showToast(message, type = 'success') {
  const region = document.getElementById('toastRegion');
  const toast = document.createElement('div');
  toast.className = `toast ${type === 'error' ? 'toast-error' : 'toast-success'}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

  const icon = document.createElement('span');
  icon.className = 'toast-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = type === 'error'
    ? '<svg viewBox="0 0 20 20" fill="none"><path d="M10 6v4m0 3h.01M10 2.8 18 17H2L10 2.8Z" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    : '<svg viewBox="0 0 20 20" fill="none"><path d="m4.5 10.2 3.6 3.5 7.4-7.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const text = document.createElement('span');
  text.className = 'toast-message';
  text.textContent = message;

  const close = document.createElement('button');
  close.className = 'toast-close';
  close.type = 'button';
  close.setAttribute('aria-label', 'Tutup notifikasi');
  close.innerHTML = '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/></svg>';
  close.addEventListener('click', () => dismissToast(toast));

  toast.append(icon, text, close);
  region.append(toast);
  while (region.children.length > 4) {
    const oldest = region.firstElementChild;
    window.clearTimeout(toastTimers.get(oldest));
    oldest.remove();
  }
  toastTimers.set(toast, window.setTimeout(() => dismissToast(toast), 3000));
}

function dismissToast(toast) {
  if (!toast?.isConnected) return;
  window.clearTimeout(toastTimers.get(toast));
  toast.classList.add('toast-leaving');
  window.setTimeout(() => toast.remove(), 180);
}

function toggleModal(show) {
  const modal = document.getElementById('createModal');
  const shouldShow = Boolean(show);
  if (shouldShow && !modal.classList.contains('open')) {
    modalReturnFocus = document.activeElement;
  }
  modal.classList.toggle('open', shouldShow);
  modal.setAttribute('aria-hidden', String(!shouldShow));
  document.body.classList.toggle('modal-open', shouldShow);
  if (shouldShow) {
    document.getElementById('postTitle').focus();
  } else {
    if (modalReturnFocus?.isConnected) modalReturnFocus.focus();
    modalReturnFocus = null;
  }
}

function setupListeners() {
  const modal = document.getElementById('createModal');
  modal.addEventListener('click', event => {
    if (event.target === modal) toggleModal(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && modal.classList.contains('open')) toggleModal(false);
  });

  document.querySelectorAll('.filter-pill').forEach(button => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.filter-pill').forEach(item => item.classList.remove('active'));
      button.classList.add('active');
      document.querySelectorAll('.filter-pill').forEach(item => {
        item.setAttribute('aria-pressed', String(item === button));
      });
      activeCategory = button.dataset.cat;
      renderFeed();
    });
  });

  document.getElementById('searchInput').addEventListener('input', renderFeed);
  document.getElementById('postCategory').addEventListener('change', updateAnnouncementAssistant);
  document.getElementById('insertTemplate').addEventListener('click', insertAnnouncementTemplate);
  document.getElementById('postForm').addEventListener('submit', submitAnnouncement);
  updateAnnouncementAssistant();
}

const announcementTemplates = {
  Announcement: {
    tip: 'Cantumkan ringkasan, jadwal, dampak, dan tindak lanjut agar member mudah memahami update.',
    template: 'Ringkasan:\n\nTanggal & waktu:\n\nPoin penting:\n- \n\nTindakan yang perlu dilakukan:\n- '
  },
  'Server Update': {
    tip: 'Sertakan versi, waktu maintenance, fitur baru, bug yang diperbaiki, dan status server setelah update.',
    template: 'Versi:\n\nWaktu deployment:\n\nUpdate terbaru:\n- \n\nPerbaikan:\n- \n\nCatatan untuk member:\n- '
  },
  Event: {
    tip: 'Tambahkan waktu, lokasi/zone, persyaratan, hadiah, cara ikut, dan informasi konfirmasi.',
    template: 'Jadwal event:\n\nLokasi / Discord channel:\n\nCara ikut:\n- \n\nSyarat:\n- \n\nReward & informasi penting:\n- '
  },
  Maintenance: {
    tip: 'Nyatakan status server, durasi perkiraan, layanan yang terdampak, dan waktu pembaruan berikutnya.',
    template: 'Status:\n\nWaktu mulai:\n\nEstimasi selesai:\n\nLayanan yang terdampak:\n- \n\nCatatan:\n- '
  }
};

function updateAnnouncementAssistant() {
  const category = document.getElementById('postCategory').value;
  const data = announcementTemplates[category] || announcementTemplates.Announcement;
  document.getElementById('assistantTip').textContent = data.tip;
}

function insertAnnouncementTemplate() {
  const category = document.getElementById('postCategory').value;
  const data = announcementTemplates[category] || announcementTemplates.Announcement;
  const content = document.getElementById('postContent');
  if (content.value.trim()) {
    content.value = `${content.value.trimEnd()}\n\n${data.template}`;
  } else {
    content.value = data.template;
  }
  content.focus();
  showToast('Struktur update ditambahkan.');
}

async function submitAnnouncement(event) {
  event.preventDefault();
  const submitButton = document.getElementById('submitBtn');
  submitButton.disabled = true;
  submitButton.textContent = 'Publishing...';

  const payload = {
    title: document.getElementById('postTitle').value,
    category: document.getElementById('postCategory').value,
    content: document.getElementById('postContent').value,
    is_pinned: document.getElementById('postPinned').checked,
    send_webhook: document.getElementById('postWebhook').checked
  };

  try {
    const res = await fetch('/api/announcements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Pengumuman gagal dipublikasikan.');
    const result = await res.json().catch(() => ({ success: true, webhook_sent: true }));

    document.getElementById('postForm').reset();
    toggleModal(false);
    if (payload.send_webhook && result.webhook_sent === false) {
      showToast('Announcement dipublikasikan, tetapi Discord belum menerima webhook.', 'error');
    } else {
      showToast('Announcement berhasil dipublikasikan.');
    }
    await loadAnnouncements();
  } catch {
    showToast('Announcement gagal dipublikasikan. Coba lagi.', 'error');
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = 'Publish Announcement';
  }
}

function getRoleClass(role) {
  const normalized = String(role || '').toLocaleLowerCase();
  if (normalized.includes('founder')) return 'role-founder';
  if (normalized.includes('staff') || normalized.includes('admin') || normalized.includes('management')) return 'role-staff';
  return '';
}

function avatarMarkup(url, name) {
  const imageUrl = typeof url === 'string' && url.startsWith('https://')
    ? url
    : 'https://cdn.discordapp.com/embed/avatars/0.png';
  const initial = Array.from(String(name || 'C').trim())[0]?.toLocaleUpperCase() || 'C';
  return `
    <span class="avatar-frame" aria-hidden="true">
      <span>${escapeHtml(initial)}</span>
      <img src="${escapeHtml(imageUrl)}" alt="" loading="lazy" onerror="this.hidden=true" />
    </span>
  `;
}

function safeCssColor(value) {
  return /^#[\da-f]{3,8}$/i.test(String(value || '')) ? String(value) : '#a1a1aa';
}

function reactionKey(postId, emoji) {
  return `${postId}:${emoji}`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

init();
