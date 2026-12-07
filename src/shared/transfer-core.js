/*
 * 转船棋局 · 港口接驳调度核心（纯逻辑，无 DOM 依赖）
 * 浏览器以经典 <script> 加载后使用 globalThis.BKT；Node 测试直接 import 本文件。
 * 与靠泊口令 BK 核心并行：同一套“输入副本 → 确定性重放 → 独立复算”工程约定。
 * 所有时刻单位为分钟（游戏内秒轴 1:1 演示），状态对象可 JSON 序列化以支持中途快照。
 */
(function () {
  'use strict';
  const BKT = (globalThis.BKT || {});
  globalThis.BKT = BKT;

  BKT.VERSION = '1.0.0';
  BKT.STEP = 0.1;

  const round1 = (v) => Math.round(v * 10) / 10;
  BKT.round1 = round1;

  // ---------- 局面：唯一靠桥位、早到船 / 晚到船、末班接驳船与支线回航 ----------
  BKT.SCENARIOS = [
    {
      id: 'transfer-chess-midnight',
      title: '港口接驳旅客的转船棋局 · 末班与支线回航',
      kind: 'transfer-main',
      blurb: '唯一靠桥位同一时刻只容一船：早到船按计划长占桥位，晚到船载持联票乘客却接不上末班；固定靠岸窗口或提前卸货，重排这盘转船棋。',
      berth: { id: 'bridge-berth-1', name: '唯一靠桥位（接驳桥）' },
      timetable: {
        lastFerryAt: 18,        // 末班接驳船离港
        branchDepartAt: 6,      // 支线回航离港
        passengerLeadTime: 2,   // 旅客自靠桥位走到接驳码头所需时间
        horizon: 24,
      },
      destinations: [
        { id: 'harbor-west', name: '西港', via: 'last' },
        { id: 'island-north', name: '北岛', via: 'last' },
        { id: 'island-south', name: '南岛', via: 'branch' },
      ],
      ships: [
        {
          id: 'early',
          name: '早到船 · 晨鸥号',
          arrivesAt: 1,
          opDuration: 9,
          hasCargo: true,
          defaultWindow: { start: 1, end: 10 },
          earlyUnload: { duration: 3, note: '提前卸货：靠桥 3 分钟即卸完，货物与旅客提早空出接驳桥' },
          passengers: [
            { id: 'p-e-1', name: '林渡', ticket: 'through', destinationId: 'island-north' },
            { id: 'p-e-2', name: '沈湾', ticket: 'through', destinationId: 'island-south' },
            { id: 'p-e-3', name: '何渡', ticket: 'regular', destinationId: 'harbor-west' },
          ],
        },
        {
          id: 'late',
          name: '晚到船 · 夜鹭号',
          arrivesAt: 9,
          opDuration: 7,
          hasCargo: false,
          defaultWindow: { start: 10, end: 17 },
          earlyUnload: null,
          passengers: [
            { id: 'p-l-1', name: '顾潮', ticket: 'through', destinationId: 'harbor-west' },
            { id: 'p-l-2', name: '苏屿', ticket: 'through', destinationId: 'island-north' },
            { id: 'p-l-3', name: '陆汀', ticket: 'through', destinationId: 'island-south' },
          ],
        },
      ],
    },
  ];

  BKT.OUTCOME_TEXT = {
    'ok-last': '赶上末班接驳船',
    'ok-branch': '赶上支线回航',
    'missed-last-bridge-occupied': '错过末班：靠桥位空出过晚，旅客来不及走到接驳码头',
    'missed-last-gone': '错过末班：末班接驳船已离港（延迟材料确认）',
    'missed-branch-too-late': '错过支线：靠桥作业结束晚于支线截载时刻',
    'missed-branch-before-arrival': '错过支线：本船到港前支线已回航',
    'ordinary-ticket': '普通票旅客，不参与联票接驳核算',
  };
  BKT.BUOY_KIND_TEXT = { seen: '舷边亲眼所见', heard: '舷边亲耳所闻' };

  // ---------- 查询 ----------
  BKT.scenarioById = (id) => BKT.SCENARIOS.find((s) => s.id === id) || BKT.SCENARIOS[0];
  BKT.shipById = (sc, shipId) => sc.ships.find((s) => s.id === shipId) || null;
  BKT.destinationById = (sc, destId) => sc.destinations.find((d) => d.id === destId) || null;
  BKT.allPassengers = (sc) => sc.ships.flatMap((s) => s.passengers.map((p) => ({ ...p, shipId: s.id })));
  BKT.passengerById = (sc, pid) => BKT.allPassengers(sc).find((p) => p.id === pid) || null;

  // ---------- 状态创建 ----------
  BKT.createState = function createState(scenarioId) {
    const sc = JSON.parse(JSON.stringify(BKT.scenarioById(scenarioId)));
    const windows = {};
    const unload = {};
    for (const ship of sc.ships) {
      windows[ship.id] = { start: ship.defaultWindow.start, end: ship.defaultWindow.end, source: 'plan', pinned: false, pinnedAt: null };
      unload[ship.id] = { early: false, declaredAt: null, effectiveEnd: null };
    }
    const tickets = {};
    for (const p of BKT.allPassengers(sc)) {
      tickets[p.id] = { destinationId: p.destinationId, history: [{ at: 0, from: null, to: p.destinationId, reason: '登船名单初始联票终点' }] };
    }
    const state = {
      scenarioId: sc.id,
      scenario: sc,
      t: 0,
      phase: 'running',
      seq: 0,
      windows,
      unload,
      tickets,
      buoys: [],
      roster: { delivered: false, deliveredAt: null, artifactId: null, amendments: [] },
      lateNotice: { accepted: false, acceptedAt: null, payload: null, rejections: [] },
      commands: [],
      events: [],
      log: [],
      history: [],
      seenCommandIds: [],
      stats: { pins: 0, destinationChanges: 0, earlyUnloads: 0, duplicateCommands: 0, sealedRejections: 0, lateRejections: 0 },
      script: { copyId: null, commands: [], cursor: 0, finished: true },
    };
    BKT.recordHistory(state, '棋局开始');
    BKT.emit(state, 'scenario-loaded', `已载入转船棋局：${sc.title}（${sc.berth.name}）`);
    return state;
  };

  // ---------- 事件 ----------
  function emit(state, type, text, payload = {}) {
    const ev = { t: round1(state.t), type, text, ...payload };
    state.events.push(ev);
    state.log.push({ t: round1(state.t), kind: type, text });
    if (state.log.length > 160) state.log.splice(0, state.log.length - 160);
    return ev;
  }
  BKT.emit = emit;

  BKT.recordHistory = function recordHistory(state, tag) {
    const roster = BKT.buildRoster(state);
    state.history.push({ t: round1(state.t), tag, caught: roster.summary.caught, missed: roster.summary.missed });
    if (state.history.length > 80) state.history.splice(0, state.history.length - 80);
  };

  function nextCmdId(state) { return `tcmd-${++state.seq}`; }

  // ---------- 有效靠岸窗口 / 空桥区间 ----------
  // 提前卸货只缩短作业结束时刻，窗口起点（靠桥开始）不变
  BKT.effectiveWindow = function effectiveWindow(state, shipId) {
    const ship = BKT.shipById(state.scenario, shipId);
    const win = state.windows[shipId];
    const un = state.unload[shipId];
    let end = win.end;
    if (un.early && ship.earlyUnload) {
      end = round1(win.start + ship.earlyUnload.duration);
    }
    return { shipId, start: round1(win.start), end: round1(end), source: win.source, pinned: !!win.pinned, earlyUnload: un.early };
  };

  BKT.effectiveWindows = function effectiveWindows(state) {
    return state.scenario.ships.map((s) => BKT.effectiveWindow(state, s.id)).sort((a, b) => a.start - b.start);
  };

  // 留空接驳桥：相邻两船有效窗口之间的空桥区间
  BKT.emptyBridgeGaps = function emptyBridgeGaps(state) {
    const wins = BKT.effectiveWindows(state);
    const gaps = [];
    for (let i = 0; i < wins.length - 1; i += 1) {
      const a = wins[i];
      const b = wins[i + 1];
      gaps.push({ from: a.end, to: b.start, duration: round1(Math.max(0, b.start - a.end)), afterShip: a.shipId, beforeShip: b.shipId });
    }
    return gaps;
  };

  // 重排建议：按到港顺序贪心排入唯一桥位，提前卸货的船按缩短工时计
  BKT.recommendWindows = function recommendWindows(state) {
    const tt = state.scenario.timetable;
    const cursor = { t: 0 };
    const recs = [];
    const ships = [...state.scenario.ships].sort((a, b) => a.arrivesAt - b.arrivesAt);
    for (const ship of ships) {
      const start = round1(Math.max(ship.arrivesAt, cursor.t));
      const un = state.unload[ship.id];
      const dur = un.early && ship.earlyUnload ? ship.earlyUnload.duration : ship.opDuration;
      const end = round1(start + dur);
      recs.push({ shipId: ship.id, start, end, duration: dur });
      cursor.t = end;
    }
    const lastDeadline = round1(tt.lastFerryAt - tt.passengerLeadTime);
    return { windows: recs, lastFerryDeadline: lastDeadline, branchDepartAt: tt.branchDepartAt };
  };

  // ---------- 指令入口（commandId 幂等：重放/重排时同一指令绝不双算） ----------
  BKT.applyCommand = function applyCommand(state, rawCmd, meta = {}) {
    if (rawCmd && rawCmd.id && state.seenCommandIds.includes(rawCmd.id)) {
      state.stats.duplicateCommands += 1;
      const dup = state.commands.find((c) => c.id === rawCmd.id) || null;
      if (!meta.silent) emit(state, 'command-dedup', `指令 ${rawCmd.id} 此前已生效，跳过（动作不双算）`, { commandId: rawCmd.id });
      return { ok: true, duplicate: true, command: dup };
    }
    const cmd = { ...rawCmd, id: rawCmd.id || nextCmdId(state), issuedAt: round1(state.t), status: 'applied' };
    if (rawCmd && rawCmd.id) state.seenCommandIds.push(rawCmd.id);
    state.commands.push(cmd);

    let result;
    switch (cmd.type) {
      case 'pin-window': result = cmdPinWindow(state, cmd); break;
      case 'change-destination': result = cmdChangeDestination(state, cmd); break;
      case 'buoy-sighting': result = cmdBuoySighting(state, cmd); break;
      case 'early-unload': result = cmdEarlyUnload(state, cmd); break;
      case 'deliver-roster': result = cmdDeliverRoster(state, cmd); break;
      case 'accept-late-material': result = cmdAcceptLateMaterial(state, cmd); break;
      default:
        cmd.status = 'failed';
        result = { ok: false, code: 'unknown-command', message: `未知转船指令：${cmd.type}` };
    }
    if (result && result.ok === false) {
      cmd.status = 'failed';
      cmd.error = result.code;
      emit(state, 'command-rejected', `指令被拒绝（${result.code}）：${result.message || ''}`, { commandId: cmd.id, code: result.code });
    }
    if (!meta.silent) BKT.recordHistory(state, commandTag(cmd));
    return { ...result, command: cmd };
  };

  function commandTag(cmd) {
    switch (cmd.type) {
      case 'pin-window': return `固定靠岸窗口·${cmd.shipId}`;
      case 'change-destination': return `改联票终点·${cmd.passengerId}`;
      case 'buoy-sighting': return `舷边浮标·${cmd.kind === 'heard' ? '所闻' : '所见'}`;
      case 'early-unload': return `提前卸货·${cmd.shipId}`;
      case 'deliver-roster': return '交付下船名册';
      case 'accept-late-material': return '延迟材料·末班已走';
      default: return cmd.type;
    }
  }

  function assertRosterOpen(state) {
    if (state.roster.delivered) {
      state.stats.sealedRejections += 1;
      return { ok: false, code: 'artifact-sealed', message: '下船名册已交付：靠岸窗口、联票终点与卸货安排均已封板，仅舷边浮标证据仍可追加' };
    }
    return null;
  }

  function cmdPinWindow(state, cmd) {
    const sealed = assertRosterOpen(state);
    if (sealed) return sealed;
    const ship = BKT.shipById(state.scenario, cmd.shipId);
    if (!ship) return { ok: false, code: 'no-ship', message: '船舶不存在' };
    const start = round1(Number(cmd.start));
    const end = round1(Number(cmd.end));
    if (!(Number.isFinite(start) && Number.isFinite(end)) || end <= start) {
      return { ok: false, code: 'bad-window', message: '靠岸窗口必须为 start < end 的有效时刻' };
    }
    if (start < ship.arrivesAt) {
      return { ok: false, code: 'before-arrival', message: `${ship.name} ${ship.arrivesAt} 才到港，不能把窗口固定在到港之前` };
    }
    // 唯一靠桥位：只与“已经固定”的硬窗口冲突；未固定的计划窗口可随调度移动，不构成顺序依赖
    for (const other of state.scenario.ships) {
      if (other.id === ship.id) continue;
      const w = state.windows[other.id];
      if (!w.pinned) continue;
      if (start < w.end && w.start < end) {
        return { ok: false, code: 'bridge-conflict', message: `窗口 [${start}, ${end}) 与已为 ${other.name} 固定的靠桥窗口 [${w.start}, ${w.end}) 冲突：${state.scenario.berth.name}同一时刻只容一船` };
      }
    }
    state.windows[ship.id] = { start, end, source: 'pin', pinned: true, pinnedAt: round1(state.t) };
    state.stats.pins += 1;
    emit(state, 'window-pinned', `船员固定 ${ship.name} 靠岸窗口：[${start}, ${end})（原计划 [${ship.defaultWindow.start}, ${ship.defaultWindow.end})），${state.scenario.berth.name}随之留空`, {
      shipId: ship.id, start, end,
    });
    return { ok: true, window: state.windows[ship.id] };
  }

  function cmdChangeDestination(state, cmd) {
    const sealed = assertRosterOpen(state);
    if (sealed) return sealed;
    const p = BKT.passengerById(state.scenario, cmd.passengerId);
    if (!p) return { ok: false, code: 'no-passenger', message: '登船名单中没有该旅客' };
    const dest = BKT.destinationById(state.scenario, cmd.destinationId);
    if (!dest) return { ok: false, code: 'no-destination', message: '联票终点不存在' };
    const ticket = state.tickets[cmd.passengerId];
    if (ticket.destinationId === dest.id) {
      return { ok: false, code: 'same-destination', message: `${p.name} 的联票终点已是 ${dest.name}，无需改签` };
    }
    const from = ticket.destinationId;
    ticket.destinationId = dest.id;
    ticket.history.push({ at: round1(state.t), from, to: dest.id, reason: cmd.reason || '船员改签联票终点' });
    state.stats.destinationChanges += 1;
    const fromDest = BKT.destinationById(state.scenario, from);
    emit(state, 'destination-changed', `${p.name}（${p.shipId === 'late' ? '晚到船' : '早到船'}）联票终点由 ${fromDest.name}（${fromDest.via === 'last' ? '末班' : '支线'}）改为 ${dest.name}（${dest.via === 'last' ? '末班' : '支线'}）：下船名册后果按新终点与空桥时间重算`, {
      passengerId: p.id, from, to: dest.id,
    });
    return { ok: true };
  }

  function cmdBuoySighting(state, cmd) {
    const ship = BKT.shipById(state.scenario, cmd.shipId);
    if (!ship) return { ok: false, code: 'no-ship', message: '船舶不存在' };
    if (!['seen', 'heard'].includes(cmd.kind)) {
      return { ok: false, code: 'bad-buoy-kind', message: '浮标证据类型只能是 seen（所见）或 heard（所闻）' };
    }
    const at = round1(Number(cmd.at));
    if (!Number.isFinite(at) || at < 0) return { ok: false, code: 'bad-buoy-time', message: '浮标时刻必须为非负数字' };
    const buoy = {
      id: `buoy-${state.buoys.length + 1}`,
      shipId: ship.id,
      shipName: ship.name,
      at,
      kind: cmd.kind,
      note: String(cmd.note || '').slice(0, 200),
      sourceCommandId: cmd.id,
      recordedAt: round1(state.t),
    };
    state.buoys.push(buoy);
    state.buoys.sort((a, b) => a.at - b.at);
    emit(state, 'buoy-recorded', `舷边浮标保存${BKT.BUOY_KIND_TEXT[cmd.kind]}：${ship.name} 在 t=${at} 的那一刻——${buoy.note || '（无备注）'}`, {
      buoyId: buoy.id, shipId: ship.id, at, kind: cmd.kind,
    });
    return { ok: true, buoy };
  }

  function cmdEarlyUnload(state, cmd) {
    const sealed = assertRosterOpen(state);
    if (sealed) return sealed;
    const ship = BKT.shipById(state.scenario, cmd.shipId);
    if (!ship) return { ok: false, code: 'no-ship', message: '船舶不存在' };
    if (!ship.hasCargo || !ship.earlyUnload) {
      return { ok: false, code: 'no-cargo', message: `${ship.name} 无可提前卸的货，不能使用提前卸货` };
    }
    const un = state.unload[ship.id];
    if (un.early) return { ok: false, code: 'already-unloading', message: `${ship.name} 已安排提前卸货` };
    const win = BKT.effectiveWindow(state, ship.id);
    un.early = true;
    un.declaredAt = round1(state.t);
    un.effectiveEnd = round1(win.start + ship.earlyUnload.duration);
    state.stats.earlyUnloads += 1;
    emit(state, 'early-unload', `${ship.name} 提前卸货：靠桥 ${ship.earlyUnload.duration} 分钟即完，有效窗口缩为 [${win.start}, ${un.effectiveEnd})，接驳桥提前 ${round1(win.end - un.effectiveEnd)} 分钟留空，可赶支线回航`, {
      shipId: ship.id, effectiveEnd: un.effectiveEnd,
    });
    return { ok: true, effectiveEnd: un.effectiveEnd };
  }

  function cmdDeliverRoster(state, cmd) {
    if (state.roster.delivered) {
      state.stats.sealedRejections += 1;
      return { ok: false, code: 'roster-already-delivered', message: '下船名册已交付，不能重复交付' };
    }
    const snapshot = BKT.buildRoster(state);
    state.roster.delivered = true;
    state.roster.deliveredAt = round1(state.t);
    state.roster.artifactId = `roster-${state.scenarioId}-${Math.abs(hashCode(state.scenarioId + ':' + state.commands.length + ':' + round1(state.t))).toString(36)}`;
    state.roster.amendments.push({ at: round1(state.t), reason: cmd.reason || '船员交付联票旅客下船名册', snapshot });
    state.phase = 'sealed';
    emit(state, 'roster-delivered', `《联票旅客的下船名册》已交付（${state.roster.artifactId}）：赶上 ${snapshot.summary.caught} 人、错过 ${snapshot.summary.missed} 人；交付后窗口/终点/卸货封板，浮标证据仍可追加`, {
      artifactId: state.roster.artifactId, summary: snapshot.summary,
    });
    return { ok: true, artifactId: state.roster.artifactId, roster: snapshot };
  }

  function cmdAcceptLateMaterial(state, cmd) {
    if (!state.roster.delivered) {
      return { ok: false, code: 'roster-not-delivered', message: '延迟材料须在下船名册交付之后再送入；请先交付名册' };
    }
    if (state.lateNotice.accepted) {
      state.stats.lateRejections += 1;
      state.lateNotice.rejections.push({ at: round1(state.t), noticeId: cmd.noticeId || null, reason: 'late-material-already-accepted' });
      return { ok: false, code: 'late-material-already-accepted', message: '《末班已走》材料只允许延迟送达一次，第二次送入拒收' };
    }
    const payload = {
      noticeId: cmd.noticeId || 'late-notice',
      arrivedAt: round1(Number(cmd.arrivedAt ?? state.t)),
      note: String(cmd.note || '末班接驳船已离港的延迟送达材料'),
    };
    state.lateNotice.accepted = true;
    state.lateNotice.acceptedAt = round1(state.t);
    state.lateNotice.payload = payload;
    emit(state, 'late-material-accepted', `验收者在名册交付后送入《末班已走》材料（一次为限）：${payload.note}；系统回看各作品可修改余地`, payload);
    return { ok: true, lateNotice: state.lateNotice };
  }

  function hashCode(str) {
    let h = 0;
    for (let i = 0; i < str.length; i += 1) {
      h = (h << 5) - h + str.charCodeAt(i);
      h |= 0;
    }
    return h;
  }

  // ---------- 后果核算：由联票终点 + 有效窗口 + 空桥时间独立派生 ----------
  function outcomeFor(state, passenger) {
    const sc = state.scenario;
    const tt = sc.timetable;
    const win = BKT.effectiveWindow(state, passenger.shipId);
    const destId = state.tickets[passenger.id].destinationId;
    const dest = BKT.destinationById(sc, destId);
    const base = {
      passengerId: passenger.id,
      name: passenger.name,
      shipId: passenger.shipId,
      ticket: passenger.ticket,
      destinationId: dest.id,
      destinationName: dest.name,
      via: dest.via,
      windowStart: win.start,
      windowEnd: win.end,
    };
    if (passenger.ticket !== 'through') {
      return { ...base, status: 'regular', reason: 'ordinary-ticket', reasonText: BKT.OUTCOME_TEXT['ordinary-ticket'], connectionAt: null, deadline: null };
    }
    if (dest.via === 'last') {
      const deadline = round1(tt.lastFerryAt - tt.passengerLeadTime);
      if (win.end <= deadline) {
        return { ...base, status: 'caught', reason: 'ok-last', reasonText: BKT.OUTCOME_TEXT['ok-last'], connectionAt: tt.lastFerryAt, deadline };
      }
      // 延迟材料《末班已走》已在末班离港之后送达：错过原因从“桥位占用”确认为“末班已走”
      const reason = state.lateNotice.accepted && state.t >= tt.lastFerryAt ? 'missed-last-gone' : 'missed-last-bridge-occupied';
      return { ...base, status: 'missed', reason, reasonText: BKT.OUTCOME_TEXT[reason], connectionAt: tt.lastFerryAt, deadline };
    }
    // branch
    const deadline = round1(tt.branchDepartAt - tt.passengerLeadTime);
    if (win.start > tt.branchDepartAt) {
      return { ...base, status: 'missed', reason: 'missed-branch-before-arrival', reasonText: BKT.OUTCOME_TEXT['missed-branch-before-arrival'], connectionAt: tt.branchDepartAt, deadline };
    }
    if (win.end <= deadline) {
      return { ...base, status: 'caught', reason: 'ok-branch', reasonText: BKT.OUTCOME_TEXT['ok-branch'], connectionAt: tt.branchDepartAt, deadline };
    }
    return { ...base, status: 'missed', reason: 'missed-branch-too-late', reasonText: BKT.OUTCOME_TEXT['missed-branch-too-late'], connectionAt: tt.branchDepartAt, deadline };
  }

  BKT.cargoOutcome = function cargoOutcome(state, shipId) {
    const ship = BKT.shipById(state.scenario, shipId);
    if (!ship || !ship.hasCargo) return null;
    const win = BKT.effectiveWindow(state, shipId);
    const readyAt = state.unload[shipId].early ? win.start + ship.earlyUnload.duration : win.end;
    return {
      shipId,
      readyAt: round1(readyAt),
      branchDepartAt: state.scenario.timetable.branchDepartAt,
      status: round1(readyAt) <= state.scenario.timetable.branchDepartAt ? 'caught' : 'missed',
      earlyUnload: state.unload[shipId].early,
    };
  };

  // ---------- 联票旅客的下船名册（交付成品，可独立复算） ----------
  BKT.buildRoster = function buildRoster(state) {
    const rows = BKT.allPassengers(state.scenario).map((p) => outcomeFor(state, p));
    const through = rows.filter((r) => r.ticket === 'through');
    const cargo = state.scenario.ships.map((s) => BKT.cargoOutcome(state, s.id)).filter(Boolean);
    const summary = {
      total: rows.length,
      through: through.length,
      regular: rows.length - through.length,
      caught: through.filter((r) => r.status === 'caught').length,
      missed: through.filter((r) => r.status === 'missed').length,
      caughtLast: through.filter((r) => r.via === 'last' && r.status === 'caught').length,
      missedLast: through.filter((r) => r.via === 'last' && r.status === 'missed').length,
      caughtBranch: through.filter((r) => r.via === 'branch' && r.status === 'caught').length,
      missedBranch: through.filter((r) => r.via === 'branch' && r.status === 'missed').length,
      cargoCaughtBranch: cargo.filter((c) => c.status === 'caught').length,
    };
    return {
      artifactId: state.roster.artifactId,
      scenarioId: state.scenarioId,
      generatedAt: round1(state.t),
      delivered: state.roster.delivered,
      deliveredAt: state.roster.deliveredAt,
      sealed: state.roster.delivered,
      timetable: JSON.parse(JSON.stringify(state.scenario.timetable)),
      windows: BKT.effectiveWindows(state),
      emptyBridgeGaps: BKT.emptyBridgeGaps(state),
      cargo,
      passengers: rows,
      buoys: JSON.parse(JSON.stringify(state.buoys)),
      lateNotice: JSON.parse(JSON.stringify(state.lateNotice)),
      summary,
      computedBy: 'BKT.buildRoster',
    };
  };

  // 交付后回看：哪份作品仍有修改余地
  BKT.amendabilityReport = function amendabilityReport(state) {
    const delivered = state.roster.delivered;
    return {
      roster: delivered ? 'delivered-sealed' : 'not-delivered',
      berthWindows: delivered ? 'sealed' : 'editable',
      ticketDestinations: delivered ? 'sealed' : 'editable',
      unloadPlan: delivered ? 'sealed' : 'editable',
      buoyEvidence: 'appendable', // 浮标是复核证据，任何阶段都可追加（commandId 幂等）
      lateMaterial: !delivered ? 'blocked-until-delivery' : state.lateNotice.accepted ? 'exhausted' : 'accept-once-available',
    };
  };

  // ---------- 快照：让船员从一次交付中途继续 ----------
  BKT.exportSnapshot = function exportSnapshot(state) {
    return JSON.parse(JSON.stringify(state));
  };
  BKT.importSnapshot = function importSnapshot(snapshot) {
    if (!snapshot || !snapshot.scenarioId || !snapshot.windows) {
      throw new Error('非法转船棋局快照：缺少 scenarioId/windows');
    }
    return JSON.parse(JSON.stringify(snapshot));
  };

  // ---------- 输入副本回放 ----------
  BKT.validateCopy = function validateCopy(copy) {
    const errors = [];
    if (!copy || typeof copy !== 'object') errors.push('副本不是对象');
    if (!copy.id) errors.push('缺少 id');
    if (!copy.scenarioId || !BKT.scenarioById(copy.scenarioId)) errors.push(`未知 scenarioId：${copy.scenarioId}`);
    if (!Array.isArray(copy.commands)) errors.push('commands 必须是数组');
    else copy.commands.forEach((c, i) => {
      if (typeof c.at !== 'number' || c.at < 0) errors.push(`commands[${i}].at 必须是非负数字`);
      const cmd = c.cmd || c.command;
      if (!cmd || typeof cmd.type !== 'string') errors.push(`commands[${i}].cmd.type 缺失`);
    });
    return { ok: errors.length === 0, errors };
  };

  BKT.startReplay = function startReplay(state, copy) {
    const v = BKT.validateCopy(copy);
    if (!v.ok) return { ok: false, errors: v.errors };
    // 可重排：载入时按 at 稳定排序，原始顺序被打乱也能确定性演出
    state.script = {
      copyId: copy.id,
      commands: copy.commands
        .map((c, index) => ({ at: c.at, cmd: c.cmd || c.command, done: false, index }))
        .sort((a, b) => (a.at - b.at) || (a.index - b.index)),
      cursor: 0,
      finished: false,
    };
    emit(state, 'replay-start', `载入转船输入副本《${copy.title || copy.id}》，共 ${copy.commands.length} 条指令`, { copyId: copy.id });
    return { ok: true };
  };

  BKT.playCopy = function playCopy(copy, opts = {}) {
    const v = BKT.validateCopy(copy);
    if (!v.ok) throw new Error('非法输入副本：' + v.errors.join('；'));
    const state = BKT.createState(copy.scenarioId);
    BKT.startReplay(state, copy);
    const dt = opts.dt || BKT.STEP;
    const maxAt = Math.max(...copy.commands.map((c) => c.at), 0);
    const untilT = opts.untilT ?? maxAt + (opts.tail ?? 2);
    let guard = 0;
    while (state.t < untilT && guard < 100000) {
      BKT.step(state, dt);
      guard += 1;
    }
    return { state };
  };

  BKT.step = function step(state, dtRaw) {
    const dt = Math.min(Math.max(dtRaw || 0, 0), 0.1);
    state.t = round1(state.t + dt);
    const script = state.script;
    if (script && !script.finished) {
      while (script.cursor < script.commands.length && script.commands[script.cursor].at <= state.t + 1e-6) {
        const entry = script.commands[script.cursor];
        script.cursor += 1;
        const res = BKT.applyCommand(state, entry.cmd, { fromScript: true });
        entry.done = true;
        entry.resultOk = res.ok;
        entry.duplicate = !!res.duplicate;
      }
      if (script.cursor >= script.commands.length) script.finished = true;
    }
  };

  // ---------- 回归电池（图形页与 Node 测试共用） ----------
  BKT.runRegressionChecks = function runRegressionChecks(opts = {}) {
    const copies = opts.copies || BKT.INPUT_COPIES || [];
    const golden = opts.golden || BKT.GOLDEN_ROSTER || null;
    const copyById = (id) => copies.find((c) => c.id === id);
    const results = [];
    const check = (name, fn) => {
      try {
        const detail = fn() || {};
        results.push({ name, ok: !!detail.ok, detail: detail.detail || '', data: detail.data || null });
      } catch (e) {
        results.push({ name, ok: false, detail: String(e && e.stack || e) });
      }
    };

    check('布局：唯一靠桥位、两船到港顺序与末班/支线时刻齐备', () => {
      const st = BKT.createState('transfer-chess-midnight');
      const sc = st.scenario;
      const ok = sc.berth.id === 'bridge-berth-1' && sc.ships.length === 2 &&
        sc.ships[0].arrivesAt < sc.ships[1].arrivesAt &&
        sc.timetable.lastFerryAt > sc.timetable.branchDepartAt &&
        sc.destinations.some((d) => d.via === 'last') && sc.destinations.some((d) => d.via === 'branch');
      return { ok, detail: `桥位 ${sc.berth.name}；船 ${sc.ships.map((s) => `${s.name}@${s.arrivesAt}`).join(' / ')}；末班 ${sc.timetable.lastFerryAt}、支线 ${sc.timetable.branchDepartAt}` };
    });

    check('默认局面：晚船占桥过晚，持联票旅客接不上末班；早船支线旅客也错过回航', () => {
      const copy = copyById('transfer-copy.default-strand');
      if (!copy) return { ok: false, detail: '缺少 default-strand 副本' };
      const { state } = BKT.playCopy(copy);
      const roster = BKT.buildRoster(state);
      const lateLast = roster.passengers.filter((p) => p.shipId === 'late' && p.via === 'last');
      const earlyBranch = roster.passengers.find((p) => p.passengerId === 'p-e-2');
      const ok = lateLast.every((p) => p.status === 'missed' && p.reason === 'missed-last-bridge-occupied') &&
        earlyBranch.status === 'missed' && earlyBranch.reason === 'missed-branch-too-late';
      return { ok, detail: `晚船末班旅客 ${lateLast.map((p) => `${p.name}:${p.status}/${p.reason}`).join('；')}；早船沈湾 ${earlyBranch.status}/${earlyBranch.reason}；汇总 ${roster.summary.caught} 赶 ${roster.summary.missed} 误`, data: { summary: roster.summary } };
    });

    check('固定窗口：船员钉死两船窗口后留空接驳桥，晚船末班旅客赶上末班', () => {
      const copy = copyById('transfer-copy.window-fix');
      if (!copy) return { ok: false, detail: '缺少 window-fix 副本' };
      const { state } = BKT.playCopy(copy);
      const roster = BKT.buildRoster(state);
      const wins = Object.fromEntries(roster.windows.map((w) => [w.shipId, w]));
      const lateLast = roster.passengers.filter((p) => p.shipId === 'late' && p.via === 'last');
      const gap = roster.emptyBridgeGaps[0];
      const ok = wins.early.pinned && wins.late.pinned && wins.late.end <= state.scenario.timetable.lastFerryAt - state.scenario.timetable.passengerLeadTime &&
        lateLast.every((p) => p.status === 'caught' && p.reason === 'ok-last') &&
        gap && gap.duration >= state.scenario.timetable.passengerLeadTime;
      return { ok, detail: `早船窗口 [${wins.early && wins.early.start},${wins.early && wins.early.end}) 晚船 [${wins.late && wins.late.start},${wins.late && wins.late.end})；空桥 ${gap && gap.duration} 分钟；晚船末班 ${lateLast.map((p) => p.status).join('/')}` };
    });

    check('提前卸货：早船有效窗口缩短，货物与支线联票旅客赶上支线回航', () => {
      const copy = copyById('transfer-copy.early-unload');
      if (!copy) return { ok: false, detail: '缺少 early-unload 副本' };
      const { state } = BKT.playCopy(copy);
      const win = BKT.effectiveWindow(state, 'early');
      const cargo = BKT.cargoOutcome(state, 'early');
      const branchPax = BKT.buildRoster(state).passengers.find((p) => p.passengerId === 'p-e-2');
      const ok = state.unload.early.early && win.end === 4 && cargo.status === 'caught' && branchPax.status === 'caught' && branchPax.reason === 'ok-branch';
      return { ok, detail: `早船有效窗口止于 ${win.end}；货物 ${cargo.readyAt}≤支线 ${cargo.branchDepartAt}（${cargo.status}）；沈湾 ${branchPax.status}/${branchPax.reason}` };
    });

    check('换联票终点：同一旅客改签到不同接驳后，后果与原因随终点重算', () => {
      const before = BKT.playCopy(copyById('transfer-copy.default-strand')).state;
      const r1 = BKT.buildRoster(before).passengers.find((p) => p.passengerId === 'p-l-1');
      const after = BKT.createState('transfer-chess-midnight');
      BKT.applyCommand(after, { type: 'change-destination', passengerId: 'p-l-1', destinationId: 'island-south' });
      const r2 = BKT.buildRoster(after).passengers.find((p) => p.passengerId === 'p-l-1');
      const ok = r1.destinationId === 'harbor-west' && r1.via === 'last' && r1.reason === 'missed-last-bridge-occupied' &&
        r2.destinationId === 'island-south' && r2.via === 'branch' && r2.reason === 'missed-branch-before-arrival';
      return { ok, detail: `顾潮：西港/末班/${r1.reason} → 南岛/支线/${r2.reason}；改签历史 ${after.tickets['p-l-1'].history.length} 条` };
    });

    check('舷边浮标：保存所见/所闻的实际时刻，且同一 commandId 不重复记账', () => {
      const state = BKT.createState('transfer-chess-midnight');
      const cmd = { id: 'cmd-buoy-x1', type: 'buoy-sighting', shipId: 'late', at: 9.4, kind: 'heard', note: '听见夜鹭号汽笛两短声' };
      BKT.applyCommand(state, cmd);
      const again = BKT.applyCommand(state, { ...cmd });
      const seen = BKT.applyCommand(state, { id: 'cmd-buoy-x2', type: 'buoy-sighting', shipId: 'early', at: 1.2, kind: 'seen', note: '看见晨鸥号靠桥吃水线' });
      const roster = BKT.buildRoster(state);
      const ok = state.buoys.length === 2 && again.duplicate === true && seen.ok && roster.buoys.length === 2 &&
        state.buoys[0].at === 1.2 && state.buoys[1].kind === 'heard';
      return { ok, detail: `浮标 ${state.buoys.length} 条（重复指令 ${state.stats.duplicateCommands} 次被跳过）：${state.buoys.map((b) => `${b.id}/${b.kind}@${b.at}`).join('；')}` };
    });

    check('幂等不双算：含重复编号的打乱输入，重放结果与去重后规范输入一致', () => {
      const base = copyById('transfer-copy.window-fix');
      const shuffled = {
        ...base,
        id: 'transfer-copy.window-fix.shuffled',
        commands: [...base.commands].reverse().map((c) => ({ ...c })),
      };
      shuffled.commands.push(JSON.parse(JSON.stringify(shuffled.commands[0]))); // 追加一条重复（同 command id）
      const a = BKT.playCopy(base).state;
      const b = BKT.playCopy(shuffled).state;
      const ra = BKT.buildRoster(a);
      const rb = BKT.buildRoster(b);
      const ok = b.stats.duplicateCommands >= 1 &&
        JSON.stringify(ra.passengers) === JSON.stringify(rb.passengers) &&
        JSON.stringify(ra.windows) === JSON.stringify(rb.windows) &&
        b.seenCommandIds.length === new Set(b.seenCommandIds).size;
      return { ok, detail: `打乱+重复重放：跳过 ${b.stats.duplicateCommands} 条；旅客后果与窗口与规范副本 deepEqual=${ok}` };
    });

    check('名册封板：交付后固定窗口/改签/卸货一律拒收，浮标证据仍可追加', () => {
      const state = BKT.createState('transfer-chess-midnight');
      BKT.applyCommand(state, { type: 'deliver-roster', reason: '电池交付' });
      const pin = BKT.applyCommand(state, { type: 'pin-window', shipId: 'late', start: 9, end: 15 });
      const chg = BKT.applyCommand(state, { type: 'change-destination', passengerId: 'p-l-1', destinationId: 'island-south' });
      const unl = BKT.applyCommand(state, { type: 'early-unload', shipId: 'early' });
      const buoy = BKT.applyCommand(state, { id: 'cmd-post-buoy', type: 'buoy-sighting', shipId: 'late', at: 20.5, kind: 'seen', note: '交付后复核亲眼确认桥位已空' });
      const report = BKT.amendabilityReport(state);
      const ok = pin.ok === false && pin.code === 'artifact-sealed' && chg.code === 'artifact-sealed' && unl.code === 'artifact-sealed' &&
        buoy.ok && state.buoys.length === 1 && report.berthWindows === 'sealed' && report.buoyEvidence === 'appendable';
      return { ok, detail: `封板后三类修改拒收 code=${pin.code}/${chg.code}/${unl.code}；浮标追加 ${state.buoys.length} 条；可修改余地=${JSON.stringify(report)}` };
    });

    check('延迟材料：《末班已走》只可送达一次，第二次拒收；离港后送达会把错过原因确认为末班已走', () => {
      const state = BKT.createState('transfer-chess-midnight');
      const early = BKT.applyCommand(state, { type: 'accept-late-material', noticeId: 'n1' });
      BKT.applyCommand(state, { type: 'deliver-roster', reason: '先交付' });
      const first = BKT.applyCommand(state, { type: 'accept-late-material', noticeId: 'n1', arrivedAt: 19, note: '末班已走' });
      const second = BKT.applyCommand(state, { type: 'accept-late-material', noticeId: 'n2', arrivedAt: 21 });
      // 默认窗口下顾潮（西港末班）本就错过；材料在 t≥末班离港后送达，原因应翻转为 missed-last-gone
      while (state.t < state.scenario.timetable.lastFerryAt + 1) BKT.step(state, BKT.STEP);
      const pax = BKT.buildRoster(state).passengers.find((p) => p.passengerId === 'p-l-1');
      const report = BKT.amendabilityReport(state);
      const ok = early.ok === false && early.code === 'roster-not-delivered' && first.ok && second.ok === false && second.code === 'late-material-already-accepted' &&
        state.lateNotice.accepted && state.stats.lateRejections === 1 && report.lateMaterial === 'exhausted' &&
        pax.status === 'missed' && pax.reason === 'missed-last-gone';
      return { ok, detail: `交付前送入=${early.code}；首次送达 accepted=${first.ok}；第二次=${second.code}；顾潮原因=${pax.reason}；余地报告 lateMaterial=${report.lateMaterial}` };
    });

    check('中途继续：快照导出再导入续演，最终下船名册与金样完全一致', () => {
      const copy = copyById('transfer-copy.handoff-midway');
      if (!copy || !golden) return { ok: false, detail: '缺少 handoff 副本或金样名册' };
      const midAt = copy.commands[Math.floor(copy.commands.length / 2)].at;
      const partial = BKT.playCopy(copy, { untilT: midAt }).state;
      const snap = BKT.exportSnapshot(partial);
      const resumed = BKT.importSnapshot(snap);
      let guard = 0;
      const maxAt = Math.max(...copy.commands.map((c) => c.at));
      while (resumed.t < maxAt + 2 && guard < 100000) { BKT.step(resumed, BKT.STEP); guard += 1; }
      const full = BKT.playCopy(copy).state;
      const a = BKT.buildRoster(resumed);
      const b = BKT.buildRoster(full);
      const sameAsFull = JSON.stringify(a) === JSON.stringify(b);
      const goldenNorm = JSON.stringify({ ...golden, generatedAt: a.generatedAt, artifactId: a.artifactId });
      const actualNorm = JSON.stringify({ ...a, generatedAt: golden.generatedAt, artifactId: golden.artifactId });
      const sameAsGolden = goldenNorm === actualNorm;
      return { ok: sameAsFull && sameAsGolden, detail: `断点 t=${midAt} 快照续演；与全程重放一致=${sameAsFull}；与金样 deepEqual=${sameAsGolden}`, data: { summary: a.summary } };
    });

    check('金样名册：handoff 副本全程重放结果与 artifacts 金样逐字段一致', () => {
      const copy = copyById('transfer-copy.handoff-midway');
      if (!copy || !golden) return { ok: false, detail: '缺少 handoff 副本或金样名册' };
      const roster = BKT.buildRoster(BKT.playCopy(copy).state);
      const actualNorm = JSON.stringify({ ...roster, generatedAt: golden.generatedAt, artifactId: golden.artifactId });
      const goldenNorm = JSON.stringify({ ...golden, generatedAt: roster.generatedAt, artifactId: roster.artifactId });
      return { ok: actualNorm === goldenNorm, detail: `金样 artifactId=${golden.artifactId}；旅客 ${golden.passengers.length} 行、浮标 ${golden.buoys.length} 条、汇总 ${JSON.stringify(golden.summary)}` };
    });

    check('输入副本：结构合法且窗口冲突/到港前固定等非法指令会被拒绝', () => {
      const valid = copies.map((c) => BKT.validateCopy(c).ok);
      const st = BKT.createState('transfer-chess-midnight');
      const pinEarly = BKT.applyCommand(st, { type: 'pin-window', shipId: 'early', start: 1, end: 10 });
      const overlap = BKT.applyCommand(st, { type: 'pin-window', shipId: 'late', start: 9.5, end: 13 });
      const tooEarly = BKT.applyCommand(st, { type: 'pin-window', shipId: 'late', start: 5, end: 8 });
      const ok = copies.length >= 4 && valid.every(Boolean) && pinEarly.ok && overlap.ok === false && overlap.code === 'bridge-conflict' &&
        tooEarly.ok === false && tooEarly.code === 'before-arrival';
      return { ok, detail: `副本 ${copies.length} 份合法性=${valid.join('/')}；固定早窗=${pinEarly.ok}；硬窗口冲突=${overlap.code}；到港前固定=${tooEarly.code}` };
    });

    return { results, allPassed: results.every((r) => r.ok), passed: results.filter((r) => r.ok).length, total: results.length };
  };
})();
