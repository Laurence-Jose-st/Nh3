import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import { authLink, authLinkBlock } from '../components/authStyles';
import { APP_NAME, CONTACT_EMAIL } from '../config';
import { usePageTitle } from '../hooks/usePageTitle';

const UPDATED = 'January 2, 2027';

function Section({ id, title, children }) {
  return (
    <section aria-labelledby={id} className="border-t border-line pt-5">
      <h2 id={id} className="font-display text-xl font-semibold leading-tight text-ink">
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-muted">{children}</div>
    </section>
  );
}

// items = [what, details]
function List({ items }) {
  return (
    <ul className="list-disc space-y-2 pl-5">
      {items.map(([what, details]) => (
        <li key={what}>
          <strong className="font-semibold text-ink">{what}:</strong> {details}
        </li>
      ))}
    </ul>
  );
}

// Open to everyone, signed in or not. The text describes what the app really does: when something changes in what is
// stored (backend/schema.sql), sent or shared, change it here too, with the date above.
export default function Privacy() {
  usePageTitle('Privacy');
  // The link to this page is at the bottom of other pages, and the browser would stay scrolled down
  useEffect(() => {
    window.scrollTo(0, 0); // not returned: newer browsers give a promise, and React expects a function or nothing
  }, []);

  return (
    <AuthLayout wide title="Privacy" subtitle={`What ${APP_NAME} keeps about you, and why. Last updated ${UPDATED}.`}>
      <div className="space-y-6">
        <Section id="keep" title="What we keep">
          <List
            items={[
              ['Your account', 'your email address, when you confirmed it, and when you joined. We need these to sign you in and to send you account emails.'],
              ['Your password', 'only a scrambled form (a hash) that we use to check it. We never store the password itself.'],
              ['Your profile', 'your display name and time zone if you set them, and the picture you picked. We use the time zone to show times correctly.'],
              ['Your sign-ins', 'when each one started and when it ends, so that you can stay signed in and sign out.'],
              ['Your devices', 'which devices are linked to your account, and since when.'],
              ['Device data', 'the sensor readings with their times, the limits that were set, and the alerts. This is what the dashboard shows.'],
            ]}
          />
          <p>
            To stop misuse, such as guessing passwords, the server also counts requests per network (IP) address or account.
            This is kept in its memory for a short time, not in our database.
          </p>
        </Section>

        <Section id="see" title="Who can see it">
          <List
            items={[
              ['The owner of a device', 'its readings, limits and alerts, from the moment they linked it. A later owner does not see the data from before.'],
              ['Admins', 'all devices with their data and their owners, and the email address and profile of every user, but not your password.'],
            ]}
          />
          <p>We do not sell your data, and we do not share it for advertising. These services handle it so that {APP_NAME} can work:</p>
          <List
            items={[
              ['Supabase', 'stores our database.'],
              ['EMQX', 'passes the messages of the devices on to us.'],
              ['Render and Vercel', 'run our server and this website.'],
              ['Google Gmail', 'sends our emails to your address.'],
            ]}
          />
        </Section>

        <Section id="emails" title="Emails">
          <p>
            We only send emails about your account: to confirm your address, to choose a new password, or to tell you that
            someone tried to sign up with your address. A copy stays in our Gmail account, and we keep when each link was made and used.
          </p>
        </Section>

        <Section id="cookies" title="Cookies">
          <p>
            We use one cookie, to keep you signed in. It lasts until you close the browser, or 30 days if you choose “Stay
            signed in on this device”. There are no cookies for advertising or for following what you do.
          </p>
        </Section>

        <Section id="long" title="How long we keep it">
          <p>
            We do not delete anything after a set time. We keep your account until you ask us to delete it. Readings,
            limits and alerts are kept with the device, also when it is no longer linked to you.
          </p>
          <p>
            There is one exception: an account whose email address was never confirmed can be replaced by a new sign-up
            with the same address.
          </p>
        </Section>

        <Section id="deletion" title="Ask for deletion">
          <p>
            Write to{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} className={`${authLink} break-words`}>
              {CONTACT_EMAIL}
            </a>{' '}
            from the email address of your account. An admin then deletes the account by hand, with its profile and
            sign-ins. Readings, limits and alerts stay with the device, so say so if you want those deleted too. You can
            also write to us with any other question about your data.
          </p>
        </Section>
      </div>

      <Link to="/" className={`${authLinkBlock} mt-5`}>
        Back to {APP_NAME}
      </Link>
    </AuthLayout>
  );
}
