import { Compass } from "lucide-react";
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="not-found">
      <Compass aria-hidden="true" size={36} />
      <p className="eyebrow">Global Durood</p>
      <h1>This page is not available</h1>
      <p>Return home or choose another page from the navigation.</p>
      <Link className="button button-primary" href="/en">
        Return home
      </Link>
    </main>
  );
}
