import type { ContentBlock } from '../../types/content-blocks'
import { articleCheck } from '../../lib/article-check'
import { BLOCK_REGISTRY } from './blocks'

interface BlockRendererProps {
  blocks: ContentBlock[]
}

export function BlockRenderer({ blocks }: BlockRendererProps) {
  return (
    <>
      {blocks.map((block, index) => {
        const Component = BLOCK_REGISTRY[block.type]
        if (!Component) return null

        const extraProps = block.type === 'app_cta' && block.props.position === 'answer' && !block.props.brainGuide
          ? { check: articleCheck(blocks) }
          : block.type === 'image' ? { index } : {}

        return (
          <Component
            key={`${block.type}-${index}`}
            props={'props' in block ? block.props : {}}
            {...extraProps}
          />
        )
      })}
    </>
  )
}
