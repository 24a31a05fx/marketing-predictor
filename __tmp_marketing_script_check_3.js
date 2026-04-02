
// ===== DATA & STATE =====
const DATASET_STATS = {
  platform_scores: { Facebook:0.0822, Instagram:0.07987, Reddit:0.08115, Twitter:0.080025, YouTube:0.080135 },
  topic_scores: { Delivery:0.08066, Marketing:0.07806, Pricing:0.078095, Product:0.08622, Returns:0.08226, Support:0.07966 },
  sentiment_scores: { Positive:0.08061, Negative:0.081715, Neutral:0.078 },
  phase_scores: { Launch:0.08022, 'Post-Launch':0.08046, 'Pre-Launch':0.081285 },
  emotion_scores: { Excited:0.08222, Happy:0.08035, Confused:0.07894, Sad:0.08242, Angry:0.07922 },
  best_platform_for_topic: { Delivery:'Facebook', Marketing:'Instagram', Pricing:'Reddit', Product:'YouTube', Returns:'Facebook', Support:'Instagram' },
  median_eng: 0.08060, p25:0.0491, p75:0.1631, p90:0.4119
};

const PLATFORM_ICONS = { Facebook:'ðŸ“˜', Instagram:'ðŸ“¸', YouTube:'ðŸŽ¬', Twitter:'ðŸ¦', Reddit:'ðŸ”´' };

let users = JSON.parse(localStorage.getItem('adpulse_users') || '[]');
let currentUser = JSON.parse(localStorage.getItem('adpulse_current') || 'null');
let history = JSON.parse(localStorage.getItem('adpulse_history') || '[]');
let lastResult = null;
const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_MODEL = 'claude-sonnet-4-20250514';
const AI_KEY_STORAGE = 'adpulse_anthropic_api_key';
const CTA_WORDS = ['buy', 'shop', 'get', 'try', 'discover', 'learn', 'order', 'click', 'visit', 'grab', 'limited', 'exclusive', 'free', 'save', 'offer'];

// Trained on Social Media Engagement Dataset (12,000 rows) with one-hot categorical features
// and text-derived features (length, punctuation, CTA count, hashtag count).
const REGRESSION_MODEL = {
  intercept: 0.32649465472976663,
  coefficients: {
    'platform:Instagram': -0.017196106522985442,
    'platform:Reddit': 0.0002579541755534237,
    'platform:Twitter': -0.029212117285539643,
    'platform:YouTube': -0.031188152444482344,
    'topic:Marketing': -0.08637129354466923,
    'topic:Pricing': -0.030206032662200726,
    'topic:Product': -0.029686720613156747,
    'topic:Returns': -0.07501163938406395,
    'topic:Support': -0.09452894706880516,
    'sentiment:Neutral': 0.053251019686466436,
    'sentiment:Positive': -0.010802967724025664,
    'phase:Post-Launch': 0.024594978293778123,
    'phase:Pre-Launch': 0.020306458820204563,
    'emotion:Confused': -0.004982150678836623,
    'emotion:Excited': -0.006011219129264744,
    'emotion:Happy': 0.004124380326061959,
    'emotion:Sad': 0.01439111969052978,
    'text_len': 0.0004250999689754068,
    'has_question': 0.02749197219767222,
    'has_exclaim': -0.001928971452828113,
    'cta_count': -0.04275897984176711,
    'hashtag_count': -0.020080247128617876
  },
  // Predicted engagement quantiles (used for stable UI score scaling)
  pred_q10: 0.21442319765947487,
  pred_q90: 0.3406510916970449
};

// ===== AUTH =====
function showLogin() {
  document.getElementById('registerScreen').style.display = 'none';
  document.getElementById('loginScreen').style.display = 'flex';
}
function showRegister() {
  document.getElementById('loginScreen').style.display = 'none';
  document.getElementById('registerScreen').style.display = 'flex';
}

function handleLogin() {
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;
  const err = document.getElementById('loginError');
  if (!email || !password) { showError(err, 'Please fill in all fields.'); return; }
  const user = users.find(u => u.email === email && u.password === password);
  if (!user) { showError(err, 'Invalid email or password.'); return; }
  loginUser(user);
}

function handleRegister() {
  const name = document.getElementById('regName').value.trim();
  const email = document.getElementById('regEmail').value.trim();
  const password = document.getElementById('regPassword').value;
  const err = document.getElementById('regError');
  if (!name || !email || !password) { showError(err, 'Please fill in all fields.'); return; }
  if (password.length < 6) { showError(err, 'Password must be at least 6 characters.'); return; }
  if (users.find(u => u.email === email)) { showError(err, 'An account with this email already exists.'); return; }
  const user = { id: Date.now(), name, email, password, createdAt: new Date().toISOString() };
  users.push(user);
  localStorage.setItem('adpulse_users', JSON.stringify(users));
  loginUser(user);
}

function demoLogin() {
  const demo = { id: 999, name: 'Demo User', email: 'demo@adpulse.ai', password: 'demo123' };
  loginUser(demo);
}

function loginUser(user) {
  currentUser = user;
  localStorage.setItem('adpulse_current', JSON.stringify(user));
  document.getElementById('loginScreen').style.display = 'none';
  document.getElementById('registerScreen').style.display = 'none';
  document.getElementById('appShell').style.display = 'flex';
  
  const initials = user.name.split(' ').map(n=>n[0]).join('').toUpperCase().slice(0,2);
  document.getElementById('sidebarAvatar').textContent = initials;
  document.getElementById('sidebarName').textContent = user.name;
  
  const hr = new Date().getHours();
  const greeting = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  document.getElementById('welcomeMsg').textContent = `${greeting}, ${user.name.split(' ')[0]} ðŸ‘‹`;
  
  loadHistory();
  updateDashboardStats();
  showPage('dashboard');
}

function logout() {
  currentUser = null;
  localStorage.removeItem('adpulse_current');
  document.getElementById('appShell').style.display = 'none';
  document.getElementById('loginScreen').style.display = 'flex';
}

function showError(el, msg) {
  el.textContent = msg;
  el.style.display = 'block';
  setTimeout(() => el.style.display = 'none', 4000);
}

preloadAIKey();

// Auto-login
if (currentUser) {
  document.getElementById('loginScreen').style.display = 'none';
  loginUser(currentUser);
}

// ===== NAVIGATION =====
function showPage(name) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById('page-' + name).classList.add('active');
  const navItems = document.querySelectorAll('.nav-item');
  const names = ['dashboard','predictor','history','tips'];
  navItems[names.indexOf(name)]?.classList.add('active');
}

// ===== PREDICTION ENGINE =====
function getRegressionValue(key) {
  return REGRESSION_MODEL.coefficients[key] || 0;
}

function predictEngagementRate(platform, topic, sentiment, phase, emotion, text, hashtags) {
  const textLower = text.toLowerCase();
  const textLen = text.length;
  const hasQuestion = text.includes('?') ? 1 : 0;
  const hasExclaim = text.includes('!') ? 1 : 0;
  const ctaCount = CTA_WORDS.filter(w => textLower.includes(w)).length;
  const hashtagCount = (hashtags.match(/#/g) || []).length;

  let predicted = REGRESSION_MODEL.intercept;
  predicted += getRegressionValue(`platform:${platform}`);
  predicted += getRegressionValue(`topic:${topic}`);
  predicted += getRegressionValue(`sentiment:${sentiment}`);
  predicted += getRegressionValue(`phase:${phase}`);
  predicted += getRegressionValue(`emotion:${emotion}`);
  predicted += textLen * getRegressionValue('text_len');
  predicted += hasQuestion * getRegressionValue('has_question');
  predicted += hasExclaim * getRegressionValue('has_exclaim');
  predicted += ctaCount * getRegressionValue('cta_count');
  predicted += hashtagCount * getRegressionValue('hashtag_count');

  return predicted;
}

function computeScore(platform, topic, sentiment, phase, emotion, text, hashtags) {
  const predictedRate = predictEngagementRate(platform, topic, sentiment, phase, emotion, text, hashtags);
  const span = REGRESSION_MODEL.pred_q90 - REGRESSION_MODEL.pred_q10 || 1;
  const normalized = (predictedRate - REGRESSION_MODEL.pred_q10) / span;
  const score = 15 + (normalized * 75);
  return Math.max(10, Math.min(96, Math.round(score)));
}

function getPlatformRankings(topic, selectedPlatform) {
  const platforms = ['Instagram', 'Facebook', 'YouTube', 'Twitter', 'Reddit'];
  const best = DATASET_STATS.best_platform_for_topic[topic];
  return platforms.map(p => ({ name: p, recommended: p === best || p === selectedPlatform }));
}

function runPrediction() {
  const headline = document.getElementById('adHeadline').value.trim();
  const content = document.getElementById('adContent').value.trim();
  const platform = document.getElementById('adPlatform').value;
  const topic = document.getElementById('adTopic').value;
  const phase = document.getElementById('adPhase').value;
  const hashtags = document.getElementById('adHashtags').value;
  const sentiment = document.getElementById('adSentiment').value;
  const emotion = document.getElementById('adEmotion').value;
  
  if (!content || !platform || !topic) {
    showToast('âš ï¸ Missing Fields', 'Please fill in Ad Content, Platform, and Category.', true);
    return;
  }
  
  const fullText = (headline + ' ' + content).trim();
  const predictedRate = predictEngagementRate(platform, topic, sentiment, phase, emotion, fullText, hashtags);
  const score = computeScore(platform, topic, sentiment, phase, emotion, fullText, hashtags);
  
  // Determine verdict
  let verdictClass, verdictIcon, verdictTitle, verdictDesc;
  if (score >= 70) {
    verdictClass = 'great'; verdictIcon = 'ðŸŸ¢';
    verdictTitle = 'High Engagement Potential!';
    verdictDesc = 'Your ad content shows strong engagement signals based on platform data from 12,000+ analyzed posts. This content is likely to perform well.';
  } else if (score >= 45) {
    verdictClass = 'ok'; verdictIcon = 'ðŸŸ¡';
    verdictTitle = 'Moderate â€” Needs Some Tweaks';
    verdictDesc = 'Your content has decent engagement potential but could be improved. Consider adding stronger CTAs, questions, or aligning better with your platform.';
  } else {
    verdictClass = 'poor'; verdictIcon = 'ðŸ”´';
    verdictTitle = 'Needs Significant Improvement';
    verdictDesc = 'This content may underperform. Use our AI improvement tool below to enhance your copy with proven marketing elements.';
  }
  
  // Show results panel
  const panel = document.getElementById('resultsPanel');
  panel.style.display = 'block';
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  
  // Animate score circle
  setTimeout(() => {
    document.getElementById('scoreNum').textContent = score;
    const circumference = 314;
    const offset = circumference - (score / 100) * circumference;
    document.getElementById('scoreArc').style.strokeDashoffset = offset;
    
    const arcColor = score >= 70 ? '#43e97b' : score >= 45 ? '#ffa500' : '#ff6584';
    document.getElementById('scoreArc').style.stroke = arcColor;
  }, 100);
  
  document.getElementById('scoreBar').style.width = score + '%';
  document.getElementById('scoreBarLabel').textContent = score + '%';
  
  // Verdict
  const badge = document.getElementById('verdictBadge');
  badge.className = `verdict-badge ${verdictClass}`;
  badge.textContent = verdictIcon + ' ' + (verdictClass === 'great' ? 'Great!' : verdictClass === 'ok' ? 'Decent' : 'Needs Work');
  document.getElementById('verdictTitle').textContent = verdictTitle;
  document.getElementById('verdictDesc').textContent = verdictDesc;
  
  // Metrics
  const engagementPct = Math.max(0, predictedRate * 100);
  document.getElementById('metricEng').textContent = engagementPct.toFixed(1) + '%';
  document.getElementById('metricReach').textContent = score >= 70 ? 'High' : score >= 45 ? 'Medium' : 'Low';
  document.getElementById('metricConv').textContent = score >= 70 ? 'Strong' : score >= 45 ? 'Moderate' : 'Weak';
  
  // Platform chips
  const platforms = getPlatformRankings(topic, platform);
  document.getElementById('platformChips').innerHTML = platforms.map(p => `
    <div class="platform-chip ${p.recommended ? 'recommended' : ''}">
      ${PLATFORM_ICONS[p.name]} ${p.name} ${p.recommended ? 'âœ“' : ''}
    </div>
  `).join('');
  
  // Reset AI box
  document.getElementById('aiOutputText').textContent = '';
  document.getElementById('aiSpinner').style.display = 'none';
  
  // Save to history
  lastResult = { headline, content, platform, topic, phase, hashtags, sentiment, emotion, score, predictedRate, verdict: verdictClass, timestamp: new Date().toISOString() };
  saveToHistory(lastResult);
  updateDashboardStats();
  
  showToast('âœ… Analysis Complete', `Engagement score: ${score}/100`, false);
}

// ===== AI =====
function saveAIKey(key) {
  const value = (key || '').trim();
  if (value) localStorage.setItem(AI_KEY_STORAGE, value);
  else localStorage.removeItem(AI_KEY_STORAGE);
}

function getAIKey() {
  return (document.getElementById('aiApiKey')?.value || localStorage.getItem(AI_KEY_STORAGE) || '').trim();
}

function preloadAIKey() {
  const savedKey = localStorage.getItem(AI_KEY_STORAGE);
  const input = document.getElementById('aiApiKey');
  if (savedKey && input) input.value = savedKey;
}

async function callAnthropicAPI(prompt, maxTokens) {
  const apiKey = getAIKey();
  if (!apiKey) {
    throw new Error('Add your Anthropic API key first, then try again.');
  }
  saveAIKey(apiKey);

  let response;
  try {
    response = await fetch(ANTHROPIC_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({
        model: ANTHROPIC_MODEL,
        max_tokens: maxTokens,
        messages: [{ role: 'user', content: prompt }]
      })
    });
  } catch {
    throw new Error('Could not reach Anthropic. Check your internet connection or CORS/network restrictions.');
  }

  let data = {};
  try { data = await response.json(); } catch {}

  if (!response.ok) {
    const details = data?.error?.message || `Request failed with status ${response.status}.`;
    throw new Error(details);
  }

  const text = data?.content?.map(c => c?.text || '').join('').trim();
  if (!text) {
    throw new Error('AI response was empty. Please try again.');
  }

  return text;
}

// ===== AI IMPROVEMENT =====
async function generateAIImprovement() {
  const headline = document.getElementById('adHeadline').value.trim();
  const content = document.getElementById('adContent').value.trim();
  const platform = document.getElementById('adPlatform').value;
  const topic = document.getElementById('adTopic').value;
  
  if (!content) { showToast('âš ï¸', 'Please enter ad content first.', true); return; }
  
  document.getElementById('aiSpinner').style.display = 'flex';
  document.getElementById('aiOutputText').textContent = '';
  
  const prompt = `You are an expert digital marketing copywriter. Improve the following advertisement for ${platform || 'social media'} in the ${topic || 'marketing'} category.

ORIGINAL AD:
${headline ? 'Headline: ' + headline + '\n' : ''}Content: ${content}

Rewrite and enhance this ad by:
1. Adding a compelling call-to-action
2. Creating urgency or FOMO
3. Using power words and emotional triggers
4. Optimizing for ${platform || 'social media'} best practices
5. Including 2-3 relevant hashtag suggestions

Format your response as:
HEADLINE: [improved headline]
BODY: [improved body copy]
HASHTAGS: [suggested hashtags]
WHY IT WORKS: [brief explanation of improvements made]`;

  try {
    const text = await callAnthropicAPI(prompt, 1000);
    document.getElementById('aiSpinner').style.display = 'none';
    document.getElementById('aiOutputText').textContent = text;
    showToast('âœ¨ AI Improvement Ready', 'Your enhanced ad copy is ready!', false);
  } catch (err) {
    document.getElementById('aiSpinner').style.display = 'none';
    document.getElementById('aiOutputText').textContent = `âš ï¸ ${err.message || 'Could not connect to AI service. Please check your connection and try again.'}`;
  }
}

function copyAI() {
  const text = document.getElementById('aiOutputText').textContent;
  if (!text) { showToast('âš ï¸', 'No AI content to copy.', true); return; }
  navigator.clipboard.writeText(text).then(() => showToast('ðŸ“‹ Copied!', 'AI content copied to clipboard.', false));
}

// ===== HISTORY =====
function saveToHistory(result) {
  history.unshift(result);
  if (history.length > 50) history = history.slice(0, 50);
  localStorage.setItem('adpulse_history', JSON.stringify(history));
  loadHistory();
}

function loadHistory() {
  const container = document.getElementById('historyContent');
  if (history.length === 0) {
    container.innerHTML = `<div style="text-align:center;padding:3rem;color:var(--muted)">
      <div style="font-size:2rem;margin-bottom:0.5rem">ðŸ“­</div>
      No analyses yet. <a style="color:var(--accent);cursor:pointer" onclick="showPage('predictor')">Run your first prediction â†’</a>
    </div>`;
    return;
  }
  container.innerHTML = `<table class="history-table">
    <thead><tr>
      <th>Ad Content</th><th>Platform</th><th>Category</th><th>Score</th><th>Verdict</th><th>Date</th>
    </tr></thead>
    <tbody>${history.map(h => `<tr>
      <td><div class="text-truncate">${h.headline || h.content.slice(0,50)+'...'}</div></td>
      <td>${PLATFORM_ICONS[h.platform]||''} ${h.platform}</td>
      <td><span class="tag">${h.topic}</span></td>
      <td><span class="score-pill ${h.score>=70?'high':h.score>=45?'mid':'low'}">${h.score}/100</span></td>
      <td>${h.verdict==='great'?'ðŸŸ¢ Great':h.verdict==='ok'?'ðŸŸ¡ Decent':'ðŸ”´ Needs Work'}</td>
      <td style="color:var(--muted);font-size:0.82rem">${new Date(h.timestamp).toLocaleDateString()}</td>
    </tr>`).join('')}</tbody>
  </table>`;
}

function clearHistory() {
  if (confirm('Clear all analysis history?')) {
    history = [];
    localStorage.setItem('adpulse_history', JSON.stringify(history));
    loadHistory();
    updateDashboardStats();
    showToast('ðŸ—‘ï¸ Cleared', 'History has been cleared.', false);
  }
}

function updateDashboardStats() {
  document.getElementById('statCount').textContent = history.length;
  if (history.length > 0) {
    const avg = Math.round(history.reduce((a,b) => a + b.score, 0) / history.length);
    const best = Math.max(...history.map(h => h.score));
    document.getElementById('statAvg').textContent = avg + '/100';
    document.getElementById('statBest').textContent = best + '/100';
  } else {
    document.getElementById('statAvg').textContent = 'â€”';
    document.getElementById('statBest').textContent = 'â€”';
  }
}

// ===== AI TIPS =====
async function loadAITips() {
  const container = document.getElementById('aiTipsContent');
  container.innerHTML = `<div style="display:flex;align-items:center;gap:8px;color:var(--muted);padding:1rem">
    <div class="spinner-dots"><span></span><span></span><span></span></div> Generating personalized tips...
  </div>`;
  
  const recentPlatforms = [...new Set(history.slice(0,5).map(h=>h.platform))].join(', ') || 'Instagram, Facebook';
  const avgScore = history.length > 0 ? Math.round(history.reduce((a,b)=>a+b.score,0)/history.length) : 50;
  
  try {
    const text = await callAnthropicAPI(
      `Give me 5 specific, actionable marketing tips for improving social media ad performance. 
      The marketer primarily uses: ${recentPlatforms}. Their average engagement score is ${avgScore}/100.
      Format as a numbered list. Each tip should be 2-3 sentences. Make them practical and data-backed.`,
      800
    );
    container.innerHTML = `<div style="white-space:pre-wrap;line-height:1.8;padding:0.5rem;font-size:0.92rem">${text}</div>`;
  } catch (err) {
    container.innerHTML = `<div style="color:var(--muted);padding:1rem">Could not load AI tips: ${err.message || 'unknown error'}.</div>`;
  }
}

// ===== UTILITIES =====
function clearForm() {
  document.getElementById('adHeadline').value = '';
  document.getElementById('adContent').value = '';
  document.getElementById('adPlatform').value = '';
  document.getElementById('adTopic').value = '';
  document.getElementById('adHashtags').value = '';
  document.getElementById('adSentiment').value = 'Positive';
  document.getElementById('adEmotion').value = 'Excited';
  document.getElementById('contentCount').textContent = '0';
  document.getElementById('resultsPanel').style.display = 'none';
}

function updateCharCount(el, counterId, max) {
  document.getElementById(counterId).textContent = el.value.length;
}

function showToast(title, body, isError = false) {
  const t = document.getElementById('toast');
  document.getElementById('toastTitle').textContent = title;
  document.getElementById('toastBody').textContent = body;
  t.style.borderColor = isError ? 'rgba(255,101,132,0.4)' : 'var(--border)';
  t.style.display = 'block';
  setTimeout(() => t.style.display = 'none', 3500);
}

// Enter key support for auth
document.getElementById('loginPassword').addEventListener('keydown', e => { if(e.key==='Enter') handleLogin(); });
document.getElementById('regPassword') && document.getElementById('regPassword').addEventListener('keydown', e => { if(e.key==='Enter') handleRegister(); });

