import Image from "next/image";

export function CrewMark({ className }: { className?: string }) {
  return <Image unoptimized src="/crew.svg" alt="" width={32} height={32} className={className} />;
}
