import { Outlet, ScrollRestoration } from 'react-router-dom';
import Nav from './components/Nav';
import Footer from './components/Footer';
import IntroLoader from './components/IntroLoader';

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
    </>
  );
}
