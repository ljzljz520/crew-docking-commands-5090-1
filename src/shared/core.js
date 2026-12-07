/*
 * 靠泊口令 · 核心引擎（纯逻辑，无 DOM 依赖）
 * 浏览器以经典 <script> 加载后使用 globalThis.BK；Node 测试直接 import 本文件。
 * 所有坐标单位为米，屏幕渲染由 src/web/render.js 按 BK.WORLD 换算。
 */
(function () {
  'use strict';
  const BK = (globalThis.BK || {});
  globalThis.BK = BK;

  BK.VERSION = '1.0.0';

  // ---------- 规则常量 ----------
  BK.REQUIRED_SLOTS = ['bow', 'stern'];            // 完成靠泊必须全部核对的必要缆位
  BK.SLOT_LABEL = { bow: '首缆位', stern: '尾缆位', mid: '补缆位（横缆）' };
  BK.SLOT_SHORT = { bow: '首缆', stern: '尾缆', mid: '补缆' };
  BK.MAX_ATTACH_SPEED = 0.8;                       // 超过该船速无法接缆
  BK.GOOD_SPEED = 0.3;                             // 低于该值船速因子满分
  BK.SETTLE_MAX_SPEED = 0.6;                       // 结算时允许的最大船速
  BK.RECOVER_SPEED_MAX = 0.6;                      // 松缆重靠所需船速
  BK.MAX_ALIGN_ERR = 3.2;                          // 允许的对位误差（米）
  BK.PERFECT_ALIGN = 0.8;
  BK.MAX_LINE_LENGTH = 27;                         // 缆绳最大跨距（米）
  BK.THROW_TIME = 1.1;                             // 抛缆/接缆动画时长（秒）
  BK.SECURE_TIME = 0.9;                            // 接上到系紧时长
  BK.CREW_WALK_SPEED = 5.5;                        // 船员沿渡口通道步行速度

  BK.WORLD = { w: 64, h: 44, scale: 15, ox: 48, oy: 30, viewW: 1040, viewH: 700 };

  // ---------- 带双侧系缆桩的渡口布局 ----------
  // 两条侧引桥（泊位）夹出渡口水道，底部 y≈32~34 有连接桥（渡口通道）。
  // 船首朝 -y（画面上方）进入，理想位姿中心 (32,18)：首缆桩 y=7、尾缆桩 y=29。
  BK.LAYOUT = {
    centerX: 32,
    centerY: 18,
    shipLength: 24,
    shipBeam: 5.6,
    cleatOffset: 11.2,
    bridge: { x0: 10, x1: 54, y0: 32, y1: 34 },
    piers: [
      { id: 'pier-L', berthId: 'berth-L', side: 'left', name: '左侧引桥 · 左泊位', x0: 10, x1: 13, y0: 4, y1: 32, color: '#38bdf8' },
      { id: 'pier-R', berthId: 'berth-R', side: 'right', name: '右侧引桥 · 右泊位', x0: 51, x1: 54, y0: 4, y1: 32, color: '#fb923c' },
    ],
    bollards: [
      { id: 'L_BOW', berthId: 'berth-L', slot: 'bow', x: 12.4, y: 7, label: '左·首缆桩' },
      { id: 'L_STERN', berthId: 'berth-L', slot: 'stern', x: 12.4, y: 29, label: '左·尾缆桩' },
      { id: 'L_MID', berthId: 'berth-L', slot: 'mid', x: 12.4, y: 18, label: '左·补缆桩' },
      { id: 'R_BOW', berthId: 'berth-R', slot: 'bow', x: 51.6, y: 7, label: '右·首缆桩' },
      { id: 'R_STERN', berthId: 'berth-R', slot: 'stern', x: 51.6, y: 29, label: '右·尾缆桩' },
      { id: 'R_MID', berthId: 'berth-R', slot: 'mid', x: 51.6, y: 18, label: '右·补缆桩' },
    ],
    stations: [
      { id: 'ST_L_BOW', berthId: 'berth-L', x: 10.7, y: 7, label: '左首站位' },
      { id: 'ST_L_STERN', berthId: 'berth-L', x: 10.7, y: 29, label: '左尾站位' },
      { id: 'ST_L_MID', berthId: 'berth-L', x: 10.7, y: 18, label: '左中站位' },
      { id: 'ST_R_BOW', berthId: 'berth-R', x: 53.3, y: 7, label: '右首站位' },
      { id: 'ST_R_STERN', berthId: 'berth-R', x: 53.3, y: 29, label: '右尾站位' },
      { id: 'ST_R_MID', berthId: 'berth-R', x: 53.3, y: 18, label: '右中站位' },
    ],
  };

  BK.BERTHS = [
    { id: 'berth-L', name: '左侧泊位（西引桥）', short: '左泊位', color: '#38bdf8' },
    { id: 'berth-R', name: '右侧泊位（东引桥）', short: '右泊位', color: '#fb923c' },
  ];

  // ---------- 关卡/局面 ----------
  BK.SCENARIOS = [
    {
      id: 'dual-bollard-ferry-wind-shift',
      title: '双侧系缆桩渡口 · 风向换位',
      kind: 'main-level',
      blurb: '打开即玩的主关卡：首缆先系紧，风向突变后尾缆脱落，尾缆必须换到另一侧桩位。',
      start: { cx: 32, cy: 26, yaw: 0, speed: 1.2, targetSpeed: 1.2 },
      wind: {
        initialLateral: 0.12,
        shiftAt: 12,
        shiftedLateral: 0.95,
        beforeText: '微风，横向压力很小',
        afterText: '风向改变：横向压力切向右侧（+x）',
      },
      sternSwap: { from: 'L_STERN', to: 'R_STERN' },
      defaultOrders: { bow: 'R_BOW', sternBeforeShift: 'L_STERN', sternAfterShift: 'R_STERN', stabilizeMid: 'R_MID' },
      parTime: 55,
      beats: [
        {
          at: 12,
          type: 'wind-shift',
          incident: { slot: 'stern', requireBowSecured: true, action: 'force-fall', reason: 'wind-shift-stern-overload' },
        },
      ],
      crew: [
        { id: 'crew-bow', name: '老周', role: '首缆手', stationId: 'ST_R_BOW', reach: 5.2 },
        { id: 'crew-stern', name: '小江', role: '尾缆手', stationId: 'ST_L_STERN', reach: 5.2 },
        { id: 'crew-rover', name: '陈岸', role: '协作员', stationId: 'ST_R_STERN', reach: 5.2 },
      ],
    },
    {
      id: 'practice-stabilize',
      title: '练习场景 · 新尾桩不可及（补站稳船）',
      kind: 'practice-alt',
      blurb: '另一种情况：风向换位后，新尾缆桩 R_STERN 超出全体船员可达半径，须先补横缆稳住船，再转移站位换位。',
      start: { cx: 32, cy: 26, yaw: 0, speed: 1.2, targetSpeed: 1.2 },
      wind: {
        initialLateral: 0.12,
        shiftAt: 13,
        shiftedLateral: 0.95,
        beforeText: '微风，横向压力很小',
        afterText: '风向改变：横向压力切向右侧（+x）',
      },
      sternSwap: { from: 'L_STERN', to: 'R_STERN' },
      defaultOrders: { bow: 'R_BOW', sternBeforeShift: 'L_STERN', sternAfterShift: 'R_STERN', stabilizeMid: 'R_MID' },
      parTime: 70,
      beats: [
        {
          at: 13,
          type: 'wind-shift',
          incident: { slot: 'stern', requireBowSecured: true, action: 'force-fall', reason: 'wind-shift-stern-overload' },
        },
      ],
      crew: [
        { id: 'crew-bow', name: '老周', role: '首缆手', stationId: 'ST_R_BOW', reach: 5.2 },
        { id: 'crew-stern', name: '小江', role: '尾缆手', stationId: 'ST_L_STERN', reach: 5.2 },
        { id: 'crew-rover', name: '陈岸', role: '协作员', stationId: 'ST_R_MID', reach: 5.2 },
      ],
    },
    {
      id: 'early-departure-drill',
      title: '练习场景 · 首缆先行与提前离位',
      kind: 'regression-drill',
      blurb: '只系首缆就尝试提前离位；用必要缆位状态独立复算，成绩单必须判定靠泊未完成。',
      start: { cx: 32, cy: 26, yaw: 0, speed: 1.2, targetSpeed: 1.2 },
      wind: { initialLateral: 0.05, shiftAt: 9999, shiftedLateral: 0.05, beforeText: '平稳', afterText: '平稳' },
      sternSwap: { from: 'L_STERN', to: 'R_STERN' },
      defaultOrders: { bow: 'R_BOW', sternBeforeShift: 'L_STERN', sternAfterShift: 'R_STERN', stabilizeMid: 'R_MID' },
      parTime: 40,
      beats: [],
      crew: [
        { id: 'crew-bow', name: '老周', role: '首缆手', stationId: 'ST_R_BOW', reach: 5.2 },
        { id: 'crew-stern', name: '小江', role: '尾缆手', stationId: 'ST_L_STERN', reach: 5.2 },
        { id: 'crew-rover', name: '陈岸', role: '协作员', stationId: 'ST_R_STERN', reach: 5.2 },
      ],
    },
  ];

  // ---------- 工具 ----------
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const round1 = (v) => Math.round(v * 10) / 10;
  const round3 = (v) => Math.round(v * 1000) / 1000;

  BK.bollardById = (id) => BK.LAYOUT.bollards.find((b) => b.id === id);
  BK.stationById = (id) => BK.LAYOUT.stations.find((s) => s.id === id);
  BK.berthById = (id) => BK.BERTHS.find((b) => b.id === id);
  BK.scenarioById = (id) => BK.SCENARIOS.find((s) => s.id === id) || BK.SCENARIOS[0];

  // 船首方向单位向量（yaw=0 指向画面上方 -y）
  BK.shipAxis = (ship) => ({ x: Math.sin(ship.yaw), y: -Math.cos(ship.yaw) });
  BK.shipPerp = (ship) => ({ x: Math.cos(ship.yaw), y: Math.sin(ship.yaw) });

  BK.cleatPosition = (state, slot) => {
    const s = state.ship;
    const a = BK.shipAxis(s);
    const sign = slot === 'bow' ? 1 : -1; // 首缆 cleat 在船首方向
    return { x: s.cx + a.x * BK.LAYOUT.cleatOffset * sign, y: s.cy + a.y * BK.LAYOUT.cleatOffset * sign };
  };

  // ---------- 状态创建 ----------
  BK.createState = function createState(scenarioId, opts = {}) {
    // 深拷贝场景：节拍的 _fired 等运行期标记必须按状态隔离
    const sc = JSON.parse(JSON.stringify(BK.scenarioById(scenarioId)));
    const st0 = sc.start;
    const crew = sc.crew.map((c) => {
      const station = BK.stationById(c.stationId);
      return {
        id: c.id, name: c.name, role: c.role, reach: c.reach,
        stationId: c.stationId,
        x: station.x, y: station.y,
        moving: null, // {fromX,fromY,toX,toY,stationId,progress,distance}
      };
    });
    const state = {
      scenarioId: sc.id,
      scenario: sc,
      t: 0,
      phase: 'running', // running | settled
      seq: 0,
      slotSeq: { bow: 0, stern: 0, mid: 0 },
      ship: {
        cx: st0.cx, cy: st0.cy, yaw: 0, vx: 0, vyaw: 0,
        speed: st0.speed, targetSpeed: st0.targetSpeed, brakeTimer: 0,
      },
      wind: { shifted: false, lateral: sc.wind.initialLateral, ...sc.wind },
      crew,
      bollards: BK.LAYOUT.bollards.map((b) => ({ ...b, occupiedBy: null })),
      lines: [],
      commands: [],
      events: [],
      log: [],
      history: [],
      script: { copyId: null, commands: [], cursor: 0, finished: true },
      stats: {
        failedAttaches: 0, wrongSideAttempts: 0, earlyReleases: 0,
        earlyDepartures: 0, withdraws: 0, recoveryPath: null, recommendedPath: null,
        extraStabilizers: 0,
      },
      settlement: null,
      selectedCrewId: null,
      startedAt: 0,
    };
    BK.recordHistory(state, '局面开始');
    BK.emit(state, 'scenario-loaded', `已载入局面：${sc.title}（双侧系缆桩渡口）`);
    return state;
  };

  // ---------- 事件与记录 ----------
  function emit(state, type, text, payload = {}) {
    const ev = { t: round1(state.t), type, text, ...payload };
    state.events.push(ev);
    state.log.push({ t: round1(state.t), kind: type, text });
    if (state.log.length > 120) state.log.splice(0, state.log.length - 120);
    return ev;
  }
  BK.emit = emit;

  BK.recordHistory = function recordHistory(state, tag) {
    const card = BK.computeScorecard(state);
    state.history.push({
      t: round1(state.t), tag,
      total: card.total, complete: card.complete, grade: card.grade,
      coverage: card.coverage,
    });
    if (state.history.length > 60) state.history.splice(0, state.history.length - 60);
  };

  // ---------- 缆绳查询（身份与所属泊位始终挂在绳实例上） ----------
  BK.activeRopeForSlot = function activeRopeForSlot(state, slot) {
    // 同一缆位取最新一条处于有效约束状态的绳
    const active = state.lines.filter((r) => r.slot === slot && (r.status === 'secured' || r.status === 'connected' || r.status === 'slack'));
    return active[active.length - 1] || null;
  };

  BK.securedRopeForSlot = function securedRopeForSlot(state, slot) {
    return state.lines.filter((r) => r.slot === slot && r.status === 'secured')[0] || null;
  };

  BK.ropeById = (state, id) => state.lines.find((r) => r.id === id) || null;

  BK.crewById = (state, id) => state.crew.find((c) => c.id === id) || null;

  // 船员对某桩位的可达性（站位 + 可达半径）
  BK.crewReachability = function crewReachability(state, bollardId) {
    const b = BK.bollardById(bollardId);
    if (!b) return [];
    return state.crew.map((c) => {
      const d = dist(c, b);
      return {
        crewId: c.id, name: c.name, role: c.role, stationId: c.stationId,
        x: c.x, y: c.y, reach: c.reach, dist: round3(d),
        ok: !c.moving && d <= c.reach, moving: !!c.moving,
      };
    }).sort((a, b2) => a.dist - b2.dist);
  };

  BK.pickCrewForBollard = function pickCrewForBollard(state, bollardId, preferCrewId) {
    const reach = BK.crewReachability(state, bollardId);
    if (preferCrewId) {
      const pref = reach.find((r) => r.crewId === preferCrewId);
      if (pref && pref.ok) return BK.crewById(state, preferCrewId);
    }
    const best = reach.find((r) => r.ok);
    return best ? BK.crewById(state, best.crewId) : null;
  };

  // ---------- 指令执行 ----------
  function nextCmdId(state) { return `cmd-${++state.seq}`; }

  // 统一指令入口；cmd.channel 缺省按类型推断（缆绳/撤回=berth，车控=ship）
  BK.applyCommand = function applyCommand(state, rawCmd, meta = {}) {
    const cmd = { ...rawCmd, id: rawCmd.id || nextCmdId(state), issuedAt: round1(state.t), status: 'applied' };
    if (!cmd.channel) {
      cmd.channel = ['throttle', 'brake', 'early-depart'].includes(cmd.type) ? 'ship' : 'berth';
    }
    state.commands.push(cmd);
    let result;
    switch (cmd.type) {
      case 'throttle':
        result = cmdThrottle(state, cmd);
        break;
      case 'brake':
        result = cmdBrake(state, cmd);
        break;
      case 'early-depart':
        result = cmdEarlyDepart(state, cmd);
        break;
      case 'line-order':
        result = cmdLineOrder(state, cmd);
        break;
      case 'withdraw':
        result = BK.withdrawCommand(state, cmd.targetId, { commandId: cmd.id });
        break;
      case 'release-line':
        result = BK.releaseLine(state, cmd.ropeId, cmd.reason || 'manual-release');
        break;
      case 'slack-line':
        result = BK.slackLine(state, cmd.ropeId);
        break;
      case 'tighten-line':
        result = BK.tightenLine(state, cmd.ropeId);
        break;
      case 'move-crew':
        result = cmdMoveCrew(state, cmd);
        break;
      case 'recovery-choice':
        state.stats.recoveryPath = cmd.path;
        emit(state, 'recovery-choice', `处置口令：${cmd.path === 'slack-reberth' ? '松缆重靠' : '补站稳船'}`, { path: cmd.path });
        result = { ok: true };
        break;
      case 'settle':
        result = BK.settle(state, cmd.reason || 'manual-check');
        break;
      default:
        cmd.status = 'failed';
        result = { ok: false, code: 'unknown-command', message: `未知指令类型：${cmd.type}` };
    }
    if (result && result.ok === false) {
      cmd.status = 'failed';
      cmd.error = result.code;
      emit(state, 'command-rejected', `指令被拒绝（${result.code}）：${result.message || ''}`, { commandId: cmd.id, code: result.code });
    }
    if (!meta.silent) BK.recordHistory(state, commandTag(state, cmd));
    return { ...result, command: cmd };
  };

  function commandTag(state, cmd) {
    const rope = cmd.ropeId ? BK.ropeById(state, cmd.ropeId) : null;
    const ropeTag = rope ? `·${rope.id}` : '';
    switch (cmd.type) {
      case 'throttle': return `车令·目标${cmd.value}m/s`;
      case 'brake': return '减速';
      case 'line-order': return `下${BK.SLOT_SHORT[cmd.slot] || '缆'}口令→${(BK.bollardById(cmd.bollardId) || {}).label || cmd.bollardId}`;
      case 'withdraw': return '泊位侧撤回指令';
      case 'release-line': return `解缆${ropeTag}·约束丢失`;
      case 'slack-line': return `松缆${ropeTag}`;
      case 'tighten-line': return `绞紧${ropeTag}`;
      case 'move-crew': return '船员换位';
      case 'recovery-choice': return cmd.path === 'slack-reberth' ? '决定·松缆重靠' : '决定·补稳';
      case 'settle': return '核对所有必要缆位并结算';
      case 'early-depart': return '尝试提前离位';
      default: return cmd.type;
    }
  }

  function cmdThrottle(state, cmd) {
    const v = clamp(Number(cmd.value) || 0, 0, 2.4);
    state.ship.targetSpeed = v;
    state.ship.brakeTimer = 0;
    emit(state, 'throttle', `车钟令：目标船速 ${v.toFixed(2)} m/s（当前 ${state.ship.speed.toFixed(2)}）`, { value: v });
    return { ok: true };
  }

  function cmdBrake(state, cmd) {
    const amount = clamp(Number(cmd.amount ?? 0.55), 0, 2);
    state.ship.targetSpeed = 0;
    state.ship.brakeTimer = 1.6;
    state.ship.speed = Math.max(0, state.ship.speed - amount * 0.45);
    emit(state, 'brake', `减速令：制动减速，当前船速 ${state.ship.speed.toFixed(2)} m/s`, { amount });
    return { ok: true };
  }

  function cmdEarlyDepart(state, cmd) {
    state.stats.earlyDepartures += 1;
    state.ship.targetSpeed = clamp(Number(cmd.value ?? 2.0), 0, 2.4);
    emit(state, 'early-depart', '尝试在必要缆位未齐时提前离位：车令升至高速（已建立的约束不会自动补齐）', {});
    return { ok: true };
  }

  function cmdMoveCrew(state, cmd) {
    const crew = BK.crewById(state, cmd.crewId);
    const station = BK.stationById(cmd.stationId);
    if (!crew) return { ok: false, code: 'no-crew', message: '船员不存在' };
    if (!station) return { ok: false, code: 'no-station', message: '站位不存在' };
    if (crew.moving) return { ok: false, code: 'crew-busy', message: `${crew.name} 正在移动中` };
    const d = dist(crew, station);
    crew.moving = { fromX: crew.x, fromY: crew.y, toX: station.x, toY: station.y, stationId: station.id, progress: 0, distance: d };
    crew.stationId = station.id; // 目的地归属
    emit(state, 'crew-move', `${crew.name} 从当前站位前往 ${station.label}（约 ${round1(d)} 米）`, { crewId: crew.id, stationId: station.id });
    return { ok: true };
  }

  // 下达缆绳指令（视图点击/面板按钮/输入副本共用）
  BK.issueLineOrder = function issueLineOrder(state, req) {
    const slot = req.slot;
    if (!BK.REQUIRED_SLOTS.includes(slot) && slot !== 'mid') {
      return { ok: false, code: 'bad-slot', message: `未知缆位：${slot}` };
    }
    const bollard = BK.bollardById(req.bollardId);
    if (!bollard) return { ok: false, code: 'no-bollard', message: '目标系缆桩不存在' };
    if (bollard.slot !== slot) {
      return { ok: false, code: 'slot-mismatch', message: `${bollard.label} 是${BK.SLOT_LABEL[bollard.slot]}桩，不能接${BK.SLOT_LABEL[slot]}` };
    }
    // 风向换位后，旧尾桩在本局面中已失效
    if (state.wind.shifted && slot === 'stern' && bollard.id === state.scenario.sternSwap.from) {
      state.stats.wrongSideAttempts += 1;
      return { ok: false, code: 'wrong-side-after-shift', message: `风向已变，${bollard.label} 为旧尾位，尾缆必须换到 ${BK.bollardById(state.scenario.sternSwap.to).label}` };
    }
    let crew = req.crewId ? BK.crewById(state, req.crewId) : null;
    if (req.crewId && !crew) return { ok: false, code: 'no-crew', message: '指定船员不存在' };
    if (!crew) crew = BK.pickCrewForBollard(state, bollard.id);
    if (!crew) {
      const reach = BK.crewReachability(state, bollard.id).map((r) => `${r.name} ${r.dist}m/${r.reach}m`).join('；');
      return { ok: false, code: 'crew-unreachable', message: `没有船员在 ${bollard.label} 的可达半径内（${reach}）。请先安排船员换位或改下补稳令。` };
    }
    const reachInfo = BK.crewReachability(state, bollard.id).find((r) => r.crewId === crew.id);
    if (!reachInfo.ok) {
      return { ok: false, code: 'crew-unreachable', message: `${crew.name} 站位不可及 ${bollard.label}（距离 ${reachInfo.dist}m，可达 ${reachInfo.reach}m）` };
    }

    state.slotSeq[slot] += 1;
    const ropeId = `rope-${slot}-${state.slotSeq[slot]}`;
    const rope = {
      id: ropeId,
      slot,
      bollardId: bollard.id,
      berthId: bollard.berthId,           // 所属泊位：绳实例终身携带
      bollardLabel: bollard.label,
      berthName: BK.berthById(bollard.berthId).name,
      crewId: crew.id,
      crewName: crew.name,
      status: 'throwing',                 // throwing -> connected -> secured ; 异常分支 rejected/fallen/retracted/released/slack
      progress: 0,
      bornAt: state.t,
      connectedAt: null,
      securedAt: null,
      secureAt: null,
      factors: null,
      attach: null,
      history: [{ t: round1(state.t), status: 'throwing', note: '口令下达，缆绳抛出' }],
      fallReason: null,
    };
    state.lines.push(rope);
    let cmd;
    const existing = req.commandId ? state.commands.find((c) => c.id === req.commandId) : null;
    if (existing) {
      Object.assign(existing, {
        type: 'line-order', channel: 'berth', slot, bollardId: bollard.id,
        crewId: crew.id, ropeId: rope.id, status: 'active',
      });
      cmd = existing;
    } else {
      cmd = {
        id: nextCmdId(state),
        type: 'line-order',
        channel: 'berth',
        slot, bollardId: bollard.id, crewId: crew.id, ropeId,
        issuedAt: round1(state.t), status: 'active',
      };
      state.commands.push(cmd);
    }
    emit(state, 'line-order', `缆绳口令：${crew.name} 执行${BK.SLOT_SHORT[slot]}作业，${ropeId} → ${bollard.label}（所属 ${BK.berthById(bollard.berthId).short}）`, { ropeId, bollardId: bollard.id, berthId: bollard.berthId, crewId: crew.id });
    return { ok: true, rope, command: cmd };
  };

  function cmdLineOrder(state, cmd) {
    const res = BK.issueLineOrder(state, { slot: cmd.slot, bollardId: cmd.bollardId, crewId: cmd.crewId, commandId: cmd.id });
    if (!res.ok) return res;
    cmd.ropeId = res.rope.id;
    return { ok: true, rope: res.rope };
  }

  // 接缆判定：站位 + 时机（对位）+ 船速 三因素
  function resolveAttach(state, rope) {
    const bollard = BK.bollardById(rope.bollardId);
    const crew = BK.crewById(state, rope.crewId);
    const cleat = BK.cleatPosition(state, rope.slot === 'mid' ? 'bow' : rope.slot); // 补缆取船中附近，用 bow/ster 之间近似
    const midCleat = { x: state.ship.cx, y: state.ship.cy };
    const from = rope.slot === 'mid' ? midCleat : cleat;

    const reachDist = crew ? dist(crew, bollard) : Infinity;
    const reachOk = !!crew && !crew.moving && reachDist <= crew.reach;
    const lineDist = dist(from, bollard);

    const a = BK.shipAxis(state.ship);
    const rel = { x: bollard.x - state.ship.cx, y: bollard.y - state.ship.cy };
    const axisCoord = rel.x * a.x + rel.y * a.y;
    const expectedAxis = (rope.slot === 'bow' ? 1 : rope.slot === 'stern' ? -1 : 0) * BK.LAYOUT.cleatOffset;
    // 时机/对位只看沿船轴方向：缆桩与对应 cleat 的纵向站位窗口；
    // 船中到侧桩的固定横向跨距属于缆绳长度/站位几何，不计入时机误差。
    const axisErr = Math.abs(axisCoord - expectedAxis);
    // 艏摇只影响首/尾 cleat（距船中 11.2m）；补缆取船中点，不计艏摇位移
    const yawPenalty = rope.slot === 'mid' ? 0 : Math.abs(state.ship.yaw) * BK.LAYOUT.cleatOffset * 0.5;
    const alignErr = axisErr + yawPenalty;

    const speed = state.ship.speed;
    const stanceFactor = reachOk ? clamp(1 - Math.max(0, reachDist - crew.reach * 0.5) / (crew.reach * 0.5), 0, 1) : 0;
    const timingFactor = clamp(1 - alignErr / BK.MAX_ALIGN_ERR, 0, 1);
    const speedFactor = speed <= BK.GOOD_SPEED ? 1 : clamp(1 - (speed - BK.GOOD_SPEED) / (BK.MAX_ATTACH_SPEED - BK.GOOD_SPEED), 0, 1);

    const checks = {
      stance: { ok: reachOk, value: round3(stanceFactor), reachDist: round1(reachDist), reach: crew ? crew.reach : null },
      timing: { ok: alignErr <= BK.MAX_ALIGN_ERR, value: round3(timingFactor), alignErr: round1(alignErr) },
      speed: { ok: speed <= BK.MAX_ATTACH_SPEED, value: round3(speedFactor), speed: round2(speed) },
      length: { ok: lineDist <= BK.MAX_LINE_LENGTH, value: round1(lineDist) },
    };
    rope.factors = { stance: checks.stance.value, timing: checks.timing.value, speed: checks.speed.value };
    rope.attach = checks;

    const hardFail =
      !checks.stance.ok ? 'crew-unreachable' :
      !checks.speed.ok ? 'speed-too-high' :
      !checks.timing.ok ? 'alignment-miss' :
      !checks.length.ok ? 'line-too-long' : null;

    if (hardFail) {
      rope.status = 'rejected';
      rope.history.push({ t: round1(state.t), status: 'rejected', note: hardFail });
      state.stats.failedAttaches += 1;
      const msg = hardFail === 'speed-too-high'
        ? `船速 ${speed.toFixed(2)} m/s 超过接缆上限 ${BK.MAX_ATTACH_SPEED}，${rope.id} 未能接上`
        : hardFail === 'alignment-miss'
          ? `对位误差 ${checks.timing.alignErr}m 超出窗口 ${BK.MAX_ALIGN_ERR}m，${rope.id} 抛空`
          : hardFail === 'crew-unreachable'
            ? `${rope.crewName} 站位不及 ${rope.bollardLabel}，${rope.id} 接缆失败`
            : `缆绳跨距 ${checks.length.value}m 超限，${rope.id} 无法接上`;
      emit(state, 'line-failed', msg, { ropeId: rope.id, code: hardFail, factors: rope.factors });
      BK.recordHistory(state, `接缆失败·${BK.SLOT_SHORT[rope.slot]}`);
      return false;
    }

    rope.status = 'connected';
    rope.connectedAt = state.t;
    rope.secureAt = state.t + BK.SECURE_TIME;
    rope.history.push({ t: round1(state.t), status: 'connected', note: '已接上（绳实例获得身份）' });
    const b = state.bollards.find((x) => x.id === rope.bollardId);
    if (b) b.occupiedBy = rope.id;
    emit(state, 'line-connected', `${rope.id} 已接上 ${rope.bollardLabel}（${rope.berthName}）：站位 ${Math.round(stanceFactor * 100)}% / 时机 ${Math.round(timingFactor * 100)}% / 船速 ${Math.round(speedFactor * 100)}%`, {
      ropeId: rope.id, bollardId: rope.bollardId, berthId: rope.berthId, factors: rope.factors,
    });
    BK.recordHistory(state, `${BK.SLOT_SHORT[rope.slot]}已接上`);
    return true;
  }
  function round2(v) { return Math.round(v * 100) / 100; }

  // ---------- 撤回：只允许泊位侧（channel=berth）撤回未系紧的缆绳指令 ----------
  BK.withdrawCommand = function withdrawCommand(state, targetId, opts = {}) {
    const cmd = state.commands.find((c) => c.id === targetId);
    if (!cmd) return { ok: false, code: 'command-not-found', message: '找不到该指令' };
    if (cmd.channel !== 'berth') {
      return { ok: false, code: 'withdraw-only-berth-channel', message: '撤回只在泊位一侧进行；船侧车令不在泊位撤回通道内' };
    }
    if (cmd.type !== 'line-order') {
      return { ok: false, code: 'cannot-withdraw-type', message: `指令类型 ${cmd.type} 不支持撤回` };
    }
    const rope = cmd.ropeId ? BK.ropeById(state, cmd.ropeId) : state.lines.find((r) => r.commandId === cmd.id);
    if (!rope) {
      cmd.status = 'cancelled';
      state.stats.withdraws += 1;
      emit(state, 'command-withdrawn', `已撤回泊位缆绳指令 ${cmd.id}（尚未生成缆绳）`, { commandId: cmd.id });
      return { ok: true };
    }
    if (rope.status === 'secured') {
      return { ok: false, code: 'command-already-settled', message: `${rope.id} 已系紧并建立约束，指令不可撤回；如需放开请使用“解缆”，但会失去已建立的约束` };
    }
    if (rope.status === 'fallen' || rope.status === 'rejected' || rope.status === 'retracted' || rope.status === 'released') {
      return { ok: false, code: 'command-terminal', message: `缆绳 ${rope.id} 状态为 ${rope.status}，无需撤回` };
    }
    // throwing / connected / slack 均可在泊位侧撤回：绳实例保留身份与所属泊位，状态记为 retracted
    rope.status = 'retracted';
    rope.history.push({ t: round1(state.t), status: 'retracted', note: '泊位侧撤回指令，缆绳收回（身份与所属泊位保留在台账）' });
    const b = state.bollards.find((x) => x.id === rope.bollardId);
    if (b && b.occupiedBy === rope.id) b.occupiedBy = null;
    cmd.status = 'cancelled';
    state.stats.withdraws += 1;
    emit(state, 'command-withdrawn', `泊位侧撤回指令 ${cmd.id}：${rope.id}（${BK.SLOT_SHORT[rope.slot]}→${rope.bollardLabel}，所属 ${rope.berthName}）已收回`, {
      commandId: cmd.id, ropeId: rope.id, berthId: rope.berthId,
    });
    return { ok: true, rope };
  };

  // 解缆（主动放开）：立即失去该绳建立的约束
  BK.releaseLine = function releaseLine(state, ropeId, reason = 'manual-release') {
    const rope = BK.ropeById(state, ropeId);
    if (!rope) return { ok: false, code: 'rope-not-found', message: '缆绳不存在' };
    if (rope.status === 'released') return { ok: false, code: 'already-released', message: '该缆已解开' };
    const wasConstraining = ['secured', 'slack', 'connected'].includes(rope.status);
    rope.status = 'released';
    rope.history.push({ t: round1(state.t), status: 'released', note: `主动放开：${reason}` });
    const b = state.bollards.find((x) => x.id === rope.bollardId);
    if (b && b.occupiedBy === rope.id) b.occupiedBy = null;
    const cmd = state.commands.find((c) => c.ropeId === rope.id && c.type === 'line-order');
    if (cmd) cmd.status = 'released';
    if (wasConstraining) state.stats.earlyReleases += 1;
    emit(state, 'line-released', `放开 ${rope.id}（${rope.bollardLabel}）：已建立的约束立即失效，必要缆位台账更新`, { ropeId: rope.id, slot: rope.slot, reason });
    return { ok: true, rope };
  };

  BK.slackLine = function slackLine(state, ropeId) {
    const rope = BK.ropeById(state, ropeId);
    if (!rope) return { ok: false, code: 'rope-not-found' };
    if (rope.status !== 'secured') return { ok: false, code: 'bad-rope-status', message: `仅已系紧缆绳可松缆（当前 ${rope.status}）` };
    rope.status = 'slack';
    rope.history.push({ t: round1(state.t), status: 'slack', note: '松缆：张力解除但绳不脱、桩位仍占用' });
    emit(state, 'line-slack', `松缆 ${rope.id}：张力解除，缆绳身份与 ${rope.bollardLabel} 占用保留`, { ropeId: rope.id });
    return { ok: true, rope };
  };

  BK.tightenLine = function tightenLine(state, ropeId) {
    const rope = BK.ropeById(state, ropeId);
    if (!rope) return { ok: false, code: 'rope-not-found' };
    if (rope.status !== 'slack') return { ok: false, code: 'bad-rope-status', message: `仅松缆状态可绞紧（当前 ${rope.status}）` };
    rope.status = 'secured';
    rope.securedAt = state.t;
    rope.history.push({ t: round1(state.t), status: 'secured', note: '重新绞紧，约束恢复' });
    const b = state.bollards.find((x) => x.id === rope.bollardId);
    if (b && !b.occupiedBy) b.occupiedBy = rope.id;
    emit(state, 'line-tighten', `绞紧 ${rope.id}：约束恢复`, { ropeId: rope.id });
    return { ok: true, rope };
  };

  // ---------- 风向换位与处置决策 ----------
  BK.decideRecovery = function decideRecovery(state) {
    const sc = state.scenario;
    const targetId = state.wind.shifted ? sc.sternSwap.to : sc.sternSwap.from;
    const reach = BK.crewReachability(state, targetId);
    const reachable = reach.filter((r) => r.ok);
    const speedOk = state.ship.speed <= BK.RECOVER_SPEED_MAX;
    const bow = BK.securedRopeForSlot(state, 'bow') || BK.activeRopeForSlot(state, 'bow');
    let decision = 'hold';
    let advice = '风向未变，按原缆位作业即可。';
    if (state.wind.shifted) {
      if (reachable.length > 0 && speedOk && bow) {
        decision = 'slack-reberth';
        advice = `新尾缆桩 ${BK.bollardById(targetId).label} 在 ${reachable[0].name} 的可达范围内（${reachable[0].dist}m≤${reachable[0].reach}m），且船速 ${state.ship.speed.toFixed(2)}m/s 可控、首缆仍在：执行“松缆重靠”——暂松首缆张力（不脱绳、不腾桩），微调船位后在新尾桩接尾缆，再绞紧首缆。`;
      } else if (reachable.length > 0 && !speedOk) {
        decision = 'slow-first';
        advice = `新尾桩可达但船速 ${state.ship.speed.toFixed(2)}m/s 高于 ${BK.RECOVER_SPEED_MAX}m/s：先减速，再松缆重靠。`;
      } else {
        const near = reach.slice(0, 3).map((r) => `${r.name}(${r.dist}m)`).join('、');
        decision = 'add-stabilizer';
        advice = `新尾缆桩 ${BK.bollardById(targetId).label} 超出所有在岗船员可达半径（最近：${near}）：先在可达补缆桩下横缆“补站稳船”抑制漂移，再安排船员沿渡口通道换位到新尾站位，然后接尾缆。`;
      }
    }
    return {
      decision, advice, targetBollardId: targetId,
      reach, reachableCount: reachable.length,
      speed: round2(state.ship.speed), speedOk,
      hasBow: !!bow,
    };
  };

  // 视图一键选桩：按当前风向选择该缆位的推荐桩，并自动匹配最近可达船员
  BK.recommendOrder = function recommendOrder(state, slot) {
    const o = state.scenario.defaultOrders;
    let bollardId;
    if (slot === 'bow') bollardId = o.bow;
    else if (slot === 'stern') bollardId = state.wind.shifted ? o.sternAfterShift : o.sternBeforeShift;
    else bollardId = o.stabilizeMid;
    const bollard = BK.bollardById(bollardId);
    const crew = BK.pickCrewForBollard(state, bollardId);
    return { bollardId, bollardLabel: bollard.label, crewId: crew ? crew.id : null, crewName: crew ? crew.name : null };
  };

  // 生成处置宏指令（供界面“一键执行推荐处置”），entries 为相对秒偏移
  BK.buildRecoveryMacro = function buildRecoveryMacro(state, path) {
    const d = BK.decideRecovery(state);
    const entries = [];
    if (path === 'slack-reberth') {
      const bow = BK.securedRopeForSlot(state, 'bow');
      if (!bow) return { ok: false, code: 'no-bow-constraint', message: '首缆未系紧，不能松缆重靠' };
      entries.push({ delay: 0.2, cmd: { type: 'recovery-choice', path } });
      entries.push({ delay: 0.5, cmd: { type: 'slack-line', ropeId: bow.id } });
      const target = d.targetBollardId;
      const crew = BK.pickCrewForBollard(state, target);
      if (!crew) return { ok: false, code: 'crew-unreachable', message: '新尾桩当前无可达船员，请改用补稳路径或先换位' };
      entries.push({ delay: 1.2, cmd: { type: 'line-order', slot: 'stern', bollardId: target, crewId: crew.id } });
      // 尾缆约 2.0s 后系紧；随后绞回首缆
      entries.push({ delay: 3.8, cmd: { type: 'tighten-line', ropeId: bow.id } });
      entries.push({ delay: 4.6, cmd: { type: 'settle', reason: 'recovery-macro' } });
      return { ok: true, entries };
    }
    if (path === 'add-stabilizer') {
      entries.push({ delay: 0.2, cmd: { type: 'recovery-choice', path } });
      const midId = state.scenario.defaultOrders.stabilizeMid;
      let crew = BK.pickCrewForBollard(state, midId);
      if (!crew) {
        // 找任意可达 mid 桩
        const mid = BK.LAYOUT.bollards.filter((b) => b.slot === 'mid').find((b) => BK.pickCrewForBollard(state, b.id));
        if (mid) { midId = mid.id; crew = BK.pickCrewForBollard(state, mid.id); }
      }
      if (!crew) return { ok: false, code: 'no-stabilizer-crew', message: '没有船员可到达补缆桩' };
      entries.push({ delay: 0.6, cmd: { type: 'line-order', slot: 'mid', bollardId: midId, crewId: crew.id } });
      // 补缆系紧后安排该船员沿渡口通道换位到新尾站位
      const target = BK.bollardById(d.targetBollardId);
      const stationId = `ST_${target.id.split('_')[0]}_STERN`;
      const station = BK.stationById(stationId);
      if (!station) return { ok: false, code: 'no-target-station', message: `找不到 ${target.id} 对应的尾站位` };
      const travel = dist(crew, station) / BK.CREW_WALK_SPEED;
      entries.push({ delay: 2.8, cmd: { type: 'move-crew', crewId: crew.id, stationId } });
      const sternAt = 2.8 + travel + 0.6;
      entries.push({ delay: sternAt, cmd: { type: 'line-order', slot: 'stern', bollardId: target.id, crewId: crew.id } });
      entries.push({ delay: sternAt + 2.6, cmd: { type: 'settle', reason: 'recovery-macro' } });
      return { ok: true, entries };
    }
    return { ok: false, code: 'bad-path', message: `未知处置路径：${path}` };
  };

  // ---------- 输入副本（脚本）回放 ----------
  BK.validateCopy = function validateCopy(copy) {
    const errors = [];
    if (!copy || typeof copy !== 'object') errors.push('副本不是对象');
    if (!copy.id) errors.push('缺少 id');
    if (!copy.scenarioId || !BK.scenarioById(copy.scenarioId)) errors.push(`未知 scenarioId：${copy.scenarioId}`);
    if (!Array.isArray(copy.commands)) errors.push('commands 必须是数组');
    else copy.commands.forEach((c, i) => {
      if (typeof c.at !== 'number' || c.at < 0) errors.push(`commands[${i}].at 必须是非负数字`);
      const cmd = c.cmd || c.command;
      if (!cmd || typeof cmd.type !== 'string') errors.push(`commands[${i}].cmd.type 缺失`);
    });
    return { ok: errors.length === 0, errors };
  };

  BK.startReplay = function startReplay(state, copy) {
    const v = BK.validateCopy(copy);
    if (!v.ok) return { ok: false, errors: v.errors };
    state.script = { copyId: copy.id, commands: copy.commands.map((c) => ({ at: c.at, cmd: c.cmd || c.command, done: false })), cursor: 0, finished: false };
    state.replayCopyId = copy.id;
    emit(state, 'replay-start', `载入输入副本《${copy.title || copy.id}》，共 ${copy.commands.length} 条输入`, { copyId: copy.id });
    return { ok: true };
  };

  BK.enqueueMacro = function enqueueMacro(state, entries) {
    if (!state.script || state.script.finished) {
      state.script = { copyId: null, commands: [], cursor: 0, finished: false };
    }
    for (const e of entries) {
      state.script.commands.push({ at: round1(state.t + (e.delay || 0)), cmd: e.cmd, done: false, macro: true });
    }
    state.script.commands.sort((a, b) => a.at - b.at);
    // cursor 可能已在旧命令之后；只允许向未处理尾部追加（宏总是追加到当前时间之后）
    return { ok: true };
  };

  // 测试/命令行用：完整播放一个副本
  BK.playCopy = function playCopy(copy, opts = {}) {
    const v = BK.validateCopy(copy);
    if (!v.ok) throw new Error('非法输入副本：' + v.errors.join('；'));
    const state = BK.createState(copy.scenarioId);
    BK.startReplay(state, copy);
    const dt = opts.dt || 0.1;
    const maxAt = Math.max(...copy.commands.map((c) => c.at), 0);
    const untilT = opts.untilT ?? maxAt + (opts.tail ?? 6);
    let guard = 0;
    while (state.t < untilT && guard < 100000) {
      BK.step(state, dt);
      guard += 1;
      if (opts.stopAfterEvent) {
        const ev = state.events.find((e) => e.type === opts.stopAfterEvent && e.t >= (opts.afterT || -1));
        if (ev) return { state, stoppedAt: state.t, event: ev };
      }
    }
    return { state };
  };

  // ---------- 风场与剧本节拍 ----------
  function fireBeat(state, beat) {
    if (beat.type === 'wind-shift') {
      state.wind.shifted = true;
      state.wind.lateral = state.scenario.wind.shiftedLateral;
      emit(state, 'wind-shift', `风向改变：${state.scenario.wind.afterText}`, { lateral: state.wind.lateral });
      const inc = beat.incident;
      if (inc && inc.action === 'force-fall') {
        const bowSecured = !!BK.securedRopeForSlot(state, 'bow');
        const candidates = state.lines.filter((r) => r.slot === inc.slot && ['secured', 'connected', 'slack'].includes(r.status));
        const target = candidates[candidates.length - 1];
        if (inc.requireBowSecured && !bowSecured) {
          emit(state, 'incident-skip', '规定事件“首缆系紧后尾缆脱落”的前置未满足（首缆未系紧），尾缆脱落事件不触发');
          return;
        }
        if (!target) {
          emit(state, 'incident-skip', '风向换位时没有在役尾缆，“尾缆脱落”事件无作用对象');
        } else {
          const rope = target;
          rope.status = 'fallen';
          rope.fallenAt = state.t;
          rope.fallReason = inc.reason;
          rope.history.push({ t: round1(state.t), status: 'fallen', note: '风向突变受力，尾缆从桩位脱落' });
          const b = state.bollards.find((x) => x.id === rope.bollardId);
          if (b && b.occupiedBy === rope.id) b.occupiedBy = null;
          const bow = BK.securedRopeForSlot(state, 'bow');
          emit(state, 'stern-fallen', `规定局面触发：首缆 ${bow ? bow.id + ' 仍系紧于 ' + bow.bollardLabel + '（' + bow.berthName + '，身份与泊位不变）' : '（首缆状态异常）'}；尾缆 ${rope.id} 自 ${rope.bollardLabel} 脱落，需换位至 ${BK.bollardById(state.scenario.sternSwap.to).label}`, {
            ropeId: rope.id, slot: rope.slot, bollardId: rope.bollardId, berthId: rope.berthId,
            bowRopeId: bow ? bow.id : null, bowBollardId: bow ? bow.bollardId : null,
          });
          BK.recordHistory(state, '尾缆脱落·首缆仍占用');
        }
      }
      const d = BK.decideRecovery(state);
      state.stats.recommendedPath = d.decision === 'slack-reberth' || d.decision === 'add-stabilizer' ? d.decision : null;
      emit(state, 'recovery-advice', d.advice, { decision: d.decision, targetBollardId: d.targetBollardId });
    }
  }

  // ---------- 主步进 ----------
  BK.step = function step(state, dtRaw) {
    const dt = Math.min(Math.max(dtRaw || 0, 0), 0.1);
    state.t = round1(state.t + dt);

    // 1) 输入副本/宏中到期的指令
    const script = state.script;
    if (script && !script.finished) {
      while (script.cursor < script.commands.length && script.commands[script.cursor].at <= state.t + 1e-6) {
        const entry = script.commands[script.cursor];
        script.cursor += 1;
        const res = BK.applyCommand(state, entry.cmd, { fromScript: true });
        entry.done = true;
        entry.resultOk = res.ok;
      }
      if (script.cursor >= script.commands.length) script.finished = true;
    }

    // 2) 剧本节拍（按时间触发一次）
    for (const beat of state.scenario.beats || []) {
      if (!beat._fired && state.t >= beat.at) {
        beat._fired = true;
        fireBeat(state, beat);
      }
    }

    // 3) 船员步行
    for (const c of state.crew) {
      if (c.moving) {
        const m = c.moving;
        m.progress = Math.min(1, m.progress + (BK.CREW_WALK_SPEED * dt) / Math.max(m.distance, 0.01));
        c.x = m.fromX + (m.toX - m.fromX) * m.progress;
        c.y = m.fromY + (m.toY - m.fromY) * m.progress;
        if (m.progress >= 1) {
          c.x = m.toX; c.y = m.toY; c.moving = null;
          emit(state, 'crew-arrived', `${c.name} 到达 ${BK.stationById(c.stationId) ? BK.stationById(c.stationId).label : c.stationId}`, { crewId: c.id });
          BK.recordHistory(state, `${c.name} 已到位`);
        }
      }
    }

    // 4) 缆绳动画与接缆结算
    for (const rope of state.lines) {
      if (rope.status === 'throwing') {
        rope.progress = Math.min(1, rope.progress + dt / BK.THROW_TIME);
        if (rope.progress >= 1) resolveAttach(state, rope);
      } else if (rope.status === 'connected' && rope.secureAt != null && state.t >= rope.secureAt) {
        rope.status = 'secured';
        rope.securedAt = state.t;
        rope.history.push({ t: round1(state.t), status: 'secured', note: '船员绞紧系牢，约束建立' });
        emit(state, 'line-secured', `${rope.id} 已系紧：${BK.SLOT_LABEL[rope.slot]}约束建立（${rope.bollardLabel} · ${rope.berthName}）`, { ropeId: rope.id });
        BK.recordHistory(state, `${BK.SLOT_SHORT[rope.slot]}系紧`);
      }
    }

    // 5) 船舶纵向运动（车令/制动）
    const s = state.ship;
    if (s.brakeTimer > 0) {
      s.brakeTimer -= dt;
      s.speed = Math.max(0, s.speed - 1.7 * dt);
      s.targetSpeed = 0;
    } else if (s.speed < s.targetSpeed) {
      s.speed = Math.min(s.targetSpeed, s.speed + 0.45 * dt);
    } else if (s.speed > s.targetSpeed) {
      s.speed = Math.max(s.targetSpeed, s.speed - 1.1 * dt);
    }
    const axis = BK.shipAxis(s);
    s.cx += axis.x * s.speed * dt;
    s.cy += axis.y * s.speed * dt;

    // 6) 横向风致漂移 / 缆绳约束（游戏化弹簧模型，确定性）
    let stiffness = 0;
    for (const r of state.lines) {
      if (r.status !== 'secured' && r.status !== 'slack') continue;
      const w = r.status === 'secured' ? 1 : 0.35;
      if (r.slot === 'bow' || r.slot === 'stern') stiffness += 1.15 * w;
      if (r.slot === 'mid') stiffness += 0.65 * w;
    }
    const windAcc = state.wind.lateral * 0.9;
    s.vx += (windAcc - stiffness * (s.cx - BK.LAYOUT.centerX) - 2.4 * s.vx) * dt;
    s.cx += s.vx * dt;
    s.cx = clamp(s.cx, 24, 40);

    const bowR = BK.securedRopeForSlot(state, 'bow');
    const sternR = BK.securedRopeForSlot(state, 'stern');
    const midR = state.lines.some((r) => r.slot === 'mid' && r.status === 'secured');
    // 尾缆缺失时船尾顺风摆动；已补横缆（补稳）可把摆动抑制到 35%
    const stabilize = sternR ? 0 : midR ? 0.35 : 1;
    const yawTarget = -state.wind.lateral * 0.16 * (bowR ? 1 : 0.55) * stabilize;
    s.vyaw += (3.4 * (yawTarget - s.yaw) - 2.6 * s.vyaw) * dt;
    s.yaw = clamp(s.yaw + s.vyaw * dt, -0.28, 0.28);

    if (state.phase === 'settled') {
      // 结算后仍允许动画收尾，但成绩单冻结
    }
  };

  // ---------- 靠泊成绩单：必要缆位状态台账 + 独立复算 ----------
  // 从状态中只读取必要缆位的在役绳状态，形成可独立核对的台账
  BK.buildNecessaryLedger = function buildNecessaryLedger(state) {
    const ledger = {};
    for (const slot of BK.REQUIRED_SLOTS) {
      const r = BK.securedRopeForSlot(state, slot);
      if (!r) {
        const any = state.lines.filter((x) => x.slot === slot).pop();
        ledger[slot] = { present: false, status: any ? any.status : 'never-issued', ropeId: any ? any.id : null };
      } else {
        ledger[slot] = {
          present: true, status: 'secured',
          ropeId: r.id, bollardId: r.bollardId, bollardLabel: r.bollardLabel,
          berthId: r.berthId, berthName: r.berthName,
          factors: r.factors || { stance: 0, timing: 0, speed: 0 },
          quality: BK.lineQuality(r),
        };
      }
    }
    return ledger;
  };

  BK.lineQuality = function lineQuality(r) {
    if (!r.factors) return 0;
    return round3(0.4 * r.factors.stance + 0.35 * r.factors.timing + 0.25 * r.factors.speed);
  };

  // 独立复算：输入仅为必要缆位台账、结算船速与过程统计（不依赖引擎内部对象）
  BK.recomputeFromNecessary = function recomputeFromNecessary(desc) {
    const necessary = desc.necessary || {};
    const speed = typeof desc.speed === 'number' ? desc.speed : 99;
    const stats = desc.stats || {};
    const duration = typeof desc.duration === 'number' ? desc.duration : 0;
    const parTime = desc.parTime || 60;

    const checks = BK.REQUIRED_SLOTS.map((slot) => {
      const info = necessary[slot] || { present: false };
      const ok = !!(info.present && info.status === 'secured' && info.ropeId);
      return {
        slot, label: BK.SLOT_LABEL[slot], ok,
        ropeId: info.ropeId || null,
        bollardId: info.bollardId || null,
        bollardLabel: info.bollardLabel || null,
        berthId: info.berthId || null,
        berthName: info.berthName || null,
        quality: ok ? (info.quality ?? BK.lineQuality({ factors: info.factors })) : 0,
        factors: info.factors || null,
      };
    });
    const okCount = checks.filter((c) => c.ok).length;
    const coverage = okCount / BK.REQUIRED_SLOTS.length;
    const speedOk = speed <= BK.SETTLE_MAX_SPEED;
    const complete = okCount === BK.REQUIRED_SLOTS.length && speedOk;

    const necessaryScore = Math.round(coverage * 60);                 // 每个必要缆位 30 分
    const qualityScore = Math.round(checks.reduce((sum, c) => sum + (c.ok ? c.quality * 10 : 0), 0)); // 每缆质量最多 10
    let process = 20;
    const deductions = [];
    const addDed = (code, points, note) => { process -= points; deductions.push({ code, points, note }); };
    if (stats.earlyReleases) addDed('early-release', stats.earlyReleases * 12, `过早放开已建立约束 ${stats.earlyReleases} 次`);
    if (stats.wrongSideAttempts) addDed('wrong-side', stats.wrongSideAttempts * 6, `风向换位后仍向旧尾桩下缆 ${stats.wrongSideAttempts} 次`);
    if (stats.failedAttaches) addDed('failed-attach', Math.min(9, stats.failedAttaches * 3), `接缆失败 ${stats.failedAttaches} 次`);
    if (stats.earlyDepartures) addDed('early-departure', stats.earlyDepartures * 8, `必要缆位未齐时尝试提前离位 ${stats.earlyDepartures} 次`);
    if (stats.withdraws > 0) deductions.push({ code: 'withdraw-note', points: 0, note: `泊位侧撤回指令 ${stats.withdraws} 次（合规操作，不扣分）` });

    const bonuses = [];
    if (stats.recoveryPath && stats.recommendedPath && stats.recoveryPath === stats.recommendedPath) {
      process += 3;
      bonuses.push({ code: 'correct-decision', points: 3, note: `按船员可达位置正确选择“${stats.recoveryPath === 'slack-reberth' ? '松缆重靠' : '补站稳船'}”` });
    }
    if (stats.recoveryPath === 'add-stabilizer' && (stats.extraStabilizers || 0) > 0) {
      process += 2;
      bonuses.push({ code: 'stabilizer', points: 2, note: `补横缆 ${stats.extraStabilizers} 条先站稳船` });
    }
    const timeBonus = clamp(Math.round(4 - Math.max(0, duration - parTime) / 8), 0, 4);
    if (timeBonus > 0) { process += timeBonus; bonuses.push({ code: 'time', points: timeBonus, note: `用时 ${round1(duration)}s（Par ${parTime}s）` }); }

    process = clamp(Math.round(process), 0, 20);
    const total = clamp(necessaryScore + qualityScore + process, 0, 100);
    const grade = !complete ? 'INCOMPLETE' : total >= 90 ? 'A' : total >= 80 ? 'B' : total >= 70 ? 'C' : 'D';

    return {
      complete, grade, total, coverage: round3(coverage),
      speed: round2(speed), speedOk,
      checks,
      breakdown: { necessary: necessaryScore, quality: qualityScore, process },
      deductions, bonuses,
      necessaryCount: okCount, requiredCount: BK.REQUIRED_SLOTS.length,
      computedBy: 'BK.recomputeFromNecessary',
    };
  };

  BK.computeScorecard = function computeScorecard(state) {
    const ledger = BK.buildNecessaryLedger(state);
    // 补缆计数
    state.stats.extraStabilizers = state.lines.filter((r) => r.slot === 'mid' && r.status === 'secured').length;
    return BK.recomputeFromNecessary({
      necessary: ledger,
      speed: state.ship.speed,
      stats: state.stats,
      duration: state.t,
      parTime: state.scenario.parTime,
    });
  };

  BK.settle = function settle(state, reason = 'manual-check') {
    const card = BK.computeScorecard(state);
    state.settlement = { ...card, settledAt: round1(state.t), reason };
    state.phase = 'settled';
    emit(state, 'settle', `核对所有必要缆位并结算：${card.complete ? '靠泊完成' : '靠泊未完成'}，成绩单 ${card.total} 分（${card.grade === 'INCOMPLETE' ? '未完成' : card.grade}）`, { scorecard: card });
    return { ok: true, scorecard: state.settlement };
  };

  // ---------- 回归检查电池（浏览器 regression.html 与 Node 测试共用） ----------
  BK.runRegressionChecks = function runRegressionChecks(opts = {}) {
    const copies = opts.copies || BK.INPUT_COPIES || [];
    const results = [];
    // 把船摆到理想靠泊位并停稳，用于与对位/速度无关的台账类断言
    const parkShip = (state) => {
      state.ship.cx = BK.LAYOUT.centerX;
      state.ship.cy = BK.LAYOUT.centerY;
      state.ship.yaw = 0; state.ship.vx = 0; state.ship.vyaw = 0;
      state.ship.speed = 0; state.ship.targetSpeed = 0; state.ship.brakeTimer = 0;
      return state;
    };
    const check = (name, fn) => {
      try {
        const detail = fn() || {};
        results.push({ name, ok: !!detail.ok, detail: detail.detail || '', data: detail.data || null });
      } catch (e) {
        results.push({ name, ok: false, detail: String(e && e.stack || e) });
      }
    };
    const copyById = (id) => copies.find((c) => c.id === id);

    check('布局：双侧系缆桩渡口含左右泊位各三首桩', () => {
      const b = BK.LAYOUT.bollards;
      const left = b.filter((x) => x.berthId === 'berth-L');
      const right = b.filter((x) => x.berthId === 'berth-R');
      const slotsOk = ['bow', 'stern', 'mid'].every((s) => left.some((x) => x.slot === s) && right.some((x) => x.slot === s));
      return { ok: b.length === 6 && left.length === 3 && right.length === 3 && slotsOk, detail: `桩位 ${b.length} 个，左 ${left.length} / 右 ${right.length}` };
    });

    check('主副本回放：规定局面完整结算且成绩合格', () => {
      const copy = copyById('command-copy.standard-wind-shift');
      if (!copy) return { ok: false, detail: '缺少标准输入副本' };
      const { state } = BK.playCopy(copy);
      const card = BK.computeScorecard(state);
      const fall = state.events.find((e) => e.type === 'stern-fallen');
      return {
        ok: card.complete && card.total >= 80 && !!fall,
        detail: `总分 ${card.total} / ${card.grade}，complete=${card.complete}，尾缆脱落事件=${!!fall}，事件数 ${state.events.length}`,
        data: { total: card.total, grade: card.grade, history: state.history.map((h) => `${h.t}s ${h.tag}:${h.total}`) },
      };
    });

    check('身份保持：尾缆脱落后首缆仍系紧且绳身份/所属泊位不变', () => {
      const copy = copyById('command-copy.standard-wind-shift');
      const { state } = BK.playCopy(copy);
      const fallEv = state.events.find((e) => e.type === 'stern-fallen');
      if (!fallEv) return { ok: false, detail: '无脱落事件' };
      const bow = BK.ropeById(state, fallEv.bowRopeId);
      const stern = BK.ropeById(state, fallEv.ropeId);
      const uniq = new Set(state.lines.map((r) => r.id)).size === state.lines.length;
      const bR = state.bollards.find((x) => x.id === 'R_BOW');
      return {
        ok: bow && bow.status === 'secured' && bow.berthId === 'berth-R' && bR.occupiedBy === bow.id &&
          stern && stern.status === 'fallen' && stern.berthId === 'berth-L' && uniq,
        detail: `首缆 ${bow && bow.id}/${bow.status}/${bow.berthId}，R_BOW 占用=${bR.occupiedBy}；尾缆 ${stern && stern.id}/${stern.status}/${stern.berthId}；绳 ID 唯一=${uniq}`,
      };
    });

    check('可达性决策：主局面=松缆重靠，练习局面=补站稳船', () => {
      const main = parkShip(BK.createState('dual-bollard-ferry-wind-shift'));
      main.wind.shifted = true; main.wind.lateral = 0.95;
      // 造一个首缆约束
      const bowRes = BK.issueLineOrder(main, { slot: 'bow', bollardId: 'R_BOW', crewId: 'crew-bow' });
      for (let i = 0; i < 30; i++) BK.step(main, 0.1);
      const dMain = BK.decideRecovery(main);

      const prac = parkShip(BK.createState('practice-stabilize'));
      prac.wind.shifted = true; prac.wind.lateral = 0.95;
      const bow2 = BK.issueLineOrder(prac, { slot: 'bow', bollardId: 'R_BOW', crewId: 'crew-bow' });
      for (let i = 0; i < 30; i++) BK.step(prac, 0.1);
      const dPrac = BK.decideRecovery(prac);
      return {
        ok: bowRes.ok && bow2.ok && dMain.decision === 'slack-reberth' && dPrac.decision === 'add-stabilizer',
        detail: `主局面决策=${dMain.decision}（目标 ${dMain.targetBollardId}，可达 ${dMain.reachableCount}）；练习决策=${dPrac.decision}（最近 ${dPrac.reach[0].name} ${dPrac.reach[0].dist}m）`,
      };
    });

    check('练习副本：补稳路径可通关且成绩单变化轨迹不同于主副本', () => {
      const copyA = copyById('command-copy.standard-wind-shift');
      const copyB = copyById('command-copy.practice-stabilize');
      if (!copyA || !copyB) return { ok: false, detail: '缺少副本' };
      const a = BK.playCopy(copyA).state;
      const b = BK.playCopy(copyB).state;
      const cardB = BK.computeScorecard(b);
      const pathB = b.stats.recoveryPath;
      const mid = b.lines.filter((r) => r.slot === 'mid' && r.status === 'secured');
      const tagsA = a.history.map((h) => h.tag).join('|');
      const tagsB = b.history.map((h) => h.tag).join('|');
      return {
        ok: cardB.complete && pathB === 'add-stabilizer' && mid.length >= 1 && tagsA !== tagsB,
        detail: `练习成绩 ${cardB.total}/${cardB.grade}，路径=${pathB}，补缆=${mid.length}；历史标签不同=${tagsA !== tagsB}；B 轨迹=${tagsB.slice(0, 160)}`,
        data: { totalB: cardB.total, historyB: b.history.map((h) => `${h.t}s ${h.tag}:${h.total}`) },
      };
    });

    check('提前离位：仅首缆时独立复算判定未完成且与引擎成绩单一致', () => {
      const copy = copyById('command-copy.early-departure');
      if (!copy) return { ok: false, detail: '缺少提前离位副本' };
      const { state } = BK.playCopy(copy);
      const card = BK.computeScorecard(state);
      const ledger = {};
      for (const slot of BK.REQUIRED_SLOTS) {
        const r = state.lines.filter((x) => x.slot === slot && x.status === 'secured')[0] || null;
        ledger[slot] = r ? { present: true, status: 'secured', ropeId: r.id, bollardId: r.bollardId, berthId: r.berthId, factors: r.factors, quality: BK.lineQuality(r) } : { present: false, status: 'missing' };
      }
      const independent = BK.recomputeFromNecessary({ necessary: ledger, speed: state.ship.speed, stats: state.stats, duration: state.t, parTime: state.scenario.parTime });
      return {
        ok: !card.complete && !independent.complete && card.total === independent.total && card.grade === independent.grade && state.stats.earlyDepartures >= 1,
        detail: `引擎=${card.total}/${card.grade}/complete=${card.complete}；独立复算=${independent.total}/${independent.grade}/complete=${independent.complete}；船速=${state.ship.speed.toFixed(2)}；必要位 ${card.necessaryCount}/${card.requiredCount}`,
        data: { card, independent },
      };
    });

    check('撤回约束：仅泊位通道可撤回；船侧车令被拒；已系紧不可撤回', () => {
      const state = parkShip(BK.createState('dual-bollard-ferry-wind-shift'));
      const order = BK.issueLineOrder(state, { slot: 'bow', bollardId: 'R_BOW', crewId: 'crew-bow' });
      const wd = BK.withdrawCommand(state, order.command.id);
      const ropeAfter = BK.ropeById(state, order.rope.id);
      const throttle = BK.applyCommand(state, { type: 'throttle', value: 0.2 });
      const wdShip = BK.withdrawCommand(state, throttle.command.id);
      // 再造一条并系紧后尝试撤回
      const order2 = BK.issueLineOrder(state, { slot: 'stern', bollardId: 'L_STERN', crewId: 'crew-stern' });
      for (let i = 0; i < 30; i++) BK.step(state, 0.1);
      const wdSecured = BK.withdrawCommand(state, order2.command.id);
      return {
        ok: wd.ok && ropeAfter.status === 'retracted' && wdShip.ok === false && wdShip.code === 'withdraw-only-berth-channel' && wdSecured.ok === false && wdSecured.code === 'command-already-settled',
        detail: `撤回在途缆令=${wd.ok}（绳状态 ${ropeAfter.status}，身份保留 ${ropeAfter.id}/${ropeAfter.berthId}）；撤回船侧指令被拒=${wdShip.code}；撤回已系紧=${wdSecured.code}`,
      };
    });

    check('放开过早：解除首缆立即失去约束并拉低复算成绩', () => {
      const state = parkShip(BK.createState('dual-bollard-ferry-wind-shift'));
      const before = BK.computeScorecard(state); // 无缆
      const order = BK.issueLineOrder(state, { slot: 'bow', bollardId: 'R_BOW', crewId: 'crew-bow' });
      for (let i = 0; i < 30; i++) BK.step(state, 0.1);
      const secured = BK.ropeById(state, order.rope.id);
      const withBow = BK.computeScorecard(state);
      const rel = BK.releaseLine(state, secured.id, '测试过早放开');
      const after = BK.computeScorecard(state);
      const b = state.bollards.find((x) => x.id === 'R_BOW');
      return {
        ok: withBow.checks[0].ok === true && rel.ok && after.checks[0].ok === false && after.complete === false && after.total < withBow.total && b.occupiedBy === null && state.stats.earlyReleases === 1,
        detail: `无缆 ${before.total} → 首缆系紧 ${withBow.total}（complete=${withBow.complete}）→ 过早放开 ${after.total}（complete=${after.complete}），R_BOW 占用=${b.occupiedBy}`,
      };
    });

    check('接缆三因素：高速拒接、站位不可及拒令、对位偏差抛空', () => {
      const s1 = BK.createState('dual-bollard-ferry-wind-shift');
      s1.ship.speed = 1.2; s1.ship.targetSpeed = 1.2;
      const o1 = BK.issueLineOrder(s1, { slot: 'bow', bollardId: 'R_BOW', crewId: 'crew-bow' });
      for (let i = 0; i < 20; i++) BK.step(s1, 0.1);
      const r1 = BK.ropeById(s1, o1.rope.id);

      const s2 = BK.createState('practice-stabilize');
      const o2 = BK.issueLineOrder(s2, { slot: 'stern', bollardId: 'R_STERN', crewId: 'crew-bow' });

      const s3 = BK.createState('dual-bollard-ferry-wind-shift');
      s3.ship.cy = 24; // 首缆 cleat 约 12.8，距 R_BOW(y=7) 对位偏差超出窗口
      s3.ship.speed = 0; s3.ship.targetSpeed = 0;
      const o3 = BK.issueLineOrder(s3, { slot: 'bow', bollardId: 'R_BOW', crewId: 'crew-bow' });
      for (let i = 0; i < 20; i++) BK.step(s3, 0.1);
      const r3 = BK.ropeById(s3, o3.rope.id);
      return {
        ok: r1.status === 'rejected' && r1.attach.speed.ok === false &&
          o2.ok === false && o2.code === 'crew-unreachable' &&
          r3.status === 'rejected' && r3.attach.timing.ok === false,
        detail: `高速接缆=${r1.status}(${r1.attach && r1.attach.speed.value})；越位派工=${o2.code}；偏差抛空=${r3.status}(align=${r3.attach && r3.attach.timing.alignErr}m)`,
      };
    });

    check('完成核对：仅首缆不完成，首+尾均系紧且低速才完成', () => {
      const state = parkShip(BK.createState('dual-bollard-ferry-wind-shift'));
      const o1 = BK.issueLineOrder(state, { slot: 'bow', bollardId: 'R_BOW', crewId: 'crew-bow' });
      for (let i = 0; i < 25; i++) BK.step(state, 0.1);
      const c1 = BK.computeScorecard(state);
      const o2 = BK.issueLineOrder(state, { slot: 'stern', bollardId: 'L_STERN', crewId: 'crew-stern' });
      for (let i = 0; i < 25; i++) BK.step(state, 0.1);
      state.ship.speed = 0;
      const c2 = BK.computeScorecard(state);
      return {
        ok: c1.complete === false && c1.checks[0].ok && !c1.checks[1].ok && c2.complete === true && c2.necessaryCount === 2,
        detail: `仅首缆：complete=${c1.complete} ${c1.total}分；首+尾：complete=${c2.complete} ${c2.total}分 ${c2.grade}`,
      };
    });

    check('输入副本文件结构与场景引用合法', () => {
      const ids = copies.map((c) => c.id);
      const valid = copies.map((c) => BK.validateCopy(c).ok);
      return { ok: copies.length >= 3 && ids.includes('command-copy.standard-wind-shift') && ids.includes('command-copy.practice-stabilize') && ids.includes('command-copy.early-departure') && valid.every(Boolean), detail: `副本 ${copies.length} 份：${ids.join(', ')}；合法性 ${valid.join('/')}` };
    });

    return { results, allPassed: results.every((r) => r.ok), passed: results.filter((r) => r.ok).length, total: results.length };
  };

  BK.__internal = { emit };
})();
