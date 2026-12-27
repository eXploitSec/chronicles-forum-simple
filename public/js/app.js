let currentUser = null;
let allPosts = [];
let activeCategory = 'ALL';
let activeSort = 'newest';
let activeAuthorId = null;
let activeProfile = null;
const savedAnnouncementIds = loadSavedAnnouncementIds();
const busyReactions = new Set();
const toastTimers = new WeakMap();
let modalReturnFocus = null;
const draftStorageKey = 'chronicles-announcement-draft';
let draftSaveTimer = null;

function init() {
  setupListeners();
  showLoadingState();
  loadUser();
  loadAnnouncements();
}

async function loadUser() {
  try {
    const res = await fetch('/api/auth/me');
    if (!res.ok) throw new Error('Could not load user session.');

    const { user } = await res.json();
    currentUser = user;
    renderAuthArea();
  } catch {
    currentUser = null;
    renderAuthArea();
    showToast('Could not load account status. Please refresh the page.', 'error');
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
  const profileButton = `<button class="user-pill profile-trigger" type="button" data-author-id="${escapeHtml(currentUser.id)}" aria-label="View your profile">
    ${avatarMarkup(currentUser.avatar, currentUser.username)}
    <span class="auth-username">${escapeHtml(currentUser.username)}</span>
    <span class="role-badge ${roleClass}" style="color:${safeCssColor(currentUser.roleColor)};">${escapeHtml(currentUser.roleName)}</span>
  </button>`;

  authArea.innerHTML = `
    <div class="auth-user">
      ${profileButton}
      ${createBtn}
      <a href="/api/auth/logout" class="btn-glass logout-link" title="Sign Out">Sign Out</a>
    </div>
  `;
}

function showLoadingState() {
  const container = document.getElementById('feedContainer');
  document.getElementById('feedCount').textContent = 'Loading announcements...';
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
    if (!res.ok) throw new Error('Could not load announcements.');
    const data = await res.json();
    allPosts = Array.isArray(data.announcements) ? data.announcements : [];
    container.setAttribute('aria-busy', 'false');
    renderFeed();
  } catch {
    container.setAttribute('aria-busy', 'false');
    document.getElementById('feedCount').textContent = 'Announcements unavailable';
    container.innerHTML = `
      <div class="smoked-glass post-card empty-state">
        <p>Announcements could not be loaded. Please try again.</p>
        <button class="btn-glass retry-button" type="button" onclick="loadAnnouncements()">Try Again</button>
      </div>
    `;
    showToast('Could not load announcements. Please try again.', 'error');
  }
}

function renderFeed() {
  const container = document.getElementById('feedContainer');
  const searchInput = document.getElementById('searchInput');
  const keyword = searchInput.value.trim().toLocaleLowerCase();

  const filtered = allPosts.filter(post => {
    const title = String(post.title || '');
    const content = String(post.content || '');
    const postId = String(post.id);
    const matchCat = activeCategory === 'ALL' ||
      (activeCategory === 'SAVED' ? savedAnnouncementIds.has(postId) : post.category === activeCategory);
    const matchAuthor = activeAuthorId === null || String(post.author_id) === activeAuthorId;
    const matchText = `${title}\n${content}`.toLocaleLowerCase().includes(keyword);
    return matchCat && matchAuthor && matchText;
  });

  filtered.sort((a, b) => {
    const pinnedOrder = Number(Boolean(b.is_pinned)) - Number(Boolean(a.is_pinned));
    if (pinnedOrder) return pinnedOrder;

    if (activeSort === 'reactions') {
      const reactionDifference = getReactionTotal(b) - getReactionTotal(a);
      if (reactionDifference) return reactionDifference;
    }

    const dateDifference = (getPostTimestamp(a) ?? 0) - (getPostTimestamp(b) ?? 0);
    if (dateDifference) return activeSort === 'oldest' ? dateDifference : -dateDifference;
    return Number(b.id) - Number(a.id);
  });

  const count = document.getElementById('feedCount');
  const noun = filtered.length === 1 ? 'announcement' : 'announcements';
  count.textContent = activeCategory === 'SAVED'
    ? `${filtered.length} saved ${noun}`
    : `${filtered.length} ${noun}`;
  updateFeedContext();

  if (filtered.length === 0) {
    const emptyMessage = activeCategory === 'SAVED'
      ? 'Your reading list is empty. Save announcements to find them here later.'
      : activeAuthorId
        ? 'No announcements from this profile match the selected filters.'
        : allPosts.length
          ? 'No announcements match your search. Try another keyword.'
          : 'No announcements yet. Check back soon.';
    container.innerHTML = `
      <div class="smoked-glass post-card empty-state">
        <p>${emptyMessage}</p>
      </div>
    `;
    return;
  }

  container.innerHTML = filtered.map(renderPost).join('');
}

function updateFeedContext() {
  const context = document.getElementById('feedContext');
  if (!activeAuthorId) {
    context.hidden = true;
    return;
  }
  const post = allPosts.find(item => String(item.author_id) === activeAuthorId);
  const name = currentUser && String(currentUser.id) === activeAuthorId
    ? currentUser.username
    : post?.author_name || 'Community member';
  document.getElementById('feedContextText').textContent = `By ${name}`;
  context.hidden = false;
}

function loadSavedAnnouncementIds() {
  try {
    const saved = JSON.parse(localStorage.getItem('chronicles-saved-announcements') || '[]');
    return new Set(Array.isArray(saved) ? saved.map(String).filter(id => /^\d+$/.test(id)) : []);
  } catch {
    return new Set();
  }
}

function toggleSavedAnnouncement(postId) {
  const id = String(postId);
  const wasSaved = savedAnnouncementIds.has(id);
  if (wasSaved) savedAnnouncementIds.delete(id);
  else savedAnnouncementIds.add(id);

  try {
    localStorage.setItem('chronicles-saved-announcements', JSON.stringify([...savedAnnouncementIds]));
  } catch {
    if (wasSaved) savedAnnouncementIds.add(id);
    else savedAnnouncementIds.delete(id);
    showToast('Could not update your reading list. Browser storage may be unavailable.', 'error');
    return;
  }

  showToast(wasSaved ? 'Removed from your reading list.' : 'Saved to your reading list.');
  renderFeed();
}

function openProfile(authorId) {
  const id = String(authorId || '');
  if (!id) return;
  const posts = allPosts.filter(post => String(post.author_id) === id);
  const isCurrentUser = currentUser && String(currentUser.id) === id;
  const source = isCurrentUser ? currentUser : posts[0];
  if (!source) return;

  activeProfile = {
    id,
    name: isCurrentUser ? currentUser.username : source.author_name,
    avatar: isCurrentUser ? currentUser.avatar : source.author_avatar,
    role: isCurrentUser ? currentUser.roleName : source.author_role,
    roleColor: isCurrentUser ? currentUser.roleColor : source.role_color
  };
  const receivedReactions = posts.reduce((total, post) => total + getReactionTotal(post), 0);

  document.getElementById('profileAvatar').innerHTML = avatarMarkup(activeProfile.avatar, activeProfile.name);
  document.getElementById('profileName').textContent = activeProfile.name;
  const role = document.getElementById('profileRole');
  role.className = `role-badge ${getRoleClass(activeProfile.role)}`;
  role.style.color = safeCssColor(activeProfile.roleColor);
  role.textContent = activeProfile.role || 'Community member';
  document.getElementById('profilePostCount').textContent = posts.length.toLocaleString('en');
  document.getElementById('profileReactionCount').textContent = receivedReactions.toLocaleString('en');

  const modal = document.getElementById('profileModal');
  modalReturnFocus = document.activeElement;
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
  document.getElementById('closeProfile').focus();
}

function closeProfile() {
  const modal = document.getElementById('profileModal');
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  if (!document.getElementById('createModal').classList.contains('open')) {
    document.body.classList.remove('modal-open');
  }
  if (modalReturnFocus?.isConnected) modalReturnFocus.focus();
  modalReturnFocus = null;
  activeProfile = null;
}

function viewProfileAnnouncements() {
  if (!activeProfile) return;
  activeAuthorId = activeProfile.id;
  activeCategory = 'ALL';
  document.querySelectorAll('.filter-pill').forEach(button => {
    const active = button.dataset.cat === 'ALL';
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  closeProfile();
  renderFeed();
  document.getElementById('feedContainer').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function clearAuthorFilter() {
  activeAuthorId = null;
  renderFeed();
}

function getPostTimestamp(post) {
  let value = post.created_at;
  if (typeof value === 'string') {
    value = value.includes('T') ? value : value.replace(' ', 'T');
    if (!/(Z|[+-]\d{2}:\d{2})$/i.test(value)) value += 'Z';
  }
  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp) ? null : timestamp;
}

function getReactionTotal(post) {
  return Object.values(post.reactions || {}).reduce((total, count) => total + (Number(count) || 0), 0);
}

function renderPost(post) {
  const timestamp = getPostTimestamp(post);
  const date = timestamp === null ? null : new Date(timestamp);
  const dateStr = timestamp === null
    ? ''
    : `${date.toLocaleDateString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric'
    })} · ${date.toLocaleTimeString('en-GB', {
      hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta'
    })} (UTC+7)`;

  const postId = Number.isSafeInteger(Number(post.id)) ? Number(post.id) : 0;
  const authorId = post.author_id === undefined || post.author_id === null ? '' : String(post.author_id);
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
  const saved = savedAnnouncementIds.has(String(postId));
  const authorMarkup = authorId
    ? `<button class="author-trigger" type="button" data-author-id="${escapeHtml(authorId)}" aria-label="View ${escapeHtml(post.author_name)}'s profile">
        ${avatarMarkup(post.author_avatar, post.author_name)}
        <span class="author-details">
          <span class="author-meta">
            <span class="author-name">${escapeHtml(post.author_name)}</span>
            <span class="role-badge ${roleClass}" style="color:${safeCssColor(post.role_color)};">${escapeHtml(post.author_role)}</span>
            ${pinBadge}
          </span>
          <span class="post-time">${dateStr}</span>
        </span>
      </button>`
    : `<div class="author-box">
        ${avatarMarkup(post.author_avatar, post.author_name)}
        <span class="author-details">
          <span class="author-meta">
            <span class="author-name">${escapeHtml(post.author_name)}</span>
            <span class="role-badge ${roleClass}" style="color:${safeCssColor(post.role_color)};">${escapeHtml(post.author_role)}</span>
            ${pinBadge}
          </span>
          <span class="post-time">${dateStr}</span>
        </span>
      </div>`;

  return `
    <article id="post-${postId}" class="smoked-glass post-card ${post.is_pinned ? 'pinned-card' : ''}">
      <div class="post-header">
        ${authorMarkup}
        <div class="post-header-actions">
          <span class="category-tag">${escapeHtml(post.category)}</span>
          ${deleteBtn}
        </div>
      </div>

      <h2 class="post-title">${escapeHtml(post.title)}</h2>
      <div class="post-content">${formatContent(post.content)}</div>

      <div class="post-footer">
        <div class="reaction-bar">${reactions}</div>
        <div class="post-actions">
          <button class="btn-glass save-button ${saved ? 'is-saved' : ''}" type="button" aria-pressed="${saved}" onclick="toggleSavedAnnouncement(${postId})">
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M5.25 3.75h9.5a1 1 0 0 1 1 1v12l-5.75-3.5-5.75 3.5v-12a1 1 0 0 1 1-1Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/></svg>
            ${saved ? 'Saved' : 'Save'}
          </button>
          <button class="btn-glass share-button" type="button" onclick="sharePost(${postId})"><svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M7.5 10.8 12.7 5.6M8.2 5.4h4.5v4.5M12.1 10.8v3.7a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1V8.9a1 1 0 0 1 1-1h3.7" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg> Share Link</button>
        </div>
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
    showToast('Please Connect Discord to react to announcements.', 'error');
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
    if (!res.ok) throw new Error('Could not save reaction.');
    busyReactions.delete(key);
    await loadAnnouncements();
  } catch {
    showToast('Could not send reaction. Please try again.', 'error');
    if (button?.isConnected) {
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  } finally {
    busyReactions.delete(key);
  }
}

async function deletePost(id) {
  if (!confirm('Permanently delete this announcement?')) return;
  try {
    const res = await fetch(`/api/announcements?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Could not delete announcement.');
    showToast('Announcement deleted.');
    await loadAnnouncements();
  } catch {
    showToast('Could not delete announcement. Please try again.', 'error');
  }
}

async function sharePost(id) {
  const link = `${window.location.origin}/#post-${encodeURIComponent(id)}`;
  const copied = await copyTextToClipboard(link);
  showToast(copied ? 'Announcement link copied.' : 'Could not copy link. Please try again.', copied ? 'success' : 'error');
}

async function copyServerIP() {
  const copied = await copyTextToClipboard('play.chronicles.my.id');
  showToast(copied ? 'Server IP copied.' : 'Could not copy server IP. Please try again.', copied ? 'success' : 'error');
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
  close.setAttribute('aria-label', 'Dismiss notification');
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
  const profileModal = document.getElementById('profileModal');
  modal.addEventListener('click', event => {
    if (event.target === modal) toggleModal(false);
  });
  profileModal.addEventListener('click', event => {
    if (event.target === profileModal) closeProfile();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && profileModal.classList.contains('open')) closeProfile();
    else if (event.key === 'Escape' && modal.classList.contains('open')) toggleModal(false);
    if (event.key === '/' &&
        !modal.classList.contains('open') &&
        !profileModal.classList.contains('open') &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      event.preventDefault();
      document.getElementById('searchInput').focus();
    }
  });

  document.getElementById('feedContainer').addEventListener('click', event => {
    const profileTrigger = event.target.closest('[data-author-id]');
    if (profileTrigger) openProfile(profileTrigger.dataset.authorId);
  });
  document.getElementById('authArea').addEventListener('click', event => {
    const profileTrigger = event.target.closest('[data-author-id]');
    if (profileTrigger) openProfile(profileTrigger.dataset.authorId);
  });
  document.getElementById('closeProfile').addEventListener('click', closeProfile);
  document.getElementById('viewProfilePosts').addEventListener('click', viewProfileAnnouncements);
  document.getElementById('clearAuthorFilter').addEventListener('click', clearAuthorFilter);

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
  const sortSelect = document.getElementById('sortSelect');
  try {
    const savedSort = localStorage.getItem('chronicles-announcement-sort');
    if (['newest', 'oldest', 'reactions'].includes(savedSort)) activeSort = savedSort;
  } catch {
    activeSort = 'newest';
  }
  sortSelect.value = activeSort;
  sortSelect.addEventListener('change', () => {
    activeSort = sortSelect.value;
    try {
      localStorage.setItem('chronicles-announcement-sort', activeSort);
    } catch {
      // Sorting remains available for the current page session.
    }
    renderFeed();
  });
  document.getElementById('postCategory').addEventListener('change', updateAnnouncementAssistant);
  document.getElementById('insertTemplate').addEventListener('click', insertAnnouncementTemplate);
  document.getElementById('clearDraft').addEventListener('click', clearAnnouncementDraft);
  document.getElementById('postForm').addEventListener('input', queueAnnouncementDraftSave);
  document.getElementById('postForm').addEventListener('change', queueAnnouncementDraftSave);
  document.getElementById('postForm').addEventListener('submit', submitAnnouncement);
  updateAnnouncementAssistant();
  restoreAnnouncementDraft();
}

const announcementTemplates = {
  Announcement: {
    tip: 'Add a short summary, timing, impact, and next steps so members know what to expect.',
    template: 'Summary:\n\nDate & time:\n\nKey points:\n- \n\nWhat members need to do:\n- '
  },
  'Server Update': {
    tip: 'Include the version, deployment window, new features, fixes, and server status after the update.',
    template: 'Version:\n\nDeployment window:\n\nWhat is new:\n- \n\nFixes:\n- \n\nMember notes:\n- '
  },
  Event: {
    tip: 'Add the event time, location or channel, requirements, rewards, and how to join.',
    template: 'Event schedule:\n\nLocation / Discord channel:\n\nHow to join:\n- \n\nRequirements:\n- \n\nRewards & key details:\n- '
  },
  Maintenance: {
    tip: 'State the server status, estimated duration, affected services, and when the next update will be posted.',
    template: 'Status:\n\nStart time:\n\nEstimated completion:\n\nAffected services:\n- \n\nAdditional notes:\n- '
  }
};

function updateAnnouncementAssistant() {
  const categoryField = document.getElementById('postCategory');
  const tip = document.getElementById('assistantTip');
  if (!categoryField || !tip) return;
  const category = categoryField.value;
  const data = announcementTemplates[category] || announcementTemplates.Announcement;
  tip.textContent = data.tip;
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
  queueAnnouncementDraftSave();
  showToast('Outline added.');
}

function getAnnouncementDraft() {
  try {
    return JSON.parse(localStorage.getItem(draftStorageKey) || 'null');
  } catch {
    return null;
  }
}

function restoreAnnouncementDraft() {
  const draft = getAnnouncementDraft();
  if (!draft) {
    setDraftStatus('idle', 'No saved draft');
    return;
  }

  document.getElementById('postTitle').value = String(draft.title || '').slice(0, 200);
  document.getElementById('postCategory').value = ['Announcement', 'Server Update', 'Event', 'Maintenance'].includes(draft.category)
    ? draft.category
    : 'Announcement';
  document.getElementById('postContent').value = String(draft.content || '').slice(0, 10000);
  document.getElementById('postPinned').checked = Boolean(draft.isPinned);
  document.getElementById('postWebhook').checked = draft.sendWebhook !== false;
  setDraftStatus('saved', 'Draft restored');
  updateAnnouncementAssistant();
}

function queueAnnouncementDraftSave() {
  const status = document.getElementById('draftStatus');
  status.classList.remove('is-saved');
  status.classList.add('is-saving');
  document.getElementById('draftStatusText').textContent = 'Saving draft...';

  window.clearTimeout(draftSaveTimer);
  draftSaveTimer = window.setTimeout(saveAnnouncementDraft, 450);
}

function saveAnnouncementDraft() {
  const draft = {
    title: document.getElementById('postTitle').value,
    category: document.getElementById('postCategory').value,
    content: document.getElementById('postContent').value,
    isPinned: document.getElementById('postPinned').checked,
    sendWebhook: document.getElementById('postWebhook').checked,
    updatedAt: Date.now()
  };

  if (!draft.title && !draft.content) {
    try {
      localStorage.removeItem(draftStorageKey);
    } catch {
      setDraftStatus('idle', 'Browser storage is unavailable');
      return;
    }
    setDraftStatus('idle', 'No saved draft');
    return;
  }

  try {
    localStorage.setItem(draftStorageKey, JSON.stringify(draft));
    setDraftStatus('saved', 'Draft saved');
  } catch {
    setDraftStatus('idle', 'Browser storage is unavailable');
  }
}

function clearAnnouncementDraft() {
  window.clearTimeout(draftSaveTimer);
  try {
    localStorage.removeItem(draftStorageKey);
  } catch {
    // The form can still be cleared if browser storage is unavailable.
  }
  document.getElementById('postForm').reset();
  document.getElementById('postWebhook').checked = true;
  updateAnnouncementAssistant();
  setDraftStatus('idle', 'Draft discarded');
  showToast('Draft discarded.');
}

function setDraftStatus(state, text) {
  const status = document.getElementById('draftStatus');
  if (!status) return;
  status.classList.toggle('is-saving', state === 'saving');
  status.classList.toggle('is-saved', state === 'saved');
  const statusText = document.getElementById('draftStatusText');
  if (statusText) statusText.textContent = text;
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
    if (!res.ok) throw new Error('Could not publish announcement.');
    const result = await res.json();
    if (!result.success) throw new Error('Could not publish announcement.');

    document.getElementById('postForm').reset();
    window.clearTimeout(draftSaveTimer);
    try {
      localStorage.removeItem(draftStorageKey);
    } catch {
      // Publishing should still succeed if browser storage is unavailable.
    }
    setDraftStatus('idle', 'No saved draft');
    toggleModal(false);
    if (payload.send_webhook && !result.webhook_sent) {
      const webhookMessage = {
        not_configured: 'Discord webhook is not configured in Pages settings.',
        invalid_configuration: 'Discord webhook URL is invalid. Check Pages settings.',
        discord_rejected: 'Discord rejected the webhook. Check Pages logs for details.',
        request_failed: 'Discord could not be reached. Check Pages logs and try again.'
      }[result.webhook_error] || 'Discord did not confirm webhook delivery.';
      showToast(`Announcement published, but ${webhookMessage}`, 'error');
    } else {
      showToast('Announcement published.');
    }
    await loadAnnouncements();
  } catch {
    showToast('Could not publish announcement. Please try again.', 'error');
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
