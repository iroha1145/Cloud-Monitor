'use strict';

// 用 vendored 官方上报端代码（syncPayload.js 的 serializeSyncPayload）把一份本机
// 摘要组装成线上载荷：stdin 传入 { summary, options }，stdout 输出 { body, bytes }。
// 体积预算、超出预算时先省略哪一块，都由官方代码决定，测试拿到的就是真实客户端
// 会发出的正文，而不是手写的近似。

const { serializeSyncPayload } = require('./vendor/src/shared/syncPayload.js');

const input = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
const { body, bytes } = serializeSyncPayload(input.summary, input.options || {});
process.stdout.write(JSON.stringify({ body, bytes }));
