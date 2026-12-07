import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';

const files = ['server.mjs', 'app-assets.mjs', ...['src', 'desktop', 'scripts', 'tests'].flatMap(directory =>
  readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && /\.m?js$/.test(entry.name))
    .map(entry => join(entry.parentPath, entry.name)),
)];
const errors = [];
for (const file of files) {
  const source = readFileSync(file, 'utf8');
  const syntax = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (syntax.status !== 0) errors.push(syntax.stderr.trim() || file + ': syntax check failed');
  if (/[\t ]+\r?$/m.test(source)) errors.push(file + ': trailing whitespace');
  for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
    if (fileName.startsWith('.') && !existsSync(resolve(dirname(file), fileName))) {
      errors.push(file + ': unresolved relative import ' + fileName);
    }
  }
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log('Checked ' + files.length + ' JavaScript files (syntax, relative imports and trailing whitespace).');
}

