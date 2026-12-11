import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import path from 'path';
const BE = '/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell';
const [,, id, outDir, ...frames] = process.argv;
const serveUrl = await bundle({ entryPoint: path.resolve('src/index.ts') });
const composition = await selectComposition({ serveUrl, id, inputProps: {}, browserExecutable: BE });
for (const f of frames) {
  await renderStill({ composition, serveUrl, output: `${outDir}/${id}-${f}.png`, frame: Number(f) * 2, scale: 0.5, browserExecutable: BE });
  console.log('ok', f);
}
