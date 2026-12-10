
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import campusShareApi from '../api/campusShareApi';

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);

    try {
      const response = await campusShareApi.post('/auth/login', {
        email,
        password,
      });

      const token = response.data.token;
      const student = response.data.student;

      if (!token || !student || !student.role) {
        throw new Error('The server did not return complete login information.');
      }

      localStorage.setItem('campusshare_token', token);
      localStorage.setItem('campusshare_role', student.role);
      localStorage.setItem('campusshare_name', student.name);

      navigate('/', { replace: true });
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          'Login failed. Please check your email and password.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={handleSubmit}>
        <div className="brand-icon">C</div>
        <h1>Welcome to CampusShare</h1>
        <p>Sign in to manage your project kits and reservations.</p>

        <label htmlFor="email">Email address</label>
        <input
          id="email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          required
        />

        <label htmlFor="password">Password</label>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Enter your password"
          autoComplete="current-password"
          required
        />

        {error && <p className="login-error">{error}</p>}

        <button type="submit" disabled={loading}>
          {loading ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}

export default Login;
