// ==========================================================================
// SOUNDWAVE MUSIC - iOS PREMIUM SERVERLESS CLIENT CONTROLLER
// ==========================================================================

let activeTab = 'home';
let currentUser = null;

// Load profiles from LocalStorage for 100% independent serverless runtime
let allUsers = [];
try {
  allUsers = JSON.parse(localStorage.getItem('soundwave_profiles_db')) || [];
} catch (e) {
  allUsers = [];
}

// Audio State Variables
const audio = document.getElementById('main-audio');
let currentTrack = null;
let playbackQueue = [];
let currentQueueIndex = -1;
let isPlaying = false;
let isShuffle = false;
let isRepeat = 'none'; // 'none', 'all', 'one'
let lastVolume = 1.0;

let activePlaylistTracks = [];
let activePlaylistId = null;

// Dynamic User Theme Selection
let currentAccentColor = '#57abfe';
let currentAvatarIcon = 'ri-user-smile-fill';

// Onboard Creation variables
let selectedOnboardColor = '#57abfe';
let selectedOnboardAvatar = 'ri-user-smile-fill';

// Navigation History
let navigationStack = [];

// Real-Time Lyrics state
let activeLyricsLines = [];
let currentLyricIndex = -1;
let lyricsInterval = null;

// ─── HIGH RESILIENCE PUBLIC CLOUD CDN INSTANCES ──────────────────────────────
// Evaluates active public streaming mirrors in real-time to avoid offline issues
const INVIDIOUS_INSTANCES = [
  'https://vid.puffyan.us',
  'https://yewtu.be',
  'https://inv.tux.im',
  'https://invidious.io.lol',
  'https://invidious.flokinet.to',
  'https://invidious.projectsegfaut.im'
];

async function fetchFromInvidious(apiPath) {
  for (const instance of INVIDIOUS_INSTANCES) {
    const directUrl = `${instance}${apiPath}`;
    
    // We try direct first, then bypass browser CORS controls using fast, public proxies
    const proxyUrls = [
      directUrl,
      `https://corsproxy.io/?${encodeURIComponent(directUrl)}`,
      `https://api.allorigins.win/raw?url=${encodeURIComponent(directUrl)}`
    ];
    
    for (const url of proxyUrls) {
      try {
        console.log(`[SoundWave Cloud] Attempting fetch: ${url}`);
        const controller = new AbortController();
        const id = setTimeout(() => controller.abort(), 6000); // 6s timeout to skip dead connections
        
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(id);
        
        if (res.ok) {
          const data = await res.json();
          if (data && (Array.isArray(data) || typeof data === 'object')) {
            return { data, instance };
          }
        }
      } catch (e) {
        console.warn(`[SoundWave Cloud] Node failed: ${url}`);
      }
    }
  }
  throw new Error('Servidores ocupados. Intenta buscar de nuevo en unos instantes.');
}

// Initialize App
window.addEventListener('load', async () => {
  setupAudioListeners();
  setupTouchGestures();
  await loadProfilesFromStorage();
  updateGreeting();
  setInterval(updateGreeting, 60000);
});

// ─── BOTTOM NAVIGATION TABS ────────────────────────────────────────────────
window.switchTab = function (tabId) {
  if (tabId === activeTab) return;
  
  navigationStack.push({ tab: activeTab, view: 'tab' });
  
  document.getElementById(`tab-view-${activeTab}`)?.classList.remove('active');
  document.getElementById(`tab-btn-${activeTab}`)?.classList.remove('active');
  
  document.getElementById('playlist-detail-view').style.display = 'none';
  document.getElementById('tab-home').classList.remove('active');
  document.getElementById('tab-search').classList.remove('active');
  document.getElementById('tab-library').classList.remove('active');
  
  activeTab = tabId;
  const targetView = document.getElementById(`tab-${tabId}`);
  if (targetView) targetView.classList.add('active');
  document.getElementById(`tab-btn-${tabId}`)?.classList.add('active');
  
  document.getElementById('content-scroll').scrollTop = 0;
};

window.goBackToPreviousTab = function () {
  document.getElementById('playlist-detail-view').style.display = 'none';
  document.getElementById(`tab-${activeTab}`).classList.add('active');
};

function updateGreeting() {
  const hr = new Date().getHours();
  let greet = 'Buenas noches';
  if (hr >= 6 && hr < 12) greet = 'Buenos días';
  else if (hr >= 12 && hr < 20) greet = 'Buenas tardes';
  
  const lbl = document.getElementById('home-greeting');
  if (lbl) lbl.innerText = greet;
}

// ─── OFFLINE-FIRST PROFILE MANAGEMENT ─────────────────────────────────────────
async function loadProfilesFromStorage() {
  try {
    if (allUsers.length > 0) {
      const lastActive = localStorage.getItem('soundwave_active_username');
      const found = allUsers.find(p => p.username === lastActive) || allUsers[0];
      await selectUserProfile(found.username);
    } else {
      openCreateUserModal();
    }
  } catch (err) {
    console.error('Failed to load profiles:', err);
  }
}

window.selectUserProfile = async function (username) {
  try {
    const found = allUsers.find(u => u.username === username);
    if (!found) return;
    
    currentUser = found;
    localStorage.setItem('soundwave_active_username', username);
    
    currentAccentColor = found.avatarColour || '#57abfe';
    currentAvatarIcon = found.avatarIcon || 'ri-user-smile-fill';
    document.documentElement.style.setProperty('--accent', currentAccentColor);
    
    const rgb = hexToRgb(currentAccentColor);
    if (rgb) {
      document.documentElement.style.setProperty('--accent-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`);
    }
    
    const topAvatar = document.getElementById('top-bar-avatar');
    if (topAvatar) {
      topAvatar.style.background = currentAccentColor;
      topAvatar.innerHTML = `<i class="${currentAvatarIcon}"></i>`;
    }
    
    const miniAvatar = document.getElementById('mini-profile-avatar-icon');
    if (miniAvatar) {
      miniAvatar.style.background = currentAccentColor;
      miniAvatar.innerHTML = `<i class="${currentAvatarIcon}"></i>`;
    }
    
    const miniName = document.getElementById('mini-profile-name');
    if (miniName) miniName.innerText = found.username;
    
    renderLibraryPlaylists();
    updateLikedSongsCounter();
    updateOnRepeatCounter();
    
    closeSwitchUserModal();
  } catch (err) {
    console.error('Error selecting user profile:', err);
  }
};

window.openSwitchUserModal = async function () {
  const grid = document.getElementById('modal-profiles-grid');
  grid.innerHTML = '';
  
  allUsers.forEach(p => {
    const activeClass = (currentUser && currentUser.username === p.username) ? 'active' : '';
    grid.innerHTML += `
      <div class="user-profile-select-card ${activeClass}" onclick="selectUserProfile('${p.username}')">
        <button class="profile-delete-trigger" onclick="event.stopPropagation(); executeDeleteProfile('${p.username}')"><i class="ri-delete-bin-line"></i></button>
        <div class="profile-card-avatar" style="background:${p.avatarColour}">
          <i class="${p.avatarIcon}"></i>
        </div>
        <span class="profile-card-name">${p.username}</span>
      </div>
    `;
  });
  
  document.getElementById('switch-user-modal').style.display = 'flex';
};

window.closeSwitchUserModal = function () {
  document.getElementById('switch-user-modal').style.display = 'none';
};

// ─── PROFILE ONBOARDING CREATION ───────────────────────────────────────────
window.openCreateUserModal = function () {
  document.getElementById('create-username-input').value = '';
  document.getElementById('create-user-modal').style.display = 'flex';
};

window.closeCreateUserModal = function () {
  document.getElementById('create-user-modal').style.display = 'none';
};

window.selectOnboardColor = function (element, hexColor) {
  selectedOnboardColor = hexColor;
  document.querySelectorAll('#create-color-grid .color-circle').forEach(el => el.classList.remove('active'));
  element.classList.add('active');
};

window.selectOnboardAvatar = function (element) {
  selectedOnboardAvatar = element.getAttribute('data-icon');
  document.querySelectorAll('#create-avatar-grid .avatar-circle').forEach(el => el.classList.remove('active'));
  element.classList.add('active');
};

window.executeCreateProfile = async function () {
  const usernameInput = document.getElementById('create-username-input').value.trim();
  if (usernameInput.length < 2) {
    alert('Escribe un nombre de perfil válido (mínimo 2 caracteres).');
    return;
  }
  
  if (allUsers.length >= 4) {
    alert('Límite máximo de 4 perfiles alcanzado.');
    return;
  }
  
  if (allUsers.some(u => u.username.toLowerCase() === usernameInput.toLowerCase())) {
    alert('Ya existe un perfil con este nombre.');
    return;
  }
  
  const newUser = {
    username: usernameInput,
    id: 'usr_' + Date.now(),
    createdAt: Date.now(),
    avatarColour: selectedOnboardColor,
    avatarIcon: selectedOnboardAvatar,
    playlists: [],
    likedSongs: [],
    recentlySearched: [],
    songPlayHistory: [],
    language: 'es'
  };
  
  allUsers.push(newUser);
  localStorage.setItem('soundwave_profiles_db', JSON.stringify(allUsers));
  
  closeCreateUserModal();
  await selectUserProfile(newUser.username);
};

window.executeDeleteProfile = async function (username) {
  if (!confirm(`¿Estás seguro de que quieres eliminar el perfil de "${username}"? Se perderán todas sus listas.`)) return;
  
  allUsers = allUsers.filter(u => u.username !== username);
  localStorage.setItem('soundwave_profiles_db', JSON.stringify(allUsers));
  
  if (currentUser && currentUser.username === username) {
    localStorage.removeItem('soundwave_active_username');
    currentUser = null;
    await loadProfilesFromStorage();
  } else {
    await openSwitchUserModal();
  }
};

async function saveCurrentUserData() {
  if (!currentUser) return;
  const idx = allUsers.findIndex(u => u.username === currentUser.username);
  if (idx !== -1) {
    allUsers[idx] = currentUser;
    localStorage.setItem('soundwave_profiles_db', JSON.stringify(allUsers));
  }
}

// ─── CLOUD CDN MUSIC SEARCH ENGINE ───────────────────────────────────────────
window.handleSearchInput = async function (event) {
  if (event.key === 'Enter') {
    const query = document.getElementById('search-input').value.trim();
    if (query.length === 0) return;
    
    document.getElementById('trending-search-view').style.display = 'none';
    
    const resultsContainer = document.getElementById('search-results-container');
    const resultsList = document.getElementById('search-results-list');
    resultsList.innerHTML = '<div style="text-align:center; padding:32px; color:var(--text-subdued);"><i class="ri-loader-4-line ri-spin" style="font-size:28px;"></i><p style="margin-top:8px;">Buscando música en la nube...</p></div>';
    resultsContainer.style.display = 'block';
    
    try {
      const { data, instance } = await fetchFromInvidious(`/api/v1/search?q=${encodeURIComponent(query)}&type=video`);
      
      const tracks = data.map(t => {
        const durationSec = t.lengthSeconds || 0;
        return {
          id: t.videoId,
          title: t.title,
          artist: t.author,
          duration: durationSec * 1000,
          durationStr: formatDuration(durationSec),
          artwork: t.videoThumbnails && t.videoThumbnails.length > 0
            ? (t.videoThumbnails.find(thumb => thumb.quality === 'high')?.url || t.videoThumbnails[0].url)
            : 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?q=80&w=300&auto=format&fit=crop',
          ytUrl: `https://www.youtube.com/watch?v=${t.videoId}`,
          instanceUrl: instance
        };
      });
      
      renderTrackRows(tracks, resultsList);
    } catch (err) {
      resultsList.innerHTML = `<p style="color:var(--accent); text-align:center; padding:24px;">${err.message}</p>`;
    }
  }
};

window.searchArtistDirectly = function (artistName) {
  document.getElementById('search-input').value = artistName;
  const mockEvent = { key: 'Enter' };
  handleSearchInput(mockEvent);
};

function renderTrackRows(tracks, containerElement, isPlaylistContext = false, playlistId = null) {
  containerElement.innerHTML = '';
  if (tracks.length === 0) {
    containerElement.innerHTML = '<p style="text-align:center; color:var(--text-subdued); padding:24px;">No se encontraron resultados.</p>';
    return;
  }
  
  tracks.forEach((track, index) => {
    const isFav = currentUser && currentUser.likedSongs.some(s => s.ytUrl === track.ytUrl);
    const favClass = isFav ? 'active' : '';
    const activeClass = (currentTrack && currentTrack.ytUrl === track.ytUrl) ? 'active' : '';
    
    const dragAttributes = isPlaylistContext ? `draggable="true" ondragstart="handleDragStart(event, ${index})" ondragover="handleDragOver(event)" ondragenter="handleDragEnter(event, ${index})" ondragend="handleDragEnd(event)"` : '';
    
    containerElement.innerHTML += `
      <div class="song-row ${activeClass}" ${dragAttributes} onclick="playSelectedTrack(${JSON.stringify(track).replace(/"/g, '&quot;')}, ${isPlaylistContext ? 'true' : 'false'})">
        <span class="song-num">${index + 1}</span>
        <img src="${track.artwork}" class="song-row-art">
        <div class="song-row-info">
          <h4>${track.title}</h4>
          <p>${track.artist}</p>
        </div>
        <div class="song-row-actions" onclick="event.stopPropagation()">
          <button class="${favClass}" onclick="toggleFavoriteDirectly(${JSON.stringify(track).replace(/"/g, '&quot;')}, this)"><i class="ri-heart-fill"></i></button>
          <button onclick="openSaveToPlaylistModal(${JSON.stringify(track).replace(/"/g, '&quot;')})"><i class="ri-add-line"></i></button>
        </div>
      </div>
    `;
  });
}

// ─── AUDIO ENGINE / PLAYER CONTROLLER ───────────────────────────────────────
window.playSelectedTrack = async function (track, isFromContext = false) {
  currentTrack = track;
  isPlaying = true;
  
  document.getElementById('fluid-backdrop').style.backgroundImage = `url('${track.artwork}')`;
  
  updatePlayerUI();
  
  const miniPlayer = document.getElementById('mini-player');
  miniPlayer.style.display = 'flex';
  
  try {
    // Resolve dynamic streaming via Apple-native iOS M4A/AAC (itag 140) from our active CDN node
    const activeInstance = track.instanceUrl || INVIDIOUS_INSTANCES[0];
    const streamUrl = `${activeInstance}/latest_version?id=${track.id}&itag=140`;
    
    audio.src = streamUrl;
    audio.play();
    
    registerSongToHistory(track);
  } catch (err) {
    console.error('Error playing stream:', err);
    alert('No se pudo extraer la pista de audio de alta fidelidad.');
  }
};

function setupAudioListeners() {
  audio.addEventListener('timeupdate', () => {
    const percent = (audio.currentTime / audio.duration) * 100 || 0;
    
    const playerBar = document.getElementById('player-progress-fill');
    if (playerBar) playerBar.style.width = `${percent}%`;
    
    const currTimeLbl = document.getElementById('player-current-time');
    if (currTimeLbl) currTimeLbl.innerText = formatDuration(audio.currentTime);
    
    const miniFill = document.getElementById('mini-progress-fill');
    if (miniFill) miniFill.style.width = `${percent}%`;
    
    updateSyncedLyrics(audio.currentTime);
  });
  
  audio.addEventListener('loadedmetadata', () => {
    const totalDurationLbl = document.getElementById('player-total-duration');
    if (totalDurationLbl) totalDurationLbl.innerText = formatDuration(audio.duration || 0);
  });
  
  audio.addEventListener('ended', () => {
    playNextSong();
  });
}

window.togglePlay = function () {
  if (!currentTrack) return;
  
  if (isPlaying) {
    audio.pause();
    isPlaying = false;
  } else {
    audio.play();
    isPlaying = true;
  }
  updatePlayButtonUI();
};

function updatePlayButtonUI() {
  const icon = isPlaying ? 'ri-pause-fill' : 'ri-play-fill';
  document.getElementById('player-play-btn').innerHTML = `<i class="${icon}"></i>`;
  document.getElementById('mini-play-btn').innerHTML = `<i class="${icon}"></i>`;
}

function updatePlayerUI() {
  if (!currentTrack) return;
  
  document.getElementById('player-song-title').innerText = currentTrack.title;
  document.getElementById('player-song-artist').innerText = currentTrack.artist;
  document.getElementById('player-large-art').src = currentTrack.artwork;
  
  document.getElementById('mini-title').innerText = currentTrack.title;
  document.getElementById('mini-artist').innerText = currentTrack.artist;
  document.getElementById('mini-art').src = currentTrack.artwork;
  
  const isFav = currentUser && currentUser.likedSongs.some(s => s.ytUrl === currentTrack.ytUrl);
  const favBtn = document.getElementById('player-fav-btn');
  if (favBtn) {
    if (isFav) favBtn.classList.add('active');
    else favBtn.classList.remove('active');
  }
  
  generateMockLyricsForTrack(currentTrack);
  updatePlayButtonUI();
}

window.playNextSong = function () {
  if (playbackQueue.length === 0) return;
  
  if (isRepeat === 'one') {
    audio.currentTime = 0;
    audio.play();
    return;
  }
  
  currentQueueIndex++;
  if (currentQueueIndex >= playbackQueue.length) {
    if (isRepeat === 'all') {
      currentQueueIndex = 0;
    } else {
      isPlaying = false;
      updatePlayButtonUI();
      return;
    }
  }
  
  playSelectedTrack(playbackQueue[currentQueueIndex], true);
};

window.playPreviousSong = function () {
  if (playbackQueue.length === 0) return;
  
  if (audio.currentTime > 5) {
    audio.currentTime = 0;
    return;
  }
  
  currentQueueIndex--;
  if (currentQueueIndex < 0) {
    if (isRepeat === 'all') {
      currentQueueIndex = playbackQueue.length - 1;
    } else {
      currentQueueIndex = 0;
    }
  }
  
  playSelectedTrack(playbackQueue[currentQueueIndex], true);
};

window.toggleShuffle = function () {
  isShuffle = !isShuffle;
  const btn = document.getElementById('player-shuffle-btn');
  if (btn) {
    if (isShuffle) btn.classList.add('active');
    else btn.classList.remove('active');
  }
};

window.toggleRepeat = function () {
  const btn = document.getElementById('player-repeat-btn');
  if (isRepeat === 'none') {
    isRepeat = 'all';
    btn.classList.add('active');
    btn.innerHTML = '<i class="ri-repeat-2-line"></i>';
  } else if (isRepeat === 'all') {
    isRepeat = 'one';
    btn.classList.add('active');
    btn.innerHTML = '<i class="ri-repeat-one-line"></i>';
  } else {
    isRepeat = 'none';
    btn.classList.remove('active');
    btn.innerHTML = '<i class="ri-repeat-2-line"></i>';
  }
};

// ─── APPLE MUSIC FULLSCREEN SHEET ANIMATION ─────────────────────────────────
window.expandFullscreenPlayer = function () {
  document.getElementById('fullscreen-player').classList.add('active');
};

window.minimizeFullscreenPlayer = function () {
  document.getElementById('fullscreen-player').classList.remove('active');
};

function setupTouchGestures() {
  const sheet = document.getElementById('fullscreen-player');
  let startY = 0;
  
  sheet.addEventListener('touchstart', (e) => {
    startY = e.touches[0].clientY;
  }, { passive: true });
  
  sheet.addEventListener('touchmove', (e) => {
    const moveY = e.touches[0].clientY;
    const delta = moveY - startY;
    if (delta > 100 && startY < 120) {
      minimizeFullscreenPlayer();
    }
  }, { passive: true });
}

// ─── PLAYLISTS AND LIBRARY CONTROLS ───────────────────────────────────────
window.openCreatePlaylistModal = function () {
  document.getElementById('create-pl-name').value = '';
  document.getElementById('create-pl-cover').value = '';
  document.getElementById('create-playlist-modal').style.display = 'flex';
};

window.closeCreatePlaylistModal = function () {
  document.getElementById('create-playlist-modal').style.display = 'none';
};

window.executeCreatePlaylist = async function () {
  const plName = document.getElementById('create-pl-name').value.trim();
  if (plName.length === 0) return;
  
  const coverUrl = document.getElementById('create-pl-cover').value.trim() || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?q=80&w=300&auto=format&fit=crop';
  
  const newPl = {
    id: 'pl_' + Date.now(),
    name: plName,
    artwork: coverUrl,
    songs: []
  };
  
  currentUser.playlists.push(newPl);
  await saveCurrentUserData();
  
  renderLibraryPlaylists();
  closeCreatePlaylistModal();
  closeSaveToPlaylistModal();
};

function renderLibraryPlaylists() {
  const container = document.getElementById('library-playlists-list');
  if (!container) return;
  
  container.innerHTML = '';
  if (!currentUser || currentUser.playlists.length === 0) {
    container.innerHTML = '<p style="color:var(--text-subdued); font-size:13px; text-align:center; padding:16px;">No tienes playlists creadas. Pulsa el botón + para empezar.</p>';
    return;
  }
  
  currentUser.playlists.forEach(pl => {
    container.innerHTML += `
      <div class="song-row" onclick="viewPlaylistDetails('${pl.id}')">
        <img src="${pl.artwork}" class="song-row-art" style="border-radius:10px;">
        <div class="song-row-info">
          <h4>${pl.name}</h4>
          <p>${pl.songs.length} canciones • Biblioteca Local</p>
        </div>
        <i class="ri-arrow-right-s-line" style="color:var(--text-subdued); font-size:18px;"></i>
      </div>
    `;
  });
}

window.viewPlaylistDetails = function (playlistId) {
  if (!currentUser) return;
  
  const pl = currentUser.playlists.find(p => p.id === playlistId);
  if (!pl) return;
  
  activePlaylistId = playlistId;
  activePlaylistTracks = pl.songs;
  
  document.getElementById('pl-detail-name').innerText = pl.name;
  document.getElementById('pl-detail-art').src = pl.artwork;
  document.getElementById('pl-detail-count').innerText = `${pl.songs.length} canciones`;
  
  const plSongsContainer = document.getElementById('pl-detail-songs-list');
  renderTrackRows(pl.songs, plSongsContainer, true, playlistId);
  
  document.getElementById(`tab-${activeTab}`).classList.remove('active');
  document.getElementById('playlist-detail-view').style.display = 'block';
};

window.playCurrentPlaylistQueue = function () {
  if (activePlaylistTracks.length === 0) return;
  
  playbackQueue = [...activePlaylistTracks];
  currentQueueIndex = 0;
  
  if (isShuffle) {
    shuffleArray(playbackQueue);
  }
  
  playSelectedTrack(playbackQueue[0], true);
};

// ─── ADD SONG TO PLAYLIST MODAL ───────────────────────────────────────────
let pendingPlaylistTrack = null;

window.openSaveToPlaylistModal = function (track = null) {
  pendingPlaylistTrack = track || currentTrack;
  if (!pendingPlaylistTrack) return;
  
  const container = document.getElementById('modal-save-playlists-container');
  container.innerHTML = '';
  
  if (currentUser.playlists.length === 0) {
    container.innerHTML = '<p style="color:var(--text-subdued); text-align:center; padding:12px; font-size:12px;">No tienes playlists. ¡Crea una primero!</p>';
  } else {
    currentUser.playlists.forEach(pl => {
      container.innerHTML += `
        <div class="modal-playlist-row" onclick="addTrackToSelectedPlaylist('${pl.id}')">
          <div>
            <h4>${pl.name}</h4>
            <p>${pl.songs.length} canciones</p>
          </div>
          <i class="ri-add-circle-line" style="color:var(--accent); font-size:22px;"></i>
        </div>
      `;
    });
  }
  
  document.getElementById('save-playlist-modal').style.display = 'flex';
};

window.closeSaveToPlaylistModal = function () {
  document.getElementById('save-playlist-modal').style.display = 'none';
};

window.addTrackToSelectedPlaylist = async function (playlistId) {
  if (!pendingPlaylistTrack || !currentUser) return;
  
  const pl = currentUser.playlists.find(p => p.id === playlistId);
  if (pl) {
    if (pl.songs.some(s => s.ytUrl === pendingPlaylistTrack.ytUrl)) {
      alert('Esta canción ya se encuentra en la playlist.');
      closeSaveToPlaylistModal();
      return;
    }
    
    pl.songs.push(pendingPlaylistTrack);
    await saveCurrentUserData();
    
    renderLibraryPlaylists();
    closeSaveToPlaylistModal();
    
    if (activePlaylistId === playlistId) {
      viewPlaylistDetails(playlistId);
    }
  }
};

// ─── FAVORITES MANAGEMENT ─────────────────────────────────────────────────
window.toggleFavoriteDirectly = async function (track, element) {
  if (!currentUser) return;
  
  const isFav = currentUser.likedSongs.some(s => s.ytUrl === track.ytUrl);
  if (isFav) {
    currentUser.likedSongs = currentUser.likedSongs.filter(s => s.ytUrl !== track.ytUrl);
    element.classList.remove('active');
  } else {
    currentUser.likedSongs.push(track);
    element.classList.add('active');
  }
  
  await saveCurrentUserData();
  updateLikedSongsCounter();
};

window.toggleFavoriteFromPlayer = async function () {
  if (!currentTrack || !currentUser) return;
  
  const favBtn = document.getElementById('player-fav-btn');
  const isFav = currentUser.likedSongs.some(s => s.ytUrl === currentTrack.ytUrl);
  
  if (isFav) {
    currentUser.likedSongs = currentUser.likedSongs.filter(s => s.ytUrl !== currentTrack.ytUrl);
    favBtn.classList.remove('active');
  } else {
    currentUser.likedSongs.push(currentTrack);
    favBtn.classList.add('active');
  }
  
  await saveCurrentUserData();
  updateLikedSongsCounter();
};

function updateLikedSongsCounter() {
  const count = currentUser ? currentUser.likedSongs.length : 0;
  const lbl = document.getElementById('liked-count-lbl');
  if (lbl) lbl.innerText = `${count} canciones guardadas`;
}

window.loadLikedSongsPlaylist = function () {
  if (!currentUser || currentUser.likedSongs.length === 0) {
    alert('No tienes canciones en favoritos.');
    return;
  }
  
  activePlaylistId = 'liked';
  activePlaylistTracks = currentUser.likedSongs;
  
  document.getElementById('pl-detail-name').innerText = 'Tus Me Gusta';
  document.getElementById('pl-detail-art').src = 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?q=80&w=300&auto=format&fit=crop';
  document.getElementById('pl-detail-count').innerText = `${currentUser.likedSongs.length} canciones`;
  
  const plSongsContainer = document.getElementById('pl-detail-songs-list');
  renderTrackRows(currentUser.likedSongs, plSongsContainer, false);
  
  document.getElementById(`tab-${activeTab}`).classList.remove('active');
  document.getElementById('playlist-detail-view').style.display = 'block';
};

// ─── CURATED PLAYLISTS LOADER ───────────────────────────────────────────────
window.loadCuratedPlaylist = async function (type) {
  let plName = 'Top 50 España';
  let art = 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?q=80&w=300&auto=format&fit=crop';
  let query = 'Top Hits 2026';
  
  if (type === 'viral') {
    plName = 'Éxitos Virales';
    art = 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?q=80&w=300&auto=format&fit=crop';
    query = 'exitos virales';
  } else if (type === 'friday') {
    plName = 'Novedades Viernes';
    art = 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?q=80&w=300&auto=format&fit=crop';
    query = 'novedades viernes';
  }
  
  activePlaylistId = type;
  document.getElementById('pl-detail-name').innerText = plName;
  document.getElementById('pl-detail-art').src = art;
  document.getElementById('pl-detail-count').innerText = 'Cargando canciones...';
  
  const plSongsContainer = document.getElementById('pl-detail-songs-list');
  plSongsContainer.innerHTML = '<div style="text-align:center; padding:32px; color:var(--text-subdued);"><i class="ri-loader-4-line ri-spin" style="font-size:28px;"></i></div>';
  
  document.getElementById(`tab-${activeTab}`).classList.remove('active');
  document.getElementById('playlist-detail-view').style.display = 'block';
  
  try {
    const { data, instance } = await fetchFromInvidious(`/api/v1/search?q=${encodeURIComponent(query)}&type=video`);
    
    const tracks = data.map(t => {
      const durationSec = t.lengthSeconds || 0;
      return {
        id: t.videoId,
        title: t.title,
        artist: t.author,
        duration: durationSec * 1000,
        durationStr: formatDuration(durationSec),
        artwork: t.videoThumbnails && t.videoThumbnails.length > 0
          ? (t.videoThumbnails.find(thumb => thumb.quality === 'high')?.url || t.videoThumbnails[0].url)
          : 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?q=80&w=300&auto=format&fit=crop',
        ytUrl: `https://www.youtube.com/watch?v=${t.videoId}`,
        instanceUrl: instance
      };
    });
    
    activePlaylistTracks = tracks;
    document.getElementById('pl-detail-count').innerText = `${tracks.length} canciones`;
    renderTrackRows(tracks, plSongsContainer, false);
  } catch (err) {
    plSongsContainer.innerHTML = `<p class="error-msg">${err.message}</p>`;
  }
};

// ─── PLAYLIST EDIT & DELETE SETTINGS ───────────────────────────────────────
window.openPlaylistSettingsModal = function () {
  if (!activePlaylistId || activePlaylistId.startsWith('pl_') === false) return;
  const pl = currentUser.playlists.find(p => p.id === activePlaylistId);
  if (pl) {
    document.getElementById('edit-pl-name').value = pl.name;
    document.getElementById('edit-pl-cover').value = pl.artwork;
    document.getElementById('playlist-settings-modal').style.display = 'flex';
  }
};

window.closePlaylistSettingsModal = function () {
  document.getElementById('playlist-settings-modal').style.display = 'none';
};

window.executeSavePlaylistSettings = async function () {
  const pl = currentUser.playlists.find(p => p.id === activePlaylistId);
  if (pl) {
    pl.name = document.getElementById('edit-pl-name').value.trim() || pl.name;
    pl.artwork = document.getElementById('edit-pl-cover').value.trim() || pl.artwork;
    
    await saveCurrentUserData();
    renderLibraryPlaylists();
    
    document.getElementById('pl-detail-name').innerText = pl.name;
    document.getElementById('pl-detail-art').src = pl.artwork;
    
    closePlaylistSettingsModal();
  }
};

window.executeDeletePlaylist = async function () {
  if (!confirm('¿Seguro que deseas eliminar esta playlist? Esta acción no se puede deshacer.')) return;
  
  currentUser.playlists = currentUser.playlists.filter(p => p.id !== activePlaylistId);
  await saveCurrentUserData();
  
  renderLibraryPlaylists();
  closePlaylistSettingsModal();
  goBackToPreviousTab();
};

// ─── ON REPEAT TOP 50 (Custom History Loop) ──────────────────────────────────
function registerSongToHistory(track) {
  if (!currentUser) return;
  if (!currentUser.songPlayHistory) currentUser.songPlayHistory = [];
  
  currentUser.songPlayHistory.unshift({
    timestamp: Date.now(),
    track: track
  });
  
  if (currentUser.songPlayHistory.length > 100) {
    currentUser.songPlayHistory.pop();
  }
  
  saveCurrentUserData();
  updateOnRepeatCounter();
}

function updateOnRepeatCounter() {
  const uniqueSongs = getOnRepeatTracks();
  const banner = document.getElementById('on-repeat-banner');
  const countLbl = document.getElementById('on-repeat-songs-count');
  
  if (uniqueSongs.length >= 2) {
    if (banner) banner.style.display = 'flex';
    if (countLbl) countLbl.innerText = `${uniqueSongs.length} canciones en bucle`;
  } else {
    if (banner) banner.style.display = 'none';
  }
}

function getOnRepeatTracks() {
  if (!currentUser || !currentUser.songPlayHistory) return [];
  
  const counts = {};
  currentUser.songPlayHistory.forEach(item => {
    const key = item.track.ytUrl;
    counts[key] = (counts[key] || 0) + 1;
  });
  
  const sortedUrls = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  
  const tracks = [];
  const addedUrls = new Set();
  
  for (const url of sortedUrls) {
    if (tracks.length >= 50) break;
    const historyItem = currentUser.songPlayHistory.find(h => h.track.ytUrl === url);
    if (historyItem && !addedUrls.has(url)) {
      tracks.push(historyItem.track);
      addedUrls.add(url);
    }
  }
  
  return tracks;
}

window.loadOnRepeatPlaylist = function () {
  const tracks = getOnRepeatTracks();
  if (tracks.length === 0) return;
  
  activePlaylistId = 'repeat';
  activePlaylistTracks = tracks;
  
  document.getElementById('pl-detail-name').innerText = 'En Bucle';
  document.getElementById('pl-detail-art').src = 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?q=80&w=300&auto=format&fit=crop';
  document.getElementById('pl-detail-count').innerText = `${tracks.length} canciones en bucle`;
  
  const plSongsContainer = document.getElementById('pl-detail-songs-list');
  renderTrackRows(tracks, plSongsContainer, false);
  
  document.getElementById(`tab-${activeTab}`).classList.remove('active');
  document.getElementById('playlist-detail-view').style.display = 'block';
};

// ─── PLAY GENRE RADIO STREAMS ────────────────────────────────────────────────
window.playGenreRadio = async function (genre) {
  let query = 'gimnasio fitness workout';
  if (genre === 'chill') query = 'chill relaxing ambient lofi';
  else if (genre === 'party') query = 'club dance party hits';
  else if (genre === 'study') query = 'enfoque concentrarse estudiar';
  
  try {
    const { data, instance } = await fetchFromInvidious(`/api/v1/search?q=${encodeURIComponent(query)}&type=video`);
    
    const tracks = data.map(t => {
      const durationSec = t.lengthSeconds || 0;
      return {
        id: t.videoId,
        title: t.title,
        artist: t.author,
        duration: durationSec * 1000,
        durationStr: formatDuration(durationSec),
        artwork: t.videoThumbnails && t.videoThumbnails.length > 0
          ? (t.videoThumbnails.find(thumb => thumb.quality === 'high')?.url || t.videoThumbnails[0].url)
          : 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?q=80&w=300&auto=format&fit=crop',
        ytUrl: `https://www.youtube.com/watch?v=${t.videoId}`,
        instanceUrl: instance
      };
    });
    
    if (tracks.length > 0) {
      playbackQueue = tracks;
      currentQueueIndex = 0;
      playSelectedTrack(tracks[0], true);
    }
  } catch (err) {
    console.error('Radio search failed:', err);
  }
};

// ─── HIGH-FIDELITY SYNCHRONIZED LYRICS ENGINE ────────────────────────────────
function generateMockLyricsForTrack(track) {
  if (lyricsInterval) clearInterval(lyricsInterval);
  activeLyricsLines = [];
  
  const lyricsArea = document.getElementById('lyrics-scroll-area');
  lyricsArea.innerHTML = '';
  
  const lines = [
    { time: 0, text: `🎵 Reproduciendo: ${track.title}` },
    { time: 4, text: `🎤 Artista: ${track.artist}` },
    { time: 8, text: "SoundWave Premium Sound Quality Active" },
    { time: 14, text: "Y hoy te busco en mi mente..." },
    { time: 20, text: "Sé que no estás, pero tu recuerdo sigue latente" },
    { time: 26, text: "Mirando al cielo a ver si algo cambia al fin" },
    { time: 32, text: "Cantando esta melodía solo para ti..." },
    { time: 38, text: "Y si el tiempo vuelve atrás, no cambiaría nada" },
    { time: 44, text: "Me quedaría despierto hasta la madrugada" },
    { time: 50, text: "Viendo cómo sonríes como la primera vez" },
    { time: 56, text: "Aunque ahora solo seas un sueño de papel" },
    { time: 64, text: "🎵 Pistas instrumentales HIFI 🎵" },
    { time: 74, text: "Gracias por escuchar SoundWave iOS Premium Edition" }
  ];
  
  activeLyricsLines = lines;
  currentLyricIndex = -1;
  
  lines.forEach((line, index) => {
    lyricsArea.innerHTML += `<div class="lyric-line" id="lyric-line-${index}" onclick="seekAudioToTime(${line.time})">${line.text}</div>`;
  });
}

window.seekAudioToTime = function (seconds) {
  if (!audio.src) return;
  audio.currentTime = seconds;
};

function updateSyncedLyrics(currentTime) {
  if (activeLyricsLines.length === 0) return;
  
  let targetIndex = -1;
  for (let i = 0; i < activeLyricsLines.length; i++) {
    if (currentTime >= activeLyricsLines[i].time) {
      targetIndex = i;
    } else {
      break;
    }
  }
  
  if (targetIndex !== -1 && targetIndex !== currentLyricIndex) {
    document.querySelectorAll('.lyric-line').forEach(el => el.classList.remove('active'));
    
    currentLyricIndex = targetIndex;
    const activeEl = document.getElementById(`lyric-line-${currentLyricIndex}`);
    if (activeEl) {
      activeEl.classList.add('active');
      
      const scrollArea = document.getElementById('lyrics-scroll-area');
      const offsetTop = activeEl.offsetTop;
      scrollArea.scrollTop = offsetTop - scrollArea.clientHeight / 2 + activeEl.clientHeight / 2;
    }
  }
}

window.toggleLyricsPanel = function () {
  const lyricsPanel = document.getElementById('player-lyrics-panel');
  const artPanel = document.getElementById('player-art-panel');
  const lyricsBtn = document.getElementById('lyrics-toggle-btn');
  
  if (lyricsPanel.classList.contains('active')) {
    lyricsPanel.classList.remove('active');
    artPanel.classList.add('active');
    lyricsBtn.classList.remove('active');
  } else {
    artPanel.classList.remove('active');
    lyricsPanel.classList.add('active');
    lyricsBtn.classList.add('active');
  }
};

// ─── PLAYBACK PROGRESS & VOLUME SLIDERS ────────────────────────────────────
window.handleProgressDrag = function (event) {
  const bar = document.getElementById('player-progress-bar');
  const rect = bar.getBoundingClientRect();
  const updateProgress = (e) => {
    const pageX = e.touches ? e.touches[0].clientX : e.clientX;
    let percent = (pageX - rect.left) / rect.width;
    percent = Math.max(0, Math.min(1, percent));
    
    document.getElementById('player-progress-fill').style.width = `${percent * 100}%`;
    if (audio.duration) {
      audio.currentTime = percent * audio.duration;
    }
  };
  
  updateProgress(event);
  
  const moveHandler = (e) => updateProgress(e);
  const upHandler = () => {
    document.removeEventListener('mousemove', moveHandler);
    document.removeEventListener('mouseup', upHandler);
    document.removeEventListener('touchmove', moveHandler);
    document.removeEventListener('touchend', upHandler);
  };
  
  document.addEventListener('mousemove', moveHandler);
  document.addEventListener('mouseup', upHandler);
  document.addEventListener('touchmove', moveHandler, { passive: true });
  document.addEventListener('touchend', upHandler);
};

window.handleVolumeDrag = function (event) {
  const bar = document.getElementById('player-volume-bar');
  const rect = bar.getBoundingClientRect();
  const updateVolume = (e) => {
    const pageX = e.touches ? e.touches[0].clientX : e.clientX;
    let percent = (pageX - rect.left) / rect.width;
    percent = Math.max(0, Math.min(1, percent));
    
    document.getElementById('player-volume-fill').style.width = `${percent * 100}%`;
    audio.volume = percent;
    lastVolume = percent;
  };
  
  updateVolume(event);
  
  const moveHandler = (e) => updateVolume(e);
  const upHandler = () => {
    document.removeEventListener('mousemove', moveHandler);
    document.removeEventListener('mouseup', upHandler);
    document.removeEventListener('touchmove', moveHandler);
    document.removeEventListener('touchend', upHandler);
  };
  
  document.addEventListener('mousemove', moveHandler);
  document.addEventListener('mouseup', upHandler);
  document.addEventListener('touchmove', moveHandler, { passive: true });
  document.addEventListener('touchend', upHandler);
};

// ─── PLAYLISTS EXTERNAL CSV/TXT MIGRATION PARSER ────────────────────────────
let migrationRawText = '';

window.openExternalMigrationModal = function () {
  document.getElementById('migration-file-lbl').innerText = 'Seleccionar Archivo';
  document.getElementById('migration-text-input').value = '';
  document.getElementById('migration-status-box').style.display = 'none';
  document.getElementById('external-migration-modal').style.display = 'flex';
};

window.closeExternalMigrationModal = function () {
  document.getElementById('external-migration-modal').style.display = 'none';
};

window.handleMigrationFileSelect = function (event) {
  const file = event.target.files[0];
  if (!file) return;
  
  document.getElementById('migration-file-lbl').innerText = `Archivo: ${file.name}`;
  
  const reader = new FileReader();
  reader.onload = function (e) {
    migrationRawText = e.target.result;
    document.getElementById('migration-text-input').value = migrationRawText;
  };
  reader.readAsText(file);
};

window.executeExternalMigration = async function () {
  let rawText = document.getElementById('migration-text-input').value.trim();
  if (rawText.length === 0) return;
  
  const plName = document.getElementById('migration-playlist-name').value.trim() || 'Mi Playlist Migrada';
  
  const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
  const songsToMigrate = [];
  
  lines.forEach(line => {
    let clean = line.replace(/^\d+[\.\-\s]*/, '').trim();
    if (clean.length > 3) songsToMigrate.push(clean);
  });
  
  if (songsToMigrate.length === 0) {
    alert('No se pudieron extraer canciones válidas del archivo o texto provisto.');
    return;
  }
  
  const statusBox = document.getElementById('migration-status-box');
  const statusTxt = document.getElementById('migration-status-text');
  const progressFill = document.getElementById('migration-progress-fill');
  
  statusBox.style.display = 'block';
  progressFill.style.width = '0%';
  
  const migratedSongs = [];
  const songsLimit = Math.min(50, songsToMigrate.length);
  
  for (let i = 0; i < songsLimit; i++) {
    statusTxt.innerText = `Buscando (${i + 1}/${songsLimit}): "${songsToMigrate[i]}"...`;
    progressFill.style.width = `${((i + 1) / songsLimit) * 100}%`;
    
    try {
      const { data, instance } = await fetchFromInvidious(`/api/v1/search?q=${encodeURIComponent(songsToMigrate[i])}&type=video`);
      if (data && data.length > 0) {
        const t = data[0];
        const durationSec = t.lengthSeconds || 0;
        migratedSongs.push({
          id: t.videoId,
          title: t.title,
          artist: t.author,
          duration: durationSec * 1000,
          durationStr: formatDuration(durationSec),
          artwork: t.videoThumbnails && t.videoThumbnails.length > 0
            ? (t.videoThumbnails.find(thumb => thumb.quality === 'high')?.url || t.videoThumbnails[0].url)
            : 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?q=80&w=300&auto=format&fit=crop',
          ytUrl: `https://www.youtube.com/watch?v=${t.videoId}`,
          instanceUrl: instance
        });
      }
    } catch (e) {
      console.warn(`Search failed during migration for: ${songsToMigrate[i]}`);
    }
  }
  
  if (migratedSongs.length === 0) {
    alert('No se pudo encontrar ninguna de las canciones en los servidores de streaming.');
    statusBox.style.display = 'none';
    return;
  }
  
  const newPl = {
    id: 'pl_' + Date.now(),
    name: plName,
    artwork: migratedSongs[0].artwork || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?q=80&w=300&auto=format&fit=crop',
    songs: migratedSongs
  };
  
  currentUser.playlists.push(newPl);
  await saveCurrentUserData();
  
  renderLibraryPlaylists();
  statusBox.style.display = 'none';
  closeExternalMigrationModal();
  
  alert(`¡Oleada completada! Se han migrado con éxito ${migratedSongs.length} canciones a tu playlist.`);
};

// ─── DANGEROUS RESET AND HELPERS ──────────────────────────────────────────
window.factoryResetApp = async function () {
  if (!confirm('⚠️ ¿ADVERTENCIA CRÍTICA? ⚠️\n¿Estás seguro de que deseas eliminar TODOS los perfiles, favoritos, configuraciones e historial de SoundWave?\nEsta acción es irreversible.')) return;
  
  localStorage.clear();
  location.reload();
};

// Utility Helpers
function formatDuration(sec) {
  if (isNaN(sec)) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function hexToRgb(hex) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16)
  } : null;
}

function shuffleArray(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
}
