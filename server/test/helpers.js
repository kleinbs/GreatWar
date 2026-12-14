// Shared by the server tests: start the server as a child process on a free port, and a small scripted client.
const { spawn } = require('child_process');
const path = require('path');
const http = require('http');
const WebSocket = require('ws');

// Starts `node index.js` with PORT=0 and extra environment; resolves { port, child, output } once it listens.
function startServer(extraEnvironment) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], { env: Object.assign({}, process.env, { PORT: '0' }, extraEnvironment), stdio: ['ignore', 'pipe', 'pipe'] });
    const output = [];
    let started = false;
    const take = chunk => {
      const text = chunk.toString(); output.push(text);
      if (process.env.SHOW_SERVER_LOG) process.stdout.write('[server] ' + text);
      const found = /listening on port (\d+)/.exec(text);
      if (found && !started) { started = true; resolve({ port: +found[1], child, output }); }
    };
    child.stdout.on('data', take); child.stderr.on('data', take);
    child.on('exit', code => { if (!started) reject(new Error('server exited ' + code + ': ' + output.join(''))); });
  });
}

function getJson(port, route) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: route }, response => {
      let body = ''; response.on('data', chunk => { body += chunk; });
      response.on('end', () => { try { resolve(JSON.parse(body)); } catch (problem) { reject(problem); } });
    }).on('error', reject);
  });
}

// A scripted player: keeps every message it gets, and can wait for one that matches.
class Client {
  constructor(port, label, headers) {
    this.label = label; this.messages = []; this.waiters = []; this.closed = false; this.closeCode = null;
    this.socket = new WebSocket('ws://127.0.0.1:' + port, { headers: headers || {} });
    this.opened = new Promise((resolve, reject) => { this.socket.once('open', resolve); this.socket.once('error', reject); });
    this.socket.on('message', raw => {
      const message = JSON.parse(raw.toString());
      this.messages.push(message);
      if (this.onMessage) this.onMessage(message);
      this.waiters = this.waiters.filter(waiter => { if (waiter.match(message)) { waiter.resolve(message); return false; } return true; });
    });
    this.socket.on('close', code => { this.closed = true; this.closeCode = code; });
    this.socket.on('error', () => {});
  }
  send(message) { this.socket.send(typeof message === 'string' ? message : JSON.stringify(message)); }
  // Resolves with the first message (already received, after `fromIndex`, or still to come) that matches.
  waitFor(match, timeoutMs = 5000, fromIndex = 0) {
    const already = this.messages.slice(fromIndex).find(match);
    if (already) return Promise.resolve(already);
    return new Promise((resolve, reject) => {
      const waiter = { match, resolve };
      this.waiters.push(waiter);
      setTimeout(() => { this.waiters = this.waiters.filter(other => other !== waiter); reject(new Error(this.label + ': timed out waiting for a message')); }, timeoutMs);
    });
  }
  async hello(version, name) { await this.opened; const from = this.messages.length; this.send({ type: 'hello', version, name }); return this.waitFor(message => message.type === 'welcome' || message.type === 'error', 5000, from); }
  close() { this.socket.close(); }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

module.exports = { startServer, getJson, Client, sleep };
