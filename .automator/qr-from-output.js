const fs = require('fs');

const input = process.argv[2];
const output = process.argv[3];
const text = fs.readFileSync(input, 'utf8');
const idx = text.indexOf('{');
if (idx < 0) throw new Error('no JSON found');
const obj = JSON.parse(text.slice(idx));
const data = obj?.result?.qrcode?.data;
if (!Array.isArray(data)) throw new Error('qrcode data not found');
fs.writeFileSync(output, Buffer.from(data));
console.log('wrote', output, data.length, 'bytes');
