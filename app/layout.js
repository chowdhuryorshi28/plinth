import "./globals.css";
import NavBar from "../components/NavBar";
import MobileBottomNav from "../components/MobileBottomNav";
import VerificationBanner from "../components/VerificationBanner";
import Footer from "../components/Footer";
import RegisterSW from "../components/RegisterSW";
import HelplineFeedbackWidget from "../components/HelplineFeedbackWidget";
import { PresenceProvider } from "../lib/presence";
import ThemeProvider from "../components/ThemeProvider";

export const metadata = {
  title: "Plinth — Architecture Project Marketplace",
  description: "Find the right person for your architecture project.",
};

// Inline script injected before first paint to avoid a flash of wrong theme
const themeScript = `(function(){try{var t=localStorage.getItem('plinth-theme');document.documentElement.setAttribute('data-theme',t==='light'?'light':'dark');}catch(e){}})();`;

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* No-flash theme init — runs synchronously before CSS paints */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="icon" href="/icons/icon-192.png" type="image/png" sizes="192x192" />
        <meta name="theme-color" content="#1E1E1E" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Plinth" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Architects+Daughter&family=Manrope:wght@400;500;600;700;800&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen flex flex-col font-sans">
        <ThemeProvider>
          <PresenceProvider>
            <NavBar />
            <VerificationBanner />
            <main className="flex-1 pb-24 md:pb-0">{children}</main>
            <Footer />
            <HelplineFeedbackWidget />
            <MobileBottomNav />
            <RegisterSW />
          </PresenceProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
