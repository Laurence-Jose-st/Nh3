// Sends one test email to check the Gmail setup. Run from the backend folder:
//   node scripts/send-test-email.js you@example.com
// It reads the GMAIL_* settings from backend/.env and never prints them.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
process.env.MAIL_MODE = 'gmail';
const mailer = require('../mailer');

const to = (process.argv[2] || '').trim();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) {
  console.error('Usage: node scripts/send-test-email.js you@example.com');
  process.exit(1);
}

mailer
  .sendMail(mailer.verifyEmail(to, 'http://localhost:5173/verify-email?token=test-only-not-a-real-link'))
  .then(() => console.log(`Sent. Check the inbox (and Spam) of ${to}.`))
  .catch((err) => {
    console.error(`Failed: ${err.message}`);
    process.exitCode = 1;
  });
