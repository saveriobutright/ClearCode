import { matchesShortcut } from '../ui/shortcuts.mjs';

const motion = matchMedia('(prefers-reduced-motion: reduce)');
const cellWidth = 2.3;
const rowHeight = .64;
const gap = .86;
const edgeDrawDuration = 480;
const edgeStagger = 105;

function areaColorIndex(node, count) {
  while (node && node.kind !== 'area') node = node.parent;
  return Math.max(0, node?.parent?.children.indexOf(node) ?? 0) % count;
}

function tint(color, amount) {
  return '#' + color.slice(1).match(/../g).map(channel => {
    const value = Number.parseInt(channel, 16);
    return Math.round(value + (255 - value) * amount).toString(16).padStart(2, '0');
  }).join('');
}

export function createScene(canvas, select, { centerY = .5, overviewZoom = 1, selectEdge } = {}) {
  const ctx = canvas.getContext('2d');
  let items = [], links = [], regions = [], hitAreas = [], focused, guide, edgeFrame;
  let positions = new Map(), hitEdges = [];
  let layoutWidth = 1, layoutHeight = 1, cameraDistance = 14;
  let yaw, pitch, zoom, panX, panY, pointer, animation, settleTimer;
  let palette, colors, font;
  let appearance = { region: 'sphere', node: 'sphere' };
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);

  function theme() {
    const style = getComputedStyle(canvas);
    font = style.getPropertyValue('--font-ui').trim();
    const read = name => style.getPropertyValue('--graph-' + name).trim();
    palette = Array.from({ length: 5 }, (_, index) => read('region-' + (index + 1)));
    colors = { edge: read('edge'), ink: read('ink'), background: read('bg'), request: read('request'),
      response: read('response'), accent: read('accent'),
      label: read('label'), labelBorder: read('label-border') };
  }
  theme();
  new MutationObserver(() => { theme(); setPalette(); draw(); }).observe(document.documentElement,
    { attributes: true, attributeFilter: ['data-theme', 'data-view', 'data-palette'] });
  document.fonts.addEventListener('loadingdone', draw);
  function setPalette() {
    regions.forEach(region => { region.color = palette[region.colorIndex]; });
    items.forEach(item => { item.color = tint(palette[item.colorIndex], item.tint); });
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

  function recenter() {
    interrupt();
    const fromX = panX, fromY = panY;
    const start = performance.now();
    function advance(now) {
      const progress = motion.matches ? 1 : clamp((now - start) / 230, 0, 1);
      const remaining = (1 - progress) ** 3;
      panX = fromX * remaining;
      panY = fromY * remaining;
      draw();
      animation = progress < 1 ? requestAnimationFrame(advance) : undefined;
    }
    advance(start);
  }

  function set(layout, { showLinks = true } = {}) {
    items = [];
    regions = [];
    positions = new Map();
    stopGuide();
    if (!showLinks) guide = { visible: new Set(), active: new Map() };
    function grid(nodes, columns, x, z, y = 0) {
      const rows = Math.ceil(nodes.length / columns);
      nodes.forEach((node, i) => {
        const row = Math.floor(i / columns);
        const count = Math.min(columns, nodes.length - row * columns);
        const colorIndex = areaColorIndex(node, palette.length);
        const lightness = i % 3 * .15;
        const item = { node, colorIndex, tint: lightness, color: tint(palette[colorIndex], lightness),
          label: layout.labels?.get(node) ?? node.label ?? node.name, z: z + (i % 3 - 1) * .22, size: cellWidth,
          x: x + (i % columns - (count - 1) / 2) * cellWidth,
          y: y + ((rows - 1) / 2 - row) * rowHeight };
        items.push(item);
        positions.set(node, item);
      });
      return rows * rowHeight;
    }
    if (layout.regions.length) {
      const boxes = layout.regions.map(({ area, nodes }) => {
        const columns = Math.max(1, Math.ceil(Math.sqrt(nodes.length / 4)));
        const h = Math.max(1.45, Math.ceil(nodes.length / columns) * rowHeight + .4);
        const w = columns * cellWidth + .18;
        const radius = Math.max(1.26, Math.hypot((w - cellWidth) / 2 + .4, (h - rowHeight) / 2 + .3, .46));
        return { node: area, label: layout.labels?.get(area) ?? area.label ?? area.name, nodes, columns,
          w, h, d: .92, radius, span: Math.max(w, radius * 2) };
      });
      layoutWidth = boxes.reduce((total, box) => total + box.span + gap, -gap);
      layoutHeight = Math.max(...boxes.map(box => Math.max(box.h, box.radius * 2))) + 1.2;
      let cursor = -layoutWidth / 2;
      boxes.forEach((box, i) => {
        const colorIndex = areaColorIndex(box.node, palette.length);
        const region = { ...box, colorIndex, color: palette[colorIndex], x: cursor + box.span / 2,
          y: (i % 3 === 1 ? -.23 : .12), z: (i % 3 === 1 ? -.48 : .22) };
        cursor += box.span + gap;
        regions.push(region);
        positions.set(box.node, region);
        grid(box.nodes, box.columns, region.x, region.z - .1, region.y);
      });
    } else {
      const columns = Math.max(1, Math.min(layout.nodes.length, Math.ceil(Math.sqrt(layout.nodes.length * 2))));
      layoutWidth = columns * cellWidth;
      layoutHeight = grid(layout.nodes, columns, 0, 0) + .8;
    }
    links = [];
    for (const { edges, callEdges, responseEdges, evidence, responseEvidence } of [layout, layout.componentLinks].filter(Boolean)) {
      for (const [source, targets] of edges) {
        for (const target of targets) links.push({ from: positions.get(source), to: positions.get(target),
          reciprocal: edges.get(target).has(source), imported: !callEdges.get(source).has(target),
          phase: responseEdges ? 'request' : undefined, evidence: evidence?.get(source)?.get(target) });
      }
      for (const [source, targets] of responseEdges ?? []) {
        for (const target of targets) links.push({ from: positions.get(source), to: positions.get(target), phase: 'response',
          evidence: responseEvidence?.get(source)?.get(target) });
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
      guide.elapsed = performance.now() - guide.started;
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
    function volume(box) {
      const center = project(box);
      const radius = box.radius * scale * center.perspective;
      const shade = ctx.createRadialGradient(center.x - radius * .4, center.y - radius * .5, 0, center.x, center.y, radius);
      shade.addColorStop(0, box.color + '6b');
      shade.addColorStop(.58, box.color + '37');
      shade.addColorStop(1, box.color + '15');
      ctx.beginPath();
      ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = shade;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = box.color + '57';
      for (const plane of ['xy', 'xz', 'yz']) {
        ctx.beginPath();
        for (let i = 0; i <= 36; i++) {
          const angle = i * Math.PI / 18;
          const point = { x: box.x, y: box.y, z: box.z };
          point[plane[0]] += Math.cos(angle) * box.radius;
          point[plane[1]] += Math.sin(angle) * box.radius;
          const { x, y } = project(point);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();
      ctx.beginPath();
      ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = box.color + 'bd';
      ctx.stroke();
    }
    function component(point, world, radius) {
      const color = appearance.nodeColor ?? world.color;
      if (appearance.node === 'cube') {
        const half = radius / (scale * point.perspective * 1.2);
        const corners = Array.from({ length: 8 }, (_, i) => project({
          x: world.x + (i & 1 ? half : -half),
          y: world.y + (i & 2 ? half : -half),
          z: world.z + (i & 4 ? half : -half),
        }));
        const faces = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5], [0, 1, 5, 4], [2, 3, 7, 6]];
        const depth = face => face.reduce((sum, index) => sum + corners[index].depth, 0);
        for (const face of faces.sort((a, b) => depth(b) - depth(a))) {
          ctx.beginPath();
          for (const index of face) ctx.lineTo(corners[index].x, corners[index].y);
          ctx.closePath();
          ctx.fillStyle = color;
          ctx.fill();
          ctx.fillStyle = face.includes(0) ? '#00000032' : '#ffffff24';
          ctx.fill();
          ctx.strokeStyle = colors.background;
          ctx.stroke();
        }
        return;
      }
      const shade = ctx.createRadialGradient(point.x - radius * .32, point.y - radius * .4, 0, point.x, point.y, radius);
      shade.addColorStop(0, tint(color, .55));
      shade.addColorStop(.48, color);
      shade.addColorStop(1, color + '80');
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    function drawLabel(point, value, font, available, { wrap = false, side = 0, selected = false, border } = {}) {
      ctx.font = font;
      const measure = line => ctx.measureText(line).width;
      let lines = [value];
      if (wrap && measure(value) > available && value.includes(' ')) {
        const words = value.split(' ');
        const first = [words.shift()];
        while (words.length > 1 && measure([...first, words[0]].join(' ')) <= available) first.push(words.shift());
        lines = [first.join(' '), words.join(' ')];
      }
      lines = lines.map(line => {
        if (measure(line) <= available) return line;
        const characters = [...line];
        let shortened;
        do {
          characters.pop();
          shortened = characters.join('') + '…';
        } while (characters.length && measure(shortened) > available);
        return shortened;
      });
      const rx = Math.max(...lines.map(measure)) / 2 + 7;
      const ry = lines.length === 2 ? 16 : 11;
      const x = point.x + side * rx;
      const y = point.y;
      ctx.beginPath();
      ctx.roundRect(x - rx, y - ry, rx * 2, ry * 2, 6);
      ctx.fillStyle = colors.label;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = selected ? colors.accent : border ?? colors.labelBorder;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = selected ? colors.accent : colors.ink;
      lines.forEach((line, index) => ctx.fillText(line, x, y + (index - (lines.length - 1) / 2) * 13));
      return { x, y, rx, ry };
    }
    hitAreas = [];
    hitEdges = [];
    const areaLabels = [];
    for (const box of [...regions].sort((a, b) => project(b).depth - project(a).depth)) {
      if (appearance.region === 'sphere') volume(box);
      else {
        const corners = Array.from({ length: 8 }, (_, i) => project({
          x: box.x + (i & 1 ? 1 : -1) * box.w / 2,
          y: box.y + (i & 2 ? 1 : -1) * box.h / 2,
          z: box.z + (i & 4 ? 1 : -1) * box.d / 2,
        }));
        ctx.beginPath();
        for (const i of [0, 1, 3, 2]) ctx.lineTo(corners[i].x, corners[i].y);
        ctx.closePath();
        ctx.fillStyle = box.color + '39';
        ctx.fill();
        ctx.strokeStyle = box.color + '98';
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          for (const bit of [1, 2, 4]) if (!(i & bit)) segment(corners[i], corners[i | bit]);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const top = appearance.region === 'sphere' ? box.radius : box.h / 2;
      const anchor = project({ ...box, y: box.y + top + .23 });
      areaLabels.push({ box, anchor });
    }
    for (const link of links) {
      if (guide && !guide.visible.has(link)) continue;
      const { from, to, reciprocal, imported, phase } = link;
      const active = guide?.active.has(link);
      const elapsed = active ? guide.elapsed - guide.active.get(link) : 0;
      const linear = active && !motion.matches ? clamp(elapsed / edgeDrawDuration, 0, 1) : 1;
      const progress = 1 - (1 - linear) ** 2;
      if (progress === 0) continue;
      const boxes = Boolean(from.w && to.w);
      const direction = Math.sign(to.x - from.x) || 1;
      const extent = region => appearance.region === 'sphere' ? region.radius : region.w / 2;
      const a = project(from.w ? { ...from, x: from.x + direction * extent(from) } : from);
      const b = project(to.w ? { ...to, x: to.x - direction * extent(to) } : to);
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
      if (selectEdge && link.evidence?.length) {
        const path = new Path2D();
        path.moveTo(start.x, start.y);
        path.quadraticCurveTo(currentControl.x, currentControl.y, tip.x, tip.y);
        hitEdges.push({ path, from: from.node, to: to.node, refs: link.evidence, phase });
      }
      ctx.strokeStyle = active ? colors.accent : appearance.edgeColor ??
        (phase === 'request' ? colors.request : phase === 'response' ? colors.response : colors.edge);
      ctx.lineWidth = active ? 3 : phase ? 1.9 : 1.2;
      ctx.lineCap = 'round';
      if (imported || appearance.edgeColor && phase === 'response') ctx.setLineDash([4, 4]);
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
        ctx.lineDashOffset = -((elapsed - edgeDrawDuration) * .095 % 17);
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
      ctx.lineCap = 'butt';
    }
    for (const { box, anchor } of areaLabels) {
      const label = drawLabel(anchor, box.label, '600 13px ' + font, Math.max(22, box.span * scale - 14),
        { selected: box.node === focused, border: box.color + 'a0' });
      hitAreas.push({ ...label, node: box.node });
    }
    const points = items.map(item => ({ ...item, ...project(item), world: item })).sort((a, b) => b.depth - a.depth);
    for (const point of points) {
      const title = point.label;
      const radius = Math.max(3, Math.min(15, scale * .15)) * point.perspective;
      const selected = point.node === focused;
      const offset = radius + (selected ? 10 : 6);
      const cell = point.size * scale * point.perspective;
      const right = width - point.x - offset - 18;
      const side = cell >= 105 && right >= 105 ? 1 : 0;
      const labelPoint = { x: point.x + side * offset, y: point.y + (side ? 0 : offset + 10) };
      const available = side ? Math.min(cell - offset - 14, right, 200) : cell - 18;
      component(point, point.world, radius);
      if (selected) {
        ctx.strokeStyle = colors.accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(point.x, point.y, radius + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 1;
      }
      const label = drawLabel(labelPoint, title, '12px ' + font, Math.max(18, available),
        { wrap: rowHeight * scale * point.perspective >= 38, side, selected, border: (appearance.nodeColor ?? point.color) + '82' });
      hitAreas.push({ ...label, node: point.node },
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
    if (hit) { select(hit.node); return; }
    if (!hitEdges.length) return;
    const density = Math.min(devicePixelRatio || 1, 2);
    ctx.save();
    ctx.lineWidth = 12;
    const edge = hitEdges.findLast(({ path }) => ctx.isPointInStroke(path, event.offsetX * density, event.offsetY * density));
    ctx.restore();
    if (edge) selectEdge(edge);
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
    const duration = opening ? 470 : Math.min(820, 420 + 130 * Math.max(0, nodes.length - 1));
    guide = { visible: new Set(links.filter(link => visible.some(edge => matches(link, edge)))), active: new Map(), started, elapsed: 0 };
    for (const [index, edge] of active.entries()) {
      const link = links.find(item => matches(item, edge));
      if (!link || guide.active.has(link)) continue;
      const wasRevealed = revealed.some(previous => matches(link, previous));
      guide.active.set(link, wasRevealed ? -edgeDrawDuration : Math.min(index, 4) * edgeStagger);
    }
    if (guide.active.size && !motion.matches) {
      function animateEdges() {
        if (animation === undefined) draw();
        if (!motion.matches) edgeFrame = requestAnimationFrame(animateEdges);
      }
      edgeFrame = requestAnimationFrame(animateEdges);
    }
    focused = nodes.at(-1);
    const { width, height } = canvas.getBoundingClientRect();
    const destinationZoom = overviewZoom * (width < 700 ? 1.08 : 1.17);
    const project = projection(baseScale(width, height) * destinationZoom);
    const bounds = regions.flatMap(region => [-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].map(z => project({
      x: region.x + x * region.span / 2, y: region.y + y * region.h / 2, z: region.z + z * region.d / 2,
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
    if (matchesShortcut(event, 'reset')) reset();
    else if (matchesShortcut(event, 'center')) recenter();
    else if (matchesShortcut(event, 'zoomIn')) zoomBy(1);
    else if (matchesShortcut(event, 'zoomOut')) zoomBy(-1);
    else {
      const dx = Number(matchesShortcut(event, 'rotateRight')) - Number(matchesShortcut(event, 'rotateLeft'));
      const dy = Number(matchesShortcut(event, 'rotateDown')) - Number(matchesShortcut(event, 'rotateUp'));
      if (!dx && !dy) return;
      interrupt();
      yaw += dx * .15;
      pitch += dy * .15;
      draw();
    }
    event.preventDefault();
  });
  function center(node) {
    const point = positions.get(node);
    const { width, height } = canvas.getBoundingClientRect();
    if (!point || !width || !height) return;
    interrupt();
    const initial = { zoom, panX, panY };
    const destinationZoom = Math.max(zoom, 1.18);
    const target = projection(baseScale(width, height) * destinationZoom)(point);
    const start = performance.now();
    function advance(now) {
      const progress = motion.matches ? 1 : clamp((now - start) / 280, 0, 1);
      const ease = 1 - (1 - progress) ** 3;
      zoom = initial.zoom + (destinationZoom - initial.zoom) * ease;
      panX = initial.panX + (-target.x - initial.panX) * ease;
      panY = initial.panY + (-target.y - initial.panY) * ease;
      draw();
      animation = progress < 1 ? requestAnimationFrame(advance) : undefined;
    }
    advance(start);
  }
  return { reset, recenter, set, zoomBy, travel, stopGuide, center, focus(node) { focused = node; draw(); },
    setAppearance(value) { appearance = value; draw(); } };
}

