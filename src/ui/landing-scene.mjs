import { t } from '../i18n.mjs';
const spheres = [
  { center: [0, 0, 0], hue: 169, label: 'ClearCode' },
  { center: [6, 1.5, 3.8], hue: 244, label: t('Architettura') },
  { center: [12, -1.35, 7.6], hue: 298, label: t('Operazioni') },
  { center: [18, 1.25, 11.4], hue: 20, label: t('Il tuo progetto') },
];
const radius = 1.6;
const near = .15;
const mix = (a, b, t) => a + (b - a) * t;
const between = (a, b, t) => a.map((value, i) => mix(value, b[i], t));
const distanceBetween = (a, b) => Math.hypot(...a.map((value, i) => value - b[i]));
const smooth = t => t * t * (3 - 2 * t);
const unit = value => Math.max(0, Math.min(1, value));
const curves = spheres.slice(0, -1).map(({ center: [x, y, z] }, i) => {
  const end = spheres[i + 1].center;
  const start = [x, y, z];
  const a = [x + 1, y + (i % 2 ? -1.1 : 1.5), z + 2.8];
  const b = [end[0] - 1.8, end[1] + (i % 2 ? -.6 : 1.1), end[2] + .1];
  return t => between(between(between(start, a, t), between(a, b, t), t),
    between(between(a, b, t), between(b, end, t), t), t);
});
const links = curves.map((curve, i) => {
  const samples = Array.from({ length: 101 }, (_, j) => curve(j / 100));
  const start = samples.findIndex(point => distanceBetween(point, spheres[i].center) > radius + .14) / 100;
  const end = samples.findLastIndex(point => distanceBetween(point, spheres[i + 1].center) > radius + .3) / 100;
  return { curve, start, end, samples: samples.slice(Math.ceil(start * 100), Math.floor(end * 100) + 1) };
});

const grid = [];
for (let meridian = 0; meridian < 12; meridian++) {
  const angle = meridian * Math.PI / 6;
  grid.push(Array.from({ length: 49 }, (_, i) => {
    const latitude = i * Math.PI / 48;
    return [Math.sin(latitude) * Math.cos(angle), Math.cos(latitude), Math.sin(latitude) * Math.sin(angle)];
  }));
}
for (let parallel = 1; parallel < 8; parallel++) {
  const latitude = parallel * Math.PI / 8;
  grid.push(Array.from({ length: 73 }, (_, i) => {
    const angle = i * Math.PI / 36;
    return [Math.sin(latitude) * Math.cos(angle), Math.cos(latitude), Math.sin(latitude) * Math.sin(angle)];
  }));
}

const dust = Array.from({ length: 180 }, (_, i) => [
  ((i * 43.73) % 70) - 25, ((i * 17.19) % 39) - 19.5, ((i * 23.41) % 56) - 18,
]);

export function createLandingScene(canvas) {
  const ctx = canvas.getContext('2d');
  let width, height, focal;
  if (!ctx) return { resize() {}, draw() {} };

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const density = Math.min(devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    ctx.setTransform(density, 0, 0, density, 0, 0);
    focal = height * .78;
  }

  function station(index) {
    const [x, y, z] = spheres[index].center;
    const size = Math.min(width * .48, height * .43, 440);
    return [x, y, z - radius * Math.hypot(1, focal / size)];
  }

  function overview(lens) {
    const yaw = -Math.atan2(11.4, 18);
    const distance = Math.max(12, lens * 29 / width);
    return { position: [9 - Math.sin(yaw) * distance, 0, 5.7 - Math.cos(yaw) * distance], yaw };
  }

  function flight(from, to, t) {
    const backward = to < from;
    const curve = curves[Math.min(from, to)];
    const u = unit((t - .23) / .55);
    let position = curve(backward ? 1 - u : u);
    if (t < .23) position = between(station(from), position, t / .23);
    if (t > .78) position = between(position, station(to), (t - .78) / .22);
    const target = curve(backward ? Math.max(0, 1 - u - .2) : Math.min(1, u + .2));
    const turn = smooth(unit((t - .06) / .22)) * smooth(unit((.88 - t) / .19));
    const yaw = Math.atan2(target[0] - position[0], Math.max(.16, target[2] - position[2]));
    const pitch = Math.atan2(target[1] - position[1], Math.hypot(target[0] - position[0], target[2] - position[2]));
    return { position, yaw: yaw * turn, pitch: pitch * turn * .65 };
  }

  function strokeLine(points) {
    ctx.beginPath();
    let attached = false;
    for (const point of points) {
      if (!point) { attached = false; continue; }
      if (attached) ctx.lineTo(point[0], point[1]);
      else ctx.moveTo(point[0], point[1]);
      attached = true;
    }
    ctx.stroke();
  }

  function draw({ from, to = from, travel = 0, drop = 1, pullback = 0 }) {
    if (!width || !height) return;
    const moving = from !== to;
    const wideShotLens = focal * 1.45;
    const lens = mix(focal, wideShotLens, pullback);
    let position = station(from);
    let yaw = 0, pitch = 0, centerY = .49;
    if (moving) ({ position, yaw, pitch } = flight(from, to, travel));
    if (pullback) {
      const end = overview(wideShotLens);
      position = between(position, end.position, pullback);
      yaw = end.yaw * pullback;
      centerY = mix(centerY, .35, pullback);
    }
    const heading = Math.cos(yaw), side = Math.sin(yaw);
    const tilt = Math.cos(pitch), up = Math.sin(pitch);
    function project([x, y, z]) {
      x -= position[0]; y -= position[1]; z -= position[2];
      const forward = z * heading + x * side;
      const depth = forward * tilt + y * up;
      if (depth <= near) return;
      const zoom = lens / depth;
      return [width / 2 + (x * heading - z * side) * zoom,
        height * centerY - (y * tilt - forward * up) * zoom, depth];
    }

    ctx.clearRect(0, 0, width, height);
    const ambient = pullback ? 47 * pullback : 0;
    ctx.fillStyle = `rgb(${155 + ambient} 192 219 / ${moving ? .43 : .23})`;
    for (const point of dust) {
      const hit = project(point);
      if (!hit || hit[2] < .45) continue;
      const size = Math.min(1.7, 7 / hit[2]);
      ctx.fillRect(hit[0], hit[1], size, size);
    }

    const linkIndex = Math.min(from, to);
    for (const [i, { curve, start, end, samples }] of links.entries()) {
      const active = moving && i === linkIndex;
      const alpha = active ? smooth(unit((travel - .09) / .15)) : pullback;
      if (!alpha) continue;
      const tone = active ? 'oklch(.89 .11 208' : 'oklch(.79 .08 232';
      const points = samples.map(project);
      ctx.strokeStyle = `${tone} / ${alpha * .69})`;
      ctx.lineWidth = active ? 2 : 1.35;
      ctx.setLineDash(active ? [] : [3, 5]);
      strokeLine(points);
      ctx.setLineDash([]);
      const u = unit((travel - .23) / .55);
      const tip = active ? (to > from ? mix(start, end, u) : mix(end, start, u)) : end;
      const direction = active && to < from ? -1 : 1;
      const head = project(curve(tip));
      const tail = project(curve(tip - .025 * direction));
      if (!head || !tail) continue;
      const angle = Math.atan2(head[1] - tail[1], head[0] - tail[0]);
      const size = active ? 11 : 7;
      ctx.fillStyle = `${tone} / ${alpha})`;
      ctx.beginPath();
      ctx.moveTo(...head.slice(0, 2));
      for (const wing of [angle - .48, angle + .48]) {
        ctx.lineTo(head[0] - Math.cos(wing) * size, head[1] - Math.sin(wing) * size);
      }
      ctx.fill();
    }

    const visible = spheres.map(({ center, ...sphere }, i) => {
      const location = [...center];
      if (i === 0) location[1] += (1 - drop) * 9;
      return { ...sphere, i, location, depth: project(location)?.[2] ?? 0 };
    }).sort((a, b) => b.depth - a.depth);

    for (const { i, location, hue } of visible) {
      const active = i === from || (moving && i === to);
      if (!active && !pullback) continue;
      const opacity = active ? 1 : smooth(unit((pullback - .12) / .6));
      const [x, y, z] = location;
      const eye = position.map((value, axis) => value - location[axis]);
      const distance = Math.hypot(...eye);
      const inside = distance < radius;
      const screen = project(location);
      const interior = smooth(unit((radius * 1.65 - distance) / (radius * .65)));
      ctx.globalAlpha = opacity * (1 - interior);
      if (screen && screen[2] > radius + near) {
        const [cx, cy, depth] = screen;
        // A sphere viewed off-axis projects to an ellipse around a shifted center.
        const denominator = depth ** 2 - radius ** 2;
        const dx = cx - width / 2, dy = cy - height * centerY;
        const ellipseX = cx + dx * radius ** 2 / denominator;
        const ellipseY = cy + dy * radius ** 2 / denominator;
        const minor = lens * radius / Math.sqrt(denominator);
        const major = lens * radius * Math.sqrt(distance ** 2 - radius ** 2) / denominator;
        const material = ctx.createRadialGradient(ellipseX - minor * .34, ellipseY - minor * .43, 0, ellipseX, ellipseY, major);
        material.addColorStop(0, `oklch(.52 .14 ${hue} / .88)`);
        material.addColorStop(.47, `oklch(.31 .095 ${hue} / .95)`);
        material.addColorStop(.91, `oklch(.15 .05 ${hue} / .99)`);
        material.addColorStop(1, `oklch(.50 .11 ${hue} / .94)`);
        ctx.fillStyle = material;
        ctx.beginPath();
        ctx.ellipse(ellipseX, ellipseY, major, minor, Math.atan2(dy, dx), 0, Math.PI * 2);
        ctx.fill();
      }
      if (interior) {
        ctx.globalAlpha = opacity * interior;
        const tint = ctx.createRadialGradient(width / 2, height * .49, 0, width / 2, height * .49, Math.hypot(width, height) * .55);
        tint.addColorStop(0, `oklch(.45 .12 ${hue} / .08)`);
        tint.addColorStop(1, `oklch(.58 .14 ${hue} / .39)`);
        ctx.fillStyle = tint;
        ctx.fillRect(0, 0, width, height);
      }
      ctx.globalAlpha = opacity;
      ctx.strokeStyle = `oklch(.79 .10 ${hue} / ${inside ? .22 : .32})`;
      ctx.lineWidth = .8;
      for (const line of grid) {
        strokeLine(line.map(([nx, ny, nz]) => {
          if (!inside && nx * eye[0] + ny * eye[1] + nz * eye[2] < radius) return;
          return project([x + nx * radius, y + ny * radius, z + nz * radius]);
        }));
      }
    }

    if (pullback > .45) {
      const size = Math.min(15, width / 29);
      ctx.globalAlpha = smooth(unit((pullback - .45) / .55));
      ctx.font = `600 ${size}px ${getComputedStyle(canvas).fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#e5f1ff';
      for (const { center, label } of spheres) {
        const point = project([center[0], center[1] - radius - .32, center[2]]);
        if (point) ctx.fillText(label, point[0], point[1]);
      }
    }
    ctx.globalAlpha = 1;
  }
  return { resize, draw };
}
