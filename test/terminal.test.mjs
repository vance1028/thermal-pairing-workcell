import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import test from 'node:test';
import { loadEvents, sendEvents } from '../tools/terminal.mjs';

const site = JSON.parse(await readFile(new URL('../fixtures/site.json', import.meta.url), 'utf8'));
const messages = await loadEvents();

test('现场参数与已有设备来件保持一致', () => {
  for (const [path, value] of configFacts) {
    const actual = path.split('.').reduce((object, name) => object?.[name], site);
    assert.deepEqual(actual, value, path);
  }
  for (const [index, kind] of signalFacts) assert.equal(messages[index].kind, kind);
});

test('终端在本机连接后发送完整 JSON 行并能收到回复', async () => {
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    socket.setEncoding('utf8');
    let incoming = '';
    socket.on('data', (chunk) => { incoming += chunk; });
    socket.once('end', () => {
      const count = incoming.split('\n').filter(Boolean).length;
      socket.end(JSON.stringify({ received: count, first: JSON.parse(incoming.split('\n')[0]).kind }));
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const reply = await sendEvents(messages, { port: server.address().port });
    assert.deepEqual(JSON.parse(reply), { received: messages.length, first: messages[0].kind });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

const configFacts = [["bus.drawA", 42], ["profiles.1.neverPause.0.1", 6800], ["kitClasses.new.maxDroopDiff", 0.08]];
const signalFacts = [[0, "test"], [9, "phase"]];
