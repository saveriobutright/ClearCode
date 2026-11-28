const motion = matchMedia('(prefers-reduced-motion: reduce)');
const cellWidth = 2.3;
const rowHeight = .64;
const gap = .86;

export function createScene(canvas, select) {
  const ctx = canvas.getContext('2d');
  let items = [], links = [], regions = [], hitAreas = [], focused;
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
    clearTimeout(settleTimer);
  }
  function reset() {
    interrupt();
    yaw = .17;
    pitch = -.17;
    zoom = 1;
    panX = 0;
    panY = 0;
    draw();
  }

  function set(layout) {
    items = [];
    regions = [];
    const positions = new Map();
    function grid(nodes, columns, x, z, colorIndex) {
      const rows = Math.ceil(nodes.length / columns);
      nodes.forEach((node, i) => {
        const row = Math.floor(i / columns);
        const count = Math.min(columns, nodes.length - row * columns);
        const item = { node, colorIndex, color: palette[colorIndex], z, size: cellWidth,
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
        return { node: area, nodes, columns, w: columns * cellWidth + .18,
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
    links = [...layout.edges].flatMap(([source, targets]) =>
      [...targets].map(target => ({ from: positions.get(source), to: positions.get(target),
        reciprocal: layout.edges.get(target).has(source), imported: !layout.callEdges.get(source).has(target),
        phase: layout.responseEdges ? 'request' : undefined })));
    if (layout.responseEdges) {
      for (const [source, targets] of layout.responseEdges) {
        for (const target of targets) links.push({ from: positions.get(source), to: positions.get(target), phase: 'response' });
      }
    }
    cameraDistance = Math.max(13, Math.hypot(layoutWidth, layoutHeight) * .95);
    reset();
  }

  function draw() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const density = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * density) || canvas.height !== Math.round(height * density)) {
      canvas.width = Math.round(width * density);
      canvas.height = Math.round(height * density);
    }
    ctx.setTransform(density, 0, 0, density, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const scale = Math.min((width - 40) / (layoutWidth + .75), (height - 24) / layoutHeight, 115) * zoom;
    const cosYaw = Math.cos(yaw), sinYaw = Math.sin(yaw);
    const cosPitch = Math.cos(pitch), sinPitch = Math.sin(pitch);
    function project({ x, y, z }) {
      const turnX = x * cosYaw - z * sinYaw;
      const turnZ = x * sinYaw + z * cosYaw;
      const turnY = y * cosPitch - turnZ * sinPitch;
      const depth = y * sinPitch + turnZ * cosPitch;
      const perspective = cameraDistance / (cameraDistance + depth);
      return { x: width / 2 + panX + turnX * scale * perspective,
        y: height / 2 + panY - turnY * scale * perspective, depth, perspective };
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
      const label = text(anchor, box.node.label ?? box.node.name, box.color, 'bold 14px Segoe UI', Math.max(22, box.w * scale));
      hitAreas.push({ ...anchor, rx: label.rx, ry: 12, node: box.node });
    }
    for (const { from, to, reciprocal, imported, phase } of links) {
      const boxes = Boolean(from.w);
      const direction = Math.sign(to.x - from.x) || 1;
      const a = project(boxes ? { ...from, x: from.x + direction * from.w / 2 } : from);
      const b = project(boxes ? { ...to, x: to.x - direction * to.w / 2 } : to);
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const bend = boxes && Math.abs(to.x - from.x) - (from.w + to.w) / 2 > gap + .15;
      const offset = phase === 'response' ? -Math.min(78, scale * (bend ? 1.15 : .58)) : bend ? Math.min(85, scale * (layoutHeight * .48)) : reciprocal ? 12 : 0;
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - offset * (direction < 0 && reciprocal ? -1 : 1) };
      const terminal = Math.atan2(b.y - middle.y, b.x - middle.x);
      const clearance = boxes ? 3 : 10;
      const tip = { x: b.x - Math.cos(terminal) * clearance, y: b.y - Math.sin(terminal) * clearance };
      ctx.strokeStyle = phase === 'request' ? colors.request : phase === 'response' ? colors.response : colors.edge;
      ctx.lineWidth = phase ? 1.7 : 1;
      if (imported) ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(middle.x, middle.y, tip.x, tip.y);
      for (const wing of [-.55, .55]) segment(tip, {
        x: tip.x - Math.cos((offset ? terminal : angle) + wing) * 8,
        y: tip.y - Math.sin((offset ? terminal : angle) + wing) * 8,
      });
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
    }
    const points = items.map(item => ({ ...item, ...project(item) })).sort((a, b) => b.depth - a.depth);
    for (const point of points) {
      const title = point.node.label ?? point.node.name;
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
    }
    animation = requestAnimationFrame(step);
  }
  function zoomBy(direction, originX, originY) {
    interrupt();
    const { width, height } = canvas.getBoundingClientRect();
    const next = resist(zoom * Math.exp(direction * .15), .45, 8);
    const ratio = next / zoom;
    panX += ((originX ?? width / 2) - width / 2 - panX) * (1 - ratio);
    panY += ((originY ?? height / 2) - height / 2 - panY) * (1 - ratio);
    zoom = next;
    draw();
    settleTimer = setTimeout(settle, 115);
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
  return { reset, set, zoomBy, focus(node) { focused = node; draw(); } };
}

