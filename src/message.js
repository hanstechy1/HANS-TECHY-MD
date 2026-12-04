const WRAPPERS = ["ephemeralMessage", "viewOnceMessage", "viewOnceMessageV2", "viewOnceMessageV2Extension", "documentWithCaptionMessage", "editedMessage", "botInvokeMessage"];
const MEDIA = ["imageMessage", "videoMessage", "audioMessage", "stickerMessage", "documentMessage"];

function unwrapMessage(message) {
  let m = message;
  for (let i = 0; i < 6 && m; i++) {
    const w = WRAPPERS.find((k) => m[k]?.message);
    if (!w) break;
    m = m[w].message;
  }
  return m || {};
}

function isViewOnceRaw(message) {
  if (!message) return false;
  if (message.viewOnceMessage || message.viewOnceMessageV2 || message.viewOnceMessageV2Extension) return true;
  const inner = message.ephemeralMessage?.message;
  if (inner && (inner.viewOnceMessage || inner.viewOnceMessageV2 || inner.viewOnceMessageV2Extension)) return true;
  const u = unwrapMessage(message);
  return MEDIA.some((k) => u[k]?.viewOnce);
}

function bodyOf(msg) {
  if (!msg) return "";
  let interactive = "";
  try {
    interactive = JSON.parse(msg.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson || "{}").id || "";
  } catch {}
  return (
    msg.conversation ||
    msg.extendedTextMessage?.text ||
    msg.imageMessage?.caption ||
    msg.videoMessage?.caption ||
    msg.documentMessage?.caption ||
    msg.buttonsResponseMessage?.selectedButtonId ||
    msg.listResponseMessage?.singleSelectReply?.selectedRowId ||
    msg.templateButtonReplyMessage?.selectedId ||
    interactive ||
    ""
  );
}

function contextOf(msg) {
  if (!msg) return {};
  for (const k of Object.keys(msg)) {
    const v = msg[k];
    if (v && typeof v === "object" && v.contextInfo) return v.contextInfo;
  }
  return {};
}

const mediaKey = (msg) => (msg ? MEDIA.find((k) => msg[k]) || null : null);

module.exports = { unwrapMessage, isViewOnceRaw, bodyOf, contextOf, mediaKey, MEDIA };
