// 内置变量清单（展示用；实现见 src/main/builtins.cjs，两边保持一致）
export type BuiltinVar = { name: string; args: string; desc: string; example: string };

export const BUILTIN_VARS: BuiltinVar[] = [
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

/** 内置变量的完整写法，如 ${$randomInt(6)} */
export const builtinToken = (item: BuiltinVar) => '${' + item.name + (item.args ? `(${item.args})` : '') + '}';
