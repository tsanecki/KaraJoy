const vm = require('node:vm');
module.exports = function extractFunction(source, name) {
  const lines = source.split('\n');
  const start = lines.findIndex(line => line.trimStart().startsWith('function ' + name + '('));
  if (start < 0) throw Error('Missing function: ' + name);
  for (let end = start + 1; end <= lines.length; end++) {
    const code = lines.slice(start, end).join('\n');
    try { new vm.Script(code); return code; } catch (error) { if (!(error instanceof SyntaxError)) throw error; }
  }
  throw Error('Incomplete function: ' + name);
};
