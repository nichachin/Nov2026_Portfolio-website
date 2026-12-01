import { Outlet, ScrollRestoration } from 'react-router-dom';
import Nav from './components/Nav';
import Footer from './components/Footer';
import IntroLoader from './components/IntroLoader';
import Cursor from './components/Cursor';

export default function App() {
  return (
    <>
      <IntroLoader />
      <Nav />
      <main>
        <Outlet />
      </main>
      <Footer />
      <ScrollRestoration />
      <Cursor />
    </>
  );
}
