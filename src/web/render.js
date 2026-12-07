/* 靠泊口令 · Canvas 渲染器（经典脚本，依赖全局 BK） */
(function () {
  'use strict';
  const BK = globalThis.BK;
  const W = BK.WORLD;
  const sx = (x) => W.ox + x * W.scale;
  const sy = (y) => W.oy + y * W.scale;

  const ROPE_STYLE = {
    throwing: { color: '#7dd3fc', width: 3, dash: [7, 6], alpha: 0.95 },
    connected: { color: '#67e8f9', width: 3.2, dash: [10, 5], alpha: 0.95 },
    secured: { color: null, width: 3.6, dash: [], alpha: 1 },
    slack: { color: '#fbbf24', width: 3, dash: [4, 5], alpha: 0.9 },
    fallen: { color: '#f87171', width: 2.6, dash: [8, 6], alpha: 0.8 },
    rejected: { color: '#f87171', width: 2.2, dash: [3, 5], alpha: 0.7 },
    released: { color: '#94a3b8', width: 2.4, dash: [6, 6], alpha: 0.55 },
    retracted: { color: '#64748b', width: 2, dash: [2, 6], alpha: 0.3 },
  };

  function ropeEndpoint(state, rope) {
    const b = BK.bollardById(rope.bollardId);
    if (rope.slot === 'mid') {
      const p = BK.shipPerp(state.ship);
      const side = b.x >= state.ship.cx ? 1 : -1;
      return { x: state.ship.cx + p.x * 2.7 * side, y: state.ship.cy + p.y * 2.7 * side };
    }
    return BK.cleatPosition(state, rope.slot);
  }

  // 二次贝塞尔采样（含下垂），返回屏幕坐标点列
  function ropePoints(state, rope) {
    const b = BK.bollardById(rope.bollardId);
    const a = ropeEndpoint(state, rope);
    const bx = sx(b.x), by = sy(b.y);
    const ax = sx(a.x), ay = sy(a.y);
    let sagM = 0.12;
    if (rope.status === 'connected') sagM = 0.28;
    else if (rope.status === 'slack') sagM = 1.5;
    else if (rope.status === 'fallen' || rope.status === 'released') sagM = 2.0;
    else if (rope.status === 'rejected') sagM = 0.6;
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2 + sagM * W.scale; // 重力下垂朝屏幕 +y
    const N = 26;
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const qx = (1 - t) * (1 - t) * ax + 2 * (1 - t) * t * mx + t * t * bx;
      const qy = (1 - t) * (1 - t) * ay + 2 * (1 - t) * t * my + t * t * by;
      pts.push({ x: qx, y: qy });
    }
    return pts;
  }

  function drawWater(ctx, state) {
    const g = ctx.createLinearGradient(0, 0, 0, W.viewH);
    g.addColorStop(0, '#0a2740');
    g.addColorStop(0.55, '#0b2c47');
    g.addColorStop(1, '#082033');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W.viewW, W.viewH);

    // 水纹
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.10)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 26; i++) {
      const wy = 20 + ((i * 53) % (W.viewH - 40));
      const wx = ((i * 97 + state.t * (6 + (i % 3) * 3)) % (W.viewW + 120)) - 60;
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const x = wx + k * 26;
        const y = wy + Math.sin(state.t * 1.4 + i + k) * 2.2;
        if (k === 0) ctx.moveTo(x, y); else ctx.quadraticCurveTo(x - 13, y - 3, x, y);
      }
      ctx.stroke();
    }

    // 风场流线
    const lat = state.wind.lateral;
    const strength = Math.min(1, Math.abs(lat) / 1.0);
    if (strength > 0.05) {
      const dir = lat >= 0 ? 1 : -1;
      ctx.strokeStyle = `rgba(253, 224, 71, ${0.10 + strength * 0.22})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 10; i++) {
        const yy = 60 + ((i * 67) % 560);
        const speed = 40 + strength * 90;
        let xx = ((i * 173 + state.t * speed * dir) % (W.viewW + 200));
        if (dir < 0) xx = W.viewW - ((xx + 200) % (W.viewW + 200));
        const len = 26 + strength * 34;
        ctx.beginPath();
        ctx.moveTo(xx, yy);
        ctx.lineTo(xx + len * dir, yy);
        ctx.moveTo(xx + len * dir, yy);
        ctx.lineTo(xx + len * dir - 7 * dir, yy - 4);
        ctx.moveTo(xx + len * dir, yy);
        ctx.lineTo(xx + len * dir - 7 * dir, yy + 4);
        ctx.stroke();
      }
    }
  }

  function drawPiers(ctx, state) {
    const L = BK.LAYOUT;
    // 渡口连接桥（底部，连接双侧引桥）
    const br = L.bridge;
    roundRect(ctx, sx(br.x0), sy(br.y0), (br.x1 - br.x0) * W.scale, (br.y1 - br.y0) * W.scale, 6);
    ctx.fillStyle = '#274157';
    ctx.fill();
    ctx.strokeStyle = '#3b5d78';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(230, 243, 255, .75)';
    ctx.font = '700 13px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('渡口连接通道（船员可沿桥换位）', sx((br.x0 + br.x1) / 2), sy((br.y0 + br.y1) / 2) + 1);

    for (const pier of L.piers) {
      const x = sx(pier.x0), y = sy(pier.y0);
      const w = (pier.x1 - pier.x0) * W.scale, h = (pier.y1 - pier.y0) * W.scale;
      const grad = ctx.createLinearGradient(x, 0, x + w, 0);
      grad.addColorStop(0, '#1b3348');
      grad.addColorStop(0.5, '#2c4a63');
      grad.addColorStop(1, '#1a3044');
      roundRect(ctx, x, y, w, h, 8);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = pier.color + '99';
      ctx.lineWidth = 2;
      ctx.stroke();
      // 边缘系缆提示线
      ctx.strokeStyle = pier.color + '55';
      ctx.lineWidth = 3;
      const innerX = pier.side === 'left' ? x + w - 3 : x + 3;
      ctx.beginPath();
      ctx.moveTo(innerX, y + 10);
      ctx.lineTo(innerX, y + h - 10);
      ctx.stroke();
      // 泊位名（竖排）
      ctx.save();
      ctx.fillStyle = pier.color;
      ctx.font = '800 13px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const labelX = pier.side === 'left' ? x + w / 2 : x + w / 2;
      const chars = pier.name.split(' · ')[0];
      ctx.translate(labelX, y + 60);
      ctx.fillText(chars[0], 0, 0);
      ctx.fillText(chars[1], 0, 20);
      ctx.fillText(chars[2] || '', 0, 40);
      ctx.restore();
    }
  }

  function drawBollards(ctx, state, ui) {
    for (const b of state.bollards) {
      const x = sx(b.x), y = sy(b.y);
      const berth = BK.berthById(b.berthId);
      const hover = ui.hover && ui.hover.type === 'bollard' && ui.hover.id === b.id;
      const armedMatch = ui.armedSlot && b.slot === ui.armedSlot;
      const reachableMark = ui.selectedCrewId && BK.crewReachability(state, b.id).some((r) => r.crewId === ui.selectedCrewId && r.ok);

      if (armedMatch || hover || reachableMark) {
        ctx.beginPath();
        ctx.arc(x, y, 17 + Math.sin(state.t * 5) * 1.6, 0, Math.PI * 2);
        ctx.strokeStyle = reachableMark && !armedMatch ? 'rgba(52, 211, 153, .9)' : 'rgba(34, 211, 238, .95)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      // 桩座
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, Math.PI * 2);
      ctx.fillStyle = '#0b1c2c';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = berth.color;
      ctx.stroke();
      // 桩头
      ctx.beginPath();
      ctx.arc(x, y, 4.6, 0, Math.PI * 2);
      ctx.fillStyle = b.occupiedBy ? berth.color : '#64748b';
      ctx.fill();
      if (b.occupiedBy) {
        ctx.beginPath();
        ctx.arc(x, y, 13, 0, Math.PI * 2);
        ctx.strokeStyle = berth.color + 'aa';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      // 标签
      ctx.font = '700 11px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = b.label;
      let lx = x, ly = y;
      if (b.slot === 'bow') ly = y - 22;
      else if (b.slot === 'stern') ly = y + 24;
      else lx = b.berthId === 'berth-L' ? x - 6 : x + 6;
      if (b.slot === 'mid') {
        ctx.textAlign = b.berthId === 'berth-L' ? 'right' : 'left';
        ly = y - 14;
      }
      haloText(ctx, label, lx, ly, '#dceeff');
      if (b.occupiedBy) {
        const rope = state.lines.find((r) => r.id === b.occupiedBy);
        if (rope) haloText(ctx, rope.id, lx, ly + (b.slot === 'mid' ? 12 : b.slot === 'bow' ? -13 : 13), berth.color, 10);
      }
    }
  }

  function drawCrew(ctx, state, ui) {
    for (const c of state.crew) {
      const x = sx(c.x), y = sy(c.y);
      if (ui.selectedCrewId === c.id) {
        ctx.beginPath();
        ctx.arc(x, y, c.reach * W.scale, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(167, 139, 250, .08)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(167, 139, 250, .55)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#a78bfa';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ede9fe';
      ctx.stroke();
      if (c.moving) {
        ctx.beginPath();
        ctx.arc(x, y, 12 + Math.sin(state.t * 8) * 2, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(167, 139, 250, .8)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.font = '700 11px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      haloText(ctx, c.name + (c.moving ? '·移动中' : ''), x, y - 11, '#ede9fe', 11);
    }
  }

  function drawRopes(ctx, state) {
    // 先画非活跃（ghost），再画活跃，保证活跃缆在上
    const ordered = [...state.lines].sort((a, b) => {
      const rank = (r) => (['retracted', 'rejected'].includes(r.status) ? 0 : ['fallen', 'released'].includes(r.status) ? 1 : 2);
      return rank(a) - rank(b);
    });
    for (const rope of ordered) {
      const style = ROPE_STYLE[rope.status] || ROPE_STYLE.connected;
      const pts = ropePoints(state, rope);
      let drawPts = pts;
      if (rope.status === 'throwing') {
        const n = Math.max(2, Math.floor(rope.progress * (pts.length - 1)));
        drawPts = pts.slice(0, n + 1);
      }
      const color = style.color || BK.berthById(rope.berthId).color;
      ctx.save();
      ctx.globalAlpha = style.alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = style.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (style.dash.length) {
        ctx.setLineDash(style.dash);
        ctx.lineDashOffset = -state.t * 18;
      }
      if (rope.status === 'secured') {
        ctx.shadowColor = color;
        ctx.shadowBlur = 8;
      }
      ctx.beginPath();
      drawPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.restore();

      // 绳身份标签（任何状态都保留 id 与泊位色点）
      if (rope.status !== 'retracted') {
        const mid = pts[Math.floor(pts.length / 2)];
        const berthColor = BK.berthById(rope.berthId).color;
        const text = rope.status === 'fallen' ? `${rope.id} 脱落` : rope.id;
        ctx.font = '700 10.5px ui-monospace, SFMono-Regular, Consolas, monospace';
        const tw = ctx.measureText(text).width;
        const lx = mid.x, ly = mid.y - 8;
        ctx.save();
        ctx.globalAlpha = rope.status === 'rejected' ? 0.75 : 1;
        roundRect(ctx, lx - tw / 2 - 12, ly - 9, tw + 22, 17, 8);
        ctx.fillStyle = 'rgba(4, 14, 26, .88)';
        ctx.fill();
        ctx.strokeStyle = berthColor + 'aa';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(lx - tw / 2 - 5, ly, 3, 0, Math.PI * 2);
        ctx.fillStyle = berthColor;
        ctx.fill();
        ctx.fillStyle = rope.status === 'fallen' ? '#fca5a5' : '#e8f3ff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, lx + 3, ly + 0.5);
        ctx.restore();
      }
    }
  }

  function drawShip(ctx, state, ui) {
    const s = state.ship;
    ctx.save();
    ctx.translate(sx(s.cx), sy(s.cy));
    ctx.rotate(s.yaw);
    ctx.scale(W.scale, W.scale);

    // 尾迹
    if (s.speed > 0.15) {
      ctx.strokeStyle = `rgba(226, 242, 255, ${Math.min(0.5, s.speed * 0.3)})`;
      ctx.lineWidth = 0.18;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(-1.6 - i * 0.5, 11.6);
        ctx.quadraticCurveTo(-2.2 - i * 0.7, 13.5 + i, -3.2 - i * 0.9, 15.5 + i * 1.4);
        ctx.moveTo(1.6 + i * 0.5, 11.6);
        ctx.quadraticCurveTo(2.2 + i * 0.7, 13.5 + i, 3.2 + i * 0.9, 15.5 + i * 1.4);
        ctx.stroke();
      }
    }

    // 船体
    const hull = new Path2D();
    hull.moveTo(-2.7, 11.6);
    hull.lineTo(2.7, 11.6);
    hull.quadraticCurveTo(3.1, 3, 2.7, -7.5);
    hull.quadraticCurveTo(2.3, -11.2, 0, -12.2);
    hull.quadraticCurveTo(-2.3, -11.2, -2.7, -7.5);
    hull.quadraticCurveTo(-3.1, 3, -2.7, 11.6);
    hull.closePath();
    const hg = ctx.createLinearGradient(-3, 0, 3, 0);
    hg.addColorStop(0, '#12293f');
    hg.addColorStop(0.5, '#274b6d');
    hg.addColorStop(1, '#12293f');
    ctx.fillStyle = hg;
    ctx.fill(hull);
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 0.18;
    ctx.stroke(hull);

    // 甲板
    const deck = new Path2D();
    deck.moveTo(-2.2, 10.8);
    deck.lineTo(2.2, 10.8);
    deck.quadraticCurveTo(2.5, 3, 2.15, -7);
    deck.quadraticCurveTo(1.8, -10.4, 0, -11.3);
    deck.quadraticCurveTo(-1.8, -10.4, -2.15, -7);
    deck.quadraticCurveTo(-2.5, 3, -2.2, 10.8);
    deck.closePath();
    ctx.fillStyle = '#d7e3ee';
    ctx.fill(deck);

    // 客舱
    roundRect(ctx, -1.7, 1.5, 3.4, 7.6, 0.5);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 0.12;
    ctx.stroke();
    // 舷窗
    ctx.fillStyle = '#0e7490';
    for (let i = 0; i < 4; i++) {
      roundRect(ctx, -1.35, 2.3 + i * 1.6, 0.8, 0.8, 0.15);
      ctx.fill();
      roundRect(ctx, 0.55, 2.3 + i * 1.6, 0.8, 0.8, 0.15);
      ctx.fill();
    }
    // 烟囱
    roundRect(ctx, -0.55, 7.6, 1.1, 1.5, 0.2);
    ctx.fillStyle = '#ef4444';
    ctx.fill();

    // 首尾缆桩（cleat）
    for (const [slot, yy] of [['bow', -11.2], ['stern', 11.2]]) {
      const armed = ui.armedSlot === slot;
      const hover = ui.hover && ui.hover.type === 'cleat' && ui.hover.id === slot;
      if (armed || hover) {
        ctx.beginPath();
        ctx.arc(0, yy, 1.1 + Math.sin(state.t * 6) * 0.18, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(251, 191, 36, .95)';
        ctx.lineWidth = 0.28;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, yy, 0.5, 0, Math.PI * 2);
      ctx.fillStyle = '#fbbf24';
      ctx.fill();
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 0.12;
      ctx.stroke();
    }
    ctx.restore();
  }

  function haloText(ctx, text, x, y, color, size = 11) {
    ctx.font = `700 ${size}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.textAlign = ctx.textAlign || 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(3, 10, 18, .85)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  // 视图命中拾取：输入逻辑坐标（1040×700），返回世界对象
  BK.View = {
    logicalFromEvent(canvas, evt) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((evt.clientX - rect.left) / rect.width) * W.viewW,
        y: ((evt.clientY - rect.top) / rect.height) * W.viewH,
      };
    },
    worldFromLogical(lx, ly) {
      return { x: (lx - W.ox) / W.scale, y: (ly - W.oy) / W.scale };
    },
    pick(state, wx, wy) {
      const hit = (x, y, r) => Math.hypot(wx - x, wy - y) <= r;
      for (const b of state.bollards) {
        if (hit(b.x, b.y, 1.15)) return { type: 'bollard', id: b.id, slot: b.slot };
      }
      const bow = BK.cleatPosition(state, 'bow');
      const stern = BK.cleatPosition(state, 'stern');
      if (hit(bow.x, bow.y, 1.3)) return { type: 'cleat', id: 'bow', slot: 'bow' };
      if (hit(stern.x, stern.y, 1.3)) return { type: 'cleat', id: 'stern', slot: 'stern' };
      for (const c of state.crew) {
        if (hit(c.x, c.y, 1.3)) return { type: 'crew', id: c.id };
      }
      return null;
    },
    draw(ctx, state, ui) {
      ctx.clearRect(0, 0, W.viewW, W.viewH);
      drawWater(ctx, state);
      drawPiers(ctx, state);
      drawRopes(ctx, state);
      drawBollards(ctx, state, ui);
      drawCrew(ctx, state, ui);
      drawShip(ctx, state, ui);
    },
  };
})();
