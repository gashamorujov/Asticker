const ts = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const make = (level) => (...a) => console[level === 'ERROR' ? 'error' : 'log'](`[${ts()}] ${level}`, ...a);
module.exports = { info: make('INFO'), warn: make('WARN'), error: make('ERROR') };
