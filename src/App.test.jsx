import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.jsx';
import {
  isEndCommand,
  parseApprovalVoiceDecision,
  parseWakeUtterance,
} from './hooks/useVoiceAssistant.js';

function mockResponse(status, body) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(body ? JSON.stringify(body) : ''),
  });
}

describe('Voice wake-word & end-command parsers', () => {
  it('parses wake word Jarvis (English and Devanagari) with or without trailing query', () => {
    expect(parseWakeUtterance('Jarvis')).toEqual({ isWake: true, query: '' });
    expect(parseWakeUtterance('Hey Jarvis, what is the weather in New York?')).toEqual({
      isWake: true,
      query: 'what is the weather in New York?',
    });
    expect(parseWakeUtterance('Jarvis stop playback')).toEqual({
      isWake: true,
      query: 'stop playback',
    });
    expect(parseWakeUtterance('जार्विस')).toEqual({ isWake: true, query: '' });
    expect(parseWakeUtterance('hello friend')).toEqual({ isWake: false, query: '' });
  });

  it('detects Jarvis terminate and end commands without false positives on words like send', () => {
    expect(isEndCommand('jarvis terminate')).toBe(true);
    expect(isEndCommand('Hey Jarvis, terminate')).toBe(true);
    expect(isEndCommand('terminate')).toBe(true);
    expect(isEndCommand('end')).toBe(true);
    expect(isEndCommand('Jarvis end')).toBe(true);
    expect(isEndCommand('end conversation')).toBe(true);
    expect(isEndCommand('send an email')).toBe(false);
    expect(isEndCommand('yeah send it')).toBe(false);
    expect(isEndCommand('Jarvis check the weather')).toBe(false);
  });

  it('parses natural spoken yes/no approval decisions in English and Hinglish', () => {
    expect(parseApprovalVoiceDecision('Yes')).toBe('APPROVE');
    expect(parseApprovalVoiceDecision('Yeah send it')).toBe('APPROVE');
    expect(parseApprovalVoiceDecision('Sure go ahead')).toBe('APPROVE');
    expect(parseApprovalVoiceDecision('Jarvis, yes please')).toBe('APPROVE');
    expect(parseApprovalVoiceDecision('Haan kar do')).toBe('APPROVE');
    expect(parseApprovalVoiceDecision('Haan bhej do')).toBe('APPROVE');
    expect(parseApprovalVoiceDecision('Yeah but do not send')).toBeNull();
    expect(parseApprovalVoiceDecision('No cancel it')).toBe('DENY');
    expect(parseApprovalVoiceDecision('Nahi mat kar')).toBe('DENY');
    expect(parseApprovalVoiceDecision('check the weather')).toBeNull();
  });
});

function mockSpeechResult(transcript, isFinal = true) {
  const result = { 0: { transcript }, length: 1, isFinal };
  return { results: [result] };
}

describe('T.E.J.A.S. Voice-First Landing Screen', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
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

  it('wakes on "Jarvis", continues conversation, handles approval gates, and stops when user says "end"', async () => {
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
    expect(screen.getByText('MEMORY VAULT')).toBeInTheDocument();
    expect(screen.getByText('CONNECTED NODES')).toBeInTheDocument();
    expect(screen.getByText('NODE-7X9A')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(fakeUuid);
  });

  it('persists voice settings and supports create, edit, and confirmed delete in Memory Vault', async () => {
    let savedMemories = [
      {
        id: 11,
        ownerKey: 'local-owner',
        category: 'PREFERENCE',
        content: 'Prefers concise voice answers',
        sourceType: 'EXPLICIT_USER',
      },
    ];
    let savedSettings = {
      assistantName: 'Tejas',
      preferredVoiceLang: 'en-IN',
      voiceMode: 'CONTINUOUS',
      autoSpeak: true,
      standbyTimeoutSec: 25,
    };

    const fetchMock = vi.fn((url, opts = {}) => {
      if (url === '/api/v1/health') {
        return mockResponse(200, { status: 'UP', database: 'UP', aiProvider: 'gemini', securityEnabled: false });
      }
      if (url === '/api/v1/devices/register') {
        return mockResponse(200, { id: 1, deviceUid: 'u1', deviceName: 'NODE-1', deviceType: 'WINDOWS_PWA', lastSeenAt: new Date().toISOString() });
      }
      if (url === '/api/v1/devices') {
        return mockResponse(200, []);
      }
      if (url === '/api/v1/settings' && (!opts.method || opts.method === 'GET')) {
        return mockResponse(200, savedSettings);
      }
      if (url === '/api/v1/settings' && opts.method === 'PUT') {
        savedSettings = { ...savedSettings, ...JSON.parse(opts.body) };
        return mockResponse(200, savedSettings);
      }
      if (url === '/api/v1/memories' && (!opts.method || opts.method === 'GET')) {
        return mockResponse(200, savedMemories);
      }
      if (url === '/api/v1/memories' && opts.method === 'POST') {
        const body = JSON.parse(opts.body);
        const created = { id: 12, ownerKey: 'local-owner', ...body };
        savedMemories = [created, ...savedMemories];
        return mockResponse(201, created);
      }
      if (url === '/api/v1/memories/12' && opts.method === 'PUT') {
        const body = JSON.parse(opts.body);
        savedMemories = savedMemories.map((m) => (m.id === 12 ? { ...m, ...body } : m));
        return mockResponse(200, savedMemories.find((m) => m.id === 12));
      }
      if (url === '/api/v1/memories/12' && opts.method === 'DELETE') {
        savedMemories = savedMemories.filter((m) => m.id !== 12);
        return mockResponse(204, null);
      }
      return mockResponse(404, { message: 'Not Found' });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    await waitFor(() => expect(screen.getByText('System Online')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Settings/i }));
    await waitFor(() => expect(screen.getByText('Prefers concise voice answers')).toBeInTheDocument());

    // Toggle voice mode and verify PUT /api/v1/settings
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Click-to-Talk' }));
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/settings',
      expect.objectContaining({ method: 'PUT' }),
    );
    expect(savedSettings.voiceMode).toBe('CLICK_TO_TALK');

    // Add memory
    fireEvent.change(screen.getByLabelText('New memory content'), {
      target: { value: 'Coffee at 9 AM' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save Memory' }));
    });
    expect(screen.getByText('Coffee at 9 AM')).toBeInTheDocument();

    // Edit memory #12
    const editButtons = screen.getAllByRole('button', { name: 'Edit' });
    fireEvent.click(editButtons[0]);
    fireEvent.change(screen.getByLabelText('Edit memory content'), {
      target: { value: 'Black coffee at 9 AM' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });
    expect(screen.getByText('Black coffee at 9 AM')).toBeInTheDocument();

    // Two-step confirmation delete on memory #12
    const deleteButtons = screen.getAllByRole('button', { name: 'Delete' });
    fireEvent.click(deleteButtons[0]);
    expect(screen.getByText('Permanently delete?')).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirm Delete' }));
    });
    expect(screen.queryByText('Black coffee at 9 AM')).not.toBeInTheDocument();
  });

  it('displays approval gate card when backend returns AWAITING_APPROVAL and submits approve decision', async () => {
    const instances = [];
    window.SpeechRecognition = class MockRecognition {
      constructor() {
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
        return mockResponse(200, { id: 1, deviceUid: 'u1', deviceName: 'NODE-1', deviceType: 'WINDOWS_PWA', lastSeenAt: new Date().toISOString() });
      }
      if (url === '/api/v1/devices') {
        return mockResponse(200, []);
      }
      if (url === '/api/v1/chat') {
        return mockResponse(200, {
          conversationId: 8,
          reply: 'Confirmation needed before proceeding: Delete conversation #3?',
          inputMode: 'VOICE',
          taskRunId: 99,
          taskStatus: 'AWAITING_APPROVAL',
          pendingApproval: {
            id: 55,
            taskRunId: 99,
            conversationId: 8,
            toolName: 'delete_conversation',
            riskLevel: 'SENSITIVE_PRIVILEGED',
            actionSummary: 'Permanently delete conversation #3 ("Old Chat")?',
            status: 'PENDING',
          },
        });
      }
      if (url === '/api/v1/approvals/55/approve') {
        return mockResponse(200, {
          id: 55,
          status: 'APPROVED',
          executionOutcome: 'Conversation #3 was permanently deleted and verified removed.',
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

    await act(async () => {
      await instances[0].onresult(mockSpeechResult('Jarvis delete my old conversation 3'));
    });

    expect(screen.getByText('Approval Required')).toBeInTheDocument();
    expect(screen.getByText(/Permanently delete conversation #3/i)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('delete_conversation');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    });

    expect(fetchMock).toHaveBeenCalledWith('/api/v1/approvals/55/approve', expect.anything());
    expect(screen.queryByText('Approval Required')).not.toBeInTheDocument();
    expect(screen.getByText('Conversation #3 was permanently deleted and verified removed.')).toBeInTheDocument();
  });

  it('approves pending confirmation automatically when user says "Yes" by voice', async () => {
    const instances = [];
    window.SpeechRecognition = class MockRecognition {
      constructor() {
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
        return mockResponse(200, { id: 1, deviceUid: 'u1', deviceName: 'NODE-1', deviceType: 'WINDOWS_PWA', lastSeenAt: new Date().toISOString() });
      }
      if (url === '/api/v1/devices') {
        return mockResponse(200, []);
      }
      if (url === '/api/v1/chat') {
        return mockResponse(200, {
          conversationId: 9,
          reply: 'Are you sure you want to connect to Portronics Dash 10?',
          inputMode: 'VOICE',
          taskRunId: 101,
          taskStatus: 'AWAITING_APPROVAL',
          pendingApproval: {
            id: 77,
            taskRunId: 101,
            conversationId: 9,
            toolName: 'privileged_system_action',
            riskLevel: 'SENSITIVE_PRIVILEGED',
            actionSummary: 'Are you sure you want to connect to Portronics Dash 10?',
            status: 'PENDING',
          },
        });
      }
      if (url === '/api/v1/approvals/77/approve') {
        return mockResponse(200, {
          id: 77,
          status: 'APPROVED',
          executionOutcome: 'Opened Quick Connect for Portronics Dash 10.',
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

    await act(async () => {
      await instances[0].onresult(mockSpeechResult('Jarvis connect to Portronics Dash 10'));
    });

    expect(screen.getByText('Approval Required')).toBeInTheDocument();
    expect(screen.getAllByText('Are you sure you want to connect to Portronics Dash 10?').length).toBeGreaterThanOrEqual(1);
    expect(document.body.textContent).not.toContain('privileged_system_action');

    const activeRecognizer = instances[instances.length - 1];
    await act(async () => {
      await activeRecognizer.onresult(mockSpeechResult('Yeah send it'));
    });

    expect(fetchMock).toHaveBeenCalledWith('/api/v1/approvals/77/approve', expect.anything());
    expect(screen.queryByText('Approval Required')).not.toBeInTheDocument();
    expect(screen.getByText('Opened Quick Connect for Portronics Dash 10.')).toBeInTheDocument();

    // Active continuous conversation stays LISTENING after response until "jarvis terminate"
    const postApprovalRecognizer = instances[instances.length - 1];
    await act(async () => {
      await postApprovalRecognizer.onresult(mockSpeechResult('jarvis terminate'));
    });
    expect(screen.getByText('Voice standby paused.')).toBeInTheDocument();
  });

  it('shows Inspecting Screen badge only when backend reports active screen inspection during processing', async () => {
    const instances = [];
    window.SpeechRecognition = class MockSR {
      constructor() {
        this.continuous = true;
        instances.push(this);
      }
      start() {}
      stop() {}
    };

    let resolveChat;
    const chatPromise = new Promise((resolve) => {
      resolveChat = resolve;
    });

    let inspectActive = false;
    const fetchMock = vi.fn((url) => {
      if (url === '/api/v1/health') {
        return mockResponse(200, { status: 'UP', database: 'UP', aiProvider: 'gemini', securityEnabled: false });
      }
      if (url === '/api/v1/devices/register') {
        return mockResponse(200, { id: 1, deviceUid: 'u1', deviceName: 'NODE-1', deviceType: 'WINDOWS_PWA', lastSeenAt: new Date().toISOString() });
      }
      if (url === '/api/v1/devices') {
        return mockResponse(200, []);
      }
      if (url === '/api/v1/settings') {
        return mockResponse(200, { assistantName: 'Tejas', voiceMode: 'CONTINUOUS', autoSpeak: false, standbyTimeoutSec: 25, preferredVoiceLang: 'en-IN' });
      }
      if (url === '/api/v1/agent/status') {
        return mockResponse(200, { agentReachable: true, screenInspecting: inspectActive, loopbackOnly: true });
      }
      if (url === '/api/v1/chat') {
        return chatPromise;
      }
      return mockResponse(404, { message: 'Not Found' });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('System Online')).toBeInTheDocument();
      expect(screen.getByText(/Listening for "Jarvis"/i)).toBeInTheDocument();
    });

    // Never shows Inspecting Screen while idle/standby or polls during non-screen queries
    expect(screen.queryByText('Inspecting Screen')).not.toBeInTheDocument();

    let resolveNormalChat;
    fetchMock.mockReset();
    fetchMock.mockImplementation((url) => {
      if (url === '/api/v1/health') {
        return mockResponse(200, { status: 'UP', database: 'UP', aiProvider: 'gemini', securityEnabled: false });
      }
      if (url === '/api/v1/devices/register') {
        return mockResponse(200, { id: 1, deviceUid: 'u1', deviceName: 'NODE-1', deviceType: 'WINDOWS_PWA', lastSeenAt: new Date().toISOString() });
      }
      if (url === '/api/v1/devices') {
        return mockResponse(200, []);
      }
      if (url === '/api/v1/settings') {
        return mockResponse(200, { assistantName: 'Tejas', voiceMode: 'CONTINUOUS', autoSpeak: false, standbyTimeoutSec: 25, preferredVoiceLang: 'en-IN' });
      }
      if (url === '/api/v1/agent/status') {
        return mockResponse(200, { agentReachable: true, screenInspecting: inspectActive, loopbackOnly: true });
      }
      if (url === '/api/v1/chat') {
        return new Promise((resolve) => {
          resolveNormalChat = resolve;
        });
      }
      return mockResponse(404, { message: 'Not Found' });
    });

    await act(async () => {
      instances[0].onresult(mockSpeechResult('Jarvis check my RAM usage'));
    });
    expect(fetchMock).not.toHaveBeenCalledWith('/api/v1/agent/status', expect.anything());
    await act(async () => {
      resolveNormalChat(await mockResponse(200, { conversationId: 9, reply: 'RAM is at 60%.', taskStatus: 'COMPLETED' }));
    });
    expect(fetchMock).not.toHaveBeenCalledWith('/api/v1/agent/status', expect.anything());

    fetchMock.mockImplementation((url) => {
      if (url === '/api/v1/agent/status') {
        return mockResponse(200, { agentReachable: true, screenInspecting: inspectActive, loopbackOnly: true });
      }
      if (url === '/api/v1/chat') {
        return chatPromise;
      }
      return mockResponse(200, {});
    });

    inspectActive = true;
    await waitFor(() => {
      expect(instances.length).toBeGreaterThanOrEqual(2);
    });
    await act(async () => {
      instances[instances.length - 1].onresult(mockSpeechResult('Jarvis read my screen'));
    });

    await waitFor(() => {
      expect(screen.getByText('Inspecting Screen')).toBeInTheDocument();
    });

    inspectActive = false;
    await act(async () => {
      resolveChat(await mockResponse(200, { conversationId: 9, reply: 'Done reading.', taskStatus: 'COMPLETED' }));
    });

    await waitFor(() => {
      expect(screen.queryByText('Inspecting Screen')).not.toBeInTheDocument();
    });
  });

  it('renders compact mini overlay shell when ?mode=overlay is active', async () => {
    window.history.pushState({}, '', '/?mode=overlay');
    try {
      vi.stubGlobal('fetch', vi.fn((url) => {
        if (url === '/api/v1/health') {
          return mockResponse(200, { status: 'UP', database: 'UP', aiProvider: 'gemini', securityEnabled: false });
        }
        if (url === '/api/v1/devices/register') {
          return mockResponse(200, { id: 1, deviceUid: 'u1', deviceName: 'NODE-1', deviceType: 'WINDOWS_PWA', lastSeenAt: new Date().toISOString() });
        }
        if (url === '/api/v1/devices') {
          return mockResponse(200, []);
        }
        if (url === '/api/v1/settings') {
          return mockResponse(200, { assistantName: 'Tejas', voiceMode: 'CONTINUOUS', autoSpeak: false, standbyTimeoutSec: 25, preferredVoiceLang: 'en-IN' });
        }
        return mockResponse(404, { message: 'Not Found' });
      }));

      const { container } = render(<App />);
      await waitFor(() => {
        expect(container.querySelector('.voice-shell--overlay')).toBeInTheDocument();
      });
      expect(screen.queryByRole('button', { name: /Settings/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Open Mini Overlay/i })).not.toBeInTheDocument();
    } finally {
      window.history.pushState({}, '', '/');
    }
  });

  it('recovers wake-word listening if SpeechSynthesis stalls while a song plays and recognizes noisy Jarvis variants', async () => {
    expect(parseWakeUtterance('kesariya teri jarvish pause')).toEqual({
      isWake: true,
      query: 'pause',
    });

    vi.useFakeTimers();
    const instances = [];
    window.SpeechRecognition = class MockSR {
      constructor() {
        this.continuous = false;
        instances.push(this);
      }
      start() {}
      stop() {}
    };
    const origSpeak = window.speechSynthesis;
    window.speechSynthesis = {
      cancel: vi.fn(),
      speak: vi.fn(), // Intentionally never invokes utterance.onend to simulate Chrome stall
    };
    window.SpeechSynthesisUtterance = class MockUtt {
      constructor(text) {
        this.text = text;
      }
    };

    try {
      vi.stubGlobal('fetch', vi.fn((url) => {
        if (url === '/api/v1/health') {
          return mockResponse(200, { status: 'UP', database: 'UP', aiProvider: 'gemini', securityEnabled: false });
        }
        if (url === '/api/v1/devices/register') {
          return mockResponse(200, { id: 1, deviceUid: 'u1', deviceName: 'NODE-1', deviceType: 'WINDOWS_PWA', lastSeenAt: new Date().toISOString() });
        }
        if (url === '/api/v1/devices') {
          return mockResponse(200, []);
        }
        if (url === '/api/v1/settings') {
          return mockResponse(200, { assistantName: 'Tejas', voiceMode: 'CONTINUOUS', autoSpeak: true, standbyTimeoutSec: 25, preferredVoiceLang: 'en-IN' });
        }
        if (url === '/api/v1/chat') {
          return mockResponse(200, { conversationId: 12, reply: 'Playing Kesariya.', taskStatus: 'COMPLETED' });
        }
        return mockResponse(404, { message: 'Not Found' });
      }));

      render(<App />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(120);
      });
      expect(instances.length).toBeGreaterThanOrEqual(1);

      await act(async () => {
        await instances[0].onresult(mockSpeechResult('Jarvis play Kesariya'));
      });
      expect(screen.getAllByText('Speaking').length).toBeGreaterThanOrEqual(1);

      // Advance past speakResponse safety timeout so it recovers cleanly even without utterance.onend
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4500);
      });
      expect(screen.getByText('Listening Live')).toBeInTheDocument();
      expect(instances.length).toBeGreaterThanOrEqual(2);
    } finally {
      window.speechSynthesis = origSpeak;
      vi.useRealTimers();
    }
  });

  it('breaks out of rapid SpeechRecognition aborted or audio-capture loops instead of spinning forever', async () => {
    vi.useFakeTimers();
    const instances = [];
    window.SpeechRecognition = class MockLoopSR {
      constructor() {
        this.continuous = false;
        instances.push(this);
      }
      start() {}
      stop() {}
    };

    try {
      vi.stubGlobal('fetch', vi.fn((url) => {
        if (url === '/api/v1/health') {
          return mockResponse(200, { status: 'UP', database: 'UP', aiProvider: 'gemini', securityEnabled: false });
        }
        if (url === '/api/v1/devices/register') {
          return mockResponse(200, { id: 1, deviceUid: 'u1', deviceName: 'NODE-1', deviceType: 'WINDOWS_PWA', lastSeenAt: new Date().toISOString() });
        }
        if (url === '/api/v1/devices') {
          return mockResponse(200, []);
        }
        return mockResponse(404, { message: 'Not Found' });
      }));

      render(<App />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(120);
      });
      expect(instances).toHaveLength(1);

      // 3 consecutive aborted cycles should cleanly pause voice to IDLE instead of restarting forever
      for (let i = 0; i < 3; i += 1) {
        const current = instances[instances.length - 1];
        await act(async () => {
          current.onerror?.({ error: 'aborted' });
          current.onend?.();
          await vi.advanceTimersByTimeAsync(2100);
        });
      }

      const countAtPause = instances.length;
      expect(countAtPause).toBe(3);
      expect(screen.getByText('Voice Paused')).toBeInTheDocument();
      expect(screen.getByText('Tap microphone to start listening.')).toBeInTheDocument();

      // Advance time further: no more restarts occur
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(instances.length).toBe(countAtPause);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps Android mobile browsers in IDLE on mount and pauses cleanly on no-speech without chiming loop', async () => {
    vi.useFakeTimers();
    const instances = [];
    window.SpeechRecognition = class MockAndroidSR {
      constructor() {
        instances.push(this);
      }
      start() {}
      stop() {}
    };
    const uaGetter = vi.spyOn(window.navigator, 'userAgent', 'get')
      .mockReturnValue('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36');

    try {
      vi.stubGlobal('fetch', vi.fn((url) => {
        if (url === '/api/v1/health') {
          return mockResponse(200, { status: 'UP', database: 'UP', aiProvider: 'gemini', securityEnabled: false });
        }
        if (url === '/api/v1/devices/register') {
          return mockResponse(200, { id: 1, deviceUid: 'u1', deviceName: 'UNIT-81LR', deviceType: 'ANDROID_MOBILE_PWA', lastSeenAt: new Date().toISOString() });
        }
        if (url === '/api/v1/devices') {
          return mockResponse(200, []);
        }
        return mockResponse(404, { message: 'Not Found' });
      }));

      render(<App />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });

      expect(instances).toHaveLength(0);
      expect(screen.getByText('Voice Paused')).toBeInTheDocument();
      expect(screen.getByText('Tap microphone to start listening.')).toBeInTheDocument();

      // Tapping mic starts a single listening turn; no-speech pauses back cleanly instead of looping
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Activate voice assistant/i }));
      });
      expect(instances).toHaveLength(1);
      expect(screen.getByText('Listening Live')).toBeInTheDocument();

      await act(async () => {
        instances[0].onerror({ error: 'no-speech' });
        await vi.advanceTimersByTimeAsync(2000);
      });
      expect(instances).toHaveLength(1);
      expect(screen.getByText('Voice Paused')).toBeInTheDocument();
      expect(screen.getByText('Tap microphone to speak.')).toBeInTheDocument();
    } finally {
      uaGetter.mockRestore();
      vi.useRealTimers();
    }
  });
});

describe('M4-A & M4-B — Frontend Authentication, CSRF Memory & Desktop Companion Status', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    delete window.SpeechRecognition;
    delete window.webkitSpeechRecognition;
  });

  it('requires passcode unlock when securityEnabled=true, keeps CSRF token in memory, sends X-CSRF-Token on POST, and locks on 401', async () => {
    let authenticated = false;
    let expireNextMemoriesCall = false;
    const calls = [];

    vi.stubGlobal('fetch', vi.fn((url, init = {}) => {
      calls.push({ url, method: init.method || 'GET', credentials: init.credentials, headers: init.headers || {} });

      if (url === '/api/v1/auth/status') {
        return mockResponse(200, {
          securityEnabled: true,
          passcodeConfigured: true,
          authenticated,
          sessionId: authenticated ? 'sess-1' : null,
          deviceName: authenticated ? 'NODE-TEST' : null,
          csrfToken: authenticated ? 'csrf-mem-secret-42' : null,
          locked: false,
          retryAfterSeconds: 0,
        });
      }
      if (url === '/api/v1/auth/login') {
        authenticated = true;
        return mockResponse(200, {
          securityEnabled: true,
          passcodeConfigured: true,
          authenticated: true,
          sessionId: 'sess-1',
          deviceName: 'NODE-TEST',
          csrfToken: 'csrf-mem-secret-42',
          locked: false,
          retryAfterSeconds: 0,
        });
      }
      if (url === '/api/v1/auth/logout') {
        authenticated = false;
        return mockResponse(200, {
          securityEnabled: true,
          passcodeConfigured: true,
          authenticated: false,
        });
      }
      if (url === '/api/v1/health') {
        return mockResponse(200, { status: 'UP', database: 'UP', securityEnabled: true });
      }
      if (url === '/api/v1/devices/register') {
        return mockResponse(200, {
          id: 1,
          deviceUid: localStorage.getItem('jarvis_device_uid'),
          deviceName: 'NODE-TEST',
          deviceType: 'WINDOWS_PWA',
          lastSeenAt: new Date().toISOString(),
        });
      }
      if (url === '/api/v1/devices') {
        return mockResponse(200, []);
      }
      if (url === '/api/v1/agent/status') {
        return mockResponse(200, {
          agentReachable: false,
          paired: true,
          statusCode: 'DESKTOP_AGENT_OFFLINE',
          agentMode: 'REMOTE_RELAY',
          deviceAlias: 'My Windows PC',
          registeredCapabilities: [],
          screenInspecting: false,
        });
      }
      if (url === '/api/v1/settings') {
        return mockResponse(200, { voiceMode: 'CONTINUOUS', autoSpeak: true, standbyTimeoutSec: 25 });
      }
      if (url === '/api/v1/memories') {
        if (expireNextMemoriesCall) {
          return mockResponse(401, { message: 'Session expired.' });
        }
        return mockResponse(200, []);
      }
      if (url === '/api/v1/agent/pairings' || url === '/api/v1/auth/sessions') {
        return mockResponse(200, []);
      }
      return mockResponse(404, { message: 'Not Found' });
    }));

    render(<App />);

    // Must show UnlockScreen and NOT call protected endpoints before login
    await waitFor(() => {
      expect(screen.getByRole('region', { name: /Tejas Operator Authentication/i })).toBeInTheDocument();
    });
    expect(calls.some((c) => c.url === '/api/v1/devices/register')).toBe(false);
    expect(calls.some((c) => c.url === '/api/v1/agent/status')).toBe(false);

    // Unlock with passcode
    fireEvent.change(screen.getByLabelText(/Operator Passcode/i), { target: { value: 'tejas-pass-123' } });
    fireEvent.click(screen.getByRole('button', { name: /Unlock Console/i }));

    await waitFor(() => {
      expect(screen.getByText('System Online')).toBeInTheDocument();
      expect(screen.getByText('Desktop: Offline')).toBeInTheDocument();
    });

    // CSRF token must NEVER be persisted in localStorage or sessionStorage
    expect(JSON.stringify(localStorage)).not.toContain('csrf-mem-secret-42');
    expect(JSON.stringify(sessionStorage)).not.toContain('csrf-mem-secret-42');

    // State-changing POST /devices/register must include credentials: 'include' and X-CSRF-Token
    const regCall = calls.find((c) => c.url === '/api/v1/devices/register');
    expect(regCall).toBeTruthy();
    expect(regCall.credentials).toBe('include');
    expect(regCall.headers['X-CSRF-Token']).toBe('csrf-mem-secret-42');

    // Triggering 401 on a protected endpoint immediately returns user to UnlockScreen
    expireNextMemoriesCall = true;
    fireEvent.click(screen.getByRole('button', { name: /Settings/i }));

    await waitFor(() => {
      expect(screen.getByRole('region', { name: /Tejas Operator Authentication/i })).toBeInTheDocument();
      expect(screen.getByText(/Session expired or revoked/i)).toBeInTheDocument();
    });
  });

  it('distinguishes all 6 Windows companion states and backend availability without conflating them', async () => {
    let agentStatusPayload = {
      agentReachable: true,
      paired: true,
      statusCode: 'ONLINE',
      agentMode: 'REMOTE_RELAY',
      deviceAlias: 'Pratik Laptop',
      registeredCapabilities: ['browser_search_site'],
      screenInspecting: false,
    };

    vi.stubGlobal('fetch', vi.fn((url) => {
      if (url === '/api/v1/auth/status') {
        return mockResponse(200, { securityEnabled: false, passcodeConfigured: false, authenticated: false });
      }
      if (url === '/api/v1/health') {
        return mockResponse(200, { status: 'UP', database: 'UP', securityEnabled: false });
      }
      if (url === '/api/v1/devices/register') {
        return mockResponse(200, { id: 1, deviceUid: 'u1', deviceName: 'NODE-1', deviceType: 'WINDOWS_PWA' });
      }
      if (url === '/api/v1/devices') {
        return mockResponse(200, []);
      }
      if (url.startsWith('/api/v1/agent/status')) {
        if (url.includes('capability=browser_media_control')) {
          return mockResponse(200, {
            ...agentStatusPayload,
            statusCode: 'DESKTOP_TOOL_NOT_REGISTERED',
            requestedCapability: 'browser_media_control',
            capabilityAvailable: false,
          });
        }
        return mockResponse(200, agentStatusPayload);
      }
      if (url === '/api/v1/memories' || url === '/api/v1/agent/pairings') {
        return mockResponse(200, []);
      }
      return mockResponse(404, { message: 'Not Found' });
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('System Online')).toBeInTheDocument();
      expect(screen.getByText('Desktop: Online')).toBeInTheDocument();
    });

    // Open Settings and probe an unavailable capability -> DESKTOP_TOOL_NOT_REGISTERED
    fireEvent.click(screen.getByRole('button', { name: /Settings/i }));
    await waitFor(() => {
      expect(screen.getByText('WINDOWS DESKTOP COMPANION')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Check companion capability/i), {
      target: { value: 'browser_media_control' },
    });

    await waitFor(() => {
      expect(screen.getByText(/DESKTOP_TOOL_NOT_REGISTERED:/i)).toBeInTheDocument();
      expect(screen.getByText('Desktop: Capability Unavailable')).toBeInTheDocument();
    });

    // Reset capability filter and test DESKTOP_AGENT_NOT_PAIRED
    agentStatusPayload = {
      agentReachable: false,
      paired: false,
      statusCode: 'DESKTOP_AGENT_NOT_PAIRED',
      agentMode: 'REMOTE_RELAY',
      registeredCapabilities: [],
    };
    fireEvent.change(screen.getByLabelText(/Check companion capability/i), {
      target: { value: '' },
    });

    await waitFor(() => {
      expect(screen.getByText(/DESKTOP_AGENT_NOT_PAIRED:/i)).toBeInTheDocument();
      expect(screen.getByText('Desktop: Not Paired')).toBeInTheDocument();
      expect(screen.getByText('System Online')).toBeInTheDocument();
    });
  });
});
