export type OfflineCacheStatus =
  | 'unsupported'
  | 'dev'
  | 'checking'
  | 'caching'
  | 'ready'
  | 'error';

export type DevicePlatform = 'ios' | 'android' | 'desktop';

export interface PwaState {
  status: OfflineCacheStatus;
  cached: number;
  total: number;
  online: boolean;
  platform: DevicePlatform;
  isStandalone: boolean;
  canPromptInstall: boolean;
  updateReady: boolean;
  storagePersisted: boolean | null;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function detectPlatform(): DevicePlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  ) {
    return 'ios';
  }
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(nav.standalone) ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches
  );
}

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let swRegistration: ServiceWorkerRegistration | null = null;
let initialized = false;

let state: PwaState = {
  status: typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? 'checking' : 'unsupported',
  cached: 0,
  total: 0,
  online: typeof navigator !== 'undefined' ? navigator.onLine : true,
  platform: detectPlatform(),
  isStandalone: detectStandalone(),
  canPromptInstall: false,
  updateReady: false,
  storagePersisted: null,
};

const listeners = new Set<() => void>();

function setState(patch: Partial<PwaState>): void {
  state = { ...state, ...patch };
  for (const fn of listeners) fn();
}

export function getPwaState(): PwaState {
  return state;
}

export function subscribePwaState(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function requestPersistentStorage(): Promise<void> {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      const granted = await navigator.storage.persist();
      setState({ storagePersisted: granted });
    }
  } catch {
    // Ignore unsupported storage persistence errors
  }
}

function postToWorker(msg: Record<string, unknown>): boolean {
  const target =
    navigator.serviceWorker?.controller ??
    swRegistration?.active ??
    swRegistration?.waiting ??
    swRegistration?.installing ??
    null;
  if (!target) return false;
  target.postMessage(msg);
  return true;
}

export function requestOfflineStatusCheck(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  postToWorker({ type: 'GET_OFFLINE_STATUS' });
}

export function triggerOfflineCacheVerify(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  setState({ status: 'caching' });
  const sent = postToWorker({ type: 'VERIFY_AND_CACHE' });
  if (!sent && swRegistration) {
    swRegistration.update().catch(() => {});
  }
}

export async function promptPwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredInstallPrompt) return 'unavailable';
  const promptEvt = deferredInstallPrompt;
  deferredInstallPrompt = null;
  setState({ canPromptInstall: false });
  await promptEvt.prompt();
  const choice = await promptEvt.userChoice;
  if (choice.outcome === 'accepted') {
    setState({ isStandalone: true });
  }
  return choice.outcome;
}

export function applyPwaUpdate(): void {
  window.location.reload();
}

export function initPwa(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  window.addEventListener('online', () => {
    setState({ online: true });
    if (swRegistration) {
      swRegistration.update().catch(() => {});
    }
  });
  window.addEventListener('offline', () => {
    setState({ online: false });
  });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e as BeforeInstallPromptEvent;
    setState({ canPromptInstall: true });
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    setState({ canPromptInstall: false, isStandalone: true });
  });

  const standaloneMedia = window.matchMedia('(display-mode: standalone)');
  if (typeof standaloneMedia.addEventListener === 'function') {
    standaloneMedia.addEventListener('change', (evt) => {
      setState({ isStandalone: evt.matches || detectStandalone() });
    });
  }

  if (!('serviceWorker' in navigator)) {
    setState({ status: 'unsupported' });
    return;
  }

  if (!import.meta.env.PROD) {
    setState({ status: 'dev' });
    return;
  }

  const hadInitialController = Boolean(navigator.serviceWorker.controller);

  navigator.serviceWorker.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || typeof data !== 'object') return;

    if (data.type === 'OFFLINE_PROGRESS') {
      const cached = Number(data.cached) || 0;
      const total = Number(data.total) || 0;
      const done = total > 0 && cached >= total;
      setState({
        status: done ? 'ready' : 'caching',
        cached,
        total,
      });
      if (done) requestPersistentStorage();
    } else if (data.type === 'OFFLINE_READY' || data.type === 'OFFLINE_STATUS') {
      const cached = Number(data.cached) || 0;
      const total = Number(data.total) || 0;
      const ready = Boolean(data.ready) || (total > 0 && cached >= total);
      setState({
        status: ready ? 'ready' : state.online ? 'caching' : 'error',
        cached,
        total,
      });
      if (ready) requestPersistentStorage();
    }
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadInitialController) {
      setState({ updateReady: true });
    }
    requestOfflineStatusCheck();
  });

  const registerSw = async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      swRegistration = reg;

      const watchWorker = (worker: ServiceWorker | null) => {
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'activated') {
            requestOfflineStatusCheck();
          }
        });
      };

      watchWorker(reg.installing);
      reg.addEventListener('updatefound', () => {
        setState({ status: 'caching' });
        watchWorker(reg.installing);
      });

      if (reg.active) {
        reg.active.postMessage({ type: 'GET_OFFLINE_STATUS' });
      }
    } catch {
      setState({ status: 'error' });
    }
  };

  // Register after initial load so SW precaching never delays first paint
  if (document.readyState === 'complete') {
    registerSw();
  } else {
    window.addEventListener('load', () => {
      registerSw();
    }, { once: true });
  }
}
