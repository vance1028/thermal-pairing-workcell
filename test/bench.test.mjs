import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createConnection } from 'node:net';
import test from 'node:test';
import { decoder, encode, startBench } from '../tools/bench.mjs';

const settings = JSON.parse(await readFile(new URL('../fixtures/bench.json', import.meta.url)));
function connect(port, wire = 'line') {
  const socket = createConnection({ port, host: '127.0.0.1' });
  const received = [];
  socket.on('data', decoder(wire, (message) => received.push(message)));
  async function next() {
    const expiry = Date.now() + 1500;
    while (!received.length && Date.now() < expiry) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    assert.ok(received.length, '终端没有发送预期报文');
    return received.shift();
  }
  return {
    socket, next,
    send(message) {
      const data = encode(message, wire);
      socket.write(data.subarray(0, 1));
      socket.write(data.subarray(1));
    },
  };
}

test('现场台架支持 TCP 分帧、断线后读回命令和独立重启', async () => {
  const bench = await startBench(settings);
  const profile = settings.devices.find((device) => device.commands.length > 0);
  const location = bench.address.equipment[profile.id];
  const ctl = connect(bench.address.controller);
  let station = connect(location.port, location.wire);
  try {
    await once(station.socket, 'connect');
    station.send({ requestId: 'h1', op: 'hello' });
    const handshake = await station.next();
    assert.equal(handshake.boot, profile.boot);
    assert.deepEqual(handshake.features, profile.commands);
    ctl.send({ op: 'drop-next-reply', device: profile.id });
    assert.equal((await ctl.next()).state, 'ack');
    const closed = once(station.socket, 'close');
    station.send({ requestId: 'a1', op: profile.commands[0], token: 'lost-ack' });
    await closed;
    station = connect(location.port, location.wire);
    station.send({ requestId: 'read1', op: 'read', boot: profile.boot, after: 0 });
    assert.equal((await station.next()).recent[0].token, 'lost-ack');
    const rebooted = once(station.socket, 'close');
    ctl.send({ op: 'power-cycle', device: profile.id });
    assert.equal((await ctl.next()).boot, profile.boot + 1);
    await rebooted;
    station = connect(location.port, location.wire);
    station.send({ requestId: 'read2', op: 'read', boot: profile.boot, after: 0 });
    const after = await station.next();
    assert.equal(after.gap, true);
    ctl.send({ op: 'inject', device: profile.id, kind: 'external-reading', body: { value: 2 } });
    assert.equal((await ctl.next()).state, 'injected');
    const unsolicited = await station.next();
    assert.equal(unsolicited.boot, profile.boot + 1);
    assert.deepEqual(unsolicited.body, { value: 2 });
    assert.deepEqual(after.recent, []);
  } finally {
    station.socket.destroy();
    ctl.socket.destroy();
    await bench.close();
  }
});

test('所有现场事件有设备协议，分帧会完整保留原始来件', () => {
  const modes = new Map(settings.devices.map((device) => [device.id, device.wire]));
  assert.ok(modes.size >= 3);
  let previous = -1;
  for (const record of settings.events) {
    assert.ok(modes.has(record.device));
    assert.ok(record.at >= previous);
    previous = record.at;
    const message = encode(record, modes.get(record.device));
    const seen = [];
    const read = decoder(modes.get(record.device), (event) => seen.push(event));
    for (let start = 0; start < message.length; start += 7) {
      read(message.subarray(start, start + 7));
    }
    assert.deepEqual(seen, [record]);
  }
});
