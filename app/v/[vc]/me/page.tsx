import type { Metadata } from "next";
import { viewerFrom } from "@/lib/views";
import MeClient from "./MeClient";

export const metadata: Metadata = { title: "My gifts", robots: { index: false } };
export const revalidate = 300;

export default async function MePage({ params }: { params: Promise<{ vc: string }> }) {
  const { fiat } = viewerFrom((await params).vc);
  return (
    <>
      <section className="table-band" style={{ padding: "40px 0 28px" }}>
        <div className="col stack">
          <h1>My gifts</h1>
          <p className="lede">Gifts you sent, gifts you opened and pots you started, as this browser remembers them. Values are live, in your currency.</p>
        </div>
      </section>
      <section className="section" style={{ paddingTop: 28 }}>
        <div className="col">
          <div style={{ minHeight: 420 }}><MeClient fiat={fiat} /></div>
        </div>
      </section>
      <section className="section">
        <div className="col stack">
          <h2>Why only this browser</h2>
          <p className="muted">A gift link holds the key that opens the gift, and Keepsake never sees that part. So the list of your links lives here, on this device, and nowhere else. If you clear your browser data, the gifts are still safe on chain: the person holding the link can still open them, and you can still cancel an unopened gift from the same practice wallet.</p>
          <p className="muted">Sending does not need an account yet, so this list stays on this device. The links themselves are never stored by us.</p>
        </div>
      </section>
    </>
  );
}
