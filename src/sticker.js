/** Startup cleanup for incomplete video files left by an interrupted conversion. */
const fs = require('fs');
const path = require('path');

const TEMP_DIR = path.join(__dirname, '..', 'temp');

function cleanTemp() {
  try {
    for (const file of fs.readdirSync(TEMP_DIR)) {
      try { fs.unlinkSync(path.join(TEMP_DIR, file)); } catch {}
    }
  } catch {}
}

module.exports = { cleanTemp };
