"use client";
import { useEffect, useState } from 'react';
import { Wifi, WifiOff } from 'lucide-react';

const CHECK_EVERY_MS = 10000;
const CHECK_TIMEOUT_MS = 5000;

/**
 * Connection indicator for the test screens, where fullscreen hides the computer's own icon.
 * The browser only knows whether it is joined to a network, not whether that network has
 * internet, so our own server is asked as well.
 */
export default function NetworkStatus({ className = '' }) {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const check = async () => {
      let reachable = false;
      if (navigator.onLine) {
        try {
          await fetch('/favicon.ico', {
            method: 'HEAD',
            cache: 'no-store',
            signal: AbortSignal.timeout(CHECK_TIMEOUT_MS)
          });
          reachable = true;
        } catch {
          /* unreachable */
        }
      }
      if (!cancelled) setOnline(reachable);
    };
    const goOffline = () => setOnline(false);

    check();
    const timer = setInterval(check, CHECK_EVERY_MS);
    window.addEventListener('online', check);
    window.addEventListener('offline', goOffline);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener('online', check);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  const Icon = online ? Wifi : WifiOff;
  return (
    <div
      role="status"
      title={online ? 'Connected to the internet' : 'No internet connection. Reconnect before you submit.'}
      className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-semibold ${
        online ? 'bg-green-50 border-green-200 text-green-700' : 'bg-red-50 border-red-300 text-red-700'
      } ${className}`}
    >
      <Icon className="w-4 h-4" />
      {online ? 'Online' : 'No internet'}
    </div>
  );
}
