/* 转船棋局 · 船员协作舱交互层（经典脚本，依赖 BKT 与 BKT.TransferView） */
(function () {
  'use strict';
  const BKT = globalThis.BKT;
  const $ = (id) => document.getElementById(id);
  const STEP = BKT.STEP;

  let state = null;
  let activeCopy = null;
  let ui = { paused: false, speed: 1 };
  let acc = 0;
  let lastTs = 0;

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
    }, 3600);
  }
  const copyById = (id) => BKT.INPUT_COPIES.find((c) => c.id === id) || null;

  // ---------- 装载 ----------
  function loadScenario(scenarioId, copy) {
    state = BKT.createState(scenarioId);
    activeCopy = copy || null;
    if (copy) {
      const r = BKT.startReplay(state, copy);
      if (!r.ok) toast('副本载入失败：' + r.errors.join('；'), 'err');
    }
    ui.paused = false;
    $('pauseBtn').textContent = '⏸ 暂停';
    $('headerScenario').textContent = state.scenario.title + (copy ? ' · 输入副本回放' : ' · 自由调度');
    $('copyLoadStatus').textContent = copy
      ? `当前副本《${copy.title || copy.id}》：${copy.commands.length} 条指令按时间轴回放（可打乱重排，commandId 去重）`
      : '自由调度模式：窗口固定、改签、浮标、卸货、交付与延迟材料均由你在舱内下达';
    const q = copy ? '?copy=' + encodeURIComponent(copy.id) : '?scenario=' + encodeURIComponent(state.scenarioId);
    window.history.replaceState(null, '', q);
    renderCopyActive();
    refreshAll();
    toast(copy ? `已载入转船副本：${copy.title || copy.id}` : `已进入棋局：${state.scenario.title}`, 'ok');
  }

  function send(cmd) {
    const res = BKT.applyCommand(state, cmd);
    if (res.duplicate) toast(`指令 ${cmd.id || ''} 已生效过，跳过（动作不双算）`, 'err');
    else if (!res.ok) toast(`指令被拒绝（${res.code}）：${res.message || ''}`, 'err');
    else toast(res.command ? `已执行：${res.command.type}` : '已执行', 'ok');
    refreshAll();
    return res;
  }

  // ---------- 副本区 ----------
  function buildCopyList() {
    const box = $('copyList');
    box.innerHTML = '';
    BKT.INPUT_COPIES.forEach((c) => {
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
      const v = BKT.validateCopy(copy);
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
  $('speedSelect').addEventListener('change', (e) => { ui.speed = Number(e.target.value) || 1; });

  // ---------- 窗口固定 ----------
  function buildPinForms() {
    const box = $('pinForms');
    box.innerHTML = state.scenario.ships.map((ship) => {
      const w = state.windows[ship.id];
      const eff = BKT.effectiveWindow(state, ship.id);
      return `
        <div class="pin-row" data-ship="${ship.id}">
          <div class="pin-head">
            <b>${esc(ship.name)}</b>
            <span class="tag ${w.pinned ? 'ok' : ''}">${w.pinned ? '已固定' : '计划窗口'}</span>
            <span class="muted mono" style="font-size:11px">到港 ${ship.arrivesAt} · 当前有效 [${eff.start}, ${eff.end})</span>
          </div>
          <div class="pin-inputs">
            <label>起 <input type="number" step="0.5" min="0" class="pin-start" value="${w.start}" ${state.roster.delivered ? 'disabled' : ''}></label>
            <label>止 <input type="number" step="0.5" min="0" class="pin-end" value="${w.end}" ${state.roster.delivered ? 'disabled' : ''}></label>
            <button class="btn primary sm" type="button" data-pin="${ship.id}" ${state.roster.delivered ? 'disabled' : ''}>固定靠岸窗口</button>
          </div>
        </div>`;
    }).join('');
  }
  $('pinForms').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pin]');
    if (!btn) return;
    const row = btn.closest('.pin-row');
    const start = Number(row.querySelector('.pin-start').value);
    const end = Number(row.querySelector('.pin-end').value);
    send({ type: 'pin-window', shipId: btn.dataset.pin, start, end });
  });
  $('recommendBtn').addEventListener('click', () => {
    const rec = BKT.recommendWindows(state);
    toast(`重排建议（末班截止 ${rec.lastFerryDeadline}:00）：` + rec.windows.map((w) => `${w.shipId}[${w.start},${w.end})`).join(' '), 'ok');
  });

  // ---------- 登船名单与改签 ----------
  function renderManifest() {
    const box = $('manifestList');
    const sc = state.scenario;
    box.innerHTML = BKT.allPassengers(sc).map((p) => {
      const ticket = state.tickets[p.id];
      const dest = BKT.destinationById(sc, ticket.destinationId);
      const ship = BKT.shipById(sc, p.shipId);
      const options = sc.destinations.map((d) => `<option value="${d.id}"${d.id === ticket.destinationId ? ' selected' : ''}>${esc(d.name)}（${d.via === 'last' ? '末班' : '支线'}）</option>`).join('');
      return `
        <div class="manifest-row" data-pax="${p.id}">
          <div class="mf-top">
            <b>${esc(p.name)}</b>
            <span class="tag ${p.shipId === 'late' ? 'R' : 'L'}">${esc(ship.name.split(' · ')[0])}</span>
            <span class="tag ${p.ticket === 'through' ? 'ok' : ''}">${p.ticket === 'through' ? '联票' : '普通票'}</span>
          </div>
          <div class="mf-change">
            <select class="dest-select" data-pax="${p.id}" ${state.roster.delivered || p.ticket !== 'through' ? 'disabled' : ''}>${options}</select>
            <span class="muted mono" style="font-size:10.5px">改签 ${ticket.history.length - 1} 次</span>
          </div>
        </div>`;
    }).join('');
  }
  $('manifestList').addEventListener('change', (e) => {
    const sel = e.target.closest('.dest-select');
    if (!sel) return;
    send({ type: 'change-destination', passengerId: sel.dataset.pax, destinationId: sel.value });
  });

  // ---------- 提前卸货 ----------
  function renderUnload() {
    const box = $('unloadBox');
    box.innerHTML = state.scenario.ships.map((ship) => {
      if (!ship.hasCargo) return '';
      const un = state.unload[ship.id];
      const eff = BKT.effectiveWindow(state, ship.id);
      return `
        <div class="unload-row">
          <div><b>${esc(ship.name)}</b> <span class="muted" style="font-size:11.5px">${esc(ship.earlyUnload.note)}；当前作业止于 ${eff.end}</span></div>
          <button class="btn orange sm" type="button" data-unload="${ship.id}" ${un.early || state.roster.delivered ? 'disabled' : ''}>
            ${un.early ? '已安排提前卸货' : '安排提前卸货'}
          </button>
        </div>`;
    }).join('') || '<div class="empty-note">本局无带货船舶。</div>';
  }
  $('unloadBox').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-unload]');
    if (!btn) return;
    send({ type: 'early-unload', shipId: btn.dataset.unload });
  });

  // ---------- 舷边浮标 ----------
  function renderBuoys() {
    const box = $('buoyList');
    if (!state.buoys.length) {
      box.innerHTML = '<div class="empty-note">尚无浮标证据。复核时把实际见到或听到的那一刻保存下来（任何阶段可追加，编号指令不双算）。</div>';
      return;
    }
    box.innerHTML = state.buoys.map((b) => `
      <div class="buoy-row">
        <div class="mf-top"><b>${esc(b.id)}</b><span class="tag ${b.kind === 'seen' ? 'ok' : 'R'}">${b.kind === 'seen' ? '所见' : '所闻'}</span><span class="muted mono" style="font-size:11px">@${b.at} · ${esc(b.shipName)}</span></div>
        <div class="muted" style="font-size:12px">${esc(b.note || '（无备注）')}</div>
      </div>`).join('');
  }
  $('buoyForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const shipId = $('buoyShip').value;
    const at = Number($('buoyAt').value);
    const kind = $('buoyKind').value;
    const note = $('buoyNote').value;
    const res = send({ type: 'buoy-sighting', shipId, at, kind, note });
    if (res.ok) { $('buoyNote').value = ''; toast('舷边浮标已保存那一刻', 'ok'); }
  });
  function fillBuoyShips() {
    $('buoyShip').innerHTML = state.scenario.ships.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
    $('buoyAt').value = String(BKT.round1(state.t));
  }

  // ---------- 名册 / 延迟材料 / 可修改余地 ----------
  function statusChip(p) {
    if (p.status === 'regular') return '<span class="tag">普通票</span>';
    if (p.status === 'caught') return '<span class="tag ok">赶上</span>';
    return '<span class="tag bad">错过</span>';
  }
  function renderRoster() {
    const box = $('rosterBody');
    const roster = BKT.buildRoster(state);
    const report = BKT.amendabilityReport(state);
    const rows = roster.passengers.map((p) => `
      <div class="roster-row">
        <div class="mf-top">
          <b>${esc(p.name)}</b>
          ${statusChip(p)}
          <span class="muted" style="font-size:11.5px">${esc(p.shipId === 'late' ? '晚船' : '早船')} · ${esc(p.destinationName)}（${p.via === 'last' ? '末班' : '支线'}）</span>
        </div>
        <div class="muted" style="font-size:11.5px">窗口 [${p.windowStart}, ${p.windowEnd}) · ${esc(p.reasonText)}</div>
      </div>`).join('');
    const cargoTxt = roster.cargo.map((c) => `货物 ${c.shipId}：${c.readyAt} 就绪，${c.status === 'caught' ? '赶上' : '错过'}支线`).join('；') || '无货物';
    const lateTxt = roster.lateNotice.accepted
      ? `《末班已走》已在 t=${roster.lateNotice.acceptedAt} 送达一次（再次送入将拒收）`
      : (state.roster.delivered ? '延迟材料尚未送达：验收者可在交付后送入一次' : '延迟材料须在名册交付之后才能送入');
    box.innerHTML = `
      <div class="roster-summary">
        <div><b>${roster.summary.caught}</b><span>赶上</span></div>
        <div><b>${roster.summary.missed}</b><span>错过</span></div>
        <div><b>${roster.summary.regular}</b><span>普通票</span></div>
        <div><b>${roster.summary.cargoCaughtBranch}</b><span>货赶支线</span></div>
      </div>
      <div class="muted mono" style="font-size:11px;padding:0 2px 6px">末班 ${roster.summary.caughtLast}赶${roster.summary.missedLast}误 · 支线 ${roster.summary.caughtBranch}赶${roster.summary.missedBranch}误 · ${esc(cargoTxt)}</div>
      ${rows}
      <div class="gaps-box">
        <b>留空接驳桥：</b>${roster.emptyBridgeGaps.map((g) => `${g.from}→${g.to}（${g.duration} 分钟）`).join('；') || '无空桥区间'}
      </div>
      <div class="amend-box">
        <div>名册状态：${roster.delivered ? `<span class="tag bad">已交付封板（${esc(roster.artifactId)}）</span>` : '<span class="tag ok">未交付·可调度</span>'}</div>
        <div class="muted" style="font-size:11.5px;margin-top:4px">可修改余地：窗口=${report.berthWindows === 'editable' ? '可改' : '封板'} · 终点=${report.ticketDestinations === 'editable' ? '可改' : '封板'} · 卸货=${report.unloadPlan === 'editable' ? '可改' : '封板'} · 浮标=始终可追加 · 延迟材料=${report.lateMaterial === 'exhausted' ? '一次额度已用' : report.lateMaterial === 'accept-once-available' ? '可送一次' : '交付前不可送'}</div>
        <div class="muted" style="font-size:11.5px;margin-top:3px">${esc(lateTxt)}</div>
      </div>`;
    $('deliverBtn').disabled = state.roster.delivered;
    $('deliverBtn').textContent = state.roster.delivered ? '名册已交付（封板）' : '交付《联票旅客的下船名册》';
    $('lateBtn').disabled = !state.roster.delivered || state.lateNotice.accepted;
    $('lateBtn').textContent = state.lateNotice.accepted ? '延迟材料已送达（拒收二次）' : '验收者送入《末班已走》（一次）';
  }
  $('deliverBtn').addEventListener('click', () => send({ type: 'deliver-roster', reason: '协作舱交付' }));
  $('lateBtn').addEventListener('click', () => send({ type: 'accept-late-material', noticeId: 'ui-late-notice', arrivedAt: BKT.round1(Math.max(state.t, state.scenario.timetable.lastFerryAt + 1)), note: '协作舱验收者延迟送达：末班已走' }));

  // ---------- 快照：中途继续 ----------
  $('exportBtn').addEventListener('click', () => {
    const snap = BKT.exportSnapshot(state);
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `transfer-snapshot-t${BKT.round1(state.t)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast('已导出中途快照，可交给下一班船员导入续演', 'ok');
  });
  $('snapshotFile').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const snap = JSON.parse(await file.text());
      state = BKT.importSnapshot(snap);
      activeCopy = null;
      fillBuoyShips();
      toast(`已从快照恢复：t=${BKT.round1(state.t)}，脚本游标 ${state.script.cursor}/${state.script.commands.length}，继续演出`, 'ok');
      refreshAll();
    } catch (err) {
      toast('快照恢复失败：' + err.message, 'err');
    } finally {
      e.target.value = '';
    }
  });

  // ---------- 日志 ----------
  function renderLog() {
    const list = $('logList');
    list.innerHTML = state.log.slice(-70).map((e) => `
      <div class="log-line kind-${esc(e.kind)}">
        <span class="lt">${String(e.t).padStart(5)}</span><span>${esc(e.text)}</span>
      </div>`).join('');
    $('logCount').textContent = state.log.length + ' 条';
    list.scrollTop = list.scrollHeight;
  }

  // ---------- HUD ----------
  function renderHud() {
    $('hudTime').innerHTML = `t <b>${state.t.toFixed(1)}</b> / ${state.scenario.timetable.horizon}:00`;
    $('hudPhase').innerHTML = state.roster.delivered
      ? '<span style="color:#fca5a5">名册已交付·封板</span>'
      : state.phase === 'running' ? '<span style="color:#7dd3fc">调度进行中</span>' : esc(state.phase);
    const rec = BKT.recommendWindows(state);
    $('hudHint').textContent = `重排建议：${rec.windows.map((w) => `${w.shipId}[${w.start},${w.end})`).join(' ')}；末班接驳截止 ${rec.lastFerryDeadline}:00、支线 ${rec.branchDepartAt}:00。唯一靠桥位同时只容一船。`;
  }

  function refreshAll() {
    if (!state) return;
    buildPinForms();
    renderManifest();
    renderUnload();
    renderBuoys();
    renderRoster();
    renderLog();
    renderHud();
    renderCopyActive();
  }

  // ---------- 主循环 ----------
  const canvas = $('timelineCanvas');
  const ctx = canvas.getContext('2d');
  function frame(ts) {
    requestAnimationFrame(frame);
    if (!state) return;
    if (!lastTs) lastTs = ts;
    let dtReal = Math.min((ts - lastTs) / 1000, 0.1);
    lastTs = ts;
    if (!ui.paused) {
      acc += dtReal * ui.speed;
      let steps = 0;
      while (acc >= STEP && steps < 8) {
        BKT.step(state, STEP);
        acc -= STEP;
        steps += 1;
      }
      if (steps === 8) acc = 0;
    }
    BKT.TransferView.draw(ctx, state);
  }

  // ---------- 启动 ----------
  buildCopyList();
  let sid = new URLSearchParams(location.search).get('scenario');
  const cid = new URLSearchParams(location.search).get('copy');
  let copy = cid ? copyById(cid) : null;
  if (copy) sid = copy.scenarioId;
  if (!BKT.SCENARIOS.some((s) => s.id === sid)) sid = BKT.SCENARIOS[0].id;
  loadScenario(sid, copy);
  fillBuoyShips();
  requestAnimationFrame(frame);
  setInterval(() => { if (state) { renderHud(); renderRoster(); renderLog(); } }, 600);
})();
