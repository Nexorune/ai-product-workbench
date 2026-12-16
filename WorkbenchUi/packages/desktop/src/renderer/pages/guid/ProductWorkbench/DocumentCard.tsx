import { Button } from '@arco-design/web-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import MarkdownView from '@/renderer/components/Markdown';
import styles from './ProductFlow.module.css';

const MARKDOWN_FILE = /\.(?:md|markdown)$/i;

/** Height at which a long document folds; the fade and the toggle live inside it. */
export const DOCUMENT_COLLAPSED_HEIGHT = 360;

/**
 * Markdown markup is not what the reader sees: stripping the usual punctuation
 * makes the estimate track rendered text, so the first paint does not flash a
 * wall of prose and then collapse.
 */
function visibleLength(content: string): number {
  return content
    .replace(/[#*_`>\-[\]()!|]/g, '')
    .replace(/\s+/g, ' ')
    .trim().length;
}

/**
 * Pure estimate of "will this overflow the 360px window?".
 *
 * 360px at the reading line-height fits roughly 15 lines of ~36 CJK
 * characters. Kept as a heuristic so the first paint is already folded, and
 * because jsdom reports scrollHeight 0 — DOM tests still exercise the toggle.
 * A real browser layout pass refines the verdict after mount.
 */
export function documentLooksLong(content: string): boolean {
  return visibleLength(content) > 560 || content.split('\n').length > 15;
}

/**
 * One product document.
 *
 * These files are written as Markdown, so the readable view is the default: a
 * wall of `#` and `**` makes the reader parse markup instead of the spec. The
 * raw text stays one click away — acceptance sometimes hinges on an exact
 * string, and rendering hides the markup that produced it.
 *
 * Long documents fold to a 360px window with a fade and a "read full text"
 * control; short ones render whole with no control at all. Preview and source
 * share the same fold, so switching modes never resizes the card or jumps the
 * page underneath. There is no nested scroll: the modal body is the only
 * scroll container.
 *
 * Only Markdown is rendered: a JSON or YAML artifact pushed through a Markdown
 * renderer loses its formatting, so those keep the plain code view.
 */
const DocumentCard: React.FC<{
  label: React.ReactNode;
  path?: string;
  content?: string;
}> = ({ label, path, content = '' }) => {
  const { t } = useTranslation();
  const [source, setSource] = useState(false);
  const markdown = MARKDOWN_FILE.test(path ?? '');
  const [expanded, setExpanded] = useState(false);
  // Heuristic first, measured height afterwards (see effects below).
  const [long, setLong] = useState(() => documentLooksLong(content));
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLong(documentLooksLong(content));
  }, [content]);

  useEffect(() => {
    const body = bodyRef.current;
    // jsdom has no layout (scrollHeight 0): keep the heuristic verdict.
    if (!body || body.scrollHeight <= 0) return;
    setLong(body.scrollHeight > DOCUMENT_COLLAPSED_HEIGHT);
  }, [content, source]);

  const collapsed = long && !expanded;
  // Picking a view is an intent to read it: a folded document opens at once
  // instead of leaving the user on a 360px teaser that looks squashed.
  const showView = (nextSource: boolean) => {
    setSource(nextSource);
    setExpanded(true);
  };
  // No thousands separator on purpose: the label reads the same in every
  // locale and stays predictable in tests.
  const charCount = useMemo(() => content.replace(/\s+/g, '').length, [content]);

  return (
    <section className={styles.document} data-testid='product-document'>
      <h4>
        {label}
        {path && <small>{path}</small>}
        {markdown && (
          <div className={styles.documentMode} role='group' aria-label={t('guid.product.documentModeLabel')}>
            <button
              type='button'
              className={source ? styles.documentModeBtn : `${styles.documentModeBtn} ${styles.documentModeActive}`}
              aria-pressed={!source}
              data-testid='product-document-preview-mode'
              onClick={() => showView(false)}
            >
              {t('guid.product.documentPreview')}
            </button>
            <button
              type='button'
              className={source ? `${styles.documentModeBtn} ${styles.documentModeActive}` : styles.documentModeBtn}
              aria-pressed={source}
              data-testid='product-document-source-mode'
              onClick={() => showView(true)}
            >
              {t('guid.product.documentSource')}
            </button>
          </div>
        )}
      </h4>
      <div className={styles.documentViewport} data-collapsed={collapsed ? 'true' : undefined}>
        <div ref={bodyRef} className={markdown && !source ? styles.documentReading : styles.documentSource}>
          {markdown && !source ? (
            <div className={styles.documentProse} data-testid='product-document-preview'>
              <MarkdownView>{content}</MarkdownView>
            </div>
          ) : (
            <pre>{content}</pre>
          )}
        </div>
        {collapsed && (
          <>
            <div className={styles.documentFade} aria-hidden='true' />
            <div className={styles.documentExpand}>
              <Button
                size='mini'
                data-testid='product-document-expand'
                aria-expanded={false}
                onClick={() => setExpanded(true)}
              >
                {t('guid.product.documentExpand', { chars: charCount })}
              </Button>
            </div>
          </>
        )}
      </div>
      {long && expanded && (
        <div className={styles.documentFooter}>
          <Button
            size='mini'
            type='text'
            data-testid='product-document-collapse'
            aria-expanded
            onClick={() => setExpanded(false)}
          >
            {t('guid.product.documentCollapse')}
          </Button>
        </div>
      )}
    </section>
  );
};
export default DocumentCard;
