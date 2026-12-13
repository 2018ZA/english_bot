import { AppSession, Tracker } from '../analytics/tracker';
import { initData, platform } from '../telegram/webapp';
import { ApiClient } from './client';

/** Единые экземпляры на время работы приложения. */
export const appSession = new AppSession();

export const api = new ApiClient({
  initData,
  appSessionId: () => appSession.id,
  platform,
});

export const tracker = new Tracker(
  {
    send: (events) => api.post('/events', { events }).then(() => undefined),
    beacon: (events) => api.beacon('/events', { events }),
  },
  appSession,
);
