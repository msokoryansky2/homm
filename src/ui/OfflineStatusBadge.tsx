import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, RefreshCw, Smartphone, WifiOff, X } from 'lucide-react';
import {
  applyPwaUpdate,
  getPwaState,
  promptPwaInstall,
  PwaState,
  subscribePwaState,
  triggerOfflineCacheVerify,
} from '../engine/pwa';

export const OfflineStatusBadge: React.FC = () => {
  const [pwa, setPwa] = useState<PwaState>(() => getPwaState());
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    return subscribePwaState(() => setPwa(getPwaState()));
  }, []);

  if (pwa.status === 'unsupported') return null;

  const pct = pwa.total > 0 ? Math.min(100, Math.round((pwa.cached / pwa.total) * 100)) : 0;

  let badgeLabel = 'Offline Setup';
  let accentColor = '#e6c57a';
  let icon: React.ReactNode = <Smartphone size={13} />;

  if (pwa.updateReady) {
    badgeLabel = 'Update Ready';
    accentColor = '#7dd3fc';
    icon = <RefreshCw size={13} />;
  } else if (pwa.status === 'dev') {
    badgeLabel = 'Offline App (Prod Build)';
    accentColor = 'rgba(235, 217, 178, 0.72)';
    icon = <Smartphone size={13} />;
  } else if (pwa.status === 'caching' || pwa.status === 'checking') {
    badgeLabel = pwa.total > 0 ? `Caching Offline ${pct}%` : 'Preparing Offline…';
    accentColor = '#fde047';
    icon = <Download size={13} />;
  } else if (pwa.status === 'ready') {
    if (!pwa.online) {
      badgeLabel = 'Playing Offline';
      accentColor = '#4ade80';
      icon = <WifiOff size={13} />;
    } else if (pwa.canPromptInstall && !pwa.isStandalone) {
      badgeLabel = 'Offline Ready · Install';
      accentColor = '#4ade80';
      icon = <Download size={13} />;
    } else {
      badgeLabel = 'Offline Ready';
      accentColor = '#4ade80';
      icon = <CheckCircle2 size={13} />;
    }
  } else if (pwa.status === 'error') {
    badgeLabel = pwa.online ? 'Offline Retry' : 'Offline';
    accentColor = '#fca5a5';
    icon = <WifiOff size={13} />;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (pwa.updateReady) {
            applyPwaUpdate();
          } else {
            setModalOpen(true);
          }
        }}
        title="Offline & Tablet/Phone App Status"
        className="font-heading"
        style={{
          position: 'fixed',
          bottom: 10,
          left: 16,
          zIndex: 6,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: '5px 10px',
          borderRadius: 999,
          border: '1px solid rgba(207, 160, 66, 0.45)',
          background: 'rgba(20, 13, 8, 0.76)',
          backdropFilter: 'blur(4px)',
          color: accentColor,
          fontSize: 11,
          letterSpacing: '0.06em',
          cursor: 'pointer',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.65)',
        }}
      >
        {icon}
        <span>{badgeLabel}</span>
      </button>

      {modalOpen && (
        <div
          onClick={() => setModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            background: 'rgba(8, 5, 3, 0.78)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            className="hmm-panel"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(500px, 94vw)',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '20px 22px',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              color: '#f8edd6',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div className="font-heading" style={{ fontSize: 18, color: '#fde047', letterSpacing: '0.06em' }}>
                Play Offline on Tablet &amp; Phone
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close"
                style={{
                  background: 'transparent',
                  border: '1px solid rgba(207, 160, 66, 0.4)',
                  borderRadius: 6,
                  color: '#f8edd6',
                  padding: 4,
                  cursor: 'pointer',
                  display: 'inline-flex',
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Live Offline Cache Status */}
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 6,
                background: 'rgba(12, 8, 5, 0.65)',
                border: '1px solid rgba(207, 160, 66, 0.35)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 14 }}>
                <span style={{ color: '#cbb793' }}>Offline Cache</span>
                <span style={{ color: accentColor, fontWeight: 700 }}>
                  {pwa.status === 'ready'
                    ? `Ready (${pwa.cached}/${pwa.total} files)`
                    : pwa.status === 'caching' || pwa.status === 'checking'
                    ? `Caching… ${pwa.cached}/${pwa.total || '?'} (${pct}%)`
                    : pwa.status === 'dev'
                    ? 'Active in production build'
                    : 'Incomplete — connect to Wi-Fi'}
                </span>
              </div>

              {pwa.total > 0 && (
                <div
                  style={{
                    width: '100%',
                    height: 6,
                    borderRadius: 999,
                    background: 'rgba(255,255,255,0.1)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${pct}%`,
                      height: '100%',
                      background: pwa.status === 'ready' ? '#22c55e' : '#eab308',
                      transition: 'width 0.25s ease',
                    }}
                  />
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: '#cbb793' }}>
                <span>Connection: {pwa.online ? 'Online' : 'Offline (Airplane Mode)'}</span>
                <span>Mode: {pwa.isStandalone ? 'Installed App' : 'Browser Tab'}</span>
              </div>
            </div>

            {/* Direct Install CTA when Chrome / Samsung Internet exposes beforeinstallprompt */}
            {pwa.canPromptInstall && !pwa.isStandalone && (
              <button
                type="button"
                className="hmm-btn"
                onClick={() => {
                  promptPwaInstall();
                }}
                style={{ width: '100%' }}
              >
                <Download size={16} />
                Install App to Home Screen
              </button>
            )}

            {/* Platform Instructions */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14, lineHeight: 1.45 }}>
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 6,
                  background:
                    pwa.platform === 'android'
                      ? 'rgba(234, 179, 8, 0.12)'
                      : 'rgba(255, 255, 255, 0.04)',
                  border:
                    pwa.platform === 'android'
                      ? '1px solid rgba(234, 179, 8, 0.45)'
                      : '1px solid rgba(255, 255, 255, 0.1)',
                }}
              >
                <div className="font-heading" style={{ fontSize: 13, color: '#fde047', marginBottom: 4 }}>
                  Samsung Tablet / Android (Chrome)
                </div>
                <div>
                  1. Open this page in <strong>Chrome</strong> on Wi-Fi and wait for <strong>Offline Ready</strong>.<br />
                  2. Tap the menu (<strong>⋮</strong>) → <strong>Install app</strong> (or tap the Install button above).<br />
                  3. Launch from your Home Screen or App Drawer — works completely offline in Airplane Mode.
                </div>
              </div>

              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 6,
                  background:
                    pwa.platform === 'ios'
                      ? 'rgba(234, 179, 8, 0.12)'
                      : 'rgba(255, 255, 255, 0.04)',
                  border:
                    pwa.platform === 'ios'
                      ? '1px solid rgba(234, 179, 8, 0.45)'
                      : '1px solid rgba(255, 255, 255, 0.1)',
                }}
              >
                <div className="font-heading" style={{ fontSize: 13, color: '#fde047', marginBottom: 4 }}>
                  iPhone / iPad (Safari)
                </div>
                <div>
                  1. Open this page in <strong>Safari</strong> on Wi-Fi, tap <strong>Share</strong> → <strong>Add to Home Screen</strong>.<br />
                  2. Open the newly created <strong>Home Screen icon once on Wi-Fi</strong> until this badge shows <strong>Offline Ready</strong> (iOS keeps Home Screen app cache separate from Safari).
                </div>
              </div>

              <div style={{ fontSize: 12, color: '#cbb793' }}>
                Tip: Before your flight, toggle <strong>Airplane Mode</strong> on and launch the app icon once to confirm everything loads cleanly. Avoid clearing browser site data before traveling.
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              {pwa.online && pwa.status !== 'dev' && (
                <button
                  type="button"
                  className="hmm-btn"
                  onClick={() => triggerOfflineCacheVerify()}
                  style={{ fontSize: 14, padding: '7px 12px' }}
                >
                  <RefreshCw size={14} />
                  Verify Cache
                </button>
              )}
              <button
                type="button"
                className="hmm-btn"
                onClick={() => setModalOpen(false)}
                style={{ fontSize: 14, padding: '7px 16px', marginLeft: 'auto' }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
