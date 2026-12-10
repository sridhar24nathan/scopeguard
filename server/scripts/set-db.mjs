// Rebuilds MONGODB_URI in .env from a username and password typed in your terminal.
import fs from 'node:fs';
import readline from 'node:readline';
import { Writable } from 'node:stream';

const file = process.argv[2] ?? new URL('../.env', import.meta.url);
const env = fs.readFileSync(file, 'utf8');
const old = env.match(/^MONGODB_URI=(.*)$/m)?.[1] ?? '';
const host = old.match(/@([a-z0-9.-]+\.mongodb\.net)/i)?.[1];
if (!host) {
  console.error('No cluster address found in MONGODB_URI. Paste the Atlas connection string into .env first.');
  process.exit(1);
}

let hidden = false;
const output = new Writable({ write(chunk, enc, done) { if (!hidden) process.stdout.write(chunk, enc); done(); } });
const rl = readline.createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();
const next = async () => (await lines.next()).value ?? '';

process.stdout.write('Database username: ');
const user = (await next()).trim();
process.stdout.write('Database password (typing stays hidden): ');
hidden = true;
const password = await next();
hidden = false;
rl.close();
if (!user || !password) { console.error('\nBoth are needed. Nothing changed.'); process.exit(1); }

if (password.length > 64 || /mongodb|\s/.test(password)) {
  console.error(`\nThat is ${password.length} characters and does not look like a password. Copy only the password and try again. Nothing changed.`);
  process.exit(1);
}

const uri = `mongodb+srv://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}/scopeguard?retryWrites=true&w=majority`;
fs.writeFileSync(file, env.replace(/^MONGODB_URI=.*$/m, () => `MONGODB_URI=${uri}`));
console.log(`\nSaved for user "${user}" (password length ${password.length}). Testing the login...`);

if (!process.argv[2]) {
  const { default: mongoose } = await import('mongoose');
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 15_000 });
    console.log('SUCCESS: connected to your database.');
    await mongoose.disconnect();
  } catch (e) {
    console.log(`FAILED: ${e.message}`);
    process.exit(1);
  }
}
