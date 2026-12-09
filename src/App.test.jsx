import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.jsx';
import { isEndCommand, parseWakeUtterance } from './hooks/useVoiceAssistant.js';

function mockResponse(status, body) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(body ? JSON.stringify(body) : ''),
  });
}

describe('Voice wake-word & end-command parsers', () => {
  it('parses wake word Jarvis with or without trailing query', () => {
    expect(parseWakeUtterance('Jarvis')).toEqual({ isWake: true, query: '' });
    expect(parseWakeUtterance('Hey Jarvis, what is the weather in New York?')).toEqual({
      isWake: true,
      query: 'what is the weather in New York?',
    });
    expect(parseWakeUtterance('hello friend')).toEqual({ isWake: false, query: '' });
  });

  it('detects end commands without false positives on words like send', () => {
    expect(isEndCommand('end')).toBe(true);
    expect(isEndCommand('Jarvis end')).toBe(true);
    expect(isEndCommand('end conversation')).toBe(true);
    expect(isEndCommand('send an email')).toBe(false);
  });
});

function mockSpeechResult(transcript, isFinal = true) {
  const result = { 0: { transcript }, length: 1, isFinal };
  return { results: [result] };
}

describe('J.A.R.V.I.S. Voice-First Landing Screen', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    delete window.SpeechRecognition;
    delete window.webkitSpeechRecognition;
  });

  it('renders minimal holographic core and voice interface without dashboard widgets, notifications, profile, connected, or battery', async () => {
    const fakeUuid = '9f8e7d6c-5b4a-4321-8765-abcdef123456';
    localStorage.setItem('jarvis_device_uid', fakeUuid);

    vi.stubGlobal('fetch', vi.fn((url) => {
      if (url === '/api/v1/health') {
        return mockResponse(200, {
          status: 'UP',
          database: 'UP',
          aiProvider: 'gemini',
          securityEnabled: false,
          timestamp: new Date().toISOString(),
        });
      }
      if (url === '/api/v1/devices/register') {
        return mockResponse(200, {
          id: 42,
          deviceUid: fakeUuid,
          deviceName: 'NODE-7X9A',
          deviceType: 'WINDOWS_PWA',
          lastSeenAt: new Date().toISOString(),
        });
      }
      if (url === '/api/v1/devices') {
        return mockResponse(200, [
          {
            id: 42,
            deviceUid: fakeUuid,
            deviceName: 'NODE-7X9A',
            deviceType: 'WINDOWS_PWA',
            lastSeenAt: new Date().toISOString(),
          },
        ]);
      }
      return mockResponse(404, { message: 'Not Found' });
    }));

    const { container } = render(<App />);

    await waitFor(() => {
      expect(screen.getByText('System Online')).toBeInTheDocument();
      expect(screen.getByText(/1 node synced/i)).toBeInTheDocument();
    });

    const fullText = container.textContent || '';
    expect(fullText.toLowerCase()).not.toContain('gemini');
    expect(fullText).not.toContain(fakeUuid);

    expect(screen.queryByRole('button', { name: /Notifications/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Profile/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Connected$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Battery/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Weather Center/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Share Market/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Gold Rate/i)).not.toBeInTheDocument();

    expect(screen.getByRole('button', { name: /Activate voice assistant/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Settings/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Enter Fullscreen/i })).toBeInTheDocument();
  });

  it('wakes on "Jarvis", continues conversation, and stops when user says "end"', async () => {
    const instances = [];
    window.SpeechRecognition = class MockRecognition {
      constructor() {
        this.continuous = false;
        this.interimResults = false;
        instances.push(this);
      }
      start() {}
      stop() {}
    };

    const fetchMock = vi.fn((url) => {
      if (url === '/api/v1/health') {
        return mockResponse(200, { status: 'UP', database: 'UP', aiProvider: 'gemini', securityEnabled: false });
      }
      if (url === '/api/v1/devices/register') {
        return mockResponse(200, {
          id: 42,
          deviceUid: localStorage.getItem('jarvis_device_uid'),
          deviceName: 'NODE-7X9A',
          deviceType: 'WINDOWS_PWA',
          lastSeenAt: new Date().toISOString(),
        });
      }
      if (url === '/api/v1/devices') {
        return mockResponse(200, []);
      }
      if (url === '/api/v1/chat') {
        return mockResponse(200, {
          conversationId: 7,
          reply: 'It is 6:58 PM.',
          inputMode: 'VOICE',
        });
      }
      return mockResponse(404, { message: 'Not Found' });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('System Online')).toBeInTheDocument();
      expect(screen.getByText(/Listening for "Jarvis"/i)).toBeInTheDocument();
    });

    // Enters STANDBY automatically on mount without tapping mic, and never displays "end" instructions in UI
    expect(document.body.textContent.toLowerCase()).not.toContain('end conversation');
    expect(document.body.textContent).not.toMatch(/say\s+"end"/i);

    // Non-wake speech in STANDBY should not trigger /chat
    await act(async () => {
      instances[0].onresult(mockSpeechResult('just talking nearby'));
    });
    expect(fetchMock).not.toHaveBeenCalledWith('/api/v1/chat', expect.anything());

    // Wake word + query triggers /chat and continues conversation
    await act(async () => {
      await instances[0].onresult(mockSpeechResult('Jarvis what time is it'));
    });
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/chat', expect.anything());
    expect(screen.getByText('It is 6:58 PM.')).toBeInTheDocument();
    expect(screen.getByText(/Listening Live/i)).toBeInTheDocument();

    // Saying "end" stops session back to IDLE
    const latestRec = instances[instances.length - 1];
    await act(async () => {
      latestRec.onresult(mockSpeechResult('end'));
    });
    expect(screen.getByText(/Voice Paused/i)).toBeInTheDocument();

    // Clicking mic in IDLE wakes directly into LISTENING
    fireEvent.click(screen.getByRole('button', { name: /Activate voice assistant/i }));
    expect(screen.getByText(/Listening Live/i)).toBeInTheDocument();
  });

  it('opens settings modal with system location status and privacy-safe connected nodes', async () => {
    const fakeUuid = '9f8e7d6c-5b4a-4321-8765-abcdef123456';
    localStorage.setItem('jarvis_device_uid', fakeUuid);

    vi.stubGlobal('fetch', vi.fn((url) => {
      if (url === '/api/v1/health') {
        return mockResponse(200, { status: 'UP', database: 'UP', aiProvider: 'gemini', securityEnabled: false });
      }
      if (url === '/api/v1/devices/register') {
        return mockResponse(200, {
          id: 42,
          deviceUid: fakeUuid,
          deviceName: 'NODE-7X9A',
          deviceType: 'WINDOWS_PWA',
          lastSeenAt: new Date().toISOString(),
        });
      }
      if (url === '/api/v1/devices') {
        return mockResponse(200, [
          {
            id: 42,
            deviceUid: fakeUuid,
            deviceName: 'NODE-7X9A',
            deviceType: 'WINDOWS_PWA',
            lastSeenAt: new Date().toISOString(),
          },
        ]);
      }
      return mockResponse(404, { message: 'Not Found' });
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('System Online')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Settings/i }));

    expect(screen.getByText('J.A.R.V.I.S. System Settings')).toBeInTheDocument();
    expect(screen.getByText('Automatic System Location & Time')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/e\.g\. Pune/i)).not.toBeInTheDocument();
    expect(screen.getByText('CONNECTED NODES')).toBeInTheDocument();
    expect(screen.getByText('NODE-7X9A')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(fakeUuid);
  });
});
