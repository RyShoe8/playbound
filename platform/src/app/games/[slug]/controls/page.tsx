import { CatalogGuide, guideMetadata, type GuideProps } from "../CatalogGuide";

export function generateMetadata(props: GuideProps) {
  return guideMetadata(props, "controls");
}

export default function Page({ params }: GuideProps) {
  return <CatalogGuide params={params} kind="controls" />;
}
