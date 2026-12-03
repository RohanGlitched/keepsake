import Link from "next/link";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <section className="k-sec">
      <div className="col k-lost">
        <p className="k-code" aria-hidden="true">404</p>
        <h1>We cannot find that page</h1>
        <p className="lede">The link may be cut short, or the page has moved. If you were sent a gift, ask the sender to send the whole link again, including everything after the # sign.</p>
        <div className="k-cta">
          <Link href="/" className="btn btn-lg">Go to the home page</Link>
          <Link href="/g/sample" className="btn btn-lg btn-quiet">Open the sample gift</Link>
        </div>
        <ul className="k-lost-links">
          <li><Link href="/send">Send a gift</Link></li>
          <li><Link href="/docs">Docs</Link></li>
          <li><Link href="/safety">Safety</Link></li>
          <li><Link href="/pricing">Pricing</Link></li>
        </ul>
      </div>
    </section>
  );
}
