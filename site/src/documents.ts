// The documents of the repository. A new file in docs/ gets its page by itself.
import { nameOf, pageOf } from './markdown.ts';

interface Markdown {
  file: string;
  Content: (props: object) => unknown;
  getHeadings: () => { depth: number; text: string; slug: string }[];
}

export const documents = Object.values(
  import.meta.glob<Markdown>('../../docs/*.md', { eager: true }),
)
  .map(({ file, Content, getHeadings }) => ({
    page: pageOf(file),
    name: nameOf(file),
    title: getHeadings()[0]?.text ?? nameOf(file),
    parts: getHeadings().filter(({ depth }) => depth === 2),
    Content,
  }))
  .sort((one, two) => one.name.localeCompare(two.name));
