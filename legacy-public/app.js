const form = document.getElementById('search-form');
const platformSelect = document.getElementById('platform-select');
const streamerInput = document.getElementById('streamer-input');
const daysSelect = document.getElementById('days-select');
const sortSelect = document.getElementById('sort-select');
const statusMessage = document.getElementById('status-message');
const streamerHeader = document.getElementById('streamer-header');
const clipsGrid = document.getElementById('clips-grid');
const clipsSectionHeader = document.getElementById('clips-section-header');
const clipsSectionTitle = document.getElementById('clips-section-title');
const clipsSectionSubtitle = document.getElementById('clips-section-subtitle');
const paginationBar = document.getElementById('pagination-bar');
const loadMoreBtn = document.getElementById('load-more-btn');

const livestreamsSection = document.getElementById('livestreams-section');
const livestreamsGrid = document.getElementById('livestreams-grid');
const livestreamsSubtitle = document.getElementById('livestreams-subtitle');

const modal = document.getElementById('player-modal');
const iframeContainer = document.getElementById('iframe-container');
const closeModal = document.getElementById('close-modal');

const loginBtn = document.getElementById('login-btn');
const userBadge = document.getElementById('user-badge');
const logoutBtn = document.getElementById('logout-btn');

const kickLoginBtn = document.getElementById('kick-login-btn');
const kickUserBadge = document.getElementById('kick-user-badge');
const kickUserAvatar = document.getElementById('kick-user-avatar');
const kickUserName = document.getElementById('kick-user-name');
const kickLogoutBtn = document.getElementById('kick-logout-btn');
const globalLogoutBtn = document.getElementById('global-logout-btn');

const followedPanel = document.getElementById('followed-panel');
const followedList = document.getElementById('followed-list');
const btnAllFollowed = document.getElementById('btn-all-followed');
const kickFollowForm = document.getElementById('kick-follow-form');
const kickFollowInput = document.getElementById('kick-follow-input');
const platformTabs = document.querySelectorAll('.platform-tab');

let userToken = localStorage.getItem('twitch_user_token');

const state = {
  platformFilter: 'all',
  twitchChannels: [],
  kickChannels: [],
  twitchLivestreams: [],
  kickLivestreams: [],
  twitchClips: [],
  kickClips: [],
  kickNextCursor: null,
  kickSession: { configured: false, authenticated: false, user: null },
  activeSearch: null // { username, platform, cursor } | null
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showStatus(message) {
  if (!statusMessage) return;
  statusMessage.textContent = message;
  statusMessage.classList.remove('hidden');
}

function hideStatus() {
  if (!statusMessage) return;
  statusMessage.classList.add('hidden');
}

// 1. Inicialização de autenticação e proteção de rota (/dashboard)
(async function initApp() {
  const params = new URLSearchParams(window.location.search);
  let shouldCleanUrl = false;
  const initialSearch = params.get('search')?.trim() || '';
  const initialPlatform = params.get('platform') || 'all';

  if (params.has('token')) {
    userToken = params.get('token');
    localStorage.setItem('twitch_user_token', userToken);
    shouldCleanUrl = true;
  }

  if (params.get('kick_auth_error') === 'not_configured') {
    showStatus('⚠️ OAuth da Kick ainda não configurado no servidor (.env: KICK_CLIENT_ID / KICK_CLIENT_SECRET). Você já pode seguir canais da Kick manualmente e buscar clipes!');
    shouldCleanUrl = true;
  } else if (params.has('kick_auth_error')) {
    showStatus(`❌ Falha ao conectar na Kick (${params.get('kick_auth_error')}).`);
    shouldCleanUrl = true;
  } else if (params.has('kick_connected') || params.has('search')) {
    shouldCleanUrl = true;
  }

  if (shouldCleanUrl) {
    window.history.replaceState({}, document.title, '/dashboard');
  }

  // Garante que usuário não autenticado seja devolvido para a Landing Page
  try {
    const authRes = await fetch('/api/auth/status');
    const authData = await authRes.json();
    if (!authData.authenticated && !userToken) {
      window.location.replace('/');
      return;
    }
  } catch {
    // Segue caso o servidor já tenha autorizado a página
  }

  await loadUnifiedFeed();

  if (initialSearch) {
    const targetPlatform = initialPlatform === 'all' ? 'kick' : initialPlatform;
    setPlatformFilter(targetPlatform);
    if (streamerInput) streamerInput.value = initialSearch;
    await searchSingleStreamer(initialSearch, false, targetPlatform);
  }
})();

if (logoutBtn) {
  logoutBtn.addEventListener('click', () => {
    localStorage.removeItem('twitch_user_token');
    userToken = null;
    window.location.reload();
  });
}

if (kickLogoutBtn) {
  kickLogoutBtn.addEventListener('click', async () => {
    await fetch('/api/kick/logout', { method: 'POST' }).catch(() => {});
    window.location.reload();
  });
}

if (globalLogoutBtn) {
  globalLogoutBtn.addEventListener('click', async () => {
    localStorage.removeItem('twitch_user_token');
    userToken = null;
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    window.location.href = '/';
  });
}

if (btnAllFollowed) {
  btnAllFollowed.addEventListener('click', () => {
    document.querySelectorAll('.followed-item').forEach((el) => el.classList.remove('active'));
    btnAllFollowed.classList.add('active');
    streamerInput.value = '';
    state.activeSearch = null;
    loadUnifiedFeed();
  });
}

platformTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    const chosen = tab.dataset.platformFilter || 'all';
    setPlatformFilter(chosen);
    if (state.activeSearch) {
      if (chosen !== 'all') {
        state.activeSearch.platform = chosen;
        searchSingleStreamer(state.activeSearch.username, false, chosen);
      }
    } else {
      renderUnifiedDashboard();
    }
  });
});

function setPlatformFilter(platform) {
  state.platformFilter = platform;
  platformTabs.forEach((t) => {
    t.classList.toggle('active', t.dataset.platformFilter === platform);
  });
  if (platformSelect && platformSelect.value !== platform) {
    platformSelect.value = platform;
    updateSearchPlaceholder();
  }
}

async function fetchKickSession() {
  try {
    const res = await fetch('/api/kick/session');
    const data = await res.json();
    state.kickSession = data;

    if (data.authenticated && data.user) {
      if (kickLoginBtn) kickLoginBtn.classList.add('hidden');
      if (kickUserAvatar) {
        if (data.user.profile_picture) {
          kickUserAvatar.src = data.user.profile_picture;
          kickUserAvatar.classList.remove('hidden');
        } else {
          kickUserAvatar.classList.add('hidden');
        }
      }
      if (kickUserName) kickUserName.textContent = data.user.name || data.user.username || 'Kick';
      if (kickUserBadge) kickUserBadge.classList.remove('hidden');
    } else {
      if (kickLoginBtn) kickLoginBtn.classList.remove('hidden');
      if (kickUserBadge) kickUserBadge.classList.add('hidden');
      if (data.expired) {
        showStatus('⚠️ Sessão da Kick expirada. Conecte novamente.');
      }
    }
  } catch (err) {
    console.warn('Falha ao consultar sessão da Kick:', err);
  }
}

async function fetchKickFollows() {
  try {
    const res = await fetch('/api/kick/follows');
    if (!res.ok) return;
    const data = await res.json();
    state.kickChannels = data.channels || [];
  } catch (err) {
    console.warn('Falha ao carregar canais seguidos da Kick:', err);
  }
}

async function fetchKickLivestreams() {
  try {
    const res = await fetch('/api/kick/livestreams?limit=12');
    if (!res.ok) return;
    const data = await res.json();
    state.kickLivestreams = data.livestreams || [];
  } catch (err) {
    console.warn('Falha ao carregar lives da Kick:', err);
  }
}

async function fetchKickFeed(cursor = null, append = false) {
  const days = daysSelect.value;
  const sort = sortSelect.value;
  const params = new URLSearchParams({ days, sort, scope: 'all' });
  if (cursor) params.set('cursor', cursor);

  const res = await fetch(`/api/kick/feed?${params.toString()}`);
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || 'Erro ao carregar clipes da Kick.');
  }
  const data = await res.json();
  state.kickNextCursor = data.nextCursor || null;

  if (append) {
    const seen = new Set(state.kickClips.map((c) => c.id));
    for (const clip of data.clips || []) {
      if (!seen.has(clip.id)) {
        state.kickClips.push(clip);
        seen.add(clip.id);
      }
    }
  } else {
    state.kickClips = data.clips || [];
  }
}

async function fetchTwitchFollowedFeed() {
  if (!userToken) {
    state.twitchChannels = [];
    state.twitchLivestreams = [];
    state.twitchClips = [];
    if (loginBtn) loginBtn.classList.remove('hidden');
    if (userBadge) userBadge.classList.add('hidden');
    return;
  }

  const days = daysSelect.value;
  const sort = sortSelect.value;
  if (loginBtn) loginBtn.classList.add('hidden');

  try {
    const res = await fetch(`/api/followed-feed?days=${days}&sort=${sort}`, {
      headers: { Authorization: `Bearer ${userToken}` }
    });
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || 'Erro ao carregar seguidos da Twitch');
    }

    document.getElementById('user-avatar').src = data.user.profile_image_url;
    document.getElementById('user-name').textContent = data.user.display_name;
    userBadge.classList.remove('hidden');

    state.twitchChannels = data.channels || [];
    state.twitchLivestreams = data.livestreams || [];
    state.twitchClips = data.clips || [];
  } catch (err) {
    if (err.message.includes('expirada')) {
      localStorage.removeItem('twitch_user_token');
      userToken = null;
      if (loginBtn) loginBtn.classList.remove('hidden');
      if (userBadge) userBadge.classList.add('hidden');
      showStatus(`❌ ${err.message}`);
    } else {
      console.warn('Erro no feed da Twitch:', err.message);
    }
  }
}

// 2. Carrega feed unificado (Twitch + Kick)
async function loadUnifiedFeed(silent = false) {
  if (!silent) {
    streamerHeader.classList.add('hidden');
    clipsGrid.innerHTML = '';
    showStatus('Sincronizando canais, transmissões ao vivo e clipes da Twitch & Kick...');
  }

  try {
    await Promise.all([
      fetchKickSession(),
      fetchKickFollows(),
      fetchKickLivestreams(),
      fetchTwitchFollowedFeed(),
      fetchKickFeed().catch((err) => {
        console.warn('Erro no feed da Kick:', err.message);
      })
    ]);

    if (!silent) hideStatus();
    renderUnifiedDashboard();
  } catch (err) {
    if (!silent) showStatus(`❌ ${err.message}`);
  }
}

// Compatibilidade com chamadas antigas
async function loadFollowedFeed(silent = false) {
  return loadUnifiedFeed(silent);
}

function renderUnifiedDashboard() {
  const filter = state.platformFilter;
  renderUnifiedFollowedChannels();
  renderLivestreams();

  let combinedClips = [];
  if (filter === 'all' || filter === 'twitch') {
    combinedClips = combinedClips.concat(state.twitchClips);
  }
  if (filter === 'all' || filter === 'kick') {
    combinedClips = combinedClips.concat(state.kickClips);
  }

  const sortBy = sortSelect.value;
  combinedClips.sort((a, b) => {
    if (sortBy === 'date') {
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    }
    if (sortBy === 'views') {
      if ((b.view_count || 0) !== (a.view_count || 0)) {
        return (b.view_count || 0) - (a.view_count || 0);
      }
      return (b.likes_count || 0) - (a.likes_count || 0);
    }
    return (b.views_per_hour || 0) - (a.views_per_hour || 0);
  });

  clipsGrid.innerHTML = '';
  if (clipsSectionHeader) {
    clipsSectionHeader.classList.remove('hidden');
    clipsSectionTitle.textContent = '🎬 Feed de Clipes';
    clipsSectionSubtitle.textContent = `${combinedClips.length} clipes • ordenados por ${
      sortBy === 'date' ? 'data' : sortBy === 'views' ? 'popularidade' : 'relevância (views/h)'
    }`;
  }

  if (combinedClips.length === 0) {
    showStatus('Nenhum clipe encontrado para os filtros atuais. Siga canais ou busque um streamer acima.');
  } else {
    hideStatus();
    renderClips(combinedClips, true);
  }

  const showLoadMore = Boolean(state.kickNextCursor) && (filter === 'all' || filter === 'kick');
  if (paginationBar) {
    paginationBar.classList.toggle('hidden', !showLoadMore);
  }
}

function renderUnifiedFollowedChannels() {
  if (!followedList) return;
  followedList.innerHTML = '';

  const filter = state.platformFilter;
  const list = [];

  if (filter === 'all' || filter === 'twitch') {
    for (const ch of state.twitchChannels) {
      list.push({ ...ch, platform: 'twitch', slug: ch.login || ch.slug });
    }
  }
  if (filter === 'all' || filter === 'kick') {
    for (const ch of state.kickChannels) {
      list.push({ ...ch, platform: 'kick', login: ch.slug });
    }
  }

  if (list.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'followed-empty';
    empty.textContent = filter === 'twitch'
      ? 'Conecte sua conta da Twitch para listar seus canais seguidos.'
      : 'Adicione canais da Kick no campo acima para acompanhar suas lives e clipes.';
    followedList.appendChild(empty);
    return;
  }

  list.sort((a, b) => Number(Boolean(b.is_live)) - Number(Boolean(a.is_live)));

  for (const ch of list) {
    const item = document.createElement('div');
    item.className = 'followed-item';
    item.dataset.platform = ch.platform;
    item.title = `${ch.name} (${ch.platform.toUpperCase()})${ch.is_live ? ' • AO VIVO' : ''}`;

    const avatarHtml = ch.avatar
      ? `<img src="${escapeHtml(ch.avatar)}" alt="${escapeHtml(ch.name)}">`
      : '';
    const liveDot = ch.is_live ? '<span class="followed-live-dot" title="Ao vivo agora"></span>' : '';
    const unfollowBtn = ch.platform === 'kick'
      ? `<button type="button" class="followed-unfollow-btn" data-unfollow="${escapeHtml(ch.slug)}" title="Deixar de seguir">×</button>`
      : '';

    item.innerHTML = `
      ${avatarHtml}
      <span class="followed-platform-dot ${ch.platform}">${ch.platform === 'kick' ? 'K' : 'T'}</span>
      <span>${escapeHtml(ch.name)}</span>
      ${liveDot}
      ${unfollowBtn}
    `;

    const delBtn = item.querySelector('[data-unfollow]');
    if (delBtn) {
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await unfollowKickChannel(ch.slug);
      });
    }

    item.addEventListener('click', () => {
      document.querySelectorAll('.followed-item').forEach((el) => el.classList.remove('active'));
      if (btnAllFollowed) btnAllFollowed.classList.remove('active');
      item.classList.add('active');
      setPlatformFilter(ch.platform);
      streamerInput.value = ch.slug || ch.login;
      searchSingleStreamer(ch.slug || ch.login, false, ch.platform);
    });

    followedList.appendChild(item);
  }
}

function renderLivestreams() {
  if (!livestreamsSection || !livestreamsGrid) return;

  const filter = state.platformFilter;
  let streams = [];

  if (filter === 'all' || filter === 'twitch') {
    streams = streams.concat(state.twitchLivestreams);
  }
  if (filter === 'all' || filter === 'kick') {
    streams = streams.concat(state.kickLivestreams);
  }

  streams.sort((a, b) => {
    if (Boolean(a.is_followed) !== Boolean(b.is_followed)) {
      return a.is_followed ? -1 : 1;
    }
    if (Boolean(a.is_live) !== Boolean(b.is_live)) {
      return a.is_live ? -1 : 1;
    }
    return (b.viewer_count || 0) - (a.viewer_count || 0);
  });

  if (streams.length === 0) {
    livestreamsSection.classList.add('hidden');
    return;
  }

  livestreamsSection.classList.remove('hidden');
  const onlineCount = streams.filter((s) => s.is_live).length;
  if (livestreamsSubtitle) {
    livestreamsSubtitle.textContent = `${onlineCount} ao vivo • canais seguidos priorizados`;
  }

  livestreamsGrid.innerHTML = '';
  for (const st of streams.slice(0, 12)) {
    const card = document.createElement('article');
    card.className = `live-card${st.is_live ? '' : ' is-offline'}`;
    const platform = st.platform || 'kick';
    const platformLabel = platform === 'kick' ? 'KICK' : 'TWITCH';
    const viewersFormatted = Number(st.viewer_count || 0).toLocaleString('pt-BR');
    const startedTime = st.started_at
      ? new Date(st.started_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
      : '';

    const thumbContent = st.thumbnail_url
      ? `<img src="${escapeHtml(st.thumbnail_url)}" alt="${escapeHtml(st.title)}" loading="lazy">`
      : `<div class="live-thumb-placeholder">${st.is_live ? '📡 Transmissão ao vivo' : '⚫ Canal offline'}</div>`;

    const avatarImg = st.profile_picture
      ? `<img src="${escapeHtml(st.profile_picture)}" alt="${escapeHtml(st.streamer_name)}">`
      : '';

    card.innerHTML = `
      <div class="live-thumb">
        ${thumbContent}
        <span class="platform-badge ${platform}">${platformLabel}</span>
        <span class="live-status-badge ${st.is_live ? 'online' : 'offline'}">
          ${st.is_live ? '🔴 AO VIVO' : '⚫ OFFLINE'}
        </span>
        ${st.is_live ? `<span class="live-viewers-badge">👁️ ${viewersFormatted}</span>` : ''}
      </div>
      <div class="live-card-body">
        <div class="live-streamer-row">
          ${avatarImg}
          <div class="live-streamer-meta">
            <div class="live-streamer-name">
              <span>${escapeHtml(st.streamer_name)}</span>
              ${st.is_followed ? '<span title="Seguido">★</span>' : ''}
            </div>
            <div class="live-category">
              ${escapeHtml(st.category || 'Sem categoria')}${startedTime ? ` • início ${startedTime}` : ''}
            </div>
          </div>
        </div>
        <div class="live-title" title="${escapeHtml(st.title)}">${escapeHtml(st.title)}</div>
        <div class="live-actions">
          <a href="${escapeHtml(st.stream_url)}" target="_blank" rel="noopener noreferrer" class="btn-small btn-watch">
            ${st.is_live ? '🔗 Ver Live' : '🔗 Ver Perfil'}
          </a>
          <button type="button" class="btn-small btn-primary" data-channel-clips="${escapeHtml(st.slug)}" data-channel-platform="${platform}">
            🎬 Ver Clipes
          </button>
        </div>
      </div>
    `;

    card.querySelector('[data-channel-clips]').addEventListener('click', () => {
      setPlatformFilter(platform);
      streamerInput.value = st.slug;
      searchSingleStreamer(st.slug, false, platform);
    });

    livestreamsGrid.appendChild(card);
  }
}

if (kickFollowForm) {
  kickFollowForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = kickFollowInput.value.trim();
    if (!username) return;

    const btn = document.getElementById('kick-follow-btn');
    const prev = btn.textContent;
    btn.disabled = true;
    btn.textContent = '...';

    try {
      const res = await fetch('/api/kick/follows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao seguir canal.');
      }
      kickFollowInput.value = '';
      await loadUnifiedFeed();
    } catch (err) {
      showStatus(`❌ ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = prev;
    }
  });
}

async function unfollowKickChannel(slug) {
  try {
    await fetch(`/api/kick/follows/${encodeURIComponent(slug)}`, { method: 'DELETE' });
    await loadUnifiedFeed();
  } catch (err) {
    showStatus(`❌ Erro ao remover canal: ${err.message}`);
  }
}

function updateSearchPlaceholder() {
  if (!streamerInput || !platformSelect) return;
  if (platformSelect.value === 'kick') {
    streamerInput.placeholder = 'Busque um canal da Kick (ex: xqc, adinross, gaules)';
  } else if (platformSelect.value === 'twitch') {
    streamerInput.placeholder = 'Busque um canal da Twitch (ex: gaules, casimito)';
  } else {
    streamerInput.placeholder = 'Busque um canal ou deixe vazio para ver o feed unificado';
  }
}

if (platformSelect) {
  platformSelect.addEventListener('change', () => {
    updateSearchPlaceholder();
    setPlatformFilter(platformSelect.value);
    if (streamerInput.value.trim()) {
      form.dispatchEvent(new Event('submit'));
    } else if (state.activeSearch) {
      state.activeSearch = null;
      renderUnifiedDashboard();
    } else {
      renderUnifiedDashboard();
    }
  });
  updateSearchPlaceholder();
}

// 3. Busca avulsa de streamer ou atualização do feed
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const username = streamerInput.value.trim();
  const selectedPlatform = platformSelect ? platformSelect.value : 'all';

  if (!username) {
    state.activeSearch = null;
    loadUnifiedFeed();
    return;
  }

  const targetPlatform = selectedPlatform === 'all' ? 'twitch' : selectedPlatform;
  searchSingleStreamer(username, false, targetPlatform);
});

daysSelect.addEventListener('change', () => form.dispatchEvent(new Event('submit')));
sortSelect.addEventListener('change', () => form.dispatchEvent(new Event('submit')));

if (loadMoreBtn) {
  loadMoreBtn.addEventListener('click', async () => {
    if (state.activeSearch?.platform === 'kick' && state.activeSearch.cursor) {
      await searchSingleStreamer(
        state.activeSearch.username,
        false,
        'kick',
        state.activeSearch.cursor,
        true
      );
    } else if (state.kickNextCursor) {
      loadMoreBtn.disabled = true;
      loadMoreBtn.textContent = 'Carregando...';
      try {
        await fetchKickFeed(state.kickNextCursor, true);
        renderUnifiedDashboard();
      } catch (err) {
        showStatus(`❌ ${err.message}`);
      } finally {
        loadMoreBtn.disabled = false;
        loadMoreBtn.textContent = 'Carregar mais clipes';
      }
    }
  });
}

async function searchSingleStreamer(
  username,
  silent = false,
  explicitPlatform = null,
  cursor = null,
  append = false
) {
  const days = daysSelect.value;
  const sort = sortSelect.value;
  const platform = explicitPlatform || (platformSelect && platformSelect.value !== 'all' ? platformSelect.value : 'twitch');
  const platformLabel = platform === 'kick' ? 'Kick' : 'Twitch';

  if (!silent && !append) {
    clipsGrid.innerHTML = '';
    streamerHeader.classList.add('hidden');
    if (clipsSectionHeader) clipsSectionHeader.classList.add('hidden');
    showStatus(`Buscando clipes virais de ${username} na ${platformLabel}...`);
  }

  try {
    const params = new URLSearchParams({ days, sort, platform });
    if (cursor) params.set('cursor', cursor);

    const res = await fetch(`/api/clips/${encodeURIComponent(username)}?${params.toString()}`);
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || 'Erro ao buscar clipes');
    }

    hideStatus();

    const avatarEl = document.getElementById('streamer-avatar');
    if (data.streamer.profile_image_url) {
      avatarEl.src = data.streamer.profile_image_url;
      avatarEl.classList.remove('hidden');
    } else {
      avatarEl.removeAttribute('src');
      avatarEl.classList.add('hidden');
    }

    document.getElementById('streamer-name').textContent = `${data.streamer.display_name} (${platformLabel})`;
    document.getElementById('clips-count').textContent = `${data.clips.length} clipes carregados no período`;
    streamerHeader.classList.remove('hidden');

    state.activeSearch = {
      username,
      platform,
      cursor: data.nextCursor || null
    };

    if (silent || !append) {
      clipsGrid.innerHTML = '';
    }

    if (data.clips.length === 0 && !append) {
      showStatus('Nenhum clipe encontrado nesse período.');
      if (paginationBar) paginationBar.classList.add('hidden');
      return;
    }

    renderClips(data.clips, false);

    if (paginationBar) {
      paginationBar.classList.toggle('hidden', !(platform === 'kick' && data.nextCursor));
    }
  } catch (err) {
    if (!silent) {
      showStatus(`❌ ${err.message}`);
    }
  }
}

// 4. Renderização dos cards de clipes
function renderClips(clips, showStreamerBadge) {
  const currentHost = window.location.hostname || 'localhost';

  clips.forEach((clip) => {
    const card = document.createElement('article');
    card.className = 'clip-card';

    const platform = clip.platform || 'twitch';
    const platformLabel = platform === 'kick' ? 'KICK' : 'TWITCH';
    const formattedViews = Number(clip.view_count || 0).toLocaleString('pt-BR');
    const formattedLikes = Number(clip.likes_count || 0).toLocaleString('pt-BR');
    const formattedVelocity = Number(clip.views_per_hour || 0).toLocaleString('pt-BR');
    const duration = Math.round(clip.duration || 0);
    const categoryName = clip.category?.name || '';
    const dateLabel = clip.created_at
      ? new Date(clip.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
      : '';

    const originLink = clip.channel_url || clip.url || '#';
    const streamerTagHtml = showStreamerBadge
      ? `<a href="${escapeHtml(originLink)}" target="_blank" rel="noopener noreferrer" class="clip-streamer-tag">${escapeHtml(clip.broadcaster_name)}</a>`
      : '';
    const categoryHtml = categoryName
      ? `<span class="clip-category-tag">${escapeHtml(categoryName)}</span>`
      : '';

    card.innerHTML = `
      <div class="thumb-wrapper" data-slug="${escapeHtml(clip.id)}" data-platform="${platform}">
        <img src="${escapeHtml(clip.thumbnail_url)}" alt="${escapeHtml(clip.title)}" loading="lazy">
        <span class="platform-badge ${platform}">${platformLabel}</span>
        <span class="badge-velocity">⚡ ${formattedVelocity} views/h</span>
        <span class="badge-duration">${duration}s</span>
      </div>
      <div class="clip-body">
        <div>
          ${streamerTagHtml}
          ${categoryHtml}
          <h3 class="clip-title" title="${escapeHtml(clip.title)}">${escapeHtml(clip.title)}</h3>
          <p class="clip-meta">
            👁️ ${formattedViews} views${clip.likes_count ? ` • ❤️ ${formattedLikes}` : ''}${dateLabel ? ` • 📅 ${dateLabel}` : ''} • por <strong>${escapeHtml(clip.creator_name)}</strong>
          </p>
        </div>
        <div class="clip-actions">
          <button class="btn-small btn-watch" data-slug="${escapeHtml(clip.id)}" data-platform="${platform}">▶ Assistir</button>
          <button class="btn-small btn-download" data-download="${escapeHtml(clip.id)}" data-platform="${platform}">⬇ MP4</button>
          <button class="btn-small btn-vertical" data-editor="${escapeHtml(clip.id)}" data-platform="${platform}" title="Abrir no Editor Vertical 9:16">📱 9:16</button>
        </div>
      </div>
    `;

    card.querySelectorAll('[data-slug]').forEach((el) => {
      el.addEventListener('click', () => openPlayer(clip.id, currentHost, platform));
    });

    const downloadBtn = card.querySelector('[data-download]');
    downloadBtn.addEventListener('click', () => downloadClipMp4(clip.id, downloadBtn, platform));

    const editorBtn = card.querySelector('[data-editor]');
    editorBtn.addEventListener('click', () => openVerticalEditor(clip.id, platform));

    clipsGrid.appendChild(card);
  });
}

// 5. Download MP4 direto (Twitch direto / Kick via remux ffmpeg)
async function downloadClipMp4(slug, btnElement, platform = 'twitch') {
  const originalText = btnElement.textContent;
  btnElement.textContent = platform === 'kick' ? '⏳ Convertendo...' : '⏳...';
  btnElement.disabled = true;

  try {
    const res = await fetch(`/api/clip-mp4/${encodeURIComponent(slug)}?platform=${encodeURIComponent(platform)}`);
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || 'Erro ao baixar');
    }

    const a = document.createElement('a');
    a.href = data.mp4_url;
    a.download = `${slug}.mp4`;
    if (platform !== 'kick') {
      a.target = '_blank';
    }
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch (err) {
    alert(`❌ ${err.message}`);
  } finally {
    btnElement.textContent = originalText;
    btnElement.disabled = false;
  }
}

// 6. Player modal padrão (Twitch embed / Kick player via stream MP4)
function openPlayer(clipSlug, parentDomain, platform = 'twitch') {
  if (platform === 'kick') {
    iframeContainer.innerHTML = `
      <video
        controls
        autoplay
        playsinline
        src="/api/stream-mp4/${encodeURIComponent(clipSlug)}?platform=kick">
      </video>
    `;
  } else {
    iframeContainer.innerHTML = `
      <iframe
        src="https://clips.twitch.tv/embed?clip=${clipSlug}&parent=${parentDomain}&autoplay=true"
        allowfullscreen>
      </iframe>
    `;
  }
  modal.classList.remove('hidden');
}

closeModal.addEventListener('click', () => {
  modal.classList.add('hidden');
  iframeContainer.innerHTML = '';
});

modal.addEventListener('click', (e) => {
  if (e.target === modal) closeModal.click();
});

// ==========================================
// 7. MOTOR DO EDITOR VERTICAL 9:16 (8 ALÇAS + GAMEPLAY & WEBCAM)
// ==========================================
const editorModal = document.getElementById('editor-modal');
const closeEditorBtn = document.getElementById('close-editor');
const canvas = document.getElementById('vertical-canvas');
const ctx = canvas ? canvas.getContext('2d') : null;
const sourceVideo = document.getElementById('source-video');
const editorLoading = document.getElementById('editor-loading');

const sourceStage = document.getElementById('source-stage');
const camCropBox = document.getElementById('cam-crop-box');
const gameCropBox = document.getElementById('game-crop-box');

const layoutModeSelect = document.getElementById('layout-mode');
const btnPlayPause = document.getElementById('btn-play-pause');
const btnExportVertical = document.getElementById('btn-export-vertical');
const exportStatus = document.getElementById('export-status');

let animationFrameId = null;
let currentEditingSlug = '';
let hasAutoDetected = false;

// Coordenadas normalizadas (0 a 1) das duas caixas
let camRect = { x: 0.03, y: 0.05, w: 0.26, h: 0.30 };
let gameRect = { x: 0.26, y: 0.0, w: 0.48, h: 1.0 };

// Função genérica para habilitar arrasto + 8 alças em qualquer caixa
function makeInteractiveBox(boxElement, getRect, setRect) {
  if (!boxElement || !sourceStage) return;

  let action = null; // 'move' ou direção ('nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w')
  let startX = 0, startY = 0;
  let startRect = null;

  boxElement.addEventListener('mousedown', (e) => {
    const handle = e.target.closest('.resize-handle');
    action = handle ? handle.dataset.dir : 'move';
    startX = e.clientX;
    startY = e.clientY;
    startRect = { ...getRect() };
    e.stopPropagation();
    e.preventDefault();
  });

  window.addEventListener('mousemove', (e) => {
    if (!action) return;

    const bounds = sourceStage.getBoundingClientRect();
    const dx = (e.clientX - startX) / bounds.width;
    const dy = (e.clientY - startY) / bounds.height;
    const minSize = 0.08;

    let { x, y, w, h } = startRect;

    if (action === 'move') {
      x = Math.max(0, Math.min(1 - w, x + dx));
      y = Math.max(0, Math.min(1 - h, y + dy));
    } else {
      // Bordas Horizontais
      if (action.includes('e')) {
        w = Math.max(minSize, Math.min(1 - x, w + dx));
      }
      if (action.includes('w')) {
        const maxLeft = x + w - minSize;
        const newX = Math.max(0, Math.min(maxLeft, x + dx));
        w += (x - newX);
        x = newX;
      }
      // Bordas Verticais
      if (action.includes('s')) {
        h = Math.max(minSize, Math.min(1 - y, h + dy));
      }
      if (action.includes('n')) {
        const maxTop = y + h - minSize;
        const newY = Math.max(0, Math.min(maxTop, y + dy));
        h += (y - newY);
        y = newY;
      }
    }

    setRect({ x, y, w, h });
    updateAllCropBoxesUI();
    if (sourceVideo.paused) renderVerticalFrame();
  });

  window.addEventListener('mouseup', () => {
    action = null;
  });
}

makeInteractiveBox(camCropBox, () => camRect, (r) => { camRect = r; });
makeInteractiveBox(gameCropBox, () => gameRect, (r) => { gameRect = r; });

function updateCropBoxUI() {
  updateAllCropBoxesUI();
}

function updateAllCropBoxesUI() {
  if (camCropBox) {
    camCropBox.style.left = `${camRect.x * 100}%`;
    camCropBox.style.top = `${camRect.y * 100}%`;
    camCropBox.style.width = `${camRect.w * 100}%`;
    camCropBox.style.height = `${camRect.h * 100}%`;
  }
  if (gameCropBox) {
    gameCropBox.style.left = `${gameRect.x * 100}%`;
    gameCropBox.style.top = `${gameRect.y * 100}%`;
    gameCropBox.style.width = `${gameRect.w * 100}%`;
    gameCropBox.style.height = `${gameRect.h * 100}%`;
  }
}

// Presets rápidos da Webcam
document.querySelectorAll('.preset-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const p = btn.dataset.preset;
    const w = 0.26, h = 0.32;
    if (p === 'tl') camRect = { x: 0.02, y: 0.04, w, h };
    if (p === 'tr') camRect = { x: 1 - w - 0.02, y: 0.04, w, h };
    if (p === 'bl') camRect = { x: 0.02, y: 1 - h - 0.04, w, h };
    if (p === 'br') camRect = { x: 1 - w - 0.02, y: 1 - h - 0.04, w, h };
    updateAllCropBoxesUI();
    if (sourceVideo.paused) renderVerticalFrame();
  });
});

if (layoutModeSelect) {
  layoutModeSelect.addEventListener('change', () => {
    if (camCropBox) {
      camCropBox.style.display = layoutModeSelect.value === 'split' ? 'block' : 'none';
    }
    if (sourceVideo.paused) renderVerticalFrame();
  });
}

if (btnPlayPause) {
  btnPlayPause.addEventListener('click', () => {
    if (sourceVideo.paused) sourceVideo.play();
    else sourceVideo.pause();
  });
}

function openVerticalEditor(slug, platform = 'twitch') {
  if (!editorModal) return;
  currentEditingSlug = slug;
  hasAutoDetected = false;
  exportStatus.textContent = '';
  editorLoading.textContent = platform === 'kick'
    ? 'Preparando e convertendo clipe da Kick para edição...'
    : 'Carregando vídeo para edição...';
  editorLoading.classList.remove('hidden');
  editorModal.classList.remove('hidden');
  updateAllCropBoxesUI();

  sourceVideo.onerror = () => {
    editorLoading.textContent = '❌ Erro ao carregar o stream do vídeo. Tente outro clipe.';
  };

  sourceVideo.oncanplay = () => {
    editorLoading.classList.add('hidden');
    sourceVideo.muted = false;
    sourceVideo.play().catch(() => {
      sourceVideo.muted = true;
      sourceVideo.play();
    });
    renderVerticalFrame();
    startCanvasLoop();

    if (!hasAutoDetected) {
      hasAutoDetected = true;
      setTimeout(detectWebcamAutomatically, 300);
    }
  };

  sourceVideo.src = `/api/stream-mp4/${encodeURIComponent(slug)}?platform=${encodeURIComponent(platform)}`;
  sourceVideo.load();
}

function startCanvasLoop() {
  if (animationFrameId) cancelAnimationFrame(animationFrameId);

  function drawFrame() {
    if (!sourceVideo.paused && !sourceVideo.ended) {
      renderVerticalFrame();
    }
    animationFrameId = requestAnimationFrame(drawFrame);
  }
  drawFrame();
}

function renderVerticalFrame() {
  if (!ctx) return;
  const vw = sourceVideo.videoWidth || 1920;
  const vh = sourceVideo.videoHeight || 1080;
  const cw = canvas.width;   // 540
  const ch = canvas.height;  // 960

  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, cw, ch);

  const mode = layoutModeSelect.value;

  if (mode === 'full') {
    // Usa diretamente a caixa verde da Gameplay
    ctx.drawImage(
      sourceVideo,
      gameRect.x * vw, gameRect.y * vh, gameRect.w * vw, gameRect.h * vh,
      0, 0, cw, ch
    );
  } else {
    const camAreaH = Math.round(ch * 0.35);
    const gameAreaH = ch - camAreaH;

    // 1. Gameplay na base (caixa verde)
    ctx.drawImage(
      sourceVideo,
      gameRect.x * vw, gameRect.y * vh, gameRect.w * vw, gameRect.h * vh,
      0, camAreaH, cw, gameAreaH
    );

    // 2. Webcam no topo (caixa roxa)
    ctx.drawImage(
      sourceVideo,
      camRect.x * vw, camRect.y * vh, camRect.w * vw, camRect.h * vh,
      0, 0, cw, camAreaH
    );

    // Linha divisória roxa
    ctx.fillStyle = '#9146ff';
    ctx.fillRect(0, camAreaH - 2, cw, 4);
  }
}

if (btnExportVertical) {
  btnExportVertical.addEventListener('click', async () => {
    if (!sourceVideo.src) return;

    btnExportVertical.disabled = true;
    exportStatus.textContent = '🔴 Gravando vídeo vertical em tempo real... Aguarde o clipe terminar.';

    sourceVideo.pause();
    sourceVideo.loop = false;
    sourceVideo.currentTime = 0;

    const canvasStream = canvas.captureStream(30);

    let combinedStream = canvasStream;
    if (sourceVideo.captureStream) {
      const videoStream = sourceVideo.captureStream();
      const audioTracks = videoStream.getAudioTracks();
      if (audioTracks.length > 0) {
        combinedStream = new MediaStream([
          ...canvasStream.getVideoTracks(),
          ...audioTracks
        ]);
      }
    }

    const chunks = [];
    const recorder = new MediaRecorder(combinedStream, { mimeType: 'video/webm;codecs=vp9,opus' });

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${currentEditingSlug}-9x16.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();

      exportStatus.textContent = '✅ Vídeo 9:16 baixado com sucesso!';
      btnExportVertical.disabled = false;
      sourceVideo.loop = true;
      sourceVideo.play();
    };

    recorder.start();
    await sourceVideo.play();

    sourceVideo.onended = () => {
      if (recorder.state === 'recording') {
        recorder.stop();
      }
      sourceVideo.onended = null;
    };
  });
}

if (closeEditorBtn) {
  closeEditorBtn.addEventListener('click', () => {
    editorModal.classList.add('hidden');
    if (animationFrameId) cancelAnimationFrame(animationFrameId);
    sourceVideo.pause();
    sourceVideo.src = '';
  });
  const videoSeekBar = document.getElementById('video-seek-bar');
const videoTimeDisplay = document.getElementById('video-time-display');
let isSeeking = false;

function formatSeconds(sec) {
  if (!isFinite(sec) || sec < 0) return '00:00';
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

// Atualiza o relógio e a barra enquanto o vídeo toca
if (sourceVideo) {
  sourceVideo.addEventListener('timeupdate', () => {
    const current = sourceVideo.currentTime || 0;
    const duration = sourceVideo.duration || 0;

    if (videoTimeDisplay) {
      videoTimeDisplay.textContent = `${formatSeconds(current)} / ${formatSeconds(duration)}`;
    }
    if (videoSeekBar && !isSeeking && duration > 0) {
      videoSeekBar.value = (current / duration) * 100;
    }
  });

  sourceVideo.addEventListener('loadedmetadata', () => {
    if (videoTimeDisplay) {
      videoTimeDisplay.textContent = `00:00 / ${formatSeconds(sourceVideo.duration)}`;
    }
  });
}

// Permite arrastar a barra de tempo para ir a qualquer segundo do clipe
if (videoSeekBar) {
  videoSeekBar.addEventListener('input', () => {
    isSeeking = true;
    const duration = sourceVideo.duration || 0;
    if (duration > 0) {
      const targetTime = (parseFloat(videoSeekBar.value) / 100) * duration;
      sourceVideo.currentTime = targetTime;
      if (videoTimeDisplay) {
        videoTimeDisplay.textContent = `${formatSeconds(targetTime)} / ${formatSeconds(duration)}`;
      }
      renderVerticalFrame();
    }
  });

  videoSeekBar.addEventListener('change', () => {
    isSeeking = false;
  });
}

// Função centralizada para fechar o editor e parar o áudio/stream
function closeVerticalEditor() {
  if (!editorModal) return;
  editorModal.classList.add('hidden');
  if (animationFrameId) cancelAnimationFrame(animationFrameId);
  sourceVideo.pause();
  sourceVideo.removeAttribute('src');
  sourceVideo.load();
}

// Fecha ao clicar fora da caixa do modal (no fundo escuro)
if (editorModal) {
  editorModal.addEventListener('click', (e) => {
    if (e.target === editorModal) {
      closeVerticalEditor();
    }
  });
}

// Fecha ao pressionar a tecla ESC
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && editorModal && !editorModal.classList.contains('hidden')) {
    closeVerticalEditor();
  }
});
}

// ==========================================
// 8. DETECÇÃO AUTOMÁTICA DE ROSTO (MEDIAPIPE AI)
// ==========================================
const btnDetectFace = document.getElementById('btn-detect-face');
const aiFaceStatus = document.getElementById('ai-face-status');
let faceDetector = null;

// Canvas auxiliar em memória para evitar bloqueio de CORS/frame no <video>
const aiTempCanvas = document.createElement('canvas');
const aiTempCtx = aiTempCanvas.getContext('2d');

function initFaceDetector() {
  if (faceDetector) return true;
  if (typeof window.FaceDetection === 'undefined') {
    console.error('Script do MediaPipe FaceDetection não carregou no index.html');
    return false;
  }

  faceDetector = new window.FaceDetection({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_detection/${file}`
  });

  faceDetector.setOptions({
    model: 'full', // 'full' detecta rostos pequenos nos cantos da tela (webcams)
    minDetectionConfidence: 0.3
  });

  faceDetector.onResults((results) => {
    console.log('Resultado IA FaceDetection:', results);

    if (!results.detections || results.detections.length === 0) {
      if (aiFaceStatus) aiFaceStatus.textContent = '⚠️ Rosto não encontrado neste frame. Tente pausar onde o streamer aparece ou arraste manualmente.';
      return;
    }

    // Pega o rosto com maior pontuação
    const bestFace = results.detections.reduce((prev, curr) => {
      const prevScore = prev.score?.[0] ?? prev.V?.[0]?.ga ?? 0;
      const currScore = curr.score?.[0] ?? curr.V?.[0]?.ga ?? 0;
      return currScore > prevScore ? curr : prev;
    });

    const box = bestFace.boundingBox;

    // Expande a caixa do rosto para enquadrar a webcam inteira
    const camWidth = Math.min(0.45, Math.max(0.20, box.width * 3.4));
    const camHeight = Math.min(0.50, Math.max(0.22, box.height * 2.8));

    const x = Math.max(0, Math.min(1 - camWidth, box.xCenter - camWidth / 2));
    const y = Math.max(0, Math.min(1 - camHeight, box.yCenter - camHeight * 0.42));

    camRect = { x, y, w: camWidth, h: camHeight };
    updateCropBoxUI();
    renderVerticalFrame();

    if (aiFaceStatus) aiFaceStatus.textContent = '✅ Webcam enquadrada automaticamente!';
  });

  return true;
}

async function detectWebcamAutomatically() {
  if (!sourceVideo || sourceVideo.readyState < 2 || sourceVideo.videoWidth === 0) {
    if (aiFaceStatus) aiFaceStatus.textContent = '⏳ Aguardando vídeo carregar...';
    return;
  }

  const ready = initFaceDetector();
  if (!ready) {
    if (aiFaceStatus) aiFaceStatus.textContent = '❌ Biblioteca de IA não carregada (verifique o script no index.html).';
    return;
  }

  if (aiFaceStatus) aiFaceStatus.textContent = '🔍 Analisando frame com IA...';

  try {
    // Copia o frame atual do vídeo para o canvas auxiliar
    aiTempCanvas.width = sourceVideo.videoWidth;
    aiTempCanvas.height = sourceVideo.videoHeight;
    aiTempCtx.drawImage(sourceVideo, 0, 0, aiTempCanvas.width, aiTempCanvas.height);

    await faceDetector.send({ image: aiTempCanvas });
  } catch (err) {
    console.error('Erro detalhado na detecção facial:', err);
    if (aiFaceStatus) aiFaceStatus.textContent = `❌ Erro na IA: ${err.message}`;
  }
}

if (btnDetectFace) {
  btnDetectFace.addEventListener('click', detectWebcamAutomatically);
}

// ==========================================
// 9. AUTO-REFRESH INTELIGENTE (RADAR AO VIVO)
// ==========================================
const autoRefreshCheck = document.getElementById('auto-refresh-check');
const lastUpdatedTag = document.getElementById('last-updated-tag');
const REFRESH_INTERVAL_MS = 60000; // 60 segundos

function updateLastSyncLabel() {
  if (!lastUpdatedTag) return;
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  lastUpdatedTag.textContent = `(${hh}:${mm})`;
}

async function runSilentRefresh() {
  // 1. Não roda se o usuário desligou o switch
  if (autoRefreshCheck && !autoRefreshCheck.checked) return;

  // 2. Não interrompe se o editor vertical 9:16 estiver aberto
  if (editorModal && !editorModal.classList.contains('hidden')) return;

  // 3. Economiza API se a aba estiver minimizada/em segundo plano
  if (document.hidden) return;

  const currentStreamer = typeof streamerInput !== 'undefined' && streamerInput ? streamerInput.value.trim() : '';
  const userToken = localStorage.getItem('twitch_user_token');

  try {
    if (state.activeSearch?.username) {
      await searchSingleStreamer(state.activeSearch.username, true, state.activeSearch.platform);
    } else {
      await loadUnifiedFeed(true);
    }
    updateLastSyncLabel();
  } catch (err) {
    console.warn('Falha na atualização automática:', err);
  }
}

// Inicia o ciclo de 60 segundos
setInterval(runSilentRefresh, REFRESH_INTERVAL_MS);
updateLastSyncLabel();