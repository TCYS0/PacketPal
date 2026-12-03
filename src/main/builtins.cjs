'use strict';

const crypto = require('node:crypto');

// 内置变量：${$name} 或 ${$name(参数)}，与环境变量走同一套 ${} 语法，靠 $ 前缀区分
// 同一次请求内同名（含相同参数）只取一次值，保证多处引用一致
const pad = (value, length = 2) => String(value).padStart(length, '0');

function formatDate(date, fmt) {
  const parts = {
    yyyy: String(date.getFullYear()),
    yy: String(date.getFullYear()).slice(-2),
    MM: pad(date.getMonth() + 1),
    dd: pad(date.getDate()),
    HH: pad(date.getHours()),
    mm: pad(date.getMinutes()),
    ss: pad(date.getSeconds()),
    SSS: pad(date.getMilliseconds(), 3),
  };
  return String(fmt).replace(/yyyy|yy|MM|dd|HH|mm|ss|SSS/g, (token) => parts[token]);
}

function randomDigits(length) {
  const size = Math.max(1, Math.min(18, length));
  let out = String(crypto.randomInt(1, 10));
  for (let i = 1; i < size; i += 1) out += String(crypto.randomInt(0, 10));
  return out;
}

function randomCharset(length, charset) {
  const size = Math.max(1, Math.min(1024, length));
  let out = '';
  for (let i = 0; i < size; i += 1) out += charset[crypto.randomInt(0, charset.length)];
  return out;
}

const ALPHANUMERIC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const HEX = '0123456789abcdef';

function parseArgs(raw) {
  if (raw === undefined) return [];
  return String(raw)
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '')
    .map((item) => (/^-?\d+(\.\d+)?$/.test(item) ? Number(item) : item));
}

// 名称 -> 生成器（返回字符串）
const GENERATORS = {
  // 时间
  timestamp: () => String(Date.now()),
  timestampS: () => String(Math.floor(Date.now() / 1000)),
  iso: () => new Date().toISOString(),
  date: () => formatDate(new Date(), 'yyyy-MM-dd'),
  time: () => formatDate(new Date(), 'HH:mm:ss'),
  datetime: () => formatDate(new Date(), 'yyyy-MM-dd HH:mm:ss'),
  now: (args) => formatDate(new Date(), typeof args[0] === 'string' ? args[0] : 'yyyy-MM-dd HH:mm:ss'),
  year: () => formatDate(new Date(), 'yyyy'),
  month: () => formatDate(new Date(), 'MM'),
  day: () => formatDate(new Date(), 'dd'),
  hour: () => formatDate(new Date(), 'HH'),
  minute: () => formatDate(new Date(), 'mm'),
  second: () => formatDate(new Date(), 'ss'),

  // 标识
  uuid: () => crypto.randomUUID(),
  uuidShort: () => crypto.randomUUID().replace(/-/g, ''),

  // 随机数
  randomInt: (args) => {
    // 单参数：位数；双参数：区间 [min, max]
    if (args.length >= 2 && typeof args[0] === 'number' && typeof args[1] === 'number') {
      const min = Math.ceil(Math.min(args[0], args[1]));
      const max = Math.floor(Math.max(args[0], args[1]));
      return String(crypto.randomInt(min, max + 1));
    }
    return randomDigits(typeof args[0] === 'number' ? args[0] : 6);
  },
  randomFloat: (args) => {
    const digits = typeof args[0] === 'number' ? Math.max(0, Math.min(10, args[0])) : 2;
    return (crypto.randomInt(0, 10 ** (digits + 3)) / 10 ** 3).toFixed(digits);
  },
  randomString: (args) => randomCharset(typeof args[0] === 'number' ? args[0] : 8, ALPHANUMERIC),
  randomHex: (args) => randomCharset(typeof args[0] === 'number' ? args[0] : 8, HEX),
  randomBool: () => (crypto.randomInt(0, 2) === 1 ? 'true' : 'false'),

  // 常见业务值
  phone: () => {
    const prefix = `1${'3456789'[crypto.randomInt(0, 7)]}`;
    let rest = '';
    for (let i = 0; i < 9; i += 1) rest += String(crypto.randomInt(0, 10));
    return prefix + rest;
  },
  email: () => {
    const domains = ['example.com', 'test.com', 'mail.com'];
    return `${randomCharset(8, 'abcdefghijklmnopqrstuvwxyz0123456789')}@${domains[crypto.randomInt(0, domains.length)]}`;
  },
  ip: () => {
    const octet = () => crypto.randomInt(1, 255);
    return `${octet()}.${octet()}.${octet()}.${octet()}`;
  },
};

const NAME_RE = /^\$([A-Za-z][A-Za-z0-9_]*)(?:\(([^)]*)\))?$/;

/**
 * 解析一个内置变量表达式（$name 或 $name(args)）。
 * 不是内置变量时返回 null，交由环境变量处理。
 * @param {string} expression 例如 `$uuid`、`$randomInt(6)`
 * @param {{cache?: Map<string,string>}} [ctx] 同一次请求的取值缓存
 */
function resolveBuiltin(expression, ctx) {
  const match = NAME_RE.exec(String(expression || '').trim());
  if (!match) return null;
  const name = match[1];
  const generator = GENERATORS[name];
  if (!generator) return null;
  const key = `$${name}(${match[2] === undefined ? '' : match[2]})`;
  if (ctx && ctx.cache && ctx.cache.has(key)) return ctx.cache.get(key);
  let value;
  try {
    value = generator(parseArgs(match[2]));
  } catch {
    value = `[内置变量出错: ${name}]`;
  }
  if (ctx && ctx.cache) ctx.cache.set(key, value);
  return value;
}

// 供界面展示的内置变量清单（与实际实现保持一致）
const BUILTIN_VARIABLES = [
  { name: '$timestamp', args: '', desc: '毫秒时间戳', example: '1764554231123' },
  { name: '$timestampS', args: '', desc: '秒级时间戳', example: '1764554231' },
  { name: '$iso', args: '', desc: 'ISO 8601（UTC）', example: '2026-12-01T01:57:11.123Z' },
  { name: '$date', args: '', desc: '日期 yyyy-MM-dd', example: '2026-12-01' },
  { name: '$time', args: '', desc: '时间 HH:mm:ss', example: '09:57:11' },
  { name: '$datetime', args: '', desc: '日期时间 yyyy-MM-dd HH:mm:ss', example: '2026-12-01 09:57:11' },
  { name: '$now', args: 'yyyyMMdd', desc: '自定义格式的当前时间', example: '20261201' },
  { name: '$year', args: '', desc: '年', example: '2026' },
  { name: '$month', args: '', desc: '月（两位）', example: '12' },
  { name: '$day', args: '', desc: '日（两位）', example: '01' },
  { name: '$hour', args: '', desc: '时（两位）', example: '09' },
  { name: '$minute', args: '', desc: '分（两位）', example: '57' },
  { name: '$second', args: '', desc: '秒（两位）', example: '11' },
  { name: '$uuid', args: '', desc: 'UUID v4', example: '3f2b9c14-8a7d-4e21-9c3f-1a2b3c4d5e6f' },
  { name: '$uuidShort', args: '', desc: '无横线 UUID', example: '3f2b9c148a7d4e219c3f1a2b3c4d5e6f' },
  { name: '$randomInt', args: '6', desc: '指定位数的随机整数', example: '824931' },
  { name: '$randomInt', args: '1,100', desc: '指定区间的随机整数', example: '42' },
  { name: '$randomFloat', args: '2', desc: '指定位小数的随机小数', example: '13.57' },
  { name: '$randomString', args: '8', desc: '指定位数的随机字母数字', example: 'K7dP2aQz' },
  { name: '$randomHex', args: '8', desc: '指定位数的随机十六进制', example: '9af31c0d' },
  { name: '$randomBool', args: '', desc: '随机 true / false', example: 'true' },
  { name: '$phone', args: '', desc: '随机手机号', example: '13800138000' },
  { name: '$email', args: '', desc: '随机邮箱', example: 'k7dp2aqz@example.com' },
  { name: '$ip', args: '', desc: '随机 IPv4', example: '192.168.24.7' },
];

module.exports = { resolveBuiltin, BUILTIN_VARIABLES, formatDate };
