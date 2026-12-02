// One-time bootstrap of the first ADMIN account.
//
//   npm run admin:create
//   npm run admin:create -- --name "Site Admin" --email admin@example.com
//
// The password is read from a hidden prompt, or from the ADMIN_PASSWORD environment variable for
// non-interactive use. It is never accepted as a command-line argument (shell history / process list).
// Refuses to run if an admin already exists; pass --additional to add another one deliberately.
import readline from 'node:readline';
import { pool } from '../src/config/db.js';
import { createInitialAdmin } from '../src/services/adminBootstrap.js';

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (str) => {
        if (str.includes(question)) rl.output.write(str);
        else if (/[\r\n]/.test(str)) rl.output.write('\n');
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

try {
  const interactive = process.stdin.isTTY;
  const name = flag('name') || (interactive ? await ask('Admin full name: ') : process.env.ADMIN_NAME);
  const email = flag('email') || (interactive ? await ask('Admin email: ') : process.env.ADMIN_EMAIL);
  let password = process.env.ADMIN_PASSWORD;
  if (!password && interactive) {
    password = await ask('Password (min 10 chars, letters + numbers): ', { hidden: true });
    const again = await ask('Confirm password: ', { hidden: true });
    if (password !== again) throw new Error('Passwords do not match.');
  }
  if (!name || !email || !password) throw new Error('Name, email and password are required (set ADMIN_NAME / ADMIN_EMAIL / ADMIN_PASSWORD when not using a terminal).');

  const admin = await createInitialAdmin({ name, email, password, additional: args.includes('--additional') });
  console.log(`\n[admin] Created ADMIN account #${admin.id} <${admin.email}>. Log in at the web app with that email.`);
} catch (err) {
  const detail = err.errors ? ` ${Object.values(err.errors).join(' ')}` : '';
  console.error(`\n[admin] Not created: ${err.message}${detail}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
