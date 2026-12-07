const fs = require('fs'), vm = require('vm');
const dir = __dirname + '/..';
const src = fs.readFileSync(dir + '/sim.js', 'utf8') + '\n' + fs.readFileSync(dir + '/ai.js', 'utf8') + '\nthis.Sim=Sim;this.AI=AI;';
const ctx = { console, PLANDBG: process.env.PLANDBG ? 1 : undefined }; vm.createContext(ctx); vm.runInContext(src, ctx);
module.exports = ctx;
