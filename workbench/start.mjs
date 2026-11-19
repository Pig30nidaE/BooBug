import { existsSync } from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const bundle = fileURLToPath(
  new URL('../release/BooBug-darwin-arm64/BooBug.app/', import.meta.url),
);
if (
  !existsSync(
    bundle + 'Contents/Resources/app/extensions/boobug-studio/package.json',
  )
)
  execFileSync(
    process.execPath,
    [fileURLToPath(new URL('./package.mjs', import.meta.url))],
    { stdio: 'inherit' },
  );
const child = spawn(bundle + 'Contents/MacOS/VSCodium', process.argv.slice(2), {
  stdio: 'inherit',
});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
