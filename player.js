// Aura Player Logic

// Default Demo Tracks (Streaming URLs) - Starting empty as requested
const DEFAULT_TRACKS = [];

// State variables
let playlist = [...DEFAULT_TRACKS];
let currentTrackIndex = 0;
let isPlaying = false;
let isMuted = false;
let shuffleMode = false;
let repeatMode = 0; // 0 = no repeat, 1 = repeat track, 2 = repeat queue
let originalIndices = []; // To keep track of order in shuffle mode
let sleepTimerId = null;
let sleepTimeRemaining = 0; // in seconds
let currentArtUrl = null;
let listArtUrls = [];
let renamingTrackIndex = null;

// Web Audio API Nodes
let audioContext = null;
let sourceNode = null;
let analyserNode = null;
let bassFilter = null;
let midFilter = null;
let trebleFilter = null;
let visualizerAnimationId = null;

// IndexedDB Setup
const DB_NAME = 'PulsarPlayerDB';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';
let db = null;

// DOM Elements
const audio = document.getElementById('audio-player');
const trackTitle = document.getElementById('track-title');
const trackArtist = document.getElementById('track-artist');
const albumArt = document.getElementById('album-art');
const artGlow = document.getElementById('art-glow');

const playBtn = document.getElementById('play-btn');
const playIcon = document.getElementById('play-icon');
const pauseIcon = document.getElementById('pause-icon');
const prevBtn = document.getElementById('prev-btn');
const nextBtn = document.getElementById('next-btn');
const shuffleBtn = document.getElementById('shuffle-btn');
const repeatBtn = document.getElementById('repeat-btn');
const repeatStatus = document.getElementById('repeat-status');
const editTrackBtn = document.getElementById('edit-track-btn');

const progressSlider = document.getElementById('progress-slider');
const progressFill = document.getElementById('progress-fill');
const timeCurrent = document.getElementById('time-current');
const timeDuration = document.getElementById('time-duration');

const volumeSlider = document.getElementById('volume-slider');
const muteBtn = document.getElementById('mute-btn');
const volumeIconHigh = document.getElementById('volume-icon-high');
const volumeIconMute = document.getElementById('volume-icon-mute');

const themeBtn = document.getElementById('theme-btn');
const themeMenu = document.getElementById('theme-menu');
const sleepTimerBtn = document.getElementById('sleep-timer-btn');
const sleepTimerMenu = document.getElementById('sleep-timer-menu');
const timerBadge = document.getElementById('timer-badge');

const eqToggle = document.getElementById('eq-toggle');
const eqArrow = document.getElementById('eq-arrow');
const eqControls = document.getElementById('eq-controls');
const eqBass = document.getElementById('eq-bass');
const eqMid = document.getElementById('eq-mid');
const eqTreble = document.getElementById('eq-treble');
const bassVal = document.getElementById('bass-val');
const midVal = document.getElementById('mid-val');
const trebleVal = document.getElementById('treble-val');

const visualizerCanvas = document.getElementById('visualizer-canvas');
const canvasCtx = visualizerCanvas.getContext('2d');

const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const songListContainer = document.getElementById('song-list');
const searchInput = document.getElementById('search-input');
const songCountBadge = document.getElementById('song-count');

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
  initIndexedDB()
    .then(() => loadLocalTracks())
    .then(() => {
      buildSongListUI();
      loadTrack(0, false);
      setupEventListeners();
      loadSavedSettings();
      resizeCanvas();
    })
    .catch(err => {
      console.error('Failed to initialize IndexedDB:', err);
      // Fallback: still setup app with default tracks
      buildSongListUI();
      loadTrack(0, false);
      setupEventListeners();
      loadSavedSettings();
      resizeCanvas();
    });
});

// Window resize for visualizer canvas
window.addEventListener('resize', resizeCanvas);

function resizeCanvas() {
  const rect = visualizerCanvas.getBoundingClientRect();
  visualizerCanvas.width = rect.width;
  visualizerCanvas.height = rect.height;
}

// ----------------------------------------------------
// INDEXEDDB DATABASE OPERATIONS
// ----------------------------------------------------

function initIndexedDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    
    request.onupgradeneeded = (e) => {
      const dbInstance = e.target.result;
      if (!dbInstance.objectStoreNames.contains(STORE_NAME)) {
        dbInstance.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
      }
    };
    
    request.onsuccess = (e) => {
      db = e.target.result;
      resolve();
    };
    
    request.onerror = (e) => {
      reject(e.target.error);
    };
  });
}

function loadLocalTracks() {
  return new Promise((resolve) => {
    if (!db) return resolve();
    
    const transaction = db.transaction(STORE_NAME, 'readonly');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.getAll();
    
    request.onsuccess = () => {
      const localTracks = request.result;
      // Add local tracks to playlist
      playlist = [...DEFAULT_TRACKS, ...localTracks];
      resolve();
    };
    
    request.onerror = () => {
      resolve(); // Load default tracks anyway
    };
  });
}

function addTrackToDB(trackData) {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error('DB not initialized'));
    
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.add(trackData);
    
    request.onsuccess = (e) => {
      // Return the generated key
      resolve(e.target.result);
    };
    
    request.onerror = (e) => {
      reject(e.target.error);
    };
  });
}

function deleteTrackFromDB(id) {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error('DB not initialized'));
    
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.delete(id);
    
    request.onsuccess = () => {
      resolve();
    };
    
    request.onerror = (e) => {
      reject(e.target.error);
    };
  });
}

function updateTrackInDB(trackData) {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error('DB not initialized'));
    if (trackData.isDemo) return resolve();
    
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.put(trackData);
    
    request.onsuccess = () => resolve();
    request.onerror = (e) => reject(e.target.error);
  });
}

// ----------------------------------------------------
// WEB AUDIO API SETTINGS
// ----------------------------------------------------

function initAudioContext() {
  if (audioContext) return;
  
  // Create Audio Context (cross-browser compatibility)
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  audioContext = new AudioContextClass();
  
  // Source Node
  sourceNode = audioContext.createMediaElementSource(audio);
  
  // Equalizer Filters (3-band EQ)
  // Bass: Lowshelf filter
  bassFilter = audioContext.createBiquadFilter();
  bassFilter.type = 'lowshelf';
  bassFilter.frequency.value = 200; // Hz
  bassFilter.gain.value = parseFloat(eqBass.value);
  
  // Mid: Peaking filter
  midFilter = audioContext.createBiquadFilter();
  midFilter.type = 'peaking';
  midFilter.frequency.value = 1000; // Hz
  midFilter.Q.value = 1;
  midFilter.gain.value = parseFloat(eqMid.value);
  
  // Treble: Highshelf filter
  trebleFilter = audioContext.createBiquadFilter();
  trebleFilter.type = 'highshelf';
  trebleFilter.frequency.value = 4000; // Hz
  trebleFilter.gain.value = parseFloat(eqTreble.value);
  
  // Analyser Node
  analyserNode = audioContext.createAnalyser();
  analyserNode.fftSize = 256; // High enough detail, smooth look
  
  // Connect Node Chain
  // source -> bassFilter -> midFilter -> trebleFilter -> analyser -> destination
  sourceNode.connect(bassFilter);
  bassFilter.connect(midFilter);
  midFilter.connect(trebleFilter);
  trebleFilter.connect(analyserNode);
  analyserNode.connect(audioContext.destination);
  
  // Run visualizer animation loop
  renderVisualizer();
}

// ----------------------------------------------------
// PLAYBACK ENGINE
// ----------------------------------------------------

function loadTrack(index, playAfterLoad = true) {
  if (playlist.length === 0) {
    trackTitle.innerText = "No Track Loaded";
    trackArtist.innerText = "Add music or choose a demo track";
    audio.src = '';
    if (editTrackBtn) editTrackBtn.classList.add('hidden');
    return;
  }
  
  if (editTrackBtn) editTrackBtn.classList.remove('hidden');
  
  currentTrackIndex = (index + playlist.length) % playlist.length;
  const track = playlist[currentTrackIndex];
  
  // Handle Title scroll animation if too long
  trackTitle.innerText = track.name;
  if (track.name.length > 25) {
    trackTitle.classList.add('marquee');
  } else {
    trackTitle.classList.remove('marquee');
  }
  
  trackArtist.innerText = track.artist;
  
  // Clean up old album art image and url
  const defaultArt = albumArt.querySelector('.default-art');
  const existingImg = albumArt.querySelector('img');
  const vinylCenter = albumArt.querySelector('.vinyl-center');
  if (existingImg) {
    existingImg.remove();
  }
  if (currentArtUrl) {
    URL.revokeObjectURL(currentArtUrl);
    currentArtUrl = null;
  }
  
  // Set album art image or default SVG
  if (track.albumArt) {
    currentArtUrl = URL.createObjectURL(track.albumArt);
    const img = document.createElement('img');
    img.src = currentArtUrl;
    img.alt = track.name;
    albumArt.appendChild(img);
    defaultArt.classList.add('hidden');
    if (vinylCenter) vinylCenter.classList.remove('hidden');
    
    // Set dynamic blurred background on art-glow
    artGlow.style.background = `url(${currentArtUrl})`;
    artGlow.style.backgroundSize = 'cover';
    artGlow.style.backgroundPosition = 'center';
    artGlow.style.filter = 'blur(20px)';
  } else {
    defaultArt.classList.remove('hidden');
    if (vinylCenter) vinylCenter.classList.add('hidden');
    artGlow.style.background = 'radial-gradient(circle, var(--primary) 0%, transparent 70%)';
    artGlow.style.filter = 'blur(15px)';
  }
  
  // Set source
  if (track.isDemo) {
    audio.src = track.url;
  } else {
    // Generate object URL for file Blob
    if (audio.src.startsWith('blob:')) {
      URL.revokeObjectURL(audio.src); // Clean up previous blob URL
    }
    audio.src = URL.createObjectURL(track.file);
  }
  
  const totalSecs = durationToSeconds(track.duration);
  const cStart = track.clipStart !== undefined ? track.clipStart : 0;
  const cEnd = track.clipEnd !== undefined ? track.clipEnd : totalSecs;
  const clipDuration = cEnd - cStart;
  
  audio.load();
  progressSlider.value = 0;
  progressFill.style.width = '0%';
  timeCurrent.innerText = '0:00';
  timeDuration.innerText = formatTime(clipDuration);
  
  // Highlight active song in queue
  updateActiveSongHighlight();
  
  // Sync Media Session (headphone controls/OS overlay)
  updateMediaSession();
  
  if (playAfterLoad) {
    playTrack();
  }
}

function playTrack() {
  // Initialize audio context on first user click
  initAudioContext();
  
  if (audioContext && audioContext.state === 'suspended') {
    audioContext.resume();
  }
  
  audio.play()
    .then(() => {
      isPlaying = true;
      playIcon.classList.add('hidden');
      pauseIcon.classList.remove('hidden');
      albumArt.style.animationPlayState = 'running';
      artGlow.style.opacity = '0.8';
      
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'playing';
      }
    })
    .catch(err => {
      console.error('Play failed:', err);
    });
}

function pauseTrack() {
  audio.pause();
  isPlaying = false;
  playIcon.classList.remove('hidden');
  pauseIcon.classList.add('hidden');
  albumArt.style.animationPlayState = 'paused';
  artGlow.style.opacity = '0.3';
  
  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = 'paused';
  }
}

function togglePlay() {
  if (isPlaying) {
    pauseTrack();
  } else {
    playTrack();
  }
}

function nextTrack() {
  if (playlist.length === 0) return;
  
  if (shuffleMode) {
    let nextIdx = Math.floor(Math.random() * playlist.length);
    loadTrack(nextIdx);
  } else {
    loadTrack(currentTrackIndex + 1);
  }
}

function prevTrack() {
  if (playlist.length === 0) return;
  
  const track = playlist[currentTrackIndex];
  const cStart = (track && track.clipStart !== undefined) ? track.clipStart : 0;
  const relativeTime = Math.max(0, audio.currentTime - cStart);
  
  // If track is > 3 seconds in (relative to clip start), restart it first
  if (relativeTime > 3) {
    audio.currentTime = cStart;
  } else {
    if (shuffleMode) {
      let prevIdx = Math.floor(Math.random() * playlist.length);
      loadTrack(prevIdx);
    } else {
      loadTrack(currentTrackIndex - 1);
    }
  }
}

function handleTrackEnded() {
  if (repeatMode === 1) {
    // Repeat track
    if (playlist.length > 0) {
      const track = playlist[currentTrackIndex];
      const cStart = (track && track.clipStart !== undefined) ? track.clipStart : 0;
      audio.currentTime = cStart;
    } else {
      audio.currentTime = 0;
    }
    playTrack();
  } else if (repeatMode === 2 || currentTrackIndex < playlist.length - 1 || shuffleMode) {
    // Repeat queue OR not last track OR shuffle mode
    nextTrack();
  } else {
    pauseTrack();
  }
}

// ----------------------------------------------------
// UI RENDERING & LIST MANAGEMENT
// ----------------------------------------------------

function buildSongListUI() {
  songListContainer.innerHTML = '';
  
  // Clean up old list art URLs
  listArtUrls.forEach(url => URL.revokeObjectURL(url));
  listArtUrls = [];
  
  const query = searchInput.value.toLowerCase();
  const filtered = playlist.map((track, originalIndex) => ({ track, originalIndex }))
                           .filter(item => item.track.name.toLowerCase().includes(query) || 
                                           item.track.artist.toLowerCase().includes(query));
  
  songCountBadge.innerText = `${playlist.length} track${playlist.length !== 1 ? 's' : ''}`;
  
  if (filtered.length === 0) {
    songListContainer.innerHTML = `<div class="empty-list-msg" style="text-align:center; padding: 20px; font-size:12px; color:var(--text-muted)">No tracks found.</div>`;
    return;
  }
  
  filtered.forEach((item, displayIndex) => {
    const track = item.track;
    const isCurrent = (item.originalIndex === currentTrackIndex);
    
    const itemEl = document.createElement('div');
    itemEl.className = `song-item ${isCurrent ? 'active' : ''}`;
    itemEl.setAttribute('data-index', item.originalIndex);
    
    // Thumbnail HTML
    let artHtml = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M9 18V5l12-2v13" />
        <circle cx="6" cy="18" r="3" />
        <circle cx="18" cy="16" r="3" />
      </svg>
    `;
    
    if (track.albumArt) {
      const artUrl = URL.createObjectURL(track.albumArt);
      listArtUrls.push(artUrl);
      artHtml = `<img src="${artUrl}" alt="" />`;
    }
    
    // Setup Clipper Bounds
    const totalSecs = durationToSeconds(track.duration);
    const initialStart = track.clipStart !== undefined ? track.clipStart : 0;
    const initialEnd = track.clipEnd !== undefined ? track.clipEnd : totalSecs;
    
    // HTML contents
    itemEl.innerHTML = `
      <div class="song-item-row">
        <div class="song-info">
          <span class="song-index">${displayIndex + 1}</span>
          <div class="song-thumbnail">
            ${artHtml}
          </div>
          <div class="song-details">
            <div class="song-name">${track.name}</div>
            <div class="song-artist">${track.artist} ${track.isDemo ? '<span style="color:var(--primary); font-size:8px; border:1px solid var(--primary-glow); padding:1px 3px; border-radius:3px; margin-left:4px">Demo</span>' : ''}</div>
          </div>
        </div>
        <div class="song-right">
          <span class="song-duration">${track.duration || '0:00'}</span>
          <button class="edit-song-btn" title="Rename Track">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
          </button>
          <button class="clip-song-btn" title="Clip Track">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="6" cy="6" r="3" />
              <circle cx="6" cy="18" r="3" />
              <line x1="9.8" y1="8.2" x2="21" y2="18" />
              <line x1="9.8" y1="15.8" x2="21" y2="6" />
              <line x1="12" y1="12" x2="21" y2="12" />
            </svg>
          </button>
          ${!track.isDemo ? `
            <button class="delete-song-btn" data-id="${track.id}" title="Remove Track">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                <line x1="10" y1="11" x2="10" y2="17" />
                <line x1="14" y1="11" x2="14" y2="17" />
              </svg>
            </button>
          ` : ''}
        </div>
      </div>
      
      <!-- Collapsible clip panel inside the song item -->
      <div class="song-item-clipper hidden">
        <div class="song-clip-wrapper">
          <div class="song-clip-info">
            <span>Start: <span class="song-clip-start-val">${formatTime(initialStart)}</span></span>
            <span>End: <span class="song-clip-end-val">${formatTime(initialEnd)}</span></span>
          </div>
          <div class="song-clip-sliders">
            <input type="range" class="song-clip-start" min="0" max="${totalSecs}" value="${initialStart}">
            <input type="range" class="song-clip-end" min="0" max="${totalSecs}" value="${initialEnd}">
          </div>
        </div>
      </div>
    `;
    
    // Play on click (avoid trigger on delete/clip/edit btns or sliders)
    itemEl.addEventListener('click', (e) => {
      if (e.target.closest('.delete-song-btn') || e.target.closest('.clip-song-btn') || e.target.closest('.edit-song-btn') || e.target.closest('.song-item-clipper')) return;
      loadTrack(item.originalIndex);
    });
    
    // Toggle Clipper Click
    const clipBtn = itemEl.querySelector('.clip-song-btn');
    const clipperPanel = itemEl.querySelector('.song-item-clipper');
    clipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      clipBtn.classList.toggle('active');
      clipperPanel.classList.toggle('hidden');
    });
    
    // Rename Song Click
    const editBtn = itemEl.querySelector('.edit-song-btn');
    if (editBtn) {
      editBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const renameModal = document.getElementById('rename-modal');
        const renameTitleInput = document.getElementById('rename-title-input');
        const renameArtistInput = document.getElementById('rename-artist-input');
        
        renamingTrackIndex = item.originalIndex;
        
        renameTitleInput.value = track.name;
        renameArtistInput.value = track.artist;
        renameModal.classList.remove('hidden');
      });
    }
    
    // Clip Sliders Logic
    const startSlider = itemEl.querySelector('.song-clip-start');
    const endSlider = itemEl.querySelector('.song-clip-end');
    const startValEl = itemEl.querySelector('.song-clip-start-val');
    const endValEl = itemEl.querySelector('.song-clip-end-val');
    
    // Prevent clicking/dragging slider from starting audio playback of list item
    clipperPanel.addEventListener('click', (e) => {
      e.stopPropagation();
    });
    
    startSlider.addEventListener('input', (e) => {
      e.stopPropagation();
      let sVal = parseFloat(startSlider.value);
      let eVal = parseFloat(endSlider.value);
      
      if (sVal >= eVal) {
        sVal = Math.max(0, eVal - 1);
        startSlider.value = sVal;
      }
      
      track.clipStart = sVal;
      startValEl.innerText = formatTime(sVal);
      
      // If this is the currently playing track, update active bounds and progress display
      if (item.originalIndex === currentTrackIndex) {
        if (audio.currentTime < sVal) {
          audio.currentTime = sVal;
        }
        const clipDuration = eVal - sVal;
        const displayCurrent = Math.max(0, audio.currentTime - sVal);
        const pct = clipDuration > 0 ? (displayCurrent / clipDuration) * 100 : 0;
        
        progressSlider.value = pct;
        progressFill.style.width = pct + '%';
        timeCurrent.innerText = formatTime(displayCurrent);
        timeDuration.innerText = formatTime(clipDuration);
      }
      
      updateTrackInDB(track);
    });
    
    endSlider.addEventListener('input', (e) => {
      e.stopPropagation();
      let sVal = parseFloat(startSlider.value);
      let eVal = parseFloat(endSlider.value);
      
      if (eVal <= sVal) {
        eVal = Math.min(totalSecs, sVal + 1);
        endSlider.value = eVal;
      }
      
      track.clipEnd = eVal;
      endValEl.innerText = formatTime(eVal);
      
      // If this is the currently playing track, update active bounds and progress display
      if (item.originalIndex === currentTrackIndex) {
        if (audio.currentTime > eVal) {
          audio.currentTime = sVal;
        }
        const clipDuration = eVal - sVal;
        const displayCurrent = Math.max(0, audio.currentTime - sVal);
        const pct = clipDuration > 0 ? (displayCurrent / clipDuration) * 100 : 0;
        
        progressSlider.value = pct;
        progressFill.style.width = pct + '%';
        timeCurrent.innerText = formatTime(displayCurrent);
        timeDuration.innerText = formatTime(clipDuration);
      }
      
      updateTrackInDB(track);
    });
    
    // Delete action
    if (!track.isDemo) {
      const deleteBtn = itemEl.querySelector('.delete-song-btn');
      deleteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        removeTrack(track.id, item.originalIndex);
      });
    }
    
    songListContainer.appendChild(itemEl);
  });
}

function updateActiveSongHighlight() {
  const items = songListContainer.querySelectorAll('.song-item');
  items.forEach(item => {
    const idx = parseInt(item.getAttribute('data-index'));
    if (idx === currentTrackIndex) {
      item.classList.add('active');
    } else {
      item.classList.remove('active');
    }
  });
}

// Remove track from list & DB
function removeTrack(id, indexInPlaylist) {
  deleteTrackFromDB(id)
    .then(() => {
      // If we are deleting the active track, load another one
      const isActive = (indexInPlaylist === currentTrackIndex);
      
      playlist.splice(indexInPlaylist, 1);
      
      // Adjust current index
      if (isActive) {
        if (playlist.length > 0) {
          loadTrack(indexInPlaylist % playlist.length);
        } else {
          currentTrackIndex = 0;
          loadTrack(0);
        }
      } else if (indexInPlaylist < currentTrackIndex) {
        currentTrackIndex--;
      }
      
      buildSongListUI();
    })
    .catch(err => {
      console.error('Failed to delete track:', err);
    });
}

// Format Time in Secs to MM:SS
function formatTime(secs) {
  if (isNaN(secs)) return '0:00';
  const minutes = Math.floor(secs / 60);
  const seconds = Math.floor(secs % 60);
  return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
}

function durationToSeconds(durationStr) {
  if (!durationStr) return 0;
  const parts = durationStr.split(':');
  if (parts.length === 2) {
    return parseInt(parts[0]) * 60 + parseInt(parts[1]);
  } else if (parts.length === 3) {
    return parseInt(parts[0]) * 3600 + parseInt(parts[1]) * 60 + parseInt(parts[2]);
  }
  return parseFloat(durationStr) || 0;
}

// ----------------------------------------------------
// CANVAS AUDIO VISUALIZER
// ----------------------------------------------------

function renderVisualizer() {
  visualizerAnimationId = requestAnimationFrame(renderVisualizer);
  
  if (!analyserNode) return;
  
  const bufferLength = analyserNode.frequencyBinCount;
  const dataArray = new Uint8Array(bufferLength);
  analyserNode.getByteFrequencyData(dataArray);
  
  const width = visualizerCanvas.width;
  const height = visualizerCanvas.height;
  
  // Clear canvas
  canvasCtx.clearRect(0, 0, width, height);
  
  // We will draw a beautiful gradient curved wave or frequency bar visualizer
  const barWidth = (width / bufferLength) * 2.2;
  let barHeight;
  let x = 0;
  
  // Get primary colors from active theme
  const computedStyle = getComputedStyle(document.body);
  const primaryColor = computedStyle.getPropertyValue('--primary').trim() || '#9d4edd';
  const accentColor = computedStyle.getPropertyValue('--accent').trim() || '#3a86c8';
  
  // Create beautiful gradient
  const gradient = canvasCtx.createLinearGradient(0, height, 0, 0);
  gradient.addColorStop(0, 'rgba(0,0,0,0)');
  gradient.addColorStop(0.3, accentColor + '33'); // semi transparent
  gradient.addColorStop(1, primaryColor);
  
  canvasCtx.fillStyle = gradient;
  
  for (let i = 0; i < bufferLength; i++) {
    barHeight = (dataArray[i] / 255) * height * 0.8;
    
    // Soften low frequencies/idle state
    if (barHeight < 2) barHeight = 2;
    
    // Draw rounded bars
    canvasCtx.beginPath();
    canvasCtx.roundRect(x, height - barHeight, barWidth - 2, barHeight, [4, 4, 0, 0]);
    canvasCtx.fill();
    
    x += barWidth;
  }
}

// ----------------------------------------------------
// EVENT LISTENERS & UI SETUP
// ----------------------------------------------------

function setupEventListeners() {
  initMediaSessionHandlers();
  
  // Playback Control Triggers
  playBtn.addEventListener('click', togglePlay);
  nextBtn.addEventListener('click', nextTrack);
  prevBtn.addEventListener('click', prevTrack);
  
  audio.addEventListener('timeupdate', () => {
    if (playlist.length === 0) return;
    const track = playlist[currentTrackIndex];
    
    if (track && audio.duration) {
      const totalSecs = durationToSeconds(track.duration);
      const cStart = track.clipStart !== undefined ? track.clipStart : 0;
      const cEnd = track.clipEnd !== undefined ? track.clipEnd : totalSecs;
      const clipDuration = cEnd - cStart;
      
      // Enforce clip bounds
      if (audio.currentTime < cStart) {
        audio.currentTime = cStart;
      }
      
      if (audio.currentTime > cEnd) {
        if (repeatMode === 1) {
          audio.currentTime = cStart;
        } else {
          handleTrackEnded();
          return;
        }
      }
      
      // Calculate relative displays
      const displayCurrent = Math.max(0, audio.currentTime - cStart);
      const pct = clipDuration > 0 ? (displayCurrent / clipDuration) * 100 : 0;
      
      progressSlider.value = pct;
      progressFill.style.width = pct + '%';
      timeCurrent.innerText = formatTime(displayCurrent);
      timeDuration.innerText = formatTime(clipDuration);
    }
  });
  
  audio.addEventListener('loadedmetadata', () => {
    if (playlist.length === 0) return;
    const track = playlist[currentTrackIndex];
    if (track && track.clipStart) {
      audio.currentTime = track.clipStart;
    }
  });
  
  audio.addEventListener('ended', handleTrackEnded);
  
  progressSlider.addEventListener('input', () => {
    if (playlist.length === 0) return;
    const track = playlist[currentTrackIndex];
    if (track && audio.duration) {
      const totalSecs = durationToSeconds(track.duration);
      const cStart = track.clipStart !== undefined ? track.clipStart : 0;
      const cEnd = track.clipEnd !== undefined ? track.clipEnd : totalSecs;
      const clipDuration = cEnd - cStart;
      
      const pct = progressSlider.value / 100;
      const seekVal = cStart + pct * clipDuration;
      
      audio.currentTime = seekVal;
      progressFill.style.width = progressSlider.value + '%';
      timeCurrent.innerText = formatTime(seekVal - cStart);
    }
  });

  // Volume
  volumeSlider.addEventListener('input', () => {
    const vol = volumeSlider.value / 100;
    audio.volume = vol;
    localStorage.setItem('pulsar-volume', volumeSlider.value);
    
    if (vol === 0) {
      isMuted = true;
      volumeIconHigh.classList.add('hidden');
      volumeIconMute.classList.remove('hidden');
    } else {
      isMuted = false;
      volumeIconHigh.classList.remove('hidden');
      volumeIconMute.classList.add('hidden');
    }
  });
  
  muteBtn.addEventListener('click', () => {
    isMuted = !isMuted;
    if (isMuted) {
      audio.volume = 0;
      volumeIconHigh.classList.add('hidden');
      volumeIconMute.classList.remove('hidden');
    } else {
      const savedVol = localStorage.getItem('pulsar-volume') || 80;
      audio.volume = savedVol / 100;
      volumeSlider.value = savedVol;
      volumeIconHigh.classList.remove('hidden');
      volumeIconMute.classList.add('hidden');
    }
  });
  
  // Shuffle Mode
  shuffleBtn.addEventListener('click', () => {
    shuffleMode = !shuffleMode;
    localStorage.setItem('pulsar-shuffle', shuffleMode ? '1' : '0');
    updatePlaybackStatusUI();
  });
  
  // Repeat Mode (0 = off, 1 = track, 2 = queue)
  repeatBtn.addEventListener('click', () => {
    repeatMode = (repeatMode + 1) % 3;
    localStorage.setItem('pulsar-repeat', repeatMode.toString());
    updatePlaybackStatusUI();
  });

  // Theme Dropdown Toggle
  themeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    themeMenu.classList.toggle('hidden');
    sleepTimerMenu.classList.add('hidden'); // Close other menus
  });
  
  document.querySelectorAll('.theme-option').forEach(option => {
    option.addEventListener('click', () => {
      const chosenTheme = option.getAttribute('data-theme');
      setTheme(chosenTheme);
      themeMenu.classList.add('hidden');
    });
  });
  
  // Sleep Timer Dropdown Toggle
  sleepTimerBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    sleepTimerMenu.classList.toggle('hidden');
    themeMenu.classList.add('hidden'); // Close other menus
  });
  
  document.querySelectorAll('.timer-option').forEach(option => {
    option.addEventListener('click', () => {
      const minutes = parseInt(option.getAttribute('data-time'));
      setSleepTimer(minutes);
      sleepTimerMenu.classList.add('hidden');
    });
  });
  
  // Click outside to close menus
  document.addEventListener('click', () => {
    themeMenu.classList.add('hidden');
    sleepTimerMenu.classList.add('hidden');
  });

  // Equalizer Collapsible Toggle
  eqToggle.addEventListener('click', () => {
    eqToggle.classList.toggle('active');
    eqControls.classList.toggle('hidden');
  });
  
  // EQ Slider Changes
  eqBass.addEventListener('input', () => {
    const val = eqBass.value;
    bassVal.innerText = `${val > 0 ? '+' : ''}${val}dB`;
    if (bassFilter) bassFilter.gain.value = parseFloat(val);
    localStorage.setItem('pulsar-eq-bass', val);
  });
  
  eqMid.addEventListener('input', () => {
    const val = eqMid.value;
    midVal.innerText = `${val > 0 ? '+' : ''}${val}dB`;
    if (midFilter) midFilter.gain.value = parseFloat(val);
    localStorage.setItem('pulsar-eq-mid', val);
  });
  
  eqTreble.addEventListener('input', () => {
    const val = eqTreble.value;
    trebleVal.innerText = `${val > 0 ? '+' : ''}${val}dB`;
    if (trebleFilter) trebleFilter.gain.value = parseFloat(val);
    localStorage.setItem('pulsar-eq-treble', val);
  });

  // Drag and Drop Logic for File Imports
  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
  });
  
  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('dragover');
  });
  
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    handleImportedFiles(e.dataTransfer.files);
  });
  
  dropZone.addEventListener('click', () => {
    fileInput.click();
  });
  
  fileInput.addEventListener('change', () => {
    handleImportedFiles(fileInput.files);
  });
  
  // Playlist Search filtering
  searchInput.addEventListener('input', () => {
    buildSongListUI();
  });

  // Rename Track Modal Logic
  const renameModal = document.getElementById('rename-modal');
  const renameTitleInput = document.getElementById('rename-title-input');
  const renameArtistInput = document.getElementById('rename-artist-input');
  const renameCancelBtn = document.getElementById('rename-cancel-btn');
  const renameSaveBtn = document.getElementById('rename-save-btn');
  
  if (editTrackBtn) {
    editTrackBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (playlist.length === 0) return;
      const track = playlist[currentTrackIndex];
      
      renamingTrackIndex = currentTrackIndex;
      
      renameTitleInput.value = track.name;
      renameArtistInput.value = track.artist;
      renameModal.classList.remove('hidden');
    });
  }
  
  if (renameCancelBtn) {
    renameCancelBtn.addEventListener('click', () => {
      renameModal.classList.add('hidden');
    });
  }
  
  if (renameSaveBtn) {
    renameSaveBtn.addEventListener('click', () => {
      const newName = renameTitleInput.value.trim();
      const newArtist = renameArtistInput.value.trim();
      
      if (newName === "") {
        alert("Track title cannot be empty!");
        return;
      }
      
      renameTrack(renamingTrackIndex, newName, newArtist || "Unknown Artist");
      renameModal.classList.add('hidden');
    });
  }
  
  if (renameModal) {
    renameModal.addEventListener('click', (e) => {
      if (e.target === renameModal) {
        renameModal.classList.add('hidden');
      }
    });
  }
}

// Handle imported local audio files
function handleImportedFiles(files) {
  if (!files || files.length === 0) return;
  
  const addPromises = [];
  
  Array.from(files).forEach(file => {
    if (!file.type.startsWith('audio/')) {
      alert(`File "${file.name}" is not an audio file.`);
      return;
    }
    
    // Parse name and artist from filename
    // e.g., "Daft Punk - Get Lucky.mp3" -> Title: Get Lucky, Artist: Daft Punk
    let name = file.name;
    let artist = 'Local Track';
    
    // Strip extension
    const dotIndex = name.lastIndexOf('.');
    if (dotIndex !== -1) {
      name = name.substring(0, dotIndex);
    }
    
    const hyphenIdx = name.indexOf(' - ');
    if (hyphenIdx !== -1) {
      artist = name.substring(0, hyphenIdx).trim();
      name = name.substring(hyphenIdx + 3).trim();
    }
    
    // Load file into temporary audio to read duration
    const tempAudio = document.createElement('audio');
    const objectURL = URL.createObjectURL(file);
    tempAudio.src = objectURL;
    
    const p = new Promise((resolve) => {
      tempAudio.addEventListener('loadedmetadata', () => {
        const durationStr = formatTime(tempAudio.duration);
        URL.revokeObjectURL(objectURL);
        
        // Extract album art picture before storing in DB
        extractAlbumArt(file)
          .then(albumArtBlob => {
            const newTrack = {
              name,
              artist,
              file,
              duration: durationStr,
              albumArt: albumArtBlob, // Store album art Blob in IndexedDB
              isDemo: false
            };
            
            // Add to DB
            addTrackToDB(newTrack)
              .then((key) => {
                newTrack.id = key;
                playlist.push(newTrack);
                resolve();
              })
              .catch(err => {
                console.error('Failed to store track in DB:', err);
                resolve(); // proceed anyway
              });
          });
      });
      
      tempAudio.addEventListener('error', () => {
        URL.revokeObjectURL(objectURL);
        resolve(); // skip file if load fails
      });
    });
    
    addPromises.push(p);
  });
  
  Promise.all(addPromises).then(() => {
    buildSongListUI();
    // If it was empty or no track active, load the newly added one
    if (playlist.length > DEFAULT_TRACKS.length && audio.src === '') {
      loadTrack(DEFAULT_TRACKS.length);
    }
  });
}

// Extract Embedded Album Art from Audio File (ID3v2 APIC Frame)
function extractAlbumArt(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = function(e) {
      const arr = new Uint8Array(e.target.result);
      
      // Verify ID3 Header presence
      if (arr[0] !== 0x49 || arr[1] !== 0x44 || arr[2] !== 0x33) {
        resolve(null);
        return;
      }
      
      // Locate "APIC" (Attached Picture) frame
      let apicOffset = -1;
      for (let i = 0; i < arr.length - 4; i++) {
        if (arr[i] === 0x41 && arr[i+1] === 0x50 && arr[i+2] === 0x49 && arr[i+3] === 0x43) {
          apicOffset = i;
          break;
        }
      }
      
      if (apicOffset === -1) {
        resolve(null);
        return;
      }
      
      // Read size of APIC frame (big-endian 32-bit integer)
      const sizeOffset = apicOffset + 4;
      let size = (arr[sizeOffset] << 24) | (arr[sizeOffset + 1] << 16) | (arr[sizeOffset + 2] << 8) | arr[sizeOffset + 3];
      
      // Handle syncsafe integers (used in ID3v2.4)
      if (size > arr.length - apicOffset) {
        size = ((arr[sizeOffset] & 0x7f) << 21) |
               ((arr[sizeOffset + 1] & 0x7f) << 14) |
               ((arr[sizeOffset + 2] & 0x7f) << 7) |
               (arr[sizeOffset + 3] & 0x7f);
      }
      
      if (size <= 0 || (apicOffset + 10 + size) > arr.length) {
        resolve(null);
        return;
      }
      
      const dataStart = apicOffset + 10;
      const encoding = arr[dataStart];
      
      // Read MIME Type (null-terminated ASCII)
      let mimeTypeOffset = dataStart + 1;
      let mimeType = "";
      while (arr[mimeTypeOffset] !== 0 && mimeTypeOffset < arr.length) {
        mimeType += String.fromCharCode(arr[mimeTypeOffset]);
        mimeTypeOffset++;
      }
      
      // Skip Picture Type (1 byte)
      // Read Description (null-terminated string)
      let descOffset = mimeTypeOffset + 2;
      if (encoding === 0 || encoding === 3) {
        // Null-terminated ASCII/UTF-8
        while (arr[descOffset] !== 0 && descOffset < arr.length) {
          descOffset++;
        }
        descOffset++; // skip terminator
      } else if (encoding === 1 || encoding === 2) {
        // Null-terminated UTF-16 (double null bytes aligned)
        while (!(arr[descOffset] === 0 && arr[descOffset + 1] === 0) && descOffset < arr.length - 1) {
          descOffset += 2;
        }
        descOffset += 2; // skip double null bytes
      }
      
      // Picture Data starts here
      const pictureDataStart = descOffset;
      const pictureDataSize = size - (pictureDataStart - dataStart);
      
      if (pictureDataSize <= 0 || (pictureDataStart + pictureDataSize) > arr.length) {
        resolve(null);
        return;
      }
      
      // Extract picture binary bytes
      const pictureBuffer = arr.slice(pictureDataStart, pictureDataStart + pictureDataSize);
      const blob = new Blob([pictureBuffer], { type: mimeType });
      resolve(blob);
    };
    reader.onerror = () => resolve(null);
    reader.readAsArrayBuffer(file.slice(0, 2 * 1024 * 1024)); // Parse first 2MB (cover art is usually near header)
  });
}

// Set theme class on body & store
function setTheme(theme) {
  document.body.className = '';
  document.body.classList.add(`theme-${theme}`);
  localStorage.setItem('pulsar-theme', theme);
  
  // Re-draw visualizer to match the new theme colors immediately if animation is running
  if (analyserNode) {
    resizeCanvas();
  }
}

// Timer setup
function setSleepTimer(minutes) {
  // Clear any existing timer
  if (sleepTimerId) {
    clearInterval(sleepTimerId);
    sleepTimerId = null;
  }
  
  if (minutes === 0) {
    timerBadge.innerText = 'Off';
    sleepTimeRemaining = 0;
    return;
  }
  
  sleepTimeRemaining = minutes * 60;
  updateTimerBadgeUI();
  
  sleepTimerId = setInterval(() => {
    sleepTimeRemaining--;
    
    if (sleepTimeRemaining <= 0) {
      clearInterval(sleepTimerId);
      sleepTimerId = null;
      pauseTrack();
      timerBadge.innerText = 'Off';
    } else {
      updateTimerBadgeUI();
    }
  }, 1000);
}

function updateTimerBadgeUI() {
  const min = Math.ceil(sleepTimeRemaining / 60);
  timerBadge.innerText = `${min}m`;
}

function updatePlaybackStatusUI() {
  // Update Shuffle Button Styling
  shuffleBtn.classList.remove('active');
  shuffleBtn.style.background = '';
  shuffleBtn.style.border = '';
  shuffleBtn.style.color = '';
  
  if (shuffleMode) {
    shuffleBtn.classList.add('active');
    shuffleBtn.style.background = 'color-mix(in srgb, var(--primary) 15%, transparent)';
    shuffleBtn.style.border = '1px solid var(--primary)';
    shuffleBtn.style.color = 'var(--primary)';
    shuffleBtn.title = "Shuffle: On";
  } else {
    shuffleBtn.title = "Shuffle: Off";
  }

  // Update Repeat Button Styling
  repeatBtn.classList.remove('active');
  repeatBtn.style.background = '';
  repeatBtn.style.border = '';
  repeatBtn.style.color = '';
  
  if (repeatMode === 0) {
    repeatBtn.title = "Repeat Mode: Off";
  } else if (repeatMode === 1) {
    repeatBtn.classList.add('active');
    repeatBtn.style.background = 'color-mix(in srgb, var(--primary) 15%, transparent)';
    repeatBtn.style.border = '1px solid var(--primary)';
    repeatBtn.style.color = 'var(--primary)';
    repeatBtn.title = "Repeat Mode: Single Track";
  } else if (repeatMode === 2) {
    repeatBtn.classList.add('active');
    repeatBtn.style.background = 'color-mix(in srgb, var(--accent) 15%, transparent)';
    repeatBtn.style.border = '1px solid var(--accent)';
    repeatBtn.style.color = 'var(--accent)';
    repeatBtn.title = "Repeat Mode: All Tracks";
  }

  // Update Status Text
  if (repeatStatus) {
    repeatStatus.className = 'repeat-status-text hidden';
    repeatStatus.innerText = '';

    if (shuffleMode && repeatMode === 0) {
      repeatStatus.classList.remove('hidden');
      repeatStatus.classList.add('mode-single');
      repeatStatus.innerText = 'Shuffle: Active';
    } else if (repeatMode === 1) {
      repeatStatus.classList.remove('hidden');
      repeatStatus.classList.add('mode-single');
      repeatStatus.innerText = 'Looping: Single Track';
    } else if (shuffleMode && repeatMode === 2) {
      repeatStatus.classList.remove('hidden');
      repeatStatus.classList.add('mode-all');
      repeatStatus.innerText = 'Shuffling & Looping Playlist';
    } else if (repeatMode === 2) {
      repeatStatus.classList.remove('hidden');
      repeatStatus.classList.add('mode-all');
      repeatStatus.innerText = 'Looping: Whole Playlist';
    }
  }
}

// Load configurations from storage
function loadSavedSettings() {
  // Volume
  const vol = localStorage.getItem('pulsar-volume');
  if (vol !== null) {
    volumeSlider.value = vol;
    audio.volume = vol / 100;
    if (parseInt(vol) === 0) {
      isMuted = true;
      volumeIconHigh.classList.add('hidden');
      volumeIconMute.classList.remove('hidden');
    }
  } else {
    audio.volume = 0.8;
  }
  
  // Theme
  const theme = localStorage.getItem('pulsar-theme') || 'obsidian';
  setTheme(theme);
  
  // Shuffle
  const shuf = localStorage.getItem('pulsar-shuffle');
  if (shuf === '1') {
    shuffleMode = true;
  }
  
  // Repeat
  const rep = localStorage.getItem('pulsar-repeat');
  if (rep !== null) {
    repeatMode = parseInt(rep);
  }
  updatePlaybackStatusUI();
  
  // EQ
  const bass = localStorage.getItem('pulsar-eq-bass');
  if (bass !== null) {
    eqBass.value = bass;
    bassVal.innerText = `${bass > 0 ? '+' : ''}${bass}dB`;
  }
  const mid = localStorage.getItem('pulsar-eq-mid');
  if (mid !== null) {
    eqMid.value = mid;
    midVal.innerText = `${mid > 0 ? '+' : ''}${mid}dB`;
  }
  const treble = localStorage.getItem('pulsar-eq-treble');
  if (treble !== null) {
    eqTreble.value = treble;
    trebleVal.innerText = `${treble > 0 ? '+' : ''}${treble}dB`;
  }
}

// ----------------------------------------------------
// TRACK RENAMING HELPERS (DB & STATE UPDATE)
// ----------------------------------------------------

function updateTrackInDB(id, newName, newArtist) {
  return new Promise((resolve, reject) => {
    if (!db) {
      reject('DB not initialized');
      return;
    }
    
    const transaction = db.transaction(['tracks'], 'readwrite');
    const store = transaction.objectStore('tracks');
    
    const getRequest = store.get(id);
    getRequest.onsuccess = () => {
      const track = getRequest.result;
      if (track) {
        track.name = newName;
        track.artist = newArtist;
        
        const putRequest = store.put(track);
        putRequest.onsuccess = () => {
          resolve();
        };
        putRequest.onerror = (e) => {
          reject(e.target.error);
        };
      } else {
        reject('Track not found');
      }
    };
    
    getRequest.onerror = (e) => {
      reject(e.target.error);
    };
  });
}

function renameTrack(index, newName, newArtist) {
  if (index === null || index < 0 || index >= playlist.length) return;
  
  const track = playlist[index];
  track.name = newName;
  track.artist = newArtist;
  
  // Update UI immediately if it's the currently playing track
  if (index === currentTrackIndex) {
    trackTitle.innerText = newName;
    trackArtist.innerText = newArtist;
    
    if (newName.length > 25) {
      trackTitle.classList.add('marquee');
    } else {
      trackTitle.classList.remove('marquee');
    }
    
    updateMediaSession();
  }
  
  buildSongListUI();
  
  if (!track.isDemo) {
    updateTrackInDB(track.id, newName, newArtist)
      .then(() => {
        console.log('Track updated successfully in DB!');
      })
      .catch(err => {
        console.error('Failed to update track in DB:', err);
      });
  }
}

// ----------------------------------------------------
// MEDIA SESSION API (HEADPHONE & MEDIA KEYS CONTROLS)
// ----------------------------------------------------

function initMediaSessionHandlers() {
  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('play', () => {
      playTrack();
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      pauseTrack();
    });
    navigator.mediaSession.setActionHandler('previoustrack', () => {
      prevTrack();
    });
    navigator.mediaSession.setActionHandler('nexttrack', () => {
      nextTrack();
    });
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (playlist.length === 0) return;
      const track = playlist[currentTrackIndex];
      if (track && audio.duration) {
        const totalSecs = durationToSeconds(track.duration);
        const cStart = track.clipStart !== undefined ? track.clipStart : 0;
        const cEnd = track.clipEnd !== undefined ? track.clipEnd : totalSecs;
        
        let targetTime = details.seekTime;
        if (targetTime < cStart) targetTime = cStart;
        if (targetTime > cEnd) targetTime = cEnd;
        
        audio.currentTime = targetTime;
      }
    });
  }
}

function updateMediaSession() {
  if ('mediaSession' in navigator && playlist.length > 0) {
    const track = playlist[currentTrackIndex];
    
    const artworkUrl = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL)
      ? chrome.runtime.getURL('icons/icon128.png')
      : 'icons/icon128.png';
      
    const metadataConfig = {
      title: track.name,
      artist: track.artist,
      album: 'Pulsar Library',
      artwork: [
        { src: artworkUrl, sizes: '128x128', type: 'image/png' }
      ]
    };
    
    if (track.albumArt && currentArtUrl) {
      metadataConfig.artwork.unshift({
        src: currentArtUrl,
        sizes: '512x512',
        type: 'image/png'
      });
    }
    
    navigator.mediaSession.metadata = new MediaMetadata(metadataConfig);
  }
}
