import { matchRoute, usePath } from '../lib/router';
import { Home } from './Home';
import { ListPage, NotFound } from './ListPage';

export function App() {
  const route = matchRoute(usePath());
  if (route.name === 'home') return <Home />;
  if (route.name === 'list') return <ListPage key={route.key} listKey={route.key} />;
  return <NotFound />;
}
