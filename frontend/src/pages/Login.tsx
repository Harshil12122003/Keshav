import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Lock, User, ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';

export function Login() {
  const { admin, loading, login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loading && admin) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(username, password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-cream-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-cream-200 shadow-sm overflow-hidden">
        <div className="bg-cream-100/70 border-b border-cream-200 px-6 py-6 text-center">
          <div className="mx-auto h-16 w-16 rounded-2xl bg-white border border-cream-200 flex items-center justify-center p-1.5 shadow-sm mb-3">
            <img
              src="/baps-logo.png"
              alt="Keshavpark Sabha Logo"
              className="h-full w-full object-contain"
            />
          </div>
          <h1 className="text-xl font-bold text-charcoal-900">Keshavpark Sabha</h1>
          <p className="text-sm text-charcoal-700 mt-0.5">Admin Attendance Management System</p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="flex items-center gap-2 text-xs text-saffron-700 bg-saffron-50 border border-saffron-200 rounded-xl px-3.5 py-2.5">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>Authorized Administrator Access Only</span>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="username" className="block text-sm font-medium text-charcoal-800 mb-1.5">
              Username or Email
            </label>
            <div className="relative">
              <User className="h-4 w-4 text-charcoal-700/50 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <Input
                id="username"
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin@baps.org"
                className="pl-10"
              />
            </div>
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-charcoal-800 mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-charcoal-700/50 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <Input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter admin password"
                className="pl-10"
              />
            </div>
          </div>

          <Button type="submit" loading={submitting} className="w-full py-2.5">
            Sign In to Admin Portal
          </Button>
        </form>
      </div>

      <p className="mt-6 text-xs text-charcoal-700/60 text-center">
        Jai Swaminarayan • Internal Administration Portal
      </p>
    </div>
  );
}
