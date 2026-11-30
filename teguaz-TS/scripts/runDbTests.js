import { spawn } from 'child_process';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing database tests while NODE_ENV=production.');
  process.exit(1);
}

if (!process.env.TEST_DB_NAME) {
  console.error('Refusing database tests without TEST_DB_NAME. Configure a dedicated test database first.');
  process.exit(1);
}

// Guard against accidentally pointing TEST_DB_NAME at the production database.
// A case-insensitive comparison catches simple aliases like "Teguaz_DB" vs "teguaz_db".
if (process.env.DB_NAME && process.env.TEST_DB_NAME.toLowerCase() === process.env.DB_NAME.toLowerCase()) {
  console.error(
    `Refusing database tests: TEST_DB_NAME "${process.env.TEST_DB_NAME}" is the same as DB_NAME "${process.env.DB_NAME}". ` +
    'Tests must use a dedicated database that is separate from the application database.',
  );
  process.exit(1);
}

const child = spawn(process.execPath, ['--test'], {
  stdio: 'inherit',
  env: { ...process.env, DB_NAME: process.env.TEST_DB_NAME, RUN_DB_TESTS: '1' },
});

child.on('exit', (code) => {
  process.exit(code || 0);
});
