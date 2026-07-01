const WebSocket = require('ws');

const XAHAU_WSS = 'wss://xahau.network';

let ws = null;
let connectPromise = null;
const pending = new Map();
let nextId = 1;

function getWs() {
  if (ws && ws.readyState === WebSocket.OPEN) return Promise.resolve(ws);
  if (connectPromise) return connectPromise;

  connectPromise = new Promise((resolve, reject) => {
    const socket = new WebSocket(XAHAU_WSS);

    socket.on('open', () => {
      ws = socket;
      connectPromise = null;
      resolve(socket);
    });

    socket.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      const cb = pending.get(msg.id);
      if (!cb) return;
      pending.delete(msg.id);
      if (msg.result?.status === 'error' || msg.error) {
        cb.reject(new Error(msg.result?.error_message || msg.error_message || 'RPC error'));
      } else {
        cb.resolve(msg.result);
      }
    });

    socket.on('error', (err) => {
      ws = null;
      connectPromise = null;
      reject(err);
      for (const cb of pending.values()) cb.reject(err);
      pending.clear();
    });

    socket.on('close', () => {
      ws = null;
      connectPromise = null;
      // Reject in-flight requests so callers don't hang
      for (const cb of pending.values()) cb.reject(new Error('WebSocket closed'));
      pending.clear();
    });
  });

  return connectPromise;
}

async function request(command, params = {}) {
  const socket = await getWs();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, command, ...params }));
  });
}

// Fetch all namespace entries, handling pagination
async function getNamespaceEntries(account, namespaceId) {
  const entries = [];
  let marker;

  do {
    const result = await request('account_namespace', {
      account,
      namespace_id: namespaceId,
      limit: 400,
      ledger_index: 'validated',
      ...(marker ? { marker } : {}),
    });
    entries.push(...(result.namespace_entries ?? []));
    marker = result.marker;
  } while (marker);

  return entries;
}

// account_info for a single address (returns null on error)
async function getAccountInfo(address) {
  try {
    const result = await request('account_info', {
      account: address,
      ledger_index: 'validated',
    });
    return result.account_data ?? null;
  } catch {
    return null;
  }
}

// Fetch account_info for many addresses, up to concurrency limit per chunk
async function batchAccountInfo(addresses, chunkSize = 50) {
  const results = {};
  for (let i = 0; i < addresses.length; i += chunkSize) {
    const chunk = addresses.slice(i, i + chunkSize);
    await Promise.all(
      chunk.map(async (addr) => {
        const info = await getAccountInfo(addr);
        results[addr] = info;
      })
    );
  }
  return results;
}

module.exports = { request, getNamespaceEntries, getAccountInfo, batchAccountInfo };
