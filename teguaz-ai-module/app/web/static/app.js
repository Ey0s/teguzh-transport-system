/* ── Teguzh AI Dashboard ────────────────────────────────────── */

// Inject SVG gradient defs needed by rings
(function injectDefs() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden');
  svg.innerHTML = `<defs>
    <linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#5ce1e6"/>
      <stop offset="100%" stop-color="#9b8cff"/>
    </linearGradient>
  </defs>`;
  document.body.prepend(svg);
})();

// ── State ────────────────────────────────────────────────────
const state = {
  algorithms: { demand: [], eta: [] },
  taskType: 'demand',
  jobId: null,
  jobPoller: null,
  selectedAlgorithm: null,
  datasetInfo: null,
  currentView: 'overview',
  logHistory: [],
};

// ── DOM refs ──────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const els = {
  // Overview
  heroRows: $('heroRows'),
  heroBestModel: $('heroBestModel'),
  heroProgress: $('heroProgress'),
  heroProgressSubtext: $('heroProgressSubtext'),
  heroAlgos: $('heroAlgos'),
  // Status
  jobBadge: $('jobBadge'),
  jobBadge2: $('jobBadge2'),
  jobBadgeMobile: $('jobBadgeMobile'),
  jobId: $('jobId'),
  jobId2: $('jobId2'),
  // Progress – overview
  ringFill: $('ringFill'),
  progressPct: $('progressPct'),
  progressFill: $('progressFill'),
  progressPctBar: $('progressPctBar'),
  progressMessage: $('progressMessage'),
  progressLog: $('progressLog'),
  // Progress – train view
  bigRingFill: $('bigRingFill'),
  progressPct2: $('progressPct2'),
  progressFill2: $('progressFill2'),
  progressMessage2: $('progressMessage2'),
  progressLog2: $('progressLog2'),
  // Data
  dataStatus: $('dataStatus'),
  datasetCards: $('datasetCards'),
  generateDataBtn: $('generateDataBtn'),
  // Training
  algorithmList: $('algorithmList'),
  trainBtn: $('trainBtn'),
  refreshAlgorithmsBtn: $('refreshAlgorithmsBtn'),
  forceRegenData: $('forceRegenData'),
  // Compare
  comparisonTable: $('comparisonTable'),
  chartArea: $('chartArea'),
  bestModelBanner: $('bestModelBanner'),
  saveSelectionBtn: $('saveSelectionBtn'),
  // System
  statusDot: $('statusDot'),
  statusText: $('statusText'),
  // Sidebar
  sidebar: $('sidebar'),
  menuToggle: $('menuToggle'),
  // Predict
  demandPredictBtn: $('demandPredictBtn'),
  etaPredictBtn: $('etaPredictBtn'),
  demandResult: $('demandResult'),
  etaResult: $('etaResult'),
  // Toast
  toastContainer: $('toastContainer'),
  // Insights
  insightBtn:           $('insightBtn'),
  insightKpiStrip:      $('insightKpiStrip'),
  insightScenarios:     $('insightScenarios'),
  insightFlags:         $('insightFlags'),
  insightNarrativeCard: $('insightNarrativeCard'),
  insightNarrativeTitle:$('insightNarrativeTitle'),
  insightNarrative:     $('insightNarrative'),
  insightSourceBadge:   $('insightSourceBadge'),
  insightPlaceholder:   $('insightPlaceholder'),
  insightGeminiDot:   $('insightGeminiDot'),
  insightGeminiLabel: $('insightGeminiLabel'),
  // Gemini sidebar status
  geminiStatusDot:  $('geminiStatusDot'),
  geminiStatusText: $('geminiStatusText'),
};

// ── Toast ─────────────────────────────────────────────────────
function toast(message, type = 'info', duration = 4000) {
  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  el.textContent = message;
  els.toastContainer.appendChild(el);
  setTimeout(() => {
    el.style.animation = 'slideIn 250ms ease reverse forwards';
    setTimeout(() => el.remove(), 240);
  }, duration);
}

// ── View navigation ───────────────────────────────────────────
function navigate(viewId) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('view--active'));
  document.querySelectorAll('.sidebar__link').forEach(l => l.classList.remove('sidebar__link--active'));
  const view = $(`view-${viewId}`);
  if (view) view.classList.add('view--active');
  const link = document.querySelector(`[data-view="${viewId}"]`);
  if (link) link.classList.add('sidebar__link--active');
  state.currentView = viewId;
  // close sidebar on mobile
  els.sidebar.classList.remove('is-open');
}

function wireNavigation() {
  document.querySelectorAll('.sidebar__link').forEach(link => {
    link.addEventListener('click', e => {
      e.preventDefault();
      navigate(link.dataset.view);
    });
  });
  els.menuToggle?.addEventListener('click', () => {
    els.sidebar.classList.toggle('is-open');
  });
  // data-action shortcuts anywhere in the page
  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'generate-data') { navigate('data'); generateData(true); }
    if (action === 'train-models')  { navigate('train'); }
  });
}

// ── Badge / progress helpers ──────────────────────────────────
function setBadge(status, text) {
  const cls = `badge badge--${status}`;
  [els.jobBadge, els.jobBadge2, els.jobBadgeMobile].forEach(b => {
    if (b) { b.className = cls; b.textContent = text; }
  });
}

function setProgress(pct, message) {
  const p = Math.max(0, Math.min(100, pct));
  // overview ring (r=40, circumference=251.2)
  if (els.ringFill) els.ringFill.style.strokeDashoffset = 251.2 - (251.2 * p / 100);
  // train view ring (r=50, circumference=314.16)
  if (els.bigRingFill) els.bigRingFill.style.strokeDashoffset = 314.16 - (314.16 * p / 100);

  [els.progressPct, els.progressPct2].forEach(el => { if (el) el.textContent = `${p}%`; });
  [els.progressFill, els.progressFill2].forEach(el => { if (el) el.style.width = `${p}%`; });
  if (els.progressPctBar) els.progressPctBar.textContent = `${p}%`;
  [els.progressMessage, els.progressMessage2].forEach(el => { if (el) el.textContent = message; });
  if (els.heroProgress) els.heroProgress.textContent = `${p}%`;
  if (els.heroProgressSubtext) els.heroProgressSubtext.textContent = message;

  // Log
  if (message && message !== 'Waiting to start') {
    addLog(message);
  }
}

function addLog(message) {
  const item = document.createElement('div');
  item.className = 'progress-log__item progress-log__item--latest';
  item.textContent = message;
  [els.progressLog, els.progressLog2].forEach(log => {
    if (!log) return;
    // remove --latest from previous
    log.querySelectorAll('.progress-log__item--latest').forEach(el => el.classList.remove('progress-log__item--latest'));
    const clone = item.cloneNode(true);
    log.appendChild(clone);
    log.scrollTop = log.scrollHeight;
  });
}

// ── Health check ──────────────────────────────────────────────
// Poll every 5 seconds so the Gemini status badge auto-updates after startup.
let _healthPoller = null;

async function checkHealth() {
  try {
    const r = await fetch('/health');
    if (!r.ok) throw new Error();
    const data = await r.json();

    els.statusDot.className = 'status-dot status-dot--ok';
    els.statusText.textContent = 'API connected';

    const geminiOk = data.gemini_ready === true;
    if (els.geminiStatusDot) {
      els.geminiStatusDot.className = `status-dot status-dot--${geminiOk ? 'ok' : 'warn'}`;
    }
    if (els.geminiStatusText) {
      els.geminiStatusText.textContent = geminiOk ? 'Gemini ready' : 'Gemini offline';
    }
    _updateInsightGeminiBadge(geminiOk, data.models_ready);

    // Once Gemini is ready, slow the polling down
    if (geminiOk && _healthPoller) {
      clearInterval(_healthPoller);
      _healthPoller = setInterval(checkHealth, 30000);
    }
  } catch {
    els.statusDot.className = 'status-dot status-dot--err';
    els.statusText.textContent = 'API offline';
    if (els.geminiStatusDot) els.geminiStatusDot.className = 'status-dot status-dot--err';
    if (els.geminiStatusText) els.geminiStatusText.textContent = 'API offline';
  }
}

function startHealthPolling() {
  checkHealth();
  _healthPoller = setInterval(checkHealth, 5000);
}

function _updateInsightGeminiBadge(geminiReady, modelsReady) {
  if (!els.insightGeminiDot || !els.insightGeminiLabel) return;
  if (geminiReady && modelsReady) {
    els.insightGeminiDot.style.background = 'var(--green)';
    els.insightGeminiLabel.textContent = 'Gemini + Models ready';
  } else if (modelsReady) {
    els.insightGeminiDot.style.background = 'var(--warm)';
    els.insightGeminiLabel.textContent = 'Models ready — Gemini offline (fallback mode)';
  } else {
    els.insightGeminiDot.style.background = 'var(--red)';
    els.insightGeminiLabel.textContent = 'Models not trained — train first';
  }
}

// ── Algorithms ───────────────────────────────────────────────
function getTaskType() {
  return document.querySelector('input[name="taskType"]:checked')?.value || 'demand';
}

function renderAlgorithms() {
  state.taskType = getTaskType();
  const list = state.algorithms[state.taskType] || [];
  els.algorithmList.innerHTML = list.map(algo => `
    <label class="algo-label">
      <input type="checkbox" name="algorithmChoice" value="${algo}" checked />
      <span>${algo.replace(/_/g, ' ')}</span>
    </label>
  `).join('');
  if (els.heroAlgos) {
    const total = (state.algorithms.demand?.length || 0) + (state.algorithms.eta?.length || 0);
    els.heroAlgos.textContent = total;
  }
}

function selectedAlgorithms() {
  return [...document.querySelectorAll('input[name="algorithmChoice"]:checked')].map(i => i.value);
}

async function loadAlgorithms() {
  try {
    const r = await fetch('/api/v1/training/algorithms');
    if (!r.ok) throw new Error('Failed to load algorithms');
    state.algorithms = await r.json();
    renderAlgorithms();
  } catch (err) {
    toast(err.message, 'error');
  }
}

// ── Dataset cards ─────────────────────────────────────────────
function renderDatasetCards(datasets) {
  const total = Object.values(datasets).reduce((s, d) => s + Number(d.rows || 0), 0);
  if (els.heroRows) els.heroRows.textContent = total.toLocaleString();

  els.datasetCards.innerHTML = Object.values(datasets).map(d => `
    <article class="dataset-card">
      <div class="dataset-card__top">
        <div>
          <p class="dataset-card__type">${d.task_type.toUpperCase()}</p>
          <p class="dataset-card__title">Synthetic CSV Dataset</p>
        </div>
        <span class="dataset-card__pill">${d.rows.toLocaleString()} rows</span>
      </div>
      <div class="split-bars">
        <div>
          <div class="split-bar__head"><span>Train split</span><span>${d.train_rows.toLocaleString()}</span></div>
          <div class="split-bar__track"><div class="split-bar__fill" style="width:${Math.round(d.train_rows/d.rows*100)}%"></div></div>
        </div>
        <div>
          <div class="split-bar__head"><span>Test split</span><span>${d.test_rows.toLocaleString()}</span></div>
          <div class="split-bar__track"><div class="split-bar__fill" style="width:${Math.round(d.test_rows/d.rows*100)}%"></div></div>
        </div>
      </div>
      <p class="dataset-card__path">${d.full_path}</p>
    </article>
  `).join('');
}

// ── Data generation ───────────────────────────────────────────
async function generateData(force = false) {
  if (els.generateDataBtn) els.generateDataBtn.disabled = true;
  if (els.dataStatus) els.dataStatus.textContent = force ? 'Regenerating CSV files…' : 'Loading datasets…';
  try {
    const r = await fetch('/api/v1/data/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ force }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || 'Failed to generate data');
    state.datasetInfo = data.datasets;
    renderDatasetCards(data.datasets);
    if (els.dataStatus) els.dataStatus.textContent = 'Synthetic CSV datasets are ready.';
    if (force) toast('Datasets regenerated successfully', 'success');
  } catch (err) {
    if (els.dataStatus) els.dataStatus.textContent = `Error: ${err.message}`;
    toast(err.message, 'error');
  } finally {
    if (els.generateDataBtn) els.generateDataBtn.disabled = false;
  }
}

// ── Training ──────────────────────────────────────────────────
async function startTraining() {
  state.taskType = getTaskType();
  const algorithms = selectedAlgorithms();
  if (!algorithms.length) { toast('Select at least one algorithm', 'error'); return; }

  els.trainBtn.disabled = true;
  if (els.saveSelectionBtn) els.saveSelectionBtn.disabled = true;
  setBadge('running', 'Starting');
  setProgress(5, 'Submitting training job…');
  [els.jobId, els.jobId2].forEach(el => { if (el) el.textContent = 'Creating job…'; });

  // Clear logs
  [els.progressLog, els.progressLog2].forEach(el => { if (el) el.innerHTML = ''; });

  try {
    const r = await fetch('/api/v1/training/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        task_type: state.taskType,
        algorithms,
        force_regenerate_data: els.forceRegenData?.checked || false,
      }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || 'Failed to create job');
    state.jobId = data.job_id;
    [els.jobId, els.jobId2].forEach(el => { if (el) el.textContent = `Job ${state.jobId.slice(0, 8)}…`; });
    setBadge('running', 'Running');
    toast(`Training job started (${state.taskType})`, 'info');
    pollJob();
  } catch (err) {
    setBadge('failed', 'Failed');
    setProgress(0, err.message);
    els.trainBtn.disabled = false;
    toast(err.message, 'error');
  }
}

async function pollJob() {
  if (!state.jobId) return;
  if (state.jobPoller) { clearInterval(state.jobPoller); state.jobPoller = null; }

  let finished = false;

  const update = async () => {
    const r = await fetch(`/api/v1/training/jobs/${state.jobId}`);
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || 'Failed to fetch job status');

    setProgress(data.progress || 0, data.message || 'Training…');

    if (data.status === 'success') {
      finished = true;
      if (state.jobPoller) { clearInterval(state.jobPoller); state.jobPoller = null; }
      setBadge('success', 'Complete');
      els.trainBtn.disabled = false;
      setProgress(100, 'Training complete');
      renderComparison(data.result, state.taskType);
      toast(`Training complete — best model: ${data.result?.model_name || 'done'}`, 'success');
      navigate('compare');
    } else if (data.status === 'failed') {
      finished = true;
      if (state.jobPoller) { clearInterval(state.jobPoller); state.jobPoller = null; }
      setBadge('failed', 'Failed');
      els.trainBtn.disabled = false;
      toast(data.error || 'Training failed', 'error');
    }
  };

  // First poll — if already done, the interval is never created
  try { await update(); } catch (err) {
    setBadge('failed', 'Failed'); toast(err.message, 'error'); return;
  }

  // Only start the interval if the job is still in progress
  if (!finished) {
    state.jobPoller = setInterval(() => {
      update().catch(err => {
        clearInterval(state.jobPoller);
        state.jobPoller = null;
        setBadge('failed', 'Failed');
        toast(err.message, 'error');
        els.trainBtn.disabled = false;
      });
    }, 1200);
  }
}

/** Escape a string for safe insertion into innerHTML. */
function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
// ── Model comparison ──────────────────────────────────────────
function fmt(v, d = 2) {
  const n = Number(v);
  return Number.isNaN(n) ? '—' : n.toFixed(d);
}

function renderComparison(result, taskType) {
  if (!result) return;
  const models = [...(result.models || [])].sort((a, b) => (a.ranking_score ?? 0) - (b.ranking_score ?? 0));
  state.selectedAlgorithm = result.model_name || models[0]?.algorithm;
  const pkKey   = taskType === 'eta' ? 'remaining_minutes_rmse' : 'tickets_sold_rmse';
  const pkLabel = taskType === 'eta' ? 'Remaining RMSE' : 'Demand RMSE';
  const scale   = Math.max(...models.map(m => Number(m.ranking_score ?? 0)), 1);

  if (els.heroBestModel) els.heroBestModel.textContent = result.model_name || 'Ready';

  // Banner
  els.bestModelBanner.classList.remove('hidden');
  els.bestModelBanner.innerHTML = `
    Recommended: <strong>${escHtml(result.model_name)}</strong> — ranked by ${escHtml(pkLabel)}.
    Inspect all models below and override if needed.
  `;

  // Model cards
  els.comparisonTable.innerHTML = models.map((m, i) => {
    const score = Number(m.ranking_score ?? 0);
    const barPct = scale ? Math.max(10, 100 - (score / scale) * 100) : 100;
    const r2Pct  = Math.min(100, Math.max(8, (Number(m.metrics?.overall_r2 ?? 0) + 1) * 50));
    const isBest = m.algorithm === result.model_name;
    const isSel  = m.algorithm === state.selectedAlgorithm;
    return `
      <article class="model-card ${isBest ? 'model-card--best' : ''} ${isSel ? 'model-card--selected' : ''}">
        <div>
          <p class="model-card__rank">Rank ${i + 1}</p>
          <p class="model-card__name">${escHtml(m.algorithm.replace(/_/g, ' '))}</p>
          <p class="model-card__time">Train time: ${fmt(m.training_time_seconds)}s</p>
        </div>
        <div class="model-card__badges">
          ${isBest ? '<span class="badge badge--success">Best model</span>' : ''}
          <span class="badge badge--idle">score ${fmt(score)}</span>
        </div>
        <div class="model-card__metrics">
          <div>
            <div class="mc-metric__head"><span>${pkLabel}</span><span>${fmt(m.metrics?.[pkKey])}</span></div>
            <div class="mc-bar"><div class="mc-bar__fill" style="width:${barPct}%"></div></div>
          </div>
          <div>
            <div class="mc-metric__head"><span>Overall RMSE</span><span>${fmt(m.metrics?.overall_rmse)}</span></div>
            <div class="mc-bar"><div class="mc-bar__fill" style="width:${barPct}%"></div></div>
          </div>
          <div>
            <div class="mc-metric__head"><span>R²</span><span>${fmt(m.metrics?.overall_r2)}</span></div>
            <div class="mc-bar"><div class="mc-bar__fill" style="width:${r2Pct}%"></div></div>
          </div>
        </div>
        <div class="model-card__select">
          <label>
            <input type="radio" name="selectedModel" value="${escHtml(m.algorithm)}" ${isSel ? 'checked' : ''} />
            ${isBest ? 'Recommended — save this' : 'Override — save this'}
          </label>
        </div>
      </article>
    `;
  }).join('');

  // Bar chart
  els.chartArea.innerHTML = `
    <div class="chart-section">
      <p class="chart-section__title">Score comparison (lower is better)</p>
      <div class="chart-rows">
        ${models.map(m => {
          const score = Number(m.ranking_score ?? 0);
          const pct = scale ? Math.max(8, 100 - (score / scale) * 100) : 100;
          return `
            <div class="chart-row">
              <span class="chart-row__label">${escHtml(m.algorithm.replace(/_/g, ' '))}</span>
              <div class="chart-track"><div class="chart-fill" style="width:${pct}%"></div></div>
              <span class="chart-row__score">${fmt(score)}</span>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;

  els.saveSelectionBtn.disabled = false;
  els.saveSelectionBtn.dataset.taskType = taskType;
  els.saveSelectionBtn.dataset.jobId = state.jobId || '';
  els.saveSelectionBtn.dataset.default = state.selectedAlgorithm;
}

// ── Save model selection ──────────────────────────────────────
async function saveSelectedModel() {
  const taskType  = els.saveSelectionBtn.dataset.taskType;
  const jobId     = els.saveSelectionBtn.dataset.jobId;
  const selected  = document.querySelector('input[name="selectedModel"]:checked');
  const algorithm = selected?.value || els.saveSelectionBtn.dataset.default;
  if (!taskType || !jobId || !algorithm) return;

  try {
    const r = await fetch(`/api/v1/training/jobs/${jobId}/select`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task_type: taskType, algorithm }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || 'Failed to save');
    els.bestModelBanner.innerHTML = `<strong>${algorithm}</strong> is now the active ${taskType} model.`;
    toast(`${algorithm} saved as active ${taskType} model`, 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
}

// ── Predict ───────────────────────────────────────────────────
function setDateDefaults() {
  const today = new Date().toISOString().slice(0, 10);
  const now   = new Date().toISOString().slice(0, 16);
  const dDate = $('d_trip_date');
  const eTime = $('e_departure_time');
  if (dDate && !dDate.value) dDate.value = today;
  if (eTime && !eTime.value) eTime.value = now;
  // Insight view defaults
  const iDate = $('i_trip_date');
  const iTime = $('i_departure_time');
  if (iDate && !iDate.value) iDate.value = today;
  if (iTime && !iTime.value) iTime.value = now;
}

function renderPredictResult(el, result, isError = false) {
  if (!el) return;
  el.classList.remove('hidden', 'predict-result--error');
  if (isError) { el.classList.add('predict-result--error'); el.innerHTML = `<p class="predict-result__val">${result}</p>`; return; }

  const preds = result.predictions?.[0] || {};
  const rows = Object.entries(preds).map(([k, v]) => `
    <div class="predict-result__row">
      <span class="predict-result__key">${escHtml(k.replace(/_/g, ' '))}</span>
      <span class="predict-result__val">${escHtml(typeof v === 'number' ? v.toFixed(2) : String(v))}</span>
    </div>
  `).join('');
  el.innerHTML = `
    <p class="predict-result__label">Model: ${escHtml(result.model_name)}</p>
    <div>${rows}</div>
  `;
}

async function predictDemand() {
  const btn = els.demandPredictBtn;
  btn.disabled = true;
  try {
    const payload = {
      trip_date:       $('d_trip_date').value || new Date().toISOString().slice(0,10),
      route_id:        parseInt($('d_route_id').value) || 1,
      capacity:        parseFloat($('d_capacity').value) || 48,
      temperature:     parseFloat($('d_temperature').value) || 22,
      previous_demand: parseFloat($('d_prev_demand').value) || 40,
      is_holiday:      $('d_is_holiday').checked ? 1 : 0,
    };
    const r = await fetch('/api/v1/forecast/demand', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || 'Prediction failed');
    renderPredictResult(els.demandResult, data);
    toast('Demand prediction complete', 'success');
  } catch (err) {
    renderPredictResult(els.demandResult, err.message, true);
    toast(err.message, 'error');
  } finally { btn.disabled = false; }
}

async function predictETA() {
  const btn = els.etaPredictBtn;
  btn.disabled = true;
  try {
    const payload = {
      departure_time:          $('e_departure_time').value || new Date().toISOString(),
      route_id:                parseInt($('e_route_id').value) || 1,
      distance_km:             parseFloat($('e_distance_km').value) || 120,
      planned_duration_minutes: parseFloat($('e_planned_duration').value) || 180,
      traffic_index:           parseFloat($('e_traffic_index').value) || 0.3,
      weather_index:           parseFloat($('e_weather_index').value) || 0.2,
    };
    const r = await fetch('/api/v1/forecast/eta', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || 'Prediction failed');
    renderPredictResult(els.etaResult, data);
    toast('ETA prediction complete', 'success');
  } catch (err) {
    renderPredictResult(els.etaResult, err.message, true);
    toast(err.message, 'error');
  } finally { btn.disabled = false; }
}

// ── Wire all events ───────────────────────────────────────────
function wireEvents() {
  wireNavigation();

  els.generateDataBtn?.addEventListener('click', () => generateData(true));
  els.trainBtn?.addEventListener('click', startTraining);
  els.refreshAlgorithmsBtn?.addEventListener('click', () => loadAlgorithms());
  els.saveSelectionBtn?.addEventListener('click', saveSelectedModel);
  els.demandPredictBtn?.addEventListener('click', predictDemand);
  els.etaPredictBtn?.addEventListener('click', predictETA);
  els.insightBtn?.addEventListener('click', runInsight);

  document.querySelectorAll('input[name="taskType"]').forEach(input => {
    input.addEventListener('change', () => {
      state.taskType = getTaskType();
      renderAlgorithms();
    });
  });
}

// ── Bootstrap ─────────────────────────────────────────────────
async function bootstrap() {
  wireEvents();
  setDateDefaults();
  startHealthPolling();
  await loadAlgorithms();
  await generateData(false);
  setProgress(0, 'Ready');
  setBadge('idle', 'Idle');
}

bootstrap().catch(err => {
  setBadge('failed', 'Error');
  toast(err.message, 'error');
});

// ═══════════════════════════════════════════════════════════════════════════
// ── INSIGHTS (Qwen BI) ───────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════

/** Colour map for insight label prefixes. */
const INSIGHT_LABEL_STYLES = {
  'FACT':           { bg: 'rgba(92,225,230,0.12)', border: 'var(--accent)',  icon: '📊' },
  'ANALYSIS':       { bg: 'rgba(155,140,255,0.12)', border: 'var(--purple)', icon: '🔍' },
  'RECOMMENDATION': { bg: 'rgba(93,232,160,0.12)',  border: 'var(--green)',  icon: '💡' },
};

/**
 * Parse the Qwen narrative into labelled paragraphs and render them as
 * styled cards so each FACT / ANALYSIS / RECOMMENDATION stands out clearly.
 */
function renderNarrative(text) {
  if (!text) return '<p class="text-muted">No narrative available.</p>';

  // Split on blank lines or on lines that start with a label
  const paragraphs = text
    .split(/\n{2,}|\n(?=FACT|ANALYSIS|RECOMMENDATION)/g)
    .map(p => p.trim())
    .filter(Boolean);

  return paragraphs.map(para => {
    let label = null;
    let body  = para;

    for (const key of Object.keys(INSIGHT_LABEL_STYLES)) {
      if (para.startsWith(key + ':') || para.startsWith(key + ' ')) {
        label = key;
        body  = para.slice(key.length).replace(/^[:\s]+/, '').trim();
        break;
      }
    }

    if (label) {
      const style = INSIGHT_LABEL_STYLES[label];
      return `
        <div class="insight-block" style="
          background: ${style.bg};
          border-left: 3px solid ${style.border};
          border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
          padding: 12px 16px;
          margin-bottom: 12px;
        ">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
            <span style="font-size:1rem;">${style.icon}</span>
            <span style="
              font-size:.72rem;font-weight:700;text-transform:uppercase;
              letter-spacing:.1em;color:${style.border};
            ">${escHtml(label)}</span>
          </div>
          <p style="font-size:.92rem;line-height:1.65;color:var(--text);">${escHtml(body)}</p>
        </div>
      `;
    }

    // Unlabelled paragraph — render plainly
    return `<p style="font-size:.9rem;line-height:1.65;margin-bottom:10px;color:var(--text-sub);">${escHtml(para)}</p>`;
  }).join('');
}

/**
 * Render the KPI strip — demand + ETA side by side.
 */
function renderInsightKpis(demand, eta) {
  const strip = els.insightKpiStrip;
  if (!strip) return;
  if (!demand && !eta) { strip.style.display = 'none'; return; }

  const cards = [];

  if (demand) {
    const occ  = (demand.occupancy_pct * 100).toFixed(1);
    const band = demand.utilisation_band;
    const bandColor =
      demand.occupancy_pct >= 0.85 ? 'var(--red)' :
      demand.occupancy_pct >= 0.65 ? 'var(--warm)' :
      demand.occupancy_pct >= 0.35 ? 'var(--green)' : 'var(--text-muted)';

    cards.push(`
      <div class="kpi-card kpi-card--accent">
        <div>
          <p class="kpi-card__label">Occupancy</p>
          <p class="kpi-card__value" style="color:${bandColor};">${occ}%</p>
          <p class="kpi-card__sub">${escHtml(band)}</p>
        </div>
      </div>
      <div class="kpi-card kpi-card--warm">
        <div>
          <p class="kpi-card__label">Predicted Tickets</p>
          <p class="kpi-card__value">${demand.predicted_tickets.toLocaleString()}</p>
          <p class="kpi-card__sub">of ${demand.capacity} seats</p>
        </div>
      </div>
      <div class="kpi-card kpi-card--cool">
        <div>
          <p class="kpi-card__label">Revenue Estimate</p>
          <p class="kpi-card__value">${Math.round(demand.revenue_estimate_etb).toLocaleString()} ETB</p>
          <p class="kpi-card__sub">${Math.round(demand.lost_revenue_etb).toLocaleString()} ETB lost</p>
        </div>
      </div>
    `);
  }

  if (eta) {
    const delayColor =
      eta.delay_minutes > 30 ? 'var(--red)' :
      eta.delay_minutes > 10 ? 'var(--warm)' : 'var(--green)';
    cards.push(`
      <div class="kpi-card kpi-card--purple">
        <div>
          <p class="kpi-card__label">Delay</p>
          <p class="kpi-card__value" style="color:${delayColor};">
            ${eta.delay_minutes > 0 ? '+' : ''}${eta.delay_minutes.toFixed(0)} min
          </p>
          <p class="kpi-card__sub">${escHtml(eta.delay_band)} · ${eta.punctuality_score}/100</p>
        </div>
      </div>
    `);
  }

  strip.innerHTML = cards.join('');
  strip.style.display = '';
}

/**
 * Render scenario cards.
 */
function renderInsightScenarios(scenarios) {
  const el = els.insightScenarios;
  if (!el || !scenarios?.length) { if (el) el.style.display = 'none'; return; }

  el.innerHTML = `
    <div class="card">
      <div class="card__header">
        <h2 class="card__title">Scenario Analysis</h2>
        <span class="badge badge--idle">Analytics Engine</span>
      </div>
      ${scenarios.map(s => {
        const positive = s.expected_revenue_etb >= 0;
        const color    = positive ? 'var(--green)' : 'var(--warm)';
        const prefix   = positive ? '+' : '';
        return `
          <div style="
            border:1px solid var(--border-med);border-radius:var(--radius-sm);
            padding:14px 16px;margin-bottom:12px;
          ">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
              <div>
                <p style="font-weight:600;font-size:.9rem;">${escHtml(s.label)}</p>
                <p style="color:var(--text-sub);font-size:.85rem;margin-top:4px;">${escHtml(s.action)}</p>
              </div>
              <div style="text-align:right;flex-shrink:0;">
                <p style="font-weight:700;color:${color};font-size:1rem;">
                  ${prefix}${Math.abs(Math.round(s.expected_revenue_etb)).toLocaleString()} ETB
                </p>
                <p style="color:var(--text-muted);font-size:.75rem;">
                  ~${Math.round(s.expected_passengers)} passengers · ${escHtml(s.confidence)}
                </p>
              </div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
  el.style.display = '';
}

/**
 * Render operational alert flags.
 */
function renderInsightFlags(flags) {
  const el = els.insightFlags;
  if (!el || !flags?.length) { if (el) el.style.display = 'none'; return; }

  el.innerHTML = `
    <div style="
      background:rgba(255,112,112,0.08);border:1px solid rgba(255,112,112,0.25);
      border-radius:var(--radius-sm);padding:14px 16px;
    ">
      <p style="font-size:.78rem;font-weight:700;text-transform:uppercase;
                letter-spacing:.08em;color:var(--red);margin-bottom:8px;">
        ⚠ Operational Alerts
      </p>
      ${flags.map(f => `
        <p style="font-size:.88rem;color:var(--text-sub);margin-bottom:4px;">
          • ${escHtml(f)}
        </p>
      `).join('')}
    </div>
  `;
  el.style.display = '';
}

/**
 * Main insights handler — calls the API and renders all output sections.
 */
async function runInsight() {
  const btn = els.insightBtn;
  if (!btn) return;
  btn.disabled = true;
  btn.textContent = 'Generating…';

  // Hide previous results, show placeholder spinner-like state
  if (els.insightPlaceholder) {
    els.insightPlaceholder.style.display = '';
    els.insightPlaceholder.innerHTML = `
      <div style="text-align:center;padding:48px 24px;color:var(--text-muted);">
        <p style="font-size:.9rem;">Querying demand forecast, ETA model, and Gemini…</p>
        <p style="font-size:.8rem;margin-top:6px;">This may take a few seconds while Gemini generates the narrative.</p>
      </div>
    `;
  }
  if (els.insightKpiStrip)      els.insightKpiStrip.style.display     = 'none';
  if (els.insightScenarios)     els.insightScenarios.style.display    = 'none';
  if (els.insightFlags)         els.insightFlags.style.display        = 'none';
  if (els.insightNarrativeCard) els.insightNarrativeCard.style.display = 'none';

  try {
    const payload = {
      route_id:                 parseInt($('i_route_id')?.value)       || 1,
      trip_date:                $('i_trip_date')?.value                 || new Date().toISOString().slice(0,10),
      departure_time:           $('i_departure_time')?.value           || new Date().toISOString().slice(0,16),
      capacity:                 parseFloat($('i_capacity')?.value)     || 48,
      avg_ticket_price_etb:     parseFloat($('i_ticket_price')?.value) || 85,
      previous_demand:          parseFloat($('i_prev_demand')?.value)  || 40,
      distance_km:              parseFloat($('i_distance_km')?.value)  || 120,
      traffic_index:            parseFloat($('i_traffic_index')?.value)|| 0.3,
      weather_index:            parseFloat($('i_weather_index')?.value)|| 0.2,
      is_holiday:               $('i_is_holiday')?.checked ? 1 : 0,
      additional_context:       $('i_extra_context')?.value?.trim()    || null,
    };

    const r    = await fetch('/api/v1/insights', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(payload),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || data.message || 'Insight request failed');

    // Hide placeholder
    if (els.insightPlaceholder) els.insightPlaceholder.style.display = 'none';

    // KPIs
    renderInsightKpis(data.demand_kpis, data.eta_kpis);

    // Scenarios
    renderInsightScenarios(data.scenarios);

    // Flags
    renderInsightFlags(data.flags);

    // Narrative
    if (els.insightNarrativeCard) {
      els.insightNarrativeCard.style.display = '';
      const sourceLabel = data.gemini_available ? 'Gemini Flash' : 'Structured Summary';
      const sourceBadgeClass = data.gemini_available ? 'badge--success' : 'badge--idle';
      if (els.insightSourceBadge) {
        els.insightSourceBadge.className = `badge ${sourceBadgeClass}`;
        els.insightSourceBadge.textContent = sourceLabel;
      }
      if (els.insightNarrative) {
        els.insightNarrative.innerHTML = renderNarrative(data.insight);
      }
    }

    _updateInsightGeminiBadge(data.gemini_available, !!data.demand_kpis || !!data.eta_kpis);

    const source = data.gemini_available ? 'Gemini Flash' : 'structured fallback';
    toast(`Insight generated via ${source}`, 'success');

  } catch (err) {
    if (els.insightPlaceholder) {
      els.insightPlaceholder.style.display = '';
      els.insightPlaceholder.innerHTML = `
        <div style="text-align:center;padding:40px 24px;color:var(--red);">
          <p style="font-size:.9rem;">⚠ ${escHtml(err.message)}</p>
        </div>
      `;
    }
    toast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = `
      <svg viewBox="0 0 20 20" fill="currentColor" style="width:16px;height:16px;margin-right:6px;">
        <path d="M11 3a1 1 0 10-2 0v1a1 1 0 102 0V3zm4.657 2.757a1 1 0 00-1.414-1.414l-.707.707a1 1 0 001.414 1.414l.707-.707zM18 10a1 1 0 01-1 1h-1a1 1 0 110-2h1a1 1 0 011 1zM5.05 6.464A1 1 0 106.464 5.05l-.707-.707a1 1 0 00-1.414 1.414l.707.707zM5 10a1 1 0 01-1 1H3a1 1 0 110-2h1a1 1 0 011 1zm3 6v-1h4v1a2 2 0 11-4 0zm4-2a4 4 0 10-4 0h4z"/>
      </svg>
      Generate Insight
    `;
  }
}
