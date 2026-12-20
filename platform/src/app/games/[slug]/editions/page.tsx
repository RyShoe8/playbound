import { metadataFor, TopicGuide, type Props } from "../TopicGuide";

export function generateMetadata(props: Props) {
  return metadataFor(props, "editions");
}

export default function Page({ params }: Props) {
  return <TopicGuide params={params} topic="editions" />;
}
