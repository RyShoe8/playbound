export { cardInfo, sectionInfo } from "../../../public/library-owned/cardInfo.mjs";

export function InfoButton({ title }: { title: string }) {
  return <button type="button" className="pb-info-button" aria-label={`More about ${title}`} aria-expanded={false}>i</button>;
}
