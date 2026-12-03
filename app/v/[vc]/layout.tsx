// Every page under /v/[vc] is ISR: built on first request for a viewer key, then stored at the edge.
export function generateStaticParams() {
  return [];
}
export default function ViewerLayout({ children }: { children: React.ReactNode }) {
  return children;
}
