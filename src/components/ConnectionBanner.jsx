import { WifiOff, RefreshCw } from 'lucide-react';
import { useData } from '../contexts/DataContext';

const HELP = {
  server: 'If you are running UniSphere on this computer, start both parts with "npm run dev:all" (not just "npm run dev"), then wait for "UniSphere Server … running".',
  database: 'Check your internet connection (Wi-Fi/mobile data, VPN, firewall or antivirus blocking Node.js). Nothing you saved is lost — it is stored in the database.',
  config: 'Add your Neon connection string as DATABASE_URL in the .env file and restart the server.',
  partial: 'Some parts of the page may be incomplete.',
};

/** Site-wide notice shown whenever the API or database can't be reached. Retries automatically. */
export default function ConnectionBanner() {
  const { loadError, loading, reload } = useData();
  if (!loadError) return null;
  return (
    <div role="alert" style={{ position: 'sticky', top: 0, zIndex: 900, background: 'var(--warning-bg)', borderBottom: '1px solid var(--warning-border)',
      padding: '10px 16px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', fontSize: 13, color: '#6b4a0d' }}>
      <WifiOff size={16} aria-hidden />
      <div style={{ flex: 1, minWidth: 240 }}>
        <strong>{loadError.message}</strong> {HELP[loadError.kind]}
        <span style={{ display: 'block', opacity: 0.8 }}>Retrying automatically every 10 seconds. Changes cannot be saved until the connection is back.</span>
      </div>
      <button className="btn btn-ghost btn-sm" onClick={reload} disabled={loading}>
        <RefreshCw size={13} /> {loading ? 'Checking…' : 'Retry now'}
      </button>
    </div>
  );
}
