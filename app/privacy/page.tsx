import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Attenly stores, who can see it, and how to have it deleted.",
};

/**
 * Plain-language privacy notice. Keep it accurate: if the app starts storing
 * something new, or anyone new can see something, this page changes with it.
 */
export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 pb-20 pt-8 sm:px-6">
      <Link href="/" className="text-sm text-muted hover:text-foreground">
        <span aria-hidden="true">← </span>Attenly
      </Link>
      <h1 className="mt-3 text-3xl font-bold tracking-tight">Privacy</h1>
      <p className="mt-2 text-muted">Last updated September 2026.</p>

      <div className="mt-8 space-y-8 leading-relaxed [&_h2]:text-lg [&_h2]:font-bold [&_h2]:tracking-tight [&_li]:mt-1.5 [&_p]:mt-2 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
        <section>
          <h2>What Attenly stores</h2>
          <ul>
            <li>Your email address, used only to send your sign-in code.</li>
            <li>The name and roll number you enter when you create or join a group.</li>
            <li>Group names, and the attendance marks (present, absent, leave) for each date.</li>
            <li>A history of every change: who changed which mark, and when.</li>
          </ul>
          <p>
            There are no ads and no tracking or analytics scripts. Nothing is sold or shared
            with anyone.
          </p>
        </section>

        <section>
          <h2>Who can see it</h2>
          <ul>
            <li>
              <strong>Members of your group</strong> see the group’s students, attendance and
              history. Nobody sees a group until its owner approves them.
            </li>
            <li>
              <strong>The group owner</strong> also sees join requests, including the email
              address of the person asking to join.
            </li>
            <li>
              <strong>People outside your group</strong> see nothing about it.
            </li>
            <li>
              <strong>Nobody above the group.</strong> Attenly has no admin view: each group is
              controlled only by the person who made it. Sahil, who runs Attenly, can reach the
              database only to keep it running or to delete data you ask to have removed.
            </li>
          </ul>
        </section>

        <section>
          <h2>Under 18?</h2>
          <p>
            Attenly is used by school students. If you are under 18, please use it only with
            your parent’s or guardian’s permission.
          </p>
        </section>

        <section>
          <h2>Where it is kept</h2>
          <p>
            Data is stored with Supabase (database and sign-in) and the site is served by
            Netlify. Both are used only to run the app.
          </p>
        </section>

        <section>
          <h2>Deleting your data</h2>
          <p>
            Your group’s owner can remove you from the group. To have your account and
            everything linked to it deleted, contact{" "}
            <a href="https://heysahil.xyz/#contact" className="font-medium underline underline-offset-2">
              the maker of Attenly
            </a>
            , and it will be done.
          </p>
        </section>
      </div>
    </main>
  );
}
