import { createServer } from 'node:net';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const maxFrame = 16384;

export function encode(message, mode) {
  const data = Buffer.from(JSON.stringify(message), 'utf8');
  if (data.length > maxFrame) throw new RangeError('报文过长');
  if (mode === 'line') return Buffer.concat([data, Buffer.from('\n')]);
  const header = Buffer.alloc(2);
  header.writeUInt16BE(data.length);
  return Buffer.concat([header, data]);
}

export function decoder(mode, notify) {
  let pending = Buffer.alloc(0);
  return (chunk) => {
    pending = Buffer.concat([pending, chunk]);
    for (;;) {
      if (mode === 'line') {
        const end = pending.indexOf(10);
        if (end < 0) {
          if (pending.length > maxFrame) throw new RangeError('报文过长');
          return;
        }
        if (end > maxFrame) throw new RangeError('报文过长');
        const body = pending.subarray(0, end);
        pending = pending.subarray(end + 1);
        if (body.length) notify(JSON.parse(body.toString('utf8')));
        continue;
      }
      if (pending.length < 2) return;
      const size = pending.readUInt16BE(0);
      if (size < 1 || size > maxFrame) throw new RangeError('报文长度错误');
      if (pending.length < size + 2) return;
      const body = pending.subarray(2, size + 2);
      pending = pending.subarray(size + 2);
      notify(JSON.parse(body.toString('utf8')));
    }
  };
}

async function endpoint(mode, handler) {
  const clients = new Set();
  const server = createServer((socket) => {
    clients.add(socket);
    socket.on('close', () => clients.delete(socket));
    socket.on('error', () => {});
    const send = (message) => socket.write(encode(message, mode));
    const read = decoder(mode, (message) => handler(message, send, socket));
    socket.on('data', (chunk) => {
      try {
        read(chunk);
      } catch {
        socket.destroy();
      }
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    port: server.address().port,
    emit(message) {
      for (const socket of clients) socket.write(encode(message, mode));
    },
    disconnect() {
      for (const socket of clients) socket.destroy();
    },
    async close() {
      this.disconnect();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

export async function startBench(settings) {
  const equipment = new Map();
  const commands = [];
  let cursor = 0;
  let at = 0;

  for (const profile of settings.devices) {
    const state = {
      profile, boot: profile.boot, events: [], tokens: new Map(),
      hiddenReply: false, seq: 0, enabled: true, endpoint: null,
    };
    state.endpoint = await endpoint(profile.wire, (request, send, socket) => {
      const response = { requestId: request.requestId, device: profile.id, boot: state.boot };
      if (!state.enabled) {
        socket.destroy();
        return;
      }
      if (request.op === 'hello') {
        send({ ...response, state: 'connected', features: profile.commands, backlog: profile.history });
        return;
      }
      if (request.op === 'read') {
        const from = Number(request.after ?? 0);
        const previousBoot = request.boot ?? state.boot;
        const oldest = state.events[0]?.seq ?? state.seq + 1;
        send({
          ...response,
          gap: previousBoot !== state.boot || from + 1 < oldest,
          events: previousBoot === state.boot ? state.events.filter((item) => item.seq > from) : [],
          recent: [...state.tokens.values()],
        });
        return;
      }
      if (!profile.commands.includes(request.op) || typeof request.token !== 'string' || !request.token) {
        send({ ...response, state: 'unsupported' });
        return;
      }
      let receipt = state.tokens.get(request.token);
      if (receipt) {
        send({ ...response, receipt });
        return;
      }
      receipt = { token: request.token, op: request.op, at, state: 'accepted' };
      state.tokens.set(request.token, receipt);
      if (state.tokens.size > profile.commandHistory) {
        state.tokens.delete(state.tokens.keys().next().value);
      }
      commands.push({ device: profile.id, boot: state.boot, at, request });
      if (state.hiddenReply) {
        state.hiddenReply = false;
        socket.destroy();
      } else {
        send({ ...response, receipt });
      }
    });
    equipment.set(profile.id, state);
  }

  function event(record) {
    const device = equipment.get(record.device);
    const message = {
      device: record.device, boot: device.boot, seq: ++device.seq,
      timeMs: record.at, kind: record.kind, body: record.body,
    };
    device.events.push(message);
    if (device.events.length > device.profile.history) device.events.shift();
    if (device.enabled) device.endpoint.emit(message);
  }

  const control = await endpoint('line', (command, send) => {
    if (command.op === 'advance') {
      if (!Number.isInteger(command.to) || command.to < at) {
        send({ state: 'rejected', at });
        return;
      }
      while (cursor < settings.events.length && settings.events[cursor].at <= command.to) {
        event(settings.events[cursor++]);
      }
      at = command.to;
      send({ state: 'advanced', at });
      return;
    }
    if (command.op === 'capture') {
      send({ at, commands });
      return;
    }
    const device = equipment.get(command.device);
    if (!device) {
      send({ state: 'unknown-device' });
      return;
    }
    if (command.op === 'inject') {
      if (typeof command.kind !== 'string' || !command.body || typeof command.body !== 'object') {
        send({ state: 'rejected' });
        return;
      }
      event({ device: command.device, at, kind: command.kind, body: command.body });
      send({ state: 'injected', device: command.device, seq: device.seq, at });
      return;
    }
    if (!['drop-next-reply', 'isolate', 'reconnect', 'power-cycle'].includes(command.op)) {
      send({ state: 'unsupported' });
      return;
    }
    if (command.op === 'drop-next-reply') device.hiddenReply = true;
    if (command.op === 'isolate') {
      device.enabled = false;
      device.endpoint.disconnect();
    }
    if (command.op === 'reconnect') device.enabled = true;
    if (command.op === 'power-cycle') {
      device.endpoint.disconnect();
      device.boot += 1;
      device.seq = 0;
      device.events.length = 0;
      device.tokens.clear();
      device.hiddenReply = false;
    }
    send({ state: 'ack', device: command.device, boot: device.boot });
  });

  return {
    address: {
      controller: control.port,
      equipment: Object.fromEntries([...equipment].map(([id, item]) =>
        [id, { port: item.endpoint.port, wire: item.profile.wire }])),
    },
    async close() {
      await control.close();
      await Promise.all([...equipment.values()].map((item) => item.endpoint.close()));
    },
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const input = process.argv[2] || new URL('../fixtures/bench.json', import.meta.url);
  const settings = JSON.parse(await readFile(input, 'utf8'));
  const bench = await startBench(settings);
  process.stdout.write(JSON.stringify(bench.address) + '\n');
  const close = async () => { await bench.close(); };
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
}
