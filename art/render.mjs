// Send the artwork directly to Pixelbolt's local stdio MCP server.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { copyFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crypt } from './crypt.mjs';

import {applyEdition, cast, interior} from './nightshift/edition.mjs';
applyEdition(crypt);
const root = fileURLToPath(new URL('../', import.meta.url));
const temp = await mkdtemp(
  path.join(process.env.KIROCREW_SCRATCH || tmpdir(), 'boobug-art-'),
);
const server = spawn(
  process.execPath,
  [
    path.join(root, 'node_modules/pixelbolt/bin/pixelbolt.js'),
    'mcp',
    '--out',
    temp,
  ],
  { cwd: root, stdio: ['pipe', 'pipe', 'inherit'] },
);
const replies = createInterface({ input: server.stdout })[
  Symbol.asyncIterator
]();
let sequence = 0;

function send(message) {
  server.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
}
async function request(method, params) {
  const id = ++sequence;
  send({ id, method, params });
  for (;;) {
    const { value, done } = await replies.next();
    if (done) throw Error('Pixelbolt MCP closed the connection.');
    const message = JSON.parse(value);
    if (message.id !== id) continue;
    if (message.error) throw Error(message.error.message);
    return message.result;
  }
}
async function call(name, args) {
  const result = await request('tools/call', { name, arguments: args });
  const output = result.content.find((part) => part.type === 'text');
  if (result.isError || !output) throw Error(output?.text || name + ' failed');
  const data = JSON.parse(output.text);
  if (!data.ok) throw Error(output.text);
  return data;
}

try {
  await request('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'BooBug art', version: '1' },
  });
  send({ method: 'notifications/initialized' });
  for(const project of [cast,interior]) {
    await writeFile(path.join(root,'art/nightshift',project.name+'.pixel.json'),JSON.stringify(project,null,2)+'\n');
  }
  const room = await call('pixel_validate',{project:interior});
  const roomBundle = await call('pixel_render',{revision:room.revision});
  await copyFile(path.join(roomBundle.directory,roomBundle.sheet),path.join(root,'media',roomBundle.sheet));
  const { revision } = await call('pixel_validate', { project: crypt });
  const render = await call('pixel_render', { revision });
  for (const file of [render.sheet, render.atlas]) {
    await copyFile(
      path.join(render.directory, file),
      path.join(root, 'media', file),
    );
  }
  console.log(
    'Pixelbolt MCP exported %d frames, revision %s.',
    render.frames,
    revision,
  );
} finally {
  server.stdin.end();
  await rm(temp, { recursive: true, force: true });
}
