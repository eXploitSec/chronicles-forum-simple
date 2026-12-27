let currentUser = null;
let allPosts = [];
let activeCategory = 'ALL';

async function init() {
  await loadUser();
  await loadAnnouncements();
  setupListeners();
}

async function loadUser() {
  const res = await fetch('/api/auth/me');
  if (!res.ok) {
    currentUser = null;
    document.getElementById('authArea').innerHTML =
      '<a href="/api/auth/login" class="btn-glass">Connect Discord</a>';
    return;
  }
  const { user } = await res.json();
  currentUser = user;

  const authArea = document.getElementById('authArea');
  if (!user) {
    authArea.innerHTML = `<a href="/api/auth/login" class="btn-glass">Connect Discord</a>`;
    return;
  }

  const createBtn = user.canPost
    ? `<button class="btn-glass btn-gold" onclick="toggleModal(true)">+ New Announcement</button>`
    : '';

  authArea.innerHTML = `
    <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
      <div class="user-pill">
        <img src="${user.avatar}" alt="Avatar" />
        <span style="font-size:0.85rem; font-weight:600;">${escapeHtml(user.username)}</span>
        <span class="role-badge" style="color:${user.roleColor};">${escapeHtml(user.roleName)}</span>
      </div>
      ${createBtn}
      <a href="/api/auth/logout" class="btn-glass" style="padding:8px 12px;" title="Logout">Keluar</a>
    </div>
  `;
}

async function loadAnnouncements() {
  const res = await fetch('/api/announcements');
  if (!res.ok) {
    document.getElementById('feedContainer').innerHTML =
      '<div class="smoked-glass post-card" style="text-align:center; color:var(--text-muted);">Failed to load announcements.</div>';
    return;
  }
  const data = await res.json();
  allPosts = data.announcements || [];
  renderFeed();
}

function renderFeed() {
  const container = document.getElementById('feedContainer');
  const keyword = document.getElementById('searchInput').value.toLowerCase();

  const filtered = allPosts.filter(p => {
    const matchCat = activeCategory === 'ALL' || p.category === activeCategory;
    const matchText = p.title.toLowerCase().includes(keyword) || p.content.toLowerCase().includes(keyword);
    return matchCat && matchText;
  });

  if (filtered.length === 0) {
    container.innerHTML = `<div class="smoked-glass post-card" style="text-align:center; color:var(--text-muted);">There are no announcements in this category.</div>`;
    return;
  }

  container.innerHTML = filtered.map(post => {
    let normalizedDate = post.created_at;
    if (typeof normalizedDate === 'string') {
      normalizedDate = normalizedDate.includes('T')
        ? normalizedDate
        : normalizedDate.replace(' ', 'T');
      if (!/(Z|[+-]\d{2}:\d{2})$/i.test(normalizedDate)) {
        normalizedDate += 'Z';
      }
    }
    const dateStr = new Date(normalizedDate).toLocaleDateString('id-ID', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    const pinBadge = post.is_pinned
      ? `<span class="role-badge" style="color:#facc15; background:rgba(250,204,21,0.18);">📌 PINNED</span>`
      : '';

    const deleteBtn = currentUser && currentUser.canPost
      ? `<button class="btn-glass" style="padding:4px 10px; font-size:0.75rem; color:#f87171;" onclick="deletePost(${post.id})">Delete</button>`
      : '';

    const emojis = ['🔥', '👍', '🎉'];
    const reactionHtml = emojis.map(em => {
      const count = post.reactions?.[em] || 0;
      const isReacted = post.userReacted?.includes(em) ? 'reacted' : '';
      return `<button class="react-btn ${isReacted}" onclick="toggleReact(${post.id}, '${em}')">${em} ${count}</button>`;
    }).join('');

    return `
      <article id="post-${post.id}" class="smoked-glass post-card ${post.is_pinned ? 'pinned-card' : ''}">
        <div class="post-header">
          <div class="author-box">
            <img src="${post.author_avatar}" alt="${escapeHtml(post.author_name)}" />
            <div>
              <div class="author-meta">
                <span class="author-name">${escapeHtml(post.author_name)}</span>
                <span class="role-badge" style="color:${post.role_color};">${escapeHtml(post.author_role)}</span>
                ${pinBadge}
              </div>
              <span class="post-time">${dateStr} WIB</span>
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="category-tag">${escapeHtml(post.category)}</span>
            ${deleteBtn}
          </div>
        </div>

        <h2 class="post-title">${escapeHtml(post.title)}</h2>
        <div class="post-content">${escapeHtml(post.content)}</div>

        <div class="post-footer">
          <div class="reaction-bar">${reactionHtml}</div>
          <button class="btn-glass" style="padding:5px 12px; font-size:0.78rem;" onclick="sharePost(${post.id})">🔗 Share Link</button>
        </div>
      </article>
    `;
  }).join('');
}

async function toggleReact(postId, emoji) {
  if (!currentUser) {
    alert('Please connect your Discord account first in order to add a reaction.');
    return;
  }
  await fetch('/api/react', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ announcement_id: postId, emoji })
  });
  await loadAnnouncements();
}

async function deletePost(id) {
  if (!confirm('Permanently delete this announcement?')) return;
  await fetch(`/api/announcements?id=${id}`, { method: 'DELETE' });
  await loadAnnouncements();
}

function sharePost(id) {
  const link = `${window.location.origin}/#post-${id}`;
  navigator.clipboard.writeText(link);
  alert('Announcement link copied: ' + link);
}

function copyServerIP() {
  navigator.clipboard.writeText('play.chronicles.my.id');
  alert('Server IP copied: play.chronicles.my.id');
}

function toggleModal(show) {
  document.getElementById('createModal').classList.toggle('open', show);
  document.body.classList.toggle('modal-open', show);
}

function setupListeners() {
  const modal = document.getElementById('createModal');
  modal.addEventListener('click', event => {
    if (event.target === modal) toggleModal(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') toggleModal(false);
  });

  document.querySelectorAll('.filter-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-pill').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeCategory = btn.dataset.cat;
      renderFeed();
    });
  });

  document.getElementById('searchInput').addEventListener('input', renderFeed);

  document.getElementById('postForm').addEventListener('submit', async e => {
    e.preventDefault();
    const submitBtn = document.getElementById('submitBtn');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Mengirim...';

    const payload = {
      title: document.getElementById('postTitle').value,
      category: document.getElementById('postCategory').value,
      content: document.getElementById('postContent').value,
      is_pinned: document.getElementById('postPinned').checked,
      send_webhook: document.getElementById('postWebhook').checked
    };

    const res = await fetch('/api/announcements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    submitBtn.disabled = false;
    submitBtn.textContent = 'Publish Announcement';

    if (res.ok) {
      document.getElementById('postForm').reset();
      toggleModal(false);
      await loadAnnouncements();
    } else {
      alert('Failed to publish the announcement.');
    }
  });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

init();
