import React from 'react';
import { HelpCircle, ArrowRight } from 'lucide-react';
import type { RunState } from '../engine/types';

interface EventViewProps {
  run: RunState;
  onChoose: (choiceId: string) => void;
  onLeave: () => void;
}

export const EventView: React.FC<EventViewProps> = ({ run, onChoose, onLeave }) => {
  const ev = run.activeEvent;
  if (!ev) return null;

  return (
    <div className="wl-scene-center">
      <div className="wl-event-panel">
        <div className="wl-event-badge">
          <HelpCircle size={22} />
          <span>{ev.subtitle}</span>
        </div>
        <h1 className="wl-scene-title">{ev.title}</h1>
        <p className="wl-event-narrative">{ev.narrative}</p>

        {!run.eventOutcome ? (
          <div className="wl-event-choices">
            {ev.choices.map((choice) => {
              const disabledReason = choice.disabledReason ? choice.disabledReason(run) : null;
              return (
                <button
                  key={choice.id}
                  type="button"
                  disabled={Boolean(disabledReason)}
                  className="wl-event-choice-btn"
                  onClick={() => onChoose(choice.id)}
                >
                  <div>
                    <strong>{choice.label}</strong>
                    <span>{disabledReason ?? choice.hint}</span>
                  </div>
                  <ArrowRight size={16} />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="wl-event-outcome">
            <p>{run.eventOutcome}</p>
            <button type="button" className="wl-btn-primary" onClick={onLeave}>
              <span>继续穿越废土</span>
              <ArrowRight size={17} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
