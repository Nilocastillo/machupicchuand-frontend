import { imageUrl, media, type Media } from '@/lib/cms/media';

/** The native Strapi blocks editor also supports the CMS's custom table nodes. */
export interface Block {
  type: string;
  text?: string;
  children?: Block[];
  level?: number;
  format?: string;
  url?: string;
  target?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  code?: boolean;
  image?: Media;
}

export function blocks(value: Block[] | undefined, origin?: string): Block[] {
  if (!Array.isArray(value)) return [];
  return value.map((node) => ({
    ...node,
    ...(node.children ? { children: blocks(node.children, origin) } : {}),
    ...(node.image ? { image: media(node.image, origin) ?? undefined } : {}),
  }));
}

/** Empty paragraphs, list items and table cells do not make a section visible. */
export function hasBlockContent(nodes: Block[]): boolean {
  return nodes.some((node) => (
    Boolean(node.text?.trim())
    || (node.type === 'image' && Boolean(imageUrl(node.image?.url)))
    || (node.children ? hasBlockContent(node.children) : false)
  ));
}

export function blocksToText(nodes: Block[]): string {
  const text = (node: Block): string => node.text ?? (node.children ?? []).map(text).join('');
  return nodes.map(text).filter(Boolean).join('\n');
}
