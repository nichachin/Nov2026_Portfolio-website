import { useState, type FormEvent } from 'react';
import line1 from '../assets/footer/line-1.svg';
import line2 from '../assets/footer/line-2.svg';
import line3 from '../assets/footer/line-3.svg';
import arrowUpRight from '../assets/footer/arrow-up-right.svg';
import { site } from '../lib/content';
import './Footer.css';

type Status = 'idle' | 'sending' | 'sent' | 'error';

const telHref = `tel:${site.phone.replace(/[^\d+]/g, '')}`;
const websiteHref = /^https?:\/\//.test(site.website) ? site.website : `https://${site.website}`;

export default function Footer() {
  const [from, setFrom] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<Status>('idle');

  // Netlify Forms stores every message in the Netlify dashboard and emails it
  // to you. If that fails (e.g. running locally) fall back to the mail app.
  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setStatus('sending');
    try {
      const res = await fetch('/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ 'form-name': 'contact', email: from, subject, message }).toString(),
      });
      if (!res.ok) throw new Error(String(res.status));
      setStatus('sent');
      setFrom('');
      setSubject('');
      setMessage('');
    } catch {
      setStatus('error');
      const body = from ? `${message}\n\n— ${from}` : message;
      const params = new URLSearchParams({ subject, body }).toString().replace(/\+/g, '%20');
      window.location.href = `mailto:${site.email}?${params}`;
    }
  }

  return (
    <footer className="footer" data-nav-theme="dark">
      <div className="footer__inner">
        <div className="footer__about">
          <div className="footer__identity">
            <p className="footer__name">{site.name}</p>
            <address className="footer__contact">
              <a href={telHref}>{site.phone}</a>
              <a href={`mailto:${site.email}`}>{site.email}</a>
              <a href={websiteHref} target="_blank" rel="noreferrer">
                {site.website}
              </a>
            </address>
          </div>
          <ul className="footer__socials">
            {site.socials.map((s) => (
              <li key={s.label}>
                {s.url ? (
                  <a href={s.url} target={s.url.startsWith('http') ? '_blank' : undefined} rel="noreferrer">
                    {s.label}
                  </a>
                ) : (
                  <span>{s.label}</span>
                )}
              </li>
            ))}
          </ul>
        </div>

        <form className="footer__form" name="contact" onSubmit={handleSubmit}>
          <p className="footer__heading">Get in touch</p>

          <div className="footer__fields">
            <div className="footer__field-row">
              <label className="footer__field">
                <span>Mail</span>
                <input
                  type="email"
                  name="email"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  autoComplete="email"
                  required
                />
                <img className="footer__line" src={line1} alt="" />
              </label>
              <label className="footer__field">
                <span>Subject</span>
                <input type="text" name="subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
                <img className="footer__line" src={line2} alt="" />
              </label>
            </div>
            <label className="footer__field">
              <span>Message</span>
              <textarea rows={1} name="message" value={message} onChange={(e) => setMessage(e.target.value)} required />
              <img className="footer__line" src={line3} alt="" />
            </label>
          </div>

          <div className="footer__actions">
            <button type="submit" className="footer__submit" disabled={status === 'sending'}>
              <span>{status === 'sending' ? 'Sending…' : 'Submit'}</span>
              <span className="footer__submit-icon" aria-hidden="true">
                <img src={arrowUpRight} alt="" width={11} height={11} />
              </span>
            </button>
            <p className="footer__status" role="status">
              {status === 'sent' && 'Thank you — your message has been sent.'}
            </p>
          </div>
        </form>
      </div>
    </footer>
  );
}
