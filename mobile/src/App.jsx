import React, { useEffect, useState } from 'react';
import { ConnectScreen } from './components/ConnectScreen.jsx';
import { DeckScreen } from './components/DeckScreen.jsx';
import { usePocketDeckSocket } from './hooks/usePocketDeckSocket.js';
import { applyTheme, loadTheme } from './utils/theme.js';

export default function App() {
  const [theme, setTheme] = useState(() => loadTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const {
    apps, paired, forget, savedEndpoint,
    status,
    statusMessage,
    connectedHost,
    activeApp,
    activeWindowId,
    openWindows,
    contextTab,
    contextEventId,
    media, telemetry,
    initialVolume,
    clipboardHistory,
    lastAck,
    connect,
    disconnect,
    sendAction,
    sendPacket,
  } = usePocketDeckSocket();

  if (status === 'connected' && connectedHost) {
    return (
      <DeckScreen apps={apps}
        connectedHost={connectedHost}
        activeApp={activeApp}
        activeWindowId={activeWindowId}
        openWindows={openWindows}
        contextTab={contextTab}
        contextEventId={contextEventId}
        media={media} telemetry={telemetry}
        initialVolume={initialVolume}
        clipboardHistory={clipboardHistory}
        lastAck={lastAck}
        theme={theme}
        onThemeChange={setTheme}
        onDisconnect={disconnect}
        onSendAction={sendAction}
        onSendPacket={sendPacket}
      />
    );
  }

  return (
    <ConnectScreen paired={paired} onForget={forget} onCancel={disconnect}
      savedEndpoint={savedEndpoint}
      status={status}
      statusMessage={statusMessage}
      theme={theme}
      onThemeChange={setTheme}
      onConnect={connect}
    />
  );
}
