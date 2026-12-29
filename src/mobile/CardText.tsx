import type { Components } from "react-markdown";
import { ExternalLink, MARKDOWN_COMPONENTS, Markdown } from "@/components/Markdown";

// An image in a ticket is the tracker's, behind its login, or a file on the computer:
// neither loads here, so it's a link to it by name.
const components: Components = {
  ...MARKDOWN_COMPONENTS,
  img: ({ src, alt }) => (
    <ExternalLink href={typeof src === "string" ? src : undefined}>{alt || "Image"}</ExternalLink>
  ),
};

/** What someone wrote on a card. */
export function CardText({ text }: { text: string }) {
  return <Markdown text={text} className="mo-text" components={components} />;
}
