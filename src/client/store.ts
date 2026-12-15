import { create } from 'zustand';
import { io, type Socket } from 'socket.io-client';
import type {
  Achievement,
  ChatMessage,
  ClientToServerEvents,
  HintView,
  PlayerEntry,
  Profile,
  RoomSummary,
  RoomView,
  ServerToClientEvents
} from '../shared/protocol';
import type { BotLevel, Call, Card, ScoringMode, Seat } from '../engine/types';
import type { SeatKind } from '../shared/protocol';
import { configureAuth, currentSession, onAuthChange } from './auth';
import { currentLang } from './i18n';
import { localizeError } from './errors';

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
export type ConnectionState = 'idle' | 'connecting' | 'online' | 'offline';

export interface AppConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  accountsEnabled: boolean;
  version: string;
}

export interface Toast {
  id: string;
  kind: 'info' | 'success' | 'error';
  text: string;
  actionLabel?: string;
  action?: () => void;
}

interface CreateRoomInput {
  name: string;
  visibility: 'public' | 'private';
  scoringMode: ScoringMode;
  botLevel: BotLevel;
  seats: Record<Seat, SeatKind>;
  solo?: boolean;
}

interface AppStore {
  config: AppConfig | null;
  booted: boolean;
  connection: ConnectionState;
  rooms: RoomSummary[];
  room: RoomView | null;
  profile: Profile | null;
  token: string | null;
  authStatus: 'guest' | 'account';
  guestKey: string;
  displayName: string;
  players: PlayerEntry[];
  playersError: string | null;
  hint: HintView | null;
  hintLoading: boolean;
  toast: Toast | null;
  invite: { fromName: string; code: string; roomName: string } | null;
  authDialog: 'signin' | 'signup' | null;

  bootstrap: () => Promise<void>;
  connect: () => void;
  disconnect: () => void;
  setDisplayName: (name: string) => Promise<boolean>;
  setAuthDialog: (mode: 'signin' | 'signup' | null) => void;
  setToken: (token: string | null) => Promise<void>;
  setProfile: (profile: Profile | null) => void;
  refreshProfile: () => Promise<void>;
  refreshPlayers: () => Promise<void>;
  setHint: (hint: HintView | null) => void;
  notify: (text: string, kind?: Toast['kind'], actionLabel?: string, action?: () => void) => void;
  dismissToast: () => void;
  dismissInvite: () => void;

  createRoom: (input: CreateRoomInput) => Promise<string | null>;
  joinRoom: (code: string, spectator?: boolean) => Promise<boolean>;
  leaveRoom: () => void;
  takeSeat: (seat: Seat) => Promise<void>;
  configureSeat: (seat: Seat, kind: SeatKind, level?: BotLevel) => Promise<void>;
  startRoom: () => Promise<boolean>;
  rematch: () => Promise<void>;
  nextBoard: () => void;
  call: (call: Call) => Promise<boolean>;
  playCard: (card: Card) => Promise<boolean>;
  undoPlay: () => Promise<boolean>;
  respondUndo: (accept: boolean) => Promise<boolean>;
  claim: (tricks: number) => Promise<void>;
  respondClaim: (accept: boolean) => Promise<boolean>;
  concede: () => Promise<void>;
  sendChat: (text: string, emote?: boolean) => void;
  requestHint: () => Promise<void>;
  invitePlayer: (playerId: string, code: string) => Promise<void>;
}

function guestKey(): string {
  const stored = localStorage.getItem('bridge.guestKey');
  if (stored && /^[A-Za-z0-9_-]{8,64}$/.test(stored)) {
    localStorage.setItem('bridge.guestKey', stored);
    return stored;
  }
  const created = `guest_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
  localStorage.setItem('bridge.guestKey', created);
  return created;
}

function guestName(): string {
  const stored = localStorage.getItem('bridge.name');
  if (stored) {
    localStorage.setItem('bridge.name', stored);
    return stored;
  }
  const created = `Guest ${Math.floor(1000 + Math.random() * 8999)}`;
  localStorage.setItem('bridge.name', created);
  return created;
}

let socket: TypedSocket | null = null;

function getSocket(): TypedSocket | null {
  return socket;
}

function ackPromise<T>(event: string, payload?: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!socket || !socket.connected) return reject(new Error('Not connected.'));
    const timer = setTimeout(() => reject(new Error('The server did not respond.')), 12_000);
    const done = (result: T) => {
      clearTimeout(timer);
      resolve(result);
    };
    if (payload === undefined) {
      (socket.emit as unknown as (event: string, callback: (result: T) => void) => void)(event, done);
    } else {
      (socket.emit as unknown as (event: string, payload: unknown, callback: (result: T) => void) => void)(event, payload, done);
    }
  });
}

export const useApp = create<AppStore>((set, get) => {
  const notify = (text: string, kind: Toast['kind'] = 'info', actionLabel?: string, action?: () => void) => {
    const shown = kind === 'error' ? localizeError(text, currentLang()) : text;
    const id = Math.random().toString(36).slice(2);
    set({ toast: { id, kind, text: shown, actionLabel, action } });
    window.setTimeout(() => {
      if (get().toast?.id === id) set({ toast: null });
    }, 5200);
  };

  const fetchJson = async <T,>(path: string, options: RequestInit = {}): Promise<T> => {
    const token = get().token;
    const response = await fetch(path, {
      ...options,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(options.headers ?? {})
      }
    });
    const data = (await response.json().catch(() => ({}))) as T & { error?: string };
    if (!response.ok) throw new Error(data.error ?? 'Request failed.');
    return data;
  };

  let authInitialized = false;
  let lastUserId: string | null = null;

  const prepareAuth = async (config: AppConfig): Promise<void> => {
    const client = configureAuth(config.supabaseUrl, config.supabaseAnonKey);
    if (!client || authInitialized) return;
    authInitialized = true;
    const session = await currentSession();
    lastUserId = session?.user.id ?? null;
    if (session) {
      set({ token: session.access_token, authStatus: 'account' });
      try {
        const data = await fetchJson<{ profile: Profile }>('/api/me');
        set({ profile: data.profile, displayName: data.profile.displayName });
      } catch {
        // The token may be stale; onAuthStateChange will retry after refresh.
      }
      // A delayed config retry can restore the session after the socket has
      // already connected as a guest. Re-handshake so the seat and name follow
      // the account identity.
      if (socket) connect();
    }
    onAuthChange(async (sessionValue) => {
      const token = sessionValue?.access_token ?? null;
      const userId = sessionValue?.user.id ?? null;
      const identityChanged = userId !== lastUserId;
      lastUserId = userId;
      set({ token, authStatus: token ? 'account' : 'guest' });
      if (token) {
        try {
          const data = await fetchJson<{ profile: Profile }>('/api/me');
          set({ profile: data.profile, displayName: data.profile.displayName });
        } catch {
          set({ profile: null });
        }
      } else {
        set({ profile: null });
      }
      // A token refresh for the same account must keep the socket (and its
      // seat) alive; only an actual identity switch needs a new handshake.
      if (identityChanged) connect();
      void get().refreshPlayers();
    });
  };

  const loadConfig = async (): Promise<AppConfig | null> => {
    try {
      const config = await fetchJson<AppConfig>('/api/config');
      set({ config });
      await prepareAuth(config);
      return config;
    } catch {
      return null;
    }
  };

  const connect = () => {
    if (socket) {
      socket.disconnect();
      socket = null;
    }
    set({ connection: 'connecting' });
    const instance: TypedSocket = io({
      autoConnect: true,
      auth: (cb) => {
        const state = get();
        cb({ token: state.token ?? undefined, guestKey: state.guestKey, displayName: state.displayName });
      },
      reconnection: true,
      reconnectionDelay: 600,
      reconnectionDelayMax: 4000
    });

    instance.on('connect', () => {
      set({ connection: 'online' });
      // A transient /api/config failure must not disable accounts for the
      // whole session. Retry once the server is reachable again.
      if (!get().config) void loadConfig();
      // Socket.IO reconnects with a new socket id. Rejoin the room the store
      // still holds so the server can reattach the reserved seat.
      const currentRoom = get().room;
      if (!currentRoom) return;
      instance.emit(
        'room:join',
        {
          code: currentRoom.code,
          // A spectator must stay a spectator after a reconnect; otherwise an
          // open seat would silently turn the watcher into a player.
          spectator: currentRoom.yourSeat === 'spectator'
        },
        (result: { ok: true; code: string } | { ok: false; error: string }) => {
          if (!result.ok && get().room?.code === currentRoom.code) set({ room: null });
        }
      );
    });
    instance.on('disconnect', () => {
      set({ connection: 'offline' });
    });
    instance.on('connect_error', () => {
      set({ connection: 'offline' });
    });
    instance.on('room:view', (view) => {
      set({ room: view, hint: null });
    });
    instance.on('room:list', (rooms) => set({ rooms }));
    instance.on('room:left', () => set({ room: null }));
    instance.on('room:error', ({ message }) => notify(message, 'error'));
    instance.on('chat:message', (message: ChatMessage) => {
      const room = get().room;
      if (!room) return;
      if (room.chat.some((entry) => entry.id === message.id)) return;
      set({ room: { ...room, chat: [...room.chat, message].slice(-80) } });
    });
    instance.on('presence:update', ({ players }) => set({ players, playersError: null }));
    instance.on('profile:update', (profile) => set({ profile }));
    instance.on('achievement:earned', (achievement: Achievement) => {
      const isPl = document.documentElement.lang === 'pl';
      notify(`${isPl ? achievement.namePl : achievement.name} — ${isPl ? achievement.descriptionPl : achievement.description}`, 'success');
    });
    instance.on('invite:received', (invite) => set({ invite }));
    instance.on('server:notice', ({ text, textPl }) => {
      notify(document.documentElement.lang === 'pl' ? textPl : text);
    });
    socket = instance;
  };

  return {
    config: null,
    booted: false,
    connection: 'idle',
    rooms: [],
    room: null,
    profile: null,
    token: null,
    authStatus: 'guest',
    guestKey: guestKey(),
    displayName: guestName(),
    players: [],
    playersError: null,
    hint: null,
    hintLoading: false,
    toast: null,
    invite: null,
    authDialog: null,

    bootstrap: async () => {
      if (get().booted) return;
      await loadConfig();
      set({ booted: true });
      connect();
      void get().refreshPlayers();
    },

    connect,
    disconnect: () => {
      socket?.disconnect();
      socket = null;
      set({ connection: 'offline' });
    },
    setDisplayName: async (name) => {
      const clean = name.trim().replace(/\s+/g, ' ').slice(0, 28) || 'Guest';
      const previous = get().displayName;
      localStorage.setItem('bridge.name', clean);
      set({ displayName: clean });
      const current = socket;
      if (current) {
        const applyAuth = (nextName: string) => {
          current.auth = ((cb: (data: { token?: string; guestKey: string; displayName: string }) => void) => {
            cb({ token: get().token ?? undefined, guestKey: get().guestKey, displayName: nextName });
          }) as never;
        };
        applyAuth(clean);
        if (current.connected) {
          try {
            const result = await ackPromise<{ ok: boolean; error?: string }>('profile:rename', { displayName: clean });
            if (!result.ok) {
              localStorage.setItem('bridge.name', previous);
              set({ displayName: previous });
              applyAuth(previous);
              notify(result.error ?? 'Could not change the display name.', 'error');
              return false;
            }
          } catch (error) {
            localStorage.setItem('bridge.name', previous);
            set({ displayName: previous });
            applyAuth(previous);
            notify(error instanceof Error ? error.message : 'Could not change the display name.', 'error');
            return false;
          }
        }
      }
      return true;
    },
    setAuthDialog: (mode) => set({ authDialog: mode }),
    setToken: async (token) => {
      set({ token, authStatus: token ? 'account' : 'guest' });
      if (token) await get().refreshProfile();
      void get().refreshPlayers();
    },
    setProfile: (profile) => set({ profile }),
    refreshProfile: async () => {
      if (!get().token) return;
      try {
        const data = await fetchJson<{ profile: Profile }>('/api/me');
        set({ profile: data.profile, displayName: data.profile.displayName });
      } catch {
        // Ignore.
      }
    },
    refreshPlayers: async () => {
      try {
        const data = await fetchJson<{ players?: PlayerEntry[] }>('/api/players');
        set({ players: data.players ?? [], playersError: null });
      } catch (error) {
        // Presence updates over the socket will fill the list when available.
        set({ playersError: error instanceof Error ? error.message : 'Could not load the player directory.' });
      }
    },
    setHint: (hint) => set({ hint }),
    notify,
    dismissToast: () => set({ toast: null }),
    dismissInvite: () => set({ invite: null }),

    createRoom: async (input) => {
      try {
        const result = await ackPromise<{ ok: true; code: string } | { ok: false; error: string }>('room:create', input);
        if (!result.ok) {
          notify(result.error, 'error');
          return null;
        }
        return result.code;
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Could not create the room.', 'error');
        return null;
      }
    },

    joinRoom: async (code, spectator = false) => {
      try {
        const clean = code.trim().toUpperCase();
        if (!clean) {
          notify('Enter a room code.', 'error');
          return false;
        }
        const result = await ackPromise<{ ok: true; code: string } | { ok: false; error: string }>('room:join', {
          code: clean,
          spectator
        });
        if (!result.ok) {
          notify(result.error, 'error');
          return false;
        }
        return true;
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Could not join the room.', 'error');
        return false;
      }
    },

    leaveRoom: () => {
      if (socket?.connected) socket.emit('room:leave');
      set({ room: null, hint: null });
    },

    takeSeat: async (seat) => {
      try {
        const result = await ackPromise<{ ok: boolean; error?: string }>('room:seat', { seat });
        if (!result.ok) notify(result.error ?? 'Could not take that seat.', 'error');
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Could not take that seat.', 'error');
      }
    },

    configureSeat: async (seat, kind, level) => {
      try {
        const result = await ackPromise<{ ok: boolean; error?: string }>('room:configure', { seat, kind, level });
        if (!result.ok) notify(result.error ?? 'Could not update the seat.', 'error');
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Could not update the seat.', 'error');
      }
    },

    startRoom: async () => {
      try {
        const result = await ackPromise<{ ok: boolean; error?: string }>('room:start');
        if (!result.ok) {
          notify(result.error ?? 'Could not start.', 'error');
          return false;
        }
        return true;
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Could not start.', 'error');
        return false;
      }
    },

    rematch: async () => {
      try {
        const result = await ackPromise<{ ok: boolean; error?: string }>('room:rematch');
        if (!result.ok) notify(result.error ?? 'Could not start the rematch.', 'error');
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Could not start the rematch.', 'error');
      }
    },
    nextBoard: () => {
      if (socket?.connected) socket.emit('room:next');
    },

    call: async (call) => {
      try {
        const result = await ackPromise<{ ok: boolean; error?: string }>('auction:call', { call });
        if (!result.ok) {
          notify(result.error ?? 'Illegal call.', 'error');
          return false;
        }
        return true;
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Illegal call.', 'error');
        return false;
      }
    },

    playCard: async (card) => {
      try {
        const result = await ackPromise<{ ok: boolean; error?: string }>('play:card', { card });
        if (!result.ok) {
          notify(result.error ?? 'Illegal card.', 'error');
          return false;
        }
        return true;
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Illegal card.', 'error');
        return false;
      }
    },

    undoPlay: async () => {
      try {
        const result = await ackPromise<{ ok: boolean; error?: string }>('play:undo');
        if (!result.ok) {
          notify(result.error ?? 'Cannot undo.', 'error');
          return false;
        }
        return true;
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Cannot undo.', 'error');
        return false;
      }
    },

    respondUndo: async (accept) => {
      try {
        const result = await ackPromise<{ ok: boolean; error?: string }>('play:undo:respond', { accept });
        if (!result.ok) {
          notify(result.error ?? 'Could not answer the takeback.', 'error');
          return false;
        }
        return true;
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Could not answer the takeback.', 'error');
        return false;
      }
    },

    claim: async (tricks) => {
      try {
        const result = await ackPromise<{ ok: boolean; error?: string }>('play:claim', { tricks });
        if (!result.ok) notify(result.error ?? 'Could not claim.', 'error');
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Could not claim.', 'error');
      }
    },

    respondClaim: async (accept) => {
      try {
        const result = await ackPromise<{ ok: boolean; error?: string }>('play:claim:respond', { accept });
        if (!result.ok) {
          notify(result.error ?? 'Could not answer the claim.', 'error');
          return false;
        }
        return true;
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Could not answer the claim.', 'error');
        return false;
      }
    },

    concede: async () => {
      try {
        const result = await ackPromise<{ ok: boolean; error?: string }>('play:concede');
        if (!result.ok) notify(result.error ?? 'Could not concede.', 'error');
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Could not concede.', 'error');
      }
    },

    sendChat: (text, emote = false) => {
      if (!socket?.connected) {
        notify('Not connected.', 'error');
        return;
      }
      socket.emit('chat:send', { text, emote });
    },

    requestHint: async () => {
      set({ hintLoading: true });
      try {
        const hint = await ackPromise<HintView>('hint:request');
        set({ hint, hintLoading: false });
      } catch (error) {
        set({ hintLoading: false });
        notify(error instanceof Error ? error.message : 'No hint available.', 'error');
      }
    },

    invitePlayer: async (playerId, code) => {
      try {
        const result = await ackPromise<{ ok: boolean; error?: string }>('invite:send', { playerId, code });
        if (result.ok) {
          notify(currentLang() === 'pl' ? 'Zaproszenie wysłane.' : 'Invitation sent.', 'success');
        } else {
          notify(result.error ?? 'Could not invite.', 'error');
        }
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Could not invite.', 'error');
      }
    }
  };
});

export function socketInstance(): TypedSocket | null {
  return getSocket();
}
