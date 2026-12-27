import Link from "next/link";
import { ConnectedDevices } from "@/components/shell/WorkspaceSections";

export const metadata = { title: "Devices", robots: { index: false, follow: false } };

export default function DevicesPage() {
  return <div className="space-y-4 px-3 py-4 sm:px-6 lg:px-8">
    <Link className="text-sm font-semibold text-primary" href="/profile">← My profile</Link>
    <ConnectedDevices standalone />
  </div>;
}
