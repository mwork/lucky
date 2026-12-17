// 祝福行的中英对照格式：一行文本使用「中文 | English」表示，两者同屏上下显示。
const BILINGUAL_SEPARATOR = ' | ';

export function parseBlessingLine(line) {
  const text = String(line ?? '').trim();
  if (!text) return { zh: '', en: '' };
  const match = text.match(/^(.+?)\s*[|｜]\s*(.+)$/s);
  if (!match) return { zh: text, en: '' };
  return { zh: match[1].trim(), en: match[2].trim() };
}

export function formatBlessingLine(zh, en) {
  const zhText = String(zh ?? '').trim();
  const enText = String(en ?? '').trim();
  return enText ? `${zhText}${BILINGUAL_SEPARATOR}${enText}` : zhText;
}
