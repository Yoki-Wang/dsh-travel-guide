// Guard against committing credentials: scan every tracked file for the
// token shapes people actually leak. Runs in CI and before a push.
//
//   node scripts/secret-scan.mjs
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
  .split('\n')
  .map((line) => line.trim())
  .filter(Boolean)

const patterns = [
  ['GitHub token', /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/],
  ['GitHub fine-grained token', /\bgithub_pat_[A-Za-z0-9_]{20,}\b/],
  ['API key (sk-…)', /\bsk-[A-Za-z0-9]{16,}\b/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['Private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['Bearer token', /\bBearer [A-Za-z0-9._-]{20,}/],
]

const findings = []
for (const file of files) {
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    continue
  }
  for (const [label, pattern] of patterns) {
    const lines = text.split('\n')
    for (let index = 0; index < lines.length; index += 1) {
      if (pattern.test(lines[index])) {
        // Never echo the value: the file and line are enough to find and rotate it.
        findings.push(`${file}:${index + 1}  ${label}`)
      }
    }
  }
}

if (findings.length > 0) {
  console.error('Potential secrets found in tracked files:')
  for (const finding of findings) console.error(`  ${finding}`)
  console.error('\nRemove the value, rotate the credential, then amend the commit.')
  process.exit(1)
}

console.log(`secret scan clean: ${files.length} tracked files, no token-shaped strings`)
