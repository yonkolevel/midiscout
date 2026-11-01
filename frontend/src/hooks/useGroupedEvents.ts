import { useState, useCallback, useRef, useEffect } from 'react';
import { EventsOn } from '../../wailsjs/runtime';
import { MAX_EVENT_MESSAGE_IDS, MAX_EVENT_SAMPLES, reduceEventSamples } from '../utils/eventRetention';
import {
  GroupedEvent,
  EventStartPayload,
  EventUpdatePayload,
  EventEndPayload,
} from '../types/events';

// Maximum number of completed events to keep (active events are always kept)
const MAX_COMPLETED_EVENTS = 5000;

interface UseGroupedEventsReturn {
  events: GroupedEvent[];
  activeCount: number;
  clearEvents: () => void;
  getEventById: (id: string) => GroupedEvent | undefined;
}

export function useGroupedEvents(): UseGroupedEventsReturn {
  // Use Map for O(1) lookups during frequent updates
  const eventsRef = useRef<Map<string, GroupedEvent>>(new Map());
  const [events, setEvents] = useState<GroupedEvent[]>([]);
  const [activeCount, setActiveCount] = useState(0);

  // Batch updates for performance using requestAnimationFrame
  const pendingUpdates = useRef<Map<string, Partial<GroupedEvent>>>(new Map());
  const rafId = useRef<number | null>(null);
  const epoch = useRef(0);

  const discardQueuedWork = useCallback(() => {
    epoch.current += 1;
    if (rafId.current !== null) {
      cancelAnimationFrame(rafId.current);
      rafId.current = null;
    }
    pendingUpdates.current.clear();
  }, []);

  const flushUpdates = useCallback(() => {
    // Apply pending updates to the events map
    pendingUpdates.current.forEach((update, id) => {
      const existing = eventsRef.current.get(id);
      if (existing) {
        eventsRef.current.set(id, { ...existing, ...update });
      }
    });
    pendingUpdates.current.clear();

    // Trim old completed events if we exceed the limit
    const allEvents = Array.from(eventsRef.current.values());
    const activeEvents = allEvents.filter((e) => e.state === 'active');
    const completedEvents = allEvents
      .filter((e) => e.state === 'completed')
      .sort((a, b) => b.startTime - a.startTime); // newest first

    if (completedEvents.length > MAX_COMPLETED_EVENTS) {
      // Remove oldest completed events
      const toRemove = completedEvents.slice(MAX_COMPLETED_EVENTS);
      toRemove.forEach((event) => eventsRef.current.delete(event.id));
    }

    // Convert to array for React state (sorted by start time descending - newest first)
    const eventsArray = Array.from(eventsRef.current.values()).sort(
      (a, b) => b.startTime - a.startTime
    );
    setEvents(eventsArray);
    setActiveCount(activeEvents.length);
  }, []);

  const scheduleFlush = useCallback(() => {
    if (rafId.current === null) {
      const scheduledEpoch = epoch.current;
      rafId.current = requestAnimationFrame(() => {
        if (scheduledEpoch !== epoch.current) return;
        rafId.current = null;
        flushUpdates();
      });
    }
  }, [flushUpdates]);

  const handleEventStart = useCallback(
    (payload: EventStartPayload) => {
      const event: GroupedEvent = {
        id: payload.id,
        eventType: payload.eventType,
        state: payload.state,
        deviceId: payload.deviceId,
        channel: payload.channel,
        startTime: payload.startTime,
        endTime: payload.endTime,
        duration: payload.duration,
        note: payload.note,
        ccNumber: payload.ccNumber,
        startValue: payload.startValue,
        endValue: payload.endValue,
        peakValue: payload.peakValue,
        minValue: payload.minValue,
        dataPoints: reduceEventSamples(payload.dataPoints),
        messageIds: payload.messageIds.slice(-MAX_EVENT_MESSAGE_IDS),
        messageCount: payload.messageIds.length,
        samplesComplete: payload.dataPoints.length <= MAX_EVENT_SAMPLES,
        membersComplete: payload.messageIds.length <= MAX_EVENT_MESSAGE_IDS,
      };
      eventsRef.current.set(event.id, event);
      scheduleFlush();
    },
    [scheduleFlush]
  );

  const handleEventUpdate = useCallback(
    (payload: EventUpdatePayload) => {
      const existing = eventsRef.current.get(payload.eventId);
      if (!existing || existing.state === 'completed') return;

      // Queue the update
      const currentPending = pendingUpdates.current.get(payload.eventId) || {};
      const currentDataPoints = currentPending.dataPoints || existing.dataPoints;
      const currentMessageIds = currentPending.messageIds || existing.messageIds;

      const observedPoints = [...currentDataPoints, payload.newDataPoint];
      const dataPoints = reduceEventSamples(observedPoints);
      const messageIds = [...currentMessageIds, payload.messageId].slice(-MAX_EVENT_MESSAGE_IDS);
      pendingUpdates.current.set(payload.eventId, {
        ...currentPending,
        dataPoints,
        peakValue: payload.peakValue,
        minValue: payload.minValue,
        duration: payload.duration,
        messageIds,
        messageCount: (currentPending.messageCount ?? existing.messageCount ?? existing.messageIds.length) + 1,
        samplesComplete: (currentPending.samplesComplete ?? existing.samplesComplete) !== false && dataPoints.length === observedPoints.length,
        membersComplete: (currentPending.membersComplete ?? existing.membersComplete) !== false && currentMessageIds.length < MAX_EVENT_MESSAGE_IDS,
      });
      scheduleFlush();
    },
    [scheduleFlush]
  );

  const handleEventEnd = useCallback(
    (payload: EventEndPayload) => {
      const existing = eventsRef.current.get(payload.eventId);
      if (!existing || existing.state === 'completed') return;

      // Completion is a lossless boundary, even before the next animation frame.
      const merged = { ...existing, ...pendingUpdates.current.get(payload.eventId) };
      const terminal = payload.terminalObservation;
      const newTerminal = terminal && !merged.messageIds.includes(terminal.messageId);
      const observedPoints = newTerminal ? [...merged.dataPoints, terminal.dataPoint] : merged.dataPoints;
      // Explicit metadata marks an authoritative (possibly reduced) snapshot.
      // Equal sample/member cardinalities never establish completeness. Older
      // producers retain the observed series plus the terminal observation.
      const finalPoints = payload.dataPoints && payload.samplesComplete !== undefined
        ? payload.dataPoints : observedPoints;
      const dataPoints = reduceEventSamples(finalPoints);
      const suppliedIds = payload.messageIds ?? merged.messageIds;
      const finalIds = terminal && !suppliedIds.includes(terminal.messageId)
        ? [...suppliedIds, terminal.messageId] : suppliedIds;
      const messageIds = finalIds.slice(-MAX_EVENT_MESSAGE_IDS);
      const messageCount = payload.messageCount ?? Math.max(
        (merged.messageCount ?? merged.messageIds.length) + (newTerminal ? 1 : 0), finalIds.length);
      eventsRef.current.set(payload.eventId, {
        ...merged,
        dataPoints,
        messageIds,
        messageCount,
        samplesComplete: (payload.samplesComplete ?? merged.samplesComplete) !== false && dataPoints.length === finalPoints.length,
        membersComplete: (payload.membersComplete ?? merged.membersComplete) !== false && messageIds.length === finalIds.length,
        peakValue: payload.peakValue ?? merged.peakValue,
        minValue: payload.minValue ?? merged.minValue,
        state: 'completed',
        endTime: payload.endTime,
        endValue: payload.endValue,
        duration: payload.duration,
      });

      // Remove any pending updates for this event
      pendingUpdates.current.delete(payload.eventId);
      scheduleFlush();
    },
    [scheduleFlush]
  );

  // Keep subscriptions mounted while callbacks evolve; render updates must not
  // cancel an already queued frame.
  const handlers = useRef({ handleEventStart, handleEventUpdate, handleEventEnd });
  handlers.current = { handleEventStart, handleEventUpdate, handleEventEnd };

  useEffect(() => {
    const cancel = [
      EventsOn('midi_event_start', (payload: EventStartPayload) => handlers.current.handleEventStart(payload)),
      EventsOn('midi_event_update', (payload: EventUpdatePayload) => handlers.current.handleEventUpdate(payload)),
      EventsOn('midi_event_end', (payload: EventEndPayload) => handlers.current.handleEventEnd(payload)),
    ];

    return () => {
      cancel.forEach((unsubscribe) => unsubscribe());
      discardQueuedWork();
      eventsRef.current.clear();
    };
  }, [discardQueuedWork]);

  const clearEvents = useCallback(() => {
    discardQueuedWork();
    eventsRef.current.clear();
    setEvents([]);
    setActiveCount(0);
  }, [discardQueuedWork]);

  const getEventById = useCallback((id: string) => {
    return eventsRef.current.get(id);
  }, []);

  return {
    events,
    activeCount,
    clearEvents,
    getEventById,
  };
}
