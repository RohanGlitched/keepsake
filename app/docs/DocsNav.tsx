"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { DOC_GROUPS } from "./groups";

export default function DocsNav() {
  const path = usePathname() ?? "";
  const flat = DOC_GROUPS.flatMap((g) => g.items);
  const here = flat.find((i) => i.href === path) ?? flat[0];
  return (
    <aside className="k-dnav" aria-label="Docs">
      <details className="k-dnav-m">
        <summary><span>In the docs</span><b>{here.label}</b></summary>
        <NavList path={path} />
      </details>
      <div className="k-dnav-d"><NavList path={path} /></div>
    </aside>
  );
}

function NavList({ path }: { path: string }) {
  return (
    <nav>
      {DOC_GROUPS.map((g) => (
        <div key={g.h} className="k-dgroup">
          <div className="gh">{g.h}</div>
          <ul>
            {g.items.map((i) => (
              <li key={i.href}><Link href={i.href} aria-current={path === i.href ? "page" : undefined}>{i.label}</Link></li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
