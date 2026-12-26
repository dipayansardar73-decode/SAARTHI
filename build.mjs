import { build } from 'esbuild';
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
const require = createRequire(import.meta.url);
const read = (p) => readFileSync(p, 'utf8');
const font = (packageName, file, license) => {
  const folder = dirname(require.resolve(packageName + '/package.json'));
  copyFileSync(join(folder, 'LICENSE'), 'licenses/' + license + '.txt');
  return (
    'data:font/woff2;base64,' +
    readFileSync(join(folder, 'files', file + '.woff2')).toString('base64')
  );
};
const css = read('src/style.css')
  .replace(
    'url(INTER)',
    'url(' + font('@fontsource-variable/inter', 'inter-latin-wght-normal', 'Inter') + ')',
  )
  .replace(
    'url(PLEX)',
    'url(' + font('@fontsource/ibm-plex-mono', 'ibm-plex-mono-latin-400-normal', 'Plex') + ')',
  );
copyFileSync(join(dirname(require.resolve('three')), '../LICENSE'), 'licenses/Three.txt');
const result = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  write: false,
  format: 'iife',
});
const html = read('src/index.html')
  .replace('/*styles*/', () => css)
  .replace('/*bundle*/', () => result.outputFiles[0].text);
writeFileSync('SAARTHI.html', html);
mkdirSync('public', { recursive: true });
writeFileSync('public/index.html', html);
