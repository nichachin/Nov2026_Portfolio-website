import { useEffect, useRef, useState, type FormEvent } from 'react';
import { cvFileName, site, socialLinks } from '../lib/content';
import Rise from './Rise';
import './Footer.css';

type Status = 'idle' | 'sending' | 'sent' | 'error';
type Field = 'email' | 'message';

const telHref = () => `tel:${site.phone.replace(/[^\d+]/g, '')}`;
const websiteHref = () => (/^https?:\/\//.test(site.website) ? site.website : `https://${site.website}`);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FORM_KEY = import.meta.env.VITE_WEB3FORMS_KEY as string | undefined;

function ArrowDown() {
  return (
    <svg width="11" height="11" viewBox="0 0 11 11" fill="none" aria-hidden="true">
      <path d="M5.5 0.5V10.5M1 6L5.5 10.5L10 6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ArrowUpRight() {
  return (
    <svg width="11" height="11" viewBox="0 0 11 11" fill="none" aria-hidden="true">
      <path d="M0.5 10.5L10.5 0.5M10.5 10.5V0.5H0.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function Footer() {
  const [from, setFrom] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [touched, setTouched] = useState<Record<Field, boolean>>({ email: false, message: false });
  const emailRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);

  const errors: Record<Field, string> = {
    email: !from.trim() ? 'Add your email so I can reply.' : !EMAIL_RE.test(from.trim()) ? 'That email doesn’t look quite right.' : '',
    message: !message.trim() ? 'Write a short message.' : '',
  };
  const show = (f: Field) => touched[f] && !!errors[f];

  // The message box starts one line tall (underline right under the text, like
  // the fields above) and grows a line at a time as you type, up to ~12 lines. It re-fits
  // when the layout width changes (e.g. rotating a phone).
  useEffect(() => {
    const el = messageRef.current;
    if (!el) return;
    const fit = () => {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight + 1, 320)}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [message]);

  // Messages go through Web3Forms (free), which emails them to you. Its access key is set as
  // VITE_WEB3FORMS_KEY in the Cloudflare Pages project. Without a key (or if sending fails,
  // e.g. running locally) the visitor's mail app opens with the message filled in instead.
  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (errors.email || errors.message) {
      setTouched({ email: true, message: true });
      (errors.email ? emailRef : messageRef).current?.focus();
      return;
    }
    setStatus('sending');
    try {
      if (!FORM_KEY) throw new Error('No form service set up');
      const res = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          access_key: FORM_KEY,
          subject: subject.trim() || 'New message from nichachi.co',
          from_name: 'nichachi.co contact form',
          email: from.trim(),
          message,
          botcheck: '',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { success?: boolean };
      if (!res.ok || !data.success) throw new Error(String(res.status));
      setStatus('sent');
      setSubject('');
      setMessage('');
      setTouched({ email: false, message: false });
    } catch {
      setStatus('error');
      const body = `${message}\n\n— ${from.trim()}`;
      const params = new URLSearchParams({ subject, body }).toString().replace(/\+/g, '%20');
      window.location.href = `mailto:${site.email}?${params}`;
    }
  }

  return (
    <footer className="footer">
      <div className="footer__inner">
        <div className="footer__about">
          <div className="footer__identity">
            <p className="footer__name">{site.name}</p>
            <address className="footer__contact">
              <a href={telHref()}>{site.phone}</a>
              <a href={`mailto:${site.email}`}>{site.email}</a>
              <a href={websiteHref()} target="_blank" rel="noreferrer">
                {site.website}
              </a>
            </address>
            {site.cv && (
              <a className="btn btn--inverse footer__cv" href={site.cv} download={cvFileName()}>
                <span className="btn__label">Download CV</span>
                <ArrowDown />
              </a>
            )}
          </div>
          <ul className="footer__socials">
            {socialLinks.map((s) => (
              <li key={s.label}>
                <a href={s.url} {...(s.external ? { target: '_blank', rel: 'noreferrer' } : {})}>
                  <span className="footer__social-label">{s.label}</span>
                  <ArrowUpRight />
                </a>
              </li>
            ))}
          </ul>
        </div>

        <form className="contact" name="contact" noValidate onSubmit={handleSubmit} aria-labelledby="contact-heading">
          <div className="contact__head">
            <Rise as="h2" id="contact-heading" className="footer__heading">
              Get in touch
            </Rise>
            <Rise as="p" className="contact__lede" delay={140}>
              A project, a role, or just a hello — drop me a line.
            </Rise>
          </div>

          <div className="contact__grid">
            <div className={`field${show('email') ? ' is-invalid' : ''}`}>
              <label htmlFor="contact-email">Email</label>
              <input
                ref={emailRef}
                id="contact-email"
                type="email"
                name="email"
                inputMode="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                aria-invalid={show('email')}
                aria-describedby={show('email') ? 'contact-email-error' : undefined}
                required
              />
              {show('email') && (
                <p className="field__error" id="contact-email-error">
                  {errors.email}
                </p>
              )}
            </div>

            <div className="field">
              <label htmlFor="contact-subject">
                Subject <span className="field__optional">(optional)</span>
              </label>
              <input
                id="contact-subject"
                type="text"
                name="subject"
                placeholder="What’s it about?"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </div>

            <div className={`field field--wide${show('message') ? ' is-invalid' : ''}`}>
              <label htmlFor="contact-message">Message</label>
              <textarea
                ref={messageRef}
                id="contact-message"
                name="message"
                rows={1}
                placeholder="Tell me a little about your project, timeline or question."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, message: true }))}
                aria-invalid={show('message')}
                aria-describedby={show('message') ? 'contact-message-error' : undefined}
                required
              />
              {show('message') && (
                <p className="field__error" id="contact-message-error">
                  {errors.message}
                </p>
              )}
            </div>
          </div>

          <div className="contact__actions">
            <button type="submit" className="btn btn--inverse footer__submit" disabled={status === 'sending'}>
              <span className="btn__label">{status === 'sending' ? 'Sending…' : 'Send message'}</span>
            </button>
            <p className="contact__status" role="status">
              {status === 'sent' && 'Thank you — your message is on its way. I’ll reply by email.'}
              {status === 'error' && 'Couldn’t send from here, so your email app is opening instead.'}
            </p>
          </div>
        </form>
      </div>
    </footer>
  );
}
