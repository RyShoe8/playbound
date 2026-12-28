import Image from "next/image";

export function CrewMark({ className }: { className?: string }) {
  return <Image unoptimized src="/crew.svg" alt="PlayBound Crew badge" aria-hidden="true" width={32} height={32} className={className} />;
}
