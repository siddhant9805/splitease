import { useEffect, useRef, useState } from 'react';
import { subscribeGroup } from './socket.js';

// Calls onEvent for every live event of the group and returns the connection status.
export function useLiveGroup(groupId, onEvent) {
  const [status, setStatus] = useState('connecting');
  const latest = useRef(onEvent);

  useEffect(() => {
    latest.current = onEvent;
  });

  useEffect(
    () => subscribeGroup(groupId, { onEvent: (event) => latest.current(event), onStatus: setStatus }),
    [groupId]
  );

  return status;
}