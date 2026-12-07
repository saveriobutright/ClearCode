import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'win32' || process.arch !== 'x64') {
  throw new Error('This preview build requires Windows x64.');
}

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'dist');
const cache = join(output, 'cache');
const runtimeVersion = '45.6.1';
const runtimeName = `electron-v${runtimeVersion}-win32-x64.zip`;
const runtime = join(cache, runtimeName);
const checksum = 'e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d';
const packageName = process.argv.includes('--side-by-side') ? 'ClearCode-win32-x64-preview' : 'ClearCode-win32-x64';
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));

async function hash(path) {
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(path)) digest.update(chunk);
  return digest.digest('hex');
}

async function prepareRuntime() {
  try {
    if (await hash(runtime) === checksum) return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  console.log(`Downloading Electron ${runtimeVersion} for Windows x64`);
  const response = await fetch(`https://github.com/electron/electron/releases/download/v${runtimeVersion}/${runtimeName}`);
  if (!response.ok) throw new Error(`Runtime download failed with HTTP ${response.status}`);

  const temporary = join(await mkdtemp(join(cache, 'download-')), runtimeName);
  try {
    await pipeline(response.body, createWriteStream(temporary));
    if (await hash(temporary) !== checksum) throw new Error('The Electron download failed checksum verification.');
    await rename(temporary, runtime);
  } finally {
    await rm(join(temporary, '..'), { recursive: true, force: true });
  }
}

await mkdir(cache, { recursive: true });
await prepareRuntime();

const staging = await mkdtemp(join(output, 'build-'));
const bundle = join(staging, packageName);
const archive = join(staging, `${packageName}.zip`);
const appDirectory = join(bundle, 'resources', 'app');
try {
  await mkdir(bundle);
  execFileSync('tar.exe', ['-xf', runtime, '-C', bundle], { stdio: 'inherit' });
  await rename(join(bundle, 'electron.exe'), join(bundle, 'ClearCode.exe'));
  await rename(join(bundle, 'electron_wer.dll'), join(bundle, 'ClearCode_wer.dll')).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  await mkdir(appDirectory, { recursive: true });
  const files = [
    'LICENSE', 'app-assets.mjs', 'desktop/main.mjs', 'src', 'assets/vendor',
    'node_modules/svelte/compiler/index.js', 'node_modules/svelte/LICENSE.md',
    'node_modules/typescript/lib/typescript.js', 'node_modules/typescript/LICENSE.txt',
    'node_modules/typescript/ThirdPartyNoticeText.txt',
  ];
  await Promise.all(files.map(file => cp(join(root, file), join(appDirectory, file), { recursive: true })));
  const compiler = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  execFileSync(compiler, [
    '/nologo', '/target:winexe', '/platform:x64', '/optimize+',
    '/out:' + join(appDirectory, 'desktop', 'windows-backdrop.exe'),
    join(root, 'desktop', 'windows-backdrop.cs'),
  ], { stdio: 'inherit' });
  await writeFile(join(appDirectory, 'package.json'), JSON.stringify({
    name: 'clearcode-desktop', productName: 'ClearCode', version, private: true, type: 'module', main: 'desktop/main.mjs',
  }, null, 2));
  await writeFile(join(bundle, 'README.txt'), 'ClearCode Desktop Preview\r\n\r\nExtract the whole ZIP and start ClearCode.exe.\r\nThe preview keeps settings and recent projects in a separate ClearCode profile.\r\n');
  execFileSync('tar.exe', ['-a', '-cf', archive, '-C', staging, packageName], { stdio: 'inherit' });

  const destination = join(output, packageName);
  const previous = join(staging, 'previous');
  let replacing = false;
  try {
    await rename(destination, previous);
    replacing = true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('Close the running ClearCode preview before replacing the build.', { cause: error });
  }
  try {
    await rename(bundle, destination);
  } catch (error) {
    if (replacing) await rename(previous, destination);
    throw error;
  }
  await rename(archive, join(output, `${packageName}.zip`));
  console.log(`Desktop build ready: ${join(destination, 'ClearCode.exe')}`);
} finally {
  await rm(staging, { recursive: true, force: true });
}
