import {
  Fragment,
  cloneElement,
  createElement,
  isValidElement,
  useEffect,
  useLayoutEffect,
  useRef,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { onIntroDone, prefersReducedMotion } from '../lib/intro';
import './Rise.css';

/*
 * Text that rises into view, line by line (after benditomockup.com): every word
 * sits in a clipping mask and slides up out of it when the text scrolls into
 * view; each line follows the one above a beat later. Lines are worked out from
 * the actual layout, so it follows the text however it wraps.
 *
 *   <Rise as="h1" className="project__title">{title}</Rise>
 *
 * Children can be text and simple elements (<strong>, <span> …) — their text is
 * split too. Waits for the logo intro on first load; static with reduced motion.
 */
type Props = HTMLAttributes<HTMLElement> & {
  as?: keyof JSX.IntrinsicElements;
  /** extra wait before the first line, ms */
  delay?: number;
  children: ReactNode;
};

const LINE_STAGGER = 90; // ms between lines

/** Wrap every word of the text in children in a mask + word span. */
function split(node: ReactNode, key = 'w'): ReactNode {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node)
      .split(/(\s+)/)
      .map((part, i) =>
        !part ? null : /^\s+$/.test(part) ? (
          part
        ) : (
          <span className="rise__mask" key={`${key}-${i}`}>
            <span className="rise__word">{part}</span>
          </span>
        ),
      );
  }
  if (Array.isArray(node)) return node.map((n, i) => <Fragment key={`${key}.${i}`}>{split(n, `${key}.${i}`)}</Fragment>);
  if (isValidElement<{ children?: ReactNode }>(node) && node.props.children != null) {
    return cloneElement(node, undefined, split(node.props.children, key));
  }
  return node;
}

export default function Rise({ as = 'div', delay = 0, className, style, children, ...rest }: Props) {
  const ref = useRef<HTMLElement>(null);

  // Number the lines: words whose tops line up share a line.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const number = () => {
      let line = -1;
      let top = -Infinity;
      el.querySelectorAll<HTMLElement>('.rise__mask').forEach((m) => {
        const t = m.offsetTop;
        if (t > top + 2) {
          line++;
          top = t;
        }
        m.style.setProperty('--line', String(line));
      });
    };
    number();
    const ro = new ResizeObserver(number);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children]);

  // Rise once it's on screen (and the intro has finished).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion()) {
      el.classList.add('is-risen');
      return;
    }
    let io: IntersectionObserver | undefined;
    const off = onIntroDone(() => {
      io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            el.classList.add('is-risen');
            io?.disconnect();
          }
        },
        { rootMargin: '0px 0px -6% 0px' },
      );
      io.observe(el);
    });
    return () => {
      off();
      io?.disconnect();
    };
  }, []);

  return createElement(
    as,
    {
      ...rest,
      ref,
      className: `rise${className ? ' ' + className : ''}`,
      style: { ...style, ['--rise-delay' as string]: `${delay}ms`, ['--rise-stagger' as string]: `${LINE_STAGGER}ms` },
    },
    split(children),
  );
}
