import { Link, Outlet } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';

export default function Layout() {
  const { user, logout } = useAuth();
  return (
    <>
      <nav className="navbar">
        <Link to="/" className="brand">SplitEase</Link>
        <div>
          <span>{user.name}</span>
          <button className="link-btn" onClick={logout}>Logout</button>
        </div>
      </nav>
      <main className="container">
        <Outlet />
      </main>
    </>
  );
}