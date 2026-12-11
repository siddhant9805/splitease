import { useAuth } from '../AuthContext.jsx';

export default function Home() {
  const { user, logout } = useAuth();
  return (
    <div className="card">
      <h1>Welcome, {user.name}!</h1>
      <p>{user.email}</p>
      <button onClick={logout}>Logout</button>
    </div>
  );
}