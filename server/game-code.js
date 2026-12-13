// Loads the game's own rules for the server: the BUILT src/sim.js and src/ai.js, the same files the page is
// built from, run in a sealed `vm` context the way src/fingerprint.js does. Each room gets a context of its own,
// so no state the rule modules keep between calls can leak from one battle into another. Also reads src/VERSION.
const fs = require('fs'), path = require('path'), vm = require('vm');

const SOURCE_DIR = path.join(__dirname, '..', 'src');
const VERSION = fs.readFileSync(path.join(SOURCE_DIR, 'VERSION'), 'utf8').trim();

let compiled = null;
function compile() {
  if (compiled) return compiled;
  for (const file of ['sim.js', 'ai.js']) {
    if (!fs.existsSync(path.join(SOURCE_DIR, file))) throw new Error('src/' + file + ' is missing: build the game first (cd src && sh build.sh)');
  }
  const source = fs.readFileSync(path.join(SOURCE_DIR, 'sim.js'), 'utf8') + '\n' + fs.readFileSync(path.join(SOURCE_DIR, 'ai.js'), 'utf8') + '\nthis.Sim=Sim;this.AI=AI;';
  compiled = new vm.Script(source, { filename: 'game-rules.js' });
  return compiled;
}

// A fresh copy of the rules: { Sim, AI }.
function loadRules() {
  const context = {};
  vm.createContext(context);
  compile().runInContext(context);
  return { Sim: context.Sim, AI: context.AI };
}

module.exports = { VERSION, loadRules };
