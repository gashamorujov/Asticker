/**
 * Mesajın `.asticker` əmri olub-olmadığını və reply olunan mesajın video
 * olub-olmadığını müəyyən edir. Heç bir xarici asılılığı yoxdur (test etmək asandır).
 */
const COMMAND = '.asticker';

/** Zərf mesajlarını (ephemeral, viewOnce, edited...) açır. */
function unwrap(m) {
  let cur = m;
  for (let i = 0; i < 6 && cur; i++) {
    const inner =
      cur.ephemeralMessage?.message ||
      cur.viewOnceMessage?.message ||
      cur.viewOnceMessageV2?.message ||
      cur.viewOnceMessageV2Extension?.message ||
      cur.documentWithCaptionMessage?.message ||
      cur.editedMessage?.message?.protocolMessage?.editedMessage ||
      cur.editedMessage?.message;
    if (!inner) break;
    cur = inner;
  }
  return cur || null;
}

function textOf(content) {
  if (!content) return '';
  return String(content.conversation || content.extendedTextMessage?.text || '').trim();
}

/**
 * Reply olunan mesajdan video qovşağını çıxarır.
 *  - adi video                → videoMessage
 *  - dairəvi video (ptv)      → videoMessage kimi yüklənir (eyni açar/URL strukturu)
 *  - video faylı (document)   → documentMessage olaraq qalır (yükləmə açarı fərqlidir)
 */
function videoOf(quoted) {
  if (!quoted) return null;
  if (quoted.videoMessage) return { kind: 'videoMessage', node: quoted.videoMessage };
  if (quoted.ptvMessage) return { kind: 'videoMessage', node: quoted.ptvMessage };
  const d = quoted.documentMessage;
  if (d && /^video\//i.test(String(d.mimetype || ''))) return { kind: 'documentMessage', node: d };
  return null;
}

/** Mesaj `.asticker` + video reply-dirsə { ctx, quoted, media } qaytarır, əks halda null. */
function parse(msg) {
  const content = unwrap(msg?.message);
  if (!content) return null;
  if (textOf(content).toLowerCase() !== COMMAND) return null;

  const ctx = content.extendedTextMessage?.contextInfo;
  if (!ctx?.quotedMessage) return null;

  const quoted = unwrap(ctx.quotedMessage);
  const media = videoOf(quoted);
  if (!media) return null; // yalnız video

  return { ctx, quoted, media };
}

module.exports = { COMMAND, unwrap, textOf, videoOf, parse };
