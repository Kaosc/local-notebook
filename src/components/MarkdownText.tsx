import type { MouseEvent } from 'react'
import Markdown, { defaultUrlTransform, type Components } from 'react-markdown'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import rehypeSlug from 'rehype-slug'
import remarkGfm from 'remark-gfm'
import { withoutFrontMatter } from '../lib/text'
import './markdown.css'

/** The same HTML GitHub allows, so no scripts, frames or styles. Pictures stored in the file itself are fine too. */
const allowed = {
  ...defaultSchema,
  protocols: { ...defaultSchema.protocols, src: [...(defaultSchema.protocols?.src ?? []), 'data'] },
}

/** Ids get a prefix, so that text cannot pass itself off as a part of the app. */
const jump = (e: MouseEvent<HTMLAnchorElement>, hash: string) => {
  e.preventDefault()
  const id = CSS.escape(decodeURIComponent(hash.slice(1)))
  e.currentTarget.closest('.markdown')!.querySelector(`#${id}, #user-content-${id}`)?.scrollIntoView()
}

const components: Components = {
  a({ node: _, href, children, ...props }) {
    if (href?.startsWith('#')) {
      return (
        <a {...props} href={href} onClick={(e) => jump(e, href)}>
          {children}
        </a>
      )
    }
    // Links to other files on the PC cannot be followed from a browser.
    if (!href || !/^(https?|mailto):/i.test(href)) return <span title={href}>{children}</span>
    return (
      <a {...props} href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    )
  },
  img({ node: _, src, alt, ...props }) {
    if (typeof src === 'string' && src.startsWith('data:')) return <img {...props} src={src} alt={alt} />
    // Pictures from the internet would tell that server the file was opened, and those on the PC are out of reach.
    return <span className="picture">Picture{alt && `: ${alt}`}</span>
  },
}

const REMARK = [remarkGfm]
const REHYPE = [rehypeRaw, rehypeSlug, [rehypeSanitize, allowed]] as const
const url = (value: string, key: string) =>
  key === 'src' && /^data:image\//i.test(value) ? value : defaultUrlTransform(value)

export function MarkdownText({ text }: { text: string }) {
  return (
    <div className="markdown">
      <Markdown
        remarkPlugins={REMARK}
        rehypePlugins={[...REHYPE] as never}
        remarkRehypeOptions={{ clobberPrefix: '' }}
        urlTransform={url}
        components={components}
      >
        {withoutFrontMatter(text)}
      </Markdown>
    </div>
  )
}
