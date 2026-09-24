import { useMemo, useState } from 'react';
import { parseTemplateItems } from '../lib/magic';

interface Props {
  /** Pre-filled title and content (from a preset). */
  initialTitle?: string;
  initialContent?: string;
  onCancel: () => void;
  /** Called once the content parses; the caller asks for the forced word next. */
  onNext: (title: string, items: string[], sep: string) => void;
}

const EXAMPLE = '1 阿富汗\n2 阿爾巴尼亞\n3 阿爾及利亞\n…';

/** Full-screen sheet for creating a custom forcing template. */
export default function TemplateForm({ initialTitle = '', initialContent = '', onCancel, onNext }: Props) {
  const [title, setTitle] = useState(initialTitle);
  const [content, setContent] = useState(initialContent);
  const parsed = useMemo(() => (content.trim() ? parseTemplateItems(content) : null), [content]);
  const finalTitle = title.trim() || (parsed && 'items' in parsed ? parsed.title ?? '' : '');
  const ready = !!parsed && 'items' in parsed && !!finalTitle;

  return (
    <div className="template-sheet">
      <div className="template-nav">
        <button className="template-nav-button" onClick={onCancel}>Cancel</button>
        <div className="template-nav-title">New Template</div>
        <button
          className="template-nav-button strong"
          disabled={!ready}
          onClick={() => parsed && 'items' in parsed && onNext(finalTitle, parsed.items, parsed.sep)}
        >
          Next
        </button>
      </div>
      <div className="template-body">
        <div className="template-label">Title</div>
        <input
          className="template-input"
          placeholder={parsed && 'items' in parsed && parsed.title ? parsed.title : '國家'}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <div className="template-label">Content</div>
        <textarea
          className="template-input template-content"
          placeholder={EXAMPLE}
          value={content}
          spellCheck={false}
          onChange={(e) => setContent(e.target.value)}
        />
        <div className={`template-status ${parsed && 'error' in parsed ? 'error' : ''}`}>
          {!parsed && 'Paste one item per line, numbered 1, 2, 3… in order.'}
          {parsed && 'error' in parsed && parsed.error}
          {parsed && 'items' in parsed && `✓ ${parsed.items.length} items${finalTitle ? '' : ' · add a title'}`}
        </div>
      </div>
    </div>
  );
}
