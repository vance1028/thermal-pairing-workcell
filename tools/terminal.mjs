import { createConnection } from 'node:net';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const samples = new URL('../fixtures/events.ndjson', import.meta.url);

export async function loadEvents(source = samples) {
  const content = await readFile(source, 'utf8');
  return content.split(/\r?\n/u).filter(Boolean).map((line, index) => {
    const message = JSON.parse(line);
    if (!message || typeof message.kind !== 'string' ||
        !message.body || typeof message.body !== 'object' || Array.isArray(message.body)) {
      throw new TypeError('第 ' + (index + 1) + ' 行需要 kind 和对象 body');
    }
    return message;
  });
}

// 终端按给定顺序发送原始来件。返回值保留接收端的原始回应。
export async function sendEvents(events, { host = '127.0.0.1', port, timeoutMs = 3000 }) {
  const lines = events.map((event) => JSON.stringify(event) + '\n').join('');
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port });
    let response = '';
    socket.setEncoding('utf8');
    socket.setTimeout(timeoutMs, () => socket.destroy(new Error('终端连接超时')));
    socket.once('connect', () => socket.end(lines, 'utf8'));
    socket.on('data', (chunk) => { response += chunk; });
    socket.once('error', reject);
    socket.once('end', () => resolve(response));
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const events = await loadEvents(process.env.EVENT_FILE || samples);
  const port = process.env.DEVICE_PORT;
  if (port) {
    process.stdout.write(await sendEvents(events, { port: Number(port) }));
  } else {
    for (const event of events) process.stdout.write(JSON.stringify(event) + '\n');
  }
}
