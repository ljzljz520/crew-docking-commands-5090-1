/* 靠泊口令 · 船员协作舱交互层（经典脚本，依赖 BK 与 BK.View） */
(function () {
  'use strict';
  const BK = globalThis.BK;
  const $ = (id) => document.getElementById(id);

  const STATUS_TEXT = {
    throwing: '抛缆中', connected: '已接上', secured: '已系紧', slack: '松缆',
    fallen: '已脱落', rejected: '接缆失败', released: '已解开', retracted: '已撤回',
  };
  const DECISION_TEXT = {
    'slack-reberth': '松缆重靠', 'add-stabilizer': '补站稳船', 'slow-first': '先减速', hold: '暂无需处置',
  };

  const ui = { hover: null, armedSlot: null, selectedCrewId: null, paused: false };
  let state = null;
  let activeCopy = null;
  let acc = 0;
  let lastTs = 0;
  const STEP = 0.1; // 与 Node 回归/副本标定一致的固定步长

  // ---------- 工具 ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  }
  function toast(msg, kind) {
    const wrap = $('toastWrap');
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.textContent = msg;
    wrap.appendChild(el);
    while (wrap.children.length > 4) wrap.removeChild(wrap.firstChild);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity .3s';
      setTimeout(() => el.remove(), 320);
    }, 3400);
  }
  function copyById(id) { return BK.INPUT_COPIES.find((c) => c.id === id) || null; }

  // ---------- 状态装载 ----------
  function loadScenario(scenarioId, copy) {
    state = BK.createState(scenarioId);
    activeCopy = copy || null;
    if (copy) {
      const r = BK.startReplay(state, copy);
      if (!r.ok) toast('副本载入失败：' + (r.errors || []).join('；'), 'err');
    }
    ui.hover = null;
    ui.armedSlot = null;
    ui.selectedCrewId = state.crew[0] ? state.crew[0].id : null;
    acc = 0;
    $('scenarioSelect').value = state.scenarioId;
    $('headerScenario').textContent = state.scenario.title + (copy ? ' · 输入副本回放' : ' · 自由操作');
    $('copyLoadStatus').textContent = copy
      ? `当前副本《${copy.title || copy.id}》：${copy.commands.length} 条命令按时间轴回放`
      : '自由操作模式：无脚本，所有车令与缆令由你在舱内下达';
    const slider = $('throttleSlider');
    slider.value = String(state.ship.targetSpeed);
    $('pauseBtn').textContent = '⏸ 暂停';
    ui.paused = false;
    renderCopyActive();
    refreshAll();
    const q = copy ? '?copy=' + encodeURIComponent(copy.id) : '?scenario=' + encodeURIComponent(state.scenarioId);
    window.history.replaceState(null, '', q);
    toast(copy ? `已载入输入副本：${copy.title || copy.id}` : `已进入关卡：${state.scenario.title}`, 'ok');
  }

  function send(cmd) {
    const res = BK.applyCommand(state, cmd);
    if (!res.ok) toast(`指令被拒绝（${res.code}）：${res.message || ''}`, 'err');
    refreshAll();
    return res;
  }

  // ---------- 视图拾取与指针 ----------
  const canvas = $('berthCanvas');
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = BK.WORLD.viewW * dpr;
  canvas.height = BK.WORLD.viewH * dpr;

  function tooltipFor(hit) {
    if (!hit) return '';
    if (hit.type === 'bollard') {
      const b = BK.bollardById(hit.id);
      const berth = BK.berthById(b.berthId);
      const reach = BK.crewReachability(state, b.id)
        .slice(0, 2)
        .map((r) => `${r.name} ${r.dist}m/${r.reach}m${r.ok ? ' 可达' : ''}`)
        .join('；');
      return `<b style="color:${berth.color}">${esc(b.label)}</b><br>${esc(berth.name)} · ${BK.SLOT_LABEL[b.slot]}<br><span class="muted">${esc(reach)}</span><br><span style="color:#67e8f9">点击下达${BK.SLOT_SHORT[b.slot]}口令</span>`;
    }
    if (hit.type === 'cleat') {
      return `<b>船${BK.SLOT_SHORT[hit.id]} cleat</b><br>点击锁定${BK.SLOT_LABEL[hit.id]}（高亮对应桩位）`;
    }
    const c = BK.crewById(state, hit.id);
    const st = BK.stationById(c.stationId);
    return `<b style="color:#c4b5fd">${esc(c.name)} · ${esc(c.role)}</b><br>站位：${esc(st ? st.label : c.stationId)} · 可达半径 ${c.reach}m<br>点击选中并显示可达圈`;
  }

  canvas.addEventListener('mousemove', (e) => {
    const lp = BK.View.logicalFromEvent(canvas, e);
    const w = BK.View.worldFromLogical(lp.x, lp.y);
    const hit = BK.View.pick(state, w.x, w.y);
    ui.hover = hit;
    const tip = $('canvasTooltip');
    if (hit) {
      tip.innerHTML = tooltipFor(hit);
      tip.style.display = 'block';
      const wrapRect = $('viewWrap').getBoundingClientRect();
      const rect = canvas.getBoundingClientRect();
      const scaleX = rect.width / BK.WORLD.viewW;
      const scaleY = rect.height / BK.WORLD.viewH;
      let tx = (lp.x * scaleX) + 14;
      let ty = (lp.y * scaleY) + 14;
      tx = Math.min(tx, wrapRect.width - 210);
      ty = Math.min(ty, wrapRect.height - 90);
      tip.style.left = tx + 'px';
      tip.style.top = ty + 'px';
      canvas.style.cursor = 'pointer';
    } else {
      tip.style.display = 'none';
      canvas.style.cursor = 'crosshair';
    }
  });
  canvas.addEventListener('mouseleave', () => {
    ui.hover = null;
    $('canvasTooltip').style.display = 'none';
  });
  canvas.addEventListener('click', (e) => {
    const lp = BK.View.logicalFromEvent(canvas, e);
    const w = BK.View.worldFromLogical(lp.x, lp.y);
    const hit = BK.View.pick(state, w.x, w.y);
    if (!hit) return;
    if (hit.type === 'crew') {
      ui.selectedCrewId = hit.id;
      syncCrewSelection();
      toast(`已选中 ${BK.crewById(state, hit.id).name}，虚线圆为其可达范围`, 'ok');
    } else if (hit.type === 'cleat') {
      ui.armedSlot = hit.slot;
      toast(`已锁定${BK.SLOT_LABEL[hit.slot]}：点击视图中同色 ${hit.slot === 'mid' ? '补缆' : BK.SLOT_SHORT[hit.slot]}桩下口令`);
    } else if (hit.type === 'bollard') {
      ui.armedSlot = hit.slot;
      issueToBollard(hit.id);
    }
  });

  function issueToBollard(bollardId) {
    const b = BK.bollardById(bollardId);
    if (!b) return;
    let crewId;
    if (ui.selectedCrewId) {
      const r = BK.crewReachability(state, bollardId).find((x) => x.crewId === ui.selectedCrewId);
      if (r && r.ok) crewId = ui.selectedCrewId;
    }
    const res = send({ type: 'line-order', slot: b.slot, bollardId, crewId });
    if (res.ok) toast(`缆令已下达：${res.rope.id} → ${b.label}（${res.rope.crewName}）`, 'ok');
  }

  // ---------- 面板：局面/副本选择 ----------
  function buildScenarioSelect() {
    const sel = $('scenarioSelect');
    sel.innerHTML = BK.SCENARIOS.map((s) => `<option value="${esc(s.id)}">${esc(s.title)}</option>`).join('');
    sel.addEventListener('change', () => loadScenario(sel.value, null));
  }
  function buildCopyList() {
    const box = $('copyList');
    box.innerHTML = '';
    BK.INPUT_COPIES.forEach((c) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn copy-btn';
      btn.dataset.copyId = c.id;
      btn.innerHTML = `<span class="t">${esc(c.title)}</span><span class="d">${esc(c.description || '')}</span>`;
      box.appendChild(btn);
    });
    box.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-copy-id]');
      if (!btn) return;
      const copy = copyById(btn.dataset.copyId);
      if (copy) loadScenario(copy.scenarioId, copy);
    });
  }
  function renderCopyActive() {
    document.querySelectorAll('#copyList .copy-btn').forEach((b) => {
      b.classList.toggle('primary', !!activeCopy && b.dataset.copyId === activeCopy.id);
    });
  }

  $('copyFile').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const copy = JSON.parse(await file.text());
      const v = BK.validateCopy(copy);
      if (!v.ok) { toast('副本不合法：' + v.errors.join('；'), 'err'); return; }
      loadScenario(copy.scenarioId, copy);
    } catch (err) {
      toast('JSON 解析失败：' + err.message, 'err');
    } finally {
      e.target.value = '';
    }
  });

  document.querySelectorAll('[data-action="restart"]').forEach((b) => {
    b.addEventListener('click', () => loadScenario(state.scenarioId, activeCopy));
  });
  $('pauseBtn').addEventListener('click', () => {
    ui.paused = !ui.paused;
    $('pauseBtn').textContent = ui.paused ? '▶ 继续' : '⏸ 暂停';
  });

  // ---------- 船控 ----------
  const slider = $('throttleSlider');
  slider.addEventListener('input', () => {
    const v = parseFloat(slider.value);
    state.ship.targetSpeed = v;
    state.ship.brakeTimer = 0;
    $('targetValue').textContent = v.toFixed(2);
  });
  slider.addEventListener('change', () => {
    send({ type: 'throttle', value: parseFloat(slider.value) });
  });
  $('brakeBtn').addEventListener('click', () => send({ type: 'brake', amount: 0.55 }));
  $('stopBtn').addEventListener('click', () => { slider.value = '0'; send({ type: 'throttle', value: 0 }); });
  $('earlyDepartBtn').addEventListener('click', () => {
    send({ type: 'early-depart', value: 2.0 });
    toast('已记录“提前离位”尝试：必要缆位未齐时，成绩单将独立复算为未完成', 'err');
  });
  $('settleBtn').addEventListener('click', () => {
    const res = send({ type: 'settle', reason: 'ui-settle' });
    if (res.ok && res.scorecard) {
      const c = res.scorecard;
      toast(c.complete ? `结算完成：${c.total} 分（等级 ${c.grade}）` : `结算：靠泊未完成，${c.total} 分（${c.grade}）`, c.complete ? 'ok' : 'err');
    }
  });

  // ---------- 缆位快捷口令 ----------
  function quickOrder(slot) {
    const rec = BK.recommendOrder(state, slot);
    let crewId = rec.crewId;
    if (ui.selectedCrewId) {
      const r = BK.crewReachability(state, rec.bollardId).find((x) => x.crewId === ui.selectedCrewId);
      if (r && r.ok) crewId = ui.selectedCrewId;
    }
    const res = send({ type: 'line-order', slot, bollardId: rec.bollardId, crewId: crewId || undefined });
    if (res.ok) toast(`${BK.SLOT_SHORT[slot]}口令已下达 → ${rec.bollardLabel}（${res.rope.crewName}）`, 'ok');
  }
  $('orderBowBtn').addEventListener('click', () => quickOrder('bow'));
  $('orderSternBtn').addEventListener('click', () => quickOrder('stern'));
  $('orderMidBtn').addEventListener('click', () => quickOrder('mid'));

  // ---------- 恢复宏 ----------
  function runMacro(path) {
    const m = BK.buildRecoveryMacro(state, path);
    if (!m.ok) { toast(`处置宏不可用（${m.code}）：${m.message || ''}`, 'err'); return; }
    BK.enqueueMacro(state, m.entries);
    toast(`已编排「${DECISION_TEXT[path] || path}」宏：${m.entries.length} 条口令按时间轴自动执行`, 'ok');
    refreshLists();
  }
  $('macroRecBtn').addEventListener('click', () => {
    const d = BK.decideRecovery(state);
    if (d.decision === 'slack-reberth' || d.decision === 'add-stabilizer') runMacro(d.decision);
    else toast(`当前不适合自动处置：${d.advice}`);
  });
  $('macroSlackBtn').addEventListener('click', () => runMacro('slack-reberth'));
  $('macroStabBtn').addEventListener('click', () => runMacro('add-stabilizer'));

  // ---------- 船员列表 ----------
  function renderCrew() {
    const box = $('crewList');
    box.innerHTML = state.crew.map((c) => {
      const st = BK.stationById(c.stationId);
      const moving = c.moving ? `移动中 ${Math.round(c.moving.progress * 100)}% → ${BK.stationById(c.moving.stationId).label}` : `站位：${st ? st.label : c.stationId}`;
      const opts = BK.LAYOUT.stations.map((s) => `<option value="${s.id}"${s.id === c.stationId ? ' selected' : ''}>${esc(s.label)}</option>`).join('');
      return `
        <div class="crew-row${c.id === ui.selectedCrewId ? ' sel' : ''}" data-crew="${c.id}">
          <span class="crew-dot" style="color:var(--purple)"></span>
          <div style="min-width:0;flex:1">
            <div class="nm">${esc(c.name)} <span class="muted" style="font-weight:500">${esc(c.role)}</span></div>
            <div class="st js-crew-st">${esc(moving)}</div>
          </div>
          <span class="reach">R ${c.reach.toFixed(1)}m</span>
          <select class="crew-move-select" data-crew="${c.id}" title="安排该船员沿渡口通道换位" style="width:auto;max-width:118px;padding:4px 6px;font-size:11px">${opts}</select>
        </div>`;
    }).join('');
  }
  function syncCrewSelection() {
    document.querySelectorAll('.crew-row').forEach((row) => {
      row.classList.toggle('sel', row.dataset.crew === ui.selectedCrewId);
    });
  }
  $('crewList').addEventListener('click', (e) => {
    if (e.target.closest('select')) return;
    const row = e.target.closest('.crew-row');
    if (!row) return;
    ui.selectedCrewId = row.dataset.crew;
    syncCrewSelection();
  });
  $('crewList').addEventListener('change', (e) => {
    const sel = e.target.closest('.crew-move-select');
    if (!sel) return;
    const crewId = sel.dataset.crew;
    const res = send({ type: 'move-crew', crewId, stationId: sel.value });
    if (res.ok) toast(`已安排 ${BK.crewById(state, crewId).name} 换位至 ${BK.stationById(sel.value).label}`, 'ok');
  });
  function updateCrewStatus() {
    state.crew.forEach((c) => {
      const row = document.querySelector(`.crew-row[data-crew="${c.id}"]`);
      if (!row) return;
      const st = BK.stationById(c.stationId);
      const txt = c.moving
        ? `移动中 ${Math.round(c.moving.progress * 100)}% → ${BK.stationById(c.moving.stationId).label}`
        : `站位：${st ? st.label : c.stationId}`;
      const el = row.querySelector('.js-crew-st');
      if (el && el.textContent !== txt) el.textContent = txt;
    });
  }

  // ---------- 泊位侧撤回列表 ----------
  function statusPill(status) {
    return `<span class="status-pill ${status}">${STATUS_TEXT[status] || status}</span>`;
  }
  function renderWithdraw() {
    const box = $('withdrawLane');
    const orders = state.commands.filter((c) => c.type === 'line-order').slice().reverse();
    if (!orders.length) {
      box.innerHTML = `<div class="empty-note">暂无泊位缆绳指令。在俯视图点击系缆桩，或使用上方“下首缆/尾缆/补横缆”口令。撤回通道只处理泊位侧（channel=berth）的在途缆令。</div>`;
      return;
    }
    box.innerHTML = orders.map((c) => {
      const rope = c.ropeId ? BK.ropeById(state, c.ropeId) : null;
      const b = c.bollardId ? BK.bollardById(c.bollardId) : null;
      const berth = b ? BK.berthById(b.berthId) : null;
      const status = rope ? rope.status : (c.status === 'cancelled' ? 'retracted' : 'throwing');
      const withdrawable = !!rope && ['throwing', 'connected', 'slack'].includes(rope.status);
      const action = withdrawable
        ? `<button class="btn danger sm" data-withdraw="${esc(c.id)}" type="button">撤回</button>`
        : `<span class="tag">${rope && rope.status === 'secured' ? '已系紧·不可撤回' : STATUS_TEXT[status] || status}</span>`;
      return `
        <div class="withdraw-item">
          <div class="wi-main">
            <div class="wi-id">${esc(c.id)}${rope ? ' · ' + esc(rope.id) : ''}</div>
            <div>${BK.SLOT_SHORT[c.slot] || c.slot} → ${b ? esc(b.label) : '?'} ${berth ? `<span class="tag ${berth.id === 'berth-L' ? 'L' : 'R'}">${esc(berth.short)}</span>` : ''}</div>
            <div style="margin-top:3px">${statusPill(status)}</div>
          </div>
          ${action}
        </div>`;
    }).join('');
  }
  $('withdrawLane').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-withdraw]');
    if (!btn) return;
    send({ type: 'withdraw', targetId: btn.dataset.withdraw });
  });

  // ---------- 缆绳台账 ----------
  function renderRopes() {
    const box = $('ropeLedger');
    if (!state.lines.length) {
      box.innerHTML = `<div class="empty-note">缆绳台账为空。每条缆绳一旦下达即获得终身身份（如 rope-bow-1）并携带所属泊位；脱落、撤回、解开后身份仍保留。</div>`;
      return;
    }
    box.innerHTML = state.lines.slice().reverse().map((r) => {
      const berth = BK.berthById(r.berthId);
      const f = r.factors;
      const factorsTxt = f
        ? `<div class="mono" style="margin-top:3px;color:var(--muted)">三因素 站位 ${Math.round(f.stance * 100)}% · 时机 ${Math.round(f.timing * 100)}% · 船速 ${Math.round(f.speed * 100)}%</div>`
        : '';
      let actions = '';
      if (r.status === 'secured') actions = `<button class="btn sm" data-rope="${esc(r.id)}" data-act="slack" type="button">松缆（保留桩位）</button>
        <button class="btn danger sm" data-rope="${esc(r.id)}" data-act="release" type="button">解缆（失去约束）</button>`;
      else if (r.status === 'slack') actions = `<button class="btn green sm" data-rope="${esc(r.id)}" data-act="tighten" type="button">绞紧恢复</button>
        <button class="btn danger sm" data-rope="${esc(r.id)}" data-act="release" type="button">解缆</button>`;
      else if (['throwing', 'connected'].includes(r.status)) actions = `<button class="btn danger sm" data-rope="${esc(r.id)}" data-act="release" type="button">解缆</button>`;
      return `
        <div class="rope-row">
          <div class="rr-top">
            <span class="rr-id" style="color:${berth.color}">${esc(r.id)}</span>
            <span class="tag ${r.berthId === 'berth-L' ? 'L' : 'R'}">${esc(berth.short)}</span>
            ${statusPill(r.status)}
          </div>
          <div class="rr-meta">${BK.SLOT_LABEL[r.slot]} · ${esc(r.bollardLabel)}（${esc(r.berthName)}）· 执行 ${esc(r.crewName)}${r.fallReason ? ` · 脱落原因 ${esc(r.fallReason)}` : ''}</div>
          ${factorsTxt}
          ${actions ? `<div class="btn-row" style="margin-top:6px">${actions}</div>` : ''}
        </div>`;
    }).join('');
  }
  $('ropeLedger').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-rope][data-act]');
    if (!btn) return;
    const id = btn.dataset.rope;
    const act = btn.dataset.act;
    if (act === 'slack') send({ type: 'slack-line', ropeId: id });
    else if (act === 'tighten') send({ type: 'tighten-line', ropeId: id });
    else if (act === 'release') {
      if (window.confirm(`确认主动解开 ${id}？已建立的约束会立即失效，必要缆位成绩单将更新为未完成。`)) {
        send({ type: 'release-line', ropeId: id, reason: '舱内手动解缆' });
      }
    }
  });

  // ---------- 靠泊成绩单 ----------
  function sparkline(history) {
    const W = 300, H = 46, pad = 5;
    const totals = history.map((h) => h.total);
    if (!totals.length) return '';
    const xy = totals.map((v, i) => {
      const x = totals.length === 1 ? W / 2 : pad + (i * (W - 2 * pad)) / (totals.length - 1);
      const y = H - pad - (Math.max(0, Math.min(100, v)) / 100) * (H - 2 * pad);
      return [x, y];
    });
    const line = xy.map((p, i) => (i === 0 ? `M${p[0].toFixed(1)},${p[1].toFixed(1)}` : `L${p[0].toFixed(1)},${p[1].toFixed(1)}`)).join(' ');
    const y60 = H - pad - 0.6 * (H - 2 * pad);
    const latest = history[history.length - 1];
    const color = latest.complete ? '#34d399' : '#f87171';
    return `
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="成绩单总分复盘曲线">
        <line x1="${pad}" y1="${y60.toFixed(1)}" x2="${W - pad}" y2="${y60.toFixed(1)}" stroke="#21435f" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>
        <path d="${line}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>
      </svg>`;
  }

  function renderScorecard() {
    const body = $('scorecardBody');
    const oldScroll = body.querySelector('.history-scroll');
    const scrollTop = oldScroll ? oldScroll.scrollTop : 0;
    const card = BK.computeScorecard(state);
    const pass = card.complete;
    const gradeText = card.grade === 'INCOMPLETE' ? '未完成（INCOMPLETE）' : `等级 ${card.grade}`;
    const checksHtml = card.checks.map((c) => {
      const bars = c.factors ? ['stance', 'timing', 'speed'].map((k, i) => {
        const labels = { stance: '站位', timing: '时机', speed: '船速' };
        const v = Math.round((c.factors[k] || 0) * 100);
        return `<div class="fbar">${labels[k]} ${v}%<div class="track"><div class="fill" style="width:${v}%${k === 'speed' && c.factors.speed > 0.9 ? ';background:linear-gradient(90deg,#059669,#34d399)' : ''}"></div></div></div>`;
      }).join('') : `<div class="muted" style="font-size:11px">无接缆三因素记录</div>`;
      const sub = c.ok
        ? `${esc(c.ropeId)} → ${esc(c.bollardLabel)}（${esc(c.berthName)}）· 接缆质量 ${Math.round(c.quality * 100)}%`
        : `必要缆位缺失：${esc(c.label)}尚未有 secured 缆绳`;
      return `
        <div class="slot-check">
          <span class="icon ${c.ok ? 'ok' : 'no'}">${c.ok ? '✓' : '✕'}</span>
          <div class="sc-main">
            <div class="sc-title">${esc(c.label)} ${c.ok ? '' : '<span class="tag bad">未核对</span>'}</div>
            <div class="sc-sub">${sub}</div>
            ${c.ok ? `<div class="factor-bars">${bars}</div>` : ''}
          </div>
        </div>`;
    }).join('');

    const notes = [
      ...card.deductions.map((d) => `<div class="note ded">−${d.points} 分 · ${esc(d.note)}</div>`),
      ...card.bonuses.map((b) => `<div class="note bon">+${b.points} 分 · ${esc(b.note)}</div>`),
    ].join('') || `<div class="note muted">暂无加减分；合规撤回不扣分。</div>`;

    const histRows = state.history.slice().reverse().map((h) => {
      const cls = h.complete && h.total >= 80 ? 'hi' : h.total >= 60 ? 'mid' : 'lo';
      return `<div class="hist-row">
        <span class="ht">${h.t.toFixed(1)}s</span>
        <span class="htag" title="${esc(h.tag)}">${esc(h.tag)}</span>
        <span class="hist-chip ${cls}">${h.total} ${esc(h.grade)}</span>
      </div>`;
    }).join('');

    body.innerHTML = `
      <div class="score-hero">
        <div class="score-num ${pass ? 'pass' : 'fail'}">${card.total}</div>
        <div class="score-meta">
          <div class="grade-big">${gradeText}</div>
          <div class="verdict ${pass ? 'pass' : 'fail'}">${pass ? '✓ 靠泊完成：所有必要缆位已核对且船速达标' : '✕ 靠泊未完成：必要缆位未齐，或结算船速 > ' + BK.SETTLE_MAX_SPEED + ' m/s'}</div>
          <div class="muted mono" style="font-size:11.5px;margin-top:3px">必要缆位 ${card.necessaryCount}/${card.requiredCount} · 结算船速 ${card.speed.toFixed(2)} m/s（${card.speedOk ? '达标' : '超限'}）· 用时 ${state.t.toFixed(1)}s / Par ${state.scenario.parTime}s</div>
        </div>
      </div>
      ${checksHtml}
      <div class="breakdown">
        <div class="bd-box"><b>${card.breakdown.necessary}</b><span>必要缆位（60）</span></div>
        <div class="bd-box"><b>${card.breakdown.quality}</b><span>接缆质量（20）</span></div>
        <div class="bd-box"><b>${card.breakdown.process}</b><span>过程与决策（20）</span></div>
      </div>
      <div class="notes-list">${notes}</div>
      <div class="spark">${sparkline(state.history)}</div>
      <div class="history-scroll">${histRows}</div>
      <div class="muted" style="padding:0 14px 12px;font-size:10.5px;font-family:var(--mono)">复算路径：${card.computedBy}（读取必要缆位台账，与引擎状态解耦）</div>
    `;
    const hs = body.querySelector('.history-scroll');
    if (hs) hs.scrollTop = scrollTop;
  }

  // ---------- 日志 ----------
  function renderLog() {
    const list = $('logList');
    const entries = state.log.slice(-80);
    list.innerHTML = entries.map((e) => `
      <div class="log-line kind-${esc(e.kind)}">
        <span class="lt">${e.t.toFixed(1)}s</span><span>${esc(e.text)}</span>
      </div>`).join('');
    $('logCount').textContent = state.log.length + ' 条';
    list.scrollTop = list.scrollHeight;
  }

  // ---------- 高频 HUD 刷新 ----------
  function refreshHud() {
    const s = state.ship;
    $('hudWind').innerHTML = state.wind.shifted
      ? `🌬 风向已改变：横向压力 <b style="color:#fcd34d">+x ${state.wind.lateral.toFixed(2)}</b>（切向右侧泊位）`
      : `🌬 ${esc(state.scenario.wind.beforeText)}：lateral ${state.wind.lateral.toFixed(2)}`;
    $('hudPhase').innerHTML = `t <b>${state.t.toFixed(1)}s</b> · ${state.phase === 'settled' ? '<span style="color:#6ee7b7">已结算</span>' : '<span style="color:#7dd3fc">进行中</span>'} · 船速 <b>${s.speed.toFixed(2)}</b> m/s`;

    $('speedValue').textContent = s.speed.toFixed(2);
    $('targetValue').textContent = s.targetSpeed.toFixed(2);
    if (document.activeElement !== slider) slider.value = String(s.targetSpeed);

    const d = BK.decideRecovery(state);
    const box = $('adviceBox');
    box.className = 'advice ' + d.decision;
    $('adviceText').textContent = d.advice;
    $('macroRecBtn').textContent = `▶ 执行推荐处置（${DECISION_TEXT[d.decision] || '暂无'}）`;

    for (const slot of ['bow', 'stern', 'mid']) {
      const rec = BK.recommendOrder(state, slot);
      const el = $(`rec-${slot}`);
      if (el) el.textContent = `→ ${rec.bollardLabel} · ${rec.crewName || '无可达船员'}`;
    }

    let hint;
    if (state.phase === 'settled') {
      hint = '已结算：阅读右侧金色「验收区｜靠泊成绩单」的必要缆位核对、三因素与复盘曲线；可重开本局或载入另一份输入副本对比成绩变化。';
    } else if (!state.wind.shifted) {
      hint = `接近对位阶段：当前船速 ${s.speed.toFixed(2)} m/s。建议在 t≈7s 点“减速令”，把船速压到 0.3 m/s 附近，再点击 R_BOW / L_STERN 桩下首缆、尾缆口令（或用右侧快捷按钮）。`;
    } else {
      hint = `风向已变且规定事件已触发：${DECISION_TEXT[d.decision]}。${d.decision === 'slack-reberth' ? '新尾桩可达且首缆仍在，可点“执行推荐处置”自动松缆重靠。' : '新尾桩超出船员可达半径：先下补横缆站稳船，再安排陈岸换位到 R_STERN。'}`;
    }
    $('hudHint').textContent = hint;
    updateCrewStatus();
  }

  function refreshLists() {
    renderCrew();
    renderWithdraw();
    renderRopes();
    renderScorecard();
    renderLog();
    renderCopyActive();
  }
  function refreshAll() {
    if (!state) return;
    refreshHud();
    refreshLists();
  }

  // ---------- 主循环：固定步长 0.1s 实时推进 ----------
  function frame(ts) {
    requestAnimationFrame(frame);
    if (!state) return;
    if (!lastTs) lastTs = ts;
    let dtReal = (ts - lastTs) / 1000;
    lastTs = ts;
    dtReal = Math.min(dtReal, 0.1);
    if (!ui.paused) {
      acc += dtReal;
      let steps = 0;
      while (acc >= STEP && steps < 5) {
        BK.step(state, STEP);
        acc -= STEP;
        steps += 1;
      }
      if (steps === 5) acc = 0;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    BK.View.draw(ctx, state, ui);
  }

  // ---------- 启动 ----------
  buildScenarioSelect();
  buildCopyList();
  let sid = new URLSearchParams(location.search).get('scenario');
  const cid = new URLSearchParams(location.search).get('copy');
  let copy = cid ? copyById(cid) : null;
  if (copy) sid = copy.scenarioId;
  if (!BK.scenarioById(sid) || !BK.SCENARIOS.some((s) => s.id === sid)) sid = BK.SCENARIOS[0].id;
  loadScenario(sid, copy);
  requestAnimationFrame(frame);
  setInterval(() => { if (state) refreshHud(); }, 120);
  setInterval(() => { if (state) { renderWithdraw(); renderRopes(); renderScorecard(); renderLog(); } }, 500);
})();
