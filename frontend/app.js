const TOKEN_KEY = "senxxx_token";
const AGE_KEY = "senxxx_age_verified";
const CLIENT_ID_KEY = "senxxx_client_id";
const VISITOR_ID_KEY = "senxxx_visitor_id";
const SESSION_HIT_KEY = "senxxx_session_counted";
const API_BASE = String(window.SENXXX_API_BASE || "").replace(/\/+$/, "");

function apiUrl(path) {
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
}

function mediaUrl(path) {
  if (!path) return "";
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  if (API_BASE && path.startsWith("/uploads/")) return `${API_BASE}${path}`;
  return path.startsWith("/") && API_BASE ? `${API_BASE}${path}` : path;
}

function getOrCreateClientId() {
  let id = sessionStorage.getItem(CLIENT_ID_KEY);
  if (!id) {
    id = `c_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(CLIENT_ID_KEY, id);
  }
  return id;
}

function getOrCreateVisitorId() {
  let id = localStorage.getItem(VISITOR_ID_KEY);
  if (!id) {
    id = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(VISITOR_ID_KEY, id);
  }
  return id;
}

const state = {
  q: "",
  category: "All",
  tag: "",
  quality: "",
  sort: "trending",
  view: "browse",
  user: null,
  token: localStorage.getItem(TOKEN_KEY) || "",
  clientId: getOrCreateClientId(),
  visitorId: getOrCreateVisitorId(),
  pendingAfterAuth: null,
  detectedDuration: "00:30",
  detectedDurationSeconds: 30,
  activeLiveRoom: null,
  liveCategory: "All",
  localStream: null,
  dynamicCategories: [],
  dynamicTags: [],
  likedIds: new Set(JSON.parse(localStorage.getItem("senxxx_likes") || "[]")),
};

const els = {
  ageGateOverlay: document.getElementById("ageGateOverlay"),
  exitScreen: document.getElementById("exitScreen"),
  ageEnterBtn: document.getElementById("ageEnterBtn"),
  ageExitBtn: document.getElementById("ageExitBtn"),
  ageReenterBtn: document.getElementById("ageReenterBtn"),
  sidebar: document.getElementById("sidebar"),
  sidebarBackdrop: document.getElementById("sidebarBackdrop"),
  menuToggle: document.getElementById("menuToggle"),
  brandLink: document.getElementById("brandLink"),
  searchForm: document.getElementById("searchForm"),
  searchInput: document.getElementById("searchInput"),
  clearSearchBtn: document.getElementById("clearSearchBtn"),
  headerLiveBtn: document.getElementById("headerLiveBtn"),
  openUploadBtn: document.getElementById("openUploadBtn"),
  utilityUploadLink: document.getElementById("utilityUploadLink"),
  authGuestActions: document.getElementById("authGuestActions"),
  openLoginBtn: document.getElementById("openLoginBtn"),
  openSignupBtn: document.getElementById("openSignupBtn"),
  avatarFallbackBtn: document.getElementById("avatarFallbackBtn"),
  authUserMenu: document.getElementById("authUserMenu"),
  myUploadsBtn: document.getElementById("myUploadsBtn"),
  userAvatar: document.getElementById("userAvatar"),
  userNameLabel: document.getElementById("userNameLabel"),
  logoutBtn: document.getElementById("logoutBtn"),
  topOnlineCount: document.getElementById("topOnlineCount"),
  sidebarLiveCamsBtn: document.getElementById("sidebarLiveCamsBtn"),
  liveRoomCountBadge: document.getElementById("liveRoomCountBadge"),
  sidebarOnlineCount: document.getElementById("sidebarOnlineCount"),
  sidebarOnlineList: document.getElementById("sidebarOnlineList"),
  utilityVisitorCounter: document.getElementById("utilityVisitorCounter"),
  visitorStatsBadge: document.getElementById("visitorStatsBadge"),
  sidebarTotalVisits: document.getElementById("sidebarTotalVisits"),
  sidebarUniqueVisitors: document.getElementById("sidebarUniqueVisitors"),
  sidebarOnlineNow: document.getElementById("sidebarOnlineNow"),
  homeCategoryChips: document.getElementById("homeCategoryChips"),
  scrollPillsRight: document.getElementById("scrollPillsRight"),
  userCategoryBanner: document.getElementById("userCategoryBanner"),
  categoryList: document.getElementById("categoryList"),
  sortNav: document.getElementById("sortNav"),
  qualityPills: document.getElementById("qualityPills"),
  clearFiltersBtn: document.getElementById("clearFiltersBtn"),
  feedTitle: document.getElementById("feedTitle"),
  feedSubtitle: document.getElementById("feedSubtitle"),
  sortSelect: document.getElementById("sortSelect"),
  videoGrid: document.getElementById("videoGrid"),
  emptyState: document.getElementById("emptyState"),
  emptyUploadBtn: document.getElementById("emptyUploadBtn"),
  emptyLiveBtn: document.getElementById("emptyLiveBtn"),
  emptyResetBtn: document.getElementById("emptyResetBtn"),
  browseView: document.getElementById("browseView"),
  liveCamsView: document.getElementById("liveCamsView"),
  watchView: document.getElementById("watchView"),
  liveCategoryFilter: document.getElementById("liveCategoryFilter"),
  goLiveBtn: document.getElementById("goLiveBtn"),
  endLiveBtn: document.getElementById("endLiveBtn"),
  liveLocalVideo: document.getElementById("liveLocalVideo"),
  liveBroadcastPoster: document.getElementById("liveBroadcastPoster"),
  liveStageTitle: document.getElementById("liveStageTitle"),
  liveStageSubtitle: document.getElementById("liveStageSubtitle"),
  livePlayerPill: document.getElementById("livePlayerPill"),
  liveRoomBar: document.getElementById("liveRoomBar"),
  activeRoomHost: document.getElementById("activeRoomHost"),
  activeRoomCat: document.getElementById("activeRoomCat"),
  leaveRoomBtn: document.getElementById("leaveRoomBtn"),
  liveRoomsGrid: document.getElementById("liveRoomsGrid"),
  liveEmptyState: document.getElementById("liveEmptyState"),
  liveOnlineCount: document.getElementById("liveOnlineCount"),
  liveOnlineList: document.getElementById("liveOnlineList"),
  chatRoomLabel: document.getElementById("chatRoomLabel"),
  chatMessages: document.getElementById("chatMessages"),
  chatForm: document.getElementById("chatForm"),
  chatInput: document.getElementById("chatInput"),
  watchLayout: document.getElementById("watchLayout"),
  backToBrowseBtn: document.getElementById("backToBrowseBtn"),
  watchBreadcrumb: document.getElementById("watchBreadcrumb"),
  videoPlayer: document.getElementById("videoPlayer"),
  videoFallbackNotice: document.getElementById("videoFallbackNotice"),
  seekBar: document.getElementById("seekBar"),
  playPauseBtn: document.getElementById("playPauseBtn"),
  skipBackBtn: document.getElementById("skipBackBtn"),
  skipFwdBtn: document.getElementById("skipFwdBtn"),
  muteBtn: document.getElementById("muteBtn"),
  volumeBar: document.getElementById("volumeBar"),
  timeDisplay: document.getElementById("timeDisplay"),
  speedSelect: document.getElementById("speedSelect"),
  playerQualityBadge: document.getElementById("playerQualityBadge"),
  theaterBtn: document.getElementById("theaterBtn"),
  fullscreenBtn: document.getElementById("fullscreenBtn"),
  playerStage: document.getElementById("playerStage"),
  watchTitle: document.getElementById("watchTitle"),
  watchStats: document.getElementById("watchStats"),
  likeBtn: document.getElementById("likeBtn"),
  likeCount: document.getElementById("likeCount"),
  shareBtn: document.getElementById("shareBtn"),
  ratingFill: document.getElementById("ratingFill"),
  ratingLabel: document.getElementById("ratingLabel"),
  creatorAvatar: document.getElementById("creatorAvatar"),
  watchCreator: document.getElementById("watchCreator"),
  filterByCreatorBtn: document.getElementById("filterByCreatorBtn"),
  watchDescription: document.getElementById("watchDescription"),
  watchTags: document.getElementById("watchTags"),
  relatedList: document.getElementById("relatedList"),
  authModal: document.getElementById("authModal"),
  tabLogin: document.getElementById("tabLogin"),
  tabSignup: document.getElementById("tabSignup"),
  closeAuthModalBtn: document.getElementById("closeAuthModalBtn"),
  authModalTitle: document.getElementById("authModalTitle"),
  authModalHint: document.getElementById("authModalHint"),
  authError: document.getElementById("authError"),
  loginForm: document.getElementById("loginForm"),
  loginIdentifier: document.getElementById("loginIdentifier"),
  loginPassword: document.getElementById("loginPassword"),
  signupForm: document.getElementById("signupForm"),
  signupUsername: document.getElementById("signupUsername"),
  signupEmail: document.getElementById("signupEmail"),
  signupCategory: document.getElementById("signupCategory"),
  signupPassword: document.getElementById("signupPassword"),
  signupConfirm: document.getElementById("signupConfirm"),
  goLiveModal: document.getElementById("goLiveModal"),
  closeGoLiveModalBtn: document.getElementById("closeGoLiveModalBtn"),
  goLiveError: document.getElementById("goLiveError"),
  goLiveForm: document.getElementById("goLiveForm"),
  liveTitleInput: document.getElementById("liveTitleInput"),
  liveCategoryInput: document.getElementById("liveCategoryInput"),
  useWebcamCheckbox: document.getElementById("useWebcamCheckbox"),
  uploadModal: document.getElementById("uploadModal"),
  closeUploadModalBtn: document.getElementById("closeUploadModalBtn"),
  cancelUploadBtn: document.getElementById("cancelUploadBtn"),
  uploadError: document.getElementById("uploadError"),
  uploadForm: document.getElementById("uploadForm"),
  videoDropzone: document.getElementById("videoDropzone"),
  uploadVideoFile: document.getElementById("uploadVideoFile"),
  uploadFileMeta: document.getElementById("uploadFileMeta"),
  uploadTitle: document.getElementById("uploadTitle"),
  uploadCategory: document.getElementById("uploadCategory"),
  uploadQuality: document.getElementById("uploadQuality"),
  uploadTags: document.getElementById("uploadTags"),
  uploadThumbFile: document.getElementById("uploadThumbFile"),
  uploadDescription: document.getElementById("uploadDescription"),
  uploadProgressWrap: document.getElementById("uploadProgressWrap"),
  uploadProgressFill: document.getElementById("uploadProgressFill"),
  uploadProgressText: document.getElementById("uploadProgressText"),
  submitUploadBtn: document.getElementById("submitUploadBtn"),
  toast: document.getElementById("toast"),
};

let toastTimer = null;
let searchDebounce = null;
let livePollTimer = null;

function initAgeGate() {
  const verified = localStorage.getItem(AGE_KEY) === "true";
  els.ageGateOverlay.classList.toggle("hidden", verified);

  els.ageEnterBtn.addEventListener("click", () => {
    localStorage.setItem(AGE_KEY, "true");
    els.ageGateOverlay.classList.add("hidden");
    els.exitScreen.classList.add("hidden");
  });

  els.ageExitBtn.addEventListener("click", () => {
    localStorage.removeItem(AGE_KEY);
    els.ageGateOverlay.classList.add("hidden");
    els.exitScreen.classList.remove("hidden");
  });

  els.ageReenterBtn.addEventListener("click", () => {
    els.exitScreen.classList.add("hidden");
    els.ageGateOverlay.classList.remove("hidden");
  });
}

function formatViews(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "00:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 2600);
}

function saveLikes() {
  localStorage.setItem("senxxx_likes", JSON.stringify([...state.likedIds]));
}

async function fetchJson(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (state.token && !headers.Authorization) {
    headers.Authorization = `Bearer ${state.token}`;
  }
  const res = await fetch(apiUrl(url), { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || `HTTP ${res.status}`);
  }
  return data;
}

function setSession(token, user) {
  state.token = token || "";
  state.user = user || null;
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
  renderAuthHeader();
  loadFacets();
  pingPresence();
}

function renderAuthHeader() {
  if (state.user) {
    els.authGuestActions.classList.add("hidden");
    els.authUserMenu.classList.remove("hidden");
    els.userAvatar.textContent = state.user.username.slice(0, 1).toUpperCase();
    els.userNameLabel.textContent = state.user.username;
    if (state.user.category) {
      els.userCategoryBanner.textContent = `Your Category: ${state.user.category}`;
      els.userCategoryBanner.classList.remove("hidden");
    } else {
      els.userCategoryBanner.classList.add("hidden");
    }
  } else {
    els.authGuestActions.classList.remove("hidden");
    els.authUserMenu.classList.add("hidden");
    els.userCategoryBanner.classList.add("hidden");
  }
}

async function restoreSession() {
  if (!state.token) {
    renderAuthHeader();
    return;
  }
  try {
    const data = await fetchJson("/api/auth/me");
    setSession(state.token, data.user);
  } catch {
    setSession("", null);
  }
}

function renderOnlineUsers(users) {
  const renderInto = (container) => {
    container.innerHTML = "";
    users.forEach((u) => {
      const li = document.createElement("li");
      li.className = "online-user-row";
      const nameWrap = document.createElement("span");
      nameWrap.className = "online-user-name";
      const dot = document.createElement("span");
      dot.className = "online-dot";
      const txt = document.createElement("span");
      txt.textContent = u.name;
      nameWrap.append(dot, txt);

      const cat = document.createElement("span");
      cat.className = "online-user-cat";
      cat.textContent = u.category;

      li.append(nameWrap, cat);
      container.appendChild(li);
    });
  };

  const countStr = String(users.length);
  els.topOnlineCount.textContent = countStr;
  els.sidebarOnlineCount.textContent = countStr;
  els.liveOnlineCount.textContent = countStr;
  els.sidebarOnlineNow.textContent = countStr;
  renderInto(els.sidebarOnlineList);
  renderInto(els.liveOnlineList);
}

function renderVisitorStats(stats) {
  const total = Number(stats.totalVisits || 0);
  const unique = Number(stats.uniqueVisitors || 0);
  const online = Number(stats.onlineNow || 0);
  els.utilityVisitorCounter.textContent = `VISITORS: ${total.toLocaleString()}`;
  els.visitorStatsBadge.textContent = `${total.toLocaleString()} visit${total === 1 ? "" : "s"} · ${unique.toLocaleString()} unique`;
  els.sidebarTotalVisits.textContent = total.toLocaleString();
  els.sidebarUniqueVisitors.textContent = unique.toLocaleString();
  els.sidebarOnlineNow.textContent = online.toLocaleString();
}

async function recordVisitorHit() {
  try {
    const isNewSession = sessionStorage.getItem(SESSION_HIT_KEY) !== "true";
    const data = await fetchJson("/api/visitors/hit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitorId: state.visitorId, isNewSession }),
    });
    sessionStorage.setItem(SESSION_HIT_KEY, "true");
    renderVisitorStats(data);
  } catch {
    // ignore background visitor errors
  }
}

async function refreshVisitorStats() {
  try {
    const data = await fetchJson("/api/visitors");
    renderVisitorStats(data);
  } catch {
    // ignore background visitor errors
  }
}

async function pingPresence() {
  try {
    const status = state.activeLiveRoom
      ? "Streaming Live"
      : state.view === "live"
      ? "In Live Cams"
      : "Browsing";
    const data = await fetchJson("/api/presence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: state.clientId, status }),
    });
    renderOnlineUsers(data.users || []);
  } catch {
    // ignore background presence errors
  }
}

function renderHomePillStrip() {
  els.homeCategoryChips.innerHTML = "";
  const hasAny = state.dynamicCategories.length > 0 || state.dynamicTags.length > 0;
  if (!hasAny) {
    const hint = document.createElement("span");
    hint.className = "feed-subtitle";
    hint.textContent = "No categories yet — create an account or upload a video to add categories.";
    els.homeCategoryChips.appendChild(hint);
    return;
  }

  const allBtn = document.createElement("button");
  allBtn.type = "button";
  allBtn.className = `tag-chip ${state.category === "All" && !state.tag ? "active" : ""}`;
  allBtn.textContent = "All";
  allBtn.addEventListener("click", () => {
    state.tag = "";
    selectCategory("All");
  });
  els.homeCategoryChips.appendChild(allBtn);

  state.dynamicCategories.forEach((cat) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `tag-chip ${state.category === cat.name ? "active" : ""}`;
    btn.textContent = cat.count > 0 ? `${cat.name} (${cat.count})` : cat.name;
    btn.addEventListener("click", () => {
      state.tag = "";
      selectCategory(cat.name);
    });
    els.homeCategoryChips.appendChild(btn);
  });

  state.dynamicTags.forEach((tag) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `tag-chip ${state.tag === tag.name ? "active" : ""}`;
    btn.textContent = tag.name;
    btn.addEventListener("click", () => {
      state.tag = state.tag === tag.name ? "" : tag.name;
      syncActiveControls();
      loadVideos();
    });
    els.homeCategoryChips.appendChild(btn);
  });
}

function openDrawer() {
  els.sidebar.classList.add("open");
  els.sidebarBackdrop.classList.remove("hidden");
}

function closeDrawer() {
  els.sidebar.classList.remove("open");
  els.sidebarBackdrop.classList.add("hidden");
}

function openAuthModal(tab = "login", hint = "") {
  switchAuthTab(tab);
  els.authError.classList.add("hidden");
  if (hint) {
    els.authModalHint.textContent = hint;
    els.authModalHint.classList.remove("hidden");
  } else {
    els.authModalHint.classList.add("hidden");
  }
  els.authModal.classList.remove("hidden");
  if (tab === "login") {
    els.loginIdentifier.focus();
  } else {
    els.signupUsername.focus();
  }
}

function closeAuthModal() {
  els.authModal.classList.add("hidden");
  state.pendingAfterAuth = null;
}

function switchAuthTab(tab) {
  const isLogin = tab === "login";
  els.tabLogin.classList.toggle("active", isLogin);
  els.tabSignup.classList.toggle("active", !isLogin);
  els.loginForm.classList.toggle("hidden", !isLogin);
  els.signupForm.classList.toggle("hidden", isLogin);
  els.authModalTitle.textContent = isLogin ? "Log in to senxxx" : "Create your senxxx account";
  els.authError.classList.add("hidden");
}

function showAuthError(msg) {
  els.authError.textContent = msg;
  els.authError.classList.remove("hidden");
}

function openUploadModal() {
  if (!state.user) {
    state.pendingAfterAuth = () => openUploadModal();
    openAuthModal("login", "Log in or create an account to upload videos.");
    return;
  }
  if (state.user.category && !els.uploadCategory.value.trim()) {
    els.uploadCategory.value = state.user.category;
  }
  els.uploadError.classList.add("hidden");
  els.uploadProgressWrap.classList.add("hidden");
  els.uploadProgressFill.style.width = "0%";
  els.submitUploadBtn.disabled = false;
  els.uploadModal.classList.remove("hidden");
}

function closeUploadModal() {
  els.uploadModal.classList.add("hidden");
}

function showUploadError(msg) {
  els.uploadError.textContent = msg;
  els.uploadError.classList.remove("hidden");
}

function openGoLiveModal() {
  if (!state.user) {
    state.pendingAfterAuth = () => openGoLiveModal();
    openAuthModal("login", "Log in or create an account to start a live cam stream.");
    return;
  }
  if (state.user.category && !els.liveCategoryInput.value.trim()) {
    els.liveCategoryInput.value = state.user.category;
  }
  els.goLiveError.classList.add("hidden");
  els.goLiveModal.classList.remove("hidden");
  els.liveTitleInput.focus();
}

function closeGoLiveModal() {
  els.goLiveModal.classList.add("hidden");
}

function inspectSelectedVideo(file) {
  if (!file) return;
  els.uploadFileMeta.textContent = `${file.name} (${formatBytes(file.size)})`;
  if (!els.uploadTitle.value.trim()) {
    els.uploadTitle.value = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
  }
  const objectUrl = URL.createObjectURL(file);
  const probe = document.createElement("video");
  probe.preload = "metadata";
  probe.src = objectUrl;
  probe.onloadedmetadata = () => {
    const dur = Math.max(1, Math.round(probe.duration || 30));
    state.detectedDurationSeconds = dur;
    state.detectedDuration = formatTime(dur);
    if (probe.videoWidth >= 3840 || probe.videoHeight >= 2160) {
      els.uploadQuality.value = "4K";
    } else if (probe.videoWidth >= 1920 || probe.videoHeight >= 1080) {
      els.uploadQuality.value = "1080p";
    } else {
      els.uploadQuality.value = "HD";
    }
    URL.revokeObjectURL(objectUrl);
  };
  probe.onerror = () => URL.revokeObjectURL(objectUrl);
}

function uploadBinaryWithProgress(url, file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", apiUrl(url));
    xhr.setRequestHeader("Authorization", `Bearer ${state.token}`);
    xhr.setRequestHeader("X-File-Name", file.name);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };
    xhr.onload = () => {
      let data = {};
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch {
        // ignore
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
      } else {
        reject(new Error(data.detail || `Upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error("Network error while uploading"));
    xhr.send(file);
  });
}

function hasActiveFilters() {
  return Boolean(state.q || (state.category && state.category !== "All") || state.tag || state.quality);
}

function resetFilters() {
  state.q = "";
  state.category = "All";
  state.tag = "";
  state.quality = "";
  state.sort = "trending";
  els.searchInput.value = "";
  els.clearSearchBtn.classList.add("hidden");
  els.sortSelect.value = "trending";
  syncActiveControls();
  loadVideos();
}

function syncActiveControls() {
  document.querySelectorAll("#categoryList .sidebar-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.category === state.category);
  });
  document.querySelectorAll("#sortNav .sidebar-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.sort === state.sort);
  });
  document.querySelectorAll("#qualityPills .q-pill").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.quality === state.quality);
  });
  document.querySelectorAll(".subnav-tab").forEach((btn) => {
    const tab = btn.dataset.tab;
    const active =
      (tab === "live" && state.view === "live") ||
      (state.view === "browse" &&
        ((tab === "home" && !hasActiveFilters()) ||
          (tab === "videos" && hasActiveFilters() && state.category === "All") ||
          (tab === "categories" && state.category !== "All")));
    btn.classList.toggle("active", active);
  });
  els.sidebarLiveCamsBtn.classList.toggle("active", state.view === "live");
  els.sortSelect.value = state.sort;
  els.clearFiltersBtn.classList.toggle("hidden", !hasActiveFilters());
  renderHomePillStrip();
}

function updateFeedHeading(total) {
  const parts = [];
  if (state.q) parts.push(`Search: "${state.q}"`);
  if (state.category && state.category !== "All") parts.push(state.category);
  if (state.tag) parts.push(`#${state.tag}`);
  if (state.quality) parts.push(state.quality);

  const sortLabels = {
    trending: "Hot Videos",
    views: "Most Viewed Videos",
    rating: "Top Rated Videos",
    recent: "Newest Uploads",
  };

  els.feedTitle.textContent = parts.length ? parts.join(" · ") : sortLabels[state.sort] || "Hot Videos";
  els.feedSubtitle.textContent = `${total} video${total === 1 ? "" : "s"}`;
}

function createVideoCard(video) {
  const card = document.createElement("article");
  card.className = "video-card";
  card.tabIndex = 0;

  const is4k = video.quality === "4K";
  card.innerHTML = `
    <div class="thumb-wrap">
      <img src="${mediaUrl(video.thumbnail)}" alt="" loading="lazy" />
      <span class="badge-quality ${is4k ? "is-4k" : ""}">${video.quality}</span>
      <span class="badge-duration">${video.duration}</span>
    </div>
    <div class="card-info-top">
      <div class="card-creator">
        <span class="creator-text"></span>
        ${video.creatorVerified ? '<span class="verified-dot" title="Verified">&#10003;</span>' : ""}
      </div>
      <div class="card-views">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
          <path d="M12 5C7 5 2.73 8.11 1 12.5 2.73 16.89 7 20 12 20s9.27-3.11 11-7.5C21.27 8.11 17 5 12 5zm0 12a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9zm0-7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/>
        </svg>
        <span>${formatViews(video.views)}</span>
      </div>
    </div>
    <div class="card-title-row">
      <h3 class="card-title"></h3>
      <span class="card-kebab" aria-hidden="true">&#8942;</span>
    </div>
  `;

  card.querySelector("img").alt = video.title;
  card.querySelector(".card-title").textContent = video.title;
  card.querySelector(".creator-text").textContent = video.creator;

  const openVideo = () => {
    window.location.hash = `#/watch/${encodeURIComponent(video.id)}`;
  };
  card.addEventListener("click", openVideo);
  card.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openVideo();
    }
  });

  return card;
}

async function loadFacets() {
  const [catData, tagData] = await Promise.all([
    fetchJson("/api/categories"),
    fetchJson("/api/tags"),
  ]);

  state.dynamicCategories = catData.items || [];
  state.dynamicTags = tagData.items || [];

  els.categoryList.innerHTML = "";
  const allLi = document.createElement("li");
  const allBtn = document.createElement("button");
  allBtn.className = "sidebar-item active";
  allBtn.dataset.category = "All";
  allBtn.innerHTML = `<span>All Categories</span><span class="cat-count">${catData.total}</span>`;
  allBtn.addEventListener("click", () => selectCategory("All"));
  allLi.appendChild(allBtn);
  els.categoryList.appendChild(allLi);

  state.dynamicCategories.forEach((cat) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.className = "sidebar-item";
    btn.dataset.category = cat.name;
    btn.innerHTML = `<span></span><span class="cat-count">${cat.count}</span>`;
    btn.firstChild.textContent = cat.name;
    btn.addEventListener("click", () => selectCategory(cat.name));
    li.appendChild(btn);
    els.categoryList.appendChild(li);
  });

  syncActiveControls();
}

function selectCategory(catName) {
  state.category = catName;
  if (window.location.hash !== "#/") {
    window.location.hash = "#/";
  }
  closeDrawer();
  syncActiveControls();
  loadVideos();
}

async function loadVideos() {
  const params = new URLSearchParams({
    q: state.q,
    category: state.category === "All" ? "" : state.category,
    tag: state.tag,
    quality: state.quality,
    sort: state.sort,
  });

  const data = await fetchJson(`/api/videos?${params.toString()}`);
  updateFeedHeading(data.total);
  els.videoGrid.innerHTML = "";

  if (!data.items.length) {
    els.emptyState.classList.remove("hidden");
    els.emptyResetBtn.classList.toggle("hidden", !hasActiveFilters());
    return;
  }
  els.emptyState.classList.add("hidden");
  data.items.forEach((video) => els.videoGrid.appendChild(createVideoCard(video)));
}

function showBrowseView() {
  state.view = "browse";
  els.videoPlayer.pause();
  els.watchView.classList.add("hidden");
  els.liveCamsView.classList.add("hidden");
  els.browseView.classList.remove("hidden");
  syncActiveControls();
}

function showLiveCamsView() {
  state.view = "live";
  els.videoPlayer.pause();
  els.browseView.classList.add("hidden");
  els.watchView.classList.add("hidden");
  els.liveCamsView.classList.remove("hidden");
  syncActiveControls();
  refreshLiveData();
}

function enterLiveRoom(room) {
  state.activeLiveRoom = room;
  els.liveStageTitle.textContent = room.title;
  els.liveStageSubtitle.textContent = `Hosted by ${room.host} · ${room.category} · Started ${room.startedAt}`;
  els.livePlayerPill.classList.remove("hidden");
  els.liveRoomBar.classList.remove("hidden");
  els.activeRoomHost.textContent = `${room.host} — ${room.title}`;
  els.activeRoomCat.textContent = room.category;
  els.chatRoomLabel.textContent = `Room: ${room.host} (${room.category})`;

  const isHost = state.user && state.user.id === room.hostId;
  els.endLiveBtn.classList.toggle("hidden", !isHost);
  if (isHost && state.localStream) {
    els.liveLocalVideo.srcObject = state.localStream;
    els.liveLocalVideo.classList.remove("hidden");
    els.liveBroadcastPoster.classList.add("hidden");
  } else {
    els.liveLocalVideo.classList.add("hidden");
    els.liveBroadcastPoster.classList.remove("hidden");
  }
  refreshLiveChat();
}

function leaveLiveRoom() {
  state.activeLiveRoom = null;
  els.liveStageTitle.textContent = "Live Cams Lobby";
  els.liveStageSubtitle.textContent = 'Select a live room below or click "Go Live" to start broadcasting.';
  els.livePlayerPill.classList.add("hidden");
  els.liveRoomBar.classList.add("hidden");
  els.liveLocalVideo.classList.add("hidden");
  els.liveBroadcastPoster.classList.remove("hidden");
  els.chatRoomLabel.textContent = "Room: Lobby";
  refreshLiveChat();
}

function syncLiveCategoryFilter(rooms) {
  const prev = els.liveCategoryFilter.value || "All";
  const cats = [...new Set(rooms.map((r) => r.category).filter(Boolean))].sort();
  els.liveCategoryFilter.innerHTML = '<option value="All">All Cam Categories</option>';
  cats.forEach((cat) => {
    const opt = document.createElement("option");
    opt.value = cat;
    opt.textContent = cat;
    els.liveCategoryFilter.appendChild(opt);
  });
  els.liveCategoryFilter.value = cats.includes(prev) ? prev : "All";
}

async function refreshLiveRooms() {
  const allData = await fetchJson("/api/live/rooms");
  syncLiveCategoryFilter(allData.items || []);

  const qs = state.liveCategory && state.liveCategory !== "All"
    ? `?category=${encodeURIComponent(state.liveCategory)}`
    : "";
  const data = qs ? await fetchJson(`/api/live/rooms${qs}`) : allData;
  els.liveRoomCountBadge.textContent = String(allData.total);

  els.liveRoomsGrid.innerHTML = "";
  if (!data.items.length) {
    els.liveEmptyState.classList.remove("hidden");
  } else {
    els.liveEmptyState.classList.add("hidden");
    data.items.forEach((room) => {
      const card = document.createElement("article");
      card.className = "live-room-card";
      card.innerHTML = `
        <div class="live-room-thumb">
          <span class="live-pill"><span class="live-dot"></span> LIVE</span>
          <span></span>
        </div>
        <div class="live-room-body">
          <h3 class="live-room-title"></h3>
          <div class="live-room-meta"></div>
        </div>
      `;
      card.querySelector(".live-room-thumb span:last-child").textContent = room.category.toUpperCase();
      card.querySelector(".live-room-title").textContent = room.title;
      card.querySelector(".live-room-meta").textContent = `${room.host} · ${room.category} · ${room.startedAt}`;
      card.addEventListener("click", () => enterLiveRoom(room));
      els.liveRoomsGrid.appendChild(card);
    });
  }

  const myRoom = state.user && allData.items.find((r) => r.hostId === state.user.id);
  els.endLiveBtn.classList.toggle("hidden", !myRoom);
}

async function refreshLiveChat() {
  const roomId = state.activeLiveRoom ? state.activeLiveRoom.id : "lobby";
  const data = await fetchJson(`/api/live/chat?roomId=${encodeURIComponent(roomId)}`);
  const wasAtBottom =
    els.chatMessages.scrollHeight - els.chatMessages.scrollTop - els.chatMessages.clientHeight < 40;

  els.chatMessages.innerHTML = "";
  if (!data.items.length) {
    const empty = document.createElement("div");
    empty.className = "chat-hint";
    empty.textContent = "No messages yet. Say hello in live chat!";
    els.chatMessages.appendChild(empty);
    return;
  }

  data.items.forEach((m) => {
    const row = document.createElement("div");
    row.className = "chat-msg";
    const t = document.createElement("span");
    t.className = "chat-time";
    t.textContent = `[${m.sentAt}]`;
    const s = document.createElement("span");
    s.className = "chat-sender";
    s.textContent = `${m.sender}:`;
    const txt = document.createElement("span");
    txt.textContent = m.text;
    row.append(t, s, txt);
    els.chatMessages.appendChild(row);
  });

  if (wasAtBottom) {
    els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
  }
}

async function refreshLiveData() {
  await Promise.all([refreshLiveRooms(), refreshLiveChat(), pingPresence()]);
}

function updateLikeButton(video) {
  const liked = state.likedIds.has(video.id);
  const count = video.likes + (liked ? 1 : 0);
  els.likeBtn.classList.toggle("liked", liked);
  els.likeCount.textContent = formatViews(count);
}

async function openWatchView(videoId) {
  const data = await fetchJson(`/api/videos/${encodeURIComponent(videoId)}`);
  const { video, related } = data;
  state.currentVideo = video;
  state.view = "watch";

  els.browseView.classList.add("hidden");
  els.liveCamsView.classList.add("hidden");
  els.watchView.classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });

  els.watchBreadcrumb.textContent = `${video.category} / ${video.title}`;
  els.watchTitle.textContent = video.title;
  els.watchStats.textContent = `${formatViews(video.views)} views · Uploaded ${video.uploadedAt} · ${video.quality}`;
  els.ratingFill.style.width = `${video.rating}%`;
  els.ratingLabel.textContent = `${video.rating}% approval`;
  els.creatorAvatar.textContent = video.creator.slice(0, 1).toUpperCase();
  els.watchCreator.textContent = video.creator + (video.creatorVerified ? " ✓" : "");
  els.watchDescription.textContent = video.description;
  els.playerQualityBadge.textContent = video.quality;

  updateLikeButton(video);

  els.watchTags.innerHTML = "";
  const catChip = document.createElement("button");
  catChip.className = "tag-chip active";
  catChip.textContent = video.category;
  catChip.addEventListener("click", () => selectCategory(video.category));
  els.watchTags.appendChild(catChip);

  video.tags.forEach((tag) => {
    const chip = document.createElement("button");
    chip.className = "tag-chip";
    chip.textContent = `#${tag}`;
    chip.addEventListener("click", () => {
      state.tag = tag;
      window.location.hash = "#/";
      syncActiveControls();
      loadVideos();
    });
    els.watchTags.appendChild(chip);
  });

  els.relatedList.innerHTML = "";
  related.forEach((item) => {
    const row = document.createElement("article");
    row.className = "related-card";
    row.innerHTML = `
      <div class="related-thumb">
        <img src="${mediaUrl(item.thumbnail)}" alt="" />
        <span class="badge-duration">${item.duration}</span>
      </div>
      <div>
        <h3 class="related-title"></h3>
        <div class="related-meta"></div>
        <div class="related-meta">${formatViews(item.views)} views · ${item.rating}%</div>
      </div>
    `;
    row.querySelector("img").alt = item.title;
    row.querySelector(".related-title").textContent = item.title;
    row.querySelector(".related-meta").textContent = item.creator;
    row.addEventListener("click", () => {
      window.location.hash = `#/watch/${encodeURIComponent(item.id)}`;
    });
    els.relatedList.appendChild(row);
  });

  els.videoFallbackNotice.classList.add("hidden");
  els.videoPlayer.poster = mediaUrl(video.thumbnail);
  els.videoPlayer.src = mediaUrl(video.videoUrl);
  els.videoPlayer.playbackRate = Number(els.speedSelect.value || 1);
  els.seekBar.value = 0;
  els.timeDisplay.textContent = `00:00 / ${video.duration}`;
  els.playPauseBtn.textContent = "Play";
}

function handleRoute() {
  const hash = window.location.hash || "#/";
  if (hash === "#/live") {
    showLiveCamsView();
  } else if (hash.startsWith("#/watch/")) {
    const id = decodeURIComponent(hash.slice("#/watch/".length));
    openWatchView(id).catch(() => {
      showToast("Video not found");
      window.location.hash = "#/";
    });
  } else {
    showBrowseView();
  }
}

function stopLocalStream() {
  if (state.localStream) {
    state.localStream.getTracks().forEach((t) => t.stop());
    state.localStream = null;
  }
  els.liveLocalVideo.srcObject = null;
  els.liveLocalVideo.classList.add("hidden");
  els.liveBroadcastPoster.classList.remove("hidden");
}

function handleTabNavigation(tab) {
  if (tab === "live") {
    window.location.hash = "#/live";
    return;
  }
  if (tab === "upload") {
    openUploadModal();
    return;
  }
  if (tab === "online") {
    openDrawer();
    return;
  }
  if (tab === "categories") {
    window.location.hash = "#/";
    openDrawer();
    return;
  }
  window.location.hash = "#/";
  resetFilters();
}

function bindEvents() {
  els.menuToggle.addEventListener("click", () => {
    if (els.sidebar.classList.contains("open")) {
      closeDrawer();
    } else {
      openDrawer();
    }
  });

  els.sidebarBackdrop.addEventListener("click", closeDrawer);
  els.brandLink.addEventListener("click", () => {
    window.location.hash = "#/";
    resetFilters();
  });

  document.querySelectorAll(".subnav-tab, .utility-link[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => handleTabNavigation(btn.dataset.tab));
  });

  els.headerLiveBtn.addEventListener("click", () => {
    window.location.hash = "#/live";
  });
  els.utilityUploadLink.addEventListener("click", openUploadModal);

  els.scrollPillsRight.addEventListener("click", () => {
    els.homeCategoryChips.scrollBy({ left: 260, behavior: "smooth" });
  });

  els.sidebarLiveCamsBtn.addEventListener("click", () => {
    closeDrawer();
    window.location.hash = "#/live";
  });

  els.emptyUploadBtn.addEventListener("click", openUploadModal);
  els.emptyLiveBtn.addEventListener("click", () => {
    window.location.hash = "#/live";
  });

  els.openLoginBtn.addEventListener("click", () => openAuthModal("login"));
  els.openSignupBtn.addEventListener("click", () => openAuthModal("signup"));
  els.avatarFallbackBtn.addEventListener("click", () => openAuthModal("login"));
  els.closeAuthModalBtn.addEventListener("click", closeAuthModal);
  els.tabLogin.addEventListener("click", () => switchAuthTab("login"));
  els.tabSignup.addEventListener("click", () => switchAuthTab("signup"));
  els.authModal.addEventListener("click", (e) => {
    if (e.target === els.authModal) closeAuthModal();
  });

  els.loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    els.authError.classList.add("hidden");
    try {
      const data = await fetchJson("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: els.loginIdentifier.value.trim(),
          password: els.loginPassword.value,
        }),
      });
      setSession(data.token, data.user);
      els.loginForm.reset();
      const next = state.pendingAfterAuth;
      closeAuthModal();
      showToast(`Signed in as ${data.user.username}`);
      if (next) next();
    } catch (err) {
      showAuthError(err.message);
    }
  });

  els.signupForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    els.authError.classList.add("hidden");
    if (els.signupPassword.value !== els.signupConfirm.value) {
      showAuthError("Passwords do not match");
      return;
    }
    const category = els.signupCategory.value.trim();
    if (category.length < 2) {
      showAuthError("Please enter a category name (at least 2 characters)");
      return;
    }
    try {
      const data = await fetchJson("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: els.signupUsername.value.trim(),
          email: els.signupEmail.value.trim(),
          category,
          password: els.signupPassword.value,
        }),
      });
      setSession(data.token, data.user);
      els.signupForm.reset();
      const next = state.pendingAfterAuth;
      closeAuthModal();
      showToast(`Welcome, ${data.user.username} (${data.user.category})!`);
      if (next) next();
    } catch (err) {
      showAuthError(err.message);
    }
  });

  els.logoutBtn.addEventListener("click", () => {
    stopLocalStream();
    setSession("", null);
    showToast("Logged out");
  });

  els.myUploadsBtn.addEventListener("click", () => {
    if (!state.user) return;
    state.q = state.user.username;
    els.searchInput.value = state.q;
    els.clearSearchBtn.classList.remove("hidden");
    window.location.hash = "#/";
    syncActiveControls();
    loadVideos();
  });

  // Live Cams & Chat events
  els.liveCategoryFilter.addEventListener("change", () => {
    state.liveCategory = els.liveCategoryFilter.value;
    refreshLiveRooms();
  });

  els.goLiveBtn.addEventListener("click", openGoLiveModal);
  els.closeGoLiveModalBtn.addEventListener("click", closeGoLiveModal);
  els.goLiveModal.addEventListener("click", (e) => {
    if (e.target === els.goLiveModal) closeGoLiveModal();
  });

  els.goLiveForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    els.goLiveError.classList.add("hidden");
    try {
      if (els.useWebcamCheckbox.checked && navigator.mediaDevices?.getUserMedia) {
        try {
          state.localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } catch {
          state.localStream = null;
          showToast("Camera unavailable — using Live Stage preview");
        }
      }
      const data = await fetchJson("/api/live/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: els.liveTitleInput.value.trim(),
          category: els.liveCategoryInput.value.trim(),
        }),
      });
      closeGoLiveModal();
      els.goLiveForm.reset();
      window.location.hash = "#/live";
      await loadFacets();
      await refreshLiveRooms();
      enterLiveRoom(data.room);
      showToast("You are now LIVE!");
    } catch (err) {
      els.goLiveError.textContent = err.message;
      els.goLiveError.classList.remove("hidden");
    }
  });

  els.endLiveBtn.addEventListener("click", async () => {
    if (!state.user) return;
    const rooms = await fetchJson("/api/live/rooms");
    const myRoom = rooms.items.find((r) => r.hostId === state.user.id);
    if (myRoom) {
      await fetchJson(`/api/live/rooms/${encodeURIComponent(myRoom.id)}`, { method: "DELETE" });
    }
    stopLocalStream();
    leaveLiveRoom();
    await loadFacets();
    await refreshLiveRooms();
    showToast("Live stream ended");
  });

  els.leaveRoomBtn.addEventListener("click", leaveLiveRoom);

  els.chatForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = els.chatInput.value.trim();
    if (!text) return;
    if (!state.user) {
      openAuthModal("login", "Log in or create an account to chat live.");
      return;
    }
    const roomId = state.activeLiveRoom ? state.activeLiveRoom.id : "lobby";
    try {
      await fetchJson("/api/live/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomId, text }),
      });
      els.chatInput.value = "";
      await refreshLiveChat();
      els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
    } catch (err) {
      showToast(err.message);
    }
  });

  // Upload events
  els.openUploadBtn.addEventListener("click", openUploadModal);
  els.closeUploadModalBtn.addEventListener("click", closeUploadModal);
  els.cancelUploadBtn.addEventListener("click", closeUploadModal);
  els.uploadModal.addEventListener("click", (e) => {
    if (e.target === els.uploadModal) closeUploadModal();
  });

  els.uploadVideoFile.addEventListener("change", () => {
    inspectSelectedVideo(els.uploadVideoFile.files?.[0]);
  });

  els.videoDropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    els.videoDropzone.classList.add("dragover");
  });
  els.videoDropzone.addEventListener("dragleave", () => {
    els.videoDropzone.classList.remove("dragover");
  });
  els.videoDropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    els.videoDropzone.classList.remove("dragover");
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      const dt = new DataTransfer();
      dt.items.add(file);
      els.uploadVideoFile.files = dt.files;
      inspectSelectedVideo(file);
    }
  });

  els.uploadForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    els.uploadError.classList.add("hidden");
    const videoFile = els.uploadVideoFile.files?.[0];
    if (!videoFile) {
      showUploadError("Please select a video file to upload.");
      return;
    }
    const category = els.uploadCategory.value.trim();
    if (category.length < 2) {
      showUploadError("Please enter a category name.");
      return;
    }

    els.submitUploadBtn.disabled = true;
    els.uploadProgressWrap.classList.remove("hidden");
    els.uploadProgressFill.style.width = "0%";
    els.uploadProgressText.textContent = "Uploading video 0%";

    try {
      const uploadedVideo = await uploadBinaryWithProgress("/api/uploads/video", videoFile, (pct) => {
        els.uploadProgressFill.style.width = `${pct}%`;
        els.uploadProgressText.textContent = `Uploading video ${pct}%`;
      });

      let thumbnailUrl = "";
      const thumbFile = els.uploadThumbFile.files?.[0];
      if (thumbFile) {
        els.uploadProgressText.textContent = "Uploading thumbnail...";
        const uploadedThumb = await uploadBinaryWithProgress("/api/uploads/thumbnail", thumbFile);
        thumbnailUrl = uploadedThumb.thumbnailUrl;
      }

      els.uploadProgressText.textContent = "Publishing video...";
      const tags = els.uploadTags.value
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      const created = await fetchJson("/api/videos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: els.uploadTitle.value.trim(),
          category,
          quality: els.uploadQuality.value,
          tags,
          description: els.uploadDescription.value.trim(),
          duration: state.detectedDuration,
          durationSeconds: state.detectedDurationSeconds,
          videoUrl: uploadedVideo.videoUrl,
          thumbnail: thumbnailUrl,
        }),
      });

      els.uploadForm.reset();
      els.uploadFileMeta.textContent = "MP4, WebM, MOV up to 250 MB";
      closeUploadModal();
      await loadFacets();
      await loadVideos();
      showToast("Video published!");
      window.location.hash = `#/watch/${encodeURIComponent(created.video.id)}`;
    } catch (err) {
      showUploadError(err.message);
    } finally {
      els.submitUploadBtn.disabled = false;
    }
  });

  els.searchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    state.q = els.searchInput.value.trim();
    if (window.location.hash !== "#/") {
      window.location.hash = "#/";
    }
    syncActiveControls();
    loadVideos();
  });

  els.searchInput.addEventListener("input", () => {
    els.clearSearchBtn.classList.toggle("hidden", !els.searchInput.value);
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      state.q = els.searchInput.value.trim();
      if (state.view === "browse") {
        syncActiveControls();
        loadVideos();
      }
    }, 180);
  });

  els.clearSearchBtn.addEventListener("click", () => {
    els.searchInput.value = "";
    els.clearSearchBtn.classList.add("hidden");
    state.q = "";
    syncActiveControls();
    loadVideos();
  });

  document.querySelectorAll("#sortNav .sidebar-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.sort = btn.dataset.sort;
      if (window.location.hash !== "#/") window.location.hash = "#/";
      closeDrawer();
      syncActiveControls();
      loadVideos();
    });
  });

  els.sortSelect.addEventListener("change", () => {
    state.sort = els.sortSelect.value;
    syncActiveControls();
    loadVideos();
  });

  document.querySelectorAll("#qualityPills .q-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.quality = btn.dataset.quality;
      if (window.location.hash !== "#/") window.location.hash = "#/";
      syncActiveControls();
      loadVideos();
    });
  });

  els.clearFiltersBtn.addEventListener("click", resetFilters);
  els.emptyResetBtn.addEventListener("click", resetFilters);

  els.backToBrowseBtn.addEventListener("click", () => {
    window.location.hash = "#/";
  });

  els.filterByCreatorBtn.addEventListener("click", () => {
    if (!state.currentVideo) return;
    state.q = state.currentVideo.creator;
    els.searchInput.value = state.q;
    els.clearSearchBtn.classList.remove("hidden");
    window.location.hash = "#/";
    syncActiveControls();
    loadVideos();
  });

  els.likeBtn.addEventListener("click", () => {
    if (!state.currentVideo) return;
    if (state.likedIds.has(state.currentVideo.id)) {
      state.likedIds.delete(state.currentVideo.id);
    } else {
      state.likedIds.add(state.currentVideo.id);
    }
    saveLikes();
    updateLikeButton(state.currentVideo);
  });

  els.shareBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast("Video link copied to clipboard");
    } catch {
      showToast("Copy link from address bar");
    }
  });

  const togglePlay = () => {
    if (els.videoPlayer.paused) {
      els.videoPlayer.play().catch(() => {
        els.videoFallbackNotice.classList.remove("hidden");
      });
    } else {
      els.videoPlayer.pause();
    }
  };

  els.playPauseBtn.addEventListener("click", togglePlay);
  els.videoPlayer.addEventListener("click", togglePlay);
  els.videoPlayer.addEventListener("play", () => {
    els.playPauseBtn.textContent = "Pause";
  });
  els.videoPlayer.addEventListener("pause", () => {
    els.playPauseBtn.textContent = "Play";
  });
  els.videoPlayer.addEventListener("error", () => {
    els.videoFallbackNotice.classList.remove("hidden");
  });
  els.videoPlayer.addEventListener("timeupdate", () => {
    const dur = els.videoPlayer.duration || state.currentVideo?.durationSeconds || 0;
    const cur = els.videoPlayer.currentTime || 0;
    els.seekBar.value = dur ? (cur / dur) * 100 : 0;
    els.timeDisplay.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
  });

  els.seekBar.addEventListener("input", () => {
    const dur = els.videoPlayer.duration;
    if (dur) {
      els.videoPlayer.currentTime = (Number(els.seekBar.value) / 100) * dur;
    }
  });

  els.skipBackBtn.addEventListener("click", () => {
    els.videoPlayer.currentTime = Math.max(0, els.videoPlayer.currentTime - 10);
  });
  els.skipFwdBtn.addEventListener("click", () => {
    els.videoPlayer.currentTime = Math.min(els.videoPlayer.duration || 9999, els.videoPlayer.currentTime + 10);
  });

  els.muteBtn.addEventListener("click", () => {
    els.videoPlayer.muted = !els.videoPlayer.muted;
    els.muteBtn.textContent = els.videoPlayer.muted ? "Unmute" : "Mute";
  });

  els.volumeBar.addEventListener("input", () => {
    els.videoPlayer.volume = Number(els.volumeBar.value);
    els.videoPlayer.muted = els.videoPlayer.volume === 0;
    els.muteBtn.textContent = els.videoPlayer.muted ? "Unmute" : "Mute";
  });

  els.speedSelect.addEventListener("change", () => {
    els.videoPlayer.playbackRate = Number(els.speedSelect.value);
  });

  els.theaterBtn.addEventListener("click", () => {
    els.watchLayout.classList.toggle("theater");
  });

  els.fullscreenBtn.addEventListener("click", () => {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      els.playerStage.requestFullscreen?.();
    }
  });

  document.addEventListener("keydown", (e) => {
    const inInput = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
    if (e.key === "/" && !inInput) {
      e.preventDefault();
      els.searchInput.focus();
    } else if (e.key === "Escape") {
      closeDrawer();
      closeAuthModal();
      closeUploadModal();
      closeGoLiveModal();
    } else if (
      state.view === "watch" &&
      !inInput &&
      els.authModal.classList.contains("hidden") &&
      els.uploadModal.classList.contains("hidden") &&
      (e.key === " " || e.key.toLowerCase() === "k")
    ) {
      e.preventDefault();
      togglePlay();
    }
  });

  window.addEventListener("hashchange", handleRoute);
}

async function init() {
  initAgeGate();
  bindEvents();
  await restoreSession();
  await loadFacets();
  await loadVideos();
  await pingPresence();
  await recordVisitorHit();
  await refreshLiveRooms();
  handleRoute();

  clearInterval(livePollTimer);
  livePollTimer = setInterval(() => {
    pingPresence();
    refreshVisitorStats();
    if (state.view === "live") {
      refreshLiveRooms();
      refreshLiveChat();
    }
  }, 3000);
}

init().catch((err) => {
  console.error(err);
  els.feedSubtitle.textContent = "Failed to load catalog.";
});
