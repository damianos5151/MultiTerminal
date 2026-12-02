import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import "./App.css";

type HostStatus = "connecting" | "connected" | "disconnected" | "error";

type HostSession = {
  ip: string;
  port: number;
  status: HostStatus;
  selectedForAll: boolean;
  folderId: string;
};

type HostFolder = {
  id: string;
  name: string;
};

type HostResponse = {
  ip_address: string;
};

type ServerMessage = {
  type: "status" | "output" | "error";
  host?: string;
  port?: number;
  status?: HostStatus;
  data?: string;
  message?: string;
};

const apiBaseUrl = `http://${window.location.hostname}:8000/api/v1`;
const sessionKey = (ip: string, port: number) => `${ip}:${port}`;
const ungroupedFolderId = "ungrouped";

const statusLabels: Record<HostStatus, string> = {
  connecting: "Łączenie…",
  connected: "Połączono",
  disconnected: "Rozłączono",
  error: "Błąd polecenia",
};

const terminalControlCharacters: Record<string, string> = {
  " ": "\x00",
  "@": "\x00",
  "[": "\x1b",
  "\\": "\x1c",
  "]": "\x1d",
  "^": "\x1e",
  "_": "\x1f",
  "?": "\x7f",
};

const terminalKeySequences: Record<string, string> = {
  ArrowUp: "\x1b[A",
  ArrowDown: "\x1b[B",
  ArrowRight: "\x1b[C",
  ArrowLeft: "\x1b[D",
  Home: "\x1b[H",
  End: "\x1b[F",
  Insert: "\x1b[2~",
  Delete: "\x1b[3~",
  PageUp: "\x1b[5~",
  PageDown: "\x1b[6~",
  Escape: "\x1b",
  Tab: "\t",
  Backspace: "\x7f",
  F1: "\x1bOP",
  F2: "\x1bOQ",
  F3: "\x1bOR",
  F4: "\x1bOS",
  F5: "\x1b[15~",
  F6: "\x1b[17~",
  F7: "\x1b[18~",
  F8: "\x1b[19~",
  F9: "\x1b[20~",
  F10: "\x1b[21~",
  F11: "\x1b[23~",
  F12: "\x1b[24~",
};

const modifiedTerminalKeySequences: Record<string, string> = {
  "ctrl+ArrowUp": "\x1b[1;5A",
  "ctrl+ArrowDown": "\x1b[1;5B",
  "ctrl+ArrowRight": "\x1b[1;5C",
  "ctrl+ArrowLeft": "\x1b[1;5D",
  "ctrl+Home": "\x1b[1;5H",
  "ctrl+End": "\x1b[1;5F",
  "ctrl+Backspace": "\x17",
  "ctrl+Delete": "\x1b[3;5~",
  "alt+ArrowUp": "\x1b[1;3A",
  "alt+ArrowDown": "\x1b[1;3B",
  "alt+ArrowRight": "\x1b[1;3C",
  "alt+ArrowLeft": "\x1b[1;3D",
  "alt+Home": "\x1b[1;3H",
  "alt+End": "\x1b[1;3F",
  "alt+Backspace": "\x1b\x7f",
};

function terminalKeyData(event: KeyboardEvent<HTMLInputElement>): string | null {
  if (event.ctrlKey && !event.altKey && !event.metaKey) {
    const sequence = modifiedTerminalKeySequences[`ctrl+${event.key}`];
    if (sequence) return sequence;

    const key = event.key.toLowerCase();
    if (/^[a-z]$/.test(key) && key !== "v") {
      return String.fromCharCode(key.charCodeAt(0) - 96);
    }
    return terminalControlCharacters[event.key] ?? null;
  }

  if (event.altKey && !event.ctrlKey && !event.metaKey) {
    const modifiedSequence = modifiedTerminalKeySequences[`alt+${event.key}`];
    if (modifiedSequence) return modifiedSequence;

    const sequence = terminalKeySequences[event.key];
    if (sequence) return `\x1b${sequence}`;
    if (event.key.length === 1) return `\x1b${event.key}`;
    return null;
  }

  if (!event.metaKey) return terminalKeySequences[event.key] ?? null;
  return null;
}

type HostTerminalProps = {
  host: string;
  port: number;
  terminalKey: string;
  active: boolean;
  onInput: (host: string, port: number, data: string) => void;
  onResize: (host: string, port: number, cols: number, rows: number) => void;
  onReady: (terminalKey: string, terminal: Terminal) => void;
  onDispose: (terminalKey: string, terminal: Terminal) => void;
};

function HostTerminal({ host, port, terminalKey, active, onInput, onResize, onReady, onDispose }: HostTerminalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const callbacksRef = useRef({ onInput, onResize, onReady, onDispose });

  useEffect(() => {
    callbacksRef.current = { onInput, onResize, onReady, onDispose };
  }, [onInput, onResize, onReady, onDispose]);

  useEffect(() => {
    if (!containerRef.current) return;

    const terminal = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: '"Cascadia Code", "SFMono-Regular", Consolas, monospace',
      scrollback: 3000,
      theme: {
        background: "#101318",
        foreground: "#d8dee9",
        cursor: "#69c6a5",
        selectionBackground: "#34434a",
        black: "#282c34",
        red: "#e06c75",
        green: "#98c379",
        yellow: "#e5c07b",
        blue: "#61afef",
        magenta: "#c678dd",
        cyan: "#56b6c2",
        white: "#abb2bf",
        brightBlack: "#5c6370",
        brightRed: "#e06c75",
        brightGreen: "#98c379",
        brightYellow: "#e5c07b",
        brightBlue: "#61afef",
        brightMagenta: "#c678dd",
        brightCyan: "#56b6c2",
        brightWhite: "#ffffff",
      },
    });
    const fitAddon = new FitAddon();
    terminal.loadAddon(fitAddon);
    terminal.open(containerRef.current);
    terminalRef.current = terminal;
    fitAddonRef.current = fitAddon;
    callbacksRef.current.onReady(terminalKey, terminal);

    const resizeObserver = new ResizeObserver(() => fitAddon.fit());
    resizeObserver.observe(containerRef.current);
    const inputSubscription = terminal.onData((data) => {
      callbacksRef.current.onInput(host, port, data);
    });
    const resizeSubscription = terminal.onResize(({ cols, rows }) => {
      callbacksRef.current.onResize(host, port, cols, rows);
    });

    return () => {
      resizeObserver.disconnect();
      inputSubscription.dispose();
      resizeSubscription.dispose();
      callbacksRef.current.onDispose(terminalKey, terminal);
      terminal.dispose();
      terminalRef.current = null;
      fitAddonRef.current = null;
    };
  }, [host, port, terminalKey]);

  useEffect(() => {
    if (!active || !terminalRef.current) return;
    const frame = requestAnimationFrame(() => {
      fitAddonRef.current?.fit();
      terminalRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);

  return (
    <div
      ref={containerRef}
      className={`host-terminal${active ? " is-active" : ""}`}
      role="region"
      aria-label={`Terminal hosta ${host}:${port}`}
      aria-hidden={!active}
    />
  );
}

function App() {
  const socketRef = useRef<WebSocket | null>(null);
  const pendingMessagesRef = useRef<string[]>([]);
  const terminalMapRef = useRef(new Map<string, Terminal>());
  const pendingOutputRef = useRef(new Map<string, string[]>());
  const disconnectingSessionKeysRef = useRef(new Set<string>());
  const hostSessionKeysRef = useRef(new Set<string>());
  const commandHistoryRef = useRef<string[]>([]);
  const commandHistoryIndexRef = useRef(0);
  const commandDraftRef = useRef("");
  const [host, setHost] = useState("");
  const [port, setPort] = useState("22");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [terminalStarted, setTerminalStarted] = useState(false);
  const [hosts, setHosts] = useState<HostSession[]>([]);
  const [folders, setFolders] = useState<HostFolder[]>([]);
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());
  const [newFolderName, setNewFolderName] = useState("");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [command, setCommand] = useState("");
  const [availableHosts, setAvailableHosts] = useState<string[]>([]);
  const [scanMessage, setScanMessage] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const scanTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    hostSessionKeysRef.current = new Set(hosts.map((session) => sessionKey(session.ip, session.port)));
  }, [hosts]);

  const fetchHosts = async (): Promise<string[]> => {
    const response = await fetch(`${apiBaseUrl}/hosts`);
    if (!response.ok) {
      throw new Error("Nie udało się pobrać listy hostów.");
    }

    const hosts: HostResponse[] = await response.json();
    const ipAddresses = hosts.map(({ ip_address }) => ip_address);
    setAvailableHosts(ipAddresses);
    return ipAddresses;
  };

  useEffect(() => {
    return () => {
      if (scanTimeoutRef.current) {
        clearTimeout(scanTimeoutRef.current);
      }
      socketRef.current?.close();
    };
  }, []);

  const handleScan = async () => {
    setIsScanning(true);
    setScanMessage("Uruchamianie skanowania sieci…");

    try {
      const response = await fetch(`${apiBaseUrl}/scan`, { method: "POST" });
      if (!response.ok) {
        throw new Error("Nie udało się uruchomić skanowania sieci.");
      }

      setScanMessage("Skanowanie uruchomione. Odświeżanie listy za 3 sekundy…");
      scanTimeoutRef.current = setTimeout(() => {
        void fetchHosts()
          .then((ips) =>
            setScanMessage(
              ips.length
                ? `Hosty znalezione/zapisane (${ips.length}): ${ips.join(", ")}`
                : "Nie znaleziono hostów z aktywnym SSH (port 22). Sprawdź SCAN_SUBNET; urządzenia bez SSH nie zostaną wykryte.",
            ),
          )
          .catch((error: unknown) => {
            setScanMessage(
              error instanceof Error
                ? error.message
                : "Nie udało się odświeżyć listy hostów.",
            );
          })
          .finally(() => setIsScanning(false));
      }, 3000);
    } catch (error) {
      setIsScanning(false);
      setScanMessage(
        error instanceof Error
          ? error.message
          : "Nie udało się uruchomić skanowania sieci.",
      );
    }
  };

  const handleConnect = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const ip = host.trim();
    const sshPort = Number(port);
    if (!Number.isInteger(sshPort) || sshPort < 1 || sshPort > 65535) {
      setNotice("Port SSH musi być liczbą z zakresu 1–65535.");
      return;
    }
    const existing = hosts.find((session) => session.ip === ip && session.port === sshPort);
    if (disconnectingSessionKeysRef.current.has(sessionKey(ip, sshPort))) {
      setNotice(`Trwa rozłączanie hosta ${ip}:${sshPort}. Spróbuj ponownie za chwilę.`);
      return;
    }
    if (existing?.status === "connected" || existing?.status === "connecting") {
      setNotice(`Host ${ip}:${sshPort} ma już aktywne połączenie.`);
      return;
    }

    setHosts((current) => {
      const next = current.filter((session) => session.ip !== ip || session.port !== sshPort);
      return [...next, {
        ip,
        port: sshPort,
        status: "connecting",
        selectedForAll: true,
        folderId: ungroupedFolderId,
      }];
    });
    setTerminalStarted(true);
    setNotice("");

    const payload = JSON.stringify({
      action: "connect",
      host: ip,
      port: sshPort,
      username: username.trim(),
      password,
    });
    let socket = socketRef.current;
    if (!socket || socket.readyState === WebSocket.CLOSED) {
      const wsProtocol = window.location.protocol === "https:" ? "wss" : "ws";
      socket = new WebSocket(`${wsProtocol}://${window.location.hostname}:8000/ws/terminal`);
      socketRef.current = socket;
      socket.onopen = () => {
        for (const queuedMessage of pendingMessagesRef.current.splice(0)) {
          socket?.send(queuedMessage);
        }
      };
      socket.onmessage = (messageEvent) => {
        let message: ServerMessage;
        try {
          message = JSON.parse(messageEvent.data) as ServerMessage;
        } catch {
          setNotice("Otrzymano nieprawidłową odpowiedź serwera.");
          return;
        }

        if (message.type === "status" && message.host && message.port && message.status) {
          const key = sessionKey(message.host, message.port);
          if (disconnectingSessionKeysRef.current.has(key)) {
            if (message.status === "disconnected") disconnectingSessionKeysRef.current.delete(key);
            return;
          }

          if (message.status === "disconnected") {
            setHosts((current) => current.filter(
              (session) => session.ip !== message.host || session.port !== message.port,
            ));
            setActiveSessionId((current) => current === key ? null : current);
            pendingOutputRef.current.delete(key);
          } else {
            setHosts((current) => current.map((session) =>
              session.ip === message.host && session.port === message.port
                ? { ...session, status: message.status! }
                : session,
            ));
          }
          if (message.status === "connected") {
            setActiveSessionId((current) => current ?? key);
          }
        } else if (message.type === "output" && message.host && message.port && message.data) {
          const key = sessionKey(message.host, message.port);
          if (!hostSessionKeysRef.current.has(key) || disconnectingSessionKeysRef.current.has(key)) return;
          const terminal = terminalMapRef.current.get(key);
          if (terminal) {
            terminal.write(message.data);
          } else {
            const queuedOutput = pendingOutputRef.current.get(key) ?? [];
            queuedOutput.push(message.data);
            pendingOutputRef.current.set(key, queuedOutput);
          }
        } else if (message.type === "error") {
          setNotice(message.message ?? "Wystąpił błąd połączenia.");
          if (message.host && message.port) {
            setHosts((current) => current.map((session) =>
              session.ip === message.host && session.port === message.port
                ? { ...session, status: "error" }
                : session,
            ));
          }
        }
      };
      socket.onerror = () => setNotice("Błąd połączenia WebSocket.");
      socket.onclose = () => {
        disconnectingSessionKeysRef.current.clear();
        setHosts((current) => current.map((session) =>
          session.status === "connecting" || session.status === "connected"
            ? { ...session, status: "disconnected" }
            : session,
        ));
        if (socketRef.current === socket) socketRef.current = null;
      };
    }

    if (socket.readyState === WebSocket.OPEN) socket.send(payload);
    else pendingMessagesRef.current.push(payload);
    setPassword("");
  };

  const handleDisconnect = (session: HostSession) => {
    const key = sessionKey(session.ip, session.port);
    const socket = socketRef.current;
    const message = JSON.stringify({ action: "disconnect", host: session.ip, port: session.port });

    pendingOutputRef.current.delete(key);
    if (socket?.readyState === WebSocket.OPEN) {
      disconnectingSessionKeysRef.current.add(key);
      socket.send(message);
    } else if (socket?.readyState === WebSocket.CONNECTING) {
      disconnectingSessionKeysRef.current.add(key);
      pendingMessagesRef.current.push(message);
    } else {
      setNotice("Połączenie WebSocket jest już zamknięte. Sesja została usunięta z listy.");
    }

    setHosts((current) => current.filter(
      (currentSession) => sessionKey(currentSession.ip, currentSession.port) !== key,
    ));
    if (activeSessionId === key) {
      const nextSession = hosts.find(
        (currentSession) =>
          sessionKey(currentSession.ip, currentSession.port) !== key
          && currentSession.status === "connected",
      );
      setActiveSessionId(nextSession ? sessionKey(nextSession.ip, nextSession.port) : null);
    }
  };

  const toggleHostForAll = (session: HostSession) => {
    const key = sessionKey(session.ip, session.port);
    setHosts((current) => current.map((currentSession) =>
      sessionKey(currentSession.ip, currentSession.port) === key
        ? { ...currentSession, selectedForAll: !currentSession.selectedForAll }
        : currentSession,
    ));
  };

  const handleCreateFolder = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newFolderName.trim();
    if (!name) return;

    setFolders((current) => [...current, { id: crypto.randomUUID(), name }]);
    setNewFolderName("");
  };

  const toggleFolderCollapsed = (folderId: string) => {
    setCollapsedFolders((current) => {
      const next = new Set(current);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const toggleFolderForAll = (folderId: string, select: boolean) => {
    setHosts((current) => current.map((session) =>
      session.folderId === folderId
        ? { ...session, selectedForAll: select }
        : session,
    ));
  };

  const moveHostToFolder = (session: HostSession, folderId: string) => {
    const key = sessionKey(session.ip, session.port);
    setHosts((current) => current.map((currentSession) =>
      sessionKey(currentSession.ip, currentSession.port) === key
        ? { ...currentSession, folderId }
        : currentSession,
    ));
  };

  const handleTerminalReady = (key: string, terminal: Terminal) => {
    terminalMapRef.current.set(key, terminal);
    for (const output of pendingOutputRef.current.get(key) ?? []) terminal.write(output);
    pendingOutputRef.current.delete(key);
  };

  const handleTerminalDispose = (key: string, terminal: Terminal) => {
    if (terminalMapRef.current.get(key) === terminal) terminalMapRef.current.delete(key);
  };

  const sendTerminalInput = (ip: string, sshPort: number, data: string) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ action: "input", host: ip, port: sshPort, data }));
    }
  };

  const sendTerminalResize = (ip: string, sshPort: number, cols: number, rows: number) => {
    const message = JSON.stringify({ action: "resize", host: ip, port: sshPort, cols, rows });
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(message);
    } else if (socket?.readyState === WebSocket.CONNECTING) {
      pendingMessagesRef.current.push(message);
    }
  };

  const selectedConnectedHosts = hosts.filter(
    (session) => session.status === "connected" && session.selectedForAll,
  );

  const sendTerminalControl = (data: string) => {
    const socket = socketRef.current;
    if (socket?.readyState !== WebSocket.OPEN) {
      setNotice("Brak aktywnego połączenia WebSocket.");
      return;
    }
    if (selectedConnectedHosts.length === 0) {
      setNotice("Wybierz co najmniej jednego połączonego hosta dla polecenia ALL.");
      return;
    }
    for (const session of selectedConnectedHosts) {
      socket.send(JSON.stringify({
        action: "input",
        host: session.ip,
        port: session.port,
        data,
      }));
    }
    setNotice("");
  };

  const sendInterrupt = () => {
    sendTerminalControl("\x03");
  };

  const handleCommand = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = command.trim();
    if (!value) return;

    const socket = socketRef.current;
    if (socket?.readyState !== WebSocket.OPEN) {
      setNotice("Brak aktywnego połączenia WebSocket.");
      return;
    }

    if (selectedConnectedHosts.length === 0) {
      setNotice("Wybierz co najmniej jednego połączonego hosta dla polecenia ALL.");
      return;
    }
    for (const session of selectedConnectedHosts) {
      socket.send(JSON.stringify({
        action: "command",
        target: { host: session.ip, port: session.port },
        command: value,
      }));
    }
    const history = commandHistoryRef.current;
    history.push(value);
    commandHistoryIndexRef.current = history.length;
    commandDraftRef.current = "";
    setCommand("");
    setNotice("");
  };

  const handleCommandKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.ctrlKey && event.key.toLowerCase() === "c") {
      event.preventDefault();
      sendInterrupt();
      return;
    }

    if (event.ctrlKey && event.key.toLowerCase() === "x") {
      event.preventDefault();
      sendTerminalControl("\x18");
      return;
    }

    const history = commandHistoryRef.current;
    const index = commandHistoryIndexRef.current;
    const unmodifiedKey = !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey;
    if (unmodifiedKey && event.key === "ArrowUp" && history.length > 0) {
      event.preventDefault();
      if (index === history.length) commandDraftRef.current = command;
      const nextIndex = Math.max(0, index - 1);
      commandHistoryIndexRef.current = nextIndex;
      setCommand(history[nextIndex]);
      return;
    }

    if (unmodifiedKey && event.key === "ArrowDown" && index < history.length) {
      event.preventDefault();
      const nextIndex = index + 1;
      commandHistoryIndexRef.current = nextIndex;
      setCommand(nextIndex === history.length ? commandDraftRef.current : history[nextIndex]);
      return;
    }

    if (!command.trim()) {
      const data = terminalKeyData(event);
      if (data !== null) {
        event.preventDefault();
        sendTerminalControl(data);
      }
    }
  };

  const connectedCount = hosts.filter((session) => session.status === "connected").length;
  const hostGroups = [
    { id: ungroupedFolderId, name: "Nieskategoryzowane" },
    ...folders,
  ].map((folder) => ({
    ...folder,
    hosts: hosts.filter((session) => session.folderId === folder.id),
  })).filter((folder) => folder.hosts.length > 0);
  const connectedFallback = hosts.find((session) => session.status === "connected");
  const activeSessionIdForView = hosts.some(
    (session) => sessionKey(session.ip, session.port) === activeSessionId,
  )
    ? activeSessionId
    : connectedFallback ? sessionKey(connectedFallback.ip, connectedFallback.port) : null;
  const activeSession = hosts.find((session) => sessionKey(session.ip, session.port) === activeSessionIdForView);

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="MultiTerminal — strona główna">
          <span className="brand-mark" aria-hidden="true">
            <span>›_</span>
          </span>
          <span className="brand-name">multi<span>terminal</span></span>
        </a>
        <div className="topbar-context">
          <span className="context-indicator" aria-hidden="true" />
          <span>Środowisko lokalne</span>
        </div>
      </header>

      <main className="workspace">
        <section className="page-intro" aria-labelledby="page-title">
          <div className="eyebrow">
            <span>INFRASTRUCTURE</span>
            <span className="eyebrow-divider">/</span>
            <span>SSH CONTROL ROOM</span>
          </div>
          <div className="page-heading-row">
            <div>
              <h1 id="page-title">Fleet terminal</h1>
              <p>Sesje SSH i diagnostyka hostów w jednym miejscu.</p>
            </div>
            <div className="fleet-counter" aria-live="polite">
              <span className="counter-dot" />
              <strong>{connectedCount}</strong> / {hosts.length} aktywnych
            </div>
          </div>
        </section>

        {!terminalStarted ? (
          <section className="connect-empty">
            <div className="empty-glyph" aria-hidden="true">$_</div>
            <div className="empty-copy">
              <span className="section-kicker">NOWA SESJA</span>
              <h2>Połącz pierwszy host</h2>
              <p>Dodaj adres IP i dane SSH, aby otworzyć terminal.</p>
            </div>
            <form className="connect-form connect-form-first" onSubmit={handleConnect}>
              <label htmlFor="ssh-host">Adres IP</label>
              <input id="ssh-host" list="hosts-list" type="text" inputMode="url" placeholder="192.168.1.10" value={host} onChange={(event) => setHost(event.target.value)} required />
              <label htmlFor="ssh-port">Port SSH</label>
              <input id="ssh-port" type="number" min="1" max="65535" value={port} onChange={(event) => setPort(event.target.value)} required />
              <datalist id="hosts-list">
                {availableHosts.map((ip) => <option key={ip} value={ip} />)}
              </datalist>
              <button className="scan-button" type="button" onClick={() => void handleScan()} disabled={isScanning}>
                {isScanning ? "Skanowanie…" : "Skanuj sieć"}
              </button>
              {scanMessage && <p className="form-message" role="status">{scanMessage}</p>}
              <label htmlFor="ssh-username">Użytkownik</label>
              <input id="ssh-username" type="text" autoComplete="username" placeholder="Użytkownik SSH" value={username} onChange={(event) => setUsername(event.target.value)} required />
              <label htmlFor="ssh-password">Hasło</label>
              <input id="ssh-password" type="password" autoComplete="current-password" placeholder="Hasło SSH" value={password} onChange={(event) => setPassword(event.target.value)} required />
              <button className="primary-button" type="submit">Połącz przez SSH <span aria-hidden="true">↗</span></button>
              <p className="form-message">Dane logowania nie są zapisywane.</p>
            </form>
            {notice && <p className="notice-message" role="status">{notice}</p>}
          </section>
        ) : (
          <div className="control-room">
            <section className="detail-column" aria-label="Aktywny terminal">
              <div className="terminal-card">
                <header className="terminal-toolbar">
                  <div className="terminal-tab">
                    <span className="tab-icon" aria-hidden="true">$_</span>
                    <span>{activeSession ? `${activeSession.ip}:${activeSession.port}` : "Wybierz host"}</span>
                    {activeSession && <span className={`status-dot status-${activeSession.status}`} aria-hidden="true" />}
                  </div>
                  <span className="protocol-badge">SSH / INTERACTIVE</span>
                </header>
                <div className="terminal-surface">
                  {hosts.map((session) => (
                    <HostTerminal
                      key={sessionKey(session.ip, session.port)}
                      host={session.ip}
                      port={session.port}
                      terminalKey={sessionKey(session.ip, session.port)}
                      active={sessionKey(session.ip, session.port) === activeSessionIdForView}
                      onInput={sendTerminalInput}
                      onResize={sendTerminalResize}
                      onReady={handleTerminalReady}
                      onDispose={handleTerminalDispose}
                    />
                  ))}
                  {hosts.length === 0 && <div className="terminal-empty">Oczekiwanie na połączenie…</div>}
                </div>
                <footer className="terminal-footer">
                  <span>{activeSession ? `${activeSession.ip}:${activeSession.port}` : "Brak aktywnego hosta"}</span>
                  <span><kbd>CTRL</kbd> + <kbd>C</kbd> przerwij</span>
                </footer>
              </div>

              <form className="command-bar" onSubmit={handleCommand}>
                <div className="command-prompt" aria-hidden="true">ALL <span>$</span></div>
                <input
                  type="text"
                  aria-label="Polecenie wysyłane dla wszystkich hostów"
                  value={command}
                  onChange={(event) => setCommand(event.target.value)}
                  onKeyDown={handleCommandKeyDown}
                  placeholder="Wpisz komendę i naciśnij Enter…"
                  disabled={selectedConnectedHosts.length === 0}
                  autoComplete="off"
                  spellCheck={false}
                />
                <span className="command-target">{selectedConnectedHosts.length} / {connectedCount} wybr.</span>
                <button type="submit" aria-label="Wyślij polecenie" disabled={selectedConnectedHosts.length === 0 || !command.trim()} title="Wyślij do wybranych hostów">↵</button>
              </form>
              {notice && <p className="notice-message" role="status">{notice}</p>}
            </section>

            <aside className="host-sidebar" aria-label="Połączone hosty">
              <div className="sidebar-heading">
                <div>
                  <span className="section-kicker">SESSIONS</span>
                  <h2>Połączenia</h2>
                </div>
                <span className="host-count">{hosts.length.toString().padStart(2, "0")}</span>
              </div>

              <form className="folder-create-form" onSubmit={handleCreateFolder}>
                <label htmlFor="new-folder-name">Nowy folder</label>
                <div>
                  <input
                    id="new-folder-name"
                    type="text"
                    placeholder="np. Serwery testowe"
                    value={newFolderName}
                    onChange={(event) => setNewFolderName(event.target.value)}
                    maxLength={40}
                  />
                  <button type="submit" disabled={!newFolderName.trim()} aria-label="Utwórz folder">+</button>
                </div>
              </form>

              <div className="host-list" role="list">
                {hostGroups.map((folder) => {
                  const folderIsCollapsed = collapsedFolders.has(folder.id);
                  const allSelected = folder.hosts.length > 0
                    && folder.hosts.every((session) => session.selectedForAll);
                  const someSelected = folder.hosts.some((session) => session.selectedForAll);

                  return (
                    <section className="host-folder" key={folder.id}>
                      <div className="host-folder-heading">
                        <button
                          className="folder-collapse"
                          type="button"
                          onClick={() => toggleFolderCollapsed(folder.id)}
                          aria-expanded={!folderIsCollapsed}
                          aria-label={`${folderIsCollapsed ? "Rozwiń" : "Zwiń"} folder ${folder.name}`}
                        >
                          <span className={`folder-chevron${folderIsCollapsed ? " is-collapsed" : ""}`} aria-hidden="true">⌄</span>
                          <strong>{folder.name}</strong>
                          <span className="folder-count">{folder.hosts.length}</span>
                        </button>
                        <label className="host-command-switch folder-command-switch" title="Zaznacz lub odznacz wszystkie hosty w folderze dla poleceń ALL">
                          <input
                            type="checkbox"
                            role="switch"
                            checked={allSelected}
                            ref={(input) => {
                              if (input) input.indeterminate = someSelected && !allSelected;
                            }}
                            onChange={() => toggleFolderForAll(folder.id, !allSelected)}
                            disabled={folder.hosts.length === 0}
                            aria-label={`Polecenia ALL dla wszystkich hostów w folderze ${folder.name}`}
                          />
                          <span className="switch-track" aria-hidden="true" />
                        </label>
                      </div>
                      {!folderIsCollapsed && folder.hosts.map((session) => {
                        const sessionId = sessionKey(session.ip, session.port);
                        return (
                          <div className="host-entry" key={sessionId} role="listitem">
                            <div className={`host-row${sessionId === activeSessionIdForView ? " is-selected" : ""}`}>
                              <button
                                className="host-row-select"
                                type="button"
                                onClick={() => setActiveSessionId(sessionId)}
                                aria-current={sessionId === activeSessionIdForView ? "true" : undefined}
                              >
                                <span className={`host-status status-${session.status}`} aria-hidden="true" />
                                <span className="host-details">
                                  <strong>{session.ip}:{session.port}</strong>
                                  <small>{statusLabels[session.status]}</small>
                                </span>
                              </button>
                              <label className="host-command-switch" title="Odbieraj polecenia z pola ALL">
                                <input
                                  type="checkbox"
                                  role="switch"
                                  checked={session.selectedForAll}
                                  onChange={() => toggleHostForAll(session)}
                                  aria-label={`Polecenia ALL dla ${session.ip}:${session.port}`}
                                />
                                <span className="switch-track" aria-hidden="true" />
                              </label>
                              <button
                                className="host-disconnect"
                                type="button"
                                onClick={() => handleDisconnect(session)}
                                aria-label={`Rozłącz ${session.ip}:${session.port}`}
                                title={`Rozłącz ${session.ip}:${session.port}`}
                              >
                                ×
                              </button>
                            </div>
                            <label className="host-folder-assignment">
                              <span>Folder</span>
                              <select
                                value={session.folderId}
                                onChange={(event) => moveHostToFolder(session, event.target.value)}
                                aria-label={`Folder dla ${session.ip}:${session.port}`}
                              >
                                <option value={ungroupedFolderId}>Nieskategoryzowane</option>
                                {folders.map((option) => (
                                  <option key={option.id} value={option.id}>{option.name}</option>
                                ))}
                              </select>
                            </label>
                          </div>
                        );
                      })}
                    </section>
                  );
                })}
                {hosts.length === 0 && <p className="sidebar-empty">Brak aktywnych sesji.</p>}
              </div>

              <form className="connect-form connect-form-side" onSubmit={handleConnect}>
                <span className="section-kicker">DODAJ HOST</span>
                <label htmlFor="add-host">Adres IP</label>
                <input id="add-host" list="hosts-list" type="text" inputMode="url" placeholder="192.168.1.11" value={host} onChange={(event) => setHost(event.target.value)} required />
                <label htmlFor="add-port">Port SSH</label>
                <input id="add-port" type="number" min="1" max="65535" value={port} onChange={(event) => setPort(event.target.value)} required />
                <label htmlFor="add-username">Użytkownik SSH</label>
                <input id="add-username" type="text" placeholder="Użytkownik" value={username} onChange={(event) => setUsername(event.target.value)} required />
                <label htmlFor="add-password">Hasło SSH</label>
                <input id="add-password" type="password" placeholder="Hasło" value={password} onChange={(event) => setPassword(event.target.value)} required />
                <button className="secondary-button" type="submit">+ <span>Połącz host</span></button>
              </form>
              <p className="sidebar-footnote">Terminal wejściowy kierowany jest do wybranego hosta. Polecenia z pola ALL trafiają tylko do zaznaczonych hostów.</p>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
