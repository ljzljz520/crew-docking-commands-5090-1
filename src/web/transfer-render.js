/* 转船棋局 · 时间轴渲染器（经典脚本，依赖全局 BKT）
 * 画布展示唯一靠桥位的时间轴（0~horizon）：两船有效窗口、空桥区间、
 * 末班/支线离港刻度与旅客接驳截止刻度；右侧协作舱负责交互与名册。 */
(function () {
  'use strict';
  const BKT = globalThis.BKT;
  BKT.TransferView = (function () {
    const PAD = { l: 70, r: 26, t: 46, b: 40 };
    const ROW_H = 64;
    const SHIP_COLORS = { early: '#38bdf8', late: '#fb923c' };

    function geometry(canvas, state) {
      const w = canvas.clientWidth || 900;
      const h = 250;
      const horizon = state.scenario.timetable.horizon;
      const x = (t) => PAD.l + (t / horizon) * (w - PAD.l - PAD.r);
      return { w, h, horizon, x };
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

    function haloText(ctx, text, x, y, color, size = 12, align = 'center') {
      ctx.font = `700 ${size}px "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(3, 10, 18, .85)';
      ctx.strokeText(text, x, y);
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
    }

    function draw(ctx, state) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = ctx.canvas.clientWidth || 900;
      const cssH = 250;
      if (ctx.canvas.width !== cssW * dpr) {
        ctx.canvas.width = cssW * dpr;
        ctx.canvas.height = cssH * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const g = geometry(ctx.canvas, state);
      const { w, h, horizon, x } = g;

      // 背景
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#0a2740');
      bg.addColorStop(1, '#082033');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const tt = state.scenario.timetable;

      // 小时网格
      ctx.strokeStyle = 'rgba(125,211,252,.10)';
      ctx.lineWidth = 1;
      ctx.fillStyle = '#7d99b2';
      ctx.font = '600 11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let t = 0; t <= horizon; t += 2) {
        const xx = x(t);
        ctx.beginPath();
        ctx.moveTo(xx, PAD.t - 8);
        ctx.lineTo(xx, h - PAD.b + 14);
        ctx.stroke();
        ctx.fillText(String(t).padStart(2, '0') + ':00', xx, h - PAD.b + 18);
      }

      // 接驳截止/离港刻度
      const markers = [
        { t: tt.branchDepartAt, color: '#a78bfa', label: `支线回航 ${tt.branchDepartAt}:00` },
        { t: tt.lastFerryAt - tt.passengerLeadTime, color: '#fbbf24', label: `末班接驳截止 ${tt.lastFerryAt - tt.passengerLeadTime}:00` },
        { t: tt.lastFerryAt, color: '#f87171', label: `末班离港 ${tt.lastFerryAt}:00` },
      ];
      for (const m of markers) {
        const xx = x(m.t);
        ctx.strokeStyle = m.color + 'aa';
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(xx, PAD.t - 10);
        ctx.lineTo(xx, h - PAD.b + 12);
        ctx.stroke();
        ctx.setLineDash([]);
        haloText(ctx, m.label, xx, 16, m.color, 10.5);
      }

      // 两船窗口行
      state.scenario.ships.forEach((ship, row) => {
        const y = PAD.t + row * ROW_H;
        const eff = BKT.effectiveWindow(state, ship.id);
        const color = SHIP_COLORS[ship.id] || '#7dd3fc';

        // 行底
        roundRect(ctx, PAD.l, y, w - PAD.l - PAD.r, ROW_H - 18, 8);
        ctx.fillStyle = 'rgba(14,36,56,.85)';
        ctx.fill();
        ctx.strokeStyle = '#17324a';
        ctx.lineWidth = 1;
        ctx.stroke();

        // 到港刻度
        const ax = x(ship.arrivesAt);
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(ax, y + 4);
        ctx.lineTo(ax, y + ROW_H - 22);
        ctx.stroke();
        haloText(ctx, `${ship.name} 到港`, ax, y + ROW_H - 10, color, 10);

        // 计划窗口（虚影）
        const px = x(ship.defaultWindow.start);
        const pw = x(ship.defaultWindow.end) - px;
        roundRect(ctx, px, y + 10, pw, 20, 6);
        ctx.fillStyle = color + '1f';
        ctx.fill();
        ctx.strokeStyle = color + '55';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);

        // 有效窗口（实体）
        const wx = x(eff.start);
        const ww = Math.max(4, x(eff.end) - wx);
        roundRect(ctx, wx, y + 8, ww, 24, 7);
        const wg = ctx.createLinearGradient(wx, 0, wx + ww, 0);
        wg.addColorStop(0, color + 'cc');
        wg.addColorStop(1, color + '88');
        ctx.fillStyle = wg;
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = eff.pinned ? 2 : 1.2;
        ctx.stroke();
        haloText(ctx, `[${eff.start}, ${eff.end})${eff.earlyUnload ? ' 提前卸货' : ''}${eff.pinned ? ' · 已固定' : ''}`, wx + ww / 2, y + 20, '#04101d', 11);
      });

      // 空桥区间
      const gaps = BKT.emptyBridgeGaps(state);
      const gy = h - 16;
      for (const gap of gaps) {
        const gx0 = x(gap.from);
        const gx1 = x(gap.to);
        if (gx1 - gx0 < 6) continue;
        ctx.strokeStyle = '#34d399cc';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(gx0, gy);
        ctx.lineTo(gx1, gy);
        ctx.stroke();
        haloText(ctx, `留空接驳桥 ${gap.duration} 分钟`, (gx0 + gx1) / 2, gy - 10, '#6ee7b7', 10.5);
      }

      // 当前时刻游标
      const now = Math.min(state.t, horizon);
      const nx = x(now);
      ctx.strokeStyle = '#e8f3ff';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(nx, PAD.t - 12);
      ctx.lineTo(nx, h - PAD.b + 12);
      ctx.stroke();
      ctx.setLineDash([]);
      haloText(ctx, `t=${state.t.toFixed(1)}`, nx, PAD.t - 20, '#e8f3ff', 11);
    }

    return { draw, geometry };
  })();
})();
