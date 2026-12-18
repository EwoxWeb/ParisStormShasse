
/* Anti-clickjacking : le site refuse de s'afficher dans une iframe */
if (window.top !== window.self) { document.documentElement.textContent = ''; throw new Error('framed'); }

const { SUPABASE_URL, SUPABASE_ANON_KEY } = window.APP_CONFIG || {};
const configured = !!SUPABASE_URL && !!SUPABASE_ANON_KEY
  && !SUPABASE_URL.includes('VOTRE-PROJET') && !SUPABASE_ANON_KEY.includes('VOTRE_CLE');

const $app = document.getElementById('app');
const $auth = document.getElementById('auth');
const $nav = document.getElementById('site-nav');
const $toast = document.getElementById('toast');

/* Les deux consoles de la double shasse */
const PLATFORMS = [
  { key: 'switch', label: 'Switch', col: 'result_switch', color: '#e4002b' },
  { key: '3ds',    label: '3DS',    col: 'result_3ds',    color: '#1a8fd6' },
];
const HUNT_METHODS = [
  { key: 'hordes', label: 'Hordes', exactPoints: 7 },
  { key: 'sos', label: 'SOS', exactPoints: 6 },
  { key: 'fishing_chain', label: 'Chaîne de pêche', exactPoints: 5 },
  { key: 'reset_random', label: 'Reset ou Random Encounter', exactPoints: 10 },
  { key: 'masuda', label: 'Masuda', exactPoints: 7 },
  { key: 'expeditions', label: 'Expéditions', exactPoints: 5 },
  { key: 'friend_safari', label: 'Safari des amis', exactPoints: 7 },
  { key: 'navidex', label: 'Navidex', exactPoints: 8 },
];

let sb = null;
const state = { user: null, isAdmin: false, hunts: [], huntId: null, bets: [], pointHistory: [], pointHistoryLoaded: false, tab: 'switch', page: 'bets', view: 'public', adminHuntId: null, counts: {}, manuals: [], twitchAccts: [], sel: { m: null, t: null }, adminPage: 'hunts', contentPage: 'rules', siteContent: null, siteContentErrorShown: false, baselineDraft: null, rulesDraft: null, leaderboardContentDraft: null };

/* Liens directs : #sw ouvre l'onglet Switch, #ds ouvre l'onglet 3DS (#switch et #3ds marchent aussi) */
const HASH_TO_TAB = { sw: 'switch', switch: 'switch', ds: '3ds', '3ds': '3ds' };
const TAB_TO_HASH = { switch: 'sw', '3ds': 'ds' };
const tabFromHash = () => HASH_TO_TAB[location.hash.replace(/^#/, '').toLowerCase()] || null;
const pageFromHash = () => ({ rules: 'rules', classement: 'leaderboard' }[location.hash.replace(/^#/, '').toLowerCase()] || 'bets');
function takeSavedTab() {   // onglet mémorisé avant la connexion Twitch (la redirection fait perdre le #)
  try { const t = sessionStorage.getItem('tab'); sessionStorage.removeItem('tab'); return t === 'switch' || t === '3ds' ? t : null; }
  catch { return null; }
}
function onHash() {
  state.page = pageFromHash();
  const t = tabFromHash();
  if (t) state.tab = t;
  render();
}

/* ---------- petits utilitaires (aucun innerHTML avec des données utilisateur) ---------- */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
let toastTimer;
function toast(msg, type = 'ok') {
  $toast.textContent = msg; $toast.className = type; $toast.style.display = 'block';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $toast.style.display = 'none'; }, 4500);
}
function initSnowfall() {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (!document.body || !window.requestAnimationFrame) return;

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return;
  canvas.className = 'snowfall';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);

  let width = 0, height = 0, flakes = [], frame = 0, lastFrame = 0;
  const darkMode = window.matchMedia('(prefers-color-scheme: dark)');

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const count = Math.min(48, Math.max(16, Math.round(width / 30)));
    flakes = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: 8 + Math.random() * 9,
      speed: 0.45 + Math.random() * 1.1,
      sway: Math.random() * Math.PI * 2,
    }));
  }

  function animate(timestamp) {
    frame = 0;
    const step = lastFrame ? Math.min((timestamp - lastFrame) / 16.67, 2) : 1;
    lastFrame = timestamp;
    context.clearRect(0, 0, width, height);
    context.fillStyle = darkMode.matches ? 'rgba(255, 255, 255, .72)' : 'rgba(52, 94, 64, .48)';
    for (const flake of flakes) {
      flake.y += flake.speed * step;
      flake.x += Math.sin(timestamp * 0.001 + flake.sway) * 0.35 * step;
      if (flake.y > height + flake.size) {
        flake.y = -flake.size;
        flake.x = Math.random() * width;
      }
      context.font = flake.size + 'px "Segoe UI Symbol", sans-serif';
      context.fillText('❄', flake.x, flake.y);
    }
    if (!document.hidden && !reducedMotion.matches) frame = requestAnimationFrame(animate);
    else lastFrame = 0;
  }

  function updateAnimation() {
    if (document.hidden || reducedMotion.matches) {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      lastFrame = 0;
    } else if (!frame) {
      frame = requestAnimationFrame(animate);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', updateAnimation);
  reducedMotion.addEventListener('change', updateAnimation);
  updateAnimation();
}
initSnowfall();
const fmtDate = d => new Date(d).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
const fmtNum = n => Number(n).toLocaleString('fr-FR');
const twitchName = u => u?.user_metadata?.preferred_username || u?.user_metadata?.user_name || u?.user_metadata?.name || 'Anonyme';
/* n'accepte que les avatars hébergés par Twitch (https uniquement) */
const safeAvatar = u => (typeof u === 'string' && /^https:\/\/static-cdn\.jtvnw\.net\//.test(u)) ? u : '';
const avatar = u => safeAvatar(u?.user_metadata?.avatar_url || u?.user_metadata?.picture);

const hunt = () => state.hunts.find(x => x.id === state.huntId) || null;
const platOf = x => PLATFORMS.find(p => p.key === x.platform) || PLATFORMS[0];
const isOpen = x => x && x.status === 'open' && x.result == null && (!x.closes_at || new Date(x.closes_at) > new Date());
const MAX_BETS = 2;
const betsOfHunt = id => state.bets.filter(b => b.hunt_id === id);

/* ---------- données ---------- */
async function loadHunts() {
  const { data, error } = await sb.from('hunts').select('*').order('created_at', { ascending: false });
  if (error) return toast('Impossible de charger les shasses : ' + error.message, 'err');
  state.hunts = data;
  if (!state.huntId || !data.some(x => x.id === state.huntId)) {
    state.huntId = (data.find(x => x.status !== 'finished') || data[0] || {}).id || null;
  }
}
async function loadBets() {
  const { data, error } = await sb.from('bets').select('*').order('created_at', { ascending: true });
  if (error) return toast('Impossible de charger les paris : ' + error.message, 'err');
  state.bets = data;
}
async function loadPointHistory() {
  const { data, error } = await sb.from('point_history').select('*').order('created_at', { ascending: false });
  if (error) return toast('Impossible de charger l’historique des points : ' + error.message + ' (vérifie la migration v16).', 'err');
  state.pointHistory = data;
  state.pointHistoryLoaded = true;
}
async function loadAdmin() {
  state.isAdmin = false;
  if (!state.user) return;
  const { data } = await sb.from('admins').select('user_id').eq('user_id', state.user.id).maybeSingle();
  state.isAdmin = !!data;
}
async function loadCounts() {
  const { data } = await sb.from('bets').select('hunt_id');
  state.counts = {};
  (data || []).forEach(r => { state.counts[r.hunt_id] = (state.counts[r.hunt_id] || 0) + 1; });
}
async function loadSiteContent() {
  const { data, error } = await sb.from('site_content').select('rules, leaderboard, leaderboard_content').eq('id', 1).maybeSingle();
  if (error) {
    if (!state.siteContentErrorShown) toast('Chargement du contenu admin impossible : ' + error.message + ' (vérifie la migration v12).', 'err');
    state.siteContentErrorShown = true;
    return;
  }
  state.siteContentErrorShown = false;
  if (data) state.siteContent = {
    rules: validRulesContent(data.rules),
    leaderboard: validBaseline(data.leaderboard),
    leaderboardContent: validLeaderboardContent(data.leaderboard_content),
  };
}
async function refresh() { await loadHunts(); await loadBets(); await loadPointHistory(); await loadSiteContent(); if (state.view === 'admin') await loadCounts(); render(); }

/* navigation du panel admin */
async function toggleAdmin() {
  state.view = state.view === 'admin' ? 'public' : 'admin';
  state.adminHuntId = null;
  if (state.view === 'admin') await loadCounts();
  render();
}
async function openAdminHunt(id) { state.adminHuntId = id; state.huntId = id; await loadBets(); render(); }
async function closeAdminHunt() { state.adminHuntId = null; await loadCounts(); render(); }

/* ---------- actions ---------- */
function login() {
  try { sessionStorage.setItem('tab', state.tab); } catch {}
  sb.auth.signInWithOAuth({ provider: 'twitch', options: { redirectTo: location.origin + location.pathname } });
}
async function logout() { await sb.auth.signOut(); }

async function placeBet(ev, huntId, remainingBets) {
  ev.preventDefault();
  const form = ev.target.elements;
  const guesses = remainingBets === 2
    ? [Number(form.guess1.value), Number(form.guess2.value)]
    : [Number(form.guess.value)];
  if (guesses.some(guess => !Number.isInteger(guess) || guess < 1 || guess > 10000000)) {
    return toast('Entre un nombre entier de rencontres entre 1 et 10 000 000.', 'err');
  }
  if (guesses.length === 2 && guesses[0] === guesses[1]) {
    return toast('Tes deux paris doivent être différents.', 'err');
  }
  const { error } = guesses.length === 2
    ? await sb.rpc('place_two_bets', { p_hunt: huntId, p_guess1: guesses[0], p_guess2: guesses[1] })
    : await sb.from('bets').insert({ hunt_id: huntId, guess: guesses[0] });
  if (error) {
    const m = error.message || '';
    if (m.includes('LIMITE_2_PARIS')) toast('Tu as déjà placé tes ' + MAX_BETS + ' paris sur cette shasse.', 'err');
    else if (m.includes('PARI_DEJA_JOUE')) toast('Tu as déjà parié ce nombre. Choisis-en un autre.', 'err');
    else if (m.includes('COMPTE_TWITCH_REQUIS')) toast('Connecte-toi avec un compte Twitch pour parier.', 'err');
    else if (error.code === '42501') toast('Les paris sont fermés pour cette shasse.', 'err');
    else toast('Erreur : ' + m, 'err');
    return refresh();
  }
  toast(guesses.length === 2 ? 'Tes deux paris sont enregistrés. Bonne chance !' : 'Deuxième pari enregistré. Bonne chance !');
  refresh();
}

async function createHunt(ev) {
  ev.preventDefault();
  const form = ev.target, f = form.elements;
  const row = { title: f.title.value.trim(), platform: f.platform.value, method: f.method.value };
  if (f.closes.value) row.closes_at = new Date(f.closes.value).toISOString();
  if (!row.title) return toast('Indique le Pokémon de la shasse.', 'err');
  const file = f.image.files[0], bad = checkImage(file);
  if (bad) return toast(bad, 'err');
  try { if (file) row.image_path = await uploadImage(file); }
  catch (e) { return toast('Envoi de l’image impossible : ' + e.message, 'err'); }
  const { data, error } = await sb.from('hunts').insert(row).select().single();
  if (error) { removeImageFile(row.image_path); return toast('Création impossible : ' + error.message, 'err'); }
  state.huntId = data.id; toast('Shasse créée.');
  form.reset(); form.querySelector('img.preview').hidden = true; refresh();
}
async function setStatus(status) {
  const { error } = await sb.from('hunts').update({ status }).eq('id', state.huntId);
  if (error) return toast(error.message, 'err');
  toast(status === 'open' ? 'Paris rouverts.' : 'Paris fermés.'); refresh();
}
async function updateHuntMethod(ev, cur) {
  ev.preventDefault();
  const method = ev.target.elements.method.value;
  if (!huntMethod(method)) return toast('Choisis une méthode de shasse valide.', 'err');
  if (cur.result != null) return toast('La méthode ne peut plus être modifiée après validation du résultat.', 'err');
  if (method === cur.method) return toast('La méthode n’a pas changé.');
  if (betsOfHunt(cur.id).length && !confirm('Changer la méthode modifiera le barème d’un éventuel pari parfait. Continuer ?')) return;
  const { error } = await sb.from('hunts')
    .update({ method })
    .eq('id', cur.id)
    .is('result', null)
    .select('id')
    .single();
  if (error) return toast('Modification de la méthode impossible : ' + error.message, 'err');
  toast('Méthode de shasse mise à jour.'); refresh();
}
async function finishHunt(ev) {
  ev.preventDefault();
  const n = parseInt(ev.target.elements.result.value, 10);
  if (!Number.isInteger(n) || n < 1) return toast('Entre le nombre final de rencontres.', 'err');
  if (!confirm('Valider ' + fmtNum(n) + ' rencontres comme résultat final ? Les paris seront clos.')) return;
  const { error } = await sb.from('hunts').update({ result: n, status: 'finished' }).eq('id', state.huntId);
  if (error) return toast(error.message, 'err');
  toast('Résultat enregistré, le classement est publié.'); refresh();
}
async function reopenResult() {
  if (!confirm('Annuler le résultat et repasser la shasse en « paris fermés » ?')) return;
  const { error } = await sb.from('hunts').update({ result: null, status: 'closed' }).eq('id', state.huntId);
  if (error) return toast(error.message, 'err');
  refresh();
}
async function deleteHunt() {
  const cur = hunt();
  if (cur?.result != null && cur.result_at && new Date(cur.result_at) >= new Date(SEASON_START_AT) && !state.pointHistoryLoaded) {
    return toast('Suppression bloquée : l’historique des points est indisponible. Vérifie que la migration v16 est installée.', 'err');
  }
  if (!confirm('Supprimer cette shasse et ses paris ? Les points déjà gagnés seront conservés au classement. Action définitive.')) return;
  const { error } = await sb.from('hunts').delete().eq('id', state.huntId);
  if (error) return toast(error.message, 'err');
  removeImageFile(cur?.image_path);
  state.huntId = null; state.adminHuntId = null; toast('Shasse supprimée.'); refresh();
}
async function deleteBet(id) {
  if (!confirm('Supprimer ce pari ?')) return;
  const { error } = await sb.from('bets').delete().eq('id', id);
  if (error) return toast(error.message, 'err');
  refresh();
}

/* ---------- images de shasse (Supabase Storage, bucket public « pokemon ») ---------- */
const IMG_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
const ACCEPT_IMG = Object.keys(IMG_TYPES).join(',');
const MAX_IMG = 10 * 1024 * 1024;
const IMG_PATH_RE = /^[0-9a-f-]{36}\.(png|jpg|jpeg|gif|webp)$/;
const imgUrl = x => (x && IMG_PATH_RE.test(x.image_path || '')) ? SUPABASE_URL + '/storage/v1/object/public/pokemon/' + x.image_path : '';
const huntImg = x => imgUrl(x) && h('img', { class: 'poke', src: imgUrl(x), alt: x.title, loading: 'lazy', referrerpolicy: 'no-referrer' });
function checkImage(file) {
  if (!file) return null;
  if (!IMG_TYPES[file.type]) return 'Format non accepté : PNG, JPG, GIF ou WebP uniquement.';
  if (file.size > MAX_IMG) return 'Image trop lourde (10 Mo maximum).';
  return null;
}
async function uploadImage(file) {
  const path = crypto.randomUUID() + '.' + IMG_TYPES[file.type];
  const { error } = await sb.storage.from('pokemon').upload(path, file, { contentType: file.type, upsert: false, cacheControl: '31536000' });
  if (error) throw error;
  return path;
}
const removeImageFile = path => { if (path) sb.storage.from('pokemon').remove([path]).catch(() => {}); };
function previewImage(ev) {
  const file = ev.target.files[0], img = ev.target.form.querySelector('img.preview'), bad = checkImage(file);
  if (!file || bad) { img.hidden = true; if (bad) { toast(bad, 'err'); ev.target.value = ''; } return; }
  const fr = new FileReader(); fr.onload = () => { img.src = fr.result; img.hidden = false; }; fr.readAsDataURL(file);
}
async function changeImage(ev, cur) {
  ev.preventDefault();
  const file = ev.target.elements.image.files[0], bad = checkImage(file);
  if (!file || bad) return toast(bad || 'Choisis une image.', 'err');
  let path;
  try { path = await uploadImage(file); } catch (e) { return toast('Envoi de l’image impossible : ' + e.message, 'err'); }
  const { error } = await sb.from('hunts').update({ image_path: path }).eq('id', cur.id);
  if (error) { removeImageFile(path); return toast(error.message, 'err'); }
  removeImageFile(cur.image_path); toast('Image mise à jour.'); refresh();
}
async function removeHuntImage(cur) {
  if (!confirm('Retirer l’image de cette shasse ?')) return;
  const { error } = await sb.from('hunts').update({ image_path: null }).eq('id', cur.id);
  if (error) return toast(error.message, 'err');
  removeImageFile(cur.image_path); refresh();
}

/* ---------- admin : paris manuels et fusion de joueurs ---------- */
const RPC_ERRORS = {
  PSEUDO_INVALIDE: 'Pseudo invalide (lettres, chiffres et _ ; 2 à 25 caractères).',
  NOMBRE_INVALIDE: 'Nombre invalide.', SHASSE_TERMINEE: 'Cette shasse est terminée.', SHASSE_INTROUVABLE: 'Shasse introuvable.',
  LIMITE_2_PARIS: 'Ce joueur a déjà 2 paris sur cette shasse.', PARI_DEJA_JOUE: 'Ce joueur a déjà parié ce nombre.',
  CONFLIT_TROP_DE_PARIS: 'Fusion impossible : le joueur aurait plus de 2 paris sur une même shasse.',
  CONFLIT_MEME_NOMBRE: 'Fusion impossible : le même nombre serait parié deux fois sur une shasse.',
  ADMIN_REQUIS: 'Action réservée aux admins.', COMPTE_TWITCH_INTROUVABLE: 'Compte Twitch introuvable.',
  JOUEUR_MANUEL_INTROUVABLE: 'Joueur manuel introuvable.'
};
const rpcError = e => { const m = e?.message || ''; const k = Object.keys(RPC_ERRORS).find(x => m.includes(x)); return k ? RPC_ERRORS[k] : 'Erreur : ' + m; };

async function loadPeople() {
  const [m, t] = await Promise.all([sb.from('manual_players').select('*').order('pseudo'), sb.rpc('admin_list_twitch_accounts')]);
  state.manuals = m.data || []; state.twitchAccts = t.data || [];
  if (m.error || t.error) toast('Chargement des joueurs impossible : ' + (m.error || t.error).message, 'err');
}
async function addManualBet(ev, huntId) {
  ev.preventDefault();
  const f = ev.target.elements;
  const { data, error } = await sb.rpc('admin_add_bet', { p_hunt: huntId, p_pseudo: f.pseudo.value.trim(), p_guess: parseInt(f.guess.value, 10) });
  if (error) return toast(rpcError(error), 'err');
  toast(data === 'compte' ? 'Pari rattaché au compte Twitch existant.' : 'Pari ajouté pour un joueur manuel.');
  ev.target.reset(); refresh();
}
async function mergePlayers() {
  const m = state.manuals.find(x => x.id === state.sel.m), t = state.twitchAccts.find(x => x.user_id === state.sel.t);
  if (!m || !t) return;
  if (!confirm('Fusionner « ' + m.pseudo + ' » avec le compte Twitch « ' + t.pseudo + ' » ? Ses paris manuels seront transférés sur ce compte. Action définitive.')) return;
  const { error } = await sb.rpc('admin_merge_manual_player', { p_manual: m.id, p_user: t.user_id });
  if (error) return toast(rpcError(error), 'err');
  state.sel = { m: null, t: null }; toast('Fusion effectuée.');
  await loadPeople(); refresh();
}

function normalizedPlayerName(name) {
  return name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase().replace(/[^a-z0-9]/g, '');
}

function playerNameSimilarity(left, right) {
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.length < 5 || right.length < 5) return 0;
  if (Math.abs(left.length - right.length) / Math.max(left.length, right.length) > 0.24) return 0;
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i++) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= right.length; j++) {
      const above = previous[j];
      previous[j] = Math.min(
        previous[j] + 1,
        previous[j - 1] + 1,
        diagonal + (left[i - 1] === right[j - 1] ? 0 : 1)
      );
      diagonal = above;
    }
  }
  return 1 - previous[right.length] / Math.max(left.length, right.length);
}

/* ---------- rendu ---------- */
function renderAuth() {
  $auth.replaceChildren();
  if (state.user) {
    $auth.append(h('div', { class: 'me' },
      avatar(state.user) && h('img', { src: avatar(state.user), alt: '' }),
      h('span', {}, twitchName(state.user)),
      state.isAdmin && h('button', { class: 'gold', onclick: toggleAdmin }, state.view === 'admin' ? 'Retour au site' : 'Admin'),
      h('button', { onclick: logout }, 'Se déconnecter')));
  } else if (configured) {
    $auth.append(h('button', { class: 'primary', onclick: login }, 'Se connecter avec Twitch'));
  }
}

/* ----- classement : une ligne par joueur (ses 2 paris), points ----- */
const keyOf = b => b.user_id || ('m:' + b.manual_player_id);
const SEASON_START_AT = '2026-11-22T17:03:13.148Z';
const SEASON_BASELINE = [
  { name: 'Finity', points: 10 },
  { name: 'Dylho', points: 9 },
  { name: 'Pokemaz', points: 5 },
  { name: 'Ewox', points: 2 },
];
const DEFAULT_RULES = {
  title: 'Fonctionnement des paris chez NovaStorm',
  sections: [
    {
      title: '',
      paragraphs: [{
        text: 'Je shasse presque toujours avec 2 consoles différentes (Switch à gauche et DS/3DS à droite). Tu peux donc parier 2 chiffres pour chacune de mes deux shasses et ce n’importe quand.',
        highlight: false,
        lead: '',
      }],
      items: [],
      listStyle: 'none',
    },
    {
      title: 'Comment parier ?',
      paragraphs: [
        { text: 'Pour parier, il te suffit d’écrire “!sw” pour la shasse en cours sur Switch ou bien “!ds” pour celle sur 3DS/DS.', highlight: false, lead: '' },
        { text: 'Le bot va alors te répondre en te donnant un lien. Clique dessus : tu vas atterrir sur un formulaire dans lequel tu devras entrer ton pseudo Twitch, ainsi que les deux chiffres sur lesquels tu paries. Tu peux mettre n’importe quels chiffres mais choisis bien ! Tu ne pourras plus les modifier après. Clique sur “Valider mon pari” et voilà ! Ton pari est enregistré !', highlight: false, lead: '' },
        { text: 'Il m’arrive parfois de shasser avec un ami, Foxier. Tu pourras également parier sur ses shasses avec la commande “!fx”.', highlight: false, lead: 'Nouveauté : ' },
      ],
      items: [],
      listStyle: 'none',
    },
    {
      title: 'Mais… à quoi ça sert ?',
      paragraphs: [{
        text: 'Bon déjà… pour le fun ! Et puis tu peux aussi gagner des récompenses qui en valent la peine ! Pour les voir, écris “!top” dans le chat.',
        highlight: false,
        lead: '',
      }],
      items: [],
      listStyle: 'none',
    },
  ],
  linkPrefix: 'Ou clique ',
  linkText: 'ici',
  linkSuffix: '.',
  rewardsUrl: 'https://ewoxweb.github.io/ParisStormShasse/#classement',
  footer: 'Les résultats de chaque pari seront toujours affichés en live. Si tu as des questions, le chat du live est fait pour ça !',
};
const DEFAULT_LEADERBOARD_CONTENT = {
  title: 'Classement des paris — Saison 2',
  sections: [
    {
      title: '',
      paragraphs: [
        { text: 'Voici le classement des paris, soyez le premier à atteindre 35 points pour mettre fin à la Saison 2 !', highlight: false, lead: '' },
        { text: 'Désormais il m’arrivera de shasser avec un ami (Foxier), vous pouvez également parier sur ses shasses.', highlight: true, lead: 'NOUVEAU : ' },
      ],
      items: [],
      listStyle: 'none',
    },
    {
      title: 'Récompenses pour les 6 premiers',
      paragraphs: [],
      items: [
        'Un grade VIP à vie sur la chaîne.',
        'Un sub offert (1 mois).',
        'Gagne ta place dans le prochain Battle Royal (avec Foxier, moi et quelqu’un tiré au sort).',
        'Choisis un jeu/fan game Pokémon que je ferai en stream (seul ou avec Foxier).',
        'Une carte cadeau Nintendo de 10 €.',
        'Impose-moi un défi pour une prochaine shasse (dans la limite du raisonnable).',
      ],
      listStyle: 'ordered',
    },
    {
      title: 'Attribution des points',
      paragraphs: [],
      items: [
        'Nombre pile = points selon la méthode de shasse.',
        '1er groupe après les paris parfaits = 3 points',
        '2ème groupe après les paris parfaits = 2 points',
        '3ème groupe après les paris parfaits = 1 point',
        'À écart égal, les joueurs partagent le même rang et les mêmes points ; les rangs suivants tiennent compte des places occupées.',
      ],
      listStyle: 'unordered',
    },
    {
      title: '',
      paragraphs: [{ text: 'Utilise la commande Ctrl+F puis tape ton pseudo pour te trouver dans la liste !', highlight: false, lead: '' }],
      items: [],
      listStyle: 'none',
    },
  ],
  scoreTitle: 'Classement',
  winnerTemplate: 'Seuil des 35 points atteint par {name} ({points} points) !',
  scoreLabelTemplate: '{points} pts',
  emptyScoreText: '—',
  scoreHint: 'Les scores de départ sont conservés ; les points des nouvelles shasses terminées sont ajoutés automatiquement.',
};
function cloneSections(sections) {
  return sections.map(section => ({
    title: section.title,
    paragraphs: section.paragraphs.map(paragraph => ({ ...paragraph })),
    items: [...section.items],
    listStyle: section.listStyle,
  }));
}
function defaultRulesContent() {
  return {
    ...DEFAULT_RULES,
    sections: cloneSections(DEFAULT_RULES.sections),
  };
}
function defaultLeaderboardContent() {
  return {
    ...DEFAULT_LEADERBOARD_CONTENT,
    sections: cloneSections(DEFAULT_LEADERBOARD_CONTENT.sections),
  };
}
function validContentSections(value, fallback) {
  if (!Array.isArray(value) || !value.every(section => section && typeof section.title === 'string'
    && Array.isArray(section.paragraphs) && section.paragraphs.every(paragraph =>
      paragraph && typeof paragraph.text === 'string' && typeof paragraph.highlight === 'boolean'
      && typeof paragraph.lead === 'string')
    && Array.isArray(section.items) && section.items.every(item => typeof item === 'string')
    && ['none', 'ordered', 'unordered'].includes(section.listStyle))) {
    return cloneSections(fallback);
  }
  return cloneSections(value);
}
function validRulesContent(value) {
  if (!value || typeof value.title !== 'string' || typeof value.linkPrefix !== 'string'
    || typeof value.linkText !== 'string' || typeof value.linkSuffix !== 'string'
    || typeof value.rewardsUrl !== 'string' || typeof value.footer !== 'string') return defaultRulesContent();
  return {
    title: value.title,
    sections: validContentSections(value.sections, DEFAULT_RULES.sections),
    linkPrefix: value.linkPrefix,
    linkText: value.linkText,
    linkSuffix: value.linkSuffix,
    rewardsUrl: value.rewardsUrl,
    footer: value.footer,
  };
}
function validLeaderboardContent(value) {
  if (!value || typeof value.title !== 'string' || typeof value.scoreTitle !== 'string'
    || typeof value.winnerTemplate !== 'string' || typeof value.scoreLabelTemplate !== 'string'
    || typeof value.emptyScoreText !== 'string' || typeof value.scoreHint !== 'string') return defaultLeaderboardContent();
  return {
    title: value.title,
    sections: validContentSections(value.sections, DEFAULT_LEADERBOARD_CONTENT.sections),
    scoreTitle: value.scoreTitle,
    winnerTemplate: value.winnerTemplate,
    scoreLabelTemplate: value.scoreLabelTemplate,
    emptyScoreText: value.emptyScoreText,
    scoreHint: value.scoreHint,
  };
}
function validBaseline(value) {
  if (!Array.isArray(value) || !value.every(p => p && typeof p.name === 'string' && Number.isInteger(p.points) && p.points >= 0 && p.points <= 35)) {
    return SEASON_BASELINE.map(p => ({ ...p }));
  }
  return value;
}
const siteContent = () => state.siteContent || {
  rules: defaultRulesContent(),
  leaderboard: SEASON_BASELINE,
  leaderboardContent: DEFAULT_LEADERBOARD_CONTENT,
};
function groupPlayers(bets, result) {
  const map = new Map();
  for (const b of bets) {
    const k = keyOf(b);
    if (!map.has(k)) map.set(k, { key: k, user_id: b.user_id, manual: !!b.manual_player_id, name: b.twitch_name, avatar: b.twitch_avatar, bets: [] });
    map.get(k).bets.push(b);
  }
  const list = [...map.values()];
  for (const p of list) {
    p.bets.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    p.first = new Date(p.bets[0].created_at);
    if (result != null) {
      p.best = [...p.bets].sort((a, b) => Math.abs(a.guess - result) - Math.abs(b.guess - result) || new Date(a.created_at) - new Date(b.created_at))[0];
      p.diff = Math.abs(p.best.guess - result);
    }
  }
  if (result != null) {
    list.sort((a, b) => a.diff - b.diff || new Date(a.best.created_at) - new Date(b.best.created_at));
  } else {
    list.sort((a, b) => b.first - a.first);
  }
  if (result != null) {
    let pointsRank = 0;
    for (let i = 0; i < list.length; i++) {
      const player = list[i];
      if (player.diff === 0) {
        player.displayRank = 1;
        player.pointsRank = 0;
        continue;
      }
      if (i === 0 || list[i - 1].diff !== player.diff) pointsRank++;
      player.displayRank = i > 0 && list[i - 1].diff === player.diff
        ? list[i - 1].displayRank
        : i + 1;
      player.pointsRank = pointsRank;
    }
  }
  return list;
}
const huntMethod = method => HUNT_METHODS.find(item => item.key === method) || null;
const pointsFor = (p, method) => p.diff === 0
  ? (huntMethod(method)?.exactPoints || 5)
  : ({ 1: 3, 2: 2, 3: 1 }[p.pointsRank] || 0);

function seasonRanking() {
  const accounts = new Map();
  for (const player of [...state.bets, ...state.pointHistory]) {
    if (player.user_id && player.twitch_name) {
      accounts.set(player.twitch_name.trim().toLocaleLowerCase('fr'), { user_id: player.user_id, avatar: player.twitch_avatar });
    }
  }
  const players = new Map(siteContent().leaderboard.map(p => {
    const key = p.name.trim().toLocaleLowerCase('fr');
    return [key, { ...p, ...accounts.get(key) }];
  }));
  for (const event of state.pointHistory) {
    const key = event.twitch_name.trim().toLocaleLowerCase('fr');
    const current = players.get(key) || {
      name: event.twitch_name,
      points: 0,
      user_id: event.user_id,
      avatar: event.twitch_avatar,
    };
    current.user_id = current.user_id || event.user_id;
    current.avatar = current.avatar || event.twitch_avatar;
    current.points += event.points;
    players.set(key, current);
  }
  return [...players.values()].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'fr'));
}

async function saveSiteContent(patch, successMessage) {
  const content = { ...siteContent(), ...patch };
  const { data, error } = await sb.from('site_content')
    .update({ rules: content.rules, leaderboard: content.leaderboard, leaderboard_content: content.leaderboardContent })
    .eq('id', 1).select('rules, leaderboard, leaderboard_content').maybeSingle();
  if (error) return toast('Enregistrement impossible : ' + error.message, 'err');
  if (!data) return toast('Réglages introuvables. Vérifie que la migration v10 a été exécutée.', 'err');
  state.siteContent = {
    rules: validRulesContent(data.rules),
    leaderboard: validBaseline(data.leaderboard),
    leaderboardContent: validLeaderboardContent(data.leaderboard_content),
  };
  if (patch.leaderboard) state.baselineDraft = null;
  if (patch.rules) state.rulesDraft = null;
  if (patch.leaderboardContent) state.leaderboardContentDraft = null;
  toast(successMessage);
  render();
}

function rulesContentDraft() {
  if (!state.rulesDraft) {
    const rules = validRulesContent(siteContent().rules);
    state.rulesDraft = { ...rules, sections: cloneSections(rules.sections) };
  }
  return state.rulesDraft;
}

function renderContentSectionsEditor(sections) {
  return h('div', { class: 'content-sections-edit' },
    sections.map((section, sectionIndex) =>
      h('section', { class: 'content-section-edit' },
        h('div', { class: 'content-section-heading' },
          h('label', {}, 'Titre de section',
            h('input', { type: 'text', maxlength: 120, value: section.title,
              oninput: ev => { sections[sectionIndex].title = ev.target.value; } })),
          h('button', { class: 'danger', type: 'button',
            onclick: () => { sections.splice(sectionIndex, 1); render(); } }, 'Supprimer la section')),
        h('h4', {}, 'Paragraphes'),
        section.paragraphs.map((paragraph, paragraphIndex) =>
          h('div', { class: 'content-paragraph-edit' },
            h('label', { class: 'content-paragraph-text' }, 'Texte',
              h('textarea', { maxlength: 2000, value: paragraph.text,
                oninput: ev => { sections[sectionIndex].paragraphs[paragraphIndex].text = ev.target.value; } })),
            h('div', { class: 'content-paragraph-controls' },
              h('label', {}, 'Texte en gras au début (facultatif)',
                h('input', { type: 'text', maxlength: 100, value: paragraph.lead,
                  oninput: ev => { sections[sectionIndex].paragraphs[paragraphIndex].lead = ev.target.value; } })),
              h('label', { class: 'chk' },
                h('input', { type: 'checkbox', checked: paragraph.highlight,
                  onchange: ev => { sections[sectionIndex].paragraphs[paragraphIndex].highlight = ev.target.checked; } }),
                'Mettre en évidence'),
              h('button', { class: 'danger', type: 'button',
                onclick: () => { sections[sectionIndex].paragraphs.splice(paragraphIndex, 1); render(); } }, 'Supprimer le paragraphe')))),
        h('button', { type: 'button', onclick: () => {
          sections[sectionIndex].paragraphs.push({ text: '', highlight: false, lead: '' });
          render();
        } }, 'Ajouter un paragraphe'),
        h('h4', {}, 'Liste (facultative)'),
        h('label', {}, 'Présentation de la liste',
          h('select', { onchange: ev => { sections[sectionIndex].listStyle = ev.target.value; } },
            [['none', 'Aucune liste'], ['unordered', 'À puces'], ['ordered', 'Numérotée']]
              .map(([value, label]) => h('option', { value, selected: section.listStyle === value }, label)))),
        h('p', { class: 'hint content-list-hint' }, 'Tu peux écrire sur plusieurs lignes, utiliser **gras** ou *italique*.'),
        section.items.map((item, itemIndex) =>
          h('div', { class: 'content-list-item-edit' },
            h('label', {}, 'Élément ' + (itemIndex + 1),
              h('textarea', { maxlength: 500, rows: 3, value: item,
                oninput: ev => { sections[sectionIndex].items[itemIndex] = ev.target.value; } })),
            h('button', { class: 'danger', type: 'button',
              onclick: () => { sections[sectionIndex].items.splice(itemIndex, 1); render(); } }, 'Supprimer'))),
        h('button', { type: 'button', onclick: () => {
          sections[sectionIndex].items.push('');
          if (sections[sectionIndex].listStyle === 'none') sections[sectionIndex].listStyle = 'unordered';
          render();
        } }, 'Ajouter un élément de liste'))),
    h('button', { type: 'button', onclick: () => { sections.push({ title: '', paragraphs: [], items: [], listStyle: 'none' }); render(); } },
      'Ajouter une section'));
}

function cleanContentSections(sections) {
  for (const section of sections) {
    if (section.title.trim().length > 120) throw new Error('Un titre de section dépasse 120 caractères.');
    for (const paragraph of section.paragraphs) {
      if (!paragraph.text.trim() || paragraph.text.trim().length > 2000) throw new Error('Chaque paragraphe doit contenir de 1 à 2 000 caractères.');
      if (paragraph.lead.trim().length > 100) throw new Error('Le texte en gras est limité à 100 caractères.');
    }
    for (const item of section.items) {
      if (!item.trim() || item.trim().length > 500) throw new Error('Chaque élément de liste doit contenir de 1 à 500 caractères.');
    }
    if (section.items.length && section.listStyle === 'none') throw new Error('Choisis un affichage pour chaque liste.');
  }
  return sections.map(section => ({
    title: section.title.trim(),
    paragraphs: section.paragraphs.map(paragraph => ({
      text: paragraph.text.trim(),
      highlight: !!paragraph.highlight,
      lead: paragraph.lead.trim(),
    })),
    items: section.items.map(item => item.trim()),
    listStyle: section.listStyle,
  }));
}

async function saveRules(ev) {
  ev.preventDefault();
  const draft = rulesContentDraft();
  const rules = { ...draft };
  if (!rules.title.trim() || rules.title.trim().length > 120) return toast('Le titre doit contenir de 1 à 120 caractères.', 'err');
  if (rules.footer.trim().length > 2000) return toast('Le texte de fin est limité à 2 000 caractères.', 'err');
  if (rules.linkPrefix.length > 200 || rules.linkText.length > 100 || rules.linkSuffix.length > 200) {
    return toast('Les textes autour du lien sont trop longs.', 'err');
  }
  try { rules.sections = cleanContentSections(draft.sections); }
  catch (error) { return toast(error.message, 'err'); }
  if (rules.rewardsUrl.trim()) {
    try {
      const url = new URL(rules.rewardsUrl.trim());
      if (url.protocol !== 'https:') throw new Error('https requis');
      rules.rewardsUrl = url.href;
    } catch {
      return toast('Le lien des récompenses doit être une URL HTTPS valide.', 'err');
    }
  } else rules.rewardsUrl = '';
  rules.title = rules.title.trim();
  rules.footer = rules.footer.trim();
  rules.linkText = rules.linkText.trim();
  await saveSiteContent({ rules }, 'Contenu des règles mis à jour.');
}

function baselineDraft() {
  if (!state.baselineDraft) {
    state.baselineDraft = siteContent().leaderboard.map(p => ({ name: p.name, points: String(p.points) }));
  }
  return state.baselineDraft;
}

async function saveBaseline(ev) {
  ev.preventDefault();
  const names = new Set();
  const players = [];
  for (const player of baselineDraft()) {
    const name = player.name.trim();
    const points = Number(player.points);
    if (!/^[A-Za-z0-9_]{2,25}$/.test(name)) return toast('Chaque pseudo doit contenir 2 à 25 lettres, chiffres ou _ .', 'err');
    if (!player.points.trim() || !Number.isInteger(points) || points < 0 || points > 35) return toast('Les points de départ doivent être un nombre entier entre 0 et 35.', 'err');
    const key = name.toLocaleLowerCase('fr');
    if (names.has(key)) return toast('Chaque pseudo ne peut apparaître qu’une seule fois.', 'err');
    names.add(key);
    players.push({ name, points });
  }
  await saveSiteContent({ leaderboard: players }, 'Scores de départ mis à jour.');
}

async function savePointsAdjustment(ev) {
  ev.preventDefault();
  const form = ev.target.elements;
  const name = form.player.value.trim();
  const players = seasonRanking();
  const player = players.find(p => p.name.trim().toLocaleLowerCase('fr') === name.toLocaleLowerCase('fr'));
  const targetPoints = Number(form.points.value);
  const reason = form.reason.value.trim();
  if (!/^[A-Za-z0-9_]{2,25}$/.test(name)) {
    return toast('Le pseudo Twitch doit contenir 2 à 25 lettres, chiffres ou _ .', 'err');
  }
  if (!Number.isInteger(targetPoints) || targetPoints < 0 || targetPoints > 100000) {
    return toast('Le total doit être un nombre entier entre 0 et 100 000.', 'err');
  }
  if (reason && (reason.length < 2 || reason.length > 500)) return toast('Le motif doit contenir 2 à 500 caractères.', 'err');
  const currentPoints = player ? player.points : 0;
  const delta = targetPoints - currentPoints;
  if (!delta) return toast(player ? 'Ce joueur a déjà ce nombre de points.' : 'Un nouveau joueur doit recevoir au moins 1 point.', 'err');
  const playerName = player ? player.name : name;
  const { error } = await sb.rpc('admin_adjust_player_points', {
    p_twitch_name: playerName,
    p_delta: delta,
    p_reason: reason || null,
  });
  if (error) return toast('Modification des points impossible : ' + error.message, 'err');
  await refresh();
  toast((player ? 'Total de ' : 'Joueur ') + playerName + (player ? ' ajusté à ' + targetPoints + ' points.' : ' ajouté au classement avec ' + targetPoints + ' points.'));
}

function adminPoints() {
  const players = seasonRanking();
  const knownNames = new Set(players.map(player => player.name.trim().toLocaleLowerCase('fr')));
  const unscoredTwitchAccts = state.twitchAccts.filter(account => account.pseudo
    && !knownNames.has(account.pseudo.trim().toLocaleLowerCase('fr')));
  const history = state.pointHistory.map(event => {
    const deleted = event.hunt_id && !state.hunts.some(hunt => hunt.id === event.hunt_id);
    const details = event.event_type === 'hunt'
      ? 'Paris : ' + (event.guesses || []).join(' et ') + ' — résultat validé par le streamer : ' + event.winning_result
      : event.event_type === 'adjustment'
        ? event.reason ? 'Ajustement admin — ' + event.reason : 'Ajustement admin (sans motif)'
        : event.event_type === 'reversal'
          ? 'Points retirés — ' + event.reason
          : 'Historique antérieur incomplet : détail du pari ou résultat non conservé.';
    return h('div', { class: 'point-history-row' },
      h('time', {}, fmtDate(event.created_at)),
      h('strong', {}, event.twitch_name),
      h('span', { class: 'point-history-delta' }, (event.points > 0 ? '+' : '') + event.points + ' pts'),
      h('div', { class: 'point-history-details' },
        event.event_type === 'hunt' || event.event_type === 'reversal' || event.event_type === 'legacy'
          ? h('strong', {}, (event.hunt_title || 'Shasse') + (deleted ? ' (supprimée)' : ''))
          : null,
        h('span', {}, details),
        huntMethod(event.hunt_method) && h('small', {}, 'Méthode : ' + huntMethod(event.hunt_method).label),
        event.platform && h('small', {}, event.platform === 'switch' ? 'Switch' : 'DS/3DS')));
  });
  return h('div', {},
    h('section', { class: 'card admin' },
      h('h2', {}, 'Modifier le total de points'),
      h('p', { class: 'hint' }, 'Choisis un joueur existant ou un compte Twitch connecté dans les suggestions, ou saisis un nouveau pseudo. Un nouveau joueur commence à 0 point ; l’ajustement est enregistré dans l’historique.'),
      h('form', { class: 'point-adjust-form', onsubmit: savePointsAdjustment },
        h('label', {}, 'Joueur ou nouveau pseudo Twitch',
          h('input', { name: 'player', type: 'text', list: 'point-players', minlength: 2, maxlength: 25, pattern: '[A-Za-z0-9_]{2,25}', placeholder: 'pseudo_twitch', autocomplete: 'off', required: true }),
          h('datalist', { id: 'point-players' },
            players.map(player => h('option', { value: player.name, label: player.points + ' pts' })),
            unscoredTwitchAccts.map(account => h('option', { value: account.pseudo, label: 'Compte Twitch connecté' })))),
        h('label', {}, 'Nouveau total',
          h('input', { name: 'points', type: 'number', min: 0, max: 100000, step: 1, required: true })),
        h('label', {}, 'Motif de la modification',
          h('input', { name: 'reason', type: 'text', maxlength: 500, placeholder: 'Facultatif' })),
        h('button', { class: 'gold', type: 'submit' }, 'Enregistrer le total'))),
    h('section', { class: 'card admin' },
      h('h2', {}, 'Historique des points'),
      h('div', { class: 'point-history' }, history.length
        ? history
        : h('p', { class: 'empty' }, 'Aucun point enregistré pour le moment.'))));
}

function leaderboardContentDraft() {
  if (!state.leaderboardContentDraft) {
    const content = validLeaderboardContent(siteContent().leaderboardContent);
    state.leaderboardContentDraft = {
      title: content.title,
      sections: cloneSections(content.sections),
      scoreTitle: content.scoreTitle,
      winnerTemplate: content.winnerTemplate,
      scoreLabelTemplate: content.scoreLabelTemplate,
      emptyScoreText: content.emptyScoreText,
      scoreHint: content.scoreHint,
    };
  }
  return state.leaderboardContentDraft;
}

async function saveLeaderboardContent(ev) {
  ev.preventDefault();
  const draft = leaderboardContentDraft();
  const title = draft.title.trim();
  if (!title || title.length > 120) {
    return toast('Le titre doit contenir entre 1 et 120 caractères.', 'err');
  }
  if (!draft.scoreTitle.trim() || draft.scoreTitle.length > 120 || draft.winnerTemplate.length > 300
    || !draft.winnerTemplate.includes('{name}') || !draft.winnerTemplate.includes('{points}')
    || draft.scoreLabelTemplate.length > 100 || !draft.scoreLabelTemplate.includes('{points}')
    || draft.emptyScoreText.length > 100 || draft.scoreHint.length > 1000) {
    return toast('Vérifie les titres, modèles de texte et indications du classement.', 'err');
  }
  let sections;
  try { sections = cleanContentSections(draft.sections); }
  catch (error) { return toast(error.message, 'err'); }
  await saveSiteContent({
    leaderboardContent: {
      title,
      sections,
      scoreTitle: draft.scoreTitle.trim(),
      winnerTemplate: draft.winnerTemplate.trim(),
      scoreLabelTemplate: draft.scoreLabelTemplate.trim(),
      emptyScoreText: draft.emptyScoreText.trim(),
      scoreHint: draft.scoreHint.trim(),
    },
  }, 'Contenu du classement mis à jour.');
}

function renderContentSections(sections) {
  const formattedText = text => {
    const nodes = [];
    const lines = text.split(/\r?\n/);
    const inlinePattern = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g;
    lines.forEach((line, lineIndex) => {
      let cursor = 0;
      let match;
      while ((match = inlinePattern.exec(line))) {
        if (match.index > cursor) nodes.push(line.slice(cursor, match.index));
        nodes.push(match[1] ? h('strong', {}, match[1]) : h('em', {}, match[2]));
        cursor = inlinePattern.lastIndex;
      }
      if (cursor < line.length) nodes.push(line.slice(cursor));
      if (lineIndex < lines.length - 1) nodes.push(h('br', {}));
      inlinePattern.lastIndex = 0;
    });
    return nodes;
  };
  return sections.map(section => h('section', { class: 'info-section' },
    section.title && h('h2', {}, section.title),
    section.paragraphs.map(paragraph => h('p', { class: paragraph.highlight ? 'notice' : null },
      paragraph.lead && h('strong', {}, paragraph.lead),
      paragraph.text)),
    section.items.length && section.listStyle !== 'none'
      ? h(section.listStyle === 'ordered' ? 'ol' : 'ul', { class: 'rewards' },
          section.items.map(item => h('li', {}, formattedText(item))))
      : null));
}

function rulesPage() {
  const rules = validRulesContent(siteContent().rules);
  return h('article', { class: 'card info-page' },
    h('h1', {}, rules.title),
    ...renderContentSections(rules.sections),
    rules.rewardsUrl && rules.linkText && h('p', {}, rules.linkPrefix, h('a', { href: rules.rewardsUrl }, rules.linkText), rules.linkSuffix),
    rules.footer && h('p', {}, rules.footer));
}

function leaderboardPage() {
  const players = seasonRanking();
  const content = validLeaderboardContent(siteContent().leaderboardContent);
  const winner = players.find(p => p.points >= 35);
  const podium = new Map([...new Set(players.filter(p => p.points > 0).map(p => p.points))]
    .slice(0, 3).map((points, index) => [points, ['gold', 'silver', 'bronze'][index]]));
  const scoreBuckets = Array.from({ length: 35 }, (_, i) => [35 - i, []]);
  for (const player of players) {
    if (player.points > 0) scoreBuckets[Math.max(0, 35 - Math.min(player.points, 35))][1].push(player);
  }
  return h('div', {},
    h('section', { class: 'card info-page' },
      h('h1', {}, content.title),
      ...renderContentSections(content.sections)),
    h('section', { class: 'card' },
      h('h2', {}, content.scoreTitle),
      winner && h('p', { class: 'notice' }, content.winnerTemplate
        .replaceAll('{name}', winner.name)
        .replaceAll('{points}', String(winner.points))),
      h('div', { class: 'standings' }, scoreBuckets.map(([points, bucket]) =>
        h('div', { class: 'standing' },
          h('span', { class: 'standing-points' }, content.scoreLabelTemplate.replaceAll('{points}', String(points))),
          h('div', { class: 'standing-players' }, bucket.length
            ? bucket.map(p => h('div', { class: 'who standing-user' + (podium.has(p.points) ? ' podium-' + podium.get(p.points) : '') },
                safeAvatar(p.avatar) && h('img', { src: safeAvatar(p.avatar), alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }),
                h('span', {}, p.name),
                p.points > 35 && h('small', {}, ' (' + p.points + ' pts)')))
            : content.emptyScoreText)))),
      content.scoreHint && h('p', { class: 'hint' }, content.scoreHint)));
}

function playerRow(p, rank, result, maxDiff, method) {
  const done = result != null;
  const pct = done ? Math.max(4, 100 - (maxDiff ? (p.diff / maxDiff) * 96 : 0)) : 0;
  const displayRank = done ? p.displayRank : rank;
  const pts = done ? pointsFor(p, method) : 0;
  const rankCls = 'rank' + (done && displayRank <= 3 ? ' r' + displayRank : '');
  return h('div', { class: 'row' + (p.user_id && p.user_id === state.user?.id ? ' me-row' : '') },
    done && h('div', { class: 'bar', style: 'width:' + pct + '%' }),
    h('div', { class: 'rankcell' },
      h('div', { class: rankCls }, done ? displayRank : '•'),
      pts > 0 && h('div', { class: 'pts' }, '+' + pts + ' pts')),
    h('div', { class: 'who' },
      safeAvatar(p.avatar) && h('img', { src: safeAvatar(p.avatar), alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }),
      h('span', {}, p.name),
      state.isAdmin && p.manual && h('small', { class: 'tag' }, 'manuel')),
    h('div', { class: 'guesses' }, p.bets.map(b => h('span', { class: 'chip' + (done && b === p.best ? ' best' : '') },
      fmtNum(b.guess),
      state.isAdmin && h('button', { class: 'x', title: 'Supprimer ce pari', 'aria-label': 'Supprimer ce pari', onclick: () => deleteBet(b.id) }, '×')))),
    h('div', { class: 'diff' + (p.diff === 0 ? ' exact' : '') }, !done ? '' : p.diff === 0 ? 'Pile !' : '± ' + fmtNum(p.diff)));
}

function huntSection(cur) {
  const p = platOf(cur);
  const method = huntMethod(cur.method);
  const done = cur.result != null;
  const open = isOpen(cur);
  const bets = betsOfHunt(cur.id);
  const mine = bets.filter(b => b.user_id === state.user?.id).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const left = MAX_BETS - mine.length;

  const mineBlock = mine.length > 0 && h('div', { class: 'tickets' },
    mine.map((b, i) => h('div', { class: 'ticket' },
      h('div', { class: 't-label' }, 'Pari n°' + (i + 1)),
      h('div', { class: 't-num' }, fmtNum(b.guess)),
      h('div', { class: 't-date' }, 'Verrouillé – ' + fmtDate(b.created_at)))),
    h('div', { class: 'hint' }, 'Tes paris sont enregistrés : impossible de les modifier ou de les supprimer.'));

  let top;
  if (done) {
    top = h('div', { class: 'result' },
      h('div', { class: 'lbl' }, 'Le shiny est tombé à'),
      h('div', { class: 'big' }, fmtNum(cur.result)),
      h('div', { class: 'lbl' }, 'rencontres sur ' + p.label));
  } else if (!open) {
    top = h('div', {}, mineBlock, h('p', { class: 'empty' }, 'Les paris sont fermés pour cette shasse.'));
  } else if (!state.user) {
    top = h('div', {},
      h('p', {}, 'Connecte-toi avec ton compte Twitch pour parier. Ton pseudo est récupéré automatiquement.'),
      h('button', { class: 'primary', onclick: login }, 'Se connecter avec Twitch'));
  } else if (left > 0) {
    top = h('div', {}, mineBlock,
      h('form', { class: 'counter', onsubmit: ev => placeBet(ev, cur.id, left) },
        left === 2
          ? h('div', { class: 'counter-guesses' },
              h('label', {}, 'Premier pari',
                h('input', { name: 'guess1', type: 'number', inputmode: 'numeric', min: 1, max: 10000000, step: 1, placeholder: '0000', required: true, 'aria-label': 'Premier nombre de rencontres' })),
              h('label', {}, 'Deuxième pari',
                h('input', { name: 'guess2', type: 'number', inputmode: 'numeric', min: 1, max: 10000000, step: 1, placeholder: '0000', required: true, 'aria-label': 'Deuxième nombre de rencontres' })))
          : h('label', { class: 'counter-remaining' }, 'Deuxième pari',
              h('input', { name: 'guess', type: 'number', inputmode: 'numeric', min: 1, max: 10000000, step: 1, placeholder: '0000', required: true, 'aria-label': 'Deuxième nombre de rencontres' })),
        h('button', { class: 'gold', type: 'submit' }, left === 2 ? 'Valider mes deux paris' : 'Valider mon deuxième pari')),
      h('div', { class: 'hint' }, 'Il te reste ' + left + (left > 1 ? ' paris' : ' pari') + ' sur ' + MAX_BETS + '. Un pari enregistré ne peut ni être modifié ni supprimé.'));
  } else {
    top = h('div', {}, mineBlock, h('div', { class: 'hint' }, 'Tu as placé tes ' + MAX_BETS + ' paris sur cette shasse.'));
  }

  const players = groupPlayers(bets, done ? cur.result : null);
  const maxDiff = done && players.length ? players[players.length - 1].diff : 0;
  const sub = [
    method && 'Méthode : ' + method.label + ' (pile : ' + method.exactPoints + ' pts)',
    cur.closes_at && !done && (open ? 'Fermeture des paris : ' : 'Paris fermés depuis le ') + fmtDate(cur.closes_at),
  ].filter(Boolean).join(' · ');

  return h('section', { class: 'card plat', style: '--p:' + p.color },
    h('div', { class: 'plat-head' },
      h('div', { class: 'hunt-id' }, huntImg(cur), h('h2', {}, cur.title)),
      h('span', { class: 'badge ' + (done ? 'finished' : open ? 'open' : '') }, done ? 'Terminée' : open ? 'Paris ouverts' : 'Paris fermés')),
    sub && h('div', { class: 'sub', style: 'margin-bottom:10px' }, sub),
    top,
    done && h('h3', {}, 'Classement (' + players.length + ')'),
    done && (players.length
      ? h('div', { class: 'list' }, players.map((pl, i) => playerRow(pl, i + 1, cur.result, maxDiff, cur.method)))
      : h('p', { class: 'empty' }, 'Aucun pari sur cette shasse.')),
    !done && h('div', { class: 'hint', style: 'margin-top:18px' }, 'Les paris des autres participants restent cachés jusqu’à la publication du résultat.'),
    done && players.length > 0 && h('div', { class: 'hint' }, 'Chaque joueur apparaît une seule fois : son pari le plus proche compte. En cas d’égalité d’écart, les joueurs partagent le même rang et les mêmes points ; les rangs suivants tiennent compte des places occupées. Un pari parfait rapporte ',
      String(method?.exactPoints || 5), ' points selon la méthode ; les groupes suivants reçoivent 3, 2 et 1 point.'));
}

function createForm() {
  return h('form', { onsubmit: createHunt },
    h('label', {}, 'Pokémon', h('input', { name: 'title', maxlength: 80, placeholder: 'Dracaufeu', required: true })),
    h('label', {}, 'Méthode de shasse',
      h('select', { name: 'method', required: true },
        h('option', { value: '', disabled: true, selected: true }, 'Choisir une méthode'),
        HUNT_METHODS.map(method => h('option', { value: method.key },
          method.label + ' — nombre pile : ' + method.exactPoints + ' pts')))),
    h('label', {}, 'Image ou GIF (option, 2 Mo max)', h('input', { name: 'image', type: 'file', accept: ACCEPT_IMG, onchange: previewImage })),
    h('img', { class: 'poke preview', alt: 'Aperçu', hidden: true }),
    h('label', {}, 'Fermeture auto (option)', h('input', { name: 'closes', type: 'datetime-local' })),
    h('div', { class: 'consoles' },
      PLATFORMS.map((p, i) => h('label', { class: 'chk' }, h('input', { type: 'radio', name: 'platform', value: p.key, checked: i === 0 }), p.label))),
    h('button', { class: 'gold', type: 'submit' }, 'Créer la shasse'));
}
const statusLabel = x => x.status === 'finished' ? 'Terminée' : isOpen(x) ? 'Ouverte' : 'Fermée';
const statusClass = x => x.status === 'finished' ? 'finished' : isOpen(x) ? 'open' : '';

function adminList() {
  return h('div', {},
    h('section', { class: 'card admin' },
      h('h2', {}, 'Shasses'),
      state.hunts.length
        ? h('div', { class: 'list' }, state.hunts.map(x => {
            const p = platOf(x);
            return h('button', { class: 'hunt-item', style: '--p:' + p.color, onclick: () => openAdminHunt(x.id) },
              h('span', { class: 'dot' }),
              h('span', { class: 'hi-main' }, h('b', {}, x.title), h('small', {}, p.label + ' · ' + (huntMethod(x.method)?.label || 'Méthode ancienne'))),
              h('span', { class: 'hi-meta' }, (state.counts[x.id] || 0) + ' paris' + (x.result != null ? ' – résultat ' + fmtNum(x.result) : '')),
              h('span', { class: 'badge ' + statusClass(x) }, statusLabel(x)));
          }))
        : h('p', { class: 'empty' }, 'Aucune shasse pour le moment.')),
    h('section', { class: 'card admin' }, h('h2', {}, 'Nouvelle shasse'), createForm()));
}

function adminDetail(cur) {
  const p = platOf(cur);
  const bets = betsOfHunt(cur.id);
  const done = cur.result != null;
  const players = groupPlayers(bets, done ? cur.result : null);
  const maxDiff = done && players.length ? players[players.length - 1].diff : 0;
  const info = (k, v) => [h('dt', {}, k), h('dd', {}, v)];

  return h('div', {},
    h('button', { class: 'back', onclick: closeAdminHunt }, '← Toutes les shasses'),
    h('section', { class: 'card plat', style: '--p:' + p.color },
      h('div', { class: 'plat-head' }, h('div', { class: 'hunt-id' }, huntImg(cur), h('h2', {}, cur.title)), h('span', { class: 'badge ' + statusClass(cur) }, statusLabel(cur))),
      h('dl', { class: 'info' },
        info('Console', p.label),
        info('Méthode', huntMethod(cur.method)?.label || 'Ancienne méthode (barème pile : 5 points)'),
        info('Créée le', fmtDate(cur.created_at)),
        info('Fermeture auto', cur.closes_at ? fmtDate(cur.closes_at) : 'Aucune'),
        info('Résultat', done ? fmtNum(cur.result) + ' rencontres' : 'Pas encore saisi'),
        info('Paris', bets.length + ' (' + players.length + ' joueurs)'))),
    h('section', { class: 'card admin' },
      h('h2', {}, 'Actions'),
      !done && h('form', { onsubmit: ev => updateHuntMethod(ev, cur) },
        h('label', {}, 'Méthode de shasse',
          h('select', { name: 'method', required: true },
            h('option', { value: '', disabled: true, selected: !huntMethod(cur.method) }, 'Choisir une méthode'),
            HUNT_METHODS.map(method => h('option', { value: method.key, selected: method.key === cur.method },
              method.label + ' — nombre pile : ' + method.exactPoints + ' pts')))),
        h('button', { class: 'gold', type: 'submit' }, 'Enregistrer la méthode'),
        h('div', { class: 'hint' }, 'Modifiable tant que le résultat n’est pas validé. Pour une shasse terminée, annule d’abord son résultat.')),
      cur.status !== 'finished' && h('div', { class: 'actions' },
        cur.status === 'open'
          ? h('button', { onclick: () => setStatus('closed') }, 'Fermer les paris')
          : h('button', { onclick: () => setStatus('open') }, 'Rouvrir les paris')),
      done
        ? h('div', { class: 'res-line' }, h('span', {}, 'Résultat : '), h('strong', {}, fmtNum(cur.result)),
            h('button', { onclick: reopenResult }, 'Annuler le résultat'))
        : h('form', { onsubmit: finishHunt },
            h('label', {}, 'Nombre final de rencontres', h('input', { name: 'result', type: 'number', min: 1, step: 1, required: true })),
            h('button', { class: 'gold', type: 'submit' }, 'Valider le résultat')),
      h('form', { onsubmit: ev => changeImage(ev, cur) },
        h('label', {}, 'Image ou GIF du Pokémon', h('input', { name: 'image', type: 'file', accept: ACCEPT_IMG, required: true })),
        h('button', { type: 'submit' }, cur.image_path ? 'Remplacer l’image' : 'Ajouter l’image')),
      cur.image_path && h('div', { class: 'actions' }, h('button', { class: 'danger', onclick: () => removeHuntImage(cur) }, 'Retirer l’image')),
      h('div', { class: 'actions' }, h('button', { class: 'danger', onclick: deleteHunt }, 'Supprimer cette shasse'))),
    !done && cur.status !== 'finished' && h('section', { class: 'card admin' },
      h('h2', {}, 'Ajouter un pari à la main'),
      h('form', { onsubmit: ev => addManualBet(ev, cur.id) },
        h('label', {}, 'Pseudo Twitch', h('input', { name: 'pseudo', maxlength: 25, placeholder: 'pseudo_twitch', required: true, autocomplete: 'off' })),
        h('label', {}, 'Nombre de rencontres', h('input', { name: 'guess', type: 'number', min: 1, step: 1, required: true })),
        h('button', { class: 'gold', type: 'submit' }, 'Ajouter le pari')),
      h('div', { class: 'hint' }, 'Si le pseudo correspond à un compte Twitch déjà connecté, le pari lui est rattaché. Sinon, un joueur manuel est créé (onglet « Joueurs ») et pourra être fusionné plus tard.')),
    h('section', { class: 'card' },
      h('h2', {}, (done ? 'Classement' : 'Joueurs') + ' (' + players.length + ')'),
      players.length
        ? h('div', { class: 'list' }, players.map((pl, i) => playerRow(pl, i + 1, done ? cur.result : null, maxDiff, cur.method)))
        : h('p', { class: 'empty' }, 'Aucun pari sur cette shasse.')));
}

function adminPeople() {
  const pick = (kind, id) => { state.sel[kind] = state.sel[kind] === id ? null : id; render(); };
  const mSel = state.manuals.find(x => x.id === state.sel.m), tSel = state.twitchAccts.find(x => x.user_id === state.sel.t);
  const manualCount = id => state.bets.filter(b => b.manual_player_id === id).length;
  const twitchCount = id => state.bets.filter(b => b.user_id === id).length;
  const manualSuggestions = new Map(), twitchSuggestions = new Map();
  for (const manual of state.manuals) {
    const manualName = normalizedPlayerName(manual.pseudo);
    const matches = state.twitchAccts.map(account => ({
      account,
      similarity: playerNameSimilarity(manualName, normalizedPlayerName(account.pseudo)),
    })).filter(match => match.similarity >= 0.76)
      .sort((a, b) => b.similarity - a.similarity);
    if (matches.length) {
      manualSuggestions.set(manual.id, matches);
      for (const match of matches) {
        if (!twitchSuggestions.has(match.account.user_id)) twitchSuggestions.set(match.account.user_id, []);
        twitchSuggestions.get(match.account.user_id).push({
          manual,
          similarity: match.similarity,
        });
      }
    }
  }
  return h('section', { class: 'card admin' },
    h('h2', {}, 'Fusionner un joueur manuel avec un compte Twitch'),
    h('p', { class: 'hint' }, 'Les correspondances possibles sont signalées visuellement à partir des pseudos. Elles ne déclenchent aucune action : vérifie les comptes, sélectionne-les, puis lance la fusion manuellement.'),
    h('div', { class: 'merge' },
      h('div', {},
        h('h3', {}, 'Ajoutés à la main (' + state.manuals.length + ')'),
        h('div', { class: 'scroll' }, state.manuals.length
          ? state.manuals.map(x => {
              const matches = manualSuggestions.get(x.id) || [];
              return h('button', { class: 'pick' + (state.sel.m === x.id ? ' on' : '') + (matches.length ? ' has-match' : ''), onclick: () => pick('m', x.id) },
                h('span', { class: 'pick-details' },
                  h('span', {}, x.pseudo),
                  matches.length > 0
                    ? h('small', { class: 'match-hint' },
                        'À vérifier : ', matches.map(match => match.account.pseudo + ' (' + Math.round(match.similarity * 100) + '%)').join(', '))
                    : null),
                h('small', {}, manualCount(x.id) + ' pari(s)'));
            })
          : h('p', { class: 'empty' }, 'Aucun joueur ajouté à la main.'))),
      h('div', {},
        h('h3', {}, 'Comptes Twitch connectés (' + state.twitchAccts.length + ')'),
        h('div', { class: 'scroll' }, state.twitchAccts.length
          ? state.twitchAccts.map(x => {
              const matches = twitchSuggestions.get(x.user_id) || [];
              return h('button', { class: 'pick' + (state.sel.t === x.user_id ? ' on' : '') + (matches.length ? ' has-match' : ''), onclick: () => pick('t', x.user_id) },
                h('span', { class: 'pick-details' },
                  h('span', { class: 'who' }, safeAvatar(x.avatar) && h('img', { src: safeAvatar(x.avatar), alt: '', referrerpolicy: 'no-referrer' }), x.pseudo),
                  matches.length > 0
                    ? h('small', { class: 'match-hint' },
                        'À vérifier : ', matches.map(match => match.manual.pseudo + ' (' + Math.round(match.similarity * 100) + '%)').join(', '))
                    : null),
                h('small', {}, twitchCount(x.user_id) + ' pari(s)'));
            })
          : h('p', { class: 'empty' }, 'Aucun compte connecté pour le moment.')))),
    h('div', { class: 'actions' },
      h('button', { class: 'gold', disabled: !(mSel && tSel), onclick: mergePlayers },
        mSel && tSel ? 'Fusionner ' + mSel.pseudo + ' → ' + tSel.pseudo : 'Fusionner')));
}

function adminContent() {
  const rules = rulesContentDraft();
  const draft = baselineDraft();

  if (state.contentPage === 'leaderboard') {
    return h('div', {},
        h('section', { class: 'card admin' },
          h('h2', {}, 'Joueurs et scores de départ'),
          h('p', { class: 'hint' }, 'Ces scores s’ajoutent aux points calculés automatiquement lors des prochaines shasses. Utilise le pseudo Twitch exact pour afficher le compte associé.'),
          h('form', { onsubmit: saveBaseline },
            h('div', { class: 'baseline-edit-list' }, draft.map((player, index) =>
              h('div', { class: 'baseline-edit-row' },
                h('label', {}, 'Pseudo Twitch',
                  h('input', { name: 'player-name-' + index, value: player.name, maxlength: 25, autocomplete: 'off',
                    oninput: ev => { state.baselineDraft[index].name = ev.target.value; } })),
                h('label', {}, 'Points de départ',
                  h('input', { name: 'player-points-' + index, type: 'number', min: 0, max: 35, step: 1, value: player.points,
                    oninput: ev => { state.baselineDraft[index].points = ev.target.value; } })),
                h('button', { class: 'danger', type: 'button', onclick: () => { state.baselineDraft.splice(index, 1); render(); } }, 'Retirer')))),
            h('div', { class: 'actions' },
              h('button', { type: 'button', onclick: () => { state.baselineDraft.push({ name: '', points: '0' }); render(); } }, 'Ajouter un joueur'),
              h('button', { class: 'gold', type: 'submit' }, 'Enregistrer les scores')))));
  }

  if (state.contentPage === 'rankingContent') {
    const content = leaderboardContentDraft();
    const textInput = (label, key, maxLength) => h('label', {}, label,
      h('input', { type: 'text', maxlength: maxLength, value: content[key],
        oninput: ev => { content[key] = ev.target.value; } }));
    const textArea = (label, key, maxLength, rows) => h('label', {}, label,
      h('textarea', { maxlength: maxLength, rows, value: content[key],
        oninput: ev => { content[key] = ev.target.value; } }));
    return h('div', {},
      h('section', { class: 'card admin' },
        h('h2', {}, 'Contenu de la page Classement'),
        h('p', { class: 'hint' }, 'Tu peux modifier tous les textes, titres, sections et listes. Les variables des modèles sont remplacées automatiquement.'),
        h('form', { class: 'content-form', onsubmit: saveLeaderboardContent },
            textInput('Titre de la page', 'title', 120),
            h('h3', {}, 'Sections, paragraphes et listes'),
            renderContentSectionsEditor(content.sections),
            h('h3', {}, 'Zone du classement'),
            textInput('Titre du tableau des scores', 'scoreTitle', 120),
            textInput('Message quand un joueur atteint le seuil ({name}, {points})', 'winnerTemplate', 300),
            textInput('Format de chaque palier ({points})', 'scoreLabelTemplate', 100),
            textInput('Texte des paliers vides', 'emptyScoreText', 100),
            textArea('Texte sous le classement', 'scoreHint', 1000, 3),
            h('p', { class: 'hint' }, 'Les variables {name} et {points} peuvent être placées dans le message du seuil. {points} affiche le nombre de points dans les paliers.'),
            h('button', { class: 'gold', type: 'submit' }, 'Enregistrer le texte'))));
  }

  const ruleInput = (label, key, maxLength) => h('label', {}, label,
    h('input', { type: 'text', maxlength: maxLength, value: rules[key],
      oninput: ev => { rules[key] = ev.target.value; } }));
  const ruleArea = (label, key, maxLength, rows) => h('label', {}, label,
    h('textarea', { maxlength: maxLength, rows, value: rules[key],
      oninput: ev => { rules[key] = ev.target.value; } }));
  return h('div', {},
    h('section', { class: 'card admin' },
      h('h2', {}, 'Contenu de la page Règles'),
      h('p', { class: 'hint' }, 'Modifie le titre, ajoute ou retire des sections, paragraphes et éléments de liste.'),
      h('form', { class: 'content-form', onsubmit: saveRules },
        ruleInput('Titre de la page', 'title', 120),
        h('h3', {}, 'Sections, paragraphes et listes'),
        renderContentSectionsEditor(rules.sections),
        h('h3', {}, 'Lien vers le classement'),
        ruleInput('Texte avant le lien', 'linkPrefix', 200),
        ruleInput('Texte du lien', 'linkText', 100),
        ruleInput('Texte après le lien', 'linkSuffix', 200),
        h('label', {}, 'Adresse HTTPS (laisser vide pour masquer le lien)',
            h('input', { type: 'url', value: rules.rewardsUrl, maxlength: 500,
              oninput: ev => { rules.rewardsUrl = ev.target.value; } })),
        ruleArea('Texte de fin', 'footer', 2000, 3),
        h('button', { class: 'gold', type: 'submit' }, 'Enregistrer les règles'))));
}

function adminNavigation() {
  const navigate = async (key, contentPage) => {
    state.adminPage = key;
    if (contentPage) state.contentPage = contentPage;
    state.adminHuntId = null;
    state.page = 'bets';
    if (key === 'people' || key === 'points') await loadPeople();
    render();
  };
  const group = (title, items) => h('section', { class: 'bo-nav-group' },
    h('h2', { class: 'bo-nav-label' }, title),
    items.map(([key, label, contentPage]) => {
      const active = contentPage
        ? state.adminPage === 'content' && state.contentPage === contentPage
        : state.adminPage === key;
      return h('button', { class: 'bo-nav-item', 'aria-current': active ? 'page' : null,
        onclick: () => navigate(key, contentPage) }, label);
    }));
  return h('aside', { class: 'bo-sidebar' },
    h('div', { class: 'bo-sidebar-brand' },
      h('span', { class: 'bo-mark', 'aria-hidden': 'true' }, 'PS'),
      h('span', {}, h('strong', {}, 'Administration'), h('small', {}, 'Paris Shasse'))),
    h('nav', { class: 'bo-sidebar-nav', 'aria-label': 'Navigation administration' },
      group('Gestion', [['hunts', 'Shasses'], ['people', 'Joueurs'], ['points', 'Points']]),
      group('Contenu du site', [
        ['content', 'Règles', 'rules'],
        ['content', 'Texte du classement', 'rankingContent'],
        ['content', 'Scores de départ', 'leaderboard'],
      ])),
    h('div', { class: 'bo-sidebar-footer' }, 'Espace réservé aux admins'));
}

function adminView() {
  const cur = state.adminHuntId ? state.hunts.find(x => x.id === state.adminHuntId) : null;
  return state.adminPage === 'content' ? adminContent() :
    state.adminPage === 'people' ? adminPeople() :
      state.adminPage === 'points' ? adminPoints() : cur ? adminDetail(cur) : adminList();
}

function adminShell() {
  const cur = state.adminHuntId ? state.hunts.find(x => x.id === state.adminHuntId) : null;
  const contentTitles = {
    rules: 'Règles',
    rankingContent: 'Texte du classement',
    leaderboard: 'Scores de départ',
  };
  const title = state.adminPage === 'hunts' && cur ? 'Détail de la shasse' :
    state.adminPage === 'content' ? contentTitles[state.contentPage] :
      ({ hunts: 'Shasses', people: 'Joueurs', points: 'Points' }[state.adminPage] || 'Administration');
  const subtitle = state.adminPage === 'hunts'
    ? cur ? 'Consulter les paris et gérer cette shasse.' : 'Créer, suivre et gérer les shasses.'
    : state.adminPage === 'people' ? 'Consulter les joueurs et gérer leurs comptes.'
      : state.adminPage === 'points' ? 'Ajuster les scores et consulter leur historique.'
        : state.contentPage === 'rules' ? 'Modifier le contenu de la page Règles.'
          : state.contentPage === 'rankingContent' ? 'Modifier les textes affichés sur la page Classement.'
            : 'Gérer les joueurs et leurs scores de départ.';
  return h('div', { class: 'bo-layout' },
    adminNavigation(),
    h('section', { class: 'bo-main' },
      h('header', { class: 'bo-page-header' },
        h('div', {},
          h('p', { class: 'bo-eyebrow' }, 'Administration'),
          h('h1', {}, title),
          h('p', { class: 'bo-page-subtitle' }, subtitle)),
        h('span', { class: 'bo-page-badge' }, 'BO')),
      h('div', { class: 'bo-page-content' }, adminView())));
}

function render() {
  renderAuth();
  const adminMode = state.view === 'admin' && state.isAdmin;
  document.body.classList.toggle('admin-mode', adminMode);
  $nav.hidden = adminMode;
  for (const link of $nav.querySelectorAll('a')) {
    const page = pageFromHashForNav(link.hash);
    if (page === state.page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (adminMode) { $app.replaceChildren(adminShell()); return; }
  if (state.page === 'rules') { $app.replaceChildren(rulesPage()); return; }
  if (state.page === 'leaderboard') { $app.replaceChildren(leaderboardPage()); return; }
  if (!configured) {
    $app.replaceChildren(h('div', { class: 'card' },
      h('h2', {}, 'Configuration manquante'),
      h('p', { class: 'setup' }, 'Renseigne SUPABASE_URL et SUPABASE_ANON_KEY en haut du script de index.html (voir le README).')));
    return;
  }
  const list = state.hunts.filter(x => x.platform === state.tab)
    .sort((a, b) => (a.status === 'finished') - (b.status === 'finished'));
  const tabP = PLATFORMS.find(p => p.key === state.tab);
  const nodes = [h('div', { class: 'tabs plats', role: 'tablist' }, PLATFORMS.map(p => {
    const n = state.hunts.filter(x => x.platform === p.key && isOpen(x)).length;
    return h('button', { class: 'tab' + (p.key === state.tab ? ' on' : ''), role: 'tab',
      'aria-selected': p.key === state.tab ? 'true' : 'false', style: '--p:' + p.color,
      onclick: () => { state.tab = p.key; history.replaceState(null, '', '#' + TAB_TO_HASH[p.key]); render(); } },
      h('span', { class: 'dot' }), h('b', {}, p.label),
      n > 0 && h('span', { class: 'badge open' }, n + (n > 1 ? ' ouvertes' : ' ouverte')));
  }))];
  if (!list.length) {
    nodes.push(h('div', { class: 'card' }, h('h2', {}, 'Aucune shasse ' + tabP.label + ' pour le moment'),
      h('p', { class: 'empty' }, state.isAdmin ? 'Crée-en une depuis le bouton Admin.' : 'Reviens bientôt, une shasse va démarrer.')));
  }
  list.forEach(x => nodes.push(huntSection(x)));
  $app.replaceChildren(...nodes);
}
function pageFromHashForNav(hash) {
  const value = hash.replace(/^#/, '').toLowerCase();
  return value === 'rules' ? 'rules' : value === 'classement' ? 'leaderboard' : 'bets';
}

/* ---------- démarrage ---------- */
async function start() {
  state.page = pageFromHash();
  window.addEventListener('hashchange', onHash);
  if (!configured) return render();
  if (!window.supabase) {
    $app.replaceChildren(h('div', { class: 'card' }, h('h2', {}, 'Erreur de chargement'),
      h('p', { class: 'setup' }, 'La bibliothèque supabase-js est introuvable : le dossier lib/ n’a pas été publié sur GitHub.')));
    return;
  }
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data } = await sb.auth.getSession();
  state.user = data.session?.user || null;
  state.page = pageFromHash();
  state.tab = tabFromHash() || takeSavedTab() || state.tab;   // après getSession : le # de connexion est déjà traité
  await loadAdmin();
  await refresh();
  sb.auth.onAuthStateChange(async (_evt, session) => {
    const uid = session?.user?.id || null;
    if (uid === (state.user?.id || null)) return;
    state.user = session?.user || null;
    await loadAdmin(); await refresh();
  });
  // rafraîchissement doux toutes les 20 s quand l'onglet est visible
  setInterval(() => {
    if (document.hidden || ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    refresh();
  }, 20000);
}
start();
