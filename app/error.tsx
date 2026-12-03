"use client";
import Link from "next/link";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section className="k-sec">
      <div className="col k-lost">
        <p className="k-code" aria-hidden="true">Oops</p>
        <h1>Something went wrong on our side</h1>
        <p className="lede">Nothing you did caused this, and nothing has been lost. A gift that was already sealed is still sealed. Try again, and if it keeps happening, come back in a minute.</p>
        <div className="k-cta">
          <button type="button" className="btn btn-lg" onClick={reset}>Try again</button>
          <Link href="/" className="btn btn-lg btn-quiet">Go to the home page</Link>
        </div>
        {error.digest && <p className="small faint">Reference {error.digest}</p>}
      </div>
    </section>
  );
}
