/**
 * Fails CI if a known credential pattern reappears in tracked source. The
 * repository is public; the roster initial password and AppSecret must never
 * be committed (R08-04).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const PATTERNS = [
  { name: 'roster initial password', re: /xxtx\d{5,}/i },
  { name: 'AppSecret assignment', re: /app_?secret\s*[:=]\s*['"][^'"]{8,}/i },
  { name: 'private key block', re: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: 'aws access key', re: /AKIA[0-9A-Z]{16}/ },
];

const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
  .split('\n')
  .filter((f) => f && !f.endsWith('package-lock.json') && !f.endsWith('.png'));

const issues = [];
for (const file of files) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  const lines = text.split('\n');
  for (const pattern of PATTERNS) {
    // `process.env.WECHAT_APP_SECRET = 'test-secret'` is a test fixture, not a
    // committed credential; only flag literals outside env plumbing.
    const hit = lines.find((line) => !/process\.env\./i.test(line) && pattern.re.test(line));
    if (hit) issues.push(`${file}: ${pattern.name}`);
  }
}

if (issues.length) {
  console.error(`Secret check failed with ${issues.length} issue(s):`);
  for (const issue of issues) console.error(`  - ${issue}`);
  process.exit(1);
}
console.log(`Secret check passed (${files.length} tracked files).`);
