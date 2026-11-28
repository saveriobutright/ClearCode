const page = { width: 595, height: 842, margin: 46 };
const styles = {
  title: [25, 31, 12, 'F2', '0.07 0.19 0.18'],
  heading: [15, 21, 16, 'F2', '0.07 0.19 0.18'],
  subheading: [12, 17, 10, 'F2', '0.09 0.24 0.24'],
  body: [10.5, 15, 5, 'F1', '0.15 0.20 0.21'],
  detail: [9, 13, 3, 'F1', '0.28 0.35 0.36'],
  request: [11, 16, 8, 'F2', '0.05 0.34 0.49'],
  response: [11, 16, 8, 'F2', '0.53 0.25 0.07'],
  code: [9, 13, 6, 'F3', '0.13 0.25 0.25'],
};

function printable(text) {
  return text.normalize('NFC').replaceAll('→', '->').replaceAll('←', '<-')
    .replaceAll('≥', '>=').replaceAll('≤', '<=').replaceAll('≠', '!=')
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replaceAll('…', '...')
    .replace(/[^\u0020-\u007e\u00a0-\u00ff\n\t]/gu, '?').replaceAll('\t', '    ');
}

function pdfString(text) {
  return '(' + [...text].map(character => {
    const code = character.charCodeAt(0);
    return code >= 127 || '\\()'.includes(character) ? '\\' + code.toString(8).padStart(3, '0') : character;
  }).join('') + ')';
}

function wrap(text, maxWidth, measure, preserveLines) {
  const lines = [];
  for (const paragraph of (preserveLines ? text.split('\n') : [text.replace(/\s+/g, ' ')])) {
    let line = '';
    const words = preserveLines ? paragraph.match(/ +|[^ ]+/g) ?? [] : paragraph.trim().split(/\s+/);
    for (const word of words) {
      const joined = line && !preserveLines ? line + ' ' + word : line + word;
      if (line && measure(joined) > maxWidth) {
        lines.push(line);
        line = '';
      }
      if (measure(word) > maxWidth) {
        for (const character of word) {
          if (line && measure(line + character) > maxWidth) { lines.push(line); line = ''; }
          line += character;
        }
      } else {
        line = line && !preserveLines ? line + ' ' + word : line + word;
      }
    }
    lines.push(line);
  }
  return lines;
}

export function buildGuidePdf(blocks, measure) {
  const content = [];
  let stream = [];
  let y = 0;
  function text(value, x, baseline, size, font, color) {
    stream.push('BT /' + font + ' ' + size + ' Tf ' + color + ' rg ' + x + ' ' + baseline + ' Td ' + pdfString(value) + ' Tj ET');
  }
  function newPage() {
    if (stream.length) content.push(stream.join('\n'));
    stream = ['0.10 0.35 0.29 RG 2 w 46 798 m 549 798 l S', '0.78 0.84 0.83 RG 0.6 w 46 44 m 549 44 l S'];
    text('CODICE IN CHIARO', 46, 808, 9, 'F2', '0.10 0.35 0.29');
    text('Pagina ' + (content.length + 1), 500, 28, 9, 'F1', '0.28 0.35 0.36');
    y = page.height - 72;
  }
  newPage();
  for (const block of blocks) {
    const [size, leading, gap, font, color] = styles[block.role] ?? styles.body;
    const maxWidth = page.width - 2 * page.margin;
    const lines = wrap(printable(block.text), maxWidth, line => measure(line, size, font), block.role === 'code');
    const heading = ['heading', 'subheading', 'title'].includes(block.role);
    if (y - gap - leading * (heading ? lines.length + 2 : Math.min(lines.length, 2)) < 61) newPage();
    y -= gap;
    for (const line of lines) {
      if (y < 61) newPage();
      text(line, page.margin, y, size, font, color);
      y -= leading;
    }
  }
  content.push(stream.join('\n'));

  const objects = ['', '<< /Type /Catalog /Pages 2 0 R >>', '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>'];
  const kids = [];
  for (const data of content) {
    const index = objects.length;
    kids.push(index + ' 0 R');
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents '
      + (index + 1) + ' 0 R >>', '<< /Length ' + data.length + ' >>\nstream\n' + data + '\nendstream');
  }
  objects[2] = '<< /Type /Pages /Count ' + kids.length + ' /Kids [' + kids.join(' ') + '] >>';
  let pdf = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f \n'];
  for (let index = 1; index < objects.length; index++) {
    offsets.push(String(pdf.length).padStart(10, '0') + ' 00000 n \n');
    pdf += index + ' 0 obj\n' + objects[index] + '\nendobj\n';
  }
  const xref = pdf.length;
  pdf += 'xref\n0 ' + objects.length + '\n' + offsets.join('')
    + 'trailer\n<< /Size ' + objects.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return new TextEncoder().encode(pdf);
}

export function downloadGuidePdf(report, filename) {
  const blocks = [];
  function add(role, text) {
    if (text?.trim()) blocks.push({ role, text });
  }
  function visit(element) {
    if (element.classList.contains('flow')) {
      add('request', [...element.children].map(child => child.textContent).join(' → '));
      return;
    }
    if (element.classList.contains('flow-steps')) {
      const role = element.classList.contains('response') ? 'response' : 'request';
      for (const [index, step] of [...element.children].entries()) {
        add(role, (index + 1) + '. ' + step.querySelector('strong')?.textContent);
        add('body', step.querySelector('p')?.textContent);
        add('detail', step.querySelector('button')?.textContent);
      }
      return;
    }
    const roles = { H1: 'title', H2: 'heading', H3: 'subheading', P: 'body', LI: 'body', PRE: 'code', BUTTON: 'detail' };
    const role = roles[element.tagName];
    if (role) { add(role, (element.tagName === 'LI' ? '- ' : '') + element.textContent); return; }
    for (const child of element.children) visit(child);
  }
  visit(report);
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  const data = buildGuidePdf(blocks, (text, size, font) => {
    context.font = (font === 'F2' ? 'bold ' : '') + size + 'px ' + (font === 'F3' ? 'Courier New' : 'Arial');
    return context.measureText(text).width * 1.025;
  });
  const url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.replace(/[^\w.-]+/g, '-').replace(/^-|-$/g, '') + '.pdf';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

