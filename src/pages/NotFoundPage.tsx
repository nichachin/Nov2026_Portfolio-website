import { Link } from 'react-router-dom';
import useTitle from '../lib/useTitle';

export default function NotFoundPage() {
  useTitle('Page not found');
  return (
    <div className="page" style={{ minHeight: '50vh' }}>
      <h1 style={{ fontSize: 42, fontWeight: 500, marginBottom: 16 }}>This page tipped over.</h1>
      <p style={{ fontSize: 16 }}>
        It may have moved. <Link to="/projects" style={{ textDecoration: 'underline' }}>See all projects</Link> or{' '}
        <Link to="/" style={{ textDecoration: 'underline' }}>go home</Link>.
      </p>
    </div>
  );
}
