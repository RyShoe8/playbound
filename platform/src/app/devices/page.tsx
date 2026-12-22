import { ConnectedDevices } from "@/components/shell/WorkspaceSections";

export const metadata = { title: "Devices", robots: { index: false, follow: false } };

export default function DevicesPage() {
  return <main className="px-3 py-4 sm:px-6 lg:px-8"><ConnectedDevices standalone /></main>;
}
