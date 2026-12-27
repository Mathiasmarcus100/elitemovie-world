import { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';

/** Every navigation starts at the top — otherwise clicking "See all →"
 *  mid-page lands on an unchanged-looking viewport and feels broken. */
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo({ top: 0, left: 0, behavior: 'auto' }); }, [pathname]);
  return null;
}
import { AuthProvider } from './lib/auth';
import { Navbar } from './components/layout/Navbar';
import { BackBar } from './components/layout/BackBar';
import { HorizontalNavBar } from './components/layout/HorizontalNavBar';
import { Footer } from './components/layout/Footer';
import { NotificationPopup } from './components/NotificationPopup';
import { Home } from './pages/Home';
import { Movies } from './pages/Movies';
import { MovieDetails } from './pages/MovieDetails';
import { Categories } from './pages/Categories';
import { Search } from './pages/Search';
import { MyList } from './pages/MyList';
import { WatchHistory } from './pages/WatchHistory';
import { Subscription } from './pages/Subscription';
import { Profile } from './pages/Profile';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { ResetPassword } from './pages/ResetPassword';
import { Admin } from './pages/Admin';
import { TvChannels } from './pages/TvChannels';
import { Football } from './pages/Football';
import { AdminMovieGate } from './components/auth/AdminMovieGate';
import { PwaInstallBanner } from './components/pwa/PwaInstallBanner';
import { PushNotificationPrompt } from './components/pwa/PushNotificationPrompt';
import { SocialFloatingPopup } from './components/layout/SocialFloatingPopup';
import { PaymentModalProvider } from './components/payment/PaymentModal';

export function App() {
  return (
    <AuthProvider>
      <Router>
        <PaymentModalProvider>
          <div className="min-h-screen flex flex-col bg-[#0a0a0c] text-white selection:bg-rose-600 selection:text-white">
          <ScrollToTop />
          <Navbar />
          <NotificationPopup />
          <PwaInstallBanner />
          <PushNotificationPrompt />
          <SocialFloatingPopup />
          <main className="flex-1 pb-24">
            <BackBar />
            <Routes>
              <Route path="/" element={<AdminMovieGate><Home /></AdminMovieGate>} />
              <Route path="/movies" element={<AdminMovieGate><Movies /></AdminMovieGate>} />
              <Route path="/movie/:id" element={<AdminMovieGate><MovieDetails /></AdminMovieGate>} />
              <Route path="/categories" element={<AdminMovieGate><Categories /></AdminMovieGate>} />
              <Route path="/search" element={<AdminMovieGate><Search /></AdminMovieGate>} />
              <Route path="/my-list" element={<AdminMovieGate><MyList /></AdminMovieGate>} />
              <Route path="/history" element={<AdminMovieGate><WatchHistory /></AdminMovieGate>} />
              <Route path="/tv-channels" element={<AdminMovieGate><TvChannels /></AdminMovieGate>} />
              <Route path="/football" element={<AdminMovieGate><Football /></AdminMovieGate>} />
              <Route path="/subscription" element={<Subscription />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/admin" element={<Admin />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
          <Footer />
          <HorizontalNavBar />
        </div>
        </PaymentModalProvider>
      </Router>
    </AuthProvider>
  );
}

export default App;
