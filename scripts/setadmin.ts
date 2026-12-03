import 'dotenv/config';
import { EncryptedUserStore, type UserRole } from '../src/utils/userDb';

function printUsage() {
  console.log('Usage:');
  console.log('  npm run setadmin -- <AccountID|Email>       Promote user to admin (e.g. CS-1001)');
  console.log('  npm run setadmin -- --unset <AccountID>     Demote user back to standard user');
  console.log('  npm run setadmin -- --list                  List all registered users & Account IDs');
}

const args = process.argv.slice(2).filter(Boolean);
const workDir = process.env.KLIPSTUDIO_WORK_DIR?.trim() || '/tmp/klipstudio';
const store = new EncryptedUserStore({
  workDir,
  secretKey: process.env.KLIPSTUDIO_DB_KEY,
});

if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
  printUsage();
  process.exit(0);
}

if (args[0] === '--list') {
  const users = store.listPublicUsers();
  if (users.length === 0) {
    console.log('No registered users yet.');
  } else {
    console.table(
      users.map((u) => ({
        ID: u.id,
        Name: u.name,
        Email: u.email,
        Role: u.role,
        Uploads: u.uploadsCount,
        Exports: u.exportsCount,
      }))
    );
  }
  process.exit(0);
}

let targetRole: UserRole = 'admin';
let targetQuery = args[0];

if (args[0] === '--unset' || args[0] === '--revoke') {
  targetRole = 'user';
  targetQuery = args[1] || '';
}

if (targetQuery.startsWith('/setadmin')) {
  targetQuery = args[1] || '';
}

const result = store.promoteAdminById(targetQuery, targetRole);
if (!result.ok) {
  console.error(`Error: ${result.error}`);
  process.exit(1);
}

console.log(
  `Success: ${result.user.name} (${result.user.email}, ID: ${result.user.id}) role is now "${result.user.role}".`
);
