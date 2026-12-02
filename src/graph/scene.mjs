const motion = matchMedia('(prefers-reduced-motion: reduce)');
const cellWidth = 2.3;
const rowHeight = .64;
const gap = .86;
const edgeDrawDuration = 1650;

export function createScene(canvas, select, { centerY = .5, overviewZoom = 1 } = {}) {
  const ctx = canvas.getContext('2d');
  let items = [], links = [], regions = [], hitAreas = [], focused, guide, edgeFrame;
  let positions = new Map();
  let layoutWidth = 1, layoutHeight = 1, cameraDistance = 14;
  let yaw, pitch, zoom, panX, panY, pointer, animation, settleTimer;
  let palette, colors;
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);

  function theme() {
    const style = getComputedStyle(canvas);
    const read = name => style.getPropertyValue('--graph-' + name).trim();
    palette = Array.from({ length: 5 }, (_, index) => read('region-' + (index + 1)));
    colors = { edge: read('edge'), ink: read('ink'), background: read('bg'), request: read('request'), response: read('response') };
  }
  theme();
  new MutationObserver(() => { theme(); setPalette(); draw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  function setPalette() {
    regions.forEach(region => { region.color = palette[region.colorIndex]; });
    items.forEach(item => { item.color = palette[item.colorIndex]; });
  }
  function interrupt() {
    cancelAnimationFrame(animation);
    animation = undefined;
    clearTimeout(settleTimer);
  }
  function reset() {
    interrupt();
    yaw = .17;
    pitch = -.17;
    zoom = overviewZoom;
    panX = 0;
    panY = 0;
    draw();
  }

  function set(layout, { showLinks = true } = {}) {
    items = [];
    regions = [];
    positions = new Map();
    stopGuide();
    if (!showLinks) guide = { visible: new Set(), active: new Map() };
    function grid(nodes, columns, x, z, colorIndex) {
      const rows = Math.ceil(nodes.length / columns);
      nodes.forEach((node, i) => {
        const row = Math.floor(i / columns);
        const count = Math.min(columns, nodes.length - row * columns);
        const item = { node, label: layout.labels?.get(node) ?? node.label ?? node.name, colorIndex, color: palette[colorIndex], z, size: cellWidth,
          x: x + (i % columns - (count - 1) / 2) * cellWidth,
          y: ((rows - 1) / 2 - row) * rowHeight };
        items.push(item);
        positions.set(node, item);
      });
      return rows * rowHeight;
    }
    if (layout.regions.length) {
      const boxes = layout.regions.map(({ area, nodes }) => {
        const columns = Math.max(1, Math.ceil(Math.sqrt(nodes.length / 4)));
        return { node: area, label: layout.labels?.get(area) ?? area.label ?? area.name, nodes, columns, w: columns * cellWidth + .18,
          h: Math.max(1.45, Math.ceil(nodes.length / columns) * rowHeight + .4), d: .66 };
      });
      layoutWidth = boxes.reduce((total, box) => total + box.w + gap, -gap);
      layoutHeight = Math.max(...boxes.map(box => box.h)) + 1.2;
      let cursor = -layoutWidth / 2;
      boxes.forEach((box, i) => {
        const region = { ...box, colorIndex: i % palette.length, color: palette[i % palette.length], x: cursor + box.w / 2, y: 0, z: 0 };
        cursor += box.w + gap;
        regions.push(region);
        positions.set(box.node, region);
        grid(box.nodes, box.columns, region.x, -box.d / 2, region.colorIndex);
      });
    } else {
      const columns = Math.max(1, Math.min(layout.nodes.length, Math.ceil(Math.sqrt(layout.nodes.length * 2))));
      layoutWidth = columns * cellWidth;
      layoutHeight = grid(layout.nodes, columns, 0, 0, 0) + .8;
    }
    links = [];
    for (const { edges, callEdges, responseEdges } of [layout, layout.componentLinks].filter(Boolean)) {
      for (const [source, targets] of edges) {
        for (const target of targets) links.push({ from: positions.get(source), to: positions.get(target),
          reciprocal: edges.get(target).has(source), imported: !callEdges.get(source).has(target),
          phase: responseEdges ? 'request' : undefined });
      }
      for (const [source, targets] of responseEdges ?? []) {
        for (const target of targets) links.push({ from: positions.get(source), to: positions.get(target), phase: 'response' });
      }
    }
    cameraDistance = Math.max(13, Math.hypot(layoutWidth, layoutHeight) * .95);
    reset();
  }

  function baseScale(width, height) {
    return Math.max(1, Math.min((width - 40) / (layoutWidth + .75), (height - 24) / layoutHeight, 115));
  }
  function projection(scale) {
    const cosYaw = Math.cos(yaw), sinYaw = Math.sin(yaw);
    const cosPitch = Math.cos(pitch), sinPitch = Math.sin(pitch);
    return ({ x, y, z }) => {
      const turnX = x * cosYaw - z * sinYaw;
      const turnZ = x * sinYaw + z * cosYaw;
      const turnY = y * cosPitch - turnZ * sinPitch;
      const depth = y * sinPitch + turnZ * cosPitch;
      const perspective = cameraDistance / (cameraDistance + depth);
      return { x: turnX * scale * perspective, y: -turnY * scale * perspective, depth, perspective };
    };
  }
  function draw() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    if (guide?.active.size) {
      const now = performance.now();
      if (!document.hidden && guide.lastFrame !== undefined) guide.elapsed += Math.min(50, now - guide.lastFrame);
      guide.lastFrame = now;
    }
    const density = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * density) || canvas.height !== Math.round(height * density)) {
      canvas.width = Math.round(width * density);
      canvas.height = Math.round(height * density);
    }
    ctx.setTransform(density, 0, 0, density, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const scale = baseScale(width, height) * zoom;
    const rotate = projection(scale);
    function project(point) {
      const projected = rotate(point);
      return { ...projected, x: projected.x + width / 2 + panX, y: projected.y + height * centerY + panY };
    }
    function segment(a, b) {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    function text(point, value, color, font, available, wrap = false) {
      ctx.font = font;
      const measure = line => ctx.measureText(line).width;
      let lines = [value];
      if (wrap && measure(value) > available && value.includes(' ')) {
        const words = value.split(' ');
        const first = [words.shift()];
        while (words.length > 1 && measure([...first, words[0]].join(' ')) <= available) first.push(words.shift());
        lines = [first.join(' '), words.join(' ')];
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = colors.background;
      ctx.fillStyle = color;
      const widths = lines.map((line, i) => {
        let shown = line;
        if (measure(shown) > available) {
          const characters = [...line];
          do { characters.pop(); shown = characters.join('') + '…'; }
          while (characters.length && measure(shown) > available);
        }
        const y = point.y + i * 12;
        ctx.lineWidth = 4;
        ctx.strokeText(shown, point.x, y);
        ctx.lineWidth = 1;
        ctx.fillText(shown, point.x, y);
        return measure(shown);
      });
      return { rx: Math.max(...widths) / 2 + 6, ry: lines.length === 2 ? 14 : 9, dy: lines.length === 2 ? 6 : 0 };
    }
    hitAreas = [];
    for (const box of [...regions].sort((a, b) => project(b).depth - project(a).depth)) {
      const corners = Array.from({ length: 8 }, (_, i) => project({
        x: box.x + (i & 1 ? 1 : -1) * box.w / 2,
        y: (i & 2 ? 1 : -1) * box.h / 2,
        z: (i & 4 ? 1 : -1) * box.d / 2,
      }));
      ctx.beginPath();
      for (const i of [0, 1, 3, 2]) ctx.lineTo(corners[i].x, corners[i].y);
      ctx.closePath();
      ctx.fillStyle = box.color + '14';
      ctx.fill();
      ctx.strokeStyle = box.color + '98';
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        for (const bit of [1, 2, 4]) if (!(i & bit)) segment(corners[i], corners[i | bit]);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      const anchor = project({ ...box, y: box.h / 2 + .26 });
      const label = text(anchor, box.label, box.color, 'bold 14px Segoe UI', Math.max(22, box.w * scale));
      hitAreas.push({ ...anchor, rx: label.rx, ry: 12, node: box.node });
    }
    for (const link of links) {
      if (guide && !guide.visible.has(link)) continue;
      const { from, to, reciprocal, imported, phase } = link;
      const active = guide?.active.has(link);
      const elapsed = active ? guide.elapsed - guide.active.get(link) : 0;
      const progress = active ? clamp(elapsed / edgeDrawDuration, 0, 1) : 1;
      if (progress === 0) continue;
      const boxes = Boolean(from.w && to.w);
      const direction = Math.sign(to.x - from.x) || 1;
      const a = project(from.w ? { ...from, x: from.x + direction * from.w / 2, y: from.y + (boxes ? from.h * .29 : 0) } : from);
      const b = project(to.w ? { ...to, x: to.x - direction * to.w / 2, y: to.y + (boxes ? to.h * .29 : 0) } : to);
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length < 2) continue;
      const bend = clamp(length * (phase === 'response' || reciprocal ? .23 : .18), 13, boxes ? 105 : 96);
      const middle = { x: (a.x + b.x) / 2 + (b.y - a.y) / length * bend,
        y: (a.y + b.y) / 2 - (b.x - a.x) / length * bend };
      const angleAt = (start, end) => Math.atan2(end.y - start.y, end.x - start.x);
      const inset = (point, distance, angle) => ({ x: point.x + distance * Math.cos(angle), y: point.y + distance * Math.sin(angle) });
      const interpolate = (start, end, t) => ({ x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t });
      const start = inset(a, from.w ? 0 : Math.min(8, length / 5), angleAt(a, middle));
      const end = inset(b, to.w ? 3 : -Math.min(10, length / 5), angleAt(middle, b));
      const currentControl = interpolate(start, middle, progress);
      const tip = interpolate(currentControl, interpolate(middle, end, progress), progress);
      const terminal = angleAt(currentControl, tip);
      ctx.strokeStyle = active ? '#ffe19a' : phase === 'request' ? colors.request : phase === 'response' ? colors.response : colors.edge;
      ctx.lineWidth = active ? 3.6 : phase ? 1.9 : 1.2;
      if (active) {
        ctx.shadowColor = '#ffe19a';
        ctx.shadowBlur = 13;
      }
      if (imported) ctx.setLineDash([4, 4]);
      function strokeCurve() {
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.quadraticCurveTo(currentControl.x, currentControl.y, tip.x, tip.y);
        ctx.stroke();
      }
      if (active && progress === 1 && !motion.matches) {
        ctx.globalAlpha = .35;
        strokeCurve();
        ctx.globalAlpha = 1;
        ctx.setLineDash([10, 7]);
        ctx.lineDashOffset = -(elapsed - edgeDrawDuration) * .05;
      }
      strokeCurve();
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
      const arrowSize = active ? Math.min(12, length * progress / 2) : 9;
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.moveTo(tip.x, tip.y);
      for (const wing of [-.52, .52]) {
        const point = inset(tip, -arrowSize, terminal + wing);
        ctx.lineTo(point.x, point.y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 1;
    }
    const points = items.map(item => ({ ...item, ...project(item) })).sort((a, b) => b.depth - a.depth);
    for (const point of points) {
      const title = point.label;
      const radius = Math.max(2, Math.min(6, scale * .095)) * point.perspective;
      const labelPoint = { ...point, y: point.y + Math.min(16, radius + scale * .15) };
      const label = text(labelPoint, title, colors.ink, '12px Segoe UI',
        Math.max(16, point.size * scale * point.perspective - 10), rowHeight * scale * point.perspective >= 36);
      ctx.fillStyle = point.color;
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.fill();
      if (point.node === focused) {
        ctx.strokeStyle = colors.ink;
        ctx.beginPath();
        ctx.arc(point.x, point.y, radius + 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      hitAreas.push({ ...labelPoint, y: labelPoint.y + label.dy, rx: label.rx, ry: label.ry, node: point.node },
        { ...point, rx: Math.max(13, radius), ry: Math.max(13, radius) });
    }
  }
  reset();
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    interrupt();
    pointer = { id: event.pointerId, x: event.offsetX, y: event.offsetY, yaw, pitch, panX, panY, pan: event.shiftKey,
      lastX: event.offsetX, lastY: event.offsetY, time: performance.now(), vx: 0, vy: 0 };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (pointer?.id !== event.pointerId) return;
    const dx = event.offsetX - pointer.x;
    const dy = event.offsetY - pointer.y;
    if (Math.hypot(dx, dy) <= 4 && !pointer.moved) return;
    pointer.moved = true;
    const now = performance.now();
    const elapsed = Math.max(8, now - pointer.time);
    pointer.vx = (event.offsetX - pointer.lastX) / elapsed;
    pointer.vy = (event.offsetY - pointer.lastY) / elapsed;
    pointer.lastX = event.offsetX;
    pointer.lastY = event.offsetY;
    pointer.time = now;
    if (pointer.pan) {
      const { width, height } = canvas.getBoundingClientRect();
      const reach = Math.max(1, zoom);
      panX = resist(pointer.panX + dx, -width * reach, width * reach);
      panY = resist(pointer.panY + dy, -height * reach, height * reach);
    } else {
      yaw = pointer.yaw + dx / 125;
      pitch = pointer.pitch + dy / 125;
    }
    draw();
  });
  canvas.addEventListener('pointerup', event => {
    if (pointer?.id !== event.pointerId) return;
    const ended = pointer;
    pointer = undefined;
    if (ended.moved) {
      settle(!motion.matches && performance.now() - ended.time < 75 ? ended : undefined);
      return;
    }
    const hit = hitAreas.findLast(point => Math.abs(event.offsetX - point.x) <= point.rx && Math.abs(event.offsetY - point.y) <= point.ry);
    if (hit) select(hit.node);
  });
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  function resist(value, min, max) {
    const limit = clamp(value, min, max);
    const distance = value - limit;
    return limit + distance / (1 + Math.abs(distance) * (max <= 10 ? 2.5 : .018));
  }
  function settle(gesture) {
    interrupt();
    const start = performance.now();
    const speed = value => clamp(value, -1.5, 1.5) * (gesture ? 63 : 0);
    const { width, height } = canvas.getBoundingClientRect();
    const targetZoom = clamp(zoom, .45, 8);
    const reach = Math.max(1, targetZoom);
    const from = { zoom, panX, panY, yaw, pitch };
    const to = {
      zoom: targetZoom, panX: clamp(panX + (gesture?.pan ? speed(gesture.vx) : 0), -width * reach, width * reach),
      panY: clamp(panY + (gesture?.pan ? speed(gesture.vy) : 0), -height * reach, height * reach),
      yaw: yaw + (gesture && !gesture.pan ? speed(gesture.vx) / 125 : 0),
      pitch: pitch + (gesture && !gesture.pan ? speed(gesture.vy) / 125 : 0),
    };
    if (Object.keys(to).every(key => to[key] === from[key])) return;
    function step(now) {
      const fraction = motion.matches ? 1 : Math.min(1, (now - start) / 260);
      const ease = 1 - (1 - fraction) ** 4;
      const mix = key => from[key] + (to[key] - from[key]) * ease;
      zoom = mix('zoom');
      panX = mix('panX');
      panY = mix('panY');
      yaw = mix('yaw');
      pitch = mix('pitch');
      draw();
      if (fraction < 1) animation = requestAnimationFrame(step);
      else animation = undefined;
    }
    animation = requestAnimationFrame(step);
  }
  function zoomBy(direction, originX, originY) {
    interrupt();
    const { width, height } = canvas.getBoundingClientRect();
    const next = resist(zoom * Math.exp(direction * .15), .45, 8);
    const ratio = next / zoom;
    panX += ((originX ?? width / 2) - width / 2 - panX) * (1 - ratio);
    panY += ((originY ?? height * centerY) - height * centerY - panY) * (1 - ratio);
    zoom = next;
    draw();
    settleTimer = setTimeout(settle, 115);
  }
  function stopGuide() {
    cancelAnimationFrame(edgeFrame);
    interrupt();
    guide = undefined;
  }
  function travel(nodes, visible, active, { opening = false, revealed = [] } = {}) {
    interrupt();
    cancelAnimationFrame(edgeFrame);
    const matches = (link, edge) => edge.from === link.from.node && edge.to === link.to.node && edge.phase === link.phase;
    const started = performance.now();
    const duration = opening ? 1100 : 1400 + 760 * Math.max(0, nodes.length - 1);
    guide = { visible: new Set(links.filter(link => visible.some(edge => matches(link, edge)))), active: new Map(), elapsed: 0 };
    for (const [index, edge] of active.entries()) {
      const link = links.find(item => matches(item, edge));
      if (!link || guide.active.has(link)) continue;
      const wasRevealed = revealed.some(previous => matches(link, previous));
      guide.active.set(link, wasRevealed ? -edgeDrawDuration : index * 950);
    }
    if (guide.active.size) {
      const end = Math.max(...guide.active.values()) + edgeDrawDuration;
      function animateEdges() {
        if (animation === undefined) draw();
        if (guide.elapsed < end || !motion.matches) edgeFrame = requestAnimationFrame(animateEdges);
      }
      edgeFrame = requestAnimationFrame(animateEdges);
    }
    focused = nodes.at(-1);
    const { width, height } = canvas.getBoundingClientRect();
    const destinationZoom = overviewZoom * (width < 700 ? 1.08 : 1.17);
    const project = projection(baseScale(width, height) * destinationZoom);
    const bounds = regions.flatMap(region => [-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].map(z => project({
      x: region.x + x * region.w / 2, y: y * region.h / 2, z: z * region.d / 2,
    }).x))));
    const left = bounds.length ? 16 - width / 2 - Math.min(...bounds) : -width * .14;
    const right = bounds.length ? width / 2 - 16 - Math.max(...bounds) : width * .14;
    const waypoints = [{ x: panX, y: panY }, ...nodes.filter(node => positions.has(node)).map(node => {
      const point = project(positions.get(node));
      return { x: left <= right ? clamp(-point.x * .65, left, right) : (left + right) / 2,
        y: clamp(-point.y, -height * .14, height * .14) };
    })];
    if (waypoints.length < 2) { draw(); return; }
    const zoomFrom = zoom;
    const ease = t => t ** 3 * (10 - 15 * t + 6 * t ** 2);
    function advance(now) {
      const progress = motion.matches ? 1 : clamp((now - started) / duration, 0, 1);
      const span = (waypoints.length - 1) * progress;
      const index = Math.min(waypoints.length - 2, Math.floor(span));
      const fraction = ease(span - index);
      const before = waypoints[index], after = waypoints[index + 1];
      panX = before.x + (after.x - before.x) * fraction;
      panY = before.y + (after.y - before.y) * fraction;
      zoom = zoomFrom + (destinationZoom - zoomFrom) * ease(progress);
      draw();
      if (progress < 1) animation = requestAnimationFrame(advance);
      else animation = undefined;
    }
    advance(started);
  }
  canvas.addEventListener('pointercancel', () => { pointer = undefined; settle(); });
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    zoomBy(-Math.sign(event.deltaY), event.offsetX, event.offsetY);
  }, { passive: false });
  canvas.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const key = event.key;
    if (key === '0') reset();
    else if (key === '+' || key === '=') zoomBy(1);
    else if (key === '-' || key === '−') zoomBy(-1);
    else if (key.startsWith('Arrow')) {
      interrupt();
      yaw += key === 'ArrowLeft' ? -.15 : key === 'ArrowRight' ? .15 : 0;
      pitch += key === 'ArrowUp' ? -.15 : key === 'ArrowDown' ? .15 : 0;
      draw();
    } else return;
    event.preventDefault();
  });
  return { reset, set, zoomBy, travel, stopGuide, focus(node) { focused = node; draw(); } };
}

