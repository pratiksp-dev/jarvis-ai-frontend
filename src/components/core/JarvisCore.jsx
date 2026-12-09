import React from 'react';
import { CoreAnimation } from './CoreAnimation.jsx';

function getGreetingByHour(hour) {
  if (hour < 12) return 'Good Morning!';
  if (hour < 17) return 'Good Afternoon!';
  return 'Good Evening!';
}

export function JarvisCore({
  backendOnline,
  voiceState,
  statusMessage,
  onActivateCore,
}) {
  const greeting = getGreetingByHour(new Date().getHours());
  const contextText = !backendOnline && voiceState === 'IDLE'
    ? 'Backend offline — tap microphone when ready or check connection.'
    : statusMessage;

  return (
    <>
      <CoreAnimation
        backendOnline={backendOnline}
        voiceState={voiceState}
        onActivate={onActivateCore}
      />

      <div className="greeting-block">
        <h2 className="greeting-title">{greeting}</h2>
        <p className="greeting-context">{contextText}</p>
      </div>
    </>
  );
}
