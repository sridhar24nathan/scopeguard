import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { api } from './api.js';
import { Session, useSession } from './session.js';
import { Home, Pricing, Auth, Share } from './public.jsx';
import { Dashboard, Project } from './app.jsx';
import '@fontsource/outfit/300.css';
import '@fontsource/outfit/400.css';
import '@fontsource/outfit/500.css';
import '@fontsource/geist-mono/400.css';
import './styles.css';
import { ClientPage, Evidence } from './getpaid.jsx';
import { spotlight } from './effects.jsx';


function Header() {
  const { user, setUser } = useSession();
  const navigate = useNavigate();
  async function logout() {
    await api('/auth/logout', { method: 'POST' });
    setUser(null);
    navigate('/');
  }
  // Clear over the top of the page, frosted once the page scrolls.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <header className={scrolled ? 'scrolled' : ''}>
      <Link to="/" className="brand"><span className="mark" aria-hidden="true">S</span>ScopeGuard</Link>
      <nav className="center" aria-label="Main">
        <Link to="/">Home</Link>
        <Link to="/#how">How it works</Link>
        <Link to="/pricing">Pricing</Link>
        <Link to="/#faq">FAQ</Link>
      </nav>
      <nav aria-label="Account">
        {user ? (<><Link to="/app">Projects</Link><button className="link" onClick={logout}>Log out</button></>)
          : (<><Link to="/login">Log in</Link><Link to="/signup" className="button">Start free</Link></>)}
      </nav>
    </header>
  );
}

const Private = ({ children }) => {
  const { user } = useSession();
  return user ? children : <Navigate to="/login" replace />;
};

// A new key on each address replays the page entrance.
function Page({ children }) {
  const { pathname } = useLocation();
  // The home page has the dark teal hero behind the header; every other page is light.
  useEffect(() => { document.body.dataset.page = pathname === '/' ? 'home' : 'inner'; }, [pathname]);
  return <main key={pathname} onPointerMove={spotlight}>{children}</main>;
}

function App() {
  const [user, setUser] = useState(undefined);
  useEffect(() => { api('/me').then(setUser).catch(() => setUser(null)); }, []);
  const refresh = () => api('/me').then(setUser).catch(() => setUser(null));
  if (user === undefined) return <p className="loading">Loading… a sleeping server can take a moment.</p>;
  return (
    <Session.Provider value={{ user, setUser, refresh }}>
      <BrowserRouter>
        <Header />
        <Page>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/pricing" element={<Pricing />} />
            <Route path="/login" element={<Auth key="login" mode="login" />} />
            <Route path="/signup" element={<Auth key="signup" mode="signup" />} />
            <Route path="/share/:token" element={<Share />} />
            <Route path="/client/:token" element={<ClientPage />} />
            <Route path="/app/:id/evidence" element={<Private><Evidence /></Private>} />
            <Route path="/app" element={<Private><Dashboard /></Private>} />
            <Route path="/app/:id" element={<Private><Project /></Private>} />
            <Route path="*" element={<p>Page not found. <Link to="/">Go home</Link></p>} />
          </Routes>
        </Page>
      </BrowserRouter>
    </Session.Provider>
  );
}

createRoot(document.getElementById('root')).render(<App />);
