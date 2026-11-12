import Landing from '../components/Landing';
import SelectedProjects from '../components/SelectedProjects';
import useTitle from '../lib/useTitle';

export default function HomePage() {
  useTitle();
  return (
    <>
      <Landing />
      <SelectedProjects />
    </>
  );
}
