// 祝福文案的开放接口来源：Pollinations 文本生成接口
// （开源项目 pollinations/pollinations，免 key，按 IP 限流：约 45 秒 1 次）。
// 请求失败、被限流或超时时返回空数组，由调用方决定兜底文案。
import { formatBlessingLine, parseBlessingLine } from '../config/blessing-format.js';

const API_ENDPOINT = 'https://text.pollinations.ai/';
const CACHE_KEY = 'galaxy_tree_blessing_api_v1';
const CACHE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 5000;
const MAX_LINES = 8;

const PROMPT = '写一段温柔诗意的中文祝福语，用在浪漫星空主题页面。要求：共 7 到 8 行，每行一句，中英对照；每行格式为「中文句子 | English translation」，中文每行不超过 16 个字，英文自然优美、不超过 70 个字符；不出现圣诞快乐，不要标题、编号、引号或任何解释，只输出正文，一行一句。';

/**
 * 把接口返回的纯文本解析成祝福行：
 * 去掉代码块标记、行首编号/项目符号、首尾引号，只保留含中文的短句；
 * 若带「| English」则统一成中英对照格式。
 */
export function parseBlessingLines(text) {
  if (typeof text !== 'string') return [];
  const lines = text
    .replace(/```[a-zA-Z]*\s*/g, '')
    .split(/\r?\n/)
    .map((line) => line
      .replace(/^\s*(?:\d+\s*[.、)）]|[-*•·])\s*/, '')
      .replace(/^[“”"'‘’「」『』]+|[“”"'‘’「」『』]+$/g, '')
      .trim())
    .map((line) => {
      const { zh, en } = parseBlessingLine(line);
      if (zh.length < 2 || zh.length > 30 || !/[\u4e00-\u9fff]/.test(zh)) return '';
      const cleanEn = en
        .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
        .trim();
      return formatBlessingLine(zh, /[A-Za-z]/.test(cleanEn) ? cleanEn.slice(0, 90) : '');
    })
    .filter((line) => line.length >= 2);
  const unique = lines.filter((line, index) => lines.indexOf(line) === index);
  return unique.slice(0, MAX_LINES);
}

/** 向接口请求一份祝福文案并解析成行；失败返回空数组。 */
export async function requestBlessingLines({
  fetchImpl = globalThis.fetch,
  timeoutMs = REQUEST_TIMEOUT_MS,
} = {}) {
  if (typeof fetchImpl !== 'function') return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // 不传 model 参数：免费匿名档默认用 GPT-6 Luna；传 model 反而会报 Invalid model
    const url = `${API_ENDPOINT}${encodeURIComponent(PROMPT)}`;
    const res = await fetchImpl(url, { signal: controller.signal });
    if (!res?.ok) return [];
    const text = await res.text();
    return parseBlessingLines(text);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function readCache() {
  try {
    const raw = globalThis.sessionStorage?.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const lines = Array.isArray(parsed?.lines)
      ? parsed.lines.filter((line) => typeof line === 'string' && line.trim()).map((line) => line.trim())
      : [];
    if (!lines.length || typeof parsed?.ts !== 'number') return null;
    return { lines, ts: parsed.ts };
  } catch {
    return null;
  }
}

function writeCache(lines, ts) {
  try {
    globalThis.sessionStorage?.setItem(CACHE_KEY, JSON.stringify({ lines, ts }));
  } catch {
    // 隐私模式等写入失败时忽略
  }
}

/**
 * 获取「自动祝福」文案：
 * 1. 非强制且缓存未过期（10 分钟内）直接复用；
 * 2. 否则请求接口，成功则写缓存；
 * 3. 请求失败时退回旧缓存，再不行用 fallbackLines。
 */
export async function getAutoBlessingLines({
  force = false,
  fallbackLines = [],
  fetchImpl = globalThis.fetch,
  timeoutMs = REQUEST_TIMEOUT_MS,
  now = Date.now(),
} = {}) {
  const cached = readCache();
  if (!force && cached && now - cached.ts < CACHE_TTL_MS) return [...cached.lines];
  const lines = await requestBlessingLines({ fetchImpl, timeoutMs });
  if (lines.length) {
    writeCache(lines, now);
    return lines;
  }
  if (cached) return [...cached.lines];
  return [...fallbackLines];
}
